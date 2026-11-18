import {and,asc,count,desc,eq,isNull,ne,sql} from 'drizzle-orm';
import {TRPCError} from '@trpc/server';
import {activityLogs,packages,warehouses,warehouseExceptionCases as cases,warehouseExceptionEvents as events} from '../../drizzle/schema';
import {warehouseExceptionCreateInput,warehouseExceptionAppendInput,warehouseExceptionListInput} from '../../shared/warehouseExceptions';
import {escapeLiteralLike,operationKeySchema} from '../../shared/packageSupplement';
import {getDb,withTransaction} from '../db';
import {canonicalRequestHash} from './operationReceipts';
import {requireWarehouseActor as requireFullActor} from './adminPermissionMatrix';
import {lockActiveWarehouse,lockWarehouseConfiguration} from './warehouses';
const conflict=()=>new TRPCError({code:'CONFLICT',message:'案件已更新，請重新讀取後再操作'});
async function database(){const db=await getDb();if(!db)throw new TRPCError({code:'SERVICE_UNAVAILABLE',message:'例外案件暫時無法讀取，請稍後重試'});return db;}
export function warehouseExceptionWhere(input:ReturnType<typeof warehouseExceptionListInput.parse>){const p=input.search?`%${escapeLiteralLike(input.search)}%`:null;return and(input.status?eq(cases.status,input.status):ne(cases.status,'RESOLVED'),input.responsibleWarehouseId?eq(cases.responsibleWarehouseId,input.responsibleWarehouseId):undefined,input.unassigned?sql`(${cases.responsibleWarehouseId} IS NULL OR ${cases.assigneeId} IS NULL)`:undefined,input.packageId?eq(cases.packageId,input.packageId):undefined,p?sql`${cases.normalizedTracking} ILIKE ${p} ESCAPE '\\'`:undefined);}
export async function queryWarehouseExceptions(db:any,raw:unknown){const input=warehouseExceptionListInput.parse(raw),where=warehouseExceptionWhere(input);const [items,totalRows]=await Promise.all([db.select().from(cases).where(where).orderBy(...(input.sort==='created_asc'?[asc(cases.createdAt),asc(cases.id)]:[desc(cases.updatedAt),desc(cases.id)])).limit(input.limit).offset((input.page-1)*input.limit),db.select({count:count()}).from(cases).where(where)]);const total=Number(totalRows[0]?.count??0);return {items,total,page:input.page,limit:input.limit,hasMore:input.page*input.limit<total,internalOnly:true};}
export async function listWarehouseExceptions(actorId:number,input:unknown){const db=await database();await requireFullActor(db,actorId);return queryWarehouseExceptions(db,input);}
export async function getWarehouseException(actorId:number,id:number){const db=await database();await requireFullActor(db,actorId);const [row]=await db.select().from(cases).where(eq(cases.id,id));if(!row)throw new TRPCError({code:'NOT_FOUND',message:'例外案件不存在'});return {case:row,events:await db.select().from(events).where(eq(events.caseId,id)).orderBy(asc(events.caseRevision),asc(events.id)),internalOnly:true,capabilities:{comment:row.status!=='RESOLVED',handoff:row.status!=='RESOLVED',accept:row.status==='OPEN'&&row.assigneeId===actorId,resolve:row.status!=='RESOLVED'}};}
async function requestLock(tx:any,actorId:number,key:string){await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`v402:exception-request:${actorId}:${key}`}))`);}
async function previousRequest(tx:any,actorId:number,key:string,hash:string){const [event]=await tx.select().from(events).where(and(eq(events.actorUserId,actorId),eq(events.clientRequestId,key)));if(!event)return null;if(event.requestHash!==hash)throw conflict();const [row]=await tx.select().from(cases).where(eq(cases.id,event.caseId));if(!row)throw conflict();let d:any={};try{d=JSON.parse(event.details??'{}');}catch{}return {case:row,event,replayed:true,created:d.created===true,resultRevision:event.caseRevision};}
async function recordEvent(tx:any,row:any,actor:any,type:string,requestId:string,hash:string,reason:string,details:any,attachments:string[]=[]){const [event]=await tx.insert(events).values({caseId:row.id,actorUserId:actor.id,eventType:type,caseRevision:row.revision,reason,details:JSON.stringify(details),attachments,clientRequestId:requestId,requestHash:hash}).returning();await tx.insert(activityLogs).values({action:`WAREHOUSE_EXCEPTION_${type}`,targetId:`warehouse_exception:${row.id}`,userId:actor.id,userEmail:actor.email??'',details:JSON.stringify({caseId:row.id,eventId:event.id,revision:row.revision,type})});return event;}
export async function createWarehouseExceptionTx(tx:any,actorId:number,raw:unknown){
 const input=warehouseExceptionCreateInput.parse(raw),actor=await requireFullActor(tx,actorId),hash=canonicalRequestHash({operation:'create',...input});
 await requestLock(tx,actorId,input.requestId);const previous=await previousRequest(tx,actorId,input.requestId,hash);if(previous)return previous;
 await lockWarehouseConfiguration(tx);
 if(input.observedWarehouseId)await lockActiveWarehouse(tx,input.observedWarehouseId);
 const [pkg]=input.packageId?await tx.select().from(packages).where(eq(packages.id,input.packageId)).for('update'):[];
 if(input.packageId&&!pkg)throw new TRPCError({code:'NOT_FOUND',message:'指定包裹不存在，請重新核對'});
 if(pkg&&input.trackingNumber&&input.trackingNumber!==pkg.trackingNumber.trim())throw new TRPCError({code:'BAD_REQUEST',message:'物流編號與已確認包裹不符'});
 const tracking=(pkg?.trackingNumber??input.trackingNumber!).trim();
 await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`v402:exception-tracking:${tracking}`}))`);
 const [open]=await tx.select().from(cases).where(and(eq(cases.normalizedTracking,tracking),ne(cases.status,'RESOLVED'))).for('update');
 if(open){if(input.packageId&&open.packageId!==input.packageId)throw new TRPCError({code:'CONFLICT',message:'此物流編號已有待確認案件，請人工核對原案關聯'});if(open.revision>=2147483647)throw conflict();const [row]=await tx.update(cases).set({revision:open.revision+1,updatedAt:new Date()}).where(and(eq(cases.id,open.id),eq(cases.revision,open.revision))).returning();if(!row)throw conflict();const event=await recordEvent(tx,row,actor.user,'COMMENT',input.requestId,hash,input.reason,{created:false,duplicateReport:true,category:input.category,observedWarehouseId:input.observedWarehouseId??null});return {case:row,event,created:false,replayed:false,resultRevision:row.revision};}
 const [row]=await tx.insert(cases).values({packageId:pkg?.id??null,trackingNumber:tracking,normalizedTracking:tracking,originalWarehouseId:pkg?.warehouseId??null,observedWarehouseId:input.observedWarehouseId??null,responsibleWarehouseId:null,openedBy:actorId,assigneeId:null,category:input.category,reason:input.reason,status:'OPEN',revision:0,clientRequestId:input.requestId,requestHash:hash}).returning();
 const event=await recordEvent(tx,row,actor.user,'OPENED',input.requestId,hash,input.reason,{created:true,originalWarehouseId:row.originalWarehouseId,observedWarehouseId:row.observedWarehouseId});return {case:row,event,created:true,replayed:false,resultRevision:row.revision};
}
export async function createWarehouseException(actorId:number,input:unknown){return withTransaction(tx=>createWarehouseExceptionTx(tx,actorId,input));}
export async function appendWarehouseExceptionTx(tx:any,actorId:number,raw:unknown){
 const input=warehouseExceptionAppendInput.parse(raw),actor=await requireFullActor(tx,actorId),hash=canonicalRequestHash({operation:'append',...input});
 await requestLock(tx,actorId,input.requestId);const previous=await previousRequest(tx,actorId,input.requestId,hash);if(previous){if(previous.case.id!==input.id)throw conflict();return previous;}
 const [discovered]=await tx.select().from(cases).where(eq(cases.id,input.id));if(!discovered)throw new TRPCError({code:'NOT_FOUND',message:'例外案件不存在'});
 await lockWarehouseConfiguration(tx);
 for(const id of Array.from(new Set([input.responsibleWarehouseId,input.confirmedWarehouseId,input.type==='ACCEPT'?discovered.responsibleWarehouseId:null].filter((id):id is number=>id!=null))).sort((a,b)=>a-b))await lockActiveWarehouse(tx,id);
 const [pkg]=discovered.packageId?await tx.select().from(packages).where(eq(packages.id,discovered.packageId)).for('update'):[];
 const [row]=await tx.select().from(cases).where(eq(cases.id,input.id)).for('update');
 if(!row||row.packageId!==discovered.packageId||row.revision!==input.expectedRevision||row.revision>=2147483647||row.status==='RESOLVED')throw conflict();
 const patch:any={revision:row.revision+1,updatedAt:new Date()},detail:any={note:input.details??null,fromResponsibleWarehouseId:row.responsibleWarehouseId,fromAssigneeId:row.assigneeId};let attachments:string[]=[];
 if(input.type==='HANDOFF'){await requireFullActor(tx,input.assigneeId!);Object.assign(patch,{responsibleWarehouseId:input.responsibleWarehouseId,assigneeId:input.assigneeId,status:'OPEN'});Object.assign(detail,{toResponsibleWarehouseId:input.responsibleWarehouseId,toAssigneeId:input.assigneeId});}
 if(input.type==='ACCEPT'){if(row.status!=='OPEN'||row.assigneeId!==actorId||!row.responsibleWarehouseId)throw new TRPCError({code:'FORBIDDEN',message:'僅指定承接人可親自承接此案'});patch.status='IN_PROGRESS';}
 if(input.type==='EVIDENCE'){if(!pkg||pkg.id!==row.packageId||pkg.trackingNumber.trim()!==row.normalizedTracking)throw new TRPCError({code:'BAD_REQUEST',message:'此案沒有可核對的包裹照片'});const photos=pkg.warehouseImages??[];attachments=Array.from(new Set(input.evidencePackagePhotoIndexes!.map(i=>photos[i])));if(attachments.some(v=>typeof v!=='string'||!/^https?:\/\//.test(v)))throw new TRPCError({code:'BAD_REQUEST',message:'所選照片不屬於此案包裹'});detail.photoIndexes=input.evidencePackagePhotoIndexes;}
 if(input.type==='RESOLVE'){
  if(!pkg||pkg.trackingNumber.trim()!==row.normalizedTracking||pkg.warehouseId!==input.confirmedWarehouseId)throw new TRPCError({code:'BAD_REQUEST',message:'尚未核對實際包裹與目前原倉，不能結案'});
  if(input.resolutionCode==='LEGACY_ASSIGNMENT_CONFIRMED'){
   if(row.originalWarehouseId!==null||pkg.warehouseId==null)throw new TRPCError({code:'BAD_REQUEST',message:'此案不適用舊件指派核對結案'});
   const [assignment]=await tx.select({id:activityLogs.id}).from(activityLogs).where(and(eq(activityLogs.targetId,String(pkg.id)),eq(activityLogs.action,'ASSIGN_LEGACY_PACKAGE_WAREHOUSE'),sql`${activityLogs.details}::jsonb->>'warehouseId'=${String(pkg.warehouseId)}`)).limit(1);
   if(!assignment)throw new TRPCError({code:'BAD_REQUEST',message:'尚無既有受控舊件指派證據'});
  }else if(row.originalWarehouseId===null||row.originalWarehouseId!==pkg.warehouseId)throw new TRPCError({code:'BAD_REQUEST',message:'原倉仍待確認，請保留案件並人工處理'});
  Object.assign(patch,{status:'RESOLVED',resolvedAt:new Date(),conclusion:input.reason});Object.assign(detail,{resolutionCode:input.resolutionCode,confirmedWarehouseId:input.confirmedWarehouseId,physicalConfirmationBy:actorId});
 }
 const [updated]=await tx.update(cases).set(patch).where(and(eq(cases.id,row.id),eq(cases.revision,input.expectedRevision))).returning();if(!updated)throw conflict();
 const event=await recordEvent(tx,updated,actor.user,input.type,input.requestId,hash,input.reason,detail,attachments);return {case:updated,event,replayed:false,created:false,resultRevision:updated.revision};
}
export async function appendWarehouseException(actorId:number,input:unknown){return withTransaction(tx=>appendWarehouseExceptionTx(tx,actorId,input));}
export async function warehouseExceptionReceipt(actorId:number,requestId:string){operationKeySchema.parse(requestId);const db=await database();await requireFullActor(db,actorId);const [event]=await db.select({id:events.id,caseId:events.caseId,resultRevision:events.caseRevision,createdAt:events.createdAt}).from(events).where(and(eq(events.actorUserId,actorId),eq(events.clientRequestId,requestId)));return event?{state:'confirmed' as const,...event}:{state:'unconfirmed' as const};}
export async function warehouseExceptionCandidates(actorId:number){const db=await database();await requireFullActor(db,actorId);const {users}=await import('../../drizzle/schema');const rows=await db.select({id:users.id,name:users.name,memberNo:users.memberNo}).from(users).where(eq(users.isActive,true)).orderBy(asc(users.id));const output=[];for(const row of rows){try{await requireFullActor(db,row.id);output.push(row);}catch(e){if(!(e instanceof TRPCError)||e.code!=='FORBIDDEN')throw e;}}return output;}
