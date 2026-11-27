import type { Payment, Shipment, ShipmentStatusEvent } from "../../drizzle/schema";
import { decimalUnits } from "../../shared/mallV397Pricing";
import { currentProofEvent, proofPayloadHash, type ProofEvent } from "./paymentProofHistory";

/** Dispatch-only compatibility for the original admin payment-review transaction.
 * It binds the original approval payload to the same review revision/actor and
 * encloses paymentDate in its original transaction evidence, never a time tolerance.
 * No paid-only inference, proof capture, approval write or completion/reward bypass. */
export function hasOriginalReviewedShipmentPayment(
  shipment: Shipment,
  paid: readonly Payment[],
  history: readonly ProofEvent[],
  statusEvents: readonly ShipmentStatusEvent[],
  asOf = new Date(),
): boolean {
  try {
    if (shipment.paymentMethod !== "TRANSFER" || paid.length !== 1 || !shipment.paymentProof) return false;
    const p = paid[0], approval = history.at(-1);
    const submitted = currentProofEvent(history.slice(0, -1));
    const cents = (v: unknown) => decimalUnits(String(v), 2, 10);
    const instant = (v: unknown): number => v instanceof Date && Number.isFinite(v.getTime()) ? v.getTime() : NaN;
    const due = cents(shipment.totalCost) + cents(shipment.paymentSurcharge ?? "0");
    const paidAt = instant(p.paymentDate), approvedAt = instant(approval?.createdAt);
    if (due <= BigInt(0) || cents(p.amount) !== due || cents(p.refundAmount ?? "0") !== BigInt(0) || p.status !== "paid" || p.paymentMethod !== "transfer" || p.relatedType !== "shipment" || p.relatedId !== shipment.id || p.userId !== shipment.userId || !Number.isFinite(paidAt) || paidAt > asOf.getTime()) return false;
    if (!approval || approval.shipmentId !== shipment.id || approval.eventType !== "APPROVED" || !Number.isSafeInteger(approval.actorUserId) || approval.actorUserId! <= 0 || !approval.operationKey || !/^[a-f0-9]{64}$/.test(approval.requestHash) || approval.proofUrl !== shipment.paymentProof || !Number.isFinite(approvedAt) || approvedAt > paidAt) return false;
    if (!submitted || submitted.shipmentId !== shipment.id || submitted.id >= approval.id || submitted.proofUrl !== shipment.paymentProof || !Number.isFinite(instant(submitted.createdAt)) || instant(submitted.createdAt) > approvedAt) return false;
    return statusEvents.some(event => {
      const reviewedAt = instant(event.createdAt);
      if (event.shipmentId !== shipment.id || event.userId !== shipment.userId || event.action !== "STATUS_CHANGE" || event.source !== "admin_payment_review" || event.previousStatus !== "AWAITING_REVIEW" || event.status !== "PENDING" || event.actorUserId !== approval.actorUserId || !Number.isSafeInteger(event.shipmentRevision) || event.shipmentRevision! < 2 || event.shipmentRevision! > shipment.revision || !Number.isFinite(reviewedAt) || reviewedAt < paidAt || reviewedAt > asOf.getTime()) return false;
      return approval.requestHash === proofPayloadHash({ actorId: approval.actorUserId, payload: { type: "APPROVED", id: shipment.id, expectedRevision: event.shipmentRevision! - 1, expectedProofEventId: submitted.id } });
    });
  } catch { return false; }
}
