import {randomUUID} from 'node:crypto';
import {sql} from 'drizzle-orm';
import type {NodePgDatabase} from 'drizzle-orm/node-postgres';
import {privacyUnavailable,type PrivateObjectAdapter} from './privateVerificationObjects';
export interface WarehousePhotoIntent {id:string;operationKey:string;ref:string;objectKey:string;sha256:string;shipmentId:number;packageId:number;warehouseId:number;ownerId:number;actorId:number;}
export interface WarehousePhotoCleanup {reserve(intent:WarehousePhotoIntent):Promise<void>;observe(id:string,outcome:'PUT_CONFIRMED'|'PUT_UNKNOWN'|'METADATA_UNKNOWN'):Promise<void>;run(limit:number):Promise<{deleted:number;failed:number}>;receipt?(actorId:number,shipmentId:number,operationKey:string):Promise<unknown>;}
export function createPostgresWarehousePhotoCleanup(database:()=>Promise<NodePgDatabase<any>|null>,objects:PrivateObjectAdapter,clock:()=>Date=()=>new Date()):WarehousePhotoCleanup {
 async function db(){const d=await database();if(!d)privacyUnavailable('照片持久清理queue未配置');return d!;}
 async function ready(d:Pick<NodePgDatabase<any>,'execute'>){const r=(await d.execute(sql`SELECT to_regclass('warehouse_photo_cleanup_queue') AS queue,to_regclass('warehouse_photo_cleanup_audit') AS audit,to_regclass('warehouse_photo_cleanup_schema') AS marker`)).rows[0];if(!r||Object.values(r).some(v=>!v))privacyUnavailable('照片持久清理schema未配置，不能開始上傳');const v=(await d.execute(sql`SELECT version FROM warehouse_photo_cleanup_schema WHERE id=1`)).rows[0];if(v?.version!==1)privacyUnavailable('照片持久清理schema版本未確認');}
 const audit=async(d:Pick<NodePgDatabase<any>,'execute'>,id:string,outcome:string)=>{await d.execute(sql`INSERT INTO warehouse_photo_cleanup_audit(id,intent_id,outcome,occurred_at) VALUES(${randomUUID()},${id},${outcome},${clock().toISOString()}::timestamptz)`);};
 const delay=(attempts:number)=>new Date(clock().getTime()+Math.min(86400000,60000*2**Math.min(attempts,10))).toISOString();
 return {
 async reserve(i){const d=await db();await d.transaction(async tx=>{await ready(tx);const saved=(await tx.execute(sql`INSERT INTO warehouse_photo_cleanup_queue(id,operation_key,ref,object_key,sha256,shipment_id,package_id,warehouse_id,owner_id,actor_id,state,next_attempt_at) VALUES(${i.id},${i.operationKey},${i.ref},${i.objectKey},${i.sha256},${i.shipmentId},${i.packageId},${i.warehouseId},${i.ownerId},${i.actorId},'PENDING',${new Date(clock().getTime()+3600000).toISOString()}::timestamptz) ON CONFLICT(actor_id,operation_key) DO NOTHING RETURNING id`)).rows;if(saved.length!==1)privacyUnavailable('此照片操作已存在，請查原operationKey收據，不能重新上傳');await audit(tx,i.id,'INTENT_BEFORE_PUT');});},
 async observe(id,outcome){const d=await db();await d.transaction(async tx=>{await tx.execute(sql`UPDATE warehouse_photo_cleanup_queue SET upload_outcome=${outcome} WHERE id=${id} AND state='PENDING'`);await audit(tx,id,outcome);});},
 async receipt(actorId,shipmentId,key){if(!/^[A-Za-z0-9_-]{16,120}$/.test(key))privacyUnavailable('照片operationKey無效');const d=await db();const row=(await d.execute(sql`SELECT q.state,q.ref,q.upload_outcome,p.ref AS committed_ref FROM warehouse_photo_cleanup_queue q LEFT JOIN warehouse_operation_photos p ON p.object_key=q.object_key AND p.deleted_at IS NULL WHERE q.actor_id=${actorId} AND q.shipment_id=${shipmentId} AND q.operation_key=${key}`)).rows[0];return row?.committed_ref?{state:'CONFIRMED',operationKey:key,ref:String(row.committed_ref)}:{state:'UNKNOWN',operationKey:key,retryAllowed:false,cleanupState:row?.state??null};},
 async run(limit){if(!Number.isSafeInteger(limit)||limit<1||limit>100)privacyUnavailable('清理批次無效');if(!objects.inspect)privacyUnavailable('照片provider缺原object查證adapter；不重送UNKNOWN刪除');const d=await db();await ready(d);let deleted=0,failed=0;
 for(let n=0;n<limit;n++){
 const token=randomUUID(),now=clock().toISOString();
 // Lease commit occurs BEFORE provider operations; expired leases are reconciled as UNKNOWN, never blindly redispatched.
 const candidate=await d.transaction(async tx=>{const r=(await tx.execute(sql`SELECT * FROM warehouse_photo_cleanup_queue WHERE state IN ('PENDING','RETRY','UNKNOWN','LEASED') AND next_attempt_at<=${now}::timestamptz AND (lease_until IS NULL OR lease_until<=${now}::timestamptz) ORDER BY next_attempt_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`)).rows[0];if(!r)return null;await tx.execute(sql`UPDATE warehouse_photo_cleanup_queue SET state='LEASED',lease_token=${token},lease_until=${new Date(clock().getTime()+60000).toISOString()}::timestamptz WHERE id=${r.id}`);await audit(tx,String(r.id),r.state==='LEASED'?'EXPIRED_LEASE_RECONCILE':'LEASE_ACQUIRED');return r;});
 if(!candidate)break;const id=String(candidate.id),attempts=Number(candidate.attempts)+1;
 try{const outcome=await d.transaction(async tx=>{
 // Same advisory lock as original warehouse photo metadata transaction. Insert trigger additionally locks queue row.
 await tx.execute(sql`SELECT pg_advisory_xact_lock(170725,5)`);
 const row=(await tx.execute(sql`SELECT * FROM warehouse_photo_cleanup_queue WHERE id=${id} AND lease_token=${token} AND state='LEASED' FOR UPDATE`)).rows[0];if(!row)return 'BUSY';
 const refs=(await tx.execute(sql`SELECT ref FROM warehouse_operation_photos WHERE object_key=${row.object_key} AND deleted_at IS NULL FOR SHARE`)).rows;
 if(refs.length){await tx.execute(sql`UPDATE warehouse_photo_cleanup_queue SET state='REFERENCED',lease_token=NULL,lease_until=NULL WHERE id=${id}`);await audit(tx,id,'REFERENCED_NOT_DELETED');return 'REFERENCED';}
 await objects.assertPrivate();if(objects.readiness().length)privacyUnavailable('private IAM／policy未確認');
 const metadata={sha256:String(row.sha256),'package-id':String(row.package_id),'warehouse-id':String(row.warehouse_id)};
 const observed=await objects.inspect!(String(row.object_key),metadata);
 if(observed.state==='UNKNOWN'){await tx.execute(sql`UPDATE warehouse_photo_cleanup_queue SET state='UNKNOWN',attempts=${attempts},next_attempt_at=${delay(attempts)}::timestamptz,lease_token=NULL,lease_until=NULL WHERE id=${id}`);await audit(tx,id,'HEAD_UNKNOWN_NO_DELETE');return 'UNKNOWN';}
 if(observed.state==='PRESENT'){
 // A prior unknown delete must first be reconciled. PRESENT is a known failed/not-completed prior effect;
 // delay a fresh idempotent delete attempt, do not delete in the same UNKNOWN reconciliation invocation.
 if(candidate.state==='UNKNOWN'||candidate.state==='LEASED'){await tx.execute(sql`UPDATE warehouse_photo_cleanup_queue SET state='RETRY',attempts=${attempts},next_attempt_at=${delay(attempts)}::timestamptz,lease_token=NULL,lease_until=NULL WHERE id=${id}`);await audit(tx,id,'UNKNOWN_RECONCILED_PRESENT_RETRY_DELAYED');return 'RETRY';}
 await audit(tx,id,'DELETE_DISPATCH_ORIGINAL_OBJECT');await objects.delete(String(row.object_key));
 const after=await objects.inspect!(String(row.object_key),metadata);if(after.state!=='ABSENT')privacyUnavailable('刪除結果UNKNOWN，查原object而非假成功');
 }
 await tx.execute(sql`UPDATE warehouse_photo_cleanup_queue SET state='DELETED',attempts=${attempts},lease_token=NULL,lease_until=NULL WHERE id=${id}`);await audit(tx,id,observed.state==='ABSENT'?'HEAD_ABSENT_CONFIRMED':'DELETE_ABSENT_CONFIRMED');return 'DELETED';
 });if(outcome==='DELETED')deleted++;else if(['UNKNOWN','RETRY'].includes(outcome))failed++;
 }catch{failed++;try{await d.transaction(async tx=>{await tx.execute(sql`UPDATE warehouse_photo_cleanup_queue SET state='UNKNOWN',attempts=${attempts},next_attempt_at=${delay(attempts)}::timestamptz,lease_token=NULL,lease_until=NULL WHERE id=${id} AND state='LEASED' AND lease_token=${token}`);await audit(tx,id,'PROVIDER_OR_COMMIT_UNKNOWN_QUERY_ORIGINAL_OBJECT');});}catch{/* committed lease remains durable; future expiry reconciliation, never new key */}}
 }return {deleted,failed};}
 };
}
