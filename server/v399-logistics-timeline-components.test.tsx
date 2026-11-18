import React from "react";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as display from "../client/src/lib/shipmentTimelineDisplay";
import { formatShipmentInstant } from "../shared/shipmentFreshness";
function realFunction(path: string, name: string, extras: Record<string, unknown>) {
  const text = readFileSync(path, "utf8"); const parsed = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fn = parsed.statements.find(statement => ts.isFunctionDeclaration(statement) && statement.name?.text === name);
  if (!fn) throw new Error("FUNCTION_NOT_FOUND");
  const code = ts.transpileModule(`${fn.getText(parsed)}\nmodule.exports = ${name};`, { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: undefined as any };
  runInNewContext(code, { React, module, exports: {}, ...display, ...extras }); return module.exports;
}
function nodes(node: any): any[] { if (Array.isArray(node)) return node.flatMap(nodes); if (!React.isValidElement(node)) return []; const element = node as any; return [element, ...nodes(element.props.children)]; }
function text(node: any): string { if (Array.isArray(node)) return node.map(text).join(" "); if (!React.isValidElement(node)) return typeof node === "string" || typeof node === "number" ? String(node) : ""; return text((node as any).props.children); }
const icons = { warehouse: "Warehouse", container: "Container", ship: "Ship", inspection: "Inspection", truck: "Truck", delivery: "Home", clock: "Clock" };
const web = realFunction("/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Shipments.tsx", "Timeline", { shipmentIcons: icons, formatShipmentInstant });
const app = realFunction("/home/ubuntu/piggy-mobile-full/app/shipment-detail.tsx", "LogisticsProgress", { stageIcons: icons, styles: new Proxy({}, { get: () => ({}) }), piggy: { color: { muted: "#333" } }, Ionicons: "Icon", View: "View", Text: "Text", PiggyCard: "Card", PiggyNotice: "Notice", Heading: "Heading", shipmentStatusExceptionHint: () => null, formatDate: (value: string) => value });
const event = (status: string, action = "STATUS_CHANGE", createdAt = "2026-01-01T08:00:00Z") => ({ status, action, createdAt, source: "RAW_SOURCE", reason: "工程內文" });
describe("V399 logistics real web and native timeline rendering, all IO excluded", () => {
  it.each(["web", "app"])("%s skipped customs shows no record; no raw source or financial event", platform => {
    const shipment = { status: "SHIPPED", statusEvents: [event("PROCESSING"), event("SHIPPED"), event("DELIVERED", "PAYMENT_APPROVED")] };
    const tree = platform === "web" ? web({ shipment }) : app({ item: shipment });
    const all = nodes(tree); const labels = all.map(node => node.props[platform === "web" ? "aria-label" : "accessibilityLabel"]);
    expect(labels).toContain("海關查驗中，尚無紀錄"); expect(labels).toContain("台灣派送中，目前狀態"); expect(labels).toContain("已送達，尚無紀錄");
    expect(text(tree)).not.toContain("RAW_SOURCE"); expect(text(tree)).not.toContain("工程內文"); expect(text(tree)).not.toContain("系統回傳");
  });
  it.each(["web", "app"])("%s confirmation is not a delivery and future/missing data remains neutral", platform => {
    const shipment = { status: "DELIVERED", statusEvents: [event("DELIVERED", "CONFIRM_COMPLETE")] };
    const tree = platform === "web" ? web({ shipment }) : app({ item: shipment });
    const labels = nodes(tree).map(node => node.props[platform === "web" ? "aria-label" : "accessibilityLabel"]);
    expect(labels).toContain("海關查驗中，尚無紀錄"); expect(text(tree)).toContain("已確認收貨");
    const noEvents = platform === "web" ? web({ shipment: { status: "UNKNOWN" } }) : app({ item: { status: "UNKNOWN" } });
    expect(text(noEvents)).toContain("尚無可顯示的物流歷程");
  });
});
