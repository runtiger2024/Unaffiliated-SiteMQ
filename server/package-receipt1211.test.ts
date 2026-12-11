import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import { initTRPC, TRPCError } from "@trpc/server";
import { z } from "zod";
import ts from "typescript";
import { packages } from "../drizzle/schema";
import { rbnPackageRouterImports } from "./RBN-testImports";

const forbidden = vi.hoisted(() => vi.fn(() => { throw Error("RECEIPT1211_POOL_OR_PROVIDER_FORBIDDEN"); }));
vi.mock("pg", () => ({ Pool: forbidden, default: { Pool: forbidden } }));
vi.mock("./_core/env", () => ({ ENV: {} }));
import { packageListTestHelpers, listPackagesByUser, type PackagesByUserListOptions } from "./db";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
type Call = { sql: string; params: unknown[] };
/** Real Drizzle PG SELECT is executed by SQLite, not a JS predicate/sort.
 * Only numbered placeholders and ILIKE are adapted. Dates and the unchanged
 * PostgreSQL shipping/pricing predicate are covered by the owned-PG suite. */
class OfflineClient {
  sqlite = new DatabaseSync(":memory:");
  calls: Call[] = [];
  constructor() {
    this.sqlite.exec(`CREATE TABLE packages (${getTableConfig(packages).columns.map(c => `"${c.name}" ${c.name === "id" ? "INTEGER PRIMARY KEY" : /^(serial|integer|real)/.test(c.getSQLType()) ? "NUMERIC" : "TEXT"}`).join(",")})`);
  }
  seed(id: number, patch: Record<string, unknown> = {}) {
    const row = { id, userId: 11, trackingNumber: `SYNTHETIC-RECEIPT1211-${id}`, productName: "Synthetic receipt", quantity: 1, status: "PENDING", shipmentId: null, claimReviewStatus: null, createdAt: "2026-12-11 02:00:00", updatedAt: "2026-12-11 02:00:00", ...patch };
    const keys = Object.keys(row);
    this.sqlite.prepare(`INSERT INTO packages (${keys.map(k => `"${k}"`).join(",")}) VALUES (${keys.map(() => "?").join(",")})`).run(...Object.values(row) as Array<string | number | null>);
  }
  async query(config: { text: string; rowMode?: string } | string, params: unknown[] = []) {
    const text = typeof config === "string" ? config : config.text;
    if (!/^select\b/i.test(text.trim())) throw Error("RECEIPT1211_SQL_MUTATION_FORBIDDEN");
    if (/::|AT TIME ZONE|\bCASE\b/i.test(text)) throw Error("RECEIPT1211_USE_REAL_PG_FOR_THIS_SQL");
    this.calls.push({ sql: text, params });
    const statement = this.sqlite.prepare(text.replace(/\bilike\b/gi, "like").replace(/\$(\d+)/g, "?$1"));
    const bindings = Object.fromEntries(params.map((p, i) => [String(i + 1), p]));
    const rows = statement.all(bindings as Record<string, string | number | null>);
    const columns = statement.columns().map(c => c.name);
    return { rows: typeof config !== "string" && config.rowMode === "array" ? rows.map(r => columns.map(c => r[c])) : rows, rowCount: rows.length };
  }
  close() { this.sqlite.close(); }
}
const clients: OfflineClient[] = [];
afterEach(() => { clients.splice(0).forEach(c => c.close()); expect(forbidden).not.toHaveBeenCalled(); });
function fixture() { const client = new OfflineClient(); clients.push(client); return { client, query: (opts?: PackagesByUserListOptions, owner = 11) => packageListTestHelpers.query(drizzle(client as never), owner, opts) }; }

