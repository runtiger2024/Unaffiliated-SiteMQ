export interface ShipmentFreshness { logisticsLastChangedAt: string | null; logisticsLastChangeKind: "STATUS_CHANGE" | "CONFIRM_COMPLETE" | null; dataReadAt: string }
export interface FreshnessShipment { id: number; userId: number | null; status: string; revision?: number; deliveredAt?: Date | string | null; completedAt?: Date | string | null }
export interface FreshnessEvent { id: number; shipmentId?: number; userId?: number | null; status: string; action: string | null; createdAt: Date | string; shipmentRevision?: number | null }
export function reliableInstant(value: unknown): string | null {
  if (!(value instanceof Date) && (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))) return null;
  const date = new Date(value as Date | string); return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
const logistics = new Set(["PENDING", "OCEAN_EXPRESS", "PROCESSING", "CUSTOMS_INSPECTION", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED"]);
export function shipmentFreshness(shipment: FreshnessShipment, events: readonly FreshnessEvent[], readAt: Date | string): ShipmentFreshness {
  const dataReadAt = reliableInstant(readAt); if (!dataReadAt) throw new Error("必要讀取完成時間無效");
  const empty: ShipmentFreshness = { logisticsLastChangedAt: null, logisticsLastChangeKind: null, dataReadAt };
  if (!logistics.has(shipment.status)) return empty;
  const scoped = events.filter(e => (e.shipmentId === undefined || e.shipmentId === shipment.id) && (e.userId === undefined || e.userId === shipment.userId));
  const time = (v: unknown) => { const iso = reliableInstant(v); return iso && iso <= dataReadAt ? iso : null; };
  const revisionOK = (e: FreshnessEvent) => e.shipmentRevision == null || (Number.isSafeInteger(shipment.revision) && e.shipmentRevision <= shipment.revision!);
  // Never skip a contradictory/forward-revision latest change to pick an older matching event.
  const changes = scoped.filter(e => e.action === "STATUS_CHANGE" && logistics.has(e.status)).sort((a, b) => {
    const aa = reliableInstant(a.createdAt), bb = reliableInstant(b.createdAt);
    return (bb ?? "\uffff").localeCompare(aa ?? "\uffff") || (b.shipmentRevision ?? -1) - (a.shipmentRevision ?? -1) || b.id - a.id;
  });
  const latest = changes[0];
  if (latest && (latest.status !== shipment.status || !revisionOK(latest) || !time(latest.createdAt))) return empty;
  const candidates: Array<{ at: string; kind: "STATUS_CHANGE" | "CONFIRM_COMPLETE"; id: number }> = [];
  if (latest) candidates.push({ at: time(latest.createdAt)!, kind: "STATUS_CHANGE", id: latest.id });
  if (shipment.status === "DELIVERED") {
    const deliveredAt = time(shipment.deliveredAt), completedAt = time(shipment.completedAt);
    if (deliveredAt) candidates.push({ at: deliveredAt, kind: "STATUS_CHANGE", id: 0 });
    if (completedAt && deliveredAt && completedAt >= deliveredAt) candidates.push({ at: completedAt, kind: "CONFIRM_COMPLETE", id: 0 });
    for (const e of scoped.filter(e => e.action === "CONFIRM_COMPLETE" && e.status === "DELIVERED" && revisionOK(e))) {
      const at = time(e.createdAt); if (at && deliveredAt && at >= deliveredAt) candidates.push({ at, kind: "CONFIRM_COMPLETE", id: e.id });
    }
  }
  const result = candidates.sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id)[0];
  return result ? { logisticsLastChangedAt: result.at, logisticsLastChangeKind: result.kind, dataReadAt } : empty;
}
export function formatShipmentInstant(value: unknown, seconds = false): string | null {
  const iso = reliableInstant(value); if (!iso) return null;
  return new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" as const } : {}), hour12: false }).format(new Date(iso));
}
