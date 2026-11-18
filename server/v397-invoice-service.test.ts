import { rbfMallCallerFixtures } from "./RBF-recovery-helper";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { MallOrder, MallPayment, MallFulfillmentGroup, MallOrderItem, MallExtraChargeQuote } from "../drizzle/schema";
import type { MallInvoiceIntentPayload } from "../shared/mallV397Invoice";
import type { Tx } from "./services/mallCore";
import type { MallInvoiceAdapter } from "./services/mallInvoice";
import type { MallAllowanceBody } from "./services/mallInvoiceAllowance";
const m = vi.hoisted(() => {
  const forbidden = (): never => { throw new Error("UNMATCHED_DB_PROVIDER_IO_FORBIDDEN"); };
  return { forbidden, getDb: vi.fn(forbidden), tx: vi.fn<(fn: (tx: import("./services/mallCore").Tx) => Promise<unknown>) => Promise<unknown>>(forbidden), permissions: vi.fn<(id: number) => Promise<string[]>>(forbidden), issue: vi.fn<(payload: import("../shared/mallV397Invoice").MallInvoiceIntentPayload) => Promise<unknown>>(forbidden), lookup: vi.fn<(key: string, identity: string) => Promise<unknown>>(forbidden), void: vi.fn<(numbers: string[], identity?: string) => Promise<unknown>>(forbidden), allowance: vi.fn<(body: import("./services/mallInvoiceAllowance").MallAllowanceBody, identity: string) => Promise<unknown>>(forbidden) };
});
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => ({ getDb: m.getDb, withTransaction: m.tx, getUserPermissions: m.permissions }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/amego.ts", () => ({ issueMallInvoiceExact: m.issue, queryMallInvoiceExact: m.lookup, voidMallInvoiceExact: m.void, allowanceMallInvoiceExact: m.allowance }));
vi.mock("/home/ubuntu/piggy-code-review/server/linePush.ts", () => ({ sendLinePush: m.forbidden }));
import { reviewPayment as actualReviewPayment, acceptExtraCharge, quoteExtraCharge } from "./services/mallPayments";
import { issueMallInvoice, prepareMallInvoiceInTransaction, dispatchPreparedMallInvoice, retryMallInvoiceSameKey, markMallInvoiceNotSent } from "./services/mallInvoice";
import { voidMallInvoice, allowanceMallInvoice, mallInvoiceAllowanceEvidenceInTransaction, reconcileMallInvoiceInTransaction } from "./services/mallInvoiceAdjustments";
import { orderLock } from "./services/mallCore";
import { buildMallInvoiceSnapshot, mallInvoiceBody, parseMallInvoiceReceipt } from "./services/mallInvoiceSnapshot";
import { buildMallAllowanceBody } from "./services/mallInvoiceAllowance";
import { getDb } from "./db";

type Row = Record<string, unknown>;
type Table = Parameters<typeof getTableName>[0];
const dialect = new PgDialect();
class MemoryDb {
  rows: Record<string, Row[]> = Object.fromEntries(["mall_orders", "mall_payments", "mall_returns", "mall_fulfillment_groups", "mall_order_items", "mall_extra_charge_quotes", "mall_invoice_intents", "invoices", "invoice_allowances", "mall_order_events", "notifications", "users", "activity_logs", "payment_proof_events", "notification_outbox", "system_settings"].map(name => [name, []]));
  calls: string[] = []; inTx = false; failNext: string | null = null; private tail = Promise.resolve();
  name(t: Table) { const name = getTableName(t); if (!this.rows[name]) throw new Error(`UNSUPPORTED_MOCK_TABLE:${name}`); return name; }
  matches(row: Row, condition?: SQL): boolean {
    if (!condition) return true;
    const q = dialect.sqlToQuery(condition);
    if (!/^(?:[\s".\w$=<>(),]|AND|OR)+$/i.test(q.sql)) throw new Error(`UNSUPPORTED_MOCK_SQL:${q.sql}`);
    const expression = q.sql.replace(/"[^"]+"\."([^"]+)"/g, (_: string, f: string) => `r[${JSON.stringify(f === "settingKey" ? "key" : f)}]`).replace(/\$(\d+)/g, (_: string, n: string) => `p[${Number(n) - 1}]`).replace(/\bAND\b/gi, "&&").replace(/\bOR\b/gi, "||").replace(/<>/g, "!==").replace(/(?<![<>!=])=(?!=)/g, "===");
    try { return Boolean(Function("r", "p", `return (${expression})`)(row, q.params)); } catch { throw new Error(`UNSUPPORTED_MOCK_SQL:${q.sql}`); }
  }
  select(projection?: Row) {
    let table = "", condition: SQL | undefined;
    const chain = { from: (t: Table) => { table = this.name(t); return chain; }, where: (c: SQL) => { condition = c; return chain; }, for: (mode: string) => { this.calls.push(`lock:${table}:${mode}`); return chain; }, orderBy: (..._args: unknown[]) => chain,
      then: <T = Row[], R = never>(resolve?: ((rows: Row[]) => T | PromiseLike<T>) | null, reject?: ((e: unknown) => R | PromiseLike<R>) | null) => Promise.resolve().then(() => { this.calls.push(`select:${table}`); return this.rows[table].filter(r => this.matches(r, condition)).map(r => projection ? Object.fromEntries(Object.keys(projection).map(k => [k, r[k]])) : structuredClone(r)); }).then(resolve, reject) };
    return chain;
  }
  mutation(table: string, apply: () => Row[]) {
    let rows: Row[] | undefined;
    const run = () => { if (rows) return structuredClone(rows); if (this.failNext === table) { this.failNext = null; throw new Error("MOCK_CRASH_BEFORE_LOCAL_COMMIT"); } rows = apply(); return structuredClone(rows); };
    const chain = { returning: (_projection?: Row) => Promise.resolve().then(run), onConflictDoNothing: () => chain,
      then: <T = Row[], R = never>(resolve?: ((rows: Row[]) => T | PromiseLike<T>) | null, reject?: ((e: unknown) => R | PromiseLike<R>) | null) => Promise.resolve().then(run).then(resolve, reject) };
    return chain;
  }
  insert(t: Table) { const table = this.name(t); return { values: (value: Row) => this.mutation(table, () => {
    if (table === "mall_order_events" && this.rows[table].some(r => r.orderId === value.orderId && r.dedupeKey === value.dedupeKey)) return [];
    if (["invoices", "mall_invoice_intents"].includes(table) && this.rows[table].some(r => r.orderId === value.orderId)) throw new Error("MOCK_UNIQUE_ORDER_INVOICE_INTENT");
    const row: Row = { id: Math.max(0, ...this.rows[table].map(r => Number(r.id))) + 1, invoiceNumber: null, invoiceDate: null, allowanceNumber: null, attemptedAt: null, confirmedAt: null, lastError: null, amegoResponse: null, revision: 1, preparedAt: at, createdAt: at, updatedAt: at, ...structuredClone(value) }; this.rows[table].push(row); return [row];
  }) }; }
  update(t: Table) { const table = this.name(t); return { set: (changes: Row) => ({ where: (condition: SQL) => this.mutation(table, () => this.rows[table].filter(r => this.matches(r, condition)).map(row => { for (const [key, value] of Object.entries(changes)) { if (value instanceof SQL) { if (key !== "revision") throw new Error("UNSUPPORTED_MOCK_MUTATION_SQL"); row[key] = Number(row[key]) + 1; } else row[key] = structuredClone(value); } return row; })) }) }; }
  async transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    let release: () => void = () => { throw new Error("UNINITIALIZED_RELEASE"); };
    const previous = this.tail; this.tail = new Promise<void>(r => { release = r; }); await previous;
    const before = structuredClone(this.rows); this.inTx = true;
    try { const value = await fn(this as unknown as Tx); this.calls.push("commit"); return value; } catch (error) { this.rows = before; this.calls.push("rollback"); throw error; } finally { this.inTx = false; release(); }
  }
}
const at = new Date("2026-11-16T14:44:00Z");
const warehouse = { id: 1, code: "CN-A", name: "測試倉", address: "測試倉地址", recipient: "測試倉收件", phone: "0200000000", postalCode: "", isDefault: false };
let db: MemoryDb;
const enrichProof = rbfMallCallerFixtures();
const reviewPayment: typeof actualReviewPayment = (actor, input, adapter) => actualReviewPayment(actor, enrichProof(db.rows, input), adapter);
const adapter: MallInvoiceAdapter = { issue: m.issue, lookup: m.lookup };
const financeAdapter = { void: m.void, allowance: async () => m.forbidden(), exactAllowance: m.allowance, lookup: (key: string, identity?: string) => { if (!identity) return m.forbidden(); return m.lookup(key, identity); } };
const order = () => db.rows.mall_orders[0];
const inv = () => db.rows.invoices[0];
const intent = () => db.rows.mall_invoice_intents[0];
function seed(direct = false, amount = "400.00") {
  const o: MallOrder = { id: 1, orderNo: "FS202611162244-0001", userId: 7, idempotencyKey: "checkout-1", requestHash: "a".repeat(64), status: "OPEN", paymentStatus: "REVIEWING", amount, currency: "TWD", recipientSnapshot: null, invoiceSnapshot: { type: "PERSONAL", taxId: "", invoiceTitle: "", email: "member@example.test", buyerName: "會員凍結姓名", buyerNameSource: "MEMBER_SNAPSHOT" }, customerNote: null, memberSnapshot: null, pricingConfirmedAt: at, pricingTokenHash: "b".repeat(64), paymentWindowHours: 48, expiresAt: new Date("2026-11-18T14:44:00Z"), invoiceStatus: "NONE", invoiceId: null, invoiceNumber: null, invoiceRequestKey: null, revision: 1, cancelledAt: null, completedAt: null, createdAt: at, updatedAt: at };
  const p: MallPayment = { id: 1, orderId: 1, userId: 7, groupId: null, quoteId: null, purpose: "BASE", amount, currency: "TWD", status: "REVIEWING", proofUrl: "https://example.test/proof", bankLastFive: "12345", note: null, submittedAt: at, reviewedBy: null, reviewedAt: null, reviewReason: null, createdAt: at, updatedAt: at };
  const g: MallFulfillmentGroup = { id: 1, orderId: 1, deliveryMode: direct ? "DIRECT_TW" : "WAREHOUSE", warehouseId: 1, saleMode: "IN_STOCK", batchKey: "", leadTimeDays: null, warehouseSnapshot: warehouse, recipientSnapshot: null, status: "PENDING", extraChargeStatus: direct ? "QUOTED" : "NOT_REQUIRED", revision: 1, quoteRevision: direct ? 1 : 0, trackingNumber: null, carrier: null, fulfilledAt: null, completedAt: null, createdAt: at, updatedAt: at };
  const i: MallOrderItem = { id: 1, orderId: 1, groupId: 1, productId: 4, skuId: 8, quantity: 1, deliveryMode: g.deliveryMode, saleMode: "IN_STOCK", warehouseId: 1, leadTimeDays: null, batchKey: "", unitPrice: amount, lineTotal: amount, snapshot: { productName: "已成交商品名稱", skuCode: "SKU-A", color: "", size: "", style: "", imageUrl: null, warehousePrice: "500.00", directPrice: "600.00", unitPrice: amount, currency: "TWD", warehouse, recipient: null, invoice: o.invoiceSnapshot }, reservationReleasedAt: null, fulfilledAt: null, receivedBackAt: null, restockedAt: null, revision: 1, progressStatus: "ORDERED", orderedAt: at, makingAt: null, chinaInTransitAt: null, warehouseArrivedAt: null, directTwInTransitAt: null, deliveredTwAt: null, warehouseScannedAt: null, packageId: null, trackingNumber: null, carrier: null, createdAt: at, updatedAt: at };
  db.rows.mall_orders.push(o); db.rows.mall_payments.push(p); db.rows.mall_fulfillment_groups.push(g); db.rows.mall_order_items.push(i); db.rows.users.push({ id: 7, lineUserId: null }); db.rows.system_settings.push({ key: "amego_company_ban", value: "12345678" });
  if (direct) { const q: MallExtraChargeQuote = { id: 1, orderId: 1, groupId: 1, revision: 1, amount: "0.00", description: "已確認配送費", status: "QUOTED", acceptedAt: null, acceptedBy: null, createdBy: 99, createdAt: at }; db.rows.mall_extra_charge_quotes.push(q); }
}
async function approve() { return reviewPayment(99, { paymentId: 1, approved: true }, adapter); }
function payload(): MallInvoiceIntentPayload { return intent().payload as MallInvoiceIntentPayload; }
function queryResponse(p = payload(), changes: Row = {}): Row { return { code: 0, msg: "", data: { invoice_number: "AB12345678", invoice_date: "20261116", order_id: p.orderKey, buyer_identifier: p.buyerIdentifier, buyer_name: p.buyerName, total_amount: p.totalAmount, sales_amount: p.salesAmount, tax_amount: p.taxAmount, invoice_type: "C0401", invoice_status: 31, random_number: "1234", wait: [], ...changes } }; }
async function prepareOnly() { order().paymentStatus = "APPROVED"; Object.assign(db.rows.mall_payments[0], { status: "APPROVED", reviewedAt: at, reviewedBy: 99 }); return db.transaction(async tx => prepareMallInvoiceInTransaction(tx, await orderLock(tx, 1), 99)); }
beforeEach(() => {
  vi.clearAllMocks(); db = new MemoryDb(); m.tx.mockImplementation(fn => db.transaction(fn)); m.permissions.mockResolvedValue(["invoices"]);
  m.issue.mockImplementation(m.forbidden); m.lookup.mockImplementation(m.forbidden); m.void.mockImplementation(m.forbidden); m.allowance.mockImplementation(m.forbidden);
  vi.stubGlobal("fetch", m.forbidden);
});
afterEach(() => vi.unstubAllGlobals());

describe("V397 actual invoice/payment services with serialized rollback and all IO mocked", () => {
  it.each(["C0501", "A0501"])("UNKNOWN original-key %s final void recovery retains terminal identity, evidence and date", async invoiceType => {
    seed(); m.issue.mockResolvedValue(null); await approve();
    const hash = intent().payloadHash;
    const receipt = queryResponse(payload(), { invoice_type: invoiceType, invoice_status: 99, invoice_date: 20260101 });
    m.lookup.mockImplementation(async (key, merchant) => { expect(db.inTx).toBe(false); expect(key).toBe("MALL-1"); expect(merchant).toBe("AMEGO:12345678:f0401-v397"); return receipt; });
    const recovered = await issueMallInvoice(99, { orderId: 1 }, adapter);
    expect(recovered).toMatchObject({ status: "VOIDED", invoiceNumber: "AB12345678" });
    expect(inv()).toMatchObject({ status: "voided", invoiceNumber: "AB12345678", invoiceDate: new Date("2026-01-01T00:00:00Z") });
    expect(intent()).toMatchObject({ state: "CONFIRMED", payloadHash: hash, orderKey: "MALL-1", merchantIdentity: "AMEGO:12345678:f0401-v397" });
    expect((await db.transaction(async tx => reconcileMallInvoiceInTransaction(tx, await orderLock(tx, 1)))).invoiceStatus).toBe("VOIDED");
    await issueMallInvoice(99, { orderId: 1 }, adapter);
    await expect(retryMallInvoiceSameKey(99, { orderId: 1, expectedRevision: Number(order().revision), expectedIntentRevision: Number(intent().revision), reason: "不得重開" }, adapter)).rejects.toThrow("不可重送");
    expect(m.issue).toHaveBeenCalledTimes(1); expect(m.lookup).toHaveBeenCalledTimes(1);
    expect(db.rows.mall_order_events.filter(r => r.type === "INVOICE_VOIDED")).toHaveLength(1);
    expect(db.rows.mall_order_events.filter(r => r.type === "INVOICE_ISSUED")).toHaveLength(0);
    expect(db.rows.mall_payments[0].status).toBe("APPROVED"); expect(db.rows.mall_returns).toHaveLength(0);
  });
  it.each([{ invoice_status: 32 }, { wait: [{ invoice_type: "C0501" }] }])("pending void %# preserves allocation without claiming final void or reissuing", async changes => {
    seed(); m.issue.mockResolvedValue(null); await approve(); m.lookup.mockResolvedValue(queryResponse(payload(), { invoice_type: "C0501", invoice_status: 99, ...changes }));
    expect((await issueMallInvoice(99, { orderId: 1 }, adapter)).status).toBe("ISSUED"); expect(inv().status).toBe("issued"); expect(intent().state).toBe("CONFIRMED"); expect(m.issue).toHaveBeenCalledTimes(1);
  });
  it.each(["20260101", 20260101])("official recovered date %s feeds original allowance date, never recovery day", async invoiceDate => {
    seed(); m.issue.mockResolvedValue(null); await approve(); m.lookup.mockResolvedValue(queryResponse(payload(), { invoice_date: invoiceDate }));
    await issueMallInvoice(99, { orderId: 1 }, adapter); expect(inv().invoiceDate).toEqual(new Date("2026-01-01T00:00:00Z"));
    m.allowance.mockImplementation(async body => { expect(body.ProductItem[0].OriginalInvoiceDate).toBe(20260101); return { code: 0 }; });
    m.lookup.mockImplementation(async () => { const body = m.allowance.mock.calls[0][0]; return queryResponse(payload(), { invoice_date: invoiceDate, allowance: [{ allowance_number: body.AllowanceNumber, allowance_date: body.AllowanceDate, invoice_type: "D0401", invoice_status: 99, total_amount: body.TotalAmount, tax_amount: body.TaxAmount }] }); });
    expect((await allowanceMallInvoice(99, { invoiceId: Number(inv().id), orderId: 1, expectedRevision: Number(order().revision), reason: "原票日期", items: [{ sourceLineIndex: 0, description: "已成交商品名稱", quantity: 1, unitPrice: 400, amount: 400 }] }, financeAdapter)).success).toBe(true);
    expect(inv().invoiceDate).toEqual(new Date("2026-01-01T00:00:00Z")); expect(order().invoiceStatus).toBe("ISSUED");
  });
  it("missing official date keeps allocation terminal but allowance fails closed without fabricated date", async () => {
    seed(); m.issue.mockResolvedValue(null); await approve(); m.lookup.mockResolvedValue(queryResponse(payload(), { invoice_date: undefined }));
    await issueMallInvoice(99, { orderId: 1 }, adapter); expect(inv().invoiceDate).toBeNull(); expect(intent().state).toBe("CONFIRMED");
    await expect(allowanceMallInvoice(99, { invoiceId: Number(inv().id), orderId: 1, expectedRevision: Number(order().revision), reason: "缺日期", items: [{ sourceLineIndex: 0, description: "已成交商品名稱", quantity: 1, unitPrice: 400, amount: 400 }] }, financeAdapter)).rejects.toThrow("無法折讓");
    expect(m.allowance).not.toHaveBeenCalled(); await issueMallInvoice(99, { orderId: 1 }, adapter); expect(m.issue).toHaveBeenCalledTimes(1);
  });
  it.each(["20260230", 20261301, "2026-01-01", "20260101T00:00:00Z", 0])("invalid original civil date %s cannot fabricate a confirmed receipt", async invoiceDate => {
    seed(); m.issue.mockResolvedValue(null); await approve(); m.lookup.mockResolvedValue(queryResponse(payload(), { invoice_date: invoiceDate }));
    expect((await issueMallInvoice(99, { orderId: 1 }, adapter)).status).toBe("ISSUING"); expect(intent().state).toBe("UNKNOWN"); expect(inv().invoiceDate).toBeNull(); expect(m.issue).toHaveBeenCalledTimes(1);
  });
  it("raw first allocation omitting date preserves null, while an official issue date is retained", async () => {
    seed(); m.issue.mockResolvedValue({ code: 0, invoice_number: "AB12345678", invoice_date: "20260101" }); await approve(); expect(inv().invoiceDate).toEqual(new Date("2026-01-01T00:00:00Z"));
  });
  it("official f0401 Unix invoice_time preserves Taiwan civil date across UTC midnight", async () => {
    seed(); m.issue.mockResolvedValue({ code: 0, invoice_number: "AB12345678", invoice_time: 1767288600, random_number: "1234" });
    await approve(); expect(inv().invoiceDate).toEqual(new Date("2026-01-02T00:00:00Z")); expect(order().invoiceStatus).toBe("ISSUED"); expect(m.issue).toHaveBeenCalledTimes(1);
  });
  it("original date already bound to allocated identity cannot be overwritten by query recovery", async () => {
    seed(); m.issue.mockResolvedValue(null); await approve(); inv().invoiceNumber = "AB12345678"; inv().invoiceDate = new Date("2026-01-01T00:00:00Z");
    m.lookup.mockResolvedValue(queryResponse(payload(), { invoice_date: "20260102" }));
    await expect(issueMallInvoice(99, { orderId: 1 }, adapter)).rejects.toThrow("原發票日期不一致");
    expect(inv().invoiceDate).toEqual(new Date("2026-01-01T00:00:00Z")); expect(intent().state).toBe("UNKNOWN"); expect(m.issue).toHaveBeenCalledTimes(1);
    m.lookup.mockResolvedValue(queryResponse(payload(), { invoice_date: undefined }));
    await issueMallInvoice(99, { orderId: 1 }, adapter); expect(inv().invoiceDate).toEqual(new Date("2026-01-01T00:00:00Z")); expect(intent().state).toBe("CONFIRMED");
  });
  it("build actual typed snapshot fixture", async () => {
    seed(); Object.assign(db.rows.mall_payments[0], { status: "APPROVED", reviewedAt: at, reviewedBy: 99 });
    const built = buildMallInvoiceSnapshot(order() as unknown as MallOrder, db.rows.mall_order_items as unknown as MallOrderItem[], db.rows.mall_payments as unknown as MallPayment[], db.rows.mall_fulfillment_groups as unknown as MallFulfillmentGroup[], [], "AMEGO:12345678:f0401-v397");
    expect(built.totalAmount).toBe("400.00");
  });
  it("exact DB identity matches; unmatched DB/provider/network fail closed", () => { expect(getDb).toBe(m.getDb); expect(() => getDb()).toThrow("UNMATCHED"); expect(() => fetch("https://provider.invalid")).toThrow("UNMATCHED"); expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined(); });
  it("BASE approval creates one durable intent before external issue; replay never auto issues", async () => {
    seed(); m.issue.mockImplementation(async p => { expect(db.inTx).toBe(false); expect(intent().payloadHash).toMatch(/^[a-f0-9]{64}$/); expect(p.items[0].description).toBe("已成交商品名稱"); return { code: 0, invoice_number: "AB12345678" }; });
    expect((await approve()).status).toBe("APPROVED"); expect(db.rows.mall_order_events.filter(r => r.type === "INVOICE_FINANCE_REQUIRED")).toEqual([]); expect(order().invoiceStatus).toBe("ISSUED"); expect(db.rows.mall_invoice_intents).toHaveLength(1); await approve(); expect(m.issue).toHaveBeenCalledTimes(1); expect(db.rows.mall_order_events.filter(r => r.type === "INVOICE_ISSUED")).toHaveLength(1);
  });
  it("timeout leaves approved payment committed and UNKNOWN; repeat only original key and merchant", async () => { seed(); m.issue.mockRejectedValue(new Error("timeout")); await approve(); expect(db.rows.mall_payments[0].status).toBe("APPROVED"); expect(intent().state).toBe("UNKNOWN"); m.lookup.mockResolvedValue({ code: 71 }); await issueMallInvoice(99, { orderId: 1 }, adapter); m.lookup.mockResolvedValue({ code: 51 }); await issueMallInvoice(99, { orderId: 1 }, adapter); expect(m.issue).toHaveBeenCalledTimes(1); expect(m.lookup).toHaveBeenLastCalledWith("MALL-1", "AMEGO:12345678:f0401-v397"); expect(intent().state).toBe("UNKNOWN"); });
  it("official nested query numeric upload pending restores allocation permanently", async () => { seed(); m.issue.mockRejectedValue(new Error("timeout")); await approve(); m.lookup.mockResolvedValue(queryResponse()); const restored = await issueMallInvoice(99, { orderId: 1 }, adapter); expect(restored.invoiceNumber).toBe("AB12345678"); expect(intent().state).toBe("CONFIRMED"); await issueMallInvoice(99, { orderId: 1 }, adapter); expect(m.issue).toHaveBeenCalledTimes(1); expect(m.lookup).toHaveBeenCalledTimes(1); });
  it.each([1, 2, 3, 31, 32, 91, 99])("query status %i allocation is never a permission to reissue", async status => { seed(); m.issue.mockResolvedValue(null); await approve(); m.lookup.mockResolvedValue(queryResponse(payload(), { invoice_status: status })); expect((await issueMallInvoice(99, { orderId: 1 }, adapter)).status).toBe("ISSUED"); expect(m.issue).toHaveBeenCalledTimes(1); });
  it.each([{ order_id: "MALL-2" }, { buyer_identifier: "87654321" }, { buyer_name: "錯買方" }, { total_amount: 401 }, { sales_amount: 399 }, { tax_amount: 1 }, { seller_identifier: "87654321" }, { invoice_number: "WRONG" }])("wrong query identity/amount %# rejected without issue", async changes => { seed(); m.issue.mockResolvedValue(null); await approve(); m.lookup.mockResolvedValue(queryResponse(payload(), changes)); expect((await issueMallInvoice(99, { orderId: 1 }, adapter)).status).toBe("ISSUING"); expect(intent().state).toBe("UNKNOWN"); expect(m.issue).toHaveBeenCalledTimes(1); });
  it("query missing buyer or numeric status is not a verified recovery", async () => { seed(); m.issue.mockResolvedValue(null); await approve(); const p = payload(); expect(() => parseMallInvoiceReceipt({ code: 0, data: { invoice_number: "AB12345678", order_id: "MALL-1" } }, p, true)).toThrow("身份不一致"); expect(parseMallInvoiceReceipt(queryResponse(p, { invoice_status: "issued" }), p, true)).toBeNull(); });
  it("provider success then local crash retains payment and recovers without reissue", async () => { seed(); m.issue.mockImplementation(async () => { db.failNext = "invoices"; return { code: 0, invoice_number: "AB12345678" }; }); await approve(); expect(db.rows.mall_payments[0].status).toBe("APPROVED"); expect(intent().state).toBe("SENDING"); m.lookup.mockResolvedValue(queryResponse()); expect((await issueMallInvoice(99, { orderId: 1 }, adapter)).status).toBe("ISSUED"); expect(m.issue).toHaveBeenCalledTimes(1); });
  it("parallel first and manual call sends once; late unknown cannot overwrite receipt", async () => { seed(); let release: (r: unknown) => void = m.forbidden; m.issue.mockImplementation(() => new Promise(r => { release = r; })); const first = approve(); await vi.waitFor(() => expect(m.issue).toHaveBeenCalledTimes(1)); m.lookup.mockResolvedValue(queryResponse()); await issueMallInvoice(99, { orderId: 1 }, adapter); release(null); await first; expect(order().invoiceStatus).toBe("ISSUED"); expect(m.issue).toHaveBeenCalledTimes(1); });
  it("pure warehouse uses frozen personal invoice name without recipient", async () => { seed(); m.issue.mockResolvedValue({ code: 0, invoice_number: "AB12345678" }); await approve(); expect(payload().buyerName).toBe("會員凍結姓名"); expect(order().recipientSnapshot).toBeNull(); expect(payload().items[0].unitPrice).toBe("400.00"); });
  it("company title remains BuyerName; exact B2B tax equals total", async () => { seed(); order().invoiceSnapshot = { taxId: "87654321", invoiceTitle: "公司抬頭", email: "", buyerName: "公司抬頭", buyerNameSource: "COMPANY_TITLE" }; m.issue.mockResolvedValue(null); await approve(); const p = payload(); const body = mallInvoiceBody(p); expect(body.BuyerName).toBe("公司抬頭"); expect(body.ProductItem[0].Description).toBe("已成交商品名稱"); expect(body.TaxAmount).toBe("19.00"); expect(body.SalesAmount).toBe("381.00"); expect(body.DetailVat).toBe(1); expect(body.DetailAmountRound).toBe(0); });
  it("multi-product stable original snapshots and decimal detail with integral total", async () => { seed(); db.rows.mall_order_items[0].quantity = 2; db.rows.mall_order_items[0].unitPrice = "199.50"; db.rows.mall_order_items[0].lineTotal = "399.00"; const snapshot = db.rows.mall_order_items[0].snapshot as MallOrderItem["snapshot"]; snapshot.unitPrice = "199.50"; db.rows.mall_order_items.push({ ...structuredClone(db.rows.mall_order_items[0]), id: 2, quantity: 1, unitPrice: "1.00", lineTotal: "1.00", snapshot: { ...snapshot, productName: "第二商品", unitPrice: "1.00" } }); m.issue.mockResolvedValue(null); await approve(); expect(payload().items.map(i => i.description)).toEqual(["已成交商品名稱", "第二商品"]); expect(mallInvoiceBody(payload()).ProductItem[0].UnitPrice).toBe("199.50"); expect(payload().totalAmount).toBe("400.00"); });
  it("fractional promotion total persists FINANCE_REQUIRED exact amount without IO or rounding", async () => { seed(false, "399.99"); await approve(); expect(db.rows.mall_payments[0].status).toBe("APPROVED"); expect(intent().state).toBe("FINANCE_REQUIRED"); expect(payload().totalAmount).toBe("399.99"); expect(m.issue).not.toHaveBeenCalled(); await issueMallInvoice(99, { orderId: 1 }, adapter); expect(m.issue).not.toHaveBeenCalled(); expect(() => mallInvoiceBody(payload())).toThrow("FINANCE_REQUIRED"); });
  it("missing frozen buyer never invents recipient or rolls approval back", async () => { seed(); order().invoiceSnapshot = { taxId: "", invoiceTitle: "", email: "" }; await approve(); expect(db.rows.mall_payments[0].status).toBe("APPROVED"); expect(db.rows.mall_invoice_intents).toHaveLength(0); expect(m.issue).not.toHaveBeenCalled(); expect(db.rows.mall_order_events.some(r => r.type === "INVOICE_FINANCE_REQUIRED")).toBe(true); });
  it("snapshot sum mismatch never silently reads current SKU or rolls approved funds back", async () => { seed(); db.rows.mall_order_items[0].lineTotal = "401.00"; await approve(); expect(db.rows.mall_payments[0].status).toBe("APPROVED"); expect(db.rows.mall_invoice_intents).toHaveLength(0); expect(m.issue).not.toHaveBeenCalled(); });
  it("BASE waits for zero quote acceptance then auto issues complete order", async () => { seed(true); await approve(); expect(db.rows.mall_invoice_intents).toHaveLength(0); m.issue.mockResolvedValue({ code: 0, invoice_number: "AB12345678" }); await acceptExtraCharge(7, { groupId: 1, quoteRevision: 1 }, adapter); expect(intent().state).toBe("CONFIRMED"); expect(db.rows.mall_payments).toHaveLength(1); await acceptExtraCharge(7, { groupId: 1, quoteRevision: 1 }, adapter); expect(m.issue).toHaveBeenCalledTimes(1); });
  it("last EXTRA approval triggers exact complete invoice and freezes quote changes", async () => { seed(true); await approve(); Object.assign(db.rows.mall_extra_charge_quotes[0], { amount: "100.00", status: "ACCEPTED", acceptedAt: at }); db.rows.mall_fulfillment_groups[0].extraChargeStatus = "ACCEPTED"; db.rows.mall_payments.push({ ...structuredClone(db.rows.mall_payments[0]), id: 2, purpose: "EXTRA", groupId: 1, quoteId: 1, amount: "100.00", status: "REVIEWING", reviewedBy: null, reviewedAt: null }); m.issue.mockResolvedValue({ code: 0, invoice_number: "AB12345678" }); await reviewPayment(99, { paymentId: 2, approved: true }, adapter); expect(payload().totalAmount).toBe("500.00"); expect(payload().items[1].sourceGroupId).toBe(1); await expect(quoteExtraCharge(99, { groupId: 1, amount: "101.00", description: "改價" })).rejects.toThrow("發票"); });
  it("rejected approval no invoice intent or provider", async () => { seed(); await reviewPayment(99, { paymentId: 1, approved: false, reason: "核款不符", reasonCode: "DETAIL_MISMATCH", customerReason: "匯款資料與本筆應收不符，請核對後補傳。" }, adapter); expect(order().paymentStatus).toBe("REJECTED"); expect(db.rows.mall_invoice_intents).toHaveLength(0); expect(m.issue).not.toHaveBeenCalled(); });
  it("manual invoice grant does not inherit mall_orders only", async () => { seed(); m.permissions.mockResolvedValue(["mall_orders"]); await expect(issueMallInvoice(7, { orderId: 1 }, adapter)).rejects.toThrow("財務"); expect(m.issue).not.toHaveBeenCalled(); });
  it("PREPARED crash before send may be proven NOT_SENT and finance retries SAME immutable payload/key", async () => { seed(); const p = await prepareOnly(); expect(p).not.toBeNull(); await markMallInvoiceNotSent(99, { orderId: 1, expectedIntentRevision: Number(intent().revision), reason: "確認尚無dispatch claim" }); const hash = intent().payloadHash; m.issue.mockResolvedValue({ code: 0, invoice_number: "AB12345678" }); await retryMallInvoiceSameKey(99, { orderId: 1, expectedRevision: Number(order().revision), expectedIntentRevision: Number(intent().revision), reason: "受控原key" }, adapter); expect(intent().payloadHash).toBe(hash); expect(m.issue.mock.calls[0][0].orderKey).toBe("MALL-1"); });
  it("UNKNOWN and issued always reject controlled reissue", async () => { seed(); m.issue.mockResolvedValue(null); await approve(); const retry = () => retryMallInvoiceSameKey(99, { orderId: 1, expectedRevision: Number(order().revision), expectedIntentRevision: Number(intent().revision), reason: "財務確認" }, adapter); await expect(retry()).rejects.toThrow("不可重送"); m.lookup.mockResolvedValue(queryResponse()); await issueMallInvoice(99, { orderId: 1 }, adapter); await expect(retry()).rejects.toThrow("不可重送"); expect(m.issue).toHaveBeenCalledTimes(1); });
  it("audited definitive rejection can finance retry while raw nonzero is UNKNOWN", async () => { seed(); m.issue.mockResolvedValue({ code: 10 }); await approve(); expect(intent().state).toBe("UNKNOWN"); db = new MemoryDb(); seed(); m.issue.mockResolvedValue({ code: 422, rejection: "no-allocation" }); const safe = { ...adapter, safeRejection: (r: unknown) => (r as Row)?.rejection === "no-allocation" }; await reviewPayment(99, { paymentId: 1, approved: true }, safe); expect(intent().state).toBe("REJECTED"); m.issue.mockResolvedValue({ code: 0, invoice_number: "AB12345678" }); await retryMallInvoiceSameKey(99, { orderId: 1, expectedRevision: Number(order().revision), expectedIntentRevision: Number(intent().revision), reason: "已確認原key安全" }, safe); expect(intent().state).toBe("CONFIRMED"); });
  it("tampered frozen payload/hash blocks dispatch, not a changed current product name", async () => { seed(); const prepared = await prepareOnly(); payload().buyerName = "被改快照"; await expect(dispatchPreparedMallInvoice(99, prepared!, adapter)).rejects.toThrow("hash"); expect(m.issue).not.toHaveBeenCalled(); });
  it("no auto sweep on old approved replay and legacy issued never reissues", async () => { seed(); await prepareOnly(); db.rows.mall_invoice_intents = []; order().invoiceStatus = "ISSUED"; order().invoiceNumber = "AB12345678"; inv().invoiceNumber = "AB12345678"; inv().status = "issued"; expect((await issueMallInvoice(99, { orderId: 1 }, adapter)).status).toBe("ISSUED"); expect(m.issue).not.toHaveBeenCalled(); });
  it("legacy unresolved reservation without original merchant fails finance closed", async () => { seed(); await prepareOnly(); db.rows.mall_invoice_intents = []; await expect(issueMallInvoice(99, { orderId: 1 }, adapter)).rejects.toThrow("歷史"); expect(m.issue).not.toHaveBeenCalled(); expect(m.lookup).not.toHaveBeenCalled(); });
  it("void acceptance requires original nested numeric finality, then same-tx evidence replay", async () => { seed(); m.issue.mockResolvedValue({ code: 0, invoice_number: "AB12345678" }); await approve(); m.void.mockResolvedValue({ code: 0 }); m.lookup.mockResolvedValue(queryResponse(payload(), { invoice_type: "C0501", invoice_status: 32 })); const input = () => ({ invoiceId: Number(inv().id), orderId: 1, expectedRevision: Number(order().revision), reason: "財務作廢" }); expect((await voidMallInvoice(99, input(), financeAdapter)).success).toBe(false); expect(order().invoiceStatus).toBe("ISSUED"); m.lookup.mockResolvedValue(queryResponse(payload(), { invoice_type: "C0501", invoice_status: 99 })); expect((await voidMallInvoice(99, input(), financeAdapter)).success).toBe(true); expect(order().invoiceStatus).toBe("VOIDED"); await voidMallInvoice(99, input(), financeAdapter); expect(m.void).toHaveBeenCalledTimes(1); });
  it("pending wait or wrong buyer cannot confirm void", async () => { seed(); m.issue.mockResolvedValue({ code: 0, invoice_number: "AB12345678" }); await approve(); m.void.mockResolvedValue({ code: 0 }); m.lookup.mockResolvedValue(queryResponse(payload(), { invoice_type: "C0501", invoice_status: 99, wait: [{ invoice_type: "C0501" }] })); expect((await voidMallInvoice(99, { invoiceId: Number(inv().id), orderId: 1, expectedRevision: Number(order().revision), reason: "財務" }, financeAdapter)).success).toBe(false); });
  it("free allowance identity rejected; exact original line official g0401 and allowance[] recover without refund", async () => {
    seed(); m.issue.mockResolvedValue({ code: 0, invoice_number: "AB12345678", invoice_date: "20261116" }); await approve();
    const base = { invoiceId: Number(inv().id), orderId: 1, expectedRevision: Number(order().revision), reason: "財務折讓" };
    await expect(allowanceMallInvoice(99, { ...base, items: [{ description: "自由品名", quantity: 1, unitPrice: 400, amount: 400 }] }, financeAdapter)).rejects.toThrow("sourceLineIndex");
    m.allowance.mockImplementation(async body => { expect(db.inTx).toBe(false); expect(body.ProductItem[0].OriginalInvoiceNumber).toBe("AB12345678"); expect(body.TotalAmount).toBe("400.00"); return { code: 0 }; });
    m.lookup.mockImplementation(async () => { const body = m.allowance.mock.calls[0][0]; return queryResponse(payload(), { allowance: [{ allowance_number: body.AllowanceNumber, allowance_date: body.AllowanceDate, invoice_type: "D0401", invoice_status: 99, total_amount: body.TotalAmount, tax_amount: body.TaxAmount }] }); });
    const input = { ...base, items: [{ sourceLineIndex: 0, description: "已成交商品名稱", quantity: 1, unitPrice: 400, amount: 400 }] }; expect((await allowanceMallInvoice(99, input, financeAdapter)).success).toBe(true); expect(order().invoiceStatus).toBe("ISSUED"); const evidence = await db.transaction(async tx => mallInvoiceAllowanceEvidenceInTransaction(tx, await orderLock(tx, 1))); expect(evidence.confirmedAllowanceAmount).toBe("400.00"); expect(evidence.authorizesRefund).toBe(false); await allowanceMallInvoice(99, input, financeAdapter); expect(m.allowance).toHaveBeenCalledTimes(1); await expect(voidMallInvoice(99, { ...base, expectedRevision: Number(order().revision) }, financeAdapter)).rejects.toThrow("折讓");
  });
  it("exact B2B allowance totals are NET plus tax, old algorithms never called", async () => { seed(); order().invoiceSnapshot = { taxId: "87654321", invoiceTitle: "公司", email: "", buyerName: "公司" }; await prepareOnly(); const body = buildMallAllowanceBody(payload(), "AB12345678", 20261116, "MA00000000000001", "20261116", [{ sourceLineIndex: 0, description: "已成交商品名稱", quantity: 1, unitPrice: 400, amount: 400 }]); expect(body.TotalAmount).toBe("381.00"); expect(body.TaxAmount).toBe("19.00"); expect(body.ProductItem[0].Amount).toBe("381.00"); });
  it("allowance timeout is durable UNKNOWN and retry queries no second g0401", async () => { seed(); m.issue.mockResolvedValue({ code: 0, invoice_number: "AB12345678", invoice_date: "20261116" }); await approve(); m.allowance.mockRejectedValue(new Error("timeout")); m.lookup.mockResolvedValue({ code: 71 }); const input = () => ({ invoiceId: Number(inv().id), orderId: 1, expectedRevision: Number(order().revision), reason: "財務折讓", items: [{ sourceLineIndex: 0, description: "已成交商品名稱", quantity: 1, unitPrice: 400, amount: 400 }] }); await allowanceMallInvoice(99, input(), financeAdapter); await allowanceMallInvoice(99, input(), financeAdapter); expect(m.allowance).toHaveBeenCalledTimes(1); expect(db.rows.invoice_allowances).toHaveLength(1); expect(order().invoiceStatus).toBe("ISSUED"); });
  it("bare legacy voided row cannot authorize reconciliation/refund", async () => { seed(); m.issue.mockResolvedValue({ code: 0, invoice_number: "AB12345678" }); await approve(); inv().status = "voided"; inv().amegoResponse = { code: 0 }; const o = await db.transaction(async tx => reconcileMallInvoiceInTransaction(tx, await orderLock(tx, 1))); expect(o.invoiceStatus).toBe("ISSUED"); });
});
