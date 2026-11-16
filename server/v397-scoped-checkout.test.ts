import { createRequire } from "node:module";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import type { Pool } from "pg";
import * as schema from "../drizzle/schema";
import type { MallInputs, MallAdminInputs, CatalogSort } from "../shared/mall";
import { promotionSalePrice, decimalUnits } from "../shared/mallV397Pricing";
import { mallRouter } from "./routers/mall";
import type { TrpcContext } from "./_core/context";
import { checkout, saveProduct } from "./services/mallCommerce";
import { readCart, listProducts, publicProduct, order } from "./services/mallQueries";
import { assertPriceConfirmation, savePromotion, promotions } from "./services/mallPricing";
import type { Tx, Database } from "./services/mallCore";
const seams = vi.hoisted(() => ({ getDb: vi.fn<() => Promise<Database | null>>(),
  withTransaction: vi.fn<(fn: (tx: Tx) => Promise<unknown>) => Promise<unknown>>(),
  getUserPermissions: vi.fn<(userId: number) => Promise<string[]>>() }));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => seams);
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
type Value = string | number | bigint | null;
type QueryCall = { text: string; params: unknown[] };
const tables = [schema.users, schema.warehouses, schema.mallSettings, schema.mallProducts, schema.mallSkus,
  schema.mallCartItems, schema.mallOrders, schema.mallOrderItems, schema.mallFulfillmentGroups,
  schema.mallPayments, schema.mallOrderNumberCounters, schema.mallPromotions, schema.mallOrderEvents,
  schema.notifications, schema.notificationOutbox, schema.activityLogs, schema.systemSettings, schema.mallExtraChargeQuotes];
/** In-memory offline adapter executes actual generated Drizzle SQL. PostgreSQL syntax is explicitly
 * adapted (locks/timestamptz, boolean params), and the price CASE is a BigInt function, never SQLite REAL.
 * This verifies service flow/SQL pagination but does not claim PG row locks/exclusion/trigger semantics. */
