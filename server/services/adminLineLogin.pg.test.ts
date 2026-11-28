import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, request as httpRequest, type Server } from "node:http";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import express from "express";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { appOAuthHandoffs } from "../../drizzle/schema";
import { COOKIE_NAME } from "../../shared/const";

// Opt in with STATUS_LOCAL_PG_QA=1 (the runner's exact disposable database),
// or PIGGY_LOCAL_PG17_BIN=/absolute/local/bin (a new socket-only owned cluster).
// No DATABASE_URL, PG* connection defaults, application settings or real LINE.
const enabled = process.env.STATUS_LOCAL_PG_QA === "1" || Boolean(process.env.PIGGY_LOCAL_PG17_BIN);
const mocks = vi.hoisted(() => ({
  getDb: vi.fn(), getSettingByKey: vi.fn(), getUserByExternalIdentity: vi.fn(),
  getUserByLineId: vi.fn(), getUserPermissions: vi.fn(),
  linkLineAccount: vi.fn(), upsertUser: vi.fn(), updateUserProfile: vi.fn(),
  issueAppTokens: vi.fn(() => { throw new Error("NATIVE_TOKEN_ISSUANCE_FORBIDDEN"); }),
}));
vi.mock("../db", () => mocks);
vi.mock("../db/system", () => ({ getUserPermissions: mocks.getUserPermissions }));
vi.mock("../_core/env", () => ({ ENV: { cookieSecret: "synthetic-admin-line-pg-only-secret", isProduction: false } }));
vi.mock("./appAuth", () => ({ issueAppTokens: mocks.issueAppTokens }));
import { adminLineStartHandler, ADMIN_LINE_CALLBACK, ADMIN_LINE_NONCE_COOKIE, ADMIN_LINE_STATE_PREFIX } from "./adminLineLogin";
import { lineCallbackRouter } from "../lineCallback";
import { completeAppOAuthState, createAppOAuthState, getAppOAuthState } from "./appOAuthHandoff";
import { sdk } from "../_core/sdk";

