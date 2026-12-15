import { shipmentIntegerCheckoutRule, assertNewCheckoutCoins, assertNewCheckoutWholeCents } from "./integerCheckoutPricing";
import { makeCheckoutBenefitBasis } from "./pricing";
import { TRPCError } from "@trpc/server";
import { and, eq, sql } from "drizzle-orm";
import { payments, shipments, shipmentStatusEvents, wallets, systemSettings, type Shipment, type Payment } from "../../drizzle/schema";
import { cashWalletOperations } from "../../drizzle/cashWalletSchema";
import type { ShipmentTx } from "./shipmentCompletion";
import { piggyCoinFundingTx, coinHash } from "./piggyCoinsFunding";
import { consumePiggyCoinItemTx } from "./piggyCoinsItems";
import { cashHash, cashObject, decimalToCashCents, centsToCashDecimal } from "./cashWalletMath";
import { randomUUID } from "node:crypto";
import { calculateConfirmedSeaSettlement, type VerifiedSeaSettlement } from "./seaExpressSettlement";

export interface SeaFundingInput { coins?: number; inventoryId?: string; cashCents?: string }
export interface SeaFundingSnapshot {
  version: 2; policy: "SEA_FUNDING_V2"; unit: "COIN_V1";
  shipmentId: number; userId: number; paymentId: number; revision: number; expectedRevision: number;
  operationKey: string; requestHash: string; originalSnapshotHash: string;
  grossCents: string; itemDiscountCents: string; coinDiscountCents: string; netCents: string;
  handlingFeeCents: string; totalPaidCents: string; cashCents: string; providerCents: string;
  coins: number; debitLedgerId: string | null; coinReceiptId: string | null;
  inventoryId: string | null; useId: string | null; eligibleMainCents: number; existingMainDiscountCents: number;
  itemTotalDiscountCents: number; cashOperationId: string | null; receiptHash: string;
}
const fail = (message: string): never => { throw new TRPCError({ code: "PRECONDITION_FAILED", message }); };
const cents = (v: unknown): bigint => { if(typeof v!=="string" || !/^(0|[1-9]\d{0,11})$/.test(v)) return fail("SEA_FUNDING_AMOUNT_INVALID"); return BigInt(v); };
/** Only new stamped integer coin funding can extend the existing coupon-zero lane. */
export function isNewSeaCoinZero(s:Pick<Shipment,'breakdownJson'>,gross:bigint,item:bigint,coin:bigint,coins:number,cash:bigint):boolean {
  return !!shipmentIntegerCheckoutRule(s.breakdownJson)&&gross>0n&&gross%100n===0n&&item>=0n&&coin>0n&&coins>0&&coins%10===0&&coin===BigInt(coins)*10n&&item+coin===gross&&cash===0n;
}
export function seaFundingHash(s: Omit<SeaFundingSnapshot,"receiptHash">) { return cashHash(s); }
export function seaFundingSnapshot(s: Pick<Shipment,"id"|"userId"|"revision"|"breakdownJson"|"totalCost"|"pointsUsed"|"pointsDiscount">): SeaFundingSnapshot | null {
  const raw=cashObject(s.breakdownJson).seaFunding;if(raw===undefined)return null;
  const r=raw as SeaFundingSnapshot, {receiptHash,...body}=r??{};
  if(r.version!==2||r.policy!=="SEA_FUNDING_V2"||r.unit!=="COIN_V1"||r.shipmentId!==s.id||r.userId!==s.userId||!Number.isSafeInteger(r.paymentId)||r.paymentId<1||!Number.isSafeInteger(r.revision)||r.revision!==r.expectedRevision+1||r.revision>s.revision||!Number.isSafeInteger(r.coins)||r.coins<0||!Number.isSafeInteger(r.eligibleMainCents)||!Number.isSafeInteger(r.existingMainDiscountCents)||!Number.isSafeInteger(r.itemTotalDiscountCents)||!/^[A-Za-z0-9_-]{8,128}$/.test(r.operationKey)||!Number.isSafeInteger(r.expectedRevision)||r.expectedRevision<2||!/^[a-f0-9]{64}$/.test(r.requestHash)||!/^[a-f0-9]{64}$/.test(r.originalSnapshotHash)||receiptHash!==seaFundingHash(body))return fail("SEA_FUNDING_SNAPSHOT_INVALID");
  const gross=cents(r.grossCents),item=cents(r.itemDiscountCents),coin=cents(r.coinDiscountCents),net=cents(r.netCents),fee=cents(r.handlingFeeCents),total=cents(r.totalPaidCents),cash=cents(r.cashCents),provider=cents(r.providerCents);
  const couponZero=net===0n&&gross>0n&&item===gross&&coin===0n&&fee===0n&&cash===0n&&provider===0n&&!!r.inventoryId&&!!r.useId;
  const coinZero=net===0n&&fee===0n&&provider===0n&&isNewSeaCoinZero(s,gross,item,coin,r.coins,cash)&&!!r.debitLedgerId&&!!r.coinReceiptId;
  if(r.existingMainDiscountCents<0||r.eligibleMainCents<r.existingMainDiscountCents||r.itemTotalDiscountCents<0||r.itemTotalDiscountCents>r.eligibleMainCents||r.inventoryId!==null&&BigInt(r.itemTotalDiscountCents-r.existingMainDiscountCents)!==item||coin!==BigInt(r.coins)*10n||gross-item-coin!==net||net<0n||net===0n&&!couponZero&&!coinZero||net+fee!==total||cash+provider!==total||cash>net||decimalToCashCents(s.totalCost)!==net||decimalToCashCents(s.pointsUsed??"0")!==0n||decimalToCashCents(s.pointsDiscount??"0")!==item+coin||decimalToCashCents(cashObject(s.breakdownJson).finalTotal)!==gross)return fail("SEA_FUNDING_SNAPSHOT_AMOUNTS_INVALID");
  if(cash>0n ? !r.cashOperationId || !/^[a-f0-9-]{36}$/.test(r.cashOperationId) : r.cashOperationId!==null)return fail("SEA_FUNDING_CASH_OPERATION_INVALID");
  const original={...cashObject(s.breakdownJson)};delete original.seaFunding;
  if(cashHash(original)!==r.originalSnapshotHash||original.pointsRedemption!==undefined||original.piggyCoinRedemption!==undefined||original.piggyCoinItemRedemption!==undefined||original.agentRewardSpend!==undefined)return fail("SEA_FUNDING_ORIGINAL_SNAPSHOT_INVALID");
  return r;
}
export async function assertSeaFundingNumericTx(tx:ShipmentTx,s:Shipment,net?:string) {
  const row=(await tx.execute(sql`SELECT pg_typeof("totalCost")::text AS storage,"totalCost"::text AS amount,"pointsDiscount"::text AS discount FROM ${shipments} WHERE id=${s.id}`)).rows[0];
  if(!row||row.storage!=="numeric")return fail("SEA_FUNDING_NUMERIC_MIGRATION_REQUIRED");
  if(decimalToCashCents(row.amount)!==decimalToCashCents(s.totalCost)||(net!==undefined&&decimalToCashCents(row.amount).toString()!==net)||decimalToCashCents(row.discount)!==decimalToCashCents(s.pointsDiscount??"0"))return fail("SEA_FUNDING_NUMERIC_READBACK_INVALID");
}
export function seaFundingBenefitBasis(settlement:VerifiedSeaSettlement) {
  const replay=calculateConfirmedSeaSettlement(settlement.context,settlement.packedUnits),b=cashObject(replay.breakdown);
  const eligible=Number(b.subtotal),excluded=Number(b.minChargeDiff)+Number(b.totalDeliveryFee)+Number(b.remoteFee),legacy=Math.round((eligible+excluded)*settlement.context.discountRate);
  const basis=makeCheckoutBenefitBasis({mainKnown:true,mainBeforeDiscount:eligible,excludedBeforeDiscount:excluded,ordinaryDiscountRate:settlement.context.discountRate,legacyDiscountedShipping:legacy,additionalServicesCost:replay.additionalServicesCost,totalCost:replay.totalCost,membershipQuote:(b.businessMembershipPricing??null) as Parameters<typeof makeCheckoutBenefitBasis>[0]["membershipQuote"]});
  if(!basis)return fail("SEA_COUPON_MAIN_BASIS_REQUIRED");
  return {eligibleMainCents:basis.eligibleMainCents,existingMainDiscountCents:basis.existingMainDiscountCents};
}
/** Parent shipment/payment/source mutex is already held. No transaction or provider IO here. */
export async function prepareSeaFundingTx(tx:ShipmentTx,s:Shipment,settlement:VerifiedSeaSettlement,input:SeaFundingInput,key:string) {
  await assertSeaFundingNumericTx(tx,s);
  const [setting]=await tx.select().from(systemSettings).where(eq(systemSettings.key,"feature_config")).for("share");
  let config=setting?.value;if(typeof config==="string"){try{config=JSON.parse(config);}catch{return fail("SEA_FUNDING_SERVER_CONFIG_REQUIRED");}}
  const flags=cashObject(config);
  if(flags.transferEnabled!==true || (input.coins||input.inventoryId)&&flags.pointsEnabled!==true || input.cashCents!==undefined&&input.cashCents!=="0"&&flags.walletEnabled!==true)return fail("SEA_FUNDING_CHANNEL_DISABLED");
  if(Object.keys(input).some(k=>!["coins","inventoryId","cashCents"].includes(k)))return fail("SEA_FUNDING_INPUT_INVALID");
  const coins=input.coins??0;assertNewCheckoutCoins(coins,shipmentIntegerCheckoutRule(s.breakdownJson),true);if(!Number.isSafeInteger(coins)||coins<0||coins>9_000_000_000_000)return fail("SEA_FUNDING_COINS_INVALID");
  if(input.cashCents!==undefined && cents(input.cashCents)>0n){
    const [wallet]=await tx.select().from(wallets).where(eq(wallets.userId,s.userId)).for("update");
    if(!wallet||decimalToCashCents(wallet.balance)<cents(input.cashCents))return fail("SEA_CASH_INSUFFICIENT_BALANCE");
  }
  let item:any=null,basis={eligibleMainCents:0,existingMainDiscountCents:0};
  if(input.inventoryId){basis=seaFundingBenefitBasis(settlement);item=await consumePiggyCoinItemTx(tx,{userId:s.userId,inventoryId:input.inventoryId.toLowerCase(),orderKind:"shipment",orderId:s.id,eligibleMoneyCents:basis.eligibleMainCents,existingDiscountCents:basis.existingMainDiscountCents,businessKey:`sea:item:${s.id}`});}
  const gross=decimalToCashCents(s.totalCost),itemDiscount=BigInt(item?.incrementalDiscountCents??0),coinDiscount=BigInt(coins)*10n,net=gross-itemDiscount-coinDiscount,cash=input.cashCents===undefined?0n:cents(input.cashCents);
  assertNewCheckoutWholeCents(gross,shipmentIntegerCheckoutRule(s.breakdownJson));assertNewCheckoutWholeCents(net,shipmentIntegerCheckoutRule(s.breakdownJson));assertNewCheckoutWholeCents(cash,shipmentIntegerCheckoutRule(s.breakdownJson));
  if(net<0n||net===0n&&!isNewSeaCoinZero(s,gross,itemDiscount,coinDiscount,coins,cash)&&(!item||coins!==0||cash!==0n||gross<=0n)||cash>net||(!coins&&!item&&cash===0n))return fail("SEA_FUNDING_AMOUNT_NOT_PAYABLE");
  const debit=coins?await piggyCoinFundingTx(tx).debit({userId:s.userId,coins,orderKind:"shipment",orderId:s.id,businessKey:`sea:coin:${s.id}`,requestId:key}):null;
  return {coins,item,basis,gross,itemDiscount,coinDiscount,net,cash,debit};
}
export async function readVerifiedSeaFundingTx(tx:ShipmentTx,s:Shipment,ps:readonly Payment[]) {
  const r=seaFundingSnapshot(s);if(!r)return null;
  await assertSeaFundingNumericTx(tx,s,r.netCents);
  const events=await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,s.id),eq(shipmentStatusEvents.dedupeKey,"sea_funding_v2"))).for("update");
  if(events.length!==1||events[0].action!=="SEA_FUNDING_CONFIRMED"||events[0].userId!==s.userId||events[0].actorUserId!==s.userId||events[0].source!=="sea_funding"||events[0].shipmentRevision!==r.revision||cashHash(events[0].metadata)!==cashHash(r)||ps.length!==1||ps[0].id!==r.paymentId||decimalToCashCents(ps[0].amount).toString()!==r.totalPaidCents)return fail("SEA_FUNDING_RECEIPT_INVALID");
  if(r.coins){
    const row=(await tx.execute(sql`SELECT l.*,r.actor_id,r.request_id,r.operation,r.request_hash,r.result AS receipt_result FROM piggy_coin_ledger l JOIN piggy_coin_receipts r ON r.id=l.receipt_id WHERE l.id=${r.debitLedgerId}::uuid FOR SHARE`)).rows[0],m=cashObject(row?.metadata),v=cashObject(row?.receipt_result);
    const payload={userId:s.userId,coins:r.coins,orderKind:"shipment",orderId:s.id,businessKey:`fund:shipment:${s.id}`,requestId:r.operationKey};
    if(!row||row.unit!=="COIN_V1"||Number(row.user_id)!==s.userId||Number(row.delta_coins)!==-r.coins||row.kind!=="CHECKOUT"||row.reverses_id||row.business_key!==`fund:shipment:${s.id}`||row.receipt_id!==r.coinReceiptId||m.orderKind!=="shipment"||m.orderId!==s.id||m.callerBusinessKey!==`sea:coin:${s.id}`||Number(row.actor_id)!==s.userId||row.request_id!==r.operationKey||row.operation!=="funding.debit"||row.request_hash!==coinHash({operation:"funding.debit",payload})||v.state!=="CONFIRMED"||v.receiptId!==r.coinReceiptId||v.ledgerId!==r.debitLedgerId||v.coins!==r.coins)return fail("SEA_FUNDING_COIN_ORIGINAL_RECEIPT_INVALID");
  }else if(r.debitLedgerId||r.coinReceiptId)return fail("SEA_FUNDING_COIN_ORIGINAL_RECEIPT_INVALID");
  if(r.inventoryId){
    const basis=seaFundingBenefitBasis((await import("./seaExpressSettlement")).assertSeaSettlementReady({...s,totalCost:Number(centsToCashDecimal(BigInt(r.grossCents))),pointsDiscount:"0",pointsUsed:"0"})!);
    if(basis.eligibleMainCents!==r.eligibleMainCents||basis.existingMainDiscountCents!==r.existingMainDiscountCents)return fail("SEA_FUNDING_ITEM_BASIS_INVALID");
    const u=(await tx.execute(sql`SELECT u.*,i.status,i.user_id AS owner,i.used_order_id,i.used_order_kind,r.operation,r.request_hash,r.result FROM piggy_coin_item_uses u JOIN piggy_coin_inventory i ON i.id=u.inventory_id JOIN piggy_coin_receipts r ON r.request_id='item-consume:'||i.id::text AND r.actor_id=i.user_id WHERE u.id=${r.useId}::uuid FOR SHARE`)).rows[0];
    const payload={userId:s.userId,inventoryId:r.inventoryId,orderKind:"shipment",orderId:s.id,eligibleMoneyCents:r.eligibleMainCents,existingDiscountCents:r.existingMainDiscountCents,businessKey:`sea:item:${s.id}`};
    if(!u||u.state!=="CONSUMED"||u.status!=="USED"||Number(u.user_id)!==s.userId||Number(u.owner)!==s.userId||u.inventory_id!==r.inventoryId||u.order_kind!=="shipment"||Number(u.order_id)!==s.id||u.used_order_kind!=="shipment"||Number(u.used_order_id)!==s.id||Number(u.benefit_money_cents)!==r.itemTotalDiscountCents||u.business_key!==`sea:item:${s.id}`||u.operation!=="item.consume"||u.request_hash!==coinHash({operation:"item.consume",payload})||cashObject(u.result).useId!==r.useId||String(cashObject(u.result).incrementalDiscountCents)!==r.itemDiscountCents)return fail("SEA_FUNDING_ITEM_ORIGINAL_RECEIPT_INVALID");
  }else if(r.useId||r.itemDiscountCents!=="0")return fail("SEA_FUNDING_ITEM_ORIGINAL_RECEIPT_INVALID");
  return r;
}
export async function writeSeaCashFundingTx(tx:ShipmentTx,s:Shipment,p:Payment,r:SeaFundingSnapshot) {
  if(r.cashCents==="0")return;
  const [w]=await tx.select().from(wallets).where(eq(wallets.userId,s.userId)).for("update");if(!w)return fail("SEA_CASH_WALLET_REQUIRED");
  const {changeCashWalletBalanceTx}=await import("./cashWallet");
  const at=new Date(),before=decimalToCashCents(w.balance),next=await changeCashWalletBalanceTx(tx,w,-BigInt(r.cashCents),at),full=r.providerCents==="0",id=r.cashOperationId!;
  const evidence={version:2,policy:"SEA_CASH_FUNDING_V2",operationId:id,requestHash:r.requestHash,fundingReceiptHash:r.receiptHash,shipmentFingerprint:cashHash({shipmentId:s.id,userId:s.userId,netCents:r.netCents,receiptHash:r.receiptHash}),shipmentId:s.id,userId:s.userId,actorId:s.userId,walletId:w.id,paymentId:p.id,feeCents:r.totalPaidCents,baseNetCents:r.netCents,handlingFeeCents:r.handlingFeeCents,cashCents:r.cashCents,transferCents:r.providerCents,mode:full?"CASH_FULL":"MIXED",balanceBeforeCents:before.toString(),balanceAfterCents:decimalToCashCents(next.balance).toString(),appliedRevision:s.revision,paidAt:full?at.toISOString():null,appliedAt:at.toISOString()};
  const [event]=await tx.insert(shipmentStatusEvents).values({shipmentId:s.id,userId:s.userId,actorUserId:s.userId,previousStatus:"PENDING_PAYMENT",status:full?"PENDING":s.status,source:"cash_wallet",action:full?"SHIPMENT_CASH_PAID":"CASH_APPLIED",dedupeKey:`${full?"cash_paid":"cash_apply"}_${id}`,shipmentRevision:s.revision,metadata:evidence,createdAt:at}).returning();if(!event)return fail("SEA_CASH_EVENT_WRITE_FAILED");
  await tx.insert(cashWalletOperations).values({id,kind:"SHIPMENT_APPLY",userId:s.userId,walletId:w.id,actorId:s.userId,operationKey:r.operationKey,requestHash:r.requestHash,amountCents:BigInt(r.cashCents),balanceBeforeCents:before,balanceAfterCents:decimalToCashCents(next.balance),sourceKey:null,shipmentId:s.id,paymentId:p.id,reversesOperationId:null,legacyTransactionId:null,evidence,result:{operationId:id,operationKey:r.operationKey,shipmentId:s.id,paymentId:p.id,revision:s.revision,feeCents:r.totalPaidCents,cashAppliedCents:r.cashCents,remainingTransferCents:r.providerCents,balanceAfterCents:evidence.balanceAfterCents,mode:full?"CASH_FULL":"MIXED",paymentState:full?"PAID":"PENDING_TRANSFER",shipmentStatus:full?"PENDING":"PENDING_PAYMENT",paidAt:evidence.paidAt,eventId:event.id,replayed:false},createdAt:at});
  if(full)await tx.update(payments).set({status:"paid",paymentDate:at,updatedAt:at}).where(eq(payments.id,p.id));
}
/** Called only after a confirmed canonical cancellation in the parent transaction. */
export async function refundSeaFundingCoinsTx(tx:ShipmentTx,original:Shipment,cancelled:Shipment,actorId:number,evidenceReference:string) {
  const r=seaFundingSnapshot(original);if(!r)return null;
  if(cancelled.id!==original.id||cancelled.userId!==original.userId||!["CANCELLED","RETURNED"].includes(cancelled.status)||cancelled.revision<=original.revision||!Number.isSafeInteger(actorId)||actorId<1||evidenceReference!==`CONFIRMED:shipment_cancel:${original.id}:revision:${original.revision}`)return fail("SEA_FUNDING_CANCELLATION_AUTHORITY_REQUIRED");
  const ps=await tx.select().from(payments).where(and(eq(payments.relatedType,"shipment"),eq(payments.relatedId,original.id))).for("update");await readVerifiedSeaFundingTx(tx,original,ps);
  return r.debitLedgerId?piggyCoinFundingTx(tx).refund({userId:original.userId,debitLedgerId:r.debitLedgerId,businessKey:`sea:refund:${original.id}`,requestId:`sea_coin_refund_${original.id}`}):null;
}
export async function assertSeaFundingMutationTx(tx:ShipmentTx,before:Shipment,data:Partial<Shipment>) {
  const r=seaFundingSnapshot(before);if(!r)return;
  const ps=await tx.select().from(payments).where(and(eq(payments.relatedType,"shipment"),eq(payments.relatedId,before.id))).for("update");await readVerifiedSeaFundingTx(tx,before,ps);
  for(const key of ["totalCost","pointsDiscount","pointsUsed","paymentSurcharge","breakdownJson","userId","paymentMethod","transactionId","warehouseId","packageCount","totalWeight","totalCbm","totalCai"] as const)if(data[key]!==undefined&&cashHash(data[key])!==cashHash(before[key]))return fail("SEA_FUNDING_FINANCIAL_SNAPSHOT_IMMUTABLE");
}
export const newSeaCashOperationId=()=>randomUUID();

