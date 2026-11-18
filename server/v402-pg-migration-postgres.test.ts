import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {beforeAll,afterAll,describe,it,expect,vi} from 'vitest';
import {Pool,type PoolClient} from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import * as s from '../drizzle/schema';
import {and,eq,sql} from 'drizzle-orm';
const seam=vi.hoisted(()=>({getDb:vi.fn(),withTransaction:vi.fn()}));
vi.mock('./db',()=>seam);
import {hideNotification,restoreNotification,listVisibleNotifications,markAllVisibleRead} from './services/v402Notifications';
import {submitMemberClaimTx} from './services/claimQueue';
import {lockOperationReceipt,saveOperationReceipt} from './services/operationReceipts';
import {anonymizeAccountForDeletion} from './services/shipmentAnonymization';

const OUT='/home/ubuntu/reports/v402/pg-migration';
const R='/home/ubuntu/reports/v402';
const hash=(x:string)=>createHash('sha256').update(x).digest('hex');
const quoted=(x:string)=>'"'+x.replaceAll('"','""')+'"';
const enabled=process.env.V402_POSTGRES_QA==='1';
const ns='v402_pg_migration_'+randomUUID().replaceAll('-','').slice(0,16);
const sources=JSON.parse(readFileSync(OUT+'/sources.json','utf8'));
const baseline=JSON.parse(readFileSync(OUT+'/v401-generated-schema.json','utf8'));
const head=JSON.parse(readFileSync(OUT+'/head-schema.json','utf8'));
const oldDDL=readFileSync(OUT+'/v401-baseline.sql','utf8');
const directDDL=readFileSync(OUT+'/empty-to-head.sql','utf8');
const migration=readFileSync('/home/ubuntu/piggy-code-review/drizzle/0027_v402_integrated_additive.sql','utf8');
const result:any={success:false,testCount:0,passed:0,failed:0,scenarios:[],target:{host:'127.0.0.1',port:5432,database:'v394_qa',schema:ns},sourceEvidence:sources,sourceHashes:{...sources.hashes,test:hash(readFileSync('/home/ubuntu/piggy-code-review/server/v402-pg-migration-postgres.test.ts','utf8')),runner:hash(readFileSync(R+'/run_isolated_postgres.py','utf8')),preload:hash(readFileSync(R+'/isolated-postgres.preload.cjs','utf8'))},schemaMapping:{onlyReplacement:'"public". -> "'+ns+'".',searchPath:ns+',pg_catalog',sqlBodyOtherwiseUnchanged:true},safety:{productionDatabaseAccess:false,formalMigrationExecuted:false,manual0025Or0026Executed:false,ota:false,push:false,externalNetworkBlocked:true,publicSQLExecuted:0,dropOrTruncateExecuted:0},limits:['Local real PostgreSQL, not production ledger validation or formal migration.','Direct-head DDL is generated from source using Drizzle API; manual 0025/0026 ledger reconciliation remains a parent release gate.','Committed schema is retained, never dropped; exact fixture rows are deleted.']};
let pool:Pool,c:PoolClient,db:any,created=false,globalLock=false,ownerLock=false,directCatalog:any;
const f:any={};
const fixtures:Record<string,number[]>={};
const statements:string[]=[];
const mapSQL=(text:string)=>text.replaceAll('"public".',quoted(ns)+'.');
function safeQuery(client:PoolClient){
 const original=client.query.bind(client) as any;
 (client as any).query=(input:any,...args:any[])=>{
  const text=typeof input==='string'?input:input?.text;
  if(typeof text==='string'){
   if(/\b(DROP|TRUNCATE)\s+(TABLE|SCHEMA|DATABASE|TYPE)\b/i.test(text)||/\bpublic\s*\.|"public"\s*\./i.test(text))throw Error('V402_QA_FORBIDDEN_SQL_TARGET');
   statements.push(text);
  }
  return original(input,...args);
 };
}
async function scenario(name:string,fn:()=>Promise<void>){result.testCount++;try{if(result.testCount>2&&!created)throw Error('BLOCKED_BY_BASELINE_DDL_NOT_COMMITTED');await fn();result.passed++;result.scenarios.push({name,passed:true});}catch(e:any){result.failed++;result.scenarios.push({name,passed:false,error:e.message,code:e.code});throw e;}}
async function connect(){const x=await pool.connect();safeQuery(x);await x.query(`SET search_path TO ${quoted(ns)},pg_catalog`);return x;}
async function ddl(client:PoolClient,text:string){const raw=mapSQL(text).split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean);const isFK=(x:string)=>/^ALTER TABLE .* ADD CONSTRAINT .* FOREIGN KEY /s.test(x);const ordered=text===migration?raw:[...raw.filter(x=>!isFK(x)),...raw.filter(isFK)];if(text!==migration)result.generatedBaselineExecutionOrder={sourceStatementsUnchanged:true,onlyForeignKeysDeferredUntilSourceUniqueIndexesExist:true,reason:'Drizzle API empty-source generation emits composite FKs before referenced unique indexes; original-order PG SQLSTATE 42830',migration0027OrderUnchanged:true};for(const stmt of ordered)await client.query(stmt);}
async function insert(table:string,data:Record<string,unknown>,client=c){
 const keys=Object.keys(data);const row=(await client.query(`INSERT INTO ${quoted(table)} (${keys.map(quoted).join(',')}) VALUES (${keys.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING *`,Object.values(data))).rows[0];
 if(row.id!==undefined)(fixtures[table]??=[]).push(row.id);return row;
}
async function rejected(client:PoolClient,query:string,values:any[],code:string){
 await client.query('SAVEPOINT invalid_write');let caught:any;
 try{await client.query(query,values);}catch(e){caught=e;}
 await client.query('ROLLBACK TO SAVEPOINT invalid_write');await client.query('RELEASE SAVEPOINT invalid_write');expect(caught?.code).toBe(code);
}
const normalize=(x:any)=>JSON.parse(JSON.stringify(x).replaceAll(ns,'<QA_SCHEMA>'));
const semanticCatalog=(x:any)=>({...x,columns:x.columns.map(({ordinal,...r}:any)=>r).sort((a:any,b:any)=>(a.table_name+'.'+a.column_name).localeCompare(b.table_name+'.'+b.column_name))});
async function catalog(client:PoolClient){
 const columns=(await client.query(`SELECT t.relname AS table_name,a.attname AS column_name,a.attnum AS ordinal,a.attnotnull AS not_null,format_type(a.atttypid,a.atttypmod) AS type,pg_get_expr(d.adbin,d.adrelid) AS default_sql FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum>0 AND NOT a.attisdropped LEFT JOIN pg_attrdef d ON d.adrelid=t.oid AND d.adnum=a.attnum WHERE n.nspname=$1 AND t.relkind='r' ORDER BY t.relname,a.attnum`,[ns])).rows;
 const constraints=(await client.query(`SELECT t.relname AS table_name,k.conname,k.contype,pg_get_constraintdef(k.oid,true) AS definition,k.convalidated,k.confdeltype,k.confupdtype,fn.nspname AS foreign_schema FROM pg_constraint k JOIN pg_class t ON t.oid=k.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace LEFT JOIN pg_class ft ON ft.oid=k.confrelid LEFT JOIN pg_namespace fn ON fn.oid=ft.relnamespace WHERE n.nspname=$1 ORDER BY t.relname,k.conname`,[ns])).rows;
 const indexes=(await client.query(`SELECT t.relname AS table_name,i.relname AS index_name,x.indisunique,x.indisvalid,x.indisready,pg_get_indexdef(x.indexrelid) AS definition,pg_get_expr(x.indpred,x.indrelid) AS predicate FROM pg_index x JOIN pg_class t ON t.oid=x.indrelid JOIN pg_namespace n ON n.oid=t.relnamespace JOIN pg_class i ON i.oid=x.indexrelid WHERE n.nspname=$1 ORDER BY t.relname,i.relname`,[ns])).rows;
 const enums=(await client.query(`SELECT t.typname,array_agg(e.enumlabel ORDER BY e.enumsortorder) AS labels FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace JOIN pg_enum e ON e.enumtypid=t.oid WHERE n.nspname=$1 GROUP BY t.typname ORDER BY t.typname`,[ns])).rows;
 return normalize({columns,constraints,indexes,enums});
}
async function oldRows(){const rows:any={};for(const [table,ids] of Object.entries(fixtures)){const cols=Object.keys(baseline.tables['public.'+table].columns).map(quoted).join(',');rows[table]=(await c.query(`SELECT ${cols} FROM ${quoted(table)} WHERE id=ANY($1::int[]) ORDER BY id`,[ids])).rows;}return rows;}
async function rollbackTest(fn:()=>Promise<void>){await c.query('BEGIN');try{await fn();}finally{await c.query('ROLLBACK');}}
async function seedBaseline(){
 f.user=(await insert('users',{openId:'v402-pg-owner-'+ns,email:'qa-owner@example.invalid',name:'Synthetic QA member',phone:'QA_NOT_PHONE'})).id;
 f.other=(await insert('users',{openId:'v402-pg-other-'+ns,name:'Synthetic QA other'})).id;
 f.warehouse=(await insert('warehouses',{code:'V402_'+ns.slice(-12),name:'Synthetic QA warehouse',recipient:'Synthetic QA',phone:'QA_NOT_PHONE',address:'Not a real address'})).id;
 f.product=(await insert('mall_products',{name:'Synthetic QA product',description:'Synthetic fixture',warehouseId:f.warehouse})).id;
 f.sku=(await insert('mall_skus',{productId:f.product,skuCode:'V402_'+ns.slice(-12),combinationKey:'QA_RED',color:'red',warehousePrice:'1.00',directPrice:'1.00',saleMode:'IN_STOCK'})).id;
 f.package=(await insert('packages',{trackingNumber:'0000'+ns,productName:'Synthetic legacy product',quantity:2,note:'Legacy bytes remain unchanged',productImages:JSON.stringify(['https://example.invalid/fixture.png']),userId:f.user,warehouseId:f.warehouse,status:'PENDING_INFO',createdAt:'2026-01-01T00:00:00.123Z',updatedAt:'2026-01-01T00:00:00.123Z'})).id;
 f.notification=(await insert('notifications',{userId:f.user,title:'Legacy unread',message:'Synthetic historical message',type:'system',isRead:false})).id;
 f.readNotification=(await insert('notifications',{userId:f.user,title:'Legacy read',message:'Preserve read state',type:'system',isRead:true})).id;
 f.otherNotification=(await insert('notifications',{userId:f.other,title:'Other account',message:'Other private fixture',type:'system',isRead:false})).id;
 f.transfer=(await insert('bank_transfers',{userId:f.user,amount:'1.00',note:'Synthetic fixture only; no actual payment'})).id;
 f.shipment=(await insert('shipments',{userId:f.user,recipientName:'Synthetic QA',phone:'QA_NOT_PHONE',shippingAddress:'Not a real address',idNumber:'QA_NOT_ID',warehouseId:f.warehouse})).id;
 f.audit=(await insert('activity_logs',{action:'SYNTHETIC_V401',targetId:String(f.package),userId:f.user,userEmail:'qa-owner@example.invalid',details:'Legacy audit preserved'})).id;
 f.line=(await insert('line_push_logs',{event:'synthetic_fixture_no_push',userId:f.user,status:'failed',message:'No provider invoked'})).id;
}

