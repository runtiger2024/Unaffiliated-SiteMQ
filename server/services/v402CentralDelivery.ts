import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { inArray, sql } from "drizzle-orm";
import { systemSettings } from "../../drizzle/schema";
import { hasTaiwanDeliveryDetail, normalizeTaiwanAddress } from "../../shared/taiwanAddress";
import { detectRemoteArea } from "../../shared/remoteAreaDetector";
import { getRemoteDeliveryOptions } from "../../shared/remoteDeliveryConfig";
import { customerDeliveryArea, customerDeliveryLabel, CUSTOMER_DELIVERY_RELOAD_MESSAGE, CUSTOMER_DELIVERY_UNAVAILABLE_MESSAGE } from "../../shared/remoteDeliveryCustomerCopy";
import { loadRemoteDeliverySettings, remoteConfigFromRows, remoteSettingsRevision, REMOTE_SETTING_KEYS } from "./remoteDeliverySettings";
import { remoteDeliverySelectionSchema, type RemoteDeliverySelection } from "./remoteDeliverySelection";
import type { WarehouseDb } from "./warehouses";

export const v402CentralAddressFields = {
  shippingAddress: z.string().trim().min(1).max(500).optional(),
  expectedRemoteRevision: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  remoteSelection: remoteDeliverySelectionSchema.optional(),
};
export interface CentralDeliveryInput {
  shippingAddress?: string; expectedRemoteRevision?: string; remoteSelection?: RemoteDeliverySelection;
  deliveryLocationRate?: number; deliveryLocationName?: string;
}
export async function readV402CentralDeliveryOptions() {
  const config = await loadRemoteDeliverySettings();
  return { configRevision: config.revision, manualOptions: getRemoteDeliveryOptions(config).map(option => ({ id: option.id, areaName: customerDeliveryLabel(option.areaName), label: customerDeliveryLabel(option.label), fee: option.requiresConfirmation ? null : option.fee, level: option.level, requiresConfirmation: option.requiresConfirmation === true })) };
}
/** Adapts actual canonical geography/options; no pricing or postal core modifications.
 * tx takes the SAME advisory lock as the existing configuration writer. */
export async function resolveV402CentralDelivery(input: CentralDeliveryInput, tx?: Pick<WarehouseDb, "select" | "execute">) {
  let config: Awaited<ReturnType<typeof loadRemoteDeliverySettings>>;
  try {
    if (tx) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('runpiggy.remote-delivery-settings.v389'))`);
      const rows = await tx.select({ key: systemSettings.key, value: systemSettings.value }).from(systemSettings).where(inArray(systemSettings.key, [...REMOTE_SETTING_KEYS]));
      config = { ...remoteConfigFromRows(rows), revision: remoteSettingsRevision(rows), addressRuleSupport: 1 };
    } else config = await loadRemoteDeliverySettings();
  } catch (cause) { throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: CUSTOMER_DELIVERY_UNAVAILABLE_MESSAGE, cause }); }
  const selection = input.remoteSelection;
  const expected = input.expectedRemoteRevision ?? selection?.expectedRevision;
  if (expected && expected !== config.revision || selection && selection.expectedRevision !== config.revision) {
    throw new TRPCError({ code: "CONFLICT", message: CUSTOMER_DELIVERY_RELOAD_MESSAGE });
  }
  const options = getRemoteDeliveryOptions(config);
  const publicOptions = options.map(option => ({ id: option.id, areaName: customerDeliveryLabel(option.areaName), label: customerDeliveryLabel(option.label), fee: option.requiresConfirmation ? null : option.fee, level: option.level, requiresConfirmation: option.requiresConfirmation === true }));
  const address = input.shippingAddress?.trim() ?? selection?.address?.trim();
  // Compare parser-equivalent glyphs only; retain the original address and every real address-change guard.
  if (selection && input.shippingAddress && (selection.source === "auto" || selection.address !== undefined) && normalizeTaiwanAddress(selection.address ?? "") !== normalizeTaiwanAddress(address ?? "")) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "請依目前收件地址重新確認派送地區。" });
  }
  if (address && !hasTaiwanDeliveryDetail(address)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "請填寫完整收件地址（縣市、行政區與門牌），再確認派送地區。" });
  }
  const auto = address ? detectRemoteArea(address, config) : null;
  let fee: number, name: string, source: "auto" | "manual" | "legacy";
  if (selection?.source === "manual") {
    const option = options.find(item => item.id === selection.optionId);
    // A literal pending scope cannot be bypassed with a normal/general choice.
    if (!option || option.requiresConfirmation || auto?.requiresConfirmation || auto?.isRemote && (option.fee !== auto.fee || option.level !== auto.level)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "此地區的派送費需客服確認，請重新選擇或聯絡客服。" });
    }
    fee = option.fee; name = customerDeliveryLabel(option.areaName); source = "manual";
  } else if (auto) {
    if (auto.requiresConfirmation || auto.resolutionStatus !== "matched") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "地址尚未確認派送費，請補充完整地址、手動確認派送地區或聯絡客服。" });
    }
    fee = auto.fee; name = customerDeliveryArea(auto); source = "auto";
  } else {
    // Address-less, old legal preview remains compatible, but only canonical fees/options.
    const requestedFee = input.deliveryLocationRate ?? 0;
    const requestedName = input.deliveryLocationName?.trim();
    const matches = options.filter(option => !option.requiresConfirmation && option.fee === requestedFee && (!requestedName || option.areaName === requestedName || option.label === requestedName));
    if (!matches.length || requestedFee > 0 && !requestedName || config.coveragePolicy === "confirmed_only" || config.zones.some(zone => zone.addressRules?.length)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "請提供收件地址或重新手動確認派送地區。" });
    }
    fee = matches[0].fee; name = requestedName ? customerDeliveryLabel(matches[0].areaName) : "一般地區"; source = "legacy";
  }
  if (!Number.isFinite(fee) || fee < 0) throw new TRPCError({ code: "BAD_REQUEST", message: CUSTOMER_DELIVERY_UNAVAILABLE_MESSAGE });
  return { deliveryLocationRate: fee, deliveryLocationName: name, configRevision: config.revision, source, requiresConfirmation: false as const, manualOptions: publicOptions };
}
