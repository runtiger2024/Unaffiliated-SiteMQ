import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from "./pricing";

export type BillingCategoryOption = {
  key: string;
  name: string;
  description: string;
  weightRate: number;
  volumeRate: number;
};

function parseRateConfig(raw: unknown) {
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function finiteRate(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

/**
 * 唯一的包裹計價類別清單。公開試算、管理端入庫、包裹審核與實際集運
 * 都必須從 rates_config 衍生，避免 UI 以固定按鈕覆蓋正式費率。
 */
export function getBillingCategoryOptions(rawRateConfig: unknown): BillingCategoryOption[] {
  const normalized = normalizeRateConfig(parseRateConfig(rawRateConfig) ?? DEFAULT_RATE_CONFIG) as any;
  const categories = normalized.categories && typeof normalized.categories === "object" ? normalized.categories : {};
  const configuredOrder = Array.isArray(normalized.categoryOrder) ? normalized.categoryOrder : [];
  const keys = [
    ...configuredOrder.filter((key: unknown): key is string => typeof key === "string" && key in categories),
    ...Object.keys(categories).filter((key) => !configuredOrder.includes(key)),
  ];

  return keys
    .filter((key) => /^[a-z0-9_]{1,64}$/i.test(key))
    .map((key) => {
      const category = categories[key] ?? {};
      return {
        key,
        name: typeof category.name === "string" && category.name.trim() ? category.name.trim() : key,
        description: typeof category.description === "string" ? category.description : "",
        weightRate: finiteRate(category.weightRate),
        volumeRate: finiteRate(category.volumeRate),
      };
    });
}

export function isConfiguredBillingCategory(rawRateConfig: unknown, key: string | null | undefined) {
  return typeof key === "string" && getBillingCategoryOptions(rawRateConfig).some((category) => category.key === key);
}
