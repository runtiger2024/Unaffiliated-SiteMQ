import { isSeaExpressCategory, resolveSeaExpressRules, type SeaExpressRules, type SeaPricingMode } from "./seaExpress";

type Category = {
  name?: string;
  label?: string;
  pricingMode?: SeaPricingMode;
  weightRate?: number;
  seaExpress?: Partial<SeaExpressRules>;
};
type GlobalService = Partial<SeaExpressRules> & { enabled?: boolean; ratePerKg?: number };

const aliasNames = new Set(["海快普貨包裹(不包稅)", "海快方案"]);
function isKnownAlias(category: Category) {
  const name = (category.name || category.label || "").replace(/\s/g, "").replace(/（/g, "(").replace(/）/g, ")");
  return aliasNames.has(name);
}

/** Display projection only. Never rewrite IDs, selected categories, rates or historical records.
 * The global quote route uses ratePerKg; the category route uses weightRate + rule overrides.
 * Equal prices alone do not make unrelated categories aliases. Unknown/invalid settings stay visible.
 */
export function seaExpressServiceEntry(categories: Record<string, Category>, global?: GlobalService) {
  const candidates = Object.keys(categories).filter(key => isKnownAlias(categories[key]));
  let aliasKey: string | null = null;
  let hasConflict = false;
  if (global?.enabled !== true) return { aliasKey, hasConflict };
  for (const key of candidates) {
    const category = categories[key];
    let equivalent = false;
    try {
      const base = resolveSeaExpressRules(global);
      const rules = resolveSeaExpressRules(global, category);
      equivalent = isSeaExpressCategory(category)
        && typeof category.weightRate === "number" && Number.isFinite(category.weightRate) && category.weightRate >= 0
        && category.weightRate === global.ratePerKg
        && (Object.keys(base) as Array<keyof SeaExpressRules>).every(rule => base[rule] === rules[rule]);
    } catch { /* Do not hide a service when its effective rules cannot be verified. */ }
    if (equivalent) aliasKey ??= key;
    else hasConflict = true;
  }
  return { aliasKey, hasConflict };
}

export const SEA_EXPRESS_ENTRY_CONFLICT = "海快方案與包裹類別的費率或規則不同，已分開保留；請核對所選入口的單價與規則，不會自動切換費率。";
