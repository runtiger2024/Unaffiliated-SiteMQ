import { rbfAdvisoryLock, rbfRemoteSelection, rbfProofConditions, rbfShipmentCaller, rbfProofUrl } from "./RBF-recovery-helper";
// Dedicated final two-entry caller regression. Bounded fixture adapted from the read-only independent QA; no router/service guard mocked.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, getTableName, like, or, SQL, sql } from "drizzle-orm";
import { shipmentStatusEvents } from "../drizzle/schema";
import { PgDialect } from "drizzle-orm/pg-core";
import type { TrpcContext } from "/home/ubuntu/piggy-code-review/server/_core/context";
import type { ShipmentTx } from "/home/ubuntu/piggy-code-review/server/services/shipmentCompletion";
import { DEFAULT_RATE_CONFIG } from "/home/ubuntu/piggy-code-review/server/services/pricing";
import type { FinalShipmentPackedUnit } from "/home/ubuntu/piggy-code-review/server/services/seaExpressSettlement";

const mocks = vi.hoisted(() => {
  const fail = (..._args: unknown[]): never => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  const names = ['approveWalletTransaction', 'assignAdminRole', 'atomicAddBalance', 'atomicAddPoints', 'atomicDeductBalance', 'atomicDeductPoints', 'claimNextNotificationOutbox', 'claimPackage', 'completeWarehousePasswordChange', 'createActivityLog', 'createBankTransfer', 'createComment', 'createFurnitureOrder', 'createInvoice', 'createInvoiceAllowance', 'createLineBroadcast', 'createNews', 'createNote', 'createNotification', 'createPackage', 'createPackageBox', 'createPayment', 'createQuote', 'createRecipient', 'createReferralReward', 'createShipment', 'createShipmentBoxes', 'createTransaction', 'createUserExternalIdentity', 'deleteAdminRole', 'deleteComment', 'deleteFaq', 'deleteLineBroadcast', 'deleteLinePushTemplate', 'deleteMemberLevel', 'deleteNews', 'deleteNote', 'deletePackageBox', 'deleteRecipient', 'deleteServiceItem', 'deleteShipment', 'deleteUserById', 'ensureWarehousePasswordUser', 'evaluateUserLevel', 'exportAllShipments', 'exportUserDataAsCsv', 'generateMemberNo', 'getAdminBadgeCounts', 'getAdminDashboardStats', 'getAdminRoleById', 'getAdminUsersWithLine', 'getBankTransferById', 'getDb', 'getFurnitureOrderById', 'getInvoiceById', 'getInvoiceByOrderId', 'getInvoiceStats', 'getLineBroadcastById', 'getLineLinkedUsers', 'getLinePushTemplateByEvent', 'getMemberLevelByCode', 'getMemberLevelById', 'getNewsById', 'getNoteById', 'getOrCreateWallet', 'getPackageBoxesSummary', 'getPackageById', 'getPackagesByIds', 'getPaymentById', 'getPaymentByMerchantTradeNo', 'getPaymentByShipmentId', 'getQuoteById', 'getReferralNetwork', 'getReferralRewardSummary', 'getReferralShipmentRewardPointsTotal', 'getReferredByUser', 'getSettingByKey', 'getShipmentByAppRequestKey', 'getShipmentById', 'getShipmentPackages', 'getShipmentsByIds', 'getStaticContent', 'getTransactionById', 'getUserAdminRoles', 'getUserBadgeCounts', 'getUserByEmail', 'getUserByExternalIdentity', 'getUserById', 'getUserByLineId', 'getUserByMemberNo', 'getUserByOpenId', 'getUserByReferralCode', 'getUserLevelStats', 'getUserNoteLikes', 'getUserPermissions', 'getUserReferrerInfo', 'getUsersByIds', 'getWalletById', 'getWarehousePasswordUser', 'isWarehousePasswordUser', 'linkLineAccount', 'listActiveFaqs', 'listActivityLogs', 'listAdminRoleAssignments', 'listAdminRoles', 'listAllFaqs', 'listAllFurnitureOrders', 'listAllNews', 'listAllNotes', 'listAllPackages', 'listAllReferralRewards', 'listAllShipments', 'listAllTransactions', 'listBankTransfers', 'listComments', 'listFurnitureOrdersByUser', 'listInvoiceAllowances', 'listInvoices', 'listLineBroadcasts', 'listLinePushLogs', 'listLinePushTemplates', 'listMemberLevels', 'listNotifications', 'listPackageBoxes', 'listPackagesByUser', 'listPackagesWithUrl', 'listPayments', 'listPendingReviewPackages', 'listPublishedNews', 'listRecipientsByUser', 'listReferralRewards', 'listServiceItems', 'listSettings', 'listShipmentBoxes', 'listShipmentBoxesByShipmentIds', 'listShipmentStatusEvents', 'listShipmentsByUser', 'listTransactions', 'listUsers', 'markAllNotificationsRead', 'markNotificationOutboxRetry', 'markNotificationOutboxSent', 'markNotificationOutboxSkipped', 'markNotificationRead', 'mustChangeWarehousePassword', 'recoverExpiredNotificationOutboxLeases', 'removeAdminRole', 'reserveNextShipmentNumber', 'searchUnclaimedPackages', 'searchUserByKeyword', 'toggleNoteLike', 'touchUserExternalIdentity', 'unlinkLineAccount', 'updateBankTransfer', 'updateFurnitureOrder', 'updateInvoice', 'updateLineBroadcast', 'updateNews', 'updateNote', 'updatePackage', 'updatePackageBox', 'updatePayment', 'updateRecipient', 'updateReferralReward', 'updateShipment', 'updateTransaction', 'updateUserProfile', 'upsertAdminRole', 'upsertFaq', 'upsertLinePushTemplate', 'upsertMemberLevel', 'upsertServiceItem', 'upsertSetting', 'upsertStaticContent', 'upsertUser', 'withTransaction', "getPaymentById", "getPaymentByMerchantTradeNo", "updatePayment", "createBankTransfer", "getBankTransferById", "updateBankTransfer", "createInvoice", "getInvoiceById", "updateInvoice", "listAllTransactions", "getTransactionById", "updateTransaction", "getWalletById", "listInvoices", "createInvoiceAllowance", "listInvoiceAllowances", "getInvoiceStats", "listPayments", "listBankTransfers", "listReferralRewards", "updateReferralReward", "listAllReferralRewards", "getReferralNetwork", "getUserReferrerInfo", "getReferredByUser", "getDb", "withTransaction", "getPackagesByIds", "getUserById", "getOrCreateWallet", "atomicDeductBalance", "atomicDeductPoints", "createTransaction", "getSettingByKey", "getMemberLevelByCode", "createNotification", "createPayment", "getAdminUsersWithLine", "createShipment", "getShipmentById", "getShipmentsByIds", "getUsersByIds", "listShipmentsByUser", "listAllShipments", "exportAllShipments", "deleteShipment", "updateShipment", "getShipmentPackages", "updatePackage", "listRecipientsByUser", "atomicAddBalance", "atomicAddPoints", "getPaymentByShipmentId", "listServiceItems", "reserveNextShipmentNumber", "createShipmentBoxes", "listShipmentBoxes", "listShipmentBoxesByShipmentIds", "listShipmentStatusEvents", "getUserPermissions", "createActivityLog", "createReferralReward", "getReferralShipmentRewardPointsTotal", "upsertSetting", "createQuote", "getQuoteById"];
  return { fail, db: Object.fromEntries(names.map(name => [name, vi.fn<(...args: unknown[]) => Promise<unknown>>(fail)])), pool: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), provider: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), issue: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), gateway: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), auto: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), query: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), refund: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail), storage: vi.fn<(...args: unknown[]) => Promise<unknown>>(fail) };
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
vi.mock("/home/ubuntu/piggy-code-review/server/services/ecpay", () => ({ createPaymentOrder: mocks.gateway, verifyCallback: mocks.fail, creditCardRefund: mocks.refund }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/ecpay.ts", () => ({ createPaymentOrder: mocks.gateway, verifyCallback: mocks.fail, creditCardRefund: mocks.refund }));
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
import { AsyncLocalStorage } from "node:async_hooks";
vi.mock("/home/ubuntu/piggy-code-review/server/db/content", () => ({ listContentReports:mocks.fail,resolveContentReport:mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/db/content.ts", () => ({ listContentReports:mocks.fail,resolveContentReport:mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/db/packages", () => ({ findForecastedByTrackingNumber:mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/db/packages.ts", () => ({ findForecastedByTrackingNumber:mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/email", () => ({ sendEmail:mocks.fail,buildAdminResetPasswordHtml:mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/email.ts", () => ({ sendEmail:mocks.fail,buildAdminResetPasswordHtml:mocks.fail }));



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
  scope = new AsyncLocalStorage<number>();
  nextTxId = 0;
  lockEvidence: Array<{txId:number;table:string;mode:string;sql:string;params:unknown[];ids:unknown[]}> = [];
  txEvidence: Array<{txId:number;event:"queued"|"entered"|"commit"|"rollback"|"exit"}> = [];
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
    // Already present in the V414 baseline eligibility reader. Evaluate ONLY
    // the reviewed parent-scoped shape, including SQL LIKE '_' wildcards/nulls.
    const intentSql = '("shipment_status_events"."shipmentId" = $1 and ("shipment_status_events"."action" = $2 or "shipment_status_events"."dedupeKey" like $3))';
    if (query.sql === intentSql) {
      if (query.params.length !== 3 || !Number.isSafeInteger(query.params[0]) || query.params[1] !== "SEA_FINANCIAL_INTENT" || query.params[2] !== "sea_fin_%") throw new Error(`UNSUPPORTED_SQL:${query.sql}`);
      return row.shipmentId === query.params[0] && (row.action === query.params[1] || typeof row.dedupeKey === "string" && /^sea.fin.[\s\S]*$/.test(row.dedupeKey));
    }
    // Do not accidentally short-circuit an unknown OR/LIKE clause to success.
    if (/\bor\b|\blike\b/i.test(query.sql)) throw new Error(`UNSUPPORTED_SQL:${query.sql}`);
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
      for: (mode: string) => { if (!this.active || !["share", "update"].includes(mode)) throw new Error("MOCK_LOCK_OUTSIDE_TRANSACTION"); this.calls.push(`lock:${name}:${mode}`);
        const txId = this.scope.getStore();
        if (!txId || !condition) throw new Error("MOCK_EXACT_TRANSACTION_LOCK_REQUIRED");
        const query = dialect.sqlToQuery(condition);
        this.lockEvidence.push({txId,table:name,mode,sql:query.sql,params:structuredClone(query.params),ids:this.rows[name].filter(row=>this.matches(row,condition)).map(row=>row.id)});
        return chain; },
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
    const txId = ++this.nextTxId; this.txEvidence.push({txId,event:"queued"});
    let release = () => {};
    const prior = this.tail; this.tail = new Promise<void>(resolve => { release = resolve; }); await prior;
    this.txEvidence.push({txId,event:"entered"}); this.beforeCallback?.(); const before = structuredClone(this.rows); this.active = true;
    try { const result = await this.scope.run(txId,()=>fn(this as unknown as ShipmentTx)); this.commits++; this.txEvidence.push({txId,event:"commit"}); return result; }
    catch (error) { this.rows = before; this.rollbacks++; this.txEvidence.push({txId,event:"rollback"}); throw error; }
    finally { this.active = false; this.txEvidence.push({txId,event:"exit"}); release(); }
  }
}
let memory: MemoryTx;
let settings: Record<string, unknown>;
const root = router({ shipments: shipmentsRouter, payment: paymentRouter, admin: router({ shipments: adminShipmentsRouter }) });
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
  for (const f of [mocks.provider,mocks.pool,mocks.issue,mocks.gateway,mocks.auto,mocks.query,mocks.refund,mocks.storage]) f.mockReset().mockImplementation(mocks.fail); memory = new MemoryTx();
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
vi.mock("/home/ubuntu/piggy-code-review/server/storage", () => ({ storagePut: mocks.storage, testCloudinaryConnection: mocks.fail }));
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

import { readFileSync } from "node:fs";
import { approveSeaCallback } from "./services/seaExpressProviderCallbacks";
import type { Payment } from "../drizzle/schema";
const receiptInput = { transferId: 1, imageBase64: "dGVzdA==", fileName: "proof.jpg" };
type Entry = "refund" | "receipt";
function action(entry: Entry, member = 10) { return entry === "refund" ? caller(false, member).payment.refund({ paymentId: 1, amount: 1 }) : caller(false, member).payment.uploadTransferReceipt(receiptInput); }
function evidence(label: string, minimum = 1) {
  const locks = memory.lockEvidence.filter(e => e.table === "shipments" && e.mode === "update");
  expect(locks.length).toBeGreaterThanOrEqual(minimum);
  for (const lock of locks) { expect(lock.sql).toBe('"shipments"."id" = $1'); expect(lock.params).toEqual([1]); expect(lock.ids).toEqual([1]); expect(lock.txId).toBeGreaterThan(0); }
  console.log("FINAL_TWO_ENTRY_SHARED_SHIPMENT_LOCK", JSON.stringify({ label, locks, transactions: memory.txEvidence }));
}
function clearEvidence() { memory.calls = []; memory.lockEvidence = []; memory.txEvidence = []; }
function noEffects() {
  for (const mock of [mocks.pool, mocks.provider, mocks.issue, mocks.gateway, mocks.auto, mocks.query, mocks.refund, mocks.storage]) expect(mock).not.toHaveBeenCalled();
  for (const name of ["updatePayment", "updateBankTransfer", "updateShipment", "createPayment", "createBankTransfer", "atomicAddBalance", "atomicDeductBalance"]) expect(mocks.db[name]).not.toHaveBeenCalled();
  expect(memory.calls.filter(c => c.startsWith("write:"))).toEqual([]);
}
async function reject(entry: Entry, code: string, message?: string, member = 10, parent = true) {
  const before = structuredClone(memory.rows);
  await expect(action(entry, member)).rejects.toMatchObject({ code, ...(message ? { message: expect.stringContaining(message) } : {}) });
  expect(memory.rows).toEqual(before); noEffects(); if (parent) evidence(entry);
}
function seed(entry: Entry, amount = "1") {
  memory.rows.payments = [{ id: 1, userId: 10, relatedType: "shipment", relatedId: 1, amount, status: "pending", paymentMethod: entry === "refund" ? "credit_card" : "transfer", paymentGateway: entry === "refund" ? "ecpay" : "transfer", merchantTradeNo: "PERSISTED_HOSTILE", paymentDate: null, refundAmount: null, ecpayTradeNo: entry === "refund" ? "MOCK_TRADE" : null }];
  memory.rows.bank_transfers = entry === "receipt" ? [{ id: 1, userId: 10, paymentId: 1, amount, status: "pending" }] : [];
}
async function hostile(entry: Entry, confirmed = false) { await draft(); if (confirmed) await confirm(); setupGeneric(); seed(entry, confirmed ? "516" : "1"); clearEvidence(); }
async function canonicalTransfer() { await draft(); await confirm(); setupGeneric(); await caller().payment.createTransfer({ relatedType: "shipment", relatedId: 1, amount: 516 }); clearEvidence(); }

describe("V398 bounded intent SQL evaluator compatibility", () => {
  const intent = (id = 1, action = "SEA_FINANCIAL_INTENT", pattern = "sea_fin_%") => and(eq(shipmentStatusEvents.shipmentId, id), or(eq(shipmentStatusEvents.action, action), like(shipmentStatusEvents.dedupeKey, pattern)))!;
  it.each([
    [{shipmentId:1,action:"SEA_FINANCIAL_INTENT",dedupeKey:null},true],
    [{shipmentId:1,action:"OTHER",dedupeKey:"sea_fin_payment_1"},true],
    [{shipmentId:1,action:null,dedupeKey:"seaXfinY"},true],
    [{shipmentId:1,action:"OTHER",dedupeKey:"unrelated"},false],
    [{shipmentId:1,action:null,dedupeKey:null},false],
    [{shipmentId:2,action:"SEA_FINANCIAL_INTENT",dedupeKey:"sea_fin_payment_1"},false],
  ] as const)("evaluates scoped row %# without flattening OR", (row, expected) => expect(memory.matches(row, intent())).toBe(expected));
  it("rejects unreviewed pattern/action/OR even when a parent condition is false", () => {
    for (const predicate of [intent(1,"OTHER"),intent(1,"%"),sql`(${shipmentStatusEvents.shipmentId} = ${1} or ${shipmentStatusEvents.action} = ${"SEA_FINANCIAL_INTENT"})`]) expect(() => memory.matches({shipmentId:2},predicate)).toThrow("UNSUPPORTED_SQL");
  });
});

describe("V398 last two writers: real caller provider-before-guard regressions", () => {
  it.each(["refund", "receipt"] as const)("%s pending persisted hostile payment refuses before provider/mutation", async entry => { await hostile(entry); mocks.refund.mockResolvedValue({ mock: true }); mocks.storage.mockResolvedValue({ url: "https://example.invalid/proof" }); await reject(entry, "PRECONDITION_FAILED"); });
  it.each(["refund", "receipt"] as const)("%s own rows cannot operate foreign shipment", async entry => { await hostile(entry, true); memory.rows.shipments[0].userId = 99; await reject(entry, "FORBIDDEN", "SEA_SHIPMENT_OWNER_MISMATCH"); });
  it.each(["refund", "receipt"] as const)("%s foreign member rejected before provider", async entry => { await hostile(entry, true); await reject(entry, "FORBIDDEN", undefined, 99, false); });
  it.each(["refund", "receipt"] as const)("%s confirmed canonical old row still requires controlled new flow", async entry => { await hostile(entry, true); await reject(entry, "PRECONDITION_FAILED", entry === "refund" ? "SEA_CONTROLLED_REFUND_INTENT_REQUIRED" : "SEA_RECEIPT_UPLOAD_USE_SHIPMENT_SUBMIT_PROOF"); });
  it.each(["refund", "receipt"] as const)("%s measured marker without trusted packing remains closed", async entry => { await hostile(entry, true); delete asRecord(memory.rows.shipments[0].breakdownJson).packingVerification; await reject(entry, "PRECONDITION_FAILED"); });
  it.each(["refund", "receipt"] as const)("%s persistent wrong payment amount cannot reach provider", async entry => { await hostile(entry, true); memory.rows.payments[0].amount = "1"; await reject(entry, "BAD_REQUEST", "SEA_CANONICAL_AMOUNT_MISMATCH"); });
  it.each(["refund", "receipt"] as const)("%s changed source ownership cannot reach provider", async entry => { await hostile(entry, true); memory.rows.packages[0].userId = 99; await reject(entry, "CONFLICT"); });
  it.each(["refund", "receipt"] as const)("%s multiple payment identity is rejected", async entry => { await hostile(entry, true); memory.rows.payments.push({ ...memory.rows.payments[0], id: 2 }); await reject(entry, "CONFLICT", "SEA_LEGACY_PAYMENT_IDENTITY_MISMATCH"); });
  it.each(["refund", "receipt"] as const)("%s stale unlocked merchant identity is not authorization", async entry => {
    await hostile(entry, true); const before = structuredClone(memory.rows);
    memory.beforeCallback = () => { memory.rows.payments[0].merchantTradeNo = "CHANGED_UNDER_LOCK"; memory.beforeCallback = undefined; };
    await expect(action(entry)).rejects.toMatchObject({ code: "CONFLICT", message: "SEA_LEGACY_PAYMENT_IDENTITY_MISMATCH" });
    before.payments[0].merchantTradeNo = "CHANGED_UNDER_LOCK"; expect(memory.rows).toEqual(before); noEffects(); evidence(entry);
  });
  it.each(["owner", "amount", "paymentId", "duplicate", "gateway"])("receipt rejects %s transfer identity under parent lock", async mode => {
    await hostile("receipt", true);
    if (mode === "owner") memory.rows.bank_transfers[0].userId = 99;
    if (mode === "amount") memory.rows.bank_transfers[0].amount = "1";
    if (mode === "paymentId") { const original = structuredClone(memory.rows.bank_transfers[0]); mocks.db.getBankTransferById.mockResolvedValue(original); memory.rows.bank_transfers[0].paymentId = 999; }
    if (mode === "duplicate") memory.rows.bank_transfers.push({ ...memory.rows.bank_transfers[0], id: 2 });
    if (mode === "gateway") memory.rows.payments[0].paymentGateway = "ecpay";
    await reject("receipt", mode === "owner" ? "FORBIDDEN" : mode === "amount" ? "BAD_REQUEST" : "CONFLICT", undefined, 10, mode !== "owner");
  });
  it("receipt with own transfer but foreign payment owner refuses after locked recheck", async () => { await hostile("receipt", true); memory.rows.payments[0].userId = 99; await reject("receipt", "CONFLICT", "SEA_PAYMENT_IDENTITY_MISMATCH"); });
  it("trusted canonical paid V398 credit payment is not a new refund feature", async () => {
    await draft(); await confirm(); setupGeneric(); mocks.gateway.mockImplementation(async () => ({ html: "MOCK" }));
    await caller().payment.createEcpayOrder({ relatedType: "shipment", relatedId: 1, amount: 516, paymentMethod: "credit_card", itemName: "CLIENT", returnUrl: "https://example.invalid" });
    const payment = structuredClone(memory.rows.payments[0]) as unknown as Payment;
    await approveSeaCallback(payment, "ecpay", payment.merchantTradeNo, "MOCK_TRADE", 516);
    expect(memory.rows.payments[0]).toMatchObject({ status: "paid", amount: "516", ecpayTradeNo: "MOCK_TRADE" });
    expect(memory.rows.shipment_status_events.some(e => e.action === "SEA_FINANCIAL_INTENT" && asRecord(e.metadata).state === "PAID")).toBe(true);
    mocks.gateway.mockClear(); clearEvidence(); await reject("refund", "PRECONDITION_FAILED", "SEA_CONTROLLED_REFUND_INTENT_REQUIRED");
  });
  it("reserved canonical transfer rejects old upload but actual shipment proof succeeds", async () => {
    await canonicalTransfer(); await reject("receipt", "PRECONDITION_FAILED", "SEA_RECEIPT_UPLOAD_USE_SHIPMENT_SUBMIT_PROOF"); clearEvidence();
    const before = structuredClone(memory.rows);
    const rawMember = root.createCaller({user:{id:10,role:"user"},req:{headers:{}},res:{}} as unknown as TrpcContext);
    for (const url of ["https://example.invalid/proof", "https://res.cloudinary.com/another-cloud/image/upload/v1/proof.jpg"]) {
      const {operationKey,...conditions} = rbfProofConditions(memory.rows,"shipmentId",1,Number(memory.rows.shipments[0].revision),"rbf_invalid_url_1");
      await expect(rawMember.shipments.submitProof({id:1,proofUrl:url,submissionKey:operationKey,...conditions})).rejects.toMatchObject({code:"BAD_REQUEST",message:"請使用系統上傳的圖片"});
      expect(memory.rows).toEqual(before);
    }
    await caller().shipments.submitProof({ id: 1, proofUrl: rbfProofUrl });
    expect(memory.rows.shipments[0]).toMatchObject({ status: "AWAITING_REVIEW", paymentProof: rbfProofUrl, totalCost: 516 });
    expect(memory.rows.payments[0]).toMatchObject({ status: "pending", amount: "516" }); expect(memory.rows.bank_transfers[0]).toMatchObject({ status: "pending", amount: "516.00" });
    expect(mocks.db.updateShipment).not.toHaveBeenCalled(); expect(mocks.storage).not.toHaveBeenCalled(); evidence("legal-reserved-shipment-submitProof");
  });
  it("warehouse canonical payment without transfer still permits existing shipment proof", async () => { await draft(); await confirm(); setupGeneric(); clearEvidence(); await caller().shipments.submitProof({ id: 1, proofUrl: rbfProofUrl }); expect(memory.rows.shipments[0].status).toBe("AWAITING_REVIEW"); expect(memory.rows.payments[0].status).toBe("pending"); evidence("legal-warehouse-shipment-submitProof"); });
  it("confirmation and both last writer guards lock identical shipment SQL/id", async () => {
    await draft(); await confirm(); const confirmLocks = structuredClone(memory.lockEvidence.filter(e => e.table === "shipments" && e.mode === "update"));
    setupGeneric(); seed("refund", "516"); clearEvidence(); await reject("refund", "PRECONDITION_FAILED"); const refundLocks = structuredClone(memory.lockEvidence.filter(e => e.table === "shipments"));
    seed("receipt", "516"); clearEvidence(); await reject("receipt", "PRECONDITION_FAILED");
    for (const lock of [...confirmLocks, ...refundLocks, ...memory.lockEvidence.filter(e => e.table === "shipments")]) expect({ sql: lock.sql, params: lock.params, ids: lock.ids, mode: lock.mode }).toEqual({ sql: '"shipments"."id" = $1', params: [1], ids: [1], mode: "update" });
  });
  it("App and website proof entries never use refused payment upload", async () => {
    const web = readFileSync("/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Shipments.tsx", "utf8"); const app = readFileSync("/home/ubuntu/piggy-mobile-full/src/api/client.ts", "utf8"); const appScreen = readFileSync("/home/ubuntu/piggy-mobile-full/app/shipments.tsx", "utf8"); const adapter = readFileSync("/home/ubuntu/piggy-code-review/server/appApiRoute.ts", "utf8");
    const panel = readFileSync("/home/ubuntu/piggy-code-review/client/src/lib/v402WS/components.tsx", "utf8");
    const appPanel = readFileSync("/home/ubuntu/piggy-mobile-full/src/shipping/MLPaymentProof.tsx", "utf8");
    const rest = readFileSync("/home/ubuntu/piggy-code-review/server/services/v402CentralProof.ts", "utf8");
    expect(web).toContain("<ShipmentProofPanel"); expect(panel).toContain("trpc.shipments.submitProof.useMutation");
    expect(panel).toContain("attempt.current.submit(uploaded.url, input => mutation.mutateAsync(input))");
    expect(app).toContain("`/api/v1/shipments/${id}/proof`"); expect(appScreen).toContain('pathname: "/shipment-detail"');
    expect(appPanel).toContain("appData.submitShipmentProof"); expect(adapter).toContain("submitV402CentralProof"); expect(adapter).toContain("caller.submitProof(proof");
    expect(rest).toContain("submissionKey: body.submissionKey, expectedRevision: body.expectedRevision, expectedProofEventId: body.expectedProofEventId");
    for (const source of [web, panel, appPanel, appScreen]) expect(source).not.toContain("uploadTransferReceipt");
    await draft(); await confirm(); setupGeneric();
    const { createProofAttempt } = await import("../client/src/lib/v402WS/state");
    const conditions = {id:1,expectedRevision:Number(memory.rows.shipments[0].revision),expectedProofEventId:null,canSubmitProof:true,paymentMethod:"TRANSFER",packingPending:false};
    const attempt = createProofAttempt(conditions,"rbf_web_proof_1",{accountId:10,epoch:1},() => true);
    const write = vi.fn(input => root.createCaller({user:{id:10,role:"user"},req:{headers:{}},res:{}} as unknown as TrpcContext).shipments.submitProof(input));
    expect(await attempt.submit(rbfProofUrl,write)).toBe(true); expect(attempt.state).toBe("succeeded");
    expect(write).toHaveBeenCalledWith({id:1,proofUrl:rbfProofUrl,submissionKey:"rbf_web_proof_1",expectedRevision:2,expectedProofEventId:null});
    expect(memory.rows.shipments[0].status).toBe("AWAITING_REVIEW"); expect(memory.rows.payments[0].status).toBe("pending");
    expect(await attempt.submit(rbfProofUrl,write)).toBe(false); expect(write).toHaveBeenCalledTimes(1);
  });
  it("clean environment and unsupported DB/provider fail closed", () => { expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined(); expect(() => mocks.db.atomicDeductPoints()).toThrow("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); expect(() => mocks.pool()).toThrow("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); expect(() => memory.matches({ id: 1 }, new SQL([]))).toThrow("UNSUPPORTED_SQL"); expect(() => mocks.storage()).toThrow("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); });
});

describe("last writer scoped non-V398 legacy delegation (no repricing)", () => {
  const legacySnapshots = [{ finalTotal: 99 }, { mode: "sea_furniture", settlementVersion: 398 }, { mode: "sea_express", settlementVersion: 397 }];
  it.each(legacySnapshots)("refund preserves other-mode shipment %j", async breakdownJson => {
    await hostile("refund"); memory.rows.shipments[0].breakdownJson = breakdownJson; const before = structuredClone(memory.rows.shipments); mocks.refund.mockResolvedValue({ mock: true });
    await expect(action("refund")).resolves.toMatchObject({ success: true, result: { mock: true } }); expect(mocks.refund).toHaveBeenCalledWith("PERSISTED_HOSTILE", "MOCK_TRADE", 1); expect(mocks.db.updatePayment).toHaveBeenCalledWith(1, { refundAmount: "1", status: "refunded" }); expect(memory.rows.shipments).toEqual(before); expect(memory.rows.payments[0].amount).toBe("1");
  });
  it.each(legacySnapshots)("receipt preserves other-mode shipment %j", async breakdownJson => {
    await hostile("receipt"); memory.rows.shipments[0].breakdownJson = breakdownJson; const before = structuredClone(memory.rows.shipments); mocks.storage.mockImplementation(async () => { expect(memory.scope.getStore()).toBeUndefined(); return { url: "https://example.invalid/legacy" }; });
    await expect(action("receipt")).resolves.toEqual({ url: "https://example.invalid/legacy" }); expect(mocks.storage).toHaveBeenCalledTimes(1); expect(mocks.db.updateBankTransfer).toHaveBeenCalledWith(1, { receiptImageUrl: "https://example.invalid/legacy", status: "reviewing" }); expect(memory.rows.shipments).toEqual(before); expect(memory.rows.bank_transfers[0].amount).toBe("1");
  });
  it.each(["wallet_topup", "furniture"] as const)("%s both old entries delegate without shipment transaction", async relatedType => {
    setupGeneric(); seed("refund"); memory.rows.payments[0].relatedType = relatedType; memory.rows.payments[0].relatedId = 7; mocks.db.withTransaction.mockImplementation(mocks.fail); mocks.refund.mockResolvedValue({ mock: true }); await action("refund"); expect(mocks.refund).toHaveBeenCalledTimes(1);
    seed("receipt"); memory.rows.payments[0].relatedType = relatedType; memory.rows.payments[0].relatedId = 7; mocks.storage.mockResolvedValue({ url: "https://example.invalid/legacy" }); await action("receipt"); expect(mocks.storage).toHaveBeenCalledTimes(1); expect(mocks.db.withTransaction).not.toHaveBeenCalled(); expect(memory.rows.payments[0].amount).toBe("1");
  });
  it("legacy standalone transfer with no paymentId keeps old upload", async () => { setupGeneric(); memory.rows.bank_transfers = [{ id: 1, userId: 10, paymentId: null, amount: "99", status: "pending" }]; mocks.storage.mockResolvedValue({ url: "https://example.invalid/legacy" }); await action("receipt"); expect(mocks.db.getPaymentById).not.toHaveBeenCalled(); expect(mocks.storage).toHaveBeenCalledTimes(1); expect(mocks.db.withTransaction).not.toHaveBeenCalled(); });
});
