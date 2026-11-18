import { rbfAdvisoryLock, rbfRemoteSelection, rbfProofConditions, rbfShipmentCaller, rbfProofUrl, rbfTransferReviewInput } from "./RBF-recovery-helper";
// Integration replay of the immutable independent QA. Only fixture setup and non-blocking contender scheduling are repaired. Security expectations are retained; mounted admin writers are also exercised.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { TrpcContext } from "/home/ubuntu/piggy-code-review/server/_core/context";
import type { ShipmentTx } from "/home/ubuntu/piggy-code-review/server/services/shipmentCompletion";
import { DEFAULT_RATE_CONFIG } from "/home/ubuntu/piggy-code-review/server/services/pricing";
import type { FinalShipmentPackedUnit } from "/home/ubuntu/piggy-code-review/server/services/seaExpressSettlement";

const mocks = vi.hoisted(() => {
  const fail = (..._args: unknown[]): never => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  const names = ["getAdminDashboardStats", "getAdminBadgeCounts", "approveWalletTransaction", "listSettings", "listAllNews", "createNews", "updateNews", "deleteNews", "listAllFaqs", "upsertFaq", "deleteFaq", "getStaticContent", "upsertStaticContent", "upsertServiceItem", "deleteServiceItem", "listAllFurnitureOrders", "getFurnitureOrderById", "updateFurnitureOrder", "listActivityLogs", "listLinePushLogs", "listAllNotes", "deleteNote", "updateNote", "getNoteById", "listLinePushTemplates", "upsertLinePushTemplate", "deleteLinePushTemplate", "getUsersByIds", "getPaymentById", "getPaymentByMerchantTradeNo", "updatePayment", "createBankTransfer", "getBankTransferById", "updateBankTransfer", "createInvoice", "getInvoiceById", "updateInvoice", "listAllTransactions", "getTransactionById", "updateTransaction", "getWalletById", "listInvoices", "createInvoiceAllowance", "listInvoiceAllowances", "getInvoiceStats", "listPayments", "listBankTransfers", "listReferralRewards", "updateReferralReward", "listAllReferralRewards", "getReferralNetwork", "getUserReferrerInfo", "getReferredByUser", "getDb", "withTransaction", "getPackagesByIds", "getUserById", "getOrCreateWallet", "atomicDeductBalance", "atomicDeductPoints", "createTransaction", "getSettingByKey", "getMemberLevelByCode", "createNotification", "createPayment", "getAdminUsersWithLine", "createShipment", "getShipmentById", "getShipmentsByIds", "getUsersByIds", "listShipmentsByUser", "listAllShipments", "exportAllShipments", "deleteShipment", "updateShipment", "getShipmentPackages", "updatePackage", "listRecipientsByUser", "atomicAddBalance", "atomicAddPoints", "getPaymentByShipmentId", "listServiceItems", "reserveNextShipmentNumber", "createShipmentBoxes", "listShipmentBoxes", "listShipmentBoxesByShipmentIds", "listShipmentStatusEvents", "getUserPermissions", "createActivityLog", "createReferralReward", "getReferralShipmentRewardPointsTotal", "upsertSetting", "createQuote", "getQuoteById"];
  return { fail, db: Object.fromEntries(names.map(name => [name, vi.fn<(...args: unknown[]) => Promise<unknown>>(fail)])), pool: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), provider: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), issue: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), gateway: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), auto: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), query: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail) };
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
vi.mock("/home/ubuntu/piggy-code-review/server/services/clientFeatureFlags", () => ({ getClientPaymentFeatureFlags: async () => ({ walletEnabled: true, ecpayEnabled: true, newebpayEnabled: true, sinopacEnabled: true }) }));
import { shipmentsRouter } from "/home/ubuntu/piggy-code-review/server/routers/shipments";
import { shipmentsRouter as adminShipmentsRouter } from "/home/ubuntu/piggy-code-review/server/routers/admin/shipments";
import { router } from "/home/ubuntu/piggy-code-review/server/_core/trpc";


