import { beforeEach,describe,expect,it,vi } from "vitest";
import {getTableName,SQL} from "drizzle-orm";
import {PgDialect} from "drizzle-orm/pg-core";
import type {TrpcContext} from "./_core/context";
import type {ShipmentTx} from "./services/shipmentCompletion";
const mocks = vi.hoisted(() => {
  const fail = (..._args: unknown[]): never => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  const names = ['approveWalletTransaction', 'assignAdminRole', 'atomicAddBalance', 'atomicAddPoints', 'atomicDeductBalance', 'atomicDeductPoints', 'claimNextNotificationOutbox', 'claimPackage', 'completeWarehousePasswordChange', 'createActivityLog', 'createBankTransfer', 'createComment', 'createFurnitureOrder', 'createInvoice', 'createInvoiceAllowance', 'createLineBroadcast', 'createNews', 'createNote', 'createNotification', 'createPackage', 'createPackageBox', 'createPayment', 'createQuote', 'createRecipient', 'createReferralReward', 'createShipment', 'createShipmentBoxes', 'createTransaction', 'createUserExternalIdentity', 'deleteAdminRole', 'deleteComment', 'deleteFaq', 'deleteLineBroadcast', 'deleteLinePushTemplate', 'deleteMemberLevel', 'deleteNews', 'deleteNote', 'deletePackageBox', 'deleteRecipient', 'deleteServiceItem', 'deleteShipment', 'deleteUserById', 'ensureWarehousePasswordUser', 'evaluateUserLevel', 'exportAllShipments', 'exportUserDataAsCsv', 'generateMemberNo', 'getAdminBadgeCounts', 'getAdminDashboardStats', 'getAdminRoleById', 'getAdminUsersWithLine', 'getBankTransferById', 'getDb', 'getFurnitureOrderById', 'getInvoiceById', 'getInvoiceByOrderId', 'getInvoiceStats', 'getLineBroadcastById', 'getLineLinkedUsers', 'getLinePushTemplateByEvent', 'getMemberLevelByCode', 'getMemberLevelById', 'getNewsById', 'getNoteById', 'getOrCreateWallet', 'getPackageBoxesSummary', 'getPackageById', 'getPackagesByIds', 'getPaymentById', 'getPaymentByMerchantTradeNo', 'getPaymentByShipmentId', 'getQuoteById', 'getReferralNetwork', 'getReferralRewardSummary', 'getReferralShipmentRewardPointsTotal', 'getReferredByUser', 'getSettingByKey', 'getShipmentByAppRequestKey', 'getShipmentById', 'getShipmentPackages', 'getShipmentsByIds', 'getStaticContent', 'getTransactionById', 'getUserAdminRoles', 'getUserBadgeCounts', 'getUserByEmail', 'getUserByExternalIdentity', 'getUserById', 'getUserByLineId', 'getUserByMemberNo', 'getUserByOpenId', 'getUserByReferralCode', 'getUserLevelStats', 'getUserNoteLikes', 'getUserPermissions', 'getUserReferrerInfo', 'getUsersByIds', 'getWalletById', 'getWarehousePasswordUser', 'isWarehousePasswordUser', 'linkLineAccount', 'listActiveFaqs', 'listActivityLogs', 'listAdminRoleAssignments', 'listAdminRoles', 'listAllFaqs', 'listAllFurnitureOrders', 'listAllNews', 'listAllNotes', 'listAllPackages', 'listAllReferralRewards', 'listAllShipments', 'listAllTransactions', 'listBankTransfers', 'listComments', 'listFurnitureOrdersByUser', 'listInvoiceAllowances', 'listInvoices', 'listLineBroadcasts', 'listLinePushLogs', 'listLinePushTemplates', 'listMemberLevels', 'listNotifications', 'listPackageBoxes', 'listPackagesByUser', 'listPackagesWithUrl', 'listPayments', 'listPendingReviewPackages', 'listPublishedNews', 'listRecipientsByUser', 'listReferralRewards', 'listServiceItems', 'listSettings', 'listShipmentBoxes', 'listShipmentBoxesByShipmentIds', 'listShipmentStatusEvents', 'listShipmentsByUser', 'listTransactions', 'listUsers', 'markAllNotificationsRead', 'markNotificationOutboxRetry', 'markNotificationOutboxSent', 'markNotificationOutboxSkipped', 'markNotificationRead', 'mustChangeWarehousePassword', 'recoverExpiredNotificationOutboxLeases', 'removeAdminRole', 'reserveNextShipmentNumber', 'searchUnclaimedPackages', 'searchUserByKeyword', 'toggleNoteLike', 'touchUserExternalIdentity', 'unlinkLineAccount', 'updateBankTransfer', 'updateFurnitureOrder', 'updateInvoice', 'updateLineBroadcast', 'updateNews', 'updateNote', 'updatePackage', 'updatePackageBox', 'updatePayment', 'updateRecipient', 'updateReferralReward', 'updateShipment', 'updateTransaction', 'updateUserProfile', 'upsertAdminRole', 'upsertFaq', 'upsertLinePushTemplate', 'upsertMemberLevel', 'upsertServiceItem', 'upsertSetting', 'upsertStaticContent', 'upsertUser', 'withTransaction', "getPaymentById", "getPaymentByMerchantTradeNo", "updatePayment", "createBankTransfer", "getBankTransferById", "updateBankTransfer", "createInvoice", "getInvoiceById", "updateInvoice", "listAllTransactions", "getTransactionById", "updateTransaction", "getWalletById", "listInvoices", "createInvoiceAllowance", "listInvoiceAllowances", "getInvoiceStats", "listPayments", "listBankTransfers", "listReferralRewards", "updateReferralReward", "listAllReferralRewards", "getReferralNetwork", "getUserReferrerInfo", "getReferredByUser", "getDb", "withTransaction", "getPackagesByIds", "getUserById", "getOrCreateWallet", "atomicDeductBalance", "atomicDeductPoints", "createTransaction", "getSettingByKey", "getMemberLevelByCode", "createNotification", "createPayment", "getAdminUsersWithLine", "createShipment", "getShipmentById", "getShipmentsByIds", "getUsersByIds", "listShipmentsByUser", "listAllShipments", "exportAllShipments", "deleteShipment", "updateShipment", "getShipmentPackages", "updatePackage", "listRecipientsByUser", "atomicAddBalance", "atomicAddPoints", "getPaymentByShipmentId", "listServiceItems", "reserveNextShipmentNumber", "createShipmentBoxes", "listShipmentBoxes", "listShipmentBoxesByShipmentIds", "listShipmentStatusEvents", "getUserPermissions", "createActivityLog", "createReferralReward", "getReferralShipmentRewardPointsTotal", "upsertSetting", "createQuote", "getQuoteById"];
  // Dynamic DB seam only: real routers/services retain their production types.
  return { fail, db: Object.fromEntries(names.map(name => [name, vi.fn<(...args: any[]) => Promise<any>>(async () => fail())])), pool: vi.fn(fail), provider: vi.fn(fail), issue: vi.fn(fail), gateway: vi.fn(fail), auto: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => fail()), query: vi.fn(fail), refund: vi.fn(fail), storage: vi.fn<(key: string, data: Buffer, mime: string) => Promise<{ key: string; url: string }>>(async () => fail()) };
});
vi.mock("/home/ubuntu/piggy-code-review/server/db", () => mocks.db);
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => mocks.db);
vi.mock("/home/ubuntu/piggy-code-review/server/db/shipments", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/db/shipments.ts", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("pg", () => ({ Pool: mocks.pool, default: { Pool: mocks.pool } }));
vi.mock("drizzle-orm/node-postgres", () => ({ drizzle: mocks.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/env", () => ({ ENV: {} }));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/env.ts", () => ({ ENV: {} }));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/sdk", () => ({ sdk: { authenticateRequest: async () => ({ id:10, openId:"offline:10", role:"user", isActive:true }) } }));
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
vi.mock("/home/ubuntu/piggy-code-review/server/services/clientFeatureFlags", () => ({ getClientPaymentFeatureFlags: async () => ({ walletEnabled: false, ecpayEnabled: false, newebpayEnabled: false, sinopacEnabled: false }) }));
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
  table(table: Table) { const name = getTableName(table); if (!Object.hasOwn(this.rows, name)) throw new Error(`UNSUPPORTED_TABLE:${name}`); return name; }
  matches(row: Row, condition?: SQL): boolean {
    if (!condition) return true;
    const query = dialect.sqlToQuery(condition);
    const expression = query.sql.startsWith("(") && query.sql.endsWith(")") ? query.sql.slice(1, -1) : query.sql;
    // Exact readProofFinancialRows predicate only; '_' is one SQL LIKE character,
    // not a literal underscore. Do not generalize this to arbitrary OR/LIKE SQL.
    if (expression === '"shipment_status_events"."shipmentId" = $1 and ("shipment_status_events"."action" = $2 or "shipment_status_events"."dedupeKey" like $3)') {
      if (query.params.length !== 3 || query.params[1] !== "SEA_FINANCIAL_INTENT" || query.params[2] !== "sea_fin_%") throw new Error("UNSUPPORTED_PROOF_INTENT_SQL");
      return normalize(row.shipmentId) === normalize(query.params[0]) && (row.action === query.params[1] || typeof row.dedupeKey === "string" && /^sea[\s\S]fin[\s\S][\s\S]*$/.test(row.dedupeKey));
    }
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
  async execute(query: SQL) {
    const q=dialect.sqlToQuery(query);
    if(!this.active) throw new Error("PC_LOCK_OUTSIDE_TX:"+q.sql);
    if(q.sql === "SELECT pg_advisory_xact_lock(hashtext('runpiggy.remote-delivery-settings.v389'))") this.calls.push("config_lock");
    else if(q.sql === "SELECT pg_advisory_xact_lock(hashtext($1))" && q.params.length === 1 && /^v402:shipment-create:[1-9]\d*:[A-Za-z0-9_-]{8,128}$/.test(String(q.params[0]))) this.calls.push(`create_lock:${q.params[0]}`);
    else throw new Error("PC_UNKNOWN_SQL:"+q.sql);
    return [];
  }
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
const root = router({ shipments: shipmentsRouter, admin: router({ shipments: adminShipmentsRouter }) });
function caller(admin = false, memberId = 10) {
  const ctx = { user: { id: admin ? 90 : memberId, openId: `offline:${admin ? 90 : memberId}`, role: admin ? "admin" : "user", isActive: true, email: "qa@example.invalid", invoiceEmail: null } as TrpcContext["user"], req: { headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] } satisfies TrpcContext;
  return root.createCaller(ctx);
}
beforeEach(()=>{
 mocks.storage.mockReset(); mocks.storage.mockImplementation(async(key:string)=>({key,url:`https://res.cloudinary.com/bf-fixture/image/upload/v1/${key}`}));
 memory=new MemoryTx();for(const m of Object.values(mocks.db))m.mockReset().mockImplementation(mocks.fail);
 mocks.db.getDb.mockResolvedValue(memory);mocks.db.withTransaction.mockImplementation((fn:any)=>memory.transaction(fn));mocks.db.getAdminUsersWithLine.mockResolvedValue([]);mocks.db.getUserPermissions.mockResolvedValue([]);mocks.auto.mockReset().mockResolvedValue(undefined);
 mocks.db.getShipmentById.mockImplementation((id:any)=>Promise.resolve(structuredClone(memory.rows.shipments.find(r=>r.id === id) ?? null)));
 memory.rows.shipments=[{id:1,userId:10,status:"PENDING_PAYMENT",revision:1,paymentMethod:"TRANSFER",paymentProof:null,paymentProofUploadedAt:null,totalCost:400,completedAt:null,invoiceNumber:null,invoiceStatus:null,transactionId:null,createdAt:at,updatedAt:at,deliveredAt:null,warehouseId:1,packageCount:1,shipmentNo:"BF-001",breakdownJson:null}];
 memory.rows.packages=[{id:1,userId:10,warehouseId:1,shipmentId:1,status:"SHIPPED",sourceOrderId:null,sourceOrderItemId:null}];
 memory.rows.payments=[{id:1,userId:10,relatedType:"shipment",relatedId:1,amount:"400.00",status:"pending",paymentMethod:"transfer",paymentDate:null,refundAmount:null,merchantTradeNo:"TRANSFER-BF-001"}];
});

import { Router } from "express";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { TRPCError } from "@trpc/server";
import { z, ZodError } from "zod";
import * as delivery from "./services/v402CentralDelivery";
import * as centralProof from "./services/v402CentralProof";
import * as invoiceProjection from "../shared/invoiceReview";
import * as operationRejection from "./services/v414OperationRejection";
import * as invoiceEmail from "./services/v414InvoiceEmail";
import { remoteSettingsRevision } from "./services/remoteDeliverySettings";
import { normalizeRateConfig } from "./services/pricing";
import { calculateConfirmedSeaSettlement, createSeaSettlementContext } from "./services/seaExpressSettlement";
import { proofPayloadHash } from "./services/paymentProofHistory";
import { shipmentCompletionInputSchema } from "../shared/shipmentCompletion";
import { seaPackingReplayFields } from "../shared/seaExpressPacking";
vi.mock("/home/ubuntu/piggy-code-review/server/storage",()=>({storagePut:mocks.storage,toCloudinaryPublicId:(key:string)=>key.replace(/\.[^/.]+$/,"")}));
function loadApp(member: unknown = {id:10,role:"user",isActive:true,openId:"offline:10",email:"qa@example.invalid",invoiceEmail:null}) {
 const module={exports:{} as any};
 const imports:Record<string,unknown>={
  express:{Router},"@trpc/server":{TRPCError},"../shared/shipmentCompletion":{shipmentCompletionInputSchema},"../shared/seaExpressPacking":{seaPackingReplayFields},
  "./_core/sdk":{sdk:{authenticateRequest:async()=>member}},"./_core/appJwt":{verifyAppAccessToken:mocks.fail},"./db":{...mocks.db,appProfileStore:{update:mocks.fail}},
  "./routers/shipments":{shipmentsRouter},"./routers/notifications":{},"./routers/onboarding":{},"./routers/operationResults":{},"./routers/recipients":{},"./routers/wallet":{},"./routers/packages":{},
  "./services/notificationChannels":{},nanoid:{nanoid:mocks.fail},"./linePush":{sendLinePush:mocks.provider},"./services/appPaymentHandoff":{},"./storage":{storagePut:mocks.storage},
  "./services/clientFeatureFlags":{getClientPaymentFeatureFlags:async()=>({walletEnabled:false,ecpayEnabled:false,newebpayEnabled:false,sinopacEnabled:false})},
  "./services/companyInvoice":{normalizeCompanyInvoiceDetails:()=>({taxId:"",invoiceTitle:""})},"./services/appPackageUpdateInput":{},"../shared/invoiceReview":invoiceProjection,"./services/v402CentralProof":centralProof,
  "./services/v414OperationRejection":operationRejection,"./services/v414InvoiceEmail":invoiceEmail,"zod":{ZodError},
 };
 const code=ts.transpileModule(readFileSync("/home/ubuntu/piggy-code-review/server/appApiRoute.ts","utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 runInNewContext(code,{module,exports:module.exports,console,URL,Date,Set,Map,Number,Buffer,Error,require:(name:string)=>{if(!Object.hasOwn(imports,name))throw Error("PC_UNMOCKED_IMPORT:"+name);return imports[name];}});
 return async (method:string,path:string,body:Record<string,unknown>={},query:Record<string,unknown>={},headers:Record<string,string>={}) => {
  const req:any={method,url:path,originalUrl:path,body,query,headers,params:{},protocol:"https",get:()=>"offline.invalid"};
  return new Promise<{status:number;body:any}>((resolve,reject)=>{const res:any={statusCode:200,status(n:number){this.statusCode=n;return this;},json(value:unknown){resolve({status:this.statusCode,body:value});return this;}}; module.exports.appApiRouter.handle(req,res,(error:unknown)=>reject(error??Error("PC_ROUTE_NOT_FOUND")));});
 };
}
const normalZone={id:"normal",label:"一般地區",level:"normal",fee:0,zipCodes:["100"],areas:[]};
const remoteZone={id:"remote",label:"新店區",level:"remote_1",fee:1800,zipCodes:["231"],areas:["新北市新店區"]};
function config(zones:unknown[]=[normalZone,remoteZone],policy="legacy") {
 memory.rows.system_settings=[{key:"cloudinary_cloud_name",value:"bf-fixture"},{key:"remote_area_zipcodes",value:{version:2,zones,coveragePolicy:policy}},{key:"remote_areas",value:{}}];
 return remoteSettingsRevision(memory.rows.system_settings as Array<{key:string;value:unknown}>);
}
function addressFixture(){
 const rev=config();
 memory.rows.packages=[{id:1,userId:10,warehouseId:1,shipmentId:null,status:"RECEIVED",sourceOrderId:null,sourceOrderItemId:null,trackingNumber:"PC-001",productName:"本機測試",productUrl:"https://offline.invalid/item",billingCategory:"general",arrivedBoxesJson:[{length:30,width:30,height:30,weight:8,type:"general"}]}];
 mocks.db.getPackagesByIds.mockImplementation(async()=>structuredClone(memory.rows.packages));mocks.db.getSettingByKey.mockResolvedValue(null);mocks.db.getUserById.mockResolvedValue({id:10,level:"NORMAL"});mocks.db.getMemberLevelByCode.mockResolvedValue(null);mocks.db.getOrCreateWallet.mockResolvedValue({points:"0"});mocks.db.listServiceItems.mockResolvedValue([]);mocks.db.reserveNextShipmentNumber.mockResolvedValue({shipmentNo:"PC-LOCAL",numberScheme:"FS",businessDate:"2026-11-18",dailySequence:1});mocks.db.createNotification.mockResolvedValue(undefined);mocks.db.createPayment.mockResolvedValue(1);mocks.db.getShipmentByAppRequestKey.mockResolvedValue(null);
 return rev;
}
const createBody=(revision:string)=>({recipientName:"本機會員",phone:"0900000000",shippingAddress:"新北市新店區中正路1號",idNumber:"LOCAL",paymentMethod:"TRANSFER",packageIds:[1],warehouseId:1,disclaimerAgreed:true,expectedRemoteRevision:revision,deliveryLocationRate:0});
const proofBody=(key="pc_proof_submit")=>({mimeType:"image/jpeg" as const,base64:Buffer.from("OFFLINE_JPEG_FIXTURE").toString("base64"),submissionKey:key,expectedRevision:1,expectedProofEventId:null});
function detailFixture(){mocks.db.getShipmentPackages.mockResolvedValue([]);mocks.db.listShipmentBoxes.mockResolvedValue([]);mocks.db.listShipmentStatusEvents.mockResolvedValue([]);}
describe("PC real Express + protected shipment router canonical address boundaries",()=>{
 it("anonymous blocks address options/preview/create/proof/receipt/invoices before all DB",async()=>{const request=loadApp(null);for(const [method,path] of [["GET","/api/v1/shipments/delivery-options"],["POST","/api/v1/shipments/preview"],["POST","/api/v1/shipments"],["POST","/api/v1/shipments/1/proof"],["GET","/api/v1/shipments/1/proof/receipt"],["GET","/api/v1/invoices"]])expect((await request(method,path)).status).toBe(401);expect(mocks.db.getDb).not.toHaveBeenCalled();expect(mocks.storage).not.toHaveBeenCalled();});
 it("server overrides fabricated fee with canonical address rate and legitimate old preview retains numbers",async()=>{const rev=addressFixture();const a=await caller().shipments.preview({packageIds:[1],warehouseId:1,shippingAddress:"新北市新店區中正路1號",expectedRemoteRevision:rev,deliveryLocationRate:0});const b=await caller().shipments.preview({packageIds:[1],warehouseId:1,deliveryLocationRate:1800,deliveryLocationName:"新北市新店區"});expect(a.totalCost).toBe(b.totalCost);expect(a.remoteDelivery.deliveryLocationRate).toBe(1800);expect(a.remoteDelivery.source).toBe("auto");expect(mocks.db.reserveNextShipmentNumber).not.toHaveBeenCalled();});
 it("REST forwards both frozen address fields to true preview and ignores body owner",async()=>{const rev=addressFixture();const r=await loadApp()("POST","/api/v1/shipments/preview",{packageIds:[1],warehouseId:1,shippingAddress:"台北市中正區重慶南路1號",expectedRemoteRevision:rev,deliveryLocationRate:999999,userId:999});expect(r.status).toBe(200);expect(r.body.data.remoteDelivery.deliveryLocationRate).toBe(0);expect(r.body.data.remoteDelivery.configRevision).toBe(rev);});
 it("stale preview/create fails HTTP409 before reservation/order/payment/package writes",async()=>{const rev=addressFixture();const request=loadApp();for(const path of ["/api/v1/shipments/preview","/api/v1/shipments"]){const r=await request("POST",path,{...createBody(rev),expectedRemoteRevision:"0".repeat(64)},{},{"idempotency-key":"pc_create_stale"});expect(r.status).toBe(409);}expect(mocks.db.reserveNextShipmentNumber).not.toHaveBeenCalled();expect(memory.calls.some(c=>c.startsWith("write:"))).toBe(false);expect(mocks.db.createPayment).not.toHaveBeenCalled();});
 it("unresolved cannot become free preview/create; malformed revision returns only safe copy",async()=>{const rev=addressFixture();for(const path of ["/api/v1/shipments/preview","/api/v1/shipments"]){const r=await loadApp()("POST",path,{...createBody(rev),shippingAddress:"尚未知地址"},{},{"idempotency-key":"pc_create_unknown"});expect(r.status).toBe(400);}const r=await loadApp()("POST","/api/v1/shipments/preview",{packageIds:[1],shippingAddress:"未知",expectedRemoteRevision:"PRIVATE_REVISION_VALUE"});expect(JSON.stringify(r.body)).not.toMatch(/PRIVATE_REVISION|expectedRemoteRevision|Zod/);expect(mocks.db.reserveNextShipmentNumber).not.toHaveBeenCalled();});
 it("genuine manual option ID succeeds for unknown address; pending option cannot be selected",async()=>{addressFixture();const rev=config([normalZone,{...remoteZone,zipCodes:[],addressRules:[{id:"pending_rule",label:"新北市新店區青潭里",scopeType:"village",county:"新北市",district:"新店區",zipCodes:["231"],matchTerms:["青潭里"],requiresConfirmation:true,note:"內部來源PRIVATE"}]}]);const options=(await loadApp()("GET","/api/v1/shipments/delivery-options")).body.data;expect(JSON.stringify(options)).not.toMatch(/內部|PRIVATE|note/);const pending=options.manualOptions.find((o:any)=>o.requiresConfirmation);expect(pending.fee).toBeNull();const good=await caller().shipments.preview({packageIds:[1],shippingAddress:"宜蘭縣宜蘭市中山路1號",expectedRemoteRevision:rev,remoteSelection:{source:"manual",optionId:"normal",expectedRevision:rev}});expect(good.remoteDelivery.deliveryLocationRate).toBe(0);await expect(caller().shipments.preview({packageIds:[1],shippingAddress:"宜蘭縣宜蘭市中山路1號",remoteSelection:{source:"manual",optionId:pending.id,expectedRevision:rev}})).rejects.toMatchObject({code:"BAD_REQUEST"});await expect(caller().shipments.preview({packageIds:[1],shippingAddress:"新北市新店區青潭里1號",remoteSelection:{source:"manual",optionId:"normal",expectedRevision:rev}})).rejects.toMatchObject({code:"BAD_REQUEST"});});
 it("cross-account packages fail before address/config and no order is created",async()=>{addressFixture();memory.rows.packages[0].userId=11;const rev=config();const r=await loadApp()("POST","/api/v1/shipments",createBody(rev),{},{"idempotency-key":"pc_create_foreign"});expect(r.status).toBe(400);expect(memory.calls).not.toContain("config_lock");expect(memory.calls.some(c=>c.startsWith("write:"))).toBe(false);expect(mocks.db.reserveNextShipmentNumber).not.toHaveBeenCalled();});
 it("successful create persists canonical rate, keeps original nonsea calculator, and holds config lock",async()=>{const rev=addressFixture();const preview=await caller().shipments.preview({packageIds:[1],shippingAddress:createBody(rev).shippingAddress,expectedRemoteRevision:rev});const r=await loadApp()("POST","/api/v1/shipments",createBody(rev),{},{"idempotency-key":"pc_create_success"});expect(r.status).toBe(200);const row=memory.rows.shipments.find(r=>r.shipmentNo === "PC-LOCAL")!;expect(row.deliveryLocationRate).toBe(1800);expect(row.totalCost).toBe(preview.totalCost);expect(memory.calls).toContain("config_lock");expect(mocks.gateway).not.toHaveBeenCalled();expect(mocks.provider).not.toHaveBeenCalled();});
 it("config changes after preflight roll back under same canonical setting lock, no order or payment",async()=>{const rev=addressFixture();const before=structuredClone(memory.rows);memory.beforeCallback=()=>{memory.rows.system_settings.find(r=>r.key === "remote_area_zipcodes")!.value={version:2,zones:[normalZone,{...remoteZone,fee:2000}]};};const r=await loadApp()("POST","/api/v1/shipments",createBody(rev),{},{"idempotency-key":"pc_create_race"});expect(r.status).toBe(409);expect(memory.rows.shipments).toEqual(before.shipments);expect(memory.rows.packages).toEqual(before.packages);expect(memory.rollbacks).toBe(1);expect(mocks.db.createPayment).not.toHaveBeenCalled();expect(mocks.db.createNotification).not.toHaveBeenCalled();});
 it("legacy create with no new revision still re-resolves valid address, actual persisted exact receipt replay is not repriced",async()=>{const rev=addressFixture();const body={...createBody(rev),expectedRemoteRevision:undefined};const request=loadApp();const first=await request("POST","/api/v1/shipments",body,{},{"idempotency-key":"pc_existing_order"});expect(first.status).toBe(200);mocks.db.getPackagesByIds.mockClear();config([normalZone,{...remoteZone,fee:9999}]);const r=await request("POST","/api/v1/shipments",body,{},{"idempotency-key":"pc_existing_order"});expect(r.body.data).toMatchObject({id:first.body.data.id,totalCost:first.body.data.totalCost,replayed:true});expect(mocks.db.getPackagesByIds).not.toHaveBeenCalled();});
});
describe("PC REST proof transport -> actual canonical history/CAS writer",()=>{
 it("forwards all CAS, returns actual APPLIED and replay REPLAYED, original key never uploads again",async()=>{const request=loadApp();const body=proofBody();const first=await request("POST","/api/v1/shipments/1/proof",{...body,userId:999});expect(first.status).toBe(200);expect(first.body.data.operation.outcome).toBe("APPLIED");const second=await request("POST","/api/v1/shipments/1/proof",body);expect(second.body.data.operation.outcome).toBe("REPLAYED");expect(mocks.storage).toHaveBeenCalledTimes(1);expect(memory.rows.payment_proof_events).toHaveLength(1);expect(memory.rows.shipments[0].status).toBe("AWAITING_REVIEW");expect(memory.rows.payments[0].status).toBe("pending");expect(JSON.stringify(second.body.data)).not.toContain(body.submissionKey);});
 it("committed writer with lost response same-key retry and GET receipt never reupload or notify",async()=>{const body=proofBody("pc_lost_response");let calls=0;const submit=async(input:any)=>{const result=await caller().shipments.submitProof(input);if(++calls===1)throw Error("OFFLINE_RESPONSE_LOST");return result;};await expect(centralProof.submitV402CentralProof(1,10,body,submit)).rejects.toThrow("RESPONSE_LOST");const receipt=await loadApp()("GET","/api/v1/shipments/1/proof/receipt",{},{key:body.submissionKey});expect(receipt.body.data.state).toBe("confirmed");const result:any=await centralProof.submitV402CentralProof(1,10,body,submit);expect(result.operation.outcome).toBe("REPLAYED");expect(mocks.storage).toHaveBeenCalledTimes(1);expect(memory.rows.payment_proof_events).toHaveLength(1);});
 it("same key changed image/revision is denied before upload and not an invented AWAITING result",async()=>{const body=proofBody("pc_image_conflict");const request=loadApp();await request("POST","/api/v1/shipments/1/proof",body);for(const changed of [{...body,base64:Buffer.from("DIFFERENT_IMAGE").toString("base64")},{...body,expectedRevision:2}]){const r=await request("POST","/api/v1/shipments/1/proof",changed);expect(r.status).toBe(409);expect(r.body.data).toBeNull();}expect(mocks.storage).toHaveBeenCalledTimes(1);expect(memory.rows.payment_proof_events).toHaveLength(1);});
 it("foreign proof/receipt/progress denied before histories/storage; missing CAS/file denied before upload",async()=>{memory.rows.shipments[0].userId=11;const request=loadApp();expect((await request("POST","/api/v1/shipments/1/proof",proofBody("pc_foreign_proof"))).status).toBe(404);expect((await request("GET","/api/v1/shipments/1/proof/receipt",{},{key:"pc_foreign_proof"})).status).toBe(404);expect((await request("GET","/api/v1/shipments/1/payment-progress")).status).toBe(404);expect(memory.calls).not.toContain("read:payment_proof_events");expect((await request("POST","/api/v1/shipments/1/proof",{mimeType:"image/jpeg",base64:"AAAA"})).status).toBe(400);expect(mocks.storage).not.toHaveBeenCalled();});
 it("upload unknown is kept unknown: same key request refuses a second storage write",async()=>{mocks.storage.mockRejectedValueOnce(Error("OFFLINE_UPLOAD_RESPONSE_UNKNOWN"));const request=loadApp();const body=proofBody("pc_upload_unknown");expect((await request("POST","/api/v1/shipments/1/proof",body)).status).toBe(500);expect((await request("POST","/api/v1/shipments/1/proof",body)).status).toBe(412);expect(mocks.storage).toHaveBeenCalledTimes(1);const r=await request("GET","/api/v1/shipments/1/proof/receipt",{},{key:body.submissionKey});expect(r.body.data.state).toBe("unconfirmed");expect(memory.rows.payment_proof_events).toHaveLength(0);});
 it("preflight stale proof and unpaid terminal packing remain fail closed before upload",async()=>{const request=loadApp();expect((await request("POST","/api/v1/shipments/1/proof",{...proofBody("pc_stale_proof"),expectedRevision:2})).status).toBe(409);memory.rows.shipments[0].breakdownJson={mode:"sea_express",settlementVersion:398,measurementStatus:"packing_required"};expect((await request("POST","/api/v1/shipments/1/proof",proofBody("pc_unpacked_proof"))).status).toBe(412);expect(mocks.storage).not.toHaveBeenCalled();});
 it("progress read projects true public reasons and no internal key/hash/actor",async()=>{memory.rows.payment_proof_events=[{id:1,shipmentId:1,eventType:"SUBMITTED",operationKey:"PRIVATE_KEY",requestHash:"PRIVATE_HASH",actorUserId:10,proofUrl:"https://res.cloudinary.com/bf-fixture/image/upload/proof.jpg",originalSubmittedAt:at,createdAt:at},{id:2,shipmentId:1,eventType:"REJECTED",operationKey:"PRIVATE_ADMIN_KEY",requestHash:"PRIVATE_HASH",actorUserId:90,proofUrl:null,reasonCode:"UNREADABLE",customerReason:"請重新提供清晰憑證",originalSubmittedAt:at,createdAt:at}];const r=await loadApp()("GET","/api/v1/shipments/1/payment-progress");expect(r.body.data).toMatchObject({displayState:"UNREADABLE",reasonCode:"UNREADABLE",customerReason:"請重新提供清晰憑證"});expect(JSON.stringify(r.body)).not.toMatch(/PRIVATE|operationKey|requestHash|actorUserId/);expect(memory.calls.some(c=>c.startsWith("write:"))).toBe(false);});
});
describe("PC true public invoice projection and feeDocument metadata",()=>{
 it("REST invoice retains face and legal aliases while excluding provider/key/internal notes, null remains null",async()=>{const row={id:8,orderId:"LOCAL-ORDER",invoiceNumber:null,status:"error",totalAmount:null,salesAmount:null,taxAmount:null,buyerIdentifier:"00000000",buyerName:"本機公司",invoiceDate:null,updatedAt:at,amegoResponse:{private:"PRIVATE_PROVIDER"},errorMessage:"PRIVATE_NOTE",invoiceKey:"PRIVATE_KEY",note:"PRIVATE_NOTE",userId:10};mocks.db.listInvoices.mockResolvedValue({data:[row],total:1});const r=await loadApp()("GET","/api/v1/invoices",{},{page:"2",limit:"30",userId:"999"});expect(mocks.db.listInvoices).toHaveBeenCalledWith(expect.objectContaining({userId:10,page:2,limit:30}));expect(r.body.data.data[0]).toMatchObject({amount:null,totalAmount:null,taxId:null,buyerIdentifier:null,invoiceTitle:"本機公司",customerNextAction:"CONTACT_SUPPORT"});expect(JSON.stringify(r.body)).not.toMatch(/PRIVATE|amegoResponse|invoiceKey|errorMessage|userId/);});
 it("actual detail feeDocument unknown stays null and created/read dates never masquerade as quote time",async()=>{detailFixture();const r=await caller().shipments.getById({id:1});expect(r.feeDocument).toEqual(r.customerFeeDocument);expect(r.feeDocument).toMatchObject({quotedAt:null,checkedAt:null,checkStatus:"unknown"});expect(r.createdAt).toEqual(at);});
 it("invalid sea measured evidence does not create a checked date or trustworthy amount",async()=>{detailFixture();memory.rows.shipments[0].breakdownJson={mode:"sea_express",settlementVersion:398,measurementStatus:"measured",packingVerification:{measuredAt:at.toISOString()}};const r=await caller().shipments.getById({id:1});expect(r.feeDocument).toMatchObject({quotedAt:null,checkedAt:null,checkStatus:"unknown"});expect(r.customerFeeSummary.total).toBeNull();});
 it("real verified sea settlement date comes from packing verification, not GET or creation",async()=>{detailFixture();const rates=normalizeRateConfig({categories:{actualSea:{name:"海快",weightRate:45,volumeRate:0,pricingMode:"sea_express"}}});const context=createSeaSettlementContext([{id:1,billingCategory:"actualSea",trackingNumber:"LOCAL",productName:"本機",arrivedBoxesJson:[{weight:8,type:"actualSea"}]}] as any,rates,1800,1)!;const calc=calculateConfirmedSeaSettlement(context,[{id:"last",packingUnit:"final_packed_unit",measurementStatus:"measured",length:30,width:30,height:30,weight:8,sources:[{packageId:1,sourceBoxNumber:1}]}]);Object.assign(memory.rows.shipments[0],{revision:2,totalCost:calc.totalCost,totalWeight:calc.totalActualWeight,totalCbm:calc.totalCbm,totalCai:calc.totalVolumetricCai,breakdownJson:{...calc.breakdown,warehouseSnapshot:{id:1,code:"TEST",name:"測試倉",recipient:"TEST",phone:"TEST",address:"測試",postalCode:""},packingVerification:{source:"warehouse_admin",actorUserId:90,warehouseId:1,measuredAt:"2026-11-15T00:00:00Z",note:"PRIVATE_PACKING_NOTE",confirmedRevision:2}}});const r=await caller().shipments.getById({id:1});expect(r.feeDocument).toMatchObject({quotedAt:"2026-11-15T00:00:00.000Z",checkedAt:"2026-11-15T00:00:00.000Z",checkStatus:"checked"});expect(JSON.stringify(r)).not.toContain("PRIVATE_PACKING_NOTE");});
 it("detail status reason uses exact shared customer code; raw internal reason never leaks",async()=>{detailFixture();mocks.db.listShipmentStatusEvents.mockResolvedValue([{id:1,status:"CUSTOMS_INSPECTION",previousStatus:"PROCESSING",action:"STATUS_CHANGE",createdAt:at,reason:"PRIVATE_REASON",metadata:{publicReasonCode:"CUSTOMS_RANDOM_INSPECTION",note:"PRIVATE_NOTE"}}]);const r=await caller().shipments.getById({id:1});expect(r.statusEvents[0]).toMatchObject({publicReasonCode:"CUSTOMS_RANDOM_INSPECTION",publicReason:"本單遇海關抽查，正在配合查驗。"});expect(JSON.stringify(r)).not.toMatch(/PRIVATE/);});
});

describe("PC additional exact-key transport and compatibility boundaries",()=>{
 it("same-key concurrent requests reserve only one upload and no second event",async()=>{const body=proofBody("pc_concurrent_transport");let release!:(v:{key:string;url:string})=>void;let start!:()=>void;const started=new Promise<void>(r=>{start=r;});mocks.storage.mockImplementationOnce((key:string)=>{start();return new Promise(r=>{release=r;});});const request=loadApp();const first=request("POST","/api/v1/shipments/1/proof",body);await started;expect((await request("POST","/api/v1/shipments/1/proof",body)).status).toBe(409);const key=mocks.storage.mock.calls[0][0] as string;release({key,url:`https://res.cloudinary.com/bf-fixture/image/upload/v1/${key}`});expect((await first).status).toBe(200);expect(mocks.storage).toHaveBeenCalledTimes(1);expect(memory.rows.payment_proof_events).toHaveLength(1);});
 it("write failed after successful upload reuses original file on exact same-key recovery",async()=>{const body=proofBody("pc_writer_failure");memory.failAt="payment_proof_events";const request=loadApp();expect((await request("POST","/api/v1/shipments/1/proof",body)).status).toBe(500);expect(memory.rows.payment_proof_events).toHaveLength(0);memory.failAt=null;expect((await request("POST","/api/v1/shipments/1/proof",body)).body.data.operation.outcome).toBe("APPLIED");expect(mocks.storage).toHaveBeenCalledTimes(1);expect(memory.rows.payment_proof_events).toHaveLength(1);});
 it("exact prior replay returns true post-rejection PENDING_PAYMENT, not hardcoded awaiting review",async()=>{const body=proofBody("pc_status_truth");const request=loadApp();const applied=await request("POST","/api/v1/shipments/1/proof",body);await caller(true).admin.shipments.updateStatus({id:1,status:"PENDING_PAYMENT",proofReview:{operationKey:"pc_admin_reject",expectedRevision:2,expectedProofEventId:applied.body.data.proofEventId,reasonCode:"UNREADABLE",customerReason:"請補清晰圖片"}});const replay=await request("POST","/api/v1/shipments/1/proof",body);expect(replay.body.data).toMatchObject({status:"PENDING_PAYMENT",revision:3,operation:{outcome:"REPLAYED",applied:false}});expect(mocks.storage).toHaveBeenCalledTimes(1);expect(memory.rows.payment_proof_events).toHaveLength(2);});
 it("valid old create without revision re-resolves actual address and does not trust client numeric fee",async()=>{const rev=addressFixture();const request=loadApp();const r=await request("POST","/api/v1/shipments",{...createBody(rev),expectedRemoteRevision:undefined,deliveryLocationRate:987654},{},{"idempotency-key":"pc_no_revision_old"});expect(r.status).toBe(200);const saved=memory.rows.shipments.find(s=>s.shipmentNo === "PC-LOCAL")!;expect(saved.deliveryLocationRate).toBe(1800);expect(memory.calls).toContain("config_lock");});
 it("existing address-less normal preview remains legitimate canonical zero, not unknown address zero",async()=>{addressFixture();const r=await caller().shipments.preview({packageIds:[1]});expect(r.remoteDelivery).toMatchObject({deliveryLocationRate:0,source:"legacy"});await expect(caller().shipments.preview({packageIds:[1],deliveryLocationRate:999999})).rejects.toMatchObject({code:"BAD_REQUEST"});});
});

describe("PC frozen safety assertions",()=>{
 it("minimal environment and fail-closed DB/provider mocks remain active",()=>{expect(process.env.DATABASE_URL).toBeUndefined();expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined();expect(()=>mocks.pool()).toThrow("FORBIDDEN");expect(()=>mocks.provider()).toThrow("FORBIDDEN");expect(()=>mocks.gateway()).toThrow("FORBIDDEN");expect(()=>mocks.refund()).toThrow("FORBIDDEN");});
 it("corrupt receipt hash or actor cannot replay even with original key and file",async()=>{const body=proofBody("pc_corrupt_receipt");const request=loadApp();await request("POST","/api/v1/shipments/1/proof",body);const event=memory.rows.payment_proof_events[0];const hash=event.requestHash;event.requestHash="INVALID_HASH";expect((await request("POST","/api/v1/shipments/1/proof",body)).status).toBe(409);event.requestHash=hash;event.actorUserId=90;expect((await request("POST","/api/v1/shipments/1/proof",body)).status).toBe(409);expect(mocks.storage).toHaveBeenCalledTimes(1);expect(memory.rows.payment_proof_events).toHaveLength(1);});
 it("timeline receives only shared customer codes; invalid stored/internal code remains null",async()=>{detailFixture();mocks.db.listShipmentStatusEvents.mockResolvedValue([{id:1,status:"CUSTOMS_INSPECTION",previousStatus:"PROCESSING",action:"STATUS_CHANGE",createdAt:at,reason:"PRIVATE_REASON",metadata:{publicReasonCode:"CUSTOMS_RANDOM_INSPECTION"}},{id:2,status:"RETURNED",previousStatus:"AWAITING_REVIEW",action:"STATUS_CHANGE",createdAt:at,reason:"PRIVATE_REASON",metadata:{publicReasonCode:"PRIVATE_INTERNAL_CODE"}}]);const r=await caller().shipments.getById({id:1});expect(r.shipmentTimeline.find(t=>t.key === "CUSTOMS_INSPECTION")).toMatchObject({reason:null,publicReasonCode:"CUSTOMS_RANDOM_INSPECTION",publicReason:"本單遇海關抽查，正在配合查驗。"});expect(r.shipmentTimeline.find(t=>t.key === "RETURNED")).toMatchObject({reason:null,publicReasonCode:null,publicReason:null});expect(JSON.stringify(r)).not.toContain("PRIVATE");});
});

// CS imports this existing fail-closed fixture; no regenerated/parallel DB mock.
export { memory, mocks, caller, loadApp, addressFixture, createBody, proofBody, detailFixture, config, normalZone, remoteZone };
