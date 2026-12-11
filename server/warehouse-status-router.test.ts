import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, getTableName, SQL } from "drizzle-orm";
import { pgTable, PgDialect } from "drizzle-orm/pg-core";
import { cashWalletOperations } from "../drizzle/cashWalletSchema";
import { shipmentStatusEvents } from "../drizzle/schema";
import { readShipmentCashFundingTx } from "./services/cashWallet";
import { proofPayloadHash } from "./services/paymentProofHistory";
import { hasOriginalReviewedShipmentPayment } from "./services/shipmentDeparturePayment";
import { hasFullManualShipmentPayment, hasFullOriginalShipmentPayment } from "./services/shipmentCompletion";
import { createWarehouseCompletionService } from "./services/warehouseCompletion";
import type { TrpcContext } from "./_core/context";
const io = vi.hoisted(() => {
  const forbidden = (..._: any[]): never => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  return { forbidden, pool: vi.fn(forbidden), getDb: vi.fn(), withTransaction: vi.fn(), getShipmentById: vi.fn(), getShipmentsByIds: vi.fn(), createActivityLog: vi.fn(), getUserPermissions: vi.fn() };
});
vi.mock("./db", () => new Proxy(io, { get(target, key) { if (key in target) return Reflect.get(target, key); if (key === "then") return undefined; return io.forbidden; } }));
vi.mock("pg", () => ({ Pool: io.pool, default: { Pool: io.pool } }));
vi.mock("drizzle-orm/node-postgres", () => ({ drizzle: io.forbidden }));
vi.mock("./_core/env", () => ({ ENV: {} }));
vi.mock("./linePush", () => ({ sendLinePush: io.forbidden, getSiteUrl: io.forbidden, writePushLog: io.forbidden }));
vi.mock("./services/autoInvoice", () => ({ autoIssueShipmentInvoice: io.forbidden }));
vi.mock("./db/shipments", () => ({ getShipmentPackagesByShipmentIds: io.forbidden }));
import { shipmentsRouter } from "./routers/admin/shipments";
import { router } from "./_core/trpc";

const at = new Date("2026-11-24T00:00:00Z");
const fixture = () => ({ id: 9667, shipmentNo: "SYNTHETIC-LOGISTICS-ONLY", userId: 9100, revision: 4, status: "PROCESSING", warehouseId: 1, totalCost: 38450, totalWeight: 1404, totalCbm: 5.98, totalCai: 211, packageCount: 5, paymentMethod: "TRANSFER", pointsUsed: "0", pointsDiscount: "0", paymentSurcharge: "0", completedAt: null, deliveredAt: null, completedBy: null, completedByRole: null, completionRequestKey: null, loadingDate: null, containerDate: at, adminNote: null, trackingNumberTW: null, feeAdjustNote: "original fee note", originalFee: null, sourceOrderId: null, sourceOrderItemId: null, paymentProof: null, invoiceNumber: null, invoiceDate: null, invoiceStatus: null, transactionId: null, breakdownJson: { reportTitle: "Synthetic frozen sea", packages: [], subtotal: 38450, minChargeDiff: 0, surcharges: [], finalTotal: 38450, levelInfo: {}, warehouseSnapshot: { id: 1 } }, createdAt: at, updatedAt: at });
type Row = Record<string, any>;
const dialect = new PgDialect();
/** Existing strict MemoryTx pattern, finite real Drizzle SQL predicates and rollback.
 * Real router, lifecycle, warehouse/source validation, fee helper and refund guard;
 * no mocks of business services. Not a PostgreSQL isolation claim. */
