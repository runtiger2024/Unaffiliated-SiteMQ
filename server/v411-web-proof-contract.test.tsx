import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
import {getTableName,SQL} from "drizzle-orm";
import {PgDialect} from "drizzle-orm/pg-core";
import type {TrpcContext} from "/home/ubuntu/piggy-code-review/server/_core/context";
import type {ShipmentTx} from "/home/ubuntu/piggy-code-review/server/services/shipmentCompletion";
const mocks = vi.hoisted(() => {
  const fail = (..._args: unknown[]): never => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  const names = ['approveWalletTransaction', 'assignAdminRole', 'atomicAddBalance', 'atomicAddPoints', 'atomicDeductBalance', 'atomicDeductPoints', 'claimNextNotificationOutbox', 'claimPackage', 'completeWarehousePasswordChange', 'createActivityLog', 'createBankTransfer', 'createComment', 'createFurnitureOrder', 'createInvoice', 'createInvoiceAllowance', 'createLineBroadcast', 'createNews', 'createNote', 'createNotification', 'createPackage', 'createPackageBox', 'createPayment', 'createQuote', 'createRecipient', 'createReferralReward', 'createShipment', 'createShipmentBoxes', 'createTransaction', 'createUserExternalIdentity', 'deleteAdminRole', 'deleteComment', 'deleteFaq', 'deleteLineBroadcast', 'deleteLinePushTemplate', 'deleteMemberLevel', 'deleteNews', 'deleteNote', 'deletePackageBox', 'deleteRecipient', 'deleteServiceItem', 'deleteShipment', 'deleteUserById', 'ensureWarehousePasswordUser', 'evaluateUserLevel', 'exportAllShipments', 'exportUserDataAsCsv', 'generateMemberNo', 'getAdminBadgeCounts', 'getAdminDashboardStats', 'getAdminRoleById', 'getAdminUsersWithLine', 'getBankTransferById', 'getDb', 'getFurnitureOrderById', 'getInvoiceById', 'getInvoiceByOrderId', 'getInvoiceStats', 'getLineBroadcastById', 'getLineLinkedUsers', 'getLinePushTemplateByEvent', 'getMemberLevelByCode', 'getMemberLevelById', 'getNewsById', 'getNoteById', 'getOrCreateWallet', 'getPackageBoxesSummary', 'getPackageById', 'getPackagesByIds', 'getPaymentById', 'getPaymentByMerchantTradeNo', 'getPaymentByShipmentId', 'getQuoteById', 'getReferralNetwork', 'getReferralRewardSummary', 'getReferralShipmentRewardPointsTotal', 'getReferredByUser', 'getSettingByKey', 'getShipmentByAppRequestKey', 'getShipmentById', 'getShipmentPackages', 'getShipmentsByIds', 'getStaticContent', 'getTransactionById', 'getUserAdminRoles', 'getUserBadgeCounts', 'getUserByEmail', 'getUserByExternalIdentity', 'getUserById', 'getUserByLineId', 'getUserByMemberNo', 'getUserByOpenId', 'getUserByReferralCode', 'getUserLevelStats', 'getUserNoteLikes', 'getUserPermissions', 'getUserReferrerInfo', 'getUsersByIds', 'getWalletById', 'getWarehousePasswordUser', 'isWarehousePasswordUser', 'linkLineAccount', 'listActiveFaqs', 'listActivityLogs', 'listAdminRoleAssignments', 'listAdminRoles', 'listAllFaqs', 'listAllFurnitureOrders', 'listAllNews', 'listAllNotes', 'listAllPackages', 'listAllReferralRewards', 'listAllShipments', 'listAllTransactions', 'listBankTransfers', 'listComments', 'listFurnitureOrdersByUser', 'listInvoiceAllowances', 'listInvoices', 'listLineBroadcasts', 'listLinePushLogs', 'listLinePushTemplates', 'listMemberLevels', 'listNotifications', 'listPackageBoxes', 'listPackagesByUser', 'listPackagesWithUrl', 'listPayments', 'listPendingReviewPackages', 'listPublishedNews', 'listRecipientsByUser', 'listReferralRewards', 'listServiceItems', 'listSettings', 'listShipmentBoxes', 'listShipmentBoxesByShipmentIds', 'listShipmentStatusEvents', 'listShipmentsByUser', 'listTransactions', 'listUsers', 'markAllNotificationsRead', 'markNotificationOutboxRetry', 'markNotificationOutboxSent', 'markNotificationOutboxSkipped', 'markNotificationRead', 'mustChangeWarehousePassword', 'recoverExpiredNotificationOutboxLeases', 'removeAdminRole', 'reserveNextShipmentNumber', 'searchUnclaimedPackages', 'searchUserByKeyword', 'toggleNoteLike', 'touchUserExternalIdentity', 'unlinkLineAccount', 'updateBankTransfer', 'updateFurnitureOrder', 'updateInvoice', 'updateLineBroadcast', 'updateNews', 'updateNote', 'updatePackage', 'updatePackageBox', 'updatePayment', 'updateRecipient', 'updateReferralReward', 'updateShipment', 'updateTransaction', 'updateUserProfile', 'upsertAdminRole', 'upsertFaq', 'upsertLinePushTemplate', 'upsertMemberLevel', 'upsertServiceItem', 'upsertSetting', 'upsertStaticContent', 'upsertUser', 'withTransaction', "getPaymentById", "getPaymentByMerchantTradeNo", "updatePayment", "createBankTransfer", "getBankTransferById", "updateBankTransfer", "createInvoice", "getInvoiceById", "updateInvoice", "listAllTransactions", "getTransactionById", "updateTransaction", "getWalletById", "listInvoices", "createInvoiceAllowance", "listInvoiceAllowances", "getInvoiceStats", "listPayments", "listBankTransfers", "listReferralRewards", "updateReferralReward", "listAllReferralRewards", "getReferralNetwork", "getUserReferrerInfo", "getReferredByUser", "getDb", "withTransaction", "getPackagesByIds", "getUserById", "getOrCreateWallet", "atomicDeductBalance", "atomicDeductPoints", "createTransaction", "getSettingByKey", "getMemberLevelByCode", "createNotification", "createPayment", "getAdminUsersWithLine", "createShipment", "getShipmentById", "getShipmentsByIds", "getUsersByIds", "listShipmentsByUser", "listAllShipments", "exportAllShipments", "deleteShipment", "updateShipment", "getShipmentPackages", "updatePackage", "listRecipientsByUser", "atomicAddBalance", "atomicAddPoints", "getPaymentByShipmentId", "listServiceItems", "reserveNextShipmentNumber", "createShipmentBoxes", "listShipmentBoxes", "listShipmentBoxesByShipmentIds", "listShipmentStatusEvents", "getUserPermissions", "createActivityLog", "createReferralReward", "getReferralShipmentRewardPointsTotal", "upsertSetting", "createQuote", "getQuoteById"];
  return { fail, db: {
    ...Object.fromEntries(names.map(name => [name, vi.fn(fail)])),
    getDb: vi.fn<() => Promise<MemoryTx>>(fail),
    withTransaction: vi.fn<(fn: (tx: ShipmentTx) => Promise<unknown>) => Promise<unknown>>(fail),
    getShipmentById: vi.fn<(id: number) => Promise<Row | null>>(fail),
    listAllShipments: vi.fn<(opts: Parameters<typeof import('/home/ubuntu/piggy-code-review/server/db').listAllShipments>[0]) => Promise<{data: Row[]; total: number}>>(fail),
    getShipmentPackages: vi.fn<(id: number) => Promise<Row[]>>(fail),
    listShipmentBoxes: vi.fn<(id: number) => Promise<Row[]>>(fail),
    getUserById: vi.fn<(id: number) => Promise<Row | undefined>>(fail),
    listShipmentStatusEvents: vi.fn<(id: number) => Promise<Row[]>>(fail),
    getShipmentsByIds: vi.fn<(ids: number[]) => Promise<Row[]>>(fail),
    createActivityLog: vi.fn<(data: Parameters<typeof import('/home/ubuntu/piggy-code-review/server/db').createActivityLog>[0]) => Promise<void>>(fail),
  }, pool: vi.fn(fail), provider: vi.fn(fail), issue: vi.fn(fail), gateway: vi.fn(fail), auto: vi.fn<() => Promise<void>>(fail), query: vi.fn(fail), refund: vi.fn(fail), storage: vi.fn(fail) };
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
import { shipmentsRouter } from "/home/ubuntu/piggy-code-review/server/routers/admin/shipments";
import { router } from "/home/ubuntu/piggy-code-review/server/_core/trpc";
import { PgDatabase } from "drizzle-orm/pg-core";
import { AsyncLocalStorage } from "node:async_hooks";
import { failureKind, recoveryMessage } from "/home/ubuntu/piggy-code-review/client/src/lib/operationFeedback";
import { approveShipmentProof } from "/home/ubuntu/piggy-code-review/server/services/shipmentProofApproval";
import { safeOperationError as adminSafeError } from "/home/ubuntu/piggy-code-review/client/src/pages/admin/v402WA/core";
import { hasFullManualShipmentPayment } from "/home/ubuntu/piggy-code-review/server/services/shipmentCompletion";
import { writeShipmentProof } from "/home/ubuntu/piggy-code-review/server/services/shipmentPaymentProof";
import { validateSeaProofIdentity } from "/home/ubuntu/piggy-code-review/server/services/seaExpressShipmentFinancial";
import { reconciliationPredicate } from "/home/ubuntu/piggy-code-review/server/services/adminReconciliation";
import { reconciliationQuerySchema } from "/home/ubuntu/piggy-code-review/shared/adminReconciliation";
import { invoiceStatusEnum, shipments as shipmentTable } from "/home/ubuntu/piggy-code-review/drizzle/schema";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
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
    // Exact new production intent predicate; all other unsupported SQL still fails closed.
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
const root = router({ admin: router({ shipments: shipmentsRouter }) });
const at2 = new Date("2026-01-01T00:00:00Z");
const proof = "https://res.cloudinary.com/v411-synthetic/image/upload/proof.jpg";
function caller() {
  const ctx = { user: { id: 90, role: "admin", email: "mock@example.invalid" } as TrpcContext["user"], req: { headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] } satisfies TrpcContext;
  return root.createCaller(ctx);
}

const approvedInput = () => ({id:1,status:"PENDING" as const,expectedRevision:2,proofReview:{operationKey:"offline_approve_001",expectedRevision:2,expectedProofEventId:1}} satisfies UpdateStatusInput);
function safety() {
  expect(mocks.pool).not.toHaveBeenCalled(); expect(mocks.provider).not.toHaveBeenCalled(); expect(mocks.gateway).not.toHaveBeenCalled(); expect(mocks.refund).not.toHaveBeenCalled();
  for (const key of ["atomicAddBalance","atomicAddPoints","updatePackage","createTransaction","createInvoice","updateInvoice","upsertUser"]) expect(asRecord(mocks.db)[key]).not.toHaveBeenCalled();
}
beforeEach(async () => {
  memory = new MemoryTx();
  for (const m of Object.values(mocks.db)) m.mockReset().mockImplementation(mocks.fail);
  for (const m of [mocks.pool,mocks.provider,mocks.gateway,mocks.refund,mocks.auto]) m.mockReset().mockImplementation(mocks.fail);
  // Invoice dispatch is replaced by a NO-OP spy. No provider or invoice service executes.
  mocks.auto.mockResolvedValue(undefined);
  mocks.db.getDb.mockResolvedValue(memory);
  mocks.db.withTransaction.mockImplementation(fn=>memory.transaction(fn));
  mocks.db.getShipmentById.mockImplementation(id=>Promise.resolve(structuredClone(memory.rows.shipments.find(r=>r.id===id)??null)));
  memory.rows.shipments=[{id:1,userId:10,status:"AWAITING_REVIEW",revision:2,warehouseId:1,paymentMethod:"TRANSFER",totalCost:4680,packageCount:1,paymentProof:proof,paymentProofUploadedAt:at2,invoiceStatus:null,invoiceNumber:null,completedAt:null,containerDate:null,loadingDate:null,deliveredAt:null,transactionId:null,shipmentNo:"OFFLINE-SYNTHETIC",breakdownJson:null,paymentSurcharge:"0.00"}];
  memory.rows.packages=[{id:1,userId:10,warehouseId:1,shipmentId:1,status:"SHIPPED",sourceOrderId:null,sourceOrderItemId:null}];
  memory.rows.payments=[{id:1,userId:10,relatedType:"shipment",relatedId:1,amount:"4680.00",status:"pending",paymentMethod:"transfer",paymentDate:null,refundAmount:null,merchantTradeNo:"TRANSFER-OFFLINE-SYNTHETIC"}];
  mocks.db.listAllShipments.mockImplementation(async()=>({data:structuredClone(memory.rows.shipments),total:memory.rows.shipments.length}));
  mocks.db.getShipmentPackages.mockImplementation(async id=>structuredClone(memory.rows.packages.filter(r=>r.shipmentId===id)));
  mocks.db.listShipmentBoxes.mockResolvedValue([]);
  mocks.db.getUserById.mockImplementation(async id=>structuredClone(memory.rows.users.find(r=>r.id===id)));
  mocks.db.listShipmentStatusEvents.mockResolvedValue([]);
  mocks.db.getShipmentsByIds.mockImplementation(async ids=>structuredClone(memory.rows.shipments.filter(r=>ids.includes(Number(r.id)))));
  mocks.db.createActivityLog.mockResolvedValue(undefined);
  memory.rows.payment_proof_events=[{id:1,shipmentId:1,mallPaymentId:null,bankTransferId:null,eventType:"SUBMITTED",proofUrl:proof,originalSubmittedAt:at2,actorUserId:10,operationKey:"offline_submit_001",requestHash:"a".repeat(64),createdAt:at2}];
});

import React from 'react';
import { createRequire } from 'node:module';
import { createTRPCClient, TRPCClientError } from '@trpc/client';
import { observable } from '@trpc/server/observable';
import type { inferRouterInputs, inferRouterOutputs } from '@trpc/server';
type RouterInputs = inferRouterInputs<typeof root>['admin']['shipments'];
type RouterOutputs = inferRouterOutputs<typeof root>['admin']['shipments'];
type UpdateStatusInput = RouterInputs['updateStatus'];
type WireCall = { [K in 'list' | 'getById' | 'proofReceipt' | 'updateStatus']: {
  path: `admin.shipments.${K}`; type: K extends 'updateStatus' ? 'mutation' : 'query'; input: RouterInputs[K];
} }['list' | 'getById' | 'proofReceipt' | 'updateStatus'];
type WebClient = ReturnType<typeof createTRPCClient<typeof root>>;
type WaitGate = { resolve: () => void; promise: Promise<void> };
interface UiState {
  client: WebClient | null; utils: ReturnType<typeof makeUtils> | null;
  toasts: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn>; message: ReturnType<typeof vi.fn> };
  calls: WireCall[]; waitRead: WaitGate | null; waitWrite: WaitGate | null; waitReceipt: WaitGate | null; lose: boolean; failRead: boolean;
}
const getClient = () => { if (!ui.client) throw Error('OFFLINE_CLIENT_REQUIRED'); return ui.client; };
const proofOf = (input: UpdateStatusInput) => { expect(input.proofReview).toBeDefined(); if (!input.proofReview) throw Error('PROOF_DTO_REQUIRED'); return input.proofReview; };
function makeUtils(client: WebClient) {
  const invalid = vi.fn(async () => undefined);
  return { client, admin: { shipments: {
    list: { fetch: (input: RouterInputs['list']) => client.admin.shipments.list.query(input), invalidate: invalid },
    getById: { fetch: (input: RouterInputs['getById']) => client.admin.shipments.getById.query(input), invalidate: invalid },
  }, badgeCounts: { invalidate: invalid } } };
} 
const offlineReact = vi.hoisted(async () => {
  const { createRequire } = await import('node:module');
  const nativeRequire = createRequire('/home/ubuntu/reports/v411/web-proof/react-host.cjs');
  return nativeRequire(nativeRequire.resolve('/home/ubuntu/reports/v411/web-proof/react-host.cjs'));
});
// File-local forwarding of genuine exports, not hooks/elements manufactured by a fixture.
// Vite-compiled product JSX and hooks must use the native reconciler's React instance.
vi.mock('react', async () => { const {React} = await offlineReact; return { ...React, default: React }; });
vi.mock('react/jsx-runtime', async () => { const {jsxRuntime} = await offlineReact; return { ...jsxRuntime, default: jsxRuntime }; });
vi.mock('react/jsx-dev-runtime', async () => { const {jsxDevRuntime} = await offlineReact; return { ...jsxDevRuntime, default: jsxDevRuntime }; });
const {React: rendererReact, createHost} = createRequire(import.meta.url)('/home/ubuntu/reports/v411/web-proof/react-host.cjs');
const ui = vi.hoisted<UiState>(()=>({client:null,utils:null,toasts:{success:vi.fn(),error:vi.fn(),message:vi.fn()},calls:[],waitRead:null,waitWrite:null,waitReceipt:null,lose:false,failRead:false}));
vi.mock('../client/src/lib/trpc',()=>({trpc:{
  useUtils:()=>ui.utils,
  admin:{
    shipments:{updateStatus:{useMutation:(options?:{onSuccess?:(result:RouterOutputs['updateStatus'])=>unknown;onError?:(error:unknown)=>unknown})=>{
      const [isPending,setPending]=React.useState(false);
      const run=async(input:UpdateStatusInput)=>{setPending(true);try{const result=await getClient().admin.shipments.updateStatus.mutate(input);await options?.onSuccess?.(result);return result;}catch(e){options?.onError?.(e);throw e;}finally{setPending(false);}};
      return {isPending,mutateAsync:run,mutate:(input:UpdateStatusInput)=>{void run(input).catch(()=>{});}};
    }},getById:{useQuery:()=>({data:null})},getByIds:{useQuery:()=>({data:[]})},export:{useMutation:()=>({mutate:()=>{throw Error('UNEXPECTED_EXPORT');}})},sendOverdueReminders:{useMutation:()=>({mutate:()=>{throw Error('UNEXPECTED_REMINDER');}})}},
    badgeCounts:{useQuery:()=>({data:{shipmentsWithProof:1}})},settings:{get:{useQuery:()=>({data:null})}},
  }
}}));
vi.mock('sonner',()=>({toast:ui.toasts}));
vi.mock('react-to-print',()=>({useReactToPrint:()=>()=>{throw Error('PRINT_FORBIDDEN');}}));
vi.mock('lucide-react',()=>Object.fromEntries(['Truck','Loader2','Search','Edit','Eye','Package','Printer','FileSpreadsheet','XCircle','CheckCircle2','AlertTriangle','Trash2','ImageIcon','ZoomIn','Pencil','Save','X','Ruler','Weight','Tag','Calculator','Camera','ChevronDown','ChevronUp','DollarSign','Info','Boxes','Copy','Check','Wrench','UserRound'].map(n=>[n,()=>null])));
vi.mock('../client/src/components/AdminDashboardLayout',()=>({default:({children}:any)=><div>{children}</div>}));
vi.mock('../client/src/components/completionUI',()=>({StaffShipmentCompletion:()=>null}));
vi.mock('../client/src/components/SeaExpressShipmentPacking',()=>({SeaExpressPackingEditor:()=>null}));
vi.mock('../client/src/pages/admin/v402WA/ShipmentDisplay',()=>({ShipmentFreshness:()=>null,PublicReasonSelect:()=>null}));
vi.mock('../client/src/pages/admin/v402WA/ShipmentReasonDialog',()=>({ShipmentReasonDialog:()=>null}));
vi.mock('../client/src/components/ui/button',()=>({Button:(p:any)=><button {...p} disabled={Boolean(p.disabled||p.busy)}/> }));
vi.mock('../client/src/components/ui/input',()=>({Input:'input'}));
vi.mock('../client/src/components/ui/textarea',()=>({Textarea:'textarea'}));
vi.mock('../client/src/components/ui/label',()=>({Label:'label'}));
vi.mock('../client/src/components/ui/card',()=>({Card:'section',CardContent:'div'}));
vi.mock('../client/src/components/ui/progress',()=>({Progress:'progress'}));
vi.mock('../client/src/components/ui/checkbox',()=>({Checkbox:(p:any)=><input {...p} type="checkbox"/>}));
vi.mock('../client/src/components/StatusBadge',()=>({PaginationBar:()=>null}));
vi.mock('../client/src/components/ui/dialog',()=>({Dialog:({open,children}:{open?:boolean;children?:React.ReactNode})=>open?<section data-dialog="true">{children}</section>:null,DialogContent:'div',DialogHeader:'header',DialogTitle:'h2',DialogFooter:'footer',DialogClose:({children}:{children?:React.ReactNode})=><span>{children}</span>}));
vi.mock('../client/src/components/ui/select',()=>({Select:({children,...p}:any)=><div data-select {...p}>{children}</div>,SelectContent:'div',SelectTrigger:'span',SelectValue:'span',SelectItem:({children,...p}:any)=><option {...p}>{children}</option>}));
import AdminShipments from '../client/src/pages/admin/AdminShipments';
import { ShipmentReviewPanel } from '../client/src/pages/admin/v402WF/ShipmentReviewPanel';
import { resetWebSession } from '../client/src/lib/v402W0/session';
import { FINANCIAL_INDEX_KEY } from '../client/src/pages/admin/v402WF/financialIndex';
let host:any;
let mounted:any;
const deferred=():WaitGate=>{let resolve!:()=>void;const promise=new Promise<void>(r=>resolve=r);return {resolve,promise};};
const nodes=()=>host.nodes();
const nodeText=(n:any):string=>n.type==='#text'?n.text:(n.children??[]).map(nodeText).join('');
const text=()=>nodes().filter((n:any)=>n.type==='#text').map((n:any)=>n.text).join(' ');
const btn=(name:string)=>nodes().find((n:any)=>n.type==='button'&&nodeText(n)===name);
const title=(name:string)=>nodes().find((n:any)=>n.type==='button'&&n.props.title===name);
const click=(n:any)=>{expect(n).toBeTruthy();expect(n.props.disabled).not.toBe(true);n.props.onClick();host.flush();};
const flush=async()=>{for(let turn=0;turn<5;turn++){for(let i=0;i<100;i++){await Promise.resolve();host.flush();}await new Promise<void>(resolve=>setImmediate(resolve));host.flush();}};
const mount=async(el:any=<AdminShipments/>)=>{mounted=el;host.render(el);await flush();};
const writes=()=>ui.calls.filter((c):c is Extract<WireCall,{path:'admin.shipments.updateStatus'}>=>c.path==='admin.shipments.updateStatus'&&c.type==='mutation');
const reads=()=>ui.calls.filter((c):c is Extract<WireCall,{path:'admin.shipments.getById'}>=>c.path==='admin.shipments.getById');
async function ackAndSubmit(reject=false){
  const box=nodes().find((n:any)=>n.type==='input'&&n.props.type==='checkbox'&&typeof n.props.onChange==='function');
  expect(box).toBeTruthy();box.props.onChange({target:{checked:true}});host.flush();
  if(reject){nodes().find((n:any)=>n.props['aria-label']==='付款憑證退回原因').props.onChange({target:{value:'合成測試憑證資料不符'}});host.flush();}
  const submit=btn(reject?'確認退回憑證':'確認本輪核款'); click(submit);submit.props.onClick();await flush();
}
function seedSecond(){
 memory.rows.shipments.push({...structuredClone(memory.rows.shipments[0]),id:2,shipmentNo:'SYNTHETIC-SECOND'});
 memory.rows.packages.push({...structuredClone(memory.rows.packages[0]),id:2,shipmentId:2});
 memory.rows.payments.push({...structuredClone(memory.rows.payments[0]),id:2,relatedId:2,merchantTradeNo:'TRANSFER-SYNTHETIC-SECOND'});
 memory.rows.payment_proof_events.push({...structuredClone(memory.rows.payment_proof_events[0]),id:2,shipmentId:2,operationKey:'synthetic_submit_two'});
}
beforeEach(async()=>{
  const storage=new Map<string,string>();vi.stubGlobal('sessionStorage',{getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v),removeItem:(k:string)=>storage.delete(k)});
  await resetWebSession(90);ui.calls=[];ui.waitRead=null;ui.waitWrite=null;ui.waitReceipt=null;ui.lose=false;ui.failRead=false;
  Object.values(ui.toasts).forEach(x=>x.mockReset());host=createHost();
  const realCaller=caller();
  ui.client=createTRPCClient<typeof root>({links:[()=>({op})=>observable(observer=>{
    const run=async()=>{
      if(op.path==='admin.shipments.getById'&&ui.failRead)throw Object.assign(Error('synthetic_read_failure'),{code:'INTERNAL_SERVER_ERROR'});
      // Wire input is unknown at the custom-link boundary. These per-procedure
      // assertions preserve the actual router's validation, never bypass it.
      let result: unknown;
      switch(op.path) {
        case 'admin.shipments.list': { const input = structuredClone(op.input) as RouterInputs['list']; ui.calls.push({path:op.path,type:'query',input}); result=await realCaller.admin.shipments.list(input); break; }
        case 'admin.shipments.getById': { const input = structuredClone(op.input) as RouterInputs['getById']; ui.calls.push({path:op.path,type:'query',input}); result=await realCaller.admin.shipments.getById(input); break; }
        case 'admin.shipments.proofReceipt': { const input = structuredClone(op.input) as RouterInputs['proofReceipt']; ui.calls.push({path:op.path,type:'query',input}); result=await realCaller.admin.shipments.proofReceipt(input); break; }
        case 'admin.shipments.updateStatus': { const input = structuredClone(op.input) as UpdateStatusInput; ui.calls.push({path:op.path,type:'mutation',input}); result=await realCaller.admin.shipments.updateStatus(input); break; }
        default: throw Error(`UNEXPECTED_OFFLINE_PROCEDURE:${op.path}`);
      }
      if(op.path==='admin.shipments.getById'&&ui.waitRead)await ui.waitRead.promise;
      if(op.path==='admin.shipments.proofReceipt'&&ui.waitReceipt)await ui.waitReceipt.promise;
      if(op.path==='admin.shipments.updateStatus'&&ui.waitWrite)await ui.waitWrite.promise;
      if(op.path==='admin.shipments.updateStatus'&&ui.lose)throw Object.assign(Error('synthetic_lost_response'),{code:'INTERNAL_SERVER_ERROR'});
      return result;
    };
    run().then(result=>{observer.next({result:{data:result}});observer.complete();},(e:unknown)=>{
      const code=e&&typeof e==='object'&&'code' in e&&typeof e.code==='string'?e.code:'INTERNAL_SERVER_ERROR';
      observer.error(TRPCClientError.from<typeof root>({error:{message:'隔離合約錯誤',code:-32000,data:{code:code==='CONFLICT'?'CONFLICT':'INTERNAL_SERVER_ERROR',httpStatus:code==='CONFLICT'?409:500,path:op.path}}}));
    });
    return ()=>{};
  })]});
  ui.utils=makeUtils(getClient());
});
afterEach(()=>{host?.unmount();safety();});

