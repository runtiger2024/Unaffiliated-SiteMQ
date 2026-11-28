import crypto from "node:crypto";
import express from "express";
import { createServer, request as httpRequest, type Server } from "node:http";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_NAME } from "../../shared/const";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(), getSettingByKey: vi.fn(), getUserByExternalIdentity: vi.fn(), getUserByLineId: vi.fn(),
  getUserPermissions: vi.fn(), getUserById: vi.fn(), getUserByOpenId: vi.fn(),
  linkLineAccount: vi.fn(), upsertUser: vi.fn(), updateUserProfile: vi.fn(),
  getAppOAuthState: vi.fn(), completeAppOAuthState: vi.fn(),
}));
vi.mock("../db", () => mocks);
vi.mock("../_core/env", () => ({ ENV: { cookieSecret: "synthetic-admin-line-test-secret-not-production", isProduction: false } }));
vi.mock("./appOAuthHandoff", () => ({ getAppOAuthState: mocks.getAppOAuthState, completeAppOAuthState: mocks.completeAppOAuthState }));
import { adminLineStartHandler, ADMIN_LINE_CALLBACK, ADMIN_LINE_NONCE_COOKIE, ADMIN_LINE_STATE_PREFIX } from "./adminLineLogin";
import { lineCallbackRouter } from "../lineCallback";
import { sdk } from "../_core/sdk";

