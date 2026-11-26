import { describe, it, expect, vi } from "vitest";
vi.mock("./services/clientFeatureFlags", () => ({ getClientFeatureFlags: async () => ({ agentSubscriptionEnabled: true }) }));
import { createAgentSubscriptionsRouter } from "./routers/agentSubscriptions";
import type { AgentSubscriptionService } from "./services/agentSubscription";
import type { TrpcContext } from "./_core/context";
function synthetic() {
  const service = {
    getPlans: vi.fn(async () => ({ plans: [], capabilities: { canPurchase: false, canSubmitProof: false, canWithdraw: false }, message: "尚未開放" })),
    getMyStatus: vi.fn(), adminGetConfig: vi.fn(async () => ({ draftOnly: true })), adminSaveConfig: vi.fn(),
    createPurchase: vi.fn(), getMyPurchases: vi.fn(), submitProof: vi.fn(), adminListPurchases: vi.fn(), adminReviewPurchase: vi.fn(), getOperationReceipt: vi.fn(),
  };
  const router = createAgentSubscriptionsRouter(service as unknown as AgentSubscriptionService);
  const context = (role: "user" | "admin" | null): TrpcContext => ({
    req: {} as TrpcContext["req"], res: {} as TrpcContext["res"],
    user: role ? { id: role === "admin" ? 99 : 1, role, isActive: true } as TrpcContext["user"] : null,
  });
  return { service, member: router.createCaller(context("user")), admin: router.createCaller(context("admin")), anonymous: router.createCaller(context(null)) };
}
describe("subscription router isolated authenticated contract", () => {
  it("anonymous cannot query subscriptions", async () => {
    const f = synthetic(); await expect(f.anonymous.getPlans()).rejects.toMatchObject({ code: "UNAUTHORIZED" }); expect(f.service.getPlans).not.toHaveBeenCalled();
  });
  it("routes member read with actual account identity", async () => {
    const f = synthetic(); expect((await f.member.getPlans()).plans).toEqual([]);
    expect(f.service.getPlans).toHaveBeenCalledWith({ id: 1, role: "MEMBER" });
  });
  it("never upgrades agent/member to admin permission", async () => {
    const f = synthetic(); await expect(f.member.adminGetConfig()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(f.service.adminGetConfig).not.toHaveBeenCalled(); await f.admin.adminGetConfig();
    expect(f.service.adminGetConfig).toHaveBeenCalledWith({ id: 99, role: "ADMIN" });
  });
  it("rejects noninteger purchase and client-provided actor/role before service", async () => {
    const f = synthetic(); const input = { operationKey: "synthetic-create-01", expectedRevision: 0, expectedMoneyCents: 9900, planCode: "MONTHLY" as const, acceptedTermsVersion: "draft-1" };
    await expect(f.member.createPurchase({ ...input, expectedMoneyCents: 99.5 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(f.member.createPurchase({ ...input, actorId: 99 } as typeof input)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(f.service.createPurchase).not.toHaveBeenCalled();
  });
});
