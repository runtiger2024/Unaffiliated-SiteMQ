import type { Shipment, Payment } from "../../drizzle/schema";
import { cashShipmentFingerprint, decimalToCashCents } from "./cashWalletMath";

type Row = Record<string, unknown>;
/** Seed only a complete receipt and its canonical payment/event. The reader and
 * guard remain the actual production functions and validate all of this data. */
export function seedSeaFinancialCashFixture(rows: Record<string, Row[]>, full: boolean) {
  const shipment = rows.shipments[0] as unknown as Shipment;
  const operationId = "11111111-1111-4111-8111-111111111111";
  const requestHash = "a".repeat(64), at = new Date("2026-11-20T00:00:00.000Z");
  const fee = decimalToCashCents(shipment.totalCost), cash = full ? fee : BigInt(20000);
  const transfer = fee - cash, before = BigInt(100000), after = before - cash;
  const mode = full ? "CASH_FULL" : "MIXED", paidAt = full ? at.toISOString() : null;
  Object.assign(shipment, { paymentMethod: "TRANSFER", revision: 3, transactionId: null, status: full ? "PENDING" : "PENDING_PAYMENT" });
  const payment: Row = { id: 1, userId: shipment.userId, relatedType: "shipment", relatedId: shipment.id, merchantTradeNo: `TRANSFER-${shipment.shipmentNo}`, amount: "516.00", paymentMethod: "transfer", paymentGateway: null, status: full ? "paid" : "pending", paymentDate: full ? at : null, refundAmount: null, ecpayTradeNo: null, newebpayTradeNo: null, sinopacPayToken: null };
  rows.payments = [payment];
  const evidence = { version: 1, operationId, requestHash, shipmentId: shipment.id, userId: shipment.userId, actorId: shipment.userId, walletId: 1, paymentId: 1, feeCents: fee.toString(), cashCents: cash.toString(), transferCents: transfer.toString(), mode, balanceBeforeCents: before.toString(), balanceAfterCents: after.toString(), shipmentFingerprint: cashShipmentFingerprint(shipment), appliedRevision: 3, paidAt, appliedAt: at.toISOString() };
  const operation: Row = { id: operationId, kind: "SHIPMENT_APPLY", userId: shipment.userId, walletId: 1, actorId: shipment.userId, operationKey: "CASH_APPLY_ADAPTER_1", requestHash, amountCents: cash, balanceBeforeCents: before, balanceAfterCents: after, sourceKey: null, shipmentId: shipment.id, paymentId: 1, reversesOperationId: null, legacyTransactionId: null, evidence, result: { operationId, operationKey: "CASH_APPLY_ADAPTER_1", shipmentId: shipment.id, paymentId: 1, revision: 3, feeCents: fee.toString(), cashAppliedCents: cash.toString(), remainingTransferCents: transfer.toString(), balanceAfterCents: after.toString(), mode, paymentState: full ? "PAID" : "PENDING_TRANSFER", shipmentStatus: full ? "PENDING" : "PENDING_PAYMENT", paidAt, eventId: 1, replayed: false }, createdAt: at };
  rows.cash_wallet_operations = [operation];
  rows.shipment_status_events = [{ id: 1, shipmentId: shipment.id, userId: shipment.userId, previousStatus: "PENDING_PAYMENT", status: full ? "PENDING" : "PENDING_PAYMENT", source: "cash_wallet", actorUserId: shipment.userId, action: full ? "SHIPMENT_CASH_PAID" : "CASH_APPLIED", shipmentRevision: 3, dedupeKey: `${full ? "cash_paid" : "cash_apply"}_${operationId}`, metadata: structuredClone(evidence), createdAt: at }];
  return { operationId, requestHash, payment: payment as unknown as Payment, feeCents: fee.toString(), cashCents: cash.toString(), transferCents: transfer.toString() };
}
