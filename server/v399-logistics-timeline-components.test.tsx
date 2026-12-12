import React from "react";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as display from "../client/src/lib/shipmentTimelineDisplay";
import { formatShipmentInstant, reliableInstant } from "../shared/shipmentFreshness";
import { customerShipmentEvent } from "../shared/shipmentCustomerGuidance";
import { buildCustomerShipmentTimeline, buildShipmentTimeline } from "./services/shipmentLifecycle";
// Transpile the exact pure native modules under their own target, without making
// the Web project's older compiler target compile the unrelated App type graph.
function realPureModule(path: string, dependencies: Record<string, unknown> = {}) {
  const code = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} as Record<string, any> };
  const require = (name: string) => { if (!Object.prototype.hasOwnProperty.call(dependencies, name)) throw new Error("UNEXPECTED_NATIVE_PURE_IMPORT"); return dependencies[name]; };
  runInNewContext(code, { module, exports: module.exports, require, Date });
  return module.exports;
}
const nativeFreshness = realPureModule(fileURLToPath(new URL("../../app/src/lib/shipping/shared/shipmentFreshness.ts", import.meta.url)));
const nativeReliableInstant = nativeFreshness.reliableInstant;
const nativeShipmentTimelineDisplay = realPureModule(fileURLToPath(new URL("../../app/src/lib/shipping/shipmentTimelineDisplay.ts", import.meta.url)), { "./shared/shipmentFreshness": nativeFreshness }).shipmentTimelineDisplay;
function realFunction(path: string, name: string, extras: Record<string, unknown>) {
  const text = readFileSync(path, "utf8"); const parsed = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fn = parsed.statements.find(statement => ts.isFunctionDeclaration(statement) && statement.name?.text === name);
  if (!fn) throw new Error("FUNCTION_NOT_FOUND");
  const code = ts.transpileModule(`${fn.getText(parsed)}\nmodule.exports = ${name};`, { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: undefined as any };
  runInNewContext(code, { React, module, exports: {}, ...display, ...extras }); return module.exports;
}
function nodes(node: any): any[] { if (Array.isArray(node)) return node.flatMap(nodes); if (!React.isValidElement(node)) return []; const element = node as any; if (typeof element.type === "function") return nodes(element.type(element.props)); return [element, ...nodes(element.props.children)]; }
function text(node: any): string { if (Array.isArray(node)) return node.map(text).join(" "); if (!React.isValidElement(node)) return typeof node === "string" || typeof node === "number" ? String(node) : ""; const element = node as any; return text(typeof element.type === "function" ? element.type(element.props) : element.props.children); }
const icons = { warehouse: "Warehouse", container: "Container", ship: "Ship", inspection: "Inspection", truck: "Truck", delivery: "Home", clock: "Clock" };
const web = realFunction(fileURLToPath(new URL("../client/src/pages/dashboard/Shipments.tsx", import.meta.url)), "Timeline", { shipmentIcons: icons, formatShipmentInstant });
const detailPath = fileURLToPath(new URL("../../app/src/lib/shipping/detail.tsx", import.meta.url));
// Keep the original no-native-I/O primitive boundary, but inject the exact pure
// functions imported by the current production card, never a rewritten timeline.
const appCard = realFunction(detailPath, "ShipmentTimelineCard", { s: {}, compact: {}, shipmentTimelineDisplay: nativeShipmentTimelineDisplay, reliableInstant: nativeReliableInstant, View: "View", Text: "Text", ScrollView: "ScrollView", HelpHeading: "HelpHeading", AccordionCard: "AccordionCard", TrackingCopy: "TrackingCopy" });
const appOverview = realFunction(detailPath, "ShipmentDetailOverview", { ShipmentTimelineCard: appCard, DetailStateCard: "DetailStateCard" });
// Feed unchanged original events through the exact safe projection used by getById; never hand-create timeline rows.
const app = ({ item }: { item: { status: string; statusEvents?: ReturnType<typeof event>[] } }) => appOverview({ shipment: { ...item, shipmentTimeline: buildCustomerShipmentTimeline(item.status, (item.statusEvents ?? []).map((row, index) => customerShipmentEvent({ id: index + 1, ...row }))) }, state: "unknown" });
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
    const projected = buildCustomerShipmentTimeline(shipment.status, shipment.statusEvents.map((row, index) => customerShipmentEvent({ id: index + 1, ...row })));
    expect(projected.find(row => row.key === "DELIVERED")).toMatchObject({ completed: false, occurredAt: null, action: "STATUS_CHANGE" });
    expect(projected.filter(row => row.action === "CONFIRM_COMPLETE")).toHaveLength(1);
    expect(shipment).not.toHaveProperty("completedAt");
  });
});
describe("V399 read-only customer projection integration", () => {
  it("getById and actual REST route feed original confirmation events to the App detail overview", () => {
    const router = readFileSync(new URL("./routers/shipments.ts", import.meta.url), "utf8");
    const rest = readFileSync(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    const route = readFileSync(new URL("../../app/app/shipment-proof.tsx", import.meta.url), "utf8");
    const api = readFileSync(new URL("../../app/src/lib/shipping/api.ts", import.meta.url), "utf8");
    expect(router).toContain("const safeEvents = statusEvents.map(customerShipmentEvent)");
    expect(router).toContain("shipmentTimeline:buildCustomerShipmentTimeline(shipment.status,safeEvents)");
    expect(rest).toContain("const caller = shipmentsRouter.createCaller({ user: (req as any).appUser, req, res } as any)");
    expect(rest).toContain("ok(res, await caller.getById({ id }))");
    expect(api).toContain("t.requestRest<Shipment>(`/api/v1/shipments/${id}`, o)");
    expect(route).toContain("<ShipmentDetailOverview shipment={shipment} state={viewState}");
  });
  it("only original timestamps order events; confirmation never overwrites actual delivery, invalid time stays unknown", () => {
    const deliveredAt = "2026-01-01T08:00:00Z", confirmedAt = "2026-01-02T08:00:00Z";
    const raw = [event("DELIVERED", "CONFIRM_COMPLETE", confirmedAt), event("DELIVERED", "STATUS_CHANGE", deliveredAt), event("CUSTOMS_INSPECTION", "STATUS_CHANGE", "invalid-time"), event("DELIVERED", "PAYMENT_APPROVED")];
    const before = JSON.stringify(raw);
    const projected = buildCustomerShipmentTimeline("DELIVERED", raw.map((row, index) => customerShipmentEvent({ id: index + 1, ...row })));
    expect(projected.filter(row => row.occurredAt).map(row => row.occurredAt!.toISOString())).toEqual([new Date(deliveredAt).toISOString(), new Date(confirmedAt).toISOString()]);
    expect(projected.find(row => row.key === "DELIVERED")?.occurredAt).toEqual(new Date(deliveredAt));
    expect(projected.find(row => row.key === "CUSTOMS_INSPECTION")).toMatchObject({ completed: false, occurredAt: null });
    expect(JSON.stringify(raw)).toBe(before);
    expect(buildShipmentTimeline("DELIVERED").some(row => row.action === "CONFIRM_COMPLETE")).toBe(false);
  });
});
