import { newMemberFeatureProcedure } from "../services/newClientFeatureAccess";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../_core/trpc";
import * as D from "../../shared/agentRewards";
import {
  createAgentRewardsService,
  type AgentRewardsService,
  type AgentRewardsDependencies,
} from "../services/agentRewards";
import { createPostgresTrustedAgentRewardEvents } from "../services/agentRewardsEvents";
import { createPostgresAgentRewardsStore } from "../services/agentRewardsStore";
function actor(
  user: { id: number; role: string },
  admin = false
): D.RewardActor {
  if (admin && user.role !== "admin")
    throw new TRPCError({ code: "FORBIDDEN", message: "沒有金融管理權限" });
  return { id: user.id, role: user.role === "admin" ? "ADMIN" : "MEMBER" };
}
export function createAgentRewardsRouter(service: AgentRewardsService) {
  return router({
    getMyStatus: protectedProcedure.query(({ ctx }) =>
      service.getMyStatus(actor(ctx.user))
    ),
    getMyContributions: protectedProcedure
      .input(D.contributionInput.optional())
      .query(({ ctx, input }) =>
        service.getMyContributions(actor(ctx.user), input)
      ),
    getMyWithdrawals: protectedProcedure
      .input(D.rewardListInput.optional())
      .query(({ ctx, input }) =>
        service.getMyWithdrawals(actor(ctx.user), input)
      ),
    applyWithdrawal: newMemberFeatureProcedure("agentWithdrawalEnabled")
      .input(D.withdrawalApplyInput)
      .mutation(({ ctx, input }) =>
        service.applyWithdrawal(actor(ctx.user), input)
      ),
    consumeShipping: protectedProcedure
      .input(D.rewardConsumeInput)
      .mutation(({ ctx, input }) =>
        service.consumeShipping(actor(ctx.user), input)
      ),
    getLeaderboard: newMemberFeatureProcedure("agentLeaderboardEnabled")
      .input(D.leaderboardInput)
      .query(({ ctx, input }) =>
        service.getLeaderboard(actor(ctx.user), input)
      ),
    getMyLeaderboardPreference: protectedProcedure.query(({ ctx }) =>
      service.getMyLeaderboardPreference(actor(ctx.user))
    ),
    saveLeaderboardPreference: newMemberFeatureProcedure("agentLeaderboardEnabled")
      .input(D.leaderboardPreferenceInput)
      .mutation(({ ctx, input }) =>
        service.saveLeaderboardPreference(actor(ctx.user), input)
      ),
    getOperationReceipt: protectedProcedure
      .input(D.rewardReceiptInput)
      .query(({ ctx, input }) =>
        service.getOperationReceipt(actor(ctx.user), input)
      ),
    adminGetConfig: protectedProcedure.query(({ ctx }) =>
      service.adminGetConfig(actor(ctx.user, true))
    ),
    adminSaveConfig: protectedProcedure
      .input(D.rewardConfigInput)
      .mutation(({ ctx, input }) =>
        service.adminSaveConfig(actor(ctx.user, true), input)
      ),
    adminRecordPayment: protectedProcedure
      .input(D.rewardEventInput)
      .mutation(({ ctx, input }) =>
        service.adminRecordPayment(actor(ctx.user, true), input)
      ),
    adminRelease: protectedProcedure
      .input(D.rewardReleaseInput)
      .mutation(({ ctx, input }) =>
        service.adminRelease(actor(ctx.user, true), input)
      ),
    adminRecordRefund: protectedProcedure
      .input(D.rewardEventInput)
      .mutation(({ ctx, input }) =>
        service.adminRecordRefund(actor(ctx.user, true), input)
      ),
    adminListWithdrawals: protectedProcedure
      .input(D.rewardListInput.optional())
      .query(({ ctx, input }) =>
        service.adminListWithdrawals(actor(ctx.user, true), input)
      ),
    adminReviewWithdrawal: protectedProcedure
      .input(D.withdrawalReviewInput)
      .mutation(({ ctx, input }) =>
        service.adminReviewWithdrawal(actor(ctx.user, true), input)
      ),
    adminExportBatch: protectedProcedure
      .input(D.withdrawalBatchInput)
      .mutation(({ ctx, input }) =>
        service.adminExportBatch(actor(ctx.user, true), input)
      ),
    adminRecordBankResult: protectedProcedure
      .input(D.withdrawalResultInput)
      .mutation(({ ctx, input }) =>
        service.adminRecordBankResult(actor(ctx.user, true), input)
      ),
  });
}
/** Integrator must inject reviewed trusted event + private safety + manual artifact adapters.
 * No env/secret read here. Missing adapters deny money flows rather than manufacture success. */
export function createDefaultAgentRewardsRouter(
  dependencies: AgentRewardsDependencies = {}
) {
  const database = async () => { const { getDb } = await import("../db"); return getDb(); };
  const store = createPostgresAgentRewardsStore(database);
  return createAgentRewardsRouter(
    createAgentRewardsService(store, { ...dependencies, events: dependencies.events ?? createPostgresTrustedAgentRewardEvents(database) })
  );
}
export const agentRewardsRouter = createDefaultAgentRewardsRouter();
