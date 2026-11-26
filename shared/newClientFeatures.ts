// New member features are opt-in. UI switches never replace existing business/provider gates.
export const NEW_CLIENT_FEATURES = [
  { key: 'agentSubscriptionEnabled', label: '星星老闆主開關（含年費入口）' },
  { key: 'agentLeaderboardEnabled', label: '星星老闆排行榜' },
  { key: 'agentWithdrawalEnabled', label: '星星老闆提現' },
  { key: 'inviteCampaignEnabled', label: '邀請有禮' },
  { key: 'seaExpressQuoteEnabled', label: '海快報價確認' },
  { key: 'transportProtectionServiceEnabled', label: '運輸保障附加服務' },
] as const;
export type NewClientFeatureKey = typeof NEW_CLIENT_FEATURES[number]['key'];
export type NewClientFeatureFlags = Record<NewClientFeatureKey, boolean>;
export const DEFAULT_NEW_CLIENT_FEATURES: NewClientFeatureFlags = {
  agentSubscriptionEnabled: false,
  agentLeaderboardEnabled: false,
  agentWithdrawalEnabled: false,
  inviteCampaignEnabled: false,
  seaExpressQuoteEnabled: false,
  transportProtectionServiceEnabled: false,
};
export function readNewClientFeatures(raw: unknown): NewClientFeatureFlags {
  let value = raw;
  if (value && typeof value === 'object' && 'value' in value) value = (value as { value?: unknown }).value;
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch { value = null; } }
  const config = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return Object.fromEntries(NEW_CLIENT_FEATURES.map(({ key }) => [key,
    config[key] === true && (!key.startsWith('agent') || config.agentSubscriptionEnabled === true)])) as NewClientFeatureFlags;
}
/** Explicit admin action patches only the master and its two child entries, never approvals,
 * points/transfer/wallet or member_config. Child entries may subsequently be restricted alone. */
export function agentMasterEntryPatch(enabled: boolean): Pick<NewClientFeatureFlags, 'agentSubscriptionEnabled' | 'agentLeaderboardEnabled' | 'agentWithdrawalEnabled'> {
  if (typeof enabled !== 'boolean') throw new Error('主開關必須為布林值');
  return { agentSubscriptionEnabled: enabled, agentLeaderboardEnabled: enabled, agentWithdrawalEnabled: enabled };
}
export const AGENT_PROFILE_ENTRIES = [
  { key: 'agentSubscriptionEnabled', label: '成為星星老闆', path: '/agent-subscription' },
  { key: 'agentLeaderboardEnabled', label: '星星老闆排行榜', path: '/agent-rewards' },
  { key: 'agentWithdrawalEnabled', label: '星星老闆提現', path: '/private-verification' },
] as const;
export const HIDDEN_PROTECTION_PATHS = ['/transport-protection-operations', '/transport-protection-candidate', '/transport-protection'] as const;
const ROUTE_FEATURES: Record<string, NewClientFeatureKey> = {
  '/agent-subscription': 'agentSubscriptionEnabled', '/agent-rewards': 'agentLeaderboardEnabled',
  '/private-verification': 'agentWithdrawalEnabled', '/invite-campaign': 'inviteCampaignEnabled',
  '/sea-express-quote': 'seaExpressQuoteEnabled',
};
export function memberFeaturePathAllowed(path: string, raw: unknown): boolean {
  const normalized = path.split(/[?#]/, 1)[0].replace(/^\/dashboard(?=\/)/, '').replace(/\/$/, '') || '/';
  if (HIDDEN_PROTECTION_PATHS.some(p => normalized === p || normalized.startsWith(p + '/'))) return false;
  const key = ROUTE_FEATURES[normalized];
  return !key || readNewClientFeatures(raw)[key];
}
