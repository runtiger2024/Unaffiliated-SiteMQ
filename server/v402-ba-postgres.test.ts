import {randomUUID} from 'node:crypto';
import {describe,it,expect,vi} from 'vitest';
import {Pool,type PoolClient} from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {and,count,eq,inArray,sql} from 'drizzle-orm';
import * as s from '../drizzle/schema';
const seams=vi.hoisted(()=>({getDb:vi.fn(),withTransaction:vi.fn(),getUserPermissions:vi.fn()}));
vi.mock('./db',()=>seams);
vi.mock('./linePush',()=>({sendLinePush:()=>{throw new Error('BA_PG_PROVIDER_FORBIDDEN');}}));
import {queryClaimQueue,requestMemberClaimTx,submitMemberClaimTx,reviewClaimTx,assignClaimTx} from './services/claimQueue';
import {createWarehouseExceptionTx,appendWarehouseExceptionTx} from './services/warehouseExceptions';
/** Parent-only execution artifact. This owner never runs Pool or runner. No production DB fallback, no DDL/migration. */
export function authorizedBaQa(value:string|undefined){if(!value)throw new Error('Dedicated isolated QA target required');const u=new URL(value);if(!['postgres:','postgresql:'].includes(u.protocol)||u.hostname!=='127.0.0.1'||u.port!=='5432'||u.pathname!=='/v394_qa'||u.search||u.hash)throw new Error('Refused non-isolated target');return value;}
describe.skipIf(process.env.V402_POSTGRES_QA!=='1')('V402 BA parent-only actual PostgreSQL fixture',()=>{
 it('applied FK/checks; complete SQL queue; true rowlock competition; audit/event/receipt rollback; finally cleanup',async()=>{
  const pool=new Pool({connectionString:authorizedBaQa(process.env.V394_TEST_DATABASE_URL),ssl:false,max:6,connectionTimeoutMillis:5000,options:'-c statement_timeout=20000 -c lock_timeout=7000'});
  const db=drizzle(pool,{schema:s}),ns=`V402_BA_${randomUUID().replaceAll('-','').slice(0,12)}`;
  let lock:PoolClient|undefined;const uid:number[]=[],wid:number[]=[],pid:number[]=[];let commits=0,rollbacks=0;const tx=async<T>(fn:(t:any)=>Promise<T>)=>{try{const r=await db.transaction(fn);commits++;return r;}catch(e){rollbacks++;throw e;}};
  try{
   lock=await pool.connect();await lock.query("SELECT pg_advisory_lock(hashtext('v394:test-global'))");expect((await lock.query('SELECT current_database() AS db, host(inet_server_addr()) AS host, inet_server_port() AS port')).rows).toEqual([{db:'v394_qa',host:'127.0.0.1',port:5432}]);
   vi.stubGlobal('fetch',()=>{throw new Error('BA_PG_EXTERNAL_FORBIDDEN');});seams.getDb.mockResolvedValue(db);seams.withTransaction.mockImplementation(tx);
   const catalog=(await lock.query("SELECT conname,contype FROM pg_constraint WHERE conrelid IN ('warehouse_exception_cases'::regclass,'warehouse_exception_events'::regclass,'package_claim_submission_receipts'::regclass,'line_push_logs'::regclass)")).rows;
   expect(catalog.filter(r=>r.contype==='f').length).toBeGreaterThanOrEqual(10);expect(catalog.map(r=>r.conname)).toEqual(expect.arrayContaining(['v402_exception_case_check','v402_exception_event_check']));
   for(const [role,permissions] of [['admin',[]],['admin',[]],['user',[]],['user',['packages']],['user',['warehouses']]] as const){const [u]=await db.insert(s.users).values({openId:`${ns}_${uid.length}`,name:`${ns}同名`,memberNo:`B${ns.slice(-10)}${uid.length}`,role,permissions:[...permissions],isActive:true}).returning({id:s.users.id});uid.push(u.id);}
   const [w]=await db.insert(s.warehouses).values({code:ns,name:'synthetic BA QA original warehouse',recipient:'BA synthetic fixture',address:'not a delivery address',phone:'QA_NOT_PHONE',isActive:true}).returning({id:s.warehouses.id});wid.push(w.id);
   const pkg=async(status='PENDING_INFO',owner=uid[2])=>{const [p]=await db.insert(s.packages).values({trackingNumber:`${ns}_${pid.length}`,productName:`${ns}商品`,quantity:1,status,userId:owner,warehouseId:w.id,claimInfoRevision:0,createdAt:new Date('2026-01-01T00:00:00Z'),updatedAt:new Date('2026-01-01T00:00:00Z')}).returning({id:s.packages.id});pid.push(p.id);return p.id;};
   for(let n=0;n<105;n++)await pkg();
   const p4=await queryClaimQueue(db,{page:4,limit:30,stage:'pending_info',search:ns});expect(p4.total).toBe(105);expect(p4.data).toHaveLength(15);expect(p4.hasMore).toBe(false);expect(p4.data.every((r:any)=>r.waitingSince===null&&r.claimRequestedAt===null)).toBe(true);
   const p=pid[0],info={productName:'synthetic submitted product',quantity:2,productUrl:'https://example.invalid/item'},op={requestId:`${ns}_submit1`,expectedRevision:0,hash:'a'.repeat(64)};
   const submitted=await tx(t=>submitMemberClaimTx(t,p,uid[2],info,op));expect(submitted.revision).toBe(1);
   const reviews=await Promise.allSettled([uid[0],uid[1]].map((actor,i)=>tx(t=>reviewClaimTx(t,actor,{packageId:p,action:'reject',rejectReason:`synthetic ${i}`,requestId:`${ns}_review${i}`,expectedRevision:1}))));expect(reviews.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect(reviews.filter(r=>r.status==='rejected').map((r:any)=>r.reason.code)).toEqual(['CONFLICT']);
   expect((await tx(t=>submitMemberClaimTx(t,p,uid[2],info,op))).replayed).toBe(true);
   await expect(tx(t=>submitMemberClaimTx(t,p,uid[2],info,{...op,hash:'b'.repeat(64)}))).rejects.toMatchObject({code:'CONFLICT'});
   await expect(tx(t=>submitMemberClaimTx(t,p,uid[3],info,{...op,requestId:`${ns}_wrong`}))).rejects.toMatchObject({code:'NOT_FOUND'});
   const unclaimed=await pkg('UNCLAIMED',0);
   const competing=await Promise.allSettled([tx(t=>requestMemberClaimTx(t,uid[2],{packageId:unclaimed,requestId:`${ns}_claim`,expectedRevision:0})),tx(t=>assignClaimTx(t,uid[0],{packageId:unclaimed,userId:uid[2],warehouseId:w.id,reason:'synthetic exact owner',requestId:`${ns}_assign`,expectedRevision:0}))]);expect(competing.filter(r=>r.status==='fulfilled')).toHaveLength(1);
   await expect(tx(t=>assignClaimTx(t,uid[3],{packageId:unclaimed,userId:uid[2],warehouseId:w.id,reason:'not allowed',requestId:`${ns}_deny`,expectedRevision:1}))).rejects.toMatchObject({code:'FORBIDDEN'});
   const [rates]=await db.select().from(s.systemSettings).where(eq(s.systemSettings.key,'rates_config'));const {getBillingCategoryOptions}=await import('./services/billingCategories');const category=getBillingCategoryOptions(rates?.value)[0]?.key;if(!category)throw new Error('BA PG fixture needs existing isolated rates_config valid category; do not synthesize production pricing');
   const approval=await pkg('PENDING_REVIEW');await db.insert(s.packageBoxes).values({packageId:approval,boxNumber:1,type:'pending_review',length:1,width:2,height:3,weight:4,cbm:0.000006});
   await expect(tx(async t=>{await reviewClaimTx(t,uid[0],{packageId:approval,action:'approve',billingCategory:category,requestId:`${ns}_rollback`,expectedRevision:0});await t.insert(s.warehouseExceptionEvents).values({caseId:-1,actorUserId:uid[0],eventType:'COMMENT',caseRevision:0,reason:'force true FK failure after claim/boxes/audit',clientRequestId:`${ns}_badfk`,requestHash:'a'.repeat(64)});})).rejects.toThrow();
   expect((await db.select({status:s.packages.status,revision:s.packages.claimInfoRevision}).from(s.packages).where(eq(s.packages.id,approval)))[0]).toEqual({status:'PENDING_REVIEW',revision:0});expect((await db.select().from(s.packageBoxes).where(eq(s.packageBoxes.packageId,approval)))[0].type).toBe('pending_review');expect((await db.select({n:count()}).from(s.activityLogs).where(eq(s.activityLogs.targetId,String(approval))))[0].n).toBe(0);
   // Rollback at receipt seam: violate receipt check after actual submission, leaving package/audit/receipt unchanged.
   const rb=pid[1];await expect(tx(async t=>{await submitMemberClaimTx(t,rb,uid[2],info,{...op,requestId:`${ns}_submitrb`});await t.insert(s.packageClaimSubmissionReceipts).values({packageId:rb,userId:uid[2],requestId:`${ns}_invalid`,payloadHash:'bad',resultRevision:1});})).rejects.toThrow();expect((await db.select({revision:s.packages.claimInfoRevision}).from(s.packages).where(eq(s.packages.id,rb)))[0].revision).toBe(0);
   const report={packageId:approval,category:'WRONG_WAREHOUSE',reason:'synthetic observed mismatch',requestId:`${ns}_case`};const c=await tx(t=>createWarehouseExceptionTx(t,uid[4],report));expect(c.case.responsibleWarehouseId).toBeNull();expect((await tx(t=>createWarehouseExceptionTx(t,uid[4],report))).replayed).toBe(true);
   const h=await Promise.allSettled([uid[0],uid[1]].map((a,i)=>tx(t=>appendWarehouseExceptionTx(t,a,{id:c.case.id,type:'HANDOFF',reason:'synthetic handoff',responsibleWarehouseId:w.id,assigneeId:uid[4],requestId:`${ns}_handoff${i}`,expectedRevision:0}))));expect(h.filter(r=>r.status==='fulfilled')).toHaveLength(1);
   await expect(tx(async t=>{await appendWarehouseExceptionTx(t,uid[4],{id:c.case.id,type:'COMMENT',reason:'rollback event and audit',requestId:`${ns}_comment`,expectedRevision:1});await t.insert(s.warehouseExceptionEvents).values({caseId:-1,actorUserId:uid[0],eventType:'COMMENT',caseRevision:0,reason:'true FK failure',clientRequestId:`${ns}_eventfk`,requestHash:'a'.repeat(64)});})).rejects.toThrow();expect((await db.select().from(s.warehouseExceptionCases).where(eq(s.warehouseExceptionCases.id,c.case.id)))[0].revision).toBe(1);
   await tx(t=>appendWarehouseExceptionTx(t,uid[4],{id:c.case.id,type:'ACCEPT',reason:'personally accept',requestId:`${ns}_accept`,expectedRevision:1}));
   await expect(tx(t=>t.delete(s.packages).where(eq(s.packages.id,approval)))).rejects.toThrow(); // True RESTRICT case->package FK.
   const approved=await tx(t=>reviewClaimTx(t,uid[0],{packageId:approval,action:'approve',billingCategory:category,requestId:`${ns}_approve`,expectedRevision:0}));
   const [attempt]=await db.insert(s.linePushLogs).values({event:'claim_review_approved',packageId:approval,claimActivityId:approved.activityId,userId:uid[2],status:'failed'}).returning();expect((await queryClaimQueue(db,{page:1,limit:30,stage:'notification_failed',search:ns})).total).toBe(1);await db.insert(s.linePushLogs).values({event:'claim_review_approved',packageId:approval,claimActivityId:approved.activityId,userId:uid[2],status:'sent',createdAt:attempt.createdAt});expect((await queryClaimQueue(db,{page:1,limit:30,stage:'notification_failed',search:ns})).total).toBe(0);
   console.log(`V402_POSTGRES BA PASS true-rowlocks/FK/rollback/full-query commits=${commits} rollbacks=${rollbacks}`);
  }finally{
   if(uid.length){await db.delete(s.linePushLogs).where(inArray(s.linePushLogs.userId,uid));const caseRows=pid.length?await db.select({id:s.warehouseExceptionCases.id}).from(s.warehouseExceptionCases).where(inArray(s.warehouseExceptionCases.packageId,pid)):[];if(caseRows.length){await db.delete(s.warehouseExceptionEvents).where(inArray(s.warehouseExceptionEvents.caseId,caseRows.map(r=>r.id)));await db.delete(s.warehouseExceptionCases).where(inArray(s.warehouseExceptionCases.id,caseRows.map(r=>r.id)));}if(pid.length){await db.delete(s.packageClaimSubmissionReceipts).where(inArray(s.packageClaimSubmissionReceipts.packageId,pid));await db.delete(s.packageBoxes).where(inArray(s.packageBoxes.packageId,pid));}await db.delete(s.activityLogs).where(inArray(s.activityLogs.userId,uid));if(pid.length)await db.delete(s.packages).where(inArray(s.packages.id,pid));if(wid.length)await db.delete(s.warehouses).where(inArray(s.warehouses.id,wid));await db.delete(s.users).where(inArray(s.users.id,uid));}
   if(lock){await lock.query("SELECT pg_advisory_unlock(hashtext('v394:test-global'))");lock.release();}await pool.end();vi.unstubAllGlobals();
  }
 },180000);
});