type Row = { id: number; stateHash: string; intent: string; provider: string; redirectUri: string; expiresAt: Date; codeHash: string; consumedAt?: Date };
const rows = new Map<string, Row>();
const dialect = new PgDialect();
const localFetch = globalThis.fetch; // testIsolation already blocks all non-loopback traffic.
let appServer: Server, providerServer: Server, base: string, providerBase: string;
let subject = "U-management-synthetic", providerError = "", tokenFailure = false, profileFailure = false;
let tokenCalls = 0, profileCalls = 0;
const actor = { id: 81, openId: "synthetic-management-81", role: "user", name: "合成倉庫人員", isActive: true };
const pendingCodes = new Set<string>();
const testSecret = "synthetic-admin-line-test-secret-not-production";
function signed(payload: Record<string, unknown>) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", testSecret).update(`admin-line-state-v1:${encoded}`).digest("base64url");
  return `${ADMIN_LINE_STATE_PREFIX}${encoded}.${sig}`;
}
function decode(state: string) { return JSON.parse(Buffer.from(state.slice(ADMIN_LINE_STATE_PREFIX.length).split(".")[0], "base64url").toString("utf8")); }
function jar(response: globalThis.Response) { return response.headers.getSetCookie().map(c => c.split(";")[0]).join("; "); }
function sessionCookie(response: globalThis.Response) { return response.headers.getSetCookie().find(c => c.startsWith(`${COOKIE_NAME}=`)); }
async function request(path: string, cookie?: string, headers: Record<string, string> = {}) {
  // Node fetch normalizes Host to its loopback destination; explicit HTTP preserves edge headers.
  return new Promise<globalThis.Response>((resolve, reject) => {
    const req = httpRequest(base + path, { headers: { host: "run-piggy.com", "x-forwarded-proto": "https", ...(cookie ? { cookie } : {}), ...headers } }, res => {
      const chunks: Buffer[] = [];
      res.on("data", chunk => chunks.push(Buffer.from(chunk)));
      res.on("end", () => {
        const responseHeaders = new Headers();
        for (const [key, value] of Object.entries(res.headers)) {
          if (Array.isArray(value)) value.forEach(item => responseHeaders.append(key, item));
          else if (value !== undefined) responseHeaders.append(key, value);
        }
        resolve(new Response(Buffer.concat(chunks), { status: res.statusCode, headers: responseHeaders }));
      });
    });
    req.on("error", reject); req.end();
  });
}
async function start(headers: Record<string, string> = {}) {
  const response = await request("/api/admin/line/start", undefined, headers);
  const authorize = new URL(response.headers.get("location")!);
  return { response, authorize, state: authorize.searchParams.get("state")!, cookie: jar(response) };
}
async function authorize(flow: Awaited<ReturnType<typeof start>>) {
  // Actual local HTTP fake authorization server. Never contact access.line.me.
  const response = await localFetch(providerBase + flow.authorize.pathname + flow.authorize.search, { redirect: "manual" });
  const callback = new URL(response.headers.get("location")!);
  return callback.pathname + callback.search;
}
async function complete(flow: Awaited<ReturnType<typeof start>>) { return request(await authorize(flow), flow.cookie); }
async function listen(app: express.Express) {
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  return { server, base: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
}
beforeAll(async () => {
  const fakeLine = express();
  fakeLine.use(express.urlencoded({ extended: false }));
  fakeLine.get("/oauth2/v2.1/authorize", (req, res) => {
    expect(req.query.redirect_uri).toBe(ADMIN_LINE_CALLBACK);
    expect(req.query.disable_auto_login).toBe("true");
    expect(req.query.response_type).toBe("code");
    const callback = new URL(ADMIN_LINE_CALLBACK);
    callback.searchParams.set("state", String(req.query.state));
    if (providerError) { callback.searchParams.set("error", providerError); callback.searchParams.set("error_description", "Do not reflect this description or https://evil.invalid"); }
    else { const code = crypto.randomUUID(); pendingCodes.add(code); callback.searchParams.set("code", code); }
    res.redirect(callback.toString());
  });
  fakeLine.post("/oauth2/v2.1/token", (req, res) => {
    tokenCalls++;
    expect(req.body.redirect_uri).toBe(ADMIN_LINE_CALLBACK);
    expect(req.body.client_id).toBe("synthetic-channel");
    expect(req.body.client_secret).toBe("synthetic-channel-secret");
    if (tokenFailure || !pendingCodes.delete(req.body.code)) return res.status(400).json({ error: "invalid_grant" });
    return res.json({ access_token: "synthetic-provider-token", token_type: "Bearer" });
  });
  fakeLine.get("/v2/profile", (req, res) => {
    profileCalls++;
    expect(req.get("authorization")).toBe("Bearer synthetic-provider-token");
    if (profileFailure) return res.sendStatus(403);
    return res.json({ userId: subject, displayName: "Provider display name must not modify identity" });
  });
  ({ server: providerServer, base: providerBase } = await listen(fakeLine));
  // Execute the real token-exchange transport and profile fetch against an HTTP fake.
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
    const value = input instanceof Request ? input.url : String(input);
    const url = new URL(value);
    if (url.origin === "https://api.line.me") return localFetch(providerBase + url.pathname + url.search, init);
    return localFetch(input, init);
  });
  const app = express();
  app.get("/api/admin/line/start", adminLineStartHandler);
  app.use(lineCallbackRouter); // Actual shared callback dispatcher, not a directly invoked handler.
  ({ server: appServer, base } = await listen(app));
});
afterAll(async () => {
  vi.unstubAllGlobals();
  for (const server of [appServer, providerServer]) { server?.closeAllConnections(); await new Promise<void>(resolve => server?.close(() => resolve())); }
});
beforeEach(() => {
  vi.clearAllMocks(); rows.clear(); pendingCodes.clear(); tokenCalls = profileCalls = 0;
  subject = "U-management-synthetic"; providerError = ""; tokenFailure = profileFailure = false;
  mocks.getSettingByKey.mockImplementation(async (key: string) => ({ value: key === "line_channel_id" ? "synthetic-channel" : "synthetic-channel-secret" }));
  mocks.getUserByExternalIdentity.mockResolvedValue({ ...actor });
  mocks.getUserByLineId.mockResolvedValue({ ...actor });
  mocks.getUserById.mockResolvedValue({ ...actor });
  mocks.getUserPermissions.mockResolvedValue(["warehouse_scan", "warehouse_scope:12"]);
  mocks.getAppOAuthState.mockResolvedValue(null);
  mocks.getDb.mockResolvedValue({
    insert: () => ({ values: async (value: Omit<Row, "id">) => { rows.set(value.stateHash, { ...value, id: rows.size + 1 }); } }),
    update: () => ({ set: (change: { consumedAt: Date }) => ({ where: (condition: any) => ({ returning: async () => {
      // Evaluate the real Drizzle predicate's parameters and enforce atomic CAS in the local store.
      const query = dialect.sqlToQuery(condition);
      expect(query.sql).toContain('"app_oauth_handoffs"."consumedAt" is null');
      const [stateHash, provider, intent, redirectUri, expiresAfter] = query.params as [string, string, string, string, string];
      expect([provider, intent, redirectUri]).toEqual(["line", "admin_web_login", "/admin"]);
      const row = rows.get(stateHash);
      if (!row || row.consumedAt || row.provider !== provider || row.intent !== intent || row.redirectUri !== redirectUri || row.expiresAt <= new Date(expiresAfter)) return [];
      row.consumedAt = change.consumedAt;
      return [{ id: row.id }];
    } }) }) }),
  });
});
function noIdentityWrites() {
  expect(mocks.upsertUser).not.toHaveBeenCalled(); expect(mocks.linkLineAccount).not.toHaveBeenCalled(); expect(mocks.updateUserProfile).not.toHaveBeenCalled();
}

