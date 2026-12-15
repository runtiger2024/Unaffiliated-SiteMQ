import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { createPiggyCoinsRouter } from "../routers/piggyCoins";
import { readCoinReferralSourcesTx } from "./piggyCoinsAdminRead";
const dialect = new PgDialect();
class ReadStore {
  role = "admin";
  active = true;
  statements: { sql: string; params: unknown[] }[] = [];
  rows: any[] = [
    {
      shipment_id: 100,
      customer_id: 20,
      owner_id: 9,
      payment_id: 200,
      paid_at: "2026-12-15T00:00:00Z",
      status: "AWARDED",
      ordinal: 1,
      coins: 0,
      ledger_id: null,
      completion_event_id: 300,
      policy_version: "2",
      referral_bps: "50",
    },
  ];
  select(fields?: unknown) {
    const result = fields
      ? []
      : [{ id: 9, role: this.role, isActive: this.active, permissions: [] }];
    const chain: any = {
      from: () => chain,
      innerJoin: () => chain,
      where: async () => result,
    };
    return chain;
  }
  transaction(work: (tx: any) => any) {
    return work(this);
  }
  async execute(q: any) {
    const value = dialect.sqlToQuery(q);
    this.statements.push(value);
    return {
      rows: value.sql.startsWith("SELECT shipment_id") ? this.rows : [],
    };
  }
}
const caller = (db: ReadStore, user: any = { id: 9, role: "admin" }) =>
  createPiggyCoinsRouter(db as any).createCaller({
    user,
    req: { headers: {} },
    res: {},
  } as any);
describe("coin referral administration read-only source", () => {
  it("真 router 只讀原來源，投影零幣核實結果與原付款／完成事件，不公開 metadata", async () => {
    const db = new ReadStore();
    const value = await caller(db).adminReferralSources({
      month: "2026-12",
      status: "AWARDED",
      limit: 30,
    });
    expect(value).toEqual({
      readOnly: true,
      items: [
        {
          shipmentId: 100,
          customerId: 20,
          ownerId: 9,
          paymentId: 200,
          paidAt: "2026-12-15T00:00:00.000Z",
          status: "AWARDED",
          ordinal: 1,
          coins: 0,
          ledgerId: null,
          completionEventId: 300,
          policyVersion: "DAILY_FIXED",
          referralBps: 50,
        },
      ],
    });
    const query = db.statements.find((s) =>
      s.sql.startsWith("SELECT shipment_id"),
    )!;
    expect(query.sql).toContain("AT TIME ZONE 'Asia/Taipei'");
    expect(query.sql).toContain("ORDER BY paid_at DESC,shipment_id DESC");
    expect(query.params).toEqual(["2026-12", "AWARDED", 30]);
    expect(db.statements.every((s) => s.sql.startsWith("SELECT"))).toBe(true);
  });
  it("缺漏幣數維持未發放，歷史政策原樣查核，不猜零", async () => {
    const db = new ReadStore();
    db.rows[0] = {
      ...db.rows[0],
      coins: null,
      ordinal: null,
      status: "PENDING",
      completion_event_id: null,
      policy_version: "1",
      referral_bps: null,
    };
    expect((await caller(db).adminReferralSources()).items[0]).toMatchObject({
      coins: null,
      ordinal: null,
      status: "PENDING",
      policyVersion: "ORIGINAL",
      referralBps: null,
    });
  });
  it("session 聲稱 admin 不能繞過 persisted actor，直接 service 也受守衛", async () => {
    const db = new ReadStore();
    db.role = "user";
    await expect(caller(db).adminReferralSources()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(readCoinReferralSourcesTx(db, 9)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(
      db.statements.some((s) => s.sql.startsWith("SELECT shipment_id")),
    ).toBe(false);
    db.role = "admin";
    db.active = false;
    await expect(caller(db).adminReferralSources()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
  it("未登入、非法月份與擅自指定會員欄位拒絕", async () => {
    const db = new ReadStore();
    await expect(caller(db, null).adminReferralSources()).rejects.toMatchObject(
      { code: "UNAUTHORIZED" },
    );
    await expect(
      caller(db).adminReferralSources({ month: "2026-13" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller(db).adminReferralSources({ userId: 20 } as any),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.statements).toHaveLength(0);
  });
});
