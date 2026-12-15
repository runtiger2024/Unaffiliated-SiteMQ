import { checkoutCentsToDecimal, checkoutDecimalToCents, savedShipmentCheckoutTotals, checkoutTotals, type CheckoutTotals } from "./checkoutTotals";
import type { SeaSurchargeReceipt } from "./seaExpressSurcharge";
import type { CashFunding } from "./cashWalletFunding";

/** Arithmetic over already-verified funding. This module never establishes paid
 * evidence, debits cash/points, authorizes an actor or dispatches an invoice. */
export interface SeaInvoiceAmountBasis {
  version: 1 | 2;
  surchargeReceiptHash?: string;
  baseNetCents?: string;
  handlingFeeCents?: string;
  policy: "ACTUAL_PAID_AFTER_OFFSETS";
  paymentAmount: string;
  invoiceAmount: string;
  fundingKind: CashFunding["kind"];
  cashCents: string;
  cashOperationId: string | null;
  cashRequestHash: string | null;
  cashAppliedRevision: number | null;
}
export interface SeaInvoiceAmounts {
  paymentAmount: string;
  invoiceAmount: string;
  invoiceDisposition: "NO_AMOUNT" | "AMOUNT_READY";
  totals: CheckoutTotals;
  basis: SeaInvoiceAmountBasis;
}
export class SeaInvoiceAmountError extends Error {
  constructor(public readonly code: "SEA_INVOICE_PAYMENT_BASIS_MISMATCH" | "SEA_INVOICE_FUNDING_BASIS_INVALID" | "SEA_INVOICE_AMOUNT_BASIS_MISMATCH" | "SEA_INVOICE_FRACTIONAL_PRECISION_REQUIRED") { super(code); this.name = "SeaInvoiceAmountError"; }
}
const fail = (code: SeaInvoiceAmountError["code"]): never => { throw new SeaInvoiceAmountError(code); };
const cents = (value: unknown): bigint => {
  if (typeof value !== "string" || !/^(0|[1-9]\d{0,11})$/.test(value)) return fail("SEA_INVOICE_FUNDING_BASIS_INVALID");
  // Reuse the existing checkout range/decimal rules rather than a second limit.
  const result = BigInt(value);
  checkoutCentsToDecimal(result);
  return result;
};
export function projectSeaExpressInvoiceAmounts(input: {
  paymentAmount: string; totalCost: unknown; paymentSurcharge: unknown;
  pointsDiscount: unknown; cashFunding: CashFunding; surchargeReceipt?: SeaSurchargeReceipt | null;
}): SeaInvoiceAmounts {
  const payment = checkoutDecimalToCents(input.paymentAmount), f = input.cashFunding;
  if (!f || !["NONE", "MIXED", "CASH_FULL"].includes(f.kind)) return fail("SEA_INVOICE_FUNDING_BASIS_INVALID");
  const receipt=input.surchargeReceipt, base=receipt ? cents(receipt.baseNetCents) : payment, fee=receipt ? cents(receipt.handlingFeeCents) : 0n;
  if (receipt && (f.kind!=="NONE" && f.version!==2 || payment!==base+fee || cents(receipt.totalPaidCents)!==payment)) return fail("SEA_INVOICE_PAYMENT_BASIS_MISMATCH");
  if (cents(f.feeCents) !== (f.kind!=="NONE"&&f.version===2?payment:base)) return fail("SEA_INVOICE_PAYMENT_BASIS_MISMATCH");
  let cash = 0n;
  if (f.kind === "NONE") {
    if (cents(f.transferCents) !== base) return fail("SEA_INVOICE_FUNDING_BASIS_INVALID");
  } else {
    cash = cents(f.cashCents);
    const transfer = cents(f.transferCents);
    if (f.releaseOperationId || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(f.operationId) || !/^[a-f0-9]{64}$/.test(f.requestHash) || !Number.isSafeInteger(f.appliedRevision) || f.appliedRevision < 1 || cash <= 0n || cash + transfer !== payment || (f.kind === "CASH_FULL" ? transfer !== 0n : transfer === 0n)) return fail("SEA_INVOICE_FUNDING_BASIS_INVALID");
  }
  const totals = f.kind!=="NONE"&&f.version===2 ? checkoutTotals({amountBasis:"saved-net",amount:checkoutCentsToDecimal(base),handlingFee:checkoutCentsToDecimal(fee),adjustments:[{kind:"points",amount:String(input.pointsDiscount),alreadyIncluded:true},{kind:"cashWallet",amount:checkoutCentsToDecimal(cash),alreadyIncluded:false}]}) : savedShipmentCheckoutTotals({
    totalCost: input.totalCost, paymentSurcharge: input.paymentSurcharge,
    pointsDiscount: input.pointsDiscount, cashFunding: f.kind === "NONE" ? null : f,
  });
  // v1 remains zero-fee. v2 fee and total are from the verified immutable receipt;
  // saved points are descriptive only and never deducted a second time.
  if (totals.amountCents !== base.toString() || totals.handlingFeeCents !== fee.toString() || totals.payableCents !== (payment - cash).toString()) return fail("SEA_INVOICE_PAYMENT_BASIS_MISMATCH");
  const paymentAmount = checkoutCentsToDecimal(payment);
  const basis: SeaInvoiceAmountBasis = {
    version: receipt ? 2 : 1, ...(receipt ? {surchargeReceiptHash:receipt.receiptHash,baseNetCents:receipt.baseNetCents,handlingFeeCents:receipt.handlingFeeCents} : {}), policy: "ACTUAL_PAID_AFTER_OFFSETS", paymentAmount,
    invoiceAmount: totals.invoiceAmount, fundingKind: f.kind, cashCents: cash.toString(),
    cashOperationId: f.kind === "NONE" ? null : f.operationId,
    cashRequestHash: f.kind === "NONE" ? null : f.requestHash,
    cashAppliedRevision: f.kind === "NONE" ? null : f.appliedRevision,
  };
  return { paymentAmount, invoiceAmount: totals.invoiceAmount, invoiceDisposition: totals.invoiceDisposition, totals, basis };
}
/** Exact equality of the complete immutable basis; no coercion or extra fields. */
export function sameSeaInvoiceAmountBasis(value: unknown, canonical: SeaInvoiceAmountBasis): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>, keys = Object.keys(canonical) as Array<keyof SeaInvoiceAmountBasis>;
  return Object.keys(row).length === keys.length && keys.every(key => row[key] === canonical[key]);
}
/** Provider precision is unconfirmed: retain cents in projections, refuse dispatch
 * rather than round or pretend a zero invoice was issued. */
export function assertSeaInvoiceDispatchPrecision(amount: string): void {
  if (checkoutDecimalToCents(amount) % 100n !== 0n) fail("SEA_INVOICE_FRACTIONAL_PRECISION_REQUIRED");
}
/** Preserve the existing whole-TWD sales-tax rule without binary float drift. */
export function seaInvoiceTaxAmounts(amount: string, hasTaxId: boolean): { salesAmount: string; taxAmount: string } {
  const total = checkoutDecimalToCents(amount);
  const sales = hasTaxId ? ((total * 2n + 105n) / 210n) * 100n : total;
  return { salesAmount: checkoutCentsToDecimal(sales), taxAmount: checkoutCentsToDecimal(total - sales) };
}
