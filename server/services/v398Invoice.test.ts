import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { AsyncLocalStorage } from "node:async_hooks";
import type { ShipmentTx } from "./shipmentCompletion";
import { executeSeaFinancialMemoryQuery } from "./seaFinancialMemoryExecute.test-adapter";
import type { Shipment } from "../../drizzle/schema";
// Bounded fake adapted from the foundation guard suite; caller assertions here are new.
const mocks = vi.hoisted(() => {
  const fail = (..._args: unknown[]): never => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  return { fail, db: { withTransaction: vi.fn(fail), getDb: vi.fn(fail), getUserPermissions: vi.fn(fail), getSettingByKey: vi.fn(fail), atomicDeductBalance: vi.fn(fail), getUserById: vi.fn(fail), getShipmentById: vi.fn(fail), getInvoiceByOrderId: vi.fn(fail), createInvoice: vi.fn(fail), getInvoiceById: vi.fn(fail), updateInvoice: vi.fn(fail), listInvoices: vi.fn(fail), createInvoiceAllowance: vi.fn(fail), listInvoiceAllowances: vi.fn(fail) }, pool: vi.fn(fail), provider: vi.fn(fail), issue: vi.fn(fail), voidInvoice: vi.fn(fail), allowance: vi.fn(fail), log: vi.fn() };
});
vi.mock("../db", () => mocks.db);
vi.mock("../db.ts", () => mocks.db);
vi.mock("../db/shipments", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("../db/shipments.ts", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("pg", () => ({ Pool: mocks.pool, default: { Pool: mocks.pool } }));
vi.mock("drizzle-orm/node-postgres", () => ({ drizzle: mocks.fail }));
vi.mock("../_core/env", () => ({ ENV: {} }));
vi.mock("../_core/env.ts", () => ({ ENV: {} }));
vi.mock("../_core/sdk", () => ({ sdk: {} }));
vi.mock("../_core/sdk.ts", () => ({ sdk: {} }));
vi.mock("./amego", () => ({ issueInvoice: mocks.issue, isAmegoSuccess: (r: {code?: number}) => r?.code === 0, voidInvoice: mocks.voidInvoice, queryInvoice: mocks.fail, getInvoiceStatus: mocks.fail, issueAllowance: mocks.allowance, voidAllowance: mocks.fail, queryBarcode: mocks.fail }));
vi.mock("./amego.ts", () => ({ issueInvoice: mocks.issue, isAmegoSuccess: (r: {code?: number}) => r?.code === 0, voidInvoice: mocks.voidInvoice, queryInvoice: mocks.fail, getInvoiceStatus: mocks.fail, issueAllowance: mocks.allowance, voidAllowance: mocks.fail, queryBarcode: mocks.fail }));
vi.mock("../utils/logger", () => ({ logger: { info: mocks.log, error: mocks.log } }));
vi.mock("../utils/logger.ts", () => ({ logger: { info: mocks.log, error: mocks.log } }));
import { invoiceRouter } from "../routers/invoice";
import { autoIssueShipmentInvoice, autoIssueTopupInvoice } from "./autoInvoice";
import { issueV398SeaInvoice } from "./v398Invoice";
import type { TrpcContext } from "../_core/context";
import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from "./pricing";
import { assertSeaSettlementReady, calculateConfirmedSeaSettlement, createSeaSettlementContext, pendingSeaSettlement } from "./seaExpressSettlement";
import { approveSeaExpressPayment, assertSeaFinancialAmount, finishSeaExpressInvoiceIntent, finishSeaExpressPaymentIntent, lockSeaExpressFinancialContext, readSeaExpressPaymentReference, reserveSeaExpressInvoice, reserveSeaExpressPayment, seaFinancialAmount, withSeaExpressFinancialTransaction, type SeaFinancialActor, type SeaFinancialResult, type SeaInvoiceReference, type SeaPaymentReference, type SeaPaymentReservation } from "./seaExpressFinancialGuard";
const dialect = new PgDialect();
type Row = Record<string, unknown>;
type Table = Parameters<typeof getTableName>[0];
function record(value: unknown): Row { if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("MOCK_RECORD_REQUIRED"); return value as Row; }
function normalize(value: unknown): unknown { return typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : value; }
/** Bounded adapter cast only at the fake boundary. Unsupported SQL/table/network throw.
 * Transactions serialize a common parent row and rollback snapshots, not real PostgreSQL. */
class Memory {
  rows: Record<string, Row[]> = { payment_proof_events: [], shipments: [], payments: [], invoices: [], bank_transfers: [], packages: [], warehouses: [{ id: 1, isActive: true }], shipment_status_events: [], activity_logs: [], notifications: [], users: [{ id: 10, lineUserId: null }] };
  calls: string[] = []; active = false; failAt: string | null = null; commits = 0; rollbacks = 0;
  readonly execution = new AsyncLocalStorage<boolean>();
  afterRead?: (table: string) => Promise<void>;
  private tail = Promise.resolve();
  execute(query: SQL) { return executeSeaFinancialMemoryQuery(this, query); }
  constructor() { this.rows.cash_wallet_operations = []; this.rows.system_settings = []; }
  table(t: Table) { const name = getTableName(t); if (!Object.hasOwn(this.rows, name)) throw new Error(`UNSUPPORTED_TABLE:${name}`); return name; }
  matches(row: Row, condition?: SQL): boolean {
    if (!condition) return true;
    const query = dialect.sqlToQuery(condition);
    const expression = query.sql.startsWith("(") && query.sql.endsWith(")") ? query.sql.slice(1, -1) : query.sql;
    return expression.split(/\s+and\s+/i).every(raw => {
      const clause = raw.trim();
      const eq = /^"[^"]+"\."([^"]+)" = \$(\d+)$/.exec(clause);
      if (eq) return normalize(row[eq[1]]) === normalize(query.params[Number(eq[2]) - 1]);
      const nul = /^"[^"]+"\."([^"]+)" is null$/i.exec(clause);
      if (nul) return row[nul[1]] === null;
      const includes = /^"[^"]+"\."([^"]+)" in \(([^)]+)\)$/i.exec(clause);
      if (includes) return includes[2].split(",").some(part => { const p = /^\s*\$(\d+)\s*$/.exec(part); if (!p) throw new Error("UNSUPPORTED_IN_SQL"); return normalize(row[includes[1]]) === normalize(query.params[Number(p[1]) - 1]); });
      throw new Error(`UNSUPPORTED_SQL:${clause}`);
    });
  }
  select(projection?: Row) {
    let name = "", condition: SQL | undefined, limit: number | undefined;
    const chain = { from: (t: Table) => { name = this.table(t); return chain; }, where: (sql: SQL) => { condition = sql; return chain; }, orderBy: (..._args: unknown[]) => chain, limit: (n: number) => { limit = n; return chain; }, for: (mode: string) => { if (!this.active || !["update", "share"].includes(mode)) throw new Error("MOCK_LOCK_OUTSIDE_TRANSACTION"); this.calls.push(`lock:${name}:${mode}`); return chain; }, then: (resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(async () => {
      const rows = structuredClone(this.rows[name].filter(row => this.matches(row, condition)).slice(0, limit)); this.calls.push(`read:${name}`); await this.afterRead?.(name);
      return projection ? rows.map(row => Object.fromEntries(Object.keys(projection).map(key => [key, row[key]]))) : rows;
    }).then(resolve, reject) };
    return chain;
  }
  mutation(name: string, apply: () => Row[]) {
    let result: Row[] | undefined;
    const run = () => { if (!this.active) throw new Error("MOCK_WRITE_OUTSIDE_TRANSACTION"); if (this.failAt === name) throw new Error(`MOCK_WRITE_FAILED:${name}`); if (!result) { this.calls.push(`write:${name}`); result = apply(); } return structuredClone(result); };
    return { returning: (_projection?: Row) => Promise.resolve().then(run), then: (resolve: (rows: Row[]) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject) };
  }
  insert(t: Table) { const name = this.table(t); return { values: (value: Row | Row[]) => this.mutation(name, () => {
    let id = Math.max(0, ...this.rows[name].map(row => Number(row.id))) + 1;
    const result = (Array.isArray(value) ? value : [value]).map(row => ({ shipmentId: null, mallPaymentId: null, bankTransferId: null, id: id++, createdAt: new Date(), updatedAt: new Date(), paymentDate: null, refundAmount: null, invoiceNumber: null, invoiceDate: null, ecpayTradeNo: null, newebpayTradeNo: null, sinopacPayToken: null, ecpayResponse: null, newebpayResponse: null, sinopacResponse: null, ...structuredClone(row) }));
    this.rows[name].push(...result); return result;
  }) }; }
  update(t: Table) { const name = this.table(t); return { set: (value: Row) => ({ where: (sql: SQL) => this.mutation(name, () => { const rows = this.rows[name].filter(row => this.matches(row, sql)); for (const row of rows) Object.assign(row, structuredClone(value)); return rows; }) }) }; }
  async transaction<T>(fn: (tx: ShipmentTx) => Promise<T>): Promise<T> {
    let release = () => {}; const prior = this.tail; this.tail = new Promise<void>(resolve => { release = resolve; }); await prior;
    const before = structuredClone(this.rows); this.active = true;
    try { const result = await this.execution.run(true, () => fn(this as unknown as ShipmentTx)); this.commits++; return result; } catch (error) { this.rows = before; this.rollbacks++; throw error; } finally { this.active = false; release(); }
  }
}
let memory: Memory;
let snapshot: Row;
const member: SeaFinancialActor = { role: "MEMBER", id: 10 };
const staff: SeaFinancialActor = { role: "STAFF", id: 90, userId: 10 };
const provider: SeaFinancialActor = { role: "VERIFIED_PROVIDER", userId: 10 };
const target = { relatedType: "shipment" as const, relatedId: 1 };
function readyRow() { return memory.rows.shipments[0] as unknown as Shipment; }
function value<T>(result: SeaFinancialResult<T>): T { if (!result.handled) throw new Error("EXPECTED_SEA_HANDLED"); return result.value; }
function reserve(extra: Partial<Parameters<typeof reserveSeaExpressPayment>[0]> = {}, actor: SeaFinancialActor = member) { return reserveSeaExpressPayment({ ...target, amount: 516, merchantTradeNo: "TEST-ORDER", paymentMethod: "credit_card", gateway: "ecpay", ...extra }, actor); }
function ref(reservation: SeaPaymentReservation): SeaPaymentReference { return { ...reservation.identity, paymentId: reservation.payment.id, merchantTradeNo: reservation.payment.merchantTradeNo, gateway: reservation.payment.paymentMethod === "transfer" ? "transfer" : reservation.payment.paymentGateway as SeaPaymentReference["gateway"] }; }
async function paid() { const r = value(await reserve()); await approveSeaExpressPayment(ref(r), provider, { kind: "verified_provider", providerTradeNo: "MOCK-TRADE", amount: 516 }); return r; }
beforeEach(() => {
  for (const mock of Object.values(mocks.db)) mock.mockReset().mockImplementation(mocks.fail);
  mocks.pool.mockClear(); mocks.provider.mockReset().mockImplementation(mocks.fail); mocks.issue.mockReset().mockImplementation(mocks.fail); mocks.voidInvoice.mockReset().mockImplementation(mocks.fail); mocks.allowance.mockReset().mockImplementation(mocks.fail); mocks.log.mockClear(); memory = new Memory();
  memory.rows.packages = [1, 2].map(id => ({ id, userId: 10, warehouseId: 1, shipmentId: 1, status: "IN_SHIPMENT", trackingNumber: `TEST-${id}`, productName: "TEST", billingCategory: "express", sourceOrderId: null, sourceOrderItemId: null, arrivedBoxesJson: [{ boxNumber: 1, type: "express", weight: 4 }] }));
  const rates = normalizeRateConfig({ ...DEFAULT_RATE_CONFIG, categories: { ...DEFAULT_RATE_CONFIG.categories, express: { name: "海快", description: "", pricingMode: "sea_express", weightRate: 52, volumeRate: 52 } }, seaExpress: { ...DEFAULT_RATE_CONFIG.seaExpress, minimumCharge: 0 } });
  const context = createSeaSettlementContext(memory.rows.packages as unknown as Parameters<typeof createSeaSettlementContext>[0], rates, 0, 1);
  if (!context) throw new Error("CONTEXT_REQUIRED");
  const result = calculateConfirmedSeaSettlement(context, [{ id: "A", packingUnit: "final_packed_unit", measurementStatus: "measured", length: 30, width: 30, height: 30, weight: 8, sources: [{ packageId: 1, sourceBoxNumber: 1 }, { packageId: 2, sourceBoxNumber: 1 }] }]);
  snapshot = record(JSON.parse(JSON.stringify({ ...result.breakdown, warehouseSnapshot: { id: 1, code: "TEST", name: "測試倉", recipient: "TEST", phone: "TEST", postalCode: "", address: "TEST" }, packingVerification: { source: "warehouse_admin", actorUserId: 90, warehouseId: 1, measuredAt: "2026-11-17T00:00:00.000Z", note: "實測終包", confirmedRevision: 2 } })));
  memory.rows.shipments = [{ id: 1, shipmentNo: "TEST-SHIP", userId: 10, revision: 2, warehouseId: 1, packageCount: 2, totalCost: result.totalCost, totalWeight: result.totalActualWeight, totalCbm: result.totalCbm, totalCai: result.totalVolumetricCai, breakdownJson: snapshot, status: "PENDING_PAYMENT", completedAt: null, deliveredAt: null, transactionId: null, paymentSurcharge: "0", pointsUsed: "0", pointsDiscount: "0", paymentProof: null, paymentProofUploadedAt: null, invoiceNumber: null, invoiceDate: null, invoiceStatus: null }];
  mocks.db.getShipmentById.mockImplementation((...args: unknown[]) => Promise.resolve(structuredClone(memory.rows.shipments.find(r => r.id === args[0]) ?? null)));
  mocks.db.getUserById.mockResolvedValue({ id: 10, email: "invoice@example.invalid", invoiceEmail: null, defaultTaxId: "", defaultInvoiceTitle: "會員預設" });
  mocks.db.getInvoiceByOrderId.mockImplementation((...args: unknown[]) => Promise.resolve(structuredClone(memory.rows.invoices.find(r => r.orderId === args[0]) ?? null)));
  mocks.db.getInvoiceById.mockImplementation((...args: unknown[]) => Promise.resolve(structuredClone(memory.rows.invoices.find(r => r.id === args[0]) ?? null)));
  mocks.db.getSettingByKey.mockImplementation((...args: unknown[]) => {
    const map: Record<string, unknown> = { auto_invoice_enabled: true, auto_invoice_on_topup: true, auto_invoice_on_shipment: true, invoice_default_carrier_type: "1", invoice_default_tax_type: 1 };
    if (!Object.hasOwn(map, String(args[0]))) throw new Error("UNMOCKED_SETTING_FORBIDDEN");
    return Promise.resolve({ value: map[String(args[0])] });
  });
  mocks.issue.mockImplementation(() => {
    if (memory.execution.getStore()) throw new Error("PROVIDER_INSIDE_TRANSACTION");
    if (!memory.rows.invoices.length || !memory.rows.shipment_status_events.some(r => r.action === "SEA_FINANCIAL_INTENT" && record(r.metadata).kind === "invoice" && record(r.metadata).state === "DISPATCHING")) throw new Error("PROVIDER_WITHOUT_COMMITTED_INTENT");
    return Promise.resolve({ code: 0, invoice_number: "TEST123456", invoice_time: 1794873600, random_number: "1234" });
  });
  mocks.db.withTransaction.mockImplementation((...args: unknown[]) => memory.transaction(args[0] as (tx: ShipmentTx) => Promise<unknown>));
});

function caller(id = 10) {
  const ctx = { user: { id, role: "user", email: "invoice@example.invalid" } as TrpcContext["user"], req: { headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] } satisfies TrpcContext;
  return invoiceRouter.createCaller(ctx);
}
const issueInput = { shipmentId: 1, orderId: "SH-TEST-SHIP", items: [{ description: "客戶任意品名", quantity: 9, unitPrice: 1, amount: 516 }] };
const autoInput = { userId: 10, shipmentId: 1, shipmentNo: "TEST-SHIP", amount: 516, paymentMethod: "BANK_TRANSFER" };
function noProviderOrLegacyWrite() { expect(mocks.issue).not.toHaveBeenCalled(); expect(mocks.db.createInvoice).not.toHaveBeenCalled(); expect(mocks.pool).not.toHaveBeenCalled(); }
function invoiceIntent() { return record(memory.rows.shipment_status_events.find(r => r.action === "SEA_FINANCIAL_INTENT" && record(r.metadata).kind === "invoice")?.metadata); }
function pendingSnapshot() { snapshot.measurementStatus = "packing_required"; snapshot.finalTotal = null; readyRow().totalCost = null; }
function legacyInvoiceWriter() {
  mocks.db.createInvoice.mockImplementation((...args: unknown[]) => { const row = { id: 50, ...structuredClone(record(args[0])) }; memory.rows.invoices.push(row); return Promise.resolve(50); });
  mocks.issue.mockImplementation(() => {
    if (memory.execution.getStore()) throw new Error("PROVIDER_INSIDE_TRANSACTION");
    const original = memory.rows.invoices.find(row => record(row.amegoResponse ?? {}).piggyOriginalIssueV1 !== undefined);
    if (original) {
      expect(memory.active).toBe(false);
      expect(memory.calls.filter(call => call === "write:invoices")).toEqual(["write:invoices"]);
      expect(original).toMatchObject({ status: "error", invoiceNumber: null, invoiceDate: null, amegoResponse: { piggyOriginalIssueV1: { state: "DISPATCHING" } } });
      expect(mocks.db.createInvoice).not.toHaveBeenCalled();
    }
    return Promise.resolve({ code: 0, invoice_number: "LEGACY123", invoice_time: 1794873600 });
  });
}
describe("V398 customer invoice actual caller", () => {
  it("clean env and exact unmocked DB/provider throw", () => { expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined(); expect(() => mocks.db.getDb()).toThrow("FORBIDDEN"); expect(() => mocks.provider()).toThrow("FORBIDDEN"); });
  it.each(["pending", "missingVerification", "undefinedTotal"])("%s refuses before intent/provider", async kind => {
    if (kind === "pending") pendingSnapshot(); if (kind === "missingVerification") delete snapshot.packingVerification; if (kind === "undefinedTotal") delete snapshot.finalTotal;
    await expect(caller().issue(issueInput)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" }); expect(memory.rows.invoices).toEqual([]); noProviderOrLegacyWrite();
  });
  it("cross-account cannot bind shipment", async () => { await expect(caller(99).issue(issueInput)).rejects.toMatchObject({ code: "FORBIDDEN" }); noProviderOrLegacyWrite(); });
  it("forged items amount1 is comparison only not payload", async () => { await paid(); await expect(caller().issue({ ...issueInput, items: [{ description: "X", quantity: 1, unitPrice: 1, amount: 1 }] })).rejects.toMatchObject({ code: "BAD_REQUEST" }); noProviderOrLegacyWrite(); });
  it("trusted measurement pending payment cannot invoice", async () => { await reserve(); await expect(caller().issue(issueInput)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" }); noProviderOrLegacyWrite(); });
  it("paid flag without trusted PAID intent is not evidence", async () => { await reserve(); memory.rows.payments[0].status = "paid"; memory.rows.payments[0].paymentDate = new Date(); await expect(caller().issue(issueInput)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" }); noProviderOrLegacyWrite(); });
  it("canonical payload and durable intent precede provider", async () => {
    await paid(); const result = await caller().issue(issueInput); expect(result).toMatchObject({ id: 1, success: true, invoiceNumber: "TEST123456" });
    expect(mocks.issue).toHaveBeenCalledWith(expect.objectContaining({ orderId: "SH-TEST-SHIP", items: [{ description: "海快理貨費", quantity: 1, unitPrice: 516, amount: 516 }] }));
    expect(memory.rows.invoices).toHaveLength(1); expect(memory.rows.invoices[0]).toMatchObject({ totalAmount: "516.00", status: "issued", invoiceDate: new Date(1794873600 * 1000) });
    expect(invoiceIntent()).toMatchObject({ state: "ISSUED", paymentId: 1, recordId: 1 }); expect(mocks.db.createInvoice).not.toHaveBeenCalled();
  });
  it("SH key without shipmentId still guarded", async () => { const { shipmentId: _id, ...input } = issueInput; await expect(caller(99).issue(input)).rejects.toMatchObject({ code: "FORBIDDEN" }); noProviderOrLegacyWrite(); });
  it("arbitrary order key with shipmentId rejected", async () => { await paid(); await expect(caller().issue({ ...issueInput, orderId: "FREE-KEY" })).rejects.toMatchObject({ code: "BAD_REQUEST" }); noProviderOrLegacyWrite(); });
  it("customer and auto concurrent empty invoice rows dispatch once", async () => { await paid(); const results = await Promise.allSettled([caller().issue(issueInput), autoIssueShipmentInvoice(autoInput)]); expect(results[0].status).toBe("fulfilled"); expect(mocks.issue).toHaveBeenCalledTimes(1); expect(memory.rows.invoices).toHaveLength(1); });
  it.each(["invoices", "shipment_status_events"])("%s intent failure rollback never sends", async table => { await paid(); memory.failAt = table; const before = structuredClone(memory.rows); await expect(caller().issue(issueInput)).rejects.toThrow("MOCK_WRITE_FAILED"); expect(memory.rows).toEqual(before); noProviderOrLegacyWrite(); });
  it("success remote/local finish failure cannot reopen", async () => { await paid(); mocks.issue.mockImplementation(() => { memory.failAt = "invoices"; return Promise.resolve({ code: 0, invoice_number: "TEST123456", invoice_time: 1794873600 }); }); await expect(caller().issue(issueInput)).rejects.toThrow("MOCK_WRITE_FAILED"); memory.failAt = null; await expect(issueV398SeaInvoice({ ...target, existingInvoiceId: 1 }, staff)).rejects.toThrow("RECONCILIATION"); expect(invoiceIntent().state).toBe("DISPATCHING"); expect(mocks.issue).toHaveBeenCalledTimes(1); });
  it("snapshot changed during provider cannot finish", async () => { await paid(); mocks.issue.mockImplementation(() => { snapshot.finalTotal = 1; return Promise.resolve({ code: 0, invoice_number: "TEST123456", invoice_time: 1794873600 }); }); await expect(caller().issue(issueInput)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" }); expect(memory.rows.invoices[0].status).toBe("error"); expect(invoiceIntent().state).toBe("DISPATCHING"); });
  it.each(["throw", "rejected", "missingNumber", "badTime", "stringCode"])("ambiguous %s persists UNKNOWN refuses retry", async kind => {
    await paid();
    if (kind === "throw") mocks.issue.mockRejectedValue(new Error("SIMULATED_TIMEOUT"));
    if (kind === "rejected") mocks.issue.mockResolvedValue({ code: 1, msg: "error" });
    if (kind === "missingNumber") mocks.issue.mockResolvedValue({ code: 0, invoice_time: 1794873600 });
    if (kind === "badTime") mocks.issue.mockResolvedValue({ code: 0, invoice_number: "TEST123456", invoice_time: Number.NaN });
    if (kind === "stringCode") mocks.issue.mockResolvedValue({ code: "0", invoice_number: "TEST123456", invoice_time: 1794873600 });
    expect(await caller().issue(issueInput)).toMatchObject({ success: false }); expect(invoiceIntent().state).toBe("UNKNOWN");
    await expect(issueV398SeaInvoice({ ...target, existingInvoiceId: 1 }, staff)).rejects.toThrow("RECONCILIATION"); expect(mocks.issue).toHaveBeenCalledTimes(1);
  });
  it("staff proven NOT_SENT retry keeps id/key/buyer and issued replay no dispatch", async () => {
    await paid(); const r = value(await reserveSeaExpressInvoice({ ...target, buyerName: "原抬頭" }, member));
    const reference: SeaInvoiceReference = { ...r.identity, invoiceId: r.invoice.id, orderId: r.invoice.orderId, paymentId: r.paymentId };
    await finishSeaExpressInvoiceIntent(reference, staff, { outcome: "not_sent", reason: "人工確認未送" });
    await expect(issueV398SeaInvoice({ ...target, existingInvoiceId: 1, buyerName: "新抬頭" }, staff)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const result = value(await issueV398SeaInvoice({ ...target, existingInvoiceId: 1 }, staff)); expect(result.invoice.id).toBe(1); expect(result.success).toBe(true); expect(mocks.issue).toHaveBeenCalledWith(r.payload); expect(memory.rows.invoices).toHaveLength(1);
    const replay = value(await issueV398SeaInvoice({ ...target, existingInvoiceId: 1 }, staff)); expect(replay.replayed).toBe(true); expect(mocks.issue).toHaveBeenCalledTimes(1);
  });
  it.each(["void", "allowance"])("V398 %s refuses uncontrolled legacy financial writer", async kind => { await paid(); await caller().issue(issueInput); mocks.issue.mockClear(); const action = kind === "void" ? caller().void({ invoiceId: 1 }) : caller().issueAllowance({ invoiceId: 1, items: issueInput.items }); await expect(action).rejects.toMatchObject({ code: "PRECONDITION_FAILED" }); expect(mocks.voidInvoice).not.toHaveBeenCalled(); expect(mocks.allowance).not.toHaveBeenCalled(); expect(mocks.db.updateInvoice).not.toHaveBeenCalled(); });
});
describe("V398 automatic invoice and legacy boundaries", () => {
  it.each(["pending", "foreignOwner", "amount1", "notPaid"])("auto %s no provider/legacy error row", async kind => { if (kind === "pending") pendingSnapshot(); if (kind === "foreignOwner") readyRow().userId = 99; if (kind === "amount1") await paid(); expect(await autoIssueShipmentInvoice({ ...autoInput, amount: kind === "amount1" ? 1 : 516 })).toBeNull(); expect(memory.rows.invoices).toEqual([]); noProviderOrLegacyWrite(); });
  it("auto canonical logistics name and original buyer on replay", async () => { await paid(); readyRow().taxId = "12345678"; readyRow().invoiceTitle = "單筆抬頭"; expect(await autoIssueShipmentInvoice(autoInput)).toMatchObject({ id: 1, totalAmount: "516.00", buyerName: "單筆抬頭", buyerIdentifier: "12345678" }); expect(mocks.issue).toHaveBeenCalledWith(expect.objectContaining({ items: [{ description: "海快理貨費", quantity: 1, unitPrice: 516, amount: 516 }] })); expect(await autoIssueShipmentInvoice({ ...autoInput, overrideTaxId: "87654321", overrideInvoiceTitle: "新抬頭" })).toMatchObject({ id: 1, buyerName: "單筆抬頭", buyerIdentifier: "12345678" }); expect(mocks.issue).toHaveBeenCalledTimes(1); });
  it("auto unknown retains same reservation no redispatch", async () => { await paid(); mocks.issue.mockRejectedValue(new Error("TIMEOUT")); expect(await autoIssueShipmentInvoice(autoInput)).toMatchObject({ id: 1, status: "error" }); expect(await autoIssueShipmentInvoice(autoInput)).toBeNull(); expect(memory.rows.invoices).toHaveLength(1); expect(mocks.issue).toHaveBeenCalledTimes(1); expect(mocks.db.createInvoice).not.toHaveBeenCalled(); });
  it("routing read failure cannot manufacture error invoice", async () => { mocks.db.getShipmentById.mockRejectedValue(new Error("UNREADABLE")); expect(await autoIssueShipmentInvoice(autoInput)).toBeNull(); noProviderOrLegacyWrite(); });
  it("auto rollback cannot fall into legacy writer", async () => { await paid(); memory.failAt = "shipment_status_events"; const before = structuredClone(memory.rows); expect(await autoIssueShipmentInvoice(autoInput)).toBeNull(); expect(memory.rows).toEqual(before); noProviderOrLegacyWrite(); });
  it("WALLET remains no invoice/no DB", async () => { expect(await autoIssueShipmentInvoice({ ...autoInput, paymentMethod: "WALLET" })).toBeNull(); expect(mocks.db.getShipmentById).not.toHaveBeenCalled(); expect(mocks.db.withTransaction).not.toHaveBeenCalled(); noProviderOrLegacyWrite(); });
  it("disabled auto no intent/provider", async () => { mocks.db.getSettingByKey.mockResolvedValue({ value: false }); expect(await autoIssueShipmentInvoice(autoInput)).toBeNull(); expect(memory.rows.invoices).toEqual([]); noProviderOrLegacyWrite(); });
  it.each([{ finalTotal: 88 }, { mode: "sea_furniture", settlementVersion: 398 }, { mode: "sea_express", settlementVersion: 397 }])("legacy customer %j amount/items unchanged", async breakdown => { readyRow().breakdownJson = breakdown; legacyInvoiceWriter(); expect(await caller().issue(issueInput)).toMatchObject({ success: true }); expect(mocks.issue).toHaveBeenCalledWith(expect.objectContaining({ items: issueInput.items })); expect(memory.rows.invoices[0]).toMatchObject({ totalAmount: "516", items: issueInput.items }); });
  it("unrelated customer delegates without DB guard", async () => { legacyInvoiceWriter(); const { shipmentId: _id, ...input } = issueInput; expect(await caller().issue({ ...input, orderId: "MANUAL-LEGACY" })).toMatchObject({ success: true }); expect(mocks.db.withTransaction).not.toHaveBeenCalled(); });
  it.each([{ finalTotal: 88 }, { mode: "sea_furniture", settlementVersion: 398 }])("legacy auto %j rounded amount/logistics item unchanged", async breakdown => { readyRow().breakdownJson = breakdown; legacyInvoiceWriter(); expect(await autoIssueShipmentInvoice({ ...autoInput, amount: 123.6 })).toMatchObject({ code: 0 }); expect(memory.rows.invoices[0]).toMatchObject({ totalAmount: "124", items: [{ description: "理貨費", quantity: 1, unitPrice: 124, amount: 124 }] }); expect(mocks.db.withTransaction).toHaveBeenCalledTimes(2); expect(memory.commits).toBe(2); expect(memory.rows.invoices).toHaveLength(1); expect(mocks.db.createInvoice).not.toHaveBeenCalled(); expect(memory.calls.filter(c => c === "write:invoices")).toHaveLength(2); });
  it("topup no shipment guard/no mall name", async () => { legacyInvoiceWriter(); expect(await autoIssueTopupInvoice({ userId: 10, amount: 100.6, orderId: "TOPUP-TEST" })).toMatchObject({ code: 0 }); expect(memory.rows.invoices[0]).toMatchObject({ totalAmount: "101", items: [{ description: "錢包儲值", quantity: 1, unitPrice: 101, amount: 101 }] }); expect(mocks.db.getShipmentById).not.toHaveBeenCalled(); expect(mocks.db.withTransaction).not.toHaveBeenCalled(); });
});

describe("V398 invoice identity and row lock rechecks", () => {
  it.each(["owner", "amount", "refund", "date", "multiple"])("paid evidence %s corruption refuses before provider", async kind => {
    await paid(); const p = memory.rows.payments[0];
    if (kind === "owner") p.userId = 99;
    if (kind === "amount") p.amount = "1";
    if (kind === "refund") p.refundAmount = "1";
    if (kind === "date") p.paymentDate = new Date(Number.NaN);
    if (kind === "multiple") memory.rows.payments.push({ ...p, id: 2, merchantTradeNo: "OTHER" });
    await expect(caller().issue(issueInput)).rejects.toThrow(); noProviderOrLegacyWrite(); expect(memory.rows.invoices).toEqual([]);
  });
  it("empty invoice row interleaving queues competing writer on same parent", async () => {
    await paid(); let queued: Promise<unknown> | undefined; let started = false;
    memory.afterRead = async table => {
      if (table === "invoices" && !started) { started = true; queued = issueV398SeaInvoice(target, member); void queued.catch(() => {}); }
    };
    expect(await caller().issue(issueInput)).toMatchObject({ success: true }); await expect(queued).rejects.toThrow();
    expect(memory.rows.invoices).toHaveLength(1); expect(mocks.issue).toHaveBeenCalledTimes(1);
    expect(memory.calls.filter(c => c === "lock:shipments:update").length).toBeGreaterThanOrEqual(4);
    expect(memory.calls).toEqual(expect.arrayContaining(["lock:shipments:update", "lock:payments:update", "lock:invoices:update", "lock:shipment_status_events:update"]));
  });
  it.each(["user", "payment", "items", "key"])("provider finish rechecks changed %s identity", async kind => {
    await paid(); mocks.issue.mockImplementation(() => {
      if (kind === "user") memory.rows.invoices[0].userId = 99;
      if (kind === "payment") memory.rows.payments[0].id = 99;
      if (kind === "items") record((memory.rows.invoices[0].items as unknown[])[0]).amount = 1;
      if (kind === "key") memory.rows.invoices[0].orderId = "FOREIGN";
      return Promise.resolve({ code: 0, invoice_number: "TEST123456", invoice_time: 1794873600 });
    });
    await expect(caller().issue(issueInput)).rejects.toThrow(); expect(memory.rows.invoices[0].status).toBe("error");
    expect(invoiceIntent().state).toBe("DISPATCHING"); expect(mocks.issue).toHaveBeenCalledTimes(1); expect(mocks.db.createInvoice).not.toHaveBeenCalled();
  });
  it("historical canonical error cannot retry without trusted intent", async () => {
    await paid(); memory.rows.invoices.push({ id: 1, userId: 10, shipmentId: 1, orderId: "SH-TEST-SHIP", totalAmount: "516", salesAmount: "516", taxAmount: "0", buyerIdentifier: "0000000000", buyerName: "原抬頭", status: "error", items: [{ description: "海快理貨費", quantity: 1, unitPrice: 516, amount: 516 }] });
    await expect(issueV398SeaInvoice({ ...target, existingInvoiceId: 1 }, staff)).rejects.toThrow("INTENT_REQUIRED"); noProviderOrLegacyWrite();
  });
  it("wrong existing invoiceId never reopens canonical intent", async () => {
    await paid(); const r = value(await reserveSeaExpressInvoice(target, member));
    const reference: SeaInvoiceReference = { ...r.identity, invoiceId: r.invoice.id, orderId: r.invoice.orderId, paymentId: r.paymentId };
    await finishSeaExpressInvoiceIntent(reference, staff, { outcome: "not_sent", reason: "確認未送" });
    await expect(issueV398SeaInvoice({ ...target, existingInvoiceId: 99 }, staff)).rejects.toThrow("IDENTITY"); noProviderOrLegacyWrite();
  });
});
