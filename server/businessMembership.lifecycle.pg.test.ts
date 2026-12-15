import { beforeAll,afterAll,describe,it,expect } from 'vitest';
import { readFileSync,writeFileSync,realpathSync,statSync } from 'node:fs';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import express from 'express';
import { createExpressMiddleware } from '@trpc/server/adapters/express';
import { createTRPCProxyClient,httpBatchLink } from '@trpc/client';
import superjson from 'superjson';
import { createBusinessMembershipService } from './services/businessMembership';
import { createBusinessMembershipRouter } from './routers/businessMembership';
import { applyMembershipFreightPricing } from './services/pricing';
import { INTEGER_CHECKOUT_RULE } from './services/integerCheckoutPricing';
import { resolveMembershipBenefits } from './services/businessMembershipBenefits';
import { emptyMembershipConfig,membershipNotice,type MembershipApplication } from '../shared/businessMembership';
import type { Server } from 'node:http';
if(process.env.DATABASE_URL)throw new Error('NO_GENERIC_DATABASE_URL');
const url='postgresql://membership_lifecycle@127.0.0.1:56583/membership_lifecycle_synthetic';
if(url!=='postgresql://membership_lifecycle@127.0.0.1:56583/membership_lifecycle_synthetic')throw new Error('MEMBERSHIP_LIFECYCLE_EXACT_URL_REQUIRED');
const ownedRoot=new URL('../../',import.meta.url).pathname.replace(/\/$/,'');
const ownedData=process.env.MEMBERSHIP_TEST_PGDATA??'',ownedMarker=process.env.MEMBERSHIP_TEST_OWNER_MARKER??'';
const ownedRun=ownedData.slice((ownedRoot+'/evidence/').length).replace(/\/pgdata$/,'');
if(!ownedData.startsWith(ownedRoot+'/evidence/')||!/^membership-integration-[a-z0-9_-]+$/.test(ownedRun)||ownedData!==ownedRoot+'/evidence/'+ownedRun+'/pgdata'||realpathSync(ownedData)!==ownedData||statSync(ownedData).uid!==process.getuid?.()||ownedMarker!==ownedRoot+'/evidence/'+ownedRun+'/owner.marker'||readFileSync(ownedMarker,'utf8').trim()!==`membership-synthetic run=${ownedRun} uid=${process.getuid?.()} data=${ownedData}`)throw new Error('MEMBERSHIP_LIFECYCLE_OWNED_RUNNER_REQUIRED');
const ownedFixtures=new URL('../../integration-0113/membership-lifecycle/',import.meta.url).pathname.replace(/\/$/,'');
if(realpathSync(ownedFixtures)!==ownedRoot+'/integration-0113/membership-lifecycle'||statSync(ownedFixtures).uid!==process.getuid?.())throw new Error('MEMBERSHIP_LIFECYCLE_OWNED_FIXTURES_REQUIRED');
const pool=new Pool({connectionString:url,max:3}),db=drizzle(pool);
let at=new Date('2026-12-15T00:00:00Z'),server:Server,port:number;
const makeService=()=>createBusinessMembershipService({getDatabase:async()=>db,now:()=>at,uploadProof:async()=>({url:'https://synthetic.invalid/original-proof.png'})});
const service=makeService(),router=createBusinessMembershipRouter(service);
const ctx=(id:number|null,role='user')=>({user:id?{id,role,email:'session-not-authority@synthetic.invalid'}:null,req:{headers:{}},res:{}} as any);
const admin=router.createCaller(ctx(9,'admin')),member=router.createCaller(ctx(1)),other=router.createCaller(ctx(2));
const key=(s:string)=>`membership_lifecycle_${s}`;
const config={...emptyMembershipConfig,revision:'lifecycle-v1',enabled:true,effectiveAt:at.toISOString(),annualFeeCents:360000,spendingThresholdCents:0,discountBps:100,referralMultiplierBps:10000,validityDays:365,termsText:'合成原條款與法定退款例外，不自動續扣',spendingLookbackDays:365,spendingBasis:'DELIVERED_SHIPMENT_PAID_TOTAL_V1' as const};
const apps:MembershipApplication[]=[];
async function paid(id:number){const owner=router.createCaller(ctx(id));let a=(await owner.createApplication({operationKey:key(`apply_${id}`),configRevision:'lifecycle-v1',acceptedTerms:true,acknowledgedNotice:true,noticeVersion:membershipNotice.version})).result!.application!;a=(await owner.submitProof({operationKey:key(`proof_${id}`),applicationId:a.id,expectedVersion:a.version,amountCents:360000,accountLast5:String(10000+id),transferredAt:at.toISOString(),imageBase64:Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0,0,0,0,0,id]).toString('base64'),mime:'image/png'})).result!.application!;return (await admin.review({operationKey:key(`approve_${id}`),applicationId:a.id,expectedVersion:a.version,decision:'APPROVE',bankReference:`ORIGINAL-ANNUAL-BANK-${id}`,confirmedAmountCents:360000,note:'原唯一銀行年費流水與精確金額核對'})).result!.application!;}
beforeAll(async()=>{
 expect((await pool.query("SELECT current_database() AS db,current_user AS role,host(inet_server_addr()) AS host,inet_server_port() AS port,current_setting('fsync') AS fsync,current_setting('full_page_writes') AS full_page_writes,current_setting('synchronous_commit') AS synchronous_commit")).rows[0]).toEqual({db:'membership_lifecycle_synthetic',role:'membership_lifecycle',host:'127.0.0.1',port:56583,fsync:'on',full_page_writes:'on',synchronous_commit:'on'});
 expect((await pool.query('SHOW server_version')).rows[0].server_version).toMatch(/^17\.12/);
 await pool.query(`CREATE TABLE users(id integer PRIMARY KEY,role text,email text,"isActive" boolean);INSERT INTO users SELECT n,CASE WHEN n=9 THEN 'admin' ELSE 'user' END,'synthetic-'||n||'@invalid',true FROM generate_series(1,9)n;
 CREATE TABLE system_settings("settingKey" text PRIMARY KEY,value jsonb);INSERT INTO system_settings VALUES('bank_info','{"bankName":"SYNTHETIC","account":"NOT-PAYABLE","holder":"SYNTHETIC ONLY"}');
 CREATE TABLE shipments(id integer PRIMARY KEY,"userId" integer,"totalCost" numeric,"completedAt" timestamptz,"deliveredAt" timestamptz);
 CREATE TABLE payments(id integer PRIMARY KEY,"userId" integer,"relatedType" text,"relatedId" integer,amount numeric,status text,"paymentDate" timestamptz,"refundAmount" numeric);INSERT INTO payments VALUES(1,1,'shipment',101,5000,'paid','2026-12-01',0);
 CREATE TABLE historical_coin_ledger(id integer PRIMARY KEY,owner_id integer,coins integer,source text);INSERT INTO historical_coin_ledger VALUES(1,1,10000,'ambassador_launch'),(2,1,-17,'already_legally_used');
 CREATE TABLE historical_quotes(id integer PRIMARY KEY,dto jsonb);INSERT INTO historical_quotes VALUES(1,'{"originalPayableCents":494945,"originalCoins":17,"membershipRevision":"historical"}');`);
 await pool.query(readFileSync(new URL('../../drafts/membership.sql',import.meta.url),'utf8'));
 await pool.query(readFileSync(new URL('../../integration-0113/membership-lifecycle/lifecycle.sql',import.meta.url),'utf8'));
 await admin.saveConfig({operationKey:key('config'),expectedVersion:0,config});
 for(let id=1;id<=5;id++)apps.push(await paid(id));
 const initial=await admin.adminLifecycle({});writeFileSync(new URL('../../integration-0113/membership-lifecycle/api-fixture.json',import.meta.url),JSON.stringify({adminConfig:await admin.adminConfig(),adminApplications:await admin.adminApplications(),adminLifecycle:initial},null,2)+'\n');
 const app=express();app.use('/api/trpc',createExpressMiddleware({router,createContext:({req})=>ctx(req.headers.authorization==='Bearer admin-synthetic'?9:req.headers.authorization==='Bearer member-synthetic'?1:req.headers.authorization==='Bearer new-member-synthetic'?6:null)}));
 server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});port=(server.address() as any).port;
},30000);
afterAll(async()=>{if(server)await new Promise<void>(resolve=>server.close(()=>resolve()));await pool.end();});
describe.sequential('membership lifecycle true PostgreSQL17.12 + product service/router',()=>{
 it('lists trusted server time, immutable period/revision, search and exact start/end/30day boundaries',async()=>{
  const a=apps[0],query={search:'1',state:'ALL' as const};
  at=new Date(Date.parse(a.startsAt!)-1);expect((await admin.adminLifecycle(query)).items.find(i=>i.application.id===a.id)?.state).toBe('PENDING');expect(await resolveMembershipBenefits(db,{ownerId:1,at})).toBeNull();
  at=new Date(a.startsAt!);expect((await admin.adminLifecycle({...query,search:a.id})).items[0].state).toBe('ACTIVE');expect(await resolveMembershipBenefits(db,{ownerId:1,at})).not.toBeNull();
  at=new Date(Date.parse(a.endsAt!)-30*86400000-1);expect((await admin.adminLifecycle({search:a.id})).items[0].state).toBe('ACTIVE');
  at=new Date(Date.parse(a.endsAt!)-30*86400000);const list=await admin.adminLifecycle({search:a.id,state:'EXPIRING'});writeFileSync(new URL('../../integration-0113/membership-lifecycle/api-fixture-expiring.json',import.meta.url),JSON.stringify(list,null,2)+'\n');expect(list.total).toBe(1);expect(list.serverNow).toBe(at.toISOString());expect(list.periodRule).toBe('START_INCLUSIVE_END_EXCLUSIVE');expect(list.items[0].application.snapshot.revision).toBe('lifecycle-v1');
  at=new Date(Date.parse(a.endsAt!)-1);expect(await resolveMembershipBenefits(db,{ownerId:1,at})).not.toBeNull();
  at=new Date(a.endsAt!);expect((await admin.adminLifecycle({search:a.id,state:'EXPIRED'})).total).toBe(1);expect(await resolveMembershipBenefits(db,{ownerId:1,at})).toBeNull();expect((await member.myStatus()).active).toBe(false);
  expect((await admin.adminLifecycle({search:'no-match'})).total).toBe(0);at=new Date(a.startsAt!);
 });
 it('rejects anonymous, stale admin and business-membership-only role; owner cannot cross-account request',async()=>{
  await expect(router.createCaller(ctx(null)).adminLifecycle({})).rejects.toMatchObject({code:'UNAUTHORIZED'});
  await expect(member.adminLifecycle({})).rejects.toMatchObject({code:'FORBIDDEN'});
  await expect(router.createCaller(ctx(1,'admin')).disable({operationKey:key('forged_admin'),applicationId:apps[0].id,expectedVersion:apps[0].version,reason:'不得信任舊會話的管理權限'})).rejects.toMatchObject({code:'FORBIDDEN'});
  await pool.query("UPDATE users SET role='user' WHERE id=9");await expect(admin.adminLifecycle({})).rejects.toMatchObject({code:'FORBIDDEN'});await pool.query("UPDATE users SET role='admin' WHERE id=9");
  await expect(other.requestRefund({operationKey:key('wrong_owner'),applicationId:apps[0].id,expectedVersion:apps[0].version,reason:'依法必要例外退款申請',evidenceReference:'original-case-001'})).rejects.toMatchObject({code:'FORBIDDEN'});
 });
 it('single disable has durable CAS/replay/audit, immediate entitlement off, unchanged user/payment/period/consent/coins',async()=>{
  const a=apps[0],before=(await pool.query('SELECT * FROM payments')).rows,coinsBefore=(await pool.query('SELECT * FROM historical_coin_ledger ORDER BY id')).rows;
  const quote=await resolveMembershipBenefits(db,{ownerId:1,at});expect(quote).not.toBeNull();
  const input={operationKey:key('disable'),applicationId:a.id,expectedVersion:a.version,reason:'依本人原申請必要停用商業權益'};
  const r=await admin.disable(input);expect(r.result!.application!.status).toBe('DISABLED');expect(await admin.disable(input)).toEqual(r);expect((await makeService().mine({id:1})).active).toBe(false);expect(await resolveMembershipBenefits(db,{ownerId:1,at})).toBeNull();
  expect(r.result!.application!.snapshot).toEqual(a.snapshot);expect(r.result!.application!.consent).toEqual(a.consent);expect(r.result!.application!.startsAt).toBe(a.startsAt);expect(r.result!.application!.endsAt).toBe(a.endsAt);
  expect((await pool.query('SELECT * FROM payments')).rows).toEqual(before);expect((await pool.query('SELECT * FROM historical_coin_ledger ORDER BY id')).rows).toEqual(coinsBefore);expect((await pool.query('SELECT "isActive",role FROM users WHERE id=1')).rows[0]).toEqual({isActive:true,role:'user'});expect((await pool.query('SELECT dto FROM historical_quotes')).rows[0].dto.originalCoins).toBe(17);
  expect((await pool.query("SELECT count(*)::int n FROM business_membership_lifecycle_audit WHERE kind='DISABLE'")).rows[0].n).toBe(1);
  await expect(admin.disable({...input,reason:'同識別不准替換停用原因'})).rejects.toMatchObject({code:'CONFLICT'});await expect(admin.disable({...input,operationKey:key('stale_disable')})).rejects.toMatchObject({code:'CONFLICT'});
  await expect(admin.review({operationKey:key('no_revive'),applicationId:a.id,expectedVersion:r.result!.application!.version,decision:'APPROVE',bankReference:'NO-REOPEN-BANK',confirmedAmountCents:360000,note:'不能重新開通已停用同一期別'})).rejects.toMatchObject({code:'CONFLICT'});
 });
 it('late audit SQL failure rolls back application, receipt and audit atomically',async()=>{
  await pool.query("CREATE FUNCTION fail_lifecycle_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.kind='DISABLE' THEN RAISE EXCEPTION 'SYNTHETIC_LATE_AUDIT_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_lifecycle BEFORE INSERT ON business_membership_lifecycle_audit FOR EACH ROW EXECUTE FUNCTION fail_lifecycle_audit()");
  const a=apps[1],input={operationKey:key('rollback_disable'),applicationId:a.id,expectedVersion:a.version,reason:'故意觸發晚SQL確保整筆回滾'};
  await expect(admin.disable(input)).rejects.toMatchObject({cause:{cause:{message:'SYNTHETIC_LATE_AUDIT_FAILURE'}}});expect((await other.myStatus()).active).toBe(true);expect((await admin.lifecycleReceipt({kind:'DISABLE',operationKey:input.operationKey})).state).toBe('UNKNOWN');expect((await pool.query('SELECT version FROM business_membership_applications WHERE id=$1',[a.id])).rows[0].version).toBe(a.version);
  await pool.query('DROP TRIGGER fail_lifecycle ON business_membership_lifecycle_audit; DROP FUNCTION fail_lifecycle_audit()');
 });
 it('original-source refund requests preserve consent and reject repeats, non-owner and stale review',async()=>{
  const a=apps[0],latest=(await member.myStatus()).application!,input={operationKey:key('request_refund'),applicationId:a.id,expectedVersion:latest.version,reason:'依原契約未履約必要例外退費',evidenceReference:'original-service-case-001'};
  const r=await member.requestRefund(input);expect(r.result!.refund!.amountCents).toBe(360000);expect(r.result!.refund!.source.bankReference).toBe(a.review!.bankReference);expect(await member.requestRefund(input)).toEqual(r);expect((await member.lifecycleReceipt({kind:'REFUND_REQUEST',operationKey:input.operationKey})).state).toBe('CONFIRMED');
  await expect(member.requestRefund({...input,operationKey:key('duplicate_refund')})).rejects.toMatchObject({code:'CONFLICT'});
  const refund=r.result!.refund!;await expect(member.reviewRefund({operationKey:key('member_review'),refundId:refund.id,expectedVersion:refund.version,decision:'APPROVE',reason:'一般會員不能審核自己的退費'})).rejects.toMatchObject({code:'FORBIDDEN'});
  const approved=await admin.reviewRefund({operationKey:key('approve_refund'),refundId:refund.id,expectedVersion:refund.version,decision:'APPROVE',reason:'已人工核對原服務未履約證據'});expect(approved.result!.refund!.state).toBe('APPROVED');
  await expect(admin.reviewRefund({operationKey:key('stale_review'),refundId:refund.id,expectedVersion:refund.version,decision:'REJECT',reason:'舊版本不能覆蓋已審核結果'})).rejects.toMatchObject({code:'CONFLICT'});
 });
 it('no provider/bank authority remains durable UNKNOWN; same request reconciles only exact immutable evidence',async()=>{
  const r=(await admin.adminLifecycle({search:apps[0].id})).items[0].refund!,input={operationKey:key('complete_refund'),refundId:r.id,expectedVersion:r.version,bankReference:'ORIGINAL-REFUND-OUTGOING-001'};
  const unknown=await admin.completeRefund(input);expect(unknown.state).toBe('UNKNOWN');expect(unknown.result!.refund!.state).toBe('APPROVED');expect((await makeService().lifecycleReceipt({id:9},'REFUND_COMPLETE',input.operationKey)).state).toBe('UNKNOWN');
  await expect(admin.completeRefund({...input,operationKey:key('do_not_redispatch')})).rejects.toMatchObject({code:'CONFLICT'});
  const evidence={operationKey:key('bank_evidence'),refundId:r.id,bankReference:input.bankReference,originalBankReference:r.source.bankReference,amountCents:r.amountCents,accountLast5:r.source.accountLast5,statementSha256:'a'.repeat(64),settledAt:at.toISOString(),reason:'人工核對原銀行出款流水及精確原款證據'};
  await expect(admin.recordRefundBankEvidence({...evidence,amountCents:r.amountCents-1})).rejects.toThrow('EXACT_BANK_EVIDENCE');await expect(admin.recordRefundBankEvidence({...evidence,originalBankReference:'WRONG-ORIGINAL'})).rejects.toThrow('EXACT_BANK_EVIDENCE');
  await expect(admin.recordRefundBankEvidence({...evidence,bankReference:r.source.bankReference})).rejects.toMatchObject({code:'CONFLICT'});
  await admin.recordRefundBankEvidence(evidence);const complete=await admin.reconcileRefund({operationKey:input.operationKey});expect(complete.state).toBe('CONFIRMED');expect(complete.result!.refund!.state).toBe('COMPLETED');expect(complete.result!.refund!.completion!.statementSha256).toBe('a'.repeat(64));expect(await admin.completeRefund(input)).toEqual(complete);expect(await admin.reconcileRefund({operationKey:input.operationKey})).toEqual(complete);
  expect((await pool.query('SELECT "isActive" FROM users WHERE id=1')).rows[0].isActive).toBe(true);expect((await pool.query('SELECT "refundAmount" FROM payments')).rows[0].refundAmount).toBe('0');
 });
 it('refund completion late receipt SQL rollback keeps evidence, active projection and original paid source',async()=>{
  const a=apps[1];let r=(await admin.adminRequestRefund({operationKey:key('request_second'),applicationId:a.id,expectedVersion:a.version,reason:'第二筆原年費未履約必要退費',evidenceReference:'original-case-002'})).result!.refund!;
  r=(await admin.reviewRefund({operationKey:key('approve_second'),refundId:r.id,expectedVersion:r.version,decision:'APPROVE',reason:'人工已核對第二筆原來源證據'})).result!.refund!;
  await expect(admin.recordRefundBankEvidence({operationKey:key('bank_reused_second'),refundId:r.id,bankReference:'ORIGINAL-REFUND-OUTGOING-001',originalBankReference:r.source.bankReference,amountCents:r.amountCents,accountLast5:r.source.accountLast5,statementSha256:'b'.repeat(64),settledAt:at.toISOString(),reason:'不得跨退費重用同一唯一銀行出款流水'})).rejects.toMatchObject({code:'CONFLICT'});
  await admin.recordRefundBankEvidence({operationKey:key('bank_second'),refundId:r.id,bankReference:'REFUND-OUTGOING-002',originalBankReference:r.source.bankReference,amountCents:r.amountCents,accountLast5:r.source.accountLast5,statementSha256:'b'.repeat(64),settledAt:at.toISOString(),reason:'銀行已完成原路出款及精確金額核對'});
  await pool.query("CREATE FUNCTION fail_lifecycle_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.kind='REFUND_COMPLETE' AND NEW.dto->>'state'='CONFIRMED' THEN RAISE EXCEPTION 'SYNTHETIC_LATE_RECEIPT_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_lifecycle BEFORE UPDATE ON business_membership_receipts FOR EACH ROW EXECUTE FUNCTION fail_lifecycle_receipt()");
  const input={operationKey:key('late_complete'),refundId:r.id,expectedVersion:r.version,bankReference:'REFUND-OUTGOING-002'};await expect(admin.completeRefund(input)).rejects.toMatchObject({cause:{cause:{message:'SYNTHETIC_LATE_RECEIPT_FAILURE'}}});expect((await other.myStatus()).active).toBe(true);const after=(await admin.adminLifecycle({search:a.id})).items[0];expect(after.refund!.state).toBe('APPROVED');expect(after.refund!.version).toBe(r.version);expect(after.application.version).toBe(a.version);expect((await pool.query('SELECT count(*)::int n FROM business_membership_refund_bank_evidence WHERE refund_id=$1',[r.id])).rows[0].n).toBe(1);
  await pool.query('DROP TRIGGER fail_lifecycle ON business_membership_receipts; DROP FUNCTION fail_lifecycle_receipt()');const done=await admin.completeRefund(input);expect(done.state).toBe('CONFIRMED');expect((await other.myStatus()).active).toBe(false);expect(await resolveMembershipBenefits(db,{ownerId:2,at})).toBeNull();
 });
 it('real HTTP authenticates each account; switching from admin to paid member denies management and receipts',async()=>{
  let token='admin-synthetic';const client=createTRPCProxyClient<typeof router>({links:[httpBatchLink({url:`http://127.0.0.1:${port}/api/trpc`,transformer:superjson,headers:()=>({authorization:`Bearer ${token}`})})]});
  expect((await client.adminLifecycle.query({})).total).toBe(5);token='member-synthetic';expect((await client.myStatus.query()).accountId).toBe(1);await expect(client.adminLifecycle.query({})).rejects.toThrow();await expect(client.lifecycleReceipt.query({kind:'DISABLE',operationKey:key('disable')})).rejects.toThrow();token='unknown';await expect(client.myStatus.query()).rejects.toThrow();
 });
 it('missing original cash authority cannot request refund and no source is synthesized',async()=>{
  await pool.query('DELETE FROM business_membership_bank_claims WHERE application_id=$1',[apps[3].id]);
  await expect(admin.adminRequestRefund({operationKey:key('missing_source'),applicationId:apps[3].id,expectedVersion:apps[3].version,reason:'無原來源不得合成退款authority',evidenceReference:'original-missing-source'})).rejects.toThrow('ORIGINAL_BANK_AUTHORITY_REQUIRED');
  expect((await pool.query('SELECT count(*)::int n FROM business_membership_refunds WHERE application_id=$1',[apps[3].id])).rows[0].n).toBe(0);
 });
 it('uses database clock by default and does not backfill absent legacy consent',async()=>{
  const realClock=createBusinessMembershipService({getDatabase:async()=>db,uploadProof:async()=>{throw new Error('not called');}});const before=Date.now();const list=await realClock.adminLifecycle({id:9},{});expect(Date.parse(list.serverNow)).toBeGreaterThanOrEqual(before-1000);expect(Date.parse(list.serverNow)).toBeLessThanOrEqual(Date.now()+1000);
  await pool.query("UPDATE business_membership_applications SET dto=dto-'consent' WHERE id=$1",[apps[4].id]);const legacy=(await admin.adminLifecycle({search:apps[4].id})).items[0].application;expect(legacy.consent).toBeUndefined();expect(legacy.snapshot.termsText).toBe(config.termsText);at=new Date('2027-11-15T00:00:00Z');writeFileSync(new URL('../../integration-0113/membership-lifecycle/api-fixture-mixed.json',import.meta.url),JSON.stringify(await admin.adminLifecycle({}),null,2)+'\n');
 });

 it('new single basic freight version has no enrollment spend, freezes adjustable threshold, and leaves legacy evidence untouched via true HTTP',async()=>{
  const old=(await pool.query('SELECT id,dto FROM business_membership_applications ORDER BY id')).rows;
  const userBefore=(await pool.query('SELECT * FROM users ORDER BY id')).rows,paidBefore=(await pool.query('SELECT * FROM payments ORDER BY id')).rows;
  const cfg={...config,revision:'single-basic-freight-v2',effectiveAt:config.effectiveAt,spendingThresholdCents:500000,spendingBasis:'SINGLE_BASIC_FREIGHT_V2' as const,spendingLookbackDays:null};
  const current=await admin.adminConfig();await admin.saveConfig({operationKey:key('new_plan_save'),expectedVersion:current.version,config:cfg});
  const client=createTRPCProxyClient<typeof router>({links:[httpBatchLink({url:`http://127.0.0.1:${port}/api/trpc`,transformer:superjson,headers:()=>({authorization:'Bearer new-member-synthetic'})})]});
  const input={operationKey:key('new_plan_apply'),configRevision:cfg.revision,acceptedTerms:true as const,acknowledgedNotice:true as const,noticeVersion:membershipNotice.version};
  const first=await client.createApplication.mutate(input);expect(await client.createApplication.mutate(input)).toEqual(first);
  let a=first.result!.application!;expect(a.accountId).toBe(6);expect(a.spending.amountCents).toBe(0);expect(a.snapshot.spendingBasis).toBe('SINGLE_BASIC_FREIGHT_V2');expect(a.consent!.noticeVersion).toBe(membershipNotice.version);
  a=(await client.submitProof.mutate({operationKey:key('new_plan_proof'),applicationId:a.id,expectedVersion:a.version,amountCents:360000,accountLast5:'10006',transferredAt:at.toISOString(),imageBase64:Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0,0,0,0,0,6]).toString('base64'),mime:'image/png'})).result!.application!;
  a=(await admin.review({operationKey:key('new_plan_approve'),applicationId:a.id,expectedVersion:a.version,decision:'APPROVE',bankReference:'ORIGINAL-ANNUAL-BANK-6',confirmedAmountCents:360000,note:'人工核對本人銀行原年費證據'})).result!.application!;
  expect(Date.parse(a.endsAt!)-Date.parse(a.startsAt!)).toBe(365*86400000);const benefit=(await resolveMembershipBenefits(db,{ownerId:6,at}))!;expect(benefit.minimumEligibleMainCents).toBe(500000);
  const run=(main:number)=>applyMembershipFreightPricing({eligibleMainCents:main,legacyDiscountedShippingCents:main,ordinaryDiscountRate:1,pricing:{version:1,unit:'TWD_CENTS',ordinaryDiscountBps:0,benefit,integerCheckoutRule:INTEGER_CHECKOUT_RULE}})!;
  expect(run(499999).additionalDiscountCents).toBe(0);expect(run(500000).additionalDiscountCents).toBe(5000);expect(run(555500).additionalDiscountCents).toBe(5500);
  await admin.saveConfig({operationKey:key('new_plan_next'),expectedVersion:current.version+1,config:{...cfg,revision:'single-basic-freight-next',spendingThresholdCents:600000}});
  expect((await resolveMembershipBenefits(db,{ownerId:6,at}))!.minimumEligibleMainCents).toBe(500000);expect((await pool.query('SELECT id,dto FROM business_membership_applications WHERE owner_id<>6 ORDER BY id')).rows).toEqual(old);
  expect((await pool.query('SELECT * FROM users ORDER BY id')).rows).toEqual(userBefore);expect((await pool.query('SELECT * FROM payments ORDER BY id')).rows).toEqual(paidBefore);await expect(client.adminConfig.query()).rejects.toThrow();
 });
});