describe('V411 web-proof true React reconciler + actual tRPC router/service (offline memory)',()=>{
 it('uses real React hooks and reconciler, no custom hook fixture',()=>{expect(React.version).toBe('18.3.1');expect(React.useState).not.toHaveProperty('mock');expect(React).toBe(rendererReact);});
 it('list approval opens latest proof before manual confirmation and sends full DTO exactly once',async()=>{
   await mount();expect(reads()).toHaveLength(0);click(title('審核通過'));await flush();
   expect(reads().length).toBeGreaterThan(0);expect(writes()).toHaveLength(0);expect(nodes().find((n:any)=>n.type==='img'&&n.props.alt==='目前付款憑證').props.src).toBe(proof);
   expect(btn('確認本輪核款').props.disabled).toBe(true);await ackAndSubmit();
   expect(writes()).toHaveLength(1);expect(Object.keys(writes()[0].input).sort()).toEqual(['expectedRevision','id','proofReview','status']);
   expect(writes()[0].input).toMatchObject({id:1,status:'PENDING',expectedRevision:2,proofReview:{expectedRevision:2,expectedProofEventId:1}});
   expect(memory.rows.payments[0].status).toBe('paid');expect(memory.rows.payment_proof_events.map(e=>e.eventType)).toEqual(['SUBMITTED','APPROVED']);expect(reads().length).toBeGreaterThan(1);
   expect(text()).toContain('發票結果請另行核對');expect(ui.toasts.success).not.toHaveBeenCalled();
 });
 it('detail shortcut reads latest revision/event rather than cached detail',async()=>{
   await mount();click(title('查看詳情'));await flush();
   memory.rows.shipments[0].revision=3;memory.rows.payment_proof_events.push({...structuredClone(memory.rows.payment_proof_events[0]),id:8,operationKey:'synthetic_new_round'});
   click(btn('審核通過'));await flush();await ackAndSubmit();
   expect(writes()[0].input).toMatchObject({expectedRevision:3,proofReview:{expectedRevision:3,expectedProofEventId:8}});expect(memory.rows.shipments[0].revision).toBe(4);
 });
 it('list return uses canonical REJECTED + public reason, never generic reject or admin note',async()=>{
   await mount();click(title('退回'));await flush();expect(writes()).toHaveLength(0);expect(btn('確認退回憑證').props.disabled).toBe(true);
   await ackAndSubmit(true);expect(writes()).toHaveLength(1);expect(writes()[0].input).toMatchObject({status:'PENDING_PAYMENT',proofReview:{reasonCode:'UNREADABLE',customerReason:'合成測試憑證資料不符',expectedProofEventId:1}});
   expect(memory.rows.shipments[0]).toMatchObject({status:'PENDING_PAYMENT',paymentProof:null});expect(memory.rows.payments[0].status).toBe('pending');expect(mocks.auto).not.toHaveBeenCalled();expect(memory.rows.payment_proof_events.at(-1)?.eventType).toBe('REJECTED');
 });
 it('detail return has the same read/manual confirmation/canonical DTO',async()=>{
   await mount();click(title('查看詳情'));await flush();click(btn('退回'));await flush();await ackAndSubmit(true);
   expect(writes()).toHaveLength(1);expect(proofOf(writes()[0].input).expectedRevision).toBe(2);expect(memory.rows.payment_proof_events.at(-1)?.eventType).toBe('REJECTED');
 });
 it('batch is explicitly sequential per-proof review, navigating never claims success or calls ids-only batchApprove',async()=>{
   seedSecond();await mount();click(btn('批量操作'));click(btn('全選本頁 (2)'));click(btn('逐張核對 (2)'));await flush();
   expect(reads().map(c=>c.input.id)).toEqual([1]);expect(writes()).toHaveLength(0);expect(text()).toContain('不代表批量審核成功');
   click(btn('審核通過'));await ackAndSubmit();expect(writes()).toHaveLength(1);click(btn('下一張（不會自動核款）'));await flush();
   expect(reads().at(-1)?.input.id).toBe(2);expect(writes()).toHaveLength(1);expect(btn('確認本輪核款')).toBeUndefined();click(btn('審核通過'));await ackAndSubmit();
   expect(writes()).toHaveLength(2);expect(proofOf(writes()[1].input).expectedProofEventId).toBe(2);expect(memory.rows.shipments.map(r=>r.status)).toEqual(['PENDING','PENDING']);expect(ui.calls.map(c=>c.path)).not.toContain('admin.shipments.batchApprove');expect(ui.toasts.success).not.toHaveBeenCalled();
 });
 it('batch missing proof or failed latest read stays disabled without writes',async()=>{
   seedSecond();memory.rows.shipments[1].paymentProof=null;await mount();click(btn('批量操作'));click(btn('全選本頁 (2)'));click(btn('逐張核對 (2)'));await flush();click(btn('下一張（不會自動核款）'));await flush();
   expect(btn('審核通過').props.disabled).toBe(true);expect(writes()).toHaveLength(0);
 });
 it('logistics editor removes payment transitions, forged generic PENDING remains blocked and ordinary note edit does not approve',async()=>{
   await mount();click(title('編輯'));const select=nodes().find((n:any)=>n.props['data-select']&&n.props.value==='AWAITING_REVIEW');
   expect(nodes().filter((n:any)=>n.type==='option').map((n:any)=>n.props.value)).not.toContain('PENDING');
   select.props.onValueChange('PENDING');host.flush();click(btn('更新'));await flush();expect(writes()).toHaveLength(0);expect(ui.toasts.error).toHaveBeenCalled();
   nodes().find((n:any)=>n.props['data-select']&&n.props.value==='PENDING').props.onValueChange('AWAITING_REVIEW');host.flush();
   nodes().find((n:any)=>n.type==='textarea'&&n.props.placeholder==='內部備註，客戶看不到...').props.onChange({target:{value:'synthetic logistics note'}});host.flush();click(btn('更新'));await flush();
   expect(writes()).toHaveLength(1);expect(writes()[0].input).not.toHaveProperty('proofReview');expect(memory.rows.shipments[0].status).toBe('AWAITING_REVIEW');expect(memory.rows.payments[0].status).toBe('pending');expect(memory.rows.payment_proof_events).toHaveLength(1);
 });
 it('batch logistics PENDING blocks all writes and never silently opens/approves a proof',async()=>{
   seedSecond();await mount();click(btn('批量操作'));click(btn('全選本頁 (2)'));
   nodes().find((n:any)=>n.props['data-select']&&n.props.value==='').props.onValueChange('PENDING');host.flush();vi.stubGlobal('confirm',()=>true);click(btn('確認 (2)'));await flush();
   expect(writes()).toHaveLength(0);expect(reads()).toHaveLength(0);expect(ui.toasts.error).toHaveBeenCalledWith(expect.stringContaining('不會核款'));
 });
 it('stale server version rejects/rolls back, no retry; new explicit latest review only',async()=>{
   await mount();click(title('審核通過'));await flush();memory.rows.shipments[0].revision=3;const before=structuredClone(memory.rows);await ackAndSubmit();
   expect(memory.rows).toEqual(before);expect(writes()).toHaveLength(1);expect(btn('審核通過').props.disabled).toBe(true);expect(text()).toContain('資料已更新');
   ui.failRead=true;click(btn('重新核對本輪'));await flush();expect(btn('審核通過').props.disabled).toBe(true);ui.failRead=false;click(btn('重新核對本輪'));await flush();
   expect(writes()).toHaveLength(1);click(btn('審核通過'));await ackAndSubmit();expect(writes()).toHaveLength(2);expect(writes()[1].input.expectedRevision).toBe(3);expect(memory.rows.shipments[0].status).toBe('PENDING');
 });
 it('changed proof event conflicts with rollback rather than mock always success',async()=>{
   await mount();click(title('審核通過'));await flush();memory.rows.payment_proof_events.push({...structuredClone(memory.rows.payment_proof_events[0]),id:5,operationKey:'synthetic_changed_event'});const before=structuredClone(memory.rows);await ackAndSubmit();expect(memory.rows).toEqual(before);expect(writes()).toHaveLength(1);expect(text()).toContain('資料已更新');
 });
 it('lost response after actual transaction: close/reopen checks original receipt only, never resends',async()=>{
   await mount();click(title('審核通過'));await flush();ui.lose=true;const pendingReceipt=deferred();ui.waitReceipt=pendingReceipt;await ackAndSubmit();const input=writes()[0].input;
   expect(memory.rows.shipments[0].status).toBe('PENDING');expect(btn('確認送出結果')).toBeUndefined();expect(ui.calls.filter(c=>c.path==='admin.shipments.proofReceipt')).toHaveLength(1);click(btn('關閉核對'));await flush();ui.waitReceipt=null;pendingReceipt.resolve();await flush();
   click(title('查看詳情'));await flush();click(btn('付款憑證／原操作結果核對'));await flush();expect(btn('審核通過').props.disabled).toBe(true);expect(btn('確認送出結果')).toBeUndefined();await flush();
   expect(ui.calls.filter(c=>c.path==='admin.shipments.proofReceipt')).toHaveLength(2);expect(ui.calls.filter(c=>c.path==='admin.shipments.proofReceipt').every(c=>c.input.key===proofOf(input).operationKey)).toBe(true);const receipt=ui.calls.find(c=>c.path==='admin.shipments.proofReceipt');expect(receipt).toBeDefined();expect(receipt?.input).toEqual({id:1,key:proofOf(input).operationKey});expect(writes()).toHaveLength(1);expect(text()).toContain('已查到本次原操作回執');expect(JSON.parse(sessionStorage.getItem(FINANCIAL_INDEX_KEY)!)).toEqual([]);
 });
 it('late mutation after account switch never publishes or refreshes B',async()=>{
   await mount();click(title('審核通過'));await flush();ui.waitWrite=deferred();await ackAndSubmit();expect(writes()).toHaveLength(1);
   await resetWebSession(91);await flush();const readCount=reads().length;ui.waitWrite.resolve();await flush();expect(reads()).toHaveLength(readCount);expect(text()).not.toContain('本次核款已確認');expect(sessionStorage.getItem(FINANCIAL_INDEX_KEY)).toBeNull();expect(ui.toasts.success).not.toHaveBeenCalled();
 });
 it('late read from old account cannot appear after real session switch',async()=>{
   ui.waitRead=deferred();await mount();click(title('審核通過'));await flush();const wait=ui.waitRead;await resetWebSession(91);ui.waitRead=null;await flush();wait.resolve();await flush();
   expect(nodes().some((n:any)=>n.type==='img'&&n.props.alt==='目前付款憑證')).toBe(false);expect(writes()).toHaveLength(0);
 });
 it('source guard failure rolls back payment/event writes through the real service',async()=>{
   await mount();click(title('審核通過'));await flush();memory.rows.packages=[];const before=structuredClone(memory.rows);await ackAndSubmit();expect(memory.rows).toEqual(before);expect(writes()).toHaveLength(1);expect(mocks.auto).not.toHaveBeenCalled();expect(memory.rollbacks).toBeGreaterThan(0);
 });
 it('same server guard still refuses missing proof DTO and mixed logistics DTO',async()=>{
   const before=structuredClone(memory.rows);await expect(caller().admin.shipments.updateStatus({id:1,status:'PENDING',expectedRevision:2})).rejects.toMatchObject({code:'PRECONDITION_FAILED'});
   await expect(caller().admin.shipments.updateStatus({...approvedInput(),adminNote:'synthetic'})).rejects.toMatchObject({code:'PRECONDITION_FAILED'});expect(memory.rows).toEqual(before);expect(mocks.db.withTransaction).not.toHaveBeenCalled();
 });
 it('refreshed version/proof invalidates old acknowledgement before any write',async()=>{
   await mount();click(title('審核通過'));await flush();
   nodes().find((n:any)=>n.type==='input'&&n.props.type==='checkbox'&&n.props.onChange).props.onChange({target:{checked:true}});host.flush();
   memory.rows.shipments[0].revision=3;memory.rows.payment_proof_events.push({...structuredClone(memory.rows.payment_proof_events[0]),id:6,operationKey:'synthetic_refreshed_round'});
   click(btn('更新目前憑證（只讀）'));await flush();expect(writes()).toHaveLength(0);
   expect(btn('確認本輪核款').props.disabled).toBe(true);await ackAndSubmit();expect(writes()[0].input).toMatchObject({expectedRevision:3,proofReview:{expectedProofEventId:6}});
 });
 it('legacy current proof reads null event identity and sends existing canonical DTO, never fabricates proof client-side',async()=>{
   memory.rows.payment_proof_events=[];await mount();click(title('審核通過'));await flush();await ackAndSubmit();
   expect(proofOf(writes()[0].input).expectedProofEventId).toBeNull();expect(writes()[0].input).not.toHaveProperty('paymentProof');expect(memory.rows.payment_proof_events.map(e=>e.eventType)).toEqual(['LEGACY_CAPTURE','APPROVED']);
 });
 it('missing actual revision and unavailable read keep the review closed',async()=>{
   memory.rows.shipments[0].revision=undefined;await mount();click(title('審核通過'));await flush();expect(btn('審核通過').props.disabled).toBe(true);expect(writes()).toHaveLength(0);
 });
 it('storage unavailable fails closed before a canonical financial dispatch',async()=>{
   await mount();click(title('審核通過'));await flush();const old=sessionStorage;
   vi.stubGlobal('sessionStorage',{...old,setItem:()=>{throw Error('synthetic_storage_denied');}});await ackAndSubmit();expect(writes()).toHaveLength(0);expect(text()).toContain('本次未發出核款請求');
 });
 it('retains canonical parent mutex and exact-key replay does not duplicate financial events',async()=>{
   const input=approvedInput();const a=await caller().admin.shipments.updateStatus(input);const b=await caller().admin.shipments.updateStatus(input);
   expect(a).toMatchObject({operation:{outcome:'APPLIED'}});expect(b).toMatchObject({operation:{outcome:'REPLAYED'}});if(!('operation' in a)||!('operation' in b))throw Error('PAYMENT_OPERATION_REQUIRED');expect(a.operation.outcome).toBe('APPLIED');expect(b.operation.outcome).toBe('REPLAYED');expect(memory.rows.payment_proof_events.filter(e=>e.eventType==='APPROVED')).toHaveLength(1);expect(memory.lockEvidence[0].table).toBe('shipments');expect(mocks.auto).toHaveBeenCalledOnce();
 });
});
