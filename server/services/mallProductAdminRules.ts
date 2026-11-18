import { z } from "zod";
import type { MallProduct, MallSku, Warehouse } from "../../drizzle/schema";
import {
  availableSkuQuantity,
  positiveTwdSchema,
  skuSaveSchema,
  skuCombinationKey,
  type MallAdminProductDTO,
} from "../../shared/mall";
import { publicWarehouse } from "../../shared/warehouse";
import {
  bulkUpdateSchema,
  previewBulkSku,
  type MallBulkInput,
  type MallBulkPreviewDTO,
  type MallBulkFieldError,
  type MallBulkSkuState,
} from "../../shared/mallV397Bulk";

export interface MallBulkLockedRows {
  products: MallProduct[];
  skus: MallSku[];
  warehouses: Warehouse[];
  warehouseDriftProductIds: number[];
}
export interface MallBulkPlan {
  preview: MallBulkPreviewDTO;
  products: MallProduct[];
  skus: MallSku[];
  affectedProductIds: number[];
}
const intMax = 2147483647;
const error = (
  entity: "SKU" | "PRODUCT",
  id: number,
  field: string | null,
  code: MallBulkFieldError["code"],
  message: string
): MallBulkFieldError => ({ entity, id, field, code, message });

/** Only explicit allowlisted sale/inventory/active/sort fields can reach a write. */
export function planMallProductBulk(
  input: MallBulkInput,
  rows: MallBulkLockedRows
): MallBulkPlan {
  const data = bulkUpdateSchema.parse(input);
  const errors: MallBulkFieldError[] = [];
  const productMap = new Map(rows.products.map(p => [p.id, p]));
  const skuMap = new Map(rows.skus.map(s => [s.id, s]));
  const expectedProducts = new Map(
    data.products.map(p => [p.productId, p.expectedRevision])
  );
  for (const s of data.skus)
    expectedProducts.set(s.productId, s.expectedProductRevision);
  for (const [id, expected] of Array.from(expectedProducts)) {
    const p = productMap.get(id);
    if (!p) {
      errors.push(error("PRODUCT", id, null, "NOT_FOUND", "找不到商品"));
      continue;
    }
    if (p.revision !== expected || p.revision >= intMax)
      errors.push(
        error(
          "PRODUCT",
          id,
          "revision",
          "REVISION_CONFLICT",
          "商品版本已更新或無法再增加"
        )
      );
    if (
      rows.warehouseDriftProductIds.includes(id) ||
      !rows.warehouses.some(w => w.id === p.warehouseId && w.isActive)
    )
      errors.push(
        error(
          "PRODUCT",
          id,
          "warehouseId",
          "WAREHOUSE_UNAVAILABLE",
          "商品倉庫已更新或目前無法使用"
        )
      );
  }
  const skuPreviews: MallBulkPreviewDTO["skus"] = [];
  for (const patch of data.skus) {
    const s = skuMap.get(patch.skuId),
      p = productMap.get(patch.productId);
    if (!s || !p || s.productId !== p.id) {
      errors.push(
        error("SKU", patch.skuId, null, "NOT_FOUND", "規格不存在或不屬於此商品")
      );
      continue;
    }
    if (s.revision >= intMax) {
      errors.push(
        error(
          "SKU",
          s.id,
          "revision",
          "REVISION_CONFLICT",
          "規格版本無法再增加"
        )
      );
      continue;
    }
    const before: MallBulkSkuState = {
      id: s.id,
      productId: s.productId,
      revision: s.revision,
      productRevision: p.revision,
      warehousePrice: s.warehousePrice,
      directPrice: s.directPrice,
      saleMode: s.saleMode,
      isActive: s.isActive,
      stockOnHand: s.stockOnHand,
      stockReserved: s.stockReserved,
      preorderLimit: s.preorderLimit,
      preorderReserved: s.preorderReserved,
    };
    try {
      const proposal = previewBulkSku(before, patch);
      proposal.after.productRevision = p.revision + 1;
      skuPreviews.push(proposal);
    } catch (e) {
      const code =
        e instanceof Error && e.message === "REVISION_CONFLICT"
          ? "REVISION_CONFLICT"
          : "RESERVED_FLOOR";
      errors.push(
        error(
          "SKU",
          s.id,
          code === "REVISION_CONFLICT" ? "revision" : "inventory",
          code,
          code === "REVISION_CONFLICT"
            ? "規格或商品版本已更新"
            : "庫存／預購上限不得低於預留數量"
        )
      );
    }
  }
  const proposedSkus = rows.skus.map(s => {
    const preview = skuPreviews.find(v => v.skuId === s.id);
    if (!preview) return { ...s };
    return {
      ...s,
      warehousePrice: preview.after.warehousePrice,
      directPrice: preview.after.directPrice,
      stockOnHand: preview.after.stockOnHand,
      preorderLimit: preview.after.preorderLimit,
      isActive: preview.after.isActive,
      revision: preview.after.revision,
    };
  });
  const affectedProductIds = Array.from(expectedProducts.keys()).sort(
    (a, b) => a - b
  );
  // Bump parent once even for a SKU-only edit: existing editor and bulk both revalidate dual versions.
  const proposedProducts = rows.products.map(p => {
    const patch = data.products.find(v => v.productId === p.id);
    return {
      ...p,
      sortOrder: patch?.sortOrder ?? p.sortOrder,
      isActive: patch?.isActive ?? p.isActive,
      revision: p.revision + 1,
    };
  });
  for (const p of proposedProducts) {
    const variants = proposedSkus.filter(s => s.productId === p.id);
    if (p.isActive && (!p.imageUrls.length || !variants.some(s => s.isActive)))
      errors.push(
        error(
          "PRODUCT",
          p.id,
          "isActive",
          "INVALID_INPUT",
          "上架須有商品圖片及可售規格"
        )
      );
    if (
      new Set(variants.map(s => s.skuCode)).size !== variants.length ||
      new Set(variants.map(s => skuCombinationKey(s))).size !== variants.length
    )
      errors.push(
        error(
          "PRODUCT",
          p.id,
          "skus",
          "INVALID_INPUT",
          "商品規格或編號不可重複"
        )
      );
    for (const s of variants) {
      const valid = skuSaveSchema.safeParse({
        id: s.id,
        expectedRevision: s.revision,
        skuCode: s.skuCode,
        color: s.color,
        size: s.size,
        style: s.style,
        imageUrl: s.imageUrl,
        swatchHex: s.swatchHex,
        appearanceSummary: s.appearanceSummary,
        warehousePrice: s.warehousePrice,
        directPrice: s.directPrice,
        saleMode: s.saleMode,
        stockOnHand: s.stockOnHand,
        preorderLimit: s.preorderLimit,
        leadTimeDays: s.leadTimeDays,
        batchKey: s.batchKey,
        isActive: s.isActive,
      });
      if (!valid.success || s.combinationKey !== skuCombinationKey(s))
        errors.push(
          error(
            "SKU",
            s.id,
            "skus",
            "INVALID_INPUT",
            "規格、交期、雙配送售價或庫存格式無效"
          )
        );
      try {
        availableSkuQuantity(s);
        if (
          s.preorderLimit === null
            ? s.preorderReserved !== 0
            : s.preorderLimit < s.preorderReserved
        )
          throw new Error("RESERVED_FLOOR");
      } catch {
        errors.push(
          error(
            "SKU",
            s.id,
            "inventory",
            "RESERVED_FLOOR",
            "規格庫存或預購預留資料無效"
          )
        );
      }
    }
  }
  const productPreviews = rows.products.map(p => {
    const after = proposedProducts.find(v => v.id === p.id)!;
    return {
      productId: p.id,
      before: {
        sortOrder: p.sortOrder,
        isActive: p.isActive,
        revision: p.revision,
      },
      after: {
        sortOrder: after.sortOrder,
        isActive: after.isActive,
        revision: after.revision,
      },
    };
  });
  return {
    preview: {
      atomic: true,
      skus: skuPreviews,
      products: productPreviews,
      errors,
      canApply: errors.length === 0,
    },
    products: proposedProducts,
    skus: proposedSkus.filter(s => data.skus.some(v => v.skuId === s.id)),
    affectedProductIds,
  };
}

