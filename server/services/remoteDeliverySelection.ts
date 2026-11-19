import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { detectRemoteArea } from "../../shared/remoteAreaDetector";
import { getRemoteDeliveryOptions } from "../../shared/remoteDeliveryConfig";
import { CUSTOMER_DELIVERY_RELOAD_MESSAGE, CUSTOMER_DELIVERY_UNAVAILABLE_MESSAGE } from "../../shared/remoteDeliveryCustomerCopy";
import { loadRemoteDeliverySettings } from "./remoteDeliverySettings";

/** Reference quotes only; actual shipment/order settlement keeps its existing contract. */
export const remoteDeliverySelectionSchema = z.object({
  source: z.enum(["auto", "manual"]),
  optionId: z.string().min(1).max(2048).optional(),
  address: z.string().max(2000).optional(),
  expectedRevision: z.string().regex(/^[a-f0-9]{64}$/, CUSTOMER_DELIVERY_RELOAD_MESSAGE),
}).strict().superRefine((selection, ctx) => {
  if (selection.source === "manual" && !selection.optionId) {
    ctx.addIssue({ code: "custom", path: ["optionId"], message: "請重新手動選擇派送地區後再試算。" });
  }
  if (selection.source === "auto" && !selection.address?.trim()) {
    ctx.addIssue({ code: "custom", path: ["address"], message: "請提供完整地址並重新確認派送地區後再試算。" });
  }
});

export type RemoteDeliverySelection = z.infer<typeof remoteDeliverySelectionSchema>;

/**
 * Read one config snapshot and resolve pricing from it, never from a client fee.
 * Bare legacy reference requests remain supported only before address-rule rollout.
 */
export async function resolveRemoteDeliverySelectionRate(
  input: { remoteSelection?: RemoteDeliverySelection; deliveryLocationRate: number },
  defaultLegacy?: Record<string, string[]>,
): Promise<number> {
  let config: Awaited<ReturnType<typeof loadRemoteDeliverySettings>>;
  try {
    config = await loadRemoteDeliverySettings(defaultLegacy);
  } catch (cause) {
    throw new TRPCError({ code: "BAD_REQUEST", message: CUSTOMER_DELIVERY_UNAVAILABLE_MESSAGE, cause });
  }

  const selection = input.remoteSelection;
  if (!selection) {
    if (config.coveragePolicy === "confirmed_only" || config.zones.some(zone => zone.addressRules?.length)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "請將 App 更新至最新版，並重新確認派送地區後再試算。" });
    }
    return input.deliveryLocationRate;
  }

  if (selection.expectedRevision !== config.revision) {
    throw new TRPCError({ code: "CONFLICT", message: CUSTOMER_DELIVERY_RELOAD_MESSAGE });
  }

  if (selection.source === "manual") {
    const option = getRemoteDeliveryOptions(config).find(item => item.id === selection.optionId);
    if (!option) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "請重新選擇派送地區後再試算。" });
    }
    if (option.requiresConfirmation) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "此地區的派送費需客服確認，請聯絡客服後再試算。" });
    }
    const automatic = selection.address?.trim() ? detectRemoteArea(selection.address, config) : null;
    if (automatic?.requiresConfirmation || automatic?.isRemote && (option.fee !== automatic.fee || option.level !== automatic.level)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "請依目前收件地址重新確認派送地區；已命中偏遠或待確認範圍不可改為一般地區。" });
    }
    // The canonical explicit manual 'normal' option is deliberately zero.
    return option.fee;
  }

  if (!selection.address?.trim()) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "請提供完整地址並重新確認派送地區後再試算。" });
  }
  const result = detectRemoteArea(selection.address, config);
  if (result.requiresConfirmation || result.resolutionStatus !== "matched") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "地址尚未確認派送費，請補充完整地址、手動確認派送地區或聯絡客服後再試算。" });
  }
  return result.fee;
}
