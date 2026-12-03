/** Intake matching only; never rewrites stored/member tracking numbers. */
export const KNOWN_TRACKING_CARRIER_LABELS = [
  "順豐速運", "顺丰速运", "順豐", "顺丰", "SF EXPRESS", "SF-EXPRESS",
  "中通快遞", "中通快递", "中通", "ZTO EXPRESS", "圓通速遞", "圆通速递", "圓通", "圆通", "YTO EXPRESS",
  "申通快遞", "申通快递", "申通", "STO EXPRESS", "韻達快遞", "韵达快递", "韻達", "韵达", "YUNDA EXPRESS",
  "京東物流", "京东物流", "京東快遞", "京东快递", "JD LOGISTICS", "德邦快遞", "德邦快递", "德邦物流",
  "極兔速遞", "极兔速递", "J&T EXPRESS", "郵政快遞", "邮政快递", "中國郵政", "中国邮政", "EMS", "DHL", "FEDEX", "UPS",
] as const;
const asciiUpper = (value: string) => value.replace(/[a-z]/g, char => char.toUpperCase());
const escapedLabels = [...KNOWN_TRACKING_CARRIER_LABELS].sort((a, b) => b.length - a.length)
  .map(label => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
// A full label MUST have a whitespace/colon boundary. Never strip bare SF,
// embedded labels, digits, hyphens, suffixes, or arbitrary internal whitespace.
const carrierPrefix = new RegExp(`^(?:${escapedLabels.join("|")})(?:\\s+|\\s*[:：]\\s*)`, "i");
export function canonicalTrackingNumber(value: string): string {
  const outerTrimmed = value.trim(); // ECMAScript trim includes outer U+3000.
  return asciiUpper(outerTrimmed.replace(carrierPrefix, "").trim());
}
export class AmbiguousTrackingMatchError extends Error {
  constructor() { super("物流單號對應多筆預報包裹，請確認完整單號與會員資料；系統不會任意選擇會員"); }
}
export function selectTrackingCandidate<T extends { trackingNumber: string }>(rows: readonly T[], input: string): T | null {
  const exact = rows.filter(row => row.trackingNumber === input.trim());
  if (exact.length > 1) throw new AmbiguousTrackingMatchError();
  if (exact.length === 1) return exact[0];
  const key = canonicalTrackingNumber(input);
  if (!key) return null;
  const canonical = rows.filter(row => canonicalTrackingNumber(row.trackingNumber) === key);
  if (canonical.length > 1) throw new AmbiguousTrackingMatchError();
  return canonical[0] ?? null;
}
