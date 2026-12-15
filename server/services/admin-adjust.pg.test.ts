import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import express from "express";
import type { Server } from "node:http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { createTRPCProxyClient, httpLink } from "@trpc/client";
import superjson from "superjson";
import { router } from "../_core/trpc";
import { createPiggyCoinsRouter } from "../routers/piggyCoins";
import { piggyCoinsMutationTx, piggyCoinsQueryTx, piggyCoinsTransaction } from "./piggyCoins";
import { adminAdjustPiggyCoinsTx, readCoinAdminAccountTx, readCoinAdminAccountsTx } from "./piggyCoinsAdminAdjust";

const source = "/home/ubuntu/reports/app-major-revision-v22-20261214-1903";
const pool = new Pool({ host: "127.0.0.1", port: 56583, user: "ubuntu", database: "coin_admin_adjust_qa", max: 5 });
const db = drizzle(pool);
const root = router({ piggyCoins: createPiggyCoinsRouter(db) });
type Root = typeof root;
let server: Server | undefined, base: string;
function client(id = 9, lost = false) {
  return createTRPCProxyClient<Root>({ links: [httpLink({
    url: base, transformer: superjson,
    headers: () => ({ authorization: `Bearer coin-adjust-test-${id}` }),
    fetch: async (url, init) => {
      const response = await fetch(url, init);
      if (lost) { await response.text(); throw Error("SYNTHETIC_RESPONSE_LOST_AFTER_COMMIT"); }
      return response;
    },
  })] });
}
const input = (key: string, patch: Record<string, unknown> = {}) => ({
  requestId: `admin-adjust:${key}`, userId: 20, deltaCoins: 10,
  expectedBalanceCoins: 0, note: "  帳務核對  ", ...patch,
}) as { requestId: string; userId: number; deltaCoins: number; expectedBalanceCoins: number; note: string };
async function counts() {
  return (await pool.query(`SELECT (SELECT count(*)::int FROM piggy_coin_receipts) receipts,(SELECT count(*)::int FROM piggy_coin_ledger) ledger,(SELECT count(*)::int FROM piggy_coin_accounts) accounts`)).rows[0];
}
async function reset() {
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  await pool.query(readFileSync(`${source}/tools/piggy-coins-fixture.sql`, "utf8"));
  await pool.query(readFileSync(`${source}/drafts/piggy-coins.sql`, "utf8"));
  await pool.query(`INSERT INTO users(id,"openId","memberNo",name,role,permissions) SELECT n,'coin_adjust_test_'||n,'RP'||lpad(n::text,6,'0'),'測試會員'||n,CASE WHEN n IN (5,9) THEN 'admin' ELSE 'user' END,CASE WHEN n=2 THEN '["warehouses"]'::json WHEN n=3 THEN '["super_admin"]'::json ELSE '[]'::json END FROM generate_series(1,70)n`);
  await pool.query(`UPDATE users SET name='可信管理員' WHERE id=9; UPDATE users SET name='可信會員' WHERE id=20; UPDATE users SET "isActive"=false WHERE id=5`);
  await pool.query(`INSERT INTO admin_roles(id,name,permissions,"isActive") VALUES(1,'完整職務','["super_admin"]',true),(2,'已停用完整職務','["super_admin"]',false); INSERT INTO admin_role_assignments("userId","roleId") VALUES(4,1),(6,2)`);
  await pool.query(`INSERT INTO wallets("userId",balance,points) VALUES(20,123.45,67.89); INSERT INTO transactions("walletId",type,amount,"pointsChange",status) SELECT id,'synthetic',123.45,67.89,'completed' FROM wallets`);
}
async function unchangedSnapshot() {
  const tables = ["users", "admin_roles", "admin_role_assignments", "wallets", "transactions", "payments", "referral_rewards", "shipments", "mall_orders", "piggy_coin_policy", "piggy_coin_bindings", "piggy_coin_referral_sources", "piggy_coin_catalog", "piggy_coin_inventory", "piggy_coin_submissions", "piggy_coin_profiles"];
  return Promise.all(tables.map(async table => ({ table, rows: (await pool.query(`SELECT to_jsonb(t) AS row FROM ${table} t ORDER BY to_jsonb(t)::text`)).rows })));
}

