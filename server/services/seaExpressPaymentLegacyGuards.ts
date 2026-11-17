import { TRPCError } from "@trpc/server";
import type { BankTransfer, Payment } from "../../drizzle/schema";
import {
  assertSeaFinancialAmount, withSeaExpressFinancialTransaction,
  type SeaFinancialActor, type SeaFinancialContext,
} from "./seaExpressFinancialGuard";

function refuse(message: string): never {
  throw new TRPCError({ code: "PRECONDITION_FAILED", message });
}

/** Unlocked router lookups route ONLY. Check their exact payment identity again
 * inside the existing shipment -> payment -> invoice -> transfer mutex protocol.
 * This service deliberately has no provider IO, write, refund or upload intent. */
function lockedPayment(c: SeaFinancialContext, expected: Payment): Payment {
  const p = c.payments.find(row => row.id === expected.id);
  if (c.payments.length !== 1 || !p || p.userId !== expected.userId ||
      p.userId !== c.identity.userId || p.relatedType !== expected.relatedType ||
      p.relatedType !== "shipment" || p.relatedId !== expected.relatedId ||
      p.relatedId !== c.identity.shipmentId || p.merchantTradeNo !== expected.merchantTradeNo ||
      p.paymentMethod !== expected.paymentMethod || p.paymentGateway !== expected.paymentGateway ||
      p.ecpayTradeNo !== expected.ecpayTradeNo) {
    throw new TRPCError({ code: "CONFLICT", message: "SEA_LEGACY_PAYMENT_IDENTITY_MISMATCH" });
  }
  assertSeaFinancialAmount(expected.amount, c.identity.amount);
  assertSeaFinancialAmount(p.amount, c.identity.amount);
  return p;
}

/** No controlled refund intent exists in this iteration, including for a valid
 * full paid V398 payment. Refuse AFTER the common trusted-packing/identity guard
 * but BEFORE any legacy refund provider or mutation. All non-V398 paths delegate. */
export function assertLegacySeaRefundAllowed(payment: Payment, actor: SeaFinancialActor) {
  if (payment.relatedType === "shipment" && payment.relatedId == null) return Promise.resolve({ handled: false } as const);
  return withSeaExpressFinancialTransaction(payment, actor, async c => {
    lockedPayment(c, payment);
    refuse("SEA_CONTROLLED_REFUND_INTENT_REQUIRED");
  });
}

/** The old transfer upload DTO has no durable upload intent. New V398 customers
 * already submit proof via shipments.submitProof (web and App adapter). Deny this
 * old entry before storage; do not silently upload or write reviewing on its behalf. */
export function assertLegacySeaReceiptUploadAllowed(payment: Payment, transfer: BankTransfer, actor: SeaFinancialActor) {
  if (payment.relatedType === "shipment" && payment.relatedId == null) return Promise.resolve({ handled: false } as const);
  return withSeaExpressFinancialTransaction(payment, actor, async c => {
    const p = lockedPayment(c, payment);
    const t = c.transfers.find(row => row.id === transfer.id);
    if (c.transfers.length !== 1 || !t || t.paymentId !== p.id ||
        t.paymentId !== transfer.paymentId || t.userId !== c.identity.userId ||
        t.userId !== transfer.userId || p.paymentMethod !== "transfer" ||
        p.paymentGateway !== "transfer") {
      throw new TRPCError({ code: "CONFLICT", message: "SEA_LEGACY_TRANSFER_IDENTITY_MISMATCH" });
    }
    assertSeaFinancialAmount(transfer.amount, c.identity.amount);
    assertSeaFinancialAmount(t.amount, c.identity.amount);
    refuse("SEA_RECEIPT_UPLOAD_USE_SHIPMENT_SUBMIT_PROOF：請從集運單頁面補上付款憑證");
  });
}
