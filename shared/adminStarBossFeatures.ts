import { NEW_CLIENT_FEATURES, type NewClientFeatureFlags } from './newClientFeatures';

export type AdminStarBossFeatureSave = {
  expectedMaster: boolean;
  enablePointsWithMaster: boolean;
  entries: NewClientFeatureFlags;
};
/** Unknown or unreadable current state must never become an activation baseline. */
export function readAdminStarBossFeatureConfig(raw: unknown): Record<string, unknown> {
  const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('目前功能設定未確認');
  const config = value as Record<string, unknown>;
  if (typeof config.agentSubscriptionEnabled !== 'boolean') throw Error('目前主開關未確認');
  for (const { key } of NEW_CLIENT_FEATURES) {
    if (key in config && typeof config[key] !== 'boolean') throw Error(`${key} 必須為 boolean`);
  }
  return { ...config };
}
export function buildAdminStarBossFeatureSave(current: unknown, draft: unknown, explicitMasterAction: boolean | null): AdminStarBossFeatureSave {
  const config = readAdminStarBossFeatureConfig(current);
  const entries = readAdminStarBossFeatureConfig(draft);
  const next = Object.fromEntries(NEW_CLIENT_FEATURES.map(({ key }) => [key, entries[key] === true])) as NewClientFeatureFlags;
  const enabling = config.agentSubscriptionEnabled === false && next.agentSubscriptionEnabled === true;
  if (enabling && explicitMasterAction !== true) throw Error('請明確切換主開關後再儲存');
  return { expectedMaster: config.agentSubscriptionEnabled as boolean, enablePointsWithMaster: enabling, entries: next };
}
/** This dedicated admin action is not the low-level settings merge or release/prep path. */
export function mergeAdminStarBossFeatureSave(current: unknown, input: AdminStarBossFeatureSave): Record<string, unknown> {
  const config = readAdminStarBossFeatureConfig(current);
  if (typeof input.expectedMaster !== 'boolean' || typeof input.enablePointsWithMaster !== 'boolean') throw Error('主開關操作必須為布林值');
  if (config.agentSubscriptionEnabled !== input.expectedMaster) throw Error('目前主開關已變更，請重新讀取');
  const keys = Object.keys(input.entries ?? {});
  if (keys.length !== NEW_CLIENT_FEATURES.length || keys.some(key => !NEW_CLIENT_FEATURES.some(entry => entry.key === key))) throw Error('功能開關欄位無效');
  for (const { key } of NEW_CLIENT_FEATURES) if (typeof input.entries[key] !== 'boolean') throw Error(`${key} 必須為 boolean`);
  const enabling = config.agentSubscriptionEnabled === false && input.entries.agentSubscriptionEnabled === true;
  if (input.enablePointsWithMaster !== enabling) throw Error('積分啟用操作與主開關變更不符');
  const entries = { ...input.entries };
  if (!entries.agentSubscriptionEnabled) { entries.agentLeaderboardEnabled = false; entries.agentWithdrawalEnabled = false; }
  // Preserve the full latest setting, including absent points and all financial/provider flags.
  return { ...config, ...entries, ...(enabling ? { pointsEnabled: true } : {}) };
}
export function withoutNewClientFeatureEntries(value: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'pointsEnabled' && !NEW_CLIENT_FEATURES.some(entry => entry.key === key)));
}
