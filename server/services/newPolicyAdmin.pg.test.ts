import { beforeAll, beforeEach, afterAll, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import express from 'express';
import type { Server } from 'node:http';
import { createExpressMiddleware } from '@trpc/server/adapters/express';
import { createTRPCProxyClient, httpLink } from '@trpc/client';
import superjson from 'superjson';
import { router } from '../_core/trpc';
import { createPiggyCoinsRouter } from '../routers/piggyCoins';
import { createBusinessMembershipRouter } from '../routers/businessMembership';
import { createBusinessMembershipService } from './businessMembership';
import { emptyMembershipConfig, membershipNotice } from '../../shared/businessMembership';
import { grantNewcomerVouchersTx } from './piggyCoinsNewcomer';
import { dailyPolicyTx, reserveDailyShipmentQuoteTx, readDailyQuoteTx } from './piggyCoinsDailyBudget';
import { piggyCoinsMutationTx } from './piggyCoins';
const source='/home/ubuntu/reports/app-major-revision-v22-20261214-1903';
const pool=new Pool({host:'127.0.0.1',port:56583,user:'ubuntu',database:'new_policy_admin_qa',max:5});
const db=drizzle(pool);
let server:Server,base:string,clock=new Date();
const service=createBusinessMembershipService({getDatabase:async()=>db,now:()=>clock,uploadProof:async()=>{throw Error('NO_EXTERNAL_UPLOAD');}});
const root=router({piggyCoins:createPiggyCoinsRouter(db),businessMembership:createBusinessMembershipRouter(service)});
type Root=typeof root;
function client(id=9,lost=false){return createTRPCProxyClient<Root>({links:[httpLink({url:base,transformer:superjson,headers:()=>({authorization:`Bearer policy-test-${id}`}),fetch:async(url,init)=>{const r=await fetch(url,init);if(lost){await r.text();throw Error('SYNTHETIC_RESPONSE_LOST_AFTER_COMMIT');}return r;}})]});}
const key=(s:string)=>`policy-admin:${s}`;
const future=()=>new Date(Date.now()+60000).toISOString();
const basic=(s:string,extra:any={})=>({requestId:key(s),expectedRevision:1,enabled:false,effectiveAt:null,...extra});
async function reset(){
 await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
 await pool.query(readFileSync(source+'/tools/piggy-coins-fixture.sql','utf8'));
 await pool.query('ALTER TABLE shipments ADD "createdAt" timestamp,ADD "totalCost" numeric(14,2),ADD "pointsDiscount" numeric(14,2),ADD "paymentSurcharge" numeric(14,2),ADD "breakdownJson" jsonb');
 await pool.query(readFileSync(source+'/drafts/piggy-coins.sql','utf8'));
 await pool.query(readFileSync(source+'/drafts/membership.sql','utf8'));
 await pool.query(`INSERT INTO users(id,"openId","memberNo",role) SELECT n,'policy_test_'||n,'RPQA'||n,CASE WHEN n=9 THEN 'admin' ELSE 'user' END FROM generate_series(1,30)n`);
 clock=new Date();
}
beforeAll(async()=>{
 const r=await pool.query('SELECT current_database() AS db,host(inet_server_addr()) AS host,inet_server_port() AS port,current_setting(\'data_directory\') AS directory,current_setting(\'server_version\') AS version');
 expect(r.rows[0]).toMatchObject({db:'new_policy_admin_qa',host:'127.0.0.1',port:56583,version:'17.12',directory:process.env.NEW_POLICY_PGDATA});
 const app=express();app.use('/api/trpc',createExpressMiddleware({router:root,createContext:({req,res})=>{const n=/^Bearer policy-test-(\d+)$/.exec(req.headers.authorization??'')?.[1];return {user:n?{id:Number(n),role:'admin'}:null,req,res} as any;}}));
 server=await new Promise<Server>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});base=`http://127.0.0.1:${(server.address() as any).port}/api/trpc`;
});
beforeEach(reset);
afterAll(async()=>{if(server)await new Promise<void>(resolve=>server.close(()=>resolve()));await pool.end();});
describe.sequential('new policy admin original HTTP routes and isolated PostgreSQL',()=>{
 it('reads independent OFF defaults and saves OFF drafts without granting inventory, money or membership',async()=>{
  const p=await client().piggyCoins.rules.query();expect(p.enabled).toBe(false);
  const result=await client().piggyCoins.adminSaveRules.mutate(basic('draft',{newcomerVouchers:{enabled:false,effectiveAt:null},dailyRewards:{enabled:false,effectiveAt:null}}));expect(result.state).toBe('CONFIRMED');
  const row=(await pool.query('SELECT enabled,config FROM piggy_coin_policy')).rows[0];expect(row.enabled).toBe(false);expect(row.config).toMatchObject({newcomerVouchers:{enabled:false,version:1,voucherCount:5,moneyCents:10000},dailyRewards:{enabled:false,version:2}});
  for(const table of ['piggy_coin_inventory','piggy_coin_ledger','payments','business_membership_applications'])expect((await pool.query(`SELECT count(*)::int n FROM ${table}`)).rows[0].n).toBe(0);
 });
 it('rejects persistent ordinary users even with a forged admin session and direct internal mutation',async()=>{
  await expect(client(1).piggyCoins.adminSaveRules.mutate(basic('forged'))).rejects.toMatchObject({data:{code:'FORBIDDEN'}});
  await expect(db.transaction(tx=>piggyCoinsMutationTx(tx,1,'adminSaveRules',basic('direct')))).rejects.toMatchObject({code:'FORBIDDEN'});
  await pool.query('UPDATE users SET "isActive"=false WHERE id=9');await expect(client().piggyCoins.adminSaveRules.mutate(basic('disabled-actor'))).rejects.toMatchObject({data:{code:'FORBIDDEN'}});
  expect((await pool.query('SELECT revision FROM piggy_coin_policy')).rows[0].revision).toBe(1);
 });
 it('requires independent activation dates and rejects invalid or backdated first activation',async()=>{
  for(const field of ['newcomerVouchers','dailyRewards']){
   await expect(client().piggyCoins.adminSaveRules.mutate(basic('missing-'+field,{[field]:{enabled:true,effectiveAt:null}}))).rejects.toThrow();
   await expect(client().piggyCoins.adminSaveRules.mutate(basic('invalid-'+field,{[field]:{enabled:true,effectiveAt:'not-a-date'}}))).rejects.toThrow();
   await expect(client().piggyCoins.adminSaveRules.mutate(basic('past-'+field,{[field]:{enabled:true,effectiveAt:new Date(Date.now()-60000).toISOString()}}))).rejects.toThrow();
  }
  expect((await pool.query('SELECT count(*)::int n FROM piggy_coin_receipts')).rows[0].n).toBe(0);
 });
 it('persists separate future dates while basic coins remain OFF and activation waits for its own date',async()=>{
  const at=future();await client().piggyCoins.adminSaveRules.mutate(basic('future',{newcomerVouchers:{enabled:true,effectiveAt:at},dailyRewards:{enabled:true,effectiveAt:at}}));
  const read=await client().piggyCoins.rules.query();expect(read.enabled).toBe(false);expect(read.dailyRewards).toMatchObject({enabled:true,effectiveAt:at,businessSelfBps:50,ordinaryReferralBps:50,highReferralBps:100,budgetBps:300});expect(read.newcomer.registrationVouchers).toMatchObject({enabled:true,effectiveAt:at,voucherCount:5,moneyCents:10000});
  expect(await db.transaction(tx=>dailyPolicyTx(tx,new Date(Date.parse(at)-1)))).toBeNull();expect(await db.transaction(tx=>dailyPolicyTx(tx,new Date(Date.parse(at)+1)))).not.toBeNull();
  expect(await db.transaction(tx=>grantNewcomerVouchersTx(tx,11))).toBeNull();
 });
 it('keeps dates immutable after first save and omitted policy fields preserve their settings',async()=>{
  const at=future();await client().piggyCoins.adminSaveRules.mutate(basic('first',{dailyRewards:{enabled:false,effectiveAt:at},newcomerVouchers:{enabled:false,effectiveAt:at}}));
  for(const f of ['dailyRewards','newcomerVouchers'])await expect(client().piggyCoins.adminSaveRules.mutate(basic('change-'+f,{expectedRevision:2,[f]:{enabled:false,effectiveAt:future()}}))).rejects.toThrow();
  await client().piggyCoins.adminSaveRules.mutate(basic('omit',{expectedRevision:2}));const p=await client().piggyCoins.rules.query();expect(p.dailyRewards?.effectiveAt).toBe(at);expect(p.newcomer.registrationVouchers.effectiveAt).toBe(at);
 });
 it('serializes CAS competitors and preserves the confirmed original replay before version checks',async()=>{
  const a=basic('race-a'),b=basic('race-b');const results=await Promise.allSettled([client().piggyCoins.adminSaveRules.mutate(a),client().piggyCoins.adminSaveRules.mutate(b)]);
  expect(results.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect(results.filter(x=>x.status==='rejected')).toHaveLength(1);
  const original=results[0].status==='fulfilled'?a:b;const winner=results.find(x=>x.status==='fulfilled') as PromiseFulfilledResult<any>;
  expect(await client().piggyCoins.adminSaveRules.mutate(original)).toEqual(winner.value);
  await expect(client().piggyCoins.adminSaveRules.mutate({...original,enabled:true,effectiveAt:future()})).rejects.toThrow();
  expect((await pool.query('SELECT revision FROM piggy_coin_policy')).rows[0].revision).toBe(2);expect((await pool.query('SELECT count(*)::int n FROM piggy_coin_receipts')).rows[0].n).toBe(1);
 });
 it('recovers a lost HTTP response using its original request receipt without a second write',async()=>{
  const input=basic('lost');await expect(client(9,true).piggyCoins.adminSaveRules.mutate(input)).rejects.toThrow('SYNTHETIC_RESPONSE_LOST_AFTER_COMMIT');
  const receipt=await client().piggyCoins.task.query({requestId:input.requestId});expect(receipt.state).toBe('CONFIRMED');
  expect(await client().piggyCoins.adminSaveRules.mutate(input)).toEqual(receipt.receipt);expect((await pool.query('SELECT revision FROM piggy_coin_policy')).rows[0].revision).toBe(2);
 });
 it('grants exactly five 100 TWD registration vouchers once and OFF retains existing inventory',async()=>{
  const at=new Date(Date.now()-60000).toISOString();await pool.query(`UPDATE piggy_coin_policy SET config=jsonb_build_object('newcomerVouchers',jsonb_build_object('version',1,'enabled',true,'voucherCount',5,'moneyCents',10000,'effectiveAt',$1::text))`,[at]);
  await pool.query('UPDATE users SET "createdAt"=$1 WHERE id=11',[new Date(Date.now())]);await pool.query('UPDATE users SET "createdAt"=$1 WHERE id=12',[new Date(Date.parse(at)-1)]);
  const a=await Promise.all([db.transaction(tx=>grantNewcomerVouchersTx(tx,11)),db.transaction(tx=>grantNewcomerVouchersTx(tx,11))]);expect(a[0]).toEqual(a[1]);expect(a[0]).toMatchObject({voucherCount:5,moneyCents:10000});expect(await db.transaction(tx=>grantNewcomerVouchersTx(tx,12))).toBeNull();
  const before=(await pool.query('SELECT id,benefit,status FROM piggy_coin_inventory ORDER BY id')).rows;expect(before).toHaveLength(5);for(const v of before){expect(v.benefit).toMatchObject({moneyCents:10000,maxPerOrder:1});expect(v.benefit.expiresAt).toBeUndefined();expect(v.benefit.minimumSpendCents).toBeUndefined();}
  await client().piggyCoins.adminSaveRules.mutate(basic('voucher-off',{newcomerVouchers:{enabled:false,effectiveAt:at}}));expect(await db.transaction(tx=>grantNewcomerVouchersTx(tx,13))).toBeNull();expect((await pool.query('SELECT id,benefit,status FROM piggy_coin_inventory ORDER BY id')).rows).toEqual(before);
 });
 it('daily OFF leaves an existing quote authoritative but creates no new order reservation',async()=>{
  const at=new Date(Date.now()-60000).toISOString();await pool.query(`UPDATE piggy_coin_policy SET config=jsonb_build_object('dailyRewards',jsonb_build_object('version',2,'enabled',true,'effectiveAt',$1::text))`,[at]);
  const make=(id:number)=>({id,userId:11,status:'PENDING',createdAt:new Date(),totalCost:1000,pointsDiscount:0,breakdownJson:{checkoutBenefitBasis:{version:1,unit:'TWD_CENTS',origin:'ORIGINAL_SERVER_PRICING',eligibleMainCents:100000,existingMainDiscountCents:0,totalCents:100000}}});
  for(const id of [501,502]){const row=make(id);await pool.query('INSERT INTO shipments(id,"userId","createdAt","totalCost","pointsDiscount","breakdownJson") VALUES($1,$2,$3,$4,$5,$6)',[id,11,row.createdAt,1000,0,JSON.stringify(row.breakdownJson)]);}
  const original=await db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,make(501)));expect(original?.quote.rewards).toMatchObject({selfCoins:0,budgetCapCents:3000});
  await client().piggyCoins.adminSaveRules.mutate(basic('daily-off',{dailyRewards:{enabled:false,effectiveAt:at}}));expect(await db.transaction(tx=>dailyPolicyTx(tx))).toBeNull();expect(await db.transaction(tx=>reserveDailyShipmentQuoteTx(tx,make(502)))).toBeNull();expect(await db.transaction(tx=>readDailyQuoteTx(tx,make(501)))).toEqual(original);
 });
 it('legacy enabled-less policy data retains its original execution behavior',async()=>{
  const at=new Date(Date.now()-60000).toISOString();await pool.query(`UPDATE piggy_coin_policy SET config=jsonb_build_object('dailyRewards',jsonb_build_object('version',2,'effectiveAt',$1::text),'newcomerVouchers',jsonb_build_object('version',1,'voucherCount',5,'moneyCents',10000,'effectiveAt',$1::text))`,[at]);
  expect(await db.transaction(tx=>dailyPolicyTx(tx))).not.toBeNull();expect(await db.transaction(tx=>grantNewcomerVouchersTx(tx,14))).toMatchObject({voucherCount:5});
 });
 it('new membership enabled saves reject missing and null dates without receipts or version writes',async()=>{
  for(const effective of [{},{effectiveAt:null}]){
   await expect(client().businessMembership.saveConfig.mutate({operationKey:'policy_business_missing_'+Object.keys(effective).length,expectedVersion:0,config:{...emptyMembershipConfig,revision:'missing-date',enabled:true,annualFeeCents:0,spendingThresholdCents:0,discountBps:100,referralMultiplierBps:20000,validityDays:365,termsText:'商業會員服務條款',spendingLookbackDays:365,spendingBasis:'DELIVERED_SHIPMENT_PAID_TOTAL_V1',...effective}})).rejects.toThrow('MEMBERSHIP_EFFECTIVE_AT_REQUIRED');
  }
  expect((await pool.query('SELECT count(*)::int n FROM business_membership_versions')).rows[0].n).toBe(0);
  expect((await pool.query('SELECT count(*)::int n FROM business_membership_receipts')).rows[0].n).toBe(0);
 });
 it('membership saves its own effective date, waits before new applications and preserves original versions',async()=>{
  const at=new Date(clock.getTime()+60000).toISOString();const config={...emptyMembershipConfig,revision:'policy-business-v1',enabled:true,effectiveAt:at,annualFeeCents:0,spendingThresholdCents:0,discountBps:100,referralMultiplierBps:20000,validityDays:365,termsText:'商業會員服務條款',spendingLookbackDays:365,spendingBasis:'DELIVERED_SHIPMENT_PAID_TOTAL_V1' as const};
  const input={operationKey:'policy_business_save_001',expectedVersion:0,config};const saved=await client().businessMembership.saveConfig.mutate(input);expect(saved.state).toBe('CONFIRMED');expect(await client().businessMembership.saveConfig.mutate(input)).toEqual(saved);
  const apply={operationKey:'policy_business_apply_001',configRevision:config.revision,acceptedTerms:true as const,acknowledgedNotice:true as const,noticeVersion:membershipNotice.version};await expect(client(11).businessMembership.createApplication.mutate(apply)).rejects.toThrow();
  clock=new Date(Date.parse(at)+1);const r=await client(11).businessMembership.createApplication.mutate(apply);expect(r.state).toBe('CONFIRMED');expect(r.result?.application?.snapshot).toMatchObject({effectiveAt:at,discountBps:100});
  await client().businessMembership.saveConfig.mutate({operationKey:'policy_business_save_002',expectedVersion:1,config:{...config,revision:'policy-business-v2',enabled:false}});
  expect(await client(11).businessMembership.createApplication.mutate(apply)).toEqual(r);await expect(client(12).businessMembership.createApplication.mutate({...apply,operationKey:'policy_business_apply_002',configRevision:'policy-business-v2'})).rejects.toThrow();
  expect((await pool.query('SELECT dto FROM business_membership_applications')).rows[0].dto.snapshot.enabled).toBe(true);
 });
});
