import { rbbPaymentConditions } from "./RBB-payment-fixture";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { MallAdminInputs, MallAdminProductDTO } from "../shared/mall";
import { mallAdminInputs } from "../shared/mall";
import {
  buildProduct,
  productDraft,
} from "../client/src/pages/admin/v394/helpers";
import type { WarehouseDTO } from "../shared/warehouse";

const mocks = vi.hoisted(() => {
  delete process.env.DATABASE_URL;
  delete process.env.V394_TEST_DATABASE_URL;
  for (const key of Object.keys(process.env)) {
    if (
      /^PG/i.test(key) ||
      /DATABASE.*URL|(?:POSTGRES|POSTGRESQL).*URL/i.test(key)
    )
      delete process.env[key];
  }
  return {
    getDb: vi.fn<() => Promise<unknown>>(() => {
      throw new Error("STOCK_MOCK_NOT_CONFIGURED");
    }),
    withTransaction: vi.fn<(fn?: unknown) => Promise<unknown>>(() => {
      throw new Error("STOCK_MOCK_NOT_CONFIGURED");
    }),
  };
});
// MUST include the complete absolute .ts path. No importOriginal DB fallback.
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => mocks);
// If DB interception ever fails, importing its real driver fails closed.
vi.mock("pg", () => {
  throw new Error("STOCK_REAL_PG_IMPORT_FORBIDDEN");
});
vi.mock("drizzle-orm/node-postgres", () => {
  throw new Error("STOCK_REAL_DB_DRIVER_IMPORT_FORBIDDEN");
});
import {
  getDb as interceptedDb,
  withTransaction as interceptedTransaction,
} from "/home/ubuntu/piggy-code-review/server/db.ts";
import { withTransaction as commerceTransaction } from "./services/mallCore";
import { checkout, saveProduct } from "./services/mallCommerce";
import { submitPaymentProof as actualSubmitPaymentProof, reviewPayment as actualReviewPayment } from "./services/mallPayments";
import { updateItemProgress } from "./services/mallProcurementProgress";
import {
  cancel,
  requestReturn,
  reviewReturn,
  recordRefund,
} from "./services/mallReturns";
import { product as loadProduct } from "./services/mallQueries";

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
const proof = "https://res.cloudinary.com/test-only/image/upload/stock.jpg";
const defaults = (table: string): Row => {
  const common = { revision: 1, createdAt: created, updatedAt: created };
  if (table === "packages") return { ...common, shipmentId: null };
  if (table === "mall_skus")
    return { ...common, stockReserved: 0, preorderReserved: 0, imageUrl: null };
  if (table === "mall_orders")
    return {
      ...common,
      status: "OPEN",
      paymentStatus: "PENDING",
      currency: "TWD",
      invoiceStatus: "NONE",
      invoiceId: null,
      invoiceNumber: null,
      expiresAt: null,
      paymentWindowHours: null,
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
  return common;
};
/** In-memory transaction engine applies actual Drizzle SQL predicates, models
 * serialized transactions + rollback, validates ordered SKU row locks. No PG. */
class MemoryDb {
  rows: Record<string, Row[]> = Object.fromEntries(
    [
      "warehouses",
      "mall_products",
      "mall_skus",
      "mall_promotions",
      "mall_invoice_intents",
      "mall_order_number_counters",
      "admin_role_assignments",
      "admin_roles",
      "mall_cart_items",
      "mall_orders",
      "mall_order_items",
      "mall_fulfillment_groups",
      "mall_extra_charge_quotes",
      "mall_payments",
      "payment_proof_events",
      "mall_returns",
      "invoices",
      "invoice_allowances",
      "mall_order_events",
      "mall_settings",
      "system_settings",
      "users",
      "notifications",
      "notification_outbox",
      "packages",
      "activity_logs",
    ].map(name => [name, []])
  );
  calls: string[] = [];
  locks: { table: string; ids: unknown[]; order: string[] }[] = [];
  failTable: string | null = null;
  commits = 0;
  rollbacks = 0;
  private tail = Promise.resolve();
  private fsSavepoint: Record<string, Row[]> | null = null;
  table(name: string) {
    if (!this.rows[name]) throw new Error(`STOCK_UNSUPPORTED_TABLE:${name}`);
    return this.rows[name];
  }
  matches(row: Row, condition?: SQL): boolean {
    if (!condition) return true;
    const { sql, params } = dialect.sqlToQuery(condition);
    const expression = sql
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
      return !!Function("r", "p", `return (${expression})`)(row, params);
    } catch {
      throw new Error(`STOCK_UNSUPPORTED_SQL:${sql}`);
    }
  }
  select(projection?: Row) {
    const state: {
      table: string;
      condition?: SQL;
      limit?: number;
      order: string[];
      lock?: string;
    } = { table: "", order: [] };
    const chain = {
      from: (table: Table) => {
        state.table = getTableName(table);
        this.table(state.table);
        return chain;
      },
      where: (condition: SQL) => {
        state.condition = condition;
        return chain;
      },
      orderBy: (...order: SQL[]) => {
        state.order = order.map(s => dialect.sqlToQuery(s).sql);
        return chain;
      },
      limit: (limit: number) => {
        state.limit = limit;
        return chain;
      },
      for: (lock: string) => {
        if (lock !== "update" && !(lock === "share" && state.table === "users")) throw new Error("STOCK_UNSUPPORTED_LOCK");
        state.lock = lock;
        return chain;
      },
      then: (
        resolve: (rows: Row[]) => unknown,
        reject: (error: unknown) => unknown
      ) =>
        Promise.resolve()
          .then(() => {
            this.calls.push(`select:${state.table}`);
            let rows = this.table(state.table)
              .filter(row => this.matches(row, state.condition))
              .map(row => structuredClone(row));
            for (const order of [...state.order].reverse()) {
              const match = /^"[^"]+"\."([^"]+)" (asc|desc)$/i.exec(order);
              if (!match) throw new Error(`STOCK_UNSUPPORTED_ORDER:${order}`);
              rows.sort(
                (a, b) =>
                  (Number(a[match[1]]) - Number(b[match[1]])) *
                  (match[2].toLowerCase() === "asc" ? 1 : -1)
              );
            }
            if (state.limit !== undefined) rows = rows.slice(0, state.limit);
            if (state.lock) {
              if (
                state.table === "mall_skus" &&
                !state.order.includes('"mall_skus"."id" asc')
              )
                throw new Error("STOCK_UNORDERED_SKU_LOCK");
              this.calls.push(`lock:${state.table}:update`);
              this.locks.push({
                table: state.table,
                ids: rows.map(row => row.id),
                order: state.order,
              });
            }
            if (projection)
              return rows.map(row =>
                Object.fromEntries(
                  Object.keys(projection).map(key => [key, row[key]])
                )
              );
            return rows;
          })
          .then(resolve, reject),
    };
    return chain;
  }
  mutation(name: string, apply: () => Row[]) {
    let result: Row[] | undefined;
    const run = () => {
      if (result) return structuredClone(result);
      this.calls.push(`write:${name}`);
      if (this.failTable === name)
        throw new Error("STOCK_INJECTED_WRITE_FAILED");
      result = apply();
      return structuredClone(result);
    };
    const chain = {
      returning: (_?: Row) => Promise.resolve().then(run),
      onConflictDoNothing: () => chain,
      then: (
        resolve: (rows: Row[]) => unknown,
        reject: (error: unknown) => unknown
      ) => Promise.resolve().then(run).then(resolve, reject),
    };
    return chain;
  }
  insert(table: Table) {
    const name = getTableName(table);
    this.table(name);
    return {
      values: (fields: Row) => {
        let ignore = false;
        let upsert: Row | null = null;
        const mutation = this.mutation(name, () => {
          if ("expectedRevision" in fields)
            throw new Error("STOCK_INPUT_REVISION_PERSISTED");
          if (name === "mall_order_number_counters") {
            if (!upsert || typeof fields.lastSequence !== "bigint") throw new Error("STOCK_UNSUPPORTED_FS_UPSERT");
            const existing = this.table(name).find(row => row.taipeiMinute === fields.taipeiMinute);
            if (existing) {
              const increment = upsert.lastSequence;
              if (!(increment instanceof SQL) || dialect.sqlToQuery(increment).sql !== '"mall_order_number_counters"."lastSequence" + 1' || typeof existing.lastSequence !== "bigint") throw new Error("STOCK_UNSUPPORTED_FS_INCREMENT");
              existing.lastSequence += BigInt(1);
              existing.updatedAt = structuredClone(upsert.updatedAt);
              return [existing];
            }
          } else if (upsert) throw new Error(`STOCK_UNSUPPORTED_UPSERT:${name}`);
          const row: Row = {
            id: Math.max(0, ...this.table(name).map(row => Number(row.id))) + 1,
            ...defaults(name),
            ...structuredClone(fields),
          };
          if (
            name === "mall_order_events" &&
            this.table(name).some(
              event =>
                event.orderId === row.orderId &&
                event.dedupeKey === row.dedupeKey
            )
          ) {
            if (ignore) return [];
            throw new Error("STOCK_DUPLICATE_EVENT");
          }
          if (name === "mall_orders" && this.table(name).some(existing => existing.orderNo === row.orderNo)) throw Object.assign(new Error("STOCK_ORDER_NO_CONFLICT"), { code: "23505", constraint: "mallOrders_orderNo_unique" });
          this.rows[name].push(row);
          return [row];
        });
        const chain = {
          ...mutation,
          onConflictDoNothing: () => { ignore = true; return chain; },
          onConflictDoUpdate: (config: { target: { name: string }; set: Row }) => {
            if (name !== "mall_order_number_counters" || config.target.name !== "taipeiMinute") throw new Error("STOCK_UNSUPPORTED_UPSERT_TARGET");
            upsert = config.set;
            return chain;
          },
        };
        return chain;
      },
    };
  }
  update(table: Table) {
    const name = getTableName(table);
    return {
      set: (fields: Row) => ({
        where: (condition: SQL) =>
          this.mutation(name, () => {
            if (
              "expectedRevision" in fields ||
              ("stockReserved" in fields && name !== "mall_skus")
            )
              throw new Error("STOCK_UNEXPECTED_WRITE");
            return this.table(name)
              .filter(row => this.matches(row, condition))
              .map(row => {
                for (const [key, value] of Object.entries(fields)) {
                  if (value instanceof SQL) {
                    const query = dialect.sqlToQuery(value);
                    if (!/^"[^"]+"\."revision"\s*\+\s*1$/.test(query.sql))
                      throw new Error(`STOCK_UNSUPPORTED_UPDATE:${query.sql}`);
                    row[key] = Number(row[key]) + 1;
                  } else row[key] = structuredClone(value);
                }
                return row;
              });
          }),
      }),
    };
  }
  delete(table: Table) {
    const name = getTableName(table);
    return {
      where: (condition: SQL) =>
        this.mutation(name, () => {
          const deleted = this.table(name).filter(row =>
            this.matches(row, condition)
          );
          this.rows[name] = this.table(name).filter(
            row => !this.matches(row, condition)
          );
          return deleted;
        }),
    };
  }
  async execute(statement: SQL) {
    const query = dialect.sqlToQuery(statement).sql;
    if (query === "SAVEPOINT mall_fs_insert") {
      if (this.fsSavepoint) throw new Error("STOCK_NESTED_FS_SAVEPOINT");
      this.fsSavepoint = structuredClone(this.rows);
    } else if (query === "ROLLBACK TO SAVEPOINT mall_fs_insert") {
      if (!this.fsSavepoint) throw new Error("STOCK_MISSING_FS_SAVEPOINT");
      this.rows = structuredClone(this.fsSavepoint);
    } else if (query === "RELEASE SAVEPOINT mall_fs_insert") {
      if (!this.fsSavepoint) throw new Error("STOCK_MISSING_FS_SAVEPOINT");
      this.fsSavepoint = null;
    } else if (query.includes("pg_advisory_xact_lock")) this.calls.push("advisory");
    else throw new Error(`STOCK_UNSUPPORTED_EXECUTE:${query}`);
    this.calls.push(`execute:${query}`);
    return [];
  }
  async transaction<T>(fn: (tx: MemoryDb) => Promise<T>): Promise<T> {
    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>(resolve => {
      release = resolve;
    });
    await previous;
    const before = structuredClone(this.rows);
    try {
      const result = await fn(this);
      this.commits++;
      return result;
    } catch (error) {
      this.rows = before;
      this.rollbacks++;
      throw error;
    } finally {
      this.fsSavepoint = null;
      release();
    }
  }
}
let db: MemoryDb;
function seed() {
  db.rows.users = [{ id: 10, lineUserId: null, name: "測試會員姓名", memberNo: "RP000010", isActive: true, permissions: [] }, { id: 99, isActive: true, permissions: ["mall_orders", "warehouse_scan", "shipments", "warehouse_scope:1"] }];
  db.rows.system_settings = [
    {
      id: 1,
      key: "cloudinary_cloud_name",
      settingKey: "cloudinary_cloud_name",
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
      code: "TEST_STOCK",
      name: "測試倉",
      recipient: "測試收件人",
      phone: "TEST_PHONE",
      postalCode: "",
      address: "測試地址",
      isActive: true,
      isDefault: true,
      ...defaults("warehouses"),
    },
  ];
  db.rows.mall_products = [
    {
      id: 1,
      name: "測試商品",
      description: "測試",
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
      skuCode: "STOCK_TEST",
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
  mocks.getDb.mockImplementation(async () => db);
  mocks.withTransaction.mockImplementation((fn?: unknown) => {
    if (typeof fn !== "function")
      throw new Error("STOCK_MISSING_TRANSACTION_CALLBACK");
    return db.transaction(fn as (tx: MemoryDb) => Promise<unknown>);
  });
  expect(interceptedDb).toBe(mocks.getDb);
  expect(interceptedTransaction).toBe(mocks.withTransaction);
  expect(commerceTransaction).toBe(mocks.withTransaction);
});
const buy = () =>
  checkout(10, {
    cartItemIds: [1],
    idempotencyKey: "stock_checkout_1",
    recipient: { name: "測試收件人", phone: "TEST_PHONE", address: "測試地址" },
    invoice: {},
  });
const currentForm = async () => {
  const product = (await loadProduct(1, true)) as MallAdminProductDTO;
  const warehouses = db.rows.warehouses as unknown as WarehouseDTO[];
  return buildProduct(productDraft(product), warehouses, product);
};
async function paidAndShipped() {
  await buy();
  await submitPaymentProof(10, { orderId: 1, proofUrl: proof });
  await reviewPayment(99, { paymentId: 1, approved: true });
  const input = (target: "MAKING" | "CHINA_IN_TRANSIT"): MallAdminInputs["updateItemProgress"] => ({
    orderId: 1, groupId: 1, target, requestKey: `stock_progress_${target}`,
    expectedOrderRevision: Number(db.rows.mall_orders[0].revision), expectedGroupRevision: Number(db.rows.mall_fulfillment_groups[0].revision),
    items: [{ itemId: 1, expectedRevision: Number(db.rows.mall_order_items[0].revision) }], reason: "隔離庫存測試貨態",
    ...(target === "CHINA_IN_TRANSIT" ? { evidence: { reference: "TEST_STOCK_SHIP" } } : {}),
  });
  await updateItemProgress(99, input("MAKING"));
  await updateItemProgress(99, input("CHINA_IN_TRANSIT"));
}
async function rejectWithoutChanges(
  input: MallAdminInputs["saveProduct"],
  message: string
) {
  const before = structuredClone(db.rows),
    rollbacks = db.rollbacks;
  await expect(saveProduct(99, input)).rejects.toThrow(message);
  expect(db.rows).toEqual(before);
  expect(db.rollbacks).toBe(rollbacks + 1);
}

describe("V394 stock: stale writes rejected by real services and transaction mock", () => {
  it("fails closed when existing SKU revision is absent, before entering a transaction", async () => {
    const form = await currentForm();
    delete form.skus[0].expectedRevision;
    expect(mallAdminInputs.saveProduct.safeParse(form).success).toBe(false);
    const before = structuredClone(db.rows),
      calls = mocks.withTransaction.mock.calls.length;
    await expect(saveProduct(99, form)).rejects.toThrow("重新讀取商品規格");
    expect(db.rows).toEqual(before);
    expect(mocks.withTransaction).toHaveBeenCalledTimes(calls);
  });
  it("checkout reservation changes only SKU revision; old product form cannot erase or overwrite it", async () => {
    const stale = await currentForm();
    await buy();
    expect(db.rows.mall_products[0].revision).toBe(1);
    expect(db.rows.mall_skus[0]).toMatchObject({
      stockOnHand: 10,
      stockReserved: 2,
      revision: 2,
    });
    stale.name = "舊表單改名";
    stale.skus[0].stockOnHand = 11;
    await rejectWithoutChanges(stale, "規格或庫存已更新");
  });
  it("fulfilled 2 units from stock 10 => 8 cannot be restored by a pre-fulfillment form", async () => {
    const stale = await currentForm();
    await paidAndShipped();
    expect(db.rows.mall_products[0].revision).toBe(1);
    expect(db.rows.mall_skus[0]).toMatchObject({
      stockOnHand: 8,
      stockReserved: 0,
      revision: 3,
    });
    await rejectWithoutChanges(stale, "規格或庫存已更新");
    expect(db.rows.mall_order_items[0].fulfilledAt).not.toBeNull();
    expect(db.rows.packages).toHaveLength(1);
  });
  it("manual refund/restock cannot be erased by a form opened after shipping", async () => {
    await paidAndShipped();
    const stale = await currentForm();
    const returned = await requestReturn(10, {
      orderId: 1,
      reason: "測試退貨",
    });
    await reviewReturn(99, {
      returnId: returned.id,
      approved: true,
      reason: "核准",
      receivedItemIds: [1],
    });
    await recordRefund(99, {
      returnId: returned.id,
      amount: "200.50",
      bankReference: "TEST_STOCK_REFUND",
      refundedAt: "2026-01-02T00:00:00Z",
      restockItemIds: [1],
    });
    expect(db.rows.mall_skus[0]).toMatchObject({
      stockOnHand: 10,
      stockReserved: 0,
      revision: 4,
    });
    expect(stale.skus[0].stockOnHand).toBe(8);
    await rejectWithoutChanges(stale, "規格或庫存已更新");
  });
  it("cancel release increments SKU revision and rejects old reserved-stock form", async () => {
    await buy();
    const stale = await currentForm();
    await cancel(10, { orderId: 1, reason: "測試取消" });
    expect(db.rows.mall_skus[0]).toMatchObject({
      stockOnHand: 10,
      stockReserved: 0,
      revision: 3,
    });
    await rejectWithoutChanges(stale, "規格或庫存已更新");
  });
  it("checks every SKU under ordered locks before product, other SKU, or new SKU writes", async () => {
    db.rows.mall_skus.unshift({
      ...structuredClone(db.rows.mall_skus[0]),
      id: 2,
      skuCode: "STOCK_SECOND",
      color: "紅",
      combinationKey: '["紅","","標準"]',
    });
    const stale = await currentForm();
    db.rows.mall_skus.find(row => row.id === 2)!.revision = 2;
    stale.skus.reverse();
    stale.skus[0].stockOnHand = 12;
    const { id: _id, expectedRevision: _rev, ...newSku } = stale.skus[0];
    stale.skus.push({ ...newSku, skuCode: "STOCK_NEW", color: "綠" });
    db.calls = [];
    db.locks = [];
    await rejectWithoutChanges(stale, "規格或庫存已更新");
    expect(db.calls.some(call => call.startsWith("write:"))).toBe(false);
    expect(db.locks.find(lock => lock.table === "mall_skus")).toMatchObject({
      ids: [1, 2],
      order: ['"mall_skus"."id" asc'],
    });
    expect(db.calls.indexOf("lock:warehouses:update")).toBeLessThan(
      db.calls.indexOf("lock:mall_products:update")
    );
    expect(db.calls.indexOf("lock:mall_products:update")).toBeLessThan(
      db.calls.indexOf("lock:mall_skus:update")
    );
  });
  it("current SKU revision saves legitimately and preserves existing reservations", async () => {
    await buy();
    const form = await currentForm();
    form.name = "合法改名";
    form.skus[0].stockOnHand = 12;
    const saved = await saveProduct(99, form);
    expect(saved.revision).toBe(2);
    expect(saved.skus[0]).toMatchObject({
      stockOnHand: 12,
      stockReserved: 2,
      revision: 3,
    });
    expect(db.rows.activity_logs).toHaveLength(1);
    expect(db.rows.mall_skus[0]).not.toHaveProperty("expectedRevision");
  });
  it("new SKU needs no expectedRevision and new product creation remains possible", async () => {
    const form = await currentForm();
    const { id: _id, expectedRevision: _rev, ...sku } = form.skus[0];
    form.skus.push({
      ...sku,
      skuCode: "STOCK_NEW",
      color: "紅",
      stockOnHand: 4,
    });
    const saved = await saveProduct(99, form);
    expect(saved.skus).toHaveLength(2);
    expect(saved.skus[1]).toMatchObject({
      revision: 1,
      stockOnHand: 4,
      stockReserved: 0,
    });
    const fresh: MallAdminInputs["saveProduct"] = {
      name: "測試新增",
      description: "測試",
      imageUrls: [proof],
      warehouseId: 1,
      isActive: true,
      sortOrder: 0,
      skus: [{ ...sku, skuCode: "STOCK_FRESH" }],
    };
    const created = await saveProduct(99, fresh);
    expect(created.id).toBe(2);
    expect(created.skus[0].revision).toBe(1);
  });
  it("foreign SKU cannot be edited even with a matching expectedRevision", async () => {
    const form = await currentForm();
    form.skus[0].id = 999;
    await rejectWithoutChanges(form, "規格不屬於此商品");
  });
  it.each(["stock floor", "mode switch"])(
    "current revision still preserves IN_STOCK reservation: %s",
    async action => {
      await buy();
      const form = await currentForm();
      if (action === "stock floor") form.skus[0].stockOnHand = 1;
      else {
        form.skus[0].saleMode = "PREORDER";
        form.skus[0].preorderLimit = 20;
        form.skus[0].leadTimeDays = 7;
      }
      await rejectWithoutChanges(form, "不得低於預留數量");
    }
  );
  it("PREORDER stale form cannot restore dispatched limit and current reservations remain intact", async () => {
    Object.assign(db.rows.mall_skus[0], {
      saleMode: "PREORDER",
      preorderLimit: 10,
      leadTimeDays: 7,
    });
    const stale = await currentForm();
    await paidAndShipped();
    expect(db.rows.mall_skus[0]).toMatchObject({
      stockOnHand: 10,
      preorderLimit: 8,
      preorderReserved: 0,
    });
    await rejectWithoutChanges(stale, "規格或庫存已更新");
    const form = await currentForm();
    await saveProduct(99, form);
    expect(db.rows.mall_skus[0].preorderLimit).toBe(8);
  });
  it.each(["limit floor", "mode switch", "disable"])(
    "PREORDER current form cannot eliminate existing reservations: %s",
    async action => {
      Object.assign(db.rows.mall_skus[0], {
        saleMode: "PREORDER",
        preorderLimit: 10,
        leadTimeDays: 7,
      });
      await buy();
      const form = await currentForm();
      if (action === "limit floor") {
        form.skus[0].preorderLimit = 1;
        await rejectWithoutChanges(form, "不得低於預留數量");
      } else if (action === "mode switch") {
        form.skus[0].saleMode = "IN_STOCK";
        form.skus[0].preorderLimit = null;
        form.skus[0].leadTimeDays = null;
        await rejectWithoutChanges(form, "不得低於預留數量");
      } else {
        form.isActive = false;
        form.skus[0].isActive = false;
        await saveProduct(99, form);
        expect(db.rows.mall_skus[0].preorderReserved).toBe(2);
      }
    }
  );
  it("SKU deletion cannot eliminate a reservation; whole product save rolls back", async () => {
    await buy();
    const form = await currentForm();
    const { id: _id, expectedRevision: _rev, ...sku } = form.skus[0];
    form.skus = [{ ...sku, skuCode: "STOCK_REPLACEMENT", color: "綠" }];
    await rejectWithoutChanges(form, "已使用的規格不可刪除");
  });
  it("late audit write failure rolls back product, every updated SKU, and inserted SKU", async () => {
    const form = await currentForm();
    const { id: _id, expectedRevision: _rev, ...sku } = form.skus[0];
    form.name = "不應提交";
    form.skus[0].stockOnHand = 12;
    form.skus.push({ ...sku, skuCode: "STOCK_ROLLBACK", color: "黃" });
    db.failTable = "activity_logs";
    await rejectWithoutChanges(form, "STOCK_INJECTED_WRITE_FAILED");
    expect(db.rows.mall_skus).toHaveLength(1);
  });
  it("concurrent checkout wins before queued stale save, which rejects without overwriting reservation", async () => {
    const form = await currentForm();
    const [purchase, save] = await Promise.allSettled([
      buy(),
      saveProduct(99, form),
    ]);
    expect(purchase.status).toBe("fulfilled");
    expect(save.status).toBe("rejected");
    if (save.status === "rejected")
      expect(save.reason.message).toContain("規格或庫存已更新");
    expect(db.rows.mall_products[0].revision).toBe(1);
    expect(db.rows.mall_skus[0]).toMatchObject({
      stockOnHand: 10,
      stockReserved: 2,
      revision: 2,
    });
    expect(db.rows.activity_logs).toHaveLength(0);
  });
});
