import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { isDeepStrictEqual } from "node:util";
import { createHash } from "node:crypto";
import type { RefundContext, RefundIntent } from "./paymentRefund";
import { readPaymentRefundJournal, assertNoUnresolvedPaymentRefund } from "./paymentRefund";
import { readShipmentRewardSplit, exactRewardMoneyCents } from "./agentRewardBusinessBridge";
import { resolveOriginalProtectionFreight, originalProtectionSelection } from "./transportProtectionOriginalBridge";
import { protectionCandidateTransaction } from "./transportProtectionCandidateStore";
import { recordProtectionFinancialEvent } from "./transportProtectionCandidate";
export interface RefundUnitAllocation { unitId:string; cashCents:number }
export interface PartialRefundApproval { operationKey:string; paymentId:number; expectedShipmentRevision:number; amountMoneyCents:number; mainMoneyCents:number; evidenceReference:string; units:RefundUnitAllocation[] }
const digest=(x:unknown)=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
function deny(m:string):never {throw new TRPCError({code:"PRECONDITION_FAILED",message:m});}
function money(n:number) {if(!Number.isSafeInteger(n)||n<0)deny("REFUND_APPROVAL_EXACT_CENTS_REQUIRED");return n;}
export async function assertActiveFinanceAdmin(c:RefundContext,adminId:number) {
  if(!c.tx)deny("REFUND_ORIGINAL_TX_REQUIRED");
  const rows=(await c.tx.execute(sql`SELECT id,role,"isActive" FROM users WHERE id=${adminId} FOR SHARE`)).rows;
  if(rows.length!==1||rows[0].role!=="admin"||rows[0].isActive!==true)throw new TRPCError({code:"FORBIDDEN",message:"需要目前仍有效的完整管理員，倉庫或其他職務不能批准退款。"});
}
export async function originalRefundUnitBalances(c:RefundContext) {
  if(!c.shipment||!c.tx||!originalProtectionSelection(c.shipment))return null;
  const tx=await protectionCandidateTransaction(c.tx as Parameters<typeof protectionCandidateTransaction>[0]),state=await tx.readState(),selection=state.selections.find(s=>s.id===originalProtectionSelection(c.shipment!));
  if(!selection||selection.ownerId!==c.payment.userId||selection.shipmentId!==`shipment_${c.shipment.id}`)deny("REFUND_ORIGINAL_SELECTION_REQUIRED");
  const original=await resolveOriginalProtectionFreight(c.tx as Parameters<typeof resolveOriginalProtectionFreight>[0],c.shipment);
  if(!original||!isDeepStrictEqual(original,selection.freight))deny("REFUND_ORIGINAL_FINAL_UNIT_SOURCE_REQUIRED");
  const paid=state.financialEvents.filter(e=>e.selectionId===selection.id&&e.kind==="FREIGHT_PAYMENT");if(paid.length!==1)deny("REFUND_ORIGINAL_FREIGHT_PAYMENT_REQUIRED");
  const units=selection.freight.units.map(u=>{
    const events=state.financialEvents.filter(e=>e.selectionId===selection.id);
    const sum=(kind:string)=>events.filter(e=>e.kind===kind).reduce((n,e)=>money(n+e.units.filter(x=>x.unitId===u.unitId).reduce((a,x)=>money(a+x.cashCents),0)),0);
    const reserved=events.filter(e=>e.kind==="REFUND_RESERVED"&&!events.some(x=>["REFUND_CONFIRMED","REFUND_RELEASED"].includes(x.kind)&&x.causeId===e.causeId)).reduce((n,e)=>n+e.units.filter(x=>x.unitId===u.unitId).reduce((a,x)=>a+x.cashCents,0),0);
    const caseReserved=state.cases.filter(x=>x.selectionId===selection.id).reduce((n,x)=>n+x.reserved.filter(v=>v.unitId===u.unitId).reduce((a,v)=>a+v.cashCents,0),0);
    const paidCents=sum("FREIGHT_PAYMENT"),remaining=paidCents-sum("REFUND_CONFIRMED")-sum("COMPENSATION_CONFIRMED")-reserved-caseReserved;
    if(paidCents!==u.cashFreightCents||remaining<0)deny("REFUND_FINAL_UNIT_BALANCE_INVALID");
    return {unitId:u.unitId,cashCents:remaining};
  });
  return {tx,state,selection,paid:paid[0],units};
}
export function validateApprovedUnits(input:RefundUnitAllocation[],available:RefundUnitAllocation[]|null,main:number):RefundUnitAllocation[] {
  if(!available){if(input.length)deny("REFUND_FINAL_UNITS_NOT_APPLICABLE");return [];}
  if(new Set(input.map(x=>x.unitId)).size!==input.length||input.some(x=>!available.some(a=>a.unitId===x.unitId)||money(x.cashCents)===0))deny("REFUND_ILLEGAL_OR_DUPLICATE_FINAL_UNIT");
  if(input.reduce((n,x)=>money(n+x.cashCents),0)!==main)deny("REFUND_FINAL_UNIT_AGGREGATE_MISMATCH");
  for(const x of input)if(x.cashCents>available.find(a=>a.unitId===x.unitId)!.cashCents)deny("REFUND_FINAL_UNIT_REMAINING_EXCEEDED");
  return input.map(x=>({...x})).sort((a,b)=>a.unitId.localeCompare(b.unitId));
}
export function refundApprovalSnapshot(c:RefundContext) {
  const p=c.payment,s=c.shipment;if(!s||p.status!=="paid"||p.paymentMethod!=="credit_card"||p.paymentGateway!==null&&p.paymentGateway!=="ecpay"||!p.merchantTradeNo||!p.ecpayTradeNo||!(p.paymentDate instanceof Date)||p.paymentDate>new Date())deny("REFUND_APPROVAL_CONFIRMED_CREDIT_REQUIRED");
  assertNoUnresolvedPaymentRefund(p);
  const split=readShipmentRewardSplit(s),paid=exactRewardMoneyCents(p.amount),prior=exactRewardMoneyCents(p.refundAmount??"0"),success=readPaymentRefundJournal(p).intents.filter(i=>i.state==="SUCCESS"),priorMain=success.reduce((n,i)=>n+(i.mainMoneyCents??0),0);
  if(!split||split.totalMoneyCents+exactRewardMoneyCents(s.paymentSurcharge??"0")!==paid||success.some(i=>i.mainMoneyCents===null)||success.reduce((n,i)=>n+i.amountMoneyCents,0)!==prior)deny("REFUND_APPROVAL_TRUSTED_SPLIT_HISTORY_REQUIRED");
  return {paid,prior,priorMain,split};
}
export async function approveOriginalPartialRefund(c:RefundContext,adminId:number,input:PartialRefundApproval) {
  await assertActiveFinanceAdmin(c,adminId);
  const requestHash=digest(input),old=(await c.tx!.execute(sql`SELECT request_hash,dto FROM payment_refund_admin_receipts WHERE actor_id=${adminId} AND kind='APPROVAL' AND operation_key=${input.operationKey}`)).rows[0];
  if(old){if(old.request_hash!==requestHash)deny("REFUND_APPROVAL_KEY_PAYLOAD_MISMATCH");return old.dto;}
  const {paid,prior,priorMain,split}=refundApprovalSnapshot(c);
  const amount=money(input.amountMoneyCents),main=money(input.mainMoneyCents);
  if(input.paymentId!==c.payment.id||input.expectedShipmentRevision!==c.shipment!.revision||!amount||amount%100||amount>=paid-prior||main>amount||main+priorMain>split.mainShippingMoneyCents||prior-priorMain+amount-main>paid-split.mainShippingMoneyCents)deny("REFUND_APPROVAL_ORIGINAL_REMAINING_EXCEEDED");
  const b=await originalRefundUnitBalances(c),units=validateApprovedUnits(input.units,b?.units??null,main);
  const reference=`refund_approval_${digest({adminId,operationKey:input.operationKey})}`,at=new Date().toISOString();
  await c.tx!.execute(sql`INSERT INTO payment_refund_decisions(reference,payment_id,shipment_id,owner_id,approved_by,shipment_revision,amount_money_cents,main_money_cents,prior_refunded_money_cents,evidence_reference,approved_at) VALUES (${reference},${c.payment.id},${c.shipment!.id},${c.payment.userId},${adminId},${c.shipment!.revision},${amount},${main},${prior},${input.evidenceReference},${at})`);
  await c.tx!.execute(sql`INSERT INTO payment_refund_decision_units(reference,allocations,freight_source) VALUES (${reference},${JSON.stringify(units)}::jsonb,${b?.selection.freight.sourceEventId??null})`);
  const dto={state:"CONFIRMED",kind:"APPROVAL",operationKey:input.operationKey,reference,committedAt:at,paymentId:c.payment.id,units,canDispatch:false};
  await c.tx!.execute(sql`INSERT INTO payment_refund_admin_receipts(actor_id,kind,operation_key,payment_id,request_hash,dto) VALUES (${adminId},'APPROVAL',${input.operationKey},${c.payment.id},${requestHash},${JSON.stringify(dto)}::jsonb)`);
  await c.tx!.execute(sql`INSERT INTO payment_refund_admin_audit(actor_id,payment_id,kind,operation_key,evidence_hash,occurred_at) VALUES (${adminId},${c.payment.id},'APPROVAL',${input.operationKey},${requestHash},${at})`);
  return dto;
}
/** Financial-module hook for 15: original parent/payment TX, never modifies protection source.
 * Full remainder uses exact per-original-unit residual; partial requires admin immutable units. */
