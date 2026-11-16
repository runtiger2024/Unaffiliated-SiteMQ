import { z } from "zod";
import type { DeliveryMode, TWDAmount } from "./mall";

export const promotionTypes = ["DIRECT_PRICE", "AMOUNT_OFF", "PERCENT_OFF"] as const;
export type MallPromotionType = typeof promotionTypes[number];
export const promotionTypeSchema = z.enum(promotionTypes);
/** Strict decimal → scaled integer; never accepts number, exponent or silently rounds input. */
export function decimalUnits(value: string, scale: number, maxWholeDigits = 12): bigint {
  if (typeof value !== "string" || !Number.isSafeInteger(scale) || scale < 0 || scale > 12) throw new Error("DECIMAL_INVALID");
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(value);
  if (!match || match[1].length > maxWholeDigits || (match[2]?.length ?? 0) > scale) throw new Error("DECIMAL_INVALID");
  return BigInt(match[1]) * BigInt("1" + "0".repeat(scale)) + BigInt((match[2] ?? "").padEnd(scale, "0") || "0");
}
export function unitsDecimal(value: bigint, scale: number): string {
  if (value < BigInt(0) || !Number.isSafeInteger(scale) || scale < 0 || scale > 12) throw new Error("DECIMAL_INVALID");
  const base = BigInt("1" + "0".repeat(scale));
  return scale === 0 ? String(value) : `${value / base}.${String(value % base).padStart(scale, "0")}`;
}
export function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (numerator < BigInt(0) || denominator <= BigInt(0)) throw new Error("DECIMAL_INVALID");
  return (numerator + denominator / BigInt(2)) / denominator;
}
export const promotionValueSchema = z.string().refine(v => { try { decimalUnits(v, 4); return true; } catch { return false; } }, "活動值須為精確數字，最多四位小數").transform(v => unitsDecimal(decimalUnits(v, 4), 4));
export const offsetDateTimeSchema = z.string().datetime({ offset: true }).transform(v => new Date(v).toISOString());
const revisionSchema = z.number().int().min(1).max(2147483647);
export const promotionSaveSchema = z.object({
  id: z.number().int().positive().optional(), skuId: z.number().int().positive(), deliveryMode: z.enum(["WAREHOUSE", "DIRECT_TW"]),
  expectedRevision: revisionSchema.optional(), expectedSkuRevision: revisionSchema,
  type: promotionTypeSchema, value: promotionValueSchema, startsAt: offsetDateTimeSchema, endsAt: offsetDateTimeSchema,
  isEnabled: z.boolean(), reason: z.string().trim().min(1).max(2000),
}).strict().superRefine((v, ctx) => {
  if (v.id !== undefined && v.expectedRevision === undefined) ctx.addIssue({ code: "custom", path: ["expectedRevision"], message: "請重新讀取活動版本" });
  if (new Date(v.startsAt).getTime() >= new Date(v.endsAt).getTime()) ctx.addIssue({ code: "custom", path: ["endsAt"], message: "結束須晚於開始" });
  const value = decimalUnits(v.value, 4);
  if (value <= BigInt(0) || (v.type === "PERCENT_OFF" && value >= BigInt(1000000)) || (v.type !== "PERCENT_OFF" && value % BigInt(100) !== BigInt(0))) ctx.addIssue({ code: "custom", path: ["value"], message: "活動值須大於零；百分比須小於100，台幣最多兩位小數" });
});
export interface MallPromotionDTO {
  id: number; skuId: number; deliveryMode: DeliveryMode; type: MallPromotionType; value: string;
  startsAt: string; endsAt: string; isEnabled: boolean; revision: number;
}
export interface MallPromotionSnapshot extends Omit<MallPromotionDTO, "isEnabled" | "skuId" | "deliveryMode"> {}
export interface MallPriceDTO {
  originalPrice: TWDAmount; salePrice: TWDAmount | null; effectivePrice: TWDAmount;
  skuRevision: number; promotion: MallPromotionSnapshot | null; pricedAt: string;
}
function instant(value: string | Date): number {
  if (typeof value === "string" && !/(Z|[+-]\d{2}:\d{2})$/.test(value)) throw new Error("TIME_OFFSET_REQUIRED");
  const result = new Date(value).getTime();
  if (!Number.isFinite(result)) throw new Error("TIME_INVALID");
  return result;
}
export function promotionIsActive(p: Pick<MallPromotionDTO, "startsAt" | "endsAt" | "isEnabled">, at: Date | string): boolean {
  const start = instant(p.startsAt), end = instant(p.endsAt);
  if (start >= end) throw new Error("PROMOTION_PERIOD_INVALID");
  const time = instant(at);
  return p.isEnabled && start <= time && time < end;
}
export function assertNoPromotionOverlap(candidate: MallPromotionDTO, existing: readonly MallPromotionDTO[]): void {
  const start = instant(candidate.startsAt), end = instant(candidate.endsAt);
  if (start >= end) throw new Error("PROMOTION_PERIOD_INVALID");
  if (!candidate.isEnabled) return;
  if (existing.some(p => p.id !== candidate.id && p.isEnabled && p.skuId === candidate.skuId && p.deliveryMode === candidate.deliveryMode && start < instant(p.endsAt) && instant(p.startsAt) < end)) throw new Error("PROMOTION_OVERLAP");
}
export function promotionSalePrice(original: TWDAmount, type: MallPromotionType, value: string): TWDAmount {
  const cents = decimalUnits(original, 2), units = decimalUnits(value, 4);
  if (cents <= BigInt(0) || units <= BigInt(0)) throw new Error("PROMOTION_PRICE_INVALID");
  let sale: bigint;
  if (type === "PERCENT_OFF") {
    if (units >= BigInt(1000000)) throw new Error("PROMOTION_PERCENT_INVALID");
    sale = roundHalfUp(cents * (BigInt(1000000) - units), BigInt(1000000));
  } else {
    if (units % BigInt(100) !== BigInt(0)) throw new Error("PROMOTION_TWD_PRECISION_INVALID");
    if (type === "DIRECT_PRICE") sale = units / BigInt(100);
    else if (type === "AMOUNT_OFF") sale = cents - units / BigInt(100);
    else throw new Error("PROMOTION_TYPE_INVALID");
  }
  if (sale <= BigInt(0) || sale > cents) throw new Error("PROMOTION_PRICE_INVALID");
  return unitsDecimal(sale, 2);
}
/** Inputs MUST be the locked SKU and promotions selected in the same checkout transaction. */
export function resolveMallPrice(original: TWDAmount, skuRevision: number, promotions: readonly MallPromotionDTO[], skuId: number, deliveryMode: DeliveryMode, at: Date): MallPriceDTO {
  revisionSchema.parse(skuRevision);
  if (decimalUnits(original, 2) <= BigInt(0)) throw new Error("PRICE_INVALID");
  const active = promotions.filter(p => p.skuId === skuId && p.deliveryMode === deliveryMode && promotionIsActive(p, at));
  if (active.length > 1) throw new Error("PROMOTION_OVERLAP");
  const p = active[0];
  const salePrice = p ? promotionSalePrice(original, p.type, p.value) : null;
  return { originalPrice: unitsDecimal(decimalUnits(original, 2), 2), salePrice, effectivePrice: salePrice ?? unitsDecimal(decimalUnits(original, 2), 2), skuRevision, promotion: p ? { id: p.id, revision: p.revision, type: p.type, value: p.value, startsAt: p.startsAt, endsAt: p.endsAt } : null, pricedAt: new Date(instant(at)).toISOString() };
}
/** Opaque server-minted token; server owns hashing/signing and binds member + cart + quantity + price versions. */
export const priceConfirmationSchema = z.object({ token: z.string().min(16).max(4096).regex(/^[A-Za-z0-9_.-]+$/), confirmed: z.literal(true) }).strict();
export type MallPriceConfirmation = z.infer<typeof priceConfirmationSchema>;
export interface MallPriceTokenPayload {
  version: 397; userId: number; expiresAt: string;
  lines: Array<{ cartItemId: number; skuId: number; quantity: number; deliveryMode: DeliveryMode; price: MallPriceDTO }>;
}
export type MallPriceChangeCode = "PRICE_CHANGED" | "PROMOTION_EXPIRED" | "PRICE_CONFIRMATION_REQUIRED";
/** No-token legacy checkout is allowed ONLY when neither accepted nor current price uses a promotion. */
export function assertMallPriceConfirmed(accepted: MallPriceDTO | null, current: MallPriceDTO, confirmationPresent: boolean): void {
  if (!confirmationPresent && (current.promotion || accepted?.promotion)) throw new Error("PRICE_CONFIRMATION_REQUIRED");
  if (!confirmationPresent && !accepted) return;
  if (!accepted) throw new Error("PRICE_CONFIRMATION_REQUIRED");
  if (accepted.promotion && !current.promotion && instant(current.pricedAt) >= instant(accepted.promotion.endsAt)) throw new Error("PROMOTION_EXPIRED");
  const identity = (p: MallPriceDTO) => JSON.stringify([p.originalPrice, p.effectivePrice, p.skuRevision, p.promotion]);
  if (identity(accepted) !== identity(current)) throw new Error("PRICE_CHANGED");
}
