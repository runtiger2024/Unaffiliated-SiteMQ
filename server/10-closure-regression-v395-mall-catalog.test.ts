import { createRequire } from "node:module";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { centsToTwd, mallInputs, mallAdminInputs, twdToCents } from "../shared/mall";
import { mallRouter } from "./routers/mall";
import { listProducts, publicProduct } from "./services/mallQueries";
import type { TrpcContext } from "./_core/context";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
const seams = vi.hoisted(() => ({
  getDb: vi.fn<() => Promise<unknown>>(() => { throw new Error("CATALOG_DB_MOCK_NOT_CONFIGURED"); }),
  withTransaction: vi.fn<() => never>(() => { throw new Error("OFFLINE_MUTATION_FORBIDDEN"); }),
  mutation: () => { throw new Error("OFFLINE_MUTATION_FORBIDDEN"); },
}));
vi.mock("./db.ts", () => seams);
// Catalog queries must never load a production provider or invoke a mutation.
vi.mock("./services/mallCommerce", () => ({ addCart: seams.mutation, updateCart: seams.mutation, removeCart: seams.mutation, checkout: seams.mutation }));
vi.mock("./services/mallPayments", () => ({ submitPaymentProof: seams.mutation, acceptExtraCharge: seams.mutation }));
vi.mock("./services/mallReturns", () => ({ cancel: seams.mutation }));

type QueryCall = { sql: string; params: unknown[] };
/** Real Drizzle PG SQL is executed, not interpreted using a hand-built filter or
 * JS sort. SQLite only adapts PG placeholders/ILIKE and stores exact cents as
 * integers: every numeric(14,2) value has the same order as its scaled integer.
 * This is deliberately NOT claimed to be a live PostgreSQL integration test. */
