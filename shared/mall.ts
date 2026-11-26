import { z } from "zod";
import { proofKeySchema, proofReasonSchema, type PaymentProofReview, type PaymentOperation } from "./paymentProof";
import { promotionSaveSchema, priceConfirmationSchema } from "./mallV397Pricing";
import type { MallPriceDTO, MallPromotionDTO } from "./mallV397Pricing";
import { bulkUpdateSchema } from "./mallV397Bulk";
import type { MallBulkResult, MallBulkPreviewDTO } from "./mallV397Bulk";
import { youtubeUrlSchema } from "./mallV397Media";
import { itemProgressInputSchema } from "./mallV397Lifecycle";
import type { MallItemProgressDTO, MallItemProgressResultDTO } from "./mallV397Lifecycle";
import type { MallMemberSnapshot } from "./mallV397Checkout";
import type { PublicWarehouse, WarehouseSnapshot } from "./warehouse";
import { swatchHexSchema, appearanceSummarySchema } from "./mallSkuVisuals";
export { skuVisualSummary } from "./mallSkuVisuals";
export const MALL_CURRENCY = "TWD" as const;
export const deliveryModes = ["WAREHOUSE", "DIRECT_TW"] as const;
export const saleModes = ["IN_STOCK", "PREORDER"] as const;
export const catalogSorts = ["RECOMMENDED", "NEWEST", "WAREHOUSE_PRICE_ASC", "WAREHOUSE_PRICE_DESC", "DIRECT_PRICE_ASC", "DIRECT_PRICE_DESC"] as const;
export const orderStatuses = ["OPEN", "CANCELLED", "EXPIRED", "COMPLETED", "RETURN_REQUESTED", "RETURNED"] as const;
export const paymentStatuses = ["PENDING", "REVIEWING", "APPROVED", "REJECTED", "REFUNDED"] as const;
export const fulfillmentStatuses = ["PENDING", "READY", "PARTIALLY_FULFILLED", "FULFILLED", "COMPLETED", "CANCELLED"] as const;
export const extraChargeStatuses = ["UNCONFIRMED", "QUOTED", "ACCEPTED", "PAID", "NOT_REQUIRED"] as const;
export const quoteStatuses = ["QUOTED", "ACCEPTED", "SUPERSEDED"] as const;
export const returnStatuses = ["REQUESTED", "APPROVED", "REJECTED", "RECEIVED", "REFUNDED"] as const;
export const mallInvoiceStatuses = ["NONE", "ISSUING", "ISSUED", "ERROR", "VOIDED"] as const;
export type DeliveryMode = typeof deliveryModes[number];
export type SaleMode = typeof saleModes[number];
export type CatalogSort = typeof catalogSorts[number];
export type MallOrderStatus = typeof orderStatuses[number];
export type MallPaymentStatus = typeof paymentStatuses[number];
export type MallFulfillmentStatus = typeof fulfillmentStatuses[number];
export type MallExtraChargeStatus = typeof extraChargeStatuses[number];
export type MallQuoteStatus = typeof quoteStatuses[number];
export type MallReturnStatus = typeof returnStatuses[number];
export type MallInvoiceStatus = typeof mallInvoiceStatuses[number];
export type TWDAmount = string;
/** Exact decimal strings only. No exponent, separators, negatives, coercion or rounding. */
export function twdToCents(amount: string): number {
  if (typeof amount !== "string" || !/^(0|[1-9]\d*)(\.\d{1,2})?$/.test(amount)) throw new Error("金額須為非負新台幣數字，最多兩位小數");
  const [whole, fraction = ""] = amount.split(".");
  const cents = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("金額超過可處理範圍");
  return Number(cents);
}
export function centsToTwd(cents: number): TWDAmount {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error("金額分單位無效");
  const n = BigInt(cents); return `${n / BigInt(100)}.${String(n % BigInt(100)).padStart(2, "0")}`;
}
export function multiplyTwd(amount: string, quantity: number): TWDAmount {
  if (!Number.isSafeInteger(quantity) || quantity < 0) throw new Error("數量無效");
  const value = BigInt(twdToCents(amount)) * BigInt(quantity);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("金額超過可處理範圍");
  return centsToTwd(Number(value));
}
export function sumTwd(amounts: readonly string[]): TWDAmount {
  const total = amounts.reduce((n, value) => n + BigInt(twdToCents(value)), BigInt(0));
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("金額超過可處理範圍");
  return centsToTwd(Number(total));
}
export const idSchema = z.number().int().positive();
export const quantitySchema = z.number().int().min(1).max(10000);
export const deliveryModeSchema = z.enum(deliveryModes);
export const saleModeSchema = z.enum(saleModes);
export const wishlistPreference = {
  preferredSkuId: idSchema.nullable().optional(),
  preferredDeliveryMode: deliveryModeSchema.nullable().optional(),
};
/** Owner is always supplied by the authenticated procedure, never by these inputs. */
export const wishlistInputs = {
  list: z.object({ limit: z.number().int().min(1).max(100).default(20), cursor: idSchema.optional() }).strict().optional(),
  entry: z.object({ productId: idSchema }).strict(),
  save: z.object({ productId: idSchema, ...wishlistPreference }).strict(),
  update: z.object({ id: idSchema, ...wishlistPreference }).strict(),
  remove: z.object({ id: idSchema }).strict(),
};
export type WishlistInputs = { [K in keyof typeof wishlistInputs]: z.input<(typeof wishlistInputs)[K]> };
export interface WishlistPriceDTO { originalPrice: TWDAmount; salePrice: TWDAmount | null; effectivePrice: TWDAmount }
export interface WishlistSkuDTO {
  id: number; productId: number; skuCode: string; color: string; size: string; style: string;
  imageUrl: string | null; swatchHex: string | null; appearanceSummary: string | null;
  warehousePrice: TWDAmount; directPrice: TWDAmount; warehousePricing: WishlistPriceDTO; directPricing: WishlistPriceDTO;
  saleMode: SaleMode; availableQuantity: number; leadTimeDays: number | null; isActive: boolean;
}
export type WishlistUnavailableReason = "MALL_DISABLED" | "PRODUCT_UNAVAILABLE" | "WAREHOUSE_UNAVAILABLE" | "SKU_UNAVAILABLE" | "INSUFFICIENT_QUANTITY";
export interface WishlistItem {
  id: number; productId: number; preferredSkuId: number | null; preferredDeliveryMode: DeliveryMode | null;
  savedProductName: string; savedSkuLabel: string | null; savedSkuCode: string | null;
  savedWarehousePrice: TWDAmount | null; savedDirectPrice: TWDAmount | null; savedPriceAt: string | null;
  createdAt: string; updatedAt: string;
  product: { id: number; name: string; imageUrls: string[]; isActive: boolean } | null;
  sku: WishlistSkuDTO | null; available: boolean; unavailableReasons: WishlistUnavailableReason[];
}
export interface WishlistListDTO { items: WishlistItem[]; total: number; hasMore: boolean; nextCursor: number | null }
export interface WishlistRemoveDTO { success: true; removed: boolean }
export const catalogSortSchema = z.enum(catalogSorts);
export const twdAmountSchema = z.string().refine(v => { try { return twdToCents(v) <= 99999999999999; } catch { return false; } }, "金額格式無效或超過可處理範圍").transform(v => centsToTwd(twdToCents(v)));
export const positiveTwdSchema = twdAmountSchema.refine(v => twdToCents(v) > 0, "售價須大於零");
/** HTTPS URLs, no credentials/private address. Service must enforce configured upload host, never fetch arbitrary URLs. */
export function isTrustedHttpsUrl(value: string, allowedHosts?: readonly string[]): boolean {
  try {
    const url = new URL(value); const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password || url.port && url.port !== "443") return false;
    if (!host.includes(".") || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.includes(":")) return false;
    if (/^\d+(\.\d+){3}$/.test(host)) return false;
    return !allowedHosts || allowedHosts.some(h => host === h.toLowerCase());
  } catch { return false; }
}
export const httpsUrlSchema = z.string().max(2048).refine(v => isTrustedHttpsUrl(v), "請使用有效的 HTTPS 圖片連結");
const optionalText = (max: number) => z.string().trim().max(max).optional();
export const recipientSchema = z.object({ name: z.string().trim().min(1).max(128), phone: z.string().trim().min(1).max(32), address: z.string().trim().min(1).max(2000) }).strict();
export interface RecipientSnapshot { name: string; phone: string; address: string }
export interface InvoiceSnapshot { taxId: string; invoiceTitle: string; email: string; type: "PERSONAL" | "COMPANY"; buyerName?: string | null; buyerNameSource?: "MEMBER_SNAPSHOT" | "INVOICE_INPUT" | "COMPANY_TITLE" | null }
/** Same 8-digit/title-pair normalization as existing companyInvoice.ts, no new checksum rule. */
export function normalizeMallInvoice(input: { taxId?: string; invoiceTitle?: string; email?: string; buyerName?: string }): InvoiceSnapshot {
  const taxId = (input.taxId ?? "").trim(), invoiceTitle = (input.invoiceTitle ?? "").trim(), email = (input.email ?? "").trim();
  if (taxId || invoiceTitle) {
    if (!/^[0-9]{8}$/.test(taxId)) throw new Error("公司統一編號須為 8 碼數字");
    if (!invoiceTitle) throw new Error("開立公司發票時，請填寫公司發票抬頭");
  }
  if (invoiceTitle.length > 128 || email.length > 320 || email && !z.email().safeParse(email).success) throw new Error("發票資料格式無效");
  if (input.buyerName !== undefined && (!input.buyerName.trim() || input.buyerName.trim().length > 128)) throw new Error("請填寫有效發票買方姓名");
  return { taxId, invoiceTitle, email, type: taxId ? "COMPANY" : "PERSONAL", ...(input.buyerName !== undefined ? { buyerName: input.buyerName.trim() } : {}) };
}
export const invoiceSchema = z.object({ taxId: optionalText(32), invoiceTitle: optionalText(128), email: optionalText(320), buyerName: optionalText(128) }).strict().superRefine((v, ctx) => {
  try { normalizeMallInvoice(v); } catch (error) { ctx.addIssue({ code: "custom", message: error instanceof Error ? error.message : "發票資料格式無效" }); }
});
export const skuSaveSchema = z.object({
  id: idSchema.optional(), expectedRevision: idSchema.optional(), skuCode: z.string().trim().min(1).max(64), color: z.string().trim().max(64).default(""), size: z.string().trim().max(64).default(""), style: z.string().trim().max(64).default(""),
  imageUrl: httpsUrlSchema.nullable().optional(), warehousePrice: positiveTwdSchema, directPrice: positiveTwdSchema, saleMode: saleModeSchema,
  swatchHex: swatchHexSchema.nullable().optional(), appearanceSummary: appearanceSummarySchema.nullable().optional(),
  stockOnHand: z.number().int().min(0).max(2147483647), preorderLimit: z.number().int().min(0).max(2147483647).nullable(), leadTimeDays: z.number().int().min(1).max(3650).nullable(),
  batchKey: z.string().trim().max(64).default(""), isActive: z.boolean().default(true),
}).strict().superRefine((v, ctx) => {
  if (v.swatchHex && !v.color.trim()) ctx.addIssue({ code: "custom", path: ["swatchHex"], message: "保存色票時須提供文字顏色" });
  if (v.id !== undefined && v.expectedRevision === undefined) ctx.addIssue({ code: "custom", path: ["expectedRevision"], message: "請重新讀取商品規格後再儲存" });
  if (v.saleMode === "PREORDER" && (v.preorderLimit === null || v.leadTimeDays === null)) ctx.addIssue({ code: "custom", message: "預購須設定可售上限與交期" });
});
export function skuCombinationKey(sku: { color: string; size: string; style: string }): string { return JSON.stringify([sku.color.trim().normalize("NFKC"), sku.size.trim().normalize("NFKC"), sku.style.trim().normalize("NFKC")]); }
export const productSaveSchema = z.object({ id: idSchema.optional(), expectedRevision: idSchema.optional(), name: z.string().trim().min(1).max(256), description: z.string().max(20000), imageUrls: z.array(httpsUrlSchema).max(20), youtubeUrl: youtubeUrlSchema.nullable().optional(), warehouseId: idSchema, isActive: z.boolean().default(false), sortOrder: z.number().int().default(0), skus: z.array(skuSaveSchema).min(1).max(500) }).strict().superRefine((v, ctx) => {
  if (v.id !== undefined && v.expectedRevision === undefined) ctx.addIssue({ code: "custom", path: ["expectedRevision"], message: "請重新讀取商品後再儲存" });
  const combos = new Set<string>(), codes = new Set<string>(), ids = new Set<number>();
  v.skus.forEach((sku, i) => { const key = skuCombinationKey(sku); if (combos.has(key) || codes.has(sku.skuCode) || sku.id !== undefined && ids.has(sku.id)) ctx.addIssue({ code: "custom", path: ["skus", i], message: "商品規格或編號不可重複" }); combos.add(key); codes.add(sku.skuCode); if (sku.id !== undefined) ids.add(sku.id); });
  if (v.isActive && (!v.imageUrls.length || !v.skus.some(s => s.isActive))) ctx.addIssue({ code: "custom", message: "上架須有商品圖片及可售規格" });
});
export const paginationSchema = z.object({ page: z.number().int().min(1).max(1000000).default(1), limit: z.number().int().min(1).max(100).default(20) });
const idsSchema = z.array(idSchema).min(1).max(100).refine(v => new Set(v).size === v.length, "項目不可重複");
const reasonSchema = z.string().trim().min(1).max(2000);
export const expectedCartLineSchema = z.object({ skuId: idSchema, quantity: quantitySchema, deliveryMode: deliveryModeSchema, selected: z.boolean(), updatedAt: z.string().datetime({ offset: true }) }).strict();
export const cartOperationKinds = ["mall_cart_add", "mall_cart_update", "mall_cart_remove"] as const;
export type MallCartOperationKind = typeof cartOperationKinds[number];
export const cartOperationKeySchema = z.string().min(8).max(128).regex(/^[A-Za-z0-9_-]+$/);
export const cartOperationIdentitySchema = z.object({ actorId: idSchema, action: z.literal("COMMITTED"), kind: z.enum(cartOperationKinds), subjectId: idSchema, key: cartOperationKeySchema }).strict().refine(v => cartKeySubject(v.kind, v.key) === v.subjectId, "原購物車操作識別不一致");
export type MallCartOperationIdentity = z.infer<typeof cartOperationIdentitySchema>;
export interface MallCartOperationReceipt extends MallCartOperationIdentity { state: "confirmed"; resourceType: "mall_cart"; resourceIds: number[]; confirmedAt: string }
export function cartKeySubject(kind: MallCartOperationKind, key: string): number | null {
  const action = kind === "mall_cart_add" ? "add" : kind === "mall_cart_update" ? "update" : kind === "mall_cart_remove" ? "remove" : null;
  const match = action && new RegExp(`^v414_${action}_([1-9]\\d*)_[A-Za-z0-9_-]+$`).exec(key);
  const id = match ? Number(match[1]) : NaN;
  return Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}
