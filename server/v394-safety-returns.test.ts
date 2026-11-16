import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { TrpcContext } from "./_core/context";
import type { Tx } from "./services/mallCore";
import type { MallOrder, MallOrderItem, MallReturn } from "../drizzle/schema";
import type { MallInvoiceIntentPayload } from "../shared/mallV397Invoice";
import type { MallAllowanceBody } from "./services/mallInvoiceAllowance";
import { invoicePayloadHash } from "./services/mallInvoiceSnapshot";
const m = vi.hoisted(() => {
  const forbidden = () => { throw new Error("UNMATCHED_RETURNS_DB_OR_PROVIDER_MOCK_FORBIDDEN"); };
  return { forbidden, getDb: vi.fn(forbidden), withTransaction: vi.fn<(fn: (tx: import("./services/mallCore").Tx) => Promise<unknown>) => Promise<unknown>>(forbidden), provider: vi.fn(forbidden) };
});
// Complete absolute .ts module identity; no importOriginal/importActual DB fallback.
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => ({ getDb: m.getDb, withTransaction: m.withTransaction, getUserPermissions: m.forbidden }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/amego.ts", () => ({ issueMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); }, queryMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); }, voidMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); }, allowanceMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); }, issueInvoice: m.provider, queryInvoice: m.provider, voidInvoice: m.provider, issueAllowance: m.provider, isAmegoSuccess: m.forbidden, isAmegoAllowanceSuccess: (r: { code?: number; data?: Array<{ allowance_number?: string }> }) => r?.code === 0 && !!r.data?.[0]?.allowance_number, getAllowanceNumber: (r: { data?: Array<{ allowance_number?: string }> }) => r?.data?.[0]?.allowance_number ?? null }));
import { getDb, withTransaction } from "/home/ubuntu/piggy-code-review/server/db.ts";
import { reviewReturn, recordRefund } from "/home/ubuntu/piggy-code-review/server/services/mallReturns.ts";
import { voidMallInvoice, allowanceMallInvoice } from "/home/ubuntu/piggy-code-review/server/services/mallInvoiceAdjustments.ts";
import { lockShipmentWarehousePackages } from "/home/ubuntu/piggy-code-review/server/services/warehouses.ts";
import { mallAdminRouter } from "/home/ubuntu/piggy-code-review/server/routers/mallAdmin.ts";
import { assertCanReviewReturn } from "../shared/mall";
const dialect = new PgDialect();
type Row = Record<string, unknown>;
type Table = Parameters<typeof getTableName>[0];
class MemoryDb {
  rows: Record<string, Row[]> = Object.fromEntries(["mall_invoice_intents", "mall_orders", "mall_order_items", "mall_payments", "mall_returns", "mall_skus", "mall_fulfillment_groups", "packages", "warehouses", "invoices", "invoice_allowances", "mall_order_events", "notifications", "users", "notification_outbox"].map(t => [t, []]));
  calls: string[] = [];
  failNextTable: string | null = null;
  private tail = Promise.resolve();
  table(t: Table) { const name = getTableName(t); if (!this.rows[name]) throw new Error(`UNSUPPORTED_TABLE:${name}`); return name; }
  matches(row: Row, condition?: SQL) {
    if (!condition) return true;
    const q = dialect.sqlToQuery(condition);
    let expression = q.sql.replace(/"[^"]+"\."([^"]+)"/g, (_, field) => `r[${JSON.stringify(field)}]`).replace(/\$(\d+)/g, (_, n) => `p[${Number(n)-1}]`);
    expression = expression.replace(/(r\["[^"]+"\])\s+in\s+\(([^)]+)\)/gi, (_, field, values) => `[${values}].includes(${field})`).replace(/\bAND\b/gi, "&&").replace(/\bOR\b/gi, "||").replace(/<>/g, "!==").replace(/(?<![<>!=])=(?!=)/g, "===");
    try { return !!Function("r", "p", `return (${expression})`)(row, q.params); } catch { throw new Error(`UNSUPPORTED_SQL:${q.sql}`); }
  }
  select(projection?: Row) {
    let table = "", condition: SQL | undefined;
    const chain = { from: (t: Table) => { table = this.table(t); return chain; }, where: (c: SQL) => { condition = c; return chain; }, orderBy: (..._: unknown[]) => chain, limit: (_: number) => chain,
      for: (mode: string) => { this.calls.push(`lock:${table}:${mode}`); return chain; },
      then: <T = Row[], R = never>(resolve?: ((rows: Row[]) => T | PromiseLike<T>) | null, reject?: ((error: unknown) => R | PromiseLike<R>) | null) => Promise.resolve().then(() => { this.calls.push(`select:${table}`); return this.rows[table].filter(row => this.matches(row, condition)).map(row => projection ? Object.fromEntries(Object.keys(projection).map(key => [key, row[key]])) : structuredClone(row)); }).then(resolve, reject) };
    return chain;
  }
  mutation(table: string, apply: () => Row[]) {
    let result: Row[] | undefined;
    const run = () => { if (result) return structuredClone(result); if (this.failNextTable === table) { this.failNextTable = null; throw new Error("FAKE_LOCAL_WRITE_FAILURE"); } this.calls.push(`write:${table}`); result = apply(); return structuredClone(result); };
    const chain = { returning: () => Promise.resolve().then(run), onConflictDoNothing: () => chain, then: <T = Row[], R = never>(r?: ((rows: Row[]) => T | PromiseLike<T>) | null, e?: ((error: unknown) => R | PromiseLike<R>) | null) => Promise.resolve().then(run).then(r, e) }; return chain;
  }
  insert(t: Table) {
    const table = this.table(t);
    return { values: (value: Row) => this.mutation(table, () => {
      if (table === "mall_order_events" && this.rows[table].some(r => r.dedupeKey === value.dedupeKey && r.orderId === value.orderId)) return [];
      const row = { id: Math.max(0, ...this.rows[table].map(r => Number(r.id))) + 1, allowanceNumber: null, createdAt: new Date(), ...structuredClone(value) };
      this.rows[table].push(row); return [row];
    }) };
  }
  update(t: Table) {
    const table = this.table(t);
    return { set: (fields: Row) => ({ where: (condition: SQL) => this.mutation(table, () => this.rows[table].filter(r => this.matches(r, condition)).map(row => {
      for (const [key, value] of Object.entries(fields)) {
        if (value instanceof SQL) {
          const query = dialect.sqlToQuery(value);
          if (!/"revision" \+ 1$/.test(query.sql)) throw new Error(`UNSUPPORTED_UPDATE_SQL:${query.sql}`);
          row[key] = Number(row[key]) + 1;
        } else row[key] = structuredClone(value);
      }
      return row;
    })) }) };
  }
  async transaction<T>(fn: (tx: Tx) => Promise<T>) {
    let release!: () => void; const previous = this.tail; this.tail = new Promise<void>(r => { release = r; }); await previous;
    const before = structuredClone(this.rows);
    try { return await fn(this as unknown as Tx); } catch (error) { this.rows = before; throw error; } finally { release(); }
  }
}
let db: MemoryDb;
const date = new Date("2026-01-01T00:00:00Z");
const warehouse = { id: 7, code: "TEST", name: "測試倉", recipient: "測試", phone: "測試", postalCode: "測試", address: "測試", isActive: true, isDefault: true, revision: 1, createdAt: date, updatedAt: date };
const snapshot = { productName: "測試商品", skuCode: "TEST-SKU", color: "藍", size: "", style: "", imageUrl: null, warehousePrice: "200.00", directPrice: "200.00", unitPrice: "200.00", currency: "TWD", warehouse, recipient: { name: "測試", phone: "測試", address: "測試" }, invoice: { type: "PERSONAL", taxId: "", invoiceTitle: "", email: "" } };
function seed(issued = false) {
  db.rows.mall_orders.push({ id: 1, userId: 11, status: "RETURN_REQUESTED", paymentStatus: "APPROVED", amount: "400.00", currency: "TWD", invoiceStatus: issued ? "ISSUED" : "NONE", invoiceId: issued ? 9 : null, invoiceNumber: issued ? "AB12345678" : null, invoiceRequestKey: issued ? "MALL-1" : null, revision: 1, createdAt: date, updatedAt: date });
  db.rows.mall_returns.push({ id: 1, orderId: 1, userId: 11, status: "APPROVED", reason: "測試退貨", reviewReason: "已核准", reviewedBy: 99, requestedAt: date, reviewedAt: date, receivedAt: null, receivedItemIds: [], restockedItemIds: [], refundedAmount: null, bankReference: null, refundedAt: null, createdAt: date, updatedAt: date });
  db.rows.mall_payments.push({ id: 1, orderId: 1, userId: 11, purpose: "BASE", status: "APPROVED", amount: "400.00", reviewedAt: date });
  db.rows.mall_fulfillment_groups.push({ id: 1, orderId: 1, deliveryMode: "WAREHOUSE", warehouseId: 7, status: "FULFILLED", warehouseSnapshot: warehouse, saleMode: "IN_STOCK" });
  db.rows.mall_skus.push({ id: 1, stockOnHand: 8, stockReserved: 0, preorderLimit: 10, preorderReserved: 0, revision: 3 });
  db.rows.warehouses.push(structuredClone(warehouse));
  db.rows.users.push({ id: 11, lineUserId: null });
  for (const id of [1, 2]) {
    db.rows.mall_order_items.push({ id, orderId: 1, groupId: 1, skuId: 1, productId: 1, quantity: 1, deliveryMode: "WAREHOUSE", warehouseId: 7, saleMode: "IN_STOCK", fulfilledAt: date, receivedBackAt: null, restockedAt: null, reservationReleasedAt: null, packageId: 100 + id, trackingNumber: `TEST-TRACK-${id}`, carrier: "TEST", snapshot: structuredClone(snapshot), createdAt: date, updatedAt: date });
    db.rows.packages.push({ id: 100 + id, sourceOrderId: 1, sourceOrderItemId: id, userId: 11, warehouseId: 7, status: "RECEIVED", shipmentId: null, trackingNumber: `TEST-TRACK-${id}`, quantity: 1, productName: snapshot.productName, modelNumber: snapshot.skuCode, spec: "藍", updatedAt: date });
  }
  if (issued) {
    const payload: MallInvoiceIntentPayload = { version: 397, orderId: 1, orderKey: "MALL-1", merchantIdentity: "AMEGO:12345678:f0401-v397", buyerIdentifier: "0000000000", buyerName: "測試", buyerEmail: null, currency: "TWD", totalAmount: "400.00", salesAmount: "400.00", taxAmount: "0.00", items: [1, 2].map(sourceItemId => ({ sourceItemId, sourceGroupId: 1, description: "測試商品", quantity: 1, unitPrice: "200.00", amount: "200.00" })) };
    db.rows.mall_invoice_intents.push({ id: 1, orderId: 1, invoiceId: 9, orderKey: payload.orderKey, merchantIdentity: payload.merchantIdentity, payload, payloadHash: invoicePayloadHash(payload), state: "CONFIRMED", revision: 1 });
  }
  if (issued) db.rows.invoices.push({ id: 9, userId: 11, shipmentId: null, orderId: "MALL-1", invoiceNumber: "AB12345678", status: "issued", totalAmount: "400.00", invoiceDate: date, buyerIdentifier: "0000000000", buyerName: "測試", salesAmount: "400.00", taxAmount: "0.00", amegoResponse: null });
}
const order = () => db.rows.mall_orders[0] as unknown as MallOrder;
const request = () => db.rows.mall_returns[0] as unknown as MallReturn;
const line = (id: number) => db.rows.mall_order_items.find(i => i.id === id)! as unknown as MallOrderItem;
const caller = () => mallAdminRouter.createCaller({ user: { id: 99, role: "admin", email: null }, req: {}, res: {} } as unknown as TrpcContext);
const receive = (ids: number[], reason = "實收測試") => reviewReturn(99, { returnId: 1, approved: true, reason, receivedItemIds: ids });
const refundInput = (ids?: number[]) => ({ returnId: 1, amount: "400.00", bankReference: "TEST-BANK-REF", refundedAt: "2026-01-02T00:00:00Z", ...(ids?.length ? { restockItemIds: ids } : {}) });
async function receivedAll() { await receive([1]); await receive([2]); }
async function unchangedFailure(action: () => Promise<unknown>, message?: string) {
  const before = structuredClone(db.rows);
  if (message) await expect(action()).rejects.toThrow(message); else await expect(action()).rejects.toThrow();
  expect(db.rows).toEqual(before);
}
function officialQuery(changes: Record<string, unknown> = {}) {
  return { code: 0, data: { invoice_number: "AB12345678", invoice_date: "20260101", order_id: "MALL-1", buyer_identifier: "0000000000", buyer_name: "測試", total_amount: 400, sales_amount: 400, tax_amount: 0, invoice_type: "C0401", invoice_status: 99, wait: [], ...changes } };
}
function officialVoid() { return officialQuery({ invoice_type: "C0501" }); }
function confirmedVoid() {
  db.rows.invoices[0].status = "voided";
  db.rows.invoices[0].amegoResponse = { mallFinance: { version: 394, orderKey: "MALL-1", invoiceId: 9, void: { id: "TEST-VOID", state: "CONFIRMED", invoiceNumber: "AB12345678", reason: "測試作廢", result: officialVoid() } } };
}
beforeEach(() => {
  vi.clearAllMocks(); db = new MemoryDb(); m.getDb.mockImplementation(m.forbidden); m.provider.mockImplementation(m.forbidden); m.withTransaction.mockImplementation(fn => db.transaction(fn));
});
afterEach(() => { expect(m.getDb).not.toHaveBeenCalled(); expect(m.provider).not.toHaveBeenCalled(); });
describe("歷史內部 guard：returns safety real services + serialized transaction mock", () => {
  it("current no-refund RPC policy denies admin review/refund at the root", async () => {
    await expect(caller().reviewReturn({ returnId: 1, approved: true, reason: "root deny" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller().recordRefund(refundInput())).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("full absolute .ts mock identities match; unmatched DB/provider/network fail closed", async () => {
    expect(getDb).toBe(m.getDb); expect(withTransaction).toBe(m.withTransaction);
    await expect(Promise.resolve().then(() => fetch("https://forbidden.invalid"))).rejects.toThrow(/(?:VITEST|INTEGRATION)_EXTERNAL_HTTP_FORBIDDEN/);
    expect(Object.keys(process.env).some(k => /^(PG|POSTGRES)/i.test(k) || /DATABASE_URL/.test(k))).toBe(false);
  });
  it("two partial receipts, each replay, then one refund restock each item exactly once", async () => {
    seed(); expect((await receive([1])).status).toBe("APPROVED"); expect(request().receivedAt).toBeNull();
    const firstAt = line(1).receivedBackAt; const revision = order().revision;
    await receive([1]); expect(order().revision).toBe(revision); expect(line(1).receivedBackAt).toEqual(firstAt);
    expect((await receive([2])).status).toBe("RECEIVED"); expect(request().receivedItemIds).toEqual([1, 2]); expect(request().receivedAt).toBeInstanceOf(Date);
    const completedAt = request().receivedAt; await receive([1, 2]); expect(request().receivedAt).toEqual(completedAt);
    const input = refundInput([2, 1]); expect((await recordRefund(99, input)).status).toBe("REFUNDED");
    expect(order().status).toBe("RETURNED"); expect(order().paymentStatus).toBe("REFUNDED"); expect(db.rows.mall_skus[0].stockOnHand).toBe(10);
    const committed = structuredClone(db.rows); await recordRefund(99, input); expect(db.rows).toEqual(committed);
    expect(db.rows.mall_order_events.filter(e => e.type === "REFUND_RECORDED")).toHaveLength(1);
    expect(db.rows.packages.every(p => p.status === "CANCELLED")).toBe(true);
  });
  it("historical legal partial RECEIVED accepts the remaining real receipt and dedupes", async () => {
    seed(); line(1).receivedBackAt = date; request().receivedItemIds = [1]; request().status = "RECEIVED"; request().receivedAt = date;
    expect(() => assertCanReviewReturn("RECEIVED", 1)).not.toThrow();
    await receive([2]); expect(request().status).toBe("RECEIVED"); expect(request().receivedItemIds).toEqual([1, 2]); expect(line(2).receivedBackAt).toBeInstanceOf(Date); expect(request().receivedAt!.getTime()).toBeGreaterThan(date.getTime());
    const before = structuredClone(db.rows); await receive([2]); expect(db.rows).toEqual(before);
  });
  it("shared receive guard permits approved/legacy received batches but preserves terminal and invalid-count guards", () => {
    for (const status of ["APPROVED", "RECEIVED"] as const) {
      expect(() => assertCanReviewReturn(status, 1)).not.toThrow();
      for (const count of [0, -1, 0.5, NaN]) expect(() => assertCanReviewReturn(status, count)).toThrow();
    }
    for (const status of ["REJECTED", "REFUNDED"] as const) expect(() => assertCanReviewReturn(status, 1)).toThrow();
  });
  it("empty restock refund cancels ALL source packages and real shipment transaction guard rejects them", async () => {
    seed(); await receivedAll(); await recordRefund(99, refundInput());
    expect(db.rows.mall_skus[0].stockOnHand).toBe(8); expect(db.rows.mall_order_items.every(i => !i.restockedAt)).toBe(true);
    expect(db.rows.packages.map(p => p.status)).toEqual(["CANCELLED", "CANCELLED"]);
    await unchangedFailure(() => db.transaction(tx => lockShipmentWarehousePackages(tx, [101, 102], 11, 7, 7)), "無法集運");
  });
  it("source ledger itself denies refunded items even if a stale package still says RECEIVED", async () => {
    seed(); await receivedAll(); await recordRefund(99, refundInput()); db.rows.packages[0].status = "RECEIVED";
    await unchangedFailure(() => db.transaction(tx => lockShipmentWarehousePackages(tx, [101], 11, 7)), "無法作業");
  });
  it("one selected restock still cancels both source parcels, without restocking the unchecked item", async () => {
    seed(); await receivedAll(); await recordRefund(99, refundInput([1]));
    expect(db.rows.mall_skus[0].stockOnHand).toBe(9); expect(line(1).restockedAt).toBeInstanceOf(Date); expect(line(2).restockedAt).toBeNull();
    expect(db.rows.packages.every(p => p.status === "CANCELLED")).toBe(true);
  });
  it("mixed shipped/unfulfilled cancellation waits only for shipped receipt and releases reservation exactly once", async () => {
    seed(); line(2).fulfilledAt = null; line(2).packageId = null; db.rows.packages.pop(); db.rows.mall_skus[0].stockReserved = 1;
    await receive([1]); expect(request().status).toBe("RECEIVED");
    await recordRefund(99, refundInput([1, 2])); expect(db.rows.mall_skus[0].stockOnHand).toBe(9); expect(db.rows.mall_skus[0].stockReserved).toBe(0);
    expect(line(2).restockedAt).toBeInstanceOf(Date); expect(line(2).reservationReleasedAt).toBeNull();
    const before = structuredClone(db.rows); await recordRefund(99, refundInput([1, 2])); expect(db.rows).toEqual(before);
  });
  it("received preorder restock restores finite allocation once, not on-hand stock", async () => {
    seed(); db.rows.mall_order_items.forEach(i => { i.saleMode = "PREORDER"; }); await receivedAll();
    await recordRefund(99, refundInput([1, 2])); expect(db.rows.mall_skus[0].preorderLimit).toBe(12); expect(db.rows.mall_skus[0].stockOnHand).toBe(8);
    await recordRefund(99, refundInput([1, 2])); expect(db.rows.mall_skus[0].preorderLimit).toBe(12);
  });
  it.each(["mall_returns", "mall_order_events"])("receipt write failure at %s does not record item receipt or advance status", async table => {
    seed(); db.failNextTable = table; await unchangedFailure(() => receive([1]), "FAKE_LOCAL_WRITE_FAILURE");
    expect(line(1).receivedBackAt).toBeNull(); expect(request().receivedItemIds).toEqual([]);
  });
  it("unpaid approval still safely cancels unfulfilled order and releases reservation once", async () => {
    seed(); request().status = "REQUESTED"; db.rows.packages = [];
    db.rows.mall_order_items.forEach(i => { i.fulfilledAt = null; i.packageId = null; }); db.rows.mall_payments[0].status = "PENDING"; db.rows.mall_skus[0].stockOnHand = 10; db.rows.mall_skus[0].stockReserved = 2;
    await reviewReturn(99, { returnId: 1, approved: true, reason: "未付款取消" }); expect(order().status).toBe("CANCELLED"); expect(db.rows.mall_skus[0].stockReserved).toBe(0);
  });
  it("partial monetary refund remains one ledger and does not declare all approved payments REFUNDED", async () => {
    seed(); await receivedAll(); await recordRefund(99, { ...refundInput(), amount: "100.25" });
    expect(request().refundedAmount).toBe("100.25"); expect(order().paymentStatus).toBe("APPROVED"); expect(db.rows.mall_payments[0].status).toBe("APPROVED");
    await unchangedFailure(() => recordRefund(99, { ...refundInput(), amount: "299.75" }));
  });
  it.each(["REQUESTED", "REJECTED"] as const)("unapproved return %s cannot refund", async status => {
    seed(); await receivedAll(); request().status = status; await unchangedFailure(() => recordRefund(99, refundInput()), "尚未核准");
  });
  it.each(["PENDING", "REJECTED", "REVIEWING"])("unapproved payment %s cannot refund", async status => {
    seed(); await receivedAll(); db.rows.mall_payments[0].status = status; await unchangedFailure(() => recordRefund(99, refundInput()));
  });
  it("extra payment awaiting review blocks refund despite approved BASE", async () => {
    seed(); await receivedAll(); db.rows.mall_payments.push({ id: 2, orderId: 1, purpose: "EXTRA", status: "REVIEWING", amount: "50.00" });
    await unchangedFailure(() => recordRefund(99, refundInput()), "待核款");
  });
  it("exact cents overrefund and future date fail without any ledger/stock/package writes", async () => {
    seed(); await receivedAll(); await unchangedFailure(() => recordRefund(99, { ...refundInput(), amount: "400.01" }), "不得超過");
    await unchangedFailure(() => recordRefund(99, { ...refundInput(), refundedAt: "2099-01-01T00:00:00Z" }), "日期");
  });
  it("first partial receipt does not permit refund, with or without chosen restock", async () => {
    seed(); await receive([1]); await unchangedFailure(() => recordRefund(99, refundInput()), "全部實際退回");
    await unchangedFailure(() => recordRefund(99, refundInput([2])), "實際收到退貨");
  });
  it("foreign and unfulfilled receipt IDs fail closed; duplicate input cannot produce a write", async () => {
    seed(); await unchangedFailure(() => receive([999]), "此訂單"); line(2).fulfilledAt = null;
    await unchangedFailure(() => receive([2]), "已出貨"); await unchangedFailure(() => receive([1, 1]));
  });
  it("persisted receipt IDs cannot be repaired by including fabricated IDs in this call", async () => {
    seed(); request().receivedItemIds = [1]; await unchangedFailure(() => receive([1]), "實收紀錄");
    request().receivedItemIds = []; line(1).receivedBackAt = date; line(1).fulfilledAt = null; await unchangedFailure(() => recordRefund(99, refundInput()), "實收紀錄");
  });
  it("already restocked and missing SKU cannot increase stock or cancel packages", async () => {
    seed(); await receivedAll(); line(1).restockedAt = date; await unchangedFailure(() => recordRefund(99, refundInput([1])), "已處理回庫");
    line(1).restockedAt = null; db.rows.mall_skus = []; await unchangedFailure(() => recordRefund(99, refundInput([1])), "規格關聯缺失");
  });
  it("exact refund replay requires the same stock disposition, not a subset", async () => {
    seed(); await receivedAll(); await recordRefund(99, refundInput([1, 2]));
    await unchangedFailure(() => recordRefund(99, refundInput([1]))); await unchangedFailure(() => recordRefund(99, { ...refundInput([1, 2]), bankReference: "DIFFERENT" }));
  });
  it.each(["packages", "mall_skus", "mall_returns", "mall_order_events"])("failure at %s rolls whole refund back", async table => {
    seed(); await receivedAll(); db.failNextTable = table; await unchangedFailure(() => recordRefund(99, refundInput([1, 2])), "FAKE_LOCAL_WRITE_FAILURE");
  });
  it("concurrent partial receipts and exact concurrent refunds serialize, merge and restock once", async () => {
    seed(); await Promise.all([receive([1]), receive([2])]); expect(request().receivedItemIds).toEqual([1, 2]);
    await Promise.all([recordRefund(99, refundInput([1, 2])), recordRefund(99, refundInput([2, 1]))]); expect(db.rows.mall_skus[0].stockOnHand).toBe(10); expect(db.rows.mall_order_events.filter(e => e.type === "REFUND_RECORDED")).toHaveLength(1);
  });
  it.each(["userId", "sourceOrderId", "sourceOrderItemId", "warehouseId", "trackingNumber", "productName", "quantity", "modelNumber", "spec"])("source %s mismatch refuses cancellation/refund instead of corrupting another parcel", async field => {
    seed(); await receivedAll(); db.rows.packages[0][field] = typeof db.rows.packages[0][field] === "number" ? 999 : "MISMATCH";
    await unchangedFailure(() => recordRefund(99, refundInput()), "來源");
  });
  it.each(["IN_SHIPMENT", "DELIVERED", "LOST", "UNKNOWN"])("source status %s refuses refund", async status => {
    seed(); await receivedAll(); db.rows.packages[0].status = status; await unchangedFailure(() => recordRefund(99, refundInput()), "集運或狀態不明");
  });
  it("source missing parcel, orphan reverse link or prior shipment fails closed", async () => {
    seed(); await receivedAll(); db.rows.packages.shift(); await unchangedFailure(() => recordRefund(99, refundInput()), "關聯缺失");
    seedReset(); await receivedAll(); db.rows.packages.push({ ...db.rows.packages[0], id: 777 }); await unchangedFailure(() => recordRefund(99, refundInput()), "資料不一致");
    seedReset(); await receivedAll(); db.rows.packages[0].shipmentId = 888; await unchangedFailure(() => recordRefund(99, refundInput()), "集運");
  });
  it("lock order is parent order before invoice/group/item/package in refund", async () => {
    seed(true); await receivedAll(); confirmedVoid(); db.calls = []; await recordRefund(99, refundInput());
    const at = (t: string) => db.calls.indexOf(`lock:${t}:update`);
    expect(at("mall_orders")).toBeLessThan(at("invoices")); expect(at("mall_orders")).toBeLessThan(at("mall_fulfillment_groups")); expect(at("mall_fulfillment_groups")).toBeLessThan(at("mall_order_items")); expect(at("mall_order_items")).toBeLessThan(at("packages"));
  });
  it("bound confirmed invoice-only VOID reconciles and refunds in same transaction; failed refund rolls that reconciliation back", async () => {
    seed(true); await receivedAll(); confirmedVoid(); await unchangedFailure(() => recordRefund(99, { ...refundInput(), amount: "400.01" }), "不得超過"); expect(order().invoiceStatus).toBe("ISSUED");
    await recordRefund(99, refundInput()); expect(order().invoiceStatus).toBe("VOIDED"); expect(order().status).toBe("RETURNED"); expect(db.rows.mall_order_events.filter(e => e.type === "INVOICE_VOIDED")).toHaveLength(1);
  });
  it("real finance void success followed by refund is a complete offline closed loop", async () => {
    seed(true); await receivedAll(); const fakeVoid = vi.fn(async () => ({ code: 0 }));
    await voidMallInvoice(99, { invoiceId: 9, orderId: 1, expectedRevision: order().revision, reason: "退款作廢" }, { void: fakeVoid, lookup: async () => officialVoid(), allowance: m.forbidden });
    expect(fakeVoid).toHaveBeenCalledTimes(1); expect(order().invoiceStatus).toBe("VOIDED"); await recordRefund(99, refundInput([1, 2])); expect(request().status).toBe("REFUNDED"); expect(db.rows.mall_skus[0].stockOnHand).toBe(10);
  });
  it.each(["FAILED", "UNKNOWN", "PENDING"])("invoice void %s does not permit refund", async state => {
    seed(true); await receivedAll(); confirmedVoid(); (db.rows.invoices[0].amegoResponse as { mallFinance: { void: { state: string } } }).mallFinance.void.state = state;
    await unchangedFailure(() => recordRefund(99, refundInput()), "整張發票作廢");
  });
  it("real failed financial void cannot unlock refund", async () => {
    seed(true); await receivedAll(); await voidMallInvoice(99, { invoiceId: 9, orderId: 1, expectedRevision: order().revision, reason: "退款作廢" }, { void: async () => ({ code: 10 }), lookup: m.forbidden, allowance: m.forbidden });
    await unchangedFailure(() => recordRefund(99, refundInput()), "整張發票作廢");
  });
  it("bare legacy voided, forged VOIDED and mismatched invoice evidence fail closed", async () => {
    seed(true); await receivedAll(); db.rows.invoices[0].status = "voided"; await unchangedFailure(() => recordRefund(99, refundInput()), "整張發票作廢");
    order().invoiceStatus = "VOIDED"; await unchangedFailure(() => recordRefund(99, refundInput()), "確認證據");
    order().invoiceStatus = "ISSUED"; confirmedVoid(); db.rows.invoices[0].userId = 999; await unchangedFailure(() => recordRefund(99, refundInput()), "身份");
  });
  it("NONE with reserved invoice intent or orphan invoice cannot bypass fiscal protection", async () => {
    seed(); await receivedAll(); order().invoiceRequestKey = "MALL-1"; await unchangedFailure(() => recordRefund(99, refundInput()), "保留身份");
    order().invoiceRequestKey = null; db.rows.invoices.push({ id: 9, orderId: "MALL-1" }); await unchangedFailure(() => recordRefund(99, refundInput()), "未關聯發票");
  });
  it.each([200, 400])("real confirmed allowance %s is evidence only, never full-cancellation refund authority", async amount => {
    seed(true); await receivedAll(); let allowanceBody: MallAllowanceBody | undefined; await allowanceMallInvoice(99, { invoiceId: 9, orderId: 1, expectedRevision: order().revision, reason: "測試折讓", items: (amount === 400 ? [0, 1] : [0]).map(sourceLineIndex => ({ sourceLineIndex, description: "測試商品", quantity: 1, unitPrice: 200, amount: 200 })) }, { allowance: m.forbidden, exactAllowance: async (body: MallAllowanceBody) => { allowanceBody = body; return { code: 0 }; }, void: m.forbidden, lookup: async () => { if (!allowanceBody) throw new Error("UNPREPARED_ALLOWANCE_FIXTURE"); return officialQuery({ allowance: [{ allowance_number: allowanceBody.AllowanceNumber, allowance_date: allowanceBody.AllowanceDate, invoice_type: "D0401", invoice_status: 99, total_amount: allowanceBody.TotalAmount, tax_amount: allowanceBody.TaxAmount }] }); } });
    expect(db.rows.invoice_allowances[0].status).toBe("issued"); expect(order().invoiceStatus).toBe("ISSUED"); await unchangedFailure(() => recordRefund(99, refundInput()), "折讓不授權整單退款");
  });
});
function seedReset() { db = new MemoryDb(); m.withTransaction.mockImplementation(fn => db.transaction(fn)); seed(); }