describe("admin LINE true local HTTP flow with fake external provider", () => {
  it("starts only fixed LINE authorization with fresh server nonce, short signed state and host-only hardened cookie", async () => {
    const a = await start(), b = await start();
    expect(a.response.status).toBe(302);
    expect(a.authorize.origin + a.authorize.pathname).toBe("https://access.line.me/oauth2/v2.1/authorize");
    expect(a.authorize.searchParams.get("redirect_uri")).toBe(ADMIN_LINE_CALLBACK);
    expect(a.authorize.searchParams.get("disable_auto_login")).toBe("true");
    expect(a.state.startsWith("admin_")).toBe(true); expect(a.state).not.toBe(b.state); expect(a.cookie).not.toBe(b.cookie);
    const cookie = a.response.headers.getSetCookie()[0];
    expect(cookie).toContain(`${ADMIN_LINE_NONCE_COOKIE}=`); expect(cookie).toContain("HttpOnly"); expect(cookie).toContain("Secure"); expect(cookie).toContain("SameSite=Lax"); expect(cookie).toContain("Path=/"); expect(cookie).toContain("Max-Age=600"); expect(cookie).not.toContain("Domain=");
    const payload = decode(a.state);
    expect(payload).toMatchObject({ v: 1, flow: "admin_line" }); expect(payload.origin).toBeUndefined(); expect(payload.expiresAt - Date.now()).toBeLessThanOrEqual(600000);
    expect(a.state).not.toContain(a.cookie.split("=")[1]);
    expect(a.response.headers.get("cache-control")).toBe("no-store, private"); expect(a.response.headers.get("referrer-policy")).toBe("no-referrer");
    expect([...rows.values()][0]).toMatchObject({ provider: "line", intent: "admin_web_login", redirectUri: "/admin" });
    expect([...rows.values()][0].codeHash).toMatch(/^[a-f0-9]{64}$/); // Excluded from native NULL-codeHash lookup.
  });
  it("completes inside the same cookie session for scoped warehouse role=user and signs the existing SDK cookie", async () => {
    const flow = await start(), response = await complete(flow);
    expect(response.headers.get("location")).toBe("/admin/warehouse-scan");
    expect(tokenCalls).toBe(1); expect(profileCalls).toBe(1);
    const cookie = sessionCookie(response)!; expect(cookie).toBeDefined(); expect(cookie).toContain("HttpOnly"); expect(cookie).toContain("Secure");
    const token = decodeURIComponent(cookie.split(";")[0].slice(COOKIE_NAME.length + 1));
    expect(await sdk.verifySession(token)).toEqual({ openId: actor.openId, name: actor.name });
    expect(response.headers.getSetCookie().some(c => c.startsWith(`${ADMIN_LINE_NONCE_COOKIE}=;`))).toBe(true);
    expect(mocks.getUserByExternalIdentity).toHaveBeenCalledWith("line", subject); noIdentityWrites();
    expect(response.headers.get("location")).not.toMatch(/token|piggy:|https:/);
  });
  it("allows existing active admin and legacy LINE identity without auto-linking", async () => {
    mocks.getUserByExternalIdentity.mockResolvedValue(null);
    mocks.getUserByLineId.mockResolvedValue({ ...actor, role: "admin" }); mocks.getUserPermissions.mockResolvedValue([]);
    const response = await complete(await start()); expect(response.headers.get("location")).toBe("/admin"); expect(sessionCookie(response)).toBeDefined(); noIdentityWrites();
  });
  it.each(["ordinary member", "scope only", "unknown identity", "inactive management", "identity conflict"])("denies %s without registration, linking, or session", async kind => {
    if (kind === "ordinary member") mocks.getUserPermissions.mockResolvedValue([]);
    if (kind === "scope only") mocks.getUserPermissions.mockResolvedValue(["warehouse_scope:12"]);
    if (kind === "unknown identity") { mocks.getUserByExternalIdentity.mockResolvedValue(null); mocks.getUserByLineId.mockResolvedValue(null); }
    if (kind === "inactive management") { mocks.getUserByExternalIdentity.mockResolvedValue({ ...actor, isActive: false }); mocks.getUserByLineId.mockResolvedValue({ ...actor, isActive: false }); }
    if (kind === "identity conflict") mocks.getUserByLineId.mockResolvedValue({ ...actor, id: 82 });
    const response = await complete(await start());
    expect(response.headers.get("location")).toBe(`/admin?line_error=${kind === "identity conflict" ? "identity_conflict" : "permission_denied"}`);
    expect(sessionCookie(response)).toBeUndefined(); noIdentityWrites();
  });
  it.each(["ACCESS_DENIED", "access_denied", "SERVER_ERROR"])("handles fake provider cancellation/error %s locally and consumes transaction", async error => {
    providerError = error; const flow = await start(), path = await authorize(flow), response = await request(path, flow.cookie);
    expect(response.headers.get("location")).toBe(`/admin?line_error=${error.toLowerCase() === "access_denied" ? "cancelled" : "provider_rejected"}`);
    expect((await request(path, flow.cookie)).headers.get("location")).toBe("/admin?line_error=state_used_or_expired");
    expect(tokenCalls).toBe(0); expect(sessionCookie(response)).toBeUndefined(); noIdentityWrites();
  });
  it("rejects replay including concurrent identical HTTP callbacks with copied original cookies", async () => {
    const flow = await start(), path = await authorize(flow);
    const results = await Promise.all([request(path, flow.cookie), request(path, flow.cookie)]);
    expect(results.map(r => r.headers.get("location")).sort()).toEqual(["/admin/warehouse-scan", "/admin?line_error=state_used_or_expired"].sort());
    expect(tokenCalls).toBe(1); expect(profileCalls).toBe(1);
    expect((await request(path, flow.cookie)).headers.get("location")).toBe("/admin?line_error=state_used_or_expired");
  });
  it("rejects missing cookie, other browser nonce, wrong signature, missing/duplicate state, and duplicate nonce cookies before provider calls", async () => {
    const flow = await start(), other = await start(), path = await authorize(flow);
    const wrongState = flow.state.slice(0, -5) + "abcde";
    const cases: Array<[string, string | undefined, string]> = [
      [path, undefined, "missing_nonce"], [path, other.cookie, "invalid_state"],
      [`/api/line/callback?state=${encodeURIComponent(wrongState)}&code=fake`, flow.cookie, "invalid_state"],
      ["/api/line/callback?code=fake", flow.cookie, "invalid_state"],
      [`${path}&state=login_fake`, flow.cookie, "invalid_state"],
      [path, `${flow.cookie}; ${flow.cookie}`, "missing_nonce"],
    ];
    for (const [url, cookie, error] of cases) { const response = await request(url, cookie); expect(response.headers.get("location")).toBe(`/admin?line_error=${error}`); expect(sessionCookie(response)).toBeUndefined(); }
    expect(tokenCalls).toBe(0); expect(mocks.getUserByExternalIdentity).not.toHaveBeenCalled(); noIdentityWrites();
  });
  it("rejects correctly signed but expired state before consuming row or calling provider", async () => {
    const flow = await start(), payload = decode(flow.state); payload.expiresAt = Date.now() - 1000;
    const response = await request(`/api/line/callback?state=${encodeURIComponent(signed(payload))}&code=synthetic`, flow.cookie);
    expect(response.headers.get("location")).toBe("/admin?line_error=state_expired"); expect(tokenCalls).toBe(0);
  });
  it("rejects database-expired state even while signature and nonce remain valid", async () => {
    const flow = await start(); [...rows.values()][0].expiresAt = new Date(Date.now() - 1000);
    expect((await complete(flow)).headers.get("location")).toBe("/admin?line_error=state_used_or_expired"); expect(tokenCalls).toBe(0);
  });
  it.each([
    { host: "evil.invalid" }, { origin: "https://evil.invalid" }, { "x-forwarded-proto": "http" },
    { "sec-fetch-site": "cross-site" }, { referer: "https://evil.invalid/admin" },
    { host: "run-piggy.com.evil.invalid", "x-forwarded-host": "run-piggy.com" },
  ])("rejects foreign start context %j before DB or provider calls", async headers => {
    const response = await request("/api/admin/line/start", undefined, headers);
    expect(response.headers.get("location")).toBe("/admin?line_error=untrusted_origin"); expect(mocks.getDb).not.toHaveBeenCalled(); expect(mocks.getSettingByKey).not.toHaveBeenCalled();
    expect(response.headers.getSetCookie()).toEqual([]);
  });
  it("ignores forwarded-host spoofing and refuses client-provided origin or return URL", async () => {
    const ok = await start({ "x-forwarded-host": "evil.invalid", origin: "https://run-piggy.com", "sec-fetch-site": "same-origin" }); expect(ok.authorize.searchParams.get("redirect_uri")).toBe(ADMIN_LINE_CALLBACK);
    const bad = await request("/api/admin/line/start?origin=https://evil.invalid&redirect_uri=https://evil.invalid");
    expect(bad.headers.get("location")).toBe("/admin?line_error=invalid_request");
  });
  it("rejects a valid callback on foreign Host/Origin before nonce consume or token exchange", async () => {
    const flow = await start(), path = await authorize(flow);
    for (const headers of [{ host: "evil.invalid" }, { origin: "https://evil.invalid" }]) {
      const response = await request(path, flow.cookie, headers); expect(response.headers.get("location")).toBe("/admin?line_error=untrusted_origin");
    }
    expect(tokenCalls).toBe(0); expect([...rows.values()][0].consumedAt).toBeUndefined();
  });
  it.each(["token", "profile"])("fails closed on fake provider %s failure, no response/token leak", async kind => {
    tokenFailure = kind === "token"; profileFailure = kind === "profile";
    const response = await complete(await start()); expect(response.headers.get("location")).toBe(`/admin?line_error=${kind}_failed`); expect(sessionCookie(response)).toBeUndefined(); noIdentityWrites();
  });
  it("fails closed when settings or durable persistence is unavailable", async () => {
    mocks.getSettingByKey.mockResolvedValue(null);
    expect((await request("/api/admin/line/start")).headers.get("location")).toBe("/admin?line_error=not_configured");
    mocks.getSettingByKey.mockResolvedValue({ value: "synthetic" }); mocks.getDb.mockResolvedValue(null);
    const response = await request("/api/admin/line/start"); expect(response.headers.get("location")).toBe("/admin?line_error=unavailable"); expect(response.headers.getSetCookie()).toEqual([]);
  });
  it("preserves regular public member login and native app callback dispatch when no admin nonce exists", async () => {
    const origin = "https://run-piggy.com";
    const state = `login_${Buffer.from(JSON.stringify({ origin })).toString("base64")}_${Date.now()}`;
    const code = crypto.randomUUID(); pendingCodes.add(code);
    mocks.getUserById.mockResolvedValue({ ...actor, role: "user" });
    const response = await request(`/api/line/callback?code=${code}&state=${encodeURIComponent(state)}`);
    expect(response.headers.get("location")).toBe("/dashboard"); expect(sessionCookie(response)).toBeDefined(); expect(mocks.linkLineAccount).toHaveBeenCalledOnce();
    const native = await request("/api/line/callback?state=app_synthetic-state&code=fake");
    expect(mocks.getAppOAuthState).toHaveBeenCalledWith("synthetic-state"); expect(native.headers.get("location")).toContain("com.runpiggy.client://auth/complete");
  });
});
