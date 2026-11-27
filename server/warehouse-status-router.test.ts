import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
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
    users: [{ id: 9100, lineUserId: null }],
    shipment_status_events: [], notifications: [], notification_outbox: [], activity_logs: [], invoices: [], bank_transfers: [], payment_proof_events: [],
  };
  writes: string[] = []; locks: string[] = []; active = false; failTable = "";
  table(t: any) { const name = getTableName(t); if (!Object.hasOwn(this.rows, name)) throw new Error(`UNSCRIPTED_TABLE:${name}`); return name; }
  matches(row: Row, condition?: SQL) {
    if (!condition) return true;
    const q = dialect.sqlToQuery(condition);
    if (!/^[\s\w".$(),>=]+$/.test(q.sql)) throw new Error(`UNSCRIPTED_SQL:${q.sql}`);
    const expression = q.sql.replace(/"[^\"]+"\."([^\"]+)"/g, (_, field) => `r[${JSON.stringify(field)}]`).replace(/\$(\d+)/g, (_, n) => `p[${Number(n) - 1}]`).replace(/\bis null\b/gi, "=== null").replace(/\band\b/gi, "&&").replace(/\bor\b/gi, "||").replace(/(?<![<>!=])=(?!=)/g, "===").replace(/(r\["[^\"]+"\])\s+in\s*\(([^)]+)\)/gi, "[$2].includes($1)");
    return !!Function("r", "p", `return (${expression})`)(row, q.params);
  }
  select(projection?: Row) {
    let name = "", condition: SQL | undefined, limit: number | undefined;
    const q: any = { from: (t: any) => { name = this.table(t); return q; }, where: (s: SQL) => { condition = s; return q; }, orderBy: () => q, limit: (n: number) => { limit = n; return q; }, for: (mode: string) => { if (!this.active || !["update", "share"].includes(mode)) throw new Error("LOCK_OUTSIDE_TRANSACTION"); this.locks.push(`${name}:${mode}`); return q; }, then: (resolve: any, reject: any) => Promise.resolve().then(() => { let rows = this.rows[name].filter(r => this.matches(r, condition)); if (limit !== undefined) rows = rows.slice(0, limit); return structuredClone(projection ? rows.map(r => Object.fromEntries(Object.keys(projection).map(k => [k, r[k]]))) : rows); }).then(resolve, reject) };
    return q;
  }
  mutation(name: string, run: () => Row[]) {
    let result: Row[] | undefined;
    const execute = () => { if (!this.active) throw new Error("WRITE_OUTSIDE_TRANSACTION"); if (result) return structuredClone(result); if (this.failTable === name) throw new Error("SYNTHETIC_LATE_FAILURE"); this.writes.push(name); result = run(); return structuredClone(result); };
    return { returning: () => Promise.resolve().then(execute), then: (resolve: any, reject: any) => Promise.resolve().then(execute).then(resolve, reject) };
  }
  update(t: any) { const name = this.table(t); return { set: (patch: Row) => ({ where: (condition: SQL) => this.mutation(name, () => this.rows[name].filter(r => this.matches(r, condition)).map(r => Object.assign(r, structuredClone(patch)))) }) }; }
  insert(t: any) { const name = this.table(t); return { values: (data: Row) => this.mutation(name, () => { const row = { id: this.rows[name].length + 1, ...structuredClone(data) }; this.rows[name].push(row); return [row]; }) }; }
  async transaction(fn: any) { if (this.active) throw new Error("NESTED_TX_FORBIDDEN"); const before = structuredClone(this.rows), writes = this.writes.length; this.active = true; try { return await fn(this); } catch (e) { this.rows = before; this.writes.splice(writes); throw e; } finally { this.active = false; } }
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
