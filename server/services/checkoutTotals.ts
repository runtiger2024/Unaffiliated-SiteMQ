/** Read-only checkout arithmetic. Does not approve a payment, debit a wallet or issue an invoice. */
export const CHECKOUT_MAX_CENTS = 999999999999n;
export type CheckoutAdjustmentKind = 'points' | 'cashWallet' | 'promotion';
export type CheckoutAdjustment = {
  kind: CheckoutAdjustmentKind;
  /** Monetary discount in TWD, NOT pointsUsed or a wallet balance. */
  amount: string;
  /** True only when the authoritative amount already contains this deduction. */
  alreadyIncluded: boolean;
};
export type CheckoutTotalsInput = {
  amountBasis: 'gross' | 'saved-net';
  amount: string;
  adjustments: readonly CheckoutAdjustment[];
  /** Authoritative fee, never a guessed percentage or a fallback zero. */
  handlingFee: string;
};
export type CheckoutTotals = {
  amountCents: string;
  includedDiscountCents: string;
  additionalDiscountCents: string;
  netBeforeFeeCents: string;
  handlingFeeCents: string;
  payableCents: string;
  invoiceAmountCents: string;
  payableAmount: string;
  invoiceAmount: string;
  /** AMOUNT_READY is arithmetic only, not payment/provider success. */
  invoiceDisposition: 'NO_AMOUNT' | 'AMOUNT_READY';
};
export class CheckoutAmountError extends Error {
  constructor(public readonly code: 'INVALID_AMOUNT' | 'OUT_OF_RANGE' | 'INVALID_BASIS' | 'DUPLICATE_ADJUSTMENT' | 'INVALID_ADJUSTMENT' | 'OVER_DISCOUNT' | 'FUNDING_MISMATCH') {
    super('付款金額待核對，請重新讀取本單；勿重複付款。');
    this.name = 'CheckoutAmountError';
  }
}
const fail = (code: CheckoutAmountError['code']): never => { throw new CheckoutAmountError(code); };
export function checkoutDecimalToCents(value: unknown): bigint {
  if (typeof value !== 'string' || value.length > 16) return fail('INVALID_AMOUNT');
  const m = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value);
  if (!m) return fail('INVALID_AMOUNT');
  return checked(BigInt(m[1]) * 100n + BigInt((m[2] ?? '').padEnd(2, '0')));
}
function checked(value: bigint): bigint {
  if (value < 0n || value > CHECKOUT_MAX_CENTS) return fail('OUT_OF_RANGE');
  return value;
}
export function checkoutCentsToDecimal(value: bigint): string {
  checked(value);
  return `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
}
function parseCents(value: unknown): bigint {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,11})$/.test(value)) return fail('INVALID_AMOUNT');
  return checked(BigInt(value));
}
/** Each adjustment has one explicit basis and may occur once. Never subtract saved points twice. */
export function checkoutTotals(input: CheckoutTotalsInput): CheckoutTotals {
  if (input.amountBasis !== 'gross' && input.amountBasis !== 'saved-net') return fail('INVALID_BASIS');
  const amount = checkoutDecimalToCents(input.amount), fee = checkoutDecimalToCents(input.handlingFee);
  if (!Array.isArray(input.adjustments)) return fail('INVALID_ADJUSTMENT');
  const seen = new Set<CheckoutAdjustmentKind>();
  let included = 0n, additional = 0n;
  for (const row of input.adjustments) {
    if (!row || !['points', 'cashWallet', 'promotion'].includes(row.kind) || typeof row.alreadyIncluded !== 'boolean') return fail('INVALID_ADJUSTMENT');
    if (seen.has(row.kind)) return fail('DUPLICATE_ADJUSTMENT');
    seen.add(row.kind);
    const discount = checkoutDecimalToCents(row.amount);
    if (row.alreadyIncluded) {
      if (input.amountBasis !== 'saved-net') return fail('INVALID_BASIS');
      included = checked(included + discount);
    } else additional = checked(additional + discount);
  }
  if (additional > amount) return fail('OVER_DISCOUNT');
  const net = amount - additional, payable = checked(net + fee), decimal = checkoutCentsToDecimal(payable);
  return {
    amountCents: amount.toString(), includedDiscountCents: included.toString(), additionalDiscountCents: additional.toString(),
    netBeforeFeeCents: net.toString(), handlingFeeCents: fee.toString(), payableCents: payable.toString(), invoiceAmountCents: payable.toString(),
    payableAmount: decimal, invoiceAmount: decimal, invoiceDisposition: payable === 0n ? 'NO_AMOUNT' : 'AMOUNT_READY',
  };
}
export type SavedShipmentAmounts = {
  totalCost: unknown;
  paymentSurcharge: unknown;
  pointsDiscount: unknown;
  /** Null must mean the server confirmed NONE, not a missing/failed funding read. */
  cashFunding: { feeCents: string; cashCents: string; transferCents: string } | null;
};
function savedDecimal(value: unknown): string {
  if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) return fail('INVALID_AMOUNT');
  return checkoutCentsToDecimal(checkoutDecimalToCents(String(value)));
}
/** Actual shipment contract: totalCost includes saved points/promotion discounts;
 * payments.amount remains the full net fee even with cash funding. Only the
 * verified cash operation/remainingTransfer amount can identify cash deduction. */
export function savedShipmentCheckoutTotals(input: SavedShipmentAmounts): CheckoutTotals {
  const amount = savedDecimal(input.totalCost), fee = savedDecimal(input.paymentSurcharge), points = savedDecimal(input.pointsDiscount);
  const adjustments: CheckoutAdjustment[] = [{ kind: 'points', amount: points, alreadyIncluded: true }];
  if (input.cashFunding !== null) {
    const funding = input.cashFunding;
    if (!funding) return fail('FUNDING_MISMATCH');
    const gross = parseCents(funding.feeCents), cash = parseCents(funding.cashCents), transfer = parseCents(funding.transferCents);
    if (gross !== checkoutDecimalToCents(amount) || checkoutDecimalToCents(fee) !== 0n || cash > gross || cash + transfer !== gross) return fail('FUNDING_MISMATCH');
    adjustments.push({ kind: 'cashWallet', amount: checkoutCentsToDecimal(cash), alreadyIncluded: false });
  }
  return checkoutTotals({ amountBasis: 'saved-net', amount, handlingFee: fee, adjustments });
}
