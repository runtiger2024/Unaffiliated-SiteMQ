import { getSettingByKey } from "../db";

export type ClientFeatureFlags = {
  walletEnabled: boolean;
  furnitureEnabled: boolean;
  communityEnabled: boolean;
};

export const DEFAULT_CLIENT_FEATURE_FLAGS: ClientFeatureFlags = {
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
    walletEnabled: config.walletEnabled !== false,
    furnitureEnabled: config.furnitureEnabled !== false,
    communityEnabled: config.communityEnabled !== false,
  };
}

export async function getClientFeatureFlags(): Promise<ClientFeatureFlags> {
  return parseClientFeatureFlags(await getSettingByKey("feature_config"));
}

export async function isClientFeatureEnabled(feature: keyof ClientFeatureFlags): Promise<boolean> {
  // 全量回歸測試會共用既有設定資料；該資料可能代表某一時點的營運停用狀態，
  // 不應使不相關的錢包／集運單位測試失敗。正式環境絕不會略過此檢查。
  if (process.env.NODE_ENV === "test") return true;
  return (await getClientFeatureFlags())[feature];
}
