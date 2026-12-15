import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const ROOT = "/home/ubuntu/reports/app-major-revision-v22-20261214-1903";
const require = createRequire(`${ROOT}/web/package.json`);
const { Pool } = require("pg");
const { drizzle } = require("drizzle-orm/node-postgres");
const express = require("express");
const { createExpressMiddleware } = require("@trpc/server/adapters/express");
const report: any = { status: "PARTIAL", scope: "Actual PostgreSQL SQL, protected router, synthetic HTTP session, actual App parser; no provider credentials", tests: [], blockers: [] };
assert.equal(process.env.DATABASE_URL, undefined, "Unset generic DATABASE_URL, never load .env");
assert.equal(process.env.RANKING_V22_SYNTHETIC_PG, "1", "Only parent/MALL-authorized synthetic integration");
// Literal target only. No URL, environment PG settings, connection service or credentials.
const pool = new Pool({ host: "127.0.0.1", port: 56521, database: "postgres", user: "ubuntu", password: "", max: 2,
  options: "-c search_path=ranking_v22_synthetic -c timezone=UTC" });
let server: any;
let verified = false;
const networkFetch = globalThis.fetch;
async function test(name: string, fn: () => Promise<void>) {
  try { await fn(); report.tests.push({ name, status: "PASS" }); console.log("PASS", name); }
  catch (e: any) { report.tests.push({ name, status: "FAIL", message: e.message, stack: e.stack }); console.error("FAIL", name, e); }
}
try {
  const identity = (await pool.query("SELECT current_database() db,inet_server_port() port,current_setting('data_directory') dir,current_setting('server_version_num') version")).rows[0];
  assert.equal(identity.db, "postgres"); assert.equal(identity.port, 56521);
  assert.equal(identity.dir, `${ROOT}/tests/mall-v22/pgdata`);
  assert.ok(Number(identity.version) >= 170000 && Number(identity.version) < 180000);
  verified = true; report.database = identity;
  // Fails closed if reused. Never drop/truncate another domain's schema or data.
  await pool.query("CREATE SCHEMA ranking_v22_synthetic");
  await pool.query(readFileSync(`${ROOT}/tools/piggy-coins-fixture.sql`, "utf8"));
  await pool.query(`CREATE TABLE user_external_identities(id serial PRIMARY KEY,"userId" integer NOT NULL REFERENCES users(id),provider varchar(32) NOT NULL,subject varchar(255) NOT NULL, UNIQUE(provider,subject),UNIQUE("userId",provider));`);
  await pool.query(readFileSync(`${ROOT}/drafts/piggy-coins.sql`, "utf8"));
  await pool.query(`INSERT INTO users(id,"openId","memberNo",name,phone,email,"defaultAddress",role,"isActive","lineUserId","lineLinkedAt","linePictureUrl")
    SELECT n,'SYNTHETIC_'||n,'RP1000'||n,'PRIVATE NAME','0912345678','private@example.invalid','PRIVATE ADDRESS','user',n<>19,
      CASE WHEN n=12 THEN NULL ELSE 'SYNTHETIC_LINE_'||n END,CASE WHEN n=12 THEN NULL ELSE '2025-01-01'::timestamp END,'https://profile.line-scdn.net/synthetic_'||n||'/large'
    FROM generate_series(11,19)n;
    INSERT INTO users(id,"openId","referrerId","isActive",role) VALUES(101,'customer101',11,true,'user'),(102,'customer102',12,true,'user'),(103,'customer103',13,true,'user');
    INSERT INTO user_external_identities("userId",provider,subject) VALUES(11,'line','SYNTHETIC_LINE_11'),(13,'line','WRONG_SUBJECT_13');
    INSERT INTO piggy_coin_profiles(user_id,display_name,ranking_opt_in) VALUES(11,'本名PRIVATE',false),(12,'私人',false);
    INSERT INTO piggy_coin_bindings(customer_id,owner_id,mode,rule_revision,referred_at,effective_at) VALUES
    (101,11,'ORDINARY',1,'2025-11-30T16:00:00Z','2025-01-01'),(102,12,'AMBASSADOR',1,'2025-12-01T00:00:00Z','2025-01-01'),(103,13,'ORDINARY',1,'2025-12-01T00:00:00Z','2025-01-01');`);
  const db = drizzle(pool);
  const { postPiggyCoinLedgerTx } = await import("../piggyCoinsFunding.ts");
  async function post(userId: number, deltaCoins: number, at: string, kind = "TASK", reversesId?: string) {
    const result = await db.transaction(async (tx: any) => postPiggyCoinLedgerTx(tx, { userId, deltaCoins, kind, reversesId, businessKey: `synthetic:${randomUUID()}` }));
    // Backdate ONLY synthetic fixture ledger events. Financial writes still use the actual writer.
    await pool.query("UPDATE piggy_coin_ledger SET created_at=$1 WHERE id=$2", [at, result.ledgerId]);
    return result;
  }
  await post(11, 300, "2025-12-01T00:00:00Z");
  await post(12, 300, "2025-11-30T16:00:00Z"); // same value, earlier, higher id wins
  await post(13, 300, "2025-11-30T16:00:00Z"); // same timestamp -> id12 before13
  const november = await post(14, 400, "2025-11-30T15:59:59.999Z");
  await post(14, -400, "2025-12-01T00:00:00Z", "REVERSAL", november.ledgerId);
  await post(15, 100, "2025-12-07T16:00:00Z"); // Monday Taipei start
  const debit = await post(15, -100, "2025-12-08T00:00:00Z", "CHECKOUT");
  await post(15, 100, "2025-12-08T01:00:00Z", "REFUND", debit.ledgerId);
  const weekCredit = await post(16, 200, "2025-12-07T15:59:59.999Z");
  await post(16, -50, "2025-12-07T16:00:00Z", "REVERSAL", weekCredit.ledgerId);
  await post(17, 700, "2025-12-31T15:59:59.999Z");
  await post(17, 900, "2025-12-31T16:00:00Z"); // Taipei new year boundary
  await post(19, 9999, "2025-12-01T00:00:00Z"); // inactive excluded
  const { createPiggyCoinsRouter } = await import("../../routers/piggyCoins.ts");
  const { router } = await import("../../_core/trpc.ts");
  const { createTransport } = await import(`${ROOT}/app/src/api/transport.ts`);
  const { createSessionManager } = await import(`${ROOT}/app/src/auth/session.ts`);
  const { createTokenVault } = await import(`${ROOT}/app/src/auth/tokenVault.ts`);
  const { createPiggyCoinApi } = await import(`${ROOT}/app/src/lib/piggyCoins/api.ts`);
  const app = express();
  app.use("/api/trpc", createExpressMiddleware({ router: router({ piggyCoins: createPiggyCoinsRouter(db) }), createContext: ({ req, res }: any) => ({ req, res, user: req.headers["x-synthetic-user"] ? { id: Number(req.headers["x-synthetic-user"]), role: "user" } : null }) }));
  server = await new Promise<any>(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  globalThis.fetch = (async (input: any, init: any) => { assert.equal(new URL(String(input)).hostname, "127.0.0.1"); return networkFetch(input, init); }) as any;
  function client(actor?: number) {
    const session = createSessionManager(); if (actor) session.observeAccount(actor, session.current());
    const storage = new Map<string, string>(actor ? [["runpiggy_app_access_token", "SYNTHETIC"], ["runpiggy_app_refresh_token", "SYNTHETIC_REFRESH"]] : []);
    const tokens = createTokenVault({ getItemAsync: async (k: string) => storage.get(k) ?? null, setItemAsync: async (k: string, v: string) => { storage.set(k, v); }, deleteItemAsync: async (k: string) => { storage.delete(k); } }, session);
    const transport = createTransport({ baseUrl: `http://127.0.0.1:${server.address().port}`, tokens, session, fetch: (url: string, init: any) => { const headers = new Headers(init?.headers); if (actor) headers.set("x-synthetic-user", String(actor)); return fetch(url, { ...init, headers }); } });
    const api = createPiggyCoinApi(transport);
    return { api, raw: (input: any) => transport.queryTrpc("piggyCoins.ranking", input, { scope: session.current(), auth: !!actor, retryRead: false, noStore: true }), scope: session.current() };
  }
  const member = client(11);
  const rowsByMember = (r: any) => Object.fromEntries(r.items.map((e: any) => [e.maskedMemberNo, e]));
  await test("December Taipei half-open income, earliest attainment and stable non-tied ranks", async () => {
    const r = await member.raw({ period: "month", month: "2025-12", pageSize: 10 });
    const m = rowsByMember(r);
    assert.equal(m["RP***17"].coins, 700); assert.equal(m["RP***14"].coins, 0);
    assert.equal(m["RP***15"].coins, 100); assert.equal(m["RP***16"].coins, 150);
    assert.ok(m["RP***12"].rank < m["RP***13"].rank && m["RP***13"].rank < m["RP***11"].rank);
    assert.deepEqual(r.items.map((e: any) => e.rank), r.items.map((_: any, i: number) => i + 1));
  });
  await test("cross-month original credit reversal removes November income, not new December earning", async () => {
    const m = rowsByMember(await member.raw({ period: "month", month: "2025-11", pageSize: 10 }));
    assert.equal(m["RP***14"].coins, 0);
  });
  await test("Monday 00:00 week boundary and cross-week partial reversal preserve original attribution", async () => {
    const previous = rowsByMember(await member.raw({ period: "week", week: "2025-12-01", pageSize: 10 }));
    const next = rowsByMember(await member.raw({ period: "week", week: "2025-12-08", pageSize: 10 }));
    assert.equal(previous["RP***16"].coins, 150); assert.equal(previous["RP***15"].coins, 0);
    assert.equal(next["RP***15"].coins, 100); assert.equal(next["RP***16"].coins, 0);
  });
  await test("Taipei cross-year credit goes to January, not December", async () => {
    const m = rowsByMember(await member.raw({ period: "month", month: "2026-01", pageSize: 10 }));
    assert.equal(m["RP***17"].coins, 900);
  });
  await test("available balance differs from period credits and uses ledger evidence, never account updatedAt", async () => {
    const before = await member.raw({ period: "all", pageSize: 10 });
    const a = rowsByMember(before);
    assert.equal(a["RP***17"].coins, 1600); assert.equal(a["RP***14"].coins, 0);
    assert.ok(a["RP***12"].rank < a["RP***13"].rank && a["RP***13"].rank < a["RP***11"].rank);
    await pool.query("UPDATE piggy_coin_accounts SET updated_at='2000-01-01' WHERE user_id=11; UPDATE piggy_coin_profiles SET updated_at='2000-01-01' WHERE user_id=11");
    assert.deepEqual(await member.raw({ period: "all", pageSize: 10 }), before);
    const b = rowsByMember(await member.raw({ period: "all", pageSize: 10 })); assert.equal(a["RP***11"].rank, b["RP***11"].rank);
  });
  await test("public DTO whitelists bound LINE, memberNo mask; unbound/mismatched identities fallback", async () => {
    const r = await member.raw({ period: "all", pageSize: 10 }); const m = rowsByMember(r);
    assert.equal(m["RP***11"].avatarUrl, "https://profile.line-scdn.net/synthetic_11/large");
    assert.equal(m["RP***12"].avatarUrl, null); assert.equal(m["RP***13"].avatarUrl, null);
    assert.deepEqual(Object.keys(m["RP***11"]).sort(), ["avatarUrl", "coins", "maskedMemberNo", "maskedName", "rank"]);
    assert.ok(!/PRIVATE|0912345678|RP1000|example|displayName|promotionCount|SYNTHETIC_LINE/.test(JSON.stringify(r)));
    assert.equal(m["RP***19"], undefined);
    await pool.query("DELETE FROM user_external_identities WHERE \"userId\"=11");
    assert.equal(rowsByMember(await member.raw({ period: "all", pageSize: 10 }))["RP***11"].avatarUrl, null);
  });
  await test("actual App parser through HTTP handles month/week and qualified binding time", async () => {
    const r = await member.api.ranking("WEALTH", { scope: member.scope, period: "week", week: "2025-12-08" });
    assert.equal(r.valueBasis, "PERIOD_NET_CREDITS"); assert.equal(r.week, "2025-12-08");
    const b = await member.api.ranking("REFERRAL", { scope: member.scope, period: "week", week: "2025-12-01" });
    assert.equal(b.valueBasis, "QUALIFIED_DIRECT_BINDINGS");
    assert.equal(b.entries.find((e: any) => e.maskedMemberNo === "RP***11")?.value, 1);
  });
  await test("pagination retains global ranks; auth, inactive actor and invalid dates denied by actual router", async () => {
    const second = await member.raw({ page: 2, pageSize: 2 }); assert.equal(second.items[0].rank, 3);
    await assert.rejects(client().raw({})); await assert.rejects(client(19).raw({}));
    await assert.rejects(member.raw({ period: "week", week: "2025-12-09" }));
    await assert.rejects(member.raw({ period: "month", month: "2025-13" }));
  });
  report.status = report.tests.some((t: any) => t.status === "FAIL") ? "FAIL" : "PASS";
} catch (e: any) { report.blockers.push(e.stack ?? String(e)); console.error(e); }
finally {
  globalThis.fetch = networkFetch;
  if (server) {
    // All awaited HTTP assertions have finished; close only this owned synthetic server.
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
  if (verified) report.syntheticSchema = "ranking_v22_synthetic (retained for parent inspection; no cross-domain cleanup)";
  await pool.end();
  report.cleanup = { httpClosed: !server?.listening, poolEnded: pool.ended === true };
  if (!report.cleanup.httpClosed || !report.cleanup.poolEnded) report.status = "FAIL";
  writeFileSync(`${ROOT}/review/ranking-v22-logs/pg-http-result.json`, `${JSON.stringify(report, null, 2)}\n`);
}
// This is a finite isolated CLI; imported application modules can retain framework timers.
// Exit only after awaited HTTP assertions, closed owned server/pool and durable result output.
process.exit(report.status === "PASS" ? 0 : 1);
