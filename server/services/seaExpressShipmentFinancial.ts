import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { shipmentStatusEvents } from "../../drizzle/schema";
import { approveSeaExpressPayment, withSeaExpressFinancialTransaction, type SeaFinancialActor, type SeaPaymentReference } from "./seaExpressFinancialGuard";
import { updateShipmentLocked } from "./shipmentLifecycle";

function refuse(message: string): never { throw new TRPCError({ code: "CONFLICT", message }); }
function record(value: unknown): Record<string, unknown> { return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }

/** No provider IO: proof mutation and fresh snapshot/payment/intent validation
 * share the same shipment-locked transaction. The unlocked router row routes only. */
export function submitSeaExpressProof(input: { shipmentId: number; proofUrl: string }, actor: SeaFinancialActor) {
  return withSeaExpressFinancialTransaction({ relatedType: "shipment", relatedId: input.shipmentId }, actor, async c => {
    const p = c.payments[0];
    if (c.shipment.status !== "PENDING_PAYMENT" || c.shipment.paymentMethod !== "TRANSFER" || c.shipment.completedAt || c.shipment.invoiceNumber || c.shipment.invoiceStatus || c.invoices.length || c.payments.length !== 1 || !p || p.paymentMethod !== "transfer" || p.status !== "pending" || p.paymentDate || p.refundAmount || c.transfers.length > 1) refuse("SEA_PROOF_CANONICAL_TRANSFER_REQUIRED");
    const events = await c.tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId, c.shipment.id), eq(shipmentStatusEvents.dedupeKey, `sea_fin_payment_${p.id}`))).for("update");
    if (!events.length) {
      if (p.merchantTradeNo !== `TRANSFER-${c.shipment.shipmentNo}` || c.transfers.length || p.ecpayTradeNo || p.newebpayTradeNo || p.sinopacPayToken || p.ecpayResponse || p.newebpayResponse || p.sinopacResponse) refuse("SEA_PROOF_UNRESERVED_PAYMENT");
    } else {
      const event = events[0], intent = record(event.metadata);
      if (events.length !== 1 || event.action !== "SEA_FINANCIAL_INTENT" || event.userId !== c.identity.userId || intent.version !== 398 || intent.kind !== "payment" || intent.recordId !== p.id || intent.key !== p.merchantTradeNo || intent.gateway !== "transfer" || intent.state !== "RESERVED" || p.paymentGateway !== "transfer" || (Object.keys(c.identity) as Array<keyof typeof c.identity>).some(key => intent[key] !== c.identity[key]) || c.transfers.some(t => t.paymentId !== p.id || !["pending", "reviewing"].includes(t.status))) refuse("SEA_PROOF_INTENT_IDENTITY_MISMATCH");
    }
    await updateShipmentLocked(c.tx, c.shipment.id, { paymentProof: input.proofUrl, paymentProofUploadedAt: new Date(), status: "AWAITING_REVIEW" }, { expectedRevision: c.shipment.revision, expectedStatus: c.shipment.status, actorUserId: actor.role === "MEMBER" || actor.role === "STAFF" ? actor.id : undefined, source: "payment_proof" });
  });
}

/** Existing retry DTO has no exact payment/key or trusted NOT_SENT evidence.
 * It cannot safely redispatch a V398 intent: deny under the common guard before
 * any legacy insert, surcharge or provider call. Legacy retry remains unchanged. */
export function assertLegacyShipmentRetryAllowed(shipmentId: number, actor: SeaFinancialActor) {
  return withSeaExpressFinancialTransaction({ relatedType: "shipment", relatedId: shipmentId }, actor, async () => {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "SEA_SHIPMENT_CONTROLLED_RETRY_REQUIRED" });
  });
}

/** Admin batch review is the same manual full-payment approval, not raw lifecycle
 * promotion. Approval re-locks the common parent and atomically records PAID intent. */
export async function approveSeaExpressShipment(shipmentId: number, actor: SeaFinancialActor, expectedRevision?: number) {
  const checked = await withSeaExpressFinancialTransaction({ relatedType: "shipment", relatedId: shipmentId }, actor, async c => {
    if (expectedRevision !== undefined && c.shipment.revision !== expectedRevision) refuse("REVISION_CONFLICT");
    const p = c.payments[0];
    if (c.payments.length !== 1 || !p || p.paymentMethod !== "transfer") refuse("SEA_BATCH_MANUAL_TRANSFER_REQUIRED");
    const reference: SeaPaymentReference = { ...c.identity, paymentId: p.id, merchantTradeNo: p.merchantTradeNo, gateway: "transfer" };
    return { reference, transferId: c.transfers[0]?.id };
  });
  if (!checked.handled) return checked;
  const approved = await approveSeaExpressPayment(checked.value.reference, actor, { kind: "manual_review", reason: "管理端批量確認全額轉帳入帳", transferId: checked.value.transferId });
  if (!approved.handled) refuse("SEA_BATCH_SNAPSHOT_CHANGED");
  return approved;
}
