import { isDeepStrictEqual } from 'node:util';
import { and, asc, eq, sql } from 'drizzle-orm';
import { TRPCError } from '@trpc/server';
import { payments, paymentProofEvents, shipmentStatusEvents, type Shipment } from '../../drizzle/schema';
import type { RewardBusinessTx } from './agentRewardBusinessBridge';
import { readShipmentRewardSplit } from './agentRewardBusinessBridge';
import { protectionCandidateTransaction } from './transportProtectionCandidateStore';
import { recordProtectionFinancialEvent, protectionServiceLine } from './transportProtectionCandidate';
import { protectionFreightFromOriginalShipment } from './transportProtectionFreightSnapshot';
import { readPaymentRefundJournal, type RefundIntent } from './paymentRefund';
import {resolveFrozenProtectionAllocation} from './transportProtectionAllocationFreeze';
import {bindProtectionOperationsAuthority} from './transportProtectionOperationalEvidence';
import {createProtectionOperationsAuthorityAdapters} from './transportProtectionOperationsStore';
import {readFullCashOriginalHookAuthority,type FullCashOriginalHookPayment} from './cashFundingHooks';
function deny(message:string):never {throw new TRPCError({code:'PRECONDITION_FAILED',message});}
/** No flag write. Only existing original server snapshot binds a candidate selection. */
export function originalProtectionSelection(row:Shipment):string|null {
 const b=row.breakdownJson as Record<string,unknown>|null; const value=b?.transportProtectionCandidateSelectionId;
 if(value===undefined)return null;
 if(typeof value!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(value))deny('PROTECTION_ORIGINAL_SELECTION_INVALID');return value;
}
/** Read immutable confirmed packing receipt without taking a reverse shipment UPDATE lock. */
export async function resolveOriginalProtectionFreight(tx:Pick<RewardBusinessTx,'execute'>,row:Shipment) {
 const revision=(row.breakdownJson as any)?.packingVerification?.confirmedRevision;
 if(!Number.isSafeInteger(revision))return resolveFrozenProtectionAllocation(tx,row);
 const receipts=(await tx.execute(sql`SELECT id FROM shipment_status_events WHERE "shipmentId"=${row.id} AND "shipmentRevision"=${revision} AND (source='warehouse_quote_accepted' OR (source='sea_packing_verified' AND action='SEA_PACKING_VERIFIED')) ORDER BY id`)).rows;
 if(receipts.length===1)return protectionFreightFromOriginalShipment(row,`packing_${receipts[0].id}`);
 if(receipts.length>1)return null;
 // Quote activation keeps PENDING_PAYMENT, so the lifecycle correctly emits no status event.
 // The original immutable ACCEPT receipt is the authority, not a fabricated event.
 const b=row.breakdownJson as any;
 if(b?.warehouseQuote?.state!=='ACCEPTED'||b.warehouseQuote.acceptedBy!==row.userId)return null;
 const ready=(await tx.execute(sql`SELECT to_regclass('warehouse_operation_receipts') AS receipts`)).rows[0];
 if(!ready?.receipts)return null;
 const accepted=(await tx.execute(sql`SELECT operation_key,request_hash FROM warehouse_operation_receipts WHERE actor_id=${row.userId} AND actor_role='MEMBER' AND kind='ACCEPT' AND dto->>'state'='CONFIRMED' AND (dto#>>'{result,shipmentId}')::integer=${row.id} AND (dto#>>'{result,shipmentRevision}')::integer=${revision} AND (dto#>>'{result,quoteRevision}')::integer=${b.warehouseQuote.quoteRevision}`)).rows;
 if(accepted.length!==1||!/^[a-f0-9]{64}$/.test(String(accepted[0].request_hash)))return null;
 return protectionFreightFromOriginalShipment(row,`packing_accept_${accepted[0].request_hash}`);
}
/** Candidate service checkout currently has no approved collection adapter. Validation is joined
 * to original financial TX; OFF/missing authority rejects before charging, never merges fee into freight. */