class MemoryTx {
  rows: Record<string, Row[]> = {
    shipments: [fixture()],
    packages: Array.from({ length: 5 }, (_, i) => ({ id: 91454 + i, userId: 9100, warehouseId: 1, shipmentId: 9667, status: "SHIPPED", sourceOrderId: null, sourceOrderItemId: null })),
    warehouses: [{ id: 1, isActive: true }],
    payments: [{ id: 9182, userId: 9100, relatedType: "shipment", relatedId: 9667, status: "paid", amount: "38450.00", paymentMethod: "transfer", refundAmount: null, paymentDate: at, ecpayResponse: null }],
    users: [{ id: 9100, lineUserId: null }, { id: 9090, role: "admin", isActive: true, permissions: [] }],
    admin_roles: [], admin_role_assignments: [], shipment_boxes: [],
    shipment_status_events: [], notifications: [], notification_outbox: [], activity_logs: [], invoices: [], bank_transfers: [], payment_proof_events: [],
    // Genuine empty cash read fixture: NONE comes from the real funding reader, never a callback stub.
    cash_wallet_operations: [],
  };
  picking: Row | null = null; rawQueries: string[] = []; taskQueryFailure = false;
  writes: string[] = []; locks: string[] = []; active = false; failTable = "";
  table(t: any) { const name = getTableName(t); if (name === "cash_wallet_operations" && t !== cashWalletOperations) throw new Error(`UNSCRIPTED_TABLE:${name}`); if (!Object.hasOwn(this.rows, name)) throw new Error(`UNSCRIPTED_TABLE:${name}`); return name; }
  matches(row: Row, condition?: SQL) {
    if (!condition) return true;
    const q = dialect.sqlToQuery(condition);
    if (!/^[\s\w".$(),>=]+$/.test(q.sql)) throw new Error(`UNSCRIPTED_SQL:${q.sql}`);
    const expression = q.sql.replace(/"[^\"]+"\."([^\"]+)"/g, (_, field) => `r[${JSON.stringify(field)}]`).replace(/\$(\d+)/g, (_, n) => `p[${Number(n) - 1}]`).replace(/\bis null\b/gi, "=== null").replace(/\band\b/gi, "&&").replace(/\bor\b/gi, "||").replace(/(?<![<>!=])=(?!=)/g, "===").replace(/(r\["[^\"]+"\])\s+in\s*\(([^)]+)\)/gi, "[$2].includes($1)");
    const withLike = expression.replace(/(r\["[^\"]+"\])\s+like\s+(p\[\d+\])/gi, "String($1 ?? '').startsWith(String($2).replace(/%$/, ''))");
    return !!Function("r", "p", `return (${withLike})`)(row, q.params);
  }
  select(projection?: Row) {
    let name = "", condition: SQL | undefined, limit: number | undefined;
    const q: any = { from: (t: any) => { name = this.table(t); return q; }, innerJoin: () => q, where: (s: SQL) => { condition = s; return q; }, orderBy: () => q, limit: (n: number) => { limit = n; return q; }, for: (mode: string) => { if (!this.active || !["update", "share"].includes(mode)) throw new Error("LOCK_OUTSIDE_TRANSACTION"); this.locks.push(`${name}:${mode}`); return q; }, then: (resolve: any, reject: any) => Promise.resolve().then(() => { let rows = this.rows[name].filter(r => this.matches(r, condition)); if (limit !== undefined) rows = rows.slice(0, limit); return structuredClone(projection ? rows.map(r => Object.fromEntries(Object.keys(projection).map(k => [k, r[k]]))) : rows); }).then(resolve, reject) };
    return q;
  }
  mutation(name: string, run: () => Row[]) {
    if (name === "cash_wallet_operations") throw new Error("READ_ONLY_CASH_TABLE");
    let result: Row[] | undefined;
    const execute = () => { if (!this.active) throw new Error("WRITE_OUTSIDE_TRANSACTION"); if (result) return structuredClone(result); if (this.failTable === name) throw new Error("SYNTHETIC_LATE_FAILURE"); this.writes.push(name); result = run(); return structuredClone(result); };
    return { returning: () => Promise.resolve().then(execute), then: (resolve: any, reject: any) => Promise.resolve().then(execute).then(resolve, reject) };
  }
  update(t: any) { const name = this.table(t); return { set: (patch: Row) => ({ where: (condition: SQL) => this.mutation(name, () => this.rows[name].filter(r => this.matches(r, condition)).map(r => Object.assign(r, structuredClone(patch)))) }) }; }
  insert(t: any) { const name = this.table(t); return { values: (data: Row) => this.mutation(name, () => { const row = { id: this.rows[name].length + 1, ...structuredClone(data) }; this.rows[name].push(row); return [row]; }) }; }
  async transaction(fn: any) { if (this.active) throw new Error("NESTED_TX_FORBIDDEN"); const before = structuredClone(this.rows), writes = this.writes.length; this.active = true; try { return await fn(this); } catch (e) { this.rows = before; this.writes.splice(writes); throw e; } finally { this.active = false; } }
  async execute(statement: SQL) {
    if (!this.active) throw new Error("RAW_QUERY_OUTSIDE_TX");
    const q = dialect.sqlToQuery(statement); this.rawQueries.push(q.sql);
    if (q.sql.includes("to_regclass")) return { rows: [{ tasks: "warehouse_picking_tasks", receipts: "warehouse_picking_receipts", audit: "warehouse_picking_audit" }] };
    if (q.sql.includes("SELECT dto FROM warehouse_picking_tasks") && q.sql.includes("FOR UPDATE")) { if (this.taskQueryFailure) throw new Error("TASK_QUERY_FAILED"); return { rows: this.picking ? [{ dto: structuredClone(this.picking) }] : [] }; }
    if (q.sql.includes("SELECT request_hash,dto FROM warehouse_picking_receipts")) return { rows: [] };
    throw new Error(`UNSCRIPTED_RAW_SQL:${q.sql}`);
  }
}
let mem: MemoryTx;
const ctx = { user: { id: 9090, role: "admin", email: "synthetic@invalid.test" }, req: { headers: {} }, res: {} } as TrpcContext;
const routes = router({ admin: router({ shipments: shipmentsRouter }) });
const call = (input: Row = {}) => routes.createCaller(ctx).admin.shipments.updateStatus({ id: 9667, expectedRevision: 4, ...input });
beforeEach(() => { vi.clearAllMocks(); mem = new MemoryTx(); io.getDb.mockResolvedValue(mem); io.withTransaction.mockImplementation(fn => mem.transaction(fn)); io.getShipmentById.mockImplementation(async id => structuredClone(mem.rows.shipments.find(r => r.id === id))); io.getShipmentsByIds.mockImplementation(async ids => structuredClone(mem.rows.shipments.filter(r => ids.includes(r.id)))); io.createActivityLog.mockResolvedValue(1); io.getUserPermissions.mockResolvedValue(["shipments"]); });
const unchangedFinancial = (before: Record<string, Row[]>) => { expect(mem.rows.payments).toEqual(before.payments); expect(mem.rows.packages).toEqual(before.packages); expect(mem.rows.shipments[0]).toMatchObject({ totalCost: 38450, originalFee: null, feeAdjustNote: "original fee note", loadingDate: null, containerDate: at, completedAt: null, breakdownJson: before.shipments[0].breakdownJson }); expect(io.pool).not.toHaveBeenCalled(); };
describe("synthetic actual admin router from paid PROCESSING revision 4", () => {
  it.each(["CUSTOMS_INSPECTION", "SHIPPED"])("legal %s commits one real lifecycle event without touching money/date/source", async status => { const before = structuredClone(mem.rows); await call({ status }); expect(mem.rows.shipments[0]).toMatchObject({ status, revision: 5 }); expect(mem.rows.shipment_status_events).toHaveLength(1); expect(mem.rows.notifications).toHaveLength(1); expect(mem.rows.shipment_status_events[0]).toMatchObject({ previousStatus: "PROCESSING", status, shipmentRevision: 5 }); expect(mem.locks).toContain("payments:update"); unchangedFinancial(before); });
  it.each(["DELIVERED", "PENDING", "OCEAN_EXPRESS", "PENDING_PAYMENT", "AWAITING_REVIEW", "CANCELLED", "RETURNED", "BOGUS"])("illegal %s rejects with zero writes", async status => { const before = structuredClone(mem.rows); await expect(call({ status })).rejects.toThrow(); expect(mem.rows).toEqual(before); expect(mem.writes).toEqual([]); expect(io.pool).not.toHaveBeenCalled(); });
  it("same PROCESSING must not manufacture a new container timestamp/revision", async () => { const before = structuredClone(mem.rows); await call({ status: "PROCESSING" }); expect(mem.rows).toEqual(before); expect(mem.writes).toEqual([]); });
  it("legacy unchanged cost/weight/cbm/date and blank adjustment note preserves metadata", async () => { const before = structuredClone(mem.rows); await call({ status: "SHIPPED", totalCost: 38450, totalWeight: 1404, totalCbm: 5.98, containerDate: "2026-11-24", feeAdjustNote: "" }); unchangedFinancial(before); expect(mem.rows.shipments[0].revision).toBe(5); });
  it("same historical non-exact-real cost is metadata not a new monetary adjustment", async () => { mem.rows.shipments[0].totalCost = 38450.1; mem.rows.payments[0].amount = "38450.10"; await call({ status: "SHIPPED", totalCost: 38450.1 }); expect(mem.rows.shipments[0].totalCost).toBe(38450.1); expect(mem.rows.payments[0].amount).toBe("38450.10"); });
  it("true price change on paid logistics remains blocked", async () => { const before = structuredClone(mem.rows); await expect(call({ totalCost: 38400, feeAdjustNote: "Synthetic real change" })).rejects.toThrow(); expect(mem.rows).toEqual(before); expect(mem.writes).toEqual([]); });
  it("mixed true price and logistics remains blocked", async () => { const before = structuredClone(mem.rows); await expect(call({ status: "SHIPPED", totalCost: 38400, feeAdjustNote: "Synthetic mixed" })).rejects.toThrow("分開"); expect(mem.rows).toEqual(before); });
  it("stale revision remains blocked", async () => { const before = structuredClone(mem.rows); await expect(call({ status: "SHIPPED", expectedRevision: 3 })).rejects.toThrow("REVISION_CONFLICT"); expect(mem.rows).toEqual(before); });
  it("completed shipment remains immutable", async () => { mem.rows.shipments[0].completedAt = at; const before = structuredClone(mem.rows); await expect(call({ status: "SHIPPED" })).rejects.toThrow("SHIPMENT_ALREADY_COMPLETED"); expect(mem.rows).toEqual(before); });
  it("source owner mismatch is not relaxed", async () => { mem.rows.packages[0].userId = 9999; const before = structuredClone(mem.rows); await expect(call({ status: "SHIPPED" })).rejects.toThrow("SOURCE_EVIDENCE_REQUIRED"); expect(mem.rows).toEqual(before); });
  it("warehouse mismatch is not relaxed", async () => { mem.rows.packages[0].warehouseId = 2; const before = structuredClone(mem.rows); await expect(call({ status: "SHIPPED" })).rejects.toThrow(); expect(mem.rows).toEqual(before); });
  it.each(["UNKNOWN", "DISPATCHING"])("unresolved refund %s still blocks minimal and legacy inputs", async state => { mem.rows.payments[0].ecpayResponse = { piggyRefundV1: { version: 1, intents: [{ state, operationKey: "synthetic_refund_001", requestHash: "a".repeat(64), paymentId: 9182, ownerId: 9100, merchantTradeNo: "SYNTHETIC", providerTradeNo: "SYNTHETIC_PROVIDER", reservedAt: at.toISOString(), paidMoneyCents: 3845000, amountMoneyCents: 10000, priorRefundedMoneyCents: 0, priorMainMoneyCents: 0, mainMoneyCents: null, decisionReference: "synthetic" }] } }; const before = structuredClone(mem.rows); for (const patch of [{ status: "SHIPPED" }, { status: "SHIPPED", totalCost: 38450 }]) { await expect(call(patch)).rejects.toThrow("REFUND_RECONCILIATION_REQUIRED"); expect(mem.rows).toEqual(before); } });
  it("notification failure rolls real writer back", async () => { mem.failTable = "notifications"; const before = structuredClone(mem.rows); await expect(call({ status: "SHIPPED" })).rejects.toThrow("SYNTHETIC_LATE_FAILURE"); expect(mem.rows).toEqual(before); expect(mem.writes).toEqual([]); });
});

describe("minimal same-state edits and legacy batch route", () => {
  it.each([{ adminNote: "synthetic new note" }, { status: "PROCESSING", adminNote: "synthetic new note", totalCost: 38450, totalWeight: 1404, totalCbm: 5.98 }])("same PROCESSING note-only %j does not invoke price adjustment or rewrite date", async patch => { const before = structuredClone(mem.rows); await call(patch); expect(mem.rows.shipments[0]).toMatchObject({ status: "PROCESSING", revision: 5, adminNote: "synthetic new note" }); expect(mem.rows.shipment_status_events).toEqual([]); unchangedFinancial(before); });
  it.each([{ containerDate: "2026-11-25" }, { status: "PROCESSING", containerDate: "2026-11-25", totalCost: 38450 }])("explicit same-state date-only %j is real change, not manufactured cost", async patch => { const payment = structuredClone(mem.rows.payments); await call(patch); expect(mem.rows.shipments[0]).toMatchObject({ status: "PROCESSING", revision: 5, containerDate: new Date("2026-11-25T00:00:00Z"), totalCost: 38450, originalFee: null, feeAdjustNote: "original fee note", loadingDate: null }); expect(mem.rows.shipment_status_events).toEqual([]); expect(mem.rows.payments).toEqual(payment); expect(mem.locks).toContain("payments:update"); });
  it("batch mixed valid/invalid/missing rows returns each safe failure and preserves successful row", async () => { mem.rows.shipments.push({ ...fixture(), id: 9668, status: "SHIPPED" }); const result = await routes.createCaller(ctx).admin.shipments.batchUpdateStatus({ ids: [9667, 9668, 9999], status: "CUSTOMS_INSPECTION" }); expect(result).toMatchObject({ updated: 1, skipped: 2 }); expect(result.failures.map(f => [f.id, f.code])).toEqual([[9668, "BAD_REQUEST"], [9999, "NOT_FOUND"]]); expect(result.failures[0].message).toContain("跳站"); expect(mem.rows.shipments[0].status).toBe("CUSTOMS_INSPECTION"); });
  it("batch warehouse validation failure is per-row and SQL/errors never exposed", async () => { mem.rows.packages[0].warehouseId = 2; const result = await routes.createCaller(ctx).admin.shipments.batchUpdateStatus({ ids: [9667], status: "SHIPPED" }); expect(result).toMatchObject({ updated: 0, skipped: 1 }); expect(result.failures[0].message).toBe("包裹倉庫不同或尚未確認，請聯絡客服確認"); io.withTransaction.mockRejectedValueOnce(new Error("postgresql://private:password@secret SELECT * FROM shipments")); mem.rows.packages[0].warehouseId = 1; const opaque = await routes.createCaller(ctx).admin.shipments.batchUpdateStatus({ ids: [9667], status: "SHIPPED" }); expect(opaque.failures[0]).toMatchObject({ code: "OPERATION_UNCONFIRMED" }); expect(JSON.stringify(opaque)).not.toMatch(/password|SELECT|postgresql/); });
  it("batch same PROCESSING cannot overwrite original date", async () => { await routes.createCaller(ctx).admin.shipments.batchUpdateStatus({ ids: [9667], status: "PROCESSING", containerDate: "2026-11-25" }); expect(mem.rows.shipments[0].containerDate).toEqual(at); expect(mem.rows.shipment_status_events).toEqual([]); });
  it("batch cannot approve payment or cancel", async () => { mem.rows.shipments[0].status = "AWAITING_REVIEW"; const before = structuredClone(mem.rows); const result = await routes.createCaller(ctx).admin.shipments.batchUpdateStatus({ ids: [9667], status: "PENDING" }); expect(result).toMatchObject({ updated: 0, skipped: 1 }); expect(mem.rows).toEqual(before); await expect(routes.createCaller(ctx).admin.shipments.batchUpdateStatus({ ids: [9667], status: "CANCELLED" as any })).rejects.toThrow(); });
});

// Anonymous equivalents of the two original review transaction shapes. No formal IDs/data.
function originalReviewShape(gap: number, parcelCount = 1) {
  const approvedAt = new Date(at.getTime() + 1000), paidAt = new Date(approvedAt.getTime() + gap), reviewedAt = new Date(paidAt.getTime() + 10);
  Object.assign(mem.rows.shipments[0], { status: "PENDING", revision: 3, containerDate: null, packageCount: parcelCount, paymentProof: "https://example.invalid/synthetic-proof.jpg" });
  mem.rows.payments[0].paymentDate = paidAt;
  mem.rows.packages = Array.from({ length: parcelCount }, (_, i) => ({ id: 91454 + i, trackingNumber: `SYNTH-PARCEL-${i}`, userId: 9100, warehouseId: 1, shipmentId: 9667, status: "SHIPPED", sourceOrderId: null, sourceOrderItemId: null, claimReviewStatus: null }));
  mem.rows.shipment_boxes = Array.from({ length: 4 }, (_, i) => ({ id: 9200 + i, shipmentId: 9667, packageId: mem.rows.packages[i % parcelCount].id, sourceBoxNumber: i + 1, shipmentBoxNo: `SYNTH-BOX-${i + 1}` }));
  mem.rows.payment_proof_events = [
    { id: 801, shipmentId: 9667, eventType: "SUBMITTED", proofUrl: mem.rows.shipments[0].paymentProof, actorUserId: 9100, operationKey: "synthetic_submission_001", requestHash: "a".repeat(64), createdAt: at },
    { id: 802, shipmentId: 9667, eventType: "APPROVED", proofUrl: mem.rows.shipments[0].paymentProof, actorUserId: 9090, operationKey: "synthetic_approval_001", requestHash: proofPayloadHash({ actorId: 9090, payload: { type: "APPROVED", id: 9667, expectedRevision: 2, expectedProofEventId: 801 } }), createdAt: approvedAt },
  ];
  mem.rows.shipment_status_events = [{ id: 803, shipmentId: 9667, userId: 9100, action: "STATUS_CHANGE", source: "admin_payment_review", previousStatus: "AWAITING_REVIEW", status: "PENDING", actorUserId: 9090, shipmentRevision: 3, createdAt: reviewedAt }];
}
const depart = (patch: Row = {}) => call({ expectedRevision: 3, status: "PROCESSING", ...patch });
const matchReview = () => hasOriginalReviewedShipmentPayment(mem.rows.shipments[0] as any, mem.rows.payments as any, mem.rows.payment_proof_events as any, mem.rows.shipment_status_events as any);
function originalTask() {
  const s = mem.rows.shipments[0], parcels = mem.rows.packages, boxes = mem.rows.shipment_boxes;
  return { shipmentId: s.id, shipmentNo: s.shipmentNo, ownerId: s.userId, warehouseId: s.warehouseId, parentRevision: s.revision, revision: 1, snapshotHash: proofPayloadHash({ ownerId: s.userId, warehouseId: s.warehouseId, parcels: parcels.map(p => ({ id: p.id, trackingNumber: p.trackingNumber })), boxes: boxes.map(b => ({ id: b.id, packageId: b.packageId, sourceBoxNumber: b.sourceBoxNumber, label: b.shipmentBoxNo })) }), state: "COMPLETED", completedAt: at.toISOString(), completedBy: 9090, createdAt: at.toISOString(), createdBy: 9090, boxes: boxes.map(b => ({ boxId: b.id, packageId: b.packageId, sourceBoxNumber: b.sourceBoxNumber, label: b.shipmentBoxNo, trackingNumber: parcels.find(p => p.id === b.packageId)!.trackingNumber, state: "CONFIRMED", method: "SCAN", actorId: 9090, checkedAt: at.toISOString(), reason: null })) };
}
async function rejectedDeparture(message?: string, patch: Row = {}) {
  const before = structuredClone(mem.rows), t = structuredClone(mem.picking);
  if (message) await expect(depart(patch)).rejects.toThrow(message); else await expect(depart(patch)).rejects.toThrow();
  expect(mem.rows).toEqual(before); expect(mem.picking).toEqual(t); expect(mem.writes).toEqual([]); expect(io.pool).not.toHaveBeenCalled();
}
describe("original reviewed PENDING departure compatibility actual router", () => {
  it.each([[15, 1], [0, 3]])("review gap %sms / %s parcels commits logistics without fake picking/payment/source writes", async (gap, parcels) => {
    originalReviewShape(gap, parcels); const before = structuredClone(mem.rows);
    expect(matchReview()).toBe(true); await depart();
    expect(mem.rows.shipments[0]).toMatchObject({ status: "PROCESSING", revision: 4, totalCost: 38450 });
    for (const table of ["payments", "packages", "shipment_boxes", "payment_proof_events", "bank_transfers"]) expect(mem.rows[table]).toEqual(before[table]);
    expect(mem.rows.shipment_status_events).toHaveLength(2); expect(mem.rows.notifications).toHaveLength(1); expect(mem.picking).toBeNull();
    expect(mem.rawQueries.some(q => /^\s*(INSERT|UPDATE)\b/i.test(q))).toBe(false); expect(io.pool).not.toHaveBeenCalled();
  });
  it("batch uses same departure guard and returns paid-only failure while committing genuine reviewed row", async () => {
    originalReviewShape(15); mem.rows.shipments.push({ ...fixture(), id: 9668, status: "PENDING", containerDate: null });
    mem.rows.packages.push({ ...mem.rows.packages[0], id: 91555, shipmentId: 9668 });
    mem.rows.payments.push({ ...mem.rows.payments[0], id: 9199, relatedId: 9668 });
    const result = await routes.createCaller(ctx).admin.shipments.batchUpdateStatus({ ids: [9667, 9668], status: "PROCESSING" });
    expect(result).toMatchObject({ updated: 1, skipped: 1 }); expect(result.failures[0].id).toBe(9668); expect(mem.rows.shipments[0].status).toBe("PROCESSING"); expect(mem.rows.shipments[1].status).toBe("PENDING"); expect(mem.picking).toBeNull();
  });
  it.each(["hash", "actor", "revision", "source", "previous", "URL", "submitted", "late-payment", "early-payment", "missing-approval", "later-rejection"])("conflicting original review %s remains blocked", async kind => {
    originalReviewShape(15); const proof = mem.rows.payment_proof_events[1], event = mem.rows.shipment_status_events[0];
    if (kind === "hash") proof.requestHash = "f".repeat(64); if (kind === "actor") event.actorUserId = 9999; if (kind === "revision") event.shipmentRevision = 2;
    if (kind === "source") event.source = "admin_update"; if (kind === "previous") event.previousStatus = "PENDING_PAYMENT"; if (kind === "URL") proof.proofUrl = "https://example.invalid/other";
    if (kind === "submitted") mem.rows.payment_proof_events[0].id = 799; if (kind === "late-payment") mem.rows.payments[0].paymentDate = new Date(event.createdAt.getTime() + 1); if (kind === "early-payment") mem.rows.payments[0].paymentDate = new Date(proof.createdAt.getTime() - 1);
    if (kind === "missing-approval") mem.rows.payment_proof_events.pop(); if (kind === "later-rejection") mem.rows.payment_proof_events.push({ ...proof, id: 804, eventType: "REJECTED" });
    expect(matchReview()).toBe(false); await rejectedDeparture("尚未取得原核款證據");
  });
  it("equal timestamp alone cannot hide a corrupted original review hash", async () => { originalReviewShape(0); mem.rows.payment_proof_events[1].requestHash = "f".repeat(64); await rejectedDeparture("尚未取得原核款證據"); });
  it.each([null, "0", "0.00"])("refund %s is exact zero and preserves old manual evidence", async refund => {
    originalReviewShape(15); mem.rows.payments[0].refundAmount = refund;
    const audits = [{ action: "UPDATE_PAYMENT_STATUS", targetId: "9182", details: "status:paid", userId: 9090, createdAt: mem.rows.payments[0].paymentDate }];
    expect(hasFullManualShipmentPayment(mem.rows.shipments[0] as any, mem.rows.payments as any, [], audits as any)).toBe(true); await depart();
  });
  it.each(["0.01", "-1", "NaN", "0.001"])("real or invalid refund %s is blocked", async refund => { originalReviewShape(15); mem.rows.payments[0].refundAmount = refund; await rejectedDeparture(); });
  it.each(["pending", "refunded"])("true payment status %s still blocks", async status => { originalReviewShape(15); mem.rows.payments[0].status = status; await rejectedDeparture("完整核款紀錄"); });
  it.each(["amount", "surcharge", "payment-owner", "extra-payment"])("payment mismatch %s still blocks", async kind => { originalReviewShape(15); if (kind === "amount") mem.rows.payments[0].amount = "38449.99"; if (kind === "surcharge") mem.rows.shipments[0].paymentSurcharge = "0.01"; if (kind === "payment-owner") mem.rows.payments[0].userId = 9999; if (kind === "extra-payment") mem.rows.payments.push({ ...mem.rows.payments[0], id: 9199, status: "pending" }); await rejectedDeparture(); });
  it.each(["owner", "warehouse", "missing-boxes", "foreign-box", "duplicate-label", "claim", "DELIVERED", "CANCELLED"])("original source %s still blocks without source repair", async kind => {
    originalReviewShape(15); if (kind === "owner") mem.rows.packages[0].userId = 9999; if (kind === "warehouse") mem.rows.packages[0].warehouseId = 2;
    if (kind === "missing-boxes") mem.rows.shipment_boxes = []; if (kind === "foreign-box") mem.rows.shipment_boxes[0].packageId = 9999; if (kind === "duplicate-label") mem.rows.shipment_boxes[1].shipmentBoxNo = mem.rows.shipment_boxes[0].shipmentBoxNo; if (kind === "claim") mem.rows.packages[0].claimReviewStatus = "pending_review"; if (["DELIVERED", "CANCELLED"].includes(kind)) mem.rows.packages[0].status = kind; await rejectedDeparture();
  });
  it.each(["OPEN", "MISSING", "snapshot", "owner", "unconfirmed"])("existing picking %s still blocks", async kind => {
    originalReviewShape(15); mem.picking = originalTask(); if (kind === "OPEN") mem.picking.state = "OPEN"; if (kind === "MISSING") mem.picking.boxes[0].state = "MISSING"; if (kind === "snapshot") mem.picking.snapshotHash = "f".repeat(64); if (kind === "owner") mem.picking.ownerId = 9999; if (kind === "unconfirmed") mem.picking.boxes[0].actorId = null; await rejectedDeparture();
  });
  it("existing OPEN task cannot be bypassed by an original loading date", async () => { originalReviewShape(15); mem.rows.shipments[0].loadingDate = at; mem.picking = originalTask(); mem.picking.state = "OPEN"; await rejectedDeparture("揀貨尚未全部完成"); });
  it("completed original task permits departure and remains immutable", async () => { originalReviewShape(15); mem.picking = originalTask(); const t = structuredClone(mem.picking); await depart(); expect(mem.picking).toEqual(t); });
  it("same-state first loading date checks payment and existing picking", async () => { originalReviewShape(15); mem.picking = originalTask(); mem.picking.state = "OPEN"; await rejectedDeparture("揀貨尚未全部完成", { status: "PENDING", loadingDate: "2026-11-25" }); });
  it("task lookup failure is not mistaken for no task", async () => { originalReviewShape(15); mem.taskQueryFailure = true; await rejectedDeparture("TASK_QUERY_FAILED"); });
  it.each(["inactive-user", "inactive-warehouse", "wrong-scope"])("departure permission %s still rejects", async kind => { originalReviewShape(15); if (kind === "inactive-user") mem.rows.users[1].isActive = false; if (kind === "inactive-warehouse") mem.rows.warehouses[0].isActive = false; if (kind === "wrong-scope") Object.assign(mem.rows.users[1], { role: "user", permissions: ["shipments", "warehouse_scope:2"] }); await rejectedDeparture(); });
  it("stale CAS and late notification failure leave original review untouched", async () => { originalReviewShape(15); await rejectedDeparture("REVISION_CONFLICT", { expectedRevision: 2 }); mem.failTable = "notifications"; await rejectedDeparture("SYNTHETIC_LATE_FAILURE"); });
  it("picking detail can read real SHIPPED parcel originals without creating tasks", async () => { originalReviewShape(15); const service = createWarehouseCompletionService({ transaction: fn => mem.transaction(fn) }); const result = await service.detail(9090, { shipmentId: 9667, warehouseId: 1 }); expect(result).toMatchObject({ task: null, boxCount: 4 }); expect(mem.writes).toEqual([]); });
  it("dispatch compatibility does not relax strict shipment completion proof timestamps", () => { originalReviewShape(15); expect(matchReview()).toBe(true); expect(hasFullOriginalShipmentPayment(mem.rows.shipments[0] as any, mem.rows.payments as any, mem.rows.payment_proof_events as any)).toBe(false); });
  it.each(["loadingDate", "containerDate"])("date-only reviewed PENDING %s is persisted without changing status or financial/source rows", async field => {
    originalReviewShape(15); const before = structuredClone(mem.rows);
    await call({ expectedRevision: 3, [field]: "2026-11-25" });
    expect(mem.rows.shipments[0]).toMatchObject({ status: "PENDING", revision: 4, [field]: new Date("2026-11-25T00:00:00Z") });
    for (const table of ["payments", "packages", "shipment_boxes", "payment_proof_events", "bank_transfers", "shipment_status_events", "notifications", "notification_outbox"]) expect(mem.rows[table]).toEqual(before[table]);
    expect(mem.picking).toBeNull();
  });
  it.each(["loadingDate", "containerDate"])("date-only PENDING %s cannot bypass an existing OPEN picking task", async field => {
    originalReviewShape(15); mem.picking = originalTask(); mem.picking.state = "OPEN";
    await rejectedDeparture("揀貨尚未全部完成", { status: "PENDING", [field]: "2026-11-25" });
  });
  it("original APPROVED event cannot authorize dispatch without an actual payment row", async () => {
    originalReviewShape(15); mem.rows.payments = []; await rejectedDeparture("尚未取得原核款證據");
  });
});

afterEach(() => {
  expect(mem.rows.cash_wallet_operations).toEqual([]);
  expect(mem.writes).not.toContain("cash_wallet_operations");
});

describe("strict NONE cash read fixture for the original warehouse router", () => {
  it("real cashWallet reader sees no cash operations and preserves the original status events", async () => {
    originalReviewShape(15);
    const before = structuredClone(mem.rows);
    const funding = await readShipmentCashFundingTx(mem as any, mem.rows.shipments[0] as any, mem.rows.payments as any);
    expect(funding).toEqual({ kind: "NONE", feeCents: "3845000", transferCents: "3845000" });
    expect(await mem.select().from(shipmentStatusEvents).where(eq(shipmentStatusEvents.shipmentId, 9667))).toEqual(before.shipment_status_events);
    expect(mem.rows).toEqual(before);
    expect(mem.writes).toEqual([]);
    expect(mem.locks).toEqual([]);
  });
  it("only the genuine cash table is accepted; unknown and same-name substitutes still throw", async () => {
    expect(await mem.select().from(cashWalletOperations)).toEqual([]);
    expect(() => mem.select().from(pgTable("cash_wallet_operations", {}))).toThrow("UNSCRIPTED_TABLE:cash_wallet_operations");
    expect(() => mem.select().from(pgTable("unknown_cash_table", {}))).toThrow("UNSCRIPTED_TABLE:unknown_cash_table");
    expect(mem.writes).toEqual([]);
  });
  it.each(["insert", "update"])("cash %s remains forbidden inside a real Memory transaction", async kind => {
    const before = structuredClone(mem.rows);
    await expect(mem.transaction(async (tx: MemoryTx) => {
      if (kind === "insert") await tx.insert(cashWalletOperations).values({});
      else await tx.update(cashWalletOperations).set({ amountCents: 1n }).where(eq(cashWalletOperations.shipmentId, 9667));
    })).rejects.toThrow("READ_ONLY_CASH_TABLE");
    expect(mem.rows).toEqual(before);
    expect(mem.writes).toEqual([]);
    expect(mem.active).toBe(false);
  });
  it("an orphan cash event fails real funding validation rather than being hidden as NONE", async () => {
    originalReviewShape(15);
    mem.rows.shipment_status_events.push({ id: 804, shipmentId: 9667, action: "CASH_APPLIED" });
    const before = structuredClone(mem.rows);
    await expect(readShipmentCashFundingTx(mem as any, mem.rows.shipments[0] as any, mem.rows.payments as any)).rejects.toThrow("CASH_FUNDING_EVIDENCE_INVALID");
    expect(mem.rows).toEqual(before);
    expect(mem.writes).toEqual([]);
  });
});
