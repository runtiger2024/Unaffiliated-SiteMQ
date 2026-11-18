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
import { checkout, saveProduct, updateCart, addCart } from "./services/mallCommerce";
import { readCart, listProducts, publicProduct, product, order } from "./services/mallQueries";
import { assertPriceConfirmation, savePromotion, promotions } from "./services/mallPricing";
import type { Tx, Database } from "./services/mallCore";
import { saveWishlist, updateWishlist, removeWishlist, listWishlist, getWishlistEntry, wishlistInputs } from "./services/mallWishlist";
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
  schema.notifications, schema.notificationOutbox, schema.activityLogs, schema.systemSettings, schema.mallExtraChargeQuotes, schema.mallWishlistItems];
/** In-memory offline adapter executes actual generated Drizzle SQL. PostgreSQL syntax is explicitly
 * adapted (locks/timestamptz, boolean params), and the price CASE is a BigInt function, never SQLite REAL.
 * This verifies service flow/SQL pagination but does not claim PG row locks/exclusion/trigger semantics. */
class OfflineClient {
  sqlite = new DatabaseSync(":memory:");
  calls: QueryCall[] = [];
  failTable: string | null = null;
  failReadTable: string | null = null;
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
      this.sqlite.exec(`CREATE TABLE "${c.name}" (${c.columns.map(col => `"${col.name}" ${col.name === "id" ? "INTEGER PRIMARY KEY" : ["userId", "productId", "skuId", "warehouseId", "revision", "stockOnHand", "stockReserved", "preorderReserved", "quantity", "lastSequence"].includes(col.name) ? "INTEGER" : "TEXT"}${col.name in defaults ? ` DEFAULT '${defaults[col.name]}'` : ""}`).join(",")})`);
    }
    this.sqlite.exec('CREATE UNIQUE INDEX counters_minute ON mall_order_number_counters("taipeiMinute")');
    this.sqlite.exec('CREATE UNIQUE INDEX cart_unique ON mall_cart_items("userId","skuId","deliveryMode")');
    this.sqlite.exec('CREATE UNIQUE INDEX wishlist_unique ON mall_wishlist_items("userId","productId")');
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
    if (this.failReadTable && text.startsWith("select ") && text.includes(`from "${this.failReadTable}"`)) throw new Error("ISOLATED_NECESSARY_BATCH_READ_FAILURE");
    if (text.startsWith("SELECT pg_advisory_xact_lock")) return { rows: [], rowCount: 0 };
    if (["SAVEPOINT mall_fs_insert", "ROLLBACK TO SAVEPOINT mall_fs_insert", "RELEASE SAVEPOINT mall_fs_insert"].includes(text)) {
      this.sqlite.exec(text); return { rows: [], rowCount: 0 };
    }
    if (text.startsWith('insert into "mall_orders"') && this.orderNoConflicts > 0) {
      this.orderNoConflicts--;
      throw Object.assign(new Error("ISOLATED_ORDER_NO_CONFLICT"), { code: "23505", constraint: "mallOrders_orderNo_unique" });
    }
    if (this.failTable && text.startsWith(`insert into "${this.failTable}"`)) throw new Error("INJECTED_WRITE_FAILURE");
    let adapted = text.replace(/ for (no key update|update|share)\b/g, "").replace(/::timestamptz/g, "")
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
  const forbidden = () => { throw new Error("V402_BC_UNMOCKED_NETWORK_FORBIDDEN"); };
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

