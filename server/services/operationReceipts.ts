import { createHash } from 'node:crypto';
import { and,eq,sql } from 'drizzle-orm';
import { TRPCError } from '@trpc/server';
import { operationReceipts,packageClaimSubmissionReceipts,mallOrders,shipments,packages } from '../../drizzle/schema';
import { getDb } from '../db';
import { cartOperationIdentity, readCartOperationReceipt } from './v414CartOperationReceipt';
import type { MallCartOperationKind } from '../../shared/mall';
export type ReceiptKind='package_create'|'package_batch_create'|'package_update';
export function canonicalRequestHash(value:unknown):string {
 function canonical(v:any):any {if(v===undefined)return null;if(Array.isArray(v))return v.map(canonical);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>[k,canonical(v[k])]));return v;}
 return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}
export async function lockOperationReceipt(tx:any,actorId:number,kind:ReceiptKind,key:string,hash:string):Promise<number[]|null>{
 await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`v402:receipt:${actorId}:${kind}:${key}`}))`);
 const [found]=await tx.select().from(operationReceipts).where(and(eq(operationReceipts.actorId,actorId),eq(operationReceipts.operationKind,kind),eq(operationReceipts.operationKey,key)));
 if(!found)return null;if(found.requestHash!==hash)throw new TRPCError({code:'CONFLICT',message:'同一操作內容已不同，請查看原結果'});return found.resourceIds;
}
export async function saveOperationReceipt(tx:any,actorId:number,kind:ReceiptKind,key:string,hash:string,ids:number[]){await tx.insert(operationReceipts).values({actorId,operationKind:kind,operationKey:key,requestHash:hash,resourceIds:ids});}
export async function getOperationResult(actorId:number,input:{kind:ReceiptKind|'package_claim_info'|'mall_checkout'|'shipment_create'|MallCartOperationKind;key:string;packageId?:number;subjectId?:number}){
 if(input.kind==='mall_cart_add'||input.kind==='mall_cart_update'||input.kind==='mall_cart_remove'){
  if(!Number.isSafeInteger(input.subjectId)||Number(input.subjectId)<1||input.packageId!==undefined)throw new TRPCError({code:'BAD_REQUEST',message:'原購物車操作識別無效'});
  const identity=cartOperationIdentity(actorId,input.kind,input.subjectId!,input.key);
  const db=await getDb();if(!db)throw new TRPCError({code:'SERVICE_UNAVAILABLE',message:'暫時無法確認送出結果，請稍後重試'});
  return readCartOperationReceipt(db,identity);
 }
 const db=await getDb();if(!db)throw new TRPCError({code:'SERVICE_UNAVAILABLE',message:'暫時無法確認送出結果，請稍後重試'});
 let resourceIds:number[]|null=null,confirmedAt:Date|null=null,resourceType='package';
 if(input.kind==='mall_checkout'){const [r]=await db.select().from(mallOrders).where(and(eq(mallOrders.userId,actorId),eq(mallOrders.idempotencyKey,input.key)));if(r){resourceIds=[r.id];confirmedAt=r.createdAt;resourceType='mall_order';}}
 else if(input.kind==='shipment_create'){const [r]=await db.select().from(shipments).where(and(eq(shipments.userId,actorId),eq(shipments.appRequestKey,input.key)));if(r){resourceIds=[r.id];confirmedAt=r.createdAt;resourceType='shipment';}}
 else if(input.kind==='package_claim_info'){if(!input.packageId)throw new TRPCError({code:'BAD_REQUEST',message:'請提供包裹識別'});const [r]=await db.select().from(packageClaimSubmissionReceipts).innerJoin(packages,and(eq(packages.id,packageClaimSubmissionReceipts.packageId),eq(packages.userId,actorId))).where(and(eq(packageClaimSubmissionReceipts.packageId,input.packageId),eq(packageClaimSubmissionReceipts.userId,actorId),eq(packageClaimSubmissionReceipts.requestId,input.key)));if(r){resourceIds=[input.packageId];confirmedAt=r.package_claim_submission_receipts.submittedAt;}}
 else {const [r]=await db.select().from(operationReceipts).where(and(eq(operationReceipts.actorId,actorId),eq(operationReceipts.operationKind,input.kind),eq(operationReceipts.operationKey,input.key)));if(r){resourceIds=r.resourceIds;confirmedAt=r.committedAt;}}
 return resourceIds?{state:'confirmed' as const,resourceType,resourceIds,confirmedAt:confirmedAt?.toISOString()??null}:{state:'unconfirmed' as const};
}
