export const LOGISTICS_STAGES = [
  { status: "PENDING", label: "倉庫待安排", icon: "warehouse" },
  { status: "OCEAN_EXPRESS", label: "海快待裝櫃", icon: "container" },
  { status: "PROCESSING", label: "海運運輸中", icon: "ship" },
  { status: "CUSTOMS_INSPECTION", label: "海關查驗中", icon: "inspection" },
  { status: "SHIPPED", label: "台灣派送中", icon: "truck" },
  { status: "DELIVERED", label: "已送達", icon: "delivery" },
] as const;
export type ShipmentDisplayIcon = typeof LOGISTICS_STAGES[number]["icon"] | "clock";
const labels: Record<string, string> = { PENDING_PAYMENT: "待付款", AWAITING_REVIEW: "付款審核中", PENDING: "已審核，待安排", OCEAN_EXPRESS: "已轉海快，待裝櫃", PROCESSING: "已裝櫃，海運運輸中", CUSTOMS_INSPECTION: "海關查驗中", SHIPPED: "台灣派送中", DELIVERED: "已送達", CANCELLED: "已取消", RETURNED: "已退回" };
export function shipmentDisplayLabel(status: string, packingPending = false) { return packingPending ? "海快待打包核對" : labels[status] ?? "狀態更新中"; }
export function shipmentDisplayIcon(status: string, packingPending = false): ShipmentDisplayIcon { return packingPending ? "warehouse" : LOGISTICS_STAGES.find(stage => stage.status === status)?.icon ?? "clock"; }
export type TimelineDisplayInput = { status: string; statusEvents?: unknown; deliveredAt?: unknown; completedAt?: unknown; completion?: { deliveredAt?: unknown; completedAt?: unknown } | null };
function timestamp(value: unknown): string | null {
  if (!(typeof value === "string" || value instanceof Date)) return null;
  const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
export type CustomerShipmentEvent = { key: string; status: string; label: string; occurredAt: string; action: "STATUS_CHANGE" | "CONFIRM_COMPLETE" };
/** Only explicit logistics actions count. Missing action, financial events and sort-derived completed flags are not evidence. */
export function shipmentTimelineDisplay(input: TimelineDisplayInput) {
  const events: CustomerShipmentEvent[] = [];
  const deliveredAt = timestamp(input.deliveredAt) ?? timestamp(input.completion?.deliveredAt);
  const completedAt = timestamp(input.completedAt) ?? timestamp(input.completion?.completedAt);
  const allowed = new Set<string>([...LOGISTICS_STAGES.map(stage => stage.status), "CANCELLED", "RETURNED"]);
  if (Array.isArray(input.statusEvents)) for (const row of input.statusEvents) {
    if (!row || typeof row !== "object") continue;
    const at = timestamp(row.createdAt);
    if (!at || typeof row.status !== "string") continue;
    if (row.action === "CONFIRM_COMPLETE" && row.status === "DELIVERED" && !completedAt) events.push({ key: `confirm-${at}`, status: row.status, label: "已確認收貨", occurredAt: at, action: row.action });
    else if (row.action === "STATUS_CHANGE" && allowed.has(row.status) && !(row.status === "DELIVERED" && deliveredAt)) events.push({ key: `${row.status}-${at}`, status: row.status, label: labels[row.status], occurredAt: at, action: row.action });
  }
  if (deliveredAt) events.push({ key: `delivered-${deliveredAt}`, status: "DELIVERED", label: "已送達", occurredAt: deliveredAt, action: "STATUS_CHANGE" });
  if (completedAt) events.push({ key: `confirm-${completedAt}`, status: "DELIVERED", label: "已確認收貨", occurredAt: completedAt, action: "CONFIRM_COMPLETE" });
  events.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const unique = events.filter((event, index) => events.findIndex(other => other.action === event.action && other.status === event.status && (event.status === "DELIVERED" || other.occurredAt === event.occurredAt)) === index);
  return { events: unique, stages: LOGISTICS_STAGES.map(stage => ({ ...stage, current: stage.status === input.status, recorded: unique.some(event => event.action === "STATUS_CHANGE" && event.status === stage.status) })) };
}
