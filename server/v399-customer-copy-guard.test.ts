import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { CUSTOMER_COMPLETION_REASONS, customerCompletionError, customerCompletionReason } from "../shared/customerCompletionCopy";

const web = "/home/ubuntu/piggy-code-review";
const mobile = "/home/ubuntu/piggy-mobile-full";
const read = (path: string) => readFileSync(path, "utf8");
function variable(source: string, name: string) {
  const tree = ts.createSourceFile("source.tsx", source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  let found: ts.VariableDeclaration | undefined;
  const visit = (node: ts.Node) => { if (ts.isVariableDeclaration(node) && node.name.getText(tree) === name) found = node; ts.forEachChild(node, visit); };
  visit(tree);
  if (!found?.initializer) throw new Error(`GUARD_VARIABLE_MISSING:${name}`);
  const printer = ts.createPrinter();
  const transformed = ts.transform(found.initializer, [context => node => {
    const visitor: ts.Visitor = node => {
      if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
        const target = node.expression.expression.getText(tree);
        if (["setError", "setMessage", "action.setError"].includes(target)) return undefined;
      }
      if (ts.isNewExpression(node) && node.expression.getText(tree) === "Error") return context.factory.createNewExpression(context.factory.createIdentifier("Error"), undefined, [context.factory.createStringLiteral("DISPLAY_ERROR")]);
      return ts.visitEachChild(node, visitor, context);
    };
    return ts.visitNode(node, visitor) as ts.Expression;
  }]);
  const text = printer.printNode(ts.EmitHint.Expression, transformed.transformed[0], tree);
  transformed.dispose();
  return text;
}

describe("V399 presentation-only customer completion copy", () => {
  it.each(Object.keys(CUSTOMER_COMPLETION_REASONS))("maps known reason %s to customer words without changing its key", key => {
    expect(customerCompletionReason(key)).toBe(CUSTOMER_COMPLETION_REASONS[key]);
    expect(customerCompletionReason(key)).not.toMatch(/證據|伺服器|快照|本版|REVISION_/);
  });
  it("keeps actionable plain errors but suppresses internal errors", () => {
    expect(customerCompletionError(new Error("網路不穩定，請稍後重試。"))).toBe("網路不穩定，請稍後重試。");
    for (const message of ["REVISION_CONFLICT", "來源證據不足", "伺服器錯誤", "快照缺失"]) expect(customerCompletionError(new Error(message))).toBe("收貨確認尚未完成，請重新載入確認結果或聯絡客服。");
    expect(customerCompletionReason("__proto__")).toBe("目前尚無法確認收貨，請重新載入或聯絡客服。");
  });
  it("keeps Web and Metro completion copy byte identical", () => {
    expect(read(`${web}/shared/customerCompletionCopy.ts`)).toBe(read(`${mobile}/src/shipping/customerCompletionCopy.ts`));
  });
  it("preserves all Web eligible/submit transaction predicates and request fields", () => {
    const original = execFileSync("git", ["-C", web, "show", "da80ba1e:client/src/components/completionUI.tsx"], { encoding: "utf8" });
    const changed = read(`${web}/client/src/components/completionUI.tsx`);
    expect(variable(changed, "eligible")).toBe(variable(original, "eligible"));
    expect(variable(changed, "submit")).toBe(variable(original, "submit"));
  });
  it("preserves App same-key frozen request, provider callback and rejection predicates", () => {
    const original = execFileSync("git", ["-C", mobile, "show", "refs/manus-checkpoints/v398-sea-local-validated:src/mall/ShipmentReceipt.tsx"], { encoding: "utf8" });
    const changed = read(`${mobile}/src/mall/ShipmentReceipt.tsx`);
    expect(variable(changed, "eligible")).toBe(variable(original, "eligible"));
    expect(variable(changed, "send")).toBe(variable(original, "send"));
  });
  it("does not modify warehouse final packing editor or financial snapshot generator", () => {
    const original = execFileSync("git", ["-C", web, "show", "da80ba1e:client/src/components/SeaExpressShipmentPacking.tsx"], { encoding: "utf8" });
    const changed = read(`${web}/client/src/components/SeaExpressShipmentPacking.tsx`);
    expect(changed.slice(changed.indexOf("export function SeaExpressPackingEditor"))).toBe(original.slice(original.indexOf("export function SeaExpressPackingEditor")));
    const summary = changed.slice(0, changed.indexOf("export function SeaExpressPackingEditor"));
    expect(summary).not.toMatch(/快照|本版|伺服器|識別|不扣錢包/);
    expect(summary).toContain("確認費用後才需付款");
    expect(summary).toContain("snapshot.finalTotal?.toLocaleString()");
    expect(summary).toContain("packingLineText(line)");
  });
});