/** Read-only quote: never calls consume/debit, never creates accounts or receipts. */
export async function previewSeaFundingTx(tx:ShipmentTx,s:Shipment,settlement:VerifiedSeaSettlement,input:SeaFundingInput = {}) {
  await assertSeaFundingNumericTx(tx,s);
  if(Object.keys(input).some(k=>!["coins","inventoryId","cashCents"].includes(k)))return fail("SEA_FUNDING_INPUT_INVALID");
  const coins=input.coins??0;
  assertNewCheckoutCoins(coins,shipmentIntegerCheckoutRule(s.breakdownJson),true);
  if(!Number.isSafeInteger(coins)||coins<0||coins>9_000_000_000_000)return fail("SEA_FUNDING_COINS_INVALID");
  const [setting]=await tx.select().from(systemSettings).where(eq(systemSettings.key,"feature_config")).for("share");
  let config=setting?.value;if(typeof config==="string"){try{config=JSON.parse(config);}catch{return fail("SEA_FUNDING_SERVER_CONFIG_REQUIRED");}}
  const flags=cashObject(config);
  if(flags.transferEnabled!==true||(coins||input.inventoryId)&&flags.pointsEnabled!==true||input.cashCents!==undefined&&input.cashCents!=="0"&&flags.walletEnabled!==true)return fail("SEA_FUNDING_CHANNEL_DISABLED");
  const account=(await tx.execute(sql`SELECT balance_coins FROM piggy_coin_accounts WHERE user_id=${s.userId} FOR SHARE`)).rows[0];
  const availableCoins=Number(account?.balance_coins??0);
  if(!Number.isSafeInteger(availableCoins)||availableCoins<coins)return fail("SEA_FUNDING_COINS_INSUFFICIENT");
  const [wallet]=await tx.select().from(wallets).where(eq(wallets.userId,s.userId)).for("share");
  const availableCashCents=wallet?decimalToCashCents(wallet.balance):0n;
  const cash=input.cashCents===undefined?0n:cents(input.cashCents);
  if(cash>availableCashCents)return fail("SEA_CASH_INSUFFICIENT_BALANCE");
  const basis=seaFundingBenefitBasis(settlement);
  const candidates=(await tx.execute(sql`SELECT i.id,i.title,i.kind,i.benefit,u.id AS use_id,u.business_key,u.benefit_money_cents FROM piggy_coin_inventory i JOIN piggy_coin_item_uses u ON u.inventory_id=i.id WHERE i.user_id=${s.userId} AND u.user_id=${s.userId} AND i.status='AVAILABLE' AND u.state='REQUESTED' AND u.order_kind='shipment' AND u.order_id=${s.id} ORDER BY i.id FOR SHARE OF i,u`)).rows as any[];
  const requestedItems:Array<{inventoryId:string;title:string;useId:string;incrementalDiscountCents:string;totalDiscountCents:number}>=[];
  for(const i of candidates){
    const uses=(await tx.execute(sql`SELECT * FROM piggy_coin_item_uses WHERE inventory_id=${i.id}::uuid FOR SHARE`)).rows;
    if(uses.length!==1||i.business_key!==`item-request:${i.id}:shipment:${s.id}`||i.benefit_money_cents!==null||!["VOUCHER","SHIPPING_DISCOUNT"].includes(i.kind))continue;
    const benefit=cashObject(i.benefit);if(benefit.scope&&benefit.scope!=="shipment")continue;
    const receipts=(await tx.execute(sql`SELECT * FROM piggy_coin_receipts WHERE operation='useItem' AND result->>'useId'=${i.use_id} FOR SHARE`)).rows;
    const hash=coinHash({operation:"useItem",payload:{inventoryId:i.id,orderKind:"shipment",orderId:s.id}});
    if(!receipts.length||receipts.some(p=>Number(p.actor_id)!==s.userId||p.request_hash!==hash||cashObject(p.result).state!=="CONFIRMED"||cashObject(p.result).receiptId!==p.id||cashObject(p.result).itemState!=="REQUESTED"||cashObject(p.result).fulfilled!==false))continue;
    let concession:number;
    if(i.kind==="VOUCHER"){const n=Number(benefit.moneyCents);if(!Number.isSafeInteger(n)||n<1)continue;concession=Math.min(basis.eligibleMainCents,n);}
    else {const n=Number(benefit.discountPercent);if(!Number.isSafeInteger(n)||n<1||n>=100)continue;concession=Number((BigInt(basis.eligibleMainCents)*BigInt(100-n)+50n)/100n);}
    const totalDiscountCents=Math.max(basis.existingMainDiscountCents,concession),incremental=totalDiscountCents-basis.existingMainDiscountCents;
    if(incremental>0)requestedItems.push({inventoryId:i.id,title:i.title,useId:i.use_id,incrementalDiscountCents:String(incremental),totalDiscountCents});
  }
  const item=input.inventoryId?requestedItems.find(i=>i.inventoryId===input.inventoryId!.toLowerCase()):undefined;
  if(input.inventoryId&&!item)return fail("SEA_REQUESTED_ITEM_REQUIRED");
  const gross=decimalToCashCents(s.totalCost),itemDiscount=BigInt(item?.incrementalDiscountCents??0),coinDiscount=BigInt(coins)*10n,net=gross-itemDiscount-coinDiscount;
  assertNewCheckoutWholeCents(gross,shipmentIntegerCheckoutRule(s.breakdownJson));assertNewCheckoutWholeCents(net,shipmentIntegerCheckoutRule(s.breakdownJson));assertNewCheckoutWholeCents(cash,shipmentIntegerCheckoutRule(s.breakdownJson));
  if(net<0n||net===0n&&!isNewSeaCoinZero(s,gross,itemDiscount,coinDiscount,coins,cash)&&(!item||coins!==0||cash!==0n||gross<=0n)||cash>net)return fail("SEA_FUNDING_AMOUNT_NOT_PAYABLE");
  return {unit:"COIN_V1" as const,input:{...(coins?{coins}:{}),...(item?{inventoryId:item.inventoryId}:{}),...(cash>0n?{cashCents:cash.toString()}: {})},availableCoins,remainingCoins:availableCoins-coins,availableCashCents:availableCashCents.toString(),remainingCashCents:(availableCashCents-cash).toString(),requestedItems,grossCents:gross.toString(),itemDiscountCents:itemDiscount.toString(),coinDiscountCents:coinDiscount.toString(),netCents:net.toString(),cashCents:cash.toString(),...basis,...(net===0n&&coins>0&&shipmentIntegerCheckoutRule(s.breakdownJson)?{integerCheckoutRule:shipmentIntegerCheckoutRule(s.breakdownJson)!}:{})};
}
