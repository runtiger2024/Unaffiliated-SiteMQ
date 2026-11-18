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
import { checkout, saveProduct } from "./services/mallCommerce";
import { readCart, listProducts, publicProduct, order } from "./services/mallQueries";
import { savePromotion, promotions } from "./services/mallPricing";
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
  schema.paymentProofEvents, schema.notifications, schema.notificationOutbox, schema.activityLogs, schema.systemSettings, schema.mallExtraChargeQuotes];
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

describe("V397 activity management actual service", () => {
  it.each([ ["DIRECT_PRICE", "75.01", "75.01"], ["AMOUNT_OFF", "10.00", "90.25"], ["PERCENT_OFF", "20", "80.20"] ] as const)("%s is saved and read by cart", async (type, value, price) => {
    const saved = await savePromotion(10, { ...promotion, type, value });
    expect(saved).toMatchObject({ revision: 1, startsAt: "2026-11-16T14:00:00.000Z" });
    const cart = await readCart(db, 10);
    expect(cart.items[0].currentPrice).toBe(price);
    expect(cart.items[0].sku.directPricing?.effectivePrice).toBe("200.50");
    expect((await promotions(10, { skuId: 1 }))[0].id).toBe(saved.id);
    expect(client.calls.some(c => c.text.includes('from "mall_skus"') && c.text.endsWith("for update"))).toBe(true);
    expect(client.rows(schema.activityLogs)).toHaveLength(1);
  });
  it("rejects overlap but allows adjacent half-open and independent direct periods", async () => {
    await savePromotion(10, promotion);
    await expect(savePromotion(10, { ...promotion, startsAt: "2026-11-16T22:30:00+08:00" })).rejects.toThrow("PROMOTION_OVERLAP");
    await savePromotion(10, { ...promotion, startsAt: "2026-11-16T23:00:00+08:00", endsAt: "2026-11-17T00:00:00+08:00" });
    await savePromotion(10, { ...promotion, deliveryMode: "DIRECT_TW" });
    expect(client.rows(schema.mallPromotions)).toHaveLength(3);
  });
  it("activity and SKU stale revisions reject atomically", async () => {
    const saved = await savePromotion(10, promotion);
    await expect(savePromotion(10, { ...promotion, expectedSkuRevision: 2 })).rejects.toThrow("SKU_REVISION_CONFLICT");
    await expect(savePromotion(10, { ...promotion, id: saved.id, expectedRevision: 2 })).rejects.toThrow("PROMOTION_REVISION_CONFLICT");
    expect(client.rows(schema.activityLogs)).toHaveLength(1);
  });
  it("rejects foreign activity IDs and no grants before DB", async () => {
    await expect(savePromotion(10, { ...promotion, id: 999, expectedRevision: 1 })).rejects.toThrow("不屬於");
    seams.getDb.mockClear();
    await expect(promotions(99, { skuId: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(savePromotion(99, promotion)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(seams.getDb).not.toHaveBeenCalled();
  });
  it.each([ ["DIRECT_PRICE", "100.26"], ["AMOUNT_OFF", "100.25"], ["PERCENT_OFF", "100"] ] as const)("rejects invalid %s sale, no activity/audit", async (type, value) => {
    await expect(savePromotion(10, { ...promotion, type, value })).rejects.toThrow();
    expect(client.rows(schema.mallPromotions)).toHaveLength(0);
    expect(client.rows(schema.activityLogs)).toHaveLength(0);
  });
  it("disabled activity is excluded and enabled save bumps only activity version", async () => {
    const p = await savePromotion(10, { ...promotion, isEnabled: false });
    expect((await readCart(db, 10)).items[0].currentPrice).toBe("100.25");
    await savePromotion(10, { ...promotion, id: p.id, expectedRevision: 1 });
    expect(client.rows(schema.mallPromotions)[0].revision).toBe(2);
    expect(client.rows(schema.mallSkus)[0].revision).toBe(1);
  });
  it("half-open start is included and end excluded; percent rounds only once", async () => {
    raw(schema.mallSkus, "warehousePrice", "0.05");
    await savePromotion(10, { ...promotion, value: "50", startsAt: "2026-11-16T22:44:00+08:00", endsAt: "2026-11-16T22:45:00+08:00" });
    expect((await readCart(db, 10)).items[0].currentPrice).toBe("0.03");
    vi.setSystemTime(new Date("2026-11-16T14:43:59Z"));
    expect((await readCart(db, 10)).items[0].currentPrice).toBe("0.05");
    vi.setSystemTime(new Date("2026-11-16T14:45:00Z"));
    expect((await readCart(db, 10)).items[0].currentPrice).toBe("0.05");
  });
});
describe("V397 checkout signed prices, FS, member/recipient snapshots", () => {
  it("legacy no-promotion warehouse checkout needs no address and freezes member/invoice/note", async () => {
    const result = await checkout(10, input);
    expect(result).toMatchObject({ orderNo: "FS202611162244-588", amount: "200.50" });
    const order = client.rows(schema.mallOrders)[0];
    expect(order.recipientSnapshot).toBeNull();
    expect(JSON.parse(String(order.memberSnapshot))).toMatchObject({ userId: 10, memberNo: "RP000001", name: "明確會員姓名" });
    expect(JSON.parse(String(order.invoiceSnapshot))).toMatchObject({ buyerName: "明確會員姓名", buyerNameSource: "MEMBER_SNAPSHOT" });
    expect(order.customerNote).toBe("只讀成立備註");
    expect(client.rows(schema.mallFulfillmentGroups)[0].recipientSnapshot).toBeNull();
    const item = client.rows(schema.mallOrderItems)[0];
    expect(JSON.parse(String(item.snapshot)).recipient).toBeNull();
    expect(item.progressStatus).toBe("ORDERED");
    expect(new Date(String(item.orderedAt))).toEqual(at);
  });
  it("old warehouse recipient is accepted but is never stored", async () => {
    await checkout(10, { ...input, recipient: { name: "舊收件人", phone: "0900000001", address: "舊地址" } });
    expect(client.rows(schema.mallOrders)[0].recipientSnapshot).toBeNull();
    expect(JSON.parse(String(client.rows(schema.mallOrderItems)[0].snapshot)).recipient).toBeNull();
  });
  it("mixed groups put recipient only on direct group/item and reject missing direct data", async () => {
    seedCart(2, 10, 1, "DIRECT_TW", 1);
    await expect(checkout(10, { ...input, cartItemIds: [1, 2] })).rejects.toThrow("DIRECT_RECIPIENT_REQUIRED");
    expectNoCheckoutWrites();
    const recipient = { name: "直送收件人", phone: "0900000001", address: "台灣測試地址" };
    await checkout(10, { ...input, cartItemIds: [1, 2], recipient });
    const groups = client.rows(schema.mallFulfillmentGroups);
    expect(groups.find(g => g.deliveryMode === "WAREHOUSE")?.recipientSnapshot).toBeNull();
    expect(JSON.parse(String(groups.find(g => g.deliveryMode === "DIRECT_TW")?.recipientSnapshot))).toEqual(recipient);
    expect(client.rows(schema.mallSkus)[0].stockReserved).toBe(3);
  });
  it("missing member name requires invoice input, not recipient fallback; company title remains buyer", async () => {
    raw(schema.users, "name", null, 10);
    const recipient = { name: "不能當買方", phone: "0900000001", address: "台灣測試地址" };
    await expect(checkout(10, { ...input, recipient })).rejects.toThrow("INVOICE_BUYER_NAME_REQUIRED");
    expectNoCheckoutWrites();
    await checkout(10, { ...input, invoice: { buyerName: "獨立買方" } });
    expect(JSON.parse(String(client.rows(schema.mallOrders)[0].invoiceSnapshot))).toMatchObject({ buyerName: "獨立買方", buyerNameSource: "INVOICE_INPUT" });
    seedCart(2);
    await checkout(10, { ...input, cartItemIds: [2], idempotencyKey: "company_001", invoice: { taxId: "12345678", invoiceTitle: "企業抬頭" } });
    expect(JSON.parse(String(client.rows(schema.mallOrders)[1].invoiceSnapshot))).toMatchObject({ taxId: "12345678", buyerName: "企業抬頭", buyerNameSource: "COMPANY_TITLE" });
  });
  it("signed accepted activity freezes exact sale and both prices", async () => {
    await savePromotion(10, promotion);
    const accepted = await confirmed();
    const result = await checkout(10, accepted);
    expect(result.amount).toBe("160.40");
    const order = client.rows(schema.mallOrders)[0];
    expect(String(order.pricingTokenHash)).toMatch(/^[a-f0-9]{64}$/);
    const frozen = JSON.parse(String(client.rows(schema.mallOrderItems)[0].snapshot));
    expect(frozen).toMatchObject({ warehousePrice: "100.25", directPrice: "200.50", unitPrice: "80.20", pricing: { effectivePrice: "80.20", promotion: { type: "PERCENT_OFF", revision: 1 } }, directPricing: { originalPrice: "200.50" } });
    raw(schema.mallSkus, "warehousePrice", "900.00");
    expect(JSON.parse(String(client.rows(schema.mallOrderItems)[0].snapshot))).toEqual(frozen);
  });
  it("active promotion without explicit confirmation is fail-closed", async () => {
    await savePromotion(10, promotion);
    await expect(checkout(10, input)).rejects.toThrow("PRICE_CONFIRMATION_REQUIRED");
    expectNoCheckoutWrites();
  });
  it.each(["skuPrice", "skuRevision", "quantity", "delivery", "activityDisabled", "activityRevision", "otherPrice"])("rejects changed %s before reservations/order/counter", async mutation => {
    const p = await savePromotion(10, promotion);
    const accepted = await confirmed();
    if (mutation === "skuPrice") raw(schema.mallSkus, "warehousePrice", "101.25");
    if (mutation === "skuRevision") raw(schema.mallSkus, "revision", 2);
    if (mutation === "quantity") raw(schema.mallCartItems, "quantity", 3);
    if (mutation === "delivery") raw(schema.mallCartItems, "deliveryMode", "DIRECT_TW");
    if (mutation === "activityDisabled") raw(schema.mallPromotions, "isEnabled", "false", p.id);
    if (mutation === "activityRevision") raw(schema.mallPromotions, "revision", 2, p.id);
    if (mutation === "otherPrice") raw(schema.mallSkus, "directPrice", "201.50");
    await expect(checkout(10, { ...accepted, recipient: { name: "直送", phone: "0900000001", address: "台灣地址" } })).rejects.toThrow("PRICE_CHANGED");
    expectNoCheckoutWrites();
  });
  it("exact activity end and token expiry reject, no writes", async () => {
    await savePromotion(10, { ...promotion, endsAt: "2026-11-16T22:45:00+08:00" });
    const accepted = await confirmed();
    vi.setSystemTime(new Date("2026-11-16T14:45:00Z"));
    await expect(checkout(10, accepted)).rejects.toThrow("PROMOTION_EXPIRED");
    expectNoCheckoutWrites();
    vi.setSystemTime(at);
    const normal = await confirmed();
    vi.setSystemTime(new Date("2026-11-16T14:54:00Z"));
    await expect(checkout(10, normal)).rejects.toThrow("PROMOTION_EXPIRED");
  });
  it("normal token expires exactly at 10 minutes", async () => {
    const accepted = await confirmed();
    vi.setSystemTime(new Date("2026-11-16T14:54:00Z"));
    await expect(checkout(10, accepted)).rejects.toThrow("PRICE_CONFIRMATION_REQUIRED");
    expectNoCheckoutWrites();
  });
  it("tamper/member binding/cart IDs reject", async () => {
    const accepted = await confirmed();
    const token = accepted.priceConfirmation!.token;
    await expect(checkout(10, { ...accepted, priceConfirmation: { confirmed: true, token: token.slice(0, -1) + (token.endsWith("a") ? "b" : "a") } })).rejects.toThrow("PRICE_CONFIRMATION_REQUIRED");
    client.seed(schema.users, { id: 11, openId: "qa-other", name: "另一會員", memberNo: "RP000002", isActive: true, createdAt: at, updatedAt: at });
    seedCart(2, 11);
    await expect(checkout(11, { ...accepted, cartItemIds: [2] })).rejects.toThrow("PRICE_CONFIRMATION_REQUIRED");
    expectNoCheckoutWrites();
  });
  it("idempotency precedes empty cart/current prices and does not allocate again", async () => {
    const accepted = await confirmed();
    const first = await checkout(10, accepted);
    raw(schema.mallSkus, "warehousePrice", "999.99");
    vi.setSystemTime(new Date("2026-11-17T15:00:00Z"));
    expect(await checkout(10, accepted)).toEqual(first);
    expect(client.rows(schema.mallOrderNumberCounters)).toHaveLength(1);
    expect(client.rows(schema.mallOrderNumberCounters)[0].lastSequence).toBe(588);
    await expect(checkout(10, { ...accepted, customerNote: "不同內容" })).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("concurrent identical request returns one order/number/reservation/event", async () => {
    const accepted = await confirmed();
    const [one, two] = await Promise.all([checkout(10, accepted), checkout(10, accepted)]);
    expect(one).toEqual(two);
    expect(client.rows(schema.mallOrders)).toHaveLength(1);
    expect(client.rows(schema.mallOrderNumberCounters)[0].lastSequence).toBe(588);
    expect(client.rows(schema.mallSkus)[0].stockReserved).toBe(2);
    expect(client.rows(schema.mallOrderEvents)).toHaveLength(1);
    expect(client.rows(schema.notifications)).toHaveLength(1);
    expect(client.rows(schema.notificationOutbox)).toHaveLength(0);
  });
  it("new activity after a normal cart token rejects without reserving", async () => {
    const accepted = await confirmed();
    await savePromotion(10, promotion);
    await expect(checkout(10, accepted)).rejects.toThrow("PRICE_CHANGED");
    expectNoCheckoutWrites();
  });
  it("confirmed false is rejected by real input schema before transaction", async () => {
    const accepted = await confirmed();
    seams.withTransaction.mockClear();
    const invalid: unknown = { ...accepted, priceConfirmation: { token: accepted.priceConfirmation!.token, confirmed: false } };
    await expect(checkout(10, invalid as MallInputs["checkout"])).rejects.toThrow();
    expect(seams.withTransaction).not.toHaveBeenCalled();
  });
  it("missing transaction mock fails closed, never getDb/HTTP fallback", async () => {
    seams.withTransaction.mockImplementation(() => { throw new Error("MISSING_TX_MOCK"); });
    seams.getDb.mockClear();
    await expect(checkout(10, input)).rejects.toThrow("MISSING_TX_MOCK");
    expect(seams.getDb).not.toHaveBeenCalled();
    expect(() => fetch("https://example.invalid/")).toThrow("V397_UNMOCKED_NETWORK_FORBIDDEN");
  });
  it("same-minute concurrent distinct carts use atomic upsert and natural 5-digit growth", async () => {
    client.seed(schema.users, { id: 11, openId: "qa-other", name: "另一會員", memberNo: "RP000002", isActive: true, createdAt: at, updatedAt: at });
    seedCart(2, 11);
    client.seed(schema.mallOrderNumberCounters, { taipeiMinute: "202611160000", lastSequence: 9999, updatedAt: at });
    const results = await Promise.all([checkout(10, input), checkout(11, { ...input, cartItemIds: [2] })]);
    expect(results.map(r => r.orderNo)).toEqual(["FS202611162244-10000", "FS202611162244-10001"]);
    expect(client.calls.filter(c => c.text.includes('insert into "mall_order_number_counters"')).every(c => c.text.includes('on conflict ("taipeiMinute") do update set "lastSequence" = "mall_order_number_counters"."lastSequence" + 1'))).toBe(true);
  });
  it("unique orderNo collision retries next FS in same transaction with bounded savepoints", async () => {
    client.orderNoConflicts = 1;
    expect((await checkout(10, input)).orderNo).toBe("FS202611162244-589");
    expect(client.rows(schema.mallOrderNumberCounters)[0].lastSequence).toBe(589);
    expect(client.rows(schema.mallOrders)).toHaveLength(1);
    expect(client.commits).toBe(1);
    expect(client.calls.some(c => c.text === "ROLLBACK TO SAVEPOINT mall_fs_insert")).toBe(true);
  });
  it("five orderNo collisions reject and roll back, never a MALL/UUID fallback", async () => {
    client.orderNoConflicts = 5;
    await expect(checkout(10, input)).rejects.toThrow("FS_SEQUENCE_CONFLICT_RETRY_REQUIRED");
    expectNoCheckoutWrites();
    expect(client.calls.filter(c => c.text === "SAVEPOINT mall_fs_insert")).toHaveLength(5);
  });
  it("later insert failure rolls back inventory, counter, groups, payments, notifications", async () => {
    client.failTable = "mall_order_items";
    await expect(checkout(10, input)).rejects.toMatchObject({ cause: { message: "INJECTED_WRITE_FAILURE" } });
    expectNoCheckoutWrites();
    expect(client.rows(schema.mallFulfillmentGroups)).toHaveLength(0);
    expect(client.rows(schema.mallPayments)).toHaveLength(0);
    expect(client.rows(schema.notifications)).toHaveLength(0);
    expect(client.rollbacks).toBe(1);
  });
  it("signing key missing is unavailable, never an unsigned/default token", async () => {
    vi.stubEnv("JWT_SECRET", "");
    await expect(readCart(db, 10)).rejects.toThrow("PRICE_CONFIRMATION_UNAVAILABLE");
  });
  it("inactive member/warehouse, stock exhaustion and foreign cart remain blocked", async () => {
    raw(schema.users, "isActive", "false", 10);
    await expect(checkout(10, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    raw(schema.users, "isActive", "true", 10); raw(schema.warehouses, "isActive", "false");
    await expect(checkout(10, input)).rejects.toThrow("倉庫");
    raw(schema.warehouses, "isActive", "true"); raw(schema.mallSkus, "stockOnHand", 1);
    await expect(checkout(10, input)).rejects.toThrow("可售數量");
    await expect(checkout(11, input)).rejects.toThrow("購物車");
    expectNoCheckoutWrites();
  });
});
describe("V397 catalog actual generated SQL offline pagination", () => {
  it.each(["WAREHOUSE_PRICE_ASC", "WAREHOUSE_PRICE_DESC", "DIRECT_PRICE_ASC", "DIRECT_PRICE_DESC"] as const)("%s globally resolves activities before paging, null last, stable total", async sort => {
    seedProduct(2, "50.00", "500.00"); seedProduct(3, "150.00", "100.00"); seedProduct(4, "1.00", "1.00", false);
    await savePromotion(10, { ...promotion, type: "DIRECT_PRICE", value: "25.00" });
    await savePromotion(10, { ...promotion, deliveryMode: "DIRECT_TW", type: "AMOUNT_OFF", value: "190.50" });
    const found: number[] = [];
    for (let page = 1; page <= 4; page++) {
      const result = await listProducts({ page, limit: 1, sort });
      expect(result.total).toBe(4); expect(result.hasMore).toBe(page < 4);
      found.push(result.items[0].id);
      if (result.items[0].id === 1) expect(publicProduct(result.items[0])).toMatchObject({ fromWarehousePrice: "25.00", fromDirectPrice: "10.00" });
    }
    const expected: Record<CatalogSort, number[]> = { RECOMMENDED: [], NEWEST: [], WAREHOUSE_PRICE_ASC: [1, 2, 3, 4], WAREHOUSE_PRICE_DESC: [3, 2, 1, 4], DIRECT_PRICE_ASC: [1, 3, 2, 4], DIRECT_PRICE_DESC: [2, 3, 1, 4] };
    expect(found).toEqual(expected[sort]);
    expect(client.calls.some(c => c.text.includes("nulls last") && c.text.indexOf("order by") < c.text.indexOf(" limit "))).toBe(true);
    expect(client.calls.every(c => !/::real|::float|double precision/i.test(c.text))).toBe(true);
  });
  it("saleMode/search total remains product-unique with active SKU filters", async () => {
    seedProduct(2, "50.00"); raw(schema.mallSkus, "isActive", "false", 2);
    const result = await listProducts({ saleMode: "IN_STOCK", search: "測試商品", sort: "DIRECT_PRICE_ASC", limit: 1 });
    expect(result.total).toBe(1); expect(result.items.map(p => p.id)).toEqual([1]);
    expect(publicProduct(result.items[0]).skus[0]).not.toHaveProperty("stockReserved");
    expect(JSON.stringify(result)).not.toMatch(/productCostCny|exchangeRate|mall_sku_costs/);
  });
});
describe("V397 product optional YouTube persistence actual service", () => {
  it("new order query emits item/group ORDERED; historical null progress remains unknown", async () => {
    const result = await checkout(10, input);
    const dto = await order(result.orderId, 10);
    expect(dto.memberSnapshot?.memberNo).toBe("RP000001");
    expect(dto.items[0].progress?.status).toBe("ORDERED");
    expect(dto.groups[0].progress).toBe("ORDERED");
    raw(schema.mallOrderItems, "progressStatus", null);
    raw(schema.mallOrderItems, "orderedAt", null);
    const old = await order(result.orderId, 10);
    expect(old.items[0].progress).toBeNull();
    expect(old.groups[0].progress).toBeNull();
  });
  it("single base-price save rejects enabled future activity above proposed original before writes", async () => {
    await savePromotion(10, { ...promotion, type: "DIRECT_PRICE", value: "90.00", startsAt: "2026-11-17T22:00:00+08:00", endsAt: "2026-11-17T23:00:00+08:00" });
    const sku = (await listProducts(undefined, true)).items[0].skus[0];
    await expect(saveProduct(10, { id: 1, expectedRevision: 1, name: "測試商品1", description: "隔離測試", imageUrls: [image],
      warehouseId: 1, isActive: true, sortOrder: 0, skus: [{ id: 1, expectedRevision: 1, skuCode: sku.skuCode, color: "", size: "", style: "", imageUrl: null,
        warehousePrice: "80.00", directPrice: "200.50", saleMode: "IN_STOCK", stockOnHand: 50, preorderLimit: null, leadTimeDays: null, batchKey: "", isActive: true }] })).rejects.toThrow("PROMOTION_PRICE_INVALID");
    expect(client.rows(schema.mallSkus)[0].warehousePrice).toBe("100.25");
    expect(client.rows(schema.mallProducts)[0].revision).toBe(1);
  });
  it("omission preserves, explicit null clears, valid input canonicalizes", async () => {
    raw(schema.mallProducts, "youtubeUrl", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    const product = (await listProducts(undefined, true)).items[0];
    const form: MallAdminInputs["saveProduct"] = { id: 1, expectedRevision: 1, name: product.name, description: product.description, imageUrls: product.imageUrls,
      warehouseId: 1, isActive: true, sortOrder: 0, skus: product.skus.map(s => ({ id: s.id, expectedRevision: s.revision, skuCode: s.skuCode, color: s.color, size: s.size, style: s.style,
        imageUrl: s.imageUrl, warehousePrice: s.warehousePrice, directPrice: s.directPrice, saleMode: s.saleMode, stockOnHand: s.stockOnHand, preorderLimit: s.preorderLimit, leadTimeDays: s.leadTimeDays, batchKey: s.batchKey, isActive: s.isActive })) };
    const one = await saveProduct(10, form);
    expect(one.youtubeUrl).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    const two = await saveProduct(10, { ...form, expectedRevision: 2, skus: form.skus.map(s => ({ ...s, expectedRevision: 2 })), youtubeUrl: null });
    expect(two.youtubeUrl).toBeNull();
    const three = await saveProduct(10, { ...form, expectedRevision: 3, skus: form.skus.map(s => ({ ...s, expectedRevision: 3 })), youtubeUrl: "https://youtu.be/dQw4w9WgXcQ" });
    expect(three.youtubeUrl).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  });
});