/** Deliberate allowlist: private cost rows are never read or spread into a product. */
export function mallBulkProductDTO(
  product: MallProduct,
  variants: MallSku[],
  warehouse: Warehouse
): MallAdminProductDTO {
  return {
    id: product.id,
    name: product.name,
    description: product.description,
    imageUrls: [...product.imageUrls],
    youtubeUrl: product.youtubeUrl,
    warehouseId: product.warehouseId,
    warehouse: publicWarehouse(warehouse),
    isActive: product.isActive,
    sortOrder: product.sortOrder,
    revision: product.revision,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
    skus: variants
      .filter(s => s.productId === product.id)
      .sort((a, b) => a.id - b.id)
      .map(s => ({
        id: s.id,
        productId: s.productId,
        skuCode: s.skuCode,
        color: s.color,
        size: s.size,
        style: s.style,
        imageUrl: s.imageUrl,
        swatchHex: s.swatchHex ?? null,
        appearanceSummary: s.appearanceSummary ?? null,
        warehousePrice: s.warehousePrice,
        directPrice: s.directPrice,
        saleMode: s.saleMode,
        availableQuantity: availableSkuQuantity(s),
        leadTimeDays: s.leadTimeDays,
        batchKey: s.batchKey,
        isActive: s.isActive,
        stockOnHand: s.stockOnHand,
        stockReserved: s.stockReserved,
        preorderLimit: s.preorderLimit,
        preorderReserved: s.preorderReserved,
        revision: s.revision,
      })),
  };
}
const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const warehouseDTO = z
  .object({
    id,
    code: z.string(),
    name: z.string(),
    recipient: z.string(),
    phone: z.string(),
    postalCode: z.string(),
    address: z.string(),
    isDefault: z.boolean(),
  })
  .strict();
