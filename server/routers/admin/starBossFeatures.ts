import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { adminProcedure } from '../../_core/trpc';
import { readStarBossFeatures, saveStarBossFeatures } from '../../services/adminStarBossFeatures';
const strictAdmin = adminProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN', message: '僅本人管理員可操作星星老闆主開關' });
  return next({ ctx });
});
export const adminStarBossFeatureProcedures = {
  starBossFeatures: strictAdmin.query(() => readStarBossFeatures()),
  saveStarBossFeatures: strictAdmin.input(z.object({
    expectedMaster: z.boolean(), enablePointsWithMaster: z.boolean(),
    entries: z.object({ agentSubscriptionEnabled: z.boolean(), agentLeaderboardEnabled: z.boolean(), agentWithdrawalEnabled: z.boolean(), inviteCampaignEnabled: z.boolean(), seaExpressQuoteEnabled: z.boolean(), transportProtectionServiceEnabled: z.boolean() }).strict(),
  }).strict()).mutation(({ ctx, input }) => saveStarBossFeatures(ctx.user, input)),
};
