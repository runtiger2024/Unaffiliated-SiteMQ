import { TRPCError } from "@trpc/server";
import { and, asc, eq } from "drizzle-orm";
import { payments, shipmentStatusEvents, type Shipment } from "../../drizzle/schema";
import type { RewardBusinessTx } from "./agentRewardBusinessBridge";

export type OriginalTransferHookPayment = {
  kind?: "ORIGINAL_TRANSFER";
  paymentId: number; proofEventId: number; occurredAt: Date; actorId: number | null;
  originalReceipt: "CONFIRMED"; cashOperationId?: never; cashRequestHash?: never;
};
export type FullCashOriginalHookPayment = {
  kind: "CASH_FULL";
  paymentId: number; proofEventId: null; occurredAt: Date; actorId: null;
  originalReceipt: "CONFIRMED"; cashOperationId: string; cashRequestHash: string;
};
export type OriginalPaidHookPayment = OriginalTransferHookPayment | FullCashOriginalHookPayment;
const fail = (): never => { throw new TRPCError({ code: "PRECONDITION_FAILED", message: "CASH_FULL_ORIGINAL_HOOK_AUTHORITY_REQUIRED" }); };

/** The callback is only a locator. Re-read the original ledger, ALL canonical payments and
 * original cash-paid events in the parent's locked TX; never trust caller-supplied paid data.
 * Dynamic import keeps legacy hooks independent of the new cash schema when cash is unused. */
export async function readFullCashOriginalHookAuthority(tx: RewardBusinessTx, row: Shipment, input: FullCashOriginalHookPayment) {
  if (input.kind !== "CASH_FULL" || input.proofEventId !== null || input.actorId !== null || input.originalReceipt !== "CONFIRMED" ||
    !Number.isSafeInteger(input.paymentId) || input.paymentId < 1 ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(input.cashOperationId) ||
    !/^[a-f0-9]{64}$/.test(input.cashRequestHash) || !(input.occurredAt instanceof Date) || !Number.isFinite(input.occurredAt.getTime())) fail();
  const rows = await tx.select().from(payments).where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, row.id))).orderBy(asc(payments.id)).for("update");
  const payment = rows.find(p => p.id === input.paymentId);
  if (!payment || payment.userId !== row.userId) return fail();
  const { readShipmentCashFundingTx, assertFullCashPaidEvidence } = await import("./cashWallet");
  const funding = await readShipmentCashFundingTx(tx, row, rows);
  const events = await tx.select().from(shipmentStatusEvents).where(eq(shipmentStatusEvents.shipmentId, row.id)).orderBy(asc(shipmentStatusEvents.id)).for("share");
  const authority = assertFullCashPaidEvidence({ shipment: row, payment, funding, events });
  if (authority.kind !== "CASH_FULL" || authority.paymentId !== input.paymentId || authority.cashOperationId !== input.cashOperationId ||
    authority.cashRequestHash !== input.cashRequestHash || authority.paidAt !== input.occurredAt.toISOString()) fail();
  return authority;
}

/** Internal canonical first-paid hook junction. No API, nested TX, provider IO, flag mutation,
 * annual subscription or withdrawal. Any hook error rejects the parent's cash/payment TX. */
export async function captureFullCashOriginalHooks(
  tx: RewardBusinessTx, row: Shipment, paymentId: number,
  cashOperationId: string, cashRequestHash: string, paidAt: Date,
) {
  const input: FullCashOriginalHookPayment = { kind: "CASH_FULL", paymentId, proofEventId: null, cashOperationId, cashRequestHash,
    occurredAt: paidAt, actorId: null, originalReceipt: "CONFIRMED" };
  await readFullCashOriginalHookAuthority(tx, row, input);
  const { captureShipmentReferralRewardPayment } = await import("./ordinaryReferralRewardBusinessBridge");
  const { captureShipmentPrivatePurchaseAnchor } = await import("./agentRewardBusinessBridge");
  const { captureOriginalProtectionPayment } = await import("./transportProtectionOriginalBridge");
  // Referral owns the exclusive ordinary/B decision; do not invoke agent reward a second time.
  const referral = await captureShipmentReferralRewardPayment(tx, row, input);
  const privatePurchase = await captureShipmentPrivatePurchaseAnchor(tx, row, input);
  const protection = await captureOriginalProtectionPayment(tx, row, paymentId, input);
  return { referral, privatePurchase, protection };
}
