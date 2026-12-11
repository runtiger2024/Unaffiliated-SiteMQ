import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { ShipmentTx } from "./shipmentCompletion";
import { executeSeaFinancialMemoryQuery } from "./seaFinancialMemoryExecute.test-adapter";
import type { Shipment } from "../../drizzle/schema";
const mocks = vi.hoisted(() => {
  const fail = (..._args: unknown[]): never => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  return { capture: vi.fn(), anchor: vi.fn(), fail, db: { withTransaction: vi.fn(fail), getDb: vi.fn(fail), getUserPermissions: vi.fn(fail), getSettingByKey: vi.fn(fail), atomicDeductBalance: vi.fn(fail) }, pool: vi.fn(fail), provider: vi.fn(fail) };
});
// The original caller now invokes the referral orchestrator, not its B-only
// child. This callback spy tests the real caller's same-TX junction; it does
// not claim a B qualification, grant permissions, or replace funding reads.
vi.mock("./ordinaryReferralRewardBusinessBridge", async () => ({ ...await vi.importActual("./ordinaryReferralRewardBusinessBridge"), captureShipmentReferralRewardPayment: mocks.capture }));
vi.mock("./agentRewardBusinessBridge", async () => ({ ...await vi.importActual("./agentRewardBusinessBridge"), captureShipmentPrivatePurchaseAnchor: mocks.anchor }));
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
  execute(query: SQL) { return executeSeaFinancialMemoryQuery(this, query); }
  constructor() { this.rows.cash_wallet_operations = []; }
  table(t: Table) { const name = getTableName(t); if (!Object.hasOwn(this.rows, name)) throw new Error(`UNSUPPORTED_TABLE:${name}`); return name; }
  matches(row: Row, condition?: SQL): boolean {
    if (!condition) return true;
    const query = dialect.sqlToQuery(condition);
    const expression = query.sql.startsWith("(") && query.sql.endsWith(")") ? query.sql.slice(1, -1) : query.sql;
    return expression.split(/\s+and\s+/i).every(raw => {
      const clause = raw.trim();
      const eq = /^"[^"]+"\."([^"]+)" = \$(\d+)$/.exec(clause);
      if (eq) return normalize(row[eq[1] === "settingKey" ? "key" : eq[1]]) === normalize(query.params[Number(eq[2]) - 1]);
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
  mocks.capture.mockReset().mockImplementation(async (...args: Parameters<typeof import("./ordinaryReferralRewardBusinessBridge").captureShipmentReferralRewardPayment>) => {
    const original = await vi.importActual<typeof import("./ordinaryReferralRewardBusinessBridge")>("./ordinaryReferralRewardBusinessBridge");
    const result = await original.captureShipmentReferralRewardPayment(...args);
    expect(result).toMatchObject({ state: "DECIDED", decision: { branch: "NONE", ownerId: null, points: 0, rewardId: null, sourceId: null } });
    return result;
  }); mocks.anchor.mockReset().mockResolvedValue({ state: "OFF" }); mocks.pool.mockClear(); mocks.provider.mockReset().mockImplementation(mocks.fail); memory = new Memory();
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

describe('01 sea original approval -> sameTX rewards junction (synthetic adapter, NOT PG)',()=>{
  it('verified provider null actor legal receipt calls bridge in original TX',async()=>{const r=value(await reserve());await approveSeaExpressPayment(ref(r),provider,{kind:'verified_provider',providerTradeNo:'MOCK-TRADE',amount:516});expect(mocks.capture).toHaveBeenCalledTimes(1);const [tx,row,input]=mocks.capture.mock.calls[0];expect(tx).toBe(memory);expect(row).toMatchObject({status:'PENDING'});expect(input).toMatchObject({actorId:null,originalReceipt:'CONFIRMED',paymentId:r.payment.id});const proof=memory.rows.payment_proof_events.find(p=>p.eventType==='APPROVED')!;expect(proof.actorUserId).toBeNull();expect(proof.createdAt).toEqual(memory.rows.payments[0].paymentDate);expect(input.occurredAt).toEqual(proof.createdAt);expect(proof.operationKey).toBe(`service:provider_paid:${r.payment.id}`);});
  it('STAFF original approveSeaExpressShipment reaches bridge with reliable proof/payment time',async()=>{const r=value(await reserve({paymentMethod:'transfer',gateway:'transfer'}));const {approveSeaExpressShipment}=await import('./seaExpressShipmentFinancial');await approveSeaExpressShipment(1,staff,2,{operationKey:'synthetic_staff_original_approval',expectedProofEventId:null});expect(mocks.capture).toHaveBeenCalledTimes(1);expect(mocks.capture.mock.calls[0][2]).toMatchObject({actorId:90,paymentId:r.payment.id,originalReceipt:'CONFIRMED'});expect(memory.rows.bank_transfers[0].reviewedAt).toEqual(memory.rows.payments[0].paymentDate);});
  it.each(['provider','staff'])('%s bridge rejection rolls back paid/proof/status/intent/transfer',async kind=>{const r=value(await reserve(kind==='staff'?{paymentMethod:'transfer',gateway:'transfer'}:{}));const before=structuredClone(memory.rows);mocks.capture.mockImplementation(async()=>{throw Error('LATE_REWARD_FAILURE');});await expect(approveSeaExpressPayment(ref(r),kind==='staff'?staff:provider,kind==='staff'?{kind:'manual_review',reason:'合成核款',transferId:r.transfer!.id,operationKey:'synthetic_staff_original_approval',expectedRevision:2,expectedProofEventId:null}:{kind:'verified_provider',providerTradeNo:'MOCK-TRADE',amount:516})).rejects.toThrow('LATE_REWARD_FAILURE');expect(memory.rows).toEqual(before);});
  it('provider numeric/string amount replay calls bridge once',async()=>{const r=await paid();const replay=value(await approveSeaExpressPayment(ref(r),provider,{kind:'verified_provider',providerTradeNo:'MOCK-TRADE',amount:'516.00'}));expect(replay.replayed).toBe(true);expect(mocks.capture).toHaveBeenCalledTimes(1);});
  it('paid replay missing original system receipt rejects without backfill',async()=>{const r=await paid();memory.rows.payment_proof_events=[];await expect(approveSeaExpressPayment(ref(r),provider,{kind:'verified_provider',providerTradeNo:'MOCK-TRADE',amount:516})).rejects.toThrow('PROVIDER_APPROVAL_RECEIPT_REQUIRED');expect(mocks.capture).toHaveBeenCalledTimes(1);});
  it.each(['actor','hash','time'])('system receipt %s tamper rejects no new reward',async kind=>{const r=await paid();const proof=memory.rows.payment_proof_events[0];if(kind==='actor')proof.actorUserId=90;if(kind==='hash')proof.requestHash='0'.repeat(64);if(kind==='time')proof.createdAt=new Date(0);await expect(approveSeaExpressPayment(ref(r),provider,{kind:'verified_provider',providerTradeNo:'MOCK-TRADE',amount:516})).rejects.toThrow();expect(mocks.capture).toHaveBeenCalledTimes(1);});
  it('MEMBER cannot manufacture a verified provider identity',async()=>{const r=value(await reserve());await expect(approveSeaExpressPayment(ref(r),member,{kind:'verified_provider',providerTradeNo:'MOCK-TRADE',amount:516})).rejects.toMatchObject({code:'FORBIDDEN'});expect(mocks.capture).not.toHaveBeenCalled();});
  it('original shipping restriction persists',async()=>{const r=value(await reserve());memory.rows.shipments[0].status='SHIPPED';await expect(approveSeaExpressPayment(ref(r),provider,{kind:'verified_provider',providerTradeNo:'MOCK-TRADE',amount:516})).rejects.toThrow('APPROVAL_CONFLICT');expect(mocks.capture).not.toHaveBeenCalled();});
  it('OFF non-V398 delegates without bridge',async()=>{readyRow().breakdownJson={};expect(await withSeaExpressFinancialTransaction(target,member,mocks.fail)).toEqual({handled:false});expect(mocks.capture).not.toHaveBeenCalled();});
  it('lock order shipment/payment/invoice/transfer preserved',async()=>{await reserve({paymentMethod:'transfer',gateway:'transfer'});memory.calls=[];await withSeaExpressFinancialTransaction(target,staff,async()=>{});expect(memory.calls.filter(c=>c.startsWith('lock:')).slice(0,4)).toEqual(['lock:shipments:update','lock:payments:update','lock:invoices:update','lock:bank_transfers:update']);});
});