export async function captureApprovedOriginalProtectionRefund(c:RefundContext,intent:RefundIntent) {
  if(!c.shipment||!originalProtectionSelection(c.shipment))return {state:"OFF"};
  const b=await originalRefundUnitBalancesForResult(c,intent);if(!b)deny("REFUND_ORIGINAL_SELECTION_REQUIRED");
  const saved=readPaymentRefundJournal(c.payment).intents.find(i=>i.operationKey===intent.operationKey);
  // save() updates the locked row; its in-memory context need not have the new JSON yet.
  if(!saved||!isDeepStrictEqual(saved,intent))deny("REFUND_PERSISTED_INTENT_MISMATCH");
  if(intent.mainMoneyCents===0&&intent.finalUnitAllocations?.length===0)return {state:"NO_PRIMARY_FREIGHT_REFUNDED"};
  if(intent.state==="UNKNOWN")return {state:"RESERVATION_RETAINED"};
  const causeId=`refund_${intent.requestHash}`,kind=intent.state==="DISPATCHING"?"REFUND_RESERVED":intent.state==="SUCCESS"?"REFUND_CONFIRMED":"REFUND_RELEASED";
  const sourceEventId=`protection_${kind.toLowerCase()}_${intent.requestHash}`;
  return recordProtectionFinancialEvent(b.tx,sourceEventId,{resolve:async()=>({sourceEventId,selectionId:b.selection.id,occurredAt:intent.completedAt??intent.reservedAt,kind,causeId,paymentEventId:b.paid.sourceEventId,units:intent.finalUnitAllocations??[],serviceFeeCents:0,caseId:null})});
}
async function originalRefundUnitBalancesForResult(c:RefundContext,intent:RefundIntent) {
  // Reuse original authority without subtracting this operation twice at completion.
  const tx=await protectionCandidateTransaction(c.tx! as Parameters<typeof protectionCandidateTransaction>[0]),state=await tx.readState(),selection=state.selections.find(x=>x.id===originalProtectionSelection(c.shipment!));
  if(!selection||selection.ownerId!==c.payment.userId||!isDeepStrictEqual(await resolveOriginalProtectionFreight(c.tx! as Parameters<typeof resolveOriginalProtectionFreight>[0],c.shipment!),selection.freight))deny("REFUND_ORIGINAL_FINAL_UNIT_SOURCE_REQUIRED");
  const paid=state.financialEvents.find(e=>e.selectionId===selection.id&&e.kind==="FREIGHT_PAYMENT");if(!paid||!intent.finalUnitAllocations)deny("REFUND_TRUSTED_FINAL_UNIT_ALLOCATION_REQUIRED");
  if(intent.finalUnitAllocations.reduce((n,u)=>money(n+u.cashCents),0)!==intent.mainMoneyCents)deny("REFUND_FINAL_UNIT_AGGREGATE_MISMATCH");
  return {tx,state,selection,paid};
}
