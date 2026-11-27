import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildShipmentEditPatch, shipmentEditForm, shipmentLogisticsTargets, batchShipmentLogisticsTargets, canSelectShipmentLogistics, shipmentBusinessError } from "../shared/shipmentStatusEdit";
import { canTransitionShipmentStatus } from "./services/shipmentLifecycle";
const row = { id: 9667, status: "PROCESSING", revision: 4, completedAt: null, totalCost: 38450, totalWeight: 1404, totalCbm: 5.98, containerDate: new Date("2026-11-24T00:00:00Z"), loadingDate: null, trackingNumberTW: null, adminNote: "old" };
describe("logistics targets mirror authoritative unchanged lifecycle", () => {
  it.each(["PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING", "OCEAN_EXPRESS", "PROCESSING", "CUSTOMS_INSPECTION", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED"])("%s offers current and only real logistics next targets, not payment/cancel", status => {
    const targets = shipmentLogisticsTargets({ status }); expect(targets[0]).toBe(status);
    for (const target of targets) expect(canTransitionShipmentStatus(status, target)).toBe(true);
    expect(targets.slice(1).some(s => ["PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING", "CANCELLED", "RETURNED"].includes(s))).toBe(false);
  });
  it("PROCESSING current/inspection/shipped only, selection enabled until completion", () => { expect(shipmentLogisticsTargets(row)).toEqual(["PROCESSING", "CUSTOMS_INSPECTION", "SHIPPED"]); expect(canSelectShipmentLogistics(row)).toBe(true); expect(canSelectShipmentLogistics({ ...row, completedAt: new Date() })).toBe(false); });
  it("batch offers union of true next logistics, no payment/cancellation/same-state", () => { expect(batchShipmentLogisticsTargets([row, { status: "SHIPPED" }, { status: "AWAITING_REVIEW" }])).toEqual(["CUSTOMS_INSPECTION", "SHIPPED", "DELIVERED"]); expect(batchShipmentLogisticsTargets([{ status: "AWAITING_REVIEW" }])).toEqual([]); });
});
describe("minimal changed-field payload and separate fee mode", () => {
  it("untouched dialog sends nothing", () => expect(buildShipmentEditPatch(row, shipmentEditForm(row), "logistics")).toBeNull());
  it("SHIPPED sends only revision and status, no money/date/measurements", () => expect(buildShipmentEditPatch(row, { ...shipmentEditForm(row), status: "SHIPPED" }, "logistics")).toEqual({ id: 9667, expectedRevision: 4, status: "SHIPPED" }));
  it("equivalent numeric strings are not changes", () => expect(buildShipmentEditPatch(row, { ...shipmentEditForm(row), totalWeight: "1404.00", totalCbm: "5.980" }, "logistics")).toBeNull());
  it("cleared tracking/note is explicit and no fee note required", () => expect(buildShipmentEditPatch(row, { ...shipmentEditForm(row), adminNote: "", trackingNumberTW: "new" }, "logistics")).toEqual({ id: 9667, expectedRevision: 4, adminNote: "", trackingNumberTW: "new" }));
  it("changed measurement requires no fee note and only sends the change", () => expect(buildShipmentEditPatch(row, { ...shipmentEditForm(row), totalWeight: "1405" }, "logistics")).toEqual({ id: 9667, expectedRevision: 4, totalWeight: 1405 }));
  it("same PROCESSING explicit date edit only sends date and revision", () => expect(buildShipmentEditPatch(row, { ...shipmentEditForm(row), containerDate: "2026-11-25" }, "logistics")).toEqual({ id: 9667, expectedRevision: 4, containerDate: "2026-11-25" }));
  it("switching away from PROCESSING does not resubmit existing container date", () => expect(buildShipmentEditPatch(row, { ...shipmentEditForm(row), status: "SHIPPED" }, "logistics")?.containerDate).toBeUndefined());
  it("price mode only cost/reason, never combines dirty status/note/date/measurements", () => expect(buildShipmentEditPatch(row, { ...shipmentEditForm(row), totalCost: "38400", feeAdjustNote: " real reason ", status: "SHIPPED", totalWeight: "2", adminNote: "dirty", containerDate: "2026-11-25" }, "price")).toEqual({ id: 9667, expectedRevision: 4, totalCost: 38400, feeAdjustNote: "real reason" }));
  it("unchanged price and dirty reason does not manufacture adjustment", () => expect(buildShipmentEditPatch(row, { ...shipmentEditForm(row), totalCost: "38450.00", feeAdjustNote: "dirty" }, "price")).toBeNull());
  it("true price requires reason", () => expect(() => buildShipmentEditPatch(row, { ...shipmentEditForm(row), totalCost: "38400" }, "price")).toThrow("SHIPMENT_EDIT_FEE_REASON_REQUIRED"));
  it.each(["", "NaN", "-1", "Infinity"])("invalid measurement %s blocks", totalWeight => expect(() => buildShipmentEditPatch(row, { ...shipmentEditForm(row), totalWeight }, "logistics")).toThrow("SHIPMENT_EDIT_NUMBER_INVALID"));
  it("date clearing does not pretend to update backend", () => expect(() => buildShipmentEditPatch(row, { ...shipmentEditForm(row), containerDate: "" }, "logistics")).toThrow("SHIPMENT_EDIT_DATE_CLEAR_UNSUPPORTED"));
  it.each(["DELIVERED", "PENDING", "PENDING_PAYMENT", "CANCELLED", "BOGUS"])("forced illegal target %s blocks before submit", status => expect(() => buildShipmentEditPatch(row, { ...shipmentEditForm(row), status }, "logistics")).toThrow("SHIPMENT_STATUS_TRANSITION_INVALID"));
  it("public reason only actual status change", () => { expect(buildShipmentEditPatch(row, { ...shipmentEditForm(row), adminNote: "new" }, "logistics", "CUSTOMER_REQUEST_CANCEL")?.publicReasonCode).toBeUndefined(); });
  it("completed and missing revision block", () => { expect(() => buildShipmentEditPatch({ ...row, completedAt: new Date() }, shipmentEditForm(row), "logistics")).toThrow("SHIPMENT_EDIT_STALE"); expect(() => buildShipmentEditPatch({ ...row, revision: 0 }, shipmentEditForm(row), "logistics")).toThrow("SHIPMENT_EDIT_STALE"); });
});
describe("exact allowlist errors, never arbitrary server material", () => {
  it.each([["BAD_REQUEST", "SHIPMENT_STATUS_TRANSITION_INVALID"], ["CONFLICT", "REVISION_CONFLICT"], ["CONFLICT", "SOURCE_EVIDENCE_REQUIRED"], ["CONFLICT", "REFUND_RECONCILIATION_REQUIRED"], ["CONFLICT", "SHIPMENT_ALREADY_COMPLETED"]])("known %s/%s maps safely", (code, message) => expect(shipmentBusinessError({ data: { code }, message })).toBeTruthy());
  it.each(["select * from shipments password=secret", "postgresql://user:password@host/db", "REVISION_CONFLICT: secret", "__proto__", "constructor", "unknown payment gateway error"])("unknown sensitive message %s is never shown", message => expect(shipmentBusinessError({ data: { code: "CONFLICT" }, message })).toBeNull());
  it("wrong business code, naked Error and nested cause cannot leak/match", () => { expect(shipmentBusinessError({ data: { code: "INTERNAL_SERVER_ERROR" }, message: "REVISION_CONFLICT" })).toBeNull(); expect(shipmentBusinessError(new Error("REVISION_CONFLICT"))).toBeNull(); expect(shipmentBusinessError({ cause: { message: "REVISION_CONFLICT", code: "CONFLICT" } })).toBeNull(); });
});
describe("UI wiring regression contracts", () => {
  const source = readFileSync(new URL("../client/src/pages/admin/AdminShipments.tsx", import.meta.url), "utf8");
  it("actual useWARead list/detail reload wired after invalidation", () => expect(source).toContain("await Promise.all([listRead.reload(), detailRead.reload()]);"));
  it("selection no longer exclusive to old deletion states", () => expect(source).toContain("DELETABLE.includes(s.status) || canSelectShipmentLogistics(s)"));
  it("single update uses tested minimal payload builder", () => { expect(source).toContain("buildShipmentEditPatch(editItem, editForm, editMode"); expect(source).not.toContain("totalCost: !readPackingSnapshot(editItem.breakdownJson)"); });
  it("batch per-row failures use explicit safe logistics mapping", () => expect(source).toContain("failed.push({ id, message: logisticsError(error) });"));
});

describe("2026-11-27 exact original precondition allowlist", () => {
  const messages = [
    "尚未取得原核款證據，請回集運單核款流程確認",
    "原箱或包裹資料不完整，請先核對，不會自動補箱",
  ];
  it.each(messages)("retains only the exact supported PRECONDITION_FAILED message: %s", message => {
    expect(shipmentBusinessError({ data: { code: "PRECONDITION_FAILED" }, message })).toBe(message);
    expect(shipmentBusinessError({ code: "PRECONDITION_FAILED", message })).toBe(message);
    for (const code of ["CONFLICT", "BAD_REQUEST", "INTERNAL_SERVER_ERROR"]) {
      expect(shipmentBusinessError({ data: { code }, message })).toBeNull();
    }
    for (const unsafe of [`${message} SQL select * from shipments password=secret`, `postgresql://user:password@host/db ${message}`, `${message}\nstack:secret`]) {
      expect(shipmentBusinessError({ data: { code: "PRECONDITION_FAILED" }, message: unsafe })).toBeNull();
    }
    expect(shipmentBusinessError({ data: { code: "PRECONDITION_FAILED" }, cause: { message } })).toBeNull();
    expect(shipmentBusinessError(new Error(message))).toBeNull();
  });
});
