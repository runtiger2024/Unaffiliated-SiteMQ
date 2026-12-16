import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { createPiggyCoinsRouter } from "../routers/piggyCoins";
import { piggyCoinsQueryTx } from "./piggyCoins";
import { coinSubmissionDto, defaultCoinActivities } from "./piggyCoinsRules";
import { coinActivitySubmissionEligibility, readCoinActivityEligibilityTx } from "./piggyCoinsActivityEligibility";
import { COIN_PROMOTION_ACTIVITIES } from "../../shared/coinPromotionActivities";
import { activityInput } from "../../client/src/lib/coinAdminForms";
const dialect = new PgDialect();
const now = Date.parse("2026-12-16T10:00:00Z"), past = "2026-12-15T00:00:00Z";
const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
const row = (patch: any = {}) => ({ id: ids[0], user_id: 11, activity_id: "threads_post", status: "PENDING", canonical_url: "https://www.threads.net/@qa/post/abc", evidence: "本人說明", coins: 1000, periods: 3, periods_paid: 0, next_due_at: null, last_paid_at: null, created_at: past, details: {}, ...patch });
class ReadStore {
  role = "admin"; active = true; permissions: string[] = []; assigned: string[] = [];
  statements: { sql: string; params: unknown[] }[] = [];
  submissions = [row(), row({ id: ids[1], user_id: 22, activity_id: "ambassador_launch", coins: 10000, periods: 1 })];
  policy: any = { revision: 3, enabled: false, effective_at: null, config: { activities: defaultCoinActivities, dailyRewards: { version: 2, enabled: true, effectiveAt: past } } };
  select(fields?: unknown) { const values = fields ? [{ permissions: this.assigned }] : [{ id: 11, role: this.role, isActive: this.active, permissions: this.permissions }]; const c: any = { from: () => c, innerJoin: () => c, where: async () => values }; return c; }
  transaction(fn: any) { return fn(this); }
  async execute(q: any) {
    const query = dialect.sqlToQuery(q); this.statements.push(query); const s = query.sql, p = query.params;
    if (/^(INSERT|UPDATE|DELETE)/.test(s)) throw Error("Read test forbids writes");
    if (s.includes("pg_advisory_xact_lock")) return { rows: [] };
    if (s.startsWith("SELECT * FROM piggy_coin_policy")) return { rows: [this.policy] };
    if (s.includes("to_regclass")) return { rows: [{ ready: true }] };
    if (s.startsWith("SELECT config FROM piggy_coin_policy")) return { rows: [{ config: this.policy.config }] };
    if (s.startsWith("SELECT r.id,r.actor_id,r.request_id,r.result")) return { rows: [] };
    if (s.startsWith("SELECT result FROM piggy_coin_receipts")) return { rows: [] };
    if (s.startsWith("SELECT count(*)::integer AS total FROM piggy_coin_submissions s") || s.startsWith("SELECT s.*,u.")) {
      let list = this.submissions.filter(r => !s.includes("s.activity_id<>'ambassador_launch'") || r.activity_id !== "ambassador_launch");
      if (s.includes("s.activity_id='ambassador_launch'")) list = list.filter(r => r.activity_id === "ambassador_launch");
      let index = 0;
      if (s.includes("s.id=")) list = list.filter(r => r.id === p[index++]);
      if (s.includes("s.status=")) list = list.filter(r => r.status === p[index++]);
      if (s.startsWith("SELECT count")) return { rows: [{ total: list.length }] };
      return { rows: list.slice(Number(p[index + 1]), Number(p[index + 1]) + Number(p[index])).map(r => ({ ...r, member_no: r.user_id === 11 ? "EXACT-MEMBER-NO" : null, member_name: "同名會員", passwordHash: "DO-NOT-EXPOSE" })) };
    }
    if (s.startsWith("SELECT * FROM piggy_coin_submissions WHERE")) return { rows: this.submissions.filter(r => r.user_id === p[0]) };
    throw Error(`Unexpected read SQL: ${s}`);
  }
}
const caller = (db: ReadStore, user: any = { id: 11, role: "admin" }) => createPiggyCoinsRouter(db as any).createCaller({ user, req: { headers: {} }, res: {} } as any);
const baseRules = { enabled: true, effectiveAt: past, dailyRewards: null as any };
const activity = defaultCoinActivities[0];
const allocation = (patch: any = {}, frozen: any = activity) => ({ actor_id: 11, request_id: "daily:reserve:activity:activity:original-1", result: { costCents: 30000, purpose: "SOCIAL_ACTIVITY", snapshot: { userId: 11, activityId: activity.id, commitmentKey: "activity:original-1", coins: 1000, periods: 3, activitySnapshot: frozen }, ...patch } });
describe("promotion review actual router/service read scope", () => {
  it("uses real user join, preserves exact non-RP member number and only projects admin fields", async () => {
    const db = new ReadStore(); const list = await caller(db).task({ admin: true, group: "activities", status: "PENDING", page: 1, pageSize: 30 });
    expect(list.items).toHaveLength(1); expect(list.items[0]).toMatchObject({ memberNo: "EXACT-MEMBER-NO", memberName: "同名會員", userId: 11, activityId: "threads_post" });
    expect(JSON.stringify(list)).not.toContain("DO-NOT-EXPOSE");
    const q = db.statements.find(q => q.sql.startsWith("SELECT s.*,u."))!;
    expect(q.sql).toContain('LEFT JOIN users u ON u.id=s.user_id'); expect(q.sql).toContain('u."memberNo" AS member_no');
    expect(q.sql.indexOf("s.activity_id<>")).toBeLessThan(q.sql.indexOf("LIMIT"));
    expect(q.sql).toContain("s.status="); expect(list).toMatchObject({ total: 1, page: 1, pageSize: 30, hasMore: false });
  });
  it("owner task and rewards never join users, add member identity or expose another member", async () => {
    const db = new ReadStore(); db.role = "user";
    for (const result of [await caller(db).task(), await caller(db).rewards()]) { expect(result.items).toHaveLength(1); expect(result.items[0]).not.toHaveProperty("memberNo"); expect(result.items[0]).not.toHaveProperty("memberName"); }
    expect(db.statements.every(q => !q.sql.includes("JOIN users"))).toBe(true);
    expect(coinSubmissionDto({ ...row(), member_no: "SECRET" })).not.toHaveProperty("memberNo");
  });
  it.each(["user", "settings", "inactive", "forged"])("persisted %s cannot access admin queue in router or direct service", async mode => {
    const db = new ReadStore(); db.role = "user";
    if (mode === "settings") db.assigned = ["settings"];
    if (mode === "inactive") { db.role = "admin"; db.active = false; }
    await expect(caller(db).task({ admin: true, group: "activities" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(piggyCoinsQueryTx(db, 11, "task", { admin: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.statements.every(q => !q.sql.includes("FROM piggy_coin_submissions"))).toBe(true);
  });
  it("original assigned full actor policy remains authoritative without role expansion", async () => { const db = new ReadStore(); db.role = "user"; db.assigned = ["super_admin"]; expect((await caller(db).task({ admin: true, group: "ambassador" })).items).toHaveLength(1); });
  it("strict query guards reject scope forgery, conflicting receipt filters and unknown fields before SQL", async () => {
    const db = new ReadStore(); for (const input of [{ group: "activities" }, { page: 1 }, { admin: true, requestId: "receipt-original-1", group: "activities" }, { admin: true, group: "activities", activityId: "ambassador_launch" }, { admin: true, userId: 22 }, { admin: true, page: 0 }]) await expect(caller(db).task(input as any)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.statements).toEqual([]); await expect(caller(db, null).task({ admin: true })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
  it("admin pagination reaches older ordinary submissions even after over 100 ambassadors", async () => {
    const db = new ReadStore(); db.submissions = Array.from({ length: 105 }, (_, i) => row({ id: `amb-${i}`, activity_id: "ambassador_launch" })).concat(Array.from({ length: 131 }, (_, i) => row({ id: `ordinary-${i}` })));
    const pages = []; for (let page = 1; page <= 5; page++) pages.push(await caller(db).task({ admin: true, group: "activities", page, pageSize: 30 }));
    expect(pages.flatMap(p => p.items)).toHaveLength(131); expect(pages[4]).toMatchObject({ total: 131, hasMore: false }); expect(pages[3].hasMore).toBe(true);
  });
  it("metadata, eligibility and UNKNOWN receipt reads produce no mutation", async () => {
    const db = new ReadStore(); expect((await caller(db).activities()).items[0]).toMatchObject({ enabled: true, canSubmit: false, submissionRequestId: null, disabledReason: "尚未取得本活動申請資格，請聯繫客服核實。" });
    expect(await caller(db).task({ requestId: "missing-original-1" })).toEqual({ state: "UNKNOWN" }); await caller(db).task({ admin: true });
    expect(db.statements.every(q => !/^(INSERT|UPDATE|DELETE)/.test(q.sql))).toBe(true);
    const q = db.statements.find(q => q.sql.startsWith("SELECT r.id,r.actor_id"))!; expect(q.params).toEqual([11]); expect(q.sql).toContain("NOT EXISTS");
  });
  it("blank review evidence and client-controlled award fields fail strict router validation", async () => {
    const db = new ReadStore(); for (const extra of [{ evidence: "   " }, { coins: 9999 }, { expectedRevision: 1 }]) await expect(caller(db).adminReview({ requestId: "review-original-1", submissionId: ids[0], decision: "APPROVE", evidence: "人工核實", ...extra } as any)).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect(db.statements).toEqual([]);
  });
});
describe("owner submission eligibility matches existing policy and reservation branch", () => {
  it("legacy master requires active valid effective date", () => {
    expect(coinActivitySubmissionEligibility(activity, baseRules, false, 11, [], now)).toMatchObject({ canSubmit: true, submissionRequestId: null });
    for (const patch of [{ enabled: false }, { effectiveAt: null }, { effectiveAt: "invalid" }, { effectiveAt: "2027-01-01T00:00:00Z" }]) expect(coinActivitySubmissionEligibility(activity, { ...baseRules, ...patch }, false, 11, [], now).canSubmit).toBe(false);
  });
  it("daily independent ON and no reservation cannot manufacture eligibility", () => { expect(coinActivitySubmissionEligibility(activity, { ...baseRules, enabled: false, dailyRewards: {} }, true, 11, [], now).canSubmit).toBe(false); });
  it("frozen allocation survives master/daily/activity OFF without repricing and keeps exact original key", () => {
    const result = coinActivitySubmissionEligibility({ ...activity, coins: 1, periods: 1, enabled: false }, { ...baseRules, enabled: false, dailyRewards: {} }, false, 11, [allocation()], now);
    expect(result).toMatchObject({ canSubmit: true, enabled: false, coins: 1000, periods: 3, submissionRequestId: "activity:original-1" });
  });
  it("allocation must match exact owner, request key and fully funded frozen periods", () => {
    for (const value of [{ ...allocation(), actor_id: 22 }, { ...allocation(), request_id: "wrong-key" }, allocation({ costCents: 10000 }), allocation({ snapshot: { ...allocation().result.snapshot, userId: 22 } }), allocation({ snapshot: { ...allocation().result.snapshot, periods: 1 } })]) expect(coinActivitySubmissionEligibility(activity, { ...baseRules, enabled: false, dailyRewards: {} }, true, 11, [value], now).canSubmit).toBe(false);
  });
  it("configured daily OFF/future does not fall back to master; legacy reservations without frozen snapshot keep legacy master gate", () => {
    expect(coinActivitySubmissionEligibility(activity, { ...baseRules, dailyRewards: {} }, false, 11, [], now).canSubmit).toBe(false);
    expect(coinActivitySubmissionEligibility(activity, { ...baseRules, enabled: false, dailyRewards: {} }, false, 11, [allocation({}, undefined)], now).canSubmit).toBe(true);
    const old = allocation(); delete old.result.snapshot.activitySnapshot;
    expect(coinActivitySubmissionEligibility(activity, { ...baseRules, enabled: false, dailyRewards: {} }, false, 11, [old], now).canSubmit).toBe(false);
    expect(coinActivitySubmissionEligibility(activity, baseRules, false, 11, [old], now).canSubmit).toBe(true);
  });
  it("all nine defaults and ambassador are inventoried; seven placeholders remain disabled even with invented verifiedEvent", () => {
    expect(COIN_PROMOTION_ACTIVITIES).toHaveLength(10); expect(defaultCoinActivities).toHaveLength(9);
    for (const a of defaultCoinActivities.filter(a => !a.enabled)) {
      expect(coinActivitySubmissionEligibility({ ...a, enabled: true, verifiedEvent: "INVENTED" }, baseRules, false, 11, [], now).canSubmit).toBe(false);
      expect(() => activityInput({ ...a, enabled: true, verifiedEvent: "INVENTED" })).toThrow("不可啟用");
      expect(activityInput(a).enabled).toBe(false);
    }
  });
});
