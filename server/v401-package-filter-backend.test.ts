import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { z } from "zod";
import { initTRPC } from "@trpc/server";
import { rbnPackageRouterImports } from "./RBN-testImports";
const fail = vi.hoisted(() => vi.fn(() => { throw new Error("V401_DATABASE_OR_NETWORK_FORBIDDEN"); }));
vi.mock("pg", () => ({ Pool: fail, default: { Pool: fail } }));
vi.mock("../server/_core/env", () => ({ ENV: {} }));
vi.mock("./_core/env", () => ({ ENV: {} }));
import { packageListTestHelpers, listPackagesByUser, type PackagesByUserListOptions } from "./db";
const dialect = new PgDialect();
type Row = { id: number; userId: number; status: string; shipmentId: number | null; sourceOrderId: number | null; sourceOrderItemId: number | null; createdAt: number };
const row = (id: number, data: Partial<Row> = {}): Row => ({ id, userId: 11, status: "PENDING_INFO", shipmentId: null, sourceOrderId: null, sourceOrderItemId: null, createdAt: id, ...data });
function matches(row: Row, condition: SQL) {
  const query = dialect.sqlToQuery(condition);
  return query.sql.replace(/^\(|\)$/g, "").split(/\s+and\s+/i).every(clause => {
    const equal = /^"packages"\."([^"]+)" = \$(\d+)$/.exec(clause);
    if (equal) return row[equal[1] as keyof Row] === query.params[Number(equal[2]) - 1];
    const nullish = /^"packages"\."([^"]+)" is null$/i.exec(clause);
    if (nullish) return row[nullish[1] as keyof Row] === null;
    const includes = /^"packages"\."([^"]+)" in \(([^)]+)\)$/i.exec(clause);
    if (includes) return includes[2].split(",").some(part => { const param = /^\s*\$(\d+)\s*$/.exec(part); if (!param) throw new Error("UNSUPPORTED_IN"); return row[includes[1] as keyof Row] === query.params[Number(param[1]) - 1]; });
    throw new Error(`UNSUPPORTED_SQL:${clause}`);
  });
}
function memory(rows: Row[]) {
  const evidence: Array<{ where?: SQL; limit?: number; offset?: number; count: boolean; calls: string[] }> = [];
  const db = { select(projection?: unknown) {
    const entry = { count: !!projection, calls: [] as string[], where: undefined as SQL | undefined, limit: undefined as number | undefined, offset: undefined as number | undefined }; evidence.push(entry);
    const q: any = {
      from: () => { entry.calls.push("from"); return q; },
      where: (condition: SQL) => { entry.calls.push("where"); entry.where = condition; return q; },
      orderBy: () => { entry.calls.push("orderBy"); return q; },
      limit: (n: number) => { entry.calls.push("limit"); entry.limit = n; return q; },
      offset: (n: number) => { entry.calls.push("offset"); entry.offset = n; return q; },
      then(resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) {
        try { const filtered = rows.filter(row => matches(row, entry.where!)).sort((a, b) => b.createdAt - a.createdAt); return Promise.resolve(entry.count ? [{ count: filtered.length }] : filtered.slice(entry.offset ?? 0, (entry.offset ?? 0) + (entry.limit ?? filtered.length))).then(resolve, reject); } catch (error) { return Promise.reject(error).then(resolve, reject); }
      },
    }; return q;
  } };
  return { db: db as unknown as Parameters<typeof packageListTestHelpers.query>[0], evidence };
}
async function query(rows: Row[], opts?: PackagesByUserListOptions, userId = 11) { const f = memory(rows); return { ...await packageListTestHelpers.query(f.db, userId, opts), evidence: f.evidence }; }
describe("V401 true server-side package quick filtering (no pool/URL/network)", () => {
  it("pending excludes foreign, unclaimed, bound and either partial mall source", async () => {
    const result = await query([row(1), row(2, { userId: 22 }), row(3, { userId: 0 }), row(4, { shipmentId: 9 }), row(5, { sourceOrderId: 8 }), row(6, { sourceOrderItemId: 8 }), row(7, { sourceOrderId: 8, sourceOrderItemId: 8 }), row(8, { status: "PENDING_REVIEW" })], { quickFilter: "pending_info" });
    expect(result.data.map(p => p.id)).toEqual([1]); expect(result.total).toBe(1);
  });
  it.each(["RECEIVED", "RETURNED"])("ready includes %s even mall-linked but never bound/foreign", async status => {
    const result = await query([row(1, { status, sourceOrderId: 8 }), row(2, { status, shipmentId: 9 }), row(3, { status, userId: 22 }), row(4, { status: "PENDING" })], { quickFilter: "ready_to_ship" });
    expect(result.data.map(p => p.id)).toEqual([1]); expect(result.total).toBe(1);
  });
  it("filters before limit/offset and counts matching rows beyond the first unfiltered page", async () => {
    const rows = [...Array.from({ length: 31 }, (_, i) => row(i + 1)), ...Array.from({ length: 40 }, (_, i) => row(i + 100, { status: "SHIPPED" }))];
    const result = await query(rows, { quickFilter: "pending_info", page: 2, limit: 20 });
    expect(result.data.map(p => p.id)).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]); expect(result.total).toBe(31);
    const [list, count] = result.evidence; expect(list.where).toBe(count.where); expect(list.calls).toEqual(["from", "where", "orderBy", "limit", "offset"]); expect(count.calls).toEqual(["from", "where"]);
    expect(list.limit).toBe(20); expect(list.offset).toBe(20); expect(count.limit).toBeUndefined();
  });
  it("ready pagination returns both statuses with a true matching total", async () => {
    const result = await query(Array.from({ length: 27 }, (_, i) => row(i + 1, { status: i % 2 ? "RETURNED" : "RECEIVED" })), { quickFilter: "ready_to_ship", page: 2, limit: 20 });
    expect(result.total).toBe(27); expect(result.data).toHaveLength(7);
  });
  it("omitted quickFilter preserves all legacy statuses and mall records, owner only", async () => {
    const result = await query([row(1), row(2, { sourceOrderId: 8 }), row(3, { status: "SHIPPED", shipmentId: 9 }), row(4, { userId: 22 })]);
    expect(result.data.map(p => p.id)).toEqual([3, 2, 1]); expect(result.total).toBe(3);
  });
  it("legacy PENDING/noShipment intersection remains unchanged", async () => {
    const result = await query([row(1, { status: "PENDING" }), row(2, { status: "PENDING", shipmentId: 9 }), row(3)], { status: "PENDING", noShipment: true });
    expect(result.data.map(p => p.id)).toEqual([1]);
  });
  it.each([true, false])("quick no-shipment requirement cannot be weakened by noShipment=%s", async noShipment => {
    const result = await query([row(1), row(2, { shipmentId: 9 })], { quickFilter: "pending_info", noShipment }); expect(result.total).toBe(1);
  });
  it("existing status intersects rather than overrides ready filter", async () => {
    const rows = [row(1, { status: "RETURNED" }), row(2, { status: "RECEIVED" }), row(3)];
    expect((await query(rows, { quickFilter: "ready_to_ship", status: "RETURNED" })).data.map(p => p.id)).toEqual([1]);
    expect((await query(rows, { quickFilter: "ready_to_ship", status: "PENDING_INFO" })).total).toBe(0);
  });
  it("member scope is parameterized and shared by list and count", () => {
    for (const quickFilter of [undefined, "pending_info", "ready_to_ship"] as const) { const sql = dialect.sqlToQuery(packageListTestHelpers.where(22, { quickFilter })!); expect(sql.sql).toContain('"packages"."userId" = $1'); expect(sql.params[0]).toBe(22); }
  });
  it("test getDb rejects before any database connection", async () => { await expect(listPackagesByUser(11)).rejects.toThrow("TEST_DATABASE_CONNECTION_FORBIDDEN"); expect(fail).not.toHaveBeenCalled(); });
});