/** Business evidence is the exact original operation, never the latest cart contents. */
export function matchesCartOperationReceipt(value: unknown, expected: MallCartOperationIdentity): value is MallCartOperationReceipt {
  if (!cartOperationIdentitySchema.safeParse(expected).success || !value || typeof value !== "object") return false;
  const r = value as MallCartOperationReceipt;
  return r.state === "confirmed" && r.resourceType === "mall_cart" && r.actorId === expected.actorId && r.action === expected.action && r.kind === expected.kind && r.subjectId === expected.subjectId && r.key === expected.key &&
    Array.isArray(r.resourceIds) && r.resourceIds.length === 1 && Number.isSafeInteger(r.resourceIds[0]) && r.resourceIds[0] > 0 && r.resourceIds[0] <= 2147483647 && (r.kind === "mall_cart_add" || r.resourceIds[0] === r.subjectId) &&
    typeof r.confirmedAt === "string" && /^\d{4}-.*(?:Z|[+-]\d{2}:\d{2})$/.test(r.confirmedAt) && Number.isFinite(Date.parse(r.confirmedAt));
}
export const cartUnavailableCodes = ["MALL_DISABLED", "PRODUCT_INACTIVE", "SKU_INACTIVE", "WAREHOUSE_UNAVAILABLE", "INSUFFICIENT_QUANTITY"] as const;
export type MallCartUnavailableCode = typeof cartUnavailableCodes[number];
export const mallCampaignSelectionSchema = z.object({ campaignId:z.string().min(1).max(160).regex(/^[A-Za-z0-9_-]+$/), expectedRevision:z.number().int().min(0), termsVersion:z.string().min(1).max(160).regex(/^[A-Za-z0-9_-]+$/), accepted:z.literal(true) }).strict();
export type MallCampaignSelection = z.infer<typeof mallCampaignSelectionSchema>;
export interface MallCampaignPriceSnapshot {campaignId:string;revision:number;termsVersion:string;termsDigest:string;mappingDigest:string;priceMoneyCents:number;endsAt:string}
export const mallInputs = {
  wishlist: wishlistInputs.list, wishlistEntry: wishlistInputs.entry,
  saveWishlist: wishlistInputs.save, updateWishlist: wishlistInputs.update, removeWishlist: wishlistInputs.remove,
  config: z.void(), listProducts: paginationSchema.extend({ search: optionalText(100), saleMode: saleModeSchema.optional(), sort: catalogSortSchema.optional() }).optional(), product: z.object({ id: idSchema }).strict(), cart: z.object({ cartItemIds: idsSchema, campaign:mallCampaignSelectionSchema.optional(), shoppingCreditMoneyCents:z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional() }).strict().optional(),
  addCart: z.object({ skuId: idSchema, quantity: quantitySchema, deliveryMode: deliveryModeSchema, operationKey: cartOperationKeySchema.optional() }).strict().refine(v => !v.operationKey || cartKeySubject("mall_cart_add", v.operationKey) === v.skuId, "原購物車操作識別不一致"),
  updateCart: z.object({ id: idSchema, skuId: idSchema.optional(), quantity: quantitySchema.optional(), deliveryMode: deliveryModeSchema.optional(), selected: z.boolean().optional(), expectedLine: expectedCartLineSchema.optional(), operationKey: cartOperationKeySchema.optional() }).strict().superRefine((v, ctx) => {
    if (v.skuId !== undefined && !v.expectedLine) ctx.addIssue({ code: "custom", path: ["expectedLine"], message: "請重新讀取購物車後再更換規格" });
    if (v.skuId === undefined && v.quantity === undefined && v.deliveryMode === undefined && v.selected === undefined) ctx.addIssue({ code: "custom", message: "請提供要更新的項目" });
    if (v.operationKey && cartKeySubject("mall_cart_update", v.operationKey) !== v.id) ctx.addIssue({ code: "custom", path: ["operationKey"], message: "原購物車操作識別不一致" });
  }), removeCart: z.object({ ids: idsSchema, operationKey: cartOperationKeySchema.optional() }).strict().refine(v => !v.operationKey || v.ids.length === 1 && cartKeySubject("mall_cart_remove", v.operationKey) === v.ids[0], "有識別的移除操作須限原單一品項"),
  checkout: z.object({ cartItemIds: idsSchema, idempotencyKey: z.string().min(8).max(128).regex(/^[A-Za-z0-9_-]+$/), recipient: recipientSchema.nullable().optional(), priceConfirmation: priceConfirmationSchema.optional(), campaign:mallCampaignSelectionSchema.optional(), shoppingCreditMoneyCents:z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(), invoice: invoiceSchema, customerNote: optionalText(2000) }).strict(),
  orders: paginationSchema.optional(), order: z.object({ id: idSchema }).strict(), paymentInfo: z.object({ orderId: idSchema }).strict(),
  submitPaymentProof: z.object({ orderId: idSchema, paymentId: idSchema.optional(), proofUrl: httpsUrlSchema, bankLastFive: z.string().regex(/^\d{5}$/).optional(), note: optionalText(2000), submissionKey: proofKeySchema.optional(), expectedOrderRevision: idSchema.optional(), expectedProofEventId: idSchema.nullable().optional() }).strict(),
  cancel: z.object({ orderId: idSchema, reason: reasonSchema }).strict(), acceptExtraCharge: z.object({ groupId: idSchema, quoteRevision: idSchema }).strict(), requestReturn: z.object({ orderId: idSchema, reason: reasonSchema }).strict(),
} as const;
export const mallAdminInputs = {
  recordCampaignEvidence:z.object({orderId:idSchema,expectedOrderRevision:idSchema,operationKey:proofKeySchema,kind:z.enum(["OUTBOUND","ANOMALY"]),evidenceReference:z.string().trim().min(1).max(160),occurredAt:z.string().datetime({offset:true}),reason:reasonSchema}).strict(),
  promotions: z.object({ skuId: idSchema }).strict(), savePromotion: promotionSaveSchema,
  previewBulk: bulkUpdateSchema, bulkUpdate: bulkUpdateSchema, updateItemProgress: itemProgressInputSchema,
  products: paginationSchema.extend({ search: optionalText(100), isActive: z.boolean().optional() }).optional(), saveProduct: productSaveSchema,
  setProductActive: z.object({ id: idSchema, isActive: z.boolean(), expectedRevision: idSchema }).strict(),
  orders: paginationSchema.extend({ search: optionalText(100), status: z.enum(orderStatuses).optional(), paymentStatus: z.enum(paymentStatuses).optional(), sort: z.enum(["created_desc", "waiting_oldest"]).optional() }).optional(), order: z.object({ id: idSchema }).strict(), pendingPaymentCount: z.void(),
  reviewPayment: z.object({ paymentId: idSchema, approved: z.boolean(), reason: optionalText(2000), bankEvidenceReference:z.string().trim().min(1).max(160).optional(), operationKey: proofKeySchema.optional(), expectedOrderRevision: idSchema.optional(), expectedProofEventId: idSchema.nullable().optional(), reasonCode: proofReasonSchema.optional(), customerReason: z.string().trim().min(1).max(500).optional() }).strict().refine(v => v.approved || (!!v.reasonCode && !!v.customerReason), "拒絕核款須填寫公開原因分類與說明"), quoteExtraCharge: z.object({ groupId: idSchema, amount: twdAmountSchema, description: reasonSchema }).strict(),
  fulfill: z.object({ groupId: idSchema, trackingNumber: z.string().trim().min(1).max(128), carrier: optionalText(128), itemIds: idsSchema.optional() }).strict(), completeGroup: z.object({ groupId: idSchema }).strict(),
  reviewReturn: z.object({ returnId: idSchema, approved: z.boolean(), reason: reasonSchema, receivedItemIds: idsSchema.optional() }).strict(),
  recordRefund: z.object({ returnId: idSchema, amount: positiveTwdSchema, bankReference: z.string().trim().min(1).max(128), refundedAt: z.string().datetime({ offset: true }), note: optionalText(2000), restockItemIds: idsSchema.optional() }).strict(),
  settings: z.void(), saveSettings: z.object({ enabled: z.boolean(), paymentWindowHours: z.number().int().min(1).max(8760).nullable(), notices: z.array(z.string().trim().min(1).max(2000)).max(20), expectedRevision: idSchema }).strict(), issueInvoice: z.object({ orderId: idSchema }).strict(),
} as const;
export interface MallSettingsDTO { enabled: boolean; paymentWindowHours: number | null; notices: string[]; revision: number }
export interface MallConfigDTO extends Omit<MallSettingsDTO, "revision"> { warehouses: PublicWarehouse[] }
export interface BankInfoDTO { bankName: string; branchName: string; bankCode?: string; accountNumber: string; accountName: string }
export interface MallSkuDTO { campaignModes?:Array<{campaignId:string;revision:number;termsVersion:string;priceMoneyCents:number;endsAt:string}>; id: number; productId: number; skuCode: string; color: string; size: string; style: string; imageUrl: string | null; swatchHex?: string | null; appearanceSummary?: string | null; warehousePrice: TWDAmount; directPrice: TWDAmount; saleMode: SaleMode; availableQuantity: number; leadTimeDays: number | null; batchKey: string; isActive: boolean; warehousePricing?: MallPriceDTO | null; directPricing?: MallPriceDTO | null }
export interface MallAdminSkuDTO extends MallSkuDTO { stockOnHand: number; stockReserved: number; preorderLimit: number | null; preorderReserved: number; revision: number }
/** Public responses always include fromWarehousePrice: the minimum across all active SKUs, or null. Optional for older stored/client DTOs. */
export interface MallProductDTO { id: number; name: string; description: string; imageUrls: string[]; warehouseId: number; warehouse: PublicWarehouse; isActive: boolean; sortOrder: number; skus: MallSkuDTO[]; fromWarehousePrice?: TWDAmount | null; fromDirectPrice?: TWDAmount | null; youtubeUrl?: string | null; createdAt: string; updatedAt: string }
export interface MallAdminProductDTO extends Omit<MallProductDTO, "skus"> { skus: MallAdminSkuDTO[]; revision: number }
export interface Paginated<T> { items: T[]; total: number; page: number; limit: number; hasMore: boolean }
export interface MallCartItemDTO { campaign?:MallCampaignPriceSnapshot|null; grossPrice?:TWDAmount; shoppingCreditMoneyCents?:number; id: number; productId: number; skuId: number; quantity: number; deliveryMode: DeliveryMode; selected: boolean; product: MallProductDTO; sku: MallSkuDTO; warehouse: PublicWarehouse; currentPrice: TWDAmount; lineTotal: TWDAmount; available: boolean; unavailableReason: string | null; unavailableCodes?: MallCartUnavailableCode[]; updatedAt: string }
export interface MallCartDTO { campaign?:MallCampaignSelection; shoppingCreditMoneyCents?:number; items: MallCartItemDTO[]; subtotal: TWDAmount; currency: "TWD"; priceConfirmationToken?: string | null; priceConfirmationExpiresAt?: string | null; operation?: MallCartOperationReceipt }
export interface MallCheckoutDTO { orderId: number; orderNo: string; amount: TWDAmount; currency: "TWD" }
export interface MallOrderItemSnapshot { campaign?:MallCampaignPriceSnapshot|null; grossUnitPrice?:TWDAmount; shoppingCreditMoneyCents?:number; productName: string; skuCode: string; color: string; size: string; style: string; imageUrl: string | null; warehousePrice: TWDAmount; directPrice: TWDAmount; unitPrice: TWDAmount; currency: "TWD"; warehouse: WarehouseSnapshot; recipient: RecipientSnapshot | null; member?: MallMemberSnapshot | null; warehousePricing?: MallPriceDTO | null; directPricing?: MallPriceDTO | null; pricing?: MallPriceDTO | null; invoice: InvoiceSnapshot }
export interface MallOrderItemDTO { id: number; orderId: number; groupId: number; productId: number; skuId: number; quantity: number; deliveryMode: DeliveryMode; saleMode: SaleMode; warehouseId: number; leadTimeDays: number | null; batchKey: string; unitPrice: TWDAmount; lineTotal: TWDAmount; snapshot: MallOrderItemSnapshot; reservationReleasedAt: string | null; fulfilledAt: string | null; receivedBackAt: string | null; restockedAt: string | null; packageId: number | null; trackingNumber?: string | null; carrier?: string | null; progress?: MallItemProgressDTO | null; revision?: number | null }
export interface MallPaymentDTO { id: number; orderId: number; groupId: number | null; quoteId: number | null; purpose: "BASE" | "EXTRA"; amount: TWDAmount; currency: "TWD"; status: MallPaymentStatus; proofUrl: string | null; bankLastFive: string | null; note: string | null; submittedAt: string | null; reviewedAt: string | null; reviewReason: string | null; createdAt: string; updatedAt: string; proofEventId?: number | null; proofReview?: PaymentProofReview; reviewProgress?: PaymentProofReview; operation?: PaymentOperation; orderRevision?: number }
export interface MallExtraChargeQuoteDTO { id: number; orderId: number; groupId: number; revision: number; amount: TWDAmount; description: string; status: MallQuoteStatus; acceptedAt: string | null; createdAt: string }
export interface MallFulfillmentGroupDTO { id: number; orderId: number; deliveryMode: DeliveryMode; warehouseId: number; saleMode: SaleMode; batchKey: string; warehouseSnapshot: WarehouseSnapshot; recipientSnapshot: RecipientSnapshot | null; status: MallFulfillmentStatus; extraChargeStatus: MallExtraChargeStatus; quoteRevision: number; revision?: number | null; progress?: MallItemProgressDTO["status"] | "MIXED" | null; trackingNumber: string | null; carrier: string | null; fulfilledAt: string | null; completedAt: string | null; items: MallOrderItemDTO[]; quotes: MallExtraChargeQuoteDTO[] }
export interface MallReturnDTO { id: number; orderId: number; status: MallReturnStatus; reason: string; reviewReason: string | null; refundedAmount: TWDAmount | null; bankReference: string | null; refundedAt: string | null; requestedAt: string; reviewedAt: string | null; receivedAt: string | null }
export interface MallOrderEventDTO { id: number; orderId: number; type: string; message: string; createdAt: string }
export interface MallOrderSummaryDTO { id: number; orderNo: string; status: MallOrderStatus; paymentStatus: MallPaymentStatus; amount: TWDAmount; currency: "TWD"; expiresAt: string | null; createdAt: string; updatedAt: string; invoiceStatus: MallInvoiceStatus }
export interface MallOrderDTO extends MallOrderSummaryDTO { memberSnapshot?: MallMemberSnapshot | null; recipientSnapshot: RecipientSnapshot | null; invoiceSnapshot: InvoiceSnapshot; customerNote: string | null; paymentWindowHours: number | null; groups: MallFulfillmentGroupDTO[]; items: MallOrderItemDTO[]; payments: MallPaymentDTO[]; returns: MallReturnDTO[]; events: MallOrderEventDTO[]; invoiceNumber: string | null }
export interface MallAdminOrderDTO extends MallOrderDTO { userId: number | null; revision: number }
export interface MallPaymentInfoDTO { orderId: number; orderNo: string; bankInfo: BankInfoDTO; payments: MallPaymentDTO[]; amount: TWDAmount; currency: "TWD"; expiresAt: string | null }
export interface MallCancelDTO { success: true; orderId: number; outcome: "CANCELLED" | "REQUESTED"; returnId: number | null }
export interface MallInvoiceResultDTO { orderId: number; status: MallInvoiceStatus; invoiceNumber: string | null }
export type MallInputs = { [K in keyof typeof mallInputs]: z.input<(typeof mallInputs)[K]> };
export type MallAdminInputs = { [K in keyof typeof mallAdminInputs]: z.input<(typeof mallAdminInputs)[K]> };
export interface MallOutputs { wishlist: WishlistListDTO; wishlistEntry: WishlistItem | null; saveWishlist: WishlistItem; updateWishlist: WishlistItem; removeWishlist: WishlistRemoveDTO; config: MallConfigDTO; listProducts: Paginated<MallProductDTO>; product: MallProductDTO; cart: MallCartDTO; addCart: MallCartDTO; updateCart: MallCartDTO; removeCart: MallCartDTO; checkout: MallCheckoutDTO; orders: Paginated<MallOrderSummaryDTO>; order: MallOrderDTO; paymentInfo: MallPaymentInfoDTO; submitPaymentProof: MallPaymentDTO; cancel: MallCancelDTO; acceptExtraCharge: MallFulfillmentGroupDTO; requestReturn: MallReturnDTO }
export interface MallAdminOutputs { recordCampaignEvidence:{state:"CONFIRMED";orderId:number;eventId:number}; promotions: MallPromotionDTO[]; savePromotion: MallPromotionDTO; previewBulk: MallBulkPreviewDTO; bulkUpdate: MallBulkResult; updateItemProgress: MallItemProgressResultDTO; products: Paginated<MallAdminProductDTO>; saveProduct: MallAdminProductDTO; setProductActive: MallAdminProductDTO; orders: Paginated<MallAdminOrderDTO>; order: MallAdminOrderDTO; pendingPaymentCount: { count: number }; reviewPayment: MallPaymentDTO; quoteExtraCharge: MallExtraChargeQuoteDTO; fulfill: MallFulfillmentGroupDTO; completeGroup: MallFulfillmentGroupDTO; reviewReturn: MallReturnDTO; recordRefund: MallReturnDTO; settings: MallSettingsDTO; saveSettings: MallSettingsDTO; issueInvoice: MallInvoiceResultDTO }
export type MallAPI = { [K in keyof MallInputs]: (input: MallInputs[K]) => Promise<MallOutputs[K]> };
export type MallAdminAPI = { [K in keyof MallAdminInputs]: (input: MallAdminInputs[K]) => Promise<MallAdminOutputs[K]> };
export function toUtcIso(value: Date | string): string { if (typeof value === "string" && !/(Z|[+-]\d{2}:\d{2})$/.test(value)) throw new Error("日期須包含時區"); const date = new Date(value); if (!Number.isFinite(date.getTime())) throw new Error("日期無效"); return date.toISOString(); }
export function paymentExpiry(createdAt: Date, hours: number | null): Date | null { if (!Number.isFinite(createdAt.getTime())) throw new Error("日期無效"); if (hours === null) return null; if (!Number.isSafeInteger(hours) || hours < 1 || hours > 8760) throw new Error("付款期限無效"); return new Date(createdAt.getTime() + hours * 3600000); }
export function availableSkuQuantity(sku: { saleMode: SaleMode; stockOnHand: number; stockReserved: number; preorderLimit: number | null; preorderReserved: number; leadTimeDays?: number | null }): number {
  const values = [sku.stockOnHand, sku.stockReserved, sku.preorderReserved, ...(sku.preorderLimit === null ? [] : [sku.preorderLimit])];
  if (values.some(n => !Number.isSafeInteger(n) || n < 0) || sku.stockReserved > sku.stockOnHand) throw new Error("庫存資料無效");
  if (sku.saleMode === "IN_STOCK") return sku.stockOnHand - sku.stockReserved;
  if (sku.saleMode !== "PREORDER" || sku.preorderLimit === null || sku.preorderReserved > sku.preorderLimit) throw new Error("預購上限資料無效"); return sku.preorderLimit - sku.preorderReserved;
}
export function fulfillmentGroupKey(input: { deliveryMode: DeliveryMode; warehouseId: number; saleMode: SaleMode; batchKey?: string; leadTimeDays?: number | null }): string { idSchema.parse(input.warehouseId); deliveryModeSchema.parse(input.deliveryMode); saleModeSchema.parse(input.saleMode); return JSON.stringify([input.deliveryMode, input.warehouseId, input.saleMode, input.batchKey ?? "", input.leadTimeDays ?? null]); }
export function assertPaymentReviewable(payment: Pick<MallPaymentDTO, "status" | "proofUrl">): void { if (payment.status !== "REVIEWING" || !payment.proofUrl) throw new Error("此筆款項不在待核款狀態"); }
export function assertCanSubmitProof(order: Pick<MallOrderSummaryDTO, "status" | "expiresAt">, payment: Pick<MallPaymentDTO, "status">, now: Date): void { if (order.status !== "OPEN" || !["PENDING", "REJECTED"].includes(payment.status)) throw new Error("此筆訂單目前不能上傳付款憑證"); if (order.expiresAt && new Date(order.expiresAt).getTime() <= now.getTime()) throw new Error("付款期限已過，請聯絡客服"); }
export function canCancelWithoutReview(input: { status: MallOrderStatus; payments: readonly Pick<MallPaymentDTO, "status" | "proofUrl">[]; invoiceStatus: MallInvoiceStatus; hasFulfilledItems: boolean }): boolean { return input.status === "OPEN" && input.invoiceStatus === "NONE" && !input.hasFulfilledItems && input.payments.length > 0 && input.payments.every(p => p.status === "PENDING" && !p.proofUrl); }
export function canExpireOrder(input: { status: MallOrderStatus; expiresAt: Date | null; payments: readonly Pick<MallPaymentDTO, "status" | "proofUrl">[]; invoiceStatus: MallInvoiceStatus; hasFulfilledItems: boolean }, now: Date): boolean { return input.expiresAt !== null && Number.isFinite(input.expiresAt.getTime()) && input.expiresAt.getTime() <= now.getTime() && canCancelWithoutReview(input); }
export function assertCanFulfill(input: { orderStatus: MallOrderStatus; basePaymentStatus: MallPaymentStatus; groupStatus: MallFulfillmentStatus; deliveryMode: DeliveryMode; extraChargeStatus: MallExtraChargeStatus; quote: Pick<MallExtraChargeQuoteDTO, "amount" | "status" | "acceptedAt" | "revision"> | null; quoteRevision: number; extraPaymentStatus: MallPaymentStatus | null }): void {
  if (input.orderStatus !== "OPEN" || input.basePaymentStatus !== "APPROVED" || !["PENDING", "READY", "PARTIALLY_FULFILLED"].includes(input.groupStatus)) throw new Error("訂單尚未符合出貨條件");
  if (input.deliveryMode === "WAREHOUSE") return; if (input.deliveryMode !== "DIRECT_TW") throw new Error("配送方式無效"); const quote = input.quote;
  if (!quote || quote.status !== "ACCEPTED" || !quote.acceptedAt || quote.revision !== input.quoteRevision) throw new Error("請先確認附加費報價並取得客戶同意");
  if (twdToCents(quote.amount) > 0) { if (input.extraChargeStatus !== "PAID" || input.extraPaymentStatus !== "APPROVED") throw new Error("附加費尚未完成補款核准"); }
  else if (!["ACCEPTED", "NOT_REQUIRED"].includes(input.extraChargeStatus)) throw new Error("零元附加費仍須完成確認");
}
export function assertQuoteAcceptable(quote: Pick<MallExtraChargeQuoteDTO, "status" | "revision">, expectedRevision: number): void { if (quote.revision !== expectedRevision || !["QUOTED", "ACCEPTED"].includes(quote.status)) throw new Error("報價已更新，請重新查看並確認"); }
export function assertCanRestock(item: Pick<MallOrderItemDTO, "fulfilledAt" | "receivedBackAt" | "restockedAt" | "reservationReleasedAt">): void { if (item.restockedAt || item.reservationReleasedAt) throw new Error("此品項已處理回庫"); if (item.fulfilledAt && !item.receivedBackAt) throw new Error("已出貨商品須實際收到退貨後才能回庫"); }

