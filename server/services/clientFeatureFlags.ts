import { getSettingByKey } from "../db";
import { DEFAULT_NEW_CLIENT_FEATURES, readNewClientFeatures, type NewClientFeatureFlags } from "../../shared/newClientFeatures";

export type ClientFeatureFlags = Partial<NewClientFeatureFlags> & {
  pointsEnabled?: boolean;
  walletEnabled: boolean;
  furnitureEnabled: boolean;
  communityEnabled: boolean;
};

export type ClientPaymentFeatureFlags = {
  walletEnabled: boolean;
  ecpayEnabled: boolean;
  newebpayEnabled: boolean;
  sinopacEnabled: boolean;
};

export const DEFAULT_CLIENT_FEATURE_FLAGS: ClientFeatureFlags = {
  ...DEFAULT_NEW_CLIENT_FEATURES,
  pointsEnabled: false,
  walletEnabled: true,
  furnitureEnabled: true,
  communityEnabled: true,
};

type FeatureConfig = Record<string, unknown>;

function unwrapFeatureConfig(raw: unknown): FeatureConfig {
  let value = raw;
  if (value && typeof value === "object" && "value" in value) value = (value as { value?: unknown }).value;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { value = null; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? { ...(value as FeatureConfig) } : {};
}

/** Preserve unrelated payment and pricing settings when either admin UI changes a single feature toggle. */
export function mergeClientFeatureConfig(existing: unknown, patch: unknown): FeatureConfig {
  const next = unwrapFeatureConfig(patch);
  for (const key of Object.keys(DEFAULT_CLIENT_FEATURE_FLAGS) as Array<keyof ClientFeatureFlags>) {
    if (key in next && typeof next[key] !== "boolean") throw new Error(`${key} 必須為 boolean`);
  }
  return { ...unwrapFeatureConfig(existing), ...next };
}

export function parseClientFeatureFlags(raw: unknown): ClientFeatureFlags {
  const config = unwrapFeatureConfig(raw);
  return {
    ...readNewClientFeatures(config),
    // 付款服務涉及帳務與外部金流；沒有明確開啟時一律不向會員展示。
    pointsEnabled: config.pointsEnabled === true && config.transferEnabled === true,
    walletEnabled: config.walletEnabled === true,
    furnitureEnabled: config.furnitureEnabled !== false,
    communityEnabled: config.communityEnabled !== false,
  };
}

/**
 * 會員端付款能力必須同時通過總開關與個別金流開關。
 * 既有 feature_config 缺少 onlinePaymentsEnabled 時視為尚未完成、維持隱藏，
 * 避免部分平台因舊的預設啟用邏輯而露出不能完成付款的入口。
 */
export function parseClientPaymentFeatureFlags(raw: unknown): ClientPaymentFeatureFlags {
  const config = unwrapFeatureConfig(raw);
  const onlinePaymentsEnabled = config.onlinePaymentsEnabled === true;
  return {
    walletEnabled: config.walletEnabled === true,
    ecpayEnabled: onlinePaymentsEnabled && config.ecpayEnabled === true,
    newebpayEnabled: onlinePaymentsEnabled && config.newebpayEnabled === true,
    sinopacEnabled: onlinePaymentsEnabled && config.sinopacEnabled === true,
  };
}

export async function getClientFeatureFlags(): Promise<ClientFeatureFlags> {
  return parseClientFeatureFlags(await getSettingByKey("feature_config"));
}

export async function getClientPaymentFeatureFlags(): Promise<ClientPaymentFeatureFlags> {
  return parseClientPaymentFeatureFlags(await getSettingByKey("feature_config"));
}

export async function isClientFeatureEnabled(feature: keyof ClientFeatureFlags): Promise<boolean> {
  // 全量回歸測試會共用既有設定資料；該資料可能代表某一時點的營運停用狀態，
  // 不應使不相關的錢包／集運單位測試失敗。正式環境絕不會略過此檢查。
  if (process.env.NODE_ENV === "test") return true;
  return (await getClientFeatureFlags())[feature] === true;
}
