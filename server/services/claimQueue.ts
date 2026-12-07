import { and, asc, count, desc, eq, getTableColumns, inArray, isNull, or, sql } from 'drizzle-orm';
import { TRPCError } from '@trpc/server';
import { activityLogs, linePushLogs, packageBoxes, packageClaimSubmissionReceipts, packages, systemSettings as settings, users, warehouses, type InsertPackage, type Package } from '../../drizzle/schema';
import { claimActions, claimNotificationActions, claimQueueInput, assignClaimInput, reviewClaimInput, maskClaimTracking, type ClaimQueueInput, type ClaimNotificationDTO } from '../../shared/claimQueue';
import { claimRequestIdSchema, revisionSchema, escapeLiteralLike } from '../../shared/packageSupplement';
import { getDb, withTransaction } from '../db';
import { assertLockedPackageSource, hasPackageSource, lockPackageSourceParents } from './packageSourceSafety';
import { lockActiveWarehouse, lockWarehouseConfiguration, resolveExistingWarehouseSelection } from './warehouses';
import { persistentActor, requireFullActor } from './adminPermissionMatrix';
import { canonicalRequestHash } from './operationReceipts';
import { isConfiguredBillingCategory } from './billingCategories';
import { z } from 'zod';
export const requestInformationInput = z.object({ packageId:z.number().int().positive(), requestId:claimRequestIdSchema, expectedRevision:revisionSchema }).strict();
const requestInformationAction = 'REQUEST_PACKAGE_INFORMATION';
export function claimStagePredicate(stage:keyof typeof stagePredicates) {return stagePredicates[stage]();}
const stagePredicates={
 unclaimed:()=>and(or(eq(packages.status,'UNCLAIMED'),and(eq(packages.userId,0),inArray(packages.status,['RECEIVED','ARRIVED']))),isNull(packages.shipmentId),isNull(packages.sourceOrderId),isNull(packages.sourceOrderItemId)),
 pending_info:()=>and(eq(packages.status,'PENDING_INFO'),sql`${packages.userId}>0`),
 pending_review:()=>and(eq(packages.status,'PENDING_REVIEW'),sql`${packages.userId}>0`),
};
/** Latest exact attempt is per event AND recipient, not current binding or package status. */
export function claimNotificationPredicate(stage:'notification_failed'|'notification_unnotified') {
 const status=stage==='notification_failed'?'failed':'disabled';
 return sql`EXISTS (SELECT 1 FROM ${activityLogs} AS ca WHERE ca."targetId"=CAST(${packages.id} AS TEXT) AND ca."action" IN ('ASSIGN_PACKAGE_USER','APPROVE_CLAIM_REVIEW','REJECT_CLAIM_REVIEW') AND (
 ${stage==='notification_unnotified'?sql`NOT EXISTS (SELECT 1 FROM ${linePushLogs} AS missing WHERE missing."packageId"=${packages.id} AND missing."claimActivityId"=ca."id" AND CAST(missing."userId" AS TEXT)=substring(ca."details" from '"toUserId"[[:space:]]*:[[:space:]]*([0-9]+)')) OR`:sql``}
 EXISTS (SELECT 1 FROM ${linePushLogs} AS attempt WHERE attempt."packageId"=${packages.id} AND attempt."claimActivityId"=ca."id" AND attempt."status"=${status} AND NOT EXISTS (SELECT 1 FROM ${linePushLogs} AS newer WHERE newer."packageId"=attempt."packageId" AND newer."claimActivityId"=attempt."claimActivityId" AND newer."userId"=attempt."userId" AND (newer."createdAt">attempt."createdAt" OR (newer."createdAt"=attempt."createdAt" AND newer."id">attempt."id"))))))`;
}
export function claimQueueWhere(input:ClaimQueueInput,stage?:ClaimQueueInput['stage']) {
 const search=input.search?.trim(),p=search?`%${escapeLiteralLike(search)}%`:null;
 return and(stage?(stage==='notification_failed'||stage==='notification_unnotified'?claimNotificationPredicate(stage):claimStagePredicate(stage)):or(...Object.keys(stagePredicates).map(s=>claimStagePredicate(s as keyof typeof stagePredicates))),input.warehouseId?eq(packages.warehouseId,input.warehouseId):undefined,p?or(sql`${packages.trackingNumber} ILIKE ${p} ESCAPE '\\'`,sql`${packages.productName} ILIKE ${p} ESCAPE '\\'`,sql`${users.memberNo} ILIKE ${p} ESCAPE '\\'`,sql`${users.name} ILIKE ${p} ESCAPE '\\'`):undefined);
}
async function database(){const db=await getDb();if(!db)throw new TRPCError({code:'SERVICE_UNAVAILABLE',message:'案件資料暫時無法讀取，請稍後重試'});return db;}
export async function queryClaimNotifications(db:any,packageIds:number[]):Promise<Map<number,ClaimNotificationDTO[]>> {
 const output=new Map<number,ClaimNotificationDTO[]>();if(!packageIds.length)return output;
 const events=await db.select({id:activityLogs.id,targetId:activityLogs.targetId,details:activityLogs.details}).from(activityLogs).where(and(inArray(activityLogs.targetId,packageIds.map(String)),inArray(activityLogs.action,[...claimNotificationActions])));
 const logs=events.length?await db.select({id:linePushLogs.id,packageId:linePushLogs.packageId,claimActivityId:linePushLogs.claimActivityId,userId:linePushLogs.userId,status:linePushLogs.status,createdAt:linePushLogs.createdAt}).from(linePushLogs).where(and(inArray(linePushLogs.packageId,packageIds),inArray(linePushLogs.claimActivityId,events.map((e:any)=>e.id)))).orderBy(asc(linePushLogs.createdAt),asc(linePushLogs.id)):[];
 for(const event of events){const packageId=Number(event.targetId),latest=new Map<number,any>();for(const log of logs)if(log.packageId===packageId&&log.claimActivityId===event.id&&log.userId!=null)latest.set(log.userId,log);
 let recipient:number|null=null;try{const d=JSON.parse(event.details??'{}');if(Number.isInteger(d.toUserId)&&d.toUserId>0)recipient=d.toUserId;}catch{}
 if(recipient&&!latest.has(recipient))latest.set(recipient,null);
 const summaries:ClaimNotificationDTO[]=Array.from(latest.entries()).map(([userId,log])=>({activityId:event.id,userId,state:log?(log.status==='sent'?'accepted':log.status==='failed'?'failed':'disabled'):'unknown',logId:log?.id??null,attemptedAt:log?.createdAt??null}));
 if(!summaries.length)summaries.push({activityId:event.id,userId:0,state:'unknown',logId:null,attemptedAt:null});
 output.set(packageId,[...(output.get(packageId)??[]),...summaries]);}
 return output;
}
/** Actual Drizzle query seam used by PostgreSQL fixtures; no pool or URL discovery here. */
export async function queryClaimQueue(db:any,raw:ClaimQueueInput) {
 const input=claimQueueInput.parse(raw),where=claimQueueWhere(input,input.stage);
 const base=(selection:any)=>db.select(selection).from(packages).leftJoin(users,eq(packages.userId,users.id)).leftJoin(warehouses,eq(packages.warehouseId,warehouses.id));
 const waiting=sql`CASE WHEN ${packages.status}='PENDING_REVIEW' THEN ${packages.claimInfoSubmittedAt} WHEN ${packages.status}='PENDING_INFO' THEN COALESCE(${packages.claimInfoReviewedAt},${packages.claimRequestedAt}) ELSE NULL END`;
 const [data,tot,...stageCounts]=await Promise.all([
 base({id:packages.id,trackingNumber:packages.trackingNumber,productName:packages.productName,quantity:packages.quantity,status:packages.status,userId:packages.userId,memberNo:users.memberNo,userName:users.name,warehouseId:packages.warehouseId,warehouseName:warehouses.name,productImages:packages.productImages,warehouseImages:packages.warehouseImages,claimInfoRevision:packages.claimInfoRevision,claimRequestedAt:packages.claimRequestedAt,claimInfoSubmittedAt:packages.claimInfoSubmittedAt,claimInfoReviewedAt:packages.claimInfoReviewedAt,claimReviewStatus:packages.claimReviewStatus,claimPublicRejectReason:packages.claimPublicRejectReason,createdAt:packages.createdAt,waitingSince:waiting}).where(where).orderBy(sql`${waiting} ASC NULLS LAST`,asc(packages.id)).limit(input.limit).offset((input.page-1)*input.limit),
 base({count:count()}).where(where),...Object.keys(stagePredicates).map(s=>base({count:count()}).where(claimQueueWhere(input,s as keyof typeof stagePredicates)))
 ]);
 const total=Number(tot[0]?.count??0),counts=Object.fromEntries(Object.keys(stagePredicates).map((s,i)=>[s,Number(stageCounts[i][0]?.count??0)]));
 const [notifications,failed,unnotified]=await Promise.all([queryClaimNotifications(db,data.map((r:any)=>r.id)),base({count:count()}).where(claimQueueWhere(input,'notification_failed')),base({count:count()}).where(claimQueueWhere(input,'notification_unnotified'))]);
 return {data:data.map((r:any)=>({...r,trackingNumber:maskClaimTracking(r.trackingNumber),trackingMasked:true,notifications:notifications.get(r.id)??[]})),total,page:input.page,limit:input.limit,hasMore:input.page*input.limit<total,counts,notificationCounts:{notification_failed:Number(failed[0]?.count??0),notification_unnotified:Number(unnotified[0]?.count??0)},slaConfigured:false};
}
export async function getClaimQueue(input:ClaimQueueInput){return queryClaimQueue(await database(),input);}
export async function getClaimHistory(packageId:number,actorId:number){
 const db=await database(),actor=await persistentActor(db,actorId),full=actor.full||actor.permissions.includes('logs');
 const [pkg]=await db.select({id:packages.id}).from(packages).where(eq(packages.id,packageId));if(!pkg)throw new TRPCError({code:'NOT_FOUND',message:'包裹不存在'});
 const events=await db.select().from(activityLogs).where(and(eq(activityLogs.targetId,String(packageId)),inArray(activityLogs.action,[...claimActions,requestInformationAction]))).orderBy(asc(activityLogs.createdAt),asc(activityLogs.id));
 const line=events.length?await db.select({id:linePushLogs.id,claimActivityId:linePushLogs.claimActivityId,userId:linePushLogs.userId,status:linePushLogs.status,createdAt:linePushLogs.createdAt}).from(linePushLogs).where(and(eq(linePushLogs.packageId,packageId),inArray(linePushLogs.claimActivityId,events.map(e=>e.id)))).orderBy(asc(linePushLogs.createdAt),asc(linePushLogs.id)):[];
 const notifications=(await queryClaimNotifications(db,[packageId])).get(packageId)??[];
 return {packageId,fullAudit:full,events:events.map(e=>full?e:{id:e.id,action:e.action,createdAt:e.createdAt}),line:line.map(l=>full?l:{id:l.id,claimActivityId:l.claimActivityId,status:l.status,createdAt:l.createdAt}),notifications,notificationState:line.length?'recorded':'unknown'};
}
function conflict():never{throw new TRPCError({code:'CONFLICT',message:'案件資料已更新，請重新讀取後再操作'});}
function checkRevision(pkg:Package,expected:number){revisionSchema.parse(expected);if(pkg.claimInfoRevision!==expected||pkg.claimInfoRevision>=2147483647)conflict();}
/** Source parents -> warehouse configuration -> original warehouse -> package, matching existing warehouse kernels. */
export async function lockClaimPackage(tx:any,id:number,requested?:number,requireWarehouse=false):Promise<Package> {
 const discovered=await tx.select().from(packages).where(eq(packages.id,id)).limit(1);if(!discovered.length)throw new TRPCError({code:'NOT_FOUND',message:'包裹不存在'});
 const source=await lockPackageSourceParents(tx,discovered);
 await lockWarehouseConfiguration(tx);
 const rows=await tx.select().from(warehouses).orderBy(asc(warehouses.id));
 if(discovered[0].warehouseId!=null)await lockActiveWarehouse(tx,discovered[0].warehouseId);
 const [pkg]=await tx.select().from(packages).where(eq(packages.id,id)).for('update');if(!pkg)throw new TRPCError({code:'NOT_FOUND',message:'包裹不存在'});
 assertLockedPackageSource(source,pkg);
 if(pkg.warehouseId!==discovered[0].warehouseId)conflict();
 if(requireWarehouse){if(pkg.warehouseId==null)throw new TRPCError({code:'BAD_REQUEST',message:'包裹尚未確認原倉，請先經既有倉庫流程確認'});resolveExistingWarehouseSelection(pkg,rows,requested);}
 if(pkg.shipmentId||['IN_SHIPMENT','SHIPPED','DELIVERED','CANCELLED'].includes(pkg.status))throw new TRPCError({code:'BAD_REQUEST',message:'包裹已有集運關聯或目前無法認領作業'});
 if(hasPackageSource(pkg))throw new TRPCError({code:'BAD_REQUEST',message:'採購來源包裹不可使用認領作業'});
 return pkg;
}
async function priorActivity(tx:any,pkg:Package,actorId:number,requestId:string,action:string,hash:string){
 const rows=await tx.select().from(activityLogs).where(and(eq(activityLogs.targetId,String(pkg.id)),eq(activityLogs.userId,actorId),inArray(activityLogs.action,[...claimActions,'UPDATE_CLAIM_PACKAGE',requestInformationAction])));
 for(const row of rows){let d:any;try{d=JSON.parse(row.details??'');}catch{continue;}if(d?.requestId!==requestId)continue;
 if(row.action!==action||d.requestHash!==hash)throw new TRPCError({code:'CONFLICT',message:'同一操作內容已不同，請查看原結果'});
 return {...d.result,success:true,replayed:true,activityId:row.id};}return null;
}
async function writeClaim(tx:any,pkg:Package,actor:any,action:string,requestId:string,hash:string,patch:Partial<InsertPackage>,detail:Record<string,unknown>={}){
 const at=new Date(Math.max(Date.now(),pkg.updatedAt.getTime()+1)),revision=pkg.claimInfoRevision+1;
 const [updated]=await tx.update(packages).set({...patch,claimInfoRevision:revision,updatedAt:at}).where(and(eq(packages.id,pkg.id),eq(packages.claimInfoRevision,pkg.claimInfoRevision))).returning({id:packages.id});if(!updated)conflict();
 const result={packageId:pkg.id,revision,status:patch.status??pkg.status,committedAt:at.toISOString(),notification:{state:'unknown'}};
 const [event]=await tx.insert(activityLogs).values({action,targetId:String(pkg.id),userId:actor.id,userEmail:actor.email??'',createdAt:at,details:JSON.stringify({requestId,requestHash:hash,fromStatus:pkg.status,toStatus:patch.status??pkg.status,fromUserId:pkg.userId,toUserId:patch.userId??pkg.userId,warehouseId:pkg.warehouseId,revision,...detail,result})}).returning({id:activityLogs.id});
 return {...result,success:true,replayed:false,activityId:event.id};
}
/** Single ordinary owned package only. Never an assign/review bypass or a financial reset. */
export async function requestInformationTx(tx:any,actorId:number,raw:unknown){
 const input=requestInformationInput.parse(raw),actor=await requireFullActor(tx,actorId),pkg=await lockClaimPackage(tx,input.packageId),hash=canonicalRequestHash(input);
 if(pkg.warehouseId==null)throw new TRPCError({code:'BAD_REQUEST',message:'包裹尚未確認原倉，請先經既有倉庫流程確認'});
 const previous=await priorActivity(tx,pkg,actorId,input.requestId,requestInformationAction,hash);if(previous)return previous;
 checkRevision(pkg,input.expectedRevision);
 if(!['PENDING','RECEIVED','ARRIVED'].includes(pkg.status)||pkg.userId<=0||pkg.claimReviewStatus!=null&&pkg.claimReviewStatus!=='approved')throw new TRPCError({code:'PRECONDITION_FAILED',message:'僅已歸戶且無集運關聯的一般包裹可標記待補充資訊；活動案件請使用原補件或審核流程'});
 const [owner]=await tx.select({id:users.id,isActive:users.isActive}).from(users).where(eq(users.id,pkg.userId));
 if(!owner?.isActive)throw new TRPCError({code:'PRECONDITION_FAILED',message:'包裹會員不存在或已停用，請先確認原歸戶'});
 return writeClaim(tx,pkg,actor.user,requestInformationAction,input.requestId,hash,{status:'PENDING_INFO',claimReviewStatus:'pending_info',claimRequestedAt:new Date(),claimInfoSubmittedAt:null,claimInfoReviewedAt:null,claimReviewedBy:null,claimPublicRejectReason:null});
}
export async function requestInformation(actorId:number,input:unknown){return withTransaction(tx=>requestInformationTx(tx,actorId,input));}
export async function assignClaimTx(tx:any,actorId:number,raw:unknown){
 const input=assignClaimInput.parse(raw),actor=await requireFullActor(tx,actorId),pkg=await lockClaimPackage(tx,input.packageId,input.warehouseId,true),hash=canonicalRequestHash(input);
 const previous=await priorActivity(tx,pkg,actorId,input.requestId,'ASSIGN_PACKAGE_USER',hash);if(previous)return previous;
 checkRevision(pkg,input.expectedRevision);
 if(!(pkg.status==='UNCLAIMED'||pkg.userId===0&&['RECEIVED','ARRIVED'].includes(pkg.status)))conflict();
 const [target]=await tx.select({id:users.id,isActive:users.isActive}).from(users).where(eq(users.id,input.userId));if(!target?.isActive)throw new TRPCError({code:'BAD_REQUEST',message:'指定會員不存在或不可使用'});
 return writeClaim(tx,pkg,actor.user,'ASSIGN_PACKAGE_USER',input.requestId,hash,{userId:input.userId,status:'RECEIVED',claimRequestedAt:new Date(),claimReviewStatus:null,claimPublicRejectReason:null},{reason:input.reason});
}
export async function reviewClaimTx(tx:any,actorId:number,raw:unknown){
 const input=reviewClaimInput.parse(raw),actor=await requireFullActor(tx,actorId),pkg=await lockClaimPackage(tx,input.packageId),action=input.action==='approve'?'APPROVE_CLAIM_REVIEW':'REJECT_CLAIM_REVIEW',hash=canonicalRequestHash(input);
 const previous=await priorActivity(tx,pkg,actorId,input.requestId,action,hash);if(previous)return previous;
 checkRevision(pkg,input.expectedRevision);if(pkg.status!=='PENDING_REVIEW'||pkg.userId<=0)conflict();
 const at=new Date();let patch:Partial<InsertPackage>={claimInfoReviewedAt:at,claimReviewedBy:actorId};
 if(input.action==='approve'){
  const [rate]=await tx.select().from(settings).where(eq(settings.key,'rates_config'));
  if(!isConfiguredBillingCategory(rate?.value,input.billingCategory))throw new TRPCError({code:'BAD_REQUEST',message:'計價類別不存在或已停用，請重新載入正式費率類別'});
  await tx.update(packageBoxes).set({type:input.billingCategory}).where(eq(packageBoxes.packageId,pkg.id));
  const boxes=await tx.select().from(packageBoxes).where(eq(packageBoxes.packageId,pkg.id)).orderBy(asc(packageBoxes.boxNumber));
  const arrivedBoxesJson=boxes.map((b:any)=>({boxNumber:b.boxNumber,length:b.length,width:b.width,height:b.height,weight:b.weight,cbm:b.cbm,type:b.type}));
  patch={...patch,status:'RECEIVED',claimReviewStatus:'approved',billingCategory:input.billingCategory,claimPublicRejectReason:null,...(boxes.length?{arrivedBoxesJson}:{})};
 }else patch={...patch,status:'PENDING_INFO',claimReviewStatus:'rejected',claimPublicRejectReason:input.rejectReason};
 return writeClaim(tx,pkg,actor.user,action,input.requestId,hash,patch,{billingCategory:input.action==='approve'?input.billingCategory:undefined,publicRejectReason:input.action==='reject'?input.rejectReason:undefined});
}
export async function assignClaim(actorId:number,input:unknown){return withTransaction(tx=>assignClaimTx(tx,actorId,input));}
export async function reviewClaim(actorId:number,input:unknown){return withTransaction(tx=>reviewClaimTx(tx,actorId,input));}
/** P delegates member claim here; no historical timestamps are reconstructed. */
export async function requestMemberClaimTx(tx:any,actorId:number,input:{packageId:number;requestId:string;expectedRevision:number}){
 claimRequestIdSchema.parse(input.requestId);const actor=await persistentActor(tx,actorId),pkg=await lockClaimPackage(tx,input.packageId),hash=canonicalRequestHash(input);
 const previous=await priorActivity(tx,pkg,actorId,input.requestId,'CLAIM_REQUESTED',hash);if(previous){if(pkg.userId!==actorId)conflict();return previous;}
 checkRevision(pkg,input.expectedRevision);if(pkg.userId!==0||!['UNCLAIMED','RECEIVED','ARRIVED'].includes(pkg.status))conflict();
 return writeClaim(tx,pkg,actor.user,'CLAIM_REQUESTED',input.requestId,hash,{userId:actorId,status:'PENDING_INFO',claimReviewStatus:'pending_info',claimRequestedAt:new Date()});
}
export async function requestMemberClaim(actorId:number,input:{packageId:number;requestId:string;expectedRevision:number}){return withTransaction(tx=>requestMemberClaimTx(tx,actorId,input));}
/** Member submit and admin review lock exactly the same package revision; receipt is in the same transaction. */
export async function submitMemberClaimTx(tx:any,id:number,actorId:number,data:Partial<InsertPackage>,operation:{requestId:string;hash:string;expectedRevision:number}){
 claimRequestIdSchema.parse(operation.requestId);revisionSchema.parse(operation.expectedRevision);if(!/^[a-f0-9]{64}$/.test(operation.hash))throw new TRPCError({code:'BAD_REQUEST',message:'送審內容無效'});
 const actor=await persistentActor(tx,actorId),pkg=await lockClaimPackage(tx,id);
 if(pkg.userId!==actorId)throw new TRPCError({code:'NOT_FOUND',message:'包裹不存在'});
 const [receipt]=await tx.select().from(packageClaimSubmissionReceipts).where(and(eq(packageClaimSubmissionReceipts.packageId,id),eq(packageClaimSubmissionReceipts.userId,actorId),eq(packageClaimSubmissionReceipts.requestId,operation.requestId)));
 if(receipt){if(receipt.payloadHash!==operation.hash)conflict();return {success:true,replayed:true,revision:receipt.resultRevision,submittedAt:receipt.submittedAt};}
 checkRevision(pkg,operation.expectedRevision);if(pkg.status!=='PENDING_INFO')conflict();
 if(!data.productName?.trim()||!Number.isSafeInteger(data.quantity)||data.quantity!<=0||(!data.productImages?.length&&!data.productUrl?.trim())||(data.productImages?.length??0)>5)throw new TRPCError({code:'BAD_REQUEST',message:'請填妥商品名稱、數量及商品照片或連結'});
 const at=new Date(),safe:Partial<InsertPackage>={};for(const key of ['productName','quantity','productUrl','modelNumber','spec','productImages','billingCategory','note'] as const)if(data[key]!==undefined)(safe as any)[key]=data[key];
 const result=await writeClaim(tx,pkg,actor.user,'CLAIM_INFO_SUBMITTED',operation.requestId,operation.hash,{...safe,status:'PENDING_REVIEW',claimReviewStatus:'pending_review',claimInfoSubmittedAt:at,claimInfoReviewedAt:null,claimReviewedBy:null,claimPublicRejectReason:null});
 await tx.insert(packageClaimSubmissionReceipts).values({packageId:id,userId:actorId,requestId:operation.requestId,payloadHash:operation.hash,resultRevision:result.revision,submittedAt:at});
 return {...result,submittedAt:at};
}
export async function submitMemberClaim(id:number,actorId:number,data:Partial<InsertPackage>,operation:{requestId:string;hash:string;expectedRevision:number}){return withTransaction(tx=>submitMemberClaimTx(tx,id,actorId,data,operation));}
/** Active claim generic edits may change evidence only, never bypass review/assign; edits invalidate stale forms atomically. */
export async function editActiveClaim(actorId:number,id:number,data:Partial<InsertPackage>,operation:{requestId:string;expectedRevision:number}){
 claimRequestIdSchema.parse(operation.requestId);return withTransaction(async tx=>{
 const actor=await requireFullActor(tx,actorId),pkg=await lockClaimPackage(tx,id),hash=canonicalRequestHash({id,data,...operation});
 const previous=await priorActivity(tx,pkg,actorId,operation.requestId,'UPDATE_CLAIM_PACKAGE',hash);if(previous)return previous;
 checkRevision(pkg,operation.expectedRevision);if(!['UNCLAIMED','PENDING_INFO','PENDING_REVIEW'].includes(pkg.status))conflict();
 const allowed=['productName','quantity','productUrl','modelNumber','spec','productImages','note','warehouseRemark','warehouseImages','warehouseThumbnails','exceptionStatus','exceptionNote'];
 if(Object.entries(data).some(([key,value])=>value!==undefined&&!allowed.includes(key)))throw new TRPCError({code:'BAD_REQUEST',message:'活動認領案件的歸戶、貨態與計價須經專用認領審核流程'});
 return writeClaim(tx,pkg,actor.user,'UPDATE_CLAIM_PACKAGE',operation.requestId,hash,data);
 });
}
