import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq, getTableColumns, getTableName, sql, SQL } from "drizzle-orm";
import { integer, pgTable, PgDialect } from "drizzle-orm/pg-core";
import type { ShipmentTx } from "./shipmentCompletion";
import { executeSeaFinancialMemoryQuery } from "./seaFinancialMemoryExecute.test-adapter";
import { seedSeaFinancialCashFixture } from "./seaFinancialCashFixture.test-adapter";
import { readShipmentCashFundingTx } from "./cashWalletFunding";
import { cashWalletOperations } from "../../drizzle/cashWalletSchema";
import type { Shipment } from "../../drizzle/schema";
const mocks = vi.hoisted(() => {
  const fail = (..._args: unknown[]): never => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  return { fail, db: { withTransaction: vi.fn(fail), getDb: vi.fn(fail), getUserPermissions: vi.fn(fail), getSettingByKey: vi.fn(fail), atomicDeductBalance: vi.fn(fail) }, pool: vi.fn(fail), provider: vi.fn(fail) };
});
vi.mock("../db", () => mocks.db);
vi.mock("../db.ts", () => mocks.db);
vi.mock("../db/shipments", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("../db/shipments.ts", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("pg", () => ({ Pool: mocks.pool, default: { Pool: mocks.pool } }));
vi.mock("drizzle-orm/node-postgres", () => ({ drizzle: mocks.fail }));
vi.mock("../_core/env", () => ({ ENV: {} }));
vi.mock("../_core/env.ts", () => ({ ENV: {} }));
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
  rows: Record<string, Row[]> = { system_settings: [{ id: 1, key: "feature_config", value: { agentRewardsEnabled: false, agentRewardFinancialStageApproved: false, agentRewardsSchemaVersion: 0, agentRewardBusinessBridgeApproved: false, privateVerificationSourceAnchorApproved: false } }], payment_proof_events: [], shipments: [], payments: [], invoices: [], bank_transfers: [], packages: [], warehouses: [{ id: 1, isActive: true }], shipment_status_events: [], activity_logs: [], notifications: [], users: [{ id: 10, lineUserId: null }] };
  calls: string[] = []; active = false; failAt: string | null = null; commits = 0; rollbacks = 0;
  afterRead?: (table: string) => Promise<void>;
  private tail = Promise.resolve();
  columns = new Map<string, Record<string, string>>();
  execute(query: SQL) { return executeSeaFinancialMemoryQuery(this, query); }
  constructor() { this.rows.cash_wallet_operations = []; }
  table(t: Table) { const name = getTableName(t); if (!Object.hasOwn(this.rows, name)) throw new Error(`UNSUPPORTED_TABLE:${name}`); this.columns.set(name, Object.fromEntries(Object.entries(getTableColumns(t)).map(([key, column]) => [column.name, key]))); return name; }
  column(table: string, column: string) { return this.columns.get(table)?.[column] ?? (column === "settingKey" ? "key" : column); }
  matches(row: Row, condition?: SQL): boolean {
    if (!condition) return true;
    const query = dialect.sqlToQuery(condition);
    const expression = query.sql.startsWith("(") && query.sql.endsWith(")") ? query.sql.slice(1, -1) : query.sql;
    return expression.split(/\s+and\s+/i).map(raw => {
      const clause = raw.trim();
      const eq = /^"([^"]+)"\."([^"]+)" = \$(\d+)$/.exec(clause);
      if (eq) return normalize(row[this.column(eq[1], eq[2])]) === normalize(query.params[Number(eq[3]) - 1]);
      const nul = /^"([^"]+)"\."([^"]+)" is null$/i.exec(clause);
      if (nul) return row[this.column(nul[1], nul[2])] === null;
      const includes = /^"([^"]+)"\."([^"]+)" in \(([^)]+)\)$/i.exec(clause);
      if (includes) return includes[3].split(",").some(part => { const p = /^\s*\$(\d+)\s*$/.exec(part); if (!p) throw new Error("UNSUPPORTED_IN_SQL"); return normalize(row[this.column(includes[1], includes[2])]) === normalize(query.params[Number(p[1]) - 1]); });
      throw new Error(`UNSUPPORTED_SQL:${clause}`);
    }).every(Boolean);
  }
  select(projection?: Row) {
    let name = "", condition: SQL | undefined, limit: number | undefined;
    const chain = { from: (t: Table) => { name = this.table(t); return chain; }, where: (sql: SQL) => { condition = sql; return chain; }, orderBy: (..._args: unknown[]) => chain, limit: (n: number) => { limit = n; return chain; }, for: (mode: string) => { if (!this.active || !["update", "share"].includes(mode)) throw new Error("MOCK_LOCK_OUTSIDE_TRANSACTION"); this.calls.push(`lock:${name}:${mode}`); return chain; }, then: (resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(async () => {
      this.matches({}, condition); // Validate SQL even when there are no rows.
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
    try { const result = await fn(this as unknown as ShipmentTx); this.commits++; return result; } catch (error) { this.rows = before; this.rollbacks++; throw error; } finally { this.active = false; release(); }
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
  mocks.pool.mockClear(); mocks.provider.mockReset().mockImplementation(mocks.fail); memory = new Memory();
  memory.rows.packages = [1, 2].map(id => ({ id, userId: 10, warehouseId: 1, shipmentId: 1, status: "IN_SHIPMENT", trackingNumber: `TEST-${id}`, productName: "TEST", billingCategory: "express", sourceOrderId: null, sourceOrderItemId: null, arrivedBoxesJson: [{ boxNumber: 1, type: "express", weight: 4 }] }));
  const rates = normalizeRateConfig({ ...DEFAULT_RATE_CONFIG, categories: { ...DEFAULT_RATE_CONFIG.categories, express: { name: "海快", description: "", pricingMode: "sea_express", weightRate: 52, volumeRate: 52 } }, seaExpress: { ...DEFAULT_RATE_CONFIG.seaExpress, minimumCharge: 0 } });
  const context = createSeaSettlementContext(memory.rows.packages as unknown as Parameters<typeof createSeaSettlementContext>[0], rates, 0, 1);
  if (!context) throw new Error("CONTEXT_REQUIRED");
  const result = calculateConfirmedSeaSettlement(context, [{ id: "A", packingUnit: "final_packed_unit", measurementStatus: "measured", length: 30, width: 30, height: 30, weight: 8, sources: [{ packageId: 1, sourceBoxNumber: 1 }, { packageId: 2, sourceBoxNumber: 1 }] }]);
  snapshot = record(JSON.parse(JSON.stringify({ ...result.breakdown, warehouseSnapshot: { id: 1, code: "TEST", name: "測試倉", recipient: "TEST", phone: "TEST", postalCode: "", address: "TEST" }, packingVerification: { source: "warehouse_admin", actorUserId: 90, warehouseId: 1, measuredAt: "2026-11-17T00:00:00.000Z", note: "實測終包", confirmedRevision: 2 } })));
  memory.rows.shipments = [{ id: 1, shipmentNo: "TEST-SHIP", userId: 10, revision: 2, warehouseId: 1, packageCount: 2, totalCost: result.totalCost, totalWeight: result.totalActualWeight, totalCbm: result.totalCbm, totalCai: result.totalVolumetricCai, breakdownJson: snapshot, status: "PENDING_PAYMENT", completedAt: null, deliveredAt: null, transactionId: null, paymentSurcharge: "0", pointsUsed: "0", pointsDiscount: "0", paymentProof: null, paymentProofUploadedAt: null, invoiceNumber: null, invoiceDate: null, invoiceStatus: null }];
  mocks.db.withTransaction.mockImplementation((...args: unknown[]) => memory.transaction(args[0] as (tx: ShipmentTx) => Promise<unknown>));
});
function assertNoEffects() { expect(memory.calls.filter(c => c.startsWith("write:"))).toEqual([]); expect(mocks.provider).not.toHaveBeenCalled(); expect(mocks.pool).not.toHaveBeenCalled(); }
describe("V398 trusted financial snapshot and exact amount", () => {
  it("env isolation and unmocked paths fail closed", () => { expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined(); expect(process.env.NODE_ENV).toBe("test"); expect(() => mocks.db.getDb()).toThrow("FORBIDDEN"); expect(() => mocks.provider()).toThrow("FORBIDDEN"); expect(mocks.pool).not.toHaveBeenCalled(); });
  it("accepts real complete frozen measurement", () => { expect(assertSeaSettlementReady(readyRow())).toMatchObject({ finalTotal: 516, packingVerification: { source: "warehouse_admin" } }); });
  it.each(["pending", "missing_verification", "client_source", "foreign_warehouse", "future_revision", "undefined_total", "nan_total", "foreign_source", "duplicate_source", "changed_line", "changed_amount", "missing_context", "malformed_rates", "missing_packages"])("malformed %s rejects before effects", async kind => {
    if (kind === "pending") snapshot.measurementStatus = "packing_required";
    if (kind === "missing_verification") delete snapshot.packingVerification;
    if (kind === "client_source") record(snapshot.packingVerification).source = "client";
    if (kind === "foreign_warehouse") record(snapshot.packingVerification).warehouseId = 99;
    if (kind === "future_revision") record(snapshot.packingVerification).confirmedRevision = 3;
    if (kind === "undefined_total") delete snapshot.finalTotal;
    if (kind === "nan_total") snapshot.finalTotal = Number.NaN;
    if (kind === "foreign_source") record((record((snapshot.packages as unknown[])[0]).sourceBoxes as unknown[])[0]).packageId = 99;
    if (kind === "duplicate_source") record((record((snapshot.packages as unknown[])[0]).sourceBoxes as unknown[])[1]).packageId = 1;
    if (kind === "changed_line") record((snapshot.packages as unknown[])[0]).freight = 1;
    if (kind === "changed_amount") readyRow().totalCost = 1;
    if (kind === "missing_context") delete snapshot.seaSettlementContext;
    if (kind === "malformed_rates") delete record(record(snapshot.seaSettlementContext).ratesSnapshot).categories;
    if (kind === "missing_packages") snapshot.packages = [];
    await expect(reserve()).rejects.toMatchObject({ code: "PRECONDITION_FAILED" }); assertNoEffects();
  });
  it.each([null, undefined, "", "NaN", Infinity, -1, "1e2", "01", "516.001", {}, true])("amount %s never manufactured or rounded", v => { expect(() => seaFinancialAmount(v)).toThrow(); });
  it("exact canonical mismatch and numeric one reject", async () => { expect(seaFinancialAmount("516.00")).toBe("516.00"); expect(() => assertSeaFinancialAmount(1, "516.00")).toThrow("MISMATCH"); await expect(reserve({ amount: 1 })).rejects.toMatchObject({ code: "BAD_REQUEST" }); assertNoEffects(); });
  it.each([{ role: "MEMBER", id: 99 }, { role: "STAFF", id: 90, userId: 99 }, { role: "VERIFIED_PROVIDER", userId: 99 }] as SeaFinancialActor[])("foreign actor $role rejects", async actor => { await expect(reserve({}, actor)).rejects.toMatchObject({ code: "FORBIDDEN" }); assertNoEffects(); });
  it.each(["owner", "warehouse", "weight"])("current package %s mismatch rejects", async kind => { if (kind === "owner") memory.rows.packages[0].userId = 99; if (kind === "warehouse") memory.rows.packages[0].warehouseId = 99; if (kind === "weight") record((memory.rows.packages[0].arrivedBoxesJson as unknown[])[0]).weight = 5; await expect(reserve()).rejects.toThrow(); assertNoEffects(); });
  it("two untrusted measured markers fail", () => { for (const finalTotal of [1, undefined]) expect(() => assertSeaSettlementReady({ breakdownJson: { mode: "sea_express", settlementVersion: 398, measurementStatus: "measured", requiresFinalPackingMeasurement: false, finalTotal } })).toThrow(); });
});
describe("V398 row mutex, persistent payment and callback", () => {
  it("reserves canonical payment+intent in one tx and dispatch is after commit", async () => { const r = value(await reserve()); expect(memory.active).toBe(false); expect(r.payment.amount).toBe("516.00"); expect(r.mayDispatch).toBe(true); expect(memory.rows.shipment_status_events).toHaveLength(1); expect(memory.calls.filter(c => c.startsWith("lock:")).slice(0,3)).toEqual(["lock:shipments:update", "lock:payments:update", "lock:invoices:update"]); mocks.provider.mockImplementation(() => { if (memory.active) throw new Error("PROVIDER_UNDER_LOCK"); return { mock: true }; }); expect(mocks.provider()).toEqual({ mock: true }); });
  it("concurrent empty payment readers share parent lock and cannot both insert", async () => { let started = false; let competing: Promise<unknown> | undefined; memory.afterRead = async table => { if (table === "payments" && !started) { started = true; competing = reserve({ merchantTradeNo: "OTHER" }); void competing.catch(() => {}); } }; const first = value(await reserve()); expect(first.mayDispatch).toBe(true); await expect(competing).rejects.toThrow(); expect(memory.rows.payments).toHaveLength(1); expect(memory.calls.filter(c => c === "lock:shipments:update")).toHaveLength(2); });
  it.each(["payments", "shipment_status_events"])("reservation failure %s rolls back", async table => { memory.failAt = table; const before = structuredClone(memory.rows); await expect(reserve()).rejects.toThrow("MOCK_WRITE_FAILED"); expect(memory.rows).toEqual(before); expect(memory.rollbacks).toBe(1); });
  it("arbitrary pending record cannot be adopted", async () => { memory.rows.payments.push({ id: 1, userId: 10, relatedType: "shipment", relatedId: 1, amount: "516", status: "pending", paymentMethod: "transfer", merchantTradeNo: "UNSAFE" }); await expect(reserve()).rejects.toThrow("UNRESERVED"); assertNoEffects(); });
  it.each(["foreign", "mismatch", "multiple"])("existing %s payment fails closed", async kind => { const base = { id: 1, userId: 10, relatedType: "shipment", relatedId: 1, amount: "516", status: "pending", paymentMethod: "transfer", merchantTradeNo: "TRANSFER-TEST-SHIP" }; memory.rows.payments.push(base); if (kind === "foreign") base.userId = 99; if (kind === "mismatch") base.amount = "1"; if (kind === "multiple") memory.rows.payments.push({ ...base, id: 2 }); await expect(reserve()).rejects.toThrow(); assertNoEffects(); });
  it("adopts only exact warehouse pending, preserving id/trade no", async () => { memory.rows.payments.push({ id: 1, userId: 10, relatedType: "shipment", relatedId: 1, amount: "516", status: "pending", paymentMethod: "transfer", merchantTradeNo: "TRANSFER-TEST-SHIP" }); const r = value(await reserve()); expect(r.payment).toMatchObject({ id: 1, merchantTradeNo: "TRANSFER-TEST-SHIP", paymentMethod: "credit_card", paymentGateway: "ecpay" }); expect(memory.rows.payments).toHaveLength(1); });
  it("provider in-flight reservation cannot redispatch even same key", async () => { const r = value(await reserve()); await expect(reserve({ existingPaymentId: r.payment.id })).rejects.toThrow("RECONCILIATION"); expect(memory.rows.payments).toHaveLength(1); });
  it("ready reservation reuses same payment without dispatch", async () => { const r = value(await reserve()); await finishSeaExpressPaymentIntent(ref(r), member, { outcome: "ready", fields: { ecpayTradeNo: "MOCK-TRADE" } }); const replay = value(await reserve({ existingPaymentId: r.payment.id })); expect(replay.mayDispatch).toBe(false); expect(replay.payment.id).toBe(r.payment.id); });
  it("unknown remote result is blocked from automatic retry", async () => { const r = value(await reserve()); await finishSeaExpressPaymentIntent(ref(r), member, { outcome: "unknown" }); await expect(reserve({ existingPaymentId: r.payment.id })).rejects.toThrow("RECONCILIATION"); });
  it("explicit staff not_sent retries only existing same key", async () => { const r = value(await reserve()); await expect(finishSeaExpressPaymentIntent(ref(r), member, { outcome: "not_sent", reason: "not sent" })).rejects.toMatchObject({ code: "FORBIDDEN" }); await finishSeaExpressPaymentIntent(ref(r), staff, { outcome: "not_sent", reason: "離線證明未送" }); const again = value(await reserve({ existingPaymentId: r.payment.id })); expect(again.mayDispatch).toBe(true); expect(again.payment.id).toBe(r.payment.id); });
  it.each(["amount", "user", "payment", "key", "snapshot"])("callback reference %s cannot mark paid", async kind => { const r = value(await reserve()); const reference = ref(r); if (kind === "amount") reference.amount = "1.00"; if (kind === "user") reference.userId = 99; if (kind === "payment") reference.paymentId = 99; if (kind === "key") reference.merchantTradeNo = "FOREIGN"; if (kind === "snapshot") reference.snapshotHash = "0".repeat(64); const before = structuredClone(memory.rows); await expect(approveSeaExpressPayment(reference, provider, { kind: "verified_provider", providerTradeNo: "MOCK", amount: 516 })).rejects.toThrow(); expect(memory.rows).toEqual(before); });
  it("unverified public provider evidence cannot mark paid", async () => { const r = value(await reserve()); await expect(approveSeaExpressPayment(ref(r), member, { kind: "verified_provider", providerTradeNo: "MOCK", amount: 516 })).rejects.toMatchObject({ code: "FORBIDDEN" }); expect(memory.rows.payments[0].status).toBe("pending"); });
  it("callback canonical provider amount must match", async () => { const r = value(await reserve()); await expect(approveSeaExpressPayment(ref(r), provider, { kind: "verified_provider", providerTradeNo: "MOCK", amount: 1 })).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect(memory.rows.payments[0].status).toBe("pending"); });
  it("callback paid replay rechecks snapshot and identity with same lock", async () => { const r = await paid(); const before = memory.calls.filter(c => c === "lock:shipments:update").length; const replay = value(await approveSeaExpressPayment(ref(r), provider, { kind: "verified_provider", providerTradeNo: "MOCK-TRADE", amount: 516 })); expect(replay.replayed).toBe(true); expect(memory.calls.filter(c => c === "lock:shipments:update").length).toBe(before + 1); expect(memory.rows.shipments[0]).toMatchObject({ status: "PENDING", revision: 3 }); snapshot.finalTotal = 1; await expect(approveSeaExpressPayment(ref(r), provider, { kind: "verified_provider", providerTradeNo: "MOCK-TRADE", amount: 516 })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" }); });
  it("bank approval commits transfer reviewed evidence, paid, lifecycle, audit together", async () => { const r = value(await reserve({ paymentMethod: "transfer", gateway: "transfer" })); await approveSeaExpressPayment(ref(r), staff, { kind: "manual_review", operationKey: "RBB_MANUAL_APPROVE_1", expectedRevision: 2, expectedProofEventId: null, reason: "實際入帳確認", transferId: r.transfer!.id }); expect(memory.rows.bank_transfers[0]).toMatchObject({ status: "approved", reviewedBy: 90 }); expect(memory.rows.payments[0].status).toBe("paid"); expect(memory.rows.activity_logs).toHaveLength(1); });
  it("paid bank replay cannot bypass foreign transfer id", async () => { const r = value(await reserve({ paymentMethod: "transfer", gateway: "transfer" })); await approveSeaExpressPayment(ref(r), staff, { kind: "manual_review", operationKey: "RBB_MANUAL_APPROVE_1", expectedRevision: 2, expectedProofEventId: null, reason: "入帳", transferId: r.transfer!.id }); memory.rows.bank_transfers[0].id = 99; await expect(approveSeaExpressPayment(ref(r), staff, { kind: "manual_review", operationKey: "RBB_MANUAL_APPROVE_1", expectedRevision: 2, expectedProofEventId: null, reason: "入帳", transferId: r.transfer!.id })).rejects.toThrow("REPLAY_IDENTITY"); });
  it("safe callback reference reader guards intent before provider query", async () => { const r = value(await reserve()); expect(value(await readSeaExpressPaymentReference(target, provider, { paymentId: r.payment.id, merchantTradeNo: r.payment.merchantTradeNo, gateway: "ecpay" }))).toEqual(ref(r)); readyRow().totalCost = 1; await expect(readSeaExpressPaymentReference(target, provider, { paymentId: r.payment.id, merchantTradeNo: r.payment.merchantTradeNo, gateway: "ecpay" })).rejects.toThrow(); });
  it("provider finish cannot overwrite existing trade identity", async () => { const r = await paid(); await expect(approveSeaExpressPayment(ref(r), provider, { kind: "verified_provider", providerTradeNo: "FOREIGN", amount: 516 })).rejects.toThrow("TRADE_IDENTITY"); });
  it("paid lifecycle failure rolls back payment and transfer", async () => { const r = value(await reserve({ paymentMethod: "transfer", gateway: "transfer" })); memory.failAt = "shipments"; const before = structuredClone(memory.rows); await expect(approveSeaExpressPayment(ref(r), staff, { kind: "manual_review", operationKey: "RBB_MANUAL_APPROVE_1", expectedRevision: 2, expectedProofEventId: null, reason: "入帳", transferId: r.transfer!.id })).rejects.toThrow("MOCK_WRITE_FAILED"); expect(memory.rows).toEqual(before); });
});
describe("V398 invoice safe intent and non-V398 delegation", () => {
  it("invoice pending packing/payment cannot create intent", async () => { await expect(reserveSeaExpressInvoice(target, member)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" }); assertNoEffects(); });
  it("invoice uses canonical frozen payload and persistent intent before provider", async () => { await paid(); const r = value(await reserveSeaExpressInvoice(target, member)); expect(memory.active).toBe(false); expect(r.payload).toMatchObject({ orderId: "SH-TEST-SHIP", items: [{ amount: 516, unitPrice: 516, quantity: 1 }] }); expect(r.invoice).toMatchObject({ status: "error", invoiceNumber: null, totalAmount: "516.00" }); expect(r.mayDispatch).toBe(true); });
  it.each(["foreign", "amount", "order"])("invoice %s rejects before intent", async kind => { await paid(); const before = structuredClone(memory.rows); await expect(reserveSeaExpressInvoice({ ...target, ...(kind === "amount" ? { amount: 1 } : {}), ...(kind === "order" ? { orderId: "FOREIGN" } : {}) }, kind === "foreign" ? { role: "MEMBER", id: 99 } : member)).rejects.toThrow(); expect(memory.rows).toEqual(before); });
  it("untrusted historical error invoice cannot retry even canonical amount/items", async () => { await paid(); memory.rows.invoices.push({ id: 1, userId: 10, shipmentId: 1, orderId: "SH-TEST-SHIP", totalAmount: "516", salesAmount: "516", taxAmount: "0", buyerIdentifier: "0000000000", status: "error", items: [{ description: "海快理貨費", quantity: 1, unitPrice: 516, amount: 516 }] }); await expect(reserveSeaExpressInvoice({ ...target, existingInvoiceId: 1 }, staff)).rejects.toThrow("INTENT_REQUIRED"); });
  it("invoice finite but noncanonical item/tax corruption cannot finish or retry", async () => { await paid(); const r = value(await reserveSeaExpressInvoice(target, member)); record((memory.rows.invoices[0].items as unknown[])[0]).amount = 1; const reference: SeaInvoiceReference = { ...r.identity, invoiceId: r.invoice.id, orderId: r.invoice.orderId, paymentId: r.paymentId }; await expect(finishSeaExpressInvoiceIntent(reference, staff, { outcome: "issued", invoiceNumber: "MOCK", invoiceDate: new Date() })).rejects.toThrow("CANONICAL_AMOUNT"); expect(memory.rows.invoices[0].status).toBe("error"); });
  it("invoice unknown blocks retry, proven not_sent preserves id/key/buyer/payload", async () => { await paid(); const r = value(await reserveSeaExpressInvoice({ ...target, buyerName: "原抬頭" }, member)); const reference: SeaInvoiceReference = { ...r.identity, invoiceId: r.invoice.id, orderId: r.invoice.orderId, paymentId: r.paymentId }; await finishSeaExpressInvoiceIntent(reference, staff, { outcome: "unknown" }); await expect(reserveSeaExpressInvoice({ ...target, existingInvoiceId: r.invoice.id }, staff)).rejects.toThrow("RECONCILIATION"); await finishSeaExpressInvoiceIntent(reference, staff, { outcome: "not_sent", reason: "查無送出證據" }); await expect(reserveSeaExpressInvoice({ ...target, existingInvoiceId: r.invoice.id, buyerName: "新抬頭" }, staff)).rejects.toThrow("PAYLOAD_MISMATCH"); const retry = value(await reserveSeaExpressInvoice({ ...target, existingInvoiceId: r.invoice.id }, staff)); expect(retry.invoice.id).toBe(r.invoice.id); expect(retry.payload).toEqual(r.payload); expect(retry.mayDispatch).toBe(true); });
  it("issued invoice replay reuses identity and never dispatches", async () => { await paid(); const r = value(await reserveSeaExpressInvoice(target, member)); const reference: SeaInvoiceReference = { ...r.identity, invoiceId: r.invoice.id, orderId: r.invoice.orderId, paymentId: r.paymentId }; await finishSeaExpressInvoiceIntent(reference, staff, { outcome: "issued", invoiceNumber: "MOCK123456", invoiceDate: new Date() }); const replay = value(await reserveSeaExpressInvoice({ ...target, existingInvoiceId: r.invoice.id }, staff)); expect(replay.mayDispatch).toBe(false); expect(replay.state).toBe("ISSUED"); });
  it("explicit reward/private OFF reads existing settings and cannot touch new ledger or source tables", async () => {
    await paid();
    expect(memory.calls).toContain("read:system_settings");
    expect(memory.calls.filter(c => /agent_reward|private_verification/.test(c))).toEqual([]);
    expect(memory.rows.system_settings[0].value).toMatchObject({ agentRewardsEnabled: false, privateVerificationSourceAnchorApproved: false });
    expect(mocks.pool).not.toHaveBeenCalled(); expect(mocks.provider).not.toHaveBeenCalled();
  });
  it.each(["invoices", "shipment_status_events"])("invoice intent failure %s rolls back", async table => { await paid(); memory.failAt = table; const before = structuredClone(memory.rows); await expect(reserveSeaExpressInvoice(target, member)).rejects.toThrow("MOCK_WRITE_FAILED"); expect(memory.rows).toEqual(before); });
  it.each(["wallet_topup", "furniture"] as const)("%s delegates without DB access or effects", async relatedType => { mocks.db.withTransaction.mockImplementation(mocks.fail); expect(await withSeaExpressFinancialTransaction({ relatedType }, member, mocks.fail)).toEqual({ handled: false }); expect(mocks.db.withTransaction).not.toHaveBeenCalled(); });
  it.each([{ finalTotal: 99 }, { mode: "sea_furniture", settlementVersion: 398 }, { mode: "sea_express", settlementVersion: 397 }])("historical/non-V398 untouched %j", async breakdownJson => { readyRow().breakdownJson = breakdownJson; readyRow().totalCost = 99; const before = structuredClone(memory.rows); expect(await reserve({}, { role: "MEMBER", id: 99 })).toEqual({ handled: false }); expect(assertSeaSettlementReady(readyRow())).toBeNull(); expect(memory.rows).toEqual(before); assertNoEffects(); });
  it("transactionless helper cannot pretend to hold same parent lock", async () => { await expect(lockSeaExpressFinancialContext(memory as unknown as ShipmentTx, 1, member)).rejects.toThrow("MOCK_LOCK_OUTSIDE_TRANSACTION"); });
  it("pending snapshot fixture is truly pending and cannot manufacture total", () => { const context = assertSeaSettlementReady(readyRow())!.context; const pending = pendingSeaSettlement(context); expect(pending.totalCost).toBeNull(); expect(() => assertSeaSettlementReady({ ...readyRow(), totalCost: null, breakdownJson: pending.breakdown })).toThrow(); });
});

describe("cash funding adapter regression contract", () => {
  it("unknown table and unsupported SQL still throw rather than return empty", async () => {
    const unknown = pgTable("unknown_unsupported_cash_table", { id: integer("id") });
    expect(() => memory.select().from(unknown)).toThrow("UNSUPPORTED_TABLE:unknown_unsupported_cash_table");
    await expect(Promise.resolve(memory.select().from(cashWalletOperations).where(sql`${cashWalletOperations.shipmentId} > ${0}`))).rejects.toThrow("UNSUPPORTED_SQL");
    memory.rows.cash_wallet_operations = [{ shipmentId: 1, kind: "SHIPMENT_APPLY" }];
    await expect(Promise.resolve(memory.select().from(cashWalletOperations).where(sql`${cashWalletOperations.shipmentId} > ${0}`))).rejects.toThrow("UNSUPPORTED_SQL");
    await expect(memory.transaction(async () => memory.execute(sql`SELECT unsupported_cash_adapter_query()`))).rejects.toThrow("UNSUPPORTED_EXECUTE_SQL");
    assertNoEffects();
  });
  it("actual reader reads empty cash operations as exact NONE without changing legacy rows", async () => {
    const before = structuredClone(memory.rows);
    expect(await readShipmentCashFundingTx(memory as unknown as ShipmentTx, readyRow(), [])).toEqual({ kind: "NONE", feeCents: "51600", transferCents: "51600" });
    expect(memory.calls).toEqual(["read:cash_wallet_operations", "read:shipment_status_events"]);
    expect(memory.rows).toEqual(before);
    assertNoEffects();
  });
  it.each([false, true])("valid cash operation is visible to actual reader (full=%s)", async full => {
    const fixture = seedSeaFinancialCashFixture(memory.rows, full);
    // Non-funding CREDIT and a foreign shipment must be excluded by actual WHERE.
    memory.rows.cash_wallet_operations.push({ ...structuredClone(memory.rows.cash_wallet_operations[0]), id: "22222222-2222-4222-8222-222222222222", shipmentId: 2 });
    memory.rows.cash_wallet_operations.push({ ...structuredClone(memory.rows.cash_wallet_operations[0]), id: "33333333-3333-4333-8333-333333333333", kind: "OVERPAYMENT_CREDIT" });
    const before = structuredClone(memory.rows);
    const funding = await readShipmentCashFundingTx(memory as unknown as ShipmentTx, readyRow(), [fixture.payment]);
    expect(funding).toMatchObject({ kind: full ? "CASH_FULL" : "MIXED", operationId: fixture.operationId, requestHash: fixture.requestHash, feeCents: fixture.feeCents, cashCents: fixture.cashCents, transferCents: fixture.transferCents });
    expect(memory.calls).toContain("read:cash_wallet_operations");
    expect(memory.rows).toEqual(before);
    assertNoEffects();
  });
  it("actual reader rejects missing table, read failure and invalid receipt, never degrades to NONE", async () => {
    delete memory.rows.cash_wallet_operations;
    await expect(readShipmentCashFundingTx(memory as unknown as ShipmentTx, readyRow(), [])).rejects.toThrow("UNSUPPORTED_TABLE:cash_wallet_operations");
    memory.rows.cash_wallet_operations = [];
    memory.afterRead = async table => { if (table === "cash_wallet_operations") throw new Error("CASH_READ_FAILED"); };
    await expect(readShipmentCashFundingTx(memory as unknown as ShipmentTx, readyRow(), [])).rejects.toThrow("CASH_READ_FAILED");
    memory.afterRead = undefined;
    const fixture = seedSeaFinancialCashFixture(memory.rows, false);
    record(memory.rows.cash_wallet_operations[0].evidence).requestHash = "c".repeat(64);
    await expect(readShipmentCashFundingTx(memory as unknown as ShipmentTx, readyRow(), [fixture.payment])).rejects.toThrow("CASH_FUNDING_EVIDENCE_INVALID");
    assertNoEffects();
  });
  it("cash operation update matches snake_case identity and rolls back the same snapshot", async () => {
    const fixture = seedSeaFinancialCashFixture(memory.rows, false), before = structuredClone(memory.rows);
    await expect(memory.transaction(async () => {
      const rows = await memory.update(cashWalletOperations).set({ balanceAfterCents: BigInt(0) }).where(eq(cashWalletOperations.shipmentId, 1)).returning();
      expect(rows).toHaveLength(1);
      expect(rows[0].balanceAfterCents).toBe(BigInt(0));
      await expect(readShipmentCashFundingTx(memory as unknown as ShipmentTx, readyRow(), [fixture.payment])).rejects.toThrow("CASH_FUNDING_EVIDENCE_INVALID");
      throw new Error("ROLLBACK_CASH_FIXTURE");
    })).rejects.toThrow("ROLLBACK_CASH_FIXTURE");
    expect(memory.rows).toEqual(before);
    expect(memory.calls).toContain("write:cash_wallet_operations");
    expect(mocks.pool).not.toHaveBeenCalled();
  });
});
