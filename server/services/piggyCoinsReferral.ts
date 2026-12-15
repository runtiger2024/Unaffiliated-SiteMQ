import { sql } from "drizzle-orm";
import { coinFail, coinHash, coinInt, lockPiggyCoins, postPiggyCoinLedgerTx, type PiggyCoinTx } from "./piggyCoinsFunding";
import { readPiggyCoinRulesTx } from "./piggyCoinsRules";
import { quoteMembershipReferral } from "./businessMembershipBenefits";
import { dailyShipmentAppliesTx, readDailyQuoteTx } from "./piggyCoinsDailyBudget";
/** Called ONLY after canonical bridge has verified original full paid/proof authority. */
export async function capturePiggyCoinReferralPaymentTx(tx:PiggyCoinTx,row:any,input:{paymentId:number;occurredAt:Date},identityHash:string):Promise<boolean> {
 const catalog=(await tx.execute(sql`SELECT to_regclass('piggy_coin_policy') AS p,to_regclass('piggy_coin_bindings') AS b`)).rows[0];if(!catalog?.p||!catalog?.b)return false;
 await lockPiggyCoins(tx);
 const binding=(await tx.execute(sql`SELECT * FROM piggy_coin_bindings WHERE customer_id=${row.userId} FOR SHARE`)).rows[0];if(!binding)return false;
 // Existing original COIN binding owns its policy branch forever, including disabled NEW operations.
 const policy=await readPiggyCoinRulesTx(tx);
 const paidAt=new Date(input.occurredAt).toISOString();
 if(new Date(binding.referred_at)>input.occurredAt)return true;
 const customer=(await tx.execute(sql`SELECT "referrerId" FROM users WHERE id=${row.userId} FOR SHARE`)).rows[0];if(Number(customer?.referrerId)!==Number(binding.owner_id))return coinFail("COIN_REFERRAL_BINDING_IDENTITY_REQUIRED");
 const old=(await tx.execute(sql`SELECT * FROM piggy_coin_referral_sources WHERE shipment_id=${row.id} FOR UPDATE`)).rows[0];
 if(old){if(old.origin_identity_hash!==identityHash)return coinFail("COIN_REFERRAL_ORIGIN_MISMATCH","CONFLICT");return true;}
 const bases=binding.mode==="AMBASSADOR"?[400,600,1000]:[200,300,500];
 let metadata:any;
 const canonical=(await tx.execute(sql`SELECT * FROM shipments WHERE id=${row.id} FOR SHARE`)).rows[0];
 if(await dailyShipmentAppliesTx(tx,canonical,input.occurredAt)){
   const saved=await readDailyQuoteTx(tx,canonical);
   if(saved.quote.ownerId!==Number(binding.owner_id)||saved.quote.mode!==binding.mode)return coinFail("COIN_DAILY_REFERRAL_QUOTE_IDENTITY_REQUIRED");
   const quotes=saved.quote.rewards.referralCoins.map((coins:number)=>({coins,multiplierBps:10000,benefit:saved.quote.referrerBenefit}));
   metadata={version:2,unit:"COIN_V1",bases:saved.quote.rewards.referralCaps,quotes,quotesHash:coinHash(quotes),dailyQuote:saved};
 }else{
   if(policy.dailyRewards&&(!policy.dailyRewards.effectiveAt||new Date(canonical.createdAt).getTime()>=Date.parse(policy.dailyRewards.effectiveAt)))return true;
   if(!policy.enabled||!policy.effectiveAt||paidAt<policy.effectiveAt)return true;
   // Prior accepted policy and snapshots are not repriced by the new policy.
   const quotes=[];for(const baseCoins of bases)quotes.push(await quoteMembershipReferral(tx as any,{ownerId:Number(binding.owner_id),at:input.occurredAt,unit:"COIN_V1",baseCoins,ordinaryMultiplierBps:10000}));
   metadata={version:1,unit:"COIN_V1",bases,quotes,quotesHash:coinHash(quotes)};
 }
 await tx.execute(sql`INSERT INTO piggy_coin_referral_sources(shipment_id,customer_id,owner_id,mode,payment_id,paid_at,rule_revision,origin_identity_hash,metadata) VALUES(${row.id},${row.userId},${Number(binding.owner_id)},${binding.mode},${input.paymentId},${input.occurredAt},${Number(binding.rule_revision)},${identityHash},${JSON.stringify(metadata)}::jsonb)`);
 return true;
}
/** Not a router procedure. Re-read canonical completed shipment, completion event and unrefunded
 * original payment inside the parent transaction; never award from client declared paid/completed. */
