import { TRPCError } from "@trpc/server";
import { and, asc, eq } from "drizzle-orm";
import { bankTransfers, payments } from "../../drizzle/schema";
import { withTransaction } from "../db";
import { lockShipmentRow } from "./shipmentCompletion";
import { readShipmentCashFundingTx, assertCashTransferEvidence } from "./cashWalletFunding";
import { centsToCashDecimal, decimalToCashCents } from "./cashWalletMath";
import { isV398SeaExpressSnapshot } from "./seaExpressSettlement";
import { canonicalCashWalletIntegration } from "./cashWalletComposition";
export async function reserveOriginalCashTransfer(input:{relatedType:string;relatedId?:number;amount:number;bankName?:string;accountLast5?:string;transferDate?:string;note?:string},actorId:number) {
 if(input.relatedType!=="shipment" || input.relatedId===undefined)return {handled:false} as const;
 return withTransaction(async tx=>{
  const s=await lockShipmentRow(tx,input.relatedId!);
  if(s.userId!==actorId)throw new TRPCError({code:"FORBIDDEN"});
  const ps=await tx.select().from(payments).where(and(eq(payments.relatedType,"shipment"),eq(payments.relatedId,s.id))).orderBy(asc(payments.id)).for("update");
  const f=await readShipmentCashFundingTx(tx,s,ps);
  if(f.kind==="NONE" || isV398SeaExpressSnapshot(s.breakdownJson))return {handled:false} as const;
  await canonicalCashWalletIntegration.assertWriteEnabledTx({tx,actorId,userId:s.userId,kind:"SHIPMENT_APPLY"});
  if(f.kind!=="MIXED" || f.releaseOperationId || s.status!=="PENDING_PAYMENT" || ps.length!==1 || ps[0].status!=="pending" || ps[0].paymentDate || decimalToCashCents(input.amount).toString()!==f.transferCents)throw new TRPCError({code:"CONFLICT",message:"CASH_TRANSFER_NOT_ALLOWED"});
  const p=ps[0],existing=await tx.select().from(bankTransfers).where(eq(bankTransfers.paymentId,p.id)).orderBy(asc(bankTransfers.id)).for("update");
  if(existing.length){assertCashTransferEvidence({shipment:s,payment:p,transfers:existing,funding:f,phase:"PENDING"});return{handled:true,value:{paymentId:p.id,transferId:existing[0].id,merchantTradeNo:p.merchantTradeNo}} as const;}
  let transferDate:Date|null=null;
  if(input.transferDate){transferDate=new Date(input.transferDate);if(!Number.isFinite(transferDate.getTime()))throw new TRPCError({code:"BAD_REQUEST",message:"轉帳日期無效"});}
  const [t]=await tx.insert(bankTransfers).values({userId:s.userId,paymentId:p.id,amount:centsToCashDecimal(BigInt(f.transferCents)),status:"pending",bankName:input.bankName??null,accountLast5:input.accountLast5??null,transferDate,note:input.note??null}).returning();
  assertCashTransferEvidence({shipment:s,payment:p,transfers:[t],funding:f,phase:"PENDING"});
  return{handled:true,value:{paymentId:p.id,transferId:t.id,merchantTradeNo:p.merchantTradeNo}} as const;
 });
}
