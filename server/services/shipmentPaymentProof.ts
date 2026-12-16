import { TRPCError } from "@trpc/server";
import { and, asc, eq } from "drizzle-orm";
import { payments } from "../../drizzle/schema";
import { paymentOperation, type ProofReason } from "../../shared/paymentProof";
import { withTransaction, database, assertUploadUrls, type Tx } from "./mallCore";
import { lockShipmentRow } from "./shipmentCompletion";
import { updateShipmentLocked } from "./shipmentLifecycle";
import { lockSeaExpressFinancialContext, type SeaFinancialActor } from "./seaExpressFinancialGuard";
import { assertSeaSettlementReady } from "./seaExpressSettlement";
import { validateSeaProofIdentity } from "./seaExpressShipmentFinancial";
import { appendProofEvent, captureLegacyProof, checkProofAttempt, currentProofEvent, readProofHistory, projectProofReview, proofConflict } from "./paymentProofHistory";
import { readProofFinancialRows, shipmentProofEligibility, hasExternalPaymentEvidence } from "./v414ProofEligibility";
import { assertCashTransferEvidence } from "./cashWalletFunding";
export interface ShipmentProofInput { id: number; submissionKey?: string; operationKey?: string; expectedRevision?: number; expectedProofEventId?: number | null; proofUrl?: string; reasonCode?: ProofReason; customerReason?: string }
function mixedApproved(financial: Awaited<ReturnType<typeof readProofFinancialRows>>, history: Awaited<ReturnType<typeof readProofHistory>>): boolean {
  const p = financial.payments[0], t = financial.transfers[0];
  return !!p && !!t && p.status === "paid" && history.some(e => e.eventType === "APPROVED" && Number.isSafeInteger(e.actorUserId) && e.actorUserId! > 0 && /^[a-f0-9]{64}$/.test(e.requestHash) && e.actorUserId === t.reviewedBy && e.createdAt.getTime() === p.paymentDate?.getTime() && e.createdAt.getTime() === t.reviewedAt?.getTime());
}
async function context(tx: Tx, id: number, actor: SeaFinancialActor) {
  const sea = await lockSeaExpressFinancialContext(tx, id, actor);
  const shipment = sea?.shipment ?? await lockShipmentRow(tx, id);
  const ownerId = actor.role === "MEMBER" ? actor.id : actor.userId;
  if (shipment.userId !== ownerId) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
  const financial = await readProofFinancialRows(tx, shipment, true);
  const funding = financial.cashFunding!;
  if (funding.kind === "CASH_FULL") proofConflict();
  if (funding.kind === "MIXED") {
    const p = financial.payments[0];
    if (!p || financial.payments.length !== 1 || hasExternalPaymentEvidence(p)) proofConflict();
    assertCashTransferEvidence({ shipment, payment: p, transfers: financial.transfers, funding, phase: p.status === "paid" ? "APPROVED" : "PENDING" });
  }
  if (!sea) {
    assertSeaSettlementReady(shipment);
    const { payments: p, invoices: inv, transfers } = financial;
    if (funding.kind === "NONE" && (p.length > 1 || p.some(row => row.userId !== shipment.userId || row.paymentMethod !== "transfer" || Number(row.amount) !== shipment.totalCost || row.status !== "pending" || !!row.paymentDate || !!row.refundAmount) || inv.length || transfers.length > 1 || transfers.some(row => row.userId !== shipment.userId || !["pending","reviewing"].includes(row.status)))) proofConflict();
  }
  return { shipment, sea, financial };
}
/** Caller chooses submit/reject/start, NOT a logistics transition or refund. */
export async function writeShipmentProof(input: ShipmentProofInput, actor: SeaFinancialActor, action: "SUBMITTED" | "REJECTED" | "REVIEW_STARTED") {
  return withTransaction(async (tx: Tx) => {
    const { shipment, sea, financial } = await context(tx, input.id, actor);
    const actorId = actor.role === "VERIFIED_PROVIDER" ? 0 : actor.id;
    if (!actorId || action !== "SUBMITTED" && actor.role !== "STAFF") throw new TRPCError({ code: "FORBIDDEN", message: "無權限操作" });
    const scope = { kind: "SHIPMENT" as const, id: shipment.id };
    const history = await readProofHistory(tx, scope);
    const key = action === "SUBMITTED" ? input.submissionKey : input.operationKey;
    const payload = { action, id: input.id, proofUrl: input.proofUrl ?? null, reasonCode: input.reasonCode ?? null, customerReason: input.customerReason ?? null, expectedRevision: input.expectedRevision, expectedProofEventId: input.expectedProofEventId };
    const attempt = checkProofAttempt(history, key ?? "", payload, actorId, shipment.revision, input.expectedRevision, input.expectedProofEventId);
    // Replay still passes canonical sea identity, terminal paid evidence is never inferred from status.
    if (sea) await validateSeaProofIdentity(sea, attempt.prior !== null);
    if (financial.cashFunding?.kind === "MIXED" && financial.payments[0].status === "paid" && !mixedApproved(financial, history)) proofConflict();
    if (attempt.prior) return { success: true as const, id: shipment.id, status: shipment.status, revision: shipment.revision, proofEventId: currentProofEvent(history)?.id ?? null, operation: paymentOperation("REPLAYED") };
    if (!shipmentProofEligibility(shipment, financial, history, action, !!sea).allowed) proofConflict();
    if (shipment.completedAt || shipment.invoiceNumber || shipment.invoiceStatus || shipment.paymentMethod !== "TRANSFER") proofConflict();
    if (action === "SUBMITTED" ? shipment.status !== "PENDING_PAYMENT" : shipment.status !== "AWAITING_REVIEW" || !shipment.paymentProof) proofConflict();
    if (action === "SUBMITTED") {
      if (!input.proofUrl) throw new TRPCError({ code: "BAD_REQUEST", message: "請提供憑證圖片" });
      await assertUploadUrls(tx, [input.proofUrl]);
    }
    if (action === "REJECTED" && (!input.reasonCode || !input.customerReason?.trim())) throw new TRPCError({ code: "BAD_REQUEST", message: "請填寫公開退回分類與說明" });
    await captureLegacyProof(tx, scope, history, shipment.paymentProof, shipment.paymentProofUploadedAt);
    const submittedAt = action === "SUBMITTED" ? new Date() : currentProofEvent(history)?.originalSubmittedAt ?? shipment.paymentProofUploadedAt;
    const event = await appendProofEvent(tx, scope, { eventType: action, proofUrl: action === "SUBMITTED" ? input.proofUrl : shipment.paymentProof, originalSubmittedAt: submittedAt, reasonCode: action === "REJECTED" ? input.reasonCode : null, customerReason: action === "REJECTED" ? input.customerReason : null, actorUserId: actorId, operationKey: key!, requestHash: attempt.hash });
    // REVIEW_STARTED is an explicit work fact, not GET/opening the page; advance revision to make old UI stale.
    const write = await updateShipmentLocked(tx, shipment.id, action === "SUBMITTED" ? { status: "AWAITING_REVIEW", paymentProof: input.proofUrl, paymentProofUploadedAt: submittedAt } : action === "REJECTED" ? { status: "PENDING_PAYMENT", paymentProof: null, paymentProofUploadedAt: null } : { updatedAt: new Date() }, { expectedRevision: shipment.revision, expectedStatus: shipment.status, actorUserId: actorId, source: "payment_proof", ...(action === "REJECTED" ? { paymentProofRejection: event } : {}) });
    return { success: true as const, id: shipment.id, status: write.after.status, revision: write.after.revision, proofEventId: action === "SUBMITTED" ? event.id : currentProofEvent(history)?.id ?? null, operation: paymentOperation("APPLIED") };
  });
}
export async function shipmentProofReview(id: number, userId?: number) {
  const db = await database();
  const { shipments } = await import("../../drizzle/schema");
  const [shipment] = await db.select().from(shipments).where(and(eq(shipments.id, id), userId === undefined ? undefined : eq(shipments.userId, userId)));
  if (!shipment) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
  const history = await readProofHistory(db, { kind: "SHIPMENT", id });
  const paymentRows = await db.select().from(payments).where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, id))).orderBy(asc(payments.id));
  let approved = history.some(e => e.eventType === "APPROVED") || paymentRows.length === 1 && paymentRows[0].status === "paid" && !!paymentRows[0].paymentDate;
  let notPayable = false;
  let seaIdentityValidated = false;
  let financial = await readProofFinancialRows(db, shipment);
  try {
    const funding = financial.cashFunding!;
    if (funding.kind === "CASH_FULL") { approved = false; notPayable = true; }
    if (funding.kind === "MIXED") {
      const p = financial.payments[0];
      if (!p || hasExternalPaymentEvidence(p)) proofConflict();
      assertCashTransferEvidence({ shipment, payment: p, transfers: financial.transfers, funding, phase: p.status === "paid" ? "APPROVED" : "PENDING" });
      approved = mixedApproved(financial, history);
      if (p.status === "paid" && !approved) proofConflict();
    }
    const settlement = assertSeaSettlementReady(shipment);
    if (settlement && shipment.status === "PENDING_PAYMENT" && !approved) {
      // Canonical frozen/source/intent identity cannot be inferred by an unlocked GET.
      // Read-only locked transaction: never capture legacy proof or append events.
      seaIdentityValidated = await withTransaction(async (tx: Tx) => {
        const sea = await lockSeaExpressFinancialContext(tx, id, { role: "MEMBER", id: shipment.userId });
        if (!sea || sea.shipment.revision !== shipment.revision) return false;
        await validateSeaProofIdentity(sea);
        financial = await readProofFinancialRows(tx, sea.shipment, true);
        return true;
      });
    }
  } catch (error) {
    // Only known business guard rejection projects false; database/read failures propagate.
    if (!(error instanceof TRPCError) || !["CONFLICT", "PRECONDITION_FAILED", "BAD_REQUEST", "FORBIDDEN"].includes(error.code)) throw error;
    notPayable = true;
  }
  const canSubmit = shipmentProofEligibility(shipment, financial, history, "SUBMITTED", seaIdentityValidated).allowed;
  return projectProofReview(history, { status: approved ? "approved" : shipment.status === "AWAITING_REVIEW" && !!shipment.paymentProof ? "waiting_review" : shipment.status === "PENDING_PAYMENT" ? "awaiting_proof" : "unknown", canSubmit: canSubmit && !notPayable && !approved, notPayable, submittedAt: shipment.paymentProofUploadedAt, reviewedAt: approved ? paymentRows[0]?.paymentDate : null });
}
