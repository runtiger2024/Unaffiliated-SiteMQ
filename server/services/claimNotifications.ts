import {and,desc,eq} from 'drizzle-orm';
import {linePushLogs} from '../../drizzle/schema';
import {getDb,getUserById} from '../db';
import {sendLinePush,getSiteUrl} from '../linePush';
/** Existing provider policy only; called AFTER commit, never on replay. P extends linePush metadata persistence. */
export async function notifyClaimResult(result:any,kind:'assign'|'approve'|'reject') {
 if(result.replayed)return result;
 let notification:{state:string;activityId:number}={state:'unknown',activityId:result.activityId};
 try{
  const {getPackageById}=await import('../db');const pkg=await getPackageById(result.packageId);const member=pkg&&await getUserById(pkg.userId);
  if(!pkg||!member)return {...result,notification};
  if(!member.lineUserId)return {...result,notification:{...notification,state:'unbound'}};
  const site=await getSiteUrl();if(!site)return {...result,notification};
  const actionUrl=new URL('/dashboard/packages',site);if(actionUrl.protocol!=='https:'||actionUrl.username||actionUrl.password)return {...result,notification};
  const opts={lineUserId:member.lineUserId,userId:member.id,packageId:pkg.id,claimActivityId:result.activityId,event:kind==='assign'?'package_received' as const:kind==='approve'?'claim_review_approved' as const:'claim_review_rejected' as const,message:kind==='assign'?`包裹已入庫\n物流單號：${pkg.trackingNumber}\n請登入查看包裹` :kind==='approve'?`包裹認領審核通過\n物流單號：${pkg.trackingNumber}\n請登入查看包裹`: `包裹認領審核需修正\n物流單號：${pkg.trackingNumber}\n${pkg.claimPublicRejectReason??'請登入查看需補充資料'}`,actionUrl:actionUrl.href};
  await sendLinePush(opts);
  const db=await getDb();
  if(db){const [log]=await db.select({status:linePushLogs.status}).from(linePushLogs).where(and(eq(linePushLogs.packageId,pkg.id),eq(linePushLogs.claimActivityId,result.activityId),eq(linePushLogs.userId,member.id))).orderBy(desc(linePushLogs.createdAt),desc(linePushLogs.id)).limit(1);if(log)notification={...notification,state:log.status==='sent'?'accepted':log.status==='failed'?'failed':'disabled'};}
 }catch{} // A committed claim never becomes a failed business action because LINE failed.
 return {...result,notification};
}
