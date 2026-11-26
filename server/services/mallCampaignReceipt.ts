import { and, eq } from 'drizzle-orm';
import { mallOrderEvents } from '../../drizzle/schema';
import { database,fail } from './mallCore';
/** adminProcedure resolves actor; receipt never authorizes resend or a second source event. */
export async function mallCampaignEvidenceReceipt(actor:number,orderId:number,operationKey:string){
 const db=await database();const [r]=await db.select().from(mallOrderEvents).where(and(eq(mallOrderEvents.orderId,orderId),eq(mallOrderEvents.dedupeKey,`campaign:${operationKey}`)));
 if(!r)return {state:'UNKNOWN' as const,retryAllowed:false as const};
 if(r.actorUserId!==actor)fail('不能查他人管理操作收據','FORBIDDEN');
 return {state:'CONFIRMED' as const,orderId,eventId:r.id};
}