export async function assertOriginalProtectionCheckout(tx:RewardBusinessTx,row:Shipment,selectionId:string) {
 const {completeStageRuntime}=await import('./completeStageSelection');
 if(completeStageRuntime.protection.enabled!==true)deny('PROTECTION_SERVICE_COLLECTION_NOT_AUTHORIZED');
 const candidate=await protectionCandidateTransaction(tx);await bindProtectionOperationsAuthority(tx,candidate);
 if(originalProtectionSelection(row)!==selectionId)deny('PROTECTION_ORIGINAL_SELECTION_REQUIRED');
 const line=await protectionServiceLine(candidate,row.userId,selectionId,{enabled:true,...createProtectionOperationsAuthorityAdapters()});
 const state=await candidate.readState(),selection=state.selections.find(s=>s.id===selectionId);
 if(selection?.state!=='SERVICE_PAYMENT_CONFIRMED'||line.amountCents!==selection.feeCents||!isDeepStrictEqual(await resolveOriginalProtectionFreight(tx,row),selection.freight))deny('PROTECTION_INDEPENDENT_SERVICE_PAYMENT_REQUIRED');
 return {state:'SERVICE_PAYMENT_CONFIRMED',includedInMainFreight:false};
}
async function selected(tx:RewardBusinessTx,row:Shipment) {
 const id=originalProtectionSelection(row);if(!id)return null;
 const candidate=await protectionCandidateTransaction(tx),state=await candidate.readState(),s=state.selections.find(x=>x.id===id);
 if(!s||s.ownerId!==row.userId||s.shipmentId!==`shipment_${row.id}`)deny('PROTECTION_SELECTION_OWNER_BINDING_REQUIRED');
 const current=await resolveOriginalProtectionFreight(tx,row);
 // PostgreSQL JSONB may reorder object keys. Preserve exact values and array order,
 // but do not treat a different serialization order as a changed immutable snapshot.
 if(!current||!isDeepStrictEqual(current,s.freight))deny('PROTECTION_ORIGINAL_FREIGHT_CHANGED');
 return {candidate,state,selection:s};
}
export async function captureOriginalProtectionPayment(tx:RewardBusinessTx,row:Shipment,paymentId:number,proofEventId:number|FullCashOriginalHookPayment) {
 const c=await selected(tx,row);if(!c)return {state:'OFF' as const};
 const cash=typeof proofEventId !== 'number' ? proofEventId : null;
 if(cash){if(cash.paymentId!==paymentId)deny('PROTECTION_ORIGINAL_CASH_PAYMENT_REQUIRED');await readFullCashOriginalHookAuthority(tx,row,cash);}
 const [p]=await tx.select().from(payments).where(eq(payments.id,paymentId)).for('update');
 let sourceEventId:string;
 if(cash){
  if(!p||p.relatedId!==row.id||p.relatedType!=='shipment'||p.userId!==row.userId||p.status!=='paid'||!p.paymentDate||p.paymentDate.getTime()!==cash.occurredAt.getTime())deny('PROTECTION_ORIGINAL_CASH_PAYMENT_REQUIRED');
  sourceEventId=`protection_freight_cash_${cash.cashOperationId}`;
 }else{
 if(typeof proofEventId!=='number')deny('PROTECTION_ORIGINAL_APPROVED_PAYMENT_REQUIRED');
 const [proof]=await tx.select().from(paymentProofEvents).where(eq(paymentProofEvents.id,proofEventId));
 if(!p||p.relatedId!==row.id||p.relatedType!=='shipment'||p.userId!==row.userId||p.status!=='paid'||!p.paymentDate||!proof||proof.shipmentId!==row.id||proof.eventType!=='APPROVED'||proof.createdAt.getTime()!==p.paymentDate.getTime())deny('PROTECTION_ORIGINAL_APPROVED_PAYMENT_REQUIRED');
 sourceEventId=`protection_freight_${proof.id}`;
 }
 if(!p?.paymentDate)deny('PROTECTION_ORIGINAL_APPROVED_PAYMENT_REQUIRED');
 const event={sourceEventId,selectionId:c.selection.id,occurredAt:p.paymentDate.toISOString(),kind:'FREIGHT_PAYMENT' as const,causeId:`payment_${p.id}`,paymentEventId:sourceEventId,units:c.selection.freight.units.filter(u=>u.cashFreightCents>0).map(u=>({unitId:u.unitId,cashCents:u.cashFreightCents})),serviceFeeCents:0,caseId:null};
 return recordProtectionFinancialEvent(c.candidate,sourceEventId,{resolve:async()=>event});
}
/** Exact original full-remainder only. Partial unit allocation has no approved adapter and fails closed. */
export async function captureOriginalProtectionRefund(tx:RewardBusinessTx,row:Shipment,paymentId:number,intent:RefundIntent) {
 const c=await selected(tx,row);if(!c)return {state:'OFF' as const};
 const [p]=await tx.select().from(payments).where(eq(payments.id,paymentId)).for('update');
 if(!p||p.userId!==row.userId||p.relatedId!==row.id)deny('PROTECTION_ORIGINAL_REFUND_REQUIRED');
 const saved=readPaymentRefundJournal(p).intents.find(i=>i.operationKey===intent.operationKey);
 if(!saved||saved.requestHash!==intent.requestHash||saved.state!==intent.state)deny('PROTECTION_PERSISTED_REFUND_INTENT_REQUIRED');
 const split=readShipmentRewardSplit(row),paid=c.state.financialEvents.find(e=>e.selectionId===c.selection.id&&e.kind==='FREIGHT_PAYMENT');
 if(!paid||!split||saved.mainMoneyCents!==split.mainShippingMoneyCents||saved.priorMainMoneyCents!==0)deny('PROTECTION_TRUSTED_PARTIAL_UNIT_ALLOCATION_REQUIRED');
 const causeId=`refund_${saved.requestHash}`,units=paid.units;
 if(saved.state==='UNKNOWN')return {state:'RESERVATION_RETAINED' as const};
 const kind=saved.state==='DISPATCHING'?'REFUND_RESERVED':saved.state==='SUCCESS'?'REFUND_CONFIRMED':'REFUND_RELEASED';
 const sourceEventId=`protection_${kind.toLowerCase()}_${saved.requestHash}`;
 return recordProtectionFinancialEvent(c.candidate,sourceEventId,{resolve:async()=>({sourceEventId,selectionId:c.selection.id,occurredAt:saved.completedAt??saved.reservedAt,kind,causeId,paymentEventId:paid.sourceEventId,units,serviceFeeCents:0,caseId:null})});
}
export async function captureOriginalProtectionCancellation(tx:RewardBusinessTx,row:Shipment,eventId:number) {
 const id=originalProtectionSelection(row);if(!id)return {state:'OFF' as const};
 const [original]=await tx.select().from(shipmentStatusEvents).where(eq(shipmentStatusEvents.id,eventId));
 if(!original||original.shipmentId!==row.id||original.status!=='CANCELLED')deny('PROTECTION_ORIGINAL_CANCEL_EVENT_REQUIRED');
 const candidate=await protectionCandidateTransaction(tx),sourceEventId=`protection_cancel_${eventId}`;
 return recordProtectionFinancialEvent(candidate,sourceEventId,{resolve:async()=>({sourceEventId,selectionId:id,occurredAt:original.createdAt.toISOString(),kind:'CANCELLED',causeId:`cancel_${eventId}`,paymentEventId:null,units:[],serviceFeeCents:0,caseId:null})});
}
