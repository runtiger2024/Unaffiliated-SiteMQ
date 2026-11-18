import { rbfMallCallerFixtures } from "./RBF-recovery-helper";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL, sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { Tx } from "./services/mallCore";
import type { MallOrder, MallOrderItem, MallReturn } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
const mocks = vi.hoisted(() => {
  delete process.env.DATABASE_URL;
  delete process.env.V394_TEST_DATABASE_URL;
  for (const key of Object.keys(process.env)) {
    if (/^PG/i.test(key) || /DATABASE_URL$/i.test(key)) delete process.env[key];
  }
  const forbidden = () => { throw new Error("UNMATCHED_PAYMENT_DB_OR_PROVIDER_FORBIDDEN"); };
  globalThis.fetch = forbidden;
  return {
    getDb: vi.fn<() => Promise<unknown>>(async () => forbidden()),
    withTransaction: vi.fn<(fn: (tx: import("./services/mallCore").Tx) => Promise<unknown>) => Promise<unknown>>(async () => forbidden()),
    getUserPermissions: vi.fn<(id: number) => Promise<string[]>>(forbidden),
    issue: vi.fn<(payload: import("../shared/mallV397Invoice").MallInvoiceIntentPayload) => Promise<unknown>>(forbidden),
    lookup: vi.fn<(key: string, merchant: string) => Promise<unknown>>(forbidden),
    forbidden,
  };
});
// Exact absolute .ts paths are mandatory. Missing mock exports throw; no fallback.
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => mocks);
vi.mock("/home/ubuntu/piggy-code-review/server/_core/env.ts", () => ({ ENV: {} }));
vi.mock("pg", () => ({ Pool: mocks.forbidden, Client: mocks.forbidden, default: { Pool: mocks.forbidden, Client: mocks.forbidden } }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/amego.ts", () => ({ issueMallInvoiceExact: mocks.issue, queryMallInvoiceExact: mocks.lookup, voidMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); }, allowanceMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); },
  issueInvoice: mocks.forbidden,
  queryInvoice: mocks.forbidden,
  voidInvoice: mocks.forbidden,
  issueAllowance: mocks.forbidden,
  isAmegoAllowanceSuccess: mocks.forbidden,
  getAllowanceNumber: mocks.forbidden,
  isAmegoSuccess: (r: { code?: number; invoice_number?: string }) => r?.code === 0 && !!r.invoice_number,
}));
import {
  submitPaymentProof as actualSubmitPaymentProof, reviewPayment as actualReviewPayment, quoteExtraCharge, acceptExtraCharge, pendingPaymentCount,
} from "/home/ubuntu/piggy-code-review/server/services/mallPayments.ts";
import { itemDTO, listOrders, orderDTO } from "/home/ubuntu/piggy-code-review/server/services/mallQueries.ts";
import { issueMallInvoice } from "/home/ubuntu/piggy-code-review/server/services/mallInvoice.ts";
import { mallAdminRouter } from "/home/ubuntu/piggy-code-review/server/routers/mallAdmin.ts";
const dialect = new PgDialect();
type Row = Record<string, unknown>;
type Table = Parameters<typeof getTableName>[0];
const created = new Date("2026-01-01T00:00:00Z");
const proof = "https://res.cloudinary.com/payment-test-only/image/upload/proof.jpg";
/** Finite in-memory transaction mock: real Drizzle predicates + commit/rollback.
 * Transactions serialize to model the shared parent order lock, NOT live PG.
 * Every unrecognized table, SQL form or execute operation fails closed. */
