import { createRequire } from 'node:module';
const {DatabaseSync}=createRequire(import.meta.url)('node:sqlite');
import { drizzle } from 'drizzle-orm/pg-proxy';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { users,adminRoles,adminRoleAssignments,warehouses,packages,packageBoxes,systemSettings,activityLogs,packageClaimSubmissionReceipts,warehouseExceptionCases,warehouseExceptionEvents,linePushLogs } from '../../drizzle/schema';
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
  const values:any[]=[];const text=sql.replace(/\$(\d+)/g,(_,n)=>{let v=params[Number(n)-1];if(v instanceof Date)v=v.toISOString();if(typeof v==='boolean')v=v?1:0;values.push(v??null);return '?';}).replace(/\s+for (?:update|share)\b/gi,'').replace(/\bILIKE\b/gi,'LIKE').replace(/::jsonb\b/g,'').replace(/::text\b/g,'').replace(/\bdefault\b/gi,'null').replace(/\bsubstring\((ca\."details") from ('[^']*')\)/g,'pg_substring($1, $2)');
  const stmt=sqlite.prepare(text);stmt.setReturnArrays(true);return {rows:stmt.all(...values).map((row:any)=>row.map((v:any)=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)?v.replace(/Z$/,''):v))};
 });
 function seed(table:string,row:Record<string,unknown>){const keys=Object.keys(row);sqlite.prepare(`INSERT INTO "${table}" (${keys.map(k=>`"${k}"`).join(',')}) VALUES (${keys.map(()=>'?').join(',')})`).run(...keys.map(k=>{const v=row[k];return v instanceof Date?v.toISOString():typeof v==='object'&&v!==null?JSON.stringify(v):typeof v==='boolean'?(v?1:0):v??null;}) as any[]);}
 let tail=Promise.resolve();
 async function transaction<T>(fn:(tx:any)=>Promise<T>):Promise<T>{let release!:()=>void;const previous=tail;tail=new Promise<void>(r=>release=r);await previous;sqlite.exec('BEGIN');try{const result=await fn(db);sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e;}finally{release();}}
 return {sqlite,db,seed,transaction,statements};
}
export function seedClaimBase(f:ReturnType<typeof sqlFixture>){
 for(const [id,role,permissions] of [[1,'admin',[]],[2,'admin',[]],[3,'user',[]],[4,'user',['packages']],[5,'user',['warehouse_find']],[6,'user',['warehouses']],[7,'user',['roles']],[8,'user',[]],[9,'user',[]]] as const)f.seed('users',{id,openId:`fixture-${id}`,name:id===3?'同名會員':'管理人',memberNo:`RP${id}`,role,permissions,isActive:id!==8});
 f.seed('admin_roles',{id:9,name:'合成停用角色',permissions:['super_admin'],isActive:false});
 f.seed('admin_role_assignments',{userId:9,roleId:9});
 f.seed('warehouses',{id:1,code:'FIXTURE',name:'原倉',isActive:true,revision:1});
 f.seed('system_settings',{settingKey:'rates_config',value:{categories:{general:{name:'一般',weightRate:1,volumeRate:1}},categoryOrder:['general']}});
}
export function seedClaimPackage(f:ReturnType<typeof sqlFixture>,id:number,status='PENDING_INFO',userId=3){f.seed('packages',{id,trackingNumber:`0000TRACK-${id}`,productName:'商品',quantity:1,status,userId,warehouseId:1,claimInfoRevision:0,createdAt:new Date('2026-01-01T00:00:00Z'),updatedAt:new Date('2026-01-01T00:00:00Z')});}

