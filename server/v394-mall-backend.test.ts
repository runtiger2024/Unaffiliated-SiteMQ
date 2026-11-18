import { rbbPaymentConditions } from "./RBB-payment-fixture";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { TrpcContext } from "./_core/context";
import type { PriceConfirmationLine } from "./services/mallPricing";
const mocks = vi.hoisted(() => ({
  getDb: vi.fn<() => Promise<unknown>>(() => { throw new Error("COMMERCE_DB_MOCK_NOT_CONFIGURED"); }),
  withTransaction: vi.fn<(fn?: unknown) => Promise<unknown>>(() => { throw new Error("COMMERCE_TX_MOCK_NOT_CONFIGURED"); }),
  getUserPermissions: vi.fn<(id: number) => Promise<string[]>>(() => { throw new Error("COMMERCE_GRANT_MOCK_NOT_CONFIGURED"); }),
}));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => mocks);
// Read-only legacy cart assertions do not exercise signing or submit this sentinel to checkout.
// Retain every actual pricing resolver and checkout confirmation guard; no secret/env fallback.
vi.mock("/home/ubuntu/piggy-code-review/server/services/mallPricing.ts", async importOriginal => ({
  ...await importOriginal<typeof import("./services/mallPricing")>(),
  mintPriceConfirmation: (userId: number, lines: readonly PriceConfirmationLine[], at: Date) => {
    if (userId !== 10 || !lines.length || lines.some(line => line.warehousePricing.promotion || line.directPricing.promotion)) throw new Error("UNCONFIGURED_CART_SIGNER_FIXTURE");
    return { priceConfirmationToken: "READ_ONLY_TEST_SIGNER_NOT_A_VALID_CHECKOUT_TOKEN", priceConfirmationExpiresAt: at.toISOString() };
  },
}));
vi.mock("/home/ubuntu/piggy-code-review/server/services/amego.ts", () => ({ issueMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); }, queryMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); }, voidMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); }, allowanceMallInvoiceExact: () => { throw new Error("UNCONFIGURED_EXACT_INVOICE_PROVIDER"); },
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
            const row: Row = { id: Math.max(0, ...this.table(name).map(r => Number(r.id))) + 1, ...defaults(name), ...structuredClone(fields) };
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
describe("商城交易與授權", () => {
  it("checkout snapshots exact server prices, owns cart, reserves stock and atomically creates outbox", async () => {
    const result = await first();
    expect(result.amount).toBe("200.50");
    expect(db.rows.mall_orders[0].expiresAt).toBeNull();
    expect(db.rows.mall_orders[0].orderNo).toMatch(/^FS\d{12}-588$/);
    expect(db.rows.mall_orders[0].memberSnapshot).toMatchObject({ userId: 10, memberNo: "RP000010", name: "測試會員姓名" });
    expect(db.rows.mall_orders[0].recipientSnapshot).toBeNull();
    expect(db.rows.mall_fulfillment_groups[0].recipientSnapshot).toBeNull();
    expect(db.rows.mall_skus[0].stockReserved).toBe(2);
    expect(db.rows.mall_cart_items).toHaveLength(0);
    expect(db.rows.mall_order_items[0].snapshot).toMatchObject({
      warehousePrice: "100.25",
      directPrice: "200.50",
      unitPrice: "100.25",
    });
    expect(db.rows.notifications).toHaveLength(1);
    expect(db.rows.notification_outbox).toHaveLength(1);
    expect(db.rows.notifications[0].link).toContain("orderId=1");
    expect(db.calls).toContain("lock:mall_cart_items:update");
    expect(db.calls).toContain("lock:mall_skus:update");
    expect(db.calls).toContain("lock:warehouses:update");
  });
  it("concurrent retry commits only one order/reservation/event", async () => {
    const [a, b] = await Promise.all([first(), first()]);
    expect(a).toEqual(b);
    expect(db.rows.mall_orders).toHaveLength(1);
    expect(db.rows.mall_skus[0].stockReserved).toBe(2);
    expect(db.rows.notification_outbox).toHaveLength(1);
    expect(db.rows.mall_order_number_counters).toHaveLength(1);
    expect(db.rows.mall_order_number_counters[0].lastSequence).toBe(BigInt(588));
  });
  it("same key different payload is conflict without writes", async () => {
    await first();
    await expect(
      checkout(10, {
        ...checkoutInput,
        recipient: { ...checkoutInput.recipient, name: "不同" },
      })
    ).rejects.toThrow("不同內容");
    expect(db.rows.mall_orders).toHaveLength(1);
  });
  it("canonical checkout hash normalizes cart order only", () => {
    expect(checkoutHash({ ...checkoutInput, cartItemIds: [2, 1] })).toBe(
      checkoutHash({ ...checkoutInput, cartItemIds: [1, 2] })
    );
    expect(checkoutHash({ ...checkoutInput, customerNote: "a" })).not.toBe(
      checkoutHash(checkoutInput)
    );
  });
  it("DB failure in notification rolls back ALL order and stock writes", async () => {
    db.failTable = "notification_outbox";
    await expect(first()).rejects.toThrow("MOCK_WRITE_FAILED");
    expect(db.rows.mall_orders).toHaveLength(0);
    expect(db.rows.mall_skus[0].stockReserved).toBe(0);
    expect(db.rows.mall_cart_items).toHaveLength(1);
    expect(db.rows.mall_order_events).toHaveLength(0);
    expect(db.rollbacks).toBe(1);
    expect(db.rows.mall_order_number_counters).toHaveLength(0);
  });
  it("aggregate reservation across delivery modes cannot oversell", async () => {
    db.rows.mall_skus[0].stockOnHand = 3;
    db.rows.mall_cart_items.push({
      ...db.rows.mall_cart_items[0],
      id: 2,
      deliveryMode: "DIRECT_TW",
    });
    await expect(
      checkout(10, { ...checkoutInput, cartItemIds: [1, 2] })
    ).rejects.toThrow("可售數量不足");
    expect(db.rows.mall_skus[0].stockReserved).toBe(0);
    expect(db.rows.mall_orders).toHaveLength(0);
  });
  it("preorder has finite allocation and snapshotted leadtime", async () => {
    Object.assign(db.rows.mall_skus[0], {
      saleMode: "PREORDER",
      preorderLimit: 3,
      leadTimeDays: 30,
    });
    await first();
    expect(db.rows.mall_skus[0].preorderReserved).toBe(2);
    expect(db.rows.mall_order_items[0].leadTimeDays).toBe(30);
  });
  it("checkout does not own another member cart", async () => {
    db.rows.mall_cart_items[0].userId = 20;
    await expect(first()).rejects.toThrow("購物車");
    expect(db.rows.mall_orders).toHaveLength(0);
  });
  it("disabled storefront blocks purchase but existing order remains accessible", async () => {
    await first();
    db.rows.mall_settings[0].enabled = false;
    expect((await order(1, 10)).id).toBe(1);
    await expect(product(1)).rejects.toThrow("未開放");
    await expect(order(1, 20)).rejects.toThrow("找不到");
  });
  it("cart CRUD is per owner, selected subtotal exact, direct uses direct price", async () => {
    expect((await readCart(db as never, 10)).subtotal).toBe("200.50");
    await updateCart(10, {
      id: 1,
      deliveryMode: "DIRECT_TW",
      quantity: 3,
      selected: false,
    });
    expect((await readCart(db as never, 10)).subtotal).toBe("0.00");
    await updateCart(10, { id: 1, selected: true });
    expect((await readCart(db as never, 10)).subtotal).toBe("601.50");
    await expect(removeCart(20, { ids: [1] })).rejects.toThrow("找不到");
    await removeCart(10, { ids: [1] });
    expect(db.rows.mall_cart_items).toHaveLength(0);
    await addCart(10, { skuId: 1, quantity: 1, deliveryMode: "WAREHOUSE" });
    expect(db.rows.mall_cart_items[0].userId).toBe(10);
  });
  it("public projections never contain inventory reservations/revision", async () => {
    const p = publicProduct(await product(1));
    expect(p).not.toHaveProperty("revision");
    expect(p.skus[0]).not.toHaveProperty("stockReserved");
  });
  it("no settings row means disabled/null without read seed", async () => {
    db.rows.mall_settings = [];
    expect(await settings(db as never)).toEqual({
      enabled: false,
      paymentWindowHours: null,
      notices: [],
      revision: 1,
    });
    expect(db.calls.some(c => c.startsWith("write:"))).toBe(false);
  });
  it("configured payment window snapshots only new orders", async () => {
    await saveSettings(99, {
      enabled: true,
      paymentWindowHours: 12,
      notices: [],
      expectedRevision: 1,
    });
    const result = await first();
    const o = db.rows.mall_orders[0];
    expect(o.paymentWindowHours).toBe(12);
    expect(
      (o.expiresAt as Date).getTime() - (o.createdAt as Date).getTime()
    ).toBe(43200000);
    expect(result.orderId).toBe(1);
  });
  it("bank adapter maps the one existing setting with no fake fallback", () => {
    expect(
      parseBankInfo({
        bankName: "TEST_BANK",
        branch: "TEST_BRANCH",
        account: "TEST_ACCOUNT",
        holder: "TEST_HOLDER",
      })
    ).toEqual({
      bankName: "TEST_BANK",
      branchName: "TEST_BRANCH",
      accountNumber: "TEST_ACCOUNT",
      accountName: "TEST_HOLDER",
    });
    expect(() => parseBankInfo(null)).toThrow("尚未提供");
  });
  it("member/admin router rejects anonymous and wrong role", async () => {
    await expect(
      mallRouter.createCaller({ ...ctx(), user: null }).cart()
    ).rejects.toThrow();
    await expect(
      mallAdminRouter.createCaller(ctx()).pendingPaymentCount()
    ).rejects.toThrow();
    expect(
      await mallAdminRouter.createCaller(ctx("admin", 99)).pendingPaymentCount()
    ).toEqual({ count: 0 });
  });
});
describe("憑證／核款／取消互斥", () => {
  it("late proof denied before writes", async () => {
    await first();
    db.rows.mall_orders[0].expiresAt = new Date("2020-01-01T00:00:00Z");
    await expect(
      submitPaymentProof(10, { orderId: 1, proofUrl: proof })
    ).rejects.toThrow("付款期限已過");
    expect(db.rows.mall_payments[0].status).toBe("PENDING");
  });
  it("proof retry immutable, pending count read does not clear", async () => {
    await first();
    const originalAttempt = { ...rbbPaymentConditions(db.rows, { orderId: 1, proofUrl: proof }, "SUBMITTED"), orderId: 1, proofUrl: proof };
    const { operationKey, ...payload } = originalAttempt;
    await actualSubmitPaymentProof(10, { ...payload, submissionKey: operationKey });
    await actualSubmitPaymentProof(10, { ...payload, submissionKey: operationKey });
    expect(await pendingPaymentCount()).toEqual({ count: 1 });
    expect(await pendingPaymentCount()).toEqual({ count: 1 });
    await expect(
      submitPaymentProof(10, { orderId: 1, proofUrl: proof + "?change=1" })
    ).rejects.toThrow("不能上傳");
    expect(db.rows.mall_payments).toHaveLength(1);
    expect(db.rows.mall_order_events).toHaveLength(2);
  });
  it("proof belongs to member and allowed configured upload account", async () => {
    await first();
    await expect(
      submitPaymentProof(20, { orderId: 1, proofUrl: proof })
    ).rejects.toThrow("找不到");
    await expect(
      submitPaymentProof(10, {
        orderId: 1,
        proofUrl: "https://evil.example/proof.jpg",
      })
    ).rejects.toThrow("系統上傳");
  });
  it("proof then cancel requests review, never releases reserved stock", async () => {
    await first();
    await submitPaymentProof(10, { orderId: 1, proofUrl: proof });
    expect((await cancel(10, { orderId: 1, reason: "測試取消" })).outcome).toBe(
      "REQUESTED"
    );
    expect(db.rows.mall_skus[0].stockReserved).toBe(2);
    expect(db.rows.mall_returns).toHaveLength(1);
  });
  it("cancel before proof rejects race and stock releases exactly once", async () => {
    await first();
    await Promise.allSettled([
      cancel(10, { orderId: 1, reason: "測試取消" }),
      submitPaymentProof(10, { orderId: 1, proofUrl: proof }),
    ]);
    await cancel(10, { orderId: 1, reason: "重試" });
    expect(db.rows.mall_orders[0].status).toBe("CANCELLED");
    expect(db.rows.mall_skus[0].stockReserved).toBe(0);
    expect(db.rows.mall_payments[0].proofUrl).toBeNull();
  });
  it("expiry excludes every proof including rejected proofs, null deadlines", async () => {
    await first();
    expect(await expireMallOrders()).toEqual({ expired: 0 });
    await submitPaymentProof(10, { orderId: 1, proofUrl: proof });
    await reviewPayment(99, {
      paymentId: 1,
      approved: false,
      reason: "測試拒絕",
    });
    db.rows.mall_orders[0].expiresAt = new Date("2020-01-01T00:00:00Z");
    expect(await expireMallOrders()).toEqual({ expired: 0 });
    expect(db.rows.mall_skus[0].stockReserved).toBe(2);
  });
  it("real expired no-proof order releases once and cannot subsequently submit", async () => {
    await first();
    db.rows.mall_orders[0].expiresAt = new Date("2020-01-01T00:00:00Z");
    expect(await expireMallOrders()).toEqual({ expired: 1 });
    expect(await expireMallOrders()).toEqual({ expired: 0 });
    expect(db.rows.mall_skus[0].stockReserved).toBe(0);
    await expect(
      submitPaymentProof(10, { orderId: 1, proofUrl: proof })
    ).rejects.toThrow("不能上傳");
  });
  it("expiry LIMIT ignores blocked leading proofs and reaches later unpaid order", async () => {
    await first();
    const eligible = structuredClone(db.rows.mall_orders[0]);
    const item = structuredClone(db.rows.mall_order_items[0]);
    const payment = structuredClone(db.rows.mall_payments[0]);
    db.rows.mall_orders = [];
    db.rows.mall_order_items = [];
    db.rows.mall_payments = [];
    for (let id = 1; id <= 101; id++) {
      db.rows.mall_orders.push({
        ...eligible,
        id,
        expiresAt: new Date("2020-01-01T00:00:00Z"),
      });
      db.rows.mall_order_items.push({
        ...item,
        id,
        orderId: id,
        reservationReleasedAt: id === 101 ? null : created,
      });
      db.rows.mall_payments.push({
        ...payment,
        id,
        orderId: id,
        status: id === 101 ? "PENDING" : "REVIEWING",
        proofUrl: id === 101 ? null : proof,
        submittedAt: id === 101 ? null : created,
      });
    }
    expect(await expireMallOrders(1)).toEqual({ expired: 1 });
    expect(db.rows.mall_orders[100].status).toBe("EXPIRED");
    expect(db.rows.mall_orders[0].status).toBe("OPEN");
  });
  it("concurrent approvals cause one payment/event and no extra stock mutation", async () => {
    await first();
    await submitPaymentProof(10, { orderId: 1, proofUrl: proof });
    await Promise.all([
      reviewPayment(99, { paymentId: 1, approved: true }),
      reviewPayment(99, { paymentId: 1, approved: true }),
    ]);
    expect(db.rows.mall_payments[0].status).toBe("APPROVED");
    expect(
      db.rows.mall_order_events.filter(e => e.type === "PAYMENT_REVIEW")
    ).toHaveLength(1);
    expect(db.rows.mall_skus[0].stockReserved).toBe(2);
    await expect(
      reviewPayment(99, { paymentId: 1, approved: false, reason: "相反操作" })
    ).rejects.toThrow("待核款");
  });
});
describe("附加費與分批履約", () => {
  it("DIRECT cannot dispatch unconfirmed fee; zero still needs acceptance", async () => {
    db.rows.mall_cart_items[0].deliveryMode = "DIRECT_TW";
    await approveBase();
    await expect(fulfill(99, { groupId: 1, trackingNumber: "TEST_DIRECT" })).rejects.toThrow("新版逐品項");
    await making();
    await expect(
      dispatch("TEST_DIRECT")
    ).rejects.toThrow("附加費");
    const q = await quoteExtraCharge(99, {
      groupId: 1,
      amount: "0",
      description: "測試確認無加收",
    });
    await expect(
      dispatch("TEST_DIRECT")
    ).rejects.toThrow("同意");
    await acceptExtraCharge(10, { groupId: 1, quoteRevision: q.revision });
    await dispatch("TEST_DIRECT");
    expect(db.rows.packages).toHaveLength(0);
    expect(db.rows.mall_skus[0].stockOnHand).toBe(8);
    expect(db.rows.mall_skus[0].stockReserved).toBe(0);
  });
  it("nonzero extra needs separate proof + full approval before dispatch", async () => {
    db.rows.mall_cart_items[0].deliveryMode = "DIRECT_TW";
    await approveBase();
    await making();
    const q = await quoteExtraCharge(99, {
      groupId: 1,
      amount: "50",
      description: "測試附加費",
    });
    await acceptExtraCharge(10, { groupId: 1, quoteRevision: q.revision });
    await expect(
      dispatch("TEST_DIRECT")
    ).rejects.toThrow("補款核准");
    await submitPaymentProof(10, { orderId: 1, paymentId: 2, proofUrl: proof });
    await expect(
      quoteExtraCharge(99, { groupId: 1, amount: "60", description: "修改" })
    ).rejects.toThrow("轉帳記錄");
    await reviewPayment(99, { paymentId: 2, approved: true });
    await dispatch("TEST_DIRECT");
    expect(db.rows.mall_fulfillment_groups[0].extraChargeStatus).toBe("PAID");
    expect(db.rows.mall_orders[0].amount).toBe("401.00");
    expect(db.rows.mall_payments[1].amount).toBe("50.00");
    expect(db.rows.packages).toHaveLength(0);
  });
  it("quote revision supersedes pending quote and stale acceptance fails", async () => {
    db.rows.mall_cart_items[0].deliveryMode = "DIRECT_TW";
    await approveBase();
    await quoteExtraCharge(99, {
      groupId: 1,
      amount: "10",
      description: "第一版",
    });
    await quoteExtraCharge(99, {
      groupId: 1,
      amount: "20",
      description: "第二版",
    });
    await expect(
      acceptExtraCharge(10, { groupId: 1, quoteRevision: 1 })
    ).rejects.toThrow("已更新");
    await expect(
      acceptExtraCharge(20, { groupId: 1, quoteRevision: 2 })
    ).rejects.toThrow("找不到");
    await acceptExtraCharge(10, { groupId: 1, quoteRevision: 2 });
    expect(db.rows.mall_payments[1].amount).toBe("20.00");
  });
  it("warehouse fulfil creates owned PENDING with exact source then retry is no-op", async () => {
    await approveBase();
    await making();
    const input = dispatchInput("TEST_WAREHOUSE");
    await updateItemProgress(99, input);
    await updateItemProgress(99, input);
    expect(db.rows.packages).toHaveLength(1);
    expect(db.rows.packages[0]).toMatchObject({
      status: "PENDING",
      warehouseId: 1,
      sourceOrderId: 1,
      sourceOrderItemId: 1,
      userId: 10,
    });
    expect(db.rows.mall_skus[0].stockOnHand).toBe(8);
    await expect(completeGroup(99, { groupId: 1 })).rejects.toThrow(
      "實際入庫掃描"
    );
    await updateItemProgress(99, progressInput("WAREHOUSE_ARRIVED", "legacy_warehouse_arrived", [1], "TEST_WAREHOUSE"));
    await expect(completeGroup(99, { groupId: 1 })).rejects.toThrow("入庫");
    await updatePackageAtWarehouse(1, 1, { status: "RECEIVED" }, { id: 99 }, pkg => {
      if (pkg.trackingNumber !== "TEST_WAREHOUSE") throw new Error("TEST_SCAN_MISMATCH");
    });
    expect(db.rows.mall_order_items[0].warehouseScannedAt).toBeInstanceOf(Date);
    await completeGroup(99, { groupId: 1 });
    expect(db.rows.mall_orders[0].status).toBe("COMPLETED");
  });
  it("fulfil stock/outbox error rolls back prealert and consumed stock", async () => {
    await approveBase();
    await making();
    db.failTable = "notification_outbox";
    await expect(
      dispatch("TEST_WAREHOUSE")
    ).rejects.toThrow("MOCK_WRITE_FAILED");
    expect(db.rows.packages).toHaveLength(0);
    expect(db.rows.mall_skus[0].stockOnHand).toBe(10);
    expect(db.rows.mall_skus[0].stockReserved).toBe(2);
  });
  it("fulfil refuses foreign item and disabled actual warehouse", async () => {
    await approveBase();
    await making();
    await expect(
      dispatch("TEST", [999])
    ).rejects.toThrow("不屬於");
    db.rows.warehouses[0].isActive = false;
    await expect(
      dispatch("TEST")
    ).rejects.toThrow("已停用");
  });
});
describe("人工退貨退款與發票", () => {
  it("approved unpaid return safely cancels and releases once", async () => {
    await first();
    const r = await requestReturn(10, { orderId: 1, reason: "測試退貨" });
    await reviewReturn(99, {
      returnId: r.id,
      approved: true,
      reason: "測試核准",
    });
    expect(db.rows.mall_orders[0].status).toBe("CANCELLED");
    expect(db.rows.mall_skus[0].stockReserved).toBe(0);
  });
  it("bank refund is manual audited, rejects excess, never duplicates restock", async () => {
    await approveBase();
    const r = await requestReturn(10, { orderId: 1, reason: "測試取消" });
    await reviewReturn(99, {
      returnId: r.id,
      approved: true,
      reason: "測試核准",
    });
    const refund = {
      returnId: r.id,
      amount: "200.50",
      bankReference: "TEST_ONLY_REFUND",
      refundedAt: "2026-01-02T00:00:00Z",
      restockItemIds: [1],
    };
    await expect(
      recordRefund(99, { ...refund, amount: "300.00" })
    ).rejects.toThrow("不得超過");
    await recordRefund(99, refund);
    await recordRefund(99, refund);
    expect(db.rows.mall_skus[0].stockReserved).toBe(0);
    expect(db.rows.mall_skus[0].stockOnHand).toBe(10);
    expect(db.rows.mall_returns[0].bankReference).toBe("TEST_ONLY_REFUND");
    expect(
      db.rows.mall_order_events.filter(e => e.type === "REFUND_RECORDED")
    ).toHaveLength(1);
  });
  it("shipped stock cannot restock before actual receive", async () => {
    await approveBase();
    await making();
    await dispatch("TEST_WAREHOUSE");
    const r = await requestReturn(10, { orderId: 1, reason: "測試退貨" });
    await reviewReturn(99, { returnId: r.id, approved: true, reason: "核准" });
    const refund = {
      returnId: r.id,
      amount: "200.50",
      bankReference: "TEST_ONLY_REFUND",
      refundedAt: "2026-01-02T00:00:00Z",
      restockItemIds: [1],
    };
    await expect(recordRefund(99, refund)).rejects.toThrow("實際收到退貨");
    await reviewReturn(99, {
      returnId: r.id,
      approved: true,
      reason: "實收",
      receivedItemIds: [1],
    });
    await recordRefund(99, refund);
    expect(db.rows.mall_skus[0].stockOnHand).toBe(10);
    expect(db.rows.packages[0].status).toBe("CANCELLED");
  });
  it("bound issued invoice blocks cancellation refund until confirmed full void", async () => {
    db.rows.mall_skus[0].warehousePrice = "100.00";
    await approveBase();
    configureInvoiceMerchant();
    const adapter = { issue: vi.fn().mockResolvedValue({ code: 0, invoice_number: "AB12345678" }), lookup: vi.fn(() => { throw new Error("UNCONFIGURED_INVOICE_LOOKUP"); }) };
    await issueMallInvoice(99, { orderId: 1 }, adapter);
    expect(db.rows.mall_orders[0].invoiceStatus).toBe("ISSUED");
    expect(db.rows.mall_orders[0].invoiceId).toBe(db.rows.invoices[0].id);
    expect(db.rows.mall_orders[0].invoiceRequestKey).toBe("MALL-1");
    const r = await requestReturn(10, { orderId: 1, reason: "測試退貨" });
    await reviewReturn(99, { returnId: r.id, approved: true, reason: "核准" });
    await expect(
      recordRefund(99, {
        returnId: r.id,
        amount: "200.00",
        bankReference: "TEST_REFUND",
        refundedAt: "2026-01-02T00:00:00Z",
      })
    ).rejects.toThrow("確認整張發票作廢");
  });
  it("manual invoice has own MALL key, no shipment ID, cannot duplicate external calls", async () => {
    db.rows.mall_skus[0].warehousePrice = "100.00";
    await approveBase();
    configureInvoiceMerchant();
    const adapter = {
      issue: vi
        .fn()
        .mockResolvedValue({ code: 0, invoice_number: "AB12345678" }),
      lookup: vi.fn(() => { throw new Error("UNCONFIGURED_INVOICE_LOOKUP"); }),
    };
    const result = await issueMallInvoice(99, { orderId: 1 }, adapter);
    await issueMallInvoice(99, { orderId: 1 }, adapter);
    expect(result.status).toBe("ISSUED");
    expect(adapter.issue).toHaveBeenCalledTimes(1);
    expect(adapter.issue.mock.calls[0][0].orderKey).toBe("MALL-1");
    expect(db.rows.invoices[0].shipmentId).toBeNull();
  });
  it("ambiguous invoice retry only queries same key, never resends", async () => {
    db.rows.mall_skus[0].warehousePrice = "100.00";
    await approveBase();
    const adapter = {
      issue: vi.fn().mockRejectedValue(new Error("TIMEOUT")),
      lookup: vi
        .fn()
        .mockResolvedValue({ code: 0, data: { invoice_number: "AB12345678", order_id: "MALL-1", buyer_identifier: "0000000000", buyer_name: "測試會員姓名", seller_identifier: "12345678", total_amount: "200.00", sales_amount: "200.00", tax_amount: "0.00", invoice_type: "C0401", invoice_status: 31 } }),
    };
    configureInvoiceMerchant();
    expect((await issueMallInvoice(99, { orderId: 1 }, adapter)).status).toBe(
      "ISSUING"
    );
    expect((await issueMallInvoice(99, { orderId: 1 }, adapter)).status).toBe(
      "ISSUED"
    );
    expect(adapter.issue).toHaveBeenCalledTimes(1);
    expect(adapter.lookup).toHaveBeenCalledWith("MALL-1", "AMEGO:12345678:f0401-v397");
  });
  it("fractional invoice amount fails closed without external call", async () => {
    configureInvoiceMerchant();
    await approveBase();
    const adapter = { issue: vi.fn(() => { throw new Error("FRACTIONAL_ISSUE_FORBIDDEN"); }), lookup: vi.fn(() => { throw new Error("FRACTIONAL_LOOKUP_FORBIDDEN"); }) };
    // V397 persists the exact finance-required intent after payment; no rounding or provider IO.
    expect((await issueMallInvoice(99, { orderId: 1 }, adapter)).status).toBe("ERROR");
    expect(db.rows.mall_invoice_intents[0]).toMatchObject({ state: "FINANCE_REQUIRED", attemptedAt: null });
    expect((db.rows.mall_invoice_intents[0].payload as Row).totalAmount).toBe("200.50");
    expect(db.rows.mall_orders[0].amount).toBe("200.50");
    expect(db.rows.mall_payments[0]).toMatchObject({ amount: "200.50", status: "APPROVED" });
    expect(adapter.issue).not.toHaveBeenCalled();
    expect(adapter.lookup).not.toHaveBeenCalled();
  });
  it("event dedupe keeps notification/outbox exactly once in same tx", async () => {
    await first();
    const o = db.rows.mall_orders[0];
    await db.transaction(tx =>
      event(tx as never, o as never, 99, "TEST", "測試通知", "dedupe")
    );
    await db.transaction(tx =>
      event(tx as never, o as never, 99, "TEST", "測試通知", "dedupe")
    );
    expect(
      db.rows.mall_order_events.filter(e => e.dedupeKey === "dedupe")
    ).toHaveLength(1);
    expect(db.rows.notification_outbox).toHaveLength(2);
  });
});
