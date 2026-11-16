import { TRPCError } from "@trpc/server";
import type { MallReturnDTO } from "../../shared/mall";

/**
 * V394 policy: the public mall no longer supports cancellation refunds or
 * return/refund workflows. Keep legacy RPC contracts mounted for old clients,
 * but fail before parsing, database access, or provider/service calls.
 */
export function denyMallRefundWorkflow(): never {
  throw new TRPCError({
    code: "FORBIDDEN",
    message: "商城目前不提供退貨或退款服務",
  });
}

/** Compatibility-typed guard for legacy procedures returning MallReturnDTO. */
export function denyMallRefundWorkflowAsReturn(): MallReturnDTO {
  return denyMallRefundWorkflow();
}
