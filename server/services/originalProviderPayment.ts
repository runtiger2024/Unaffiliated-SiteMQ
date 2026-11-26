import { type Payment, type Shipment } from '../../drizzle/schema';
import type { RewardBusinessTx } from './agentRewardBusinessBridge';
import { captureWarehouseOriginalProviderPaidTx } from './warehouseCompletion';
import { captureOriginalProtectionPayment } from './transportProtectionOriginalBridge';
import { captureShipmentReferralRewardPayment } from './ordinaryReferralRewardBusinessBridge';
export interface TrustedOriginalProviderPaid { gateway:'ecpay'|'newebpay'|'sinopac'; merchantTradeNo:string; providerTradeNo:string; amount:string|number; }
/** Server-only verified callback/query writer AFTER parent/payment locks and paid persistence.
 * Missing transition evidence is OFF for earning. New proof alone never backfills old paid rows. */
export async function captureTrustedOriginalProviderPaidTx(tx:RewardBusinessTx,shipment:Shipment,payment:Payment,identity:TrustedOriginalProviderPaid,transition?:{newPendingToPaid:boolean}) {
  const original = await captureWarehouseOriginalProviderPaidTx(tx,shipment,payment,identity);
  if (transition?.newPendingToPaid === true && original.created && original.originalApproval) {
    await captureShipmentReferralRewardPayment(tx,shipment,{paymentId:payment.id,proofEventId:original.proofEvent.id,occurredAt:payment.paymentDate!,actorId:null,originalReceipt:'CONFIRMED'});
  }
  if ((shipment.breakdownJson as any)?.transportProtectionCandidateSelectionId) {
    await captureOriginalProtectionPayment(tx,shipment,payment.id,original.proofEvent.id);
  }
}