export function assertCanCompleteGroup(input: { orderStatus: MallOrderStatus; groupStatus: MallFulfillmentStatus; itemCount: number; fulfilledItemCount: number }): void {
  if (input.orderStatus !== "OPEN" || input.groupStatus !== "FULFILLED" || !Number.isSafeInteger(input.itemCount) || input.itemCount < 1 || input.fulfilledItemCount !== input.itemCount) throw new Error("配送尚未全部完成，無法結案");
}
export function assertCanReviewReturn(status: MallReturnStatus, receivedItemCount = 0): void {
  // RECEIVED may be a historical partial receipt; service verifies each locked item and computes completion.
  if (!Number.isSafeInteger(receivedItemCount) || receivedItemCount < 0 || !(status === "REQUESTED" || ["APPROVED", "RECEIVED"].includes(status) && receivedItemCount > 0)) throw new Error("此筆退貨目前不能審核或登記實收");
}
export function assertCanRecordRefund(input: { returnStatus: MallReturnStatus; amount: string; approvedPaidAmount: string; existingRefundedAmount: string | null; bankReference: string | null }): void {
  if (!["APPROVED", "RECEIVED"].includes(input.returnStatus) || input.existingRefundedAmount !== null || input.bankReference !== null) throw new Error("此筆退款尚未核准或已登記退款");
  const amount = twdToCents(input.amount);
  if (amount <= 0 || amount > twdToCents(input.approvedPaidAmount)) throw new Error("退款金額不得超過已核准實收款項");
}
export function assertCanIssueMallInvoice(input: { orderStatus: MallOrderStatus; basePaymentStatus: MallPaymentStatus; invoiceStatus: MallInvoiceStatus; hasOpenReturn: boolean }): void {
  if (!["OPEN", "COMPLETED"].includes(input.orderStatus) || input.basePaymentStatus !== "APPROVED" || !["NONE", "ERROR"].includes(input.invoiceStatus) || input.hasOpenReturn) throw new Error("此筆訂單目前不能開立發票");
}
export interface MallInventoryState { stockOnHand: number; stockReserved: number; preorderLimit: number | null; preorderReserved: number }
/** Compute proposed reservation from locked DB data; caller persists under the same transaction. */
export function reserveSkuInventory(sku: MallInventoryState, saleMode: SaleMode, quantity: number): MallInventoryState {
  quantitySchema.parse(quantity);
  if (quantity > availableSkuQuantity({ ...sku, saleMode })) throw new Error("可售數量不足，請調整數量");
  return saleMode === "IN_STOCK" ? { ...sku, stockReserved: sku.stockReserved + quantity } : { ...sku, preorderReserved: sku.preorderReserved + quantity };
}
/** Cancel/expiry releases exactly once; item reservationReleasedAt guard remains required. */
export function releaseSkuInventory(sku: MallInventoryState, saleMode: SaleMode, quantity: number): MallInventoryState {
  quantitySchema.parse(quantity); availableSkuQuantity({ ...sku, saleMode });
  const reserved = saleMode === "IN_STOCK" ? sku.stockReserved : sku.preorderReserved;
  if (quantity > reserved) throw new Error("預留數量不一致，請聯絡管理員確認");
  return saleMode === "IN_STOCK" ? { ...sku, stockReserved: sku.stockReserved - quantity } : { ...sku, preorderReserved: sku.preorderReserved - quantity };
}
