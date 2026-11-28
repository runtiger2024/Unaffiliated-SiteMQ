import React, { act } from "react";
import { createRequire } from "node:module";
import path from "node:path";
import { randomBytes } from "node:crypto";
import type { Server } from "node:http";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import superjson from "superjson";
import bcrypt from "bcryptjs";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeAll, beforeEach, afterAll, afterEach, describe, it, expect, vi } from "vitest";
import { COOKIE_NAME } from "../shared/const";

const h = vi.hoisted(() => ({ user: null as any, priorUser: null as any, password: "", sql: [] as { sql: string; params: unknown[] }[], update: vi.fn(), upsert: vi.fn(), wallet: vi.fn(), secret: "local-http-test-only-" + "z".repeat(48) }));
vi.mock("./_core/env", async importOriginal => ({ ENV: { ...(await importOriginal<any>()).ENV, cookieSecret: h.secret, adminEmail: "" } }));
vi.mock("./db", async importOriginal => ({ ...(await importOriginal<any>()),
  getUserByLoginIdentifier: vi.fn(async (identifier: string) => [h.user.memberNo, h.user.piggyId, h.user.email].includes(identifier) ? h.user : null),
  getUserByOpenId: vi.fn(async (openId: string) => [h.user, h.priorUser].find(user => user?.openId === openId) ?? null),
  getUserById: vi.fn(async (id: number) => [h.user, h.priorUser].find(user => user?.id === id) ?? null),
  getUserPermissions: vi.fn(async () => h.user.permissions), updateUserProfile: h.update, upsertUser: h.upsert, getOrCreateWallet: h.wallet,
}));
vi.mock("./services/email", () => ({ sendEmail: vi.fn(), buildVerifyEmailHtml: vi.fn(), buildForgotPasswordHtml: vi.fn() }));

import { router, adminProcedure } from "./_core/trpc";
import { createContext } from "./_core/context";
import { sdk } from "./_core/sdk";
import { publicRouter } from "./routers/public";
import { authRouter } from "./routers/auth";
import { createWarehouseOperationsRouter } from "./routers/warehouseOperations";
import { createWarehouseOperationsService } from "./services/warehouseOperations";
import { createPostgresWarehouseOperationsStore } from "./services/warehouseOperationsStore";
import { trpc } from "../client/src/lib/trpc";
import ManagementPasswordLogin from "../client/src/components/ManagementPasswordLogin";
import { handleAuthUnauthorized, SESSION_COOKIE_UNAVAILABLE } from "../client/src/lib/managementAuth";
import { registerWebSessionCleaner, resetWebSession } from "../client/src/lib/v402W0/session";

const tools = createRequire(path.resolve(import.meta.dirname, "../../tools/warehouse-auth/package.json"));
const { CookieJar } = tools("tough-cookie");
const { JSDOM } = tools("jsdom");
const dialect = new PgDialect();
const shipments = [{ id: 501, warehouseId: 3 }, { id: 502, warehouseId: 8 }];
const fakeTx: any = {
  execute: async (statement: any) => {
    const q = dialect.sqlToQuery(statement); h.sql.push(q);
    if (q.sql.includes("SELECT r.permissions")) return { rows: [] };
    if (q.sql.includes("FROM shipments s")) {
      // DB boundary only: production SQL's actor-bound scope predicates are asserted.
      expect(q.sql).toContain("warehouse_scope:"); expect(q.sql).toContain("LIMIT 51"); expect(q.params).toContain(h.user.id);
      expect(q.params).toContain("RP900071");
      return { rows: shipments.filter(s => h.user.permissions.includes(`warehouse_scope:${s.warehouseId}`)).map(s => ({ ...s, shipmentNo: `LH20261128${s.id}`, memberNo: "RP900071", status: "PROCESSING", revision: 1, packageCount: 1, editable: false })) };
    }
    if (q.sql.includes("pg_advisory_xact_lock")) return { rows: [] };
    throw new Error("Unexpected SQL at synthetic DB boundary: " + q.sql);
  },
  select: () => ({ from: () => ({ where: () => ({ for: async () => [h.user] }) }) }),
};
const fakeDb: any = { transaction: async (run: any) => run(fakeTx) };
const service = createWarehouseOperationsService(createPostgresWarehouseOperationsStore(async () => fakeDb));
const api = router({ public: publicRouter, auth: authRouter, warehouseOperations: createWarehouseOperationsRouter(service), admin: router({ users: router({ list: adminProcedure.query(() => []) }) }) });
let server: Server, origin: string, jar: any, dropCookie = false, trace: string[];
let testSequence = 0;
const networkFetch = globalThis.fetch;
const fetchWithJar: typeof fetch = async (input, init) => {
  const url = String(input); const headers = new Headers(init?.headers);
  headers.set("x-forwarded-for", `synthetic-offline-http-${testSequence}`);
  const cookie = await jar.getCookieString(url); if (cookie) headers.set("cookie", cookie);
  trace.push(url.split("?")[0]);
  const response = await networkFetch(input, { ...init, headers });
  const setCookie = response.headers.getSetCookie();
  if (!dropCookie) for (const cookie of setCookie) await jar.setCookie(cookie, url);
  return response;
};
function client() { return createTRPCClient<typeof api>({ links: [httpBatchLink({ url: `${origin}/api/trpc`, transformer: superjson, fetch: fetchWithJar })] }); }
let dom: any, host: HTMLDivElement, root: any, qc: QueryClient, createRoot: any, navigate: ReturnType<typeof vi.fn>, realWindow: any, disposeCleaner: (() => void) | undefined;

