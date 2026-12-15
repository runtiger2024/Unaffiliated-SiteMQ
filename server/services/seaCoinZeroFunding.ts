import { and, eq, sql } from 'drizzle-orm';
import { TRPCError } from '@trpc/server';
import { payments, invoices, bankTransfers, shipmentStatusEvents, type Shipment, type Payment } from '../../drizzle/schema';
import type { ShipmentTx } from './shipmentCompletion';
import { cashHash, cashObject, decimalToCashCents } from './cashWalletMath';
import { pointsHash } from './shipmentPointsMath';
import { shipmentIntegerCheckoutRule } from './integerCheckoutPricing';
import { readVerifiedSeaFundingTx, seaFundingSnapshot } from './seaExpressFunding';
import { assertSeaSettlementReady } from './seaExpressSettlement';
import { readVerifiedSeaSurchargeTx } from './seaExpressSurcharge';
import { readCurrentSeaInvoiceQuoteTx } from './seaExpressInvoiceApp';
import type { SeaFinancialContext } from './seaExpressFinancialGuard';
import { hasExternalPaymentEvidence } from './v414ProofEligibility';
import { assertNoUnresolvedPaymentRefund } from './paymentWriterSafety';
import { readProofHistory } from './paymentProofHistory';
type Receipt=SeaCoinZeroReceipt;
const SLOT='sea_coin_zero_v1';
const fail=():never=>{throw new TRPCError({code:'CONFLICT',message:'SEA_ZERO_COIN_ORIGINAL_EVIDENCE_REQUIRED'});};
export interface SeaCoinZeroReceipt {version:1;policy:'ORIGINAL_SEA_COIN_ZERO_DUE';shipmentId:number;userId:number;paymentId:number;fundingRevision:number;operationKey:string;requestHash:string;fundingHash:string;surchargeHash:string;snapshotHash:string;quoteRevision:number;quoteDigest:string;debitLedgerId:string;coinReceiptId:string;coins:number;grossCents:string;itemDiscountCents:string;originalAmountCents:string;originalMerchantTradeNo:string;paidAt:string;receiptHash:string}
async function verify(tx:ShipmentTx,s:Shipment,ps:readonly Payment[]){
 const f=await readVerifiedSeaFundingTx(tx,s,ps),p=ps[0],b=cashObject(s.breakdownJson);
 if(!f||!shipmentIntegerCheckoutRule(b)||f.netCents!=='0'||f.coins<=0||f.coins%10!==0||!f.debitLedgerId||!f.coinReceiptId||BigInt(f.grossCents)<=0n||BigInt(f.grossCents)%100n!==0n||BigInt(f.itemDiscountCents)+BigInt(f.coins)*10n!==BigInt(f.grossCents)||f.cashCents!=='0'||f.providerCents!=='0'||f.handlingFeeCents!=='0'||f.totalPaidCents!=='0'||decimalToCashCents(s.paymentSurcharge??'0')!==0n||s.paymentMethod!=='TRANSFER'||s.transactionId!==null||s.paymentProof||s.paymentProofUploadedAt||ps.length!==1||!p||p.id!==f.paymentId||p.userId!==s.userId||p.relatedType!=='shipment'||p.relatedId!==s.id||p.paymentMethod!=='transfer'||p.paymentGateway!=='transfer'||p.merchantTradeNo!==`TRANSFER-${s.shipmentNo}`||decimalToCashCents(p.amount)!==0n||hasExternalPaymentEvidence(p)||p.errorMessage)return fail();
 assertNoUnresolvedPaymentRefund(p);
 if((await tx.select().from(invoices).where(eq(invoices.shipmentId,s.id))).length||(await tx.select().from(bankTransfers).where(eq(bankTransfers.paymentId,p.id))).length||(await readProofHistory(tx,{kind:'SHIPMENT',id:s.id})).length||(await tx.execute(sql`SELECT id FROM cash_wallet_operations WHERE shipment_id=${s.id}`)).rows.length)return fail();
 const other=(await tx.execute(sql`SELECT id FROM piggy_coin_item_uses WHERE order_kind='shipment' AND order_id=${s.id} AND state IN ('REQUESTED','CONSUMED') AND (${f.useId}::uuid IS NULL OR id<>${f.useId}::uuid)`)).rows;if(other.length)return fail();
 const settlement=assertSeaSettlementReady({...s,totalCost:Number(f.grossCents)/100,pointsDiscount:'0',pointsUsed:'0'});if(!settlement)return fail();
 const identity={shipmentId:s.id,userId:s.userId,confirmedRevision:settlement.packingVerification.confirmedRevision,snapshotHash:pointsHash(s.breakdownJson),amount:'0.00'};
 const surcharge=await readVerifiedSeaSurchargeTx(tx,s,ps,identity),quote=await readCurrentSeaInvoiceQuoteTx({tx,shipment:s,settlement,identity} as SeaFinancialContext);
 if(!surcharge||!quote||surcharge.gateway!=='transfer'||surcharge.paymentMethod!=='transfer'||surcharge.operationKey!==f.operationKey||surcharge.requestHash!==f.requestHash||surcharge.fundingReceiptHash!==f.receiptHash||surcharge.quoteRevision!==quote.quoteRevision||surcharge.quoteDigest!==quote.digest)return fail();
 return {f,p,surcharge,quote,identity};
}
/** Null means this is not a sea coin-zero claim. A claimed but broken chain throws. */
export async function readSeaZeroCoinPaidTx(tx:ShipmentTx,s:Shipment,ps?:readonly Payment[]):Promise<Receipt|null>{
 const claim=cashObject(cashObject(s.breakdownJson).seaFunding);if(claim.netCents!=='0'||Number(claim.coins)<=0)return null;
 const {f,p,surcharge,quote,identity}=await verify(tx,s,ps??await tx.select().from(payments).where(and(eq(payments.relatedType,'shipment'),eq(payments.relatedId,s.id))).for('update'));
 const events=await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,s.id),eq(shipmentStatusEvents.dedupeKey,SLOT))).for('share'),e=events[0],r=e?.metadata as unknown as Receipt,{receiptHash,...body}=r??{} as Receipt;
 if(events.length!==1||e.action!=='SEA_COIN_ZERO_PAID'||e.source!=='sea_coin_funding'||e.userId!==s.userId||e.actorUserId!==s.userId||e.shipmentRevision!==f.revision||r.version!==1||r.policy!=='ORIGINAL_SEA_COIN_ZERO_DUE'||receiptHash!==cashHash(body)||r.shipmentId!==s.id||r.userId!==s.userId||r.paymentId!==p.id||r.fundingRevision!==f.revision||r.operationKey!==f.operationKey||r.requestHash!==f.requestHash||r.fundingHash!==f.receiptHash||r.surchargeHash!==surcharge.receiptHash||r.snapshotHash!==identity.snapshotHash||r.quoteRevision!==quote.quoteRevision||r.quoteDigest!==quote.digest||r.debitLedgerId!==f.debitLedgerId||r.coinReceiptId!==f.coinReceiptId||r.coins!==f.coins||r.grossCents!==f.grossCents||r.itemDiscountCents!==f.itemDiscountCents||r.originalAmountCents!==f.grossCents||r.originalMerchantTradeNo!==p.merchantTradeNo||p.status!=='paid'||!p.paymentDate||p.paymentDate.toISOString()!==r.paidAt||e.createdAt.toISOString()!==r.paidAt||p.paymentDate>new Date())return fail();
 return r;
}
/** Parent transaction already holds shipment/payment mutex; no nested TX or provider. */
export async function writeSeaZeroCoinPaidTx(tx:ShipmentTx,s:Shipment,original:Payment):Promise<Receipt>{
 const {f,p,surcharge,quote,identity}=await verify(tx,s,await tx.select().from(payments).where(and(eq(payments.relatedType,'shipment'),eq(payments.relatedId,s.id))).for('update'));
 if(s.status!=='PENDING_PAYMENT'||original.id!==p.id||original.status!=='pending'||original.paymentDate||hasExternalPaymentEvidence(original)||original.errorMessage||original.merchantTradeNo!==p.merchantTradeNo||decimalToCashCents(original.amount).toString()!==f.grossCents||p.status!=='pending'||p.paymentDate)return fail();assertNoUnresolvedPaymentRefund(original);
 const at=new Date(),body:Omit<Receipt,'receiptHash'>={version:1,policy:'ORIGINAL_SEA_COIN_ZERO_DUE',shipmentId:s.id,userId:s.userId,paymentId:p.id,fundingRevision:f.revision,operationKey:f.operationKey,requestHash:f.requestHash,fundingHash:f.receiptHash,surchargeHash:surcharge.receiptHash,snapshotHash:identity.snapshotHash,quoteRevision:quote.quoteRevision,quoteDigest:quote.digest,debitLedgerId:f.debitLedgerId!,coinReceiptId:f.coinReceiptId!,coins:f.coins,grossCents:f.grossCents,itemDiscountCents:f.itemDiscountCents,originalAmountCents:f.grossCents,originalMerchantTradeNo:original.merchantTradeNo,paidAt:at.toISOString()},r={...body,receiptHash:cashHash(body)};
 await tx.insert(shipmentStatusEvents).values({shipmentId:s.id,userId:s.userId,actorUserId:s.userId,status:s.status,source:'sea_coin_funding',action:'SEA_COIN_ZERO_PAID',dedupeKey:SLOT,shipmentRevision:f.revision,metadata:r,createdAt:at});
 const changed=await tx.update(payments).set({status:'paid',paymentDate:at,updatedAt:at}).where(and(eq(payments.id,p.id),eq(payments.status,'pending'),eq(payments.amount,p.amount))).returning();if(changed.length!==1)return fail();
 return (await readSeaZeroCoinPaidTx(tx,s,changed))!;
}
