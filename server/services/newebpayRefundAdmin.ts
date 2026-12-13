import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { adminRoleAssignments, adminRoles, invoiceAllowances, payments, users, type Invoice, type Shipment } from "../../drizzle/schema";
import type { AdminShipmentRefundView, CheckAdminShipmentRefundInput, RefundAdminShipmentPaymentInput } from "../../shared/shipmentRefund";
import { unitsDecimal } from "../../shared/mallV397Pricing";
import { getPaymentById, withTransaction } from "../db";
import { ENV } from "../_core/env";
import { lockShipmentRow, type ShipmentTx } from "./shipmentCompletion";
import { staffScope } from "./shipmentCancellation";
import { latestCancellation, readCancellationEventsTx, shipmentInvoiceState, confirmedShipmentCancellationVoid, object } from "./shipmentCancellationFence";
import { createPaymentRefundService, originalPaymentRefundDependencies, readPaymentRefundJournal, type PaymentRefundDependencies, type RefundContext } from "./paymentRefund";
import { exactRewardMoneyCents } from "./agentRewardBusinessBridge";
import { queryOriginalNewebpayCredit, refundOriginalNewebpayCredit } from "./newebpay";
import { matchNewebpayRefundCompletion, newebpayRefundHash, selectNewebpayRefundAction, type NewebpayRefundIdentity, type NewebpayRefundSnapshot } from "./newebpayRefund";

function deny(message:string,code:"FORBIDDEN"|"CONFLICT"|"BAD_REQUEST"="CONFLICT"):never {throw new TRPCError({code,message});}
const decimal=(n:number)=>unitsDecimal(BigInt(n),2);
function money(v:string) {if(typeof v!=="string" || !/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(v))return deny("退款金額必須是精確金額","BAD_REQUEST");return exactRewardMoneyCents(v);}
function id(n:number) {if(!Number.isSafeInteger(n)||n<1)deny("原單識別無效","BAD_REQUEST");}
const physical=(s:Shipment)=>!!(s.completedAt||s.deliveredAt||s.loadingDate||s.containerDate||s.trackingNumberTW);

/** Original parent and invoice rows are already locked. A status label never authorizes a refund. */
export async function cancelledOriginalNewebpayRefundReady(tx:ShipmentTx,s:Shipment,ledger:Invoice[]):Promise<boolean> {
  if(s.status!=="CANCELLED" || physical(s))return false;
  const current=latestCancellation(await readCancellationEventsTx(tx,s.id));
  if(!current || current.journal.state!=="CANCELLED" || current.journal.decision!=="APPROVE" || current.journal.paid!==true || current.journal.actorRole!=="STAFF" || current.event.userId!==s.userId || current.event.shipmentId!==s.id || current.event.actorUserId!==current.journal.actorId)return false;
  const state=shipmentInvoiceState(s,ledger);
  if(state==="NONE")return true;
  if(state!=="VOIDED" || ledger.length!==1)return false;
  const i=ledger[0],p=object(object(i.amegoResponse).shipmentCancellationVoidV1);
  if(i.userId!==s.userId || i.shipmentId!==s.id || i.orderId!==`SH-${s.shipmentNo}` || i.id!==current.journal.invoiceId || p.id!==current.journal.voidId || p.merchantIdentity!==current.journal.merchantIdentity || !confirmedShipmentCancellationVoid(i,current.journal.requestKey))return false;
  const allowances=await tx.select().from(invoiceAllowances).where(eq(invoiceAllowances.invoiceId,i.id)).for("update");
  return !allowances.some(a=>a.status!=="voided");
}

