import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { eq, ilike, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../drizzle/schema";
import { mallRouter } from "./routers/mall";
import type { TrpcContext } from "./_core/context";
import type { MallInputs, CatalogSort, SaleMode } from "../shared/mall";

const seams = vi.hoisted(() => ({ getDb: vi.fn(), withTransaction: vi.fn() }));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => seams);
vi.mock("./services/mallCommerce", () => ({ addCart: vi.fn(), updateCart: vi.fn(), removeCart: vi.fn(), checkout: vi.fn() }));
vi.mock("./services/mallPayments", () => ({ submitPaymentProof: vi.fn(), acceptExtraCharge: vi.fn() }));
vi.mock("./services/mallReturns", () => ({ cancel: vi.fn() }));

function authorized(value: string | undefined): string {
  if (!value) throw new Error("Dedicated local QA URL required; no fallback");
  const u = new URL(value);
  if (!["postgres:", "postgresql:"].includes(u.protocol) || u.hostname !== "127.0.0.1" || u.port !== "5432" || u.pathname !== "/v394_qa" || u.search || u.hash)
    throw new Error("Refused non-isolated PostgreSQL connection");
  return value;
}
describe("V395 catalog PostgreSQL connection safety", () => {
  it.each([
    undefined, "", "malformed", "postgres://localhost:5432/v394_qa",
    "postgres://127.0.0.1:5433/v394_qa", "postgres://127.0.0.1:5432/other",
    "postgres://192.0.2.1:5432/v394_qa", "postgres://127.0.0.1:5432/v394_qa?host=192.0.2.1",
  ])("refuses candidate %# before pool creation", value => expect(() => authorized(value)).toThrow());
});
// Root testIsolation also validates this flag/URL. Run only with the dedicated
// V394_TEST_DATABASE_URL obtained from /tmp/v394-isolated-db.env, never defaults.
describe.skipIf(process.env.V394_MALL_POSTGRES_QA !== "1")("V395 actual PostgreSQL catalog", () => {
  it("numeric price + sale-mode sorting is global before LIMIT and all fixtures roll back", async () => {
    const pool = new Pool({
      connectionString: authorized(process.env.V394_TEST_DATABASE_URL), ssl: false,
      max: 1, connectionTimeoutMillis: 5000, idleTimeoutMillis: 5000,
      options: "-c statement_timeout=15000 -c lock_timeout=15000",
    });
    const db = drizzle(pool, { schema });
    const { mallProducts: products, mallSkus: skus, warehouses, mallSettings } = schema;
    const ns = `V395_CATALOG_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
    const rollback = new Error("V395_CATALOG_FIXTURE_ROLLBACK");
    let checkpoints = 0;
    try {
      await expect(db.transaction(async tx => {
        // Acquire the shared global lock before every read/write/fixture.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('v394:test-global'))`);
        const location = await tx.execute(sql`select current_database() as db, host(inet_server_addr()) as host, inet_server_port() as port`);
        expect(location.rows).toEqual([{ db: "v394_qa", host: "127.0.0.1", port: 5432 }]);
        seams.getDb.mockResolvedValue(tx);
        seams.withTransaction.mockImplementation(() => { throw new Error("CATALOG_MUTATION_FORBIDDEN"); });
        await tx.insert(mallSettings).values({ id: 1, enabled: true, paymentWindowHours: null, notices: [] })
          .onConflictDoUpdate({ target: mallSettings.id, set: { enabled: true } });
        const ws = await tx.insert(warehouses).values([true, false].map((isActive, i) => ({
          code: `${ns}_W${i}`, name: ns, recipient: "Synthetic QA", phone: "NOT_PHONE",
          address: "Synthetic QA; not a delivery address", isActive, isDefault: false,
        }))).returning();
        const ps = await tx.insert(products).values([
          { name: `${ns}_A`, sortOrder: 0 }, { name: `${ns}_B`, sortOrder: -5 },
          { name: `${ns}_C`, sortOrder: -5 }, { name: `${ns}_D`, sortOrder: 0 },
          { name: `${ns}_E`, sortOrder: 0 }, { name: `${ns}_F`, sortOrder: 0 },
          { name: `${ns}_BIG`, sortOrder: 0 },
          { name: `${ns}_HIDDEN_W`, sortOrder: 0, warehouseId: ws[1].id },
          { name: `${ns}_HIDDEN_P`, sortOrder: 0, isActive: false },
        ].map(p => ({ description: "Synthetic fixture", imageUrls: [], warehouseId: ws[0].id, isActive: true, ...p }))).returning();
        const variant = (i: number, price: string, suffix: string, extra: Record<string, unknown> = {}) => ({
          productId: ps[i].id, skuCode: `${ns}_${suffix}`, combinationKey: suffix,
          warehousePrice: price, directPrice: "888.00", saleMode: "IN_STOCK" as SaleMode,
          stockOnHand: 0, stockReserved: 0, preorderLimit: null, preorderReserved: 0,
          leadTimeDays: null, isActive: true, ...extra,
        });
        await tx.insert(skus).values([
          variant(0, "100.00", "A"), variant(1, "9.99", "B"), variant(2, "10.00", "C"),
          variant(2, "1.01", "C_PRE", { saleMode: "PREORDER", preorderLimit: 0, leadTimeDays: 30 }),
          variant(2, "0.01", "C_INACTIVE", { isActive: false }), variant(3, "9.99", "D"),
          variant(5, "0.02", "F", { isActive: false, saleMode: "PREORDER", preorderLimit: 1, leadTimeDays: 1 }),
          variant(6, "999999999999.99", "BIG"),
          variant(7, "0.01", "HIDDEN_W", { saleMode: "PREORDER", preorderLimit: 1, leadTimeDays: 1 }),
          variant(8, "0.01", "HIDDEN_P", { saleMode: "PREORDER", preorderLimit: 1, leadTimeDays: 1 }),
        ]);
        const caller = mallRouter.createCaller({ user: null, req: {}, res: {} } as unknown as TrpcContext);
        const collect = async (sort: CatalogSort, saleMode?: SaleMode) => {
          const result: number[] = [];
          for (let page = 1; ; page++) {
            const p = await caller.listProducts({ search: ns, sort, saleMode, page, limit: 2 });
            expect(p.total).toBe(saleMode === "IN_STOCK" ? 5 : saleMode === "PREORDER" ? 1 : 7);
            result.push(...p.items.map(p => p.id));
            if (!p.hasMore) break;
          }
          expect(new Set(result).size).toBe(result.length);
          return result;
        };
        const pid = (indices: number[]) => indices.map(i => ps[i].id);
        expect(await collect("RECOMMENDED")).toEqual(pid([2, 1, 6, 5, 4, 3, 0])); checkpoints++;
        expect(await collect("NEWEST")).toEqual(pid([6, 5, 4, 3, 2, 1, 0])); checkpoints++;
        expect(await collect("WAREHOUSE_PRICE_ASC")).toEqual(pid([2, 3, 1, 0, 6, 5, 4])); checkpoints++;
        expect(await collect("WAREHOUSE_PRICE_DESC")).toEqual(pid([6, 0, 3, 1, 2, 5, 4])); checkpoints++;
        expect(await collect("WAREHOUSE_PRICE_ASC", "IN_STOCK")).toEqual(pid([2, 3, 1, 0, 6])); checkpoints++;
        expect(await collect("WAREHOUSE_PRICE_DESC", "PREORDER")).toEqual(pid([2])); checkpoints++;
        const page = await caller.listProducts({ search: ns, saleMode: "IN_STOCK", sort: "WAREHOUSE_PRICE_ASC", limit: 2 });
        expect(page.items[0].fromWarehousePrice).toBe("1.01");
        expect(page.items[0].skus.map(s => s.saleMode)).toEqual(["IN_STOCK", "PREORDER"]);
        const missing = await caller.listProducts({ search: `${ns}_E`, sort: "WAREHOUSE_PRICE_DESC" });
        expect(missing.items[0].fromWarehousePrice).toBeNull(); checkpoints++;
        await tx.update(mallSettings).set({ enabled: false }).where(eq(mallSettings.id, 1));
        await expect(caller.listProducts({ search: ns, saleMode: "PREORDER", sort: "NEWEST", enabled: true } as MallInputs["listProducts"]))
          .rejects.toMatchObject({ code: "BAD_REQUEST" }); checkpoints++;
        throw rollback;
      })).rejects.toBe(rollback);
      expect(checkpoints).toBe(8);
      // Rollback is mandatory, including settings; no cleanup writes/truncate/drop.
      expect(await db.select({ id: products.id }).from(products).where(ilike(products.name, `${ns}%`))).toEqual([]);
      expect(await db.select({ id: warehouses.id }).from(warehouses).where(ilike(warehouses.code, `${ns}%`))).toEqual([]);
      console.log("V395_CATALOG_PG PASS 8 checkpoints, fixture transaction rolled back");
    } finally {
      seams.getDb.mockReset();
      await pool.end();
    }
  }, 45000);
});
