import { and, asc, eq } from "drizzle-orm";
import { mallOrders, mallFulfillmentGroups, mallOrderItems, mallOrderEvents } from "../../drizzle/schema";
import { itemProgressInputSchema, type MallItemProgressResultDTO } from "../../shared/mallV397Lifecycle";
import type { MallAdminInputs } from "../../shared/mall";
import { database } from "./mallCore";
import { assertMallProgressActor, mallProgressGrants, mallItemProgressFingerprint, recordedItemProgressResultSchema } from "./mallProcurementProgress";

export type MallItemProgressReceipt =
  | { state: "UNCONFIRMED"; requestKey: string }
  | { state: "CONFIRMED"; requestKey: string; result: MallItemProgressResultDTO };
const timeFields = { ORDERED: "orderedAt", MAKING: "makingAt", CHINA_IN_TRANSIT: "chinaInTransitAt", WAREHOUSE_ARRIVED: "warehouseArrivedAt", DIRECT_TW_IN_TRANSIT: "directTwInTransitAt", DELIVERED_TW: "deliveredTwAt" } as const;

/** A receipt read, NOT mutation replay. Only SELECTs; no locks, writes or current-status inference.
 * A missing/incomplete receipt cannot distinguish absent, in-flight or lost work and stays unknown.
 * Both the original actor and that actor's current effective target/warehouse grants are required.
 */
export async function itemProgressResult(actor: number, input: MallAdminInputs["updateItemProgress"]): Promise<MallItemProgressReceipt> {
  const data = itemProgressInputSchema.parse(input);
  const db = await database();
  const unconfirmed = { state: "UNCONFIRMED", requestKey: data.requestKey } as const;
  const [group] = await db.select().from(mallFulfillmentGroups).where(and(eq(mallFulfillmentGroups.id, data.groupId), eq(mallFulfillmentGroups.orderId, data.orderId)));
  if (!group) return unconfirmed;
  await assertMallProgressActor(db, actor, group.warehouseId, mallProgressGrants[data.target]);
  const [order] = await db.select().from(mallOrders).where(eq(mallOrders.id, data.orderId));
  if (!order) return unconfirmed;
  const path = group.deliveryMode === "WAREHOUSE" ? ["MAKING", "CHINA_IN_TRANSIT", "WAREHOUSE_ARRIVED"] : ["MAKING", "DIRECT_TW_IN_TRANSIT", "DELIVERED_TW"];
  if (!path.includes(data.target)) return unconfirmed;
  const { selectedInputs, hash, key } = mallItemProgressFingerprint(data);
  const items = await db.select().from(mallOrderItems).where(eq(mallOrderItems.groupId, group.id)).orderBy(asc(mallOrderItems.id));
  if (selectedInputs.some(selected => !items.some(item => item.id === selected.itemId && item.orderId === order.id && item.warehouseId === group.warehouseId && item.deliveryMode === group.deliveryMode && item.saleMode === group.saleMode && item.snapshot.warehouse.id === group.warehouseId)) || group.warehouseSnapshot.id !== group.warehouseId) return unconfirmed;
  const [receipt] = await db.select().from(mallOrderEvents).where(and(eq(mallOrderEvents.orderId, order.id), eq(mallOrderEvents.groupId, group.id), eq(mallOrderEvents.dedupeKey, key), eq(mallOrderEvents.actorUserId, actor), eq(mallOrderEvents.type, "ITEM_PROGRESS")));
  if (!receipt || receipt.metadata?.requestHash !== hash) return unconfirmed;
  const recorded = recordedItemProgressResultSchema.safeParse(receipt.metadata.result);
  if (!recorded.success) return unconfirmed;
  const result = recorded.data;
  if (result.orderId !== order.id || result.groupId !== group.id || result.orderRevision !== data.expectedOrderRevision + 1 || result.groupRevision !== data.expectedGroupRevision + 1 || result.items.length !== selectedInputs.length || result.items.some((item, index) => item.itemId !== selectedInputs[index].itemId || item.progress.status !== data.target || item.progress.revision !== selectedInputs[index].expectedRevision + 1 || !item.progress[timeFields[data.target]])) return unconfirmed;
  return { state: "CONFIRMED", requestKey: data.requestKey, result: { ...result, replayed: true } };
}