describe("V402 BC actual mall service, SQL and transaction", () => {
  function seedVariant(id = 2, productId = 1, stock = 8) {
    client.seed(schema.mallSkus, { id, productId, skuCode: `QA-V${id}`, combinationKey: '["紅","大",""]', color: "紅", size: "大", style: "", imageUrl: image, swatchHex: "#FF0000", appearanceSummary: "真實紅色大款", warehousePrice: "150.25", directPrice: "250.50", saleMode: "IN_STOCK", stockOnHand: stock, stockReserved: 0, preorderLimit: null, preorderReserved: 0, leadTimeDays: null, batchKey: "", isActive: true, ...common });
  }
  async function expected() { const { skuId, quantity, deliveryMode, selected, updatedAt } = (await readCart(db, 10)).items[0]; return { skuId, quantity, deliveryMode, selected, updatedAt }; }
  async function productInput(): Promise<MallAdminInputs["saveProduct"]> {
    const p = await product(1, true);
    return { id: p.id, expectedRevision: p.revision, name: p.name, description: p.description, imageUrls: p.imageUrls, warehouseId: p.warehouseId, isActive: p.isActive, sortOrder: p.sortOrder,
      skus: p.skus.map(s => ({ id: s.id, expectedRevision: s.revision, skuCode: s.skuCode, color: s.color, size: s.size, style: s.style, imageUrl: s.imageUrl, warehousePrice: s.warehousePrice, directPrice: s.directPrice, saleMode: s.saleMode, stockOnHand: s.stockOnHand, preorderLimit: s.preorderLimit, leadTimeDays: s.leadTimeDays, batchKey: s.batchKey, isActive: s.isActive })) };
  }
  it("saves real swatch/appearance; omitted fields preserve, explicit null clears", async () => {
    seedVariant(); const payload = await productInput(); payload.skus[1] = { ...payload.skus[1], swatchHex: "#ff11aa", appearanceSummary: " 已核實外觀 " };
    const saved = await saveProduct(10, payload);
    expect(saved.skus[1]).toMatchObject({ swatchHex: "#FF11AA", appearanceSummary: "已核實外觀" });
    expect((await saveProduct(10, await productInput())).skus[1].swatchHex).toBe("#FF11AA");
    const clear = await productInput(); clear.skus[1] = { ...clear.skus[1], swatchHex: null, appearanceSummary: null };
    expect((await saveProduct(10, clear)).skus[1]).toMatchObject({ swatchHex: null, appearanceSummary: null });
    expect(client.calls.some(c => c.text.startsWith('update "mall_skus"') && c.text.includes('"swatchHex"'))).toBe(true);
  });
  it("public SKU is real, activity-priced, with no private inventory/cost", async () => {
    seedVariant(); await savePromotion(10, promotion); const p = publicProduct(await product(1));
    expect(p.skus[1]).toMatchObject({ swatchHex: "#FF0000", appearanceSummary: "真實紅色大款", imageUrl: image });
    expect(p.skus[0].warehousePricing?.effectivePrice).toBe("80.20");
    expect(p.skus[1]).not.toHaveProperty("stockReserved"); expect(p.skus[1]).not.toHaveProperty("revision"); expect(p.skus[1]).not.toHaveProperty("productCostCny");
  });
  it("locked same-product repair preserves id/selected/mode and other lines", async () => {
    seedVariant(); seedProduct(3, "30.00"); seedCart(3, 10, 3); raw(schema.mallSkus, "isActive", "false");
    const next = await updateCart(10, { id: 1, skuId: 2, expectedLine: await expected() });
    expect(next.items[0]).toMatchObject({ id: 1, skuId: 2, productId: 1, quantity: 2, deliveryMode: "WAREHOUSE", selected: true, currentPrice: "150.25" });
    expect(next.items[1]).toMatchObject({ id: 3, skuId: 3, quantity: 2, selected: true });
    expect(client.rows(schema.mallOrders)).toHaveLength(0); expect(client.rows(schema.mallSkus)[1].stockReserved).toBe(0);
  });
  it("replacement requires CAS; foreign product and owner fail atomically", async () => {
    seedVariant(); seedProduct(3, "30.00");
    await expect(updateCart(10, { id: 1, skuId: 2 })).rejects.toThrow("重新讀取");
    await expect(updateCart(11, { id: 1, skuId: 2, expectedLine: await expected() })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateCart(10, { id: 1, skuId: 3, expectedLine: await expected() })).rejects.toThrow("此商品");
    expect(client.rows(schema.mallCartItems)[0]).toMatchObject({ skuId: 1, quantity: 2 });
  });
  it("stale CAS cannot overwrite newer state", async () => {
    seedVariant(); const stale = await expected(); await updateCart(10, { id: 1, quantity: 3 });
    await expect(updateCart(10, { id: 1, skuId: 2, expectedLine: stale })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(client.rows(schema.mallCartItems)[0]).toMatchObject({ skuId: 1, quantity: 3 });
    await expect(updateCart(10, { id: 1, selected: false, expectedLine: { ...await expected(), updatedAt: "2026-11-16T00:00:00Z" } })).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("collision keeps both rows unchanged without auto-merge", async () => {
    seedVariant(); client.seed(schema.mallCartItems, { id: 2, userId: 10, productId: 1, skuId: 2, quantity: 1, deliveryMode: "WAREHOUSE", selected: false, createdAt: at, updatedAt: at });
    const before = client.rows(schema.mallCartItems);
    await expect(updateCart(10, { id: 1, skuId: 2, quantity: 4, expectedLine: await expected() })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(client.rows(schema.mallCartItems)).toEqual(before);
  });
  it.each(["stock", "product", "warehouse", "mall"])("repair cannot bypass %s guard; deselect still allowed", async kind => {
    seedVariant(2, 1, kind === "stock" ? 1 : 8);
    if (kind === "product") raw(schema.mallProducts, "isActive", "false");
    if (kind === "warehouse") raw(schema.warehouses, "isActive", "false");
    if (kind === "mall") raw(schema.mallSettings, "enabled", "false");
    await expect(updateCart(10, { id: 1, skuId: 2, expectedLine: await expected() })).rejects.toThrow();
    expect(client.rows(schema.mallCartItems)[0].skuId).toBe(1);
    expect((await updateCart(10, { id: 1, selected: false })).items[0].selected).toBe(false);
  });
  it("unavailable multi-reason GET changes no baseline", async () => {
    raw(schema.mallSkus, "stockOnHand", 1); raw(schema.mallSkus, "isActive", "false"); raw(schema.mallProducts, "isActive", "false"); raw(schema.warehouses, "isActive", "false"); raw(schema.mallSettings, "enabled", "false");
    const before = client.rows(schema.mallCartItems); const quote = await readCart(db, 10);
    expect(quote.items[0].unavailableCodes).toEqual(["MALL_DISABLED", "PRODUCT_INACTIVE", "SKU_INACTIVE", "WAREHOUSE_UNAVAILABLE", "INSUFFICIENT_QUANTITY"]);
    expect(quote.priceConfirmationToken).toBeNull(); expect(client.rows(schema.mallCartItems)).toEqual(before);
  });
  it("same-price repair invalidates old checkout review; quantity stays locked", async () => {
    seedVariant(); raw(schema.mallSkus, "warehousePrice", "100.25", 2); raw(schema.mallSkus, "directPrice", "200.50", 2);
    const payload = await confirmed(); await updateCart(10, { id: 1, skuId: 2, expectedLine: await expected() });
    await expect(checkout(10, payload)).rejects.toMatchObject({ code: "CONFLICT" }); expectNoCheckoutWrites();
    const result = await checkout(10, await confirmed()); expect(result.amount).toBe("200.50"); expect(client.rows(schema.mallSkus)[1].stockReserved).toBe(2);
  });
  it("admin color removal cannot silently keep invalid swatch", async () => {
    seedVariant(); const payload = await productInput(); payload.skus[1].color = "";
    await expect(saveProduct(10, payload)).rejects.toThrow("清除色票"); expect(client.rows(schema.mallSkus)[1].color).toBe("紅");
  });
  it("wishlist uses explicit public price/visual whitelist without revision, reservations or batch internals", async () => {
    seedVariant(); await savePromotion(10, promotion);
    const saved = await saveWishlist(10, { productId: 1, preferredSkuId: 2, preferredDeliveryMode: "WAREHOUSE" });
    expect(saved.sku).toMatchObject({ swatchHex: "#FF0000", appearanceSummary: "真實紅色大款", availableQuantity: 8, warehousePricing: { effectivePrice: "150.25" } });
    expect(Object.keys(saved.sku!.warehousePricing).sort()).toEqual(["effectivePrice", "originalPrice", "salePrice"]);
    const json = JSON.stringify(saved);
    for (const privateField of ["revision", "Revision", "stockOnHand", "stockReserved", "preorderReserved", "batchKey", "pricedAt", "promotion", "userId"]) expect(json).not.toContain(privateField);
    expect(client.calls.some(c => c.text.includes("pg_advisory_xact_lock(40219,"))).toBe(true);
    expect(client.rows(schema.mallSkus)[1].stockReserved).toBe(0);
  });
  it("wishlist GET/repeated save preserve first baseline; explicit SKU change captures a new real baseline", async () => {
    seedVariant(); const saved = await saveWishlist(10, { productId: 1, preferredSkuId: 1 });
    raw(schema.mallSkus, "warehousePrice", "120.25");
    const before = client.rows(schema.mallWishlistItems);
    expect((await getWishlistEntry(10, { productId: 1 }))?.sku?.warehousePricing.effectivePrice).toBe("120.25");
    expect((await listWishlist(10)).items[0].savedWarehousePrice).toBe("100.25");
    expect((await saveWishlist(10, { productId: 1, preferredSkuId: 2 })).id).toBe(saved.id);
    expect(client.rows(schema.mallWishlistItems)).toEqual(before);
    const changed = await updateWishlist(10, { id: saved.id, preferredSkuId: 2 });
    expect(changed).toMatchObject({ preferredSkuId: 2, savedSkuCode: "QA-V2", savedWarehousePrice: "150.25" });
    expect((await updateWishlist(10, { id: saved.id, preferredSkuId: null }))).toMatchObject({ preferredSkuId: null, savedSkuCode: null, savedWarehousePrice: null, savedPriceAt: null });
  });
  it("wishlist missing preferences remain null and sold-out active SKU stays saveable, never available", async () => {
    const noPreference = await saveWishlist(10, { productId: 1 });
    expect(noPreference).toMatchObject({ preferredSkuId: null, preferredDeliveryMode: null, savedWarehousePrice: null, savedPriceAt: null, sku: null });
    seedProduct(2, "20.00"); raw(schema.mallSkus, "stockOnHand", 0, 2);
    const sold = await saveWishlist(10, { productId: 2, preferredSkuId: 2 });
    expect(sold).toMatchObject({ available: false, unavailableReasons: ["INSUFFICIENT_QUANTITY"], sku: { availableQuantity: 0 } });
  });
  it("wishlist owner-scoped entry/remove and strict inputs reject foreign fields and cross-product preferences", async () => {
    const saved = await saveWishlist(10, { productId: 1 });
    client.seed(schema.users, { id: 11, openId: "other", isActive: true }); seedProduct(2, "20.00");
    expect(await getWishlistEntry(11, { productId: 1 })).toBeNull();
    expect(await removeWishlist(11, saved.id)).toEqual({ success: true, removed: false });
    await expect(updateWishlist(11, { id: saved.id, preferredSkuId: 2 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(saveWishlist(10, { productId: 2, preferredSkuId: 1 })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(() => wishlistInputs.save.parse({ productId: 1, userId: 11, savedWarehousePrice: "0" })).toThrow();
    expect((await listWishlist(11)).total).toBe(0);
    expect(await removeWishlist(10, saved.id)).toEqual({ success: true, removed: true });
  });
  it("wishlist deactivated/deleted SKU cannot leak current pictures, prices or visuals; saved text remains", async () => {
    seedVariant(); const saved = await saveWishlist(10, { productId: 1, preferredSkuId: 2 });
    raw(schema.mallSkus, "isActive", "false", 2);
    expect(await getWishlistEntry(10, { productId: 1 })).toMatchObject({ savedSkuLabel: "紅／大", sku: null, available: false, unavailableReasons: ["SKU_UNAVAILABLE"] });
    raw(schema.mallProducts, "isActive", "false");
    expect(await getWishlistEntry(10, { productId: 1 })).toMatchObject({ product: null, sku: null, unavailableReasons: ["PRODUCT_UNAVAILABLE", "SKU_UNAVAILABLE"] });
    raw(schema.mallWishlistItems, "preferredSkuId", null, saved.id);
    expect((await getWishlistEntry(10, { productId: 1 }))?.unavailableReasons).toContain("SKU_UNAVAILABLE");
  });
  it("wishlist/catalog/cart batching stays bounded to owner page and necessary read failures propagate", async () => {
    for (let id = 1; id <= 25; id++) { if (id > 1) seedProduct(id, "20.00"); await saveWishlist(10, { productId: id, preferredSkuId: id }); }
    client.calls = [];
    const page = await listWishlist(10, { limit: 20 });
    expect(page).toMatchObject({ total: 25, hasMore: true, nextCursor: 6 });
    expect(page.items.map(i => i.id)).toEqual(Array.from({ length: 20 }, (_, i) => 25 - i));
    expect((await listWishlist(10, { limit: 20, cursor: 6 })).items.map(i => i.id)).toEqual([5, 4, 3, 2, 1]);
    expect(client.calls.filter(c => c.text.includes('from "mall_skus"'))).toHaveLength(2);
    client.calls = []; const catalog = await listProducts({ limit: 20 });
    expect(catalog.items).toHaveLength(20); expect(client.calls.filter(c => c.text.includes('from "mall_skus"'))).toHaveLength(1);
    client.calls = []; await readCart(db, 10);
    expect(client.calls.filter(c => c.text.includes('from "mall_skus"'))).toHaveLength(1);
    seams.getDb.mockResolvedValue(null); await expect(listWishlist(10)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
  it("catalog batch respects active SKU/product filters and DB-wide prices before page slicing", async () => {
    for (let id = 2; id <= 61; id++) seedProduct(id, `${id}.25`, `${id * 2}.50`);
    seedVariant(80, 61); raw(schema.mallSkus, "warehousePrice", "0.99", 80); raw(schema.mallSkus, "isActive", "false", 80);
    raw(schema.mallProducts, "isActive", "false", 60);
    const low = await listProducts({ page: 1, limit: 20, sort: "WAREHOUSE_PRICE_ASC" });
    const high = await listProducts({ page: 1, limit: 20, sort: "WAREHOUSE_PRICE_DESC" });
    expect(low.items.map(p => p.id)).toEqual(Array.from({ length: 20 }, (_, i) => i + 2));
    expect(high.items[0].id).toBe(1); expect(high.items[1].id).toBe(61);
    expect(high.items.find(p => p.id === 61)?.skus.map(s => s.id)).toEqual([61]);
    expect(high.total).toBe(60); expect(high.items.some(p => p.id === 60)).toBe(false);
    const next = await listProducts({ page: 2, limit: 20, sort: "WAREHOUSE_PRICE_ASC" });
    expect(next.items[0].id).toBe(22);
  });
  it("necessary batch DB failure is not swallowed into empty wishlist, catalog or cart", async () => {
    await saveWishlist(10, { productId: 1, preferredSkuId: 1 }); client.failReadTable = "mall_skus";
    await expect(listWishlist(10)).rejects.toThrow("Failed query");
    await expect(listProducts({ limit: 20 })).rejects.toThrow("Failed query");
    await expect(readCart(db, 10)).rejects.toThrow("Failed query");
    expect(client.rows(schema.mallWishlistItems)).toHaveLength(1);
  });
  it("existing wishlist procedures require authentication and use ctx owner, not a payload userId", async () => {
    const guest = mallRouter.createCaller({ user: null, req: { headers: {} }, res: {} } as unknown as TrpcContext);
    await expect(guest.wishlist()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(guest.saveWishlist({ productId: 1 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(guest.updateWishlist({ id: 1 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(guest.removeWishlist({ id: 1 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    const member = mallRouter.createCaller({ user: { id: 10 }, req: { headers: {} }, res: {} } as unknown as TrpcContext);
    const saved = await member.saveWishlist({ productId: 1 });
    expect(client.rows(schema.mallWishlistItems)[0].userId).toBe(10);
    expect((await member.wishlist()).items[0].id).toBe(saved.id);
  });
});
