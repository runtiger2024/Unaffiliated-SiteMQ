import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { TrpcContext } from "./_core/context";
import type { Tx } from "./services/mallCore";
import type { MallInvoiceIntentPayload } from "../shared/mallV397Invoice";
import type { MallOrder, MallPayment, MallFulfillmentGroup, MallOrderItem, Invoice, MallInvoiceIntent } from "../drizzle/schema";
import type { MallAllowanceBody } from "./services/mallInvoiceAllowance";
import { invoicePayloadHash } from "./services/mallInvoiceSnapshot";
const m = vi.hoisted(() => {
  const forbidden = () => { throw new Error("UNMATCHED_DB_OR_PROVIDER_MOCK_FORBIDDEN"); };
  return { forbidden, getDb: vi.fn<() => Promise<unknown>>(forbidden), withTransaction: vi.fn<(fn: (tx: import("./services/mallCore").Tx) => Promise<unknown>) => Promise<unknown>>(forbidden), getUserPermissions: vi.fn<(id: number) => Promise<string[]>>(forbidden), getInvoiceById: vi.fn<(id: number) => Promise<Record<string, unknown> | undefined>>(forbidden), updateInvoice: vi.fn<(...args: unknown[]) => Promise<void>>(forbidden), createInvoice: vi.fn<(...args: unknown[]) => Promise<number>>(forbidden), audit: vi.fn<(...args: unknown[]) => Promise<void>>(forbidden), issue: vi.fn<(payload: unknown) => Promise<unknown>>(forbidden), lookup: vi.fn<(key: string, merchant: string) => Promise<unknown>>(forbidden), void: vi.fn<(numbers: string[], merchant?: string) => Promise<unknown>>(forbidden), allowance: vi.fn<(body: import("./services/mallInvoiceAllowance").MallAllowanceBody) => Promise<unknown>>(forbidden), createAllowance: vi.fn<(...args: unknown[]) => Promise<number>>(forbidden) };
});
// Full absolute .ts identity is mandatory. No importActual or real DB fallback.
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => new Proxy({
  getDb: m.getDb, withTransaction: m.withTransaction, getUserPermissions: m.getUserPermissions,
  getInvoiceById: m.getInvoiceById, updateInvoice: m.updateInvoice, createInvoice: m.createInvoice,
  createInvoiceAllowance: m.createAllowance, createActivityLog: m.audit,
}, { get(target, key) {
  if (key === "then") return undefined;
  return key in target ? Reflect.get(target, key) : m.forbidden;
} }));
vi.mock("/home/ubuntu/piggy-code-review/server/db/core.ts", () => ({ getDb: m.getDb, withTransaction: m.withTransaction }));
vi.mock("pg", () => { throw new Error("ROOT_REAL_DB_DRIVER_FORBIDDEN"); });
vi.mock("drizzle-orm/node-postgres", () => { throw new Error("ROOT_REAL_DB_DRIVER_FORBIDDEN"); });
vi.mock("/home/ubuntu/piggy-code-review/server/_core/env.ts", () => ({ ENV: { adminEmail: "", isProduction: false } }));

