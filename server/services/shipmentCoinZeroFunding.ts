import { and, eq, sql } from 'drizzle-orm';
import { TRPCError } from '@trpc/server';
import { payments, invoices, bankTransfers, shipmentStatusEvents, type Shipment, type Payment } from '../../drizzle/schema';
import type { ShipmentTx } from './shipmentCompletion';
import { cashHash, cashObject, decimalToCashCents } from './cashWalletMath';
import { coinHash } from './piggyCoinsFunding';
import { readProofHistory } from './paymentProofHistory';
import { hasExternalPaymentEvidence } from './v414ProofEligibility';
import { assertNoUnresolvedPaymentRefund } from './paymentWriterSafety';
import { shipmentIntegerCheckoutRule, readIntegerCheckoutRule } from './integerCheckoutPricing';
const SLOT='shipment_coin_zero_v1';
const fail=():never=>{throw new TRPCError({code:'CONFLICT',message:'SHIPMENT_ZERO_COIN_ORIGINAL_EVIDENCE_REQUIRED'});};
interface Receipt { version:1;policy:'ORIGINAL_COIN_ZERO_DUE';shipmentId:number;userId:number;paymentId:number;fundingRevision:number;operationKey:string;requestHash:string;fundingHash:string;debitLedgerId:string;coinReceiptId:string;coins:number;grossCents:string;originalAmountCents:string;originalMerchantTradeNo:string;paidAt:string;receiptHash:string }
async function verify(tx:ShipmentTx,s:Shipment,ps:readonly Payment[]) {
 const b=cashObject(s.breakdownJson),v=cashObject(b.piggyCoinRedemption),r=cashObject(v.result),rule=shipmentIntegerCheckoutRule(b);
 if(!rule||!readIntegerCheckoutRule(r.integerCheckoutRule)||v.version!==1||v.userId!==s.userId||!Number.isSafeInteger(r.revision)||Number(r.revision)>s.revision||r.unit!=='COIN_V1'||r.shipmentId!==s.id||!Number.isSafeInteger(r.coins)||Number(r.coins)<=0||Number(r.coins)%10!==0||typeof r.grossCents!=='string'||!/^\d+$/.test(r.grossCents)||BigInt(r.grossCents)<=BigInt(0)||r.discountCents!==r.grossCents||r.netCents!=='0'||BigInt(Number(r.coins))*BigInt(10)!==BigInt(r.grossCents)||typeof v.requestHash!=='string'||!/^[a-f0-9]{64}$/.test(v.requestHash)||typeof r.operationKey!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(r.operationKey)||![r.debitLedgerId,r.receiptId].every(x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x))||b.piggyCoinItemRedemption!==undefined||b.pointsRedemption!==undefined||b.agentRewardSpend!==undefined||b.seaFunding!==undefined||decimalToCashCents(b.finalTotal).toString()!==r.grossCents||decimalToCashCents(s.totalCost)!==BigInt(0)||decimalToCashCents(s.pointsDiscount??'0').toString()!==r.grossCents||decimalToCashCents(s.pointsUsed??'0')!==BigInt(0)||decimalToCashCents(s.paymentSurcharge??'0')!==BigInt(0)||s.paymentMethod!=='TRANSFER'||s.transactionId!==null||s.paymentProof||s.paymentProofUploadedAt)return fail();
 const p=ps[0];if(ps.length!==1||!p||p.id!==r.paymentId||p.userId!==s.userId||p.relatedType!=='shipment'||p.relatedId!==s.id||p.paymentMethod!=='transfer'||p.merchantTradeNo!==`TRANSFER-${s.shipmentNo}`||decimalToCashCents(p.amount)!==BigInt(0)||hasExternalPaymentEvidence(p)||p.errorMessage)return fail();assertNoUnresolvedPaymentRefund(p);
 const e=await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,s.id),eq(shipmentStatusEvents.dedupeKey,'app_cashier_coin_v1'))).for('share');
 if(e.length!==1||e[0].action!=='COIN_REDEEMED'||e[0].source!=='shipment_coin_save'||e[0].userId!==s.userId||e[0].actorUserId!==s.userId||e[0].shipmentRevision!==r.revision||cashHash(e[0].metadata)!==cashHash(v))return fail();
 const l=(await tx.execute(sql`SELECT l.*,r.actor_id,r.request_id,r.operation,r.request_hash,r.result FROM piggy_coin_ledger l JOIN piggy_coin_receipts r ON r.id=l.receipt_id WHERE l.id=${String(r.debitLedgerId)}::uuid FOR SHARE`)).rows[0],result=cashObject(l?.result),m=cashObject(l?.metadata);
 const payload={userId:s.userId,coins:r.coins,orderKind:'shipment',orderId:s.id,businessKey:`fund:shipment:${s.id}`,requestId:r.operationKey,integerNtd:true};
 if(!l||Number(l.user_id)!==s.userId||Number(l.delta_coins)!==-Number(r.coins)||l.unit!=='COIN_V1'||l.kind!=='CHECKOUT'||l.business_key!==`fund:shipment:${s.id}`||l.receipt_id!==r.receiptId||l.reverses_id||m.orderKind!=='shipment'||m.orderId!==s.id||m.callerBusinessKey!==`shipping:coin:${s.id}`||Number(l.actor_id)!==s.userId||l.request_id!==r.operationKey||l.operation!=='funding.debit'||l.request_hash!==coinHash({operation:'funding.debit',payload})||result.state!=='CONFIRMED'||result.ledgerId!==r.debitLedgerId||result.receiptId!==r.receiptId||result.coins!==r.coins)return fail();
 if((await tx.select().from(invoices).where(eq(invoices.shipmentId,s.id))).length||(await tx.select().from(bankTransfers).where(eq(bankTransfers.paymentId,p.id))).length||(await readProofHistory(tx,{kind:'SHIPMENT',id:s.id})).length||(await tx.execute(sql`SELECT id FROM cash_wallet_operations WHERE shipment_id=${s.id}`)).rows.length)return fail();
 return {v,r,p};
}
export async function readShipmentZeroCoinPaidTx(tx:ShipmentTx,s:Shipment,ps?:readonly Payment[]):Promise<Receipt|import("./seaCoinZeroFunding").SeaCoinZeroReceipt|null> {
 const sea=await (await import("./seaCoinZeroFunding")).readSeaZeroCoinPaidTx(tx,s,ps);if(sea)return sea;
 const r=cashObject(cashObject(cashObject(s.breakdownJson).piggyCoinRedemption).result);if(r.netCents!=='0')return null;
 const {v,p}=await verify(tx,s,ps??await tx.select().from(payments).where(and(eq(payments.relatedType,'shipment'),eq(payments.relatedId,s.id))).for('update'));
 const events=await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,s.id),eq(shipmentStatusEvents.dedupeKey,SLOT))).for('share'),e=events[0],receipt=e?.metadata as unknown as Receipt,{receiptHash,...body}=receipt??{} as Receipt;
 if(events.length!==1||e.action!=='SHIPMENT_COIN_ZERO_PAID'||e.source!=='shipment_coin_funding'||e.userId!==s.userId||e.actorUserId!==s.userId||e.shipmentRevision!==r.revision||receipt.version!==1||receipt.policy!=='ORIGINAL_COIN_ZERO_DUE'||receiptHash!==cashHash(body)||receipt.shipmentId!==s.id||receipt.userId!==s.userId||receipt.paymentId!==p.id||receipt.fundingRevision!==r.revision||receipt.operationKey!==r.operationKey||receipt.requestHash!==v.requestHash||receipt.fundingHash!==cashHash(v)||receipt.debitLedgerId!==r.debitLedgerId||receipt.coinReceiptId!==r.receiptId||receipt.coins!==r.coins||receipt.grossCents!==r.grossCents||receipt.originalAmountCents!==r.grossCents||receipt.originalMerchantTradeNo!==p.merchantTradeNo||p.status!=='paid'||!p.paymentDate||p.paymentDate.toISOString()!==receipt.paidAt||e.createdAt.toISOString()!==receipt.paidAt||p.paymentDate>new Date())return fail();
 return receipt;
}
export async function writeShipmentZeroCoinPaidTx(tx:ShipmentTx,s:Shipment,original:Payment):Promise<Receipt> {
 if(s.status!=='PENDING_PAYMENT'||original.status!=='pending'||original.paymentDate||hasExternalPaymentEvidence(original))return fail();
 const {v,r,p}=await verify(tx,s,await tx.select().from(payments).where(and(eq(payments.relatedType,'shipment'),eq(payments.relatedId,s.id))).for('update'));
 if(original.id!==p.id||p.status!=='pending'||p.paymentDate||decimalToCashCents(original.amount).toString()!==r.grossCents)return fail();
 const at=new Date(),body:Omit<Receipt,'receiptHash'>={version:1,policy:'ORIGINAL_COIN_ZERO_DUE',shipmentId:s.id,userId:s.userId,paymentId:p.id,fundingRevision:Number(r.revision),operationKey:String(r.operationKey),requestHash:String(v.requestHash),fundingHash:cashHash(v),debitLedgerId:String(r.debitLedgerId),coinReceiptId:String(r.receiptId),coins:Number(r.coins),grossCents:String(r.grossCents),originalAmountCents:decimalToCashCents(original.amount).toString(),originalMerchantTradeNo:original.merchantTradeNo,paidAt:at.toISOString()},receipt={...body,receiptHash:cashHash(body)};
 await tx.insert(shipmentStatusEvents).values({shipmentId:s.id,userId:s.userId,actorUserId:s.userId,status:s.status,source:'shipment_coin_funding',action:'SHIPMENT_COIN_ZERO_PAID',dedupeKey:SLOT,shipmentRevision:Number(r.revision),metadata:receipt,createdAt:at});
 const changed=await tx.update(payments).set({status:'paid',paymentDate:at,updatedAt:at}).where(and(eq(payments.id,p.id),eq(payments.status,'pending'),eq(payments.amount,p.amount))).returning();if(changed.length!==1)return fail();
 return (await readShipmentZeroCoinPaidTx(tx,s,changed))! as Receipt;
}
