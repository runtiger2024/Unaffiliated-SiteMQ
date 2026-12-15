import type { Shipment } from '../../drizzle/schema';
import type { ShipmentTx } from './shipmentCompletion';
import { readProofFinancialRows } from './v414ProofEligibility';
import type { CashFunding } from './cashWalletFunding';
import { checkoutDecimalToCents, checkoutCentsToDecimal, savedShipmentCheckoutTotals } from './checkoutTotals';
export type ShipmentCheckoutInvoiceBasis = {
  shipmentId: number; userId: number; revision: number;
  totalCost: string; pointsDiscount: string; paymentSurcharge: string;
  cashFunding: CashFunding;
};
const id = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const cents = (value: unknown): value is string => typeof value === 'string' && /^(0|[1-9]\d{0,11})$/.test(value);
function decimal(value: unknown): string {
  if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) throw Error('CHECKOUT_BASIS_UNKNOWN');
  return checkoutCentsToDecimal(checkoutDecimalToCents(String(value)));
}
/** Caller MUST supply the same parent-locked row and cashFunding returned by
 * readProofFinancialRows(tx, row, true), not a caller/default NONE object.
 * Intended for shipmentCashier.quote: projectShipmentCheckoutInvoiceBasis(c.s, c.rows.cashFunding).
 * Missing/failed/legacy evidence yields null; never make a new funding claim. */
export function projectShipmentCheckoutInvoiceBasis(shipment: Shipment, funding: CashFunding | undefined): ShipmentCheckoutInvoiceBasis | null {
  try {
    if (!id(shipment.id) || !id(shipment.userId) || !id(shipment.revision) || !funding || ['CANCELLED','CANCEL_PENDING','CANCEL_REVIEW'].includes(shipment.status)) return null;
    const totalCost = decimal(shipment.totalCost), pointsDiscount = decimal(shipment.pointsDiscount), paymentSurcharge = decimal(shipment.paymentSurcharge);
    const fee = checkoutDecimalToCents(totalCost).toString();
    if (!cents(funding.feeCents) || funding.feeCents !== fee || !cents(funding.transferCents)) return null;
    if (funding.kind === 'NONE') {
      if (funding.transferCents !== funding.feeCents) return null;
    } else {
      if (!['MIXED','CASH_FULL'].includes(funding.kind) || funding.shipmentId !== shipment.id || funding.userId !== shipment.userId || funding.appliedRevision > shipment.revision || funding.releaseOperationId || !cents(funding.cashCents) || funding.cashCents === '0' || BigInt(funding.cashCents) + BigInt(funding.transferCents) !== BigInt(funding.feeCents)) return null;
    }
    savedShipmentCheckoutTotals({ totalCost, pointsDiscount, paymentSurcharge, cashFunding: funding.kind === 'NONE' ? null : funding });
    return { shipmentId: shipment.id, userId: shipment.userId, revision: shipment.revision, totalCost, pointsDiscount, paymentSurcharge, cashFunding: { ...funding } };
  } catch { return null; }
}
/** Optional SELECT-only reader for an existing parent-locked route transaction.
 * No withTransaction wrapper: quote and basis must share the original lock/revision.
 * No provider, wallet creation, financial mutation, journal repair or migration. */
export async function readShipmentCheckoutInvoiceBasisTx(tx: ShipmentTx, lockedShipment: Shipment, actorId: number): Promise<ShipmentCheckoutInvoiceBasis | null> {
  if (!id(actorId) || lockedShipment.userId !== actorId) throw Error('CHECKOUT_BASIS_OWNER_MISMATCH');
  const rows = await readProofFinancialRows(tx, lockedShipment, true);
  return projectShipmentCheckoutInvoiceBasis(lockedShipment, rows.cashFunding);
}
