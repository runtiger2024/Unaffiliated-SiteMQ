import { rbfAdvisoryLock, rbfRemoteSelection, rbfProofConditions } from "./RBF-recovery-helper";
// V398 payment caller regression: bounded SQL adapter reused from independent QA; root isolation is unchanged.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { TrpcContext } from "/home/ubuntu/piggy-code-review/server/_core/context";
import type { ShipmentTx } from "/home/ubuntu/piggy-code-review/server/services/shipmentCompletion";
import { DEFAULT_RATE_CONFIG } from "/home/ubuntu/piggy-code-review/server/services/pricing";
import type { FinalShipmentPackedUnit } from "/home/ubuntu/piggy-code-review/server/services/seaExpressSettlement";

const mocks = vi.hoisted(() => {
  const fail = (..._args: unknown[]): never => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  const names = ["getPaymentById", "getPaymentByMerchantTradeNo", "updatePayment", "createBankTransfer", "getBankTransferById", "updateBankTransfer", "createInvoice", "getInvoiceById", "updateInvoice", "listAllTransactions", "getTransactionById", "updateTransaction", "getWalletById", "listInvoices", "createInvoiceAllowance", "listInvoiceAllowances", "getInvoiceStats", "listPayments", "listBankTransfers", "listReferralRewards", "updateReferralReward", "listAllReferralRewards", "getReferralNetwork", "getUserReferrerInfo", "getReferredByUser", "getDb", "withTransaction", "getPackagesByIds", "getUserById", "getOrCreateWallet", "atomicDeductBalance", "atomicDeductPoints", "createTransaction", "getSettingByKey", "getMemberLevelByCode", "createNotification", "createPayment", "getAdminUsersWithLine", "createShipment", "getShipmentById", "getShipmentsByIds", "getUsersByIds", "listShipmentsByUser", "listAllShipments", "exportAllShipments", "deleteShipment", "updateShipment", "getShipmentPackages", "updatePackage", "listRecipientsByUser", "atomicAddBalance", "atomicAddPoints", "getPaymentByShipmentId", "listServiceItems", "reserveNextShipmentNumber", "createShipmentBoxes", "listShipmentBoxes", "listShipmentBoxesByShipmentIds", "listShipmentStatusEvents", "getUserPermissions", "createActivityLog", "createReferralReward", "getReferralShipmentRewardPointsTotal", "upsertSetting", "createQuote", "getQuoteById"];
  return { fail, db: Object.fromEntries(names.map(name => [name, vi.fn(fail)])), flags: vi.fn(fail), pool: vi.fn(fail), provider: vi.fn(fail), issue: vi.fn(fail), gateway: vi.fn(fail), auto: vi.fn(fail), query: vi.fn(fail) };
});
vi.mock("/home/ubuntu/piggy-code-review/server/db", () => mocks.db);
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => mocks.db);
vi.mock("/home/ubuntu/piggy-code-review/server/db/shipments", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/db/shipments.ts", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("pg", () => ({ Pool: mocks.pool, default: { Pool: mocks.pool } }));
vi.mock("drizzle-orm/node-postgres", () => ({ drizzle: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/env", () => ({ ENV: {} }));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/env.ts", () => ({ ENV: {} }));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/sdk", () => ({ sdk: {} }));
vi.mock("/home/ubuntu/piggy-code-review/server/linePush", () => ({ sendLinePush: mocks.provider, writePushLog: mocks.provider, getSiteUrl: mocks.provider }));
vi.mock("/home/ubuntu/piggy-code-review/server/linePush.ts", () => ({ sendLinePush: mocks.provider, writePushLog: mocks.provider, getSiteUrl: mocks.provider }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/ecpay", () => ({ createPaymentOrder: mocks.gateway, verifyCallback: mocks.fail, creditCardRefund: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/ecpay.ts", () => ({ createPaymentOrder: mocks.gateway, verifyCallback: mocks.fail, creditCardRefund: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/newebpay", () => ({ createNewebpayOrder: mocks.gateway, createNewebpayFormHtml: mocks.gateway }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/newebpay.ts", () => ({ createNewebpayOrder: mocks.gateway, createNewebpayFormHtml: mocks.gateway }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/sinopac", () => ({ createSinopacOrder: mocks.gateway, querySinopacPayment: mocks.query, getSinopacConfig: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/sinopac.ts", () => ({ createSinopacOrder: mocks.gateway, querySinopacPayment: mocks.query, getSinopacConfig: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/autoInvoice", () => ({ autoIssueShipmentInvoice: mocks.auto, autoIssueTopupInvoice: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/autoInvoice.ts", () => ({ autoIssueShipmentInvoice: mocks.auto, autoIssueTopupInvoice: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/clientFeatureFlags", () => ({ getClientPaymentFeatureFlags: mocks.flags }));
import { shipmentsRouter } from "/home/ubuntu/piggy-code-review/server/routers/shipments";
import { shipmentsRouter as adminShipmentsRouter } from "/home/ubuntu/piggy-code-review/server/routers/admin/shipments";
import { router } from "/home/ubuntu/piggy-code-review/server/_core/trpc";

const dialect = new PgDialect();
type Row = Record<string, unknown>;
type Table = Parameters<typeof getTableName>[0];
const at = new Date("2026-11-17T00:00:00Z");
function asRecord(value: unknown): Row {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("MOCK_RECORD_REQUIRED");
  return value as Row;
}
function normalize(value: unknown): unknown { return typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : value; }
/** Bounded SQL fake for these actual helpers only, rollback-copy and serialized row locks.
 * A fluent adapter is cast only at the mock boundary; unsupported SQL/tables fail closed. */
class MemoryTx {
  rows: Record<string, Row[]> = { packages: [], shipments: [], warehouses: [{ id: 1, code: "TEST", name: "測試倉", recipient: "TEST", phone: "TEST", postalCode: "", address: "測試", isActive: true }], shipment_boxes: [], shipment_status_events: [], payments: [], invoices: [], activity_logs: [], payment_proof_events: [], system_settings: [], bank_transfers: [], notifications: [], users: [{id:10,lineUserId:null}] };
  calls: string[] = [];
  active = false;
  failAt: string | null = null;
  casFail = false;
  beforeCallback?: () => void;
  commits = 0; rollbacks = 0;
  private tail = Promise.resolve();
  afterRead?: (table:string) => Promise<void>;
  table(table: Table) { const name = getTableName(table); if (!Object.hasOwn(this.rows, name)) throw new Error(`UNSUPPORTED_TABLE:${name}`); return name; }
  matches(row: Row, condition?: SQL): boolean {
    if (!condition) return true;
    const query = dialect.sqlToQuery(condition);
    const expression = query.sql.startsWith("(") && query.sql.endsWith(")") ? query.sql.slice(1, -1) : query.sql;
    const clauses = expression.split(/\s+and\s+/i);
    return clauses.every(raw => {
      const clause = raw.trim();
      const equal = /^"[^"]+"\."([^"]+)" = \$(\d+)$/.exec(clause);
      if (equal) return normalize(row[equal[1]]) === normalize(query.params[Number(equal[2]) - 1]);
      const isNull = /^"[^"]+"\."([^"]+)" is null$/i.exec(clause);
      if (isNull) return row[isNull[1]] === null;
      const includes = /^"[^"]+"\."([^"]+)" in \(([^)]+)\)$/i.exec(clause);
      if (includes) return includes[2].split(",").some(part => { const parameter = /^\s*\$(\d+)\s*$/.exec(part); if (!parameter) throw new Error("UNSUPPORTED_IN_SQL"); return normalize(row[includes[1] === "settingKey" ? "key" : includes[1]]) === normalize(query.params[Number(parameter[1]) - 1]); });
      throw new Error(`UNSUPPORTED_SQL:${clause}`);
    });
  }
  execute(statement: SQL) { return Promise.resolve(rbfAdvisoryLock(dialect.sqlToQuery(statement), this.active, this.calls)); }
  select(projection?: Row) {
    let name = "", condition: SQL | undefined, limit: number | undefined;
    const chain = {
      from: (table: Table) => { name = this.table(table); return chain; },
      where: (sql: SQL) => { condition = sql; return chain; },
      orderBy: (..._args: unknown[]) => chain,
      limit: (n: number) => { limit = n; return chain; },
      for: (mode: string) => { if (!this.active || !["share", "update"].includes(mode)) throw new Error("MOCK_LOCK_OUTSIDE_TRANSACTION"); this.calls.push(`lock:${name}:${mode}`); return chain; },
      then: (resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(async () => {
        this.calls.push(`read:${name}`);
        const rows = structuredClone(this.rows[name].filter(row => this.matches(row, condition)).slice(0, limit));
        await this.afterRead?.(name);
        return structuredClone(projection ? rows.map(row => Object.fromEntries(Object.keys(projection).map(key => [key, row[key]]))) : rows);
      }).then(resolve, reject),
    };
    return chain;
  }
  mutation(name: string, apply: () => Row[]) {
    let result: Row[] | undefined;
    const run = () => {
      if (!this.active) throw new Error("MOCK_WRITE_OUTSIDE_TRANSACTION");
      if (result) return structuredClone(result);
      if (this.failAt === name) throw new Error(`MOCK_WRITE_FAILED:${name}`);
      this.calls.push(`write:${name}`); result = apply(); return structuredClone(result);
    };
    return { returning: (_projection?: Row) => Promise.resolve().then(run), then: (resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject) };
  }
  insert(table: Table) {
    const name = this.table(table);
    return { values: (values: Row | Row[]) => this.mutation(name, () => {
      let id = Math.max(0, ...this.rows[name].map(row => Number(row.id))) + 1;
      const created = (Array.isArray(values) ? values : [values]).map(row => ({ id: id++, revision: 1, createdAt: at, updatedAt: at, deliveredAt: null, completedAt: null, invoiceNumber: null, invoiceDate: null, invoiceStatus: null, paymentProofUploadedAt: null, transactionId: null, ...structuredClone(row) }));
      this.rows[name].push(...created); return created;
    }) };
  }
  update(table: Table) {
    const name = this.table(table);
    return { set: (data: Row) => ({ where: (condition: SQL) => this.mutation(name, () => {
      if (name === "shipments" && this.casFail) return [];
      const rows = this.rows[name].filter(row => this.matches(row, condition));
      for (const row of rows) Object.assign(row, structuredClone(data));
      return rows;
    }) }) };
  }
  async transaction<T>(fn: (tx: ShipmentTx) => Promise<T>): Promise<T> {
    let release = () => {};
    const prior = this.tail; this.tail = new Promise<void>(resolve => { release = resolve; }); await prior;
    this.beforeCallback?.(); const before = structuredClone(this.rows); this.active = true;
    try { const result = await fn(this as unknown as ShipmentTx); this.commits++; return result; }
    catch (error) { this.rows = before; this.rollbacks++; throw error; }
    finally { this.active = false; release(); }
  }
}
let memory: MemoryTx;
let settings: Record<string, unknown>;
const root = router({ shipments: shipmentsRouter, payment: paymentRouter, admin: router({ shipments: adminShipmentsRouter }) });
function caller(admin = false, memberId = 10) {
  const ctx = { user: { id: admin ? 90 : memberId, role: admin ? "admin" : "user", email: "qa@example.invalid" } as TrpcContext["user"], req: { headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] } satisfies TrpcContext;
  return root.createCaller(ctx);
}
const input = { recipientName: "TEST", phone: "TEST", shippingAddress: "臺北市中正區忠孝西路一段1號", idNumber: "TEST", packageIds: [1, 2], warehouseId: 1, paymentMethod: "TRANSFER" as const, disclaimerAgreed: true, remoteSelection: rbfRemoteSelection(0) };
function unit(weight = 8, references = [{ packageId: 1, sourceBoxNumber: 1 }, { packageId: 2, sourceBoxNumber: 1 }], extra: Partial<FinalShipmentPackedUnit> = {}): FinalShipmentPackedUnit {
  return { id: "A", packingUnit: "final_packed_unit", measurementStatus: "measured", length: 30, width: 30, height: 30, weight, sources: references, ...extra };
}
async function draft() { return caller().shipments.create(input); }
async function confirm(packedUnits = [unit()], expectedRevision = 1) {
  return caller(true).admin.shipments.confirmSeaExpressPacking({ shipmentId: 1, expectedRevision, warehouseId: 1, packedUnits, note: "倉庫實測終箱" });
}
function sourceWeights(value: number) { for (const pkg of memory.rows.packages) asRecord((pkg.arrivedBoxesJson as unknown[])[0]).weight = value; }
beforeEach(() => {
  for (const mock of Object.values(mocks.db)) mock.mockReset().mockImplementation(mocks.fail);
  for (const f of [mocks.provider,mocks.pool,mocks.issue,mocks.gateway,mocks.auto,mocks.query]) f.mockReset().mockImplementation(mocks.fail); memory = new MemoryTx();
  mocks.flags.mockReset().mockResolvedValue({ walletEnabled: true, ecpayEnabled: true, newebpayEnabled: true, sinopacEnabled: true });
  memory.rows.packages = [1, 2].map(id => ({ id, userId: 10, warehouseId: 1, shipmentId: null, status: "RECEIVED", trackingNumber: `TEST_${id}`, productName: "TEST", quantity: 1, modelNumber: null, spec: null, sourceOrderId: null, sourceOrderItemId: null, productUrl: "https://example.invalid/product", productImages: [], billingCategory: "express", arrivedBoxesJson: [{ boxNumber: 1, type: "express", weight: 4, length: 200, width: 200, height: 200 }] }));
  settings = { ...DEFAULT_RATE_CONFIG, categories: { ...DEFAULT_RATE_CONFIG.categories, express: { name: "明確海快", description: "", pricingMode: "sea_express", weightRate: 52, volumeRate: 52 } }, seaExpress: { ...DEFAULT_RATE_CONFIG.seaExpress, ratePerKg: 55, minimumCharge: 0 } };
  mocks.db.getDb.mockImplementation(() => Promise.resolve(memory));
  mocks.db.withTransaction.mockImplementation((...args: unknown[]) => memory.transaction(args[0] as (tx: ShipmentTx) => Promise<unknown>));
  mocks.db.getPackagesByIds.mockImplementation((...args: unknown[]) => Promise.resolve(structuredClone(memory.rows.packages.filter(pkg => (args[0] as number[]).includes(Number(pkg.id))))));
  mocks.db.getShipmentById.mockImplementation((...args: unknown[]) => Promise.resolve(structuredClone(memory.rows.shipments.find(row => row.id === args[0]) ?? null)));
  mocks.db.getShipmentsByIds.mockImplementation((...args: unknown[]) => Promise.resolve(structuredClone(memory.rows.shipments.filter(row => (args[0] as number[]).includes(Number(row.id))))));
  mocks.db.getUserById.mockResolvedValue({ id: 10, level: "NORMAL" });
  mocks.db.getMemberLevelByCode.mockResolvedValue(null);
  mocks.db.getOrCreateWallet.mockResolvedValue({ id: 1, points: "500", balance: "5000" });
  mocks.db.getSettingByKey.mockImplementation((...args: unknown[]) => {
    if (args[0] === "rates_config") return Promise.resolve({ value: settings });
    if (args[0] === "reward_config") return Promise.resolve({ value: { points_to_cash_rate: 1, max_redeem_percent: 0.5 } });
    if (args[0] === "feature_config") return Promise.resolve(null);
    throw new Error(`UNMOCKED_SETTING:${String(args[0])}`);
  });
  mocks.db.createNotification.mockResolvedValue(1); mocks.db.getAdminUsersWithLine.mockResolvedValue([]); mocks.db.getUserPermissions.mockResolvedValue([]);
  mocks.db.reserveNextShipmentNumber.mockResolvedValue({ shipmentNo: "TEST_SHIPMENT", numberScheme: "TEST", businessDate: "2026-11-17", dailySequence: 11 });
  mocks.db.getPaymentByShipmentId.mockImplementation(() => Promise.resolve(memory.rows.payments[0] ?? null));
});
function assertNoProviderOrDebit() {
  expect(mocks.provider).not.toHaveBeenCalled(); expect(mocks.pool).not.toHaveBeenCalled();
  expect(mocks.db.atomicDeductBalance).not.toHaveBeenCalled(); expect(mocks.db.atomicDeductPoints).not.toHaveBeenCalled();
  expect(mocks.db.createPayment).not.toHaveBeenCalled();
}
vi.mock("/home/ubuntu/piggy-code-review/server/storage", () => ({ storagePut: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/mallInvoice", () => ({ issueMallInvoice: mocks.fail, retryMallInvoiceSameKey: mocks.fail, markMallInvoiceNotSent: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/mallInvoiceAdjustments", () => ({ isMallInvoiceKey: (key:string) => /^MALL(?:-|$)/i.test(key.trim()), mallOrderIdFromKey: mocks.fail, voidMallInvoice: mocks.fail, allowanceMallInvoice: mocks.fail, mallInvoiceFinanceState: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/amego", () => ({ issueInvoice: mocks.issue, isAmegoSuccess: (r:{code:number}) => r.code === 0, voidInvoice:mocks.fail,queryInvoice:mocks.fail,getInvoiceStatus:mocks.fail, issueAllowance:mocks.fail,voidAllowance:mocks.fail,queryBarcode:mocks.fail,testAmegoConnection:mocks.fail,getAmegoServerTime:mocks.fail,listAmegoInvoices:mocks.fail,isAmegoAllowanceSuccess:mocks.fail,getAllowanceNumber:mocks.fail }));
import { paymentRouter } from "/home/ubuntu/piggy-code-review/server/routers/payment";
import { updateShipmentLocked } from "/home/ubuntu/piggy-code-review/server/services/shipmentLifecycle";
import { assertSeaSettlementReady, calculateConfirmedSeaSettlement, createSeaSettlementContext } from "/home/ubuntu/piggy-code-review/server/services/seaExpressSettlement";
import { normalizeRateConfig } from "/home/ubuntu/piggy-code-review/server/services/pricing";
import { readPackingSnapshot } from "/home/ubuntu/piggy-code-review/shared/seaExpressPacking";
import { isSeaExpressCategory, type SeaPricingMode } from "/home/ubuntu/piggy-code-review/shared/seaExpress";
function setupGeneric() {
  mocks.db.createActivityLog.mockResolvedValue(1);
  mocks.db.getUserById.mockResolvedValue({id:10,lineUserId:null});
  mocks.db.createPayment.mockImplementation((...args:unknown[])=>{const r={id:memory.rows.payments.length+1,...structuredClone(asRecord(args[0]))};memory.rows.payments.push(r);return Promise.resolve(r.id);});
  mocks.db.createBankTransfer.mockImplementation((...args:unknown[])=>{const r={id:memory.rows.bank_transfers.length+1,...structuredClone(asRecord(args[0]))};memory.rows.bank_transfers.push(r);return Promise.resolve(r.id);});
  mocks.db.createInvoice.mockImplementation((...args:unknown[])=>{const r={id:memory.rows.invoices.length+1,...structuredClone(asRecord(args[0]))};memory.rows.invoices.push(r);return Promise.resolve(r.id);});
  mocks.db.getPaymentById.mockImplementation((...args:unknown[])=>Promise.resolve(structuredClone(memory.rows.payments.find(r=>r.id===args[0])??null)));
  mocks.db.getPaymentByMerchantTradeNo.mockImplementation(()=>Promise.resolve(structuredClone(memory.rows.payments[0]??null)));
  mocks.db.getBankTransferById.mockImplementation(()=>Promise.resolve(structuredClone(memory.rows.bank_transfers[0]??null)));
  mocks.db.getInvoiceById.mockImplementation(()=>Promise.resolve(structuredClone(memory.rows.invoices[0]??null)));
  mocks.db.updatePayment.mockImplementation((...args:unknown[])=>{const row=memory.rows.payments.find(r=>r.id===args[0]);if(!row)throw new Error("MOCK_PAYMENT_MISSING");Object.assign(row,asRecord(args[1]));return Promise.resolve();});
  mocks.db.updateBankTransfer.mockImplementation((...args:unknown[])=>{Object.assign(memory.rows.bank_transfers[0],asRecord(args[1]));return Promise.resolve();});
  mocks.db.updateInvoice.mockImplementation((...args:unknown[])=>{Object.assign(memory.rows.invoices[0],asRecord(args[1]));return Promise.resolve();});
  mocks.db.updateShipment.mockImplementation((...args:unknown[])=>memory.transaction(tx=>updateShipmentLocked(tx,Number(args[0]),asRecord(args[1]))));
  mocks.gateway.mockResolvedValue({payToken:"MOCK",payUrl:"https://example.invalid/mock"});mocks.issue.mockResolvedValue({code:0,invoice_number:"MOCK",invoice_time:1});mocks.auto.mockResolvedValue(undefined);
}
type Kind = "transfer" | "ecpay" | "newebpay" | "sinopac";
const kinds: Kind[] = ["transfer", "ecpay", "newebpay", "sinopac"];
async function pay(kind: Kind, memberId = 10, amount = 516, relatedType: "shipment" | "wallet_topup" | "furniture" = "shipment") {
 const common={relatedType,relatedId:1,amount},c=caller(false,memberId);
 if(kind==="transfer")return c.payment.createTransfer(common);
 if(kind==="ecpay")return c.payment.createEcpayOrder({...common,paymentMethod:"credit_card",itemName:"CLIENT-DESC",returnUrl:"https://example.invalid"});
 if(kind==="newebpay")return c.payment.createNewebpayOrder({...common,paymentType:"CREDIT",itemDesc:"CLIENT-DESC",origin:"https://example.invalid/"});
 return c.payment.createSinopacOrder({...common,payType:"C",itemDesc:"CLIENT-DESC",origin:"https://example.invalid/"});
}
function effects(){expect(mocks.gateway).not.toHaveBeenCalled();expect(mocks.query).not.toHaveBeenCalled();expect(mocks.db.createPayment).not.toHaveBeenCalled();expect(mocks.db.updatePayment).not.toHaveBeenCalled();expect(mocks.db.createBankTransfer).not.toHaveBeenCalled();expect(mocks.pool).not.toHaveBeenCalled();}
function intent(){const e=memory.rows.shipment_status_events.find(r=>r.action==="SEA_FINANCIAL_INTENT");if(!e)throw new Error("MOCK_INTENT_REQUIRED");return asRecord(e.metadata);}
function gatewaySuccess(){mocks.gateway.mockImplementation((options:unknown)=>{
 expect(memory.active).toBe(false);expect(intent().state).toBe("DISPATCHING");const p=asRecord(options);
 if("orderNo"in p)return Promise.resolve({orderNo:p.orderNo,payToken:"MOCK-QUERY-IDENTITY",payUrl:"https://example.invalid/mock"});
 if("merchantOrderNo"in p)return Promise.resolve({merchantOrderNo:p.merchantOrderNo,formHtml:"MOCK",gatewayUrl:"https://example.invalid/mock",params:{}});
 return Promise.resolve({formHtml:"MOCK",actionUrl:"https://example.invalid/mock",params:{}});
});}
async function trusted(){await draft();await confirm();setupGeneric();gatewaySuccess();}
async function sinopacReady(){await trusted();await pay("sinopac");mocks.query.mockImplementation(()=>{expect(memory.active).toBe(false);return Promise.resolve({orderNo:memory.rows.payments[0].merchantTradeNo,payFlag:"Y",payType:"C",amount:51600});});return String(memory.rows.payments[0].merchantTradeNo);}
function anonymousCaller(){return root.createCaller({user:null,req:{headers:{}}as TrpcContext["req"],res:{}as TrpcContext["res"]});}

describe("V398 payment true caller safety",()=>{
 it("env and unsupported DB/provider fail closed",()=>{expect(process.env.DATABASE_URL).toBeUndefined();expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined();expect(()=>mocks.db.atomicDeductBalance()).toThrow("FORBIDDEN");expect(()=>mocks.gateway()).toThrow("FORBIDDEN");expect(mocks.pool).not.toHaveBeenCalled();});
 it.each(kinds)("%s pending packing rejects before financial effects",async kind=>{await draft();setupGeneric();const before=structuredClone(memory.rows);await expect(pay(kind)).rejects.toMatchObject({code:"PRECONDITION_FAILED"});expect(memory.rows).toEqual(before);effects();});
 it.each(kinds)("%s foreign member rejects",async kind=>{await trusted();const before=structuredClone(memory.rows);await expect(pay(kind,99)).rejects.toMatchObject({code:"FORBIDDEN"});expect(memory.rows).toEqual(before);effects();});
 it.each(kinds)("%s forged1 versus trusted516 rejects",async kind=>{await trusted();const before=structuredClone(memory.rows);await expect(pay(kind,10,1)).rejects.toMatchObject({code:"BAD_REQUEST"});expect(memory.rows).toEqual(before);effects();});
 it.each(kinds)("%s adopts exact full warehouse pending preserving id/key",async kind=>{
  await trusted();const id=memory.rows.payments[0].id,key=memory.rows.payments[0].merchantTradeNo;const result=await pay(kind);
  expect(result.paymentId).toBe(id);expect(memory.rows.payments).toHaveLength(1);expect(memory.rows.payments[0]).toMatchObject({userId:10,relatedId:1,amount:"516",merchantTradeNo:key,status:"pending"});
  expect(mocks.db.createPayment).not.toHaveBeenCalled();expect(mocks.db.updatePayment).not.toHaveBeenCalled();
  if(kind==="transfer"){expect(memory.rows.bank_transfers).toHaveLength(1);expect(memory.rows.bank_transfers[0]).toMatchObject({paymentId:id,amount:"516.00",userId:10});expect(intent().state).toBe("RESERVED");expect(mocks.gateway).not.toHaveBeenCalled();}
  else{expect(intent().state).toBe("READY");expect(mocks.gateway).toHaveBeenCalledTimes(1);const p=asRecord(mocks.gateway.mock.calls[0][0]);expect(p.totalAmount??p.amt??p.amount).toBe(516);expect(p.merchantTradeNo??p.merchantOrderNo??p.orderNo).toBe(key);expect(p.itemName??p.itemDesc??p.prdtName).toBe("海快理貨費");if(kind!=="ecpay")expect(memory.rows.payments[0].frontendOrigin).toBe("https://example.invalid");}
 });
 it.each(["verification","undefined_total","client_verification","source_owner","source_weight","payment_owner","payment_amount","extra_payment","invoice"])("persisted %s rejects",async kind=>{
  await trusted();const s=asRecord(memory.rows.shipments[0].breakdownJson);
  if(kind==="verification")delete s.packingVerification;if(kind==="undefined_total")delete s.finalTotal;if(kind==="client_verification")asRecord(s.packingVerification).source="client";
  if(kind==="source_owner")memory.rows.packages[0].userId=99;if(kind==="source_weight")asRecord((memory.rows.packages[0].arrivedBoxesJson as unknown[])[0]).weight=5;
  if(kind==="payment_owner")memory.rows.payments[0].userId=99;if(kind==="payment_amount")memory.rows.payments[0].amount="1";
  if(kind==="extra_payment")memory.rows.payments.push({...memory.rows.payments[0],id:2,merchantTradeNo:"OTHER"});if(kind==="invoice")memory.rows.invoices.push({id:1,shipmentId:1,userId:10,orderId:"OTHER",totalAmount:"1"});
  const before=structuredClone(memory.rows);await expect(pay("ecpay")).rejects.toThrow();expect(memory.rows).toEqual(before);effects();
 });
 it.each(["bank_transfers","shipment_status_events"])("transfer %s failure rollback",async table=>{await trusted();memory.failAt=table;const before=structuredClone(memory.rows);await expect(pay("transfer")).rejects.toThrow("MOCK_WRITE_FAILED");expect(memory.rows).toEqual(before);effects();});
 it.each(["ecpay","newebpay","sinopac"]as const)("%s ambiguous provider UNKNOWN blocks new dispatch",async kind=>{await trusted();mocks.gateway.mockRejectedValue(new Error("MOCK_PROVIDER_ERROR"));await expect(pay(kind)).rejects.toMatchObject({code:"INTERNAL_SERVER_ERROR"});expect(intent().state).toBe("UNKNOWN");await expect(pay(kind)).rejects.toMatchObject({code:"CONFLICT"});expect(mocks.gateway).toHaveBeenCalledTimes(1);expect(memory.rows.payments).toHaveLength(1);});
 it.each(kinds)("%s duplicate cannot add or redispatch",async kind=>{await trusted();await pay(kind);await expect(pay(kind)).rejects.toMatchObject({code:"CONFLICT"});expect(memory.rows.payments).toHaveLength(1);expect(mocks.gateway).toHaveBeenCalledTimes(kind==="transfer"?0:1);});
 it("empty payments interleaving shares shipment mutex, no duplicate",async()=>{
  await draft();setupGeneric();let started=false,competing:Promise<unknown>|undefined;
  const priorLocks=memory.calls.filter(c=>c==="lock:shipments:update").length;
  memory.afterRead=async table=>{if(table==="payments"&&!started){started=true;competing=pay("transfer");void competing.catch(()=>{});}};
  // Never await a contender while holding the same parent mutex.
  // Confirmation's initial mutex + its locked lifecycle re-read + create mutex.
  await confirm();await competing;expect(memory.rows.payments).toHaveLength(1);expect(memory.rows.payments[0].amount).toBe("516");expect(memory.rows.bank_transfers).toHaveLength(1);expect(memory.calls.filter(c=>c==="lock:shipments:update")).toHaveLength(priorLocks+3);expect(mocks.db.createPayment).not.toHaveBeenCalled();
 });
 it("two simultaneous creates only reserve once",async()=>{await trusted();const r=await Promise.allSettled([pay("transfer"),pay("transfer")]);expect(r.filter(v=>v.status==="fulfilled")).toHaveLength(1);expect(memory.rows.payments).toHaveLength(1);expect(memory.rows.bank_transfers).toHaveLength(1);});
});
describe("V398 Sinopac fallback true caller",()=>{
 it("injected pending packing payment never queries/marks paid",async()=>{await draft();setupGeneric();memory.rows.payments.push({id:1,userId:10,relatedType:"shipment",relatedId:1,merchantTradeNo:"MOCK",amount:"1",paymentMethod:"sinopac_credit",paymentGateway:"sinopac",status:"pending",sinopacPayToken:"MOCK"});const before=structuredClone(memory.rows);await expect(caller().payment.confirmSinopacPayment({merchantTradeNo:"MOCK"})).rejects.toMatchObject({code:"PRECONDITION_FAILED"});expect(memory.rows).toEqual(before);effects();});
 it.each(["anonymous","foreign"])("%s cannot query or approve",async kind=>{const merchantTradeNo=await sinopacReady();mocks.gateway.mockClear();const before=structuredClone(memory.rows);await expect((kind==="anonymous"?anonymousCaller():caller(false,99)).payment.confirmSinopacPayment({merchantTradeNo})).rejects.toMatchObject({code:"FORBIDDEN"});expect(memory.rows).toEqual(before);effects();});
 it.each(["amount1","dollars_not_cents","missing_amount","wrong_order","wrong_method","fractional_cents"])("provider %s rejects before paid",async kind=>{
  const merchantTradeNo=await sinopacReady();const s:Row={orderNo:merchantTradeNo,payFlag:"Y",payType:"C",amount:51600};
  if(kind==="amount1")s.amount=100;if(kind==="dollars_not_cents")s.amount=516;if(kind==="missing_amount")delete s.amount;if(kind==="wrong_order")s.orderNo="FOREIGN";if(kind==="wrong_method")s.payType="A";if(kind==="fractional_cents")s.amount=51600.1;
  mocks.query.mockResolvedValue(s);const before=structuredClone(memory.rows);await expect(caller().payment.confirmSinopacPayment({merchantTradeNo})).rejects.toMatchObject({code:"BAD_REQUEST"});expect(memory.rows).toEqual(before);expect(mocks.db.updatePayment).not.toHaveBeenCalled();
 });
 it.each(["snapshot","owner","payment","invoice"])("%s changed during query rechecked before paid",async kind=>{
  const merchantTradeNo=await sinopacReady();mocks.query.mockImplementation(()=>{expect(memory.active).toBe(false);if(kind==="snapshot")asRecord(memory.rows.shipments[0].breakdownJson).finalTotal=1;if(kind==="owner")memory.rows.shipments[0].userId=99;if(kind==="payment")memory.rows.payments[0].amount="1";if(kind==="invoice")memory.rows.invoices.push({id:1,shipmentId:1,userId:10,orderId:"OTHER",totalAmount:"1"});return Promise.resolve({orderNo:merchantTradeNo,payFlag:"Y",payType:"C",amount:51600});});
  await expect(caller().payment.confirmSinopacPayment({merchantTradeNo})).rejects.toThrow();expect(memory.rows.payments[0].status).toBe("pending");expect(mocks.db.updatePayment).not.toHaveBeenCalled();
 });
 it.each(["shipments","shipment_status_events"])("paid %s failure rolls back all",async table=>{const merchantTradeNo=await sinopacReady();memory.failAt=table;const before=structuredClone(memory.rows);await expect(caller().payment.confirmSinopacPayment({merchantTradeNo})).rejects.toThrow("MOCK_WRITE_FAILED");expect(memory.rows).toEqual(before);expect(memory.rows.payments[0].status).toBe("pending");});
 it("valid query atomically approves; replay also re-locks/rechecks",async()=>{
  const merchantTradeNo=await sinopacReady();expect(await caller().payment.confirmSinopacPayment({merchantTradeNo})).toMatchObject({success:true,alreadyPaid:false});expect(memory.rows.payments[0].status).toBe("paid");expect(memory.rows.shipments[0]).toMatchObject({status:"PENDING",revision:3});expect(intent().state).toBe("PAID");
  const before=memory.calls.filter(c=>c==="lock:shipments:update").length;expect(await caller().payment.confirmSinopacPayment({merchantTradeNo})).toMatchObject({success:true,alreadyPaid:true});expect(memory.calls.filter(c=>c==="lock:shipments:update").length).toBeGreaterThan(before);
  asRecord(memory.rows.shipments[0].breakdownJson).finalTotal=1;await expect(caller().payment.confirmSinopacPayment({merchantTradeNo})).rejects.toThrow();expect(mocks.db.updatePayment).not.toHaveBeenCalled();expect(mocks.db.updateShipment).not.toHaveBeenCalled();
 });
 it("query timeout no paid effect",async()=>{const merchantTradeNo=await sinopacReady();mocks.query.mockRejectedValue(new Error("MOCK_TIMEOUT"));const before=structuredClone(memory.rows);expect(await caller().payment.confirmSinopacPayment({merchantTradeNo})).toMatchObject({success:false,alreadyPaid:false});expect(memory.rows).toEqual(before);});
});
describe("Non-V398 payment legacy unchanged",()=>{
 for(const kind of kinds)it.each(["wallet_topup","furniture","unmarked"]as const)(`${kind} %s retains client amount/description`,async mode=>{
  await trusted();memory.rows.shipments[0].breakdownJson={finalTotal:999,packages:[]};memory.rows.shipments[0].totalCost=999;memory.rows.payments=[];
  mocks.gateway.mockResolvedValue({payToken:"MOCK",payUrl:"https://example.invalid",merchantOrderNo:"MOCK",formHtml:"MOCK"});const before=structuredClone(memory.rows.shipments);await pay(kind,10,7,mode==="unmarked"?"shipment":mode);
  expect(memory.rows.shipments).toEqual(before);expect(mocks.db.createPayment).toHaveBeenCalledTimes(1);expect(memory.rows.payments[0].amount).toBe("7");
  if(kind!=="transfer"){const p=asRecord(mocks.gateway.mock.calls[0][0]);expect(p.totalAmount??p.amt??p.amount).toBe(7);expect(p.itemName??p.itemDesc??p.prdtName).toBe("CLIENT-DESC");}
 });
 it("unmarked Sinopac keeps anonymous alreadyPaid response",async()=>{await trusted();memory.rows.shipments[0].breakdownJson={finalTotal:516};Object.assign(memory.rows.payments[0],{status:"paid",paymentGateway:"sinopac",merchantTradeNo:"MOCK"});expect(await anonymousCaller().payment.confirmSinopacPayment({merchantTradeNo:"MOCK"})).toMatchObject({success:true,alreadyPaid:true});expect(mocks.query).not.toHaveBeenCalled();});
});
describe("V398 feature gates and provider reservation regressions",()=>{
 it.each(["ecpay","newebpay","sinopac"]as const)("disabled %s gate rejects without reservation",async kind=>{await trusted();mocks.flags.mockResolvedValue({walletEnabled:true,ecpayEnabled:false,newebpayEnabled:false,sinopacEnabled:false});const before=structuredClone(memory.rows);await expect(pay(kind)).rejects.toMatchObject({code:"FORBIDDEN"});expect(memory.rows).toEqual(before);effects();});
 it.each(["wrong_order","missing_token","missing_url"])("Sinopac create %s leaves UNKNOWN/no second create",async kind=>{
  await trusted();mocks.gateway.mockImplementation((options:unknown)=>{const r:Row={orderNo:asRecord(options).orderNo,payToken:"MOCK",payUrl:"https://example.invalid"};if(kind==="wrong_order")r.orderNo="FOREIGN";if(kind==="missing_token")delete r.payToken;if(kind==="missing_url")delete r.payUrl;return Promise.resolve(r);});
  await expect(pay("sinopac")).rejects.toMatchObject({code:"INTERNAL_SERVER_ERROR"});expect(memory.rows.payments[0].status).toBe("pending");expect(intent().state).toBe("UNKNOWN");await expect(pay("sinopac")).rejects.toThrow();expect(mocks.gateway).toHaveBeenCalledTimes(1);
 });
 it("provider success then payment completion failure stays durable DISPATCHING",async()=>{await trusted();mocks.gateway.mockImplementation(()=>{expect(memory.active).toBe(false);memory.failAt="payments";return Promise.resolve({formHtml:"MOCK",actionUrl:"https://example.invalid",params:{}});});await expect(pay("ecpay")).rejects.toMatchObject({code:"INTERNAL_SERVER_ERROR"});expect(intent().state).toBe("DISPATCHING");memory.failAt=null;await expect(pay("ecpay")).rejects.toThrow();expect(mocks.gateway).toHaveBeenCalledTimes(1);expect(memory.rows.payments).toHaveLength(1);});
 it("Sinopac missing durable intent cannot query",async()=>{const merchantTradeNo=await sinopacReady();memory.rows.shipment_status_events=memory.rows.shipment_status_events.filter(e=>e.action!=="SEA_FINANCIAL_INTENT");await expect(caller().payment.confirmSinopacPayment({merchantTradeNo})).rejects.toThrow("INTENT");expect(mocks.query).not.toHaveBeenCalled();expect(memory.rows.payments[0].status).toBe("pending");});
 it("Sinopac unpaid response retains pending",async()=>{const merchantTradeNo=await sinopacReady();mocks.query.mockResolvedValue({orderNo:merchantTradeNo,payFlag:"N",payType:"C",amount:51600});const before=structuredClone(memory.rows);expect(await caller().payment.confirmSinopacPayment({merchantTradeNo})).toMatchObject({success:false,alreadyPaid:false});expect(memory.rows).toEqual(before);});
});
describe("V398 original method mappings retained",()=>{
 it.each(["credit_card","atm","cvs_code","barcode"]as const)("ECPay %s canonical same key",async paymentMethod=>{await trusted();await caller().payment.createEcpayOrder({relatedType:"shipment",relatedId:1,amount:516,paymentMethod,itemName:"CLIENT",returnUrl:"https://example.invalid"});expect(memory.rows.payments).toHaveLength(1);expect(memory.rows.payments[0].paymentMethod).toBe(paymentMethod);const p=asRecord(mocks.gateway.mock.calls[0][0]);expect(p.totalAmount).toBe(516);expect(p.choosePayment).toBe({credit_card:"Credit",atm:"ATM",cvs_code:"CVS",barcode:"BARCODE"}[paymentMethod]);});
 it.each(["CREDIT","VACC","CVS"]as const)("Newebpay %s canonical same key",async paymentType=>{await trusted();await caller().payment.createNewebpayOrder({relatedType:"shipment",relatedId:1,amount:516,paymentType,itemDesc:"CLIENT",origin:"https://example.invalid"});expect(memory.rows.payments).toHaveLength(1);expect(memory.rows.payments[0].paymentMethod).toBe({CREDIT:"credit_card",VACC:"atm",CVS:"cvs_code"}[paymentType]);expect(asRecord(mocks.gateway.mock.calls[0][0]).paymentType).toBe(paymentType);});
 it.each(["C","A"]as const)("Sinopac %s canonical key and expiry",async payType=>{await trusted();mocks.gateway.mockImplementation((options:unknown)=>{expect(memory.active).toBe(false);return Promise.resolve({orderNo:asRecord(options).orderNo,payToken:"MOCK",payUrl:payType==="C"?"https://example.invalid":"",virtualAccount:payType==="A"?"MOCK-ACCOUNT":undefined,expireDate:payType==="A"?"20261124":undefined});});await caller().payment.createSinopacOrder({relatedType:"shipment",relatedId:1,amount:516,payType,itemDesc:"CLIENT",origin:"https://example.invalid"});expect(memory.rows.payments).toHaveLength(1);expect(memory.rows.payments[0].paymentMethod).toBe(payType==="C"?"sinopac_credit":"sinopac_vacc");if(payType==="A")expect(memory.rows.payments[0].expireDate).toEqual(new Date("2026-11-24T00:00:00.000Z"));});
});
