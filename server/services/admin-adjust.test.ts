import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { createPiggyCoinsRouter } from "../routers/piggyCoins";
import { piggyCoinsMutationTx, piggyCoinsQueryTx } from "./piggyCoins";
import {
  adminAdjustPiggyCoinsTx,
  adminCoinAccountSchema,
  adminCoinAccountsSchema,
  adminCoinAdjustSchema,
  readCoinAdminAccountTx,
  readCoinAdminAccountsTx,
} from "./piggyCoinsAdminAdjust";

const dialect = new PgDialect();
const input = (key = "unit") => ({
  requestId: `admin-adjust:${key}`, userId: 20, deltaCoins: 10,
  expectedBalanceCoins: 0, note: "  帳務核對  ",
});
class Store {
  actor = { id: 9, role: "admin", isActive: true, permissions: [] as string[], memberNo: "RP000009", name: "可信管理員" };
  target = { id: 20, memberNo: "RP000020", name: "可信會員" };
  balance = 0;
  total = 3;
  receipts: any[] = [];
  ledger: any[] = [];
  statements: { sql: string; params: any[] }[] = [];
  select(fields?: unknown) {
    const chain: any = {
      from: () => chain, innerJoin: () => chain,
      where: async () => fields ? [] : [this.actor],
    };
    return chain;
  }
  transaction(work: (tx: any) => any) { return work(this); }
  async execute(q: any) {
    const statement = dialect.sqlToQuery(q), { sql, params: p } = statement;
    this.statements.push(statement);
    if (sql.startsWith('SELECT id,"memberNo",name FROM users WHERE id=')) return { rows: this.target ? [this.target] : [] };
    if (sql.startsWith('SELECT id,"memberNo",name FROM users')) return { rows: [this.target] };
    if (sql.startsWith("SELECT balance_coins")) return { rows: [{ balance_coins: String(this.balance) }] };
    if (sql.startsWith("SELECT count(*)")) return { rows: [{ total: String(this.total) }] };
    if (sql.startsWith("SELECT * FROM piggy_coin_receipts")) return { rows: this.receipts.filter(r => r.actor_id === p[0] && r.request_id === p[1]) };
    if (sql.startsWith("INSERT INTO piggy_coin_receipts")) this.receipts.push({ id: p[0], actor_id: p[1], request_id: p[2], operation: p[3], request_hash: p[4], result: {} });
    if (sql.startsWith("UPDATE piggy_coin_receipts")) this.receipts.find(r => r.id === p[1]).result = JSON.parse(p[0]);
    if (sql.startsWith("SELECT * FROM piggy_coin_ledger WHERE business_key")) return { rows: this.ledger.filter(r => r.business_key === p[0]) };
    if (sql.startsWith("SELECT id FROM users")) return { rows: [{ id: p[0] }] };
    if (sql.startsWith("UPDATE piggy_coin_accounts")) this.balance = p[0];
    if (sql.startsWith("INSERT INTO piggy_coin_ledger")) this.ledger.push({ id: p[0], user_id: p[1], delta_coins: p[2], balance_coins: p[3], kind: p[4], business_key: p[5], receipt_id: p[6], metadata: JSON.parse(p[8]), created_at: "2026-12-15T00:00:00Z" });
    if (sql.startsWith("SELECT id,delta_coins") || sql.startsWith("SELECT * FROM piggy_coin_ledger WHERE user_id")) return { rows: this.ledger };
    if (sql.startsWith("SELECT result FROM piggy_coin_receipts")) return { rows: this.receipts.filter(r => r.actor_id === p[0] && r.request_id === p[1]).map(r => ({ result: r.result })) };
    return { rows: [] };
  }
}
const caller = (db: Store, user: any = { id: 9, role: "admin" }) =>
  createPiggyCoinsRouter(db as any).createCaller({ user, req: { headers: {} }, res: {} } as any);

