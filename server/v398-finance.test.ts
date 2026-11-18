import { rbfProofConditions, rbfProofUrl, rbfTransferReviewInput } from "./RBF-recovery-helper";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { AsyncLocalStorage } from "node:async_hooks";
import type { ShipmentTx } from "./services/shipmentCompletion";
import type { Shipment } from "../drizzle/schema";
const mocks = vi.hoisted(() => {
  const fail = (..._args: unknown[]): never => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  const mountedDbNames = ["getAdminDashboardStats", "getAdminBadgeCounts", "approveWalletTransaction", "listSettings", "listAllNews", "createNews", "updateNews", "deleteNews", "listAllFaqs", "upsertFaq", "deleteFaq", "getStaticContent", "upsertStaticContent", "upsertServiceItem", "deleteServiceItem", "listAllFurnitureOrders", "getFurnitureOrderById", "updateFurnitureOrder", "listActivityLogs", "listLinePushLogs", "listAllNotes", "deleteNote", "updateNote", "getNoteById", "listLinePushTemplates", "upsertLinePushTemplate", "deleteLinePushTemplate", "getUsersByIds", "getPaymentById", "getPaymentByMerchantTradeNo", "updatePayment", "createBankTransfer", "getBankTransferById", "updateBankTransfer", "createInvoice", "getInvoiceById", "updateInvoice", "listAllTransactions", "getTransactionById", "updateTransaction", "getWalletById", "listInvoices", "createInvoiceAllowance", "listInvoiceAllowances", "getInvoiceStats", "listPayments", "listBankTransfers", "listReferralRewards", "updateReferralReward", "listAllReferralRewards", "getReferralNetwork", "getUserReferrerInfo", "getReferredByUser", "getDb", "withTransaction", "getPackagesByIds", "getUserById", "getOrCreateWallet", "atomicDeductBalance", "atomicDeductPoints", "createTransaction", "getSettingByKey", "getMemberLevelByCode", "createNotification", "createPayment", "getAdminUsersWithLine", "createShipment", "getShipmentById", "getShipmentsByIds", "getUsersByIds", "listShipmentsByUser", "listAllShipments", "exportAllShipments", "deleteShipment", "updateShipment", "getShipmentPackages", "updatePackage", "listRecipientsByUser", "atomicAddBalance", "atomicAddPoints", "getPaymentByShipmentId", "listServiceItems", "reserveNextShipmentNumber", "createShipmentBoxes", "listShipmentBoxes", "listShipmentBoxesByShipmentIds", "listShipmentStatusEvents", "getUserPermissions", "createActivityLog", "createReferralReward", "getReferralShipmentRewardPointsTotal", "upsertSetting", "createQuote", "getQuoteById"];
  return { fail, db: Object.fromEntries([...mountedDbNames, "withTransaction", "getDb", "getUserPermissions", "getSettingByKey", "atomicDeductBalance", "getPaymentById", "updatePayment", "getBankTransferById", "updateBankTransfer", "getShipmentById", "updateShipment", "getInvoiceById", "createInvoice", "updateInvoice", "getUserById", "createActivityLog", "createNotification", "listAllTransactions", "getTransactionById", "updateTransaction", "getOrCreateWallet", "getWalletById", "atomicAddBalance", "createTransaction", "getUsersByIds", "listInvoices", "createInvoiceAllowance", "listInvoiceAllowances", "getInvoiceStats", "listPayments", "listBankTransfers", "listReferralRewards", "createReferralReward", "updateReferralReward", "listAllReferralRewards", "getReferralNetwork", "getUserReferrerInfo", "getReferredByUser"].map(name => [name, vi.fn<(...args: unknown[]) => Promise<unknown>>(fail)])), pool: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), provider: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), issue: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), auto: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), topup: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail) };
});
vi.mock("./db", () => mocks.db);
vi.mock("./db.ts", () => mocks.db);
vi.mock("./db/shipments", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("./db/shipments.ts", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("pg", () => ({ Pool: mocks.pool, default: { Pool: mocks.pool } }));
vi.mock("drizzle-orm/node-postgres", () => ({ drizzle: mocks.fail }));
vi.mock("./_core/env", () => ({ ENV: {} }));
vi.mock("./_core/env.ts", () => ({ ENV: {} }));
import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from "./services/pricing";
import { assertSeaSettlementReady, calculateConfirmedSeaSettlement, createSeaSettlementContext, pendingSeaSettlement } from "./services/seaExpressSettlement";
import { approveSeaExpressPayment, assertSeaFinancialAmount, finishSeaExpressInvoiceIntent, finishSeaExpressPaymentIntent, lockSeaExpressFinancialContext, readSeaExpressPaymentReference, reserveSeaExpressInvoice, reserveSeaExpressPayment, seaFinancialAmount, withSeaExpressFinancialTransaction, type SeaFinancialActor, type SeaFinancialResult, type SeaInvoiceReference, type SeaPaymentReference, type SeaPaymentReservation } from "./services/seaExpressFinancialGuard";
const dialect = new PgDialect();
type Row = Record<string, unknown>;
type Table = Parameters<typeof getTableName>[0];
function record(value: unknown): Row { if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("MOCK_RECORD_REQUIRED"); return value as Row; }
function normalize(value: unknown): unknown { return typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : value; }
/** Bounded adapter cast only at the fake boundary. Unsupported SQL/table/network throw.
 * Transactions serialize a common parent row and rollback snapshots, not real PostgreSQL. */
class Memory {
  rows: Record<string, Row[]> = { shipments: [], payments: [], invoices: [], bank_transfers: [], packages: [], warehouses: [{ id: 1, isActive: true }], shipment_status_events: [], activity_logs: [], payment_proof_events: [], system_settings: [{key:"cloudinary_cloud_name",value:"rbf-fixture"}], notifications: [], users: [{ id: 10, lineUserId: null }] };
  calls: string[] = []; active = false; failAt: string | null = null; commits = 0; rollbacks = 0;
  scope = new AsyncLocalStorage<boolean>();
  afterRead?: (table: string) => Promise<void>;
  private tail = Promise.resolve();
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
    const result = (Array.isArray(value) ? value : [value]).map(row => ({ id: id++, createdAt: new Date(), updatedAt: new Date(), paymentDate: null, refundAmount: null, invoiceNumber: null, invoiceDate: null, ecpayTradeNo: null, newebpayTradeNo: null, sinopacPayToken: null, ecpayResponse: null, newebpayResponse: null, sinopacResponse: null, ...structuredClone(row) }));
    this.rows[name].push(...result); return result;
  }) }; }
  update(t: Table) { const name = this.table(t); return { set: (value: Row) => ({ where: (sql: SQL) => this.mutation(name, () => { const rows = this.rows[name].filter(row => this.matches(row, sql)); for (const row of rows) Object.assign(row, structuredClone(value)); return rows; }) }) }; }
  async transaction<T>(fn: (tx: ShipmentTx) => Promise<T>): Promise<T> {
    let release = () => {}; const prior = this.tail; this.tail = new Promise<void>(resolve => { release = resolve; }); await prior;
    const before = structuredClone(this.rows); this.active = true;
    try { const result = await this.scope.run(true, () => fn(this as unknown as ShipmentTx)); this.commits++; return result; } catch (error) { this.rows = before; this.rollbacks++; throw error; } finally { this.active = false; release(); }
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
  mocks.pool.mockClear(); for (const mock of [mocks.provider,mocks.issue,mocks.auto,mocks.topup]) mock.mockReset().mockImplementation(mocks.fail); memory = new Memory();
  memory.rows.packages = [1, 2].map(id => ({ id, userId: 10, warehouseId: 1, shipmentId: 1, status: "IN_SHIPMENT", trackingNumber: `TEST-${id}`, productName: "TEST", billingCategory: "express", sourceOrderId: null, sourceOrderItemId: null, arrivedBoxesJson: [{ boxNumber: 1, type: "express", weight: 4 }] }));
  const rates = normalizeRateConfig({ ...DEFAULT_RATE_CONFIG, categories: { ...DEFAULT_RATE_CONFIG.categories, express: { name: "海快", description: "", pricingMode: "sea_express", weightRate: 52, volumeRate: 52 } }, seaExpress: { ...DEFAULT_RATE_CONFIG.seaExpress, minimumCharge: 0 } });
  const context = createSeaSettlementContext(memory.rows.packages as unknown as Parameters<typeof createSeaSettlementContext>[0], rates, 0, 1);
  if (!context) throw new Error("CONTEXT_REQUIRED");
  const result = calculateConfirmedSeaSettlement(context, [{ id: "A", packingUnit: "final_packed_unit", measurementStatus: "measured", length: 30, width: 30, height: 30, weight: 8, sources: [{ packageId: 1, sourceBoxNumber: 1 }, { packageId: 2, sourceBoxNumber: 1 }] }]);
  snapshot = record(JSON.parse(JSON.stringify({ ...result.breakdown, warehouseSnapshot: { id: 1, code: "TEST", name: "測試倉", recipient: "TEST", phone: "TEST", postalCode: "", address: "TEST" }, packingVerification: { source: "warehouse_admin", actorUserId: 90, warehouseId: 1, measuredAt: "2026-11-17T00:00:00.000Z", note: "實測終包", confirmedRevision: 2 } })));
  memory.rows.shipments = [{ id: 1, shipmentNo: "TEST-SHIP", userId: 10, revision: 2, paymentMethod:"TRANSFER", warehouseId: 1, packageCount: 2, totalCost: result.totalCost, totalWeight: result.totalActualWeight, totalCbm: result.totalCbm, totalCai: result.totalVolumetricCai, breakdownJson: snapshot, status: "PENDING_PAYMENT", completedAt: null, deliveredAt: null, transactionId: null, paymentSurcharge: "0", pointsUsed: "0", pointsDiscount: "0", paymentProof: null, paymentProofUploadedAt: null, invoiceNumber: null, invoiceDate: null, invoiceStatus: null }];
  mocks.db.withTransaction.mockImplementation((...args: unknown[]) => memory.transaction(args[0] as (tx: ShipmentTx) => Promise<unknown>));
  mocks.db.getPaymentById.mockImplementation((id: unknown) => Promise.resolve(structuredClone(memory.rows.payments.find(row => row.id === id) ?? null)));
  mocks.db.getBankTransferById.mockImplementation((id: unknown) => Promise.resolve(structuredClone(memory.rows.bank_transfers.find(row => row.id === id) ?? null)));
  mocks.db.getInvoiceById.mockImplementation((id: unknown) => Promise.resolve(structuredClone(memory.rows.invoices.find(row => row.id === id) ?? null)));
  mocks.db.getShipmentById.mockImplementation((id: unknown) => Promise.resolve(structuredClone(memory.rows.shipments.find(row => row.id === id) ?? null)));
  mocks.db.getUserPermissions.mockResolvedValue([]);
  mocks.db.getDb.mockResolvedValue(memory);
  reviewInput = null; transferInput = null;
  mocks.auto.mockImplementation((opts: unknown) => {
    const input = record(opts);
    if (memory.scope.getStore() || input.amount !== 516 || memory.rows.payments[0]?.status !== "paid") throw new Error("UNSAFE_AUTO_INVOICE_CALL");
    return Promise.resolve(null);
  });
});
function assertNoEffects() { expect(memory.calls.filter(c => c.startsWith("write:"))).toEqual([]); expect(mocks.provider).not.toHaveBeenCalled(); expect(mocks.issue).not.toHaveBeenCalled(); expect(mocks.auto).not.toHaveBeenCalled(); expect(mocks.pool).not.toHaveBeenCalled(); }

