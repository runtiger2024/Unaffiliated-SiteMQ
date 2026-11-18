import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import React from "react";
import { vi } from "vitest";
import { RWFSourceHooks } from "./RWF-test-helper";
import { createRWFDSourceFixture, rwfdLoad, rwfdText } from "./RWFD-test-helper";
import * as session from "../client/src/lib/v402W0/session";
import { shipmentCompletionInputSchema } from "../shared/shipmentCompletion";
import { failureKind } from "../client/src/lib/operationFeedback";
import { CUSTOMER_COMPLETION_REASONS, customerCompletionError, customerCompletionReason } from "../shared/customerCompletionCopy";

const web = "/home/ubuntu/piggy-code-review";
const mobile = "/home/ubuntu/piggy-mobile-full";
const read = (path: string) => readFileSync(path, "utf8");
const variable = (source: string, name: string): string => {
  const file = ts.createSourceFile("ShipmentReceipt.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const initializers: ts.Expression[] = [];
  const find = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name && node.initializer) initializers.push(node.initializer);
    ts.forEachChild(node, find);
  };
  find(file);
  if (initializers.length !== 1) throw new Error(`COMPLETION_VARIABLE_COUNT:${name}:${initializers.length}`);
  const transformed = ts.transform(initializers[0], [context => root => {
    const visit: ts.Visitor = node => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression) && node.expression.expression.text === "action" && node.expression.name.text === "setError" && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0])) {
        return ts.factory.updateCallExpression(node, node.expression, node.typeArguments, [ts.factory.createStringLiteral("CUSTOMER_COMPLETION_ERROR_COPY")]);
      }
      return ts.visitEachChild(node, visit, context);
    };
    return ts.visitNode(root, visit) as ts.Expression;
  }]);
  try { return ts.createPrinter({ removeComments: true }).printNode(ts.EmitHint.Expression, transformed.transformed[0], file); }
  finally { transformed.dispose(); }
};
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
    session.observeWebSessionAccount(11);
    const fixture = createRWFDSourceFixture(); const confirm = vi.fn(); const refresh = vi.fn(async () => undefined);
    const box = ({ children, ...props }: any) => React.createElement("div", props, children);
    const Button = (props: any) => React.createElement("button", props);
    const Dialog = ({ open, children }: any) => open ? React.createElement("div", {}, children) : null;
    const imports = { react: RWFSourceHooks({ ...fixture, createElement: React.createElement }), "@/_core/hooks/useAuth": {}, "@/lib/trpc": {}, "@/components/ui/button": { Button }, "@/components/ui/dialog": { Dialog, DialogContent: box, DialogHeader: box, DialogTitle: box, DialogDescription: box, DialogFooter: box }, "@shared/shipmentCompletion": { shipmentCompletionInputSchema }, "@shared/customerCompletionCopy": { customerCompletionReason }, "@/lib/v402W0/session": session, "@/lib/operationFeedback": { failureKind } };
    const { CompletionUI } = rwfdLoad(`${web}/client/src/components/completionUI.tsx`, imports);
    const completion = { revision: 1, canComplete: true, completedAt: null, deliveredAt: "2026-11-17T10:00:00Z" };
    const props: any = { shipmentId: 398, shipmentNo: "S398", status: "DELIVERED", completion, confirm, refresh };
    const render = (overrides = {}) => fixture.render(React.createElement(CompletionUI, { ...props, ...overrides }));
    const button = (tree: any[], label: string) => { const b = tree.find(n => n.type === "button" && n.props.children === label); if (!b) throw new Error(`RWFD_COMPLETION_BUTTON:${label}`); return b.props; };
    for (const override of [{ loading: true }, { loadError: "RAW_SQL" }, { status: "SHIPPED" }, { completion: { ...completion, canComplete: false } }, { completion: { ...completion, revision: 0 } }, { completion: { ...completion, revision: 1.5 } }, { completion: { ...completion, deliveredAt: "invalid" } }, { completion: null }]) expect(button(render(override), "確認已收到貨物").disabled).toBe(true);
    expect(rwfdText(React.createElement(CompletionUI, props))).not.toContain("RAW_SQL");
    button(render(), "確認已收到貨物").onClick();
    let resolve!: (v: any) => void; confirm.mockImplementation(() => new Promise(r => { resolve = r; }));
    const send = button(render(), "確認收貨並結案"); send.onClick(); send.onClick(); expect(confirm).toHaveBeenCalledOnce();
    const input = confirm.mock.calls[0][0]; expect(input).toMatchObject({ shipmentId: 398, expectedRevision: 1 }); expect(shipmentCompletionInputSchema.safeParse(input).success).toBe(true); expect(Object.keys(input).sort()).toEqual(["expectedRevision", "requestKey", "shipmentId"]);
    resolve({ shipmentId: 398, status: "DELIVERED", completion: { ...completion, completedAt: "2026-11-17T12:00:00Z", completedBy: 11, completedByRole: "MEMBER" } });
    return (async () => {
      for (let i = 0; i < 8; i++) await Promise.resolve();
      expect(refresh).toHaveBeenCalledOnce(); expect(button(render(), "確認已收到貨物").disabled).toBe(true);
      fixture.reset(); confirm.mockReset().mockRejectedValue(new Error("RAW_SQL_INTERNAL")); refresh.mockClear();
      button(render(), "確認已收到貨物").onClick(); button(render(), "確認收貨並結案").onClick();
      for (let i = 0; i < 8; i++) await Promise.resolve();
      const tree = render(); expect(tree.map(n => rwfdText(n)).join(" ")).toContain("尚未確認收貨結果"); expect(tree.map(n => rwfdText(n)).join(" ")).not.toContain("RAW_SQL_INTERNAL");
      expect(button(tree, "確認已收到貨物").disabled).toBe(true); button(tree, "重新載入收貨紀錄").onClick(); expect(confirm).toHaveBeenCalledOnce();
      fixture.reset();
    })();
  });
  it("preserves App same-key frozen request, provider callback and rejection predicates", () => {
    const original = execFileSync("git", ["-C", mobile, "show", "refs/manus-checkpoints/v398-sea-local-validated:src/mall/ShipmentReceipt.tsx"], { encoding: "utf8" });
    const changed = read(`${mobile}/src/mall/ShipmentReceipt.tsx`);
    expect(variable(changed, "eligible")).toBe(variable(original, "eligible"));
    expect(variable(changed, "send")).toBe(variable(original, "send"));
    for (const [before, after] of [["requestKey: Crypto.randomUUID()", "requestKey: 'replacement-key'"], ["shipmentCompletionApi.confirm(input)", "shipmentCompletionApi.confirm({ ...input, requestKey: 'replacement-key' })"], ["onDone(result.completion)", "onDone(current!)"], ["checkoutWasRejected(cause)", "true"], ["!result.completion.completedByRole", "false"], ["if (!attempt.current)", "if (true)"]]) {
      expect(changed).toContain(before);
      expect(variable(changed.replace(before, after), "send")).not.toBe(variable(original, "send"));
    }
    expect(() => variable(changed, "missingCompletionVariable")).toThrow("COMPLETION_VARIABLE_COUNT");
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