const accepted = [
  { status: "RECEIVED", claimReviewStatus: null },
  { status: "RECEIVED", claimReviewStatus: "approved" },
  { status: "ARRIVED", claimReviewStatus: "approved" },
];
const blocked = [
  ...["pending_info", "pending_review", "unknown", "rejected", ""].flatMap(claimReviewStatus => ["RECEIVED", "ARRIVED"].map(status => ({ status, claimReviewStatus }))),
  { status: "ARRIVED", claimReviewStatus: null },
  ...["PENDING", "PENDING_INFO", "PENDING_REVIEW", "UNCLAIMED", "RETURNED", "IN_SHIPMENT", "SHIPPED", "DELIVERED", "CANCELLED", "LOST", "UNKNOWN"].map(status => ({ status, claimReviewStatus: "approved" })),
];
describe("receipt1211 actual Drizzle SQL / offline SQLite", () => {
  it("pending_receipt is PENDING + unlinked + original owner, including source-linked prealerts", async () => {
    const f = fixture();
    f.client.seed(1); f.client.seed(2, { sourceOrderId: 71 }); f.client.seed(3, { sourceOrderItemId: 72 });
    f.client.seed(4, { shipmentId: 684 }); f.client.seed(5, { userId: 22 }); f.client.seed(6, { userId: 0 });
    ["PENDING_INFO", "PENDING_REVIEW", "RECEIVED", "ARRIVED", "SHIPPED"].forEach((status, i) => f.client.seed(10 + i, { status }));
    expect((await f.query({ quickFilter: "pending_receipt" })).data.map(r => r.id)).toEqual([3, 2, 1]);
  });
  it.each(accepted)("received accepts $status / $claimReviewStatus without pricing", async patch => {
    const f = fixture(); f.client.seed(1, { ...patch, billingCategory: null, totalCalculatedFee: null });
    expect(await f.query({ quickFilter: "received" })).toMatchObject({ total: 1, hasMore: false });
  });
  it.each(blocked)("received excludes $status / $claimReviewStatus even if previously priced", async patch => {
    const f = fixture(); f.client.seed(1, { ...patch, billingCategory: "general", totalCalculatedFee: 123 });
    expect(await f.query({ quickFilter: "received" })).toMatchObject({ data: [], total: 0 });
  });
  it.each(["pending_receipt", "received"] as const)("%s filters before pagination and keeps matching total, owner and linked guards", async quickFilter => {
    const f = fixture(), status = quickFilter === "received" ? "RECEIVED" : "PENDING";
    for (let id = 1; id <= 31; id++) f.client.seed(id, { status });
    for (let id = 100; id < 140; id++) f.client.seed(id, { status: "SHIPPED" });
    f.client.seed(200, { status, shipmentId: 684 }); f.client.seed(201, { status, userId: 22 });
    const result = await f.query({ quickFilter, page: 2, limit: 20, noShipment: false });
    expect(result.data.map(r => r.id)).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(result).toMatchObject({ total: 31, page: 2, limit: 20, hasMore: false });
    const [list, count] = f.client.calls;
    expect(list.sql).toContain('order by "packages"."createdAt" desc, "packages"."id" desc');
    expect(list.sql.split(" where ")[1].split(" order by ")[0]).toBe(count.sql.split(" where ")[1]);
    expect(list.params.slice(0, -2)).toEqual(count.params); expect(list.params.slice(-2)).toEqual([20, 20]);
    expect(count.sql).not.toMatch(/limit|offset/i); expect(count.params[0]).toBe(11);
    expect(await f.query({ quickFilter, page: 3, limit: 20 })).toMatchObject({ data: [], total: 31, hasMore: false });
  });
  it.each(["trackingNumber", "productName", "modelNumber", "spec"])("both filters retain case-insensitive literal search in %s", async field => {
    const f = fixture();
    ["PENDING", "RECEIVED"].forEach((status, i) => {
      f.client.seed(i * 10 + 1, { status, [field]: "SYN-Needle%_\\END" });
      f.client.seed(i * 10 + 2, { status, [field]: "syn-needlexxxEND" });
    });
    for (const quickFilter of ["pending_receipt", "received"] as const) expect((await f.query({ quickFilter, search: "  nEeDlE%_\\  " })).total).toBe(1);
  });
  it("source-linked receipt remains visible and status intersects without widening legacy ARRIVED", async () => {
    const f = fixture();
    f.client.seed(1, { status: "RECEIVED", sourceOrderId: 71, sourceOrderItemId: 72 });
    f.client.seed(2, { status: "ARRIVED", claimReviewStatus: "approved" });
    f.client.seed(3, { status: "ARRIVED", claimReviewStatus: null });
    expect((await f.query({ quickFilter: "received", status: "RECEIVED" })).data.map(r => r.id)).toEqual([2, 1]);
    expect((await f.query({ quickFilter: "received", status: "PENDING" })).total).toBe(0);
  });
  it("omitted filter and pending_info retain owner/source/status semantics", async () => {
    const f = fixture(); f.client.seed(1, { status: "PENDING_INFO" }); f.client.seed(2, { status: "PENDING_INFO", sourceOrderId: 71 });
    f.client.seed(3, { status: "SHIPPED", shipmentId: 684 }); f.client.seed(4, { userId: 22 });
    expect((await f.query()).data.map(r => r.id)).toEqual([3, 2, 1]);
    expect((await f.query({ quickFilter: "pending_info" })).data.map(r => r.id)).toEqual([1]);
  });
  it("total counts package rows, never declared quantity or box snapshots", async () => {
    const f = fixture(); f.client.seed(1, { status: "RECEIVED", quantity: 4, arrivedBoxesJson: JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ boxNumber: i + 1 }))) });
    const result = await f.query({ quickFilter: "received" });
    expect(result.total).toBe(1); expect(result.data[0].quantity).toBe(4); expect(result.data[0].arrivedBoxesJson).toHaveLength(20);
  });
  it("getDb refuses to connect and both new predicates are parameterized without shipping pricing", async () => {
    await expect(listPackagesByUser(11)).rejects.toThrow("TEST_DATABASE_CONNECTION_FORBIDDEN");
    for (const quickFilter of ["pending_receipt", "received"] as const) {
      const q = new PgDialect().sqlToQuery(packageListTestHelpers.where(11, { quickFilter })!);
      expect(q.params[0]).toBe(11); expect(q.sql).toContain('"packages"."shipmentId" is null');
      expect(q.sql).not.toMatch(/billingCategory|arrivedBoxesJson|totalCalculatedFee/);
    }
  });
});