function routerCaller(user: { id: number; role?: string } | null) {
  const t = initTRPC.context<{ user: typeof user }>().create();
  const protectedProcedure = t.procedure.use(({ ctx, next }) => { if (!ctx.user) throw new Error("UNAUTHORIZED"); return next({ ctx }); });
  const list = vi.fn(async (_id: number, _opts: unknown) => ({ data: [], total: 0 }));
  const module = { exports: {} as any };
  const code = ts.transpileModule(readFileSync(new URL("./routers/packages.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const imports: Record<string, unknown> = { zod: { z }, "@trpc/server": { TRPCError: class extends Error {} }, "../_core/trpc": { protectedProcedure, router: t.router }, "../db": { listPackagesByUser: list }, nanoid: { nanoid: fail }, "../linePush": {}, "../services/warehouses": {}, "../../shared/warehouse": { warehouseIdSchema: z.number() }, "../services/packageSourceSafety": {} };
  Object.assign(imports, rbnPackageRouterImports(fail));
  runInNewContext(code, { module, exports: module.exports, require: (id: string) => { if (!(id in imports)) throw new Error(`UNMOCKED_IMPORT:${id}`); return imports[id]; } });
  return { caller: module.exports.packagesRouter.createCaller({ user }), list };
}
describe("V401 actual router list input/ctx contract", () => {
  it.each(["pending_info", "ready_to_ship"])("forwards %s with ctx owner, never a supplied user ID", async quickFilter => {
    const { caller, list } = routerCaller({ id: 11, role: "admin" }); await caller.list({ quickFilter, userId: 22, status: "RETURNED", noShipment: true, page: 2, limit: 10 });
    expect(list).toHaveBeenCalledWith(11, { quickFilter, status: "RETURNED", noShipment: true, page: 2, limit: 10 });
  });
  it("old input still defaults page and limit", async () => { const { caller, list } = routerCaller({ id: 11 }); await caller.list({}); expect(list).toHaveBeenCalledWith(11, { page: 1, limit: 20 }); });
  it("rejects unsupported enum and invalid pagination without DB call", async () => { const { caller, list } = routerCaller({ id: 11 }); for (const input of [{ quickFilter: "all" }, { page: 0 }, { limit: 101 }]) await expect(caller.list(input)).rejects.toThrow(); expect(list).not.toHaveBeenCalled(); });
  it("anonymous cannot list", async () => { const { caller, list } = routerCaller(null); await expect(caller.list({ quickFilter: "pending_info" })).rejects.toThrow("UNAUTHORIZED"); expect(list).not.toHaveBeenCalled(); });
});
