import { TRPCError } from "@trpc/server";
import type { Request, Response, Router } from "express";
import type { User } from "../../drizzle/schema";
import { agentOperationReceiptInput } from "../../shared/agentSubscription";
import { agentSubscriptionsRouter } from "./agentSubscriptions";

type MemberCaller = Pick<ReturnType<typeof agentSubscriptionsRouter.createCaller>,
  "getPlans" | "getMyStatus" | "getMyPurchases" | "createPurchase" | "submitProof" | "getOperationReceipt">;
interface BridgeContext { user: User; req: Request; res: Response }
interface BridgeEnvelope {
  ok: (res: Response, data: unknown) => unknown;
  callerError: (res: Response, error: unknown, fallback: string) => unknown;
}
const badInput = (): never => { throw new TRPCError({ code: "BAD_REQUEST", message: "訂閱資料格式無效，請重新讀取後再確認" }); };
function queryInteger(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return badInput();
  const result = Number(value);
  if (!Number.isSafeInteger(result)) return badInput();
  return result;
}
/** Mount ONLY after the existing /api/v1 resolveUser middleware. Caller receives
 * server-resolved identity, never body/query userId or role. No mutation retry. */
export function registerAgentSubscriptionAppRoutes(
  routes: Pick<Router, "get" | "post">,
  envelope: BridgeEnvelope,
  callerFactory: (context: BridgeContext) => MemberCaller = context => agentSubscriptionsRouter.createCaller(context),
): void {
  const caller = (req: Request, res: Response) => {
    const user = (req as Request & { appUser?: User }).appUser;
    if (!user || !Number.isSafeInteger(user.id) || user.id < 1 || !user.isActive)
      throw new TRPCError({ code: "UNAUTHORIZED", message: "請先登入有效的會員帳號" });
    return callerFactory({ user, req, res });
  };
  const readError = "訂閱資料暫時無法確認，請稍後重新讀取";
  const writeError = "原操作結果尚未確認，請保留原操作識別，不要重送或再次轉帳";
  routes.get("/api/v1/agent-subscriptions/plans", async (req, res) => {
    try { return envelope.ok(res, await caller(req, res).getPlans()); }
    catch (error: unknown) { return envelope.callerError(res, error, readError); }
  });
  routes.get("/api/v1/agent-subscriptions/status", async (req, res) => {
    try { return envelope.ok(res, await caller(req, res).getMyStatus()); }
    catch (error: unknown) { return envelope.callerError(res, error, readError); }
  });
  routes.get("/api/v1/agent-subscriptions/purchases", async (req, res) => {
    try {
      const limit = queryInteger(req.query.limit), beforeId = queryInteger(req.query.beforeId);
      const status = req.query.status;
      if (status !== undefined && (typeof status !== "string" || !["AWAITING_PROOF", "SUBMITTED", "APPROVED", "REJECTED"].includes(status))) badInput();
      return envelope.ok(res, await caller(req, res).getMyPurchases({
        ...(limit === undefined ? {} : { limit }), ...(beforeId === undefined ? {} : { beforeId }),
        ...(status === undefined ? {} : { status: status as "AWAITING_PROOF" | "SUBMITTED" | "APPROVED" | "REJECTED" }),
      }));
    } catch (error: unknown) { return envelope.callerError(res, error, readError); }
  });
  routes.post("/api/v1/agent-subscriptions/purchases", async (req, res) => {
    try { return envelope.ok(res, await caller(req, res).createPurchase(req.body)); }
    catch (error: unknown) { return envelope.callerError(res, error, writeError); }
  });
  routes.post("/api/v1/agent-subscriptions/purchases/:id/proof", async (req, res) => {
    try {
      const id = queryInteger(req.params.id);
      if (!id || !req.body || req.body.purchaseId !== id) badInput();
      return envelope.ok(res, await caller(req, res).submitProof(req.body));
    } catch (error: unknown) { return envelope.callerError(res, error, writeError); }
  });
  routes.get("/api/v1/agent-subscriptions/operation-receipt", async (req, res) => {
    try {
      const input = agentOperationReceiptInput.safeParse({ kind: req.query.kind, operationKey: req.query.operationKey });
      if (!input.success || (input.data.kind !== "PURCHASE" && input.data.kind !== "PROOF"))
        throw new TRPCError({ code: "BAD_REQUEST", message: "只能查詢本人原訂閱或憑證操作" });
      return envelope.ok(res, await caller(req, res).getOperationReceipt(input.data));
    } catch (error: unknown) { return envelope.callerError(res, error, readError); }
  });
}
