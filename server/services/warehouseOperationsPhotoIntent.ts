import {sql} from 'drizzle-orm';
import type {NodePgDatabase} from 'drizzle-orm/node-postgres';
import {TRPCError} from '@trpc/server';
import type {WarehousePhotoCleanup} from './warehousePhotoCleanup';
/** Durable reservation on the original warehouse table. UNKNOWN never deletes or reuploads automatically. */
export function createWarehousePhotoIntent(database:()=>Promise<NodePgDatabase<any>|null>):WarehousePhotoCleanup {
 const db=async()=>{const d=await database();if(!d)throw new TRPCError({code:'SERVICE_UNAVAILABLE',message:'倉庫照片intent未配置'});return d;};
 return {
 async reserve(i){const d=await db();await d.transaction(async tx=>{await tx.execute(sql`SELECT pg_advisory_xact_lock(170725,5)`);const r=await tx.execute(sql`INSERT INTO public.warehouse_operations(kind,key,revision,shipment_id,package_id,owner_id,warehouse_id,actor_id,dto) VALUES('PHOTO_INTENT',${`${i.actorId}:${i.operationKey}`},1,${i.shipmentId},${i.packageId},${i.ownerId},${i.warehouseId},${i.actorId},${JSON.stringify({...i,outcome:'INTENT_ONLY'})}::jsonb) ON CONFLICT(kind,key) DO NOTHING RETURNING key`);if(r.rows.length!==1)throw new TRPCError({code:'CONFLICT',message:'原照片操作已存在，請查原操作收據，不重新上傳'});});},
 async observe(id,outcome){const d=await db();const r=await d.execute(sql`UPDATE public.warehouse_operations SET revision=revision+1,dto=jsonb_set(dto,'{outcome}',${JSON.stringify(outcome)}::jsonb),updated_at=now() WHERE kind='PHOTO_INTENT' AND dto->>'id'=${id} RETURNING key`);if(r.rows.length!==1)throw Error('PHOTO_INTENT_OBSERVATION_UNKNOWN');},
 async receipt(actorId,shipmentId,key){const d=await db();const r=(await d.execute(sql`SELECT p.key AS ref FROM public.warehouse_operations i LEFT JOIN public.warehouse_operations p ON p.kind='PHOTO' AND p.key=i.dto->>'ref' AND p.package_id=i.package_id AND p.actor_id=i.actor_id WHERE i.kind='PHOTO_INTENT' AND i.key=${`${actorId}:${key}`} AND i.shipment_id=${shipmentId}`)).rows[0];return r?.ref?{state:'CONFIRMED',operationKey:key,ref:String(r.ref)}:{state:'UNKNOWN',operationKey:key,retryAllowed:false};},
 async run(){throw new TRPCError({code:'PRECONDITION_FAILED',message:'倉庫照片不使用金融cleanup排程，UNKNOWN須受控核對原物件'});}
 };
}