class OfflineSqlClient {
  sqlite = new DatabaseSync(":memory:");
  calls: QueryCall[] = [];
  constructor() {
    this.sqlite.exec(`
      CREATE TABLE system_settings (id INTEGER PRIMARY KEY, settingKey TEXT, value TEXT);
      CREATE TABLE warehouses (
        id INTEGER PRIMARY KEY, code TEXT, name TEXT, recipient TEXT, phone TEXT,
        postalCode TEXT, address TEXT, isActive INTEGER, isDefault INTEGER,
        revision INTEGER, createdAt TEXT, updatedAt TEXT
      );
      CREATE TABLE mall_products (
        id INTEGER PRIMARY KEY, name TEXT, description TEXT, youtubeUrl TEXT, imageUrls TEXT,
        warehouseId INTEGER, isActive INTEGER, sortOrder INTEGER, revision INTEGER,
        createdAt TEXT, updatedAt TEXT
      );
      CREATE TABLE mall_skus (
        id INTEGER PRIMARY KEY, productId INTEGER, skuCode TEXT, combinationKey TEXT,
        color TEXT, size TEXT, style TEXT, imageUrl TEXT, swatchHex TEXT, appearanceSummary TEXT,
        warehousePrice INTEGER, directPrice INTEGER, saleMode TEXT,
        stockOnHand INTEGER, stockReserved INTEGER, preorderLimit INTEGER,
        preorderReserved INTEGER, leadTimeDays INTEGER, batchKey TEXT,
        isActive INTEGER, revision INTEGER, createdAt TEXT, updatedAt TEXT
      );
      CREATE TABLE mall_promotions (id INTEGER PRIMARY KEY, skuId INTEGER, deliveryMode TEXT, type TEXT, value TEXT, startsAt TEXT, endsAt TEXT, isEnabled INTEGER, revision INTEGER, createdBy INTEGER, updatedBy INTEGER, reason TEXT, createdAt TEXT, updatedAt TEXT);
      CREATE TABLE mall_settings (
        id INTEGER PRIMARY KEY, enabled INTEGER, paymentWindowHours INTEGER,
        notices TEXT, revision INTEGER, updatedAt TEXT, updatedBy INTEGER
      );
    `);
  }
  async query(config: { text: string; rowMode?: string } | string, params: unknown[] = []) {
    const text = typeof config === "string" ? config : config.text;
    if (!/^select\b/i.test(text.trim())) throw new Error("OFFLINE_MUTATION_FORBIDDEN");
    this.calls.push({ sql: text, params });
    let adapted = text.replace(/\bilike\b/gi, "like").replace(/::timestamptz/g, "");
    // No promotions are seeded by this legacy catalog suite. Retain actual generated
    // correlated SQL and exact integer cents; reject unknown CASEs rather than SQLite REAL.
    if (this.sqlite.prepare("SELECT id FROM mall_promotions LIMIT 1").get()) throw new Error("UNMOCKED_CATALOG_PROMOTION_FIXTURE");
    if (/float|double|real/i.test(text)) throw new Error("INEXACT_CATALOG_SQL_FORBIDDEN");
    adapted = adapted.replace(/case\s+when "mall_promotions"\."type" = 'DIRECT_PRICE' then "mall_promotions"\."value"\s+when "mall_promotions"\."type" = 'AMOUNT_OFF' then ("mall_skus"\."(?:warehousePrice|directPrice)") - "mall_promotions"\."value"\s+when "mall_promotions"\."type" = 'PERCENT_OFF' then round\(\1 \* \(100 - "mall_promotions"\."value"\) \/ 100, 2\)\s+end/g, '$1');
    if (/\bcase\b|\bround\b|::/i.test(adapted)) throw new Error("UNMOCKED_CATALOG_PRICE_SQL");
    adapted = adapted.replace(/\$(\d+)/g, "?$1");
    const statement = this.sqlite.prepare(adapted);
    const bindings = Object.fromEntries(params.map((p, i) => [String(i + 1), typeof p === "boolean" ? Number(p) : p]));
    const rows = statement.all(bindings as Record<string, string | number | null>);
    const columns = statement.columns().map(c => c.name);
    const booleans = new Set(["isActive", "isDefault", "enabled"]);
    const mapped = rows.map(row => Object.fromEntries(columns.map(name => [name,
      booleans.has(name) ? !!row[name]
        : ["warehousePrice", "directPrice"].includes(name) ? centsToTwd(Number(row[name]))
        : row[name]
    ])));
    return { rows: typeof config !== "string" && config.rowMode === "array"
      ? mapped.map(row => columns.map(name => row[name])) : mapped, rowCount: rows.length };
  }
  seed(table: string, value: Record<string, unknown>) {
    const keys = Object.keys(value);
    this.sqlite.prepare(`INSERT INTO ${table} (${keys.map(k => `"${k}"`).join(",")}) VALUES (${keys.map(() => "?").join(",")})`)
      .run(...keys.map(k => {
        const v = value[k];
        if (["warehousePrice", "directPrice"].includes(k)) return twdToCents(v as string);
        if (typeof v === "boolean") return Number(v);
        return v as string | number | null;
      }));
  }
  close() { this.sqlite.close(); }
}
const date = "2026-01-01T00:00:00.000Z";
const common = { revision: 1, createdAt: date, updatedAt: date };
let client: OfflineSqlClient;
const caller = () => mallRouter.createCaller({ user: null, req: {}, res: {} } as unknown as TrpcContext);
function product(id: number, extra: Record<string, unknown> = {}) {
  client.seed("mall_products", {
    id, name: `Catalog ${id}`, description: "Synthetic offline fixture", imageUrls: "[]",
    warehouseId: 1, isActive: true, sortOrder: 0, ...common, ...extra,
  });
}
function sku(id: number, productId: number, warehousePrice: string, extra: Record<string, unknown> = {}) {
  client.seed("mall_skus", {
    id, productId, skuCode: `OFFLINE_${id}`, combinationKey: `offline_${id}`,
    color: "", size: "", style: "", imageUrl: null, warehousePrice, directPrice: "888.00",
    saleMode: "IN_STOCK", stockOnHand: 0, stockReserved: 0, preorderLimit: null,
    preorderReserved: 0, leadTimeDays: null, batchKey: "", isActive: true, ...common, ...extra,
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  client = new OfflineSqlClient();
  seams.getDb.mockResolvedValue(drizzle(client as never));
  seams.withTransaction.mockImplementation(() => { throw new Error("OFFLINE_MUTATION_FORBIDDEN"); });
  client.seed("mall_settings", { id: 1, enabled: true, paymentWindowHours: null, notices: "[]", revision: 1, updatedAt: date, updatedBy: null });
  for (const id of [1, 2]) client.seed("warehouses", {
    id, code: `OFFLINE_${id}`, name: "Offline warehouse", recipient: "Synthetic", phone: "NOT_PHONE",
    postalCode: "", address: "Synthetic", isActive: id === 1, isDefault: id === 1, ...common,
  });
  // Recommended order intentionally differs from numeric price and newest.
  product(1, { sortOrder: 0 }); sku(1, 1, "100.00");
  product(2, { sortOrder: -5 }); sku(2, 2, "9.99");
  product(3, { sortOrder: -5 }); sku(3, 3, "10.00");
  sku(4, 3, "1.01", { saleMode: "PREORDER", preorderLimit: 0, leadTimeDays: 30 });
  sku(5, 3, "0.01", { isActive: false });
  product(4); sku(6, 4, "9.99"); // tied numeric price, stable id DESC
  product(5); // no SKU -> null price, last in either price direction
  product(6); sku(7, 6, "0.02", { isActive: false, saleMode: "PREORDER", preorderLimit: 1, leadTimeDays: 1 });
  product(7, { warehouseId: 2 }); sku(8, 7, "0.01", { saleMode: "PREORDER", preorderLimit: 1, leadTimeDays: 1 });
  product(8, { isActive: false }); sku(9, 8, "0.01", { saleMode: "PREORDER", preorderLimit: 1, leadTimeDays: 1 });
  product(9); sku(10, 9, "999999999999.99");
});
afterEach(() => client.close());
const ids = (result: { items: { id: number }[] }) => result.items.map(p => p.id);
async function allPages(sort: "RECOMMENDED" | "NEWEST" | "WAREHOUSE_PRICE_ASC" | "WAREHOUSE_PRICE_DESC", saleMode?: "IN_STOCK" | "PREORDER") {
  const result: number[] = [];
  for (let page = 1; ; page++) {
    const response = await caller().listProducts({ page, limit: 2, sort, saleMode });
    result.push(...ids(response));
    expect(response.total).toBe(saleMode === "IN_STOCK" ? 5 : saleMode === "PREORDER" ? 1 : 7);
    if (!response.hasMore) break;
  }
  expect(new Set(result).size).toBe(result.length);
  return result;
}

describe("V395 catalog real generated SQL, offline execution", () => {
  it("omitted input and omitted sort preserve RECOMMENDED, including Admin defaults", async () => {
    expect(ids(await caller().listProducts())).toEqual([3, 2, 9, 6, 5, 4, 1]);
    expect(ids(await caller().listProducts({ page: 2, limit: 2 }))).toEqual([9, 6]);
    expect(await allPages("RECOMMENDED")).toEqual([3, 2, 9, 6, 5, 4, 1]);
    expect(ids(await listProducts(undefined, true))).toEqual([3, 2, 9, 8, 7, 6, 5, 4, 1]);
    expect(ids(await listProducts({ isActive: false }, true))).toEqual([8]);
    expect(mallAdminInputs.products.parse({ search: "Catalog", page: 1, limit: 2 })).toEqual({ search: "Catalog", page: 1, limit: 2 });
  });
  it("public client flags/prices cannot reveal inactive products or warehouses; Admin sort stays unchanged", async () => {
    const publicResponse = await caller().listProducts({
      sort: "WAREHOUSE_PRICE_ASC", isActive: false, enabled: true, warehousePrice: "0.01",
    } as never);
    expect(ids(publicResponse)).toEqual([3, 4, 2, 1, 9, 6, 5]);
    expect(ids(publicResponse)).not.toContain(7);
    expect(ids(publicResponse)).not.toContain(8);
    const adminInput = mallAdminInputs.products.parse({ sort: "NEWEST", saleMode: "PREORDER" });
    expect(adminInput).toEqual({ page: 1, limit: 20 });
    expect(ids(await listProducts(adminInput, true))).toEqual([3, 2, 9, 8, 7, 6, 5, 4, 1]);
  });
  it("NEWEST is stable ID DESC across pages, independent of sortOrder", async () => {
    expect(await allPages("NEWEST")).toEqual([9, 6, 5, 4, 3, 2, 1]);
  });
  it("ASC sorts exact active SKU MIN globally before pagination, ties by ID DESC and null last", async () => {
    expect(await allPages("WAREHOUSE_PRICE_ASC")).toEqual([3, 4, 2, 1, 9, 6, 5]);
    const page = await caller().listProducts({ sort: "WAREHOUSE_PRICE_ASC", limit: 2 });
    expect(page.items[0].fromWarehousePrice).toBe("1.01");
    expect(page.items[0].skus.map(s => s.id)).toEqual([3, 4]);
    expect(page.items[0].skus.every(s => s.availableQuantity === 0)).toBe(true);
    for (const p of page.items) {
      expect(p).not.toHaveProperty("revision");
      expect(p.skus[0]).not.toHaveProperty("stockReserved");
      expect(p.warehouse).not.toHaveProperty("revision");
    }
  });
  it("DESC still places absent/inactive-only SKU prices last, without a fabricated zero", async () => {
    expect(await allPages("WAREHOUSE_PRICE_DESC")).toEqual([9, 1, 4, 2, 3, 6, 5]);
    const last = await caller().listProducts({ sort: "WAREHOUSE_PRICE_DESC", page: 3, limit: 2 });
    expect(last.items.find(p => p.id === 6)?.fromWarehousePrice).toBeNull();
    expect(publicProduct((await listProducts({ search: "Catalog 5" })).items[0]).fromWarehousePrice).toBeNull();
  });
  it("saleMode requires an active matching SKU and matches total before every page", async () => {
    expect(await allPages("WAREHOUSE_PRICE_ASC", "IN_STOCK")).toEqual([3, 4, 2, 1, 9]);
    expect(await allPages("WAREHOUSE_PRICE_DESC", "PREORDER")).toEqual([3]);
    const mixed = await caller().listProducts({ saleMode: "IN_STOCK", sort: "WAREHOUSE_PRICE_ASC" });
    // Product 3 matches IN_STOCK but retains the lower active PREORDER starting price.
    expect(mixed.items[0].fromWarehousePrice).toBe("1.01");
    expect(mixed.items[0].skus.map(s => s.saleMode)).toEqual(["IN_STOCK", "PREORDER"]);
    const absent = await caller().listProducts({ search: "Catalog 6", saleMode: "PREORDER", limit: 1 });
    expect(absent).toMatchObject({ items: [], total: 0, hasMore: false });
  });
  it("search composes with saleMode and price ordering in SQL, with the same count predicate", async () => {
    const page = await caller().listProducts({ search: "cAtAlOg", saleMode: "IN_STOCK", sort: "WAREHOUSE_PRICE_ASC", page: 2, limit: 2 });
    expect(ids(page)).toEqual([2, 1]);
    expect(page).toMatchObject({ total: 5, page: 2, limit: 2, hasMore: true });
    const data = client.calls.find(c => c.sql.includes('from "mall_products"') && c.sql.includes(" order by "))!;
    const total = client.calls.find(c => c.sql.startsWith("select count(*)"))!;
    expect(data.sql).toMatch(/exists \(select.*"mall_skus"/);
    expect(data.sql).toContain("min(coalesce((select case");
    expect(data.sql).toContain('"mall_promotions"."deliveryMode"');
    expect(data.sql).toContain('"mall_skus"."warehousePrice"');
    expect(data.sql).toContain('"mall_skus"."isActive" = true');
    expect(data.sql).toContain("asc nulls last");
    expect(data.sql).not.toMatch(/float|double|real/i);
    expect(data.sql).toContain('), "mall_skus"."warehousePrice"))');
    expect(data.sql).not.toMatch(/coalesce\([\s\S]*,\s*0\)/i);
    const dataFilter = data.sql.slice(data.sql.indexOf(" where "), data.sql.indexOf(" order by "));
    expect(total.sql.slice(total.sql.indexOf(" where "))).toBe(dataFilter);
    expect(data.sql.indexOf(" order by ")).toBeLessThan(data.sql.indexOf(" limit "));
    expect(data.sql.indexOf(" limit ")).toBeLessThan(data.sql.indexOf(" offset "));
    expect(data.params.slice(0, total.params.length)).toEqual(total.params);
    expect(data.params).toContain("%cAtAlOg%");
    expect(data.params).toContain("IN_STOCK");
  });
  it.each(["IN_STOCK", "PREORDER"] as const)("saleMode %s cannot bypass disabled mall settings", async saleMode => {
    client.sqlite.exec("UPDATE mall_settings SET enabled=0");
    await expect(caller().listProducts({ saleMode, sort: "WAREHOUSE_PRICE_ASC", enabled: true } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(client.calls.every(c => !c.sql.includes('from "mall_products"'))).toBe(true);
    expect(ids(await listProducts(undefined, true))).toHaveLength(9);
  });
  it.each([
    { saleMode: "ALL" }, { saleMode: "in_stock" }, { saleMode: null }, { saleMode: 1 },
    { sort: "PRICE_ASC" }, { sort: "newest" }, { sort: null }, { sort: [] },
  ])("rejects illegal enums before any database access: %j", async input => {
    expect(mallInputs.listProducts.safeParse(input).success).toBe(false);
    await expect(caller().listProducts(input as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(seams.getDb).not.toHaveBeenCalled();
  });
  it("DTO remains equal to exact minimum over all active SKU prices", async () => {
    const response = await caller().listProducts({ sort: "NEWEST" });
    for (const p of response.items) {
      const prices = p.skus.filter(s => s.isActive).map(s => twdToCents(s.warehousePrice));
      expect(p.fromWarehousePrice).toBe(prices.length ? centsToTwd(Math.min(...prices)) : null);
    }
    expect(seams.withTransaction).not.toHaveBeenCalled();
    expect(client.calls.every(c => /^select\b/i.test(c.sql))).toBe(true);
  });
});
