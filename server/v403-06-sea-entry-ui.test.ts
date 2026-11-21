import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as entry from "../shared/seaExpressServiceEntry";
import * as sea from "../shared/seaExpress";
import { seaExpressRuleLines } from "../client/src/lib/seaExpressQuoteUi";
import { billingCategoryTone } from "../shared/billingCategoryDisplay";
import { calculatorCategoryFields } from "../client/src/lib/seaRateDisplay";
const global = { ...sea.DEFAULT_SEA_EXPRESS_RULES, enabled: true, ratePerKg: 45, minimumCharge: 200 };
const parcel = { name: "海快普貨包裹(不包稅)", description: "", pricingMode: "sea_express" as const, weightRate: 45, volumeRate: 0 };
const element = (type: unknown, props: any): any => typeof type === 'function' ? type(props) : ({ type, props });
const jsx = { jsx: element, jsxs: element };
const sourceText = readFileSync(new URL("../client/src/pages/Home.tsx", import.meta.url), "utf8");
const source = ts.createSourceFile("Home.tsx", sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function compile(name: string, bindings: Record<string, unknown>) {
  const declaration = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name)!;
  const hosts: Record<string, string> = {};
  function visit(node: ts.Node) { if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ts.isIdentifier(node.tagName)) hosts[node.tagName.text] = node.tagName.text; ts.forEachChild(node, visit); }
  visit(declaration);
  const categoryContent = Object.hasOwn(hosts, 'BillingCategoryContent') ? { BillingCategoryContent: compile('BillingCategoryContent', {}) } : {};
  const code = ts.transpileModule(declaration.getText(source), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = { exports: {} as any };
  runInNewContext(`${code}\nmodule.exports.fn = ${name};`, { module, exports: module.exports, require: (id: string) => { if (id === "react/jsx-runtime") return jsx; throw new Error(`UNEXPECTED_IMPORT:${id}`); }, ...hosts, billingCategoryTone, calculatorCategoryFields, useRef: (current: unknown) => ({ current }), ...categoryContent, ...bindings });
  return module.exports.fn;
}
const nodes = (value: any): any[] => !value ? [] : Array.isArray(value) ? value.flatMap(nodes) : value.props ? [value, ...nodes(value.props.children)] : [];
const text = (value: any): string => value == null || typeof value === "boolean" ? "" : Array.isArray(value) ? value.map(text).join("") : typeof value === "object" ? text(value.props?.children) : String(value);
function homeFixture(options: { different?: boolean; mode?: "sea" | "sea_express" } = {}) {
  const category = { ...parcel, weightRate: options.different ? 52 : 45 };
  const config = { rates: { categories: { cat_original: category }, categoryOrder: ["cat_original"], seaExpress: global } };
  const actualItem = { id: 1, name: "來源", type: "cat_original", weight: 4, quantity: 1, length: 30, width: 30, height: 30, cbm: 0, calcMethod: "dimensions" };
  const categoryCall = vi.fn(async () => ({ success: true })); const globalCall = vi.fn(async () => ({ success: true }));
  const packed = [{ packingUnit: "final_packed_unit", measurementStatus: "estimated", weight: 8, length: 30, width: 30, height: 30, type: "cat_original" }];
  const build = vi.fn(() => packed);
  let stateIndex = 0; const chosenMode = options.mode ?? "sea";
  const Home = compile("Home", {
    ...entry, ...sea, seaExpressRuleLines,
    useLanguage: () => ({ t: (x: string) => x }), useAuth: () => ({ isAuthenticated: false, user: undefined, loading: false }), useWHSession: () => ({ accountId: null }),
    useLocation: () => ["/", vi.fn()], useEffect: () => {}, useCallback: (fn: unknown) => fn, useMemo: (fn: () => unknown) => fn(),
    useState: (initial: unknown) => { const index = stateIndex++; return [index === 1 ? chosenMode : typeof initial === "function" ? (initial as () => unknown)() : initial, vi.fn()]; },
    trpc: { calculator: { config: { useQuery: () => ({ data: config, isLoading: false }) }, calculateSea: { useMutation: () => ({ mutateAsync: categoryCall }) }, calculateSeaExpress: { useMutation: () => ({ mutateAsync: globalCall }) } }, mall: { config: { useQuery: () => ({ data: {} }) } } },
    createEmptyItem: () => actualItem, emptyPackedUnit: () => ({}), readPublicRemoteConfig: () => ({}), publicRemoteOptions: () => [], useRemoteDeliveryDetection: () => ({ result: null, detecting: false }), remoteConfigKey: () => "local", resolveDeliveryDecision: () => ({ status: "ready", fee: 0 }), remoteSelectionForQuote: () => ({}),
    useQuoteSnapshot: () => ({ result: null, pending: false, invalidate: vi.fn(), begin: () => 1, accept: () => false, finish: vi.fn(), isCurrent: () => true }),
    buildEstimatedPackedUnits: build, formatQuoteTotal: () => "待確認", BRAND_PALETTE: {}, BRAND_ASSETS: {}, toast: { error: vi.fn(), success: vi.fn() },
  });
  const tree = nodes(Home());
  return { tree, categoryCall, globalCall, build, packed };
}
describe("V403-06 actual website Home entry + existing selection", () => {
  it("same configured service hides only extra global entry, keeps real category and category charging", async () => {
    const h = homeFixture();
    expect(h.tree.filter(n => n.type === "SelectItem" && n.props.value === "sea_express")).toHaveLength(0);
    const input = h.tree.find(n => n.type === "ItemInput")!;
    expect(input.props.categories.cat_original).toMatchObject(parcel);
    expect(input.props.item.type).toBe("cat_original");
    await h.tree.find(n => n.type === "Button" && text(n) === "開始計算")!.props.onClick();
    expect(h.categoryCall).toHaveBeenCalledOnce(); expect(h.globalCall).not.toHaveBeenCalled();
    expect(h.categoryCall.mock.calls[0][0]).toMatchObject({ items: [{ type: "cat_original" }], packedUnits: [{ type: "cat_original" }] });
    expect(h.build.mock.calls[0][4]).toBe(true);
  });
  it("different price preserves both routes and reports conflict instead of silently choosing", () => {
    const h = homeFixture({ different: true });
    expect(h.tree.filter(n => n.type === "SelectItem" && n.props.value === "sea_express" && text(n) === "海快包裹")).toHaveLength(1);
    expect(h.tree.find(n => n.props.role === "status")?.props.children).toBe(entry.SEA_EXPRESS_ENTRY_CONFLICT);
  });
  it("already-selected global route remains visible and submits unchanged even after alias appears", async () => {
    const h = homeFixture({ mode: "sea_express" });
    expect(h.tree.filter(n => n.type === "SelectItem" && n.props.value === "sea_express" && text(n) === "海快包裹")).toHaveLength(1);
    await h.tree.find(n => n.type === "Button" && text(n) === "開始計算")!.props.onClick();
    expect(h.globalCall).toHaveBeenCalledOnce(); expect(h.categoryCall).not.toHaveBeenCalled();
    expect(h.build.mock.calls[0][4]).toBe(false);
    expect(h.globalCall.mock.calls[0][0].items[0]).not.toHaveProperty("type");
  });
  it("website rate table shows real category once and retains tax exclusion in its title", () => {
    const RateTable = compile("RateTable", { ...sea, useState: () => [true, vi.fn()], getCatColor: () => ({}), seaExpressRuleLines: () => [], seaRateDisplay: () => ({ summary: "海快" }) });
    const tree = nodes(RateTable({ categories: { cat_original: parcel }, categoryOrder: ["cat_original"], seaRules: global, minimumCharge: 200 }));
    expect(tree.filter(n => n.type === "article")).toHaveLength(1);
    expect(tree.filter(n => n.type === 'span' && text(n) === parcel.name)).toHaveLength(1);
  });
});
