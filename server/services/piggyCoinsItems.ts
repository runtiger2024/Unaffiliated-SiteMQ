import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { coinFail, coinHash, coinId, coinInt, coinKey, coinReceiptTx, lockPiggyCoins, type PiggyCoinTx } from "./piggyCoinsFunding";

export interface ConsumePiggyCoinItemInput {userId:number;inventoryId:string;orderKind:"shipment"|"mall";orderId:number;eligibleMoneyCents:number;existingDiscountCents:number;businessKey:string}
/** Server only: caller must lock canonical owned order and price first. eligibleMoneyCents is BEFORE
 * existing discount. A card or voucher chooses the greater concession, not stacked concessions.
 * Actual checkout must save returned totalDiscountCents; incrementalDiscountCents alone is new saving.
 * Transaction failure rolls back consumption. After commit, no client release/reuse is allowed;
 * confirmed order cancellation must be manually reconciled (never automatically clone a coupon).
 */
export async function consumePiggyCoinItemTx(tx:PiggyCoinTx,input:ConsumePiggyCoinItemInput) {
 coinId(input.userId);coinId(input.orderId);coinKey(input.businessKey);
 const eligible=coinInt(input.eligibleMoneyCents),existing=coinInt(input.existingDiscountCents);
 if(existing>eligible)return coinFail("COIN_ITEM_DISCOUNT_BASIS_INVALID");
 if(!["shipment","mall"].includes(input.orderKind))return coinFail("COIN_ITEM_ORDER_KIND_REQUIRED");
 // Same order -> coin -> inventory lock order as the canonical cashier. Never acquire an order
 // after the global coin lock: useItem only reads ownership and checkout revalidates it here.
 const table=input.orderKind==="shipment"?sql`shipments`:sql`mall_orders`;
 const order=(await tx.execute(sql`SELECT id,"userId" FROM ${table} WHERE id=${input.orderId} FOR UPDATE`)).rows[0];
 if(!order||Number(order.userId)!==input.userId)return coinFail("COIN_ITEM_OWNED_ORDER_REQUIRED","NOT_FOUND");
 await lockPiggyCoins(tx);
 const other=(await tx.execute(sql`SELECT inventory_id FROM piggy_coin_item_uses WHERE user_id=${input.userId} AND order_kind=${input.orderKind} AND order_id=${input.orderId} AND inventory_id<>${input.inventoryId}::uuid AND state IN ('REQUESTED','CONSUMED')`)).rows;
 if(other.length)return coinFail("COIN_ITEM_ONE_PER_ORDER","CONFLICT");
 const r=(await tx.execute(sql`SELECT * FROM piggy_coin_inventory WHERE id=${input.inventoryId}::uuid AND user_id=${input.userId} FOR UPDATE`)).rows[0];
 if(!r)return coinFail("COIN_ITEM_NOT_FOUND","NOT_FOUND");
 const uses=(await tx.execute(sql`SELECT * FROM piggy_coin_item_uses WHERE inventory_id=${r.id}::uuid FOR UPDATE`)).rows;
 if(uses.some(u=>Number(u.user_id)!==input.userId||u.order_kind!==input.orderKind||Number(u.order_id)!==input.orderId))return coinFail("COIN_ITEM_REQUEST_ORDER_MISMATCH","CONFLICT");
 const prior=uses.find(u=>u.state==="CONSUMED"),requested=uses.filter(u=>u.state==="REQUESTED");
 const requestId=`item-consume:${r.id}`;
 const payload={...input,inventoryId:r.id as string,eligibleMoneyCents:eligible,existingDiscountCents:existing};
 const saved=(await tx.execute(sql`SELECT * FROM piggy_coin_receipts WHERE actor_id=${input.userId} AND request_id=${requestId} FOR UPDATE`)).rows[0];
 if(prior){
  if(prior.business_key!==input.businessKey||r.status!=="USED"||r.used_order_kind!==input.orderKind||Number(r.used_order_id)!==input.orderId)return coinFail("COIN_ITEM_ALREADY_USED","CONFLICT");
  if(saved){
   if(saved.operation!=="item.consume"||saved.request_hash!==coinHash({operation:"item.consume",payload}))return coinFail("COIN_REQUEST_ID_PAYLOAD_MISMATCH","CONFLICT");
   const result=saved.result;
   if(result.state!=="CONFIRMED"||result.receiptId!==saved.id||result.useId!==prior.id||result.inventoryId!==r.id||result.totalDiscountCents!==coinInt(prior.benefit_money_cents)||result.incrementalDiscountCents!==result.totalDiscountCents-existing)return coinFail("COIN_ITEM_CONSUMPTION_RECEIPT_INVALID","CONFLICT");
   const {receiptId:_,...original}=result;
   return original as {state:"CONFIRMED";useId:string;inventoryId:string;totalDiscountCents:number;incrementalDiscountCents:number;benefit:any};
  }
  // Read-only compatibility for already committed pre-receipt consumption. Do not rewrite old
  // uses, old REQUESTED rows, or ledgers in a replay; those need explicit manual reconciliation.
  return {state:"CONFIRMED" as const,useId:prior.id as string,inventoryId:r.id as string,totalDiscountCents:coinInt(prior.benefit_money_cents),incrementalDiscountCents:Math.max(0,Number(prior.benefit_money_cents)-existing),benefit:r.benefit};
 }
 if(saved||requested.length>1)return coinFail("COIN_ITEM_CONSUMPTION_STATE_INVALID","CONFLICT");
 if(r.status!=="AVAILABLE"||!["VOUCHER","SHIPPING_DISCOUNT"].includes(r.kind))return coinFail("COIN_ITEM_NOT_CHECKOUT_FULFILLABLE");
 const benefit=r.benefit??{};
 if(benefit.scope&&benefit.scope!==input.orderKind)return coinFail("COIN_ITEM_SCOPE_MISMATCH");
 const pending=requested[0];
 if(pending){
  const expectedKey=`item-request:${r.id}:${input.orderKind}:${input.orderId}`;
  if(pending.business_key!==expectedKey||pending.benefit_money_cents!==null)return coinFail("COIN_ITEM_REQUEST_PAYLOAD_MISMATCH","CONFLICT");
  // The original App receipt is immutable proof of the REQUESTED payload, not fulfillment.
  const receipts=(await tx.execute(sql`SELECT * FROM piggy_coin_receipts WHERE operation='useItem' AND result->>'useId'=${pending.id} FOR UPDATE`)).rows;
  const hash=coinHash({operation:"useItem",payload:{inventoryId:r.id,orderKind:input.orderKind,orderId:input.orderId}});
  if(!receipts.length||receipts.some(p=>Number(p.actor_id)!==input.userId||p.request_hash!==hash||p.result.state!=="CONFIRMED"||p.result.receiptId!==p.id||p.result.itemState!=="REQUESTED"||p.result.fulfilled!==false))return coinFail("COIN_ITEM_REQUEST_RECEIPT_INVALID","CONFLICT");
 }
 let concession:number;
 if(r.kind==="VOUCHER")concession=Math.min(eligible,coinInt(benefit.moneyCents,1));
 else {const pct=coinInt(benefit.discountPercent,1);if(pct>=100)return coinFail("COIN_ITEM_DISCOUNT_INVALID");concession=Number((BigInt(eligible)*BigInt(100-pct)+BigInt(50))/BigInt(100));}
 const totalDiscountCents=Math.max(existing,concession);
 if(totalDiscountCents<=existing)return coinFail("COIN_ITEM_NOT_BETTER_THAN_EXISTING_DISCOUNT");
 const consumed=await coinReceiptTx(tx,input.userId,requestId,"item.consume",payload,async()=>{
  const useId=(pending?.id??randomUUID()) as string;
  if(pending){
   const changed=(await tx.execute(sql`UPDATE piggy_coin_item_uses SET state='CONSUMED',benefit_money_cents=${totalDiscountCents},business_key=${input.businessKey} WHERE id=${useId}::uuid AND state='REQUESTED' RETURNING id`)).rows;
   if(changed.length!==1)return coinFail("COIN_ITEM_REQUEST_CHANGED","CONFLICT");
  }else await tx.execute(sql`INSERT INTO piggy_coin_item_uses(id,inventory_id,user_id,order_kind,order_id,state,benefit_money_cents,business_key) VALUES(${useId}::uuid,${r.id}::uuid,${input.userId},${input.orderKind},${input.orderId},'CONSUMED',${totalDiscountCents},${input.businessKey})`);
  const changed=(await tx.execute(sql`UPDATE piggy_coin_inventory SET status='USED',used_order_kind=${input.orderKind},used_order_id=${input.orderId},used_at=now() WHERE id=${r.id}::uuid AND status='AVAILABLE' RETURNING id`)).rows;
  if(changed.length!==1)return coinFail("COIN_ITEM_INVENTORY_CHANGED","CONFLICT");
  return {useId,inventoryId:r.id as string,totalDiscountCents,incrementalDiscountCents:totalDiscountCents-existing,benefit};
 });
 const {receiptId:_,...result}=consumed;
 return result;
}