vi.mock("./_core/sdk", () => ({ sdk: {} }));
vi.mock("./linePush", () => ({ sendLinePush: mocks.provider, writePushLog: mocks.fail, getSiteUrl: mocks.fail }));
vi.mock("./linePush.ts", () => ({ sendLinePush: mocks.provider, writePushLog: mocks.fail, getSiteUrl: mocks.fail }));
vi.mock("./services/autoInvoice", () => ({ autoIssueShipmentInvoice: mocks.auto, autoIssueTopupInvoice: mocks.topup }));
vi.mock("./services/autoInvoice.ts", () => ({ autoIssueShipmentInvoice: mocks.auto, autoIssueTopupInvoice: mocks.topup }));
vi.mock("./services/amego", () => ({ issueInvoice: mocks.issue, isAmegoSuccess: (r: {code:number}) => r.code === 0, voidInvoice: mocks.fail, issueAllowance: mocks.fail, testAmegoConnection: mocks.fail, getAmegoServerTime: mocks.fail, listAmegoInvoices: mocks.fail, isAmegoAllowanceSuccess: mocks.fail, getAllowanceNumber: mocks.fail }));
vi.mock("./services/amego.ts", () => ({ issueInvoice: mocks.issue, isAmegoSuccess: (r: {code:number}) => r.code === 0, voidInvoice: mocks.fail, issueAllowance: mocks.fail, testAmegoConnection: mocks.fail, getAmegoServerTime: mocks.fail, listAmegoInvoices: mocks.fail, isAmegoAllowanceSuccess: mocks.fail, getAllowanceNumber: mocks.fail }));
vi.mock("./services/mallInvoice", () => ({ issueMallInvoice: mocks.fail, retryMallInvoiceSameKey: mocks.fail, markMallInvoiceNotSent: mocks.fail }));
vi.mock("./services/mallInvoiceAdjustments", () => ({ isMallInvoiceKey: (key: string) => /^MALL(?:-|$)/i.test(key.trim()), mallOrderIdFromKey: mocks.fail, voidMallInvoice: mocks.fail, allowanceMallInvoice: mocks.fail, mallInvoiceFinanceState: mocks.fail }));
vi.mock("./routers/admin/users", async () => ({ usersRouter: (await import("./_core/trpc")).router({}) }));
vi.mock("./routers/admin/packages", async () => ({ packagesRouter: (await import("./_core/trpc")).router({}) }));
vi.mock("./routers/admin/line", async () => ({ lineBroadcastRouter: (await import("./_core/trpc")).router({}) }));
vi.mock("./routers/admin/dataOps", async () => ({ dataOpsRouter: (await import("./_core/trpc")).router({}) }));
vi.mock("./db/content", () => ({ listContentReports:mocks.fail,resolveContentReport:mocks.fail }));
vi.mock("./services/email", () => ({sendEmail:mocks.fail}));
import { adminRouter } from "./routers/admin/index";
import { financeRouter } from "./routers/admin/finance";
import { router } from "./_core/trpc";
import type { TrpcContext } from "./_core/context";
function finance(admin = true) {
  const context = { user: { id: admin ? 90 : 10, role: admin ? "admin" : "user", email: "finance-qa@example.invalid" } as TrpcContext["user"], req: {headers:{}} as TrpcContext["req"], res: {} as TrpcContext["res"] } satisfies TrpcContext;
  return financeRouter.createCaller(context);
}
const mountedRoot = router({admin:adminRouter});
function mounted(admin = true) {
  return mountedRoot.createCaller({user:{id:admin?90:10,role:admin?"admin":"user",email:"qa@example.invalid"},req:{headers:{}},res:{}} as unknown as TrpcContext).admin;
}
let reviewInput: ReturnType<typeof rbfProofConditions> | null = null;
let transferInput: ReturnType<typeof rbfTransferReviewInput> | null = null;
function conditions() { return reviewInput ??= rbfProofConditions(memory.rows,"shipmentId",1,Number(memory.rows.shipments[0].revision),"rbf_mounted_review_1"); }
function transferConditions() { return transferInput ??= {...rbfTransferReviewInput(memory.rows,1),...conditions()}; }
function shipmentApprove(admin = true) { return mounted(admin).shipments.updateStatus({id:1,status:"PENDING",proofReview:conditions()}); }
function bankApprove() { return mounted().transfers.approve(transferConditions()); }
function warehousePayment(amount = "516") {
  const p = { id: 1, userId: 10, relatedType: "shipment", relatedId: 1, amount, status: "pending", paymentMethod: "transfer", merchantTradeNo: "TRANSFER-TEST-SHIP", paymentDate: null, refundAmount: null, paymentGateway: "ecpay" };
  memory.rows.payments.push(p); return p;
}
async function transferReservation() { return value(await reserve({ paymentMethod: "transfer", gateway: "transfer" })); }
function assertNoLegacyWrites() { for (const name of ["updatePayment", "updateBankTransfer", "updateShipment", "createInvoice", "updateInvoice"]) expect(mocks.db[name]).not.toHaveBeenCalled(); }
describe("V398 finance real caller paid and shared row protocol", () => {
  it("clean env, fail closed unmocked connector/provider", () => { expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined(); expect(process.env.NODE_ENV).toBe("test"); expect(() => mocks.db.atomicDeductBalance()).toThrow("FORBIDDEN"); expect(() => mocks.issue()).toThrow("FORBIDDEN"); expect(mocks.pool).not.toHaveBeenCalled(); });
  it.each(["payment", "transfer"])("%s rejects null pending one-dollar row before writes/autoInvoice", async kind => {
    const context = assertSeaSettlementReady(readyRow())!.context;
    readyRow().breakdownJson = pendingSeaSettlement(context).breakdown; readyRow().totalCost = null;
    warehousePayment("1"); memory.rows.bank_transfers.push({id:1,userId:10,paymentId:1,amount:"1",status:"pending"});
    const before = structuredClone(memory.rows);
    await expect(kind === "payment" ? finance().payments.updateStatus({id:1,status:"paid"}) : finance().transfers.approve({id:1})).rejects.toMatchObject({code:"PRECONDITION_FAILED"});
    expect(memory.rows).toEqual(before); assertNoEffects(); assertNoLegacyWrites();
  });
  it.each(["payment", "transfer"])("%s rejects forged one-dollar confirmed payment", async kind => { warehousePayment("1"); memory.rows.bank_transfers.push({id:1,userId:10,paymentId:1,amount:"1",status:"pending"}); await expect(kind === "payment" ? finance().payments.updateStatus({id:1,status:"paid"}) : finance().transfers.approve({id:1})).rejects.toMatchObject({code:"BAD_REQUEST"}); assertNoEffects(); });
  it.each(["missing_verification", "foreign_warehouse", "client_source", "undefined_total", "nan_total"])("payment rejects corrupt %s", async kind => { warehousePayment(); if (kind === "missing_verification") delete snapshot.packingVerification; if (kind === "foreign_warehouse") record(snapshot.packingVerification).warehouseId = 99; if (kind === "client_source") record(snapshot.packingVerification).source = "client"; if (kind === "undefined_total") delete snapshot.finalTotal; if (kind === "nan_total") snapshot.finalTotal = NaN; await expect(finance().payments.updateStatus({id:1,status:"paid"})).rejects.toMatchObject({code:"PRECONDITION_FAILED"}); assertNoEffects(); });
  it.each(["payment_owner", "transfer_owner", "transfer_amount"])("transfer rejects %s identity", async kind => { const r = await transferReservation(); if (kind === "payment_owner") memory.rows.payments[0].userId=99; if (kind === "transfer_owner") memory.rows.bank_transfers[0].userId=99; if (kind === "transfer_amount") memory.rows.bank_transfers[0].amount="1"; const before=structuredClone(memory.rows); await expect(finance().transfers.approve({id:r.transfer!.id})).rejects.toThrow(); expect(memory.rows).toEqual(before); expect(mocks.issue).not.toHaveBeenCalled(); });
  it("unreserved canonical foreign key cannot manually become paid", async () => { const p=warehousePayment(); p.merchantTradeNo="UNTRUSTED"; await expect(finance().payments.updateStatus({id:1,status:"paid"})).rejects.toMatchObject({code:"PRECONDITION_FAILED"}); await expect(shipmentApprove()).rejects.toThrow("INTENT_REQUIRED"); expect(memory.rows.payments[0].status).toBe("pending"); });
  it("gateway manual paid requires verified provider evidence", async () => { const r = value(await reserve()); await expect(finance().payments.updateStatus({id:r.payment.id,status:"paid"})).rejects.toMatchObject({code:"FORBIDDEN"}); expect(memory.rows.payments[0].status).toBe("pending"); });
  it("exact warehouse payment approves paid+shipment+intent atomically", async () => { warehousePayment(); await expect(finance().payments.updateStatus({id:1,status:"paid"})).rejects.toMatchObject({code:"PRECONDITION_FAILED"}); const result=await shipmentApprove(); expect(result.success).toBe(true); expect(memory.rows.payments[0].status).toBe("paid"); expect(memory.rows.shipments[0]).toMatchObject({status:"PENDING",revision:3}); expect(memory.rows.shipment_status_events.some(row=>row.action==="SEA_FINANCIAL_INTENT" && record(row.metadata).state==="PAID")).toBe(true); expect(memory.calls.filter(c=>c.startsWith("lock:")).slice(0,3)).toEqual(["lock:shipments:update","lock:payments:update","lock:invoices:update"]); assertNoLegacyWrites(); });
  it("bank approve records reviewed evidence and paid under same guard", async () => { const r=await transferReservation(); await expect(finance().transfers.approve({id:r.transfer!.id})).rejects.toMatchObject({code:"PRECONDITION_FAILED"}); await shipmentApprove(); expect(memory.rows.bank_transfers[0]).toMatchObject({status:"approved",reviewedBy:90}); expect(memory.rows.payments[0].status).toBe("paid"); expect(memory.rows.shipments[0].status).toBe("PENDING"); assertNoLegacyWrites(); });
  it.each(["payment", "transfer"])("%s paid replay revalidates snapshot instead of early return", async kind => { const r=await transferReservation(); await bankApprove(); snapshot=record(memory.rows.shipments[0].breakdownJson); delete snapshot.packingVerification; const before=structuredClone(memory.rows); await expect(kind==="payment" ? shipmentApprove() : bankApprove()).rejects.toMatchObject({code:"PRECONDITION_FAILED"}); expect(memory.rows).toEqual(before); });
  it.each(["payments", "shipments", "activity_logs", "shipment_status_events", "bank_transfers"])("bank paid write failure %s rolls back entire financial mutation", async table => { const r=await transferReservation(); memory.failAt=table; const before=structuredClone(memory.rows); await expect(bankApprove()).rejects.toThrow("MOCK_WRITE_FAILED"); expect(memory.rows).toEqual(before); assertNoLegacyWrites(); });
  it("owner mutation between preliminary guard and approval is rechecked", async () => { warehousePayment(); let count=0; memory.afterRead=async table=>{if(table==="shipments" && ++count===2) memory.rows.shipments[0].userId=99;}; await expect(finance().payments.updateStatus({id:1,status:"paid"})).rejects.toThrow(); expect(memory.rows.payments[0].status).toBe("pending"); expect(mocks.issue).not.toHaveBeenCalled(); });
  it("non-admin cannot use server STAFF actor", async () => { warehousePayment(); await expect(finance(false).payments.updateStatus({id:1,status:"paid"})).rejects.toMatchObject({code:"FORBIDDEN"}); assertNoEffects(); });
  it("paid cannot be reset/refunded using uncontrolled status update", async () => { warehousePayment(); await shipmentApprove(); const before=structuredClone(memory.rows); await expect(finance().payments.updateStatus({id:1,status:"pending"})).rejects.toThrow("CONTROLLED_STATUS"); await expect(finance().payments.updateStatus({id:1,status:"refunded"})).rejects.toThrow("CONTROLLED_STATUS"); expect(memory.rows).toEqual(before); });
});

