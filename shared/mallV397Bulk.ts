import { z } from "zod";
import { decimalUnits, unitsDecimal } from "./mallV397Pricing";
const positiveTwdSchema = z.string().refine(v => { try { return decimalUnits(v, 2) > BigInt(0); } catch { return false; } }, "售價格式無效").transform(v => unitsDecimal(decimalUnits(v, 2), 2));
import type { MallInventoryState, SaleMode, MallAdminProductDTO } from "./mall";
const id = z.number().int().positive();
const count = z.number().int().min(0).max(2147483647);
export const bulkSkuPatchSchema = z.object({ skuId: id, productId: id, expectedRevision: id, expectedProductRevision: id, warehousePrice: positiveTwdSchema.optional(), directPrice: positiveTwdSchema.optional(), stockDelta: z.number().int().min(-2147483647).max(2147483647).optional(), preorderLimit: count.nullable().optional(), isActive: z.boolean().optional() }).strict().refine(v => [v.warehousePrice, v.directPrice, v.stockDelta, v.preorderLimit, v.isActive].some(x => x !== undefined), "請提供更新欄位");
export const bulkProductPatchSchema = z.object({ productId: id, expectedRevision: id, sortOrder: z.number().int().min(-2147483648).max(2147483647).optional(), isActive: z.boolean().optional() }).strict().refine(v => v.sortOrder !== undefined || v.isActive !== undefined, "請提供更新欄位");
export const bulkUpdateSchema = z.object({ requestKey: z.string().min(8).max(128).regex(/^[A-Za-z0-9_-]+$/), skus: z.array(bulkSkuPatchSchema).max(500), products: z.array(bulkProductPatchSchema).max(500), reason: z.string().trim().min(1).max(2000) }).strict().superRefine((v, ctx) => {
  if (!v.skus.length && !v.products.length) ctx.addIssue({ code: "custom", message: "請選擇更新項目" });
  if (new Set(v.skus.map(s => s.skuId)).size !== v.skus.length || new Set(v.products.map(p => p.productId)).size !== v.products.length) ctx.addIssue({ code: "custom", message: "更新項目不可重複" });
  const versions = new Map(v.products.map(p => [p.productId, p.expectedRevision]));
  for (const s of v.skus) { const prior = versions.get(s.productId); if (prior !== undefined && prior !== s.expectedProductRevision) ctx.addIssue({ code: "custom", message: "同產品版本不一致" }); versions.set(s.productId, s.expectedProductRevision); }
});
export type MallBulkInput = z.input<typeof bulkUpdateSchema>;
export interface MallBulkSkuState extends MallInventoryState { id: number; productId: number; revision: number; productRevision: number; warehousePrice: string; directPrice: string; saleMode: SaleMode; isActive: boolean }
export interface MallBulkSkuPreview { skuId: number; productId: number; before: MallBulkSkuState; after: MallBulkSkuState }
export interface MallBulkProductPreview { productId: number; before: { sortOrder: number; isActive: boolean; revision: number }; after: { sortOrder: number; isActive: boolean; revision: number } }
export interface MallBulkFieldError { entity: "SKU" | "PRODUCT"; id: number; field: string | null; code: "REVISION_CONFLICT" | "RESERVED_FLOOR" | "INVALID_PRICE" | "WAREHOUSE_UNAVAILABLE" | "NOT_FOUND" | "INVALID_INPUT"; message: string }
export type MallBulkResult = { success: true; atomic: true; requestKey: string; products: MallAdminProductDTO[] } | { success: false; atomic: true; requestKey: string; errors: MallBulkFieldError[] };
export interface MallBulkPreviewDTO { atomic: true; skus: MallBulkSkuPreview[]; products: MallBulkProductPreview[]; errors: MallBulkFieldError[]; canApply: boolean }
/** Pure proposal only. Caller locks sorted products then sorted SKUs, validates ALL, persists once in one tx. */
export function previewBulkSku(before: MallBulkSkuState, input: z.input<typeof bulkSkuPatchSchema>): MallBulkSkuPreview {
  const patch = bulkSkuPatchSchema.parse(input);
  if (before.id !== patch.skuId || before.productId !== patch.productId) throw new Error("BULK_NOT_FOUND");
  if (before.revision !== patch.expectedRevision || before.productRevision !== patch.expectedProductRevision) throw new Error("REVISION_CONFLICT");
  const stockOnHand = before.stockOnHand + (patch.stockDelta ?? 0);
  const preorderLimit = patch.preorderLimit === undefined ? before.preorderLimit : patch.preorderLimit;
  if (!Number.isSafeInteger(stockOnHand) || stockOnHand > 2147483647 || stockOnHand < before.stockReserved || stockOnHand < 0 || (preorderLimit === null ? before.preorderReserved !== 0 || before.saleMode === "PREORDER" : preorderLimit < before.preorderReserved)) throw new Error("RESERVED_FLOOR");
  const after = { ...before, stockOnHand, preorderLimit, warehousePrice: patch.warehousePrice ?? before.warehousePrice, directPrice: patch.directPrice ?? before.directPrice, isActive: patch.isActive ?? before.isActive, revision: before.revision + 1 };
  if (before.stockReserved < 0 || before.preorderReserved < 0) throw new Error("RESERVED_FLOOR");
  return { skuId: before.id, productId: before.productId, before: { ...before }, after };
}
export function mallBulkLockIds(input: MallBulkInput): { productIds: number[]; skuIds: number[] } {
  const data = bulkUpdateSchema.parse(input);
  return { productIds: Array.from(new Set([...data.products.map(p => p.productId), ...data.skus.map(s => s.productId)])).sort((a, b) => a - b), skuIds: data.skus.map(s => s.skuId).sort((a, b) => a - b) };
}