vi.mock("/home/ubuntu/piggy-code-review/server/linePush.ts", () => ({ sendLinePush: m.forbidden }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/autoInvoice.ts", () => ({ autoIssueTopupInvoice: m.forbidden, autoIssueShipmentInvoice: m.forbidden }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/amego.ts", () => ({ issueMallInvoiceExact: m.issue, queryMallInvoiceExact: m.lookup, voidMallInvoiceExact: m.void, allowanceMallInvoiceExact: m.allowance, testAmegoConnection: m.forbidden, getAmegoServerTime: m.forbidden, listAmegoInvoices: m.forbidden, issueInvoice: m.issue, queryInvoice: m.lookup, isAmegoSuccess: (r: { code?: number; invoice_number?: string }) => r?.code === 0 && !!r.invoice_number, voidInvoice: m.void, issueAllowance: m.allowance, isAmegoAllowanceSuccess: (r: { code?: number; data?: Array<{ allowance_number?: string }> }) => r?.code === 0 && !!r.data?.[0]?.allowance_number, getAllowanceNumber: (r: { data?: Array<{ allowance_number?: string }> }) => r?.data?.[0]?.allowance_number ?? null }));
vi.mock("/home/ubuntu/piggy-code-review/server/utils/logger.ts", () => ({ logger: { error: m.forbidden } }));
import { getDb } from "/home/ubuntu/piggy-code-review/server/db.ts";
import { appRouter } from "/home/ubuntu/piggy-code-review/server/routers.ts";
import { financeRouter } from "/home/ubuntu/piggy-code-review/server/routers/admin/finance.ts";
import { mallRouter } from "/home/ubuntu/piggy-code-review/server/routers/mall.ts";
import { mallAdminRouter } from "/home/ubuntu/piggy-code-review/server/routers/mallAdmin.ts";
import { warehousesRouter } from "/home/ubuntu/piggy-code-review/server/routers/warehouses.ts";
import { memberSummaryRouter } from "/home/ubuntu/piggy-code-review/server/routers/memberSummary.ts";
import { issueMallInvoice } from "/home/ubuntu/piggy-code-review/server/services/mallInvoice.ts";
import { voidMallInvoice, allowanceMallInvoice, reconcileMallInvoiceInTransaction, mallInvoiceAllowanceEvidenceInTransaction } from "/home/ubuntu/piggy-code-review/server/services/mallInvoiceAdjustments.ts";
import { orderLock } from "/home/ubuntu/piggy-code-review/server/services/mallCore.ts";
const dialect = new PgDialect();
type Row = Record<string, unknown>;
type Table = Parameters<typeof getTableName>[0];
class MemoryDb {
  rows: Record<string, Row[]> = Object.fromEntries(["activity_logs", "mall_orders", "mall_payments", "mall_returns", "mall_fulfillment_groups", "mall_invoice_intents", "mall_order_items", "mall_extra_charge_quotes", "system_settings", "invoices", "invoice_allowances", "mall_order_events", "notifications", "users", "notification_outbox"].map(t => [t, []]));
  calls: string[] = [];
  failNextTable: string | null = null;
  private tail = Promise.resolve();
  table(t: Table) { const name = getTableName(t); if (!this.rows[name]) throw new Error(`UNSUPPORTED_TABLE:${name}`); return name; }
  matches(row: Row, condition?: SQL) {
    if (!condition) return true;
    const q = dialect.sqlToQuery(condition);
    const expression = q.sql.replace(/"[^"]+"\."([^"]+)"/g, (_, field) => `r[${JSON.stringify(field === "settingKey" ? "key" : field)}]`).replace(/\$(\d+)/g, (_, n) => `p[${Number(n)-1}]`).replace(/\bAND\b/gi, "&&").replace(/\bOR\b/gi, "||").replace(/<>/g, "!==").replace(/(?<![<>!=])=(?!=)/g, "===");
    try { return !!Function("r", "p", `return (${expression})`)(row, q.params); } catch { throw new Error(`UNSUPPORTED_SQL:${q.sql}`); }
  }
  select(projection?: Row) {
    let table = "", condition: SQL | undefined;
    const chain = { from: (t: Table) => { table = this.table(t); return chain; }, where: (c: SQL) => { condition = c; return chain; }, for: (mode: string) => { this.calls.push(`lock:${table}:${mode}`); return chain; },
      then: <T = Row[], R = never>(resolve?: ((rows: Row[]) => T | PromiseLike<T>) | null, reject?: ((error: unknown) => R | PromiseLike<R>) | null) => Promise.resolve().then(() => { this.calls.push(`select:${table}`); return this.rows[table].filter(row => this.matches(row, condition)).map(row => projection ? Object.fromEntries(Object.keys(projection).map(key => [key, row[key]])) : structuredClone(row)); }).then(resolve, reject) };
    return chain;
  }
  mutation(table: string, apply: () => Row[]) {
    let result: Row[] | undefined;
    const run = () => { if (result) return structuredClone(result); if (this.failNextTable === table) { this.failNextTable = null; throw new Error("FAKE_CRASH_BEFORE_LOCAL_COMMIT"); } result = apply(); return structuredClone(result); };
    const chain = { returning: () => Promise.resolve().then(run), onConflictDoNothing: () => chain, then: <T = Row[], R = never>(r?: ((rows: Row[]) => T | PromiseLike<T>) | null, e?: ((error: unknown) => R | PromiseLike<R>) | null) => Promise.resolve().then(run).then(r, e) }; return chain;
  }
  insert(t: Table) {
    const table = this.table(t);
    return { values: (value: Row) => this.mutation(table, () => {
      if (table === "mall_order_events" && this.rows[table].some(r => r.dedupeKey === value.dedupeKey && r.orderId === value.orderId)) return [];
      if (table === "invoices" && this.rows[table].some(r => r.orderId === value.orderId)) throw new Error("MOCK_UNIQUE_INVOICE_KEY");
      const row = { id: Math.max(0, ...this.rows[table].map(r => Number(r.id))) + 1, invoiceNumber: null, invoiceDate: null, allowanceNumber: null, revision: 1, attemptedAt: null, confirmedAt: null, lastError: null, createdAt: fixtureDate, updatedAt: fixtureDate, ...structuredClone(value) };
      this.rows[table].push(row); return [row];
    }) };
  }
  update(t: Table) {
    const table = this.table(t);
    return { set: (fields: Row) => ({ where: (condition: SQL) => this.mutation(table, () => this.rows[table].filter(r => this.matches(r, condition)).map(row => {
      for (const [key, value] of Object.entries(fields)) row[key] = value instanceof SQL ? Number(row[key]) + 1 : structuredClone(value);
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
const rootCaller = () => appRouter.createCaller({ user: { id: 99, role: "admin", email: null }, req: {}, res: {} } as unknown as TrpcContext);
const order = () => db.rows.mall_orders[0] as unknown as MallOrder;
const revision = () => order().revision;
const inv = () => db.rows.invoices[0] as unknown as Invoice;
const adapter = { issue: m.issue, lookup: m.lookup };
const fixtureDate = new Date("2026-01-01T00:00:00Z");
function frozenPayload(): MallInvoiceIntentPayload {
  return { version: 397, orderId: 1, orderKey: "MALL-1", merchantIdentity: "AMEGO:12345678:f0401-v397", buyerIdentifier: "0000000000", buyerName: "測試", buyerEmail: null, currency: "TWD", totalAmount: "400.00", salesAmount: "400.00", taxAmount: "0.00", items: [{ sourceItemId: 1, sourceGroupId: 1, description: "測試商品", quantity: 4, unitPrice: "100.00", amount: "400.00" }] };
}
function officialQuery(changes: Row = {}): Row {
  const p = frozenPayload();
  return { code: 0, data: { invoice_number: "AB12345678", invoice_date: "20260101", order_id: p.orderKey, buyer_identifier: p.buyerIdentifier, buyer_name: p.buyerName, sales_amount: 400, tax_amount: 0, total_amount: 400, invoice_type: "C0401", invoice_status: 99, wait: [], ...changes } };
}
function officialVoid(): Row { return officialQuery({ invoice_type: "C0501" }); }
function officialAllowance(): Row {
  const body = m.allowance.mock.calls[0]?.[0] as MallAllowanceBody | undefined;
  if (!body) throw new Error("UNPREPARED_ALLOWANCE_FIXTURE");
  return officialQuery({ allowance: [{ allowance_number: body.AllowanceNumber, allowance_date: body.AllowanceDate, invoice_type: "D0401", invoice_status: 99, total_amount: body.TotalAmount, tax_amount: body.TaxAmount }] });
}
function seed(issued = false) {
  const warehouse = { id: 1, code: "TEST", name: "測試倉", recipient: "測試", phone: "測試", postalCode: "", address: "測試", isDefault: false };
  const o: MallOrder = { id: 1, userId: 7, orderNo: "TEST-1", idempotencyKey: "fixture-checkout", requestHash: "a".repeat(64), status: "OPEN", paymentStatus: "APPROVED", amount: "400.00", currency: "TWD", revision: 1, invoiceStatus: issued ? "ISSUED" : "NONE", invoiceRequestKey: issued ? "MALL-1" : null, invoiceId: issued ? 9 : null, invoiceNumber: issued ? "AB12345678" : null, expiresAt: null, paymentWindowHours: 48, customerNote: null, memberSnapshot: null, recipientSnapshot: null, invoiceSnapshot: { type: "PERSONAL", taxId: "", invoiceTitle: "", email: "", buyerName: "測試", buyerNameSource: "MEMBER_SNAPSHOT" }, pricingConfirmedAt: fixtureDate, pricingTokenHash: "b".repeat(64), cancelledAt: null, completedAt: null, createdAt: fixtureDate, updatedAt: fixtureDate };
  const p: MallPayment = { id: 1, orderId: 1, userId: 7, purpose: "BASE", groupId: null, quoteId: null, status: "APPROVED", amount: "400.00", currency: "TWD", reviewedAt: fixtureDate, reviewedBy: 99, proofUrl: null, bankLastFive: null, note: null, submittedAt: fixtureDate, reviewReason: null, createdAt: fixtureDate, updatedAt: fixtureDate };
  const g: MallFulfillmentGroup = { id: 1, orderId: 1, deliveryMode: "WAREHOUSE", warehouseId: 1, warehouseSnapshot: warehouse, recipientSnapshot: null, saleMode: "IN_STOCK", batchKey: "", leadTimeDays: null, status: "PENDING", extraChargeStatus: "NOT_REQUIRED", quoteRevision: 0, revision: 1, trackingNumber: null, carrier: null, fulfilledAt: null, completedAt: null, createdAt: fixtureDate, updatedAt: fixtureDate };
  const i: MallOrderItem = { id: 1, orderId: 1, groupId: 1, productId: 1, skuId: 1, quantity: 4, deliveryMode: "WAREHOUSE", saleMode: "IN_STOCK", warehouseId: 1, leadTimeDays: null, batchKey: "", unitPrice: "100.00", lineTotal: "400.00", snapshot: { productName: "測試商品", skuCode: "TEST-SKU", color: "", size: "", style: "", imageUrl: null, warehousePrice: "100.00", directPrice: "100.00", unitPrice: "100.00", currency: "TWD", warehouse, recipient: null, invoice: o.invoiceSnapshot }, reservationReleasedAt: null, fulfilledAt: null, receivedBackAt: null, restockedAt: null, revision: 1, progressStatus: "ORDERED", orderedAt: fixtureDate, makingAt: null, chinaInTransitAt: null, warehouseArrivedAt: null, directTwInTransitAt: null, deliveredTwAt: null, warehouseScannedAt: null, packageId: null, trackingNumber: null, carrier: null, createdAt: fixtureDate, updatedAt: fixtureDate };
  db.rows.mall_orders.push(o); db.rows.mall_payments.push(p); db.rows.mall_fulfillment_groups.push(g); db.rows.mall_order_items.push(i); db.rows.users.push({ id: 7, lineUserId: null }); db.rows.system_settings.push({ key: "amego_company_ban", value: "12345678" });
  if (issued) {
    const payload = frozenPayload();
    const invoice: Invoice = { id: 9, orderId: "MALL-1", userId: 7, shipmentId: null, invoiceNumber: "AB12345678", invoiceDate: fixtureDate, randomNumber: null, buyerIdentifier: payload.buyerIdentifier, buyerName: payload.buyerName, buyerEmail: null, carrierType: null, carrierId: null, npoban: null, salesAmount: "400.00", taxAmount: "0.00", totalAmount: "400.00", items: [{ description: "測試商品", quantity: 4, unitPrice: 100, amount: 400 }], status: "issued", amegoResponse: null, errorMessage: null, createdAt: fixtureDate, updatedAt: fixtureDate };
    const intent: MallInvoiceIntent = { id: 1, orderId: 1, invoiceId: 9, orderKey: payload.orderKey, merchantIdentity: payload.merchantIdentity, payload, payloadHash: invoicePayloadHash(payload), state: "CONFIRMED", revision: 1, preparedBy: 99, preparedAt: fixtureDate, attemptedAt: fixtureDate, confirmedAt: fixtureDate, lastError: null, createdAt: fixtureDate, updatedAt: fixtureDate };
    db.rows.invoices.push(invoice); db.rows.mall_invoice_intents.push(intent);
  }
}
const voidInput = () => ({ id: 9, orderId: 1, expectedRevision: revision(), reason: "測試退款作廢" });
const allowanceInput = (amount = 100) => ({ invoiceId: 9, orderId: 1, expectedRevision: revision(), reason: "測試部分折讓", items: [{ sourceLineIndex: 0, description: "測試商品", quantity: amount / 100, unitPrice: 100, amount }] });
beforeEach(() => {
  vi.clearAllMocks();
  for (const fn of [m.issue, m.lookup, m.void, m.allowance, m.getDb, m.updateInvoice, m.createInvoice, m.createAllowance, m.audit]) fn.mockImplementation(m.forbidden);
  db = new MemoryDb();
  m.getUserPermissions.mockResolvedValue(["invoices"]);
  m.withTransaction.mockImplementation(fn => db.transaction(fn));
  m.getInvoiceById.mockImplementation(async id => structuredClone(db.rows.invoices.find(row => row.id === id)));
});

const caller = () => rootCaller().admin;
describe("V394 safety: actual typed root finance integration", () => {
  it("mounts the exact controlled invoices and retains all four root routers", () => {
    expect(appRouter.admin.invoices.retry).toBe(financeRouter.invoices.retry);
    expect(appRouter.admin.invoices.void).toBe(financeRouter.invoices.void);
    expect(appRouter.admin.invoices.mallState).toBe(financeRouter.invoices.mallState);
    expect(appRouter.mall.checkout).toBe(mallRouter.checkout); expect(appRouter.mallAdmin.recordRefund).toBe(mallAdminRouter.recordRefund);
    expect(appRouter.warehouses.list).toBe(warehousesRouter.list); expect(appRouter.memberSummary).toEqual(memberSummaryRouter._def.record);
    expect(appRouter.admin.payments.updateStatus).toBeDefined(); expect(appRouter.admin.transfers.approve).toBeDefined();
    expect(appRouter.admin.transactions.approve).toBeDefined();
  });
  it("root legacy mall return/refund RPCs deny before DB or provider calls", async () => {
    const member = appRouter.createCaller({ user: { id: 10, role: "user", email: null }, req: {}, res: {} } as unknown as TrpcContext);
    await expect(member.mall.requestReturn({ orderId: 1, reason: "legacy request" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(rootCaller().mallAdmin.reviewReturn({ returnId: 1, approved: true, reason: "legacy review" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(rootCaller().mallAdmin.recordRefund({
      returnId: 1,
      amount: "1.00",
      bankReference: "legacy-ref",
      refundedAt: "2026-01-01T00:00:00Z",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(m.getDb).not.toHaveBeenCalled();
    expect(m.withTransaction).not.toHaveBeenCalled();
    expect(m.issue).not.toHaveBeenCalled();
    expect(m.lookup).not.toHaveBeenCalled();
    expect(m.void).not.toHaveBeenCalled();
    expect(m.allowance).not.toHaveBeenCalled();
  });
  it("root mallState reaches the real service and preserves provider query procedures", async () => {
    seed(true); m.getDb.mockResolvedValue(db);
    const result = await caller().invoices.mallState({ orderId: 1 });
    expect(result.orderId).toBe(1); expect(result.invoiceId).toBe(9);
    expect(appRouter.admin.invoices.amegoServerTime).toBeDefined(); expect(appRouter.admin.invoices.amegoList).toBeDefined();
    expect(m.issue).not.toHaveBeenCalled(); expect(m.lookup).not.toHaveBeenCalled();
  });
  it.each(["MALL-1", "mall-1", " MALL-1 ", "MALL-bad", "mall-", "MALL-01"])("root blocks manual reserved namespace %s before supplier", async orderId => {
    await expect(caller().invoices.issue({ orderId, items: [{ description: "測試", quantity: 1, unitPrice: 1, amount: 1 }] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(m.issue).not.toHaveBeenCalled(); expect(m.createInvoice).not.toHaveBeenCalled();
  });
  it("root retry after timeout only looks up SAME durable key, then recovers without reissue", async () => {
    seed(); m.issue.mockRejectedValue(new Error("FAKE_TIMEOUT")); m.lookup.mockRejectedValue(new Error("FAKE_TIMEOUT"));
    await rootCaller().mallAdmin.issueInvoice({ orderId: 1 });
    await caller().invoices.retry({ id: inv().id }); await caller().invoices.retry({ id: inv().id });
    expect(m.issue).toHaveBeenCalledTimes(1); expect(m.lookup).toHaveBeenCalledTimes(2); expect(m.lookup).toHaveBeenLastCalledWith("MALL-1", "AMEGO:12345678:f0401-v397");
    m.lookup.mockResolvedValue(officialQuery());
    expect((await caller().invoices.retry({ id: inv().id })).success).toBe(true);
    expect(db.rows.mall_orders[0].invoiceStatus).toBe("ISSUED"); expect(m.issue).toHaveBeenCalledTimes(1);
    expect(m.updateInvoice).not.toHaveBeenCalled();
  });
  it("root controlled void updates both ledgers and replay never calls supplier twice", async () => {
    seed(true); m.void.mockResolvedValue({ code: 0 }); m.lookup.mockResolvedValue(officialVoid());
    expect((await caller().invoices.void(voidInput())).success).toBe(true);
    expect(inv().status).toBe("voided"); expect(db.rows.mall_orders[0].invoiceStatus).toBe("VOIDED");
    await caller().invoices.void({ id: 9, reason: "重播" }); expect(m.void).toHaveBeenCalledTimes(1);
    expect(m.updateInvoice).not.toHaveBeenCalled(); expect(db.rows.mall_order_events.filter(r => r.type === "INVOICE_VOIDED")).toHaveLength(1);
  });
  it("root unknown void reconciles SAME key; wrong identity cannot mark VOIDED", async () => {
    seed(true); m.void.mockRejectedValue(new Error("FAKE_TIMEOUT")); await caller().invoices.void(voidInput());
    m.lookup.mockResolvedValue({ code: 0, invoice_number: "WRONG", status: "voided" });
    expect((await caller().invoices.void(voidInput())).success).toBe(false);
    expect(db.rows.mall_orders[0].invoiceStatus).toBe("ISSUED");
    m.lookup.mockResolvedValue(officialVoid());
    expect((await caller().invoices.void(voidInput())).success).toBe(true);
    expect(m.void).toHaveBeenCalledTimes(1); expect(m.lookup).toHaveBeenLastCalledWith("MALL-1", "AMEGO:12345678:f0401-v397");
  });
  it("root stale or missing revision and foreign invoice identity prevent provider calls", async () => {
    seed(true);
    await expect(caller().invoices.void({ ...voidInput(), expectedRevision: 99 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().invoices.void({ id: 9, reason: "測試" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    inv().userId = 100;
    await expect(caller().invoices.void(voidInput())).rejects.toMatchObject({ code: "CONFLICT" });
    expect(m.void).not.toHaveBeenCalled();
  });
  it("root keeps stricter legacy item, array, mainRemark and reason limits", async () => {
    const valid = { description: "測試", quantity: 1, unitPrice: 1, amount: 1 };
    for (const invalid of [{ description: "" }, { description: "a".repeat(257) }, { quantity: 0 }, { quantity: Infinity }, { quantity: 10001 }, { unitPrice: 0 }, { unitPrice: 10000001 }, { amount: 0 }, { amount: 100000001 }]) {
      const items = [{ ...valid, ...invalid }];
      await expect(caller().invoices.issue({ orderId: "TOPUP-1", items })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(caller().invoices.allowance({ invoiceId: 9, items, reason: "測試" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    for (const items of [[], Array.from({ length: 101 }, () => valid)]) await expect(caller().invoices.issue({ orderId: "TOPUP-1", items })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().invoices.issue({ orderId: "TOPUP-1", items: [valid], mainRemark: "a".repeat(1001) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    for (const reason of ["", "a".repeat(1001)]) {
      await expect(caller().invoices.void({ id: 9, reason })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(caller().invoices.allowance({ invoiceId: 9, items: [valid], reason })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    expect(m.getInvoiceById).not.toHaveBeenCalled(); expect(m.issue).not.toHaveBeenCalled();
  });
  it("root finance namespace retains invoices permission, rejects ordinary account", async () => {
    m.getUserPermissions.mockResolvedValue([]);
    const userCaller = appRouter.createCaller({ user: { id: 10, role: "user", email: null }, req: {}, res: {} } as unknown as TrpcContext);
    await expect(userCaller.admin.invoices.mallState({ orderId: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    m.getUserPermissions.mockResolvedValue(["invoices"]); seed(true); m.getDb.mockResolvedValue(db);
    expect((await userCaller.admin.invoices.mallState({ orderId: 1 })).orderId).toBe(1);
  });
});
