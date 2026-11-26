import { describe, it, expect, vi } from "vitest";
vi.mock("./services/clientFeatureFlags", () => ({ getClientFeatureFlags: async () => ({ agentSubscriptionEnabled: true }) }));
import { Router, type Request, type Response, type RequestHandler } from "express";
import { TRPCError } from "@trpc/server";
import { createAgentSubscriptionsRouter } from "./routers/agentSubscriptions";
import { registerAgentSubscriptionAppRoutes } from "./routers/agentSubscriptionsApp";
import type { AgentSubscriptionService } from "./services/agentSubscription";
import { adminSaveAgentConfigInput, defaultAgentConfig } from "../shared/agentSubscription";
import type { User } from "../drizzle/schema";
import { isPrivateWebQuery } from "../client/src/lib/v402W0/session";
function fixture() {
  const unknown = { state: "UNKNOWN", operationKey: "synthetic-operation-01", retryAllowed: false, message: "原結果待確認" };
  const service = {
    getPlans: vi.fn(async () => ({ plans: [], capabilities: { canPurchase: false, canWithdraw: false }, message: "尚未開放" })),
    getMyStatus: vi.fn(async () => ({ rewardPoints: { availablePoints: null }, capabilities: { canWithdraw: false } })),
    getMyPurchases: vi.fn(async () => ({ purchases: null, nextBeforeId: null })),
    createPurchase: vi.fn(async () => { throw new TRPCError({ code: "PRECONDITION_FAILED", message: "尚未開放" }); }),
    submitProof: vi.fn(async () => { throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "原結果待確認" }); }),
    getOperationReceipt: vi.fn(async () => unknown), adminGetConfig: vi.fn(), adminSaveConfig: vi.fn(), adminListPurchases: vi.fn(), adminReviewPurchase: vi.fn(),
  };
  const subscription = createAgentSubscriptionsRouter(service as unknown as AgentSubscriptionService);
  const routes = Router(), ok = vi.fn(), callerError = vi.fn();
  registerAgentSubscriptionAppRoutes(routes, { ok, callerError }, context => subscription.createCaller(context));
  const user = { id: 7, role: "user", isActive: true } as User;
  async function invoke(method: "get" | "post", path: string, options: { body?: unknown; query?: Record<string, unknown>; params?: Record<string, string>; anonymous?: boolean; inactive?: boolean } = {}) {
    const layer = routes.stack.find((entry: { route?: { path: string; methods: Record<string, boolean> } }) => entry.route?.path === path && entry.route.methods[method]);
    if (!layer) throw new Error(`Missing route ${path}`);
    const req = { body: options.body, query: options.query ?? {}, params: options.params ?? {}, ...(options.anonymous ? {} : { appUser: { ...user, isActive: !options.inactive } }) } as unknown as Request;
    const handle = layer.route.stack[0].handle as RequestHandler;
    await handle(req, {} as Response, () => { throw new Error("unexpected next"); });
  }
  return { service, routes, ok, callerError, invoke };
}
const base = "/api/v1/agent-subscriptions";
const purchase = { operationKey: "synthetic-operation-01", expectedRevision: 0, planCode: "MONTHLY", expectedMoneyCents: 9900, acceptedTermsVersion: "draft-b-1" };
const proof = { operationKey: "synthetic-operation-01", purchaseId: 9, expectedRevision: 0, proofRef: { kind: "PAYMENT_IMAGE", url: "https://res.cloudinary.com/synthetic/image/upload/p.jpg" } };
describe("central member bridge isolated integration", () => {
  it("registers exactly six member routes, no withdrawal/admin/protection/payment", () => {
    const f = fixture(); expect(f.routes.stack).toHaveLength(6);
    expect(f.routes.stack.map((s: { route: { path: string } }) => s.route.path).join(" ")).not.toMatch(/withdraw|admin|protection|payment/);
  });
  it.each(["plans", "status", "purchases"]) ("read %s preserves disabled/unknown data and server actor", async route => {
    const f = fixture(); await f.invoke("get", `${base}/${route}`); expect(f.callerError).not.toHaveBeenCalled();
    const fn = route === "plans" ? f.service.getPlans : route === "status" ? f.service.getMyStatus : f.service.getMyPurchases;
    expect(fn.mock.calls[0]?.[0]).toEqual({ id: 7, role: "MEMBER" });
    if (route === "status") expect(f.ok.mock.calls[0]?.[1].rewardPoints.availablePoints).toBeNull();
    if (route === "purchases") expect(f.ok.mock.calls[0]?.[1].purchases).toBeNull();
  });
  it.each(["anonymous", "inactive"])("%s identity cannot invoke service", async mode => {
    const f = fixture(); await f.invoke("get", `${base}/plans`, { anonymous: mode === "anonymous", inactive: mode === "inactive" });
    expect(f.service.getPlans).not.toHaveBeenCalled(); expect(f.ok).not.toHaveBeenCalled(); expect(f.callerError.mock.calls[0]?.[1]).toMatchObject({ code: "UNAUTHORIZED" });
  });
  it.each([{ limit: "0" }, { limit: "31.5" }, { limit: "101" }, { beforeId: "9007199254740992" }, { status: ["SUBMITTED"] }])("invalid pagination %j is BAD_REQUEST", async query => {
    const f = fixture(); await f.invoke("get", `${base}/purchases`, { query }); expect(f.service.getMyPurchases).not.toHaveBeenCalled(); expect(f.callerError.mock.calls[0]?.[1]).toMatchObject({ code: "BAD_REQUEST" });
  });
  it("valid pagination is parsed once and delegated to original zod caller", async () => {
    const f = fixture(); await f.invoke("get", `${base}/purchases`, { query: { limit: "30", beforeId: "20", status: "SUBMITTED" } });
    expect(f.service.getMyPurchases).toHaveBeenCalledWith({ id: 7, role: "MEMBER" }, { limit: 30, beforeId: 20, status: "SUBMITTED" });
  });
  it("disabled create preserves original key/error, not success or retry", async () => {
    const f = fixture(); await f.invoke("post", `${base}/purchases`, { body: purchase });
    expect(f.service.createPurchase).toHaveBeenCalledTimes(1); expect(f.service.createPurchase).toHaveBeenCalledWith({ id: 7, role: "MEMBER" }, purchase);
    expect(f.ok).not.toHaveBeenCalled(); expect(f.callerError.mock.calls[0]?.[1]).toMatchObject({ code: "PRECONDITION_FAILED" });
  });
  it("forged member/role extra input fails original strict input schema", async () => {
    const f = fixture(); await f.invoke("post", `${base}/purchases`, { body: { ...purchase, userId: 99, role: "admin" } });
    expect(f.service.createPurchase).not.toHaveBeenCalled(); expect(f.callerError.mock.calls[0]?.[1]).toMatchObject({ code: "BAD_REQUEST" });
  });
  it.each([{ id: "8", body: proof }, { id: "9", body: { ...proof, purchaseId: "9" } }, { id: "9.5", body: proof }])("proof path and original body must match %j", async input => {
    const f = fixture(); await f.invoke("post", `${base}/purchases/:id/proof`, { params: { id: input.id }, body: input.body });
    expect(f.service.submitProof).not.toHaveBeenCalled(); expect(f.callerError.mock.calls[0]?.[1]).toMatchObject({ code: "BAD_REQUEST" });
  });
  it("matching proof unknown persistence stays error, one dispatch only", async () => {
    const f = fixture(); await f.invoke("post", `${base}/purchases/:id/proof`, { params: { id: "9" }, body: proof });
    expect(f.service.submitProof).toHaveBeenCalledTimes(1); expect(f.service.submitProof).toHaveBeenCalledWith({ id: 7, role: "MEMBER" }, proof);
    expect(f.ok).not.toHaveBeenCalled(); expect(f.callerError.mock.calls[0]?.[1]).toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
  it("receipt UNKNOWN stays UNKNOWN, not new mutation", async () => {
    const f = fixture(); await f.invoke("get", `${base}/operation-receipt`, { query: { operationKey: purchase.operationKey, kind: "PROOF" } });
    expect(f.ok.mock.calls[0]?.[1]).toMatchObject({ state: "UNKNOWN", retryAllowed: false, operationKey: purchase.operationKey }); expect(f.service.submitProof).not.toHaveBeenCalled();
  });
  it.each(["CONFIG", "REVIEW"])("member bridge never opens %s receipt even if actor admin", async kind => {
    const f = fixture(); await f.invoke("get", `${base}/operation-receipt`, { query: { operationKey: purchase.operationKey, kind } });
    expect(f.service.getOperationReceipt).not.toHaveBeenCalled(); expect(f.callerError.mock.calls[0]?.[1]).toMatchObject({ code: "BAD_REQUEST" });
  });
  it("default B does not verify identity, enable plans or fake balances", () => {
    const c = defaultAgentConfig().config; expect(c.settlementPolicy).toBe("B_ELIGIBLE_SOURCES"); expect(c.cashEligibilityPolicy).toBe("NOT_READY"); expect(c.enabled).toBe(false); expect(c.plans.QUARTERLY.moneyCents).toBeNull(); expect(c.plans.YEARLY.moneyCents).toBe(360000); expect(c.termsVersion).toBe("draft-b-1");
  });
  it.each(["A_ALL_AVAILABLE", "UNDECIDED"])("direct admin input cannot restore policy %s", settlementPolicy => {
    const raw = { operationKey: purchase.operationKey, expectedRevision: 0, config: { ...defaultAgentConfig().config, settlementPolicy } };
    expect(adminSaveAgentConfigInput.safeParse(raw).success).toBe(false);
  });
  it("subscription queries are private, existing public catalog is untouched", () => {
    expect(isPrivateWebQuery({ queryKey: [["agentSubscriptions", "getMyPurchases"]] })).toBe(true);
    expect(isPrivateWebQuery({ queryKey: [["mall", "products"]] })).toBe(false);
  });
});
