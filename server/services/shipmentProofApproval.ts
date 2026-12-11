import { and, eq } from "drizzle-orm";
import { bankTransfers, payments } from "../../drizzle/schema";
import { paymentOperation } from "../../shared/paymentProof";
import { withTransaction, type Tx } from "./mallCore";
import { approveSeaExpressShipment } from "./seaExpressShipmentFinancial";
import { lockShipmentRow } from "./shipmentCompletion";
import { updateShipmentLocked } from "./shipmentLifecycle";
import { assertSeaSettlementReady } from "./seaExpressSettlement";
import { readProofHistory, checkProofAttempt, captureLegacyProof, appendProofEvent, currentProofEvent, proofConflict } from "./paymentProofHistory";
import type { ShipmentProofInput } from "./shipmentPaymentProof";
import { readProofFinancialRows, shipmentProofEligibility, hasExternalPaymentEvidence } from "./v414ProofEligibility";
import { captureShipmentPrivatePurchaseAnchor } from "./agentRewardBusinessBridge";
import { captureShipmentReferralRewardPayment } from "./ordinaryReferralRewardBusinessBridge";
import { assertCashTransferEvidence } from "./cashWalletFunding";
export async function approveShipmentProof(input: ShipmentProofInput, actor: {role:"STAFF";id:number;userId:number}) {
  const sea = await approveSeaExpressShipment(input.id, actor, input.expectedRevision, input);
  if (sea.handled) return { success:true as const, id:input.id, operation:paymentOperation(sea.value.replayed ? "REPLAYED" : "APPLIED") };
  return withTransaction(async (tx:Tx) => {
    const shipment = await lockShipmentRow(tx,input.id);
    if (shipment.userId !== actor.userId) proofConflict();
    // Revalidate inside this lock even if the routing probe was non-sea.
    assertSeaSettlementReady(shipment);
    const financial = await readProofFinancialRows(tx, shipment, true);
    const { payments: paymentRows, invoices: invoiceRows, transfers, cashFunding: funding } = financial;
    const { assertNoUnresolvedPaymentRefund } = await import("./paymentRefund");
    paymentRows.forEach(assertNoUnresolvedPaymentRefund);
    const p = paymentRows[0];
    if (funding?.kind === "CASH_FULL") proofConflict();
    if (funding?.kind === "MIXED") {
      if (!p || paymentRows.length !== 1 || hasExternalPaymentEvidence(p)) proofConflict();
      assertCashTransferEvidence({ shipment, payment: p, transfers, funding, phase: p.status === "paid" ? "APPROVED" : "PENDING" });
    }
    if (paymentRows.length > 1 || p && (p.userId !== shipment.userId || p.paymentMethod !== "transfer" || !Number.isFinite(Number(p.amount)) || Number(p.amount) !== shipment.totalCost)) proofConflict();
    if (transfers.length > 1 || transfers.some(t => t.userId !== shipment.userId || funding?.kind !== "MIXED" && Number(t.amount) !== Number(p?.amount))) proofConflict();
    const scope = {kind:"SHIPMENT" as const,id:shipment.id};
    const history = await readProofHistory(tx,scope);
    const attempt = checkProofAttempt(history,input.operationKey ?? "",{type:"APPROVED",id:input.id,expectedRevision:input.expectedRevision,expectedProofEventId:input.expectedProofEventId},actor.id,shipment.revision,input.expectedRevision,input.expectedProofEventId);
    if (funding?.kind === "MIXED" && p.status === "paid" && (!attempt.prior || attempt.prior.eventType !== "APPROVED" || attempt.prior.actorUserId !== actor.id || transfers[0].reviewedBy !== actor.id || attempt.prior.createdAt.getTime() !== p.paymentDate?.getTime() || transfers[0].reviewedAt?.getTime() !== p.paymentDate?.getTime())) proofConflict();
    if (attempt.prior) return {success:true as const,id:input.id,revision:shipment.revision,proofEventId:currentProofEvent(history)?.id ?? null,operation:paymentOperation("REPLAYED")};
    if (shipment.status !== "AWAITING_REVIEW" || !shipment.paymentProof || shipment.paymentMethod !== "TRANSFER" || shipment.completedAt || shipment.invoiceNumber || shipment.invoiceStatus || invoiceRows.length || p && (p.status !== "pending" || p.refundAmount) || transfers.some(t => !["pending","reviewing"].includes(t.status))) proofConflict();
    if (!shipmentProofEligibility(shipment, financial, history, "REVIEW_STARTED").allowed) proofConflict();
    await captureLegacyProof(tx,scope,history,shipment.paymentProof,shipment.paymentProofUploadedAt);
    const now = new Date();
    if (p) await tx.update(payments).set({status:"paid",paymentDate:now,updatedAt:now}).where(and(eq(payments.id,p.id),eq(payments.status,"pending")));
    if (transfers[0]) await tx.update(bankTransfers).set({status:"approved",reviewedBy:actor.id,reviewedAt:now,updatedAt:now}).where(eq(bankTransfers.id,transfers[0].id));
    const approvedEvent = await appendProofEvent(tx,scope,{eventType:"APPROVED",proofUrl:shipment.paymentProof,originalSubmittedAt:currentProofEvent(history)?.originalSubmittedAt ?? null,actorUserId:actor.id,operationKey:input.operationKey!,requestHash:attempt.hash,createdAt:now});
    const write = await updateShipmentLocked(tx,shipment.id,{status:"PENDING"},{expectedRevision:shipment.revision,expectedStatus:shipment.status,actorUserId:actor.id,source:"admin_payment_review"});
    if (p) {
      await captureShipmentReferralRewardPayment(tx,write.after,{paymentId:p.id,proofEventId:approvedEvent.id,occurredAt:now,actorId:actor.id,originalReceipt:"CONFIRMED"});
      await captureShipmentPrivatePurchaseAnchor(tx,write.after,{paymentId:p.id,proofEventId:approvedEvent.id,occurredAt:now});
      const {captureOriginalProtectionPayment}=await import("./transportProtectionOriginalBridge");
      await captureOriginalProtectionPayment(tx,write.after,p.id,approvedEvent.id);
    }
    return {success:true as const,id:input.id,revision:write.after.revision,proofEventId:currentProofEvent(history)?.id ?? null,operation:paymentOperation("APPLIED")};
  });
}
