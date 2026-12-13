import type { CancellationState } from "./shipmentCancellation";

/** Read-only presentation, never a lifecycle transition or financial authority. */
export type ShipmentCancellationDisplay = {
  state: CancellationState | "UNKNOWN";
  label: string | null;
  active: boolean;
  paidAtRequest: boolean | null;
  refundLabel: string;
  refundState?: ShipmentRefundDisplay["state"];
};
export const cancellationDisplayLabels: Record<CancellationState | "UNKNOWN", string> = {
  NONE: "尚無取消申請",
  PENDING_REVIEW: "申請取消中",
  PAYMENT_CHECK_REQUIRED: "取消處理中（原付款待核對）",
  VOID_PENDING: "取消處理中（發票作廢確認中）",
  CANCELLED: "已取消",
  REJECTED: "取消申請已駁回",
  UNKNOWN: "取消進度待核對",
};
const object = (value: unknown): Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
export function projectShipmentCancellation(rawStatus: string, metadata?: unknown): ShipmentCancellationDisplay {
  const journal = object(object(metadata).shipmentCancellationV1);
  const valid = journal.version === 1 && typeof journal.requestKey === "string";
  let state: ShipmentCancellationDisplay["state"] = valid
    ? typeof journal.state === "string" && Object.hasOwn(cancellationDisplayLabels, journal.state) ? journal.state as CancellationState : "UNKNOWN"
    : "NONE";
  // Only the real cancellation service finalizes lifecycle status. A journal alone
  // (or a stale/mismatched read) must never advertise successful cancellation.
  if (rawStatus === "CANCELLED") state = "CANCELLED";
  else if (state === "CANCELLED") state = "UNKNOWN";
  const active = ["PENDING_REVIEW", "PAYMENT_CHECK_REQUIRED", "VOID_PENDING", "UNKNOWN"].includes(state);
  return {
    state,
    label: state === "NONE" || state === "REJECTED" ? null : cancellationDisplayLabels[state],
    active,
    paidAtRequest: valid && typeof journal.paid === "boolean" ? journal.paid : null,
    refundLabel: "退款另行核對原付款與退款紀錄；取消不代表已退款",
  };
}
export function shipmentPrimaryStatus(row: { status: string; cancellation?: ShipmentCancellationDisplay | null }, fallback: string): string {
  // Even older API responses preserve the actual terminal lifecycle status.
  if (row.status === "CANCELLED") return cancellationDisplayLabels.CANCELLED;
  return row.cancellation?.label || fallback;
}
export function hasPrimaryCancellation(row: { status: string; cancellation?: ShipmentCancellationDisplay | null }): boolean {
  return row.status === "CANCELLED" || !!row.cancellation?.label;
}

export type ShipmentRefundDisplay = {
  state: "NOT_REQUESTED" | "PROCESSING" | "UNKNOWN" | "PARTIALLY_REFUNDED" | "REFUNDED" | "FAILED";
  label: string;
};
type RefundPayment = { id: number; userId: number; amount: unknown; refundAmount: unknown; status: string; merchantTradeNo: string; ecpayTradeNo?: string | null; newebpayTradeNo?: string | null; ecpayResponse: unknown };
function cents(value: unknown): number | null {
  if (!["string", "number"].includes(typeof value) || !/^\d+(?:\.\d{1,2})?$/.test(String(value))) return null;
  const [whole, fraction = ""] = String(value).split(".");
  const n = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
/** Payment journal/status is independent of shipment cancellation. Expose no
 * operation keys, provider identities, amounts, reasons or private metadata. */
export function projectShipmentRefund(ownerId: number | null, rows: readonly RefundPayment[]): ShipmentRefundDisplay {
  const unknown: ShipmentRefundDisplay = { state: "UNKNOWN", label: "退款結果待核對，請勿重複申請退款" };
  if (rows.length > 1 || rows.some(p => p.userId !== ownerId)) return unknown;
  const p = rows[0];
  if (!p) return { state: "NOT_REQUESTED", label: "退款另行核對原付款與退款紀錄；取消不代表已退款" };
  const paid = cents(p.amount), refunded = cents(p.refundAmount ?? "0");
  if (paid === null || refunded === null || refunded > paid) return unknown;
  const raw = object(p.ecpayResponse).piggyRefundV1;
  if (raw !== undefined) {
    const journal = object(raw);
    if (journal.version !== 1 || !Array.isArray(journal.intents)) return unknown;
    const intents = journal.intents.map(object);
    if (intents.some(i => i.paymentId !== p.id || i.ownerId !== ownerId || i.merchantTradeNo !== p.merchantTradeNo || i.paidMoneyCents !== paid || typeof i.providerTradeNo !== "string" || ![p.ecpayTradeNo,p.newebpayTradeNo].includes(i.providerTradeNo as string) || !["DISPATCHING","UNKNOWN","SUCCESS","FAILED"].includes(String(i.state)))) return unknown;
    if (intents.some(i => i.state === "UNKNOWN")) return unknown;
    if (intents.some(i => i.state === "DISPATCHING")) return { state: "PROCESSING", label: "退款處理中，尚未確認完成" };
    const successes = intents.filter(i => i.state === "SUCCESS");
    if (successes.some(i => typeof i.responseHash !== "string" || !/^[a-f0-9]{64}$/.test(i.responseHash) || typeof i.completedAt !== "string" || !Number.isFinite(Date.parse(i.completedAt)) || !Number.isSafeInteger(i.amountMoneyCents) || Number(i.amountMoneyCents) <= 0 || !Number.isSafeInteger(i.priorRefundedMoneyCents) || Number(i.priorRefundedMoneyCents) < 0 || Number(i.priorRefundedMoneyCents) + Number(i.amountMoneyCents) > refunded)) return unknown;
    if (successes.length && !successes.some(i => Number(i.priorRefundedMoneyCents) + Number(i.amountMoneyCents) === refunded)) return unknown;
    if (intents.some(i => i.state === "FAILED") && refunded === 0) return { state: "FAILED", label: "退款未完成，請由管理端核對原退款結果" };
    if (refunded > 0 && !successes.length) return unknown;
  }
  if (refunded > 0 && paid > 0) {
    if (refunded === paid && p.status === "refunded") return { state: "REFUNDED", label: "原付款已全額退款（依原退款紀錄）；物流取消狀態另列" };
    if (refunded < paid && ["paid","refunded"].includes(p.status)) return { state: "PARTIALLY_REFUNDED", label: "原付款已部分退款，剩餘款項另行核對" };
    return unknown;
  }
  return { state: "NOT_REQUESTED", label: "尚無已完成退款紀錄；取消不代表已退款，退款另行核對" };
}
