import { TRPCError } from "@trpc/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { bankTransfers, invoices, payments, shipmentStatusEvents, type Payment, type Shipment } from "../../drizzle/schema";
import type { ShipmentTx } from "./shipmentCompletion";
import { cashHash, cashObject, decimalToCashCents } from "./cashWalletMath";
import { coinHash } from "./piggyCoinsFunding";
import { hasExternalPaymentEvidence } from "./v414ProofEligibility";
import { readProofHistory } from "./paymentProofHistory";
import { assertNoUnresolvedPaymentRefund } from "./paymentWriterSafety";

const SLOT = "shipment_coupon_zero_v1";
const fail = (): never => { throw new TRPCError({code:"CONFLICT",message:"SHIPMENT_ZERO_COUPON_ORIGINAL_EVIDENCE_REQUIRED"}); };
/** Internal evidence, not a bank/provider approval and not a cash-wallet debit. */
interface ZeroReceipt {
  version:1; policy:"ORIGINAL_COUPON_ZERO_DUE"; shipmentId:number; userId:number; paymentId:number;
  fundingRevision:number; operationKey:string; requestHash:string; fundingHash:string;
  inventoryId:string; useId:string; grossCents:string; discountCents:string;
  originalMerchantTradeNo:string; originalAmountCents:string; originalGateway:string|null;
  paidAt:string; receiptHash:string;
}
function couponSource(s:Shipment) {
  const b=cashObject(s.breakdownJson), sea=cashObject(b.seaFunding), item=cashObject(b.piggyCoinItemRedemption), r=cashObject(item.result);
  if(b.seaFunding!==undefined) return {sea:true,raw:sea,revision:Number(sea.revision),paymentId:Number(sea.paymentId),operationKey:String(sea.operationKey),requestHash:String(sea.requestHash),inventoryId:String(sea.inventoryId),useId:String(sea.useId),gross:String(sea.grossCents),discount:String(sea.itemDiscountCents),net:String(sea.netCents),eligible:Number(sea.eligibleMainCents),existing:Number(sea.existingMainDiscountCents),total:Number(sea.itemTotalDiscountCents),businessKey:`sea:item:${s.id}`};
  if(b.piggyCoinItemRedemption===undefined)return null;
  return {sea:false,raw:item,revision:Number(r.revision),paymentId:Number(r.paymentId),operationKey:String(r.operationKey),requestHash:String(item.requestHash),inventoryId:String(r.inventoryId),useId:String(r.useId),gross:String(r.grossCents),discount:String(r.incrementalDiscountCents),net:String(r.netCents),eligible:Number(r.eligibleMainCents),existing:Number(r.existingMainDiscountCents),total:Number(r.totalDiscountCents),businessKey:`shipping:item:${s.id}`};
}
async function verifyCouponTx(tx:ShipmentTx,s:Shipment,ps:readonly Payment[]) {
  const f=couponSource(s);if(!f||f.net!=="0"||!/^\d+$/.test(f.gross)||BigInt(f.gross)<=0n||f.gross!==f.discount||!Number.isSafeInteger(f.revision)||f.revision<2||f.revision>s.revision||!Number.isSafeInteger(f.paymentId)||f.paymentId<1||!/^[A-Za-z0-9_-]{16,128}$/.test(f.operationKey)||!/^[a-f0-9]{64}$/.test(f.requestHash)||!Number.isSafeInteger(f.eligible)||!Number.isSafeInteger(f.existing)||f.existing<0||f.total>f.eligible||f.total-f.existing!==Number(f.discount)||decimalToCashCents(s.totalCost)!==0n||decimalToCashCents(s.paymentSurcharge??"0")!==0n||decimalToCashCents(s.pointsUsed??"0")!==0n||decimalToCashCents(s.pointsDiscount??"0")!==BigInt(f.discount)||s.paymentMethod!=="TRANSFER"||s.transactionId!==null||s.paymentProof||s.paymentProofUploadedAt)return fail();
  if(f.sea){const sf=await (await import("./seaExpressFunding")).readVerifiedSeaFundingTx(tx,s,ps);if(!sf||sf.coins!==0||sf.cashCents!=="0"||sf.providerCents!=="0"||sf.handlingFeeCents!=="0")return fail();}
  else {
    const basis=cashObject(cashObject(s.breakdownJson).checkoutBenefitBasis), membership=cashObject(cashObject(s.breakdownJson).businessMembershipPricing), trusted=basis.version===1&&basis.unit==="TWD_CENTS"&&basis.origin==="ORIGINAL_SERVER_PRICING";
    if(cashObject(s.breakdownJson).piggyCoinRedemption!==undefined||cashObject(s.breakdownJson).pointsRedemption!==undefined||cashObject(s.breakdownJson).agentRewardSpend!==undefined||decimalToCashCents(cashObject(s.breakdownJson).finalTotal).toString()!==f.gross||(trusted?basis.eligibleMainCents:membership.eligibleMainCents)!==f.eligible||(trusted?basis.existingMainDiscountCents:membership.effectiveMainDiscountCents)!==f.existing||(!trusted&&(membership.version!==1||membership.unit!=="TWD_CENTS"))||trusted&&String(basis.totalCents)!==f.gross)return fail();
    const e=await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,s.id),eq(shipmentStatusEvents.dedupeKey,"app_cashier_item_v1"))).for("share");
    if(e.length!==1||e[0].action!=="COIN_ITEM_CONSUMED"||e[0].source!=="shipment_coin_item_save"||e[0].userId!==s.userId||e[0].actorUserId!==s.userId||e[0].shipmentRevision!==f.revision||cashHash(e[0].metadata)!==cashHash(f.raw))return fail();
  }
  const u=(await tx.execute(sql`SELECT u.*,i.kind,i.benefit,i.status,i.user_id AS owner,i.used_order_kind,i.used_order_id,r.id AS receipt_id,r.actor_id,r.request_id,r.operation,r.request_hash,r.result FROM piggy_coin_item_uses u JOIN piggy_coin_inventory i ON i.id=u.inventory_id JOIN piggy_coin_receipts r ON r.actor_id=i.user_id AND r.request_id='item-consume:'||i.id::text WHERE u.id=${f.useId}::uuid FOR SHARE`)).rows[0];
  const payload={userId:s.userId,inventoryId:f.inventoryId,orderKind:"shipment",orderId:s.id,eligibleMoneyCents:f.eligible,existingDiscountCents:f.existing,businessKey:f.businessKey}, result=cashObject(u?.result), benefit=cashObject(u?.benefit);
  if(!u||u.kind!=="VOUCHER"||benefit.scope&&benefit.scope!=="shipment"||!Number.isSafeInteger(benefit.moneyCents)||Number(benefit.moneyCents)<=0||Math.max(f.existing,Math.min(f.eligible,Number(benefit.moneyCents)))!==f.total||u.state!=="CONSUMED"||u.status!=="USED"||Number(u.user_id)!==s.userId||Number(u.owner)!==s.userId||u.inventory_id!==f.inventoryId||u.order_kind!=="shipment"||Number(u.order_id)!==s.id||u.used_order_kind!=="shipment"||Number(u.used_order_id)!==s.id||Number(u.benefit_money_cents)!==f.total||u.business_key!==f.businessKey||Number(u.actor_id)!==s.userId||u.operation!=="item.consume"||u.request_hash!==coinHash({operation:"item.consume",payload})||result.state!=="CONFIRMED"||result.receiptId!==u.receipt_id||result.useId!==f.useId||result.inventoryId!==f.inventoryId||result.totalDiscountCents!==f.total||String(result.incrementalDiscountCents)!==f.discount)return fail();
  const other=(await tx.execute(sql`SELECT id FROM piggy_coin_item_uses WHERE order_kind='shipment' AND order_id=${s.id} AND state IN ('REQUESTED','CONSUMED') AND id<>${f.useId}::uuid`)).rows;if(other.length)return fail();
  const p=ps[0];if(ps.length!==1||!p||p.id!==f.paymentId||p.userId!==s.userId||p.relatedType!=="shipment"||p.relatedId!==s.id||p.merchantTradeNo!==`TRANSFER-${s.shipmentNo}`||p.paymentMethod!=="transfer"||![null,"transfer","ecpay"].includes(p.paymentGateway)||decimalToCashCents(p.amount)!==0n||hasExternalPaymentEvidence(p)||p.errorMessage)return fail();assertNoUnresolvedPaymentRefund(p);
  if((await tx.select().from(invoices).where(eq(invoices.shipmentId,s.id))).length||(await tx.select().from(bankTransfers).where(eq(bankTransfers.paymentId,p.id))).length||(await readProofHistory(tx,{kind:"SHIPMENT",id:s.id})).length)return fail();
  const cash=(await tx.execute(sql`SELECT id FROM cash_wallet_operations WHERE shipment_id=${s.id}`)).rows;if(cash.length)return fail();
  return {f,p};
}
/** Returns null only when no zero-coupon claim exists. Corrupt/missing proof fails closed. */
export async function readShipmentZeroCouponPaidTx(tx:ShipmentTx,s:Shipment,ps?:readonly Payment[]):Promise<ZeroReceipt|null> {
  const f=couponSource(s);if(!f||f.net!=="0")return null;
  if(f.sea&&Number(cashObject(cashObject(s.breakdownJson).seaFunding).coins)>0){await (await import("./seaCoinZeroFunding")).readSeaZeroCoinPaidTx(tx,s,ps);return null;}
  const rows=ps??await tx.select().from(payments).where(and(eq(payments.relatedType,"shipment"),eq(payments.relatedId,s.id))).orderBy(asc(payments.id)).for("update");
  const {p}=await verifyCouponTx(tx,s,rows),events=await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,s.id),eq(shipmentStatusEvents.dedupeKey,SLOT))).for("share"),e=events[0],r=e?.metadata as unknown as ZeroReceipt,{receiptHash,...body}=r??{} as ZeroReceipt;
  if(events.length!==1||e.action!=="SHIPMENT_COUPON_ZERO_PAID"||e.source!=="shipment_coupon_funding"||e.userId!==s.userId||e.actorUserId!==s.userId||e.shipmentRevision!==f.revision||r.version!==1||r.policy!=="ORIGINAL_COUPON_ZERO_DUE"||receiptHash!==cashHash(body)||r.shipmentId!==s.id||r.userId!==s.userId||r.paymentId!==p.id||r.fundingRevision!==f.revision||r.operationKey!==f.operationKey||r.requestHash!==f.requestHash||r.fundingHash!==cashHash(f.raw)||r.inventoryId!==f.inventoryId||r.useId!==f.useId||r.grossCents!==f.gross||r.discountCents!==f.discount||r.originalAmountCents!==f.gross||r.originalMerchantTradeNo!==p.merchantTradeNo||![null,"transfer","ecpay"].includes(r.originalGateway)||p.status!=="paid"||!p.paymentDate||p.paymentDate.toISOString()!==r.paidAt||e.createdAt.toISOString()!==r.paidAt||p.paymentDate>new Date())return fail();
  return r;
}
/** Called only in the canonical parent TX, after consume + original snapshot/event + zero amount CAS. */
export async function writeShipmentZeroCouponPaidTx(tx:ShipmentTx,s:Shipment,original:Payment):Promise<ZeroReceipt> {
  if(s.status!=="PENDING_PAYMENT"||original.status!=="pending"||original.paymentDate||hasExternalPaymentEvidence(original)||original.errorMessage||original.merchantTradeNo!==`TRANSFER-${s.shipmentNo}`)return fail();assertNoUnresolvedPaymentRefund(original);
  const ps=await tx.select().from(payments).where(and(eq(payments.relatedType,"shipment"),eq(payments.relatedId,s.id))).for("update"),{f,p}=await verifyCouponTx(tx,s,ps);
  if(original.id!==p.id||decimalToCashCents(original.amount).toString()!==f.gross||p.status!=="pending"||p.paymentDate)return fail();
  const at=new Date(),body:Omit<ZeroReceipt,"receiptHash">={version:1,policy:"ORIGINAL_COUPON_ZERO_DUE",shipmentId:s.id,userId:s.userId,paymentId:p.id,fundingRevision:f.revision,operationKey:f.operationKey,requestHash:f.requestHash,fundingHash:cashHash(f.raw),inventoryId:f.inventoryId,useId:f.useId,grossCents:f.gross,discountCents:f.discount,originalMerchantTradeNo:original.merchantTradeNo,originalAmountCents:f.gross,originalGateway:original.paymentGateway,paidAt:at.toISOString()},receipt={...body,receiptHash:cashHash(body)};
  await tx.insert(shipmentStatusEvents).values({shipmentId:s.id,userId:s.userId,actorUserId:s.userId,previousStatus:s.status,status:s.status,source:"shipment_coupon_funding",action:"SHIPMENT_COUPON_ZERO_PAID",dedupeKey:SLOT,shipmentRevision:f.revision,metadata:receipt,createdAt:at});
  const changed=await tx.update(payments).set({status:"paid",paymentDate:at,updatedAt:at}).where(and(eq(payments.id,p.id),eq(payments.status,"pending"),eq(payments.amount,p.amount))).returning();if(changed.length!==1)return fail();
  return (await readShipmentZeroCouponPaidTx(tx,s,changed))!;
}
