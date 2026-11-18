import { and, count, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { mallWishlistItems as wishlist, mallProducts as products, mallSkus as skus, users, warehouses } from "../../drizzle/schema";
import type { MallProduct, MallSku } from "../../drizzle/schema";
import { getDb, withTransaction } from "../db";
import { wishlistInputs, wishlistPreference, toUtcIso, type WishlistInputs, type WishlistItem, type WishlistListDTO, type WishlistPriceDTO, type WishlistRemoveDTO, type WishlistSkuDTO, type WishlistUnavailableReason } from "../../shared/mall";
import { skuDTO, settings } from "./mallQueries";
import { readPromotions } from "./mallPricing";
import type { Database, Reader, Tx } from "./mallCore";
import type { MallPriceDTO, MallPromotionDTO } from "../../shared/mallV397Pricing";
export { wishlistInputs, wishlistPreference };
type WishlistRow = typeof wishlist.$inferSelect;
async function database(): Promise<Database> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "收藏暫時無法讀取" });
  return db;
}
const conflict = () => new TRPCError({ code: "CONFLICT", message: "商品資料已更新，請重新選擇" });
const priceDTO = (price: MallPriceDTO): WishlistPriceDTO => ({ originalPrice: price.originalPrice, salePrice: price.salePrice, effectivePrice: price.effectivePrice });
function publicSku(s: MallSku, promotions: readonly MallPromotionDTO[], at: Date): WishlistSkuDTO {
  const dto = skuDTO(s, promotions, at);
  return { id: dto.id, productId: dto.productId, skuCode: dto.skuCode, color: dto.color, size: dto.size, style: dto.style,
    imageUrl: dto.imageUrl, swatchHex: dto.swatchHex, appearanceSummary: dto.appearanceSummary,
    warehousePrice: dto.warehousePrice, directPrice: dto.directPrice,
    warehousePricing: priceDTO(dto.warehousePricing), directPricing: priceDTO(dto.directPricing),
    saleMode: dto.saleMode, availableQuantity: dto.availableQuantity, leadTimeDays: dto.leadTimeDays, isActive: dto.isActive };
}
/** Batch only AFTER the authenticated owner's page/entry is read. No baseline writes on GET. */
async function wishlistDTOs(db: Reader, rows: readonly WishlistRow[]): Promise<WishlistItem[]> {
  if (!rows.length) return [];
  const productIds = Array.from(new Set(rows.map(row => row.productId)));
  const skuIds = Array.from(new Set(rows.flatMap(row => row.preferredSkuId === null ? [] : [row.preferredSkuId])));
  const productRows = await db.select().from(products).where(inArray(products.id, productIds));
  const skuRows = skuIds.length ? await db.select().from(skus).where(inArray(skus.id, skuIds)) : [];
  const warehouseIds = Array.from(new Set(productRows.map(p => p.warehouseId)));
  const warehouseRows = warehouseIds.length ? await db.select().from(warehouses).where(inArray(warehouses.id, warehouseIds)) : [];
  const enabled = (await settings(db)).enabled;
  const ps = new Map(productRows.map(p => [p.id, p]));
  const ss = new Map(skuRows.map(s => [s.id, s]));
  const ws = new Map(warehouseRows.map(w => [w.id, w]));
  const publicSkus = skuRows.filter(s => { const p = ps.get(s.productId); return enabled && s.isActive && p?.isActive && ws.get(p.warehouseId)?.isActive; });
  const promotions = await readPromotions(db, publicSkus.map(s => s.id));
  const pricedAt = new Date();
  return rows.map(row => {
    const p = ps.get(row.productId), s = row.preferredSkuId === null ? undefined : ss.get(row.preferredSkuId), w = p ? ws.get(p.warehouseId) : undefined;
    const productReadable = enabled && !!p?.isActive && !!w?.isActive;
    const skuReadable = productReadable && !!s?.isActive && s.productId === row.productId;
    const sku = skuReadable ? publicSku(s!, promotions, pricedAt) : null;
    const reasons: WishlistUnavailableReason[] = [];
    if (!enabled) reasons.push("MALL_DISABLED");
    if (!p?.isActive) reasons.push("PRODUCT_UNAVAILABLE");
    if (!w?.isActive) reasons.push("WAREHOUSE_UNAVAILABLE");
    // SET NULL after a real SKU deletion is not the same as never choosing a SKU.
    if ((row.preferredSkuId !== null || row.savedSkuCode !== null) && (!s?.isActive || s.productId !== row.productId)) reasons.push("SKU_UNAVAILABLE");
    if (sku && sku.availableQuantity === 0) reasons.push("INSUFFICIENT_QUANTITY");
    return { id: row.id, productId: row.productId, preferredSkuId: row.preferredSkuId, preferredDeliveryMode: row.preferredDeliveryMode,
      savedProductName: row.savedProductName, savedSkuLabel: row.savedSkuLabel, savedSkuCode: row.savedSkuCode,
      savedWarehousePrice: row.savedWarehousePrice, savedDirectPrice: row.savedDirectPrice, savedPriceAt: row.savedPriceAt ? toUtcIso(row.savedPriceAt) : null,
      createdAt: toUtcIso(row.createdAt), updatedAt: toUtcIso(row.updatedAt),
      product: productReadable ? { id: p!.id, name: p!.name, imageUrls: p!.imageUrls, isActive: p!.isActive } : null,
      sku, available: reasons.length === 0, unavailableReasons: reasons };
  });
}
export async function listWishlist(userId: number, input?: WishlistInputs["list"]): Promise<WishlistListDTO> {
  const data = wishlistInputs.list.parse(input) ?? { limit: 20 };
  const db = await database();
  const found = await db.select().from(wishlist).where(and(eq(wishlist.userId, userId), data.cursor ? lt(wishlist.id, data.cursor) : undefined)).orderBy(desc(wishlist.id)).limit(data.limit + 1);
  const [total] = await db.select({ count: count() }).from(wishlist).where(eq(wishlist.userId, userId));
  const items = await wishlistDTOs(db, found.slice(0, data.limit));
  return { items, total: total.count, hasMore: found.length > data.limit, nextCursor: found.length > data.limit ? found[data.limit - 1].id : null };
}
export async function getWishlistEntry(userId: number, input: WishlistInputs["entry"]): Promise<WishlistItem | null> {
  const { productId } = wishlistInputs.entry.parse(input);
  const db = await database();
  const rows = await db.select().from(wishlist).where(and(eq(wishlist.userId, userId), eq(wishlist.productId, productId))).limit(1);
  return (await wishlistDTOs(db, rows))[0] ?? null;
}
async function lockOwner(tx: Tx, userId: number): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(40219,${userId})`);
  const [user] = await tx.select().from(users).where(eq(users.id, userId)).for("no key update");
  if (!user?.isActive) throw new TRPCError({ code: "FORBIDDEN", message: "請重新登入" });
}
async function lockedSku(tx: Tx, productId: number, skuId?: number | null): Promise<{ p: MallProduct; s: MallSku | undefined }> {
  if (!(await settings(tx)).enabled) throw new TRPCError({ code: "BAD_REQUEST", message: "商城目前未開放" });
  const [discovered] = await tx.select().from(products).where(eq(products.id, productId));
  if (!discovered) throw new TRPCError({ code: "NOT_FOUND", message: "商品不存在" });
  // Keep the existing warehouse -> product -> SKU administration lock order.
  const [w] = await tx.select().from(warehouses).where(eq(warehouses.id, discovered.warehouseId)).for("share");
  const [p] = await tx.select().from(products).where(eq(products.id, productId)).for("share");
  if (!p || p.warehouseId !== discovered.warehouseId) throw conflict();
  if (!p.isActive || !w?.isActive) throw new TRPCError({ code: "BAD_REQUEST", message: "商品目前無法收藏，請重新選擇" });
  const [s] = skuId ? await tx.select().from(skus).where(and(eq(skus.id, skuId), eq(skus.productId, productId))).for("share") : [];
  if (skuId && !s?.isActive) throw conflict();
  // Active sold-out SKUs can be saved; wishlist never reserves quantity.
  return { p, s };
}
async function baseline(tx: Tx, p: MallProduct, s: MallSku | undefined): Promise<Pick<WishlistRow, "savedProductName" | "savedSkuLabel" | "savedSkuCode" | "savedWarehousePrice" | "savedDirectPrice" | "savedPriceAt">> {
  const at = new Date();
  const promotions = s ? await readPromotions(tx, [s.id]) : [];
  const priced = s ? skuDTO(s, promotions, at) : null;
  return { savedProductName: p.name, savedSkuLabel: s ? [s.color, s.size, s.style].filter(Boolean).join("／") || s.skuCode : null,
    savedSkuCode: s?.skuCode ?? null, savedWarehousePrice: priced?.warehousePricing.effectivePrice ?? null,
    savedDirectPrice: priced?.directPricing.effectivePrice ?? null, savedPriceAt: s ? at : null };
}
export async function saveWishlist(userId: number, input: WishlistInputs["save"]): Promise<WishlistItem> {
  const data = wishlistInputs.save.parse(input);
  return withTransaction(async (tx: Tx) => {
    await lockOwner(tx, userId);
    const [before] = await tx.select().from(wishlist).where(and(eq(wishlist.userId, userId), eq(wishlist.productId, data.productId))).for("update");
    if (before) return (await wishlistDTOs(tx, [before]))[0];
    const { p, s } = await lockedSku(tx, data.productId, data.preferredSkuId);
    const [after] = await tx.insert(wishlist).values({ userId, productId: p.id, preferredSkuId: s?.id ?? null, preferredDeliveryMode: data.preferredDeliveryMode ?? null, ...await baseline(tx, p, s) }).returning();
    return (await wishlistDTOs(tx, [after]))[0];
  });
}
export async function updateWishlist(userId: number, input: WishlistInputs["update"]): Promise<WishlistItem> {
  const data = wishlistInputs.update.parse(input);
  return withTransaction(async (tx: Tx) => {
    await lockOwner(tx, userId);
    const [before] = await tx.select().from(wishlist).where(and(eq(wishlist.userId, userId), eq(wishlist.id, data.id))).for("update");
    if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "收藏不存在" });
    const changes: Partial<typeof wishlist.$inferInsert> = { updatedAt: new Date() };
    if (data.preferredSkuId !== undefined && data.preferredSkuId !== before.preferredSkuId) {
      const { p, s } = await lockedSku(tx, before.productId, data.preferredSkuId);
      Object.assign(changes, await baseline(tx, p, s), { preferredSkuId: data.preferredSkuId });
    }
    if (data.preferredDeliveryMode !== undefined) changes.preferredDeliveryMode = data.preferredDeliveryMode;
    const [after] = await tx.update(wishlist).set(changes).where(and(eq(wishlist.userId, userId), eq(wishlist.id, data.id))).returning();
    return (await wishlistDTOs(tx, [after]))[0];
  });
}
export async function removeWishlist(userId: number, id: number): Promise<WishlistRemoveDTO> {
  const data = wishlistInputs.remove.parse({ id });
  return withTransaction(async (tx: Tx) => {
    await lockOwner(tx, userId);
    const removed = await tx.delete(wishlist).where(and(eq(wishlist.userId, userId), eq(wishlist.id, data.id))).returning({ id: wishlist.id });
    return { success: true, removed: removed.length > 0 };
  });
}
