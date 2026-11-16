import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import type {
  MallProduct,
  MallSku,
  MallSkuCost,
  Warehouse,
  InsertMallSkuCost,
} from "../../drizzle/schema";
import {
  bulkUpdateSchema,
  type MallBulkInput,
  type MallBulkPreviewDTO,
  type MallBulkResult,
} from "../../shared/mallV397Bulk";
import {
  assertMallCostsPermission,
  estimateMallCost,
  mallCostInputs,
  type MallCostInputs,
  type MallSkuCostDTO,
} from "../../shared/mallV397Costs";
import {
  mallBulkProductDTO,
  mallBulkReceiptSchema,
  planMallProductBulk,
  type MallBulkLockedRows,
  type MallBulkReceipt,
} from "./mallProductAdminRules";
import { mallProductAdminRuntime } from "./mallProductAdminStore";

export interface MallProductAdminActor {
  id: number;
  isActive: boolean;
  role: string;
  permissions: string[];
}
export interface MallProductAdminAudit {
  actor: number;
  action: "MALL_SKU_COST_SAVE" | "MALL_PRODUCT_BULK";
  targetId: string;
  details: string;
}
export interface MallProductAdminStore {
  lockBulkRequest(actor: number, key: string): Promise<void>;
  bulkReceipt(actor: number, key: string): Promise<string | null>;
  lockBulkRows(productIds: number[]): Promise<MallBulkLockedRows>;
  assertPromotionPrices(skus: readonly MallSku[]): Promise<void>;
  lockCostSku(skuId: number): Promise<MallSku | null>;
  readCost(skuId: number, lock: boolean): Promise<MallSkuCost | null>;
  saveCost(
    row: InsertMallSkuCost,
    expectedRevision: number
  ): Promise<MallSkuCost | null>;
  updateProduct(
    before: MallProduct,
    after: MallProduct
  ): Promise<MallProduct | null>;
  updateSku(before: MallSku, after: MallSku): Promise<MallSku | null>;
  audit(input: MallProductAdminAudit): Promise<void>;
}
export interface MallProductAdminRuntime {
  actor(id: number): Promise<MallProductAdminActor | null>;
  transaction<T>(run: (store: MallProductAdminStore) => Promise<T>): Promise<T>;
  now(): Date;
}
function reject(
  message: string,
  code: "FORBIDDEN" | "CONFLICT" | "NOT_FOUND" | "BAD_REQUEST" = "BAD_REQUEST"
): never {
  throw new TRPCError({ code, message });
}
function costDTO(skuId: number, row: MallSkuCost | null): MallSkuCostDTO {
  const amounts = {
    productCostCny: row?.productCostCny ?? null,
    chinaFreightCny: row?.chinaFreightCny ?? null,
    reinforcementCny: row?.reinforcementCny ?? null,
    taiwanFreightTwd: row?.taiwanFreightTwd ?? null,
    exchangeRate: row?.exchangeRate ?? null,
  };
  return {
    skuId,
    ...amounts,
    revision: row?.revision ?? 0,
    rateSource: row?.rateSource ?? null,
    rateAsOf: row?.rateAsOf?.toISOString() ?? null,
    updatedAt: row?.updatedAt.toISOString() ?? null,
    estimate: estimateMallCost(amounts),
  };
}
function canonicalBulkHash(input: MallBulkInput): string {
  const data = bulkUpdateSchema.parse(input);
  return createHash("sha256")
    .update(
      JSON.stringify({
        reason: data.reason,
        products: [...data.products].sort((a, b) => a.productId - b.productId),
        skus: [...data.skus].sort((a, b) => a.skuId - b.skuId),
      })
    )
    .digest("hex");
}
class BulkAtomicConflict extends Error {
  constructor(readonly result: Extract<MallBulkResult, { success: false }>) {
    super("BULK_ATOMIC_CONFLICT");
  }
}

