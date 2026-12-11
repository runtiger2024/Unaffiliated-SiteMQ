import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq, getTableColumns, getTableName, sql, SQL } from "drizzle-orm";
import { integer, pgTable, PgDialect } from "drizzle-orm/pg-core";
import type { ShipmentTx } from "./shipmentCompletion";
import { executeSeaFinancialMemoryQuery } from "./seaFinancialMemoryExecute.test-adapter";
import { seedSeaFinancialCashFixture } from "./seaFinancialCashFixture.test-adapter";
import { readShipmentCashFundingTx } from "./cashWalletFunding";
import { cashWalletOperations } from "../../drizzle/cashWalletSchema";
import type { Payment, Shipment } from "../../drizzle/schema";
const mocks = vi.hoisted(() => {
  const fail = (..._args: unknown[]): never => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  return { fail, db: { withTransaction: vi.fn(fail), getDb: vi.fn(fail), getUserPermissions: vi.fn(fail), getSettingByKey: vi.fn(fail), atomicDeductBalance: vi.fn(fail), getPaymentByMerchantTradeNo: vi.fn(fail), updatePayment: vi.fn(fail), getOrCreateWallet: vi.fn(fail), atomicAddBalance: vi.fn(fail), createTransaction: vi.fn(fail), getShipmentById: vi.fn(fail), updateShipment: vi.fn(fail), createNotification: vi.fn(fail), getUserById: vi.fn(fail) }, pool: vi.fn(fail), provider: vi.fn(fail), verify: vi.fn(fail), parse: vi.fn(fail), query: vi.fn(fail), callback: vi.fn(fail), invoice: vi.fn(fail), auto: vi.fn(fail), routes: new Map<string, (req: unknown, res: unknown) => Promise<unknown>>() };
});
vi.mock("../db", () => mocks.db);
vi.mock("../db.ts", () => mocks.db);
vi.mock("../db/shipments", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("../db/shipments.ts", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("pg", () => ({ Pool: mocks.pool, default: { Pool: mocks.pool } }));
vi.mock("drizzle-orm/node-postgres", () => ({ drizzle: mocks.fail }));
vi.mock("../_core/env", () => ({ ENV: {} }));
vi.mock("../_core/env.ts", () => ({ ENV: {} }));
vi.mock("express", () => ({ Router: () => ({ post: (path: string, fn: (req: unknown, res: unknown) => Promise<unknown>) => { mocks.routes.set(`POST ${path}`, fn); }, get: (path: string, fn: (req: unknown, res: unknown) => Promise<unknown>) => { mocks.routes.set(`GET ${path}`, fn); } }) }));
vi.mock("./ecpay", () => ({ verifyCallback: mocks.verify, getEcpayConfig: mocks.fail }));
vi.mock("./ecpay.ts", () => ({ verifyCallback: mocks.verify, getEcpayConfig: mocks.fail }));
vi.mock("./newebpay", () => ({ parseNewebpayCallback: mocks.parse }));
vi.mock("./newebpay.ts", () => ({ parseNewebpayCallback: mocks.parse }));
vi.mock("./sinopac", () => ({ handleSinopacCallback: mocks.callback, querySinopacPayment: mocks.query }));
vi.mock("./sinopac.ts", () => ({ handleSinopacCallback: mocks.callback, querySinopacPayment: mocks.query }));
vi.mock("./amego", () => ({ issueInvoice: mocks.invoice, isAmegoSuccess: (r: unknown) => Boolean(r && typeof r === "object" && (r as Record<string, unknown>).code === 0 && (r as Record<string, unknown>).invoice_number) }));
vi.mock("./amego.ts", () => ({ issueInvoice: mocks.invoice, isAmegoSuccess: (r: unknown) => Boolean(r && typeof r === "object" && (r as Record<string, unknown>).code === 0 && (r as Record<string, unknown>).invoice_number) }));
vi.mock("./autoInvoice", () => ({ autoIssueShipmentInvoice: mocks.auto, autoIssueTopupInvoice: mocks.auto }));
vi.mock("./autoInvoice.ts", () => ({ autoIssueShipmentInvoice: mocks.auto, autoIssueTopupInvoice: mocks.auto }));
vi.mock("../utils/logger", () => ({ logger: { info: () => {}, error: () => {} } }));
vi.mock("../utils/logger.ts", () => ({ logger: { info: () => {}, error: () => {} } }));
import "../ecpayCallback";
import "../newebpayCallback";
import "../sinopacCallback";
import { issueSeaCallbackInvoice } from "./seaExpressProviderCallbacks";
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
  afterRead?: (table: string) => Promise<void>;
  private tail = Promise.resolve();
  columns = new Map<string, Record<string, string>>();
  execute(query: SQL) { return executeSeaFinancialMemoryQuery(this, query); }
  constructor() { this.rows.cash_wallet_operations = []; this.rows.system_settings = []; }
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
beforeEach(() => {
  for (const f of [mocks.verify,mocks.parse,mocks.query,mocks.callback,mocks.invoice,mocks.auto]) f.mockReset().mockImplementation(mocks.fail);
  mocks.verify.mockResolvedValue(true);
  mocks.db.getDb.mockImplementation(() => Promise.resolve(memory));
  mocks.db.getPaymentByMerchantTradeNo.mockImplementation((key: string) => Promise.resolve(structuredClone(memory.rows.payments.find(r => r.merchantTradeNo === key) ?? null)));
  mocks.db.getShipmentById.mockImplementation((id: number) => Promise.resolve(structuredClone(memory.rows.shipments.find(r => r.id === id) ?? null)));
  mocks.db.getSettingByKey.mockImplementation((key: string) => { if (["auto_invoice_enabled", "auto_invoice_on_shipment"].includes(key)) return Promise.resolve({value:false}); throw new Error(`UNMOCKED_SETTING:${key}`); });
});
function assertNoEffects() { expect(memory.calls.filter(c => c.startsWith("write:"))).toEqual([]); expect(mocks.provider).not.toHaveBeenCalled(); expect(mocks.pool).not.toHaveBeenCalled(); }

type Gateway = "ecpay" | "newebpay" | "sinopac";
const paths = ["POST /api/ecpay/return", "POST /api/newebpay/notify", "POST /api/newebpay/return", "POST /api/sinopac/notify", "GET /api/sinopac/return"] as const;
function gateway(path: string): Gateway { return path.includes("ecpay") ? "ecpay" : path.includes("newebpay") ? "newebpay" : "sinopac"; }
async function prepare(path: string, extra: Partial<Parameters<typeof reserveSeaExpressPayment>[0]> = {}) {
  const g = gateway(path), method = g === "sinopac" ? "sinopac_credit" : "credit_card";
  const r = value(await reserve({ gateway:g, paymentMethod:method, ...extra }));
  if (g === "sinopac") await finishSeaExpressPaymentIntent(ref(r), member, { outcome:"ready", fields:{sinopacPayToken:"MOCK-TOKEN"} });
  return r;
}
async function invoke(path: string, options: {key?:string; amount?:unknown; valid?:boolean; trade?:string; info?:boolean; flag?:string; order?:string; token?:string; beforeQuery?:()=>void} = {}) {
  const key = options.key ?? String(memory.rows.payments[0]?.merchantTradeNo ?? "TEST-ORDER"), amount = Object.hasOwn(options,"amount") ? options.amount : 516, token = options.token ?? "MOCK-TOKEN";
  const parsed = { isValid:options.valid ?? true, status:options.flag === "N" ? "FAIL" : "SUCCESS", merchantOrderNo:key, tradeNo:options.trade ?? "MOCK-TRADE", amt:516, paymentType:"CREDIT", payTime:"", raw:{Status:options.flag === "N" ? "FAIL" : "SUCCESS",Result:{Amt:amount}}, ...(options.info ? {vAccount:"MOCK-ACCOUNT",bankCode:"MOCK-BANK"} : {}) };
  mocks.verify.mockResolvedValue(options.valid ?? true); mocks.parse.mockResolvedValue(parsed);
  const query = () => { expect(memory.active).toBe(false); options.beforeQuery?.(); return Promise.resolve({orderNo:options.order ?? key,payFlag:options.flag ?? "Y",payType:"C",amount:51600,amountRaw:typeof amount === "number" ? amount*100 : amount,tradeNo:"MOCK-TRADE"}); };
  mocks.query.mockImplementation(query); mocks.callback.mockImplementation(async () => ({isValid:options.valid ?? true,payToken:token,shopNo:"MOCK",paymentStatus:await query()}));
  const output: string[] = [], req = {body:{MerchantTradeNo:key,RtnCode:options.flag === "N" ? "0" : "1",TradeNo:options.trade ?? "MOCK-TRADE",TradeAmt:amount,PayToken:token,ShopNo:"MOCK", ...(options.info ? {BankCode:"MOCK-BANK",vAccount:"MOCK-ACCOUNT"} : {})},query:{OrderNo:key,PayToken:token,Status:"S"},headers:{}};
  const fn = mocks.routes.get(path); if (!fn) throw new Error(`MISSING_ROUTE:${path}`);
  await fn(req,{send:(message:string)=>output.push(message),redirect:(url:string)=>output.push(url)});
  return output;
}
function noUnsafeWrites() { expect(mocks.db.updatePayment).not.toHaveBeenCalled(); expect(mocks.db.updateShipment).not.toHaveBeenCalled(); expect(mocks.db.atomicAddBalance).not.toHaveBeenCalled(); expect(mocks.invoice).not.toHaveBeenCalled(); expect(mocks.auto).not.toHaveBeenCalled(); expect(mocks.pool).not.toHaveBeenCalled(); }
function resetCalls() { memory.calls=[]; for (const f of [mocks.query,mocks.callback]) f.mockClear(); }
describe("V398 real callback rejection and shared locking", () => {
  it("minimal env/root isolation and unmocked DB/provider fail closed", () => { expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined(); expect(()=>mocks.db.atomicDeductBalance()).toThrow("FORBIDDEN"); expect(()=>mocks.invoice()).toThrow("FORBIDDEN"); expect(mocks.pool).not.toHaveBeenCalled(); });
  it.each(paths)("%s pending packing refuses before paid/invoice/provider query", async path => {
    await prepare(path); snapshot.measurementStatus="packing_required"; snapshot.requiresFinalPackingMeasurement=true; readyRow().totalCost=null;
    const before=structuredClone(memory.rows); resetCalls(); await invoke(path); expect(memory.rows).toEqual(before); noUnsafeWrites(); expect(mocks.query).not.toHaveBeenCalled(); expect(mocks.callback).not.toHaveBeenCalled();
  });
  it.each(paths)("%s cross-owner payment cannot write", async path => { await prepare(path); memory.rows.payments[0].userId=99; const before=structuredClone(memory.rows); resetCalls(); await invoke(path); expect(memory.rows).toEqual(before); noUnsafeWrites(); expect(mocks.query).not.toHaveBeenCalled(); });
  it.each(paths)("%s exact canonical callback amount rejects1", async path => { await prepare(path); const before=structuredClone(memory.rows); resetCalls(); await invoke(path,{amount:1}); expect(memory.rows).toEqual(before); noUnsafeWrites(); });
  it.each(paths)("%s malformed trusted marker refuses", async path => { await prepare(path); delete snapshot.packingVerification; const before=structuredClone(memory.rows); resetCalls(); await invoke(path); expect(memory.rows).toEqual(before); noUnsafeWrites(); expect(mocks.query).not.toHaveBeenCalled(); });
  it.each(paths)("%s valid canonical payment commits under parent lock and replay rechecks", async path => { await prepare(path); resetCalls(); await invoke(path); expect(memory.rows.payments[0].status).toBe("paid"); expect(readyRow()).toMatchObject({status:"PENDING",revision:3}); const before=structuredClone(memory.rows); resetCalls(); await invoke(path); expect(memory.rows).toEqual(before); expect(memory.calls.filter(c=>c==="lock:shipments:update").length).toBeGreaterThanOrEqual(2); noUnsafeWrites(); });
  it.each(paths)("%s paid replay malformed snapshot cannot bypass guard", async path => { await prepare(path); await invoke(path); record(readyRow().breakdownJson).finalTotal=undefined; const before=structuredClone(memory.rows); resetCalls(); await invoke(path); expect(memory.rows).toEqual(before); noUnsafeWrites(); expect(mocks.query).not.toHaveBeenCalled(); });
  it.each(paths)("%s unreserved payment cannot become paid", async path => { await prepare(path); memory.rows.shipment_status_events=[]; const before=structuredClone(memory.rows); resetCalls(); await invoke(path); expect(memory.rows).toEqual(before); noUnsafeWrites(); expect(mocks.query).not.toHaveBeenCalled(); });
  it.each(paths)("%s lifecycle failure rolls payment and intent back together", async path => { await prepare(path); memory.failAt="shipments"; const before=structuredClone(memory.rows); resetCalls(); await invoke(path); expect(memory.rows).toEqual(before); noUnsafeWrites(); });
  it.each(["POST /api/ecpay/return","POST /api/newebpay/notify","POST /api/newebpay/return","POST /api/sinopac/notify"])("%s invalid signature/query verification refuses", async path => { await prepare(path); const before=structuredClone(memory.rows); await invoke(path,{valid:false}); expect(memory.rows).toEqual(before); noUnsafeWrites(); });
  it.each(["POST /api/sinopac/notify","GET /api/sinopac/return"])("%s query foreign order refuses", async path => { await prepare(path); const before=structuredClone(memory.rows); await invoke(path,{order:"FOREIGN"}); expect(memory.rows).toEqual(before); noUnsafeWrites(); });
  it.each(["POST /api/sinopac/notify","GET /api/sinopac/return"])("%s forged token cannot be queried", async path => { await prepare(path); const before=structuredClone(memory.rows); await invoke(path,{token:"FOREIGN"}); expect(memory.rows).toEqual(before); expect(mocks.query).not.toHaveBeenCalled(); expect(mocks.callback).not.toHaveBeenCalled(); noUnsafeWrites(); });
  it.each(["POST /api/sinopac/notify","GET /api/sinopac/return"])("%s snapshot changes during query are rechecked", async path => { await prepare(path); await invoke(path,{beforeQuery:()=>{delete record(readyRow().breakdownJson).packingVerification;}}); expect(memory.rows.payments[0].status).toBe("pending"); noUnsafeWrites(); expect(memory.calls.filter(c=>c==="lock:shipments:update").length).toBeGreaterThanOrEqual(3); });
  it.each(["POST /api/ecpay/return","POST /api/newebpay/notify","POST /api/sinopac/notify"])("%s negative callback keeps pending and durable UNKNOWN", async path => { const r=await prepare(path); await invoke(path,{flag:"N"}); expect(memory.rows.payments[0].status).toBe("pending"); expect(record(memory.rows.shipment_status_events[0].metadata).state).toBe("UNKNOWN"); await expect(reserve({gateway:gateway(path),paymentMethod:gateway(path)==="sinopac"?"sinopac_credit":"credit_card",existingPaymentId:r.payment.id})).rejects.toThrow("RECONCILIATION"); noUnsafeWrites(); });
  it.each(["516.9x","516.001",Infinity,"",undefined])("neweb raw malformed %s is not parseInt evidence", async amount => { await prepare("POST /api/newebpay/notify"); const before=structuredClone(memory.rows); await invoke("POST /api/newebpay/notify",{amount}); expect(memory.rows).toEqual(before); noUnsafeWrites(); });
  it.each(["51600x","51600.1",Infinity,"",null])("sinopac malformed cents %s is not parseInt evidence", async amount => { await prepare("POST /api/sinopac/notify"); const before=structuredClone(memory.rows); await invoke("POST /api/sinopac/notify",{amount}); expect(memory.rows).toEqual(before); noUnsafeWrites(); });
});
describe("V398 financial account notifications and invoice intent",()=>{
  it.each(["POST /api/ecpay/payment-info","POST /api/newebpay/notify"])("%s information cannot mark paid or reset paid",async path=>{await prepare(path,{paymentMethod:"atm"}); await invoke(path,{info:true}); expect(memory.rows.payments[0]).toMatchObject({status:"pending",vAccount:"MOCK-ACCOUNT"}); await invoke(path.replace("payment-info","return")); expect(memory.rows.payments[0].status).toBe("paid"); const before=structuredClone(memory.rows); await invoke(path,{info:true}); expect(memory.rows).toEqual(before); noUnsafeWrites();});
  it("ECPay unsigned information rejected before metadata write",async()=>{await prepare("POST /api/ecpay/payment-info",{paymentMethod:"atm"}); const before=structuredClone(memory.rows); await invoke("POST /api/ecpay/payment-info",{info:true,valid:false}); expect(memory.rows).toEqual(before); noUnsafeWrites();});
  it.each(["POST /api/ecpay/payment-info","POST /api/newebpay/notify"])("%s pending packing account info refused",async path=>{await prepare(path,{paymentMethod:"atm"}); delete snapshot.packingVerification; const before=structuredClone(memory.rows); await invoke(path,{info:true}); expect(memory.rows).toEqual(before); noUnsafeWrites();});
  it("invoice has committed canonical reservation before mocked provider and rejects repeat dispatch",async()=>{const r=await paid(); mocks.db.getSettingByKey.mockImplementation((key:string)=>{if(["auto_invoice_enabled","auto_invoice_on_shipment"].includes(key))return Promise.resolve({value:true});if(key==="invoice_default_carrier_type"||key==="invoice_default_tax_type")return Promise.resolve({value:"1"});throw new Error("UNMOCKED_SETTING");}); mocks.db.getUserById.mockResolvedValue({id:10,name:"TEST",email:"qa@example.invalid"}); mocks.invoice.mockImplementation((payload:Record<string,unknown>)=>{expect(memory.active).toBe(false); expect(memory.rows.invoices).toHaveLength(1);expect(record(memory.rows.shipment_status_events.find(e=>e.action==="SEA_FINANCIAL_INTENT" && record(e.metadata).kind==="invoice")?.metadata).state).toBe("DISPATCHING");expect(payload.items).toEqual([{description:"海快理貨費",quantity:1,unitPrice:516,amount:516}]);return Promise.resolve({code:0,invoice_number:"MOCK-INVOICE",invoice_time:1794873600});});await issueSeaCallbackInvoice(ref(r));expect(memory.rows.invoices[0]).toMatchObject({status:"issued",totalAmount:"516.00"});await expect(issueSeaCallbackInvoice(ref(r))).rejects.toThrow();expect(mocks.invoice).toHaveBeenCalledTimes(1);expect(mocks.auto).not.toHaveBeenCalled();});
});

describe("Callback legacy delegation and additional integrity",()=>{
  it.each(paths.flatMap(path=>["wallet_topup","furniture","unmarked"].map(mode=>({path,mode}))))("$path $mode delegates unchanged",async({path,mode})=>{
    await prepare(path);
    if(mode==="unmarked")readyRow().breakdownJson={historical:true,total:99};else memory.rows.payments[0].relatedType=mode;
    memory.rows.payments[0].amount="516";
    memory.rows.payments[0].status="paid";memory.rows.shipments[0].status="DELIVERED";
    const before=structuredClone(memory.rows);await invoke(path);expect(memory.rows).toEqual(before);noUnsafeWrites();
  });
  it.each(["POST /api/newebpay/notify","POST /api/newebpay/return"])("%s signed failure cannot be turned into success by outer Status",async path=>{
    await prepare(path);const key=String(memory.rows.payments[0].merchantTradeNo);const before=structuredClone(memory.rows);
    mocks.parse.mockResolvedValue({isValid:true,status:"SUCCESS",merchantOrderNo:key,tradeNo:"MOCK",amt:516,paymentType:"CREDIT",payTime:"",raw:{Status:"FAIL",Result:{Amt:516}}});
    const fn=mocks.routes.get(path);if(!fn)throw new Error("MISSING_ROUTE");await fn({body:{},headers:{}},{send:()=>{},redirect:()=>{}});expect(memory.rows).toEqual(before);noUnsafeWrites();
  });
  it.each(["POST /api/sinopac/notify","GET /api/sinopac/return"])("%s intent changes during query refuse",async path=>{await prepare(path);await invoke(path,{beforeQuery:()=>{record(memory.rows.shipment_status_events[0].metadata).snapshotHash="0".repeat(64);}});expect(memory.rows.payments[0].status).toBe("pending");noUnsafeWrites();});
  it.each(["POST /api/ecpay/payment-info","POST /api/newebpay/notify"])("%s conflicting persisted account rejected",async path=>{await prepare(path,{paymentMethod:"atm"});memory.rows.payments[0].vAccount="ORIGINAL";const before=structuredClone(memory.rows);await invoke(path,{info:true});expect(memory.rows).toEqual(before);noUnsafeWrites();});
  it("concurrent paid callbacks commit one mutation and replay safely",async()=>{await prepare("POST /api/ecpay/return");await Promise.all([invoke("POST /api/ecpay/return"),invoke("POST /api/ecpay/return")]);expect(memory.rows.payments[0].status).toBe("paid");expect(readyRow().revision).toBe(3);expect(memory.calls.filter(c=>c==="write:payments")).toHaveLength(2);noUnsafeWrites();});
  it("invoice ambiguous provider result persists UNKNOWN and cannot redispatch",async()=>{
    const r=await paid();mocks.db.getSettingByKey.mockImplementation((key:string)=>{if(["auto_invoice_enabled","auto_invoice_on_shipment"].includes(key))return Promise.resolve({value:true});if(["invoice_default_carrier_type","invoice_default_tax_type"].includes(key))return Promise.resolve({value:"1"});throw new Error("UNMOCKED_SETTING");});mocks.db.getUserById.mockResolvedValue({id:10,name:"TEST"});mocks.invoice.mockImplementation(()=>{expect(memory.active).toBe(false);throw new Error("MOCK_AMBIGUOUS_PROVIDER");});await expect(issueSeaCallbackInvoice(ref(r))).rejects.toThrow("MOCK_AMBIGUOUS_PROVIDER");const intent=memory.rows.shipment_status_events.find(e=>e.action==="SEA_FINANCIAL_INTENT"&&record(e.metadata).kind==="invoice");expect(record(intent?.metadata).state).toBe("UNKNOWN");await expect(issueSeaCallbackInvoice(ref(r))).rejects.toThrow();expect(mocks.invoice).toHaveBeenCalledTimes(1);expect(memory.rows.invoices).toHaveLength(1);
  });
});

describe("Integrated callback invoice evidence contract",()=>{
 it.each([
  {code:0,invoice_number:"TEST123456"},
  {code:"0",invoice_number:"TEST123456",invoice_time:1794873600},
  {code:0,invoice_number:"TEST123456",invoice_time:"1794873600"},
  {code:0,invoice_number:"TEST123456",invoice_time:0},
  {code:0,invoice_number:"TEST123456",invoice_time:Infinity},
  {code:0,invoice_number:" ",invoice_time:1794873600},
 ])("malformed callback invoice result %# persists UNKNOWN not issued",async response=>{
  const r=await paid();mocks.db.getSettingByKey.mockImplementation((key:string)=>{if(["auto_invoice_enabled","auto_invoice_on_shipment"].includes(key))return Promise.resolve({value:true});if(key==="invoice_default_carrier_type")return Promise.resolve({value:"1"});throw new Error("UNMOCKED_SETTING");});mocks.db.getUserById.mockResolvedValue({id:10,name:"TEST"});mocks.invoice.mockResolvedValue(response);await issueSeaCallbackInvoice(ref(r));expect(memory.rows.invoices[0].status).toBe("error");expect(record(memory.rows.shipment_status_events.find(e=>e.action==="SEA_FINANCIAL_INTENT"&&record(e.metadata).kind==="invoice")?.metadata).state).toBe("UNKNOWN");await expect(issueSeaCallbackInvoice(ref(r))).rejects.toThrow();expect(mocks.invoice).toHaveBeenCalledTimes(1);
 });
});

describe("cash funding callback adapter regression contract", () => {
  it("unknown table and unsupported SQL still throw rather than return empty", async () => {
    const unknown = pgTable("unknown_unsupported_callback_table", { id: integer("id") });
    expect(() => memory.select().from(unknown)).toThrow("UNSUPPORTED_TABLE:unknown_unsupported_callback_table");
    await expect(Promise.resolve(memory.select().from(cashWalletOperations).where(sql`${cashWalletOperations.shipmentId} > ${0}`))).rejects.toThrow("UNSUPPORTED_SQL");
    memory.rows.cash_wallet_operations = [{ shipmentId: 1, kind: "SHIPMENT_APPLY" }];
    await expect(Promise.resolve(memory.select().from(cashWalletOperations).where(sql`${cashWalletOperations.shipmentId} > ${0}`))).rejects.toThrow("UNSUPPORTED_SQL");
    await expect(memory.transaction(async () => memory.execute(sql`SELECT unsupported_callback_adapter_query()`))).rejects.toThrow("UNSUPPORTED_EXECUTE_SQL");
    assertNoEffects();
  });
  it("actual reader returns exact NONE only after reading the empty new table", async () => {
    const before = structuredClone(memory.rows);
    expect(await readShipmentCashFundingTx(memory as unknown as ShipmentTx, readyRow(), [])).toEqual({ kind: "NONE", feeCents: "51600", transferCents: "51600" });
    expect(memory.calls).toEqual(["read:cash_wallet_operations", "read:shipment_status_events"]);
    expect(memory.rows).toEqual(before);
    assertNoEffects();
  });
  it.each([false, true])("valid cash operation is visible to actual reader (full=%s)", async full => {
    const fixture = seedSeaFinancialCashFixture(memory.rows, full);
    memory.rows.cash_wallet_operations.push({ ...structuredClone(memory.rows.cash_wallet_operations[0]), id: "22222222-2222-4222-8222-222222222222", shipmentId: 2 });
    memory.rows.cash_wallet_operations.push({ ...structuredClone(memory.rows.cash_wallet_operations[0]), id: "33333333-3333-4333-8333-333333333333", kind: "OVERPAYMENT_CREDIT" });
    const before = structuredClone(memory.rows);
    const funding = await readShipmentCashFundingTx(memory as unknown as ShipmentTx, readyRow(), [fixture.payment]);
    expect(funding).toMatchObject({ kind: full ? "CASH_FULL" : "MIXED", operationId: fixture.operationId, requestHash: fixture.requestHash, feeCents: fixture.feeCents, cashCents: fixture.cashCents, transferCents: fixture.transferCents });
    expect(memory.calls).toContain("read:cash_wallet_operations");
    expect(memory.rows).toEqual(before);
    assertNoEffects();
  });
  it("actual reader rejects unavailable cash table/read and invalid evidence without NONE fallback", async () => {
    delete memory.rows.cash_wallet_operations;
    await expect(readShipmentCashFundingTx(memory as unknown as ShipmentTx, readyRow(), [])).rejects.toThrow("UNSUPPORTED_TABLE:cash_wallet_operations");
    memory.rows.cash_wallet_operations = [];
    memory.afterRead = async table => { if (table === "cash_wallet_operations") throw new Error("CASH_CALLBACK_READ_FAILED"); };
    await expect(readShipmentCashFundingTx(memory as unknown as ShipmentTx, readyRow(), [])).rejects.toThrow("CASH_CALLBACK_READ_FAILED");
    memory.afterRead = undefined;
    const fixture = seedSeaFinancialCashFixture(memory.rows, true);
    record(memory.rows.cash_wallet_operations[0].evidence).requestHash = "c".repeat(64);
    await expect(readShipmentCashFundingTx(memory as unknown as ShipmentTx, readyRow(), [fixture.payment])).rejects.toThrow("CASH_FUNDING_EVIDENCE_INVALID");
    assertNoEffects();
  });
  it("cash operation update matches snake_case and rolls back real invalid evidence", async () => {
    const fixture = seedSeaFinancialCashFixture(memory.rows, false), before = structuredClone(memory.rows);
    await expect(memory.transaction(async () => {
      const rows = await memory.update(cashWalletOperations).set({ balanceAfterCents: BigInt(0) }).where(eq(cashWalletOperations.shipmentId, 1)).returning();
      expect(rows).toHaveLength(1);
      expect(rows[0].balanceAfterCents).toBe(BigInt(0));
      await expect(readShipmentCashFundingTx(memory as unknown as ShipmentTx, readyRow(), [fixture.payment])).rejects.toThrow("CASH_FUNDING_EVIDENCE_INVALID");
      throw new Error("ROLLBACK_CASH_CALLBACK_FIXTURE");
    })).rejects.toThrow("ROLLBACK_CASH_CALLBACK_FIXTURE");
    expect(memory.rows).toEqual(before);
    expect(memory.calls).toContain("write:cash_wallet_operations");
    expect(mocks.pool).not.toHaveBeenCalled();
  });
});
