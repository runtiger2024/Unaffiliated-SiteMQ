import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
import {getTableName,SQL} from "drizzle-orm";
import {PgDialect,pgTable,integer} from "drizzle-orm/pg-core";
import type {TrpcContext} from "./_core/context";
import type {ShipmentTx} from "./services/shipmentCompletion";
import {cashWalletOperations} from "../drizzle/cashWalletSchema";
import {type Shipment,type Payment} from "../drizzle/schema";
import {readShipmentCashFundingTx} from "./services/cashWalletFunding";
const mocks = vi.hoisted(() => {
  const fail = (..._args: unknown[]): never => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  const names = ['approveWalletTransaction', 'assignAdminRole', 'atomicAddBalance', 'atomicAddPoints', 'atomicDeductBalance', 'atomicDeductPoints', 'claimNextNotificationOutbox', 'claimPackage', 'completeWarehousePasswordChange', 'createActivityLog', 'createBankTransfer', 'createComment', 'createFurnitureOrder', 'createInvoice', 'createInvoiceAllowance', 'createLineBroadcast', 'createNews', 'createNote', 'createNotification', 'createPackage', 'createPackageBox', 'createPayment', 'createQuote', 'createRecipient', 'createReferralReward', 'createShipment', 'createShipmentBoxes', 'createTransaction', 'createUserExternalIdentity', 'deleteAdminRole', 'deleteComment', 'deleteFaq', 'deleteLineBroadcast', 'deleteLinePushTemplate', 'deleteMemberLevel', 'deleteNews', 'deleteNote', 'deletePackageBox', 'deleteRecipient', 'deleteServiceItem', 'deleteShipment', 'deleteUserById', 'ensureWarehousePasswordUser', 'evaluateUserLevel', 'exportAllShipments', 'exportUserDataAsCsv', 'generateMemberNo', 'getAdminBadgeCounts', 'getAdminDashboardStats', 'getAdminRoleById', 'getAdminUsersWithLine', 'getBankTransferById', 'getDb', 'getFurnitureOrderById', 'getInvoiceById', 'getInvoiceByOrderId', 'getInvoiceStats', 'getLineBroadcastById', 'getLineLinkedUsers', 'getLinePushTemplateByEvent', 'getMemberLevelByCode', 'getMemberLevelById', 'getNewsById', 'getNoteById', 'getOrCreateWallet', 'getPackageBoxesSummary', 'getPackageById', 'getPackagesByIds', 'getPaymentById', 'getPaymentByMerchantTradeNo', 'getPaymentByShipmentId', 'getQuoteById', 'getReferralNetwork', 'getReferralRewardSummary', 'getReferralShipmentRewardPointsTotal', 'getReferredByUser', 'getSettingByKey', 'getShipmentByAppRequestKey', 'getShipmentById', 'getShipmentPackages', 'getShipmentsByIds', 'getStaticContent', 'getTransactionById', 'getUserAdminRoles', 'getUserBadgeCounts', 'getUserByEmail', 'getUserByExternalIdentity', 'getUserById', 'getUserByLineId', 'getUserByMemberNo', 'getUserByOpenId', 'getUserByReferralCode', 'getUserLevelStats', 'getUserNoteLikes', 'getUserPermissions', 'getUserReferrerInfo', 'getUsersByIds', 'getWalletById', 'getWarehousePasswordUser', 'isWarehousePasswordUser', 'linkLineAccount', 'listActiveFaqs', 'listActivityLogs', 'listAdminRoleAssignments', 'listAdminRoles', 'listAllFaqs', 'listAllFurnitureOrders', 'listAllNews', 'listAllNotes', 'listAllPackages', 'listAllReferralRewards', 'listAllShipments', 'listAllTransactions', 'listBankTransfers', 'listComments', 'listFurnitureOrdersByUser', 'listInvoiceAllowances', 'listInvoices', 'listLineBroadcasts', 'listLinePushLogs', 'listLinePushTemplates', 'listMemberLevels', 'listNotifications', 'listPackageBoxes', 'listPackagesByUser', 'listPackagesWithUrl', 'listPayments', 'listPendingReviewPackages', 'listPublishedNews', 'listRecipientsByUser', 'listReferralRewards', 'listServiceItems', 'listSettings', 'listShipmentBoxes', 'listShipmentBoxesByShipmentIds', 'listShipmentStatusEvents', 'listShipmentsByUser', 'listTransactions', 'listUsers', 'markAllNotificationsRead', 'markNotificationOutboxRetry', 'markNotificationOutboxSent', 'markNotificationOutboxSkipped', 'markNotificationRead', 'mustChangeWarehousePassword', 'recoverExpiredNotificationOutboxLeases', 'removeAdminRole', 'reserveNextShipmentNumber', 'searchUnclaimedPackages', 'searchUserByKeyword', 'toggleNoteLike', 'touchUserExternalIdentity', 'unlinkLineAccount', 'updateBankTransfer', 'updateFurnitureOrder', 'updateInvoice', 'updateLineBroadcast', 'updateNews', 'updateNote', 'updatePackage', 'updatePackageBox', 'updatePayment', 'updateRecipient', 'updateReferralReward', 'updateShipment', 'updateTransaction', 'updateUserProfile', 'upsertAdminRole', 'upsertFaq', 'upsertLinePushTemplate', 'upsertMemberLevel', 'upsertServiceItem', 'upsertSetting', 'upsertStaticContent', 'upsertUser', 'withTransaction', "getPaymentById", "getPaymentByMerchantTradeNo", "updatePayment", "createBankTransfer", "getBankTransferById", "updateBankTransfer", "createInvoice", "getInvoiceById", "updateInvoice", "listAllTransactions", "getTransactionById", "updateTransaction", "getWalletById", "listInvoices", "createInvoiceAllowance", "listInvoiceAllowances", "getInvoiceStats", "listPayments", "listBankTransfers", "listReferralRewards", "updateReferralReward", "listAllReferralRewards", "getReferralNetwork", "getUserReferrerInfo", "getReferredByUser", "getDb", "withTransaction", "getPackagesByIds", "getUserById", "getOrCreateWallet", "atomicDeductBalance", "atomicDeductPoints", "createTransaction", "getSettingByKey", "getMemberLevelByCode", "createNotification", "createPayment", "getAdminUsersWithLine", "createShipment", "getShipmentById", "getShipmentsByIds", "getUsersByIds", "listShipmentsByUser", "listAllShipments", "exportAllShipments", "deleteShipment", "updateShipment", "getShipmentPackages", "updatePackage", "listRecipientsByUser", "atomicAddBalance", "atomicAddPoints", "getPaymentByShipmentId", "listServiceItems", "reserveNextShipmentNumber", "createShipmentBoxes", "listShipmentBoxes", "listShipmentBoxesByShipmentIds", "listShipmentStatusEvents", "getUserPermissions", "createActivityLog", "createReferralReward", "getReferralShipmentRewardPointsTotal", "upsertSetting", "createQuote", "getQuoteById"];
  return { fail, db: Object.fromEntries(names.map(name => [name, vi.fn(fail)])), pool: vi.fn(fail), provider: vi.fn(fail), issue: vi.fn(fail), gateway: vi.fn(fail), auto: vi.fn(fail), query: vi.fn(fail), refund: vi.fn(fail), storage: vi.fn(fail) };
});
vi.mock("./db", () => mocks.db);
vi.mock("./db.ts", () => mocks.db);
vi.mock("./db/shipments", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("./db/shipments.ts", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("pg", () => ({ Pool: mocks.pool, default: { Pool: mocks.pool } }));
vi.mock("drizzle-orm/node-postgres", () => ({ drizzle: mocks.fail }));
vi.mock("./_core/env", () => ({ ENV: {} }));
vi.mock("./_core/env.ts", () => ({ ENV: {} }));
vi.mock("./_core/sdk", () => ({ sdk: {} }));
vi.mock("./linePush", () => ({ sendLinePush: mocks.provider, writePushLog: mocks.provider, getSiteUrl: mocks.provider }));
vi.mock("./linePush.ts", () => ({ sendLinePush: mocks.provider, writePushLog: mocks.provider, getSiteUrl: mocks.provider }));
vi.mock("./services/ecpay", () => ({ createPaymentOrder: mocks.gateway, verifyCallback: mocks.fail, creditCardRefund: mocks.refund }));
vi.mock("./services/ecpay.ts", () => ({ createPaymentOrder: mocks.gateway, verifyCallback: mocks.fail, creditCardRefund: mocks.refund }));
vi.mock("./services/newebpay", () => ({ createNewebpayOrder: mocks.gateway, createNewebpayFormHtml: mocks.gateway }));
vi.mock("./services/newebpay.ts", () => ({ createNewebpayOrder: mocks.gateway, createNewebpayFormHtml: mocks.gateway }));
vi.mock("./services/sinopac", () => ({ createSinopacOrder: mocks.gateway, querySinopacPayment: mocks.query, getSinopacConfig: mocks.fail }));
vi.mock("./services/sinopac.ts", () => ({ createSinopacOrder: mocks.gateway, querySinopacPayment: mocks.query, getSinopacConfig: mocks.fail }));
vi.mock("./services/autoInvoice", () => ({ autoIssueShipmentInvoice: mocks.auto, autoIssueTopupInvoice: mocks.fail }));
vi.mock("./services/autoInvoice.ts", () => ({ autoIssueShipmentInvoice: mocks.auto, autoIssueTopupInvoice: mocks.fail }));
vi.mock("./services/clientFeatureFlags", () => ({ getClientPaymentFeatureFlags: async () => ({ walletEnabled: true, ecpayEnabled: true, newebpayEnabled: true, sinopacEnabled: true }) }));
import {shipmentsRouter} from "./routers/shipments";
import {shipmentsRouter as adminShipmentsRouter} from "./routers/admin/shipments";
import {router} from "./_core/trpc";
import {AsyncLocalStorage} from "node:async_hooks";
import {DEFAULT_RATE_CONFIG} from "./services/pricing";
import {BFSqlite} from "./v402-bf-sqlite-adapter";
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
  // Legacy fixtures have no cash funding. Only the real table and canonical SELECT
  // are admitted; no cash write, fake paid receipt, or missing-table fallback.
  readonly cashTable = getTableName(cashWalletOperations);
  rows: Record<string, Row[]> = { packages: [], shipments: [], warehouses: [{ id: 1, code: "TEST", name: "測試倉", recipient: "TEST", phone: "TEST", postalCode: "", address: "測試", isActive: true }], shipment_boxes: [], shipment_status_events: [], payments: [], invoices: [], payment_proof_events: [],system_settings: [{key:"cloudinary_cloud_name",value:"bf-fixture"}],notification_outbox: [],activity_logs: [], bank_transfers: [], notifications: [], users: [{id:10,lineUserId:null}] };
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
  table(table: Table) { const name = getTableName(table); if (table === cashWalletOperations) return name; if (name === this.cashTable || !Object.hasOwn(this.rows, name)) throw new Error(`UNSUPPORTED_TABLE:${name}`); return name; }
  matches(row: Row, condition?: SQL): boolean {
    if (!condition) return true;
    const query = dialect.sqlToQuery(condition);
    if (query.sql === '("shipment_status_events"."shipmentId" = $1 and ("shipment_status_events"."action" = $2 or "shipment_status_events"."dedupeKey" like $3))') {
      if (query.params.length !== 3 || query.params[1] !== "SEA_FINANCIAL_INTENT" || query.params[2] !== "sea_fin_%") throw new Error("UNSUPPORTED_INTENT_PARAMS");
      return normalize(row.shipmentId) === normalize(query.params[0]) && (row.action === "SEA_FINANCIAL_INTENT" || typeof row.dedupeKey === "string" && /^sea[\s\S]fin[\s\S][\s\S]*$/.test(row.dedupeKey));
    }
    const expression = query.sql.startsWith("(") && query.sql.endsWith(")") ? query.sql.slice(1, -1) : query.sql;
    const clauses = expression.split(/\s+and\s+/i);
    return clauses.every(raw => {
      const clause = raw.trim();
      const equal = /^"[^"]+"\."([^"]+)" = \$(\d+)$/.exec(clause);
      if (equal) return normalize(row[equal[1] === "settingKey" ? "key" : equal[1]]) === normalize(query.params[Number(equal[2]) - 1]);
      const isNull = /^"[^"]+"\."([^"]+)" is null$/i.exec(clause);
      if (isNull) return row[isNull[1]] === null;
      const includes = /^"[^"]+"\."([^"]+)" in \(([^)]+)\)$/i.exec(clause);
      if (includes) return includes[2].split(",").some(part => { const parameter = /^\s*\$(\d+)\s*$/.exec(part); if (!parameter) throw new Error("UNSUPPORTED_IN_SQL"); return normalize(row[includes[1]]) === normalize(query.params[Number(parameter[1]) - 1]); });
      throw new Error(`UNSUPPORTED_SQL:${clause}`);
    });
  }
  select(projection?: Row) {
    let name = "", condition: SQL | undefined, limit: number | undefined, ordering: unknown[] = [];
    const chain = {
      from: (table: Table) => { name = this.table(table); return chain; },
      where: (sql: SQL) => { condition = sql; return chain; },
      orderBy: (...args: unknown[]) => { ordering = args; return chain; },
      limit: (n: number) => { limit = n; return chain; },
      for: (mode: string) => { if (name === this.cashTable) throw new Error("MOCK_CASH_FIXTURE_READ_ONLY"); if (!this.active || !["share", "update"].includes(mode)) throw new Error("MOCK_LOCK_OUTSIDE_TRANSACTION"); this.calls.push(`lock:${name}:${mode}`);
        const txId = this.scope.getStore();
        if (!txId || !condition) throw new Error("MOCK_EXACT_TRANSACTION_LOCK_REQUIRED");
        const query = dialect.sqlToQuery(condition);
        this.lockEvidence.push({txId,table:name,mode,sql:query.sql,params:structuredClone(query.params),ids:this.rows[name].filter(row=>this.matches(row,condition)).map(row=>row.id)});
        return chain; },
      then: (resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(async () => {
        this.calls.push(`read:${name}`);
        if (name === this.cashTable) {
          const query = condition && dialect.sqlToQuery(condition);
          if (!query || projection || limit !== undefined ||
            query.sql !== '("cash_wallet_operations"."shipment_id" = $1 and "cash_wallet_operations"."kind" in ($2, $3))' ||
            query.params.length !== 3 || !Number.isSafeInteger(query.params[0]) || Number(query.params[0]) < 1 ||
            query.params[1] !== "SHIPMENT_APPLY" || query.params[2] !== "SHIPMENT_RELEASE" ||
            ordering.length !== 2 || ordering.some((part, index) => !(part instanceof SQL) || dialect.sqlToQuery(part).sql !== `"cash_wallet_operations"."${index === 0 ? "created_at" : "id"}" asc`))
            throw new Error("UNSUPPORTED_CASH_FIXTURE_SELECT");
          await this.afterRead?.(name);
          return [];
        }
        const rows = structuredClone(this.rows[name].filter(row => this.matches(row, condition)).slice(0, limit));
        await this.afterRead?.(name);
        return structuredClone(projection ? rows.map(row => Object.fromEntries(Object.keys(projection).map(key => [key, row[key]]))) : rows);
      }).then(resolve, reject),
    };
    return chain;
  }
  mutation(name: string, apply: () => Row[]) {
    if (name === this.cashTable) throw new Error("MOCK_CASH_FIXTURE_READ_ONLY");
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
    if (name === this.cashTable) throw new Error("MOCK_CASH_FIXTURE_READ_ONLY");
    return { values: (values: Row | Row[]) => this.mutation(name, () => {
      let id = Math.max(0, ...this.rows[name].map(row => Number(row.id))) + 1;
      const created = (Array.isArray(values) ? values : [values]).map(row => ({ id: id++, revision: 1, createdAt: at, updatedAt: at, deliveredAt: null, completedAt: null, invoiceNumber: null, invoiceDate: null, invoiceStatus: null, paymentProofUploadedAt: null, transactionId: null, ...structuredClone(row) }));
      this.rows[name].push(...created); return created;
    }) };
  }
  update(table: Table) {
    const name = this.table(table);
    if (name === this.cashTable) throw new Error("MOCK_CASH_FIXTURE_READ_ONLY");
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
const root = router({ shipments: shipmentsRouter, admin: router({ shipments: adminShipmentsRouter }) });
function caller(admin = false, memberId = 10) {
  const ctx = { user: { id: admin ? 90 : memberId, role: admin ? "admin" : "user", email: "qa@example.invalid" } as TrpcContext["user"], req: { headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] } satisfies TrpcContext;
  return root.createCaller(ctx);
}
beforeEach(()=>{
 memory=new MemoryTx();for(const m of Object.values(mocks.db))m.mockReset().mockImplementation(mocks.fail);
 mocks.db.getDb.mockResolvedValue(memory);mocks.db.withTransaction.mockImplementation((fn:any)=>memory.transaction(fn));mocks.db.getAdminUsersWithLine.mockResolvedValue([]);mocks.db.getUserPermissions.mockResolvedValue([]);mocks.auto.mockReset().mockResolvedValue(undefined);
 mocks.db.getShipmentById.mockImplementation((id:any)=>Promise.resolve(structuredClone(memory.rows.shipments.find(r=>r.id === id) ?? null)));
 memory.rows.shipments=[{id:1,userId:10,status:"PENDING_PAYMENT",revision:1,paymentMethod:"TRANSFER",paymentProof:null,paymentProofUploadedAt:null,totalCost:400,completedAt:null,invoiceNumber:null,invoiceStatus:null,transactionId:null,createdAt:at,updatedAt:at,deliveredAt:null,warehouseId:1,packageCount:1,shipmentNo:"BF-001",breakdownJson:null}];
 memory.rows.packages=[{id:1,userId:10,warehouseId:1,shipmentId:1,status:"SHIPPED",sourceOrderId:null,sourceOrderItemId:null}];
 memory.rows.payments=[{id:1,userId:10,relatedType:"shipment",relatedId:1,amount:"400.00",status:"pending",paymentMethod:"transfer",paymentDate:null,refundAmount:null,merchantTradeNo:"TRANSFER-BF-001"}];
});
afterEach(()=>{
 expect(memory.calls).not.toContain("write:cash_wallet_operations");
 expect(memory.lockEvidence.some(lock=>lock.table === "cash_wallet_operations")).toBe(false);
});
const proof="https://res.cloudinary.com/bf-fixture/image/upload/proof.jpg";
const submit=(key="submit_001",rev=1,eventId:number|null=null)=>({id:1,proofUrl:proof,submissionKey:key,expectedRevision:rev,expectedProofEventId:eventId});
describe("BF actual shipment router locked proof",()=>{
 it("submit and replay keep one same-tx history and no repeated LINE",async()=>{const a=await caller().shipments.submitProof(submit());const b=await caller().shipments.submitProof(submit());expect(a.operation.outcome).toBe("APPLIED");expect(b.operation.outcome).toBe("REPLAYED");expect(memory.rows.payment_proof_events).toHaveLength(1);expect(memory.rows.payments[0].status).toBe("pending");const locks=memory.lockEvidence.filter(l=>l.txId === 1);expect(locks[0].table).toBe("shipments");expect(locks.some(l=>l.table === "payments")).toBe(true);expect(memory.txEvidence.some(e=>e.txId===1&&e.event==="commit")).toBe(true);});
 it("rejection only resets proof, preserves original image and no refund",async()=>{const a=await caller().shipments.submitProof(submit());const r=await caller(true).admin.shipments.updateStatus({id:1,status:"PENDING_PAYMENT",proofReview:{operationKey:"reject_001",expectedRevision:2,expectedProofEventId:a.proofEventId!,reasonCode:"UNREADABLE",customerReason:"請重新拍攝清晰憑證"}});expect(r.operation.outcome).toBe("APPLIED");expect(memory.rows.shipments[0].paymentProof).toBeNull();expect(memory.rows.payments[0].status).toBe("pending");expect(memory.rows.payment_proof_events.map(e=>e.eventType)).toEqual(["SUBMITTED","REJECTED"]);expect(memory.rows.payment_proof_events[0].proofUrl).toBe(proof);expect(mocks.db.atomicAddBalance).not.toHaveBeenCalled();});
 it("old null and wrong revision cannot review a newer round",async()=>{await caller().shipments.submitProof(submit());await expect(caller(true).admin.shipments.updateStatus({id:1,status:"PENDING",proofReview:{operationKey:"approve_001",expectedRevision:2,expectedProofEventId:null}})).rejects.toMatchObject({code:"CONFLICT"});expect(memory.rows.payment_proof_events).toHaveLength(1);expect(mocks.auto).not.toHaveBeenCalled();});
 it("history insert failure rolls status and proof back",async()=>{memory.failAt="payment_proof_events";await expect(caller().shipments.submitProof(submit())).rejects.toThrow("MOCK_WRITE_FAILED");expect(memory.rows.shipments[0].status).toBe("PENDING_PAYMENT");expect(memory.rows.shipments[0].paymentProof).toBeNull();expect(memory.rollbacks).toBe(1);});
 it("same key changed payload conflicts and foreign user denied",async()=>{await caller().shipments.submitProof(submit());await expect(caller().shipments.submitProof({...submit(),proofUrl:proof+"?changed=1"})).rejects.toMatchObject({code:"CONFLICT"});await expect(caller(false,11).shipments.submitProof(submit())).rejects.toMatchObject({code:"NOT_FOUND"});});
 it("generic batch status cannot bypass finance CAS",async()=>{await caller().shipments.submitProof(submit());mocks.db.getShipmentsByIds.mockResolvedValue(memory.rows.shipments);mocks.db.createActivityLog.mockResolvedValue(undefined);const r=await caller(true).admin.shipments.batchUpdateStatus({ids:[1],status:"PENDING"});expect(r.updated).toBe(0);expect(memory.rows.payments[0].status).toBe("pending");});
 it("explicit start review writes once; public progress GET is read only and history is owner safe",async()=>{const a=await caller().shipments.submitProof(submit());const f={id:1,operationKey:"start_review_001",expectedRevision:2,expectedProofEventId:a.proofEventId!};expect((await caller(true).admin.shipments.startProofReview(f)).operation.outcome).toBe("APPLIED");expect((await caller(true).admin.shipments.startProofReview(f)).operation.outcome).toBe("REPLAYED");const before=structuredClone(memory.rows),calls=memory.calls.length;const r=await caller().shipments.paymentProgress({id:1});expect(r.displayState).toBe("REVIEWING");expect(r.history.map(e=>e.eventType)).toEqual(["SUBMITTED","REVIEW_STARTED"]);expect(r.submittedAt).toBe(r.history[0].originalSubmittedAt);expect(JSON.stringify(r)).not.toMatch(/operationKey|requestHash|actorUserId|start_review_001/);expect(memory.rows).toEqual(before);expect(memory.calls.slice(calls).some(c=>c.startsWith("write:"))).toBe(false);await expect(caller(false,11).shipments.paymentProgress({id:1})).rejects.toMatchObject({code:"NOT_FOUND"});expect(memory.rows).toEqual(before);});
 it("actual public detail strips nested internal source/staff/box notes and foreign reads stop before histories",async()=>{Object.assign(memory.rows.shipments[0],{adminNote:"PRIVATE_TOKEN",appRequestKey:"PRIVATE_TOKEN",sourceOrderId:5,sourceOrderItemId:8,completedBy:90,completedByRole:"STAFF"});mocks.db.getShipmentPackages.mockResolvedValue([{...memory.rows.packages[0],note:"PRIVATE_TOKEN",warehouseRemark:"PRIVATE_TOKEN",claimProof:"PRIVATE_TOKEN",sourceOrderId:5,sourceOrderItemId:8}]);mocks.db.listShipmentBoxes.mockResolvedValue([{id:1,shipmentId:1,shipmentBoxNo:"BF-BOX",remark:"PRIVATE_TOKEN"}]);mocks.db.listShipmentStatusEvents.mockResolvedValue([{id:1,shipmentId:1,userId:10,status:"CUSTOMS_INSPECTION",previousStatus:"PROCESSING",action:"STATUS_CHANGE",createdAt:at,source:"PRIVATE_TOKEN",reason:"PRIVATE_TOKEN",actorUserId:90,metadata:{publicReasonCode:"CUSTOMS_RANDOM_INSPECTION",private:"PRIVATE_TOKEN"}}]);const before=structuredClone(memory.rows);const r=await caller().shipments.getById({id:1});expect(JSON.stringify(r)).not.toContain("PRIVATE_TOKEN");expect(r.completion).toMatchObject({completedBy:null,completedByRole:null});expect(r.shipmentBoxes[0].remark).toBeNull();expect(r.packages[0]).toMatchObject({sourceOrderId:null,sourceOrderItemId:null});expect(r.statusEvents[0].publicReasonCode).toBe("CUSTOMS_RANDOM_INSPECTION");expect(memory.rows).toEqual(before);expect(memory.calls.some(c=>c.startsWith("write:"))).toBe(false);mocks.db.getShipmentPackages.mockClear();await expect(caller(false,11).shipments.getById({id:1})).rejects.toMatchObject({code:"NOT_FOUND"});expect(mocks.db.getShipmentPackages).not.toHaveBeenCalled();});
 it("actual public list safe DTO hides source keys and staff while keeping owner scope and null unknown fee",async()=>{const db=new BFSqlite();mocks.db.getDb.mockResolvedValue(db.db);db.rows.shipments=[{id:1,userId:10,status:"PENDING_PAYMENT",revision:1,shipmentNo:"BF-001",createdAt:"2026-11-01T00:00:00Z",updatedAt:"2026-11-01T00:00:00Z",totalCost:null,note:"PRIVATE_TOKEN",adminNote:"PRIVATE_TOKEN",sourceOrderId:5,sourceOrderItemId:8,appRequestKey:"PRIVATE_TOKEN",completionRequestKey:"PRIVATE_TOKEN",completedBy:90,completedByRole:"STAFF",breakdownJson:{metadata:{private:"PRIVATE_TOKEN"},sourceManifest:"PRIVATE_TOKEN",items:[{name:"既有費用",amount:null,note:"PRIVATE_TOKEN"}]}},{id:2,userId:11,status:"PENDING_PAYMENT",createdAt:"2026-11-01T00:00:00Z"}];const r=await caller().shipments.list({page:1,limit:20});expect(r.total).toBe(1);expect(r.data.map(s=>s.id)).toEqual([1]);expect(r.data[0].totalCost).toBeNull();expect(JSON.stringify(r)).not.toContain("PRIVATE_TOKEN");expect(r.data[0]).toMatchObject({sourceOrderId:null,sourceOrderItemId:null,completionRequestKey:null,completedBy:null,completedByRole:null,appRequestKey:null});expect(db.calls.every(c=>/^select/i.test(c.sql))).toBe(true);});
 it("actual admin waiting route sorts full filtered set, latest submitted round, stable ties and unknown last",async()=>{const db=new BFSqlite();mocks.db.getDb.mockResolvedValue(db.db);for(let id=1;id<=65;id++)db.rows.shipments.push({id,userId:10,warehouseId:1,shipmentNo:`BF-${id}`,recipientName:"測試",status:"AWAITING_REVIEW",paymentProof:proof,paymentProofUploadedAt:"2026-11-03T00:00:00Z",createdAt:"2026-11-10T00:00:00Z",updatedAt:"2026-11-11T00:00:00Z"});db.rows.shipments.push({id:66,userId:10,status:"PENDING_PAYMENT",shipmentNo:"BF-66",paymentProof:null});db.rows.payment_proof_events=[{id:1,shipmentId:65,eventType:"SUBMITTED",originalSubmittedAt:"2026-11-01T00:00:00Z"},{id:2,shipmentId:65,eventType:"REVIEW_STARTED",originalSubmittedAt:"2026-11-15T00:00:00Z"},{id:3,shipmentId:64,eventType:"SUBMITTED",originalSubmittedAt:"2026-11-01T00:00:00Z"},{id:4,shipmentId:63,eventType:"SUBMITTED",originalSubmittedAt:"2026-10-01T00:00:00Z"},{id:5,shipmentId:63,eventType:"SUBMITTED",originalSubmittedAt:"2026-11-04T00:00:00Z"},{id:6,shipmentId:62,eventType:"SUBMITTED",originalSubmittedAt:null},{id:7,shipmentId:61,eventType:"SUBMITTED",originalSubmittedAt:"2099-01-01T00:00:00Z"}];const first=await caller(true).admin.shipments.list({page:1,limit:20,sort:"waiting_oldest",status:"AWAITING_REVIEW",search:"BF-",hasProof:true});expect(first.total).toBe(65);expect(first.data.slice(0,3).map(s=>s.id)).toEqual([64,65,1]);const last=await caller(true).admin.shipments.list({page:4,limit:20,sort:"waiting_oldest",status:"AWAITING_REVIEW",search:"BF-",hasProof:true});expect(last.data.map(s=>s.id)).toEqual([59,60,63,61,62]);expect(last.data.slice(-2).map(s=>s.waitingAgeSeconds)).toEqual([null,null]);expect(db.calls.some(c=>/ASC NULLS LAST, "shipments"\."id" asc/.test(c.sql))).toBe(true);expect(db.calls.every(c=>/^select/i.test(c.sql))).toBe(true);});
});

describe("legacy proof NONE cash fixture stays read only and fail closed",()=>{
 const funding=()=>readShipmentCashFundingTx(memory as unknown as ShipmentTx,memory.rows.shipments[0] as Shipment,memory.rows.payments as Payment[]);
 it("runs the real funding reader with original status events and no cash operations",async()=>{
  memory.rows.shipment_status_events=[{id:1,shipmentId:1,userId:10,action:"STATUS_CHANGE",status:"PENDING_PAYMENT",createdAt:at},{id:2,shipmentId:2,userId:11,action:"CASH_APPLIED",createdAt:at}];
  const before=structuredClone(memory.rows);
  expect(await funding()).toEqual({kind:"NONE",feeCents:"40000",transferCents:"40000"});
  expect(memory.calls).toEqual(["read:cash_wallet_operations","read:shipment_status_events"]);
  expect(memory.rows).toEqual(before);
  expect(memory.rows.payments[0].status).toBe("pending");
 });
 it("does not hide same-shipment orphan cash status evidence",async()=>{
  memory.rows.shipment_status_events=[{id:1,shipmentId:1,userId:10,action:"CASH_APPLIED",createdAt:at}];
  const before=structuredClone(memory.rows);
  await expect(funding()).rejects.toThrow("CASH_FUNDING_EVIDENCE_INVALID");
  expect(memory.rows).toEqual(before);
 });
 it("rejects cash writes, noncanonical SELECT, alias tables and every unknown table",async()=>{
  expect(()=>memory.insert(cashWalletOperations)).toThrow("MOCK_CASH_FIXTURE_READ_ONLY");
  expect(()=>memory.update(cashWalletOperations)).toThrow("MOCK_CASH_FIXTURE_READ_ONLY");
  expect(()=>memory.mutation("cash_wallet_operations",()=>[])).toThrow("MOCK_CASH_FIXTURE_READ_ONLY");
  await expect(Promise.resolve(memory.select().from(cashWalletOperations))).rejects.toThrow("UNSUPPORTED_CASH_FIXTURE_SELECT");
  expect(()=>memory.select().from(pgTable("cash_wallet_operations",{id:integer("id")}))).toThrow("UNSUPPORTED_TABLE:cash_wallet_operations");
  expect(()=>memory.select().from(pgTable("unknown_cash_table",{id:integer("id")}))).toThrow("UNSUPPORTED_TABLE:unknown_cash_table");
  expect(memory.calls.some(call=>call.startsWith("write:"))).toBe(false);
 });
});