const actor = { id: 9181, openId: "synthetic-pg-management-9181", role: "user", name: "Synthetic scoped manager", isActive: true };
const schemaName = `admin_line_pg_${crypto.randomBytes(8).toString("hex")}`;
const localFetch = globalThis.fetch; // testIsolation already prohibits external HTTP.
const queries: string[] = []; // SQL shapes only; do not log states/codes/cookies.
const pendingCodes = new Set<string>();
let pool: Pool | undefined;
let ownedRoot = "", tools = "", schemaCreated = false;
let appServer: Server | undefined, providerServer: Server | undefined;
let base = "", providerBase = "", providerError = "";
let tokenCalls = 0, profileCalls = 0;
const sha256 = (value: string) => crypto.createHash("sha256").update(value).digest("hex");
const pg = (command: string, args: string[]) => execFileSync(join(tools, command), args, {
  env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8" }, encoding: "utf8", timeout: 30000,
});
async function listen(app: express.Express) {
  const server = createServer(app);
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  return { server, base: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
}
async function closeServer(server: Server | undefined) {
  if (!server) return;
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
async function cleanup() {
  vi.unstubAllGlobals();
  try {
    const servers = [appServer, providerServer];
    appServer = providerServer = undefined;
    await Promise.all(servers.map(closeServer));
  } finally {
    try {
      if (pool) {
        try { if (schemaCreated) await pool.query(`DROP SCHEMA "${schemaName}" CASCADE`); }
        finally { await pool.end(); pool = undefined; schemaCreated = false; }
      }
    } finally {
      if (ownedRoot) {
        // Never remove a running data directory; pg_ctl failure is a test failure.
        if (existsSync(join(ownedRoot, "data/postmaster.pid"))) pg("pg_ctl", ["-D", join(ownedRoot, "data"), "-m", "fast", "-w", "stop"]);
        if (existsSync(join(ownedRoot, "data/postmaster.pid"))) throw new Error("OWNED_ADMIN_LINE_PG_STILL_RUNNING");
        rmSync(ownedRoot, { recursive: true, force: true });
        console.log("ADMIN_LINE_PG17_OWNED_STOPPED_AND_REMOVED");
        ownedRoot = "";
      }
    }
  }
}
async function request(path: string, cookie?: string) {
  return new Promise<globalThis.Response>((resolve, reject) => {
    const req = httpRequest(base + path, { headers: {
      host: "run-piggy.com", "x-forwarded-proto": "https", ...(cookie ? { cookie } : {}),
    } }, res => {
      const chunks: Buffer[] = [];
      res.on("data", chunk => chunks.push(Buffer.from(chunk)));
      res.on("end", () => {
        const headers = new Headers();
        for (const [key, value] of Object.entries(res.headers)) {
          if (Array.isArray(value)) value.forEach(item => headers.append(key, item));
          else if (value !== undefined) headers.append(key, value);
        }
        resolve(new Response(Buffer.concat(chunks), { status: res.statusCode, headers }));
      });
    });
    req.setTimeout(15000, () => req.destroy(new Error("LOCAL_HTTP_TIMEOUT")));
    req.on("error", reject); req.end();
  });
}
async function start() {
  const response = await request("/api/admin/line/start");
  expect(response.status).toBe(302);
  const authorize = new URL(response.headers.get("location")!);
  expect(authorize.origin).toBe("https://access.line.me");
  const state = authorize.searchParams.get("state")!;
  expect(state.startsWith(ADMIN_LINE_STATE_PREFIX)).toBe(true);
  const cookie = response.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  expect(cookie).toContain(`${ADMIN_LINE_NONCE_COOKIE}=`);
  return { response, authorize, state, cookie };
}
async function authorize(flow: Awaited<ReturnType<typeof start>>) {
  const response = await localFetch(providerBase + flow.authorize.pathname + flow.authorize.search, { redirect: "manual" });
  expect(response.status).toBe(302);
  const callback = new URL(response.headers.get("location")!);
  expect(callback.origin + callback.pathname).toBe(ADMIN_LINE_CALLBACK);
  return callback.pathname + callback.search;
}
function sessionCookie(response: globalThis.Response) {
  return response.headers.getSetCookie().find(value => value.startsWith(`${COOKIE_NAME}=`));
}
async function stateRow(state: string) {
  return (await pool!.query('SELECT * FROM app_oauth_handoffs WHERE "stateHash"=$1', [sha256(state)])).rows[0];
}
function noIdentityWrites() {
  expect(mocks.linkLineAccount).not.toHaveBeenCalled();
  expect(mocks.upsertUser).not.toHaveBeenCalled();
  expect(mocks.updateUserProfile).not.toHaveBeenCalled();
  expect(mocks.issueAppTokens).not.toHaveBeenCalled();
}

describe.skipIf(!enabled)("opt-in PG17.9 actual admin LINE HTTP / Drizzle state store", () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL) throw new Error("FORMAL_DATABASE_URL_FORBIDDEN");
    try {
      const options = `-c search_path=${schemaName} -c statement_timeout=10000 -c lock_timeout=8000`;
      if (process.env.STATUS_LOCAL_PG_QA === "1") {
        pool = new Pool({ host: "127.0.0.1", port: 55627, user: "ubuntu", database: "status_synthetic", password: "", ssl: false,
          max: 6, connectionTimeoutMillis: 2000, application_name: schemaName, options });
        const info = (await pool.query("SELECT current_database() AS db,current_user AS usr,host(inet_server_addr()) AS host,inet_server_port() AS port,current_setting('server_version_num')::int AS version")).rows[0];
        expect(info).toEqual({ db: "status_synthetic", usr: "ubuntu", host: "127.0.0.1", port: 55627, version: 170009 });
      } else {
        tools = process.env.PIGGY_LOCAL_PG17_BIN ?? "";
        if (!isAbsolute(tools)) throw new Error("ABSOLUTE_LOCAL_PG17_BINARY_DIRECTORY_REQUIRED");
        expect(pg("postgres", ["--version"]).trim()).toBe("postgres (PostgreSQL) 17.9");
        ownedRoot = mkdtempSync(join(tmpdir(), "piggy-admin-line-pg17-"));
        mkdirSync(join(ownedRoot, "socket"), { mode: 0o700 });
        pg("initdb", ["-D", join(ownedRoot, "data"), "-U", "ubuntu", "-A", "trust", "--no-locale", "--encoding=UTF8"]);
        pg("pg_ctl", ["-D", join(ownedRoot, "data"), "-l", join(ownedRoot, "postgres.log"), "-o", `-k ${ownedRoot}/socket -p 55628 -c listen_addresses=''`, "-w", "start"]);
        pool = new Pool({ host: join(ownedRoot, "socket"), port: 55628, user: "ubuntu", database: "postgres", password: "", ssl: false,
          max: 6, connectionTimeoutMillis: 2000, application_name: schemaName, options });
        expect((await pool.query("SHOW listen_addresses")).rows[0].listen_addresses).toBe("");
      }
      expect((await pool.query("SHOW server_version")).rows[0].server_version).toBe("17.9");
      await pool.query(`CREATE SCHEMA "${schemaName}"`); schemaCreated = true;
      // Disposable fixture only, matching the existing table's columns/types/defaults.
      await pool.query(`CREATE TABLE app_oauth_handoffs (
        id serial PRIMARY KEY, provider varchar(16) NOT NULL,
        "stateHash" varchar(64) NOT NULL UNIQUE, "codeHash" varchar(64) UNIQUE,
        "redirectUri" varchar(256) NOT NULL, "deviceName" varchar(128), "refCode" varchar(32),
        intent varchar(24) NOT NULL DEFAULT 'login', "initiatorUserId" integer,
        "oauthVerifier" varchar(256), "oauthNonce" varchar(256), "userId" integer,
        "expiresAt" timestamp NOT NULL, "consumedAt" timestamp, "createdAt" timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE synthetic_consumptions (handoff_id integer NOT NULL);
      CREATE FUNCTION synthetic_record_consumption() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF OLD."consumedAt" IS NULL AND NEW."consumedAt" IS NOT NULL THEN
          INSERT INTO synthetic_consumptions(handoff_id) VALUES(NEW.id);
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER synthetic_consumption AFTER UPDATE ON app_oauth_handoffs
        FOR EACH ROW EXECUTE FUNCTION synthetic_record_consumption()`);
      const columns = (await pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name='app_oauth_handoffs' ORDER BY ordinal_position", [schemaName])).rows.map(row => row.column_name);
      expect(columns).toEqual(getTableConfig(appOAuthHandoffs).columns.map(column => column.name));
      // getDb alone is redirected: production insert/update/select and RETURNING execute in PostgreSQL.
      mocks.getDb.mockResolvedValue(drizzle(pool, { logger: { logQuery(query) { queries.push(query); } } }));
      const fakeLineProvider = express();
      fakeLineProvider.use(express.urlencoded({ extended: false }));
      fakeLineProvider.get("/oauth2/v2.1/authorize", (req, res) => {
        expect(req.query.redirect_uri).toBe(ADMIN_LINE_CALLBACK);
        expect(req.query.response_type).toBe("code");
        expect(req.query.disable_auto_login).toBe("true");
        const callback = new URL(ADMIN_LINE_CALLBACK);
        callback.searchParams.set("state", String(req.query.state));
        if (providerError) callback.searchParams.set("error", providerError);
        else { const code = crypto.randomUUID(); pendingCodes.add(code); callback.searchParams.set("code", code); }
        res.redirect(callback.toString());
      });
      fakeLineProvider.post("/oauth2/v2.1/token", (req, res) => {
        tokenCalls++;
        expect(req.body.redirect_uri).toBe(ADMIN_LINE_CALLBACK);
        expect(req.body.client_id).toBe("synthetic-pg-channel");
        expect(req.body.client_secret).toBe("synthetic-pg-channel-secret");
        if (!pendingCodes.delete(req.body.code)) return res.status(400).json({ error: "invalid_grant" });
        return res.json({ access_token: "synthetic-pg-provider-token", token_type: "Bearer" });
      });
      fakeLineProvider.get("/v2/profile", (req, res) => {
        profileCalls++;
        expect(req.get("authorization")).toBe("Bearer synthetic-pg-provider-token");
        res.json({ userId: "U-synthetic-pg-manager", displayName: "Must not update stored identity" });
      });
      ({ server: providerServer, base: providerBase } = await listen(fakeLineProvider));
      vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.origin === "https://api.line.me" && ["/oauth2/v2.1/token", "/v2/profile"].includes(url.pathname)) return localFetch(providerBase + url.pathname + url.search, init);
        return localFetch(input, init); // non-loopback still blocked by testIsolation
      });
      const app = express();
      app.get("/api/admin/line/start", adminLineStartHandler);
      app.use(lineCallbackRouter);
      ({ server: appServer, base } = await listen(app));
      console.log("ADMIN_LINE_PG17_ISOLATED", JSON.stringify({ version: "17.9", mode: ownedRoot ? "owned-unix-socket:55628" : "runner-local:55627/status_synthetic", schema: schemaName, syntheticOnly: true }));
    } catch (error) { await cleanup(); throw error; }
  }, 30000);
  afterAll(async () => { await cleanup(); }, 30000);
  beforeEach(async () => {
    vi.clearAllMocks();
    await pool!.query("TRUNCATE app_oauth_handoffs, synthetic_consumptions RESTART IDENTITY");
    queries.length = 0; pendingCodes.clear(); providerError = ""; tokenCalls = profileCalls = 0;
    mocks.getSettingByKey.mockImplementation(async (key: string) => ({ value: key === "line_channel_id" ? "synthetic-pg-channel" : "synthetic-pg-channel-secret" }));
    mocks.getUserByExternalIdentity.mockResolvedValue({ ...actor });
    mocks.getUserByLineId.mockResolvedValue({ ...actor });
    mocks.getUserPermissions.mockResolvedValue(["warehouse_scan", "warehouse_scope:12"]);
  });

  it("records a hashed admin reservation; actual generic native get/complete exclude its non-null codeHash", async () => {
    const flow = await start();
    const row = await stateRow(flow.state);
    expect(row).toMatchObject({ stateHash: sha256(flow.state), provider: "line", intent: "admin_web_login", redirectUri: "/admin", consumedAt: null, userId: null });
    expect(row.codeHash).toMatch(/^[a-f0-9]{64}$/);
    expect(row.expiresAt.getTime() - Date.now()).toBeGreaterThan(590000);
    expect(row.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(600000);
    expect(JSON.stringify(row)).not.toContain(flow.state);
    expect(await getAppOAuthState(flow.state)).toBeNull();
    await expect(completeAppOAuthState({ provider: "line", state: flow.state, userId: actor.id })).rejects.toThrow("登入狀態無效或已過期");
    expect(await stateRow(flow.state)).toEqual(row);
    // Causal control: unchanged admin namespace becomes visible to generic get
    // only if its reserved codeHash is cleared; restore before any callback.
    try {
      await pool!.query('UPDATE app_oauth_handoffs SET "codeHash"=NULL WHERE id=$1', [row.id]);
      expect(await getAppOAuthState(flow.state)).toMatchObject({ id: row.id, intent: "admin_web_login", codeHash: null });
    } finally {
      await pool!.query('UPDATE app_oauth_handoffs SET "codeHash"=$1 WHERE id=$2', [row.codeHash, row.id]);
    }
    expect(await getAppOAuthState(flow.state)).toBeNull();
    // Positive control: native helpers really read this same database, not mocked null.
    const nativeState = await createAppOAuthState({ provider: "line", redirectUri: "com.runpiggy.client://auth/complete" });
    expect(await getAppOAuthState(nativeState)).toMatchObject({ intent: "login", codeHash: null });
    expect(queries.filter(sql => sql.startsWith("select")).every(sql => sql.includes('"app_oauth_handoffs"."codeHash" is null'))).toBe(true);
    expect(tokenCalls).toBe(0); noIdentityWrites();
  });

  it("two truly overlapping UPDATE RETURNING callbacks consume exactly once and issue exactly one verified session", async () => {
    const flow = await start(), path = await authorize(flow);
    const blocker = await pool!.connect();
    let callbacks: Promise<globalThis.Response[]> | undefined;
    queries.length = 0;
    try {
      await blocker.query("BEGIN");
      await blocker.query('SELECT id FROM app_oauth_handoffs WHERE "stateHash"=$1 FOR UPDATE', [sha256(flow.state)]);
      callbacks = Promise.all([request(path, flow.cookie), request(path, flow.cookie)]);
      // Assert both real PostgreSQL backends are waiting for the held row lock.
      let blocked = 0;
      const deadline = Date.now() + 4000;
      while (Date.now() < deadline) {
        blocked = Number((await pool!.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock' AND query ILIKE 'update %app_oauth_handoffs%'", [schemaName])).rows[0].n);
        if (blocked === 2) break;
        await new Promise(resolve => setTimeout(resolve, 15));
      }
      expect(blocked).toBe(2);
      await blocker.query("COMMIT");
      const results = await callbacks;
      expect(results.map(response => response.headers.get("location")).sort()).toEqual(["/admin/warehouse-scan", "/admin?line_error=state_used_or_expired"].sort());
      const sessions = results.map(sessionCookie).filter((value): value is string => Boolean(value));
      expect(sessions).toHaveLength(1);
      expect(sessions[0]).toContain("HttpOnly"); expect(sessions[0]).toContain("Secure");
      const jwt = decodeURIComponent(sessions[0].split(";")[0].slice(COOKIE_NAME.length + 1));
      expect(await sdk.verifySession(jwt)).toEqual({ openId: actor.openId, name: actor.name });
      expect(results.every(response => response.headers.getSetCookie().some(value => value.startsWith(`${ADMIN_LINE_NONCE_COOKIE}=;`)))).toBe(true);
      expect(queries).toHaveLength(2); // consume is one UPDATE each, never SELECT-then-UPDATE.
      for (const sql of queries) {
        expect(sql).toMatch(/^update "app_oauth_handoffs" set .* returning "id"$/);
        expect(sql).toContain('"app_oauth_handoffs"."consumedAt" is null');
      }
      expect((await pool!.query("SELECT * FROM synthetic_consumptions")).rowCount).toBe(1);
      expect((await stateRow(flow.state)).consumedAt).toBeInstanceOf(Date);
      expect(tokenCalls).toBe(1); expect(profileCalls).toBe(1);
      expect((await request(path, flow.cookie)).headers.get("location")).toBe("/admin?line_error=state_used_or_expired");
      expect(tokenCalls).toBe(1); noIdentityWrites();
      console.log("ADMIN_LINE_PG17_CONCURRENCY", JSON.stringify({ blockedUpdateBackends: blocked, updateReturningStatements: 2, committedConsumptions: 1, sessions: 1, denied: 1, providerTokenCalls: tokenCalls }));
    } finally {
      await blocker.query("ROLLBACK"); blocker.release();
      if (callbacks) await callbacks; // settle requests before cleanup, including failed assertions
    }
  }, 15000);

  it("keeps real signed-state and nonce checks; invalid HTTP callbacks never reach SQL consume", async () => {
    const flow = await start(), other = await start(), path = await authorize(flow);
    const row = await stateRow(flow.state);
    const [payload, signature] = flow.state.slice(ADMIN_LINE_STATE_PREFIX.length).split(".");
    const tampered = `${ADMIN_LINE_STATE_PREFIX}${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
    queries.length = 0;
    for (const [url, cookie, error] of [
      [path, undefined, "missing_nonce"], [path, other.cookie, "invalid_state"],
      [path, `${flow.cookie}; ${flow.cookie}`, "missing_nonce"],
      [`/api/line/callback?state=${encodeURIComponent(tampered)}&code=synthetic`, flow.cookie, "invalid_state"],
    ] as const) {
      const response = await request(url, cookie);
      expect(response.headers.get("location")).toBe(`/admin?line_error=${error}`);
      expect(sessionCookie(response)).toBeUndefined();
    }
    expect(queries).toEqual([]); expect(await stateRow(flow.state)).toEqual(row);
    expect(tokenCalls).toBe(0); noIdentityWrites();
  });

  it.each([
    ["provider", "'google'"], ["intent", "'login'"], ["redirectUri", "'/dashboard'"],
    ["expiresAt", "now() - interval '1 second'"], ["consumedAt", "now()"],
  ])("actual SQL denies valid signed/nonce state when stored %s differs or is stale", async (column, value) => {
    const flow = await start(), path = await authorize(flow);
    await pool!.query(`UPDATE app_oauth_handoffs SET "${column}"=${value} WHERE "stateHash"=$1`, [sha256(flow.state)]);
    const before = await stateRow(flow.state);
    queries.length = 0;
    const response = await request(path, flow.cookie);
    expect(response.headers.get("location")).toBe("/admin?line_error=state_used_or_expired");
    expect(sessionCookie(response)).toBeUndefined(); expect(tokenCalls).toBe(0);
    expect(await stateRow(flow.state)).toEqual(before);
    expect(queries).toHaveLength(1); expect(queries[0]).toMatch(/^update .* returning "id"$/);
    noIdentityWrites();
  });

  it("consumes provider cancellation durably before provider calls and denies its replay", async () => {
    providerError = "ACCESS_DENIED";
    const flow = await start(), path = await authorize(flow);
    const response = await request(path, flow.cookie);
    expect(response.headers.get("location")).toBe("/admin?line_error=cancelled");
    expect((await stateRow(flow.state)).consumedAt).toBeInstanceOf(Date);
    expect((await request(path, flow.cookie)).headers.get("location")).toBe("/admin?line_error=state_used_or_expired");
    expect((await pool!.query("SELECT * FROM synthetic_consumptions")).rowCount).toBe(1);
    expect(tokenCalls).toBe(0); expect(profileCalls).toBe(0); noIdentityWrites();
  });
});
