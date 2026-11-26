import { rbbPaymentConditions } from "./RBB-payment-fixture";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL, sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { TrpcContext } from "./_core/context";
import type { PriceConfirmationLine } from "./services/mallPricing";
const mocks = vi.hoisted(() => ({
  getDb: vi.fn<() => Promise<unknown>>(() => { throw new Error("COMMERCE_DB_MOCK_NOT_CONFIGURED"); }),
  withTransaction: vi.fn<(fn?: unknown) => Promise<unknown>>(() => { throw new Error("COMMERCE_TX_MOCK_NOT_CONFIGURED"); }),
  getUserPermissions: vi.fn<(id: number) => Promise<string[]>>(() => { throw new Error("COMMERCE_GRANT_MOCK_NOT_CONFIGURED"); }),
}));
vi.mock("./db", () => mocks);
vi.mock("./services/amego", () => ({ issueMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); }, queryMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); }, voidMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); }, allowanceMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); },
  issueInvoice: vi.fn(() => {
    throw new Error("REAL_INVOICE_FORBIDDEN");
  }),
  voidInvoice: () => { throw new Error("REAL_INVOICE_FORBIDDEN"); },
  issueAllowance: () => { throw new Error("REAL_INVOICE_FORBIDDEN"); },
  isAmegoAllowanceSuccess: () => { throw new Error("UNCONFIGURED_PROVIDER_MOCK"); },
  getAllowanceNumber: () => { throw new Error("UNCONFIGURED_PROVIDER_MOCK"); },
  queryInvoice: vi.fn(() => {
    throw new Error("REAL_INVOICE_FORBIDDEN");
  }),
  isAmegoSuccess: (r: { code?: number; invoice_number?: string }) =>
    r?.code === 0 && !!r.invoice_number,
}));
import {
  checkout,
  addCart,
  updateCart,
  removeCart,
  saveProduct,
} from "./services/mallCommerce";
import { checkoutHash, event } from "./services/mallCore";
import {
  submitPaymentProof as actualSubmitPaymentProof,
  reviewPayment as actualReviewPayment,
  quoteExtraCharge,
  acceptExtraCharge,
  pendingPaymentCount,
} from "./services/mallPayments";
import {
  cancel,
  expireMallOrders,
  requestReturn,
  reviewReturn,
  recordRefund,
} from "./services/mallReturns";
import { fulfill, completeGroup } from "./services/mallFulfillment";
import { issueMallInvoice, saveSettings } from "./services/mallInvoice";
import { updateItemProgress } from "./services/mallProcurementProgress";
import { updatePackageAtWarehouse } from "./services/warehouses";
import {
  settings,
  parseBankInfo,
  order,
  readCart,
  product,
  publicProduct,
} from "./services/mallQueries";
import { mallRouter } from "./routers/mall";
import { mallAdminRouter } from "./routers/mallAdmin";
import type { MallInputs, MallAdminInputs } from "../shared/mall";
function submitPaymentProof(userId: number, input: Parameters<typeof actualSubmitPaymentProof>[1]) {
  const { operationKey, ...conditions } = rbbPaymentConditions(db.rows, input, "SUBMITTED");
  return actualSubmitPaymentProof(userId, { ...conditions, submissionKey: operationKey, ...input });
}
function reviewPayment(actor: number, input: Parameters<typeof actualReviewPayment>[1]) {
  return actualReviewPayment(actor, { ...rbbPaymentConditions(db.rows, input, input.approved ? "APPROVED" : "REJECTED"), ...(!input.approved ? { reasonCode: "OTHER" as const, customerReason: input.reason } : {}), ...input });
}
const dialect = new PgDialect();
type Row = Record<string, unknown>;
type Table = Parameters<typeof getTableName>[0];
const created = new Date("2026-01-01T00:00:00Z");
/** Executes real generated Drizzle predicates over state. Serialized transaction mock
 * models row/advisory lock exclusion, atomic commit/rollback; it is NOT a live PG test. */
