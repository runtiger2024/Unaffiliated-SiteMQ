import type { MallAdminProductDTO, MallAdminSkuDTO } from "@shared/mall";
import { bulkUpdateSchema, type MallBulkInput } from "@shared/mallV397Bulk";
import {
  costSaveSchema,
  type MallCostInputs,
  type MallSkuCostDTO,
} from "@shared/mallV397Costs";
import {
  promotionSaveSchema,
  type MallPromotionDTO,
} from "@shared/mallV397Pricing";
import { integer } from "../v394/helpers";

export function taipeiInput(utc: string | null): string {
  if (!utc) return "";
  const date = new Date(utc);
  if (!Number.isFinite(date.getTime())) throw new Error("日期無效");
  return new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 19);
}
export function taipeiUtc(local: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(local))
    throw new Error("請填寫台灣日期時間");
  const date = new Date(`${local.length === 16 ? local + ":00" : local}+08:00`);
  if (
    !Number.isFinite(date.getTime()) ||
    taipeiInput(date.toISOString()).slice(0, local.length) !== local
  )
    throw new Error("日期無效");
  return date.toISOString();
}
export interface SkuInlineDraft {
  warehousePrice: string;
  directPrice: string;
  stockDelta: string;
  preorderLimit: string;
  isActive: boolean;
}
export interface ProductInlineDraft {
  sortOrder: string;
  isActive: boolean;
}
export const skuInlineDraft = (sku: MallAdminSkuDTO): SkuInlineDraft => ({
  warehousePrice: sku.warehousePrice,
  directPrice: sku.directPrice,
  stockDelta: "0",
  preorderLimit: sku.preorderLimit === null ? "" : String(sku.preorderLimit),
  isActive: sku.isActive,
});
export const productInlineDraft = (
  p: MallAdminProductDTO
): ProductInlineDraft => ({
  sortOrder: String(p.sortOrder),
  isActive: p.isActive,
});
export function skuBulkPatch(
  p: MallAdminProductDTO,
  sku: MallAdminSkuDTO,
  draft: SkuInlineDraft
): MallBulkInput["skus"][number] {
  return {
    skuId: sku.id,
    productId: p.id,
    expectedRevision: sku.revision,
    expectedProductRevision: p.revision,
    warehousePrice: draft.warehousePrice.trim(),
    directPrice: draft.directPrice.trim(),
    stockDelta: integer(draft.stockDelta, "庫存差額")!,
    preorderLimit: integer(draft.preorderLimit, "預購上限", true),
    isActive: draft.isActive,
  };
}
export function productBulkPatch(
  p: MallAdminProductDTO,
  draft: ProductInlineDraft
): MallBulkInput["products"][number] {
  return {
    productId: p.id,
    expectedRevision: p.revision,
    sortOrder: integer(draft.sortOrder, "排序")!,
    isActive: draft.isActive,
  };
}
export function buildBulk(input: MallBulkInput): MallBulkInput {
  return bulkUpdateSchema.parse(input);
}
export interface CostDraft {
  productCostCny: string;
  chinaFreightCny: string;
  reinforcementCny: string;
  taiwanFreightTwd: string;
  exchangeRate: string;
  rateSource: string;
  rateAsOf: string;
  reason: string;
}
export const costDraft = (cost: MallSkuCostDTO): CostDraft => ({
  productCostCny: cost.productCostCny ?? "",
  chinaFreightCny: cost.chinaFreightCny ?? "",
  reinforcementCny: cost.reinforcementCny ?? "",
  taiwanFreightTwd: cost.taiwanFreightTwd ?? "",
  exchangeRate: cost.exchangeRate ?? "",
  rateSource: cost.rateSource ?? "",
  rateAsOf: taipeiInput(cost.rateAsOf),
  reason: "",
});
export function buildCost(
  sku: MallAdminSkuDTO,
  original: MallSkuCostDTO,
  draft: CostDraft
): MallCostInputs["saveCost"] {
  const nullable = (v: string) => v.trim() || null;
  return costSaveSchema.parse({
    skuId: sku.id,
    expectedSkuRevision: sku.revision,
    expectedRevision: original.revision,
    productCostCny: nullable(draft.productCostCny),
    chinaFreightCny: nullable(draft.chinaFreightCny),
    reinforcementCny: nullable(draft.reinforcementCny),
    taiwanFreightTwd: nullable(draft.taiwanFreightTwd),
    exchangeRate: nullable(draft.exchangeRate),
    rateSource: nullable(draft.rateSource),
    rateAsOf: draft.rateAsOf ? taipeiUtc(draft.rateAsOf) : null,
    reason: draft.reason,
  });
}
export interface PromotionDraft {
  deliveryMode: "WAREHOUSE" | "DIRECT_TW";
  type: MallPromotionDTO["type"];
  value: string;
  startsAt: string;
  endsAt: string;
  isEnabled: boolean;
  reason: string;
}
export const promotionDraft = (p?: MallPromotionDTO): PromotionDraft => ({
  deliveryMode: p?.deliveryMode ?? "WAREHOUSE",
  type: p?.type ?? "DIRECT_PRICE",
  value: p?.value ?? "",
  startsAt: p ? taipeiInput(p.startsAt) : "",
  endsAt: p ? taipeiInput(p.endsAt) : "",
  isEnabled: p?.isEnabled ?? true,
  reason: "",
});
export function buildPromotion(
  sku: MallAdminSkuDTO,
  draft: PromotionDraft,
  original?: MallPromotionDTO
) {
  return promotionSaveSchema.parse({
    ...(original
      ? { id: original.id, expectedRevision: original.revision }
      : {}),
    skuId: sku.id,
    expectedSkuRevision: sku.revision,
    ...draft,
    startsAt: taipeiUtc(draft.startsAt),
    endsAt: taipeiUtc(draft.endsAt),
  });
}
