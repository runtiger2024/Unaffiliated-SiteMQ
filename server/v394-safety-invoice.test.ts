import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
const m = vi.hoisted(() => {
  const forbidden = () => { throw new Error("UNMATCHED_DB_OR_PROVIDER_MOCK_FORBIDDEN"); };
  return { forbidden, getDb: vi.fn(forbidden), withTransaction: vi.fn(forbidden), getUserPermissions: vi.fn(forbidden), getInvoiceById: vi.fn(forbidden), updateInvoice: vi.fn(forbidden), createInvoice: vi.fn(forbidden), audit: vi.fn(forbidden), issue: vi.fn(forbidden), lookup: vi.fn(forbidden), void: vi.fn(forbidden), allowance: vi.fn(forbidden), createAllowance: vi.fn(forbidden) };
});
// Full absolute .ts identity is mandatory. No importActual or real DB fallback.
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => ({
  getDb: m.getDb, withTransaction: m.withTransaction, getUserPermissions: m.getUserPermissions,
  listAllTransactions: m.forbidden, getTransactionById: m.forbidden, updateTransaction: m.forbidden, getOrCreateWallet: m.forbidden, getWalletById: m.forbidden, atomicAddBalance: m.forbidden, atomicDeductBalance: m.forbidden, createTransaction: m.forbidden, getUserById: m.forbidden, getUsersByIds: m.forbidden, createNotification: m.forbidden, createActivityLog: m.audit,
  listInvoices: m.forbidden, getInvoiceById: m.getInvoiceById, updateInvoice: m.updateInvoice, createInvoice: m.createInvoice, createInvoiceAllowance: m.createAllowance, listInvoiceAllowances: m.forbidden, getInvoiceStats: m.forbidden, listPayments: m.forbidden, getPaymentById: m.forbidden, updatePayment: m.forbidden, listBankTransfers: m.forbidden, getBankTransferById: m.forbidden, updateBankTransfer: m.forbidden, listReferralRewards: m.forbidden, createReferralReward: m.forbidden, updateReferralReward: m.forbidden, listAllReferralRewards: m.forbidden, getReferralNetwork: m.forbidden, getUserReferrerInfo: m.forbidden, getReferredByUser: m.forbidden, getShipmentById: m.forbidden, updateShipment: m.forbidden,
}));
vi.mock("/home/ubuntu/piggy-code-review/server/linePush.ts", () => ({ sendLinePush: m.forbidden }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/autoInvoice.ts", () => ({ autoIssueTopupInvoice: m.forbidden, autoIssueShipmentInvoice: m.forbidden }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/amego.ts", () => ({ testAmegoConnection: m.forbidden, getAmegoServerTime: m.forbidden, listAmegoInvoices: m.forbidden, issueInvoice: m.issue, queryInvoice: m.lookup, isAmegoSuccess: (r: any) => r?.code === 0 && !!r.invoice_number, voidInvoice: m.void, issueAllowance: m.allowance, isAmegoAllowanceSuccess: (r: any) => r?.code === 0 && !!r.data?.[0]?.allowance_number, getAllowanceNumber: (r: any) => r?.data?.[0]?.allowance_number ?? null }));
vi.mock("/home/ubuntu/piggy-code-review/server/utils/logger.ts", () => ({ logger: { error: m.forbidden } }));
import { getDb } from "/home/ubuntu/piggy-code-review/server/db.ts";
import { financeRouter } from "/home/ubuntu/piggy-code-review/server/routers/admin/finance.ts";
import { issueMallInvoice } from "/home/ubuntu/piggy-code-review/server/services/mallInvoice.ts";
import { voidMallInvoice, allowanceMallInvoice, reconcileMallInvoiceInTransaction, mallInvoiceAllowanceEvidenceInTransaction } from "/home/ubuntu/piggy-code-review/server/services/mallInvoiceAdjustments.ts";
import { orderLock } from "/home/ubuntu/piggy-code-review/server/services/mallCore.ts";
const dialect = new PgDialect();
type Row = Record<string, any>;
type Table = Parameters<typeof getTableName>[0];
class MemoryDb {
  rows: Record<string, Row[]> = Object.fromEntries(["mall_orders", "mall_payments", "mall_returns", "mall_fulfillment_groups", "invoices", "invoice_allowances", "mall_order_events", "notifications", "users", "notification_outbox"].map(t => [t, []]));
  calls: string[] = [];
  failNextTable: string | null = null;
  private tail = Promise.resolve();
  table(t: Table) { const name = getTableName(t); if (!this.rows[name]) throw new Error(`UNSUPPORTED_TABLE:${name}`); return name; }
  matches(row: Row, condition?: SQL) {
    if (!condition) return true;
    const q = dialect.sqlToQuery(condition);
    const expression = q.sql.replace(/"[^"]+"\."([^"]+)"/g, (_, field) => `r[${JSON.stringify(field)}]`).replace(/\$(\d+)/g, (_, n) => `p[${Number(n)-1}]`).replace(/\bAND\b/gi, "&&").replace(/\bOR\b/gi, "||").replace(/<>/g, "!==").replace(/(?<![<>!=])=(?!=)/g, "===");
    try { return !!Function("r", "p", `return (${expression})`)(row, q.params); } catch { throw new Error(`UNSUPPORTED_SQL:${q.sql}`); }
  }
  select(projection?: Row) {
    let table = "", condition: SQL | undefined;
    const chain = { from: (t: Table) => { table = this.table(t); return chain; }, where: (c: SQL) => { condition = c; return chain; }, for: (mode: string) => { this.calls.push(`lock:${table}:${mode}`); return chain; },
      then: (resolve: any, reject: any) => Promise.resolve().then(() => { this.calls.push(`select:${table}`); return this.rows[table].filter(row => this.matches(row, condition)).map(row => projection ? Object.fromEntries(Object.keys(projection).map(key => [key, row[key]])) : structuredClone(row)); }).then(resolve, reject) };
    return chain;
  }
  mutation(table: string, apply: () => Row[]) {
    let result: Row[] | undefined;
    const run = () => { if (result) return structuredClone(result); if (this.failNextTable === table) { this.failNextTable = null; throw new Error("FAKE_CRASH_BEFORE_LOCAL_COMMIT"); } result = apply(); return structuredClone(result); };
    const chain = { returning: () => Promise.resolve().then(run), onConflictDoNothing: () => chain, then: (r: any, e: any) => Promise.resolve().then(run).then(r, e) }; return chain;
  }
  insert(t: Table) {
    const table = this.table(t);
    return { values: (value: Row) => this.mutation(table, () => {
      if (table === "mall_order_events" && this.rows[table].some(r => r.dedupeKey === value.dedupeKey && r.orderId === value.orderId)) return [];
      if (table === "invoices" && this.rows[table].some(r => r.orderId === value.orderId)) throw new Error("MOCK_UNIQUE_INVOICE_KEY");
      const row = { id: Math.max(0, ...this.rows[table].map(r => r.id)) + 1, invoiceNumber: null, invoiceDate: null, allowanceNumber: null, ...structuredClone(value) };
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
  async transaction<T>(fn: (tx: MemoryDb) => Promise<T>) {
    let release!: () => void; const previous = this.tail; this.tail = new Promise<void>(r => { release = r; }); await previous;
    const before = structuredClone(this.rows);
    try { return await fn(this); } catch (error) { this.rows = before; throw error; } finally { release(); }
  }
}
let db: MemoryDb;
const caller = () => financeRouter.createCaller({ user: { id: 99, role: "admin", email: null }, req: {}, res: {} } as any);
const revision = () => db.rows.mall_orders[0].revision;
const inv = () => db.rows.invoices[0];
const adapter = { issue: m.issue, lookup: (key: string) => m.lookup("order", key) };
function seed(issued = false) {
  db.rows.mall_orders.push({ id: 1, userId: null, status: "OPEN", paymentStatus: "APPROVED", invoiceStatus: issued ? "ISSUED" : "NONE", invoiceId: issued ? 9 : null, invoiceNumber: issued ? "FAKE1234" : null, invoiceRequestKey: issued ? "MALL-1" : null, revision: 1, invoiceSnapshot: { taxId: "", invoiceTitle: "", email: "", type: "PERSONAL" }, recipientSnapshot: { name: "測試" } });
  db.rows.mall_payments.push({ id: 1, orderId: 1, purpose: "BASE", status: "APPROVED", amount: "400.00" });
  if (issued) db.rows.invoices.push({ id: 9, userId: null, shipmentId: null, orderId: "MALL-1", invoiceNumber: "FAKE1234", status: "issued", totalAmount: "400.00", invoiceDate: new Date("2026-01-01T00:00:00Z"), buyerIdentifier: "0000000000", buyerName: "測試", amegoResponse: null });
}
const voidInput = () => ({ id: 9, orderId: 1, expectedRevision: revision(), reason: "測試退款作廢" });
const allowanceInput = (amount = 100) => ({ invoiceId: 9, orderId: 1, expectedRevision: revision(), reason: "測試部分折讓", items: [{ description: "測試部分折讓", quantity: 1, unitPrice: amount, amount }] });
beforeEach(() => {
  vi.clearAllMocks();
  for (const fn of [m.issue, m.lookup, m.void, m.allowance, m.getDb, m.updateInvoice, m.createInvoice, m.createAllowance, m.audit]) fn.mockImplementation(m.forbidden);
  db = new MemoryDb();
  m.withTransaction.mockImplementation(fn => db.transaction(fn));
  m.getInvoiceById.mockImplementation(async id => structuredClone(db.rows.invoices.find(row => row.id === id)));
});
describe("invoice safety: real service + finance router + serialized rollback transaction", () => {
  it("full .ts DB mock matches and unmatched DB/provider/network calls throw", async () => {
    expect(getDb).toBe(m.getDb); expect(() => getDb()).toThrow("UNMATCHED_DB"); expect(() => fetch("https://forbidden.invalid")).toThrow("NETWORK_OR_DB");
    expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined();
    expect(Object.keys(process.env).some(k => /^PG/i.test(k))).toBe(false);
  });
  it("ambiguous first issue + two legacy retries query SAME MALL key and never reissue", async () => {
    seed(); m.issue.mockRejectedValue(new Error("FAKE_TIMEOUT")); m.lookup.mockRejectedValue(new Error("FAKE_TIMEOUT"));
    expect((await issueMallInvoice(99, { orderId: 1 }, adapter)).status).toBe("ISSUING");
    await caller().invoices.retry({ id: inv().id }); await caller().invoices.retry({ id: inv().id });
    expect(m.issue).toHaveBeenCalledTimes(1); expect(m.lookup).toHaveBeenCalledTimes(2); expect(m.lookup).toHaveBeenLastCalledWith("order", "MALL-1");
    expect(inv().status).toBe("error"); expect(db.rows.mall_orders[0].invoiceStatus).toBe("ISSUING"); expect(m.updateInvoice).not.toHaveBeenCalled();
  });
  it("crash after supplier success preserves durable reservation and retry recovers by query even during return", async () => {
    seed(); m.issue.mockImplementation(async () => { db.failNextTable = "invoices"; return { code: 0, invoice_number: "FAKE1234" }; });
    await expect(issueMallInvoice(99, { orderId: 1 }, adapter)).rejects.toThrow("FAKE_CRASH");
    db.rows.mall_orders[0].status = "RETURN_REQUESTED"; db.rows.mall_returns.push({ id: 1, orderId: 1, status: "APPROVED" });
    m.lookup.mockResolvedValue({ code: 0, invoice_number: "FAKE1234", order_id: "MALL-1" });
    expect((await caller().invoices.retry({ id: inv().id })).success).toBe(true);
    expect(m.issue).toHaveBeenCalledTimes(1); expect(db.rows.mall_orders[0].invoiceStatus).toBe("ISSUED");
  });
  it("concurrent first issue and reentry send once and cannot overwrite known receipt with unknown", async () => {
    seed(); let release!: (r: unknown) => void; m.issue.mockImplementation(() => new Promise(r => { release = r; })); m.lookup.mockResolvedValue({ code: 0, invoice_number: "FAKE1234" });
    const first = issueMallInvoice(99, { orderId: 1 }, adapter);
    await vi.waitFor(() => expect(m.issue).toHaveBeenCalledTimes(1));
    await issueMallInvoice(99, { orderId: 1 }, adapter); release(null); await first;
    expect(m.issue).toHaveBeenCalledTimes(1); expect(inv().status).toBe("issued"); expect(db.rows.mall_orders[0].invoiceStatus).toBe("ISSUED");
  });
  it("manual MALL namespace issue is rejected before client amount reaches supplier; legacy issue remains", async () => {
    for (const orderId of ["MALL-1", "mall-1", " MALL-bad"]) await expect(caller().invoices.issue({ orderId, items: [{ description: "測試", quantity: 1, unitPrice: 1, amount: 1 }] })).rejects.toThrow("商城發票");
    expect(m.issue).not.toHaveBeenCalled(); m.issue.mockResolvedValue({ code: 0, invoice_number: "LEGACY123" }); m.createInvoice.mockResolvedValue(7); m.audit.mockResolvedValue(undefined);
    expect((await caller().invoices.issue({ orderId: "TOPUP-7", items: [{ description: "測試", quantity: 1, unitPrice: 10, amount: 10 }] })).success).toBe(true);
    expect(m.issue).toHaveBeenCalledTimes(1); expect(m.createInvoice).toHaveBeenCalledTimes(1);
  });
  it("MALL identity mismatch or stale revision prevents all supplier calls", async () => {
    seed(true); inv().userId = 2; await expect(caller().invoices.void(voidInput())).rejects.toThrow("身份"); inv().userId = null;
    await expect(caller().invoices.void({ ...voidInput(), expectedRevision: 99 })).rejects.toThrow();
    await expect(caller().invoices.void({ id: 9, reason: "測試" })).rejects.toThrow("商城訂單财務".replace("财", "財"));
    expect(m.void).not.toHaveBeenCalled();
  });
  it("fake confirmed void atomically updates invoice + mall status; replay does not call supplier", async () => {
    seed(true); m.void.mockResolvedValue({ code: 0 });
    expect((await caller().invoices.void(voidInput())).success).toBe(true);
    expect(inv().status).toBe("voided"); expect(db.rows.mall_orders[0].invoiceStatus).toBe("VOIDED");
    await caller().invoices.void({ id: 9, reason: "重播" }); expect(m.void).toHaveBeenCalledTimes(1);
    expect(db.rows.mall_order_events.filter(r => r.type === "INVOICE_VOIDED")).toHaveLength(1);
    expect(db.calls.indexOf("lock:mall_orders:update")).toBeLessThan(db.calls.indexOf("lock:invoices:update"));
  });
  it("failed void keeps both ledgers ISSUED and no refund reconciliation shortcut", async () => {
    seed(true); m.void.mockResolvedValue({ code: 10, msg: "fake rejected" });
    expect((await caller().invoices.void(voidInput())).success).toBe(false);
    expect(inv().status).toBe("issued"); expect(db.rows.mall_orders[0].invoiceStatus).toBe("ISSUED");
    await db.transaction(async tx => { const order = await orderLock(tx as any, 1); expect((await reconcileMallInvoiceInTransaction(tx as any, order)).invoiceStatus).toBe("ISSUED"); });
  });
  it("ambiguous void only queries SAME key; unknown and wrong identity never change status; confirmed query recovers", async () => {
    seed(true); m.void.mockRejectedValue(new Error("FAKE_TIMEOUT")); await caller().invoices.void(voidInput());
    m.lookup.mockResolvedValue({ code: 0, invoice_number: "WRONG", status: "voided" });
    expect((await caller().invoices.void(voidInput())).success).toBe(false);
    m.lookup.mockResolvedValue({ code: 0, invoice_number: "FAKE1234", order_id: "MALL-1", status: "voided" });
    expect((await caller().invoices.void(voidInput())).success).toBe(true);
    expect(m.void).toHaveBeenCalledTimes(1); expect(m.lookup).toHaveBeenCalledTimes(2); expect(m.lookup).toHaveBeenLastCalledWith("order", "MALL-1"); expect(inv().status).toBe("voided");
  });
  it("void supplier success then local crash recovers by query, without second void request", async () => {
    seed(true); m.void.mockImplementation(async () => { db.failNextTable = "invoices"; return { code: 0 }; });
    await expect(caller().invoices.void(voidInput())).rejects.toThrow("FAKE_CRASH"); expect(inv().status).toBe("issued");
    m.lookup.mockResolvedValue({ code: 0, invoice_number: "FAKE1234", status: "voided" });
    await caller().invoices.void(voidInput()); expect(m.void).toHaveBeenCalledTimes(1); expect(inv().status).toBe("voided");
  });
  it("historical invoice-only voided row is safely verified by query before mall becomes VOIDED", async () => {
    seed(true); inv().status = "voided"; inv().amegoResponse = { code: 0 };
    m.lookup.mockResolvedValue({ code: 0, invoice_number: "FAKE1234", status: "voided" });
    expect((await caller().invoices.void(voidInput())).success).toBe(true);
    expect(m.void).not.toHaveBeenCalled(); expect(m.lookup).toHaveBeenCalledWith("order", "MALL-1"); expect(db.rows.mall_orders[0].invoiceStatus).toBe("VOIDED");
  });
  it("same-transaction reconciliation accepts bound supplier confirmation but rejects bare legacy voided status", async () => {
    seed(true); inv().status = "voided";
    await db.transaction(async tx => { const order = await orderLock(tx as any, 1); expect((await reconcileMallInvoiceInTransaction(tx as any, order)).invoiceStatus).toBe("ISSUED"); });
    inv().amegoResponse = { mallFinance: { version: 394, orderKey: "MALL-1", invoiceId: 9, void: { id: "test", state: "CONFIRMED", invoiceNumber: "FAKE1234", reason: "測試", result: { code: 0 } } } };
    await db.transaction(async tx => { const order = await orderLock(tx as any, 1); expect((await reconcileMallInvoiceInTransaction(tx as any, order)).invoiceStatus).toBe("VOIDED"); });
  });
  it("NONE with reserved identity and fake confirmed VOID fail closed; downstream failure rolls reconciliation back", async () => {
    seed(true); db.rows.mall_orders[0].invoiceStatus = "NONE";
    await expect(db.transaction(async tx => reconcileMallInvoiceInTransaction(tx as any, await orderLock(tx as any, 1)))).rejects.toThrow("保留身份");
    db.rows.mall_orders[0].invoiceStatus = "ISSUED"; inv().status = "voided";
    inv().amegoResponse = { mallFinance: { version: 394, orderKey: "MALL-1", invoiceId: 9, void: { id: "test", state: "CONFIRMED", invoiceNumber: "FAKE1234", reason: "測試", result: { code: 10 } } } };
    expect((await db.transaction(async tx => reconcileMallInvoiceInTransaction(tx as any, await orderLock(tx as any, 1)))).invoiceStatus).toBe("ISSUED");
    inv().amegoResponse.mallFinance.void.result = { code: 0 };
    await expect(db.transaction(async tx => { const order = await reconcileMallInvoiceInTransaction(tx as any, await orderLock(tx as any, 1)); expect(order.invoiceStatus).toBe("VOIDED"); throw new Error("FAKE_REFUND_GUARD_FAILED"); })).rejects.toThrow("FAKE_REFUND_GUARD_FAILED");
    expect(db.rows.mall_orders[0].invoiceStatus).toBe("ISSUED"); expect(db.rows.mall_order_events).toHaveLength(0);
  });
  it("allowance supplier success then crash only queries; full allowance also never marks VOIDED", async () => {
    seed(true); m.allowance.mockImplementation(async () => { db.failNextTable = "invoice_allowances"; return { code: 0, data: [{ allowance_number: "FAKEFULL" }] }; });
    await expect(caller().invoices.allowance(allowanceInput(400))).rejects.toThrow("FAKE_CRASH");
    const requestKey = db.rows.invoice_allowances[0].amegoResponse.mallAllowance.requestKey;
    m.lookup.mockResolvedValue({ code: 0, invoice_number: "FAKE1234", allowances: [{ request_key: requestKey, allowance_number: "FAKEFULL", status: "issued", amount: "400.00" }] });
    expect((await caller().invoices.allowance(allowanceInput(400))).success).toBe(true);
    expect(m.allowance).toHaveBeenCalledTimes(1); expect(db.rows.mall_orders[0].invoiceStatus).toBe("ISSUED");
    const evidence = await db.transaction(async tx => mallInvoiceAllowanceEvidenceInTransaction(tx as any, await orderLock(tx as any, 1)));
    expect(evidence.confirmedAllowanceAmount).toBe("400.00"); expect(evidence.authorizesRefund).toBe(false);
  });
  it("partial allowance records exact confirmed amount, stays ISSUED, replays idempotently and cannot exceed invoice", async () => {
    seed(true); m.allowance.mockResolvedValue({ code: 0, data: [{ allowance_number: "FAKEALLOW1" }] });
    const input = allowanceInput(); expect((await caller().invoices.allowance(input)).success).toBe(true); await caller().invoices.allowance(input);
    expect(m.allowance).toHaveBeenCalledTimes(1); expect(db.rows.invoice_allowances).toHaveLength(1); expect(inv().status).toBe("allowance"); expect(db.rows.mall_orders[0].invoiceStatus).toBe("ISSUED");
    await db.transaction(async tx => { const order = await orderLock(tx as any, 1); const proof = await mallInvoiceAllowanceEvidenceInTransaction(tx as any, order); expect(proof.confirmedAllowanceAmount).toBe("100.00"); expect(proof.authorizesRefund).toBe(false); expect((await reconcileMallInvoiceInTransaction(tx as any, order)).invoiceStatus).toBe("ISSUED"); });
    await expect(caller().invoices.allowance(allowanceInput(350))).rejects.toThrow("超過"); await expect(caller().invoices.void(voidInput())).rejects.toThrow("折讓"); expect(m.void).not.toHaveBeenCalled();
  });
  it("allowance timeout + query without bound amount evidence stays unknown and never resends", async () => {
    seed(true); m.allowance.mockRejectedValue(new Error("FAKE_TIMEOUT")); await caller().invoices.allowance(allowanceInput());
    m.lookup.mockResolvedValue({ code: 0, invoice_number: "FAKE1234", allowances: [{ allowance_number: "UNBOUND", status: "issued", amount: "100.00" }] });
    expect((await caller().invoices.allowance(allowanceInput())).success).toBe(false); expect(m.allowance).toHaveBeenCalledTimes(1); expect(m.lookup).toHaveBeenLastCalledWith("order", "MALL-1");
    expect(db.rows.invoice_allowances[0].status).toBe("error");
    const requestKey = db.rows.invoice_allowances[0].amegoResponse.mallAllowance.requestKey;
    m.lookup.mockResolvedValue({ code: 0, invoice_number: "FAKE1234", allowances: [{ request_key: requestKey, allowance_number: "FAKEALLOW1", status: "issued", amount: "100.00" }] });
    expect((await caller().invoices.allowance(allowanceInput())).success).toBe(true); expect(m.allowance).toHaveBeenCalledTimes(1);
  });
  it("legacy non-MALL retry, void and allowance retain their existing DB helpers", async () => {
    db.rows.invoices.push({ id: 9, orderId: "TOPUP-9", status: "error", invoiceNumber: "LEGACY123", totalAmount: "400.00", items: [{ description: "測試", quantity: 1, unitPrice: 400, amount: 400 }] });
    m.issue.mockResolvedValue({ code: 0, invoice_number: "LEGACY123" }); m.updateInvoice.mockResolvedValue(undefined); m.audit.mockResolvedValue(undefined);
    expect((await caller().invoices.retry({ id: 9 })).success).toBe(true);
    inv().status = "issued"; m.void.mockResolvedValue({ code: 0 }); expect((await caller().invoices.void({ id: 9, reason: "測試" })).success).toBe(true);
    m.allowance.mockResolvedValue({ code: 0, data: [{ allowance_number: "LEGACYALLOW" }] }); m.createAllowance.mockResolvedValue(1);
    expect((await caller().invoices.allowance({ invoiceId: 9, reason: "測試", items: [{ description: "測試", quantity: 1, unitPrice: 100, amount: 100 }] })).success).toBe(true);
    expect(m.withTransaction).not.toHaveBeenCalled(); expect(m.updateInvoice).toHaveBeenCalledTimes(3); expect(m.createAllowance).toHaveBeenCalledTimes(1);
  });
});
