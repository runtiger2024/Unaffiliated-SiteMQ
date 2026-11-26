import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { mallPromotions, mallSkus, users, activityLogs } from "../../drizzle/schema";
import type { MallPromotion, MallSku } from "../../drizzle/schema";
import type { DeliveryMode, MallAdminInputs } from "../../shared/mall";
import { mallAdminInputs } from "../../shared/mall";
import { assertNoPromotionOverlap, promotionSalePrice, resolveMallPrice } from "../../shared/mallV397Pricing";
import type { MallPriceDTO, MallPromotionDTO } from "../../shared/mallV397Pricing";
import { getUserPermissions } from "../db";
import { database, fail, guard, now, withTransaction, type Reader, type Tx } from "./mallCore";

export function promotionDTO(p: MallPromotion): MallPromotionDTO {
  return { id: p.id, skuId: p.skuId, deliveryMode: p.deliveryMode, type: p.type,
    value: p.value, startsAt: p.startsAt.toISOString(), endsAt: p.endsAt.toISOString(),
    isEnabled: p.isEnabled, revision: p.revision };
}
export async function readPromotions(db: Reader, skuIds: readonly number[], tx?: Tx): Promise<MallPromotionDTO[]> {
  if (!skuIds.length) return [];
  const query = db.select().from(mallPromotions).where(inArray(mallPromotions.skuId, Array.from(new Set(skuIds))))
    .orderBy(asc(mallPromotions.skuId), asc(mallPromotions.id));
  // SKU row lock serializes all activity writes, including inserting a previously absent row.
  const rows = tx ? await query.for("update") : await query;
  return rows.map(promotionDTO);
}
export function skuPricing(s: MallSku, promotions: readonly MallPromotionDTO[], at: Date) {
  return guard(() => ({
    warehousePricing: resolveMallPrice(s.warehousePrice, s.revision, promotions, s.id, "WAREHOUSE", at),
    directPricing: resolveMallPrice(s.directPrice, s.revision, promotions, s.id, "DIRECT_TW", at),
  }));
}
/** Base-price writers (single/bulk) must invoke under the same SKU lock before writes.
 * Validate future as well as current enabled activities, without modifying original prices. */
export function assertSkuPromotionPrices(sku: Pick<MallSku, "id" | "warehousePrice" | "directPrice">, rows: readonly MallPromotionDTO[]): void {
  for (const p of rows.filter(p => p.skuId === sku.id && p.isEnabled)) {
    guard(() => promotionSalePrice(p.deliveryMode === "WAREHOUSE" ? sku.warehousePrice : sku.directPrice, p.type, p.value));
  }
}
async function requirePromotionGrant(actor: number) {
  const grants = await getUserPermissions(actor);
  if (!grants.includes("super_admin") && !grants.includes("mall_products")) fail("無商城商品管理權限", "FORBIDDEN");
}
export async function promotions(actor: number, input: MallAdminInputs["promotions"]): Promise<MallPromotionDTO[]> {
  const data = mallAdminInputs.promotions.parse(input);
  await requirePromotionGrant(actor);
  return readPromotions(await database(), [data.skuId]);
}
export async function savePromotion(actor: number, input: MallAdminInputs["savePromotion"]): Promise<MallPromotionDTO> {
  const data = mallAdminInputs.savePromotion.parse(input);
  await requirePromotionGrant(actor);
  return withTransaction(async (tx: Tx) => {
    const [member] = await tx.select({ id: users.id, isActive: users.isActive }).from(users).where(eq(users.id, actor));
    if (!member?.isActive) fail("帳號目前無法操作", "FORBIDDEN");
    const [sku] = await tx.select().from(mallSkus).where(eq(mallSkus.id, data.skuId)).for("update");
    if (!sku) fail("找不到商品規格", "NOT_FOUND");
    if (sku.revision !== data.expectedSkuRevision) fail("SKU_REVISION_CONFLICT", "CONFLICT");
    const existing = await readPromotions(tx, [sku.id], tx);
    const prior = data.id === undefined ? undefined : existing.find(p => p.id === data.id);
    if (data.id !== undefined && !prior) fail("活動不屬於此規格", "FORBIDDEN");
    if (prior && prior.revision !== data.expectedRevision) fail("PROMOTION_REVISION_CONFLICT", "CONFLICT");
    const candidate: MallPromotionDTO = { ...data, id: prior?.id ?? 0, revision: (prior?.revision ?? 0) + 1 };
    guard(() => promotionSalePrice(data.deliveryMode === "WAREHOUSE" ? sku.warehousePrice : sku.directPrice, data.type, data.value));
    guard(() => assertNoPromotionOverlap(candidate, existing));
    const fields = { skuId: sku.id, deliveryMode: data.deliveryMode, type: data.type, value: data.value,
      startsAt: new Date(data.startsAt), endsAt: new Date(data.endsAt), isEnabled: data.isEnabled,
      reason: data.reason, updatedBy: actor, updatedAt: now() };
    const [saved] = prior
      ? await tx.update(mallPromotions).set({ ...fields, revision: candidate.revision })
          .where(and(eq(mallPromotions.id, prior.id), eq(mallPromotions.revision, prior.revision))).returning()
      : await tx.insert(mallPromotions).values({ ...fields, createdBy: actor }).returning();
    if (!saved) fail("PROMOTION_REVISION_CONFLICT", "CONFLICT");
    await tx.insert(activityLogs).values({ action: "MALL_PROMOTION_SAVE", targetId: String(saved.id),
      details: data.reason, userId: actor, userEmail: "" });
    return promotionDTO(saved);
  });
}

