import { UiText } from "@/components/UiText";
import { readOriginalReceipt } from "@/hooks/useAutomaticReconciliation";
import { getWebSession, isCurrentWebSession, type WebSession } from "@/lib/v402W0/session";
import { saveOperationIndex, loadDirectReceiptIndex, clearDirectReceiptIndex, type DirectReceiptLookup } from "@/lib/operationFeedback";
import type { MallPaymentDTO } from "@shared/mall";
import { proofKeySchema } from "@shared/paymentProof";
export type WMProofReceipt = {state:"unconfirmed"}|{state:"confirmed";proofEventId:number;eventType:string;confirmedAt:string};
export type WMProofAction = "SUBMITTED"|"APPROVED"|"REJECTED";
export function proofConditions(payment:MallPaymentDTO){if(!Number.isSafeInteger(payment.orderRevision)||payment.orderRevision!<1||!(payment.proofEventId===null||Number.isSafeInteger(payment.proofEventId)&&payment.proofEventId!>0))throw new Error("請重新取得付款資料後再操作");return {expectedOrderRevision:payment.orderRevision!,expectedProofEventId:payment.proofEventId!};}
/** A receipt is evidence for this actor's original key/event, never a fabricated mutation outcome. */
export function validProofReceipt(receipt:WMProofReceipt|null,action:WMProofAction){return receipt?.state==="confirmed"&&receipt.eventType===action&&Number.isSafeInteger(receipt.proofEventId)&&receipt.proofEventId>0&&typeof receipt.confirmedAt==="string"&&Number.isFinite(Date.parse(receipt.confirmedAt));}
export function createProofAttempt(payment:MallPaymentDTO,scope:WebSession=getWebSession(),key:string=globalThis.crypto.randomUUID(),action:WMProofAction="SUBMITTED",resumed=false){
 const expected=proofConditions(payment);proofKeySchema.parse(key);let state:"not_sent"|"submitting"|"succeeded"|"unknown"|"checking"=resumed?"unknown":"not_sent";let alive=true;let flight=false;
 const lookup:DirectReceiptLookup=action==="SUBMITTED"?{kind:"mall_proof",paymentId:payment.id,key,action}:{kind:"mall_review",paymentId:payment.id,key,action};
 const current=()=>alive&&isCurrentWebSession(scope);
 const complete=()=>{state="succeeded";if(scope.accountId!==null)clearDirectReceiptIndex(scope.accountId,lookup);};
 return {key,expected,action,get state(){return current()?state:"not_sent" as const;},invalidate(){alive=false;},
  async dispatch<T extends MallPaymentDTO>(write:(key:string,conditions:{expectedOrderRevision:number;expectedProofEventId:number|null})=>Promise<T>){if(!current()||state!=="not_sent")return null;if(scope.accountId===null||!saveOperationIndex(scope.accountId,lookup))return null;state="submitting";try{const result=await write(key,expected);if(!current())return null;const operation=result.operation;const valid=result.id===payment.id&&result.orderId===payment.orderId&&(operation?.outcome==="APPLIED"||operation?.outcome==="REPLAYED")&&Number.isSafeInteger(result.orderRevision)&&result.orderRevision!>0;if(valid)complete();else state="unknown";return valid?result:null;}catch{if(current())state="unknown";return null;}},
  async confirm(read:(input:{paymentId:number;key:string})=>Promise<WMProofReceipt>){if(!current()||flight||state!=="unknown")return null;flight=true;state="checking";try{const result=await readOriginalReceipt(()=>read({paymentId:payment.id,key}));if(!current())return null;if(validProofReceipt(result,action))complete();else state="unknown";return result;}catch{if(current())state="unknown";return null;}finally{flight=false;}}
 };
}
/** Cold recovery reads only the existing OP index. No payload, automatic GET or dispatch. */
export function recoverProofAttempt(payment:MallPaymentDTO,kind:"mall_proof"|"mall_review",scope:WebSession=getWebSession()){
 try{const saved=scope.accountId===null?null:loadDirectReceiptIndex(scope.accountId,kind,payment.id);if(!saved)return {attempt:null,blocked:false};if(saved.kind!=="mall_proof"&&saved.kind!=="mall_review")throw new Error("索引類別不符");return {attempt:createProofAttempt(payment,scope,saved.key,saved.action,true),blocked:false};}
 catch{return {attempt:null,blocked:true};}
}
export function PaymentProofHistory({payment}:{payment:MallPaymentDTO}){const review=payment.proofReview??payment.reviewProgress;return review?<section className="space-y-2" aria-label="憑證處理歷程"><p>{review.displayState==="APPROVED"?"已核款":review.displayState==="WAITING_REVIEW"||review.displayState==="REVIEWING"?"憑證已收件，等待核對":review.displayState==="UNREADABLE"?"憑證無法辨識，請補傳":review.displayState==="DETAIL_MISMATCH"?"轉帳資料需核對，請補傳":"請依目前付款狀態辦理"}</p>{review.customerReason&&<p>補傳說明：{review.customerReason}</p>}<ol>{review.history.map(event=><li key={event.id}>{event.eventType==="SUBMITTED"?"已提交憑證":event.eventType==="REJECTED"?"請補傳憑證":event.eventType==="APPROVED"?"已核款":"付款資料已更新"}・{event.createdAt?new Date(event.createdAt).toLocaleString("zh-TW",{timeZone:"Asia/Taipei"}):"時間未提供"}{event.customerReason&&<p>{event.customerReason}</p>}</li>)}</ol></section>:<p><UiText id="copy.a3beb72c577a07d77acc" fallback={"憑證歷程未提供，請重新取得付款資料。"} /></p>;}
