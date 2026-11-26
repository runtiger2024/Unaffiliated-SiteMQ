import {and,eq} from 'drizzle-orm';
import {paymentProofEvents,type Payment,type Shipment} from '../../drizzle/schema';
import type {RewardBusinessTx} from './agentRewardBusinessBridge';
import {captureWarehouseOriginalProviderPaidTx} from './warehouseCompletion';
import {captureOriginalProtectionPayment} from './transportProtectionOriginalBridge';
export interface TrustedOriginalProviderPaid {gateway:'ecpay'|'newebpay'|'sinopac';merchantTradeNo:string;providerTradeNo:string;amount:string|number;}
/** Server-only verified callback/query writer, called AFTER original parent and payment locks,
 * after payment persistence, within exactly that TX. Never usable via public verified=true body. */
export async function captureTrustedOriginalProviderPaidTx(tx:RewardBusinessTx,shipment:Shipment,payment:Payment,identity:TrustedOriginalProviderPaid){
 await captureWarehouseOriginalProviderPaidTx(tx,shipment,payment,identity);
 if((shipment.breakdownJson as any)?.transportProtectionCandidateSelectionId){
  const [proof]=await tx.select().from(paymentProofEvents).where(and(eq(paymentProofEvents.shipmentId,shipment.id),eq(paymentProofEvents.operationKey,`service:provider_paid:${payment.id}`)));
  if(!proof)throw new Error('ORIGINAL_PROVIDER_PROOF_REQUIRED');
  await captureOriginalProtectionPayment(tx,shipment,payment.id,proof.id);
 }
}
