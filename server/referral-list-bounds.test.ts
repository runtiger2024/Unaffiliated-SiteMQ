import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const read = (relativePath: string) =>
  readFileSync(resolve(__dirname, relativePath), "utf-8");

describe("推薦清單資料量護欄", () => {
  it("會員端獎勵與被推薦會員清單均有合理上限", () => {
    const db = read("db.ts");

    expect(db).toContain("export const MAX_REFERRAL_LIST_LIMIT = 100");
    expect(db).toContain("function toSafeReferralLimit(limit?: number)");
    expect(db).toContain(".limit(toSafeReferralLimit(options?.limit));");
    expect(db).toContain("export async function getReferredByUser(referrerId: number, limit = MAX_REFERRAL_LIST_LIMIT)");
    expect(db).toContain(".limit(safeLimit);");
  });

  it("推薦總覽以資料庫聚合計數，不會為摘要讀取完整獎勵清單", () => {
    const db = read("db.ts");
    const referralRouter = read("routers/referral.ts");

    expect(db).toContain("export async function getReferralRewardSummary(");
    expect(db).toContain("totalPoints: sql<string>`COALESCE(SUM(CAST(${referralRewards.points} AS NUMERIC)), 0)`");
    expect(referralRouter).toContain("const summary = await getReferralRewardSummary(ctx.user.id, \"referrer\");");
    expect(referralRouter).toContain("totalRewards: summary.totalPoints");
    expect(referralRouter).toContain("totalReferred: summary.totalRewards");
  });

  it("單體與相容資料庫入口皆維持推薦摘要匯出", () => {
    const db = read("db.ts");
    const dbBarrel = read("db/index.ts");
    const finance = read("db/finance.ts");

    expect(db).toContain("export async function getReferralRewardSummary(");
    expect(finance).toContain("export async function getReferralRewardSummary(");
    expect(dbBarrel).toContain('export * from "./finance";');
  });

  it("管理端推薦清單與網路輸入限制每頁最多一百筆", () => {
    const adminFinance = read("routers/admin/finance.ts");
    const cappedInputs = adminFinance.match(/limit: z\.number\(\)\.int\(\)\.min\(1\)\.max\(100\)\.default\(20\)/g) ?? [];

    expect(cappedInputs).toHaveLength(2);
  });
});
