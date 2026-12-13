import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { projectShipmentCancellation, projectShipmentRefund, shipmentPrimaryStatus } from "../shared/shipmentCancellationDisplay";
import { readShipmentCancellationDisplays } from "./services/shipmentCancellationDisplay";
import { shipmentDetailIdFromSearch } from "../client/src/pages/admin/v402WA/shipmentDeepLink";
vi.mock("./services/mallCore", () => ({ database: () => { throw Error("NO_UNSCOPED_DATABASE"); } }));
const journal = (state: string, paid = true) => ({ shipmentCancellationV1: { version: 1, requestKey: "original_server_request_001", state, paid, customerReason: "PRIVATE", actorId: 31, merchantIdentity: "PRIVATE" } });
const payment = (patch: Record<string, unknown> = {}) => ({ id: 31, relatedId: 7, userId: 19, amount: "200.00", refundAmount: "0.00", status: "paid", merchantTradeNo: "ORIGINAL", newebpayTradeNo: "ORIGINAL-PROVIDER", ecpayTradeNo: null, ecpayResponse: null, ...patch });
const refund = (state = "SUCCESS", patch: Record<string, unknown> = {}) => ({ paymentId: 31, ownerId: 19, merchantTradeNo: "ORIGINAL", providerTradeNo: "ORIGINAL-PROVIDER", paidMoneyCents: 20000, amountMoneyCents: 20000, priorRefundedMoneyCents: 0, state, responseHash: "a".repeat(64), completedAt: "2026-12-13T08:00:00Z", ...patch });
function reader(events: unknown[], ps: unknown[]) {
  const where: any[] = [], order: any[] = [];
  const eventQuery = { from: vi.fn(() => eventQuery), where: vi.fn((q: unknown) => { where.push(q); return eventQuery; }), orderBy: vi.fn((...q: unknown[]) => { order.push(q); return Promise.resolve(events); }) };
  const paymentQuery = { from: vi.fn(() => paymentQuery), where: vi.fn((q: unknown) => { where.push(q); return Promise.resolve(ps); }) };
  return { db: { selectDistinctOn: vi.fn(() => eventQuery), select: vi.fn(() => paymentQuery) }, where, order };
}
describe("cancellation display latest journal without lifecycle/financial writes", () => {
  it.each([["PENDING_REVIEW", "申請取消中"], ["PAYMENT_CHECK_REQUIRED", "取消處理中（原付款待核對）"], ["VOID_PENDING", "取消處理中（發票作廢確認中）"]])("%s is primary over raw PENDING", (state, label) => {
    const cancellation = projectShipmentCancellation("PENDING", journal(state));
    expect(shipmentPrimaryStatus({ status: "PENDING", cancellation }, "已審核待安排")).toBe(label);
    expect(cancellation.active).toBe(true); expect(cancellation.state).toBe(state);
    expect(JSON.stringify(cancellation)).not.toMatch(/PRIVATE|actorId|merchantIdentity|customerReason|requestKey/);
  });
  it("never projects journal-only CANCELLED before raw service finalization", () => {
    const value = projectShipmentCancellation("PENDING", journal("CANCELLED"));
    expect(value.state).toBe("UNKNOWN"); expect(value.label).not.toBe("已取消");
    expect(projectShipmentCancellation("CANCELLED", journal("VOID_PENDING"))).toMatchObject({ state: "CANCELLED", label: "已取消", active: false });
  });
  it("legacy no journal and rejected preserve lifecycle fallback; malformed known journal is unknown", () => {
    expect(shipmentPrimaryStatus({ status: "PENDING" }, "已審核待安排")).toBe("已審核待安排");
    expect(projectShipmentCancellation("PENDING", journal("REJECTED"))).toMatchObject({ label: null, active: false });
    expect(projectShipmentCancellation("PENDING", journal("OTHER"))).toMatchObject({ state: "UNKNOWN", active: true });
  });
  it("one latest DISTINCT ON read and one payment batch for 100 rows, no N+1 transactions", async () => {
    const { db, where, order } = reader([{ shipmentId: 7, userId: 19, metadata: journal("VOID_PENDING") }], [payment()]);
    const rows = Array.from({ length: 100 }, (_, i) => Object.freeze({ id: i + 1, userId: 19, status: "PENDING", revision: 8 }));
    const result = await readShipmentCancellationDisplays(rows, db as any);
    expect(db.selectDistinctOn).toHaveBeenCalledTimes(1); expect(db.select).toHaveBeenCalledTimes(1);
    expect(result[6]).toMatchObject({ status: "PENDING", revision: 8, cancellation: { state: "VOID_PENDING", refundState: "NOT_REQUESTED" } });
    expect(result[0].cancellation.state).toBe("NONE"); expect(rows[6]).not.toHaveProperty("cancellation");
    const dialect = new PgDialect(), q = dialect.sqlToQuery(where[0]);
    expect(q.sql).toContain('"shipment_status_events"."shipmentId" in'); expect(q.params).toContain(100); expect(q.params).toContain("SHIPMENT_CANCEL_V1");
    expect(q.sql).toContain("json_typeof"); expect(order[0].map((s: any) => dialect.sqlToQuery(s).sql).join(" ")).toContain('"id" desc');
    expect(dialect.sqlToQuery(where[1]).params).toContain("shipment");
  });
  it("rejects oversized pages before DB; empty does no DB; wrong journal owner does not leak", async () => {
    const { db } = reader([{ shipmentId: 7, userId: 20, metadata: journal("VOID_PENDING") }], []);
    expect(await readShipmentCancellationDisplays([], db as any)).toEqual([]); expect(db.selectDistinctOn).not.toHaveBeenCalled();
    await expect(readShipmentCancellationDisplays(Array.from({ length: 101 }, () => ({ id: 7, userId: 19, status: "PENDING" })), db as any)).rejects.toThrow("分頁");
    const [row] = await readShipmentCancellationDisplays([{ id: 7, userId: 19, status: "PENDING" }], db as any);
    expect(row.cancellation.state).toBe("NONE");
  });
});
describe("independent original payment/refund journal display", () => {
  it.each(["DISPATCHING", "UNKNOWN", "FAILED"])("%s is never a completed refund", state => {
    const v = projectShipmentRefund(19, [payment({ ecpayResponse: { piggyRefundV1: { version: 1, intents: [refund(state)] } } })]);
    expect(v.state).toBe(state === "DISPATCHING" ? "PROCESSING" : state); expect(v.label).not.toContain("已全額退款");
  });
  it("only original confirmed persisted amount/status projects full refund, independent of pending cancellation", () => {
    const ps = [payment({ status: "refunded", refundAmount: "200.00", ecpayResponse: { piggyRefundV1: { version: 1, intents: [refund()] } } })];
    expect(projectShipmentRefund(19, ps)).toMatchObject({ state: "REFUNDED" });
    expect(projectShipmentCancellation("PENDING", journal("VOID_PENDING")).state).toBe("VOID_PENDING");
    expect(projectShipmentRefund(19, [payment({ refundAmount: "100.00", ecpayResponse: { piggyRefundV1: { version: 1, intents: [refund("SUCCESS", { amountMoneyCents: 10000 })] } } })]).state).toBe("PARTIALLY_REFUNDED");
  });
  it.each([{ ownerId: 20 }, { paymentId: 32 }, { merchantTradeNo: "OTHER" }, { providerTradeNo: "OTHER" }, { responseHash: null }, { completedAt: null }, { amountMoneyCents: 30000 }])("mismatched success fails closed %j", patch => {
    expect(projectShipmentRefund(19, [payment({ status: "refunded", refundAmount: "200.00", ecpayResponse: { piggyRefundV1: { version: 1, intents: [refund("SUCCESS", patch)] } } })]).state).toBe("UNKNOWN");
  });
  it("legacy confirmed refund retained, ambiguous payment set and cancelled-unpaid never fake refund", () => {
    expect(projectShipmentRefund(19, [payment({ status: "refunded", refundAmount: "200.00" })]).state).toBe("REFUNDED");
    expect(projectShipmentRefund(19, [payment(), payment({ id: 32 })]).state).toBe("UNKNOWN");
    expect(projectShipmentRefund(20, [payment()]).state).toBe("UNKNOWN");
    expect(projectShipmentRefund(19, []).state).toBe("NOT_REQUESTED");
    expect(projectShipmentRefund(19, []).label).not.toContain("不需退款");
  });
});
describe("read-only admin detail deep link", () => {
  it.each(["?id=693", "?shipmentId=693", "?id=693&x=a"])("valid %s", search => expect(shipmentDetailIdFromSearch(search)).toBe(693));
  it.each(["", "?id=0", "?id=-1", "?id=1.5", "?id=9007199254740992", "?id=1e3", "?id=abc"])("invalid %s", search => expect(shipmentDetailIdFromSearch(search)).toBeNull());
});
