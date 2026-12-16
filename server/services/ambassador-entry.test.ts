import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { createPiggyCoinsRouter } from '../routers/piggyCoins';
import { piggyCoinsMutationTx } from './piggyCoins';
import { saveCoinRulesSchema } from './piggyCoinsRules';
const dialect = new PgDialect(), now = '2026-12-15T07:00:00.000Z', past = '2026-12-14T07:00:00.000Z', future = '2026-12-16T07:00:00.000Z';
class Store {
  policy:any = {revision:1,enabled:false,effective_at:null,config:{}};
  role='admin'; active=true; receipts=new Map<string,any>(); submissions:any[]=[]; profiles=new Map<number,any>(); balance=0; ledger:any[]=[]; statements:string[]=[];
  select(fields?:any) { const rows=fields?[]:[{id:9,role:this.role,isActive:this.active,permissions:[]}]; const c:any={from:()=>c,innerJoin:()=>c,where:async()=>rows};return c; }
  async transaction(work:any) { const snapshot=structuredClone({policy:this.policy,receipts:this.receipts,submissions:this.submissions,profiles:this.profiles,balance:this.balance,ledger:this.ledger});try{return await work(this);}catch(e){Object.assign(this,snapshot);throw e;} }
  async execute(q:any) {
    const {sql:s,params:p}=dialect.sqlToQuery(q);this.statements.push(s);let rows:any[]=[];
    if(s.includes('pg_advisory_xact_lock')) {}
    else if(s.startsWith('SELECT * FROM piggy_coin_policy')) rows=[this.policy];
    else if(s.startsWith('UPDATE piggy_coin_policy')) this.policy={...this.policy,revision:this.policy.revision+1,enabled:p[0],effective_at:p[1],config:{...this.policy.config,...JSON.parse(p[2] as string)}};
    else if(s.startsWith('SELECT * FROM piggy_coin_receipts WHERE actor_id=')) rows=[this.receipts.get(`${p[0]}:${p[1]}`)].filter(Boolean);
    else if(s.startsWith('INSERT INTO piggy_coin_receipts')) this.receipts.set(`${p[1]}:${p[2]}`,{id:p[0],operation:p[3],request_hash:p[4],result:{}});
    else if(s.startsWith('UPDATE piggy_coin_receipts SET result=')) [...this.receipts.values()].find(r=>r.id===p[1]).result=JSON.parse(p[0] as string);
    else if(s.startsWith('SELECT result FROM piggy_coin_receipts WHERE actor_id=')) {const r=this.receipts.get(`${p[0]}:${p[1]}`); rows=r?[{result:r.result}]:[];}
    else if(s.startsWith('SELECT * FROM piggy_coin_submissions WHERE user_id=') && s.includes("activity_id='ambassador_launch'")) rows=this.submissions.filter(r=>r.user_id===p[0]&&r.activity_id==='ambassador_launch');
    else if(s.startsWith('SELECT id FROM piggy_coin_submissions WHERE canonical_url=')) rows=this.submissions.filter(r=>r.canonical_url===p[0]&&r.id!==p[1]).map(r=>({id:r.id}));
    else if(s.startsWith('INSERT INTO piggy_coin_profiles')) { const old=this.profiles.get(Number(p[0]));if(!old||['NONE','REJECTED'].includes(old.ambassador_status))this.profiles.set(Number(p[0]),{user_id:p[0],ambassador_status:'PENDING',phrase:p[1]}); }
    else if(s.startsWith('SELECT * FROM piggy_coin_profiles')) rows=[this.profiles.get(Number(p[0]))].filter(Boolean);
    else if(s.startsWith('INSERT INTO piggy_coin_submissions')) this.submissions.push({id:p[0],user_id:p[1],activity_id:p[2],canonical_url:p[3],evidence:p[4],coins:p[5],periods:p[6],rule_revision:p[7],details:JSON.parse(p[8] as string),status:'PENDING',periods_paid:0,created_at:now,updated_at:now});
    else if(s.startsWith('UPDATE piggy_coin_submissions SET canonical_url=')) {const r=this.submissions.find(r=>r.id===p[4]);Object.assign(r,{canonical_url:p[0],evidence:p[1],status:'PENDING',rule_revision:p[2],details:JSON.parse(p[3] as string),reviewed_by:null,verification_evidence:null});}
    else if(s.startsWith('SELECT * FROM piggy_coin_submissions WHERE id=')) rows=this.submissions.filter(r=>r.id===p[0]);
    else if(s.startsWith('SELECT * FROM piggy_coin_submissions WHERE TRUE')) rows=this.submissions.filter(r=>!p.length||r.activity_id===p[0]);
    else if(s.startsWith('SELECT count(*)::integer AS total FROM piggy_coin_submissions s')) rows=[{total:this.submissions.filter(r=>!s.includes("s.activity_id='ambassador_launch'")||r.activity_id==='ambassador_launch').length}];
    else if(s.startsWith('SELECT s.*,u."memberNo" AS member_no')) rows=this.submissions.filter(r=>!s.includes("s.activity_id='ambassador_launch'")||r.activity_id==='ambassador_launch').map(r=>({...r,member_no:'MEMBER-REAL-9',member_name:'合成會員'}));
    else if(s.startsWith("UPDATE piggy_coin_submissions SET status='REJECTED'")) Object.assign(this.submissions.find(r=>r.id===p[2]),{status:'REJECTED',reviewed_by:p[0],verification_evidence:p[1]});
    else if(s.startsWith("UPDATE piggy_coin_profiles SET ambassador_status='REJECTED'")) this.profiles.get(Number(p[0])).ambassador_status='REJECTED';
    else if(s.startsWith("UPDATE piggy_coin_profiles SET ambassador_status='APPROVED'")) this.profiles.get(Number(p[0])).ambassador_status='APPROVED';
    else if(s.startsWith('SELECT * FROM piggy_coin_ledger WHERE business_key=')) rows=this.ledger.filter(r=>r.business_key===p[0]);
    else if(s.startsWith('SELECT id FROM users WHERE id=')) rows=[{id:p[0]}];
    else if(s.startsWith('INSERT INTO piggy_coin_accounts')) {}
    else if(s.startsWith('SELECT balance_coins FROM piggy_coin_accounts')) rows=[{balance_coins:this.balance}];
    else if(s.startsWith('UPDATE piggy_coin_accounts')) this.balance=Number(p[0]);
    else if(s.startsWith('INSERT INTO piggy_coin_ledger')) this.ledger.push({id:p[0],user_id:p[1],delta_coins:p[2],balance_coins:p[3],kind:p[4],business_key:p[5],receipt_id:p[6],metadata:JSON.parse(p[8] as string)});
    else if(s.startsWith('UPDATE piggy_coin_submissions SET periods_paid=')) Object.assign(this.submissions.find(r=>r.id===p[p.length-1]),{periods_paid:p[0],status:p[1]});
    else if(s.startsWith("UPDATE piggy_coin_submissions SET status='STOPPED'")) Object.assign(this.submissions.find(r=>r.id===p[2]),{status:'STOPPED',next_due_at:null,reviewed_by:p[0],verification_evidence:p[1]});
    else throw Error(`Unexpected SQL: ${s}`);
    return {rows:structuredClone(rows)};
  }
}
const caller=(db:Store,user:any={id:9,role:'admin'})=>createPiggyCoinsRouter(db as any).createCaller({user,req:{headers:{}},res:{}} as any);
const apply=(requestId='ambassador_apply_0001',extra:any={})=>({requestId,phrase:'PIGGYQA',url:'https://youtu.be/abcdefghijk',durationSeconds:180,evidence:'本人原創影片說明',...extra});
const enable=(db:Store)=>{db.policy.config={ambassador:{version:1,enabled:true,effectiveAt:past},dailyRewards:{version:2,enabled:false,effectiveAt:past},newcomerVouchers:{version:1,enabled:false,effectiveAt:past,voucherCount:5,moneyCents:10000}};};
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date(now));});afterEach(()=>vi.useRealTimers());
describe('ambassador independent service and durable receipts',()=>{
  it('admin saves independent activation with basic OFF, preserves unrelated settings and does not award',async()=>{const db=new Store();db.policy.config={custom:'keep'};const r=await caller(db).adminSaveRules({requestId:'ambassador_save_0001',expectedRevision:1,enabled:false,effectiveAt:null,ambassador:{enabled:true,effectiveAt:future}});expect(r).toMatchObject({state:'CONFIRMED',revision:2});expect(db.policy.config).toMatchObject({custom:'keep',ambassador:{version:1,enabled:true,effectiveAt:future}});expect(db.balance).toBe(0);expect(db.submissions).toEqual([]);expect(db.statements.filter(s=>/^(INSERT|UPDATE|DELETE)/.test(s)).every(s=>/piggy_coin_(policy|receipts)/.test(s))).toBe(true);});
  it('fixed launch parameters cannot be overwritten by settings or generic activities',async()=>{expect(()=>saveCoinRulesSchema.parse({requestId:'ambassador_save_0001',expectedRevision:1,enabled:false,effectiveAt:null,ambassador:{enabled:true,effectiveAt:future,launchCoins:1000}})).toThrow();const db=new Store();await expect(caller(db).adminSaveRules({requestId:'ambassador_save_0001',expectedRevision:1,enabled:false,effectiveAt:null,activities:[{id:'ambassador_launch',title:'大使',enabled:true,coins:1000,periods:2,platform:'manual',verifiedEvent:'OTHER'}]})).rejects.toThrow('COIN_AMBASSADOR_SEPARATE_POLICY_REQUIRED');expect(db.receipts.size).toBe(0);});
  it('empty config, disabled and future date reject new applications without leaving receipts',async()=>{for(const policy of [null,{version:1,enabled:false,effectiveAt:past},{version:1,enabled:true,effectiveAt:future}]){const db=new Store();if(policy)db.policy.config.ambassador=policy;await expect(caller(db).applyAmbassador(apply())).rejects.toThrow('COIN_AMBASSADOR_POLICY_NOT_ACTIVE');expect(db.submissions).toEqual([]);expect(db.receipts.size).toBe(0);}});
  it('basic OFF and daily/newcomer OFF do not block ordinary unpaid applicant; application awards nothing',async()=>{const db=new Store();enable(db);db.role='user';const c=caller(db,{id:9,role:'user'});const r=await c.applyAmbassador(apply());expect(r).toMatchObject({state:'CONFIRMED',status:'PENDING'});expect(db.submissions[0]).toMatchObject({activity_id:'ambassador_launch',coins:10000,periods:1,canonical_url:'https://www.youtube.com/watch?v=abcdefghijk',details:{verifiedEvent:'ADMIN_AMBASSADOR_VERIFIED',phrase:'PIGGYQA'}});expect(db.balance).toBe(0);expect(db.statements.some(s=>/business_membership|shipments|payments|daily\.reserve/.test(s))).toBe(false);});
  it('historical replay precedes disabled gate and original receipt lookup does not reapply',async()=>{const db=new Store();enable(db);const c=caller(db),r=await c.applyAmbassador(apply());db.policy.config.ambassador.enabled=false;expect(await c.applyAmbassador(apply())).toEqual(r);expect(await c.task({requestId:'ambassador_apply_0001'})).toEqual({state:'CONFIRMED',receipt:r});await expect(c.applyAmbassador(apply('ambassador_apply_0002'))).rejects.toThrow('COIN_AMBASSADOR_POLICY_NOT_ACTIVE');await expect(c.applyAmbassador(apply('ambassador_apply_0001',{evidence:'不同說明'}))).rejects.toThrow('COIN_REQUEST_ID_PAYLOAD_MISMATCH');expect(db.submissions).toHaveLength(1);});
  it('only full persisted admin can save or review; forged session role cannot confer rights',async()=>{const db=new Store();enable(db);db.role='user';await expect(caller(db).adminSaveRules({requestId:'ambassador_save_0001',expectedRevision:1,enabled:false,effectiveAt:null,ambassador:{enabled:false,effectiveAt:past}})).rejects.toMatchObject({code:'FORBIDDEN'});await expect(db.transaction(tx=>piggyCoinsMutationTx(tx,9,'adminReview',{requestId:'ambassador_review_0001',submissionId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',decision:'APPROVE',evidence:'人工查驗'}))).rejects.toMatchObject({code:'FORBIDDEN'});expect(db.receipts.size).toBe(0);});
  it('manual approval awards fixed 10000 exactly once even after new applications closed',async()=>{const db=new Store();enable(db);const c=caller(db),a=await c.applyAmbassador(apply());db.policy.config.ambassador.enabled=false;const input={requestId:'ambassador_review_0001',submissionId:a.submissionId!,decision:'APPROVE' as const,evidence:'人工查驗原創影片及180秒內容'};const r=await c.adminReview(input);expect(r).toMatchObject({state:'CONFIRMED',coins:10000,period:1});expect(db.balance).toBe(10000);expect(db.ledger).toHaveLength(1);expect(db.ledger[0].metadata).toMatchObject({verifiedBy:9,evidence:input.evidence});expect(await c.adminReview(input)).toEqual(r);await expect(c.adminReview({...input,requestId:'ambassador_review_0002'})).rejects.toThrow('COIN_ALREADY_REVIEWED');expect(db.balance).toBe(10000);});
  it('rejected unpaid applicant resubmits same submission while original receipt and rejection evidence survive',async()=>{const db=new Store();enable(db);const c=caller(db),a=await c.applyAmbassador(apply());await c.adminReview({requestId:'ambassador_reject_0001',submissionId:a.submissionId!,decision:'REJECT',evidence:'作品需補充說明'});const b=await c.applyAmbassador(apply('ambassador_apply_0002',{evidence:'已補充原創內容'}));expect(b.submissionId).toBe(a.submissionId);expect(db.submissions).toHaveLength(1);expect(db.submissions[0].details.previousApplications[0]).toMatchObject({verificationEvidence:'作品需補充說明',evidence:'本人原創影片說明'});expect((await c.task({requestId:'ambassador_apply_0001'})).receipt).toEqual(a);expect(db.balance).toBe(0);});
  it('existing pending application rejects another request; content, platform and URL ownership stay guarded',async()=>{for(const extra of [{durationSeconds:179},{url:'https://www.instagram.com/p/abc/'},{url:'https://www.threads.net/@pig/post/abc'},{url:'https://www.threads.net/@pixnet.net/post/abc'},{url:'https://user:pass@www.youtube.com/watch?v=abcdefghijk'}]){const db=new Store();enable(db);await expect(caller(db).applyAmbassador(apply('ambassador_apply_0001',extra))).rejects.toThrow();expect(db.receipts.size).toBe(0);}const db=new Store();enable(db);await caller(db).applyAmbassador(apply());await expect(caller(db).applyAmbassador(apply('ambassador_apply_0002'))).rejects.toThrow('COIN_AMBASSADOR_ALREADY_APPLIED');});
  it('CAS, fixed activation date and required effectiveAt remain enforced',async()=>{const db=new Store();enable(db);for(const extra of [{expectedRevision:99,ambassador:{enabled:false,effectiveAt:past}},{expectedRevision:1,ambassador:{enabled:false,effectiveAt:future}}])await expect(caller(db).adminSaveRules({requestId:'ambassador_save_0001',enabled:false,effectiveAt:null,...extra})).rejects.toThrow();const fresh=new Store();await expect(caller(fresh).adminSaveRules({requestId:'ambassador_save_0001',expectedRevision:1,enabled:false,effectiveAt:null,ambassador:{enabled:true,effectiveAt:null}})).rejects.toThrow('COIN_AMBASSADOR_EFFECTIVE_AT_REQUIRED');expect(fresh.policy.revision).toBe(1);});
  it('dedicated admin query returns only ambassador applications and denies non-admin scope',async()=>{const db=new Store();enable(db);const c=caller(db);await c.applyAmbassador(apply());db.submissions.push({id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',user_id:9,activity_id:'threads_post',status:'PENDING',coins:1000,periods:3,periods_paid:0,created_at:now});const list=await c.task({admin:true,activityId:'ambassador_launch'});expect(list.items).toHaveLength(1);expect(list.items[0]).toMatchObject({activityId:'ambassador_launch',phrase:'PIGGYQA',durationSeconds:180});db.role='user';await expect(c.task({admin:true,activityId:'ambassador_launch'})).rejects.toMatchObject({code:'FORBIDDEN'});});

  it('all seven placeholders cannot be enabled or submitted even with invented event; writer rolls back receipts',async()=>{
    for(const id of ['tiktok_follow','threads_follow','academy','new_post','answer','first_blindbox','first_proxy']) {
      const db=new Store(),c=caller(db);
      await expect(c.adminSaveRules({requestId:'placeholder_save_0001',expectedRevision:1,enabled:false,effectiveAt:null,activities:[{id,title:'占位活動',coins:1,periods:1,enabled:true,verifiedEvent:'INVENTED',platform:'manual'}]})).rejects.toThrow('COIN_ACTIVITY_NOT_IMPLEMENTED');
      await expect(c.submit({requestId:'placeholder_submit_0001',activityId:id,evidence:'本人草稿說明'})).rejects.toThrow('COIN_ACTIVITY_NOT_IMPLEMENTED');
      expect(db.policy.revision).toBe(1);expect(db.receipts.size).toBe(0);expect(db.ledger).toHaveLength(0);expect(db.submissions).toHaveLength(0);
    }
  });

  it('ordinary manual review and due verification pay at most one period, same-month blocks, STOP never claws back',async()=>{
    const db=new Store(),c=caller(db),id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    db.submissions.push({id,user_id:9,activity_id:'threads_post',status:'PENDING',coins:1000,periods:3,periods_paid:0,created_at:past,next_due_at:null,last_paid_at:null});
    const input={requestId:'ordinary_review_0001',submissionId:id,decision:'APPROVE' as const,evidence:'人工查驗作品有效'};
    const first=await c.adminReview(input);expect(first).toMatchObject({coins:1000,period:1});expect(await c.adminReview(input)).toEqual(first);expect(db.ledger).toHaveLength(1);
    await expect(c.adminReview({...input,requestId:'ordinary_review_0002'})).rejects.toThrow('COIN_ALREADY_REVIEWED');
    await expect(c.adminReview({...input,evidence:'不同證據'})).rejects.toThrow('COIN_REQUEST_ID_PAYLOAD_MISMATCH');
    const row=db.submissions[0];row.next_due_at=past;row.last_paid_at=now;
    await expect(c.adminVerifyDue({requestId:'ordinary_verify_0001',submissionId:id,valid:true,evidence:'本期核實作品'})).rejects.toThrow('COIN_PERIOD_NOT_DUE');
    db.submissions[0].last_paid_at='2026-11-14T07:00:00Z';
    expect(await c.adminVerifyDue({requestId:'ordinary_verify_0002',submissionId:id,valid:true,evidence:'本期核實作品'})).toMatchObject({coins:1000,period:2});expect(db.submissions[0].periods_paid).toBe(2);
    const stop={requestId:'ordinary_stop_00001',submissionId:id,valid:false,evidence:'確認作品已刪除'};
    expect(await c.adminVerifyDue(stop)).toMatchObject({status:'STOPPED',clawbackCoins:0});expect(db.balance).toBe(2000);expect(db.ledger).toHaveLength(2);
    expect(await c.adminVerifyDue(stop)).toMatchObject({status:'STOPPED'});await expect(c.adminVerifyDue({...stop,requestId:'ordinary_stop_00002'})).rejects.toThrow('COIN_SUBMISSION_NOT_ACTIVE');
  });

});