/** Same implementation is used by production wrappers and typed isolated tests. No provider/notification IO. */
export function createMallProductAdminService(
  runtime: MallProductAdminRuntime
) {
  async function authorize(id: number, costs: boolean) {
    if (!Number.isSafeInteger(id) || id <= 0) reject("請先登入", "FORBIDDEN");
    const actor = await runtime.actor(id);
    if (!actor || actor.id !== id || !actor.isActive)
      reject("請先登入有效帳號", "FORBIDDEN");
    if (costs) {
      try {
        assertMallCostsPermission(actor.permissions);
      } catch {
        reject("缺少獨立成本權限", "FORBIDDEN");
      }
    } else if (
      actor.role !== "admin" &&
      !actor.permissions.includes("super_admin") &&
      !actor.permissions.includes("mall_products")
    )
      reject("缺少商品管理權限", "FORBIDDEN");
    return actor;
  }
  async function cost(
    actorId: number,
    input: MallCostInputs["cost"]
  ): Promise<MallSkuCostDTO> {
    await authorize(actorId, true);
    const data = mallCostInputs.cost.parse(input);
    return runtime.transaction(async store => {
      if (!(await store.lockCostSku(data.skuId)))
        reject("找不到商品規格", "NOT_FOUND");
      return costDTO(data.skuId, await store.readCost(data.skuId, false));
    });
  }
  async function saveCost(
    actorId: number,
    input: MallCostInputs["saveCost"]
  ): Promise<MallSkuCostDTO> {
    await authorize(actorId, true);
    const data = mallCostInputs.saveCost.parse(input);
    return runtime.transaction(async store => {
      const sku = await store.lockCostSku(data.skuId);
      if (!sku) reject("找不到商品規格", "NOT_FOUND");
      if (sku.revision !== data.expectedSkuRevision)
        reject("規格版本已更新，請重新讀取", "CONFLICT");
      const before = await store.readCost(sku.id, true);
      if (
        (before?.revision ?? 0) !== data.expectedRevision ||
        data.expectedRevision >= 2147483647
      )
        reject("成本版本已更新，請重新讀取", "CONFLICT");
      const time = runtime.now();
      const row: InsertMallSkuCost = {
        skuId: sku.id,
        productCostCny: data.productCostCny,
        chinaFreightCny: data.chinaFreightCny,
        reinforcementCny: data.reinforcementCny,
        taiwanFreightTwd: data.taiwanFreightTwd,
        exchangeRate: data.exchangeRate,
        rateSource: data.rateSource,
        rateAsOf: data.rateAsOf === null ? null : new Date(data.rateAsOf),
        revision: data.expectedRevision + 1,
        createdBy: before?.createdBy ?? actorId,
        updatedBy: actorId,
        reason: data.reason,
        createdAt: before?.createdAt ?? time,
        updatedAt: time,
      };
      const saved = await store.saveCost(row, data.expectedRevision);
      if (!saved) reject("成本版本已更新，請重新讀取", "CONFLICT");
      // General audit permission must not expose private amounts, source, or free-text cost reason.
      await store.audit({
        actor: actorId,
        action: "MALL_SKU_COST_SAVE",
        targetId: String(sku.id),
        details: JSON.stringify({
          skuId: sku.id,
          fromRevision: data.expectedRevision,
          toRevision: saved.revision,
        }),
      });
      return costDTO(sku.id, saved);
    });
  }
  async function previewBulk(
    actorId: number,
    input: MallBulkInput
  ): Promise<MallBulkPreviewDTO> {
    await authorize(actorId, false);
    const data = bulkUpdateSchema.parse(input);
    const productIds = Array.from(
      new Set([
        ...data.products.map(p => p.productId),
        ...data.skus.map(s => s.productId),
      ])
    ).sort((a, b) => a - b);
    return runtime.transaction(async store => {
      const plan = planMallProductBulk(data, await store.lockBulkRows(productIds));
      if (plan.preview.canApply) await store.assertPromotionPrices(plan.skus);
      return plan.preview;
    });
  }
  async function bulkUpdate(
    actorId: number,
    input: MallBulkInput
  ): Promise<MallBulkResult> {
    await authorize(actorId, false);
    const data = bulkUpdateSchema.parse(input),
      hash = canonicalBulkHash(data);
    const productIds = Array.from(
      new Set([
        ...data.products.map(p => p.productId),
        ...data.skus.map(s => s.productId),
      ])
    ).sort((a, b) => a - b);
    try {
      return await runtime.transaction(async store => {
        await store.lockBulkRequest(actorId, data.requestKey);
        const receiptText = await store.bulkReceipt(actorId, data.requestKey);
        if (receiptText !== null) {
          let payload: unknown;
          try {
            payload = JSON.parse(receiptText);
          } catch {
            reject("批次記錄無法驗證，請聯絡管理員", "CONFLICT");
          }
          const receipt = mallBulkReceiptSchema.safeParse(payload);
          if (
            !receipt.success ||
            receipt.data.requestHash !== hash ||
            receipt.data.result.requestKey !== data.requestKey
          )
            reject("相同批次識別已用於不同內容或記錄無法驗證", "CONFLICT");
          return receipt.data.result;
        }
        const rows = await store.lockBulkRows(productIds);
        const plan = planMallProductBulk(data, rows);
        if (!plan.preview.canApply)
          return {
            success: false,
            atomic: true,
            requestKey: data.requestKey,
            errors: plan.preview.errors,
          };
        // All SKU locks already held. Revalidate current AND future promotions
        // against every proposed original price before the first product/SKU CAS.
        await store.assertPromotionPrices(plan.skus);
        const updatedProducts: MallProduct[] = [],
          updatedSkus: MallSku[] = rows.skus.map(s => ({ ...s }));
        const time = runtime.now();
        // Validate ALL proposals before the first CAS. Any CAS/audit failure throws through transaction rollback.
        for (const after of plan.products.sort((a, b) => a.id - b.id)) {
          const before = rows.products.find(p => p.id === after.id)!;
          const saved = await store.updateProduct(before, {
            ...after,
            updatedAt: time,
          });
          if (!saved)
            throw new BulkAtomicConflict({
              success: false,
              atomic: true,
              requestKey: data.requestKey,
              errors: [
                {
                  entity: "PRODUCT",
                  id: before.id,
                  field: "revision",
                  code: "REVISION_CONFLICT",
                  message: "商品版本衝突，全批未寫入",
                },
              ],
            });
          updatedProducts.push(saved);
        }
        for (const after of plan.skus.sort((a, b) => a.id - b.id)) {
          const before = rows.skus.find(s => s.id === after.id)!;
          const saved = await store.updateSku(before, {
            ...after,
            updatedAt: time,
          });
          if (!saved)
            throw new BulkAtomicConflict({
              success: false,
              atomic: true,
              requestKey: data.requestKey,
              errors: [
                {
                  entity: "SKU",
                  id: before.id,
                  field: "revision",
                  code: "REVISION_CONFLICT",
                  message: "規格版本衝突，全批未寫入",
                },
              ],
            });
          updatedSkus[updatedSkus.findIndex(s => s.id === saved.id)] = saved;
        }
        const result: Extract<MallBulkResult, { success: true }> = {
          success: true,
          atomic: true,
          requestKey: data.requestKey,
          products: updatedProducts.map(p =>
            mallBulkProductDTO(
              p,
              updatedSkus,
              rows.warehouses.find(w => w.id === p.warehouseId)!
            )
          ),
        };
        const receipt: MallBulkReceipt = {
          version: 1,
          requestHash: hash,
          result,
          diff: plan.preview,
        };
        await store.audit({
          actor: actorId,
          action: "MALL_PRODUCT_BULK",
          targetId: `bulk:${actorId}:${data.requestKey}`,
          details: JSON.stringify(receipt),
        });
        return result;
      });
    } catch (e) {
      if (e instanceof BulkAtomicConflict) return e.result;
      throw e;
    }
  }
  return { cost, saveCost, previewBulk, bulkUpdate };
}
const service = createMallProductAdminService(mallProductAdminRuntime);
export const cost = service.cost;
export const saveCost = service.saveCost;
export const previewBulk = service.previewBulk;
export const bulkUpdate = service.bulkUpdate;