vi.mock("/home/ubuntu/piggy-code-review/server/routers/admin/users", async () => ({ usersRouter: (await import("/home/ubuntu/piggy-code-review/server/_core/trpc")).router({}) }));
vi.mock("/home/ubuntu/piggy-code-review/server/routers/admin/packages", async () => ({ packagesRouter: (await import("/home/ubuntu/piggy-code-review/server/_core/trpc")).router({}) }));
vi.mock("/home/ubuntu/piggy-code-review/server/routers/admin/line", async () => ({ lineBroadcastRouter: (await import("/home/ubuntu/piggy-code-review/server/_core/trpc")).router({}) }));
vi.mock("/home/ubuntu/piggy-code-review/server/routers/admin/dataOps", async () => ({ dataOpsRouter: (await import("/home/ubuntu/piggy-code-review/server/_core/trpc")).router({}) }));
vi.mock("/home/ubuntu/piggy-code-review/server/db/content", () => ({ listContentReports:mocks.fail,resolveContentReport:mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/email", () => ({sendEmail:mocks.fail}));
import { adminRouter } from "/home/ubuntu/piggy-code-review/server/routers/admin/index";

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
  rows: Record<string, Row[]> = { packages: [], shipments: [], warehouses: [{ id: 1, code: "TEST", name: "測試倉", recipient: "TEST", phone: "TEST", postalCode: "", address: "測試", isActive: true }], shipment_boxes: [], shipment_status_events: [], payments: [], invoices: [], activity_logs: [], payment_proof_events: [], system_settings: [{key: "cloudinary_cloud_name", value: "rbf-fixture"}], bank_transfers: [], notifications: [], users: [{id:10,lineUserId:null}] };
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
      if (equal) return normalize(row[equal[1] === "settingKey" ? "key" : equal[1]]) === normalize(query.params[Number(equal[2]) - 1]);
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
const root = router({ shipments: shipmentsRouter, payment: paymentRouter, invoice: invoiceRouter, calculator: calculatorRouter, admin: router({ shipments: adminRouter.shipments, finance: financeRouter, payments: adminRouter.payments, transfers: adminRouter.transfers, invoices: adminRouter.invoices }) });
function caller(admin = false, memberId = 10) {
  const ctx = { user: { id: admin ? 90 : memberId, role: admin ? "admin" : "user", email: "qa@example.invalid" } as TrpcContext["user"], req: { headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] } satisfies TrpcContext;
  return rbfShipmentCaller(root.createCaller(ctx), () => memory.rows);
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
vi.mock("/home/ubuntu/piggy-code-review/server/storage", () => ({ storagePut: mocks.fail, testCloudinaryConnection: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/mallInvoice", () => ({ issueMallInvoice: mocks.fail, retryMallInvoiceSameKey: mocks.fail, markMallInvoiceNotSent: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/mallInvoiceAdjustments", () => ({ isMallInvoiceKey: (key:string) => /^MALL(?:-|$)/i.test(key.trim()), mallOrderIdFromKey: mocks.fail, voidMallInvoice: mocks.fail, allowanceMallInvoice: mocks.fail, mallInvoiceFinanceState: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/amego", () => ({ issueInvoice: mocks.issue, isAmegoSuccess: (r:{code:number}) => r.code === 0, voidInvoice:mocks.fail,queryInvoice:mocks.fail,getInvoiceStatus:mocks.fail, issueAllowance:mocks.fail,voidAllowance:mocks.fail,queryBarcode:mocks.fail,testAmegoConnection:mocks.fail,getAmegoServerTime:mocks.fail,listAmegoInvoices:mocks.fail,isAmegoAllowanceSuccess:mocks.fail,getAllowanceNumber:mocks.fail }));
import { paymentRouter } from "/home/ubuntu/piggy-code-review/server/routers/payment";
import { invoiceRouter } from "/home/ubuntu/piggy-code-review/server/routers/invoice";
import { financeRouter } from "/home/ubuntu/piggy-code-review/server/routers/admin/finance";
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
async function pay(kind:string,id=10) {
 const c=caller(false,id);const common={relatedType:"shipment" as const,relatedId:1,amount:1};
 if(kind==="transfer")return c.payment.createTransfer(common);
 if(kind==="ecpay")return c.payment.createEcpayOrder({...common,paymentMethod:"credit_card",itemName:"QA",returnUrl:"https://example.invalid"});
 if(kind==="newebpay")return c.payment.createNewebpayOrder({...common,paymentType:"CREDIT",itemDesc:"QA",origin:"https://example.invalid"});
 return c.payment.createSinopacOrder({...common,payType:"C",itemDesc:"QA",origin:"https://example.invalid"});
}
async function denied(action:Promise<unknown>,code="PRECONDITION_FAILED") {
 const outcome=await action.then(value=>({ok:true as const,value}),error=>({ok:false as const,error}));
 if(outcome.ok)console.log("INDEPENDENT_BYPASS_EFFECT",JSON.stringify({payments:memory.rows.payments.map(({userId,relatedId,amount,status})=>({userId,relatedId,amount,status})),invoices:memory.rows.invoices.map(({shipmentId,userId,totalAmount,status})=>({shipmentId,userId,totalAmount,status})),shipment:memory.rows.shipments[0]&&{totalCost:memory.rows.shipments[0].totalCost,status:memory.rows.shipments[0].status,revision:memory.rows.shipments[0].revision},gatewayCalls:mocks.gateway.mock.calls.length,issueCalls:mocks.issue.mock.calls.length,autoCalls:mocks.auto.mock.calls.length}));
 expect(outcome.ok,"API must refuse before writes/provider").toBe(false);
 if(!outcome.ok)expect(outcome.error).toMatchObject({code});
 expect(mocks.gateway).not.toHaveBeenCalled();expect(mocks.issue).not.toHaveBeenCalled();expect(mocks.auto).not.toHaveBeenCalled();
}
const invoiceInput={shipmentId:1,orderId:"SHIP-QA",items:[{description:"QA",quantity:1,unitPrice:1,amount:1}]};
// Persisted hostile rows model pre-fix data; new create must reject them, not produce the fixture.
function seedUnsafePayment(kind:"transfer"|"sinopac") {
 memory.rows.payments.push({id:1,userId:10,relatedType:"shipment",relatedId:1,amount:"1",status:"pending",paymentMethod:kind==="transfer"?"transfer":"sinopac_credit",paymentGateway:kind,merchantTradeNo:"MOCK",paymentDate:null,refundAmount:null,sinopacPayToken:kind==="sinopac"?"MOCK":null});
 if(kind==="transfer")memory.rows.bank_transfers.push({id:1,userId:10,paymentId:1,amount:"1",status:"pending"});
}
function currentContext() {const c=createSeaSettlementContext(memory.rows.packages as unknown as Parameters<typeof createSeaSettlementContext>[0],normalizeRateConfig(settings),0,1);if(!c)throw new Error("MOCK_SEA_CONTEXT_REQUIRED");return c;}
describe("Independent release safety (failed assertions are blockers)",()=>{
 it("env clean and unmocked DB fail closed",()=>{expect(process.env.DATABASE_URL).toBeUndefined();expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined();expect(()=>mocks.db.atomicDeductBalance()).toThrow("FORBIDDEN");expect(mocks.pool).not.toHaveBeenCalled();});
 it.each(["transfer","ecpay","newebpay","sinopac"])("%s generic must reject pending packing",async kind=>{await draft();setupGeneric();await denied(pay(kind));expect(memory.rows.payments).toEqual([]);});
 it.each(["transfer","ecpay","newebpay","sinopac"])("%s generic must reject cross account",async kind=>{await draft();await confirm();setupGeneric();await denied(pay(kind,99),"FORBIDDEN");});
 it.each(["transfer","ecpay","newebpay","sinopac"])("%s generic must reject forged1 against trusted516",async kind=>{await draft();await confirm();setupGeneric();await denied(pay(kind),"BAD_REQUEST");});
 it.each([false,true])("invoice admin=%s must reject pending before provider",async admin=>{await draft();setupGeneric();await denied(admin?caller(true).admin.finance.invoices.issue({...invoiceInput,userId:10}):caller().invoice.issue(invoiceInput));});
 it("invoice customer cannot bind another account shipment",async()=>{await draft();await confirm();setupGeneric();await denied(caller(false,99).invoice.issue(invoiceInput),"FORBIDDEN");});
 it("invoice retry must reject pending before provider",async()=>{await draft();setupGeneric();memory.rows.invoices.push({id:1,shipmentId:1,userId:10,orderId:"SHIP-QA",status:"error",totalAmount:"1",items:invoiceInput.items});await denied(caller(true).admin.finance.invoices.retry({id:1}));});
 it("manual approval must not change pending to paid or PENDING",async()=>{await draft();setupGeneric();seedUnsafePayment("transfer");const before=structuredClone(memory.rows);await denied(caller(true).admin.finance.payments.updateStatus({id:1,status:"paid"}));expect(memory.rows).toEqual(before);});
 it("bank approval must not mark pending paid or auto-invoice",async()=>{await draft();setupGeneric();seedUnsafePayment("transfer");const before=structuredClone(memory.rows);await denied(caller(true).admin.finance.transfers.approve({id:1}));expect(memory.rows).toEqual(before);});
 it("Sinopac fallback must not mark pending paid",async()=>{await draft();setupGeneric();seedUnsafePayment("sinopac");mocks.query.mockResolvedValue({payFlag:"Y"});const before=structuredClone(memory.rows);await denied(caller().payment.confirmSinopacPayment({merchantTradeNo:"MOCK"}));expect(mocks.query).not.toHaveBeenCalled();expect(memory.rows).toEqual(before);expect(memory.rows.payments[0].status).toBe("pending");});
 it("shipment submitProof rejects pending",async()=>{await draft();await denied(caller().shipments.submitProof({id:1,proofUrl:rbfProofUrl}));});
 it.each(["AWAITING_REVIEW","PENDING","PROCESSING"])("admin %s cannot bypass pending",async status=>{await draft();const before=structuredClone(memory.rows);await denied(caller(true).admin.shipments.updateStatus({id:1,status}));expect(memory.rows).toEqual(before);});
 it.each(["pending","paid","invoice"])("admin %s snapshot cannot manually reprice",async state=>{await draft();if(state!=="pending")await confirm();if(state==="paid")memory.rows.shipments[0].status="PENDING";if(state==="invoice")memory.rows.shipments[0].invoiceNumber="MOCK";const before=structuredClone(memory.rows);await expect(caller(true).admin.shipments.updateStatus({id:1,totalCost:1,totalWeight:1,totalCbm:1})).rejects.toMatchObject({code:"BAD_REQUEST"});expect(memory.rows).toEqual(before);});
 it.each(["payment","invoice","owner","disabled","completed"])("trusted confirm guard %s",async mode=>{await draft();if(mode==="payment")memory.rows.payments.push({id:1,relatedType:"shipment",relatedId:1});if(mode==="invoice")memory.rows.invoices.push({id:1,shipmentId:1});if(mode==="owner")memory.rows.packages[0].userId=99;if(mode==="disabled")memory.rows.warehouses[0].isActive=false;if(mode==="completed")memory.rows.shipments[0].completedAt=new Date();const before=structuredClone(memory.rows);await expect(confirm()).rejects.toMatchObject({code:"CONFLICT"});expect(memory.rows).toEqual(before);});
 it("concurrent confirm commits once with locks/CAS",async()=>{await draft();const r=await Promise.allSettled([confirm(),confirm()]);expect(r.filter(v=>v.status==="fulfilled")).toHaveLength(1);expect(memory.rows.payments).toHaveLength(1);expect(memory.rows.shipments[0].revision).toBe(2);expect(memory.calls).toEqual(expect.arrayContaining(["lock:shipments:update","lock:payments:update","lock:invoices:update","lock:packages:update","lock:warehouses:share"]));});
 it.each(["payments","activity_logs","shipment_status_events"])("trusted %s failure rolls back",async table=>{await draft();memory.failAt=table;const before=structuredClone(memory.rows);await expect(confirm()).rejects.toThrow(`MOCK_WRITE_FAILED:${table}`);expect(memory.rows).toEqual(before);});
 it.each(["duplicate","missing","foreign","mixed"])("group %s rejects",mode=>{const c=currentContext();if(mode==="mixed")c.sources[1].category="general";const units=mode==="duplicate"?[unit(8,[{packageId:1,sourceBoxNumber:1},{packageId:1,sourceBoxNumber:1}])]:mode==="missing"?[unit(8,[{packageId:1,sourceBoxNumber:1}])]:mode==="foreign"?[unit(8,[{packageId:99,sourceBoxNumber:1}])]:[unit()];expect(()=>calculateConfirmedSeaSettlement(c,units)).toThrow();});
 it("final8 once100 / two4 twice100 / inclusive10,30 / reject31",()=>{const c=currentContext();expect(calculateConfirmedSeaSettlement(c,[unit()]).totalCost).toBe(516);expect(calculateConfirmedSeaSettlement(c,[unit(4,[{packageId:1,sourceBoxNumber:1}]),unit(4,[{packageId:2,sourceBoxNumber:1}],{id:"B"})]).breakdown.totalDeliveryFee).toBe(200);for(const w of [10,30])expect(calculateConfirmedSeaSettlement(c,[unit(w)]).breakdown.totalDeliveryFee).toBe(0);expect(()=>calculateConfirmedSeaSettlement(c,[unit(31)])).toThrow();});
 it("dynamic rules preserve0 and category52 vs dedicated55",()=>{settings.seaExpress={...DEFAULT_RATE_CONFIG.seaExpress,ratePerKg:55,minimumCharge:0,volumeDivisor:27000,minWeightForFreeDelivery:0,underweightDeliveryFee:0,maxPackedWeight:40,transferBoardThresholdCai:0,caiVolumeDivisor:27000};const r=calculateConfirmedSeaSettlement(currentContext(),[unit(35)]);expect(r.totalCost).toBe(1820);expect(r.breakdown.transferBoardWarning).toBe(true);expect(r.breakdown.transferBoardFee).toBeNull();expect(r.breakdown.packages[0].ratePerKg).toBe(52);});
 it.each([undefined,"seaExpress","SEA_EXPRESS","express","ocean_express","sea_furniture"])("alias %s is not sea express",mode=>{expect(isSeaExpressCategory({pricingMode:mode as SeaPricingMode})).toBe(false);});
 it("pending reader retains null not0",async()=>{await draft();expect(readPackingSnapshot(memory.rows.shipments[0].breakdownJson)).toMatchObject({pending:true,finalTotal:null,lines:[]});});
 it("untrusted measured marker without verification must fail closed",()=>{expect(()=>assertSeaSettlementReady({breakdownJson:{mode:"sea_express",settlementVersion:398,measurementStatus:"measured",requiresFinalPackingMeasurement:false,finalTotal:1}})).toThrow();});
 it("undefined finalTotal measured marker must fail closed",()=>{expect(()=>assertSeaSettlementReady({breakdownJson:{mode:"sea_express",settlementVersion:398,measurementStatus:"measured",requiresFinalPackingMeasurement:false}})).toThrow();});
 it("completed real V397 writer refuses reprice",async()=>{await draft();await confirm();memory.rows.shipments[0].completedAt=new Date();memory.rows.shipments[0].status="DELIVERED";const before=structuredClone(memory.rows);await expect(memory.transaction(tx=>updateShipmentLocked(tx,1,{totalCost:1}))).rejects.toMatchObject({code:"CONFLICT",message:"SHIPMENT_ALREADY_COMPLETED"});expect(memory.rows).toEqual(before);});
});

import { calculatorRouter } from "/home/ubuntu/piggy-code-review/server/routers/calculator";
describe("Independent precise category modes and race",()=>{
 it("calculator mixed furniture/sea source rejects",async()=>{const items=[{name:"E",type:"express",weight:4,quantity:1,length:30,width:30,height:30},{name:"F",type:"general",weight:4,quantity:1,length:30,width:30,height:30}];await expect(caller().calculator.calculateSea({items})).rejects.toMatchObject({code:"BAD_REQUEST"});});
 it("calculator two distinct sea categories one final unit rejects",async()=>{asRecord(settings.categories).second={name:"second",description:"",pricingMode:"sea_express",weightRate:55,volumeRate:55};const items=[{name:"E",type:"express",weight:4,quantity:1,length:30,width:30,height:30},{name:"S",type:"second",weight:4,quantity:1,length:30,width:30,height:30}];const {sources,...packedUnit}=unit();await expect(caller().calculator.calculateSea({items,packedUnit})).rejects.toMatchObject({code:"BAD_REQUEST"});});
 it("normal payment inserted after empty FOR UPDATE must not coexist with trusted confirmation",async()=>{await draft();setupGeneric();let injected=false;let contender:Promise<{ok:boolean;error?:unknown}>|undefined;memory.afterRead=async table=>{if(table==="payments"&&!injected){injected=true;contender=pay("transfer").then(()=>({ok:true}),error=>({ok:false,error}));await Promise.resolve();expect(memory.rows.payments).toEqual([]);}};const result=await confirm();expect(contender).toBeDefined();const outcome=await contender;expect(outcome?.ok).toBe(false);expect(outcome?.error).toMatchObject({code:"BAD_REQUEST"});expect(result.totalCost).toBe(516);expect(memory.rows.payments).toHaveLength(1);expect(memory.rows.payments[0].amount).toBe("516");expect(memory.calls.filter(c=>c==="lock:shipments:update").length).toBeGreaterThanOrEqual(3);expect(mocks.gateway).not.toHaveBeenCalled();});
});
import { readSeaExpressShipmentBreakdown } from "/home/ubuntu/piggy-mobile-full/src/calculator/seaExpressShipment";
import { buildConfirmPackingInput, emptyPackingDraft } from "/home/ubuntu/piggy-code-review/shared/seaExpressPacking";
describe("Independent web/admin shared form and public App pure replay",()=>{
 it("public App pending finalTotal stays null and historical unmarked ignored",async()=>{await draft();expect(readSeaExpressShipmentBreakdown(memory.rows.shipments[0].breakdownJson)).toMatchObject({requiresFinalPackingMeasurement:true,finalTotal:null});expect(readSeaExpressShipmentBreakdown({finalTotal:55,packages:[]})).toBeNull();});
 it("public App malformed measured without amount is pending",()=>{expect(readSeaExpressShipmentBreakdown({mode:"sea_express",settlementVersion:398,measurementStatus:"measured",requiresFinalPackingMeasurement:false})).toMatchObject({requiresFinalPackingMeasurement:true,finalTotal:null});});
 it("shared admin form does not fabricate blank final dimensions or accept duplicate sources",()=>{const sources=[{packageId:1,sourceBoxNumber:1,category:"express",weight:4,trackingNumber:"QA",productName:"QA"}];const blank=emptyPackingDraft("A");blank.sourceKeys=["1:1"];expect(()=>buildConfirmPackingInput(1,1,1,sources,[blank],"QA")).toThrow();const measured={...blank,length:"30",width:"30",height:"30",weight:"4"};expect(buildConfirmPackingInput(1,1,1,sources,[measured],"QA").packedUnits[0].weight).toBe(4);expect(()=>buildConfirmPackingInput(1,1,1,sources,[measured,{...measured,id:"B"}],"QA")).toThrow();});
});

describe("Actual mounted admin V398 finance entrypoints",()=>{
 it.each(["payment","transfer","reject"])("mounted %s rejects persisted pending hostile row without effects",async kind=>{await draft();setupGeneric();seedUnsafePayment("transfer");const before=structuredClone(memory.rows);const dto=rbfTransferReviewInput(memory.rows,1,kind);await denied(kind==="payment"?caller(true).admin.payments.updateStatus({id:1,status:"paid"}):kind==="transfer"?caller(true).admin.transfers.approve(dto):caller(true).admin.transfers.reject({...dto,reasonCode:"OTHER",customerReason:"QA"}));expect(memory.rows).toEqual(before);});
 it("mounted payment valid warehouse full amount commits same lock+PAID evidence",async()=>{await draft();await confirm();setupGeneric();const before = structuredClone(memory.rows);
 await expect(caller(true).admin.payments.updateStatus({id:1,status:"paid"})).rejects.toMatchObject({code:"PRECONDITION_FAILED"});
 expect(memory.rows).toEqual(before); expect(mocks.auto).not.toHaveBeenCalled();
 await caller().shipments.submitProof({id:1,proofUrl:rbfProofUrl}); await caller(true).admin.shipments.updateStatus({id:1,status:"PENDING"});expect(memory.rows.payments).toHaveLength(1);expect(memory.rows.payments[0].status).toBe("paid");expect(memory.rows.shipments[0].status).toBe("PENDING");expect(memory.rows.shipment_status_events.some(row=>row.action==="SEA_FINANCIAL_INTENT"&&asRecord(row.metadata).state==="PAID")).toBe(true);expect(mocks.db.updatePayment).not.toHaveBeenCalled();});
 it("mounted paid replay must still reject missing packingVerification",async()=>{await draft();await confirm();setupGeneric();await caller().shipments.submitProof({id:1,proofUrl:rbfProofUrl}); await caller(true).admin.shipments.updateStatus({id:1,status:"PENDING"});mocks.auto.mockClear();delete asRecord(memory.rows.shipments[0].breakdownJson).packingVerification;const before=structuredClone(memory.rows);await denied(caller(true).admin.shipments.updateStatus({id:1,status:"PENDING"}));expect(memory.rows).toEqual(before);});
});

describe("Shipment-specific finance adapters share the protocol",()=>{
 it("trusted proof then admin batch approval commits canonical paid evidence",async()=>{await draft();await confirm();setupGeneric();await caller().shipments.submitProof({id:1,proofUrl:rbfProofUrl});expect(memory.rows.shipments[0].status).toBe("AWAITING_REVIEW");await caller(true).admin.shipments.batchApprove({ids:[1]});expect(memory.rows.payments[0]).toMatchObject({status:"paid",amount:"516"});expect(memory.rows.shipments[0].status).toBe("PENDING");expect(memory.rows.shipment_status_events.some(row=>row.action==="SEA_FINANCIAL_INTENT"&&asRecord(row.metadata).state==="PAID")).toBe(true);expect(mocks.db.updatePayment).not.toHaveBeenCalled();expect(mocks.db.updateShipment).not.toHaveBeenCalled();});
 it("proof rejects foreign payment owner after routing",async()=>{await draft();await confirm();setupGeneric();memory.rows.payments[0].userId=99;const before=structuredClone(memory.rows);await expect(caller().shipments.submitProof({id:1,proofUrl:rbfProofUrl})).rejects.toMatchObject({code:"CONFLICT"});expect(memory.rows).toEqual(before);});
 it.each(["retryEcpayPayment","retryNewebpayPayment"])("%s refuses legacy V398 redispatch under same parent guard",async kind=>{await draft();await confirm();setupGeneric();memory.rows.shipments[0].paymentMethod=kind==="retryEcpayPayment"?"ECPAY_CREDIT":"NEWEBPAY_CREDIT";const before=structuredClone(memory.rows);await denied(kind==="retryEcpayPayment"?caller().shipments.retryEcpayPayment({shipmentId:1,origin:"https://example.invalid"}):caller().shipments.retryNewebpayPayment({shipmentId:1,origin:"https://example.invalid"}));expect(memory.rows).toEqual(before);expect(mocks.db.createPayment).not.toHaveBeenCalled();});
 it("batch approval refuses hostile existing one-dollar proof row",async()=>{await draft();setupGeneric();seedUnsafePayment("transfer");memory.rows.shipments[0].status="AWAITING_REVIEW";memory.rows.shipments[0].paymentProof="https://example.invalid/proof";const before=structuredClone(memory.rows);await denied(caller(true).admin.shipments.batchApprove({ids:[1]}));expect(memory.rows).toEqual(before);});
 it("proof lifecycle write failure rolls back",async()=>{await draft();await confirm();setupGeneric();memory.failAt="shipment_status_events";const before=structuredClone(memory.rows);await expect(caller().shipments.submitProof({id:1,proofUrl:rbfProofUrl})).rejects.toThrow("MOCK_WRITE_FAILED");expect(memory.rows).toEqual(before);expect(mocks.db.updateShipment).not.toHaveBeenCalled();});
});

describe("Single shipment manual approval integration",()=>{
 it("PENDING approval commits payment and intent before auto-invoice",async()=>{await draft();await confirm();setupGeneric();await caller().shipments.submitProof({id:1,proofUrl:rbfProofUrl});await caller(true).admin.shipments.updateStatus({id:1,status:"PENDING"});expect(memory.rows.payments[0].status).toBe("paid");expect(memory.rows.shipments[0].status).toBe("PENDING");expect(memory.rows.shipment_status_events.some(row=>row.action==="SEA_FINANCIAL_INTENT"&&asRecord(row.metadata).state==="PAID")).toBe(true);expect(mocks.db.updatePayment).not.toHaveBeenCalled();});
});
