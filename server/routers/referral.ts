import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, publicProcedure, createRateLimitedProtectedProcedure } from "../_core/trpc";
import {
  getUserById, getUsersByIds, updateUserProfile, getUserByReferralCode,
  listReferralRewards, getReferralRewardSummary,
  getSettingByKey, getDb,
  getUserReferrerInfo, getReferredByUser,
} from "../db";
import { users } from "../../drizzle/schema";
import { eq } from "drizzle-orm";
import { referralRewardConfig, displayedRewardPoints } from "../services/referralRewardPoints";
import { readOrdinaryReferralPolicy } from "../services/ordinaryReferralPolicy";

// Rate limited: 5 requests per minute per user for referral code usage
const rateLimitedReferralProcedure = createRateLimitedProtectedProcedure("referral-useCode", 5, 60_000);

async function requireReferralDb() {
  if (!await getDb()) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "推薦資訊暫時無法讀取，請稍後再試" });
}

async function bindingEnabled(memberConfig: Record<string, unknown>): Promise<boolean> {
  if (memberConfig.enableReferral === true) return true; // Sharing only, never legacy credits.
  const setting = await getSettingByKey("feature_config");
  const f = referralRewardConfig(setting?.value);
  return f.agentSubscriptionEnabled === true &&
    f.agentSubscriptionFinancialStageApproved === true && f.agentSubscriptionSchemaVersion === 1 &&
    f.agentRewardsEnabled === true && f.agentRewardFinancialStageApproved === true &&
    f.agentRewardsSchemaVersion === 1 && f.agentRewardBusinessBridgeApproved === true;
}

/**
 * 推薦碼 = 會員編號 (RP 開頭)
 * 用戶可以直接用會員編號作為推薦碼分享給好友
 */
export const referralRouter = router({
  // ─── 公開取得推薦獎勵規則設定（客戶端顯示用）───
  getConfig: publicProcedure.query(async () => {
    await requireReferralDb();
    const memberConfigSetting = await getSettingByKey("member_config");
    const memberConfig = referralRewardConfig(memberConfigSetting?.value);
    const db = await getDb();
    if (!db) throw new TRPCError({code:"INTERNAL_SERVER_ERROR",message:"推薦資訊暫時無法讀取"});
    const policy = await db.transaction(tx => readOrdinaryReferralPolicy(tx));
    return {
      enableReferral: await bindingEnabled(memberConfig),
      referrerPoints: 0,
      refereePoints: 0,
      pointsPerShipment: policy.configuredPoints,
      maxMonthlyReferralPoints: policy.configuredCap,
      monthlyCapEnabled: policy.cap.enabled,
      ordinaryRewardEnabled: policy.ready && !!policy.policyStartsAt && Date.now() >= Date.parse(policy.policyStartsAt),
      rewardTrigger: "CONFIRMED_MAIN_SHIPPING_AND_COMPLETED" as const,
      ordinaryRewardUsage: "SHIPPING_ONLY" as const,
      signupRewardEnabled: false as const,
      withdrawalScopeDecision: "A" as const,
      monthTimeZone: "Asia/Taipei" as const,
    };
  }),

  // ─── 取得我的推薦資訊（會員編號即推薦碼）───
  getMyCode: protectedProcedure
    .query(async ({ ctx }) => {
      await requireReferralDb();
      const user = await getUserById(ctx.user.id);
      if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "使用者不存在" });

      // 會員編號即推薦碼
      const referralCode = user.memberNo || user.referralCode || "生成中";

      // 如果有 memberNo 但 referralCode 還沒同步，自動同步
      if (user.memberNo && user.referralCode !== user.memberNo) {
        await updateUserProfile(ctx.user.id, { referralCode: user.memberNo });
      }

      const summary = await getReferralRewardSummary(ctx.user.id, "referrer");

      return {
        referralCode,
        memberNo: user.memberNo || null,
        totalRewards: summary.totalPoints,
        totalReferred: summary.totalRewards,
      };
    }),

  // ─── 使用推薦碼（會員編號）───
  // Rate limited: 5 requests per minute per user
  useCode: rateLimitedReferralProcedure
    .input(z.object({ code: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      // Dynamic admin configuration; fail closed before any referral/wallet write.
      const memberConfigSetting = await getSettingByKey("member_config");
      const memberConfig = referralRewardConfig(memberConfigSetting?.value);
      if (!await bindingEnabled(memberConfig)) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "推薦功能尚未啟用" });
      }

      const user = await getUserById(ctx.user.id);
      if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "使用者不存在" });
      if (user.referrerId) throw new TRPCError({ code: "BAD_REQUEST", message: "您已經使用過推薦碼" });

      const code = input.code.toUpperCase().trim();

      // 先用 memberNo 查找，再用 referralCode 查找
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      let referrer: any = null;
      const byMemberNo = await db.select().from(users).where(eq(users.memberNo, code)).limit(1);
      if (byMemberNo.length > 0) {
        referrer = byMemberNo[0];
      } else {
        referrer = await getUserByReferralCode(code);
      }

      if (!referrer) throw new TRPCError({ code: "NOT_FOUND", message: "推薦碼不存在，請確認會員編號是否正確" });
      if (referrer.id === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "不能使用自己的推薦碼" });

      // 更新被推薦者的 referrerId
      await updateUserProfile(ctx.user.id, { referrerId: referrer.id });

      // Binding remains available to ordinary members. Signup has no confirmed main-freight
      // event and must NEVER credit either legacy wallet, even when old settings are enabled.
      // Ordinary eligible new referrals earn shipping-only points after true paid + completion.

      return {
        success: true,
        pointsEarned: 0,
        referrerName: referrer.name || "好友",
        referrerMemberNo: referrer.memberNo || "",
      };
    }),

  // ─── 推薦記錄列表 ───
  myRewards: protectedProcedure
    .query(async ({ ctx }) => {
      await requireReferralDb();
      const rewards = await listReferralRewards(ctx.user.id, "referrer");
      const referredUsers = await getUsersByIds(rewards.map((reward: any) => reward.referredId));
      const referredById = new Map(referredUsers.map((user) => [user.id, user]));
      const enriched = rewards.map((r: any) => {
        const referred = referredById.get(r.referredId);
        return {
          ...r,
          referredName: referred?.name || "用戶",
          referredMemberNo: referred?.memberNo || "",
        };
      });
      return enriched;
    }),

  // ─── 我的介紹人 ───
  myReferrer: protectedProcedure
    .query(async ({ ctx }) => {
      await requireReferralDb();
      return getUserReferrerInfo(ctx.user.id);
    }),

  // ─── 我介紹的所有人 ───
  myReferredUsers: protectedProcedure
    .query(({ ctx }) => getReferredByUser(ctx.user.id)),

  // ─── 生成分享連結 ───
  getShareLink: protectedProcedure
    .input(z.object({ origin: z.string() }))
    .query(async ({ ctx, input }) => {
      await requireReferralDb();
      const user = await getUserById(ctx.user.id);
      if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "使用者不存在" });
      // 使用會員編號作為推薦碼
      const code = user?.memberNo || user?.referralCode || "";
      if (!code) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "推薦碼尚未產生，請稍後重新載入" });
      if (user?.memberNo && user.referralCode !== user.memberNo) {
        await updateUserProfile(ctx.user.id, { referralCode: user.memberNo });
      }
      return { link: `${new URL(input.origin).origin}/?ref=${encodeURIComponent(code)}`, code };
    }),
});