function routerFixture(user: { id: number } | null = { id: 11 }) {
  const t = initTRPC.context<{ user: typeof user }>().create();
  const protectedProcedure = t.procedure.use(({ ctx, next }) => { if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED" }); return next({ ctx }); });
  const list = vi.fn(async (_id: number, _opts: unknown) => ({ data: [], total: 0, page: 1, limit: 20, hasMore: false }));
  const module = { exports: {} as any };
  const code = ts.transpileModule(readFileSync(new URL("./routers/packages.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const imports: Record<string, unknown> = { ...rbnPackageRouterImports(forbidden), zod: { z }, "@trpc/server": { TRPCError }, "../_core/trpc": { protectedProcedure, router: t.router }, "../db": { listPackagesByUser: list }, nanoid: { nanoid: forbidden }, "../linePush": {}, "../services/warehouses": {}, "../../shared/warehouse": { warehouseIdSchema: z.number() }, "../services/packageSourceSafety": {} };
  runInNewContext(code, { module, exports: module.exports, require: (id: string) => { if (!Object.hasOwn(imports, id)) throw Error(`RECEIPT1211_UNMOCKED_IMPORT:${id}`); return imports[id]; } });
  return { caller: module.exports.packagesRouter.createCaller({ user }), list };
}
describe("receipt1211 actual packages router list enum", () => {
  it.each(["pending_receipt", "received", "pending_info", "ready_to_ship"])("forwards %s and original search/date/pagination, ignoring supplied owner", async quickFilter => {
    const f = routerFixture();
    await f.caller.list({ quickFilter, userId: 22, search: "  needle  ", dateFrom: "2026-12-01", dateTo: "2026-12-11", page: 2, limit: 10, noShipment: false });
    expect(f.list).toHaveBeenCalledWith(11, { quickFilter, search: "needle", dateFrom: "2026-12-01", dateTo: "2026-12-11", page: 2, limit: 10, noShipment: false });
  });
  it("preserves old defaults", async () => { const f = routerFixture(); await f.caller.list({}); expect(f.list).toHaveBeenCalledWith(11, { page: 1, limit: 20 }); });
  it.each([{ quickFilter: "all" }, { quickFilter: "pendingReceipt" }, { quickFilter: ["received"] }, { dateFrom: "2026-12-12", dateTo: "2026-12-11" }, { dateFrom: "2026-02-30" }, { page: 0 }, { limit: 101 }])("rejects invalid input %j before DB", async input => {
    const f = routerFixture(); await expect(f.caller.list(input)).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect(f.list).not.toHaveBeenCalled();
  });
  it.each(["pending_receipt", "received"])("anonymous cannot list %s", async quickFilter => {
    const f = routerFixture(null); await expect(f.caller.list({ quickFilter })).rejects.toMatchObject({ code: "UNAUTHORIZED" }); expect(f.list).not.toHaveBeenCalled();
  });
});