/** Exact PostgreSQL numeric calculation, active period [start,end), before pagination.
 * Invalid data fails closed rather than silently falling back to an undiscounted price.
 * Pure resolver validates the same constraints on returned product/cart/checkout DTOs. */
export function effectiveSkuPriceSql(mode: DeliveryMode, at: Date) {
  const original = mode === "WAREHOUSE" ? mallSkus.warehousePrice : mallSkus.directPrice;
  return sql<string>`coalesce((select case
    when ${mallPromotions.type} = 'DIRECT_PRICE' then ${mallPromotions.value}
    when ${mallPromotions.type} = 'AMOUNT_OFF' then ${original} - ${mallPromotions.value}
    when ${mallPromotions.type} = 'PERCENT_OFF' then round(${original} * (100 - ${mallPromotions.value}) / 100, 2)
    end from ${mallPromotions}
    where ${mallPromotions.skuId} = ${mallSkus.id} and ${mallPromotions.deliveryMode} = ${mode}
      and ${mallPromotions.isEnabled} = true and ${mallPromotions.startsAt} <= ${at.toISOString()}::timestamptz
      and ${mallPromotions.endsAt} > ${at.toISOString()}::timestamptz), ${original})`;
}
export function productStartingPriceSql(mode: DeliveryMode, at: Date) {
  const price = effectiveSkuPriceSql(mode, at);
  // mall_products is the outer correlated relation; use explicit identifier, not an alias from a client.
  return sql<string | null>`(select min(${price}) from ${mallSkus}
    where ${mallSkus.productId} = "mall_products"."id" and ${mallSkus.isActive} = true)`;
}

export interface PriceConfirmationLine {
  cartItemId: number; skuId: number; quantity: number; deliveryMode: DeliveryMode;
  warehousePricing: MallPriceDTO; directPricing: MallPriceDTO;
  campaign?:import("../../shared/mall").MallCampaignPriceSnapshot|null; shoppingCreditMoneyCents?:number;
}
const tokenSchema = z.object({ v: z.literal(397), u: z.number().int().positive(), e: z.number().int(),
  h: z.string().regex(/^[a-f0-9]{64}$/), p: z.number().int().nullable() }).strict();
type TokenPayload = z.infer<typeof tokenSchema>;
function signingKey(): string {
  // Existing server auth secret; no dotenv read, no alternate insecure/default key.
  const key = process.env.JWT_SECRET;
  if (!key || Buffer.byteLength(key) < 32) fail("PRICE_CONFIRMATION_UNAVAILABLE");
  return key;
}
function identity(price: MallPriceDTO) {
  const { pricedAt: _pricedAt, ...frozen } = price;
  return frozen;
}
function priceDigest(lines: readonly PriceConfirmationLine[]): string {
  return createHash("sha256").update(JSON.stringify([...lines].sort((a, b) => a.cartItemId - b.cartItemId)
    .map(l => [l.cartItemId, l.skuId, l.quantity, l.deliveryMode, identity(l.warehousePricing), identity(l.directPricing), ...(l.campaign || l.shoppingCreditMoneyCents ? [l.campaign??null,l.shoppingCreditMoneyCents??0] : [])]))).digest("hex");
}
function activeEnd(lines: readonly PriceConfirmationLine[]): number | null {
  const ends = lines.flatMap(l => [l.warehousePricing, l.directPricing])
    .flatMap(p => p.promotion ? [new Date(p.promotion.endsAt).getTime()] : []);
  ends.push(...lines.flatMap(l=>l.campaign?[Date.parse(l.campaign.endsAt)]:[]));
  return ends.length ? Math.min(...ends) : null;
}
/** Compact signed digest binds all selected lines and BOTH price snapshots without a 100-line token exceeding DTO max length. */
export function mintPriceConfirmation(userId: number, lines: readonly PriceConfirmationLine[], at: Date) {
  const payload: TokenPayload = { v: 397, u: userId, e: at.getTime() + 600000, h: priceDigest(lines), p: activeEnd(lines) };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const token = `${body}.${createHmac("sha256", signingKey()).update(body).digest("base64url")}`;
  return { priceConfirmationToken: token, priceConfirmationExpiresAt: new Date(Math.min(payload.e, payload.p ?? payload.e)).toISOString() };
}
export function assertPriceConfirmation(userId: number, lines: readonly PriceConfirmationLine[], token: string | undefined, at: Date): string | null {
  if (!token) {
    if (lines.some(l => l.campaign || l.shoppingCreditMoneyCents || l.warehousePricing.promotion || l.directPricing.promotion)) fail("PRICE_CONFIRMATION_REQUIRED", "CONFLICT");
    return null;
  }
  let payload: TokenPayload;
  try {
    const parts = token.split(".");
    if (parts.length !== 2 || !parts.every(p => /^[A-Za-z0-9_-]+$/.test(p))) throw new Error("INVALID_TOKEN");
    const expected = createHmac("sha256", signingKey()).update(parts[0]).digest();
    const actual = Buffer.from(parts[1], "base64url");
    if (actual.toString("base64url") !== parts[1] || actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error("INVALID_TOKEN");
    payload = tokenSchema.parse(JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")));
  } catch { fail("PRICE_CONFIRMATION_REQUIRED", "CONFLICT"); }
  if (payload.u !== userId) fail("PRICE_CONFIRMATION_REQUIRED", "CONFLICT");
  if (payload.p !== null && at.getTime() >= payload.p) fail("PROMOTION_EXPIRED", "CONFLICT");
  if (at.getTime() >= payload.e) fail("PRICE_CONFIRMATION_REQUIRED", "CONFLICT");
  if (payload.h !== priceDigest(lines)) fail("PRICE_CHANGED", "CONFLICT");
  return createHash("sha256").update(token).digest("hex");
}