const issueInput = { shipmentId: 1, userId: 10, orderId: "SH-TEST-SHIP", items: [{description:"client text is not provider payload",quantity:1,unitPrice:516,amount:516}] };
function allowInvoiceProvider() {
  mocks.issue.mockImplementation((params: unknown) => {
    if (memory.scope.getStore()) throw new Error("PROVIDER_INSIDE_TRANSACTION");
    const input=record(params);
    expect(input).toMatchObject({orderId:"SH-TEST-SHIP",items:[{description:"海快理貨費",quantity:1,unitPrice:516,amount:516}]});
    expect(memory.rows.invoices).toHaveLength(1);
    expect(memory.rows.shipment_status_events.some(row => row.action==="SEA_FINANCIAL_INTENT" && record(row.metadata).kind==="invoice" && record(row.metadata).state==="DISPATCHING")).toBe(true);
    return Promise.resolve({code:0,invoice_number:"TEST123456",invoice_time:1794873600,random_number:"1234"});
  });
}
describe("V398 finance invoice actual issue/retry caller", () => {
  it.each(["issue", "retry"])("%s rejects pending/null draft before provider", async kind => {
    const context=assertSeaSettlementReady(readyRow())!.context;
    readyRow().breakdownJson=pendingSeaSettlement(context).breakdown;readyRow().totalCost=null;
    if(kind==="retry") memory.rows.invoices.push({id:1,userId:10,shipmentId:1,orderId:"SH-TEST-SHIP",totalAmount:"1",status:"error"});
    const before=structuredClone(memory.rows);
    await expect(kind==="issue" ? finance().invoices.issue(issueInput) : finance().invoices.retry({id:1})).rejects.toMatchObject({code:"PRECONDITION_FAILED"});
    expect(memory.rows).toEqual(before);assertNoEffects();assertNoLegacyWrites();
  });
  it.each(["owner", "amount", "order"])("issue %s assertion cannot override canonical identity", async kind => {
    await paid();memory.calls=[];
    const input={...issueInput,...(kind==="owner"?{userId:99}:kind==="amount"?{items:[{description:"x",quantity:1,unitPrice:1,amount:1}]}:{orderId:"OTHER"})};
    await expect(finance().invoices.issue(input)).rejects.toMatchObject({code:kind==="owner"?"FORBIDDEN":"BAD_REQUEST"});assertNoEffects();
  });
  it("issue refuses unpaid full canonical payment", async () => { warehousePayment();await expect(finance().invoices.issue(issueInput)).rejects.toMatchObject({code:"PRECONDITION_FAILED"});assertNoEffects(); });
  it("canonical provider payload and invoice intent persist before remote IO", async () => {
    await paid();allowInvoiceProvider();
    const result=await finance().invoices.issue(issueInput);
    expect(result).toMatchObject({success:true,invoiceId:1,invoiceNumber:"TEST123456"});
    expect(memory.rows.invoices[0]).toMatchObject({id:1,userId:10,shipmentId:1,status:"issued",totalAmount:"516.00"});
    expect(mocks.issue).toHaveBeenCalledTimes(1);assertNoLegacyWrites();
  });
  it("SH key without shipmentId cannot bypass ownership/amount", async () => {
    await paid();const {shipmentId,...input}=issueInput;
    await expect(finance().invoices.issue({...input,userId:99})).rejects.toMatchObject({code:"FORBIDDEN"});expect(mocks.issue).not.toHaveBeenCalled();
  });
  it.each(["throw", "failure", "missing_number", "invalid_time"])("provider %s persists UNKNOWN and retry never redispatches", async kind => {
    await paid();mocks.issue.mockImplementation(()=>kind==="throw" ? Promise.reject(new Error("mock timeout")) : Promise.resolve(kind==="failure"?{code:1}:kind==="missing_number"?{code:0,invoice_time:1794873600}:{code:0,invoice_number:"TEST123456",invoice_time:NaN}));
    await expect(finance().invoices.issue(issueInput)).rejects.toMatchObject({code:"CONFLICT"});
    expect(memory.rows.invoices[0].status).toBe("error");
    expect(memory.rows.shipment_status_events.some(row=>row.action==="SEA_FINANCIAL_INTENT" && record(row.metadata).state==="UNKNOWN")).toBe(true);
    await expect(finance().invoices.retry({id:1})).rejects.toThrow("RECONCILIATION");expect(mocks.issue).toHaveBeenCalledTimes(1);
  });
  it("untrusted historical error on V398 cannot be considered NOT_SENT", async () => {
    await paid();memory.rows.invoices.push({id:1,userId:10,shipmentId:1,orderId:"SH-TEST-SHIP",buyerIdentifier:"0000000000",buyerName:"消費者",totalAmount:"516",taxAmount:"0",salesAmount:"516",status:"error",invoiceNumber:null,invoiceDate:null,items:[{description:"海快理貨費",quantity:1,unitPrice:516,amount:516}]});
    await expect(finance().invoices.retry({id:1})).rejects.toThrow("INTENT_REQUIRED");expect(mocks.issue).not.toHaveBeenCalled();
  });
  it("NOT_SENT retry and ISSUED replay preserve exact original invoice id/key", async () => {
    await paid();const r=value(await reserveSeaExpressInvoice({...target,buyerName:"原發票抬頭"},staff));
    const reference:SeaInvoiceReference={...r.identity,invoiceId:r.invoice.id,orderId:r.invoice.orderId,paymentId:r.paymentId};
    await finishSeaExpressInvoiceIntent(reference,staff,{outcome:"not_sent",reason:"離線人工已證明未送出"});
    allowInvoiceProvider();await finance().invoices.retry({id:r.invoice.id});
    expect(memory.rows.invoices).toHaveLength(1);expect(memory.rows.invoices[0]).toMatchObject({id:r.invoice.id,orderId:r.invoice.orderId,buyerName:"原發票抬頭"});
    expect(await finance().invoices.retry({id:r.invoice.id})).toMatchObject({success:true,invoiceNumber:"TEST123456"});expect(mocks.issue).toHaveBeenCalledTimes(1);
  });
  it.each(["invoices", "shipment_status_events"])("reservation write failure %s cannot call provider", async table => {
    await paid();memory.failAt=table;const before=structuredClone(memory.rows);await expect(finance().invoices.issue(issueInput)).rejects.toThrow("MOCK_WRITE_FAILED");expect(memory.rows).toEqual(before);expect(mocks.issue).not.toHaveBeenCalled();
  });
  it("remote success/local failure keeps original DISPATCHING and blocks retry", async () => {
    await paid();allowInvoiceProvider();const adapter=mocks.issue.getMockImplementation()!;
    mocks.issue.mockImplementation((...args:unknown[])=>{const response=adapter(...args);memory.failAt="invoices";return response;});
    await expect(finance().invoices.issue(issueInput)).rejects.toThrow("MOCK_WRITE_FAILED");memory.failAt=null;
    await expect(finance().invoices.retry({id:1})).rejects.toThrow("RECONCILIATION");expect(mocks.issue).toHaveBeenCalledTimes(1);expect(memory.rows.invoices).toHaveLength(1);
  });
  it("snapshot mutation during provider is rechecked before issued write", async () => {
    await paid();allowInvoiceProvider();const adapter=mocks.issue.getMockImplementation()!;
    mocks.issue.mockImplementation((...args:unknown[])=>{const response=adapter(...args);delete record(memory.rows.shipments[0].breakdownJson).packingVerification;return response;});
    await expect(finance().invoices.issue(issueInput)).rejects.toMatchObject({code:"PRECONDITION_FAILED"});expect(memory.rows.invoices[0].status).toBe("error");expect(mocks.issue).toHaveBeenCalledTimes(1);
  });
  it.each(["void", "allowance"])("%s cannot use uncontrolled V398 invoice writer", async kind => {
    await paid();const r=value(await reserveSeaExpressInvoice(target,staff));
    const reference:SeaInvoiceReference={...r.identity,invoiceId:r.invoice.id,orderId:r.invoice.orderId,paymentId:r.paymentId};
    await finishSeaExpressInvoiceIntent(reference,staff,{outcome:"issued",invoiceNumber:"TEST123456",invoiceDate:new Date()});
    const before=structuredClone(memory.rows);await expect(kind==="void"?finance().invoices.void({id:1,reason:"QA"}):finance().invoices.allowance({invoiceId:1,reason:"QA",items:issueInput.items})).rejects.toMatchObject({code:"PRECONDITION_FAILED"});expect(memory.rows).toEqual(before);expect(mocks.issue).not.toHaveBeenCalled();assertNoLegacyWrites();
  });
});
describe("Finance non-V398 no repricing/delegation",()=>{
  it.each([{finalTotal:99},{mode:"sea_furniture",settlementVersion:398},{mode:"sea_express",settlementVersion:397}])("legacy paid replay unchanged %j",async breakdownJson=>{readyRow().breakdownJson=breakdownJson;warehousePayment("99").status="paid";const before=structuredClone(memory.rows);expect(await finance().payments.updateStatus({id:1,status:"paid"})).toMatchObject({success:true,skipped:true});expect(memory.rows).toEqual(before);assertNoEffects();});
  it("wallet_topup paid replay delegates without shipment transaction",async()=>{const p=warehousePayment("99");p.relatedType="wallet_topup";p.status="paid";mocks.db.withTransaction.mockImplementation(mocks.fail);expect(await finance().payments.updateStatus({id:1,status:"paid"})).toMatchObject({success:true,skipped:true});expect(mocks.db.withTransaction).not.toHaveBeenCalled();});
  it("historical invoice issue retains caller items/amount and original provider path",async()=>{readyRow().breakdownJson={finalTotal:99};mocks.issue.mockResolvedValue({code:0,invoice_number:"LEGACY"});mocks.db.createInvoice.mockResolvedValue(12);mocks.db.createActivityLog.mockResolvedValue(1);const input={...issueInput,orderId:"LEGACY",items:[{description:"家具理貨費",quantity:1,unitPrice:99,amount:99}]};expect(await finance().invoices.issue(input)).toMatchObject({success:true,invoiceId:12,invoiceNumber:"LEGACY"});expect(mocks.issue.mock.calls[0][0]).toMatchObject({orderId:"LEGACY",items:input.items});expect(mocks.db.createInvoice.mock.calls[0][0]).toMatchObject({totalAmount:"99"});expect(memory.rows.shipments[0].totalCost).toBe(516);});
});

