import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { shipmentStatusEvents } from "../../drizzle/schema";
import { approveSeaExpressPayment, withSeaExpressFinancialTransaction, type SeaFinancialActor, type SeaPaymentReference, type SeaFinancialContext } from "./seaExpressFinancialGuard";
import { updateShipmentLocked } from "./shipmentLifecycle";
import { assertCashTransferEvidence } from "./cashWalletFunding";
import { hasExternalPaymentEvidence } from "./v414ProofEligibility";

function refuse(message: string): never { throw new TRPCError({ code: "CONFLICT", message }); }
function record(value: unknown): Record<string, unknown> { return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }

export async function validateSeaProofIdentity(c: SeaFinancialContext, replay = false) {
  const p = c.payments[0];
  if (c.cashFunding.kind === "CASH_FULL") refuse("SEA_FULL_CASH_PROOF_FORBIDDEN");
  if (c.cashFunding.kind === "MIXED") {
    if (!p || p.merchantTradeNo !== `TRANSFER-${c.shipment.shipmentNo}` || hasExternalPaymentEvidence(p) || p.status === "paid" && !replay) refuse("SEA_CASH_PROOF_IDENTITY_MISMATCH");
    assertCashTransferEvidence({ shipment: c.shipment, payment: p, transfers: c.transfers, funding: c.cashFunding, phase: p.status === "paid" ? "APPROVED" : "PENDING" });
  }
  if(!replay && c.invoices.length)refuse("SEA_PROOF_CANONICAL_TRANSFER_REQUIRED");
  if (!["PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"].includes(c.shipment.status) || c.shipment.paymentMethod !== "TRANSFER" || c.shipment.completedAt || c.payments.length !== 1 || !p || p.paymentMethod !== "transfer" || !["pending", "paid"].includes(p.status) || p.status === "pending" && p.paymentDate || p.refundAmount || c.transfers.length > 1) refuse("SEA_PROOF_CANONICAL_TRANSFER_REQUIRED");
  const events = await c.tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId, c.shipment.id), eq(shipmentStatusEvents.dedupeKey, `sea_fin_payment_${p.id}`))).for("update");
  if (!events.length) {
    if (p.status !== "pending" || p.paymentDate || p.merchantTradeNo !== `TRANSFER-${c.shipment.shipmentNo}` || c.transfers.length || p.ecpayTradeNo || p.newebpayTradeNo || p.sinopacPayToken || p.ecpayResponse || p.newebpayResponse || p.sinopacResponse) refuse("SEA_PROOF_UNRESERVED_PAYMENT");
  } else {
    const event = events[0], intent = record(event.metadata);
    if (["cashOperationId", "cashRequestHash", "cashPaidEventId", "cashPaidAt"].some(k => k in intent)) refuse("SEA_FULL_CASH_PROOF_FORBIDDEN");
    if (events.length !== 1 || event.action !== "SEA_FINANCIAL_INTENT" || event.userId !== c.identity.userId || intent.version !== 398 || intent.kind !== "payment" || intent.recordId !== p.id || intent.key !== p.merchantTradeNo || intent.gateway !== "transfer" || !(intent.state === "RESERVED" && p.status === "pending" || replay && intent.state === "PAID" && p.status === "paid" && !!p.paymentDate) || p.paymentGateway !== "transfer" || (Object.keys(c.identity) as Array<keyof typeof c.identity>).some(key => intent[key] !== c.identity[key]) || c.transfers.some(t => t.paymentId !== p.id || !( ["pending", "reviewing"].includes(t.status) || replay && t.status === "approved" && !!t.reviewedAt && !!t.reviewedBy))) refuse("SEA_PROOF_INTENT_IDENTITY_MISMATCH");
  }
}

/** No provider IO: proof mutation and fresh snapshot/payment/intent validation
 * share the same shipment-locked transaction. The unlocked router row routes only. */
export async function submitSeaExpressProof(input: { shipmentId: number; proofUrl: string; submissionKey?: string; expectedRevision?: number; expectedProofEventId?: number | null }, actor: SeaFinancialActor) {
  const { writeShipmentProof } = await import("./shipmentPaymentProof");
  const value = await writeShipmentProof({ ...input, id: input.shipmentId }, actor, "SUBMITTED");
  return { handled: true as const, value };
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
export async function approveSeaExpressShipment(shipmentId: number, actor: SeaFinancialActor, expectedRevision?: number, proofReview?: { operationKey?: string; expectedProofEventId?: number | null }) {
  const checked = await withSeaExpressFinancialTransaction({ relatedType: "shipment", relatedId: shipmentId }, actor, async c => {
    const p = c.payments[0];
    if (c.cashFunding.kind === "CASH_FULL") refuse("SEA_FULL_CASH_PROOF_FORBIDDEN");
    if (c.payments.length !== 1 || !p || p.paymentMethod !== "transfer") refuse("SEA_BATCH_MANUAL_TRANSFER_REQUIRED");
    if (c.cashFunding.kind === "MIXED") assertCashTransferEvidence({ shipment: c.shipment, payment: p, transfers: c.transfers, funding: c.cashFunding, phase: p.status === "paid" ? "APPROVED" : "PENDING" });
    const reference: SeaPaymentReference = { ...c.identity, paymentId: p.id, merchantTradeNo: p.merchantTradeNo, gateway: "transfer" };
    return { reference, transferId: c.transfers[0]?.id };
  });
  if (!checked.handled) return checked;
  const approved = await approveSeaExpressPayment(checked.value.reference, actor, { kind: "manual_review", reason: "管理端批量確認全額轉帳入帳", transferId: checked.value.transferId, expectedRevision, ...proofReview });
  if (!approved.handled) refuse("SEA_BATCH_SNAPSHOT_CHANGED");
  return approved;
}
