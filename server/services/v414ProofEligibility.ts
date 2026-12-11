import { and, asc, eq, inArray, like, or } from "drizzle-orm";
import { bankTransfers, invoices, payments, shipmentStatusEvents, type BankTransfer, type Invoice, type Payment, type Shipment, type ShipmentStatusEvent } from "../../drizzle/schema";
import { decimalUnits, unitsDecimal } from "../../shared/mallV397Pricing";
import type { Reader } from "./mallCore";
import type { ShipmentTx } from "./shipmentCompletion";
import { readShipmentCashFundingTx, assertCashTransferEvidence, type CashFunding } from "./cashWalletFunding";

/** Exact persisted decimal/ordinary finite number only. Never round, coerce null,
 * add an epsilon or use binary32 identity for money. numeric(12,2) boundary. */
export function exactShipmentAmount(value: unknown): string {
  if (typeof value !== "string" && (typeof value !== "number" || !Number.isFinite(value))) throw new Error("AMOUNT_INVALID");
  return unitsDecimal(decimalUnits(String(value), 2, 10), 2);
}
export interface ProofFinancialRows {
  payments: Payment[]; invoices: Invoice[]; transfers: BankTransfer[]; intents: ShipmentStatusEvent[];
  /** Always populated by the production reader; optional only for legacy pure callers. */
  cashFunding?: CashFunding;
}
/** Caller locks the parent first. Same order as the canonical sea writer; also
 * examines every transfer (not just the first payment) and unresolved intents. */
export async function readProofFinancialRows(db: Reader | ShipmentTx, shipment: Shipment, locked = false): Promise<ProofFinancialRows> {
  const paymentQuery = db.select().from(payments).where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipment.id))).orderBy(asc(payments.id));
  const paymentRows = await (locked ? paymentQuery.for("update") : paymentQuery);
  const invoiceQuery = db.select().from(invoices).where(eq(invoices.shipmentId, shipment.id)).orderBy(asc(invoices.id));
  const invoiceRows = await (locked ? invoiceQuery.for("update") : invoiceQuery);
  const ids = paymentRows.map(p => p.id);
  const transferQuery = ids.length ? db.select().from(bankTransfers).where(inArray(bankTransfers.paymentId, ids)).orderBy(asc(bankTransfers.id)) : null;
  const transfers = transferQuery ? await (locked ? transferQuery.for("update") : transferQuery) : [];
  const intentQuery = db.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId, shipment.id), or(eq(shipmentStatusEvents.action, "SEA_FINANCIAL_INTENT"), like(shipmentStatusEvents.dedupeKey, "sea_fin_%")))).orderBy(asc(shipmentStatusEvents.id));
  const intents = await (locked ? intentQuery.for("update") : intentQuery);
  // The funding reader performs SELECT only, including GET: no receipt/event repair.
  const cashFunding = await readShipmentCashFundingTx(db as ShipmentTx, shipment, paymentRows);
  return { payments: paymentRows, invoices: invoiceRows, transfers, intents, cashFunding };
}
export const hasExternalPaymentEvidence = (p: Payment) => Boolean(p.ecpayTradeNo || p.newebpayTradeNo || p.sinopacPayToken || p.ecpayResponse || p.newebpayResponse || p.sinopacResponse || p.bankCode || p.vAccount || p.paymentNo || p.barcode1 || p.barcode2 || p.barcode3 || p.expireDate);
export type ProofEligibility = { allowed: boolean; reason: "ELIGIBLE" | "FINANCIAL_CONFLICT" | "SHIPMENT_NOT_PAYABLE" | "PROOF_STATE_CONFLICT" };
/** Used by GET/pre-upload and the final locked writer. A sea flag is ONLY set
 * after the existing canonical frozen snapshot + intent validator succeeds. */
export function shipmentProofEligibility(shipment: Shipment, rows: ProofFinancialRows, history: readonly { eventType: string }[], action: "SUBMITTED" | "REJECTED" | "REVIEW_STARTED" = "SUBMITTED", seaIdentityValidated = false): ProofEligibility {
  const no = (reason: ProofEligibility["reason"]): ProofEligibility => ({ allowed: false, reason });
  if (!Number.isSafeInteger(shipment.revision) || shipment.revision < 1 || shipment.paymentMethod !== "TRANSFER" || shipment.completedAt || shipment.deliveredAt || shipment.loadingDate || shipment.containerDate || shipment.transactionId != null || shipment.invoiceNumber || shipment.invoiceDate || shipment.invoiceStatus) return no("SHIPMENT_NOT_PAYABLE");
  if (action === "SUBMITTED" ? shipment.status !== "PENDING_PAYMENT" : shipment.status !== "AWAITING_REVIEW" || !shipment.paymentProof) return no("PROOF_STATE_CONFLICT");
  if (history.some(e => e.eventType === "APPROVED") || rows.invoices.length || rows.payments.length > 1 || rows.transfers.length > 1 || !seaIdentityValidated && rows.intents.length) return no("FINANCIAL_CONFLICT");
  try {
    const amount = exactShipmentAmount(shipment.totalCost);
    const funding = rows.cashFunding;
    if (funding?.kind === "CASH_FULL") return no("SHIPMENT_NOT_PAYABLE");
    if (funding?.kind === "MIXED") {
      if (rows.payments.length !== 1 || funding.releaseOperationId || rows.payments[0].merchantTradeNo !== `TRANSFER-${shipment.shipmentNo}`) return no("FINANCIAL_CONFLICT");
      assertCashTransferEvidence({ shipment, payment: rows.payments[0], transfers: rows.transfers, funding, phase: "PENDING" });
    }
    if (amount === "0.00") return no("SHIPMENT_NOT_PAYABLE");
    for (const p of rows.payments) {
      // Keep the old writer's strict numeric equality too; cents is NOT a tolerance.
      if (p.relatedType !== "shipment" || p.relatedId !== shipment.id || p.userId !== shipment.userId || p.paymentMethod !== "transfer" || p.status !== "pending" || p.paymentDate || p.refundAmount || hasExternalPaymentEvidence(p) || Number(p.amount) !== shipment.totalCost || exactShipmentAmount(p.amount) !== amount) return no("FINANCIAL_CONFLICT");
    }
    for (const t of rows.transfers) {
      const p = rows.payments[0];
      const transferAmount = funding?.kind === "MIXED" ? unitsDecimal(BigInt(funding.transferCents), 2) : amount;
      if (!p || t.paymentId !== p.id || t.userId !== shipment.userId || !["pending", "reviewing"].includes(t.status) || t.reviewedBy != null || t.reviewedAt || exactShipmentAmount(t.amount) !== transferAmount) return no("FINANCIAL_CONFLICT");
    }
  } catch { return no("FINANCIAL_CONFLICT"); }
  return { allowed: true, reason: "ELIGIBLE" };
}
