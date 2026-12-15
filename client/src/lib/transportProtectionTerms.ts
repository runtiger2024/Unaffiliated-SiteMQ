/** Versioned customer terms stay in the existing termsText snapshot; no new API fields. */
export type ProtectionMultipliers = { general: number; special: number; highValue: number };
export const DEFAULT_PROTECTION_MULTIPLIERS: Readonly<ProtectionMultipliers> = Object.freeze({ general: 3, special: 2, highValue: 1 });
export const DEFAULT_PROTECTION_RATE_BPS = 500;
export const DEFAULT_PROTECTION_TERMS = '如因我司操作不當造成貨物丟失損毀的，普货按運費3倍、特殊貨按運費2倍、高價貨按運費1倍理賠。我司將不再另承擔其他任何賠償費用';
const multiplierClause = /(?:普货|普貨)按運費(\d+(?:\.\d{1,2})?)倍、特殊貨按運費(\d+(?:\.\d{1,2})?)倍、高價貨按運費(\d+(?:\.\d{1,2})?)倍理賠/;
export function parseProtectionMultiplier(input: string): number | null {
  if (!/^\d+(?:\.\d{1,2})?$/.test(input)) return null;
  const value = Number(input);
  return Number.isFinite(value) && value > 0 && value <= 100 ? value : null;
}
export function readProtectionMultipliers(terms: string): ProtectionMultipliers | null {
  const match = multiplierClause.exec(terms);
  if (!match) return null;
  const values = match.slice(1).map(parseProtectionMultiplier);
  if (values.some(value => value === null)) return null;
  return { general: values[0]!, special: values[1]!, highValue: values[2]! };
}
export function buildProtectionTerms(multipliers: ProtectionMultipliers = DEFAULT_PROTECTION_MULTIPLIERS): string {
  return applyProtectionMultipliers(DEFAULT_PROTECTION_TERMS, multipliers);
}
/** Replace only the classified compensation clause; retain the administrator's other text verbatim. */
export function applyProtectionMultipliers(terms: string, multipliers: ProtectionMultipliers): string {
  if (Object.values(multipliers).some(value => parseProtectionMultiplier(String(value)) === null)) throw new Error('分類賠付倍數須大於 0、至多 100，最多兩位小數');
  const clause = `普货按運費${multipliers.general}倍、特殊貨按運費${multipliers.special}倍、高價貨按運費${multipliers.highValue}倍理賠`;
  if (multiplierClause.test(terms)) return terms.replace(multiplierClause, clause);
  if (!terms.trim()) return DEFAULT_PROTECTION_TERMS.replace(multiplierClause, clause);
  throw new Error('原條款未辨識分類倍數，請先確認條款，不自動覆蓋');
}
/** Accept plain percentages only, represented as exact integer basis points. */
export function parseProtectionRatePercent(input: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input);
  if (!match || match[0] !== input) return null;
  const rateBps = Number(`${match[1]}${(match[2] ?? '').padEnd(2, '0')}`);
  return Number.isSafeInteger(rateBps) && rateBps >= 0 && rateBps <= 10000 ? rateBps : null;
}
export function formatProtectionRatePercent(rateBps: number): string {
  if (!Number.isInteger(rateBps) || rateBps < 0 || rateBps > 10000) throw new Error('保障比例無效');
  const digits = String(rateBps).padStart(3, '0'), decimals = digits.slice(-2).replace(/0+$/, '');
  return `${digits.slice(0, -2)}${decimals ? `.${decimals}` : ''}`;
}
