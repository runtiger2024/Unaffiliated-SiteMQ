import { describe, expect, it, vi } from "vitest";
import { Router } from "express";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z, ZodError } from "zod";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createHash } from "node:crypto";
import ts from "typescript";
import * as paymentProof from "../shared/paymentProof";
import * as invoiceReview from "../shared/invoiceReview";
import { rbnPackageRouterImports } from "./RBN-testImports";
const forbid = vi.hoisted(() => vi.fn(() => { throw new Error("V401_WEB_P1_DATABASE_OR_SIDE_EFFECT_FORBIDDEN"); }));
vi.mock("pg", () => ({ Pool: forbid, default: { Pool: forbid } }));
vi.mock("./_core/env", () => ({ ENV: {} }));
import { packageListTestHelpers, type PackagesByUserListOptions } from "./db";
const root = "/home/ubuntu/piggy-code-review";
const dialect = new PgDialect();
type Row = { id: number; userId: number; status: string; shipmentId: number | null; sourceOrderId: number | null; sourceOrderItemId: number | null; createdAt: number };
const row = (id: number, patch: Partial<Row> = {}): Row => ({ id, userId: 37, status: "PENDING_INFO", shipmentId: null, sourceOrderId: null, sourceOrderItemId: null, createdAt: id, ...patch });
function matches(row: Row, where: SQL) {
  const query = dialect.sqlToQuery(where);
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
  const evidence: Array<{ count: boolean; calls: string[]; where?: SQL; limit?: number; offset?: number }> = [];
  const db = { select(projection?: unknown) {
    const entry = { count: !!projection, calls: [] as string[], where: undefined as SQL | undefined, limit: undefined as number | undefined, offset: undefined as number | undefined }; evidence.push(entry);
    const q: any = {
      from: () => { entry.calls.push("from"); return q; },
      where: (where: SQL) => { entry.calls.push("where"); entry.where = where; return q; },
      orderBy: () => { entry.calls.push("orderBy"); return q; },
      limit: (limit: number) => { entry.calls.push("limit"); entry.limit = limit; return q; },
      offset: (offset: number) => { entry.calls.push("offset"); entry.offset = offset; return q; },
      then(resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) {
        try { const all = rows.filter(row => matches(row, entry.where!)).sort((a, b) => b.createdAt - a.createdAt); return Promise.resolve(entry.count ? [{ count: all.length }] : all.slice(entry.offset ?? 0, (entry.offset ?? 0) + (entry.limit ?? all.length))).then(resolve, reject); } catch (error) { return Promise.reject(error).then(resolve, reject); }
      },
    }; return q;
  } };
  return { db: db as unknown as Parameters<typeof packageListTestHelpers.query>[0], evidence };
}
function sourceModule(path: string, imports: Record<string, unknown>) {
  const module = { exports: {} as any };
  const code = ts.transpileModule(readFileSync(root + path, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  runInNewContext(code, { module, exports: module.exports, console, URL, Set, Map, Error, Buffer, require: (id: string) => { if (!Object.hasOwn(imports, id)) throw new Error(`V401_UNMOCKED_IMPORT:${id}`); return imports[id]; } });
  return module.exports;
}
// Execute the new pure production services through the same exact, fail-closed registry.
const operationRejection = sourceModule("/server/services/v414OperationRejection.ts", {
  "@trpc/server": { TRPCError },
  "../../shared/v414OperationRejection": sourceModule("/shared/v414OperationRejection.ts", {}),
});
const invoiceEmail = sourceModule("/server/services/v414InvoiceEmail.ts", { zod: { z } });
const boundary = (names: readonly string[]) => Object.fromEntries(names.map(name => [name, forbid]));
// The shared REST registry lacks the new DB-backed shipment review import; keep
// this item's registry local and deny it, as no package-list case reads proof data.
const centralProof = sourceModule("/server/services/v402CentralProof.ts", {
  "node:crypto": { createHash }, "@trpc/server": { TRPCError }, zod: { z },
  "../../shared/paymentProof": paymentProof,
  "../db": boundary(["getShipmentById"]),
  "../storage": boundary(["storagePut", "toCloudinaryPublicId"]),
  "./mallCore": boundary(["database"]),
  "./paymentProofHistory": boundary(["readProofHistory", "checkProofAttempt", "currentProofEvent", "proofConflict"]),
  "./seaExpressSettlement": boundary(["assertSeaSettlementReady"]),
  "./shipmentPaymentProof": boundary(["shipmentProofReview"]),
});
function fixture(rows: Row[] = [], authenticated: { id: number; openId: string; isActive: boolean; role?: string } | null = { id: 37, openId: "offline:37", isActive: true }) {
  const f = memory(rows);
  const list = vi.fn((userId: number, options?: PackagesByUserListOptions) => packageListTestHelpers.query(f.db, userId, options));
  // Execute the existing requireUser middleware rather than replace protectedProcedure.
  const core = sourceModule("/server/_core/trpc.ts", { "@shared/const": { NOT_ADMIN_ERR_MSG: "NOT_ADMIN", UNAUTHED_ERR_MSG: "UNAUTHORIZED" }, "@trpc/server": { initTRPC, TRPCError }, superjson, "./env": { ENV: {} }, "./rateLimiter": { checkRateLimit: forbid, getClientIp: forbid }, "../services/v414OperationRejection": operationRejection });
  const packages = sourceModule("/server/routers/packages.ts", { ...rbnPackageRouterImports(forbid), zod: { z }, "@trpc/server": { TRPCError }, "../_core/trpc": core, "../db": { listPackagesByUser: list }, nanoid: { nanoid: forbid }, "../linePush": {}, "../services/warehouses": {}, "../../shared/warehouse": { warehouseIdSchema: z.number() }, "../services/packageSourceSafety": {} }).packagesRouter;
  const createCaller = vi.fn((ctx: any) => packages.createCaller(ctx));
  // Legacy actor rows include explicit nullable delivery fields, not an absent projection.
  const user = authenticated === null ? null : { email: null, invoiceEmail: null, ...authenticated };
  const auth = vi.fn(async () => user);
  const verify = vi.fn(async () => null as null | { openId: string; userId: number });
  const db = new Proxy({ listPackagesByUser: list, getUserByOpenId: vi.fn(async () => user) }, { get: (target, key) => Object.hasOwn(target, key) ? target[key as keyof typeof target] : forbid });
  // Full true Express route module; unrelated dependencies are fail-closed allowlist boundaries.
  const router = sourceModule("/server/appApiRoute.ts", {
    "../shared/invoiceReview": invoiceReview, "./services/v402CentralProof": centralProof,
    "./routers/notifications": { notificationsRouter: boundary(["createCaller"]) },
    "./routers/onboarding": { onboardingRouter: boundary(["createCaller"]) },
    "./routers/operationResults": { operationResultsRouter: boundary(["createCaller"]) },
    "./services/notificationChannels": boundary(["updateNotificationChannels"]),
    zod: { z, ZodError }, "./services/v414OperationRejection": operationRejection, "./services/v414InvoiceEmail": invoiceEmail,
    express: { Router }, "@trpc/server": { TRPCError }, "../shared/shipmentCompletion": { shipmentCompletionInputSchema: z.object({ shipmentId: z.number() }) }, "../shared/seaExpressPacking": { seaPackingReplayFields: forbid },
    "./_core/sdk": { sdk: { authenticateRequest: auth } }, "./_core/appJwt": { verifyAppAccessToken: verify }, "./db": db, nanoid: { nanoid: forbid }, "./linePush": { sendLinePush: forbid },
    "./routers/shipments": {}, "./routers/recipients": {}, "./routers/wallet": {}, "./routers/packages": { packagesRouter: { createCaller } }, "./services/appPaymentHandoff": {}, "./storage": {}, "./services/clientFeatureFlags": {}, "./services/companyInvoice": {}, "./services/appPackageUpdateInput": {},
  }).appApiRouter;
  // Request/response helper dispatches real Express middleware + route, without an HTTP listener.
  async function request(query: Record<string, unknown>, headers: Record<string, string> = {}) {
    const req: any = { method: "GET", url: "/api/v1/packages", originalUrl: "/api/v1/packages", query, params: {}, headers, body: {}, userId: 999 };
    let finish!: (value: any) => void, reject!: (error: unknown) => void;
    const completed = new Promise<any>((resolve, no) => { finish = resolve; reject = no; });
    const res: any = { statusCode: 200, status: vi.fn(function (this: any, status: number) { this.statusCode = status; return this; }), json: vi.fn(function (this: any, body: unknown) { finish({ status: this.statusCode, body, req, res }); return this; }) };
    router.handle(req, res, (error?: unknown) => { reject(error ?? new Error("ROUTE_DID_NOT_RESPOND")); });
    return await completed;
  }
  return { ...f, request, list, createCaller, auth, verify, db };
}
function assertQuery(f: ReturnType<typeof fixture>, expected: Record<string, unknown>) {
  expect(f.list).toHaveBeenCalledWith(37, expect.objectContaining(expected));
  const [list, count] = f.evidence;
  expect(list.where).toBe(count.where); expect(list.calls).toEqual(["from", "where", "orderBy", "limit", "offset"]); expect(count.calls).toEqual(["from", "where"]); expect(count.limit).toBeUndefined();
  expect(dialect.sqlToQuery(list.where!).params[0]).toBe(37);
}
describe("V401 P1 true REST -> existing protected caller/schema -> true SQL helper, no server/socket", () => {
  it("pending_info reaches tRPC/DB and filters owner, bound and partial-source before page/count", async () => {
    const f = fixture([...Array.from({ length: 31 }, (_, i) => row(i + 1)), ...Array.from({ length: 40 }, (_, i) => row(i + 100, { status: "SHIPPED" })), row(901, { userId: 999 }), row(902, { sourceOrderId: 2 }), row(903, { sourceOrderItemId: 2 }), row(904, { shipmentId: 2 })]);
    const result = await f.request({ page: "2", limit: "20", quickFilter: "pending_info", userId: "999", calleruserId: "999" });
    expect(result.status).toBe(200); expect(result.body.data.total).toBe(31); expect(result.body.data.data.map((p: Row) => p.id)).toEqual([11,10,9,8,7,6,5,4,3,2,1]); expect(result.body.meta).toEqual({ page: 2, limit: 20 });
    assertQuery(f, { page: 2, limit: 20, quickFilter: "pending_info" });
    expect(f.createCaller.mock.calls[0][0]).toMatchObject({ user: { id: 37 }, req: result.req, res: result.res }); expect(f.list.mock.calls[0][1]).not.toHaveProperty("userId");
  });
  it("ready_to_ship with status intersection and noShipment=false cannot include bound/foreign", async () => {
    const f = fixture([...Array.from({ length: 29 }, (_, i) => row(i + 1, { status: "RETURNED", sourceOrderId: 3 })), row(900, { status: "RECEIVED" }), row(901, { status: "RETURNED", shipmentId: 2 }), row(902, { status: "RETURNED", userId: 999 })]);
    const r = await f.request({ quickFilter: "ready_to_ship", status: "RETURNED", noShipment: "false", page: "2", limit: "20" });
    expect(r.status).toBe(200); expect(r.body.data.total).toBe(29); expect(r.body.data.data).toHaveLength(9); assertQuery(f, { quickFilter: "ready_to_ship", status: "RETURNED", noShipment: false, page: 2, limit: 20 });
  });
  it("ready includes RECEIVED/RETURNED even mall-linked; filters before page and shares count", async () => {
    const f = fixture(Array.from({ length: 27 }, (_, i) => row(i + 1, { status: i % 2 ? "RETURNED" : "RECEIVED", sourceOrderItemId: 9 })));
    const r = await f.request({ quickFilter: "ready_to_ship", page: "2", limit: "20" }); expect(r.body.data.total).toBe(27); expect(r.body.data.data).toHaveLength(7); assertQuery(f, { quickFilter: "ready_to_ship", page: 2, limit: 20 });
  });
  it.each(["true", "false"])("legacy PENDING noShipment=%s is normalized without truthy-string bug", async value => {
    const f = fixture([row(1, { status: "PENDING" }), row(2, { status: "PENDING", shipmentId: 8 }), row(3)]);
    const r = await f.request({ status: "PENDING", noShipment: value }); expect(r.body.data.data.map((p: Row) => p.id)).toEqual(value === "true" ? [1] : [2, 1]); assertQuery(f, { status: "PENDING", noShipment: value === "true", page: 1, limit: 20 });
  });
  it("old page/limit/status defaults and clamping stay compatible with unchanged response envelope", async () => {
    const f = fixture([row(1), row(2, { shipmentId: 4 }), row(3, { userId: 999 })]);
    const r = await f.request({ page: "0", limit: "500" }); expect(r.status).toBe(200); expect(r.body.data.total).toBe(2); expect(r.body.meta).toEqual({ page: 1, limit: 100 }); assertQuery(f, { page: 1, limit: 100 });
  });
  it.each(["all", "", ["pending_info", "ready_to_ship"], { value: "pending_info" }])("unsupported/non-scalar quickFilter %j returns 400 before DB", async quickFilter => {
    const f = fixture(); const r = await f.request({ quickFilter }); expect(r.status).toBe(400); expect(r.body.error.code).toBe("BAD_REQUEST"); expect(f.list).not.toHaveBeenCalled();
  });
  it.each(["TRUE", "0", "1", "", " false", true, false, ["false"], { value: "true" }])("strict noShipment %j returns 400 without a caller/DB call", async noShipment => {
    const f = fixture(); const r = await f.request({ noShipment }); expect(r.status).toBe(400); expect(f.createCaller).not.toHaveBeenCalled(); expect(f.list).not.toHaveBeenCalled();
  });
  it("existing REST auth guard denies anonymous, before query/caller/DB", async () => { const f = fixture([], null); const r = await f.request({ quickFilter: "pending_info", userId: "37" }); expect(r.status).toBe(401); expect(f.createCaller).not.toHaveBeenCalled(); expect(f.list).not.toHaveBeenCalled(); });
  it("Bearer identity retains existing claims checks and cannot be shadowed by cookie or caller ID", async () => {
    const f = fixture([row(1)]); f.verify.mockResolvedValueOnce({ openId: "offline:37", userId: 37 }); const r = await f.request({ calleruserId: "999", userId: "999" }, { authorization: "Bearer OFFLINE_ONLY" }); expect(r.status).toBe(200); expect(f.auth).not.toHaveBeenCalled(); expect(f.list.mock.calls[0][0]).toBe(37);
    f.verify.mockResolvedValueOnce({ openId: "offline:37", userId: 999 }); const denied = await f.request({}, { authorization: "Bearer OFFLINE_MISMATCH" }); expect(denied.status).toBe(401); expect(f.list).toHaveBeenCalledTimes(1);
  });
  it("true tRPC protected middleware independently rejects a missing ctx user", async () => { const f = fixture(); await expect(f.createCaller({ user: null, req: {}, res: {} }).list({ quickFilter: "ready_to_ship" })).rejects.toMatchObject({ code: "UNAUTHORIZED" }); expect(f.list).not.toHaveBeenCalled(); });
});
