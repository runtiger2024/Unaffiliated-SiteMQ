import {afterAll,beforeAll,beforeEach,describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {eq,and} from 'drizzle-orm';
import * as S from '../drizzle/schema';
const m=vi.hoisted(()=>({db:null as unknown}));
// Only the DB binding is substituted: all commerce methods execute their real SQL on PG17.
vi.mock('./db',()=>({getDb:async()=>m.db,withTransaction:async(fn:(tx:unknown)=>unknown)=>(m.db as {transaction:(f:typeof fn)=>unknown}).transaction(fn),getUserPermissions:async(id:number)=>id===99?['super_admin','mall_orders','warehouse_scope:2']:[],getOrCreateWallet:()=>{throw Error('OLD_WALLET_FORBIDDEN');}}));
vi.mock('./services/amego',()=>({issueMallInvoiceExact:()=>{throw Error('REAL_PROVIDER_FORBIDDEN');},queryMallInvoiceExact:()=>{throw Error('REAL_PROVIDER_FORBIDDEN');},voidMallInvoiceExact:()=>{throw Error('REAL_PROVIDER_FORBIDDEN');},allowanceMallInvoiceExact:()=>{throw Error('REAL_PROVIDER_FORBIDDEN');},isAmegoSuccess:()=>false}));
import {addCart,checkout} from './services/mallCommerce';
import {readCart} from './services/mallQueries';
import {submitPaymentProof,reviewPayment} from './services/mallPayments';
import {recordCampaignEvidence} from './services/mallFulfillment';
import {cancel as cancelMall,reviewReturn,recordRefund} from './services/mallReturns';
import {createInviteCampaignService} from './services/inviteCampaign';
import {createPostgresCampaignStore} from './services/inviteCampaignStore';
import {createCampaignPurchaseIdentityProvider} from './services/campaignPurchaseIdentity';
import {defaultCampaignConfig} from '../shared/inviteCampaign';
import type {WithdrawalSafetySnapshot} from '../shared/agentRewards';
const root='/home/ubuntu/reports/app-ready-20261125-2103';
const socket=process.env.CAMPAIGN06_PG_SOCKET??root+'/tests/06-campaign-pg/socket';
const options={host:socket,port:Number(process.env.CAMPAIGN06_PG_PORT??55426),database:'campaign06_synthetic',user:'ubuntu',max:4,connectionTimeoutMillis:4000,options:'-c statement_timeout=15000 -c idle_in_transaction_session_timeout=15000'};
const pool=new Pool(options),pool2=new Pool({...options,max:2}),db=drizzle(pool),db2=drizzle(pool2);
const q=(text:string,args:unknown[]=[])=>pool.query(text,args);
const key=(v:string)=>'campaign06_synthetic_'+v;
const member=(id:number)=>({id,role:'MEMBER' as const});
const selection={campaignId:'campaign06',expectedRevision:0,termsVersion:'draft-1',accepted:true as const};
const flags={inviteCampaignEnabled:true,inviteCampaignCommerceIntegrated:true,inviteCampaignFinancialStageApproved:true,inviteCampaignSchemaVersion:1,inviteCampaignCoreSchemaVersion:1};
const drafts=['10-closure-pg17-fixture.sql','02-private-verification-draft.sql','04-invite-campaign-draft.sql','10-closure-commerce-core.sql','06-campaign-pg-cart-fixture.sql'];
const setting=(key:string,value:unknown)=>q('INSERT INTO system_settings("settingKey",value) VALUES($1,$2::json) ON CONFLICT("settingKey") DO UPDATE SET value=excluded.value',[key,JSON.stringify(value)]);
const count=async(table:string)=>Number((await q(`SELECT count(*) n FROM ${table}`)).rows[0].n);
const order=async(id:number)=>(await db.select().from(S.mallOrders).where(eq(S.mallOrders.id,id)))[0];
const provider=(database=db)=>createCampaignPurchaseIdentityProvider({getDatabase:async()=>database,assertConfigured:async()=>{},fingerprintVersion:()=> 'synthetic_hmac_v1'});
// Synthetic trusted review EVIDENCE only. No actual documents, identity provider, bank or cash transfer.
// Orders, referrals, claims and credit ledger must NEVER be seeded in this suite.
async function trustedReview(owner:number,orderId:number,subject=`trusted-subject-${owner}`){
 const at=new Date().toISOString(),id=`synthetic_review_${owner}_${orderId}`;
 const identity={reviewId:id,ownerId:owner,verifiedSubjectKey:subject,purchaserSubjectKey:subject,applicantSubjectKey:subject,documentIds:[id+'_front',id+'_back',id+'_bank'],revision:4,status:'APPROVED',reviewedBy:99,reviewedAt:at,expiresAt:null};
 const dto={id,ownerId:owner,revision:4,round:orderId,status:'APPROVED',claimReference:'synthetic_claim_reference',purchaseReference:`MALL-${orderId}`,fingerprintVersion:'synthetic_hmac_v1',evidenceReference:'synthetic_authoritative_review',createdAt:at,reviewedAt:at,expiresAt:null,identity};
 await q("INSERT INTO private_verification_entities(kind,id,owner_id,revision,dto) VALUES('APPLICATION',$1,$2,4,$3::jsonb)",[id,owner,JSON.stringify(dto)]);
}
const safety={verifyForWithdrawal:async(owner:number,gross:number):Promise<WithdrawalSafetySnapshot>=>{const at=new Date().toISOString(),subject=`trusted-subject-${owner}`;return {identity:{reviewId:'synthetic_identity',ownerId:owner,verifiedSubjectKey:subject,purchaserSubjectKey:subject,applicantSubjectKey:subject,documentIds:['synthetic_front','synthetic_back','synthetic_bank'],revision:1,status:'APPROVED',reviewedBy:99,reviewedAt:at,expiresAt:null},bank:{reviewId:'synthetic_bank',ownerId:owner,verifiedSubjectKey:subject,accountHolderSubjectKey:subject,bankAccountToken:'synthetic_only',bankAccountMask:'****0000',bankCode:'SYNTH',revision:1,status:'APPROVED',reviewedBy:99,reviewedAt:at,expiresAt:null},tax:{reviewId:'synthetic_tax',ownerId:owner,classification:'SYNTHETIC_NO_TRANSFER',policyVersion:'synthetic',revision:1,reviewedBy:99,reviewedAt:at,grossMoneyCents:gross,withholdingMoneyCents:0,otherDeductionMoneyCents:0,netMoneyCents:gross,explicitRateBps:null,calculationArtifactId:'synthetic_tax_artifact'}};},assertStillValid:async()=>{}};
const service=(database=db)=>createInviteCampaignService(createPostgresCampaignStore(async()=>database),{identity:provider(database),safety});
const claim=(kind:'CASH'|'CREDIT',suffix='claim')=>({operationKey:key(suffix),campaignId:selection.campaignId,kind,termsVersion:selection.termsVersion,accepted:true as const});
async function purchase(owner:number,opts:{campaign?:boolean;credit?:number;suffix?:string}={}){
 const suffix=opts.suffix??String(owner);await addCart(owner,{skuId:1,quantity:1,deliveryMode:'WAREHOUSE',operationKey:key('add_'+suffix)});
 const line=(await db.select().from(S.mallCartItems).where(eq(S.mallCartItems.userId,owner)))[0];
 const mode={...(opts.campaign===false?{}:{campaign:selection}),...(opts.credit?{shoppingCreditMoneyCents:opts.credit}:{})};
 const cart=await readCart(db,owner,{cartItemIds:[line.id],...mode});
 return checkout(owner,{cartItemIds:[line.id],idempotencyKey:key('checkout_'+suffix),recipient:{name:'Synthetic buyer',phone:'000000',address:'全合成海外中轉倉'},invoice:{email:'synthetic@example.invalid'},...mode,priceConfirmation:{token:cart.priceConfirmationToken!,confirmed:true}});
}
async function pay(owner:number,orderId:number){
 const old=await order(orderId);await submitPaymentProof(owner,{orderId,proofUrl:'https://res.cloudinary.com/synthetic/image/upload/proof.jpg',submissionKey:key('proof_'+orderId),expectedOrderRevision:old.revision,expectedProofEventId:null});
 const payment=(await db.select().from(S.mallPayments).where(and(eq(S.mallPayments.orderId,orderId),eq(S.mallPayments.purpose,'BASE'))))[0];
 const proof=(await db.select().from(S.paymentProofEvents).where(eq(S.paymentProofEvents.mallPaymentId,payment.id))).find(p=>p.eventType==='SUBMITTED')!;
 await reviewPayment(99,{paymentId:payment.id,approved:true,operationKey:key('paid_'+orderId),expectedOrderRevision:(await order(orderId)).revision,expectedProofEventId:proof.id,bankEvidenceReference:key('bank_'+orderId)});
}
async function outbound(owner:number,orderId:number,subject?:string){
 await recordCampaignEvidence(99,{orderId,expectedOrderRevision:(await order(orderId)).revision,operationKey:key('outbound_'+orderId),kind:'OUTBOUND',evidenceReference:key('overseas_'+orderId),occurredAt:new Date().toISOString(),reason:'合成海外出庫可信憑據'});
 await trustedReview(owner,orderId,subject);
}
async function chain(inviter=10,invitees=[11,12,13],subjects=new Map<number,string>(),omit=new Set<number>()){
 const s=service(),own=await purchase(inviter);await pay(inviter,own.orderId);await outbound(inviter,own.orderId,subjects.get(inviter));
 const code=(await s.getMyProgress(member(inviter),{campaignId:selection.campaignId})).inviteCode!;
 for(const id of invitees){await s.bindInvite(member(id),{operationKey:key('bind_'+id),campaignId:selection.campaignId,code});const r=await purchase(id);await pay(id,r.orderId);
  expect((await s.getMyProgress(member(inviter),{campaignId:selection.campaignId})).rows?.find(row=>row.state==='PAID')?.counted).toBe(false);
  if(omit.has(id)){await recordCampaignEvidence(99,{orderId:r.orderId,expectedOrderRevision:(await order(r.orderId)).revision,operationKey:key('outbound_'+r.orderId),kind:'OUTBOUND',evidenceReference:key('overseas_'+r.orderId),occurredAt:new Date().toISOString(),reason:'合成海外出庫'});}else await outbound(id,r.orderId,subjects.get(id));
 }
 return {s,own};
}
beforeAll(async()=>{
 if(process.env.DATABASE_URL||Object.keys(process.env).some(k=>k.startsWith('PG')))throw Error('FORBIDDEN_CONNECTION_ENV');
 if(!socket.startsWith(root+'/tests/')||!socket.endsWith('/socket'))throw Error('ONLY_THIS_ROUND_TEST_UNIX_SOCKET');
 const info=(await q("SELECT current_setting('listen_addresses') listen,current_setting('server_version_num') version,current_setting('unix_socket_directories') socket")).rows[0];
 expect(info.listen).toBe('');expect(Number(info.version)).toBeGreaterThanOrEqual(170000);expect(info.socket).toBe(socket);expect((await q('SELECT current_database() d')).rows[0].d).toBe('campaign06_synthetic');
});
beforeEach(async()=>{
 await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public');for(const name of drafts)await q(readFileSync(root+'/drafts/'+name,'utf8'));
 await db.insert(S.users).values([10,11,12,13,20,21,22,23,99].map(id=>({id,openId:key('user_'+id),role:id===99?'admin':'user',name:'Synthetic '+id,isActive:true,permissions:id===99?['super_admin','mall_orders','warehouse_scope:2']:[]})));
 await db.insert(S.warehouses).values({id:2,code:'SYNTH',name:'合成海外倉',recipient:'Synthetic',phone:'000000',address:'Synthetic only',isActive:true});
 await db.insert(S.mallSettings).values({id:1,enabled:true,revision:1});await db.insert(S.mallProducts).values({id:1,name:'合成活動商品',description:'全合成',warehouseId:2,isActive:true});
 await db.insert(S.mallSkus).values({id:1,productId:1,skuCode:'SYNTH06',combinationKey:'one',warehousePrice:'100.25',directPrice:'200.50',saleMode:'IN_STOCK',stockOnHand:100,stockReserved:0,isActive:true});
 await setting('feature_config',flags);await setting('cloudinary_cloud_name','synthetic');await setting('member_config',{enableReferral:false});
 m.db=db;vi.stubEnv('JWT_SECRET','SYNTHETIC_ONLY_06_012345678901234567890123456789');
 await createPostgresCampaignStore(async()=>db).transaction(async tx=>{tx.state.configs.push({...defaultCampaignConfig('campaign06',[1]),status:'OPEN',startsAt:new Date(Date.now()-86400000).toISOString(),endsAt:new Date(Date.now()+86400000).toISOString(),outboundDeadline:new Date(Date.now()+172800000).toISOString(),claimDeadline:new Date(Date.now()+259200000).toISOString(),quotaDaily:100});});
});
afterAll(async()=>{vi.unstubAllEnvs();await pool.end();await pool2.end();});
describe('06 PG17 actual original three-purchaser commerce → trusted unique qualification → annual claim (synthetic only)',()=>{
 it('three real service purchases qualify CREDIT once; no pre-seeded claim or credit',async()=>{const {s}=await chain();expect(await count('mall_orders')).toBe(4);expect(await count('mall_campaign_paid_evidence')).toBe(4);expect(await count('invite_campaign_claims')).toBe(0);expect((await s.getMyProgress(member(10),{campaignId:selection.campaignId})).count).toBe(3);const result=await s.applyClaim(member(10),claim('CREDIT'));expect(result.result.netMoneyCents).toBe(70000);await s.applyClaim(member(10),claim('CREDIT'));expect(await count('invite_campaign_claims')).toBe(1);expect((await q("SELECT count(*) n FROM invite_campaign_ledger WHERE kind='CREDIT_ISSUED'")).rows[0].n).toBe('1');});
 it('three real service purchases qualify CASH600/fee15/net585; not actual remittance',async()=>{const {s}=await chain();const result=await s.applyClaim(member(10),claim('CASH'));expect(result.result).toMatchObject({grossMoneyCents:60000,feeMoneyCents:1500,netMoneyCents:58500,status:'REVIEWING'});expect((await q("SELECT count(*) n FROM invite_campaign_ledger WHERE kind='CASH_PAID'")).rows[0].n).toBe('0');});
 it('same trusted subject across three purchaser accounts counts only one, deny claim',async()=>{const {s}=await chain(10,[11,12,13],new Map([[11,'one-person'],[12,'one-person'],[13,'one-person']]));expect((await s.getMyProgress(member(10),{campaignId:selection.campaignId})).count).toBe(1);await expect(s.applyClaim(member(10),claim('CREDIT'))).rejects.toThrow('三位');expect(await count('invite_campaign_claims')).toBe(0);});
 it('unknown third private review rejects credit despite four real overseas outbounds',async()=>{const {s}=await chain(10,[11,12,13],new Map(),new Set([13]));expect((await s.getMyProgress(member(10),{campaignId:selection.campaignId})).count).toBe(2);await expect(s.applyClaim(member(10),claim('CREDIT'))).rejects.toThrow();expect(await count('invite_campaign_claims')).toBe(0);});
 it('cross-account trusted prior paid purchase excludes non-first buyer',async()=>{const prior=await purchase(20);await pay(20,prior.orderId);await outbound(20,prior.orderId,'trusted-subject-11');const {s}=await chain();expect((await s.getMyProgress(member(10),{campaignId:selection.campaignId})).count).toBe(2);await expect(s.applyClaim(member(10),claim('CREDIT'))).rejects.toThrow();});
 it('CASH/CREDIT competing on true two-connection SQL store produce one annual claim',async()=>{await chain();const r=await Promise.allSettled([service().applyClaim(member(10),claim('CASH','cash_race')),service(db2).applyClaim(member(10),claim('CREDIT','credit_race'))]);expect(r.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect(await count('invite_campaign_claims')).toBe(1);expect((await q("SELECT count(*) n FROM invite_campaign_receipts WHERE kind='CLAIM'")).rows[0].n).toBe('1');});
 it('cross-account same subject annual claim denied after two independent complete real chains',async()=>{const first=await chain();await first.s.applyClaim(member(10),claim('CREDIT','first_claim'));const second=await chain(20,[21,22,23],new Map([[20,'trusted-subject-10']]));await expect(second.s.applyClaim(member(20),claim('CREDIT','second_claim'))).rejects.toThrow('同人');expect(await count('invite_campaign_claims')).toBe(1);});
 it('newly earned credit original checkout BASE/debit/receipt then cancel returns exact source once',async()=>{const {s}=await chain();const c=await s.applyClaim(member(10),claim('CREDIT'));const r=await purchase(10,{campaign:false,credit:1000,suffix:'credit_spend'});expect(r.amount).toBe('90.25');expect((await q('SELECT source_claim_id,money_cents FROM mall_campaign_credit_debits')).rows[0]).toMatchObject({source_claim_id:c.result.id,money_cents:'1000'});await cancelMall(10,{orderId:r.orderId,reason:'合成原購物金訂單取消'});expect(await count('mall_campaign_credit_returns')).toBe(1);await cancelMall(10,{orderId:r.orderId,reason:'合成原購物金訂單取消'});expect(await count('mall_campaign_credit_returns')).toBe(1);expect((await s.getMyProgress(member(10),{campaignId:selection.campaignId})).creditBalanceMoneyCents).toBe(70000);expect(await count('wallets')).toBe(0);});
 it('new credit original BASE paid pre-outbound cancellation refund returns credit in same TX once',async()=>{const {s}=await chain();await s.applyClaim(member(10),claim('CREDIT'));const r=await purchase(10,{campaign:false,credit:1000,suffix:'credit_paid_refund'});await pay(10,r.orderId);const cancelled=await cancelMall(10,{orderId:r.orderId,reason:'出庫前取消合成購物金單'});expect(cancelled.outcome).toBe('REQUESTED');expect(cancelled.returnId).not.toBeNull();await reviewReturn(99,{returnId:cancelled.returnId!,approved:true,reason:'原付款出庫前取消'});const input={returnId:cancelled.returnId!,amount:r.amount,bankReference:key('refund_bank_'+r.orderId),refundedAt:new Date().toISOString(),restockItemIds:[]};await recordRefund(99,input);await recordRefund(99,input);expect(await count('mall_campaign_credit_returns')).toBe(1);expect((await s.getMyProgress(member(10),{campaignId:selection.campaignId})).creditBalanceMoneyCents).toBe(70000);expect((await order(r.orderId)).paymentStatus).toBe('REFUNDED');});
 it('late CONSUME receipt failure rolls back original order/payment/cart/stock/source debit',async()=>{const {s}=await chain();await s.applyClaim(member(10),claim('CREDIT'));const before=await count('mall_orders'),stock=(await q('SELECT "stockReserved" n FROM mall_skus WHERE id=1')).rows[0].n;await q("ALTER TABLE invite_campaign_receipts ADD CONSTRAINT synthetic_06_late_receipt CHECK(kind<>'CONSUME')");await expect(purchase(10,{campaign:false,credit:1000,suffix:'credit_fail'})).rejects.toThrow();expect(await count('mall_orders')).toBe(before);expect(await count('mall_campaign_credit_debits')).toBe(0);expect((await q('SELECT "stockReserved" n FROM mall_skus WHERE id=1')).rows[0].n).toBe(stock);expect(await count('mall_cart_items')).toBe(1);});
 it('original campaign after overseas outbound rejects cancel/return (08 must attach policy guard)',async()=>{const {own}=await chain();await expect(cancelMall(10,{orderId:own.orderId,reason:'不能將已海外出庫偽為取消'})).rejects.toThrow('海外出庫');expect((await order(own.orderId)).status).toBe('OPEN');expect(await count('mall_returns')).toBe(0);});
 it('late PAID fact failure rolls back original payment proof status and paid evidence',async()=>{const r=await purchase(10);await q("ALTER TABLE invite_campaign_facts ADD CONSTRAINT synthetic_paid_failure CHECK(kind<>'PAID')");await expect(pay(10,r.orderId)).rejects.toThrow();expect((await order(r.orderId)).paymentStatus).not.toBe('APPROVED');expect(await count('mall_campaign_paid_evidence')).toBe(0);expect((await q("SELECT count(*) n FROM payment_proof_events WHERE \"eventType\"='APPROVED'")).rows[0].n).toBe('0');});
 it('late OUTBOUND fact failure rolls back original event/revision/anchor',async()=>{const r=await purchase(10);await pay(10,r.orderId);const rev=(await order(r.orderId)).revision;await q("ALTER TABLE invite_campaign_facts ADD CONSTRAINT synthetic_outbound_failure CHECK(kind<>'OUTBOUND')");await expect(outbound(10,r.orderId)).rejects.toThrow();expect((await order(r.orderId)).revision).toBe(rev);expect((await q("SELECT count(*) n FROM mall_order_events WHERE type='CAMPAIGN_OUTBOUND'")).rows[0].n).toBe('0');expect((await q('SELECT dto FROM invite_campaign_orders')).rows[0].dto.outboundEventId).toBeNull();});
 it('activity revision change invalidates original signed price with zero order effects',async()=>{await addCart(10,{skuId:1,quantity:1,deliveryMode:'WAREHOUSE',operationKey:key('signed_add')});const line=(await db.select().from(S.mallCartItems))[0];const cart=await readCart(db,10,{cartItemIds:[line.id],campaign:selection});await createPostgresCampaignStore(async()=>db).transaction(async tx=>{tx.state.configs[0].revision++;});await expect(checkout(10,{cartItemIds:[line.id],idempotencyKey:key('invalid_price'),recipient:{name:'Synthetic',phone:'000000',address:'Synthetic'},invoice:{email:'synthetic@example.invalid'},campaign:selection,priceConfirmation:{token:cart.priceConfirmationToken!,confirmed:true}})).rejects.toThrow();expect(await count('mall_orders')).toBe(0);expect(await count('mall_payments')).toBe(0);expect(await count('mall_cart_items')).toBe(1);expect((await q('SELECT "stockReserved" n FROM mall_skus WHERE id=1')).rows[0].n).toBe(0);});
});