/** Active full administrator authority is persistent, never caller role or shipment permission alone. */
export async function authorizeNewebpayRefundAdmin(tx:ShipmentTx,s:Shipment,staffId:number) {
  id(staffId);
  const scope=await staffScope(tx,staffId);
  if(scope && (s.warehouseId===null || !scope.has(s.warehouseId)))deny("無退款權限：原單不在職務範圍","FORBIDDEN");
  const [u]=await tx.select().from(users).where(eq(users.id,staffId)).for("share");
  if(!u?.isActive)deny("無退款權限：帳號已停用","FORBIDDEN");
  if(u.role==="admin" || !!u.email && !!ENV.adminEmail && u.email===ENV.adminEmail || u.permissions?.includes("super_admin"))return;
  const assignments=await tx.select().from(adminRoleAssignments).where(eq(adminRoleAssignments.userId,staffId)).orderBy(asc(adminRoleAssignments.id)).for("share");
  const roleIds=assignments.map(a=>a.roleId);
  const roles=roleIds.length?await tx.select().from(adminRoles).where(inArray(adminRoles.id,roleIds)).orderBy(asc(adminRoles.id)).for("share"):[];
  if(!roles.some(r=>r.isActive && r.permissions.includes("super_admin")))deny("無退款權限：僅完整管理員可原路退款","FORBIDDEN");
}
interface AdminRefundDependencies {
  refund:PaymentRefundDependencies;
  route:(shipmentId:number,staffId:number)=>Promise<{paymentId:number;ownerId:number}|null>;
  authorize:(c:RefundContext,staffId:number)=>Promise<void>;
  query:typeof queryOriginalNewebpayCredit;
  dispatch:typeof refundOriginalNewebpayCredit;
}
function defaults():AdminRefundDependencies {return {
  refund:originalPaymentRefundDependencies,
  async route(shipmentId,staffId) {
    return withTransaction(async(tx:ShipmentTx)=>{
      const s=await lockShipmentRow(tx,shipmentId);await authorizeNewebpayRefundAdmin(tx,s,staffId);
      const rows=await tx.select().from(payments).where(and(eq(payments.relatedType,"shipment"),eq(payments.relatedId,shipmentId))).orderBy(asc(payments.id)).for("update");
      if(rows.length!==1)return null;
      return {paymentId:rows[0].id,ownerId:rows[0].userId};
    });
  },
  async authorize(c,staffId){if(!c.tx||!c.shipment)deny("退款必須鎖定原集運單");await authorizeNewebpayRefundAdmin(c.tx,c.shipment,staffId);},
  query:queryOriginalNewebpayCredit,dispatch:refundOriginalNewebpayCredit,
};}
function identity(c:RefundContext):NewebpayRefundIdentity {
  const p=c.payment;
  if(p.paymentGateway!=="newebpay" || !["credit_card","newebpay_credit"].includes(p.paymentMethod) || !p.merchantTradeNo || !p.newebpayTradeNo)deny("目前管理退款僅支援原藍新信用卡");
  return {merchantTradeNo:p.merchantTradeNo,tradeNo:p.newebpayTradeNo,paidMoneyCents:exactRewardMoneyCents(p.amount)};
}
export function createNewebpayRefundAdminService(d:AdminRefundDependencies) {
  async function locked<T>(shipmentId:number,paymentId:number,ownerId:number,staffId:number,run:(c:RefundContext)=>Promise<T>) {
    return d.refund.transaction(paymentId,ownerId,async c=>{await d.authorize(c,staffId);if(c.shipment?.id!==shipmentId || c.payment.relatedId!==shipmentId || c.payment.relatedType!=="shipment")deny("原單原款身份已變動");return run(c);});
  }
  async function routing(shipmentId:number,staffId:number) {id(shipmentId);id(staffId);return d.route(shipmentId,staffId);}
  function view(c:RefundContext,quote:NewebpayRefundSnapshot|null=null):AdminShipmentRefundView {
    const p=c.payment,s=c.shipment!,paid=exactRewardMoneyCents(p.amount),refunded=exactRewardMoneyCents(p.refundAmount??"0"),journal=readPaymentRefundJournal(p),last=journal.intents.at(-1);
    let state:AdminShipmentRefundView["state"]=last?.state==="SUCCESS" || p.status==="refunded"?"REFUNDED":last?.state==="DISPATCHING"?"PROCESSING":last?.state==="UNKNOWN"?"UNKNOWN":last?.state==="FAILED"?"FAILED":"NOT_REQUESTED";
    let reason:string|null=null,action:string|null=null;
    const supported=p.paymentGateway==="newebpay"&&["credit_card","newebpay_credit"].includes(p.paymentMethod)&&!!p.newebpayTradeNo&&!!p.merchantTradeNo;
    if(!supported){state="UNAVAILABLE";reason="原付款不是可處理的藍新信用卡；其他付款沿既有財務程序。";}
    else if(["PROCESSING","UNKNOWN"].includes(state))reason="原退款結果待核對，只可查詢原交易，不可重送。";
    else if(state!=="REFUNDED") {
      if(p.status!=="paid" || !(p.paymentDate instanceof Date) || !Number.isFinite(p.paymentDate.getTime()) || p.paymentDate>new Date())reason="原付款尚未確認成功。";
      else if(!c.cancelledOriginalRefundReady)reason="須先完成原單核准取消及原發票確認作廢。";
      else if(!quote)reason="原交易查證暫不可用，請重新查詢；未送出退款。";
      else {try{action=selectNewebpayRefundAction(quote,paid-refunded,refunded);}catch{reason="原交易尚非可退狀態或可退餘額不符；請查核藍新原款。";}}
    }
    return {shipmentId:s.id,shipmentNo:s.shipmentNo??"",revision:s.revision,paymentId:p.id,gateway:p.paymentGateway,paidAmount:decimal(paid),refundedAmount:decimal(refunded),remainingAmount:decimal(Math.max(0,paid-refunded)),state,canRefund:supported&&!last&&!!action&&!reason,canCheck:supported,blockReason:reason,operationKey:last?.operationKey??null,methodLabel:action==="CANCEL_AUTHORIZATION" || last?.newebpayRefund?.action==="CANCEL_AUTHORIZATION"?"藍新信用卡退授權":"藍新信用卡原路退刷"};
  }
  async function read(shipmentId:number,staffId:number):Promise<AdminShipmentRefundView> {
    const route=await routing(shipmentId,staffId);
    if(!route)return {shipmentId,shipmentNo:"",revision:0,paymentId:null,gateway:null,paidAmount:"0.00",refundedAmount:"0.00",remainingAmount:"0.00",state:"UNAVAILABLE",canRefund:false,canCheck:false,blockReason:"原單須有唯一原付款，請財務核對。",operationKey:null,methodLabel:"原路退款"};
    const initial=await locked(shipmentId,route.paymentId,route.ownerId,staffId,async c=>({dto:view(c),identity:c.payment.paymentGateway==="newebpay"&&["credit_card","newebpay_credit"].includes(c.payment.paymentMethod)?identity(c):null}));
    if(!initial.identity || ["PROCESSING","UNKNOWN","REFUNDED"].includes(initial.dto.state))return initial.dto;
    let quote:NewebpayRefundSnapshot|null=null;try{quote=await d.query(initial.identity);}catch{/* safe unavailable */}
    return locked(shipmentId,route.paymentId,route.ownerId,staffId,async c=>view(c,quote));
  }
  async function refund(input:RefundAdminShipmentPaymentInput,staffId:number) {
    id(input.paymentId);if(input.confirmed!==true || !/^[A-Za-z0-9_-]{16,128}$/.test(input.operationKey))deny("請明確確認原路退款及原操作識別","BAD_REQUEST");
    const amount=money(input.amount),prior=money(input.expectedRefundedAmount);
    if(amount<=0 || amount%100)deny("藍新退款必須為正整數台幣","BAD_REQUEST");
    const route=await routing(input.shipmentId,staffId);if(!route||route.paymentId!==input.paymentId)deny("原付款身份不一致");
    const deps:PaymentRefundDependencies={...d.refund,queryOriginal:undefined,
      transaction:(paymentId,ownerId,work)=>locked(input.shipmentId,paymentId,ownerId,staffId,work),
      newebpay:{actorId:staffId,expectedRevision:input.expectedRevision,expectedRefundedMoneyCents:prior,authorize:async c=>{
        await d.authorize(c,staffId);identity(c);
        const intents=readPaymentRefundJournal(c.payment).intents,old=intents.find(i=>i.operationKey===input.operationKey);
        if(old && (old.newebpayRefund?.actorId!==staffId || old.amountMoneyCents!==amount || old.priorRefundedMoneyCents!==prior))deny("原退款識別不能換內容或管理員");
        if(!old && intents.length)deny("已有原退款意圖，只可查詢原退款");
      },query:d.query},
      dispatch:async i=>{if(!i.newebpayRefund)deny("缺少原退款保留證據");const r=await d.dispatch({merchantTradeNo:i.merchantTradeNo,tradeNo:i.providerTradeNo,paidMoneyCents:i.paidMoneyCents},i.amountMoneyCents,i.newebpayRefund);return {...r,newebpaySnapshot:r.snapshot};},
    };
    await createPaymentRefundService(deps).refund({paymentId:input.paymentId,amount:amount/100,operationKey:input.operationKey},route.ownerId);
    return locked(input.shipmentId,route.paymentId,route.ownerId,staffId,async c=>view(c));
  }
  async function check(input:CheckAdminShipmentRefundInput,staffId:number) {
    if(input.operationKey!==undefined && !/^[A-Za-z0-9_-]{16,128}$/.test(input.operationKey))deny("原退款操作識別無效","BAD_REQUEST");
    id(input.paymentId);const route=await routing(input.shipmentId,staffId);if(!route||route.paymentId!==input.paymentId)deny("原付款身份不一致");
    const prepared=await locked(input.shipmentId,route.paymentId,route.ownerId,staffId,async c=>{
      const intents=readPaymentRefundJournal(c.payment).intents,i=input.operationKey?intents.find(i=>i.operationKey===input.operationKey):intents.at(-1);
      return {intent:i?structuredClone(i):null,dto:view(c)};
    });
    if(!prepared.intent) {
      if(input.operationKey)return {...prepared.dto,state:"UNKNOWN" as const,canRefund:false,operationKey:input.operationKey,blockReason:"尚無此操作的完成收據；保留原識別，待財務核對，不可另送。"};
      return read(input.shipmentId,staffId);
    }
    const i=prepared.intent;
    if(!i.newebpayRefund || !["DISPATCHING","UNKNOWN"].includes(i.state))return prepared.dto;
    let snapshot:NewebpayRefundSnapshot|null=null;try{snapshot=await d.query({merchantTradeNo:i.merchantTradeNo,tradeNo:i.providerTradeNo,paidMoneyCents:i.paidMoneyCents});}catch{/* no change or resend */}
    if(snapshot) {
      const result={outcome:matchNewebpayRefundCompletion(i.newebpayRefund.before,snapshot,i.newebpayRefund.action,i.amountMoneyCents)?"SUCCESS" as const:"UNKNOWN" as const,responseHash:newebpayRefundHash(snapshot),newebpaySnapshot:snapshot};
      try{await createPaymentRefundService({...d.refund,transaction:(pid,oid,work)=>locked(input.shipmentId,pid,oid,staffId,work)}).finish(i,result);}catch{/* local rollback retains unresolved reservation */}
    }
    return locked(input.shipmentId,route.paymentId,route.ownerId,staffId,async c=>view(c));
  }
  return {read,refund,check};
}
export const readAdminShipmentRefund=(shipmentId:number,staffId:number)=>createNewebpayRefundAdminService(defaults()).read(shipmentId,staffId);
export const refundAdminShipmentPayment=(input:RefundAdminShipmentPaymentInput,staffId:number)=>createNewebpayRefundAdminService(defaults()).refund(input,staffId);
export const checkAdminShipmentRefund=(input:CheckAdminShipmentRefundInput,staffId:number)=>createNewebpayRefundAdminService(defaults()).check(input,staffId);
