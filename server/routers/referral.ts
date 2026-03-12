import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import {
  getUserById, updateUserProfile, getUserByReferralCode,
  createReferralReward, listReferralRewards,
  getOrCreateWallet, updateWalletBalance, createTransaction,
  getSettingByKey, getDb,
} from "../db";
import { wallets } from "../../drizzle/schema";
import { eq } from "drizzle-orm";
import crypto from "crypto";

function generateReferralCode(): string {
  return `PG${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

export const referralRouter = router({
  // ─── 取得我的推薦碼 ───
  getMyCode: protectedProcedure
    .query(async ({ ctx }) => {
      const user = await getUserById(ctx.user.id);
      if (!user) throw new Error("使用者不存在");

      // 如果還沒有推薦碼，自動生成
      if (!user.referralCode) {
        const code = generateReferralCode();
        await updateUserProfile(ctx.user.id, { referralCode: code });
        return { referralCode: code, totalRewards: 0, totalReferred: 0 };
      }

      const rewards = await listReferralRewards(ctx.user.id, "referrer");
      const totalRewards = rewards.reduce((sum, r) => sum + Number(r.points || 0), 0);

      return {
        referralCode: user.referralCode,
        totalRewards,
        totalReferred: rewards.length,
      };
    }),

  // ─── 使用推薦碼 ───
  useCode: protectedProcedure
    .input(z.object({ code: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const user = await getUserById(ctx.user.id);
      if (!user) throw new Error("使用者不存在");
      if (user.referrerId) throw new Error("您已經使用過推薦碼");

      const referrer = await getUserByReferralCode(input.code);
      if (!referrer) throw new Error("推薦碼不存在");
      if (referrer.id === ctx.user.id) throw new Error("不能使用自己的推薦碼");

      // 取得推薦獎勵設定
      const rewardSetting = await getSettingByKey("referral_reward_points");
      const rewardPoints = rewardSetting ? parseInt(rewardSetting.value) : 50;
      const referredRewardSetting = await getSettingByKey("referral_referred_reward_points");
      const referredRewardPoints = referredRewardSetting ? parseInt(referredRewardSetting.value) : 30;

      // 更新被推薦者的 referrerId
      await updateUserProfile(ctx.user.id, { referrerId: referrer.id });

      // 建立推薦獎勵記錄
      await createReferralReward({
        referrerId: referrer.id,
        referredId: ctx.user.id,
        rewardType: "signup",
        points: String(rewardPoints),
        status: "credited",
      });

      // 推薦者加積分
      const referrerWallet = await getOrCreateWallet(referrer.id);
      const newReferrerPoints = String(Number(referrerWallet.points) + rewardPoints);
      const db = await getDb();
      if (db) {
        await db.update(wallets).set({ points: newReferrerPoints }).where(eq(wallets.id, referrerWallet.id));
      }
      await createTransaction({
        walletId: referrerWallet.id,
        type: "POINTS_EARN",
        amount: String(rewardPoints),
        balanceBefore: referrerWallet.points,
        balanceAfter: newReferrerPoints,
        description: `推薦好友獎勵 (${user.name || "新用戶"})`,
        status: "COMPLETED",
      });

      // 被推薦者加積分
      const referredWallet = await getOrCreateWallet(ctx.user.id);
      const newReferredPoints = String(Number(referredWallet.points) + referredRewardPoints);
      if (db) {
        await db.update(wallets).set({ points: newReferredPoints }).where(eq(wallets.id, referredWallet.id));
      }
      await createTransaction({
        walletId: referredWallet.id,
        type: "POINTS_EARN",
        amount: String(referredRewardPoints),
        balanceBefore: referredWallet.points,
        balanceAfter: newReferredPoints,
        description: `新用戶推薦碼獎勵`,
        status: "COMPLETED",
      });

      return { success: true, pointsEarned: referredRewardPoints };
    }),

  // ─── 推薦記錄列表 ───
  myRewards: protectedProcedure
    .query(async ({ ctx }) => {
      return listReferralRewards(ctx.user.id, "referrer");
    }),

  // ─── 生成分享連結 ───
  getShareLink: protectedProcedure
    .input(z.object({ origin: z.string() }))
    .query(async ({ ctx, input }) => {
      const user = await getUserById(ctx.user.id);
      if (!user?.referralCode) {
        const code = generateReferralCode();
        await updateUserProfile(ctx.user.id, { referralCode: code });
        return { link: `${input.origin}/?ref=${code}`, code };
      }
      return { link: `${input.origin}/?ref=${user.referralCode}`, code: user.referralCode };
    }),
});