beforeAll(async () => {
  h.password = randomBytes(24).toString("base64url");
  const hash = await bcrypt.hash(h.password, 4);
  h.user = { id: 71, openId: "synthetic:original:71", piggyId: "synthetic-warehouse", memberNo: "RP900071", name: "Synthetic warehouse", email: null, lineUserId: null, role: "user", isActive: true, permissions: ["warehouse_scan", "warehouse_find", "shipments", "warehouse_scope:3"], passwordHash: hash, invoiceEmail: null, emailVerified: false };
  h.update.mockResolvedValue(undefined); h.upsert.mockResolvedValue(undefined); h.wallet.mockResolvedValue({ id: 1, userId: 71, balance: "0" });
  const app = express(); app.use(express.json()); app.use("/api/trpc", createExpressMiddleware({ router: api, createContext }));
  server = app.listen(0, "127.0.0.1"); await new Promise<void>(resolve => server.once("listening", resolve)); origin = `http://127.0.0.1:${(server.address() as any).port}`;
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: origin + "/admin/warehouse-find", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "Element", "Node", "Event", "MouseEvent", "MutationObserver", "getComputedStyle"]) Object.defineProperty(globalThis, key, { configurable: true, value: key === "getComputedStyle" ? dom.window.getComputedStyle.bind(dom.window) : dom.window[key] });
  realWindow = dom.window; Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  ({ createRoot } = await import("react-dom/client"));
});
beforeEach(() => { testSequence++; jar = new CookieJar(); dropCookie = false; trace = []; h.sql = []; h.priorUser = null; h.user.isActive = true; h.user.permissions = ["warehouse_scan", "warehouse_find", "shipments", "warehouse_scope:3"]; vi.clearAllMocks(); });
afterEach(async () => { if (root) { await act(async () => root.unmount()); root = undefined; host.remove(); } disposeCleaner?.(); disposeCleaner = undefined; qc?.clear(); Object.defineProperty(globalThis, "window", { configurable: true, value: realWindow }); });
afterAll(async () => { dom.window.close(); await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve())); });

describe("true local HTTP cookie jar -> actual SDK createContext/auth.me -> actual scoped service", () => {
  it("synthetic bcrypt login sets signed HttpOnly cookie; fresh me + scoped read exclude other warehouse and unrelated admin", async () => {
    const c = client(); expect(await c.auth.me.query()).toBeNull();
    const result = await c.public.managementPasswordLogin.mutate({ identifier: "RP900071", password: h.password, clientType: "web" });
    expect(result).toEqual({ success: true, redirectTo: "/admin/warehouse-scan" });
    const cookies = await jar.getCookies(origin); const cookie = cookies.find((c: any) => c.key === COOKIE_NAME); expect(cookie.httpOnly).toBe(true); expect(cookie.path).toBe("/");
    expect(await sdk.verifySession(cookie.value)).toMatchObject({ openId: h.user.openId });
    expect(await c.auth.me.query()).toMatchObject({ id: 71, openId: h.user.openId, role: "user" });
    expect((await c.warehouseOperations.adminSearch.query({ query: "RP900071" })).rows.map(r => r.shipmentId)).toEqual([501]);
    await expect(c.admin.users.list.query()).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    expect(h.sql.some(q => /INSERT|UPDATE|DELETE/.test(q.sql))).toBe(false);
  });
  it("wrong password sends no cookie, never establishes me, and cannot read protected operations", async () => {
    const c = client(); await expect(c.public.managementPasswordLogin.mutate({ identifier: "RP900071", password: "synthetic-wrong" })).rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } });
    expect(await jar.getCookies(origin)).toEqual([]); expect(await c.auth.me.query()).toBeNull(); await expect(c.warehouseOperations.adminSearch.query({ query: "RP900071" })).rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } });
  });
  it("dropped cookie success is not authenticated; fresh me remains null", async () => {
    dropCookie = true; const c = client(); expect((await c.public.managementPasswordLogin.mutate({ identifier: "RP900071", password: h.password })).success).toBe(true); expect(await c.auth.me.query()).toBeNull();
  });
  it("real expired SDK session cannot authenticate protected reads; logout clears a live cookie", async () => {
    const expired = await sdk.createSessionToken(h.user.openId, { expiresInMs: -1000 });
    await jar.setCookie(`${COOKIE_NAME}=${expired}; HttpOnly; Path=/`, origin);
    const c = client(); expect(await c.auth.me.query()).toBeNull();
    await expect(c.warehouseOperations.adminSearch.query({ query: "RP900071" })).rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } });
    await c.public.managementPasswordLogin.mutate({ identifier: "RP900071", password: h.password });
    expect(await c.auth.me.query()).toMatchObject({ id: 71 }); await c.auth.logout.mutate();
    expect(await c.auth.me.query()).toBeNull();
  });
  it("permission/active status is re-read; revoked module or inactive user blocks subsequent read", async () => {
    const c = client(); await c.public.managementPasswordLogin.mutate({ identifier: "RP900071", password: h.password }); h.user.permissions = ["warehouse_scope:3"];
    await expect(c.warehouseOperations.adminSearch.query({ query: "RP900071" })).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    h.user.isActive = false; expect(await c.auth.me.query()).toBeNull();
  });
});

