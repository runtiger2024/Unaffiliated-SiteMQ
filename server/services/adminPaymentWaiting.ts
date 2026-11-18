import { sql } from "drizzle-orm";
import { bankTransfers, mallOrders } from "../../drizzle/schema";

/** Latest submitted round only: review-start/approval/update dates never restart waiting.
 * Explicitly unknown event times stay unknown; legacy mall submittedAt is used only
 * when no submitted fact exists. MIN is over still-REVIEWING payments, not old rounds.
 */
export function mallOrderWaitingSince(asOf: Date) {
  const submitted = sql`CASE WHEN EXISTS (
    SELECT 1 FROM payment_proof_events e WHERE e."mallPaymentId" = p.id
      AND e."eventType" IN ('SUBMITTED','LEGACY_CAPTURE')
  ) THEN (
    SELECT e."originalSubmittedAt" FROM payment_proof_events e WHERE e."mallPaymentId" = p.id
      AND e."eventType" IN ('SUBMITTED','LEGACY_CAPTURE') ORDER BY e.id DESC LIMIT 1
  ) ELSE p."submittedAt" END`;
  return sql<Date | null>`(SELECT MIN(CASE WHEN ${submitted} <= ${asOf} THEN ${submitted} ELSE NULL END)
    FROM mall_payments p WHERE p."orderId" = ${mallOrders.id} AND p.status = 'REVIEWING')`;
}

/** Bank legacy rows have no trustworthy submittedAt: no createdAt/updatedAt/transferDate fallback.
 * A true owner-linked V398 sea transfer keeps its SHIPMENT proof scope, even if the
 * bank row is pending. This is a read-only ordering expression, never a routing/writer change.
 * The existing enrichment still validates the complete sea context before returning it.
 */
export function bankTransferWaitingSince(asOf: Date) {
  const seaLink = sql`p.id = ${bankTransfers.paymentId} AND p."userId" = ${bankTransfers.userId}
    AND p."relatedType" = 'shipment' AND s.id = p."relatedId" AND s."userId" = ${bankTransfers.userId}
    AND s."breakdownJson"->>'mode' = 'sea_express'
    AND CAST(s."breakdownJson"->>'settlementVersion' AS TEXT) = '398'`;
  const seaSubmitted = sql`CASE WHEN EXISTS (
    SELECT 1 FROM payment_proof_events e WHERE e."shipmentId" = s.id
      AND e."eventType" IN ('SUBMITTED','LEGACY_CAPTURE')
  ) THEN (
    SELECT e."originalSubmittedAt" FROM payment_proof_events e WHERE e."shipmentId" = s.id
      AND e."eventType" IN ('SUBMITTED','LEGACY_CAPTURE') ORDER BY e.id DESC LIMIT 1
  ) ELSE s."paymentProofUploadedAt" END`;
  const submitted = sql`CASE WHEN EXISTS (SELECT 1 FROM payments p JOIN shipments s ON s.id = p."relatedId" WHERE ${seaLink})
    THEN (SELECT CASE WHEN s.status = 'AWAITING_REVIEW' THEN ${seaSubmitted} ELSE NULL END
      FROM payments p JOIN shipments s ON s.id = p."relatedId" WHERE ${seaLink})
    WHEN ${bankTransfers.status} = 'reviewing' THEN (
      SELECT e."originalSubmittedAt" FROM payment_proof_events e WHERE e."bankTransferId" = ${bankTransfers.id}
        AND e."eventType" IN ('SUBMITTED','LEGACY_CAPTURE') ORDER BY e.id DESC LIMIT 1
    ) ELSE NULL END`;
  return sql<Date | null>`CASE WHEN ${submitted} <= ${asOf} THEN ${submitted} ELSE NULL END`;
}
