export const BILLING_MODE_CONFLICT_MESSAGE = "包裹內有海快/海運計費重疊，請連繫客服人員";
const legacyPunctuatedMessage = "包裹內有海快/海運計費重疊，請連繫客服人員。";
export const BILLING_MODE_CONFLICT_CODE = "BILLING_MODE_CONFLICT";
const legacyMessage = "海快與其他海運類別須分開建立集運單；不可將家具低消或附加費套用到海快。";
export type BillingPackage = { billingCategory?: string | null; arrivedBoxesJson?: unknown; boxes?: unknown };
export type BillingRates = { categories?: Record<string, { pricingMode?: string }> } | null | undefined;
export type BillingSelectionState = "mixed" | "compatible" | "unavailable";

/** An absent/failed category catalog is never evidence of compatible billing.
 * Category keys/names are dynamic. Only the saved pricingMode denotes sea express.
 * Boxes override package category, exactly as the shipment service does.
 */
export function billingSelectionState(packages: readonly BillingPackage[], rates: BillingRates): BillingSelectionState {
  if (!rates?.categories || !Object.keys(rates.categories).length || !packages.length) return "unavailable";
  const modes = new Set<boolean>();
  let unavailable = false;
  for (const pkg of packages) {
    let raw = pkg.arrivedBoxesJson ?? pkg.boxes;
    if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { unavailable = true; continue; } }
    if (raw != null && !Array.isArray(raw)) { unavailable = true; continue; }
    const boxes = Array.isArray(raw) && raw.length ? raw : [{}];
    for (const box of boxes) {
      if (!box || typeof box !== "object") { unavailable = true; continue; }
      const type = (box as { type?: unknown }).type;
      const key = typeof type === "string" && type.trim() ? type.trim() : pkg.billingCategory ?? "general";
      if (!Object.prototype.hasOwnProperty.call(rates.categories, key)) { unavailable = true; continue; }
      const category = rates.categories[key];
      if (!category || ![undefined, "sea_furniture", "sea_express"].includes(category.pricingMode)) { unavailable = true; continue; }
      modes.add(category.pricingMode === "sea_express");
    }
  }
  // Two known modes are sufficient evidence even if another row is still unknown.
  return modes.size > 1 ? "mixed" : unavailable ? "unavailable" : "compatible";
}
export class BillingModeConflictError extends Error {
  readonly code = BILLING_MODE_CONFLICT_CODE;
  constructor() { super(BILLING_MODE_CONFLICT_MESSAGE); this.name = "BillingModeConflictError"; }
}
export function assertBillingSelection(packages: readonly BillingPackage[], rates: BillingRates): void {
  const state = billingSelectionState(packages, rates);
  if (state === "mixed") throw new BillingModeConflictError();
  if (state === "unavailable") throw new Error("計費分類尚未確認，請重新讀取包裹與分類資料後再試。");
}
/** Exact allowlist only; never infer mixed billing from general 400/409/network failures. */
export function isBillingModeConflict(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; message?: unknown; data?: { code?: unknown }; shape?: { data?: { code?: unknown } } };
  const code = e.data?.code ?? e.shape?.data?.code ?? e.code;
  return code === BILLING_MODE_CONFLICT_CODE || (["BAD_REQUEST", "CONFLICT"].includes(String(code)) && [BILLING_MODE_CONFLICT_MESSAGE, legacyPunctuatedMessage, legacyMessage].includes(String(e.message)));
}