async function mount() {
  navigate = vi.fn(); const location = { pathname: "/admin/warehouse-find", href: origin + "/admin/warehouse-find", assign: navigate };
  Object.defineProperty(globalThis, "window", { configurable: true, value: new Proxy(realWindow, { get: (target, key) => key === "location" ? location : Reflect.get(target, key) }) });
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  qc.getMutationCache().subscribe(event => { if (event.type === "updated" && event.action.type === "error") handleAuthUnauthorized(event.mutation.state.error, event.mutation.options.mutationKey, qc, location); });
  disposeCleaner = registerWebSessionCleaner(() => { qc.removeQueries({ queryKey: [["warehouseOperations"]] }); });
  // Intentionally seed a stale prior user: fresh read must not use this cached success.
  qc.setQueryData([["auth", "me"], { type: "query" }], { id: 999, isActive: true });
  qc.setQueryData([["warehouseOperations", "adminSearch"], { type: "query" }], { priorAccount: 999 });
  const c = trpc.createClient({ links: [httpBatchLink({ url: `${origin}/api/trpc`, transformer: superjson, fetch: fetchWithJar })] });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<trpc.Provider client={c} queryClient={qc}><QueryClientProvider client={qc}><ManagementPasswordLogin /></QueryClientProvider></trpc.Provider>));
}
async function fill(id: string, value: string) {
  const el = document.getElementById(id) as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(realWindow.HTMLInputElement.prototype, "value")!.set!.call(el, value); el.dispatchEvent(new realWindow.Event("input", { bubbles: true })); });
}
async function submit(password = h.password) {
  await fill("management-account", " RP900071 "); await fill("management-password", password);
  await act(async () => host.querySelector("form")!.dispatchEvent(new realWindow.Event("submit", { bubbles: true, cancelable: true })));
  const end = Date.now() + 3000;
  while (!navigate.mock.calls.length && !host.querySelector('[role="alert"]') && Date.now() < end) await act(async () => { await new Promise(r => setTimeout(r, 25)); });
}
describe("real React DOM management password form + real tRPC HTTP provider", () => {
  it("success reads fresh auth.me before navigating to server warehouse route; private previous cache is cleared", async () => {
    await mount(); await submit(); expect(navigate).toHaveBeenCalledWith("/admin/warehouse-scan");
    expect(trace.findIndex(url => url.includes("managementPasswordLogin"))).toBeLessThan(trace.findIndex(url => url.includes("auth.me")));
    expect(qc.getQueryData([["warehouseOperations", "adminSearch"], { type: "query" }])).toBeUndefined();
    expect((document.getElementById("management-password") as HTMLInputElement).value).toBe(""); expect(host.querySelector('[role="alert"]')).toBeNull();
  });
  it("wrong password remains inline at admin path and clears password without navigation", async () => {
    await mount(); await submit("wrong-password"); expect(navigate).not.toHaveBeenCalled(); expect(window.location.pathname).toBe("/admin/warehouse-find"); expect(host.querySelector('[role="alert"]')?.textContent).toContain("管理權限無效");
    expect((document.getElementById("management-password") as HTMLInputElement).value).toBe(""); expect(trace.some(url => url.includes("auth.me"))).toBe(false);
  });
  it("dropped cookie ignores cached prior auth.me and shows cookie-unavailable error rather than false success", async () => {
    dropCookie = true; await mount(); await submit(); expect(navigate).not.toHaveBeenCalled(); expect(host.querySelector('[role="alert"]')?.textContent).toBe(SESSION_COOKIE_UNAVAILABLE); expect(trace.some(url => url.includes("auth.me"))).toBe(true); expect(qc.getQueryData([["auth", "me"], { type: "query" }])).toBeNull();
  });
  it("blocked new cookie with a valid prior-account cookie cannot falsely enter as the old actor", async () => {
    h.priorUser = { ...h.user, id: 999, openId: "synthetic:prior:999", memberNo: "RP900999", piggyId: "prior-warehouse" };
    const token = await sdk.createSessionToken(h.priorUser.openId);
    await jar.setCookie(`${COOKIE_NAME}=${token}; HttpOnly; Path=/`, origin);
    dropCookie = true; await mount(); await submit();
    expect(navigate).not.toHaveBeenCalled(); expect(host.querySelector('[role="alert"]')?.textContent).toBe(SESSION_COOKIE_UNAVAILABLE);
    expect(await client().auth.me.query()).toMatchObject({ id: 999 });
  });
});
