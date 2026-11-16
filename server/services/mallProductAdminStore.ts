import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  activityLogs,
  mallProducts,
  mallSkus,
  mallSkuCosts,
} from "../../drizzle/schema";
import { warehouses } from "../../drizzle/schema";
import { getUserById, getUserPermissions } from "../db";
import { withTransaction, type Tx } from "./mallCore";
import { readPromotions, assertSkuPromotionPrices } from "./mallPricing";
import type {
  MallProductAdminRuntime,
  MallProductAdminStore,
} from "./mallProductAdmin";

/** Warehouse -> sorted products -> ALL sorted variants matches checkout/saveProduct.
 * Cost holds SKU -> cost only and never subsequently asks for warehouse/product locks.
 * No global product lock is needed while all writers retain this parent lock order.
 */
export function mallProductAdminStore(tx: Tx): MallProductAdminStore {
  return {
    async lockBulkRequest(actor, key) {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`mall-product-bulk:${actor}:${key}`}, 0))`
      );
    },
    async bulkReceipt(actor, key) {
      const rows = await tx
        .select({ details: activityLogs.details })
        .from(activityLogs)
        .where(
          and(
            eq(activityLogs.action, "MALL_PRODUCT_BULK"),
            eq(activityLogs.userId, actor),
            eq(activityLogs.targetId, `bulk:${actor}:${key}`)
          )
        )
        .limit(2);
      if (rows.length > 1 || (rows.length === 1 && rows[0].details === null))
        throw new Error("BULK_RECEIPT_INVALID");
      return rows[0]?.details ?? null;
    },
    async lockBulkRows(ids) {
      const productIds = Array.from(new Set(ids)).sort((a, b) => a - b);
      const discovered = await tx
        .select()
        .from(mallProducts)
        .where(inArray(mallProducts.id, productIds));
      const warehouseIds = Array.from(
        new Set(discovered.map(p => p.warehouseId))
      ).sort((a, b) => a - b);
      const lockedWarehouses = warehouseIds.length
        ? await tx
            .select()
            .from(warehouses)
            .where(inArray(warehouses.id, warehouseIds))
            .orderBy(asc(warehouses.id))
            .for("update")
        : [];
      const products = await tx
        .select()
        .from(mallProducts)
        .where(inArray(mallProducts.id, productIds))
        .orderBy(asc(mallProducts.id))
        .for("update");
      // A warehouse change after discovery is rejected, never lock its new warehouse late.
      const warehouseDriftProductIds = products
        .filter(
          p =>
            discovered.find(v => v.id === p.id)?.warehouseId !== p.warehouseId
        )
        .map(p => p.id);
      const skus = await tx
        .select()
        .from(mallSkus)
        .where(inArray(mallSkus.productId, productIds))
        .orderBy(asc(mallSkus.id))
        .for("update");
      return {
        products,
        skus,
        warehouses: lockedWarehouses,
        warehouseDriftProductIds,
      };
    },
    async assertPromotionPrices(skus) {
      const rows = await readPromotions(tx, skus.map(s => s.id), tx);
      for (const sku of skus) assertSkuPromotionPrices(sku, rows);
    },
    async lockCostSku(id) {
      const [row] = await tx
        .select()
        .from(mallSkus)
        .where(eq(mallSkus.id, id))
        .for("update");
      return row ?? null;
    },
    async readCost(id, lock) {
      const query = tx
        .select()
        .from(mallSkuCosts)
        .where(eq(mallSkuCosts.skuId, id));
      const [row] = await (lock ? query.for("update") : query);
      return row ?? null;
    },
    async saveCost(row, expected) {
      if (expected === 0) {
        const [saved] = await tx
          .insert(mallSkuCosts)
          .values(row)
          .onConflictDoNothing({ target: mallSkuCosts.skuId })
          .returning();
        return saved ?? null;
      }
      // Original creator/time are immutable through update, and CAS cannot overwrite another revision.
      const [saved] = await tx
        .update(mallSkuCosts)
        .set({
          productCostCny: row.productCostCny,
          chinaFreightCny: row.chinaFreightCny,
          reinforcementCny: row.reinforcementCny,
          taiwanFreightTwd: row.taiwanFreightTwd,
          exchangeRate: row.exchangeRate,
          rateSource: row.rateSource,
          rateAsOf: row.rateAsOf,
          revision: row.revision,
          updatedBy: row.updatedBy,
          reason: row.reason,
          updatedAt: row.updatedAt,
        })
        .where(
          and(
            eq(mallSkuCosts.skuId, row.skuId),
            eq(mallSkuCosts.revision, expected)
          )
        )
        .returning();
      return saved ?? null;
    },
    async updateProduct(before, after) {
      const [saved] = await tx
        .update(mallProducts)
        .set({
          sortOrder: after.sortOrder,
          isActive: after.isActive,
          revision: after.revision,
          updatedAt: after.updatedAt,
        })
        .where(
          and(
            eq(mallProducts.id, before.id),
            eq(mallProducts.revision, before.revision),
            eq(mallProducts.warehouseId, before.warehouseId)
          )
        )
        .returning();
      return saved ?? null;
    },
    async updateSku(before, after) {
      const [saved] = await tx
        .update(mallSkus)
        .set({
          warehousePrice: after.warehousePrice,
          directPrice: after.directPrice,
          stockOnHand: after.stockOnHand,
          preorderLimit: after.preorderLimit,
          isActive: after.isActive,
          revision: after.revision,
          updatedAt: after.updatedAt,
        })
        .where(
          and(
            eq(mallSkus.id, before.id),
            eq(mallSkus.productId, before.productId),
            eq(mallSkus.revision, before.revision)
          )
        )
        .returning();
      return saved ?? null;
    },
    async audit(input) {
      await tx
        .insert(activityLogs)
        .values({
          action: input.action,
          userId: input.actor,
          targetId: input.targetId,
          details: input.details,
          userEmail: "",
        });
    },
  };
}
export const mallProductAdminRuntime: MallProductAdminRuntime = {
  async actor(id) {
    const user = await getUserById(id);
    if (!user) return null;
    return {
      id: user.id,
      isActive: user.isActive,
      role: user.role,
      permissions: await getUserPermissions(id),
    };
  },
  async transaction(run) {
    return withTransaction((tx: Tx) => run(mallProductAdminStore(tx)));
  },
  now: () => new Date(),
};
