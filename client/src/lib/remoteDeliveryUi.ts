import {
  getRemoteDeliveryOptions,
  isRemoteResultUsable,
  normalizeRemoteDeliveryConfig,
  type RemoteDeliveryConfig,
  type RemoteDeliveryOption,
} from "@shared/remoteDeliveryConfig";
import { CUSTOMER_DELIVERY_RELOAD_MESSAGE, customerDeliveryArea, customerDeliveryConfirmation, customerDeliveryLabel } from "@shared/remoteDeliveryCustomerCopy";

/** Only the canonical config is a valid source; loading/missing data is not free delivery. */
export function readPublicRemoteConfig(value: unknown): RemoteDeliveryConfig | null {
  if (!value || typeof value !== "object") return null;
  const payload = value as { remoteDeliveryConfig?: unknown; remoteAreas?: unknown };
  try {
    if (payload.remoteDeliveryConfig !== undefined) {
      const config = payload.remoteDeliveryConfig as RemoteDeliveryConfig;
      if (config?.version !== 2 || !Array.isArray(config.zones)) return null;
      const normalized = normalizeRemoteDeliveryConfig(config, undefined);
      return { ...config, ...normalized, warnings: [...normalized.warnings, ...(Array.isArray(config.warnings) ? config.warnings : [])] };
    }
    // Old API only: names/prices survive, but no ZIP coverage is inferred.
    return payload.remoteAreas !== undefined ? normalizeRemoteDeliveryConfig(undefined, payload.remoteAreas) : null;
  } catch {
    return null;
  }
}

export function publicRemoteOptions(config: RemoteDeliveryConfig | null): RemoteDeliveryOption[] {
  return config ? getRemoteDeliveryOptions(config) : [];
}

export function remoteConfigKey(config: RemoteDeliveryConfig | null): string {
  return JSON.stringify(config);
}

export type DeliveryDecision =
  | { status: "ready"; source: "manual" | "automatic"; fee: number; label: string; optionId?: string }
  | { status: "unknown"; source: null; fee: null; label: string };

export function resolveDeliveryDecision(
  options: RemoteDeliveryOption[],
  manualId: string | null,
  automatic: unknown,
): DeliveryDecision {
  // An explicit normal/zero option is a real selection, never a falsy fallback.
  if (manualId !== null) {
    const option = options.find(option => option.id === manualId);
    if (option?.requiresConfirmation) {
      return { status: "unknown", source: null, fee: null, label: customerDeliveryConfirmation(option.areaName) };
    }
    if (option && Number.isFinite(option.fee) && option.fee >= 0) {
      return { status: "ready", source: "manual", fee: option.fee, label: customerDeliveryLabel(option.areaName), optionId: option.id };
    }
    return { status: "unknown", source: null, fee: null, label: CUSTOMER_DELIVERY_RELOAD_MESSAGE };
  }
  const result = automatic as { fee?: number; label?: string; areaName?: string; matchedCity?: string | null; matchedDistrict?: string | null } | null;
  if (options.length > 0 && isRemoteResultUsable(result) && typeof result?.fee === "number" && Number.isFinite(result.fee) && result.fee >= 0) {
    return { status: "ready", source: "automatic", fee: result.fee, label: customerDeliveryArea(result) };
  }
  return { status: "unknown", source: null, fee: null, label: customerDeliveryConfirmation() };
}

/** A server-validated selection binds reference quotes to the exact current settings. */
export function remoteSelectionForQuote(config: unknown, decision: DeliveryDecision, address = "") {
  const revision = (config as { revision?: unknown } | null)?.revision;
  if (decision.status !== "ready" || typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision)) return undefined;
  if (decision.source === "manual") {
    return decision.optionId ? { source: "manual" as const, optionId: decision.optionId, ...(address.trim() ? { address: address.trim() } : {}), expectedRevision: revision } : undefined;
  }
  return address.trim() ? { source: "auto" as const, address: address.trim(), expectedRevision: revision } : undefined;
}

export type BoundRequestToken = Readonly<{ sequence: number; binding: string }>;

/** Shared by detection and quote hooks; A→B→A and unmount still reject the first A. */
export function createBoundRequestGuard(initialBinding = "") {
  let sequence = 0;
  let binding = initialBinding;
  return {
    bind(nextBinding: string) {
      if (binding !== nextBinding) {
        binding = nextBinding;
        sequence += 1;
      }
    },
    invalidate() { sequence += 1; },
    begin(nextBinding: string): BoundRequestToken {
      binding = nextBinding;
      sequence += 1;
      return { sequence, binding };
    },
    isCurrent(token: BoundRequestToken) {
      return token.sequence === sequence && token.binding === binding;
    },
  };
}

/** Unknown resolutions must not leak their compatibility fee:0 to legacy address consumers. */
export function usableAddressCallback<T>(result: T): T | null {
  const fee = (result as { fee?: unknown } | null)?.fee;
  return isRemoteResultUsable(result) && typeof fee === "number" && Number.isFinite(fee) && fee >= 0 ? result : null;
}
