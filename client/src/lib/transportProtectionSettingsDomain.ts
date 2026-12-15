import { applyProtectionMultipliers, DEFAULT_PROTECTION_TERMS, formatProtectionRatePercent, parseProtectionMultiplier, parseProtectionRatePercent, readProtectionMultipliers } from './transportProtectionTerms';
/** Structural adapter to the existing V1 API. No extension is sent to the server. */
export type ProtectionSettingsConfig = { version: 1; serviceItemId: number; rateBps: number; basis: 'BASIC_FREIGHT'; rounding: 'TWD_HALF_UP'; termsVersion: string; termsText: string };
export type ProtectionSettingsDraft = { name: string; ratePercent: string; termsVersion: string; termsText: string; general: string; special: string; highValue: string };
export function protectionSettingsDraft(config: ProtectionSettingsConfig | null, name = '運輸保障'): ProtectionSettingsDraft {
  const terms = config?.termsText ?? DEFAULT_PROTECTION_TERMS;
  const multipliers = readProtectionMultipliers(terms);
  return { name, ratePercent: formatProtectionRatePercent(config?.rateBps ?? 500), termsVersion: config?.termsVersion ?? '1', termsText: terms,
    general: multipliers ? String(multipliers.general) : '', special: multipliers ? String(multipliers.special) : '', highValue: multipliers ? String(multipliers.highValue) : '' };
}
export type ProtectionAdminSave = { expectedConfig: ProtectionSettingsConfig | null; name: string; rateBps: number; termsVersion: string; termsText: string };
export function buildProtectionAdminSave(draft: ProtectionSettingsDraft, expectedConfig: ProtectionSettingsConfig | null): ProtectionAdminSave {
  const name = draft.name.trim(), termsVersion = draft.termsVersion.trim(), rateBps = parseProtectionRatePercent(draft.ratePercent);
  if (!name || name.length > 128) throw new Error('請填寫服務名稱（至多 128 字）');
  if (rateBps === null) throw new Error('保障比例須為 0 至 100%，最多兩位小數');
  if (!termsVersion || termsVersion.length > 64) throw new Error('請填寫條款版本（至多 64 字）');
  const general = parseProtectionMultiplier(draft.general), special = parseProtectionMultiplier(draft.special), highValue = parseProtectionMultiplier(draft.highValue);
  if (general === null || special === null || highValue === null) throw new Error('三項分類賠付倍數須大於 0、至多 100，最多兩位小數');
  if (!draft.termsText.trim()) throw new Error('保障／賠付條款不能空白');
  const termsText = applyProtectionMultipliers(draft.termsText.trim(), { general, special, highValue });
  if (termsText.length > 4000) throw new Error('保障／賠付條款至多 4000 字');
  if (expectedConfig && (expectedConfig.rateBps !== rateBps || expectedConfig.termsText !== termsText) && expectedConfig.termsVersion === termsVersion) throw new Error('比例、分類倍數或條款變更時，請更新條款版本');
  return { expectedConfig, name, rateBps, termsVersion, termsText };
}