const adminSkuDTO = z
  .object({
    id,
    productId: id,
    skuCode: z.string(),
    color: z.string(),
    size: z.string(),
    style: z.string(),
    imageUrl: z.string().nullable(),
    swatchHex: z.string().regex(/^#[0-9A-F]{6}$/).nullable().optional(),
    appearanceSummary: z.string().trim().min(1).max(500).nullable().optional(),
    warehousePrice: positiveTwdSchema,
    directPrice: positiveTwdSchema,
    saleMode: z.enum(["IN_STOCK", "PREORDER"]),
    availableQuantity: count,
    leadTimeDays: id.nullable(),
    batchKey: z.string(),
    isActive: z.boolean(),
    stockOnHand: count,
    stockReserved: count,
    preorderLimit: count.nullable(),
    preorderReserved: count,
    revision: id,
  })
  .strict();
const adminProductDTO = z
  .object({
    id,
    name: z.string(),
    description: z.string(),
    imageUrls: z.array(z.string()),
    youtubeUrl: z.string().nullable().optional(),
    warehouseId: id,
    warehouse: warehouseDTO,
    isActive: z.boolean(),
    sortOrder: z.number().int(),
    revision: id,
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
    skus: z.array(adminSkuDTO),
  })
  .strict();
export const mallBulkReceiptSchema = z
  .object({
    version: z.literal(1),
    requestHash: z.string().regex(/^[a-f0-9]{64}$/),
    result: z
      .object({
        success: z.literal(true),
        atomic: z.literal(true),
        requestKey: z.string(),
        products: z.array(adminProductDTO),
      })
      .strict(),
    diff: z.unknown(),
  })
  .strict();
export type MallBulkReceipt = z.infer<typeof mallBulkReceiptSchema>;
