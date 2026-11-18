import { asc, inArray } from "drizzle-orm";
import { shipmentStatusEvents } from "../../drizzle/schema";
import { shipmentFreshness, type FreshnessEvent, type FreshnessShipment } from "../../shared/shipmentFreshness";
/** Reader injection uses the caller's authorized DB/transaction; no independent credentials or broad scan. */
export async function readShipmentFreshness<T extends FreshnessShipment>(reader: { select: (...args: any[]) => any }, rows: readonly T[], clock: () => Date = () => new Date()) {
  if (rows.length > 100) throw new Error("請分頁讀取集運資料");
  const ids = Array.from(new Set(rows.map(row => row.id)));
  const events: FreshnessEvent[] = ids.length ? await reader.select({ id: shipmentStatusEvents.id, shipmentId: shipmentStatusEvents.shipmentId, userId: shipmentStatusEvents.userId,
    status: shipmentStatusEvents.status, action: shipmentStatusEvents.action, shipmentRevision: shipmentStatusEvents.shipmentRevision, createdAt: shipmentStatusEvents.createdAt })
    .from(shipmentStatusEvents).where(inArray(shipmentStatusEvents.shipmentId, ids)).orderBy(asc(shipmentStatusEvents.createdAt), asc(shipmentStatusEvents.id)) : [];
  const dataReadAt = clock().toISOString();
  return { data: rows.map(row => ({ ...row, ...shipmentFreshness(row, events.filter(e => e.shipmentId === row.id && e.userId === row.userId), dataReadAt) })), dataReadAt };
}
