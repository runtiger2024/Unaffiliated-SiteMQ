import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, publicProcedure, createRateLimitedProtectedProcedure } from "../_core/trpc";
import {
  getUserById, getUsersByIds, updateUserProfile, getUserByReferralCode,
  createReferralReward, listReferralRewards, getReferralRewardSummary,
  getOrCreateWallet, createTransaction,
  atomicAddPoints,
  getSettingByKey, getDb,
  getUserReferrerInfo, getReferredByUser,
} from "../db";
import { wallets, users } from "../../drizzle/schema";
import { eq, sql } from "drizzle-orm";

// Rate limited: 5 requests per minute per user for referral code usage
const rateLimitedReferralProcedure = createRateLimitedProtectedProcedure("referral-useCode", 5, 60_000);

async function requireReferralDb() {
  if (!await getDb()) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "推薦資訊暫時無法讀取，請稍後再試" });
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
    let memberConfig: any = {};
    if (memberConfigSetting?.value) {
      const v = memberConfigSetting.value;
      try { memberConfig = typeof v === "string" ? JSON.parse(v) : v; } catch {}
    }
    return {
      enableReferral: memberConfig.enableReferral !== false,
      referrerPoints: Number(memberConfig.referrerPoints) || 100,
      refereePoints: Number(memberConfig.refereePoints) || 50,
      pointsPerShipment: Number(memberConfig.pointsPerShipment) || 10,
      maxMonthlyReferralPoints: Number(memberConfig.maxMonthlyReferralPoints) || 1000,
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

      // 取得推薦獎勵設定（從 member_config JSON 讀取，與管理後台設定一致）
      const memberConfigSetting = await getSettingByKey("member_config");
      let memberConfig: any = {};
      if (memberConfigSetting?.value) {
        const v = memberConfigSetting.value;
        try { memberConfig = typeof v === "string" ? JSON.parse(v) : v; } catch {}
      }
      // 推薦者獎勵積分（預設 100）
      const rewardPoints = Number(memberConfig.referrerPoints) || 100;
      // 被推薦者獎勵積分（預設 50）
      const referredRewardPoints = Number(memberConfig.refereePoints) || 50;

      // 更新被推薦者的 referrerId
      await updateUserProfile(ctx.user.id, { referrerId: referrer.id });

      // 建立推薦獎勵記錄 - 推薦者
      await createReferralReward({
        referrerId: referrer.id,
        referredId: ctx.user.id,
        rewardType: "signup",
        points: String(rewardPoints),
        status: "credited",
      });

      // 推薦者加積分（原子操作，防止並發 Race Condition）
      const referrerWallet = await getOrCreateWallet(referrer.id);
      const referrerPointsBefore = referrerWallet.points;
      await atomicAddPoints(referrerWallet.id, String(rewardPoints));
      const newReferrerPoints = String(Number(referrerPointsBefore) + rewardPoints);
      await createTransaction({
        walletId: referrerWallet.id,
        type: "POINTS_EARN",
        amount: String(rewardPoints),
        balanceBefore: referrerPointsBefore,
        balanceAfter: newReferrerPoints,
        description: `推薦好友獎勵 (${user.name || "新用戶"} - ${user.memberNo || ""})`,
        status: "COMPLETED",
      });

      // 被推薦者加積分
      await createReferralReward({
        referrerId: referrer.id,
        referredId: ctx.user.id,
        rewardType: "signup",
        points: String(referredRewardPoints),
        status: "credited",
      });

      const referredWallet = await getOrCreateWallet(ctx.user.id);
      const referredPointsBefore = referredWallet.points;
      await atomicAddPoints(referredWallet.id, String(referredRewardPoints));
      const newReferredPoints = String(Number(referredPointsBefore) + referredRewardPoints);
      await createTransaction({
        walletId: referredWallet.id,
        type: "POINTS_EARN",
        amount: String(referredRewardPoints),
        balanceBefore: referredPointsBefore,
        balanceAfter: newReferredPoints,
        description: `新用戶推薦碼獎勵 (推薦人: ${referrer.name || ""} - ${referrer.memberNo || ""})`,
        status: "COMPLETED",
      });

      return {
        success: true,
        pointsEarned: referredRewardPoints,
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