describe("Finance shared mutex interleaving and exact replay",()=>{
  it("payment and transfer competing approvals commit once and autoInvoice once",async()=>{
    const r=await transferReservation();
    memory.calls=[];
    // Different mounted entry DTOs are different proof intents. The same key may
    // not bless both payload hashes; the loser must fail closed, not count as replay.
    const results=await Promise.allSettled([shipmentApprove(),bankApprove()]);
    expect(results.filter(row=>row.status==="fulfilled")).toHaveLength(1);
    const rejected=results.find(row=>row.status==="rejected");
    expect(rejected?.status==="rejected" && rejected.reason).toMatchObject({code:"CONFLICT"});
    expect(memory.rows.payments[0].status).toBe("paid");
    expect(memory.calls.filter(call=>call==="write:payments")).toHaveLength(1);
    expect(memory.calls.filter(call=>call==="lock:shipments:update").length).toBeGreaterThanOrEqual(4);
    await Promise.resolve();expect(mocks.auto).toHaveBeenCalledTimes(1);
  });
  it("competing invoice intents share shipment row when invoice list empty",async()=>{
    await paid();allowInvoiceProvider();
    const results=await Promise.allSettled([finance().invoices.issue(issueInput),finance().invoices.issue(issueInput)]);
    expect(results.filter(row=>row.status==="fulfilled")).toHaveLength(1);
    expect(memory.rows.invoices).toHaveLength(1);expect(mocks.issue).toHaveBeenCalledTimes(1);
  });
  it("canonical amount mutation before approval cannot use earlier unlocked record",async()=>{
    warehousePayment();let count=0;
    memory.afterRead=async table=>{if(table==="shipments"&&++count===2)memory.rows.payments[0].amount="1";};
    await expect(finance().payments.updateStatus({id:1,status:"paid"})).rejects.toMatchObject({code:"BAD_REQUEST"});
    expect(memory.rows.payments[0].status).toBe("pending");expect(mocks.auto).not.toHaveBeenCalled();
  });
  it("paid replay with valid original transfer evidence never calls autoInvoice again",async()=>{
    const r=await transferReservation();await bankApprove();await Promise.resolve();mocks.auto.mockClear();
    await expect(finance().payments.updateStatus({id:r.payment.id,status:"paid"})).rejects.toMatchObject({code:"PRECONDITION_FAILED"});
    expect(await bankApprove()).toMatchObject({success:true,operation:{outcome:"REPLAYED",applied:false}});
    expect(mocks.auto).not.toHaveBeenCalled();
  });
  it("retry foreign or null invoice owner rejected before provider",async()=>{
    await paid();const r=value(await reserveSeaExpressInvoice(target,staff));
    const reference:SeaInvoiceReference={...r.identity,invoiceId:r.invoice.id,orderId:r.invoice.orderId,paymentId:r.paymentId};
    await finishSeaExpressInvoiceIntent(reference,staff,{outcome:"not_sent",reason:"人工確認未送出"});
    for(const owner of [99,null]){memory.rows.invoices[0].userId=owner;await expect(finance().invoices.retry({id:1})).rejects.toMatchObject({code:"FORBIDDEN"});}
    expect(mocks.issue).not.toHaveBeenCalled();
  });
  it("foreign transfer routing cannot approve a different original transfer",async()=>{
    const r=await transferReservation();memory.rows.bank_transfers.push({id:99,paymentId:r.payment.id,userId:10,amount:"516.00",status:"pending"});
    await expect(finance().transfers.approve({id:99})).rejects.toThrow("IDENTITY_MISMATCH");expect(memory.rows.payments[0].status).toBe("pending");expect(mocks.auto).not.toHaveBeenCalled();
  });
  it("unmarked pending payment status update delegates original no-shipment paid mutation",async()=>{
    const p=warehousePayment("99");p.relatedType="furniture";mocks.db.updatePayment.mockResolvedValue(undefined);mocks.db.createActivityLog.mockResolvedValue(1);mocks.db.withTransaction.mockImplementation(mocks.fail);
    expect(await finance().payments.updateStatus({id:1,status:"failed"})).toMatchObject({success:true});
    expect(mocks.db.updatePayment).toHaveBeenCalledWith(1,{status:"failed",paymentDate:undefined});expect(mocks.db.withTransaction).not.toHaveBeenCalled();
  });
  it("historical invoice retry preserves original order key/items/total",async()=>{
    readyRow().breakdownJson={finalTotal:99};memory.rows.invoices.push({id:1,userId:10,shipmentId:1,orderId:"LEGACY-KEY",status:"error",totalAmount:"99",buyerIdentifier:"0000000000",items:[{description:"家具理貨费",quantity:1,unitPrice:99,amount:99}]});
    mocks.issue.mockResolvedValue({code:0,invoice_number:"LEGACY"});mocks.db.updateInvoice.mockResolvedValue(undefined);mocks.db.createActivityLog.mockResolvedValue(1);
    expect(await finance().invoices.retry({id:1})).toMatchObject({success:true,invoiceNumber:"LEGACY"});expect(mocks.issue.mock.calls[0][0]).toMatchObject({orderId:"LEGACY-KEY",items:memory.rows.invoices[0].items});expect(memory.rows.shipments[0].totalCost).toBe(516);
  });
});

describe("Finance ancillary financial writers and tax identity",()=>{
  it("V398 transfer reject requires controlled intent, never raw legacy mutation",async()=>{const r=await transferReservation();const before=structuredClone(memory.rows);await expect(finance().transfers.reject({id:r.transfer!.id,reason:"QA"})).rejects.toMatchObject({code:"PRECONDITION_FAILED"});expect(memory.rows).toEqual(before);expect(mocks.db.updateBankTransfer).not.toHaveBeenCalled();expect(mocks.auto).not.toHaveBeenCalled();});
  it.each(["MANUAL","BANK_TRANSFER"] as const)("%s guarded paid forwards single-shipment tax id/title after commit",async method=>{
    readyRow().taxId="12345678";readyRow().invoiceTitle="單筆企業抬頭";
    if(method==="MANUAL"){warehousePayment();}else{await transferReservation();}
    await shipmentApprove();
    await Promise.resolve();expect(mocks.auto).toHaveBeenCalledTimes(1);expect(mocks.auto.mock.calls[0][0]).toMatchObject({userId:10,shipmentId:1,amount:516,paymentMethod:"BANK_TRANSFER",overrideTaxId:"12345678",overrideInvoiceTitle:"單筆企業抬頭"});
  });
});