describe.skipIf(!enabled)('V402 isolated real PostgreSQL source-baseline migration',()=>{
 beforeAll(async()=>{
  const value=process.env.V394_TEST_DATABASE_URL;if(!value)throw Error('DEDICATED_LOCAL_QA_REQUIRED');
  const u=new URL(value);if(!['postgres:','postgresql:'].includes(u.protocol)||u.hostname!=='127.0.0.1'||u.port!=='5432'||u.pathname!=='/v394_qa'||u.search||u.hash)throw Error('UNAUTHORIZED_QA_TARGET');
  expect(hash(migration)).toBe(sources.hashes.migration0027);expect(hash(oldDDL)).toBe(sources.hashes.baselineDDL);expect(hash(directDDL)).toBe(sources.hashes.emptyToHeadDDL);expect(hash(readFileSync('/home/ubuntu/piggy-code-review/drizzle/schema.ts','utf8'))).toBe(sources.hashes.currentSchema);
  pool=new Pool({connectionString:value,ssl:false,max:5,connectionTimeoutMillis:5000,options:'-c statement_timeout=20000 -c lock_timeout=10000'});c=await connect();
  await c.query("SELECT pg_advisory_lock(hashtext('v394:test-global'))");globalLock=true;
  await c.query("SELECT pg_advisory_lock(hashtext('v402:pg-migration-owner'))");ownerLock=true;
  result.target.actual=(await c.query('SELECT current_database() AS database,host(inet_server_addr()) AS host,inet_server_port() AS port,current_user AS role,current_setting(\'server_version\') AS version')).rows[0];
  expect(result.target.actual).toMatchObject({database:'v394_qa',host:'127.0.0.1',port:5432});
  result.locks={global:'v394:test-global',owner:'v402:pg-migration-owner',acquired:true};
 },90000);

 it('01 empty source baseline → head: real DDL/catalog and total transaction rollback',()=>scenario('01 empty-to-head DDL rollback',async()=>{
  await c.query('BEGIN');try{await c.query(`CREATE SCHEMA ${quoted(ns)}`);await ddl(c,directDDL);directCatalog=await catalog(c);expect(new Set(directCatalog.columns.map((r:any)=>r.table_name)).size).toBe(65);result.emptyToHead={tables:65,enums:directCatalog.enums.length,catalogHash:hash(JSON.stringify(directCatalog)),sqlHash:sources.hashes.emptyToHeadDDL};}finally{await c.query('ROLLBACK');}
  expect((await c.query('SELECT count(*)::int AS n FROM pg_namespace WHERE nspname=$1',[ns])).rows[0].n).toBe(0);result.emptyToHead.schemaAndDDLRolledBack=true;
 }),90000);

 it('02 V401 actual source schema + legacy data → exact 0027; old columns/data preserved and head catalog equal',()=>scenario('02 legacy upgrade and complete catalog parity',async()=>{
  await c.query('BEGIN');try{await c.query(`CREATE SCHEMA ${quoted(ns)}`);await ddl(c,oldDDL);await seedBaseline();const oldCatalog=await catalog(c),beforeRows=await oldRows();await ddl(c,migration);const afterCatalog=await catalog(c);
   expect(semanticCatalog(afterCatalog)).toEqual(semanticCatalog(directCatalog));expect(await oldRows()).toEqual(beforeRows);result.catalogComparison={columnNameBased:true,onlyCrossPathPhysicalOrdinalExcluded:true,oldColumnOrdinalsStillExactlyCompared:true};
   const afterMap=new Map(afterCatalog.columns.map((r:any)=>[r.table_name+'.'+r.column_name,r]));for(const col of oldCatalog.columns)expect(afterMap.get(col.table_name+'.'+col.column_name)).toEqual(col);
   for(const [key,table] of Object.entries(head.tables) as any){const realColumns=afterCatalog.columns.filter((r:any)=>r.table_name===table.name);expect(realColumns.map((r:any)=>r.column_name).sort()).toEqual(Object.keys(table.columns).sort());for(const [column,def] of Object.entries(table.columns) as any)expect(realColumns.find((r:any)=>r.column_name===column)?.not_null).toBe(def.notNull);for(const name of Object.keys(table.indexes))expect(afterCatalog.indexes.some((r:any)=>r.index_name===name&&r.indisvalid&&r.indisready)).toBe(true);for(const kind of ['foreignKeys','checkConstraints','uniqueConstraints','compositePrimaryKeys'])for(const name of Object.keys(table[kind]))expect(afterCatalog.constraints.some((r:any)=>r.conname===Buffer.from(name).subarray(0,63).toString()&&r.convalidated)).toBe(true);}
   expect(afterCatalog.constraints.filter((r:any)=>r.contype==='f').every((r:any)=>r.foreign_schema==='<QA_SCHEMA>')).toBe(true);
   const n=(await c.query('SELECT "memberHiddenAt","memberHideOperationId","memberUndoUntil","memberVisibilityRevision" FROM notifications WHERE id=$1',[f.notification])).rows[0];expect(n).toEqual({memberHiddenAt:null,memberHideOperationId:null,memberUndoUntil:null,memberVisibilityRevision:0});
   const p=(await c.query('SELECT "claimInfoRevision","claimRequestedAt","claimInfoSubmittedAt","claimInfoReviewedAt","claimReviewedBy","claimPublicRejectReason" FROM packages WHERE id=$1',[f.package])).rows[0];expect(p).toEqual({claimInfoRevision:0,claimRequestedAt:null,claimInfoSubmittedAt:null,claimInfoReviewedAt:null,claimReviewedBy:null,claimPublicRejectReason:null});
   await c.query('COMMIT');created=true;db=drizzle(c,{schema:s});seam.getDb.mockResolvedValue(db);result.upgrade={oldTables:58,headTables:65,addedTables:sources.addedTables,allOldColumnsUnchanged:true,allLegacyFixtureDataUnchanged:true,legacyFixtureTables:Object.keys(fixtures),legacyFixtureRows:Object.values(fixtures).reduce((n,a)=>n+a.length,0),catalogParity:true,columns:afterCatalog.columns.length,constraints:afterCatalog.constraints.length,indexes:afterCatalog.indexes.length,allForeignReferencesOwnSchema:true,newDefaultsAndNullsVerified:true,ddlCommittedOnlyOwnSchema:true};writeFileSync(OUT+'/catalog-head.json',JSON.stringify(afterCatalog,null,2)+'\n');
  }catch(e){await c.query('ROLLBACK');throw e;}
 }),90000);

 it('03 true notification SQL: hide/undo consistency, owner isolation, one-statement snapshot excludes concurrent new rows',()=>scenario('03 notification visibility and concurrent mark-all',async()=>{
  expect(created).toBe(true);const op=randomUUID();await hideNotification(f.user,f.readNotification,op);expect((await listVisibleNotifications(f.user,{limit:20})).total).toBe(1);expect((await c.query('SELECT "isRead" FROM notifications WHERE id=$1',[f.readNotification])).rows[0].isRead).toBe(true);await expect(hideNotification(f.other,f.readNotification,op)).rejects.toMatchObject({code:'NOT_FOUND'});await restoreNotification(f.user,f.readNotification,op);expect((await c.query('SELECT "isRead" FROM notifications WHERE id=$1',[f.readNotification])).rows[0].isRead).toBe(true);
  await rollbackTest(async()=>{await rejected(c,'UPDATE notifications SET "memberHiddenAt"=now() WHERE id=$1',[f.notification],'23514');await rejected(c,'UPDATE notifications SET "memberVisibilityRevision"=-1 WHERE id=$1',[f.notification],'23514');});
  // Block UPDATE after its statement snapshot starts, then commit a later row.
  const blocker=await connect(),worker=await connect(),observer=await connect();try{
   await blocker.query('BEGIN');await blocker.query('SELECT id FROM notifications WHERE id=$1 FOR UPDATE',[f.notification]);
   const workerPid=(await worker.query('SELECT pg_backend_pid() pid')).rows[0].pid;seam.getDb.mockResolvedValue(drizzle(worker,{schema:s}));const pending=markAllVisibleRead(f.user);
   let waiting=false;for(let i=0;i<100;i++){const r=(await observer.query('SELECT wait_event_type FROM pg_stat_activity WHERE pid=$1',[workerPid])).rows[0];if(r?.wait_event_type==='Lock'){waiting=true;break;}await new Promise(r=>setTimeout(r,20));}expect(waiting).toBe(true);
   f.laterNotification=(await insert('notifications',{userId:f.user,title:'After operation started',message:'Must remain unread',type:'system',isRead:false},observer)).id;
   await blocker.query('COMMIT');expect((await pending).updatedCount).toBe(1);expect((await c.query('SELECT "isRead" FROM notifications WHERE id=$1',[f.laterNotification])).rows[0].isRead).toBe(false);expect((await c.query('SELECT "isRead" FROM notifications WHERE id=$1',[f.otherNotification])).rows[0].isRead).toBe(false);
  }finally{await blocker.query('ROLLBACK');blocker.release();worker.release();observer.release();seam.getDb.mockResolvedValue(db);}
  const op2=randomUUID();await hideNotification(f.user,f.laterNotification,op2);await c.query('UPDATE notifications SET "memberUndoUntil"=clock_timestamp()-interval \'1 second\' WHERE id=$1',[f.laterNotification]);await expect(restoreNotification(f.user,f.laterNotification,op2)).rejects.toMatchObject({code:'CONFLICT'});result.notification={actualServiceSQL:true,originalReadStatePreserved:true,ownerIsolation:true,nullBundleCheckEnforced:true,concurrentStatementSnapshot:true,lateNotificationUnread:true,expiredUndoRejected:true};
 }),45000);

 it('04 SQL NULL cannot bypass exception closure/proof rejection; actual checks/FKs/partial uniques',()=>scenario('04 null-sensitive checks and foreign/unique constraints',async()=>{
  await rollbackTest(async()=>{
   const caseSQL='INSERT INTO warehouse_exception_cases ("packageId","normalizedTracking","openedBy",category,reason,status,"resolvedAt",conclusion,"clientRequestId","requestHash") VALUES ($1,$2,$3,\'OTHER\',\'Synthetic reason\',$4,$5,$6,$7,$8)';
   const h='a'.repeat(64);for(const [status,at,conclusion] of [['RESOLVED',null,null],['RESOLVED',new Date(),null],['RESOLVED',new Date(),'  '],['OPEN',new Date(),'bad']])await rejected(c,caseSQL,[f.package,ns,f.user,status,at,conclusion,'invalid_'+randomUUID(),h],'23514');
   const cs=(await c.query(caseSQL+' RETURNING id',[f.package,ns,f.user,'OPEN',null,null,'valid_case_'+ns,h])).rows[0].id;
   await rejected(c,caseSQL,[f.package,ns,f.user,'OPEN',null,null,'duplicate_'+ns,h],'23505');
   await c.query('UPDATE warehouse_exception_cases SET status=\'RESOLVED\',"resolvedAt"=now(),conclusion=\'Synthetic valid closure\' WHERE id=$1',[cs]);await c.query(caseSQL,[f.package,ns,f.user,'OPEN',null,null,'new_open_'+ns,h]);
   await rejected(c,'INSERT INTO warehouse_exception_events ("caseId","actorUserId","eventType","caseRevision",reason,"clientRequestId","requestHash") VALUES (-1,$1,\'COMMENT\',0,\'synthetic\',$2,$3)',[f.user,'bad_fk_'+ns,h],'23503');
   const proofSQL='INSERT INTO payment_proof_events ("bankTransferId","eventType","reasonCode","customerReason","operationKey","requestHash") VALUES ($1,\'REJECTED\',$2,$3,$4,$5)';
   for(const [reason,text] of [[null,null],['OTHER',null],[null,'text'],['OTHER','  '],['INTERNAL_ONLY','text']])await rejected(c,proofSQL,[f.transfer,reason,text,'invalid_'+randomUUID(),h],'23514');
   await c.query(proofSQL,[f.transfer,'OTHER','Synthetic public reason','valid_proof_'+ns,h]);await rejected(c,proofSQL,[f.transfer,'OTHER','Synthetic public reason','valid_proof_'+ns,h],'23505');
   await rejected(c,'INSERT INTO payment_proof_events ("bankTransferId","eventType","operationKey","requestHash") VALUES ($1,\'SUBMITTED\',$2,$3)',[f.transfer,'null_submitted_'+ns,h],'23514');
   await rejected(c,'INSERT INTO payment_proof_events ("bankTransferId","shipmentId","eventType","operationKey","requestHash") VALUES ($1,$2,\'APPROVED\',$3,$4)',[f.transfer,f.shipment,'two_targets_'+ns,h],'23514');
   await rejected(c,'UPDATE mall_skus SET "swatchHex"=\'#abcdef\' WHERE id=$1',[f.sku],'23514');await c.query('UPDATE mall_skus SET "swatchHex"=\'#FF0000\',"appearanceSummary"=\'Synthetic red\' WHERE id=$1',[f.sku]);await rejected(c,'UPDATE mall_skus SET "appearanceSummary"=\'  \' WHERE id=$1',[f.sku],'23514');
   await rejected(c,'UPDATE line_push_logs SET "packageId"=-1 WHERE id=$1',[f.line],'23503');await c.query('UPDATE line_push_logs SET "packageId"=$1,"claimActivityId"=$2 WHERE id=$3',[f.package,f.audit,f.line]);
  });result.nullChecks={resolvedWithoutTimestampRejected:true,resolvedNullOrBlankConclusionRejected:true,rejectedNullReasonOrCustomerReasonRejected:true,submittedNullProofRejected:true,allExpectedSQLSTATE:'23514',foreignKeySQLSTATE:'23503',partialUniqueSQLSTATE:'23505',skuAndLineMetadataValidated:true};
 }),45000);

 it('05 receipts enforce positive integer resource IDs and nonnegative revisions; replay uniqueness is real PG',()=>scenario('05 receipt values and unique replay',async()=>{
  await rollbackTest(async()=>{
   const opSQL='INSERT INTO operation_receipts (actor_id,operation_kind,operation_key,request_hash,resource_ids) VALUES ($1,\'package_create\',$2,$3,$4::jsonb)';
   for(const ids of [[],[0],[-1],[1.5],[2147483648],['1'],[null],{}])await rejected(c,opSQL,[f.user,'invalid_'+randomUUID(),'a'.repeat(64),JSON.stringify(ids)],'23514');
   await c.query(opSQL,[f.user,'valid_operation_'+ns,'a'.repeat(64),JSON.stringify([f.package])]);await rejected(c,opSQL,[f.user,'valid_operation_'+ns,'b'.repeat(64),JSON.stringify([f.package])],'23505');
   const claimSQL='INSERT INTO package_claim_submission_receipts ("packageId","userId","requestId","payloadHash","resultRevision") VALUES ($1,$2,$3,$4,$5)';
   await rejected(c,claimSQL,[f.package,f.user,'invalid_revision_'+ns,'a'.repeat(64),-1],'23514');await c.query(claimSQL,[f.package,f.user,'valid_claim_'+ns,'a'.repeat(64),0]);await rejected(c,claimSQL,[f.package,f.user,'valid_claim_'+ns,'b'.repeat(64),1],'23505');await rejected(c,claimSQL,[-1,f.user,'missing_package_'+ns,'a'.repeat(64),1],'23503');
  });result.receipts={operationResourceIdsPositiveInt32:true,claimRevisionZeroIsValid:true,negativeRevisionRejected:true,uniqueOperationReplay:true,uniqueClaimReplay:true,claimFKEnforced:true};
 }),45000);

 it('06 two real connections CAS same package: one commit, one conflict; true service receipt replay and changed-payload conflict',()=>scenario('06 two-connection claim CAS and replay',async()=>{
  const a=await connect(),b=await connect();const payload={productName:'Synthetic submitted product',quantity:2,productUrl:'https://example.invalid/item'};const op={requestId:'claim_cas_'+ns,hash:'a'.repeat(64),expectedRevision:0};
  try{const outcomes=await Promise.allSettled([a,b].map((client,i)=>drizzle(client,{schema:s}).transaction(tx=>submitMemberClaimTx(tx,f.package,f.user,payload,{...op,requestId:op.requestId+i}))));expect(outcomes.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect(outcomes.filter(x=>x.status==='rejected').map((x:any)=>x.reason.code)).toEqual(['CONFLICT']);const receipt=(await c.query('SELECT * FROM package_claim_submission_receipts WHERE "packageId"=$1',[f.package])).rows;expect(receipt).toHaveLength(1);expect(receipt[0].resultRevision).toBe(1);
   const replayOp={...op,requestId:receipt[0].requestId};expect((await db.transaction((tx:any)=>submitMemberClaimTx(tx,f.package,f.user,payload,replayOp))).replayed).toBe(true);await expect(db.transaction((tx:any)=>submitMemberClaimTx(tx,f.package,f.user,payload,{...replayOp,hash:'b'.repeat(64)}))).rejects.toMatchObject({code:'CONFLICT'});
   result.twoConnectionCAS={distinctBackendPids:[(await a.query('SELECT pg_backend_pid() pid')).rows[0].pid,(await b.query('SELECT pg_backend_pid() pid')).rows[0].pid],winners:1,conflicts:1,revision:1,receiptCount:1,actualClaimService:true,replayConfirmed:true,changedPayloadConflict:true};
  }finally{a.release();b.release();}
 }),45000);

 it('07 same-key advisory conflict plus business/receipt/audit rollback after real constraint failure',()=>scenario('07 same-key concurrency and atomic rollback',async()=>{
  const a=await connect(),b=await connect();const key='same_key_'+ns;let entered!:()=>void;const gate=new Promise<void>(r=>entered=r);let release!:()=>void;const barrier=new Promise<void>(r=>release=r);
  try{
   const first=drizzle(a,{schema:s}).transaction(async tx=>{expect(await lockOperationReceipt(tx,f.user,'package_update',key,'a'.repeat(64))).toBeNull();await saveOperationReceipt(tx,f.user,'package_update',key,'a'.repeat(64),[f.package]);entered();await barrier;});await gate;
   const second=drizzle(b,{schema:s}).transaction(tx=>lockOperationReceipt(tx,f.user,'package_update',key,'b'.repeat(64)));const settled=second.then(()=>({ok:true}),e=>({ok:false,code:e.code}));await new Promise(r=>setTimeout(r,100));release();await first;expect(await settled).toEqual({ok:false,code:'CONFLICT'});
   expect((await db.transaction((tx:any)=>lockOperationReceipt(tx,f.user,'package_update',key,'a'.repeat(64))))).toEqual([f.package]);
   const before=(await c.query('SELECT "productName","claimInfoRevision" FROM packages WHERE id=$1',[f.package])).rows[0];
   await expect(db.transaction(async(tx:any)=>{await tx.update(s.packages).set({productName:'MUST ROLLBACK',claimInfoRevision:2}).where(eq(s.packages.id,f.package));await saveOperationReceipt(tx,f.user,'package_update','rollback_operation_'+ns,'a'.repeat(64),[f.package]);await tx.insert(s.activityLogs).values({action:'V402_MUST_ROLLBACK',targetId:String(f.package),userId:f.user,userEmail:''});await tx.insert(s.packageClaimSubmissionReceipts).values({packageId:f.package,userId:f.user,requestId:'rollback_claim_'+ns,payloadHash:'bad',resultRevision:2});})).rejects.toThrow();
   expect((await c.query('SELECT "productName","claimInfoRevision" FROM packages WHERE id=$1',[f.package])).rows[0]).toEqual(before);expect((await c.query('SELECT count(*)::int n FROM operation_receipts WHERE operation_key=$1',['rollback_operation_'+ns])).rows[0].n).toBe(0);expect((await c.query('SELECT count(*)::int n FROM activity_logs WHERE action=\'V402_MUST_ROLLBACK\' AND "userId"=$1',[f.user])).rows[0].n).toBe(0);
   const rb=(await insert('packages',{trackingNumber:'rollback_'+ns,productName:'Synthetic rollback claim',userId:f.user,warehouseId:f.warehouse,status:'PENDING_INFO'})).id;
   await expect(db.transaction(async(tx:any)=>{await submitMemberClaimTx(tx,rb,f.user,{productName:'Should roll back',quantity:1,productUrl:'https://example.invalid/item'},{requestId:'claim_rollback_'+ns,hash:'a'.repeat(64),expectedRevision:0});await saveOperationReceipt(tx,f.user,'package_update','invalid_rollback_'+ns,'a'.repeat(64),[0]);})).rejects.toThrow();expect((await c.query('SELECT status,"claimInfoRevision" FROM packages WHERE id=$1',[rb])).rows[0]).toEqual({status:'PENDING_INFO',claimInfoRevision:0});expect((await c.query('SELECT count(*)::int n FROM package_claim_submission_receipts WHERE "packageId"=$1',[rb])).rows[0].n).toBe(0);expect((await c.query('SELECT count(*)::int n FROM activity_logs WHERE "targetId"=$1 AND action=\'CLAIM_INFO_SUBMITTED\'',[String(rb)])).rows[0].n).toBe(0);
   result.atomicity={sameKeyActualAdvisoryService:true,sameKeyChangedHashConflicts:true,sameHashReplays:true,businessOperationReceiptAndAuditRollback:true,actualClaimBusinessAuditAndClaimReceiptRollback:true};
  }finally{release?.();a.release();b.release();}
 }),45000);

 it('08 true account tombstone transaction retains historical identity/receipts while wishlist/onboarding cleaned',()=>scenario('08 tombstone history retention and privacy cleanup',async()=>{
  await db.insert(s.mallWishlistItems).values({userId:f.user,productId:f.product,preferredSkuId:f.sku,savedProductName:'Synthetic favorite'});await db.insert(s.memberOnboardingProgress).values({userId:f.user});
  await rollbackTest(async()=>{
   await rejected(c,'INSERT INTO mall_wishlist_items ("userId","productId","savedProductName") VALUES ($1,$2,\'Synthetic duplicate\')',[f.user,f.product],'23505');await rejected(c,'UPDATE member_onboarding_progress SET status=\'completed\',"doneMask"=15 WHERE "userId"=$1',[f.user],'23514');await c.query('UPDATE member_onboarding_progress SET status=\'completed\',"doneMask"=11,"deferredMask"=4 WHERE "userId"=$1',[f.user]);
  });
  const counts=async()=>({operation:(await c.query('SELECT count(*)::int n FROM operation_receipts WHERE actor_id=$1',[f.user])).rows[0].n,claim:(await c.query('SELECT count(*)::int n FROM package_claim_submission_receipts WHERE "userId"=$1',[f.user])).rows[0].n});const before=await counts();await anonymizeAccountForDeletion(db,f.user);
  const user=(await c.query('SELECT id,"openId","isActive","loginMethod",email,phone FROM users WHERE id=$1',[f.user])).rows[0];expect(user).toMatchObject({id:f.user,isActive:false,loginMethod:'deleted',email:null,phone:null});expect(user.openId.startsWith('deleted:')).toBe(true);expect(await counts()).toEqual(before);expect((await c.query('SELECT "userId" FROM packages WHERE id=$1',[f.package])).rows[0].userId).toBe(f.user);expect((await c.query('SELECT "userId" FROM shipments WHERE id=$1',[f.shipment])).rows[0].userId).toBe(f.user);
  for(const table of ['mall_wishlist_items','member_onboarding_progress'])expect((await c.query(`SELECT count(*)::int n FROM ${quoted(table)} WHERE "userId"=$1`,[f.user])).rows[0].n).toBe(0);
  const first=(await c.query('SELECT count(*)::int n FROM activity_logs WHERE action=\'ACCOUNT_ANONYMIZED\' AND "userId"=$1',[f.user])).rows[0].n;await anonymizeAccountForDeletion(db,f.user);expect((await c.query('SELECT count(*)::int n FROM activity_logs WHERE action=\'ACCOUNT_ANONYMIZED\' AND "userId"=$1',[f.user])).rows[0].n).toBe(first);
  result.tombstone={actualAnonymizationService:true,sameUserIdRetained:true,operationAndClaimReceiptsRetained:before,packageAndShipmentOwnerRetained:true,wishlistCleaned:true,onboardingCleaned:true,idempotentNoSecondAudit:true,onboardingChecksAndDeferredPrealertVerified:true};
 }),45000);

 afterAll(async()=>{
  try{
   if(c){await c.query('ROLLBACK');if(created){await c.query('BEGIN');try{
    const deletions:any[]=[];const del=async(table:string,where:string,values:any[])=>{const x=await c.query(`DELETE FROM ${quoted(table)} WHERE ${where}`,values);deletions.push({table,where,fixtureIds:values,deleted:x.rowCount});};
    const users=[f.user,f.other],packages=fixtures.packages??[];
    await del('line_push_logs','"userId"=ANY($1::int[])',[users]);await del('notifications','"userId"=ANY($1::int[])',[users]);await del('mall_wishlist_items','"userId"=ANY($1::int[])',[users]);await del('member_onboarding_progress','"userId"=ANY($1::int[])',[users]);await del('operation_receipts','actor_id=ANY($1::int[])',[users]);await del('package_claim_submission_receipts','"packageId"=ANY($1::int[])',[packages]);await del('activity_logs','"userId"=ANY($1::int[])',[users]);
    for(const table of ['bank_transfers','packages','shipments','mall_skus','mall_products','warehouses','users'])await del(table,'id=ANY($1::int[])',[fixtures[table]??[]]);
    const tables=Object.values(head.tables).map((t:any)=>t.name);const remaining:any={};for(const table of tables){const n=(await c.query(`SELECT count(*)::int n FROM ${quoted(table)}`)).rows[0].n;if(n)remaining[table]=n;}
    expect(remaining).toEqual({});await c.query('COMMIT');result.cleanup={success:true,fixtureIdScopedDeletes:true,deletions,remainingFixtureRows:remaining,retainedSchema:ns,retainedTables:tables.length,drop:false,truncate:false,publicModified:false};
   }catch(e:any){await c.query('ROLLBACK');result.cleanup={success:false,error:e.message,schemaRetained:ns};throw e;}}else result.cleanup={success:true,noCommittedSchema:true};
   }
  }catch(e:any){result.cleanupError=e.message;result.failed++;}
  finally{
   if(c){if(ownerLock)await c.query("SELECT pg_advisory_unlock(hashtext('v402:pg-migration-owner'))");if(globalLock)await c.query("SELECT pg_advisory_unlock(hashtext('v394:test-global'))");c.release();}if(pool)await pool.end();
   result.locksReleased=true;result.success=result.testCount===8&&result.passed===8&&result.failed===0&&result.cleanup?.success===true;result.sqlEvidence={totalClientStatements:statements.length,publicQualifiedStatements:statements.filter(x=>/\bpublic\s*\.|"public"\s*\./i.test(x)).length,forbiddenDropTruncateStatements:statements.filter(x=>/\b(DROP|TRUNCATE)\s+(TABLE|SCHEMA|DATABASE|TYPE)\b/i.test(x)).length,statementLogHash:hash(statements.join('\n;\n'))};writeFileSync(OUT+'/executed-statements.sql',statements.join('\n;\n')+'\n');writeFileSync(R+'/pg-migration-result.json',JSON.stringify(result,null,2)+'\n');console.log('V402_POSTGRES_MIGRATION_RESULT '+JSON.stringify({passed:result.passed,total:result.testCount,success:result.success,target:result.target,cleanup:result.cleanup?.success}));
  }
 },90000);
});
