import { formatMoney } from "@/lib/money";
import {
  validateRemoteDeliveryAddressRule,
  validateRemoteDeliveryConfig,
  validateRemoteDeliveryCoveragePolicy,
  type RemoteDeliveryCoveragePolicy,
  type RemoteDeliveryAddressRule,
  type RemoteDeliveryZone,
} from "@shared/remoteDeliveryConfig";
import {
  initializeRemoteAreaEditor as initializeLegacyRemoteAreaEditor,
  parseRemoteAreaZipCodes,
  type RemoteAreaItem,
  type RemoteAreaEditorSnapshot,
} from "./remoteDeliveryAdminAdapter";

// Admin-local extensions do not change the existing adapter's public contract.
export type AdminRemoteAddressRule = RemoteDeliveryAddressRule;
export type AdminRemoteAreaItem = RemoteAreaItem & { addressRules?: AdminRemoteAddressRule[] };
export type AdminRemoteDeliveryZone = RemoteDeliveryZone;
export type AdminRemoteAreaEditorSnapshot = Omit<RemoteAreaEditorSnapshot, "items"> & {
  items: AdminRemoteAreaItem[];
  addressRuleSupport?: 1;
  coveragePolicy?: RemoteDeliveryCoveragePolicy;
};
export interface AdminRemoteAddressRuleDraft {
  rule: AdminRemoteAddressRule;
  zipCodesText: string;
  matchTermsText: string;
}

function cloneRule(rule: AdminRemoteAddressRule): AdminRemoteAddressRule {
  return { ...rule, zipCodes: [...rule.zipCodes], matchTerms: [...rule.matchTerms] };
}

/** Keep absent/false and note/absent/empty distinct; never infer broad ZIPs. */
export function initializeRemoteAreaEditor(raw: unknown): AdminRemoteAreaEditorSnapshot {
  const snapshot = initializeLegacyRemoteAreaEditor(raw);
  const config = raw as { zones: RemoteDeliveryZone[]; addressRuleSupport?: unknown; coveragePolicy?: unknown };
  const coveragePolicy = validateRemoteDeliveryCoveragePolicy(config.coveragePolicy);
  return {
    ...snapshot,
    ...(config.addressRuleSupport === 1 ? { addressRuleSupport: 1 as const } : {}),
    ...(coveragePolicy === undefined ? {} : { coveragePolicy }),
    items: snapshot.items.map((item, index) => {
      const rules = config.zones[index].addressRules;
      if (rules === undefined) return item;
      if (!Array.isArray(rules)) throw new Error(`${item.id} 詳細地址規則必須是陣列，禁止丟棄後保存。`);
      return { ...item, addressRules: rules.map(rule => {
        validateRemoteDeliveryAddressRule(rule);
        return cloneRule(rule);
      }) };
    }),
  };
}

export function buildRemoteAreaUpdate(
  items: AdminRemoteAreaItem[], revision: string | undefined, ready: boolean,
): { zones: AdminRemoteDeliveryZone[]; expectedRevision?: string } {
  if (!ready) throw new Error("偏遠地區設定尚未成功載入，禁止保存。");
  const ids = new Set<string>();
  const zones = items.map(item => {
    if (item.addressRules !== undefined && !Array.isArray(item.addressRules)) {
      throw new Error(`${item.id} 詳細地址規則必須是陣列，禁止丟棄後保存。`);
    }
    const addressRules = item.addressRules?.map(rule => {
      const validated = validateRemoteDeliveryAddressRule(rule);
      if (ids.has(validated.id)) throw new Error(`詳細地址規則 ID ${validated.id} 重複，請使用唯一 ID。`);
      ids.add(validated.id);
      return validated;
    });
    return {
      id: item.id, label: item.name, fee: item.fee, level: item.level,
      zipCodes: [...item.zipCodes], areas: [...item.areas],
      ...(addressRules === undefined ? {} : { addressRules }),
    };
  });
  // Validate full zones, including rule-only groups with empty legacy areas.
  const config = validateRemoteDeliveryConfig({ zones });
  return { zones: config.zones, ...(revision !== undefined ? { expectedRevision: revision } : {}) };
}

export function inspectRemoteAreaDraft(items: AdminRemoteAreaItem[]): {
  warnings: RemoteAreaEditorSnapshot["warnings"]; error: string | null;
} {
  try {
    const payload = buildRemoteAreaUpdate(items, undefined, true);
    return { warnings: validateRemoteDeliveryConfig(payload).warnings, error: null };
  } catch (error) {
    return { warnings: [], error: error instanceof Error ? error.message : "地區設定驗證失敗" };
  }
}

export function createAddressRuleDrafts(rules: AdminRemoteAddressRule[] | undefined): AdminRemoteAddressRuleDraft[] {
  return (rules ?? []).map(rule => ({ rule: cloneRule(rule),
    zipCodesText: rule.zipCodes.join(", "), matchTermsText: rule.matchTerms.join("、") }));
}

export function createEmptyAddressRuleDraft(id: string): AdminRemoteAddressRuleDraft {
  return { rule: { id, label: "", scopeType: "landmark", county: "", district: "",
    zipCodes: [], matchTerms: [], requiresConfirmation: true }, zipCodesText: "", matchTermsText: "" };
}

export function updateAddressRuleDraft(
  draft: AdminRemoteAddressRuleDraft,
  field: "id" | "label" | "scopeType" | "county" | "district" | "zipCodesText" | "matchTermsText" | "requiresConfirmation" | "note",
  value: string | boolean,
): AdminRemoteAddressRuleDraft {
  if (field === "zipCodesText") {
    return { ...draft, zipCodesText: String(value), rule: { ...draft.rule,
      zipCodes: parseRemoteAreaZipCodes(String(value)) } };
  }
  if (field === "matchTermsText") {
    return { ...draft, matchTermsText: String(value), rule: { ...draft.rule,
      matchTerms: String(value).split(/[,，、\n]/).map(term => term.trim()).filter(Boolean) } };
  }
  return { ...draft, rule: { ...draft.rule, [field]: value } };
}

/** Editing legacy fields must not erase rules; [] denotes explicit removal. */
export function applyRemoteAreaEdit(
  existing: AdminRemoteAreaItem | undefined, fields: RemoteAreaItem,
  rules: AdminRemoteAddressRuleDraft[], rulesChanged: boolean,
): AdminRemoteAreaItem {
  return {
    ...existing, ...fields,
    ...(rulesChanged ? { addressRules: rules.map(draft => cloneRule(draft.rule)) }
      : existing?.addressRules !== undefined ? { addressRules: existing.addressRules.map(cloneRule) } : {}),
  };
}

/** A capability-less server must not strip rules, including deleted draft zones. */
export function assertAddressRuleSaveSupported(
  items: AdminRemoteAreaItem[], snapshot: AdminRemoteAreaEditorSnapshot | null,
): void {
  if (snapshot?.addressRuleSupport === 1) return;
  if ([...items, ...(snapshot?.items ?? [])].some(item => item.addressRules !== undefined)) {
    throw new Error("伺服器尚未支援詳細地址規則，禁止儲存；請待相容程式上線後重新載入。");
  }
}

export function formatAdminRemotePrice(fee: number): string {
  return `NT$${formatMoney(fee)}／方起`;
}