// This suite is enabled only by the parent's dedicated local PostgreSQL runner.
describe.skipIf(!process.env.COIN_ADJUST_PGDATA).sequential("管理端小豬幣調整：獨立 PostgreSQL 17 與真 HTTP API", () => {
  beforeAll(async () => {
    const identity = (await pool.query(`SELECT current_database() AS db,host(inet_server_addr()) AS host,inet_server_port() AS port,current_setting('data_directory') AS directory,current_setting('server_version') AS version`)).rows[0];
    expect(identity).toMatchObject({ db: "coin_admin_adjust_qa", host: "127.0.0.1", port: 56583, directory: process.env.COIN_ADJUST_PGDATA });
    expect(identity.version).toMatch(/^17\./);
    const app = express();
    app.use("/api/trpc", createExpressMiddleware({ router: root, createContext: ({ req, res }) => {
      const id = /^Bearer coin-adjust-test-(\d+)$/.exec(req.headers.authorization ?? "")?.[1];
      return { user: id ? { id: Number(id), role: "admin", memberNo: "FORGED", name: "偽造名稱" } : null, req, res } as any;
    } }));
    server = await new Promise<Server>(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
    base = `http://127.0.0.1:${(server.address() as any).port}/api/trpc`;
  });
  beforeEach(reset);
  afterAll(async () => {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
    await pool.end();
  });

  it("增加及扣減同交易保存原 receipt、前後餘額、可信稽核 metadata，不影響其他帳本與政策", async () => {
    const before = await unchangedSnapshot();
    const a = await client().piggyCoins.adminAdjust.mutate(input("increase", { deltaCoins: 120, note: "  核准增加  " }));
    expect(a).toEqual({ state: "CONFIRMED", receiptId: expect.any(String), userId: 20, deltaCoins: 120, balanceBeforeCoins: 0, balanceCoins: 120, ledgerId: expect.any(String), unit: "COIN_V1", note: "核准增加", operatorId: 9, operatorMemberNo: "RP000009", operatorName: "可信管理員" });
    const b = await client().piggyCoins.adminAdjust.mutate(input("decrease", { deltaCoins: -20, expectedBalanceCoins: 120, note: "核准扣減" }));
    expect(b).toMatchObject({ deltaCoins: -20, balanceBeforeCoins: 120, balanceCoins: 100, note: "核准扣減" });
    const rows = (await pool.query("SELECT * FROM piggy_coin_ledger ORDER BY created_at,id")).rows;
    expect(rows).toHaveLength(2);
    for (const [result, row] of [[a, rows.find(r => r.id === a.ledgerId)], [b, rows.find(r => r.id === b.ledgerId)]] as any) {
      expect(row).toMatchObject({ unit: "COIN_V1", kind: "ADMIN_ADJUST", user_id: 20, receipt_id: result.receiptId, business_key: `admin-adjust:${result.receiptId}`, delta_coins: String(result.deltaCoins), balance_coins: String(result.balanceCoins), metadata: { note: result.note, operatorId: 9, operatorMemberNo: "RP000009", operatorName: "可信管理員", targetMemberNo: "RP000020", targetName: "可信會員", balanceBeforeCoins: result.balanceBeforeCoins } });
      expect(new Date(row.created_at).getTime()).toBeGreaterThan(0);
      expect((await pool.query("SELECT result FROM piggy_coin_receipts WHERE id=$1", [result.receiptId])).rows[0].result).toEqual(result);
    }
    expect(await unchangedSnapshot()).toEqual(before);
    expect(await counts()).toEqual({ receipts: 2, ledger: 2, accounts: 1 });
    expect((await client().piggyCoins.adminAccount.query({ userId: 20 })).balanceCoins).toBe(100);
  });

  it("本人流水相容投影 ADJUSTMENT 並只保留 note 與前餘額，管理端維持原 ADMIN_ADJUST 稽核", async () => {
    await client().piggyCoins.adminAdjust.mutate(input("self-compatible"));
    const own = await client(20).piggyCoins.ledger.query();
    expect(own.items).toHaveLength(1);
    expect(own.items[0]).toMatchObject({ kind: "ADJUSTMENT", deltaCoins: 10, balanceCoins: 10, metadata: { note: "帳務核對", balanceBeforeCoins: 0 } });
    expect(own.items[0].metadata).toEqual({ note: "帳務核對", balanceBeforeCoins: 0 });
    for (const key of ["operatorId", "operatorMemberNo", "operatorName", "targetMemberNo", "targetName"]) expect(own.items[0].metadata).not.toHaveProperty(key);
    const admin = await client().piggyCoins.adminAccount.query({ userId: 20, kind: "ADMIN_ADJUST" });
    expect(admin.total).toBe(1);
    expect(admin.items[0]).toMatchObject({ kind: "ADMIN_ADJUST", metadata: { operatorId: 9, operatorMemberNo: "RP000009", operatorName: "可信管理員", targetMemberNo: "RP000020", targetName: "可信會員" } });
    expect((await pool.query("SELECT kind FROM piggy_coin_ledger")).rows[0].kind).toBe("ADMIN_ADJUST");
  });

  it("真 router 與直接 service 拒絕零、小數、越界、空備註、非法預期餘額，不留下帳戶／receipt／ledger", async () => {
    const patches = [{ deltaCoins: 0 }, { deltaCoins: 0.5 }, { deltaCoins: -0.5 }, { deltaCoins: 9_000_000_000_001 }, { deltaCoins: -9_000_000_000_001 }, { expectedBalanceCoins: -1 }, { expectedBalanceCoins: 0.5 }, { expectedBalanceCoins: 9_000_000_000_001 }, { note: "  " }, { note: "x".repeat(1001) }, { userId: 0 }, { userId: 2_147_483_648 }, { requestId: "short" }];
    for (const [i, patch] of patches.entries()) {
      const data = input(`invalid-${i}`, patch);
      await expect(client().piggyCoins.adminAdjust.mutate(data)).rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
      await expect(db.transaction(tx => adminAdjustPiggyCoinsTx(tx, 9, data))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    for (const patch of [{ operatorId: 1 }, { operatorName: "偽造" }, { targetName: "偽造" }, { note: undefined }]) {
      await expect(client().piggyCoins.adminAdjust.mutate(input("forged", patch))).rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
      await expect(db.transaction(tx => piggyCoinsMutationTx(tx, 9, "adminAdjust", input("forged-direct", patch)))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    expect(await counts()).toEqual({ receipts: 0, ledger: 0, accounts: 0 });
  });

  it("支持1與1000字備註，餘額上限含邊界與扣到零；拒絕負餘額及加到超限", async () => {
    const max = 9_000_000_000_000;
    await client().piggyCoins.adminAdjust.mutate(input("max", { deltaCoins: max, note: "核" }));
    const before = await counts();
    await expect(client().piggyCoins.adminAdjust.mutate(input("overflow", { deltaCoins: 1, expectedBalanceCoins: max }))).rejects.toThrow("調整後餘額超出可用範圍");
    expect(await counts()).toEqual(before);
    const zero = await client().piggyCoins.adminAdjust.mutate(input("max-debit", { deltaCoins: -max, expectedBalanceCoins: max, note: "核".repeat(1000) }));
    expect(zero.balanceCoins).toBe(0);
    expect(zero.note).toHaveLength(1000);
    await expect(client().piggyCoins.adminAdjust.mutate(input("negative", { deltaCoins: -1 }))).rejects.toThrow("扣減後餘額不得為負數");
    expect(await counts()).toEqual({ receipts: 2, ledger: 2, accounts: 1 });
    expect((await client().piggyCoins.adminAccount.query({ userId: 20 })).balanceCoins).toBe(0);
  });

  it("CAS 使用最新可信餘額，舊畫面拒絕且不保留失敗 receipt", async () => {
    await client().piggyCoins.adminAdjust.mutate(input("first"));
    await expect(client().piggyCoins.adminAdjust.mutate(input("stale", { deltaCoins: 7 }))).rejects.toMatchObject({ data: { code: "CONFLICT" } });
    expect(await counts()).toEqual({ receipts: 1, ledger: 1, accounts: 1 });
    expect(await client().piggyCoins.task.query({ requestId: input("stale").requestId })).toEqual({ state: "UNKNOWN" });
    const fresh = await client().piggyCoins.adminAdjust.mutate(input("fresh", { deltaCoins: 7, expectedBalanceCoins: 10 }));
    expect(fresh).toMatchObject({ balanceBeforeCoins: 10, balanceCoins: 17 });
  });

  it("單一 requestId payload replay 返回原收據，變更每個 payload 欄位拒絕，名稱變動也不改原稽核", async () => {
    const original = input("replay");
    const a = await client().piggyCoins.adminAdjust.mutate(original);
    await pool.query("UPDATE users SET name='新名稱' WHERE id IN (9,20)");
    expect(await client().piggyCoins.adminAdjust.mutate({ ...original, note: "帳務核對" })).toEqual(a);
    for (const patch of [{ userId: 21 }, { deltaCoins: 11 }, { expectedBalanceCoins: 10 }, { note: "不同備註" }])
      await expect(client().piggyCoins.adminAdjust.mutate({ ...original, ...patch })).rejects.toThrow("操作識別碼已用於不同調整");
    expect(await counts()).toEqual({ receipts: 1, ledger: 1, accounts: 1 });
    expect((await pool.query("SELECT metadata FROM piggy_coin_ledger")).rows[0].metadata).toMatchObject({ operatorName: "可信管理員", targetName: "可信會員" });
  });

  it("同 requestId 併發僅一次入帳，不同 requestId 的同餘額競爭僅一個 CAS 成功", async () => {
    const a = input("same-race");
    const same = await Promise.all([client().piggyCoins.adminAdjust.mutate(a), client().piggyCoins.adminAdjust.mutate(a)]);
    expect(same[0]).toEqual(same[1]);
    expect(await counts()).toEqual({ receipts: 1, ledger: 1, accounts: 1 });
    const competitors = [input("race-a", { deltaCoins: 5, expectedBalanceCoins: 10 }), input("race-b", { deltaCoins: -3, expectedBalanceCoins: 10 })];
    const result = await Promise.allSettled(competitors.map(data => client().piggyCoins.adminAdjust.mutate(data)));
    expect(result.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(result.filter(r => r.status === "rejected")).toHaveLength(1);
    const rejected = result.find(r => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason.data.code).toBe("CONFLICT");
    expect(await counts()).toEqual({ receipts: 2, ledger: 2, accounts: 1 });
  });

  it("同 requestId 併發變更 payload 僅一份收據成功", async () => {
    const a = input("changed-race"), b = { ...a, deltaCoins: 12 };
    const result = await Promise.allSettled([client().piggyCoins.adminAdjust.mutate(a), client().piggyCoins.adminAdjust.mutate(b)]);
    expect(result.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(result.filter(r => r.status === "rejected")).toHaveLength(1);
    expect((result.find(r => r.status === "rejected") as PromiseRejectedResult).reason.message).toContain("操作識別碼已用於不同調整");
    expect(await counts()).toEqual({ receipts: 1, ledger: 1, accounts: 1 });
  });

  it("整個 transaction rollback 原 receipt、ledger、balance 同時撤回，再查原 requestId 仍 UNKNOWN", async () => {
    const a = input("rollback");
    await expect(piggyCoinsTransaction(9, true, async tx => {
      const result = await piggyCoinsMutationTx(tx, 9, "adminAdjust", a);
      expect(result.balanceCoins).toBe(10);
      throw Error("SYNTHETIC_ROLLBACK_AFTER_RECEIPT_LEDGER_BALANCE");
    }, db)).rejects.toThrow("SYNTHETIC_ROLLBACK_AFTER_RECEIPT_LEDGER_BALANCE");
    expect(await counts()).toEqual({ receipts: 0, ledger: 0, accounts: 0 });
    expect(await client().piggyCoins.task.query({ requestId: a.requestId })).toEqual({ state: "UNKNOWN" });
    await client().piggyCoins.adminAdjust.mutate(input("seed"));
    await expect(db.transaction(async tx => {
      await adminAdjustPiggyCoinsTx(tx, 9, input("rollback-existing", { deltaCoins: -3, expectedBalanceCoins: 10 }));
      throw Error("SYNTHETIC_EXISTING_ACCOUNT_ROLLBACK");
    })).rejects.toThrow("SYNTHETIC_EXISTING_ACCOUNT_ROLLBACK");
    expect((await client().piggyCoins.adminAccount.query({ userId: 20 })).balanceCoins).toBe(10);
    expect(await counts()).toEqual({ receipts: 1, ledger: 1, accounts: 1 });
  });

  it("ledger 插入失敗也 rollback 新 receipt 與先更新餘額", async () => {
    await pool.query(`CREATE FUNCTION fail_adjust_ledger() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_LEDGER_INSERT_FAILURE'; END $$; CREATE TRIGGER fail_adjust BEFORE INSERT ON piggy_coin_ledger FOR EACH ROW EXECUTE FUNCTION fail_adjust_ledger()`);
    await expect(client().piggyCoins.adminAdjust.mutate(input("ledger-fail"))).rejects.toThrow("調整結果尚待確認，請查詢原操作收據，勿重複送出");
    expect(await counts()).toEqual({ receipts: 0, ledger: 0, accounts: 0 });
    expect(await client().piggyCoins.task.query({ requestId: input("ledger-fail").requestId })).toEqual({ state: "UNKNOWN" });
  });

  it("HTTP 回應遺失只查原 actor requestId，重開 client 取回原收據，不重送入帳", async () => {
    const a = input("lost");
    await expect(client(9, true).piggyCoins.adminAdjust.mutate(a)).rejects.toThrow("SYNTHETIC_RESPONSE_LOST_AFTER_COMMIT");
    const task = await client().piggyCoins.task.query({ requestId: a.requestId });
    expect(task.state).toBe("CONFIRMED");
    expect(task.receipt).toMatchObject({ userId: 20, balanceCoins: 10, note: "帳務核對" });
    expect(await client(20).piggyCoins.task.query({ requestId: a.requestId })).toEqual({ state: "UNKNOWN" });
    expect(await client(3).piggyCoins.task.query({ requestId: a.requestId })).toEqual({ state: "UNKNOWN" });
    expect(await counts()).toEqual({ receipts: 1, ledger: 1, accounts: 1 });
  });

  it("偽造 session、普通會員、倉庫、停用 actor 與停用完整職務不能管理，直接 dispatcher 同樣拒絕", async () => {
    for (const id of [1, 2, 5, 6]) {
      await expect(client(id).piggyCoins.adminAccounts.query({ search: "RP" })).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
      await expect(client(id).piggyCoins.adminAccount.query({ userId: 20 })).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
      await expect(client(id).piggyCoins.adminAdjust.mutate(input(`actor-${id}`))).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
      await expect(db.transaction(tx => readCoinAdminAccountsTx(tx, id, { search: "RP" }))).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(db.transaction(tx => readCoinAdminAccountTx(tx, id, { userId: 20 }))).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(db.transaction(tx => piggyCoinsQueryTx(tx, id, "adminAccount", { userId: 20 }))).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(db.transaction(tx => piggyCoinsMutationTx(tx, id, "adminAdjust", input(`direct-actor-${id}`)))).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(await counts()).toEqual({ receipts: 0, ledger: 0, accounts: 0 });
  });

  it("沿既有 persisted super_admin 與有效指派完整職務，不新增或擴張角色", async () => {
    for (const id of [3, 4]) {
      expect((await client(id).piggyCoins.adminAccounts.query({ search: "RP000020" })).items[0].id).toBe(20);
      const result = await client(id).piggyCoins.adminAdjust.mutate(input(`full-${id}`, { userId: 20 + id }));
      expect(result.operatorId).toBe(id);
    }
    expect(await counts()).toEqual({ receipts: 2, ledger: 2, accounts: 2 });
  });

  it("已確認收據仍需當前有效完整 actor，不接受權限撤銷後 replay", async () => {
    const a = input("revoked-actor");
    await client().piggyCoins.adminAdjust.mutate(a);
    await pool.query("UPDATE users SET role='user' WHERE id=9");
    await expect(client().piggyCoins.adminAdjust.mutate(a)).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await expect(db.transaction(tx => adminAdjustPiggyCoinsTx(tx, 9, a))).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await counts()).toEqual({ receipts: 1, ledger: 1, accounts: 1 });
  });

  it("不存在及停用 target 拒絕新調整與查詢，原成功 receipt 不因 target 停用而重寫", async () => {
    const a = input("target-original");
    const original = await client().piggyCoins.adminAdjust.mutate(a);
    await pool.query('UPDATE users SET "isActive"=false WHERE id=20');
    for (const userId of [20, 999]) {
      await expect(client().piggyCoins.adminAdjust.mutate(input(`target-${userId}`, { userId }))).rejects.toMatchObject({ data: { code: "NOT_FOUND" } });
      await expect(client().piggyCoins.adminAccount.query({ userId })).rejects.toMatchObject({ data: { code: "NOT_FOUND" } });
    }
    expect((await client().piggyCoins.adminAccounts.query({ search: "RP000020" })).items).toHaveLength(0);
    expect(await client().piggyCoins.adminAdjust.mutate(a)).toEqual(original);
    expect(await client().piggyCoins.task.query({ requestId: a.requestId })).toEqual({ state: "CONFIRMED", receipt: original });
    expect(await counts()).toEqual({ receipts: 1, ledger: 1, accounts: 1 });
  });

  it("target FOR SHARE 保持有效性直到調整交易 commit，停用交易不能穿過交易鎖", async () => {
    let notify!: () => void, release!: () => void;
    const reached = new Promise<void>(resolve => { notify = resolve; });
    const gate = new Promise<void>(resolve => { release = resolve; });
    const posting = db.transaction(async tx => {
      const result = await adminAdjustPiggyCoinsTx(tx, 9, input("target-lock"));
      notify(); await gate; return result;
    });
    await reached;
    let finished = false;
    const deactivation = pool.query('UPDATE users SET "isActive"=false WHERE id=20').then(() => { finished = true; });
    try {
      await new Promise(resolve => setTimeout(resolve, 50));
      expect(finished).toBe(false);
    } finally { release(); }
    expect((await posting).balanceCoins).toBe(10);
    await deactivation;
    expect((await pool.query('SELECT "isActive" FROM users WHERE id=20')).rows[0].isActive).toBe(false);
    expect(await counts()).toEqual({ receipts: 1, ledger: 1, accounts: 1 });
  });

  it("搜尋大小寫相容 RP exact 優先、安全姓名文字、%/_/escape 字元字面搜尋，最多20", async () => {
    await pool.query(`UPDATE users SET name='RP000020' WHERE id=1; UPDATE users SET name='名%_!稱' WHERE id=21`);
    const exact = await client().piggyCoins.adminAccounts.query({ search: "  rp000020  " });
    expect(exact.items.map((r: any) => r.id)).toEqual([20, 1]);
    expect(exact.items[0]).toEqual({ id: 20, memberNo: "RP000020", name: "可信會員" });
    for (const search of ["%", "_", "!", "%_!", "名%_!稱"])
      expect((await client().piggyCoins.adminAccounts.query({ search })).items.map((r: any) => r.id)).toEqual([21]);
    expect((await client().piggyCoins.adminAccounts.query({ search: "' OR 1=1 --" })).items).toEqual([]);
    expect((await client().piggyCoins.adminAccounts.query({ search: "測試會員" })).items).toHaveLength(20);
    expect((await client().piggyCoins.adminAccounts.query({ search: "測試會員", limit: 3 })).items).toHaveLength(3);
    for (const data of [{ search: " " }, { search: "x".repeat(81) }, { search: "RP", limit: 21 }, { search: "RP", actorId: 1 }])
      await expect(client().piggyCoins.adminAccounts.query(data as any)).rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  });

  it("管理員查詢可信會員、零餘額與完整 ledger 分頁，跨台灣月份邊界、固定 id DESC、COUNT 不漏歷史", async () => {
    const empty = await client().piggyCoins.adminAccount.query({ userId: 21 });
    expect(empty).toEqual({ user: { id: 21, memberNo: "RP000021", name: "測試會員21" }, unit: "COIN_V1", balanceCoins: 0, items: [], page: 1, pageSize: 20, total: 0 });
    for (let i = 0; i < 105; i++) {
      const result = await client().piggyCoins.adminAdjust.mutate(input(`history-${i}`, { deltaCoins: 1, expectedBalanceCoins: i }));
      await pool.query("UPDATE piggy_coin_ledger SET created_at=$1 WHERE id=$2", ["2026-11-30T16:00:00Z", result.ledgerId]);
    }
    const oldId = randomUUID(), otherId = randomUUID();
    await pool.query(`INSERT INTO piggy_coin_ledger(id,user_id,delta_coins,balance_coins,kind,business_key,created_at,metadata) VALUES($1,20,1,106,'ADMIN_ADJUST','synthetic:older',$3,'{"note":"舊月份","operatorId":9}'),($2,20,1,107,'ACTIVITY','synthetic:activity',$4,'{}')`, [oldId, otherId, "2026-11-30T15:59:59Z", "2026-12-01T00:00:00Z"]);
    await pool.query("UPDATE piggy_coin_accounts SET balance_coins=107 WHERE user_id=20");
    const expected = (await pool.query("SELECT id FROM piggy_coin_ledger WHERE user_id=20 AND kind='ADMIN_ADJUST' AND created_at>='2026-11-30T16:00:00Z' ORDER BY created_at DESC,id DESC")).rows.map(r => r.id);
    const pages = await Promise.all([1, 2, 3, 4, 5, 6].map(page => client().piggyCoins.adminAccount.query({ userId: 20, month: "2026-12", kind: "ADMIN_ADJUST", page, pageSize: 20 })));
    expect(pages.flatMap(p => p.items.map((r: any) => r.id))).toEqual(expected);
    expect(pages.every(p => p.total === 105 && p.balanceCoins === 107)).toBe(true);
    expect(pages[5].items).toHaveLength(5);
    expect(pages[0].items[0].metadata).toMatchObject({ note: "帳務核對", operatorId: 9, operatorMemberNo: "RP000009", operatorName: "可信管理員", targetMemberNo: "RP000020", targetName: "可信會員" });
    const all = await client().piggyCoins.adminAccount.query({ userId: 20, pageSize: 100 });
    expect(all.total).toBe(107); expect(all.items).toHaveLength(100);
    expect((await client().piggyCoins.adminAccount.query({ userId: 20, page: 2, pageSize: 100 })).items).toHaveLength(7);
    const november = await client().piggyCoins.adminAccount.query({ userId: 20, month: "2026-11", kind: "ADMIN_ADJUST" });
    expect(november.total).toBe(1); expect(november.items[0].id).toBe(oldId);
    const out = await client().piggyCoins.adminAccount.query({ userId: 20, month: "2026-12", kind: "ADMIN_ADJUST", page: 99 });
    expect(out.items).toEqual([]); expect(out.total).toBe(105);
    for (const data of [{ userId: 20, pageSize: 101 }, { userId: 20, page: 0 }, { userId: 20, month: "2026-13" }, { userId: 20, kind: "ACTIVITY" }, { userId: 20, name: "偽造" }])
      await expect(client().piggyCoins.adminAccount.query(data as any)).rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  }, 30_000);
});
