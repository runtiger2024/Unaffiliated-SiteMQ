import { createHash } from "node:crypto";
import { z } from "zod";
import { and, asc, eq, inArray } from "drizzle-orm";
import {
  users, adminRoleAssignments, adminRoles, mallOrderEvents, mallOrderItems,
  mallFulfillmentGroups, mallSkus, packages, warehouses,
  type MallOrderItem, type MallOrder, type MallFulfillmentGroup, type Package,
} from "../../drizzle/schema";
import {
  itemProgressInputSchema, mallItemProgressSchema, assertMallItemProgressTransition, aggregateMallItemProgress,
  type MallItemProgressDTO, type MallItemProgressResultDTO, type MallItemProgressStatus,
} from "../../shared/mallV397Lifecycle";
import type { MallAdminInputs } from "../../shared/mall";
import { groupLock, withTransaction, bumpOrder, event, fail, guard, now, iso, type Tx, type Reader } from "./mallCore";
import { assertMallFulfillmentPayment, dispatchMallItemsLocked } from "./mallFulfillment";
import { assertLockedPackageSource, type PackageSourceContext } from "./packageSourceSafety";

export type MallItemProgressProjection = Pick<MallOrderItem,
  "progressStatus" | "revision" | "orderedAt" | "makingAt" | "chinaInTransitAt" |
  "warehouseArrivedAt" | "directTwInTransitAt" | "deliveredTwAt" | "warehouseScannedAt">;
/** Pure projection: never infer a historical status/date from fulfilledAt or updatedAt. */
export function mallItemProgressDTO(item: MallItemProgressProjection): MallItemProgressDTO {
  return {
    status: item.progressStatus ?? null, revision: item.revision ?? null,
    orderedAt: iso(item.orderedAt), makingAt: iso(item.makingAt),
    chinaInTransitAt: iso(item.chinaInTransitAt), warehouseArrivedAt: iso(item.warehouseArrivedAt),
    directTwInTransitAt: iso(item.directTwInTransitAt), deliveredTwAt: iso(item.deliveredTwAt),
    warehouseScannedAt: iso(item.warehouseScannedAt),
  };
}
export function mallGroupProgressDTO(rows: readonly MallItemProgressProjection[]) {
  return aggregateMallItemProgress(rows.map(mallItemProgressDTO));
}
/** Explicit persisted grants only. role=admin and caller-supplied warehouse IDs are not authority.
 * Non-super-admin actors require warehouse_scope:<id> in effective direct/active-role grants.
 */
