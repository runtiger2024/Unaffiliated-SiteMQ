import { describe, expect, it } from "vitest";
import { Router } from "express";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z } from "zod";
import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { notifications } from "../drizzle/schema";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const uuid = "12345678-1234-4234-8234-123456789012";
const dialect = new PgDialect();
function load(path: string, imports: Record<string, unknown>): Record<string, any> {
  const module = { exports: {} as Record<string, any> };
  const code = ts.transpileModule(readFileSync("/home/ubuntu/piggy-code-review" + path, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  runInNewContext(code, { module, exports: module.exports, console, URL, Date, Set, Map, Number, Buffer, Error,
    require: (name: string) => {
      if (!Object.hasOwn(imports, name)) throw Error("CS_REVISION_UNMOCKED_IMPORT:" + name);
      return imports[name];
    },
  });
  return module.exports;
}
function fixture(authenticated = true) {
  const forbid = () => { throw Error("CS_REVISION_DB_PROVIDER_FORBIDDEN"); };
  const member = authenticated ? { id: 37, openId: "offline:37", role: "user", isActive: true } : null;
  const now = new Date("2026-11-18T00:00:00Z");
  const row = { id: 7, userId: 37, isRead: true, memberHiddenAt: null as Date | null,
    memberHideOperationId: null as string | null, memberUndoUntil: null as Date | null, memberVisibilityRevision: 2 };
  const calls: Array<{ sql: string; params: unknown[]; action: "lock" | "hide" | "restore" | "visibility" }> = [];
  let missingDb = false;
  const getParameter = (q: { sql: string; params: unknown[] }, field: string): unknown => {
    const match = new RegExp(field + "\\s*=\\s*\\$(\\d+)").exec(q.sql);
    if (!match) throw Error("CS_REVISION_MISSING_SQL_FIELD:" + field);
    return q.params[Number(match[1]) - 1];
  };
  // Local, bounded DB seam only. Actual router/service SQL executes above this seam;
  // unsupported statements fail closed; no production DB/provider import is allowed.
  const db = {
    select: () => {
      let condition: SQL;
      const chain = { from: (table: unknown) => { expect(table).toBe(notifications); return chain; },
        where: (value: SQL) => { condition = value; return chain; },
        for: async (mode: string) => {
          expect(mode).toBe("update"); const q = dialect.sqlToQuery(condition!);
          calls.push({ ...q, action: "lock" });
          return getParameter(q, '"notifications"\\."userId"') === row.userId && getParameter(q, '"notifications"\\."id"') === row.id ? [{ ...row }] : [];
        },
      }; return chain;
    },
    transaction: async (run: (tx: unknown) => Promise<unknown>) => run(db),
    execute: async (query: SQL) => {
      const q = dialect.sqlToQuery(query);
      if (q.sql.startsWith('UPDATE notifications SET "memberHiddenAt"=clock_timestamp()')) {
        calls.push({ ...q, action: "hide" });
        expect(q.sql).toContain("interval '5 seconds'"); expect(q.sql).not.toContain('"isRead"=');
        if (getParameter(q, "id") !== row.id || getParameter(q, '"userId"') !== row.userId) return { rows: [] };
        row.memberHiddenAt = now; row.memberHideOperationId = String(getParameter(q, '"memberHideOperationId"'));
        row.memberUndoUntil = new Date(now.getTime() + 5000); row.memberVisibilityRevision++;
        return { rows: [{ memberUndoUntil: row.memberUndoUntil, memberVisibilityRevision: row.memberVisibilityRevision }] };
      }
      if (q.sql.startsWith('UPDATE notifications SET "memberHiddenAt"=NULL')) {
        calls.push({ ...q, action: "restore" });
        expect(q.sql).toContain('clock_timestamp() <= "memberUndoUntil"'); expect(q.sql).not.toContain('"isRead"=');
        const cas = /AND "memberVisibilityRevision"=\$(\d+)/.exec(q.sql);
        if (getParameter(q, "id") !== row.id || getParameter(q, '"userId"') !== row.userId ||
          getParameter(q, '"memberHideOperationId"') !== row.memberHideOperationId ||
          (cas && q.params[Number(cas[1]) - 1] !== row.memberVisibilityRevision) || !row.memberUndoUntil || now > row.memberUndoUntil) return { rows: [] };
        row.memberHiddenAt = null; row.memberHideOperationId = null; row.memberUndoUntil = null; row.memberVisibilityRevision++;
        return { rows: [{ memberVisibilityRevision: row.memberVisibilityRevision }] };
      }
      if (q.sql.startsWith('SELECT "memberHiddenAt" IS NOT NULL hidden')) {
        calls.push({ ...q, action: "visibility" });
        if (getParameter(q, "id") !== row.id || getParameter(q, '"userId"') !== row.userId) return { rows: [] };
        const keyMatches = getParameter(q, '"memberHideOperationId"') === row.memberHideOperationId;
        return { rows: [{ hidden: row.memberHiddenAt !== null, keyMatches, canRestore: keyMatches && !!row.memberUndoUntil && now <= row.memberUndoUntil,
          undoUntil: keyMatches ? row.memberUndoUntil : null, revision: row.memberVisibilityRevision }] };
      }
      throw Error("CS_REVISION_UNSUPPORTED_SQL");
    },
  };
  const service = load("/server/services/v402Notifications.ts", { "node:crypto": { createHmac, randomBytes, timingSafeEqual },
    "@trpc/server": { TRPCError }, "drizzle-orm": { and, eq, isNull, sql }, "../../drizzle/schema": { notifications }, "../db": { getDb: async () => missingDb ? null : db } });
  const core = load("/server/_core/trpc.ts", { "@shared/const": { NOT_ADMIN_ERR_MSG: "NOT_ADMIN", UNAUTHED_ERR_MSG: "UNAUTHORIZED" },
    "@trpc/server": { initTRPC, TRPCError }, superjson, "./env": { ENV: {} }, "./rateLimiter": { checkRateLimit: forbid, getClientIp: forbid } });
  const router = load("/server/routers/notifications.ts", { zod: { z }, "../_core/trpc": core,
    "../db": { markNotificationRead: forbid, getUserBadgeCounts: forbid }, "../services/notificationSummary": { getUnreadNotificationSummary: forbid },
    "../services/v402Notifications": service, "../services/notificationChannels": { getNotificationChannels: forbid, updateNotificationChannels: forbid, updateLinePreference: forbid } });
  const app = load("/server/appApiRoute.ts", { express: { Router }, "@trpc/server": { TRPCError },
    "../shared/shipmentCompletion": {}, "../shared/seaExpressPacking": {}, "./_core/sdk": { sdk: { authenticateRequest: async () => member } },
    "./_core/appJwt": { verifyAppAccessToken: forbid }, "./db": new Proxy({}, { get: () => forbid }),
    "./routers/notifications": router, "./routers/onboarding": {}, "./routers/operationResults": {}, "./services/notificationChannels": {},
    nanoid: { nanoid: forbid }, "./linePush": { sendLinePush: forbid }, "./routers/shipments": {}, "./routers/recipients": {}, "./routers/wallet": {},
    "./routers/packages": {}, "./services/appPaymentHandoff": {}, "./storage": {}, "./services/clientFeatureFlags": {},
    "./services/companyInvoice": {}, "./services/appPackageUpdateInput": {}, "../shared/invoiceReview": {}, "./services/v402CentralProof": {},
  }).appApiRouter;
  const request = async (action: "hide" | "restore" | "visibility", body: Record<string, unknown> = {}, id = 7) => {
    const path = `/api/v1/notifications/${id}/${action}`;
    const req = { method: action === "visibility" ? "GET" : "POST", url: path, originalUrl: path, body,
      query: action === "visibility" ? { operationId: uuid } : {}, headers: {}, params: {} };
    return new Promise<{ status: number; body: any }>((resolve, reject) => {
      const res = { statusCode: 200, status(value: number) { this.statusCode = value; return this; },
        json(value: unknown) { resolve({ status: this.statusCode, body: value }); return this; } };
      app.handle(req, res, (error: unknown) => reject(error ?? Error("CS_REVISION_ROUTE_NOT_FOUND")));
    });
  };
  return { row, calls, request, setMissingDb: () => { missingDb = true; } };
}

describe("CS appApiRoute real notification revision forwarding", () => {
  it("forwards current hide revision and returned hidden revision through true SQL, ignoring body owner/id", async () => {
    const f = fixture(); const hide = await f.request("hide", { operationId: uuid, expectedVisibilityRevision: 2, id: 999, userId: 999 });
    expect(hide).toMatchObject({ status: 200, body: { data: { hidden: true, revision: 3 }, error: null } });
    expect((await f.request("restore", { operationId: uuid, hiddenRevision: hide.body.data.revision })).body.data).toMatchObject({ restored: true, revision: 4 });
    expect(f.row).toMatchObject({ memberHiddenAt: null, memberVisibilityRevision: 4, isRead: true });
    expect(f.calls.map(c => c.action)).toEqual(["lock", "hide", "restore"]);
    expect(f.calls[2].sql).toContain('AND "memberVisibilityRevision"='); expect(f.calls[2].params).toEqual([7, 37, uuid, 3]);
  });
  it("stale hide revision returns real conflict before any SQL update", async () => {
    const f = fixture(); const before = { ...f.row };
    expect((await f.request("hide", { operationId: uuid, expectedVisibilityRevision: 0 })).status).toBe(409);
    expect(f.row).toEqual(before); expect(f.calls.map(c => c.action)).toEqual(["lock"]);
  });
  it("stale restore revision remains hidden; no success or automatic second dispatch", async () => {
    const f = fixture(); await f.request("hide", { operationId: uuid, expectedVisibilityRevision: 2 }); const before = { ...f.row };
    expect((await f.request("restore", { operationId: uuid, hiddenRevision: 1 })).status).toBe(409);
    expect(f.row).toEqual(before); expect(f.calls.filter(c => c.action === "restore")).toHaveLength(1);
  });
  it("bad typed/ranged revisions reach real Zod and fail before DB", async () => {
    const f = fixture();
    for (const value of ["2", null, -1, 1.5, 2147483647]) expect((await f.request("hide", { operationId: uuid, expectedVisibilityRevision: value })).status).toBe(400);
    for (const value of ["3", null, 0, 1.5, 2147483647]) expect((await f.request("restore", { operationId: uuid, hiddenRevision: value })).status).toBe(400);
    expect(f.calls).toHaveLength(0);
  });
  it("legacy omitted revisions retain initial hide/restore semantics but old hide cannot renew after restore", async () => {
    const f = fixture(); f.row.memberVisibilityRevision = 0;
    expect((await f.request("hide", { operationId: uuid })).status).toBe(200);
    expect((await f.request("restore", { operationId: uuid })).status).toBe(200);
    expect((await f.request("hide", { operationId: uuid })).status).toBe(409);
    expect(f.row.memberVisibilityRevision).toBe(2); expect(f.calls.filter(c => c.action === "hide")).toHaveLength(1);
  });
  it("original-key visibility after restore is unknown, GET never invents restore receipt or resends", async () => {
    const f = fixture(); await f.request("hide", { operationId: uuid, expectedVisibilityRevision: 2 }); await f.request("restore", { operationId: uuid, hiddenRevision: 3 });
    const before = { ...f.row }, count = f.calls.length;
    const result = await f.request("visibility");
    expect(result.body.data).toMatchObject({ hidden: false, keyMatches: false, state: "unknown", confirmedAction: null, restoreProofAvailable: false, revision: 4 });
    expect(f.row).toEqual(before); expect(f.calls.slice(count).map(c => c.action)).toEqual(["visibility"]);
  });
  it("anonymous, foreign, missing DB and expired restore fail closed without business deletion or read change", async () => {
    const anonymous = fixture(false); expect((await anonymous.request("hide", { operationId: uuid, expectedVisibilityRevision: 2 })).status).toBe(401); expect(anonymous.calls).toHaveLength(0);
    const foreign = fixture(); foreign.row.userId = 88; expect((await foreign.request("hide", { operationId: uuid, expectedVisibilityRevision: 2 })).status).toBe(404); expect(foreign.calls.map(c => c.action)).toEqual(["lock"]);
    const missing = fixture(); missing.setMissingDb(); expect((await missing.request("hide", { operationId: uuid, expectedVisibilityRevision: 2 })).status).toBe(503); expect(missing.calls).toHaveLength(0);
    const expired = fixture(); await expired.request("hide", { operationId: uuid, expectedVisibilityRevision: 2 }); expired.row.memberUndoUntil = new Date("2026-11-17T23:59:59Z");
    expect((await expired.request("restore", { operationId: uuid, hiddenRevision: 3 })).status).toBe(409); expect(expired.row.isRead).toBe(true); expect(expired.row.memberHiddenAt).not.toBeNull();
  });
});