class MemoryDb {
  rows: Record<string, Row[]> = Object.fromEntries([
    "mall_orders", "mall_fulfillment_groups", "mall_extra_charge_quotes", "mall_payments",
    "mall_order_items", "mall_returns", "mall_order_events", "users", "system_settings",
    "activity_logs", "payment_proof_events", "notifications", "notification_outbox", "mall_invoice_intents", "invoices",
  ].map(name => [name, []]));
  calls: string[] = [];
  predicates: string[] = [];
  commits = 0;
  rollbacks = 0;
  private tail = Promise.resolve();
  table(name: string) {
    if (!(name in this.rows)) throw new Error(`UNSUPPORTED_MOCK_TABLE:${name}`);
    return this.rows[name];
  }
  matches(row: Row, condition?: SQL) {
    if (!condition) return true;
    const query = dialect.sqlToQuery(condition);
    this.predicates.push(query.sql);
    // Evaluate the correlated REVIEWING EXISTS from the actual service SQL.
    let expression = query.sql.replace(
      /exists \(select 1 from "mall_payments" where \("mall_payments"\."orderId" = "mall_orders"\."id" and "mall_payments"\."status" = \$(\d+)\)\)/gi,
      (_, n) => String(this.table("mall_payments").some(p => p.orderId === row.id && p.status === query.params[Number(n) - 1]))
    );
    if (/\b(select|exists)\b/i.test(expression)) throw new Error(`UNSUPPORTED_MOCK_SQL:${query.sql}`);
    expression = expression
      .replace(/"[^"]+"\."([^"]+)"/g, (_, field) => `r[${JSON.stringify(field === "settingKey" ? "key" : field)}]`)
      .replace(/\$(\d+)/g, (_, n) => `p[${Number(n) - 1}]`)
      .replace(/(r\["[^"]+"\]) ilike (p\[\d+\])/gi, "like($1,$2)")
      .replace(/\bAND\b/gi, "&&").replace(/\bOR\b/gi, "||")
      .replace(/\bIS NOT NULL\b/gi, "!= null").replace(/\bIS NULL\b/gi, "== null")
      .replace(/<>/g, "!==").replace(/(?<![<>!=])=(?!=)/g, "===");
    try {
      return !!Function("r", "p", "like", `return (${expression})`)(row, query.params,
        (value: string, pattern: string) => value.toLowerCase().includes(pattern.replace(/^%|%$/g, "").toLowerCase()));
    } catch { throw new Error(`UNSUPPORTED_MOCK_SQL:${query.sql}`); }
  }
  select(projection?: Row) {
    const state: { table?: Table; condition?: SQL; limit?: number; offset: number; sort?: SQL[] } = { offset: 0 };
    const chain = {
      from: (table: Table) => { state.table = table; this.table(getTableName(table)); return chain; },
      where: (condition: SQL) => { state.condition = condition; return chain; },
      orderBy: (...sort: SQL[]) => { state.sort = sort; return chain; },
      limit: (limit: number) => { state.limit = limit; return chain; },
      offset: (offset: number) => { state.offset = offset; return chain; },
      for: (mode: string) => { this.calls.push(`lock:${getTableName(state.table!)}:${mode}`); return chain; },
      // SQLWrapper for drizzle exists(): execute the generated predicate, not a stubbed boolean.
      getSQL: () => sql`select 1 from ${state.table!} where ${state.condition!}`,
      then: (resolve: (r: Row[]) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(() => {
        const name = getTableName(state.table!);
        this.calls.push(`select:${name}`);
        let result = this.table(name).filter(row => this.matches(row, state.condition)).map(row => structuredClone(row));
        if (projection && "count" in projection) return [{ count: result.length }];
        if (state.sort?.length) {
          const sort = dialect.sqlToQuery(state.sort[0]).sql;
          const match = sort.match(/"[^"]+"\."([^"]+)" (asc|desc)/i);
          if (!match) throw new Error(`UNSUPPORTED_MOCK_SORT:${sort}`);
          result.sort((a, b) => (Number(a[match[1]]) - Number(b[match[1]])) * (match[2].toLowerCase() === "desc" ? -1 : 1));
        }
        result = result.slice(state.offset, state.limit === undefined ? undefined : state.offset + state.limit);
        if (projection) result = result.map(row => Object.fromEntries(Object.keys(projection).map(key => [key, row[key]])));
        return result;
      }).then(resolve, reject),
    };
    return chain;
  }
  mutation(name: string, apply: () => Row[]) {
    let done: Row[] | undefined;
    const run = () => {
      if (done) return structuredClone(done);
      this.calls.push(`write:${name}`);
      done = apply();
      return structuredClone(done);
    };
    const chain = {
      returning: (_?: unknown) => Promise.resolve().then(run),
      onConflictDoNothing: () => chain,
      then: (resolve: (r: Row[]) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject),
    };
    return chain;
  }
  insert(table: Table) {
    const name = getTableName(table);
    return { values: (values: Row) => this.mutation(name, () => {
      const rows = this.table(name);
      if (name === "mall_order_events" && rows.some(r => r.orderId === values.orderId && r.dedupeKey === values.dedupeKey)) return [];
      if (name === "mall_payments" && values.quoteId && rows.some(r => r.quoteId === values.quoteId)) return [];
      const row = { id: Math.max(0, ...rows.map(r => Number(r.id))) + 1, ...defaults(name), ...structuredClone(values) };
      rows.push(row);
      return [row];
    }) };
  }
  update(table: Table) {
    const name = getTableName(table);
    return { set: (fields: Row) => ({ where: (condition: SQL) => this.mutation(name, () => this.table(name).filter(row => this.matches(row, condition)).map(row => {
      for (const [key, value] of Object.entries(fields)) {
        if (value instanceof SQL) {
          const query = dialect.sqlToQuery(value);
          if (!/\."revision" \+ 1$/.test(query.sql)) throw new Error(`UNSUPPORTED_MOCK_UPDATE:${query.sql}`);
          row[key] = Number(row[key]) + 1;
        } else row[key] = structuredClone(value);
      }
      return row;
    })) }) };
  }
  execute() { throw new Error("UNEXPECTED_MOCK_EXECUTE_FORBIDDEN"); }
  async transaction<T>(fn: (tx: Tx) => Promise<T>) {
    let release!: () => void;
    const prior = this.tail;
    this.tail = new Promise<void>(r => { release = r; });
    await prior;
    const before = structuredClone(this.rows);
    try { const result = await fn(this as unknown as Tx); this.commits++; return result; }
    catch (error) { this.rows = before; this.rollbacks++; throw error; }
    finally { release(); }
  }
}
function defaults(name: string): Row {
  const common = { revision: 1, createdAt: created, updatedAt: created };
  if (name === "mall_payments") return { ...common, purpose: "BASE", amount: "400.00", currency: "TWD", status: "PENDING", groupId: null, quoteId: null, proofUrl: null, bankLastFive: null, note: null, submittedAt: null, reviewedAt: null, reviewedBy: null, reviewReason: null };
  if (name === "invoices") return { ...common, invoiceDate: null, invoiceNumber: null, amegoResponse: null };
  if (name === "mall_invoice_intents") return { ...common, attemptedAt: null, confirmedAt: null, lastError: null, preparedAt: created };
  if (name === "mall_extra_charge_quotes") return { ...common, status: "QUOTED", acceptedAt: null, acceptedBy: null };
  return common;
}
let db: MemoryDb;
const enrichProof = rbfMallCallerFixtures();
const submitPaymentProof: typeof actualSubmitPaymentProof = (userId, input) => actualSubmitPaymentProof(userId, enrichProof(db.rows, input));
const reviewPayment: typeof actualReviewPayment = (actor, input, adapter) => actualReviewPayment(actor, enrichProof(db.rows, input), adapter);
function seed() {
  db.rows.mall_orders = [{ id: 1, userId: 10, orderNo: "TEST-PAYMENT-1", status: "OPEN", paymentStatus: "PENDING", amount: "400.00", currency: "TWD", revision: 1, invoiceStatus: "NONE", invoiceRequestKey: null, invoiceId: null, invoiceNumber: null, expiresAt: null, paymentWindowHours: null, customerNote: null, recipientSnapshot: { name: "測試收件人", phone: "TEST_PHONE", address: "測試專用地址" }, invoiceSnapshot: { type: "PERSONAL", taxId: "", invoiceTitle: "", email: "test@example.invalid", buyerName: "測試會員", buyerNameSource: "MEMBER_SNAPSHOT" }, createdAt: created, updatedAt: created }];
  db.rows.mall_fulfillment_groups = [{ id: 1, orderId: 1, deliveryMode: "DIRECT_TW", warehouseId: 1, saleMode: "IN_STOCK", batchKey: "", warehouseSnapshot: { id: 1, code: "TEST", name: "測試倉" }, recipientSnapshot: db.rows.mall_orders[0].recipientSnapshot, status: "PENDING", extraChargeStatus: "UNCONFIRMED", quoteRevision: 0, trackingNumber: null, carrier: null, fulfilledAt: null, completedAt: null, createdAt: created, updatedAt: created }];
  db.rows.mall_payments = [{ id: 1, orderId: 1, userId: 10, ...defaults("mall_payments") }];
  db.rows.mall_order_items = [{ id: 1, orderId: 1, groupId: 1, warehouseId: 1, quantity: 1, deliveryMode: "DIRECT_TW", unitPrice: "400.00", lineTotal: "400.00", snapshot: { productName: "測試商品", unitPrice: "400.00" } }];
  db.rows.users = [{ id: 10, lineUserId: null }];
  db.rows.system_settings = [{ id: 1, key: "cloudinary_cloud_name", settingKey: "cloudinary_cloud_name", value: "payment-test-only" }, { key: "amego_company_ban", value: "12345678" }];
}
beforeEach(() => {
  vi.clearAllMocks();
  db = new MemoryDb(); seed();
  mocks.getUserPermissions.mockResolvedValue(["invoices"]);
  mocks.issue.mockResolvedValue({ code: 0, invoice_number: "AB12345678", invoice_date: "20260101" });
  mocks.lookup.mockImplementation(mocks.forbidden);
  mocks.getDb.mockImplementation(async () => db);
  mocks.withTransaction.mockImplementation(fn => db.transaction(fn));
});
async function readyForManual() {
  await approveBase(); const q = await quoteExtraCharge(99, zeroInput);
  // Typed historical accepted quote fixture, no automatic hook replay or historical sweep.
  Object.assign(db.rows.mall_extra_charge_quotes[0], { status: "ACCEPTED", acceptedAt: created, acceptedBy: 10 });
  Object.assign(db.rows.mall_fulfillment_groups[0], { extraChargeStatus: "NOT_REQUIRED" });
  return q;
}
const zeroInput = { groupId: 1, amount: "0.00", description: "確認無額外服務費" };
async function approveBase() {
  await submitPaymentProof(10, { orderId: 1, proofUrl: proof });
  await reviewPayment(99, { paymentId: 1, approved: true });
}
async function approveZero() {
  await approveBase();
  const quote = await quoteExtraCharge(99, zeroInput);
  await acceptExtraCharge(10, { groupId: 1, quoteRevision: quote.revision });
  return quote;
}
const adapter = () => ({ issue: mocks.issue, lookup: mocks.lookup });
const caller = () => { const api = mallAdminRouter.createCaller({ user: { id: 99, role: "admin", email: null }, req: {}, res: {} } as unknown as TrpcContext); return new Proxy(api, { get(target, key) { return key === "reviewPayment" ? (input: Parameters<typeof api.reviewPayment>[0]) => api.reviewPayment(enrichProof(db.rows, input)) : Reflect.get(target, key); } }); };
const writes = () => db.calls.filter(c => c.startsWith("write:"));

describe("V394 payment 安全正向回歸", () => {
  it("BASE 400＋零元確認開票後，非零/改內容報價拒絕且發票與付款不漂移", async () => {
    const quote = await approveZero(); const inv = adapter();
    const issued = await issueMallInvoice(99, { orderId: 1 }, inv);
    expect(issued.status).toBe("ISSUED");
    const before = structuredClone(db.rows); const writeCount = writes().length;
    await expect(quoteExtraCharge(99, { ...zeroInput, amount: "50.00" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(quoteExtraCharge(99, { ...zeroInput, description: "另一個費用說明" })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows).toEqual(before); expect(writes()).toHaveLength(writeCount);
    expect(db.rows.mall_payments.map(p => p.amount)).toEqual(["400.00"]);
    expect(db.rows.invoices[0].totalAmount).toBe("400.00");
    expect(await quoteExtraCharge(99, { ...zeroInput, amount: "0" })).toMatchObject({ id: quote.id, amount: "0.00", description: zeroInput.description, status: "ACCEPTED" });
    expect(db.rows).toEqual(before); expect(writes()).toHaveLength(writeCount);
    await issueMallInvoice(99, { orderId: 1 }, inv);
    expect(inv.issue).toHaveBeenCalledTimes(1); expect(inv.lookup).not.toHaveBeenCalled();
  });
  it("開票後相同報價/接受/同款憑證/核准 retry 全部只回既有值，不新增款或稽核", async () => {
    await approveBase();
    const input = { ...zeroInput, amount: "50.00" };
    const q = await quoteExtraCharge(99, input);
    await acceptExtraCharge(10, { groupId: 1, quoteRevision: q.revision });
    await submitPaymentProof(10, { orderId: 1, paymentId: 2, proofUrl: proof });
    await reviewPayment(99, { paymentId: 2, approved: true });
    const inv = adapter(); await issueMallInvoice(99, { orderId: 1 }, inv);
    const before = structuredClone(db.rows); const writeCount = writes().length;
    expect(await quoteExtraCharge(99, input)).toMatchObject({ id: q.id, amount: "50.00", status: "ACCEPTED" });
    await acceptExtraCharge(10, { groupId: 1, quoteRevision: q.revision });
    expect(await submitPaymentProof(10, { orderId: 1, paymentId: 2, proofUrl: proof })).toMatchObject({ id: 2, status: "APPROVED" });
    await reviewPayment(99, { paymentId: 2, approved: true });
    expect(db.rows).toEqual(before); expect(writes()).toHaveLength(writeCount);
    expect(db.rows.invoices[0].totalAmount).toBe("450.00");
  });
  it("相同 quote 重試在配送完成後仍冪等，但不同報價不能變更", async () => {
    const q = await approveZero(); const inv = adapter(); await issueMallInvoice(99, { orderId: 1 }, inv);
    db.rows.mall_fulfillment_groups[0].status = "FULFILLED";
    db.rows.mall_orders[0].status = "COMPLETED";
    const before = structuredClone(db.rows);
    expect(await quoteExtraCharge(99, zeroInput)).toMatchObject({ id: q.id, amount: "0.00" });
    expect(await acceptExtraCharge(10, { groupId: 1, quoteRevision: q.revision })).toMatchObject({ id: 1, extraChargeStatus: "NOT_REQUIRED" });
    await expect(quoteExtraCharge(99, { ...zeroInput, amount: "50" })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows).toEqual(before);
  });
  it.each(["ISSUING", "ISSUED", "ERROR", "VOIDED"])("invoice %s 禁止新 quote、改 quote 或首次接受以新增付款", async invoiceStatus => {
    const q = await quoteExtraCharge(99, { ...zeroInput, amount: "50" });
    db.rows.mall_orders[0].invoiceStatus = invoiceStatus;
    const before = structuredClone(db.rows);
    await expect(quoteExtraCharge(99, { ...zeroInput, amount: "60" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(acceptExtraCharge(10, { groupId: 1, quoteRevision: q.revision })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows).toEqual(before);
    db.rows.mall_extra_charge_quotes = [];
    await expect(quoteExtraCharge(99, zeroInput)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows.mall_extra_charge_quotes).toEqual([]);
  });
  it.each([{ invoiceRequestKey: "MALL-1", invoiceId: null }, { invoiceRequestKey: null, invoiceId: 9 }])("NONE 但已有 durable intent %j 仍 fail-closed", async intent => {
    Object.assign(db.rows.mall_orders[0], intent);
    const before = structuredClone(db.rows);
    await expect(quoteExtraCharge(99, zeroInput)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows).toEqual(before);
  });
  it("真正 invoice prepare 與 requote 並發：intent 已 commit、adapter 待回應期間不得改價", async () => {
    const q = await readyForManual();
    let signal!: () => void; const entered = new Promise<void>(r => { signal = r; });
    let finish!: (value: unknown) => void; const response = new Promise<unknown>(r => { finish = r; });
    const inv = { issue: vi.fn(() => { signal(); return response; }), lookup: vi.fn(mocks.forbidden) };
    const issuing = issueMallInvoice(99, { orderId: 1 }, inv);
    await entered;
    expect(db.rows.mall_orders[0]).toMatchObject({ invoiceStatus: "ISSUING", invoiceRequestKey: "MALL-1" });
    const before = structuredClone(db.rows); const writeCount = writes().length;
    await expect(quoteExtraCharge(99, { ...zeroInput, amount: "50" })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await quoteExtraCharge(99, zeroInput)).toMatchObject({ id: q.id, amount: "0.00" });
    await acceptExtraCharge(10, { groupId: 1, quoteRevision: q.revision });
    expect(db.rows).toEqual(before); expect(writes()).toHaveLength(writeCount);
    finish({ code: 0, invoice_number: "AB12345678" });
    expect(await issuing).toMatchObject({ status: "ISSUED", invoiceNumber: "AB12345678" });
    expect(db.rows.invoices[0].totalAmount).toBe("400.00");
    expect(db.calls.filter(c => c === "lock:mall_orders:update").length).toBeGreaterThanOrEqual(5);
    expect(inv.issue).toHaveBeenCalledTimes(1);
  });
  it("反向並發：quote 先改價 commit，invoice 重新讀取後拒絕未確認補款，不送 adapter", async () => {
    await readyForManual(); const inv = adapter();
    const outcomes = await Promise.allSettled([
      quoteExtraCharge(99, { ...zeroInput, amount: "50" }),
      issueMallInvoice(99, { orderId: 1 }, inv),
    ]);
    expect(outcomes[0].status).toBe("fulfilled");
    expect(outcomes[1].status).toBe("rejected");
    expect(db.rows.mall_orders[0].invoiceStatus).toBe("NONE");
    expect(db.rows.mall_extra_charge_quotes.filter(q => q.status !== "SUPERSEDED").map(q => q.amount)).toEqual(["50.00"]);
    expect(db.rows.invoices).toEqual([]); expect(inv.issue).not.toHaveBeenCalled();
  });
  it("BASE APPROVED＋兩筆 EXTRA REVIEWING：真 router 列表只列一次，count 仍為款筆數", async () => {
    await approveBase();
    const first = await quoteExtraCharge(99, { ...zeroInput, amount: "50" });
    await acceptExtraCharge(10, { groupId: 1, quoteRevision: first.revision });
    await submitPaymentProof(10, { orderId: 1, paymentId: 2, proofUrl: proof });
    db.rows.mall_fulfillment_groups.push({ ...structuredClone(db.rows.mall_fulfillment_groups[0]), id: 2, quoteRevision: 0, extraChargeStatus: "UNCONFIRMED" });
    const second = await quoteExtraCharge(99, { ...zeroInput, groupId: 2, amount: "70" });
    await acceptExtraCharge(10, { groupId: 2, quoteRevision: second.revision });
    await submitPaymentProof(10, { orderId: 1, paymentId: 3, proofUrl: proof });
    expect(db.rows.mall_orders[0].paymentStatus).toBe("APPROVED");
    const api = caller(); const list = await api.orders({ paymentStatus: "REVIEWING" });
    expect(list.items.map(o => o.id)).toEqual([1]); expect(list.total).toBe(1);
    expect(list.items[0].paymentStatus).toBe("APPROVED");
    expect(list.items[0].payments.filter(p => p.status === "REVIEWING")).toHaveLength(2);
    expect(await api.pendingPaymentCount()).toEqual({ count: 2 });
    expect(db.predicates.some(p => p.includes("exists (select 1 from \"mall_payments\""))).toBe(true);
    await api.reviewPayment({ paymentId: 2, approved: true });
    expect(await api.pendingPaymentCount()).toEqual({ count: 1 });
    expect((await api.orders({ paymentStatus: "REVIEWING" })).items.map(o => o.id)).toEqual([1]);
    await api.reviewPayment({ paymentId: 3, approved: true });
    expect(await api.pendingPaymentCount()).toEqual({ count: 0 });
    expect((await api.orders({ paymentStatus: "REVIEWING" })).items).toEqual([]);
    expect(db.rows.mall_orders[0].paymentStatus).toBe("APPROVED");
  });
  it("多訂單待核款分頁 total 不重複，會員/搜尋/狀態仍隔離，其他 BASE filter 語意保留", async () => {
    await approveBase();
    for (const id of [2, 3, 4]) {
      db.rows.mall_orders.push({ ...structuredClone(db.rows.mall_orders[0]), id, userId: id === 4 ? 20 : 10, orderNo: `TEST-PAYMENT-${id}` });
      db.rows.mall_payments.push({ ...defaults("mall_payments"), id: id * 10, orderId: id, userId: id === 4 ? 20 : 10, purpose: id === 3 ? "BASE" : "EXTRA", status: "REVIEWING", proofUrl: proof });
    }
    db.rows.mall_orders[2].paymentStatus = "REVIEWING";
    db.rows.mall_payments.push({ ...defaults("mall_payments"), id: 41, orderId: 4, userId: 20, purpose: "EXTRA", status: "REVIEWING", proofUrl: proof });
    const page1 = await listOrders({ paymentStatus: "REVIEWING", page: 1, limit: 1 });
    const page2 = await listOrders({ paymentStatus: "REVIEWING", page: 2, limit: 1 });
    const page3 = await listOrders({ paymentStatus: "REVIEWING", page: 3, limit: 1 });
    expect([page1.items[0].id, page2.items[0].id, page3.items[0].id]).toEqual([4, 3, 2]);
    expect([page1.total, page2.total, page3.total]).toEqual([3, 3, 3]);
    expect([page1.hasMore, page2.hasMore, page3.hasMore]).toEqual([true, true, false]);
    expect(await pendingPaymentCount()).toEqual({ count: 4 });
    expect((await listOrders({ paymentStatus: "REVIEWING" }, 10)).items.map(o => o.id)).toEqual([3, 2]);
    expect((await listOrders({ paymentStatus: "REVIEWING", search: "PAYMENT-2", status: "OPEN" })).items.map(o => o.id)).toEqual([2]);
    expect((await listOrders({ paymentStatus: "APPROVED" })).items.map(o => o.id)).toEqual([4, 2, 1]);
    expect((await listOrders({ paymentStatus: "REVIEWING", status: "COMPLETED" })).total).toBe(0);
    const dto = await orderDTO(db as never, db.rows.mall_orders[2] as never);
    expect(dto.paymentStatus).toBe("REVIEWING");
  });
  it("query itemDTO 保留逐件 tracking/carrier 與 legacy null，不用群組資訊推導", () => {
    const item = { id: 1, orderId: 1, groupId: 1, trackingNumber: "ITEM-001", carrier: "逐件承運商", fulfilledAt: created, reservationReleasedAt: null, receivedBackAt: null, restockedAt: null };
    expect(itemDTO(item as never)).toMatchObject({ trackingNumber: "ITEM-001", carrier: "逐件承運商", fulfilledAt: created.toISOString() });
    expect(itemDTO({ ...item, trackingNumber: undefined, carrier: undefined } as never)).toMatchObject({ trackingNumber: null, carrier: null });
  });
  it("未設定 transaction mock 立即 throw，不能 fallback 真 DB", async () => {
    mocks.withTransaction.mockImplementation(mocks.forbidden);
    await expect(quoteExtraCharge(99, zeroInput)).rejects.toThrow("UNMATCHED_PAYMENT_DB_OR_PROVIDER_FORBIDDEN");
    expect(db.calls).toEqual([]);
  });
});