export async function assertMallProgressActor(tx: Reader, actor: number, warehouseId: number, required: readonly string[]): Promise<void> {
  if (!Number.isSafeInteger(actor) || actor < 1) fail("履約職務權限不足", "FORBIDDEN");
  const [user] = await tx.select().from(users).where(eq(users.id, actor));
  if (!user?.isActive) fail("履約職務權限不足", "FORBIDDEN");
  const assignments = await tx.select().from(adminRoleAssignments).where(eq(adminRoleAssignments.userId, actor)).orderBy(asc(adminRoleAssignments.id));
  const roleIds = Array.from(new Set(assignments.map(a => a.roleId))).sort((a, b) => a - b);
  const roles = roleIds.length ? await tx.select().from(adminRoles).where(inArray(adminRoles.id, roleIds)).orderBy(asc(adminRoles.id)) : [];
  const permissions = new Set([...(user.permissions ?? []), ...roles.filter(r => r.isActive).flatMap(r => r.permissions)]);
  if (permissions.has("super_admin")) return;
  if (!required.every(p => permissions.has(p)) || !permissions.has(`warehouse_scope:${warehouseId}`)) fail("履約職務或倉庫範圍權限不足", "FORBIDDEN");
}
export const mallProgressGrants: Record<MallItemProgressStatus, readonly string[]> = {
  ORDERED: [], MAKING: ["mall_orders"],
  CHINA_IN_TRANSIT: ["mall_orders", "warehouse_scan"], WAREHOUSE_ARRIVED: ["mall_orders", "warehouse_scan"],
  DIRECT_TW_IN_TRANSIT: ["mall_orders", "shipments"], DELIVERED_TW: ["mall_orders", "shipments"],
};
function assertRevision(actual: number, expected: number) {
  if (!Number.isSafeInteger(actual) || actual < 1 || actual !== expected) fail("REVISION_CONFLICT", "CONFLICT");
}
function assertItemBinding(order: MallOrder, group: MallFulfillmentGroup, item: MallOrderItem) {
  if (item.orderId !== order.id || group.orderId !== order.id || item.groupId !== group.id ||
      item.deliveryMode !== group.deliveryMode || item.warehouseId !== group.warehouseId ||
      item.snapshot.warehouse.id !== group.warehouseId || group.warehouseSnapshot.id !== group.warehouseId ||
      item.saleMode !== group.saleMode || item.receivedBackAt || item.restockedAt || item.reservationReleasedAt)
    fail("品項來源或倉庫不一致", "CONFLICT");
  if (item.deliveryMode === "DIRECT_TW" && (item.packageId !== null || item.chinaInTransitAt || item.warehouseArrivedAt || item.warehouseScannedAt)) fail("直送品項不得有送倉來源", "CONFLICT");
}
function progressPatch(item: MallOrderItem, target: MallItemProgressStatus, at: Date): Partial<typeof mallOrderItems.$inferInsert> {
  const previous = target === "MAKING" ? item.orderedAt : target === "CHINA_IN_TRANSIT" || target === "DIRECT_TW_IN_TRANSIT" ? item.makingAt : target === "WAREHOUSE_ARRIVED" ? item.chinaInTransitAt : item.directTwInTransitAt;
  if (!previous || !Number.isFinite(previous.getTime()) || at < previous) fail("品項時間證據不完整", "CONFLICT");
  const field = target === "MAKING" ? "makingAt" : target === "CHINA_IN_TRANSIT" ? "chinaInTransitAt" : target === "WAREHOUSE_ARRIVED" ? "warehouseArrivedAt" : target === "DIRECT_TW_IN_TRANSIT" ? "directTwInTransitAt" : "deliveredTwAt";
  if (item[field]) fail("品項首次時間不可覆寫", "CONFLICT");
  return { progressStatus: target, [field]: at, revision: item.revision + 1, updatedAt: at };
}
function result(order: MallOrder, group: MallFulfillmentGroup, rows: MallOrderItem[], replayed: boolean): MallItemProgressResultDTO {
  return { orderId: order.id, groupId: group.id, orderRevision: order.revision, groupRevision: group.revision, items: rows.map(i => ({ itemId: i.id, progress: mallItemProgressDTO(i) })), replayed };
}
const positiveRevision = z.number().int().positive();
const recordedDate = z.string().datetime({ offset: true }).nullable();
export const recordedItemProgressResultSchema = z.object({
  orderId: positiveRevision, groupId: positiveRevision, orderRevision: positiveRevision, groupRevision: positiveRevision,
  items: z.array(z.object({ itemId: positiveRevision, progress: z.object({
    status: mallItemProgressSchema.nullable(), revision: positiveRevision.nullable(),
    orderedAt: recordedDate, makingAt: recordedDate, chinaInTransitAt: recordedDate,
    warehouseArrivedAt: recordedDate, directTwInTransitAt: recordedDate,
    deliveredTwAt: recordedDate, warehouseScannedAt: recordedDate,
  }).strict() }).strict()).min(1), replayed: z.literal(false),
}).strict();
/** Keep the original mutation's canonical bytes stable for historical event verification. */
export function mallItemProgressFingerprint(data: MallAdminInputs["updateItemProgress"]) {
  const selectedInputs = [...data.items].sort((a, b) => a.itemId - b.itemId);
  return {
    selectedInputs,
    hash: createHash("sha256").update(JSON.stringify({ ...data, items: selectedInputs })).digest("hex"),
    key: `item-progress:${createHash("sha256").update(data.requestKey).digest("hex")}`,
  };
}
/** One all-or-nothing adjacent transition, never a generic status writer or a nested transaction. */
export async function updateItemProgress(actor: number, input: MallAdminInputs["updateItemProgress"]): Promise<MallItemProgressResultDTO> {
  const data = itemProgressInputSchema.parse(input);
  const { selectedInputs, hash, key } = mallItemProgressFingerprint(data);
  return withTransaction(async (tx: Tx) => {
    const { order, group } = await groupLock(tx, data.groupId);
    if (order.id !== data.orderId) fail("配送批次不屬於此訂單", "FORBIDDEN");
    await assertMallProgressActor(tx, actor, group.warehouseId, mallProgressGrants[data.target]);
    const all = await tx.select().from(mallOrderItems).where(eq(mallOrderItems.groupId, group.id)).orderBy(asc(mallOrderItems.id)).for("update");
    const selected = selectedInputs.map(p => {
      const item = all.find(i => i.id === p.itemId);
      if (!item) fail("品項不屬於此配送批次", "FORBIDDEN");
      return item;
    });
    const [prior] = await tx.select().from(mallOrderEvents).where(and(eq(mallOrderEvents.orderId, order.id), eq(mallOrderEvents.dedupeKey, key)));
    if (prior) {
      if (prior.type !== "ITEM_PROGRESS" || prior.groupId !== group.id || prior.metadata?.requestHash !== hash) fail("IDEMPOTENCY_KEY_REUSED", "CONFLICT");
      const recorded = recordedItemProgressResultSchema.safeParse(prior.metadata?.result);
      if (!recorded.success || recorded.data.orderId !== order.id || recorded.data.groupId !== group.id || recorded.data.items.length !== selectedInputs.length || recorded.data.items.some((i, index) => i.itemId !== selectedInputs[index].itemId || i.progress.status !== data.target)) fail("IDEMPOTENCY_RESULT_INVALID", "CONFLICT");
      return { ...recorded.data, replayed: true };
    }
    assertRevision(order.revision, data.expectedOrderRevision);
    assertRevision(group.revision, data.expectedGroupRevision);
    if (order.status !== "OPEN" || !["PENDING", "READY", "PARTIALLY_FULFILLED", "FULFILLED"].includes(group.status)) fail("訂單目前不能登記貨態");
    const baseApproved = await assertMallFulfillmentPayment(tx, order, group, data.target === "MAKING");
    const at = now();
    const patches = selected.map((item, index) => {
      assertItemBinding(order, group, item);
      assertRevision(item.revision, selectedInputs[index].expectedRevision);
      guard(() => assertMallItemProgressTransition({ deliveryMode: item.deliveryMode, from: item.progressStatus, to: data.target, baseApproved, fulfillmentEligible: data.target !== "MAKING", evidencePresent: Boolean(data.evidence?.reference) }));
      return progressPatch(item, data.target, at);
    });
    const skuIds = Array.from(new Set(selected.map(i => i.skuId))).sort((a, b) => a - b);
    const stocks = await tx.select().from(mallSkus).where(inArray(mallSkus.id, skuIds)).orderBy(asc(mallSkus.id)).for("update");
    if (stocks.length !== skuIds.length || selected.some(i => !stocks.some(s => s.id === i.skuId && s.productId === i.productId))) fail("SKU品項來源不一致", "CONFLICT");
    const [warehouse] = await tx.select().from(warehouses).where(eq(warehouses.id, group.warehouseId)).for("update");
    if (!warehouse?.isActive) fail("此商品倉庫已停用，請聯絡客服");
    const dispatch = data.target === "CHINA_IN_TRANSIT" || data.target === "DIRECT_TW_IN_TRANSIT";
    let updatedGroup = group;
    if (dispatch) {
      updatedGroup = await dispatchMallItemsLocked(tx, order, group, all, selected, stocks, data.evidence!.reference, null, at);
    } else if (data.target !== "MAKING") {
      if (selected.some(i => !i.fulfilledAt || !i.trackingNumber)) fail("派送來源證據不完整", "CONFLICT");
      if (group.deliveryMode === "WAREHOUSE") {
        const ids = selected.map(i => i.packageId);
        if (ids.some(id => id === null)) fail("送倉來源包裹缺失", "CONFLICT");
        const linked = await tx.select().from(packages).where(inArray(packages.id, ids.filter((id): id is number => id !== null))).orderBy(asc(packages.id)).for("update");
        const context: PackageSourceContext = { discovered: new Map(linked.map(p => [p.id, p])), orders: new Map([[order.id, order]]), groups: new Map([[group.id, group]]), items: new Map(selected.map(i => [i.id, i])) };
        if (linked.length !== selected.length) fail("送倉來源包裹不一致", "CONFLICT");
        for (const pkg of linked) {
          assertLockedPackageSource(context, pkg);
          if (pkg.status !== "PENDING" || pkg.shipmentId !== null) fail("送倉來源包裹不是待入庫預報", "CONFLICT");
        }
      }
    }
    const updatedItems: MallOrderItem[] = [];
    for (let index = 0; index < selected.length; index++) {
      const item = selected[index];
      const [updated] = await tx.update(mallOrderItems).set(patches[index]).where(and(eq(mallOrderItems.id, item.id), eq(mallOrderItems.revision, dispatch ? item.revision + 1 : item.revision))).returning();
      if (!updated) fail("REVISION_CONFLICT", "CONFLICT");
      updatedItems.push(updated);
    }
    if (!dispatch) {
      const [updated] = await tx.update(mallFulfillmentGroups).set({ revision: group.revision + 1, updatedAt: at }).where(and(eq(mallFulfillmentGroups.id, group.id), eq(mallFulfillmentGroups.revision, group.revision))).returning();
      if (!updated) fail("REVISION_CONFLICT", "CONFLICT");
      updatedGroup = updated;
    }
    await bumpOrder(tx, order.id);
    const output = result({ ...order, revision: order.revision + 1 }, updatedGroup, updatedItems, false);
    await event(tx, order, actor, "ITEM_PROGRESS", `商品貨態已更新：${data.target}。`, key, group.id, {
      requestHash: hash, actionAt: at.toISOString(), reason: data.reason, evidence: data.evidence ?? null,
      itemIds: selected.map(i => i.id), transitions: selected.map(i => ({ itemId: i.id, from: i.progressStatus, to: data.target })), result: output,
    });
    return output;
  });
}
/** Called only by the actual scan-confirm callback, after source parents and warehouse/package locks. */
export async function recordMallWarehouseScan(tx: Tx, context: PackageSourceContext, pkg: Package, actor: number | undefined, warehouseId: number | null, verifiedScan: boolean): Promise<void> {
  if (pkg.sourceOrderItemId === null) return;
  assertLockedPackageSource(context, pkg);
  const item = context.items.get(pkg.sourceOrderItemId);
  if (!item || item.progressStatus == null) return; // Historical receive has no fabricated timestamp.
  if (!verifiedScan || actor === undefined || warehouseId !== item.warehouseId) fail("商城品項須經實際倉庫掃碼確認入庫", "FORBIDDEN");
  await assertMallProgressActor(tx, actor, item.warehouseId, ["warehouse_scan"]);
  if (item.warehouseScannedAt) return;
  if (item.progressStatus !== "WAREHOUSE_ARRIVED" || !item.warehouseArrivedAt || !item.chinaInTransitAt) fail("商品尚未登記中國到倉，不可跳掃碼入庫");
  const order = context.orders.get(item.orderId);
  const group = context.groups.get(item.groupId);
  if (!order || !group) fail("商城品項來源不完整", "CONFLICT");
  await assertMallFulfillmentPayment(tx, order, group, false);
  const at = now();
  if (at < item.warehouseArrivedAt) fail("入庫時間證據不一致", "CONFLICT");
  const [updated] = await tx.update(mallOrderItems).set({ warehouseScannedAt: at, revision: item.revision + 1, updatedAt: at }).where(and(eq(mallOrderItems.id, item.id), eq(mallOrderItems.revision, item.revision))).returning();
  if (!updated) fail("REVISION_CONFLICT", "CONFLICT");
  const [updatedGroup] = await tx.update(mallFulfillmentGroups).set({ revision: group.revision + 1, updatedAt: at }).where(and(eq(mallFulfillmentGroups.id, group.id), eq(mallFulfillmentGroups.revision, group.revision))).returning();
  if (!updatedGroup) fail("REVISION_CONFLICT", "CONFLICT");
  await bumpOrder(tx, order.id);
  await event(tx, order, actor, "WAREHOUSE_SCANNED", "商品已經物流倉實際掃碼入庫；中國到倉與台灣收貨完成為不同事實。", `warehouse-scan:${item.id}`, group.id, { itemIds: [item.id], packageId: pkg.id, warehouseId, actionAt: at.toISOString(), itemRevision: updated.revision });
  context.items.set(item.id, updated);
  context.groups.set(group.id, updatedGroup);
  context.orders.set(order.id, { ...order, revision: order.revision + 1 });
}
