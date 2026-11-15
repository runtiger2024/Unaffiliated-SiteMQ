import { validateRemoteDeliveryConfig, validateRemoteDeliveryCoveragePolicy, type RemoteDeliveryZone } from '@shared/remoteDeliveryConfig';
import { initializeRemoteAreaEditor, type AdminRemoteAreaEditorSnapshot } from './remoteAddressRulesAdmin';

/** Offline draft import only. Persistence still uses the existing authorized RPC and transaction. */
export function importRemoteDeliveryDraft(text: string, current: AdminRemoteAreaEditorSnapshot | null): AdminRemoteAreaEditorSnapshot {
  if (!current?.revision || current.addressRuleSupport !== 1) throw new Error('請先載入支援詳細規則的最新正式設定，再匯入。');
  if (!text.trim() || text.length > 200000) throw new Error('請提供不超過200KB的完整地區JSON。');
  const input = JSON.parse(text) as Record<string, unknown>;
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Array.isArray(input.zones)) throw new Error('匯入檔必須是含zones的完整設定物件。');
  const allowed = new Set(['zones', 'expectedRevision', 'acknowledgeAddressRules', 'coveragePolicy']);
  if (Object.keys(input).some(key => !allowed.has(key))) throw new Error('匯入包含非地區設定欄位，請使用完整派送設定草稿。');
  if (input.expectedRevision !== current.revision) throw new Error('匯入檔設定版本不同，請重新核對最新版；不會覆蓋現有設定。');
  if (input.acknowledgeAddressRules !== true) throw new Error('匯入詳細規則需要明確確認欄位。');
  const coveragePolicy = validateRemoteDeliveryCoveragePolicy(input.coveragePolicy);
  const config = validateRemoteDeliveryConfig({ zones: input.zones as RemoteDeliveryZone[], ...(coveragePolicy === undefined ? {} : { coveragePolicy }) });
  return initializeRemoteAreaEditor({ ...config, revision: current.revision, addressRuleSupport: 1 });
}
