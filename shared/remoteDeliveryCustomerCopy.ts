/** Customer-facing copy only. Never mutate stored pricing or audit metadata. */
export const CUSTOMER_DELIVERY_RELOAD_MESSAGE = "派送費率已更新，請重新確認派送地區後再試算。";
export const CUSTOMER_DELIVERY_UNAVAILABLE_MESSAGE = "暫時無法確認派送費，請稍後重試或聯絡客服。";

const INTERNAL_COPY = /四張|圖表|資料來源|官方對照|中華郵政|原圖|誤植|內部|營運確認|郵碼涵蓋|設定涵蓋|設定版本|版本鎖|未映射|未查證|canonical|revision|config_gap|confirmed_only|V\d{3,}/i;

/** Keep real geographic qualifiers, but never echo source/version explanations. */
export function customerDeliveryLabel(value: unknown, fallback = "派送地區"): string {
  if (typeof value !== "string" || !value.trim()) return fallback;
  const cleaned = value.trim().replace(/[（(][^（）()]*[）)]/g, (part) => INTERNAL_COPY.test(part) ? "" : part).trim();
  return !cleaned || INTERNAL_COPY.test(cleaned) ? fallback : cleaned;
}

export function customerDeliveryArea(result: {
  areaName?: unknown;
  matchedCity?: unknown;
  matchedDistrict?: unknown;
  label?: unknown;
} | null | undefined): string {
  if (!result) return "派送地區";
  if (typeof result.areaName === "string" && result.areaName.trim()) return customerDeliveryLabel(result.areaName);
  const geographicName = [result.matchedCity, result.matchedDistrict].filter((part): part is string => typeof part === "string" && Boolean(part.trim())).join("");
  return geographicName ? customerDeliveryLabel(geographicName) : customerDeliveryLabel(result.label);
}

export function customerDeliveryConfirmation(area?: unknown): string {
  const name = customerDeliveryLabel(area, "");
  return `${name ? `${name}：` : ""}此地區的派送費需由客服確認，請提供完整地址或聯絡客服後再試算。`;
}
