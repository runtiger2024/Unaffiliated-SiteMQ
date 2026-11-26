import { z } from "zod";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, createRateLimitedProtectedProcedure } from "../_core/trpc";
import { getPaymentById } from "../db";
import { createPaymentRefundService, originalPaymentRefundDependencies, readPaymentRefundJournal, type PaymentRefundDependencies, type RefundContext } from "../services/paymentRefund";
import { approveOriginalPartialRefund, assertActiveFinanceAdmin, originalRefundUnitBalances, refundApprovalSnapshot } from "../services/paymentRefundCompletion";
import { evidenceHash, matchOriginalRefundObservation, queryOriginalCredit, type TrustedCreditSnapshot } from "../services/ecpayRefundQuery";
const key=z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),cents=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const paymentInput=z.object({paymentId:z.number().int().positive()}).strict();
export const refundApprovalInput=paymentInput.extend({operationKey:key,expectedShipmentRevision:z.number().int().positive(),amountMoneyCents:cents.positive(),mainMoneyCents:cents,evidenceReference:z.string().trim().min(2).max(2000),units:z.array(z.object({unitId:z.string().min(1).max(128),cashCents:cents.positive()}).strict()).max(200)}).strict();
export const refundQueryInput=paymentInput.extend({refundOperationKey:key,operationKey:key}).strict();
export const refundConfirmInput=paymentInput.extend({refundOperationKey:key,operationKey:key,observationReference:z.string().min(1).max(128),acknowledgeNotBankSettlement:z.literal(true)}).strict();
export const refundCompletionReceiptInput=paymentInput.extend({kind:z.enum(["APPROVAL","QUERY","CONFIRM"]),operationKey:key}).strict();
export interface RefundCompletionConfiguration { dependencies?:PaymentRefundDependencies; query?:typeof queryOriginalCredit; routing?:typeof getPaymentById }
export function createPaymentRefundCompletionRouter(configuration:RefundCompletionConfiguration={}) {
  const deps=configuration.dependencies??originalPaymentRefundDependencies,query=configuration.query??queryOriginalCredit,routing=configuration.routing??(id=>getPaymentById(id));
  async function locked<T>(id:number,adminId:number,fn:(c:RefundContext)=>Promise<T>) {
    const p=await routing(id);if(!p)throw new TRPCError({code:"NOT_FOUND",message:"找不到原付款紀錄。"});
    return deps.transaction(id,p.userId,async c=>{await assertActiveFinanceAdmin(c,adminId);return fn(c);});
  }
  const procedure=createRateLimitedProtectedProcedure("finance-refund-completion",10,60000).use(async({ctx,next})=>{
    if(ctx.user.role!=="admin")throw new TRPCError({code:"FORBIDDEN",message:"需要完整管理員金融權限。"});return next({ctx});
  });
  async function receipt(c:RefundContext,actorId:number,kind:string,operationKey:string,request:unknown,dto:unknown) {
    const hash=evidenceHash(request),at=new Date().toISOString();
    await c.tx!.execute(sql`INSERT INTO payment_refund_admin_receipts(actor_id,kind,operation_key,payment_id,request_hash,dto) VALUES (${actorId},${kind},${operationKey},${c.payment.id},${hash},${JSON.stringify(dto)}::jsonb)`);
    await c.tx!.execute(sql`INSERT INTO payment_refund_admin_audit(actor_id,payment_id,kind,operation_key,evidence_hash,occurred_at) VALUES (${actorId},${c.payment.id},${kind},${operationKey},${hash},${at})`);
  }
  async function replay(c:RefundContext,actorId:number,kind:string,operationKey:string,input:unknown) {
    const old=(await c.tx!.execute(sql`SELECT request_hash,dto FROM payment_refund_admin_receipts WHERE actor_id=${actorId} AND kind=${kind} AND operation_key=${operationKey}`)).rows[0];
    if(old&&old.request_hash!==evidenceHash(input))throw new TRPCError({code:"CONFLICT",message:"原操作識別不能換內容。"});return old?.dto;
  }
  const inner=router({
    adminSnapshot:procedure.input(paymentInput).query(({ctx,input})=>locked(input.paymentId,ctx.user.id,async c=>{
      const intents=readPaymentRefundJournal(c.payment).intents.map(i=>({operationKey:i.operationKey,state:i.state,amountMoneyCents:i.amountMoneyCents,mainMoneyCents:i.mainMoneyCents,reservedAt:i.reservedAt,responseHash:i.responseHash}));
      if(intents.some(i=>["UNKNOWN","DISPATCHING"].includes(i.state)))return {paymentId:c.payment.id,shipmentRevision:c.shipment?.revision??null,intents,remainingMoneyCents:null,remainingMainMoneyCents:null,units:null,approvalAllowed:false};
      const s=refundApprovalSnapshot(c),b=await originalRefundUnitBalances(c);return {paymentId:c.payment.id,shipmentRevision:c.shipment!.revision,intents,remainingMoneyCents:s.paid-s.prior,remainingMainMoneyCents:s.split.mainShippingMoneyCents-s.priorMain,units:b?.units??null,approvalAllowed:true};
    })),
    adminApprovePartial:procedure.input(refundApprovalInput).mutation(({ctx,input})=>locked(input.paymentId,ctx.user.id,c=>approveOriginalPartialRefund(c,ctx.user.id,input))),
    adminQueryUnknown:procedure.input(refundQueryInput).mutation(async({ctx,input})=>{
      const prepared=await locked(input.paymentId,ctx.user.id,async c=>{
        const old=await replay(c,ctx.user.id,"QUERY",input.operationKey,input);if(old)return {old};
        const i=readPaymentRefundJournal(c.payment).intents.find(x=>x.operationKey===input.refundOperationKey);
        if(!i||!["UNKNOWN","DISPATCHING"].includes(i.state))throw new TRPCError({code:"CONFLICT",message:"只查原未知退款，不建立新退款。"});
        return {intent:i,identity:{merchantTradeNo:i.merchantTradeNo,tradeNo:i.providerTradeNo,paidMoneyCents:i.paidMoneyCents,callback:(c.payment.ecpayResponse as any)?.originalProviderResponse??c.payment.ecpayResponse}};
      });
      if("old" in prepared)return prepared.old;
      let snapshot:TrustedCreditSnapshot|null=null;try{snapshot=await query(prepared.identity);}catch{/* audited unavailable observation remains UNKNOWN, not FAILED */}
      return locked(input.paymentId,ctx.user.id,async c=>{
        const old=await replay(c,ctx.user.id,"QUERY",input.operationKey,input);if(old)return old;
        const i=readPaymentRefundJournal(c.payment).intents.find(x=>x.operationKey===input.refundOperationKey);
        if(!i||i.requestHash!==prepared.intent.requestHash||!(["UNKNOWN","DISPATCHING"].includes(i.state)))throw new TRPCError({code:"CONFLICT",message:"原退款狀態已變更，請重新讀取原收據。"});
        const matching=!!snapshot&&!!i.providerSnapshot&&matchOriginalRefundObservation(i.providerSnapshot,snapshot,i.amountMoneyCents);
        const reference=`refund_query_${evidenceHash({actorId:ctx.user.id,key:input.operationKey})}`,dto={state:"CONFIRMED",kind:"QUERY",operationKey:input.operationKey,reference,paymentId:c.payment.id,refundOperationKey:i.operationKey,refundState:i.state,matching,providerAvailable:!!snapshot,canConfirmAccepted:matching,canRetry:false};
        await c.tx!.execute(sql`INSERT INTO payment_refund_query_observations(reference,payment_id,refund_operation_key,intent_hash,snapshot,matching,observed_by,observed_at) VALUES (${reference},${c.payment.id},${i.operationKey},${i.requestHash},${JSON.stringify(snapshot)}::jsonb,${matching},${ctx.user.id},${new Date().toISOString()})`);
        await receipt(c,ctx.user.id,"QUERY",input.operationKey,input,dto);return dto;
      });
    }),
    adminConfirmAccepted:procedure.input(refundConfirmInput).mutation(({ctx,input})=>locked(input.paymentId,ctx.user.id,async c=>{
      const old=await replay(c,ctx.user.id,"CONFIRM",input.operationKey,input);if(old)return old;
      const i=readPaymentRefundJournal(c.payment).intents.find(x=>x.operationKey===input.refundOperationKey),observation=(await c.tx!.execute(sql`SELECT * FROM payment_refund_query_observations WHERE reference=${input.observationReference} AND payment_id=${c.payment.id} AND refund_operation_key=${input.refundOperationKey}`)).rows[0];
      if(!i||!["UNKNOWN","DISPATCHING"].includes(i.state)||!i.providerSnapshot||!observation||observation.matching!==true||observation.intent_hash!==i.requestHash||!matchOriginalRefundObservation(i.providerSnapshot,observation.snapshot as TrustedCreditSnapshot,i.amountMoneyCents))throw new TRPCError({code:"PRECONDITION_FAILED",message:"原商戶查詢沒有足夠證據，UNKNOWN 仍保留；不能手填成功或失敗。"});
      const observedAt=new Date(String(observation.observed_at)).getTime();
      const wallClock=new Date().getTime();
      if(!Number.isFinite(observedAt)||observedAt>wallClock||wallClock-observedAt>15*60*1000)throw new TRPCError({code:"PRECONDITION_FAILED",message:"查證收據已過期，請重新查原交易；UNKNOWN 不解除、不重送退款。"});
      // finish, exact reversal, candidate reservation, audit and receipt use THIS original TX.
      const service=createPaymentRefundService({...deps,transaction:async(id,owner,work)=>{if(id!==c.payment.id||owner!==c.payment.userId)throw Error("REFUND_CONFIRM_PARENT_MISMATCH");return work(c);}});
      const result=await service.finish(i,{outcome:"SUCCESS",responseHash:evidenceHash(observation.snapshot)}),dto={state:"CONFIRMED",kind:"CONFIRM",operationKey:input.operationKey,paymentId:c.payment.id,refundOperationKey:i.operationKey,result,bankSettlementConfirmed:false};
      await receipt(c,ctx.user.id,"CONFIRM",input.operationKey,input,dto);return dto;
    })),
    adminOperationReceipt:procedure.input(refundCompletionReceiptInput).query(({ctx,input})=>locked(input.paymentId,ctx.user.id,async c=>{
      const row=(await c.tx!.execute(sql`SELECT dto FROM payment_refund_admin_receipts WHERE actor_id=${ctx.user.id} AND kind=${input.kind} AND operation_key=${input.operationKey} AND payment_id=${c.payment.id}`)).rows[0];return (row?.dto??{state:"UNKNOWN",kind:input.kind,operationKey:input.operationKey,canRetry:false}) as {state:"UNKNOWN"|"CONFIRMED";kind:string;operationKey:string};
    })),
  });
  return inner;
}
export const paymentRefundCompletionRouter=createPaymentRefundCompletionRouter();
export const paymentRefundCompletionRoot=router({paymentRefundCompletion:paymentRefundCompletionRouter});
export type PaymentRefundCompletionRootRouter=typeof paymentRefundCompletionRoot;
