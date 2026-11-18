import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import React from "react";
import { webcrypto } from "node:crypto";
import { createRWFRequire } from "./RWF-test-helper";

export function rwfdLoad(file: string, imports: Record<string, any>, globals: Record<string, any> = {}, suffix = "") {
  const module = { exports: {} as any };
  const requireSource = createRWFRequire(imports, globals, file);
  const code = ts.transpileModule(readFileSync(file, "utf8"), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  runInNewContext(code + suffix, { React, Date, URL, URLSearchParams, Map, Set, Intl, Error, console, crypto: webcrypto, setTimeout, clearTimeout, ...globals, module, exports: module.exports, fetch: () => { throw new Error("RWFD_NETWORK_FORBIDDEN"); }, require: requireSource }, { filename: file });
  return module.exports;
}
export function rwfdExpression(file: string, name: string, globals: Record<string, any>) {
  const source = readFileSync(file, "utf8"), tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let expression: ts.Expression | undefined;
  const visit = (node: ts.Node) => { if (ts.isVariableDeclaration(node) && node.name.getText(tree) === name) expression = node.initializer; ts.forEachChild(node, visit); };
  visit(tree);
  if (!expression) throw new Error(`RWFD_CALLBACK_MISSING:${name}`);
  const code = ts.transpileModule(`module.exports = ${expression.getText(tree)};`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: undefined as any };
  runInNewContext(code, { Date, URL, Error, console, ...globals, module });
  return module.exports;
}
export function rwfdNodes(value: any): any[] {
  if (Array.isArray(value)) return value.flatMap(rwfdNodes);
  if (!React.isValidElement(value)) return [];
  return [value, ...rwfdNodes((value as any).props.children)];
}
export function rwfdText(value: any): string {
  if (Array.isArray(value)) return value.map(rwfdText).join(" ");
  if (React.isValidElement(value)) return rwfdText((value as any).props.children);
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}
/** Execute the actual Router with lazy import boundaries; no page/API runtime is invoked. */
export function rwfdRouteGraph() {
  const file = "/home/ubuntu/piggy-code-review/client/src/App.tsx", source = readFileSync(file, "utf8");
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const targets: Record<string, string> = {};
  for (const statement of tree.statements) if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) {
    if (!declaration.initializer || !ts.isCallExpression(declaration.initializer) || declaration.initializer.expression.getText(tree) !== "lazy") continue;
    let path: string | undefined;
    const visit = (node: ts.Node) => { if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(node.arguments[0])) path = node.arguments[0].text; ts.forEachChild(node, visit); };
    visit(declaration.initializer); if (path) targets[declaration.name.getText(tree)] = path;
  }
  const router = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "Router");
  if (!router) throw new Error("RWFD_ROUTER_MISSING");
  const globals: Record<string, any> = { React, Route: "Route", Switch: "Switch", Suspense: "Suspense", LoadingFallback: "LoadingFallback", NotFound: "NotFound" };
  for (const [name, path] of Object.entries(targets)) {
    const absolute = [resolve(dirname(file), path + ".tsx"), resolve(dirname(file), path + ".ts")].find(existsSync);
    if (!absolute) throw new Error(`RWFD_ROUTE_TARGET_MISSING:${path}`);
    const page = readFileSync(absolute, "utf8"), parsed = ts.createSourceFile(absolute, page, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    if (!parsed.statements.some(node => ts.isExportAssignment(node) || (ts.canHaveModifiers(node) && ts.getModifiers(node)?.some(mod => mod.kind === ts.SyntaxKind.DefaultKeyword)))) throw new Error(`RWFD_ROUTE_DEFAULT_MISSING:${path}`);
    const diagnostics = ts.transpileModule(page, { fileName: absolute, reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).diagnostics ?? [];
    if (diagnostics.some(d => d.category === ts.DiagnosticCategory.Error)) throw new Error(`RWFD_ROUTE_SYNTAX_ERROR:${path}`);
    globals[name] = path;
  }
  const code = ts.transpileModule(router.getText(tree) + "\nmodule.exports = Router();", { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: undefined as any }; runInNewContext(code, { ...globals, module });
  return rwfdNodes(module.exports).filter(node => node.type === "Route").map(node => ({ path: node.props.path, component: node.props.component }));
}

export function rwfdFunction(file: string, name: string, globals: Record<string, any>) {
  const source = readFileSync(file, "utf8"), tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  if (!declaration) throw new Error(`RWFD_FUNCTION_MISSING:${name}`);
  const code = ts.transpileModule(declaration.getText(tree) + `\nmodule.exports = ${name};`, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: undefined as any };
  runInNewContext(code, { React, Date, URL, Error, console, ...globals, module });
  return module.exports;
}

/** RWF source lifecycle implementation, with Symbol fragment identities stringified. */
export function createRWFDSourceFixture() {
  let records = new Map<string, any[]>(); let path = ''; let cursor = 0;
  const active = new Set<string>(); let effects: (() => void)[] = [];
  const useState = (initial: any) => { const slots = records.get(path) ?? []; records.set(path, slots); const i = cursor++; if (!(i in slots)) slots[i] = { value: typeof initial === 'function' ? initial() : initial }; return [slots[i].value, (value: any) => { slots[i].value = typeof value === 'function' ? value(slots[i].value) : value; }]; };
  const useRef = (initial: any) => { const [ref] = useState(() => ({ current: initial })); return ref; };
  const useEffect = (fn: () => any, deps: unknown[] = []) => { const ref = useRef(undefined); if (!ref.current || deps.length !== ref.current.deps.length || deps.some((v, i) => !Object.is(v, ref.current.deps[i]))) { const prior = ref.current; ref.current = { deps }; const next = ref.current; effects.push(() => { prior?.cleanup?.(); next.cleanup = fn(); }); } };
  function walk(node: any, parent: string): any[] {
    if (Array.isArray(node)) return node.flatMap((item, i) => walk(item, `${parent}/${i}`));
    if (!node || typeof node !== 'object' || !node.$$typeof || !node.props) return [];
    const here = `${parent}/${String(node.type?.name ?? node.type)}:${node.key ?? ''}`;
    if (typeof node.type === 'function') { path = here; cursor = 0; active.add(here); return walk(node.type(node.props), here); }
    return [node, ...walk(node.props.children, here)];
  }
  const cleanup = (slots: any[]) => slots.forEach(slot => slot?.value?.current?.cleanup?.());
  return { useState, useRef, useEffect, useSyncExternalStore: (_subscribe: any, snapshot: () => any) => snapshot(),
    reset() { records.forEach(cleanup); records = new Map(); },
    render(element: any) { active.clear(); effects = []; const nodes = walk(element, 'root'); for (const [key, slots] of Array.from(records)) if (!active.has(key)) { cleanup(slots); records.delete(key); } effects.splice(0).forEach(fn => fn()); return nodes; },
  };
}
