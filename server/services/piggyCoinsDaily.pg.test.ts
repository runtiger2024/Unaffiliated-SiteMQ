import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { dailyCoins, dailyRewards, readDailyPaidMain, dailyBasisMatches } from './piggyCoinsDailyMath';
import { reserveDailyShipmentQuoteTx, reviseDailyShipmentQuoteTx, readDailyQuoteTx, reserveDailyCostTx, reserveDailyActivityTx } from './piggyCoinsDailyBudget';
import { captureDailySelfPaymentTx, releaseDailySelfRewardTx } from './piggyCoinsDailySettlement';
import { captureShipmentReferralRewardPayment, releaseShipmentOrdinaryReferralReward } from './ordinaryReferralRewardBusinessBridge';
import { createPiggyCoinsRouter } from '../routers/piggyCoins';
import { piggyCoinFundingTx } from './piggyCoinsFunding';
const root='/home/ubuntu/reports/app-major-revision-v22-20261214-1903';
const pool=new Pool({host:'127.0.0.1',port:56583,user:'ubuntu',database:'rewards_budget_qa',max:8});
const db=drizzle(pool), q=(s:string,p:any[]=[])=>pool.query(s,p);
const caller=(id:number)=>createPiggyCoinsRouter(db).createCaller({user:{id,role:id===9?'admin':'user'},req:{headers:{}},res:{}} as any);
const start=new Date(Date.now()-60000), later=new Date(Date.now()+10000);
const rows=new Map<number,any>();
const paymentInput=(id:number)=>({paymentId:id+10000,proofEventId:id+20000,occurredAt:later,actorId:9,originalReceipt:'CONFIRMED' as const});
async function order(id:number,userId:number,main=100000,excluded=10000,offset=0){
 const row={id,userId,createdAt:new Date(),revision:1,status:'PENDING',totalCost:(main+excluded-offset)/100,pointsDiscount:offset/100,paymentSurcharge:20,breakdownJson:{checkoutBenefitBasis:{version:1,unit:'TWD_CENTS',origin:'ORIGINAL_SERVER_PRICING',eligibleMainCents:main,existingMainDiscountCents:0,totalCents:main+excluded},agentRewardFinancialSplit:{version:1,origin:'ORIGINAL_SERVER_PRICING',mainShippingMoneyCents:main,excludedMoneyCents:excluded,totalMoneyCents:main+excluded}}};
 await q(`INSERT INTO shipments(id,"userId","createdAt","totalCost","pointsDiscount","paymentSurcharge","breakdownJson") VALUES($1,$2,$3,$4,$5,$6,$7)`,[id,userId,row.createdAt,row.totalCost,row.pointsDiscount,row.paymentSurcharge,JSON.stringify(row.breakdownJson)]);
 rows.set(id,row);return row;
}
async function paid(row:any){
 await q(`INSERT INTO payments(id,"userId","relatedId","relatedType",status,amount,"paymentDate") VALUES($1,$2,$3,'shipment','paid',$4,$5)`,[row.id+10000,row.userId,row.id,row.totalCost+20,later]);
 await q(`INSERT INTO payment_proof_events VALUES($1,$2,'APPROVED',9,'synthetic:daily:proof',$3,$4)`,[row.id+20000,row.id,'a'.repeat(64),later]);
}
async function capture(row:any){return db.transaction(async tx=>{await tx.execute(sql`SELECT id FROM shipments WHERE id=${row.id} FOR UPDATE`); const self=await captureDailySelfPaymentTx(tx,row,paymentInput(row.id));const referral=await captureShipmentReferralRewardPayment(tx as any,row,paymentInput(row.id));return {self,referral};});}
async function completion(row:any){const at=new Date(later.getTime()+1000);await q(`UPDATE shipments SET status='DELIVERED',"completedAt"=$2,"deliveredAt"=$2,revision=2 WHERE id=$1`,[row.id,at]); const e=(await q(`INSERT INTO shipment_status_events("shipmentId","userId",source,action,"actorUserId","shipmentRevision","createdAt") VALUES($1,$2,'shipment_completion','CONFIRM_COMPLETE',9,2,$3) RETURNING id`,[row.id,row.userId,at])).rows[0].id;return {completionEventId:e,actorId:9,at};}
async function release(row:any,input:any){return db.transaction(async tx=>{await tx.execute(sql`SELECT id FROM shipments WHERE id=${row.id} FOR UPDATE`);return {self:await releaseDailySelfRewardTx(tx,row,input),referral:await releaseShipmentOrdinaryReferralReward(tx as any,row,input)};});}
async function membership(userId:number){const id=randomUUID(),dto={id,accountId:userId,version:1,status:'APPROVED',startsAt:start.toISOString(),endsAt:new Date(Date.now()+86400000).toISOString(),review:{adminId:9},snapshot:{schemaVersion:1,revision:'synthetic:membership:daily',enabled:true,annualFeeCents:360000,spendingThresholdCents:0,discountBps:100,referralMultiplierBps:999999,validityDays:365,termsText:'QA ONLY',spendingLookbackDays:30,spendingBasis:'DELIVERED_SHIPMENT_PAID_TOTAL_V1'}};await q(`INSERT INTO business_membership_applications(id,owner_id,version,status,dto) VALUES($1,$2,1,'APPROVED',$3);`,[id,userId,JSON.stringify(dto)]);await q(`INSERT INTO business_membership_bank_claims VALUES($1,$2,360000,9)`,['synthetic_'+id,id]);}
beforeAll(async()=>{
 await q(readFileSync(root+'/tools/piggy-coins-fixture.sql','utf8'));
 await q(`ALTER TABLE shipments ADD "createdAt" timestamp,ADD "totalCost" numeric(14,2),ADD "pointsDiscount" numeric(14,2),ADD "paymentSurcharge" numeric(14,2),ADD "breakdownJson" jsonb;`);
 await q(readFileSync(root+'/drafts/piggy-coins.sql','utf8'));await q(readFileSync(root+'/drafts/membership.sql','utf8'));
 expect((await q('SHOW server_version')).rows[0].server_version).toBe('17.12');
 await q(`INSERT INTO users(id,"openId","memberNo","referralCode",role,"createdAt") SELECT n,'synthetic_daily_'||n,'RPQA'||n,'RPQA'||n,CASE WHEN n=9 THEN 'admin' ELSE 'user' END,now() FROM generate_series(1,30)n`);
 await q(`UPDATE piggy_coin_policy SET enabled=true,effective_at=$1,config=jsonb_build_object('dailyRewards',jsonb_build_object('version',2,'effectiveAt',$2::text))`,[start,start.toISOString()]);
 for(const [customer,owner,mode] of [[11,1,'ORDINARY'],[12,2,'ORDINARY'],[13,3,'AMBASSADOR']]){await q(`UPDATE users SET "referrerId"=$2 WHERE id=$1`,[customer,owner]);await q(`INSERT INTO piggy_coin_bindings(customer_id,owner_id,mode,rule_revision,effective_at,referred_at) VALUES($1,$2,$3,1,$4,$4)`,[customer,owner,mode,start]);}
 await membership(2);await membership(3);await membership(12);
});
afterAll(()=>pool.end());
describe('real PostgreSQL17.12 daily rewards candidate',()=>{
 it('integer floor conversion; general self0; max not multiply; low-price proportional caps; trusted exclusions',()=>{
  expect(dailyCoins(19999,50)).toBe(9);expect(dailyCoins(20000,50)).toBe(10);
  expect(dailyRewards({paidMainCents:100000,budgetMainCents:100000,businessSelf:false,businessReferrer:false,ambassador:false})).toMatchObject({selfCoins:0,referralCoins:[50,50,50]});
  expect(dailyRewards({paidMainCents:10000000,budgetMainCents:10000000,businessSelf:true,businessReferrer:true,ambassador:true})).toMatchObject({selfCoins:5000,referralCoins:[400,600,1000],referralBps:100});
  expect(readDailyPaidMain({totalCost:'1099.99',pointsDiscount:'0.01',breakdownJson:{checkoutBenefitBasis:{version:1,unit:'TWD_CENTS',origin:'ORIGINAL_SERVER_PRICING',eligibleMainCents:100000,existingMainDiscountCents:0,totalCents:110000}}}).paidMainCents).toBe(99999);
  expect(()=>readDailyPaidMain({totalCost:1000,breakdownJson:{}})).toThrow('COIN_DAILY_MAIN_BASIS_REQUIRED');
 });
 it('quote reservation persists same TX, rollbacks leave no basis/reservation/quote; canonical paid fails closed without prior quote',async()=>{
  const row=await order(100,20);
  await expect(db.transaction(async tx=>{await reserveDailyShipmentQuoteTx(tx,row);throw Error('QUOTE_ROLLBACK');})).rejects.toThrow('QUOTE_ROLLBACK');
  expect((await q(`SELECT count(*)::int n FROM piggy_coin_receipts WHERE actor_id=20`)).rows[0].n).toBe(0);
  await paid(row);await expect(capture(row)).rejects.toThrow('COIN_DAILY_PRECOMMIT_QUOTE_REQUIRED');
  expect((await q(`SELECT count(*)::int n FROM piggy_coin_receipts WHERE operation='daily.self.source'`)).rows[0].n).toBe(0);
 });
 it('new quote fails closed above3% instead of silently cutting promised coins; source identity and original proof cannot be spoofed',async()=>{
  const expensive=await order(105,20);expensive.breakdownJson={...expensive.breakdownJson,checkoutBenefitBasis:{...expensive.breakdownJson.checkoutBenefitBasis,eligibleMainCents:104000,existingMainDiscountCents:4000},businessMembershipPricing:{version:1,unit:'TWD_CENTS',eligibleMainCents:104000,ordinaryMainDiscountCents:0,effectiveMainDiscountCents:4000,additionalDiscountCents:4000}} as any;await q(`UPDATE shipments SET "breakdownJson"=$2 WHERE id=$1`,[expensive.id,JSON.stringify(expensive.breakdownJson)]);
  await expect(db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,expensive))).rejects.toThrow('COIN_DAILY_BUDGET_EXCEEDED');
  expect((await q(`SELECT count(*)::int n FROM piggy_coin_receipts WHERE request_id LIKE '%shipment:105'`)).rows[0].n).toBe(0);
  const row=await order(106,20);await db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,row));await paid(row);
  await expect(db.transaction(tx=>captureDailySelfPaymentTx(tx,{...row,userId:21},paymentInput(row.id)))).rejects.toThrow('COIN_DAILY_CANONICAL_ORDER_REQUIRED');
  await expect(db.transaction(tx=>captureDailySelfPaymentTx(tx,row,{...paymentInput(row.id),proofEventId:999999}))).rejects.toThrow('COIN_DAILY_ORIGINAL_PROOF_REQUIRED');
  await expect(db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,{...row,totalCost:1}))).rejects.toThrow();
 });
 it('ordinary self0; first three referrals proportional50 not unconditional cap; concurrent completion and source replay one posting',async()=>{
  for(const id of [201,202,203,204]){const row=await order(id,11);const quote=await db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,row));expect(quote!.quote.rewards.referralCoins).toEqual([50,50,50]);await paid(row);await Promise.all([capture(row),capture(row)]);const e=await completion(row);const results=await Promise.all([release(row,e),release(row,e)]);expect(results[0].self.state).toBe("CONFIRMED");if(results[0].self.state!=="CONFIRMED")throw Error("SELF_SOURCE_REQUIRED");expect(results[0].self.coins).toBe(0);}
  expect((await q(`SELECT coins FROM piggy_coin_referral_sources WHERE customer_id=11 ORDER BY shipment_id`)).rows.map(r=>r.coins)).toEqual([50,50,50,0]);
  expect((await caller(1).summary()).balanceCoins).toBe(150);expect((await caller(11).summary()).balanceCoins).toBe(0);
 });
 it('business self0.5% and referral1% ignore historical multiplier, excludes surcharge/fees/offsets, durable rollback',async()=>{
  const row=await order(301,12,100000,10000,10000);const quote=await db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,row));expect(quote!.quote.rewards).toMatchObject({selfCoins:45,referralCoins:[90,90,90],referralBps:100});await paid(row);await capture(row);const e=await completion(row);
  await expect(db.transaction(async tx=>{await releaseDailySelfRewardTx(tx,row,e);await releaseShipmentOrdinaryReferralReward(tx as any,row as any,e);throw Error('RELEASE_ROLLBACK');})).rejects.toThrow('RELEASE_ROLLBACK');
  expect((await caller(2).summary()).balanceCoins).toBe(0);expect((await caller(12).summary()).balanceCoins).toBe(0);
  await Promise.all([release(row,e),release(row,e)]);expect((await caller(12).summary()).balanceCoins).toBe(45);expect((await caller(2).summary()).balanceCoins).toBe(90);
 });
 it('ambassador+business is high1% not multiplication; first3 caps400/600/1000 on sufficient main, fourth excluded',async()=>{
  for(const id of [401,402,403,404]){const row=await order(id,13,10000000,0);await db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,row));await paid(row);await capture(row);await release(row,await completion(row));}
  expect((await q(`SELECT coins FROM piggy_coin_referral_sources WHERE customer_id=13 ORDER BY shipment_id`)).rows.map(r=>r.coins)).toEqual([400,600,1000,0]);expect((await caller(3).summary()).balanceCoins).toBe(2000);
 });
 it('3% reservations serialize concurrent commitments; source replay and changed payload do not duplicate; redemption never re-costs',async()=>{
  const row=await order(501,21);const quote=await db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,row));await paid(row);await capture(row);
  const basis=(await q(`SELECT id FROM piggy_coin_receipts WHERE request_id='daily:basis:shipment:501'`)).rows[0].id;
  const make=(sourceKey:string)=>({actorId:21,sourceKey,basisReceiptId:basis,costCents:2000,purpose:'SOCIAL_ACTIVITY' as const,snapshot:{synthetic:sourceKey}});
  const both=await Promise.allSettled([db.transaction(tx=>reserveDailyCostTx(tx,make('test:cost:one'))),db.transaction(tx=>reserveDailyCostTx(tx,make('test:cost:two')))]);expect(both.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect(both.filter(x=>x.status==='rejected')).toHaveLength(1);
  const index=both[0].status==='fulfilled'?0:1,key=index===0?'test:cost:one':'test:cost:two';const same=await Promise.all([db.transaction(tx=>reserveDailyCostTx(tx,make(key))),db.transaction(tx=>reserveDailyCostTx(tx,make(key)))]);expect(same[0]).toEqual(same[1]);
  await expect(db.transaction(tx=>reserveDailyCostTx(tx,{...make(key),costCents:1}))).rejects.toThrow('COIN_REQUEST_ID_PAYLOAD_MISMATCH');
  const before=(await q(`SELECT count(*)::int n FROM piggy_coin_receipts WHERE operation='daily.reserve'`)).rows[0].n;
  await db.transaction(tx=>piggyCoinFundingTx(tx).debit({userId:3,requestId:'test:redeem:funding:one',businessKey:'synthetic:redeem:601',orderKind:'shipment',orderId:601,coins:10,integerNtd:true}));
  expect((await q(`SELECT count(*)::int n FROM piggy_coin_receipts WHERE operation='daily.reserve'`)).rows[0].n).toBe(before);expect(quote!.quote.costCents).toBe(0);
 });
 it('new social commitment requires full-period reservation before real router submit; rollback does not consume allocation',async()=>{
  const row=await order(601,22,10000000,0);await db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,row));await paid(row);await capture(row);await release(row,await completion(row));const basis=(await q(`SELECT id FROM piggy_coin_receipts WHERE request_id='daily:basis:shipment:601'`)).rows[0].id;
  const input={requestId:'activity_daily_reserved_0001',activityId:'threads_post',url:'https://threads.com/@qa/post/DAILYRES1',evidence:'synthetic evidence'};
  await expect(caller(22).submit(input)).rejects.toThrow('COIN_DAILY_ACTIVITY_PRECOMMIT_REQUIRED');
  await db.transaction(tx=>reserveDailyActivityTx(tx,{userId:22,activityId:'threads_post',commitmentKey:input.requestId,basisReceiptId:basis,coins:1000,periods:3}));
  const submitted=await caller(22).submit(input);await caller(9).adminReview({requestId:'activity_daily_review_0001',submissionId:submitted.submissionId,decision:'APPROVE',evidence:'admin synthetic verified'});expect((await caller(22).summary()).balanceCoins).toBe(1000);
  expect((await q(`SELECT result->>'costCents' n FROM piggy_coin_receipts WHERE request_id=$1`,['daily:reserve:activity:'+input.requestId])).rows[0].n).toBe('30000');
 });
 it('ambassador launch10000 remains independent without business or daily funding; old activity promise and old order not repriced',async()=>{
  const a=await caller(23).applyAmbassador({requestId:'ambassador_daily_apply_23',phrase:'DAILYPIG',url:'https://www.youtube.com/watch?v=abcdefghijk',durationSeconds:180,evidence:'synthetic video'});
  await caller(9).adminReview({requestId:'ambassador_daily_approve23',submissionId:a.submissionId,decision:'APPROVE',evidence:'admin verified 3m'});expect((await caller(23).summary()).balanceCoins).toBe(10000);
  const id=randomUUID();await q(`INSERT INTO piggy_coin_submissions(id,user_id,activity_id,evidence,coins,periods,rule_revision,created_at) VALUES($1,24,'threads_post','historic promise',1000,3,1,$2)`,[id,new Date(0)]);
  await caller(9).adminReview({requestId:'activity_old_review_keep',submissionId:id,decision:'APPROVE',evidence:'old content verified'});expect((await caller(24).summary()).balanceCoins).toBe(1000);
  const row=await order(701,25);row.createdAt=new Date(0);await q(`UPDATE shipments SET "createdAt"=$2 WHERE id=$1`,[row.id,row.createdAt]);expect(await db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,row))).toBeNull();await paid(row);expect((await db.transaction(tx=>captureDailySelfPaymentTx(tx,row,paymentInput(row.id)))).state).toBe('OFF');
 });
 it('A fixed original eligible budget excludes old discount/protection; actual server membership basis adds back only new concession',async()=>{
  const pricing=await import('./pricing');
  const frozen=await pricing.readMembershipFreightPricing(db as any,{ownerId:12,at:new Date(),ordinaryDiscountRate:1});
  const m=pricing.applyMembershipFreightPricing({eligibleMainCents:500000,legacyDiscountedShippingCents:500000,ordinaryDiscountRate:1,pricing:frozen})!;
  const basis=pricing.makeCheckoutBenefitBasis({mainKnown:true,mainBeforeDiscount:5000,excludedBeforeDiscount:0,ordinaryDiscountRate:1,legacyDiscountedShipping:5000,additionalServicesCost:250,totalCost:5200,membershipQuote:m});
  expect(m.additionalDiscountCents).toBe(5000);expect(basis!.existingMainDiscountCents).toBe(5000);
  const v=readDailyPaidMain({totalCost:5200,pointsDiscount:0,breakdownJson:{checkoutBenefitBasis:basis,businessMembershipPricing:m}});
  expect(v).toMatchObject({budgetMainCents:500000,rewardMainCents:495000,excludedCents:25000,dailyDiscountCents:5000});
  expect(dailyRewards({paidMainCents:v.rewardMainCents,budgetMainCents:v.budgetMainCents!,businessSelf:true,businessReferrer:true,ambassador:false})).toMatchObject({budgetCapCents:15000,selfCoins:247,referralCoins:[400,495,495]});
  const old=readDailyPaidMain({totalCost:4800,pointsDiscount:0,breakdownJson:{checkoutBenefitBasis:{...basis,existingMainDiscountCents:45000,totalCents:480000},businessMembershipPricing:{...m,ordinaryMainDiscountCents:40000,effectiveMainDiscountCents:45000}}});
  expect(old).toMatchObject({budgetMainCents:460000,rewardMainCents:455000,excludedCents:25000});
  expect(()=>readDailyPaidMain({totalCost:1,breakdownJson:{checkoutBenefitBasis:{...basis,totalCents:100},businessMembershipPricing:{...m,additionalDiscountCents:6000}}})).toThrow();
 });
 it('A near-full/full offsets fix 3% cap, floor rewards and serialize only one active basis; no superseded allocation or funding inflation',async()=>{
  const row=await order(750,12,495000,25000);
  row.breakdownJson.checkoutBenefitBasis={version:1,unit:'TWD_CENTS',origin:'ORIGINAL_SERVER_PRICING',eligibleMainCents:500000,existingMainDiscountCents:5000,totalCents:520000};
  (row.breakdownJson as any).businessMembershipPricing={version:1,unit:'TWD_CENTS',eligibleMainCents:500000,ordinaryMainDiscountCents:0,effectiveMainDiscountCents:5000,additionalDiscountCents:5000};
  await q(`UPDATE shipments SET "breakdownJson"=$2 WHERE id=$1`,[row.id,JSON.stringify(row.breakdownJson)]);
  const first=await db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,row));
  for(const [n,offset,self,ref] of [[1,492900,1,2],[2,494900,0,0],[3,520000,0,0]]) {
   row.totalCost=(520000-offset)/100;row.pointsDiscount=offset/100;
   await q(`UPDATE shipments SET "totalCost"=$2,"pointsDiscount"=$3 WHERE id=$1`,[row.id,row.totalCost,row.pointsDiscount]);
   const quote=await db.transaction(tx=>reviseDailyShipmentQuoteTx(tx,row,{reason:'CASHIER_COIN_SELECTION'}));
   expect(quote!.quote.revision).toBe(n+1);expect(quote!.quote.rewards).toMatchObject({budgetMainCents:500000,budgetCapCents:15000,selfCoins:self,referralCoins:[ref,ref,ref]});
   expect(quote!.quote.costCents).toBe(5000+(self+ref)*10);
   expect(await db.transaction(tx=>reviseDailyShipmentQuoteTx(tx,row,{reason:'CASHIER_COIN_SELECTION'}))).toEqual(quote);
   await expect(db.transaction(tx=>reserveDailyCostTx(tx,{actorId:12,sourceKey:'test:old:basis:'+n,basisReceiptId:first!.basisReceiptId,costCents:1,purpose:'SOCIAL_ACTIVITY',snapshot:{}}))).rejects.toThrow('COIN_DAILY_SUPERSEDED_BASIS_IMMUTABLE');
  }
  const saved=await db.transaction(tx=>readDailyQuoteTx(tx,row));
  expect(saved.quote.basis).toMatchObject({rewardMainCents:0,budgetMainCents:500000,excludedCents:0});
  const active=await q(`SELECT count(*)::int n,sum((r.result->>'costCents')::int)::int cost FROM piggy_coin_receipts r WHERE r.operation='daily.reserve' AND r.result->>'sourceKey' LIKE 'quote:shipment:750%' AND NOT EXISTS(SELECT 1 FROM piggy_coin_receipts v WHERE v.operation='daily.reserve.void' AND v.result->>'reservationId'=r.id::text)`);
  expect(active.rows[0]).toEqual({n:1,cost:5000});
  await expect(db.transaction(async tx=>{const forged={...row,totalCost:1000,breakdownJson:{...row.breakdownJson,checkoutBenefitBasis:{...row.breakdownJson.checkoutBenefitBasis,eligibleMainCents:600000,existingMainDiscountCents:5000,totalCents:620000},businessMembershipPricing:{...(row.breakdownJson as any).businessMembershipPricing,eligibleMainCents:600000,ordinaryMainDiscountCents:0,effectiveMainDiscountCents:5000}}};await tx.execute(sql`UPDATE shipments SET "totalCost"=1000,"breakdownJson"=${JSON.stringify(forged.breakdownJson)}::jsonb WHERE id=${row.id}`);return reviseDailyShipmentQuoteTx(tx,forged,{reason:'CASHIER_COIN_SELECTION'});})).rejects.toThrow('COIN_DAILY_FUNDING_BUDGET_BASIS_IMMUTABLE');
  // Original old receipt hash remains readable without rewriting or increasing its cap.
  const {coinHash}=await import('./piggyCoinsFunding');const current=readDailyPaidMain(rows.get(301));
  const legacy={paidMainCents:current.paidMainCents,dailyDiscountCents:current.dailyDiscountCents,excludedCents:current.excludedCents,originalTotalCents:current.originalTotalCents,offsetsCents:current.offsetsCents};
  expect(dailyBasisMatches({...legacy,basisHash:coinHash(legacy)},current)).toBe(true);
  await paid(row);await expect(db.transaction(async tx=>{await tx.execute(sql`UPDATE shipments SET "totalCost"=1,"pointsDiscount"=5199 WHERE id=${row.id}`);return reviseDailyShipmentQuoteTx(tx,{...row,totalCost:1,pointsDiscount:5199},{reason:'CASHIER_COIN_SELECTION'});})).rejects.toThrow('COIN_DAILY_USED_QUOTE_IMMUTABLE');
  expect(await db.transaction(tx=>readDailyQuoteTx(tx,row))).toEqual(saved);
 });
 it('new fixed budget rejects legacy split-only basis, preserving old qualified read without guessing minimum-charge main',async()=>{
  const row=await order(751,20);delete (row.breakdownJson as any).checkoutBenefitBasis;await q(`UPDATE shipments SET "breakdownJson"=$2 WHERE id=$1`,[row.id,JSON.stringify(row.breakdownJson)]);
  expect(readDailyPaidMain(row).budgetMainCents).toBeNull();await expect(db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,row))).rejects.toThrow('COIN_DAILY_ORIGINAL_QUALIFIED_BUDGET_BASIS_REQUIRED');
 });
 it('forged completion/refunded payment cannot mint; accepted source survives membership expiry / daily config disable',async()=>{
  const row=await order(801,12);await db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,row));await paid(row);await capture(row);const e=await completion(row);
  await expect(release(row,{...e,completionEventId:e.completionEventId+9999})).rejects.toThrow('COIN_CANONICAL_COMPLETION_REQUIRED');
  await q(`UPDATE payments SET "refundAmount"=1 WHERE id=$1`,[row.id+10000]);await expect(release(row,e)).rejects.toThrow('COIN_CANONICAL_UNREFUNDED_PAID_REQUIRED');await q(`UPDATE payments SET "refundAmount"=0 WHERE id=$1`,[row.id+10000]);
  await q(`UPDATE business_membership_applications SET status='REJECTED',dto=jsonb_set(dto,'{status}','"REJECTED"') WHERE owner_id IN(2,12)`);await q(`UPDATE piggy_coin_policy SET config=config-'dailyRewards'`);
  const before=(await caller(12).summary()).balanceCoins;await release(row,e);expect((await caller(12).summary()).balanceCoins).toBe(before+50);
  console.log('DAILY_PG_EVIDENCE',JSON.stringify({ledger:(await q(`SELECT kind,count(*)::int n,sum(delta_coins)::text total FROM piggy_coin_ledger GROUP BY kind ORDER BY kind`)).rows,receipt:(await q(`SELECT operation,count(*)::int n FROM piggy_coin_receipts GROUP BY operation ORDER BY operation`)).rows}));
 });
});