class OfflineClient {
  sqlite = new DatabaseSync(":memory:");
  calls: QueryCall[] = [];
  failTable: string | null = null;
  orderNoConflicts = 0;
  commits = 0;
  rollbacks = 0;
  private tail = Promise.resolve();
  constructor() {
    for (const table of tables) {
      const c = getTableConfig(table);
      const defaults: Record<string, Value> = { revision: 1, currency: "TWD", stockReserved: 0, preorderReserved: 0,
        status: c.name === "mall_orders" ? "OPEN" : "PENDING", invoiceStatus: "NONE", paymentStatus: "PENDING", quoteRevision: 0,
        createdAt: at.toISOString(), updatedAt: at.toISOString() };
      this.sqlite.exec(`CREATE TABLE "${c.name}" (${c.columns.map(col => `"${col.name}" ${col.name === "id" ? "INTEGER PRIMARY KEY" : ["revision", "stockOnHand", "stockReserved", "preorderReserved", "quantity", "lastSequence"].includes(col.name) ? "INTEGER" : "TEXT"}${col.name in defaults ? ` DEFAULT '${defaults[col.name]}'` : ""}`).join(",")})`);
    }
    this.sqlite.exec('CREATE UNIQUE INDEX counters_minute ON mall_order_number_counters("taipeiMinute")');
    this.sqlite.function("exact_activity_price", (original, kind, value) => {
      if (typeof original !== "string" || typeof kind !== "string" || typeof value !== "string") throw new Error("UNMOCKED_PRICE_SQL");
      if (!["DIRECT_PRICE", "AMOUNT_OFF", "PERCENT_OFF"].includes(kind)) throw new Error("INVALID_ACTIVITY_TYPE");
      return decimalUnits(promotionSalePrice(original, kind as "DIRECT_PRICE" | "AMOUNT_OFF" | "PERCENT_OFF", value), 2).toString();
    });
    this.sqlite.function("exact_cents", original => {
      if (typeof original !== "string") throw new Error("UNMOCKED_PRICE_SQL");
      return decimalUnits(original, 2).toString();
    });
    this.sqlite.function("numeric_key", value => {
      if (value === null) return null;
      if (typeof value !== "string") throw new Error("UNMOCKED_PRICE_SQL");
      return value.padStart(18, "0");
    });
  }
  seed(table: Parameters<typeof getTableName>[0], values: Record<string, unknown>) {
    const keys = Object.keys(values);
    this.sqlite.prepare(`INSERT INTO "${getTableName(table)}" (${keys.map(k => `"${k}"`).join(",")}) VALUES (${keys.map(() => "?").join(",")})`)
      .run(...keys.map(k => this.bind(values[k])));
  }
  bind(value: unknown): Value {
    if (value === undefined || value === null) return null;
    if (typeof value === "boolean") return value ? "true" : "false";
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") return value;
    if (typeof value === "object") return JSON.stringify(value);
    throw new Error("UNMOCKED_BINDING");
  }
  async query(config: { text: string; rowMode?: string } | string, params: unknown[] = []) {
    const text = typeof config === "string" ? config : config.text;
    this.calls.push({ text, params });
    if (text.startsWith("SELECT pg_advisory_xact_lock")) return { rows: [], rowCount: 0 };
    if (["SAVEPOINT mall_fs_insert", "ROLLBACK TO SAVEPOINT mall_fs_insert", "RELEASE SAVEPOINT mall_fs_insert"].includes(text)) {
      this.sqlite.exec(text); return { rows: [], rowCount: 0 };
    }
    if (text.startsWith('insert into "mall_orders"') && this.orderNoConflicts > 0) {
      this.orderNoConflicts--;
      throw Object.assign(new Error("ISOLATED_ORDER_NO_CONFLICT"), { code: "23505", constraint: "mallOrders_orderNo_unique" });
    }
    if (this.failTable && text.startsWith(`insert into "${this.failTable}"`)) throw new Error("INJECTED_WRITE_FAILURE");
    let adapted = text.replace(/ for (update|share)\b/g, "").replace(/::timestamptz/g, "")
      .replace(/\bilike\b/gi, "like").replace(/\btrue\b/g, "'true'").replace(/\bfalse\b/g, "'false'");
    // SQLite applies schema defaults by omission; PG emits DEFAULT explicitly in each value slot.
    adapted = adapted.replace(/(insert into "[^"]+") \(([^)]+)\) values \(([^)]+)\)/, (_match: string, target: string, names: string, values: string) => {
      const fields = names.split(", "); const slots = values.split(", ");
      if (fields.length !== slots.length) throw new Error("UNMOCKED_INSERT_SHAPE");
      const keep = slots.map((v, i) => ({ v, field: fields[i] })).filter(p => p.v !== "default");
      return `${target} (${keep.map(p => p.field).join(", ")}) values (${keep.map(p => p.v).join(", ")})`;
    });
    // Replace only the exact generated CASE body: original/type/value are still SQL column inputs.
    adapted = adapted.replace(/case\s+when "mall_promotions"\."type" = 'DIRECT_PRICE' then "mall_promotions"\."value"\s+when "mall_promotions"\."type" = 'AMOUNT_OFF' then ("mall_skus"\."(?:warehousePrice|directPrice)") - "mall_promotions"\."value"\s+when "mall_promotions"\."type" = 'PERCENT_OFF' then round\(\1 \* \(100 - "mall_promotions"\."value"\) \/ 100, 2\)\s+end/g,
      'exact_activity_price($1,"mall_promotions"."type","mall_promotions"."value")');
    adapted = adapted.replace(/coalesce\((\(select exact_activity_price[\s\S]*?\)), ("mall_skus"\."(?:warehousePrice|directPrice)")\)/g, "coalesce($1, exact_cents($2))");
    adapted = adapted.replace(/min\((coalesce\([\s\S]*?exact_cents\("mall_skus"\."(?:warehousePrice|directPrice)"\)\))\)/g, "min(numeric_key($1))");
    if (/\bcase\b|\bround\b|::|pg_/i.test(adapted)) throw new Error(`UNMOCKED_SQL: ${adapted}`);
    adapted = adapted.replace(/\$(\d+)/g, "?$1");
    const statement = this.sqlite.prepare(adapted);
    const columns = statement.columns().map(c => c.name);
    const bindings = Object.fromEntries(params.map((p, i) => [String(i + 1), this.bind(p)]));
    if (!columns.length) { const result = statement.run(bindings); return { rows: [], rowCount: Number(result.changes) }; }
    const rows = statement.all(bindings);
    // PG driver leaves numeric/json as strings; Drizzle handles JSON/date decoding.
    const bools = new Set(["isActive", "isDefault", "isEnabled", "enabled", "selected", "emailVerified"]);
    const numbers = new Set(["id", "productId", "skuId", "userId", "orderId", "groupId", "warehouseId", "sortOrder", "revision", "quantity", "stockOnHand", "stockReserved", "preorderLimit", "preorderReserved", "leadTimeDays", "count", "quoteRevision", "paymentWindowHours", "updatedBy", "createdBy"]);
    const mapped = rows.map(row => Object.fromEntries(columns.map(k => [k, row[k] === null ? null : bools.has(k) ? row[k] === "true" : numbers.has(k) ? Number(row[k]) : row[k]])));
    return { rows: typeof config !== "string" && config.rowMode === "array" ? mapped.map(r => columns.map(k => r[k])) : mapped, rowCount: rows.length };
  }
  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    let release: () => void = () => { throw new Error("MISSING_TRANSACTION_LOCK"); };
    const prior = this.tail;
    this.tail = new Promise<void>(r => { release = r; });
    await prior;
    this.sqlite.exec("BEGIN");
    try { const result = await fn(); this.sqlite.exec("COMMIT"); this.commits++; return result; }
    catch (e) { this.sqlite.exec("ROLLBACK"); this.rollbacks++; throw e; }
    finally { release(); }
  }
  rows(table: Parameters<typeof getTableName>[0]) { return this.sqlite.prepare(`SELECT * FROM "${getTableName(table)}" ORDER BY rowid`).all(); }
}
let client: OfflineClient;
let db: Database;
const at = new Date("2026-11-16T14:44:00Z");
const common = { revision: 1, createdAt: at, updatedAt: at };
const image = "https://res.cloudinary.com/v397-test/image/upload/item.jpg";
const input: MallInputs["checkout"] = { cartItemIds: [1], idempotencyKey: "v397_checkout_001", invoice: { email: "qa@example.invalid" }, customerNote: "  只讀成立備註  " };
const promotion: MallAdminInputs["savePromotion"] = { skuId: 1, expectedSkuRevision: 1, deliveryMode: "WAREHOUSE", type: "PERCENT_OFF", value: "20", startsAt: "2026-11-16T22:00:00+08:00", endsAt: "2026-11-16T23:00:00+08:00", isEnabled: true, reason: "隔離活動測試" };
function seedProduct(id: number, price: string, direct: string = price, hasSku = true) {
  client.seed(schema.mallProducts, { id, name: `測試商品${id}`, description: "隔離測試", imageUrls: [image], youtubeUrl: null, warehouseId: 1, isActive: true, sortOrder: 0, ...common });
  if (hasSku) client.seed(schema.mallSkus, { id, productId: id, skuCode: `QA-${id}`, combinationKey: '["","",""]', color: "", size: "", style: "", imageUrl: null, warehousePrice: price, directPrice: direct, saleMode: "IN_STOCK", stockOnHand: 50, stockReserved: 0, preorderLimit: null, preorderReserved: 0, leadTimeDays: null, batchKey: "", isActive: true, ...common });
}
function seedCart(id = 1, userId = 10, skuId = 1, mode: "WAREHOUSE" | "DIRECT_TW" = "WAREHOUSE", quantity = 2) {
  client.seed(schema.mallCartItems, { id, userId, productId: skuId, skuId, quantity, deliveryMode: mode, selected: true, createdAt: at, updatedAt: at });
}
function raw(table: Parameters<typeof getTableName>[0], field: string, value: Value, id = 1) {
  client.sqlite.prepare(`UPDATE "${getTableName(table)}" SET "${field}"=? WHERE id=?`).run(value, id);
}
async function confirmed(extra: Partial<MallInputs["checkout"]> = {}): Promise<MallInputs["checkout"]> {
  const cart = await readCart(db, 10);
  if (!cart.priceConfirmationToken) throw new Error("MISSING_SIGNED_TOKEN");
  return { ...input, ...extra, priceConfirmation: { token: cart.priceConfirmationToken, confirmed: true } };
}
function expectNoCheckoutWrites() {
  expect(client.rows(schema.mallOrders)).toHaveLength(0);
  expect(client.rows(schema.mallOrderItems)).toHaveLength(0);
  expect(client.rows(schema.mallOrderNumberCounters)).toHaveLength(0);
  expect(client.rows(schema.mallSkus)[0].stockReserved).toBe(0);
}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(at);
  vi.stubEnv("JWT_SECRET", "v397-isolated-test-signing-key-only-32-bytes");
  const forbidden = () => { throw new Error("V397_UNMOCKED_NETWORK_FORBIDDEN"); };
  vi.spyOn(net.Socket.prototype, "connect").mockImplementation(forbidden);
  vi.spyOn(http, "request").mockImplementation(forbidden);
  vi.spyOn(https, "request").mockImplementation(forbidden);
  vi.stubGlobal("fetch", forbidden);
  seams.getDb.mockReset(); seams.withTransaction.mockReset(); seams.getUserPermissions.mockReset();
  client = new OfflineClient();
  // The adapter implements pg query only; the Pool cast supplies no real connection or fallback.
  db = drizzle(client as unknown as Pool);
  seams.getDb.mockResolvedValue(db);
  seams.withTransaction.mockImplementation(fn => client.transaction(() => fn(db as unknown as Tx)));
  seams.getUserPermissions.mockImplementation(async id => id === 10 ? ["mall_products"] : []);
  client.seed(schema.users, { id: 10, openId: "qa-member", name: "明確會員姓名", memberNo: "RP000001", isActive: true, lineUserId: null, createdAt: at, updatedAt: at });
  client.seed(schema.warehouses, { id: 1, code: "QA01", name: "隔離倉", recipient: "倉收件人", phone: "0900000000", address: "隔離倉地址", postalCode: "", isActive: true, isDefault: true, ...common });
  client.seed(schema.mallSettings, { id: 1, enabled: true, paymentWindowHours: null, notices: [], revision: 1, updatedAt: at });
  client.seed(schema.systemSettings, { id: 1, settingKey: "cloudinary_cloud_name", value: "v397-test" });
  seedProduct(1, "100.25", "200.50"); seedCart();
});
afterEach(() => { client.sqlite.close(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("V397 scoped checkout actual service and generated SQL", () => {
  async function setupSubset() {
    seedProduct(2, "53.17", "91.03"); seedCart(2, 10, 2);
    await savePromotion(10, promotion);
    const quote = await readCart(db, 10, { cartItemIds: [1] });
    if (!quote.priceConfirmationToken) throw new Error("MISSING_SUBSET_TOKEN");
    const payload: MallInputs["checkout"] & { priceConfirmation: { token: string; confirmed: true } } = { ...input, priceConfirmation: { token: quote.priceConfirmationToken, confirmed: true } };
    return { quote, payload };
  }
  it("owner-checked subset signs only requested IDs and preserves other selected rows", async () => {
    const { quote, payload } = await setupSubset();
    const all = await readCart(db, 10);
    expect(quote.items.map(item => item.id)).toEqual([1]);
    expect(quote.subtotal).toBe("160.40");
    expect(all.items.map(item => item.id)).toEqual([1, 2]);
    expect(all.priceConfirmationToken).not.toBe(quote.priceConfirmationToken);
    expect(client.rows(schema.mallCartItems).map(row => [row.id, row.selected])).toEqual([[1, "true"], [2, "true"]]);
    const result = await checkout(10, payload);
    expect(result.amount).toBe("160.40");
    expect(client.rows(schema.mallCartItems).map(row => row.id)).toEqual([2]);
    expect(client.rows(schema.mallSkus).map(row => row.stockReserved)).toEqual([2, 0]);
    expect(client.calls.some(call => call.text.includes('"mall_cart_items"."userId" =') && call.text.includes('"mall_cart_items"."id" in'))).toBe(true);
    vi.setSystemTime(new Date(at.getTime() + 3600000));
    expect(await checkout(10, payload)).toEqual(result);
    expect(client.rows(schema.mallOrders)).toHaveLength(1);
    expect(client.rows(schema.mallOrderNumberCounters)).toHaveLength(1);
  });
  it("all-selected token still rejects subset checkout before inventory/counter writes", async () => {
    await setupSubset(); const all = await readCart(db, 10);
    await expect(checkout(10, { ...input, priceConfirmation: { token: all.priceConfirmationToken!, confirmed: true } })).rejects.toThrow("PRICE_CHANGED");
    expectNoCheckoutWrites();
  });
  it("subset cannot be widened or rebound to another owner", async () => {
    const { payload, quote } = await setupSubset();
    await expect(checkout(10, { ...payload, cartItemIds: [1, 2] })).rejects.toThrow("PRICE_CHANGED");
    const line = quote.items[0];
    expect(() => assertPriceConfirmation(11, [{ cartItemId: line.id, skuId: line.skuId, quantity: line.quantity, deliveryMode: line.deliveryMode, warehousePricing: line.sku.warehousePricing!, directPricing: line.sku.directPricing! }], quote.priceConfirmationToken!, at)).toThrow("PRICE_CONFIRMATION_REQUIRED");
    expectNoCheckoutWrites();
  });
  it.each([[1, 1], [], [0], [1.5], Array.from({ length: 101 }, (_, index) => index + 1)])("invalid explicit scope %j fails before query", async (...cartItemIds: number[]) => {
    const count = client.calls.length;
    await expect(readCart(db, 10, { cartItemIds })).rejects.toThrow(); expect(client.calls).toHaveLength(count);
  });
  it.each([999, 3])("missing or foreign ID %i rejects entire quote", async id => {
    seedCart(3, 11);
    await expect(readCart(db, 10, { cartItemIds: [1, id] })).rejects.toMatchObject({ code: "NOT_FOUND", message: "找不到購物車項目" });
    expect(client.calls.at(-1)?.text).toContain('from "mall_cart_items"'); expectNoCheckoutWrites();
  });
  it.each(["selected", "available"] as const)("unavailable scope %s receives no partial token", async kind => {
    seedProduct(2, "53.17"); seedCart(2, 10, 2);
    if (kind === "selected") raw(schema.mallCartItems, "selected", "false", 2); else raw(schema.mallSkus, "stockOnHand", 0, 2);
    const quote = await readCart(db, 10, { cartItemIds: [1, 2] });
    expect(quote.items.map(item => item.id)).toEqual([1, 2]); expect(quote.priceConfirmationToken).toBeNull(); expect(quote.priceConfirmationExpiresAt).toBeNull(); expectNoCheckoutWrites();
  });
  it.each(["quantity", "delivery", "revision", "activity", "expiry", "tamper"] as const)("subset %s changes still reject atomically", async kind => {
    const { payload } = await setupSubset();
    if (kind === "quantity") raw(schema.mallCartItems, "quantity", 3);
    if (kind === "delivery") { raw(schema.mallCartItems, "deliveryMode", "DIRECT_TW"); payload.recipient = { name: "測試", phone: "測試", address: "測試台灣地址" }; }
    if (kind === "revision") raw(schema.mallSkus, "revision", 2);
    if (kind === "activity") raw(schema.mallPromotions, "revision", 2);
    if (kind === "expiry") vi.setSystemTime(new Date(at.getTime() + 600000));
    if (kind === "tamper") payload.priceConfirmation.token = `${payload.priceConfirmation.token.slice(0, -2)}ab`;
    await expect(checkout(10, payload)).rejects.toMatchObject({ code: "CONFLICT" }); expectNoCheckoutWrites();
  });
  it("advertises earliest deadline including the other delivery snapshot", async () => {
    await savePromotion(10, { ...promotion, deliveryMode: "DIRECT_TW", endsAt: new Date(at.getTime() + 60000).toISOString() });
    const quote = await readCart(db, 10, { cartItemIds: [1] });
    expect(quote.priceConfirmationExpiresAt).toBe(new Date(at.getTime() + 60000).toISOString());
    vi.setSystemTime(new Date(at.getTime() + 60000));
    await expect(checkout(10, { ...input, priceConfirmation: { token: quote.priceConfirmationToken!, confirmed: true } })).rejects.toThrow("PROMOTION_EXPIRED"); expectNoCheckoutWrites();
  });
  it("protected router forwards exact scope and refuses anonymous before DB", async () => {
    const member: schema.User = { id: 10, openId: "scoped-member", piggyId: null, email: null, passwordHash: null, name: "QA", avatar: null, phone: null, defaultAddress: null, defaultTaxId: null, defaultInvoiceTitle: null, permissions: null, isActive: true, loginMethod: null, role: "user", level: "NORMAL", memberNo: "RP000010", referralCode: null, referrerId: null, lineUserId: null, lineDisplayName: null, linePictureUrl: null, lineLinkedAt: null, emailVerified: false, emailVerifyToken: null, emailVerifyExpiry: null, passwordResetToken: null, passwordResetExpiry: null, notificationPrefs: null, createdAt: at, updatedAt: at, lastSignedIn: at };
    const ctx: TrpcContext = { user: member, req: { headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] };
    seedProduct(2, "50.00"); seedCart(2, 10, 2);
    const caller = mallRouter.createCaller(ctx);
    expect((await caller.cart({ cartItemIds: [1] })).items.map(item => item.id)).toEqual([1]);
    expect((await caller.cart()).items).toHaveLength(2);
    seams.getDb.mockClear();
    await expect(mallRouter.createCaller({ ...ctx, user: null }).cart({ cartItemIds: [1] })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(seams.getDb).not.toHaveBeenCalled();
    await expect(caller.cart({ cartItemIds: [1, 1] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("normal no-input cart compatible; unknown DB dependency fails closed", async () => {
    const quote = await readCart(db, 10); expect(quote.items).toHaveLength(1); expect(quote.subtotal).toBe("200.50");
    seams.getDb.mockReset().mockImplementation(async () => { throw new Error("UNMOCKED_DATABASE"); });
    await expect(listProducts(undefined)).rejects.toThrow("UNMOCKED_DATABASE");
  });
});