class MemoryDb {
  rows: Record<string, Row[]> = { mall_promotions: [], mall_invoice_intents: [], mall_order_number_counters: [], admin_role_assignments: [], admin_roles: [] };
  calls: string[] = [];
  failTable: string | null = null;
  commits = 0;
  rollbacks = 0;
  private tail = Promise.resolve();
  private fsSavepoint: Record<string, Row[]> | null = null;
  table(name: string) {
    const rows = this.rows[name];
    if (!rows) throw new Error(`UNSUPPORTED_MOCK_TABLE:${name}`);
    return rows;
  }
  constructor() {
    for (const t of [
      "warehouses",
      "mall_products",
      "mall_skus",
      "mall_cart_items",
      "mall_orders",
      "mall_order_items",
      "mall_fulfillment_groups",
      "mall_extra_charge_quotes",
      "mall_payments",
      "payment_proof_events",
      "mall_returns",
      "mall_order_events",
      "mall_settings",
      "system_settings",
      "users",
      "notifications",
      "notification_outbox",
      "packages",
      "invoices",
      "activity_logs",
    ])
      this.rows[t] = [];
  }
  matches(row: Row, condition?: SQL) {
    if (!condition) return true;
    const { sql, params } = dialect.sqlToQuery(condition);
    let expiryEligible = true;
    if (sql.includes('EXISTS (SELECT 1 FROM "mall_payments"')) {
      const p = this.rows.mall_payments.filter(p => p.orderId === row.id);
      const i = this.rows.mall_order_items.filter(i => i.orderId === row.id);
      expiryEligible =
        p.length > 0 &&
        p.every(
          p =>
            p.status === "PENDING" &&
            !p.proofUrl &&
            !p.submittedAt &&
            !p.reviewedAt
        ) &&
        i.every(i => !i.fulfilledAt);
    }
    const baseSql = sql.includes('EXISTS (SELECT 1 FROM "mall_payments"')
      ? sql.slice(0, sql.indexOf(" and EXISTS")) + ")"
      : sql;
    let expression = baseSql
      .replace(
        /"[^"]+"\."([^"]+)"/g,
        (_, field) => `r[${JSON.stringify(field)}]`
      )
      .replace(/\$(\d+)/g, (_, n) => `p[${Number(n) - 1}]`)
      .replace(/\bAND\b/gi, "&&")
      .replace(/\bOR\b/gi, "||")
      .replace(/\bIS NOT NULL\b/gi, "!= null")
      .replace(/\bIS NULL\b/gi, "== null")
      .replace(/<>/g, "!==")
      .replace(/(?<![<>!=])=(?!=)/g, "===")
      .replace(/(r\["[^"]+"\])\s+in\s*\(([^)]+)\)/gi, "[$2].includes($1)");
    try {
      return (
        expiryEligible &&
        !!Function(
          "r",
          "p",
          `return (${expression})`
        )(
          row,
          params.map(value =>
            typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)
              ? new Date(value)
              : value
          )
        )
      );
    } catch {
      throw new Error(`UNSUPPORTED_MOCK_SQL: ${sql}`);
    }
  }
  select(projection?: Row) {
    const state: {
      table: string;
      condition?: SQL;
      limit?: number;
      offset: number;
    } = { table: "", offset: 0 };
    const chain = {
      from: (t: Table) => {
        state.table = getTableName(t);
        this.table(state.table);
        return chain;
      },
      where: (s: SQL) => {
        state.condition = s;
        return chain;
      },
      orderBy: (..._: unknown[]) => chain,
      limit: (n: number) => {
        state.limit = n;
        return chain;
      },
      offset: (n: number) => {
        state.offset = n;
        return chain;
      },
      for: (mode: string) => {
        this.calls.push(`lock:${state.table}:${mode}`);
        return chain;
      },
      then: (resolve: (x: Row[]) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve()
          .then(() => {
            this.calls.push(`select:${state.table}`);
            let result = this.table(state.table)
              .filter(r => this.matches(r, state.condition))
              .map(r => structuredClone(r));
            if (projection && "count" in projection)
              return [{ count: result.length }];
            result = result.slice(
              state.offset,
              state.limit ? state.offset + state.limit : undefined
            );
            if (projection)
              result = result.map(r =>
                Object.fromEntries(
                  Object.entries(projection).map(([key]) => [key, r[key]])
                )
              );
            return result;
          })
          .then(resolve, reject),
    };
    return chain;
  }
  mutation(name: string, apply: () => Row[]) {
    let done: Row[] | undefined;
    const run = () => {
      if (done) return done;
      this.calls.push(`write:${name}`);
      if (this.failTable === name) throw new Error("MOCK_WRITE_FAILED");
      done = apply();
      return structuredClone(done);
    };
    const chain = {
      returning: (_?: unknown) => Promise.resolve().then(run),
      onConflictDoNothing: () => chain,
      then: (resolve: (x: Row[]) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve().then(run).then(resolve, reject),
    };
    return chain;
  }
  insert(t: Table) {
    const name = getTableName(t);
    this.table(name);
    return {
      values: (v: Row | Row[]) => {
        let ignore = false;
        let upsert: Row | null = null;
        let applied: Row[] | undefined;
        const run = () => {
          if (applied) return structuredClone(applied);
          this.calls.push(`write:${name}`);
          if (this.failTable === name) throw new Error("MOCK_WRITE_FAILED");
          applied = (Array.isArray(v) ? v : [v]).flatMap(fields => {
            if (name === "mall_order_number_counters") {
              if (!upsert || typeof fields.lastSequence !== "bigint") throw new Error("UNSUPPORTED_FS_UPSERT");
              const existing = this.table(name).find(r => r.taipeiMinute === fields.taipeiMinute);
              if (existing) {
                const increment = upsert.lastSequence;
                if (!(increment instanceof SQL) || dialect.sqlToQuery(increment).sql !== '"mall_order_number_counters"."lastSequence" + 1' || typeof existing.lastSequence !== "bigint") throw new Error("UNSUPPORTED_FS_INCREMENT");
                existing.lastSequence += BigInt(1);
                existing.updatedAt = structuredClone(upsert.updatedAt);
                return [existing];
              }
            } else if (upsert) throw new Error(`UNSUPPORTED_UPSERT:${name}`);
            const duplicate = name === "mall_order_events" ? this.table(name).some(r => r.orderId === fields.orderId && r.dedupeKey === fields.dedupeKey)
              : name === "mall_payments" ? fields.quoteId != null && this.table(name).some(r => r.quoteId === fields.quoteId)
              : name === "mall_invoice_intents" ? this.table(name).some(r => r.orderId === fields.orderId)
              : name === "mall_orders" ? this.table(name).some(r => r.orderNo === fields.orderNo) : false;
            if (duplicate) {
              if (ignore) return [];
              throw Object.assign(new Error(`MOCK_UNIQUE_CONFLICT:${name}`), { code: "23505", constraint: name === "mall_orders" ? "mallOrders_orderNo_unique" : `${name}_unique` });
            }
            const row: Row = { id: Math.max(0, ...this.table(name).map(r => Number(r.id))) + 1, ...defaults(name), ...(name==="payment_proof_events"||name==="mall_order_events"?{createdAt:new Date()}:{}), ...structuredClone(fields) };
            this.table(name).push(row);
            return [row];
          });
          return structuredClone(applied);
        };
        const chain = {
          onConflictDoNothing: () => { ignore = true; return chain; },
          onConflictDoUpdate: (config: { target: { name: string }; set: Row }) => {
            if (name !== "mall_order_number_counters" || config.target.name !== "taipeiMinute") throw new Error("UNSUPPORTED_UPSERT_TARGET");
            upsert = config.set;
            return chain;
          },
          returning: (projection?: Row) => Promise.resolve().then(run).then(rows => projection ? rows.map(row => Object.fromEntries(Object.keys(projection).map(key => [key, row[key]]))) : rows),
          then: (resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject),
        };
        return chain;
      },
    };
  }
  update(t: Table) {
    const name = getTableName(t);
    return {
      set: (fields: Row) => ({
        where: (condition: SQL) =>
          this.mutation(name, () =>
            this.rows[name]
              .filter(r => this.matches(r, condition))
              .map(row => {
                for (const [k, v] of Object.entries(fields))
                  if (v instanceof SQL) {
                    const query = dialect.sqlToQuery(v);
                    if (!/^"[^"]+"\."revision" \+ 1$/.test(query.sql) || typeof row[k] !== "number") throw new Error(`UNSUPPORTED_MOCK_UPDATE:${query.sql}`);
                    row[k] = row[k] + 1;
                  } else row[k] = structuredClone(v);
                return row;
              })
          ),
      }),
    };
  }
  delete(t: Table) {
    const name = getTableName(t);
    return {
      where: (condition: SQL) =>
        this.mutation(name, () => {
          const deleted = this.rows[name].filter(r =>
            this.matches(r, condition)
          );
          this.rows[name] = this.rows[name].filter(
            r => !this.matches(r, condition)
          );
          return deleted;
        }),
    };
  }
  async execute(s: SQL) {
    const query = dialect.sqlToQuery(s).sql;
    if (query === "SAVEPOINT mall_fs_insert") {
      if (this.fsSavepoint) throw new Error("MOCK_NESTED_FS_SAVEPOINT");
      this.fsSavepoint = structuredClone(this.rows);
    } else if (query === "ROLLBACK TO SAVEPOINT mall_fs_insert") {
      if (!this.fsSavepoint) throw new Error("MOCK_MISSING_FS_SAVEPOINT");
      this.rows = structuredClone(this.fsSavepoint);
    } else if (query === "RELEASE SAVEPOINT mall_fs_insert") {
      if (!this.fsSavepoint) throw new Error("MOCK_MISSING_FS_SAVEPOINT");
      this.fsSavepoint = null;
    } else if (query.includes("pg_advisory_xact_lock")) this.calls.push("advisory");
    else throw new Error(`UNSUPPORTED_MOCK_EXECUTE:${query}`);
    this.calls.push(`execute:${query}`);
    return [];
  }
  async transaction<T>(fn: (tx: MemoryDb) => Promise<T>): Promise<T> {
    let release!: () => void;
    const previous = this.tail;
    this.tail = new Promise<void>(r => (release = r));
    await previous;
    const before = structuredClone(this.rows);
    try {
      const result = await fn(this);
      this.commits++;
      return result;
    } catch (e) {
      this.rows = before;
      this.rollbacks++;
      throw e;
    } finally {
      this.fsSavepoint = null;
      release();
    }
  }
}
function defaults(table: string): Row {
  const common = { revision: 1, createdAt: created, updatedAt: created };
  if (table === "packages") return { ...common, shipmentId: null };
  if (table === "mall_invoice_intents") return { ...common, attemptedAt: null, confirmedAt: null, lastError: null };
  if (table === "invoices") return { ...common, shipmentId: null, invoiceNumber: null, randomNumber: null, invoiceDate: null };
  if (table === "mall_orders")
    return {
      ...common,
      status: "OPEN",
      paymentStatus: "PENDING",
      currency: "TWD",
      invoiceStatus: "NONE",
      invoiceId: null,
      invoiceNumber: null,
      invoiceRequestKey: null,
      expiresAt: null,
      paymentWindowHours: null,
      cancelledAt: null,
      completedAt: null,
    };
  if (table === "mall_order_items")
    return {
      ...common,
      reservationReleasedAt: null,
      fulfilledAt: null,
      receivedBackAt: null,
      restockedAt: null,
      packageId: null,
      trackingNumber: null,
      carrier: null,
    };
  if (table === "mall_fulfillment_groups")
    return {
      ...common,
      status: "PENDING",
      quoteRevision: 0,
      trackingNumber: null,
      carrier: null,
      fulfilledAt: null,
      completedAt: null,
    };
  if (table === "mall_payments")
    return {
      ...common,
      status: "PENDING",
      currency: "TWD",
      groupId: null,
      quoteId: null,
      proofUrl: null,
      bankLastFive: null,
      note: null,
      submittedAt: null,
      reviewedAt: null,
      reviewReason: null,
      reviewedBy: null,
    };
  if (table === "mall_returns")
    return {
      ...common,
      status: "REQUESTED",
      requestedAt: created,
      reviewReason: null,
      refundedAmount: null,
      bankReference: null,
      refundedAt: null,
      receivedItemIds: [],
      restockedItemIds: [],
      reviewedAt: null,
      receivedAt: null,
    };
  if (table === "mall_extra_charge_quotes")
    return { ...common, status: "QUOTED", acceptedAt: null };
  return common;
}
let db: MemoryDb;
const checkoutInput: MallInputs["checkout"] = {
  cartItemIds: [1],
  idempotencyKey: "test_checkout_1",
  recipient: {
    name: "測試收件人",
    phone: "TEST_PHONE",
    address: "測試專用地址",
  },
  invoice: { email: "test@example.invalid" },
};
const proof = "https://res.cloudinary.com/test-only/image/upload/proof.jpg";
function seed() {
  db.rows.users = [{ id: 10, lineUserId: "TEST_LINE", name: "測試會員姓名", memberNo: "RP000010", isActive: true, permissions: [] }, { id: 99, isActive: true, permissions: ["invoices", "mall_orders", "warehouse_scan", "shipments", "warehouse_scope:1"] }];
  db.rows.system_settings = [
    {
      id: 1,
      settingKey: "cloudinary_cloud_name",
      key: "cloudinary_cloud_name",
      value: "test-only",
    },
  ];
  db.rows.mall_settings = [
    {
      id: 1,
      enabled: true,
      paymentWindowHours: null,
      notices: [],
      revision: 1,
    },
  ];
  db.rows.warehouses = [
    {
      id: 1,
      code: "TEST_W1",
      name: "測試倉",
      recipient: "測試收件人",
      phone: "TEST_PHONE",
      postalCode: "",
      address: "測試專用地址",
      isActive: true,
      isDefault: true,
      ...defaults("warehouses"),
    },
  ];
  db.rows.mall_products = [
    {
      id: 1,
      name: "測試商品",
      description: "測試文字",
      imageUrls: [proof],
      warehouseId: 1,
      isActive: true,
      sortOrder: 0,
      ...defaults("mall_products"),
    },
  ];
  db.rows.mall_skus = [
    {
      id: 1,
      productId: 1,
      skuCode: "TEST_SKU",
      combinationKey: '["藍","","標準"]',
      color: "藍",
      size: "",
      style: "標準",
      imageUrl: proof,
      warehousePrice: "100.25",
      directPrice: "200.50",
      saleMode: "IN_STOCK",
      stockOnHand: 10,
      stockReserved: 0,
      preorderLimit: null,
      preorderReserved: 0,
      leadTimeDays: null,
      batchKey: "",
      isActive: true,
      ...defaults("mall_skus"),
    },
  ];
  db.rows.mall_cart_items = [
    {
      id: 1,
      userId: 10,
      productId: 1,
      skuId: 1,
      quantity: 2,
      deliveryMode: "WAREHOUSE",
      selected: true,
      ...defaults("mall_cart_items"),
    },
  ];
}
beforeEach(() => {
  vi.clearAllMocks();
  db = new MemoryDb();
  seed();
  mocks.getDb.mockResolvedValue(db);
  mocks.withTransaction.mockImplementation((fn?: unknown) => {
    if (typeof fn !== "function") throw new Error("COMMERCE_MISSING_TRANSACTION_CALLBACK");
    return db.transaction(fn as (tx: MemoryDb) => Promise<unknown>);
  });
  mocks.getUserPermissions.mockImplementation(async (id: number) => {
    const user = db.rows.users.find(row => row.id === id);
    if (!user?.isActive || !Array.isArray(user.permissions)) return [];
    return user.permissions.filter((grant): grant is string => typeof grant === "string");
  });
});
const first = () => checkout(10, checkoutInput);
async function approveBase() {
  const result = await first();
  await submitPaymentProof(10, { orderId: result.orderId, proofUrl: proof });
  await reviewPayment(99, { paymentId: 1, approved: true });
  return result;
}
function progressInput(target: MallAdminInputs["updateItemProgress"]["target"], requestKey: string, itemIds = [1], reference?: string): MallAdminInputs["updateItemProgress"] {
  return { orderId: 1, groupId: 1, target, requestKey, expectedOrderRevision: Number(db.rows.mall_orders[0].revision), expectedGroupRevision: Number(db.rows.mall_fulfillment_groups[0].revision),
    items: itemIds.map(itemId => ({ itemId, expectedRevision: Number(db.rows.mall_order_items.find(row => row.id === itemId)?.revision ?? 1) })), reason: "隔離測試貨態", ...(reference ? { evidence: { reference } } : {}) };
}
const making = () => updateItemProgress(99, progressInput("MAKING", "legacy_commerce_making"));
const dispatchInput = (trackingNumber: string, itemIds = [1]) => progressInput(db.rows.mall_fulfillment_groups[0].deliveryMode === "WAREHOUSE" ? "CHINA_IN_TRANSIT" : "DIRECT_TW_IN_TRANSIT", `legacy_dispatch_${trackingNumber}`, itemIds, trackingNumber);
const dispatch = (trackingNumber: string, itemIds = [1]) => updateItemProgress(99, dispatchInput(trackingNumber, itemIds));
function configureInvoiceMerchant() {
  db.rows.system_settings.push({ id: 2, key: "amego_company_ban", settingKey: "amego_company_ban", value: "12345678" });
}
const ctx = (role = "user", id = 10) =>
  ({
    user: { id, role, email: null },
    req: {},
    res: {},
  }) as unknown as TrpcContext;

import { emptyCampaignState } from './services/inviteCampaignStore';
import { defaultCampaignConfig } from '../shared/inviteCampaign';
import { campaignPriceSnapshot, debitMallCampaignCredit,returnMallCampaignCredit,createMallTrustedPurchaseClaims } from './services/mallCampaignBridge';
import { createPrivacyCrypto } from './services/privateVerificationObjects';
import { mintPriceConfirmation,assertPriceConfirmation } from './services/mallPricing';
import { recordCampaignEvidence } from './services/mallFulfillment';
const selection={campaignId:'closure',expectedRevision:0,termsVersion:'draft-1',accepted:true as const};
const enabled={inviteCampaignSchemaVersion:1,inviteCampaignEnabled:true,inviteCampaignCommerceIntegrated:true,inviteCampaignFinancialStageApproved:true,inviteCampaignCoreSchemaVersion:1};
function stage(){
 db.rows.system_settings.push({id:50,key:'feature_config',settingKey:'feature_config',value:enabled});
 const config={...defaultCampaignConfig('closure',[1,2]),status:'OPEN' as const,startsAt:'2026-01-01T00:00:00.000Z',endsAt:'2027-01-01T00:00:00.000Z',outboundDeadline:'2027-02-01T00:00:00.000Z',claimDeadline:'2027-03-01T00:00:00.000Z',quotaDaily:10};
 for(const name of ['invite_campaign_configs','invite_campaign_orders','invite_campaign_relations','invite_campaign_codes','invite_campaign_claims','invite_campaign_ledger','invite_campaign_receipts','invite_campaign_batches','invite_campaign_bank_refs','invite_campaign_consumptions','invite_campaign_facts','invite_campaign_credit_authorizations','mall_campaign_credit_debits','mall_campaign_credit_returns','mall_campaign_paid_evidence','mall_campaign_purchase_anchors','private_verification_entities'])db.rows[name]=[];
 db.rows.invite_campaign_state=[{revision:0,dto:{...emptyCampaignState(),configs:[config]}}];
 const baseSelect=db.select.bind(db),baseExecute=db.execute.bind(db);
 db.select=((projection?:Row)=>{const original=baseSelect(projection);const from=original.from;
 original.from=((table:Table)=>{
  if(!(table instanceof SQL))return from(table);
  const text=dialect.sqlToQuery(table).sql;let values:Row[];
  if(text.includes("to_regclass"))values=[{core:'mall_campaign_core_schema'}];
  else if(text==='mall_campaign_core_schema')values=[{version:1}];
  else if(text==='invite_campaign_state')values=[{dto:db.rows.invite_campaign_state[0].dto}];
  else throw new Error(`UNSUPPORTED_SPECIAL_SELECT:${text}`);
  const chain={where:()=>chain,then:(resolve:any,reject:any)=>Promise.resolve(structuredClone(values)).then(resolve,reject)};
  return chain as any;
 }) as typeof original.from;return original;}) as typeof db.select;
 db.execute=async(query:SQL)=>{
  const {sql:text,params:p}=dialect.sqlToQuery(query);db.calls.push(`special:${text}`);
  if(text.includes('pg_advisory_xact_lock(170725, 4)'))return {rows:[]} as any;
  if(text.includes('SELECT value FROM system_settings'))return {rows:[{value:enabled}]} as any;
  if(text.includes("to_regclass('invite_campaign_state')"))return {rows:[{state:'yes',facts:'yes'}]} as any;
  if(text.includes('SELECT revision, dto'))return {rows:structuredClone(db.rows.invite_campaign_state)} as any;
  if(text.includes('SELECT s.id FROM mall_skus'))return {rows:[{id:p[0]}]} as any;
  if(text.includes('count(DISTINCT o.id)'))return {rows:[{count:0}]} as any;
  if(text.includes('UPDATE invite_campaign_state')){db.rows.invite_campaign_state[0]={revision:Number(p[1])+1,dto:JSON.parse(String(p[0]))};return {rows:[{revision:Number(p[1])+1}]} as any;}
  if(text.includes('SELECT order_key FROM invite_campaign_credit_authorizations'))return {rows:db.rows.invite_campaign_credit_authorizations.filter(r=>r.order_key===p[0]&&r.owner_id===p[1]&&r.money_cents===p[2])} as any;
  if(text.includes('SELECT coalesce(sum(d.money_cents)'))return {rows:[{used:String(db.rows.mall_campaign_credit_debits.filter(r=>r.source_claim_id===p[0]&&!db.rows.mall_campaign_credit_returns.some(v=>v.order_id===r.order_id)).reduce((n,r)=>n+Number(r.money_cents),0))}]} as any;
  if(text.startsWith('SELECT source_claim_id'))return {rows:db.rows.mall_campaign_credit_debits.filter(r=>r.order_id===p[0]&&r.owner_id===p[1])} as any;
  if(text.startsWith("SELECT event_id FROM invite_campaign_facts WHERE order_key="))return {rows:db.rows.invite_campaign_facts.filter(r=>r.order_key===p[0]&&r.kind==='OUTBOUND').map(r=>({event_id:r.event_id}))} as any;
  if(text.startsWith('INSERT INTO')){
   const table=text.match(/^INSERT INTO (\w+)/)![1];if(db.failTable===table)throw new Error('LATE_CAMPAIGN_WRITE_FAILED');
   const fields=text.match(/^INSERT INTO \w+\(([^)]+)\)/)![1].split(',');
   if(table==='mall_campaign_purchase_anchors'){db.rows[table].push({order_id:p[0],owner_id:p[1],event_id:p[2],identity_review_id:null,subject_key:null});return {rows:[]} as any;}
   const row=Object.fromEntries(fields.map((f,i)=>[f,p[i]]));
   if(table==='mall_campaign_credit_debits'&&db.rows[table].some(r=>r.order_id===row.order_id&&r.source_claim_id===row.source_claim_id))throw new Error('duplicate debit');
   if(table==='invite_campaign_facts'&&db.rows[table].some(r=>r.event_id===row.event_id))return {rows:[]} as any;
   db.rows[table].push(row);return {rows:table==='invite_campaign_facts'?[{event_id:row.event_id}]:[]} as any;
  }
  return baseExecute(query);
 };
 db.rows.mall_cart_items[0].quantity=1;vi.stubEnv('JWT_SECRET','synthetic-closure-test-only-key-0123456789');
 return config;
}
function current(){return db.rows.invite_campaign_state[0].dto as import('../shared/inviteCampaign').CampaignState;}
async function quote(campaign=true,credit?:number){return readCart(db as any,10,{cartItemIds:[1],...(campaign?{campaign:selection}:{}),...(credit?{shoppingCreditMoneyCents:credit}:{})});}
async function campaignCheckout(key='commerce-closure-01',credit?:number){const q=await quote(true,credit);return checkout(10,{...checkoutInput,idempotencyKey:key,campaign:selection,...(credit?{shoppingCreditMoneyCents:credit}:{}),priceConfirmation:{token:q.priceConfirmationToken!,confirmed:true}});}
async function paid(){const order=await campaignCheckout();await submitPaymentProof(10,{orderId:order.orderId,proofUrl:proof});await reviewPayment(99,{paymentId:1,approved:true,bankEvidenceReference:'bank-synthetic-full-01'});return order;}
describe('10 closure actual mallCommerce/mallPayments/mallFulfillment synthetic original transaction',()=>{
 it('OFF actual checkout normal price/stock/cart and no new table access',async()=>{const r=await first();expect(r.amount).toBe('200.50');expect(db.rows.mall_skus[0].stockReserved).toBe(2);expect(db.calls.join('\n')).not.toContain('invite_campaign');expect(db.calls.join('\n')).not.toContain('mall_campaign');});
 it('explicit activity uses real order id, stock/cart/payment and reserve one TX',async()=>{stage();const r=await campaignCheckout();expect(r.amount).toBe('600.00');expect(current().orders[0].orderKey).toBe(`MALL-${r.orderId}`);expect(db.rows.mall_payments[0].amount).toBe('600.00');expect(db.rows.mall_cart_items).toHaveLength(0);expect(db.rows.mall_skus[0].stockReserved).toBe(1);expect(db.commits).toBe(1);});
 it('missing token activity rejects no order/inventory write',async()=>{stage();await expect(checkout(10,{...checkoutInput,campaign:selection})).rejects.toThrow('PRICE_CONFIRMATION');expect(db.rows.mall_orders).toHaveLength(0);expect(current().orders).toHaveLength(0);expect(db.rows.mall_skus[0].stockReserved).toBe(0);});
 it('signed mapping invalidation ignores unchanged amount but denies new revision/terms/mapping',async()=>{const c=stage();const q=await quote();const old=q.priceConfirmationToken!;current().configs[0].skuIds=[1];await expect(checkout(10,{...checkoutInput,campaign:selection,priceConfirmation:{token:old,confirmed:true}})).rejects.toThrow('PRICE_CHANGED');expect(db.rows.mall_orders).toHaveLength(0);});
 it('campaign per-unit quantity and mixed lines fail before reservation',async()=>{stage();db.rows.mall_cart_items[0].quantity=2;await expect(quote()).rejects.toThrow('一件');expect(current().orders).toHaveLength(0);});
 it('same key checkout exact replay does not double stock/quota/BASE',async()=>{stage();const q=await quote();const d={...checkoutInput,campaign:selection,priceConfirmation:{token:q.priceConfirmationToken!,confirmed:true}};const first=await checkout(10,d);const again=await checkout(10,d);expect(again.orderId).toBe(first.orderId);expect(current().orders).toHaveLength(1);expect(db.rows.mall_payments).toHaveLength(1);expect(db.rows.mall_skus[0].stockReserved).toBe(1);});
 it('campaign same owner another SKU/delivery denied after real ID creates and rolls back original stock',async()=>{stage();await campaignCheckout();db.rows.mall_cart_items=[{id:2,userId:10,productId:1,skuId:1,quantity:1,deliveryMode:'DIRECT_TW',selected:true,...defaults('mall_cart_items')}];const q=await readCart(db as any,10,{cartItemIds:[2],campaign:selection});await expect(checkout(10,{...checkoutInput,cartItemIds:[2],idempotencyKey:'different-order-01',campaign:selection,priceConfirmation:{token:q.priceConfirmationToken!,confirmed:true}})).rejects.toThrow('限購');expect(db.rows.mall_orders).toHaveLength(1);expect(db.rows.mall_skus[0].stockReserved).toBe(1);});
 it('late campaign persist failure rolls back real order/payment/cart and all stock',async()=>{stage();db.failTable='invite_campaign_orders';await expect(campaignCheckout()).rejects.toThrow('LATE_CAMPAIGN');expect(db.rows.mall_orders).toHaveLength(0);expect(db.rows.mall_payments).toHaveLength(0);expect(db.rows.mall_cart_items).toHaveLength(1);expect(db.rows.mall_skus[0].stockReserved).toBe(0);expect(current().orders).toHaveLength(0);});
 it('real BASE approval capture uses persisted proof event time/id, not updatedAt or payload money',async()=>{stage();await paid();const o=current().orders[0];expect(o.paidMoneyCents).toBe(60000);expect(o.paymentEventId).toMatch(/^MALL_PAID_\d+$/);expect(db.rows.mall_campaign_paid_evidence).toHaveLength(1);expect(db.rows.mall_campaign_purchase_anchors[0]).toMatchObject({owner_id:10,identity_review_id:null});});
 it('BASE absent bank evidence rolls back approval/proof/ledger',async()=>{stage();const r=await campaignCheckout();await submitPaymentProof(10,{orderId:r.orderId,proofUrl:proof});await expect(reviewPayment(99,{paymentId:1,approved:true})).rejects.toThrow('银行'.replace('银','銀'));expect(db.rows.mall_payments[0].status).toBe('REVIEWING');expect(current().orders[0].paymentEventId).toBeNull();});
 it('cancel before outbound real path releases quota but member cannot rebuy',async()=>{stage();const r=await campaignCheckout();await cancel(10,{orderId:r.orderId,reason:'原單取消'});expect(current().orders[0].canceledAt).not.toBeNull();expect(db.rows.mall_skus[0].stockReserved).toBe(0);expect(current().orders).toHaveLength(1);});
 it('explicit overseas evidence owns original order CAS and source event; normal fulfill not used',async()=>{stage();await paid();db.rows.users[1].role='admin';const at=new Date().toISOString();const result=await recordCampaignEvidence(99,{orderId:1,expectedOrderRevision:Number(db.rows.mall_orders[0].revision),operationKey:'overseas-event-key',kind:'OUTBOUND',evidenceReference:'overseas-synthetic-original',occurredAt:at,reason:'海外倉原出庫核對'});expect(result.state).toBe('CONFIRMED');expect(current().orders[0].outboundEventId).toBe(`MALL_OUTBOUND_${result.eventId}`);expect(db.rows.mall_order_events.some(e=>e.type==='CAMPAIGN_OUTBOUND')).toBe(true);expect(current().orders[0].outboundEvidenceReference).toBe('overseas-synthetic-original');});
 it('outbound evidence stale CAS cannot mutate fact',async()=>{stage();await paid();await expect(recordCampaignEvidence(99,{orderId:1,expectedOrderRevision:1,operationKey:'stale-outbound-key',kind:'OUTBOUND',evidenceReference:'source',occurredAt:new Date().toISOString(),reason:'原證據'})).rejects.toThrow('REVISION_CONFLICT');expect(current().orders[0].outboundEventId).toBeNull();});
 it('UNKNOWN private key refuses authoritative purchase read before DB',async()=>{const get=vi.fn();await expect(createMallTrustedPurchaseClaims(get,createPrivacyCrypto({})).resolve({ownerId:10,claimReference:'claim',purchaseReference:'MALL-1'})).rejects.toThrow('key未知');expect(get).not.toHaveBeenCalled();});
 it('shopping credit checkout signed reduction, BASE payment and source debit commit same original TX',async()=>{stage();const s=current();s.claims.push({id:'issued',ownerId:10,campaignId:'earlier',orderKey:'MALL-900',year:2026,kind:'CREDIT',status:'CREDIT_ISSUED',revision:1,grossMoneyCents:70000,feeMoneyCents:0,netMoneyCents:70000,createdAt:'2026-01-01T00:00:00.000Z',identity:{ownerId:10,orderKey:'MALL-900',subjectKey:'synthetic-subject-10',purchaserSubjectKey:'synthetic-subject-10',reliableAnnualDedup:true,proofReference:'synthetic-verified-original',verifiedAt:'2026-01-01T00:00:00.000Z'},safety:null,batchId:null,bankReference:null,reason:null});s.ledger.push({id:'L-issued',campaignId:'earlier',ownerId:10,kind:'CREDIT_ISSUED',reference:'issued',moneyCents:70000,at:'2026-01-01T00:00:00.000Z'});const q=await quote(false,1000);const r=await checkout(10,{...checkoutInput,idempotencyKey:'credit-checkout-01',shoppingCreditMoneyCents:1000,priceConfirmation:{token:q.priceConfirmationToken!,confirmed:true}});expect(r.amount).toBe('90.25');expect(db.rows.mall_payments[0].amount).toBe('90.25');expect(db.rows.mall_campaign_credit_debits[0]).toMatchObject({order_id:r.orderId,source_claim_id:'issued',money_cents:1000});expect(current().receipts.some(v=>v.kind==='CONSUME')).toBe(true);expect(db.commits).toBe(1);await cancel(10,{orderId:r.orderId,reason:'取消原折抵單'});expect(current().ledger.filter(l=>l.kind==='CREDIT_RETURNED')).toHaveLength(1);expect(db.rows.mall_campaign_credit_returns[0].money_cents).toBe(1000);expect(db.calls.join('\n')).not.toContain('wallet');});
 it('credit exceeds source or unsigned spend rolls back real stock/order, no standalone debit',async()=>{stage();await expect(campaignCheckout('credit-insufficient',10000)).rejects.toThrow('不足');expect(db.rows.mall_orders).toHaveLength(0);expect(db.rows.mall_skus[0].stockReserved).toBe(0);expect(db.rows.mall_campaign_credit_debits).toHaveLength(0);});
});
