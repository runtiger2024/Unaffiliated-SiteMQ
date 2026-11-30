import { describe,it,expect,vi } from 'vitest';
vi.mock('./db',()=>({getDb:vi.fn(),getUserPermissions:vi.fn(),withTransaction:vi.fn()}));
import { queryClaimQueue, submitMemberClaimTx, reviewClaimTx, assignClaimTx, requestMemberClaimTx } from './services/claimQueue';
import { createWarehouseExceptionTx, appendWarehouseExceptionTx, queryWarehouseExceptions } from './services/warehouseExceptions';
import { persistentActor } from './services/adminPermissionMatrix';
import { matrixCell,permissionMatrixActions } from '../shared/adminPermissionMatrix';
import { createRequire } from 'node:module';
const {DatabaseSync}=createRequire(import.meta.url)('node:sqlite');
import { drizzle } from 'drizzle-orm/pg-proxy';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { users,adminRoles,adminRoleAssignments,warehouses,packages,packageBoxes,systemSettings,activityLogs,packageClaimSubmissionReceipts,warehouseExceptionCases,warehouseExceptionEvents,linePushLogs } from '../drizzle/schema';
/** Test-only adapter. Executes real generated SQL locally; PostgreSQL lock/index/FK semantics need separate PG gate. */
export function sqlFixture(){
 const sqlite=new DatabaseSync(':memory:');const statements:{sql:string;params:unknown[]}[]=[];
 // PostgreSQL substring(text from regex) returns the first capture or SQL NULL.
 // Preserve correlated event/recipient predicates; never replace them with constants.
 sqlite.function('pg_substring',(value:string|null,pattern:string)=>{
  if(value===null)return null;
  const match=new RegExp(pattern.replace(/\[\[:space:\]\]/g,'\\s')).exec(value);
  return match?(match[1]??match[0]):null;
 });
 for(const table of [users,adminRoles,adminRoleAssignments,warehouses,packages,packageBoxes,systemSettings,activityLogs,packageClaimSubmissionReceipts,warehouseExceptionCases,warehouseExceptionEvents,linePushLogs]){
  const config=getTableConfig(table);
  sqlite.exec(`CREATE TABLE "${config.name}" (${config.columns.map(c=>`"${c.name}" ${c.name==='id'?'INTEGER PRIMARY KEY AUTOINCREMENT':c.dataType==='number'?'NUMERIC':c.dataType==='boolean'?'INTEGER':'TEXT'}`).join(',')})`);
 }
 sqlite.exec(`CREATE UNIQUE INDEX exception_open_tracking ON warehouse_exception_cases(normalizedTracking) WHERE status<>'RESOLVED'; CREATE UNIQUE INDEX exception_event_revision ON warehouse_exception_events(caseId,caseRevision); CREATE UNIQUE INDEX exception_event_key ON warehouse_exception_events(actorUserId,clientRequestId); CREATE UNIQUE INDEX claim_receipt_key ON package_claim_submission_receipts(packageId,userId,requestId);`);
 const db=drizzle(async(sql,params)=>{
  statements.push({sql,params});if(/pg_advisory_xact_lock/.test(sql))return {rows:[]};
  const values:any[]=[];const text=sql.replace(/\$(\d+)/g,(_,n)=>{let v=params[Number(n)-1];if(v instanceof Date)v=v.toISOString();if(typeof v==='boolean')v=v?1:0;values.push(v??null);return '?';}).replace(/\s+for update\b/gi,'').replace(/\bILIKE\b/gi,'LIKE').replace(/::jsonb\b/g,'').replace(/::text\b/g,'').replace(/\bdefault\b/gi,'null').replace(/\bsubstring\((ca\."details") from ('[^']*')\)/g,'pg_substring($1, $2)');
  const stmt=sqlite.prepare(text);stmt.setReturnArrays(true);return {rows:stmt.all(...values).map((row:any)=>row.map((v:any)=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)?v.replace(/Z$/,''):v))};
 });
 function seed(table:string,row:Record<string,unknown>){const keys=Object.keys(row);sqlite.prepare(`INSERT INTO "${table}" (${keys.map(k=>`"${k}"`).join(',')}) VALUES (${keys.map(()=>'?').join(',')})`).run(...keys.map(k=>{const v=row[k];return v instanceof Date?v.toISOString():typeof v==='object'&&v!==null?JSON.stringify(v):typeof v==='boolean'?(v?1:0):v??null;}) as any[]);}
 let tail=Promise.resolve();
 async function transaction<T>(fn:(tx:any)=>Promise<T>):Promise<T>{let release!:()=>void;const previous=tail;tail=new Promise<void>(r=>release=r);await previous;sqlite.exec('BEGIN');try{const result=await fn(db);sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e;}finally{release();}}
 return {sqlite,db,seed,transaction,statements};
}
export function seedClaimBase(f:ReturnType<typeof sqlFixture>){
 for(const [id,role,permissions] of [[1,'admin',[]],[2,'admin',[]],[3,'user',[]],[4,'user',['packages']],[5,'user',['warehouse_find']]] as const)f.seed('users',{id,openId:`fixture-${id}`,name:id===3?'同名會員':'管理人',memberNo:`RP${id}`,role,permissions,isActive:true});
 f.seed('warehouses',{id:1,code:'FIXTURE',name:'原倉',isActive:true,revision:1});
 f.seed('system_settings',{settingKey:'rates_config',value:{categories:{general:{name:'一般',weightRate:1,volumeRate:1}},categoryOrder:['general']}});
}
export function seedClaimPackage(f:ReturnType<typeof sqlFixture>,id:number,status='PENDING_INFO',userId=3){f.seed('packages',{id,trackingNumber:`0000TRACK-${id}`,productName:'商品',quantity:1,status,userId,warehouseId:1,claimInfoRevision:0,createdAt:new Date('2026-01-01T00:00:00Z'),updatedAt:new Date('2026-01-01T00:00:00Z')});}

const info={productName:'會員真商品',quantity:2,productUrl:'https://example.invalid/item'};
const submitOp=(key:string,revision:number)=>({requestId:key,expectedRevision:revision,hash:'a'.repeat(64)});
describe('v402 BA actual SQL claim kernels',()=>{
 it('91 admin cases page30, four full-scope searches and joined counts',async()=>{const f=sqlFixture();seedClaimBase(f);for(let id=1;id<=91;id++)seedClaimPackage(f,id);seedClaimPackage(f,100,'PENDING_REVIEW');seedClaimPackage(f,101,'UNCLAIMED',0);
 const pages=[];for(let page=1;page<=4;page++){const p=await queryClaimQueue(f.db,{page,limit:30,stage:'pending_info',search:' rp3 '});expect(p.total).toBe(91);expect(p.counts).toEqual({unclaimed:0,pending_info:91,pending_review:1});pages.push(...p.data.map((r:any)=>r.id));expect(p.data.every((r:any)=>r.memberNo==='RP3'&&r.userName==='同名會員')).toBe(true);}
 expect(new Set(pages).size).toBe(91);expect(pages.at(-1)).toBe(91);
 for(const search of ['0000TRACK-91','商品','同名會員'])expect((await queryClaimQueue(f.db,{page:1,limit:30,stage:'pending_info',search})).total).toBe(search==='0000TRACK-91'?1:91);
 expect(f.statements.filter(s=>s.sql.includes('count(*)')).every(s=>s.sql.includes('left join "users"'))).toBe(true);
 });
 it('literal percent, minimal projection, historical times stay null',async()=>{const f=sqlFixture();seedClaimBase(f);seedClaimPackage(f,1);expect((await queryClaimQueue(f.db,{page:1,limit:30,search:'%',stage:'pending_info'})).total).toBe(0);const p=await queryClaimQueue(f.db,{page:1,limit:30});expect(p.data[0].trackingNumber).not.toBe('0000TRACK-1');expect(p.data[0]).not.toHaveProperty('note');expect(p.data[0].claimRequestedAt).toBeNull();});
 it('notification SQL binds exact event/recipient and only latest attempt, never fabricates delivery',async()=>{
 const f=sqlFixture();seedClaimBase(f);for(let id=1;id<=5;id++)seedClaimPackage(f,id);
 const at=new Date('2026-01-01T01:00:00Z'),later=new Date('2026-01-01T02:00:00Z');
 for(let id=1;id<=4;id++)f.seed('activity_logs',{id,action:'ASSIGN_PACKAGE_USER',targetId:String(id),details:JSON.stringify({toUserId:3}),userId:1,userEmail:'local@example.invalid',createdAt:at});
 const log=(id:number,packageId:number,claimActivityId:number,userId:number,status:string,createdAt=at)=>f.seed('line_push_logs',{id,event:'package_claim_assigned',packageId,claimActivityId,userId,status,createdAt});
 log(1,1,1,4,'sent'); // Another recipient cannot satisfy the original member's attempt.
 log(2,2,2,3,'failed');log(3,2,2,3,'sent',later);
 log(4,3,3,3,'failed');log(5,3,3,3,'disabled',later);
 log(6,4,4,3,'failed');log(7,4,4,3,'sent'); // Equal time: larger immutable ID is newer.
 const first=await queryClaimQueue(f.db,{page:1,limit:30});
 expect(first.notificationCounts).toEqual({notification_failed:0,notification_unnotified:2});
 expect(first.data.find((p:any)=>p.id===1).notifications).toEqual(expect.arrayContaining([expect.objectContaining({activityId:1,userId:3,state:'unknown',logId:null})]));
 expect(first.data.find((p:any)=>p.id===2).notifications).toEqual([expect.objectContaining({activityId:2,userId:3,state:'accepted',logId:3})]);
 expect(first.data.find((p:any)=>p.id===5).notifications).toEqual([]);
 expect((await queryClaimQueue(f.db,{page:1,limit:30,stage:'notification_unnotified'})).data.map((p:any)=>p.id)).toEqual([1,3]);
 log(8,2,2,3,'failed',new Date('2026-01-01T03:00:00Z'));
 expect((await queryClaimQueue(f.db,{page:1,limit:30,stage:'notification_failed'})).data.map((p:any)=>p.id)).toEqual([2]);
 expect(f.statements.some(s=>s.sql.includes('substring(ca."details" from'))).toBe(true);
 });
 it('submit/reject/new submit cannot be overwritten by old form or old review',async()=>{const f=sqlFixture();seedClaimBase(f);seedClaimPackage(f,1);
 expect((await f.transaction(tx=>submitMemberClaimTx(tx,1,3,info,submitOp('submit_001',0)))).revision).toBe(1);
 expect((await f.transaction(tx=>reviewClaimTx(tx,1,{packageId:1,action:'reject',rejectReason:'請補照片',requestId:'review_001',expectedRevision:1}))).revision).toBe(2);
 await expect(f.transaction(tx=>submitMemberClaimTx(tx,1,3,{...info,productName:'舊表單'},submitOp('submit_old',0)))).rejects.toMatchObject({code:'CONFLICT'});
 expect((await f.transaction(tx=>submitMemberClaimTx(tx,1,3,{...info,productName:'新一輪'},submitOp('submit_002',2)))).revision).toBe(3);
 await expect(f.transaction(tx=>reviewClaimTx(tx,2,{packageId:1,action:'reject',rejectReason:'過期',requestId:'review_old',expectedRevision:1}))).rejects.toMatchObject({code:'CONFLICT'});
 const replay=await f.transaction(tx=>submitMemberClaimTx(tx,1,3,info,submitOp('submit_001',0)));expect(replay.replayed).toBe(true);expect(replay.revision).toBe(1);
 await expect(f.transaction(tx=>submitMemberClaimTx(tx,1,3,info,{...submitOp('submit_001',0),hash:'b'.repeat(64)}))).rejects.toMatchObject({code:'CONFLICT'});
 expect(f.sqlite.prepare('select productName,claimPublicRejectReason,claimInfoReviewedAt from packages').get()).toMatchObject({productName:'新一輪',claimPublicRejectReason:null,claimInfoReviewedAt:null});expect(f.sqlite.prepare('select count(*) as n from activity_logs').get()).toMatchObject({n:3});
 });
 it('two reviewers compete, one success; boxes and audit rollback on event failure',async()=>{const f=sqlFixture();seedClaimBase(f);seedClaimPackage(f,1,'PENDING_REVIEW');f.seed('package_boxes',{id:1,packageId:1,boxNumber:1,type:'pending_review',length:1,width:2,height:3,weight:4,cbm:0.000006});
 const result=await Promise.allSettled([f.transaction(tx=>reviewClaimTx(tx,1,{packageId:1,action:'approve',billingCategory:'general',requestId:'review_AA',expectedRevision:0})),f.transaction(tx=>reviewClaimTx(tx,2,{packageId:1,action:'reject',rejectReason:'補充',requestId:'review_BB',expectedRevision:0}))]);expect(result.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect(f.sqlite.prepare('select status from packages').get()).toMatchObject({status:'RECEIVED'});expect(f.sqlite.prepare('select type from package_boxes').get()).toMatchObject({type:'general'});
 seedClaimPackage(f,2,'PENDING_REVIEW');f.seed('package_boxes',{id:2,packageId:2,boxNumber:1,type:'pending_review'});f.sqlite.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON activity_logs BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END;");await expect(f.transaction(tx=>reviewClaimTx(tx,1,{packageId:2,action:'approve',billingCategory:'general',requestId:'review_CC',expectedRevision:0}))).rejects.toThrow('Failed query');expect(f.sqlite.prepare('select status,claimInfoRevision from packages where id=2').get()).toMatchObject({status:'PENDING_REVIEW',claimInfoRevision:0});expect(f.sqlite.prepare('select type from package_boxes where id=2').get()).toMatchObject({type:'pending_review'});
 });
 it('member claim versus assign one wins; packages-only forbidden',async()=>{const f=sqlFixture();seedClaimBase(f);seedClaimPackage(f,1,'UNCLAIMED',0);
 const result=await Promise.allSettled([f.transaction(tx=>requestMemberClaimTx(tx,3,{packageId:1,requestId:'claim_001',expectedRevision:0})),f.transaction(tx=>assignClaimTx(tx,1,{packageId:1,userId:3,warehouseId:1,reason:'核對RP3',requestId:'assign_01',expectedRevision:0}))]);expect(result.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect(f.sqlite.prepare('select warehouseId,userId,claimInfoRevision from packages').get()).toMatchObject({warehouseId:1,userId:3,claimInfoRevision:1});seedClaimPackage(f,2,'UNCLAIMED',0);await expect(f.transaction(tx=>assignClaimTx(tx,4,{packageId:2,userId:3,warehouseId:1,reason:'核對',requestId:'assign_02',expectedRevision:0}))).rejects.toMatchObject({code:'FORBIDDEN'});
 });
 it('wrong owner, shipment and absent CAS zero writes',async()=>{const f=sqlFixture();seedClaimBase(f);seedClaimPackage(f,1);await expect(f.transaction(tx=>submitMemberClaimTx(tx,1,4,info,submitOp('submit_001',0)))).rejects.toMatchObject({code:'NOT_FOUND'});f.sqlite.exec('update packages set shipmentId=9');await expect(f.transaction(tx=>submitMemberClaimTx(tx,1,3,info,submitOp('submit_001',0)))).rejects.toMatchObject({code:'BAD_REQUEST'});await expect(f.transaction(tx=>reviewClaimTx(tx,1,{packageId:1,action:'reject',rejectReason:'缺參數'}))).rejects.toBeDefined();expect(f.sqlite.prepare('select count(*) as n from activity_logs').get()).toMatchObject({n:0});});
});
describe('v402 BA warehouse exception actual SQL',()=>{
 it('create/replay/hash conflict; duplicate physical number one open case',async()=>{const f=sqlFixture();seedClaimBase(f);seedClaimPackage(f,1);const input={packageId:1,category:'WRONG_WAREHOUSE',reason:'人工核對實物',requestId:'case_001'};
 const a=await f.transaction(tx=>createWarehouseExceptionTx(tx,1,input));expect(a.created).toBe(true);expect(a.case.responsibleWarehouseId).toBeNull();expect((await f.transaction(tx=>createWarehouseExceptionTx(tx,1,input))).replayed).toBe(true);await expect(f.transaction(tx=>createWarehouseExceptionTx(tx,1,{...input,reason:'不同'}))).rejects.toMatchObject({code:'CONFLICT'});const b=await f.transaction(tx=>createWarehouseExceptionTx(tx,2,{...input,requestId:'case_002'}));expect(b.created).toBe(false);expect(b.case.id).toBe(a.case.id);expect(f.sqlite.prepare('select count(*) as n from warehouse_exception_cases').get()).toMatchObject({n:1});expect(f.sqlite.prepare('select count(*) as n from warehouse_exception_events').get()).toMatchObject({n:2});expect(f.sqlite.prepare('select warehouseId,status,userId from packages').get()).toMatchObject({warehouseId:1,status:'PENDING_INFO',userId:3});
 });
 it('handoff CAS, personally accept, existing qualified assignee only, resolve does not move goods',async()=>{const f=sqlFixture();seedClaimBase(f);seedClaimPackage(f,1);const c=await f.transaction(tx=>createWarehouseExceptionTx(tx,1,{packageId:1,category:'OTHER',reason:'核對',requestId:'case_001'}));
 await expect(f.transaction(tx=>appendWarehouseExceptionTx(tx,1,{id:c.case.id,type:'HANDOFF',responsibleWarehouseId:1,assigneeId:4,reason:'交接',expectedRevision:0,requestId:'handoff1'}))).rejects.toMatchObject({code:'FORBIDDEN'});
 const out=await Promise.allSettled([1,2].map(actor=>f.transaction(tx=>appendWarehouseExceptionTx(tx,actor,{id:c.case.id,type:'HANDOFF',responsibleWarehouseId:1,assigneeId:2,reason:'交接',expectedRevision:0,requestId:`handoff${actor+1}`}))));expect(out.filter(x=>x.status==='fulfilled')).toHaveLength(1);
 await expect(f.transaction(tx=>appendWarehouseExceptionTx(tx,1,{id:c.case.id,type:'ACCEPT',reason:'承接',expectedRevision:1,requestId:'accept_1'}))).rejects.toMatchObject({code:'FORBIDDEN'});
 expect((await f.transaction(tx=>appendWarehouseExceptionTx(tx,2,{id:c.case.id,type:'ACCEPT',reason:'本人承接',expectedRevision:1,requestId:'accept_2'}))).case.status).toBe('IN_PROGRESS');expect((await f.transaction(tx=>appendWarehouseExceptionTx(tx,1,{id:c.case.id,type:'RESOLVE',resolutionCode:'CONFIRMED_ORIGINAL_WAREHOUSE',confirmedWarehouseId:1,reason:'親自核對在原倉',expectedRevision:2,requestId:'resolve1'}))).case.status).toBe('RESOLVED');expect((await queryWarehouseExceptions(f.db,{})).total).toBe(0);expect((await queryWarehouseExceptions(f.db,{status:'RESOLVED'})).total).toBe(1);
 });
 it('no fabricated package/resolve or arbitrary URL; audit failure rollback',async()=>{const f=sqlFixture();seedClaimBase(f);const c=await f.transaction(tx=>createWarehouseExceptionTx(tx,1,{trackingNumber:'000ABC',category:'MISSING',reason:'只有實物標籤',requestId:'case_001'}));await expect(f.transaction(tx=>appendWarehouseExceptionTx(tx,1,{id:c.case.id,type:'RESOLVE',confirmedWarehouseId:1,resolutionCode:'DATA_RECONFIRMED',reason:'猜測',expectedRevision:0,requestId:'resolve1'}))).rejects.toMatchObject({code:'BAD_REQUEST'});await expect(f.transaction(tx=>appendWarehouseExceptionTx(tx,1,{id:c.case.id,type:'COMMENT',reason:'外站',attachments:['https://example.invalid/x'],expectedRevision:0,requestId:'comment1'}))).rejects.toBeDefined();f.sqlite.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON activity_logs BEGIN SELECT RAISE(ABORT,'fixture rollback'); END;");await expect(f.transaction(tx=>appendWarehouseExceptionTx(tx,1,{id:c.case.id,type:'COMMENT',reason:'備註',expectedRevision:0,requestId:'comment2'}))).rejects.toThrow('Failed query');expect(f.sqlite.prepare('select revision from warehouse_exception_cases').get()).toMatchObject({revision:0});expect(f.sqlite.prepare('select count(*) as n from warehouse_exception_events').get()).toMatchObject({n:1});expect(f.sqlite.prepare('select count(*) as n from packages').get()).toMatchObject({n:0});
 });
});
describe('v402 BA read-only permissions',()=>{
 it('direct plus enabled assigned role union, disabled and names do not grant',async()=>{const f=sqlFixture();seedClaimBase(f);f.seed('admin_roles',{id:1,name:'客服',permissions:['users','packages'],isActive:true});f.seed('admin_roles',{id:2,name:'完整管理員',permissions:['super_admin'],isActive:false});f.seed('admin_role_assignments',{userId:4,roleId:1});f.seed('admin_role_assignments',{userId:4,roleId:2});const actor=await persistentActor(f.db,4);expect(actor.permissions).toEqual(['packages','users']);expect(actor.full).toBe(false);expect(matrixCell(['super_admin'],false,permissionMatrixActions[0])).toBe('未授予');expect(matrixCell([],true,permissionMatrixActions[8],true)).toBe('未授予');expect(matrixCell(['wallet'],true,permissionMatrixActions[11],true)).toBe('本輪未開放');expect(f.sqlite.prepare('select count(*) as n from admin_role_assignments').get()).toMatchObject({n:2});});
});
