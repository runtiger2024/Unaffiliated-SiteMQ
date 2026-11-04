/** Display only: never change category keys, pricing, shipment status or stored records. */
export const DEFAULT_BILLING_CATEGORY_LABELS: Record<string, string> = {
  general: "一般傢俱",
  special_a: "特殊傢俱A",
  special_b: "特殊傢俱B",
  special_c: "特殊傢俱C（電器類）",
  special_equipment: "特殊設備（機械類）",
};

export type BillingCategoryDefinitions = Record<string, { name?: unknown; label?: unknown }>;

function displayName(value: unknown, key: string): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (!text || text === key || /^cat_[a-z0-9_]+$/i.test(text)) return undefined;
  return text;
}

/** Dynamic record key lookup; cat_* is an opaque ID, never a shipping-mode indicator. */
export function resolveBillingCategoryLabel(
  category: string | null | undefined,
  categories?: BillingCategoryDefinitions | null,
): string {
  if (!category?.trim()) return "未設定";
  const key = category.trim();
  const definition = categories && Object.prototype.hasOwnProperty.call(categories, key)
    ? categories[key]
    : undefined;
  const configuredName = displayName(definition?.name, key) ?? displayName(definition?.label, key);
  if (configuredName) return configuredName;
  if (Object.prototype.hasOwnProperty.call(DEFAULT_BILLING_CATEGORY_LABELS, key)) {
    return DEFAULT_BILLING_CATEGORY_LABELS[key];
  }
  // Existing shipment breakdowns may contain an already-resolved Chinese snapshot name.
  if (/[\u3400-\u9fff]/.test(key) && !/^cat_/i.test(key)) return key;
  return "類別名稱待同步";
}