export async function awardReferralTx(tx:PiggyCoinTx,row:any,input:{completionEventId:number;actorId:number;at:Date}) {
 await lockPiggyCoins(tx);
 const source=(await tx.execute(sql`SELECT * FROM piggy_coin_referral_sources WHERE shipment_id=${row.id} FOR UPDATE`)).rows[0];if(!source)return {state:"NO_SOURCE" as const};
 if(source.status==="AWARDED")return {state:"REPLAYED" as const,ledgerId:source.ledger_id,coins:Number(source.coins)};
 if(source.status==="EXPIRED")return {state:"EXPIRED" as const};
 const s=(await tx.execute(sql`SELECT * FROM shipments WHERE id=${row.id} FOR UPDATE`)).rows[0];
 const e=(await tx.execute(sql`SELECT * FROM shipment_status_events WHERE id=${input.completionEventId} AND "shipmentId"=${row.id} FOR SHARE`)).rows[0];
 const same=(a:any,b:any)=>new Date(a).getTime()===new Date(b).getTime();
 if(!s||Number(s.userId)!==Number(source.customer_id)||s.status!=="DELIVERED"||!s.completedAt||!s.deliveredAt||!same(s.completedAt,input.at)||new Date(s.deliveredAt)>input.at||new Date(source.paid_at)>new Date(s.deliveredAt)||!e||e.action!=="CONFIRM_COMPLETE"||e.source!=="shipment_completion"||Number(e.userId)!==Number(s.userId)||Number(e.actorUserId)!==input.actorId||Number(e.shipmentRevision)!==Number(s.revision)||!same(e.createdAt,input.at))return coinFail("COIN_CANONICAL_COMPLETION_REQUIRED");
 const p=(await tx.execute(sql`SELECT * FROM payments WHERE id=${Number(source.payment_id)} AND "relatedId"=${row.id} AND "relatedType"='shipment' FOR UPDATE`)).rows[0];
 if(!p||p.status!=="paid"||Number(p.userId)!==Number(source.customer_id)||!same(p.paymentDate,source.paid_at)||Number(p.refundAmount??0)!==0)return coinFail("COIN_CANONICAL_UNREFUNDED_PAID_REQUIRED");
 const old=(await tx.execute(sql`SELECT metadata FROM shipment_status_events WHERE "shipmentId"=${row.id} AND "dedupeKey"='referral_reward_origin_v1' FOR SHARE`)).rows[0];
 if(old?.metadata?.branch!=="COIN_V1"||old.metadata.identityHash!==source.origin_identity_hash)return coinFail("COIN_EXCLUSIVE_REFERRAL_DECISION_REQUIRED");
 const n=(await tx.execute(sql`SELECT count(*)::integer AS n FROM piggy_coin_referral_sources WHERE customer_id=${Number(source.customer_id)} AND status='AWARDED'`)).rows[0].n;
 const ordinal=Number(n)+1;
 if(ordinal>3){await tx.execute(sql`UPDATE piggy_coin_referral_sources SET status='EXPIRED' WHERE shipment_id=${row.id}`);return {state:"LIMIT_REACHED" as const};}
 const metadata=source.metadata;if(!metadata||metadata.unit!=="COIN_V1"||coinHash(metadata.quotes)!==metadata.quotesHash)return coinFail("COIN_REFERRAL_QUOTE_SNAPSHOT_REQUIRED");
 if(metadata.version===2){
   const saved=await readDailyQuoteTx(tx,s);
   if(coinHash(saved)!==coinHash(metadata.dailyQuote))return coinFail("COIN_DAILY_REFERRAL_RESERVATION_MISMATCH");
 }
 const q=metadata.quotes[ordinal-1],coins=coinInt(q?.coins,metadata.version===2?0:1);
 const posted=coins===0?{ledgerId:null,coins:0}:await postPiggyCoinLedgerTx(tx,{userId:Number(source.owner_id),deltaCoins:coins,kind:"REFERRAL",businessKey:`referral:shipment:${row.id}`,metadata:{shipmentId:row.id,paymentId:Number(source.payment_id),customerId:Number(source.customer_id),completionEventId:input.completionEventId,ordinal,mode:source.mode,unit:"COIN_V1",baseCoins:metadata.bases[ordinal-1],multiplierBps:q.multiplierBps,benefit:q.benefit??null,quoteHash:coinHash(q),...(metadata.version===2?{ruleVersion:"DAILY_3PCT_V2",referralBps:metadata.dailyQuote.quote.rewards.referralBps,paidMainCents:metadata.dailyQuote.quote.basis.paidMainCents,reservationAlreadyCosted:true}: {})}});
 await tx.execute(sql`UPDATE piggy_coin_referral_sources SET status='AWARDED',ordinal=${ordinal},coins=${coins},completion_event_id=${input.completionEventId},ledger_id=${posted.ledgerId}::uuid WHERE shipment_id=${row.id} AND status='PENDING'`);
 return {state:"RELEASED" as const,...posted};
}
export async function expirePiggyCoinReferralTx(tx:PiggyCoinTx,shipmentId:number){await lockPiggyCoins(tx);await tx.execute(sql`UPDATE piggy_coin_referral_sources SET status='EXPIRED' WHERE shipment_id=${shipmentId} AND status='PENDING'`);return {state:"EXPIRED" as const};}