describe("管理端小豬幣調整契約", () => {
  it("三個新 schema strict、繁體中文錯誤並修剪搜尋與備註", () => {
    expect(adminCoinAccountsSchema.parse({ search: "  rp000020  " })).toEqual({ search: "rp000020" });
    expect(adminCoinAdjustSchema.parse(input()).note).toBe("帳務核對");
    const cases: [any, any][] = [
      [adminCoinAccountsSchema, { search: " " }],
      [adminCoinAccountsSchema, { search: "x".repeat(81) }],
      [adminCoinAccountsSchema, { search: "RP", limit: 21 }],
      [adminCoinAccountsSchema, { search: "RP", limit: 0 }],
      [adminCoinAccountsSchema, { search: "RP", limit: 1.5 }],
      [adminCoinAccountsSchema, { search: "RP", userId: 20 }],
      [adminCoinAccountSchema, { userId: 20, month: "2026-13" }],
      [adminCoinAccountSchema, { userId: 20, kind: "ADJUSTMENT" }],
      [adminCoinAccountSchema, { userId: 20, page: 0 }],
      [adminCoinAccountSchema, { userId: 20, pageSize: 101 }],
      [adminCoinAccountSchema, { userId: 20, page: Number.MAX_SAFE_INTEGER, pageSize: 100 }],
      [adminCoinAccountSchema, { userId: 20, operatorId: 9 }],
    ];
    for (const [schema, value] of cases) {
      const r = schema.safeParse(value);
      expect(r.success).toBe(false);
      if (!r.success) expect(r.error.issues.every((issue: any) => /[\u4e00-\u9fff]/.test(issue.message))).toBe(true);
    }
  });
  it("直接 service 也拒絕零、小數、越界、缺備註及偽造欄位，不進資料庫", async () => {
    const invalid = [
      { deltaCoins: 0 }, { deltaCoins: 0.5 }, { deltaCoins: -0.5 },
      { deltaCoins: 9_000_000_000_001 }, { deltaCoins: -9_000_000_000_001 },
      { deltaCoins: NaN }, { deltaCoins: Infinity }, { deltaCoins: "10" },
      { expectedBalanceCoins: -1 }, { expectedBalanceCoins: 0.5 },
      { expectedBalanceCoins: 9_000_000_000_001 }, { expectedBalanceCoins: "0" },
      { note: " " }, { note: undefined }, { note: "x".repeat(1001) },
      { requestId: "x" }, { requestId: "invalid requestId" }, { userId: 0 },
      { userId: 2_147_483_648 }, { operatorId: 1 }, { operatorName: "偽造" }, { targetName: "偽造" },
    ];
    for (const patch of invalid) {
      const db = new Store();
      await expect(adminAdjustPiggyCoinsTx(db, 9, { ...input(), ...patch })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(db.statements).toHaveLength(0);
    }
    await expect(readCoinAdminAccountsTx(new Store(), 9, { search: " " })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(readCoinAdminAccountTx(new Store(), 9, { userId: 20, pageSize: 101 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("安全參數化文字搜尋，轉義百分比、底線及 escape 字元，RP exact 優先且最多20", async () => {
    const db = new Store();
    expect(await caller(db).adminAccounts({ search: "  RP%_!';--  " })).toEqual({ items: [db.target] });
    const query = db.statements.find(s => s.sql.startsWith('SELECT id,"memberNo",name'))!;
    expect(query.sql).toContain("ILIKE $1 ESCAPE '!'");
    expect(query.sql).toContain('ORDER BY (upper("memberNo")=$3) DESC NULLS LAST');
    expect(query.sql).not.toContain("RP%_!");
    expect(query.params).toEqual(["%RP!%!_!!';--%", "%RP!%!_!!';--%", "RP%_!';--", 20]);
    expect(db.statements.every(s => s.sql.startsWith("SELECT"))).toBe(true);
  });
  it("真 router 與直接 dispatcher 拒絕偽造 admin、普通會員、倉庫與停用 actor", async () => {
    for (const actor of [
      { role: "user", permissions: [] },
      { role: "user", permissions: ["warehouses"] },
      { role: "admin", isActive: false },
    ]) {
      const db = new Store(); Object.assign(db.actor, actor);
      await expect(caller(db).adminAccounts({ search: "RP" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller(db).adminAccount({ userId: 20 })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller(db).adminAdjust(input())).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(piggyCoinsQueryTx(db, 9, "adminAccount", { userId: 20 })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(piggyCoinsMutationTx(db, 9, "adminAdjust", input())).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(db.receipts).toHaveLength(0);
    }
    await expect(caller(new Store(), null).adminAccounts({ search: "RP" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller(new Store()).adminAdjust({ ...input(), operatorId: 1 } as any)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("可信姓名、note、前後餘額、原 receipt 與 businessKey，不夾帶 cash DTO", async () => {
    const db = new Store();
    const result = await caller(db).adminAdjust(input());
    expect(result).toEqual({
      state: "CONFIRMED", receiptId: expect.any(String), userId: 20, deltaCoins: 10,
      balanceBeforeCoins: 0, balanceCoins: 10, ledgerId: expect.any(String), unit: "COIN_V1",
      note: "帳務核對", operatorId: 9, operatorMemberNo: "RP000009", operatorName: "可信管理員",
    });
    expect(db.ledger[0]).toMatchObject({
      kind: "ADMIN_ADJUST", receipt_id: result.receiptId, business_key: `admin-adjust:${result.receiptId}`,
      metadata: { note: "帳務核對", operatorId: 9, operatorMemberNo: "RP000009", operatorName: "可信管理員", targetMemberNo: "RP000020", targetName: "可信會員", balanceBeforeCoins: 0 },
    });
    expect(db.statements.some(s => s.sql.includes('AND "isActive"=true FOR SHARE'))).toBe(true);
    expect(db.statements.some(s => s.sql.includes("piggy_coin_accounts WHERE user_id=") && s.sql.endsWith("FOR UPDATE"))).toBe(true);
    expect(await caller(db).adminAdjust(input())).toEqual(result);
    await expect(caller(db).adminAdjust({ ...input(), deltaCoins: 11 })).rejects.toThrow("操作識別碼已用於不同調整");
    await expect(caller(db).adminAdjust({ ...input(), note: "不同備註" })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.ledger).toHaveLength(1);
    expect(await caller(db).task({ requestId: input().requestId })).toEqual({ state: "CONFIRMED", receipt: result });
    expect(await caller(db, { id: 20 }).task({ requestId: input().requestId })).toEqual({ state: "UNKNOWN" });
  });
  it("本人新調整類型窄投影相容 ADJUSTMENT，舊類型 metadata 原樣保留", async () => {
    const db = new Store();
    await caller(db).adminAdjust(input());
    db.ledger.push({ id: "historic", user_id: 20, delta_coins: 2, balance_coins: 12, kind: "ACTIVITY", business_key: "historic:activity", created_at: "2026-12-01T00:00:00Z", metadata: { activityId: "answer" } });
    const result = await piggyCoinsQueryTx(db, 20, "ledger");
    expect(result.items[0]).toMatchObject({ kind: "ADJUSTMENT", deltaCoins: 10, balanceCoins: 10 });
    expect(result.items[0].metadata).toEqual({ note: "帳務核對", balanceBeforeCoins: 0 });
    expect(result.items[1]).toMatchObject({ kind: "ACTIVITY", metadata: { activityId: "answer" } });
    expect(db.ledger[0].kind).toBe("ADMIN_ADJUST");
  });
  it("資料庫未確認錯誤只提示查原收據，不公開內部 SQL 錯誤", async () => {
    class FailedStore extends Store {
      async execute(q: any): Promise<{ rows: any[] }> {
        if (dialect.sqlToQuery(q).sql.startsWith("INSERT INTO piggy_coin_ledger")) throw Error("INTERNAL_SQL_DETAIL");
        return super.execute(q);
      }
    }
    await expect(adminAdjustPiggyCoinsTx(new FailedStore(), 9, input("sql-error"))).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE", message: "調整結果尚待確認，請查詢原操作收據，勿重複送出",
    });
  });
  it("拒絕舊餘額 CAS、負餘額與超限餘額，不呼叫 ledger", async () => {
    for (const [balance, patch, code] of [
      [10, { expectedBalanceCoins: 0 }, "CONFLICT"],
      [0, { deltaCoins: -1 }, "BAD_REQUEST"],
      [9_000_000_000_000, { deltaCoins: 1, expectedBalanceCoins: 9_000_000_000_000 }, "BAD_REQUEST"],
    ] as const) {
      const db = new Store(); db.balance = balance;
      await expect(adminAdjustPiggyCoinsTx(db, 9, { ...input(), ...patch })).rejects.toMatchObject({ code });
      expect(db.ledger).toHaveLength(0);
      expect(db.balance).toBe(balance);
    }
  });
  it("COUNT 與 page 查詢有相同台灣月份/type 篩選，固定排序及 out-of-range total", async () => {
    const db = new Store();
    const result = await caller(db).adminAccount({ userId: 20, month: "2026-12", kind: "ADMIN_ADJUST", page: 4, pageSize: 2 });
    expect(result).toMatchObject({ user: db.target, unit: "COIN_V1", balanceCoins: 0, page: 4, pageSize: 2, total: 3, items: [] });
    const count = db.statements.find(s => s.sql.startsWith("SELECT count(*)"))!;
    const page = db.statements.find(s => s.sql.startsWith("SELECT id,delta_coins"))!;
    expect(count.params).toEqual([20, "2026-12", "ADMIN_ADJUST"]);
    expect(page.params).toEqual([20, "2026-12", "ADMIN_ADJUST", 2, 6]);
    expect(count.sql).toContain("AT TIME ZONE 'Asia/Taipei'");
    expect(page.sql).toContain("ORDER BY created_at DESC,id DESC");
  });
});
