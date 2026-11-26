import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../_core/trpc";
import { currentAgentProofInput } from "../../shared/agentSubscription";
import { adminSaveAgentConfigInput, createAgentPurchaseInput, submitAgentProofInput, reviewAgentPurchaseInput,
  agentPurchaseListInput, agentOperationReceiptInput } from "../../shared/agentSubscription";
import { createAgentSubscriptionService, type AgentSubscriptionService, type AgentActor } from "../services/agentSubscription";
import { createPostgresAgentSubscriptionStore } from "../services/agentSubscriptionStore";
import type { AgentRewardsService } from "../services/agentRewards";


/** Explicit role=admin only. Unknown/delegated staff paths fail closed until a separately
 * reviewed permission map is wired by the integrator; subscription never creates roles. */
function actor(user: { id: number; role: string }, admin = false): AgentActor {
  if (admin && user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "此帳號沒有訂閱管理權限" });
  return { id: user.id, role: user.role === "admin" ? "ADMIN" : "MEMBER" };
}
export function createAgentSubscriptionsRouter(service: AgentSubscriptionService, rewards?: Pick<AgentRewardsService, "getMyStatus">) {
  return router({
    getPlans: protectedProcedure.query(({ ctx }) => service.getPlans(actor(ctx.user))),
    getMyStatus: protectedProcedure.query(async ({ ctx }) => {
      const status = await service.getMyStatus(actor(ctx.user));
      if (!rewards) return status;
      const rewardCapability = await rewards.getMyStatus(actor(ctx.user));
      const b = rewardCapability.balances;
      return { ...status, rewardCapability, minimumPoints:rewardCapability.minimumPointQty, capabilities:{...status.capabilities,canWithdraw:rewardCapability.canWithdraw,blockers:rewardCapability.blockers}, rewardPoints: { availablePoints: b?.availablePointQty ?? null,
        withdrawablePoints: b?.withdrawablePointQty ?? null, frozenPoints: b?.reservedPointQty ?? null, sources: rewardCapability.state === "READY" ? rewardCapability.sourceGroups ?? null : null },
        message: "此處只顯示獨立新來源帳本；請至代理積分頁看永久斷訂只折運費、直推明細與真正提款能力。舊點及活動點不回填。" };
    }),
    adminGetConfig: protectedProcedure.query(({ ctx }) => service.adminGetConfig(actor(ctx.user, true))),
    adminSaveConfig: protectedProcedure.input(adminSaveAgentConfigInput).mutation(({ ctx, input }) => service.adminSaveConfig(actor(ctx.user, true), input)),
    createPurchase: protectedProcedure.input(createAgentPurchaseInput).mutation(({ ctx, input }) => service.createPurchase(actor(ctx.user), input)),
    getMyPurchases: protectedProcedure.input(agentPurchaseListInput.optional()).query(({ ctx, input }) => service.getMyPurchases(actor(ctx.user), input)),
    submitProof: protectedProcedure.input(submitAgentProofInput).mutation(({ ctx, input }) => service.submitProof(actor(ctx.user), input)),
    adminListPurchases: protectedProcedure.input(agentPurchaseListInput.optional()).query(({ ctx, input }) => service.adminListPurchases(actor(ctx.user, true), input)),
    adminGetCurrentProof: protectedProcedure.input(currentAgentProofInput).query(({ ctx, input }) => service.adminGetCurrentProof(actor(ctx.user, true), input)),
    adminReviewPurchase: protectedProcedure.input(reviewAgentPurchaseInput).mutation(({ ctx, input }) => service.adminReviewPurchase(actor(ctx.user, true), input)),
    getOperationReceipt: protectedProcedure.input(agentOperationReceiptInput).query(({ ctx, input }) => service.getOperationReceipt(actor(ctx.user), input)),
  });
}
// Lazy DB import: merely importing this router does not initialize a provider or connect.
const store = createPostgresAgentSubscriptionStore(async () => { const { getDb } = await import("../db"); return getDb(); });
export const agentSubscriptionsRouter = createAgentSubscriptionsRouter(createAgentSubscriptionService(store));
