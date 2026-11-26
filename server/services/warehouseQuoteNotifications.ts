import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { TRPCError } from '@trpc/server';
import { requestLinePush } from '../linePushTransport';
export const WAREHOUSE_QUOTE_LINE_EVENT='fee_adjusted' as const;
export type QuoteDeliveryStatus='PENDING_CONFIGURATION'|'READY'|'SENDING'|'RETRY'|'SENT'|'UNKNOWN'|'SKIPPED';
export interface QuoteLineJob {key:string;ownerId:number;lineUserId:string|null;message:string;webLink:string;digest:string;createdAt:Date;quoteExpiresAt:Date;quoteState:string;attempts:number;firstAttemptAt:Date|null;leaseToken:string;}
export interface QuoteLineRecipient {active:boolean;lineUserId:string|null;lineEnabled:boolean;}
export interface QuoteLineStore {
 recoverExpiredLeases():Promise<number>;
 claim():Promise<QuoteLineJob|null>;
 recipient(ownerId:number):Promise<QuoteLineRecipient|null>;
 stillCurrent(job:QuoteLineJob):Promise<boolean>;
 finish(job:QuoteLineJob,status:Exclude<QuoteDeliveryStatus,'READY'|'SENDING'>,reason:string,delaySeconds?:number):Promise<void>;
}
export type QuoteLineResult={state:'ACCEPTED'|'RETRYABLE_REJECTION'|'REJECTED'|'UNKNOWN';reason:string};
export interface QuoteLineDependencies {
 store:QuoteLineStore;clock?:()=>Date;
 configuration():Promise<{credential:string|null;siteUrl:string|null;eventEnabled:boolean;templateEnabled:boolean;externalEffectsAllowed:boolean}>;
 send(input:{credential:string;lineUserId:string;message:string;actionUrl:string;retryKey:string}):Promise<QuoteLineResult>;
}
/** UUID is stable per notification owner/version, never regenerated on retry. No new key or schema modification. */
export function quoteLineRetryKey(job:Pick<QuoteLineJob,'key'|'digest'>){const raw=createHash('sha256').update(`warehouse-quote\0${job.key}\0${job.digest}`).digest('hex').slice(0,32);return `${raw.slice(0,8)}-${raw.slice(8,12)}-5${raw.slice(13,16)}-a${raw.slice(17,20)}-${raw.slice(20)}`;}
/** Use the original LINE transport but not boolean sendLinePush (which hides UNKNOWN and sends fallback).
 * Only a documented definitive throttle is retryable. 5xx/timeout/ambiguous 409 are UNKNOWN, never resent. */
export async function sendWarehouseQuoteLine(input:Parameters<QuoteLineDependencies['send']>[0],request:typeof requestLinePush=requestLinePush):Promise<QuoteLineResult>{
 try {const response=await request({method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${input.credential}`,'X-Line-Retry-Key':input.retryKey},body:JSON.stringify({to:input.lineUserId,messages:[{type:'text',text:`${input.message}\n${input.actionUrl}`.slice(0,5000)}]}),redirect:'error',signal:AbortSignal.timeout(15000)});
  if(response.ok)return {state:'ACCEPTED',reason:'PROVIDER_ACCEPTED_NOT_DELIVERED'};
  if(response.status===409&&response.headers.get('x-line-accepted-request-id'))return {state:'ACCEPTED',reason:'PROVIDER_PREVIOUSLY_ACCEPTED_SAME_RETRY_KEY'};
  if(response.status===429)return {state:'RETRYABLE_REJECTION',reason:'LINE_THROTTLED_NOT_ACCEPTED'};
  if(response.status>=400&&response.status<500&&response.status!==408&&response.status!==409)return {state:'REJECTED',reason:`LINE_REJECTED_HTTP_${response.status}`};
  return {state:'UNKNOWN',reason:`LINE_ACCEPTANCE_UNKNOWN_HTTP_${response.status}`};
 }catch{return {state:'UNKNOWN',reason:'LINE_NETWORK_ACCEPTANCE_UNKNOWN'};}
}
/** Durable quote queue plugs into existing notification dispatcher callback. No timers, no fire-and-forget.
 * Expired SENDING leases turn UNKNOWN (not RETRY): provider may have accepted before the worker died. */
export function createWarehouseQuoteLineDispatcher(deps:QuoteLineDependencies){return async function dispatch(limit=25){
 if(!Number.isSafeInteger(limit)||limit<1||limit>100)throw new TRPCError({code:'BAD_REQUEST'});
 const result={claimed:0,sent:0,retrying:0,skipped:0,unknown:0,blocked:0,recoveredUnknown:await deps.store.recoverExpiredLeases()};
 for(let i=0;i<limit;i++){
  const job=await deps.store.claim();if(!job)break;result.claimed++;const now=deps.clock?.()??new Date();
  try {
   const deadline=Math.min(job.quoteExpiresAt.getTime(),job.createdAt.getTime()+86400000,(job.firstAttemptAt??now).getTime()+86400000);
   if(!Number.isFinite(deadline)||now.getTime()>=deadline||job.quoteState!=='AWAITING_ACCEPTANCE'){await deps.store.finish(job,'SKIPPED','QUOTE_EXPIRED_OR_SUPERSEDED');result.skipped++;continue;}
   const recipient=await deps.store.recipient(job.ownerId);
   const reason=!recipient?.active?'RECIPIENT_UNAVAILABLE':!job.lineUserId||recipient.lineUserId!==job.lineUserId?'LINE_CURRENT_BINDING_MISSING_OR_CHANGED':!recipient.lineEnabled?'LINE_MEMBER_PREFERENCE_DISABLED':null;
   if(reason){await deps.store.finish(job,'SKIPPED',reason);result.skipped++;continue;}
   if(!/^\/dashboard\/sea-express-quote\?shipmentId=[1-9]\d*$/.test(job.webLink)||!job.message.trim()){await deps.store.finish(job,'SKIPPED','QUOTE_ACTION_LINK_OR_MESSAGE_INVALID');result.skipped++;continue;}
   const config=await deps.configuration();
   if(!config.eventEnabled||!config.templateEnabled){await deps.store.finish(job,'SKIPPED','LINE_EVENT_OR_TEMPLATE_DISABLED');result.skipped++;continue;}
   if(!config.externalEffectsAllowed||!config.credential||!config.siteUrl){await deps.store.finish(job,'PENDING_CONFIGURATION','LINE_CREDENTIAL_OR_EFFECT_CONFIGURATION_UNAVAILABLE',1800);result.blocked++;continue;}
   let site:URL;try{site=new URL(config.siteUrl);if(site.protocol!=='https:'||site.username||site.password||['localhost','127.0.0.1'].includes(site.hostname))throw new Error();}catch{await deps.store.finish(job,'PENDING_CONFIGURATION','LINE_SITE_URL_UNVERIFIED',1800);result.blocked++;continue;}
   // Read binding/preference again immediately before I/O, so a configuration lookup cannot hide a rebind.
   const current=await deps.store.recipient(job.ownerId);if(!current?.active||!current.lineEnabled||current.lineUserId!==job.lineUserId){await deps.store.finish(job,'SKIPPED','LINE_BINDING_OR_PREFERENCE_CHANGED');result.skipped++;continue;}
   const beforeSend=deps.clock?.()??new Date();if(beforeSend.getTime()>=deadline||!await deps.store.stillCurrent(job)){await deps.store.finish(job,'SKIPPED','QUOTE_OR_LEASE_CHANGED_BEFORE_SEND');result.skipped++;continue;}
   const sent=await deps.send({credential:config.credential,lineUserId:job.lineUserId!,message:job.message,actionUrl:new URL(job.webLink,site.origin).href,retryKey:quoteLineRetryKey(job)});
   if(sent.state==='ACCEPTED'){await deps.store.finish(job,'SENT',sent.reason);result.sent++;}
   else if(sent.state==='RETRYABLE_REJECTION'&&job.attempts<6){await deps.store.finish(job,'RETRY',sent.reason,Math.min(1800,60*2**Math.max(0,job.attempts-1)));result.retrying++;}
   else if(sent.state==='UNKNOWN'){await deps.store.finish(job,'UNKNOWN',sent.reason);result.unknown++;}
   else {await deps.store.finish(job,'SKIPPED',sent.reason);result.skipped++;}
  }catch{await deps.store.finish(job,'UNKNOWN','DISPATCH_RESULT_UNKNOWN_NO_AUTO_RESEND');result.unknown++;}
 }
 return result;
};}
export function createPostgresWarehouseQuoteLineStore(database:()=>Promise<NodePgDatabase<any>|null>,clock:()=>Date=()=>new Date()):QuoteLineStore {
 async function db(){const d=await database();if(!d)throw new TRPCError({code:'PRECONDITION_FAILED',message:'QUOTE_LINE_SCHEMA_OR_DATABASE_NOT_CONFIGURED'});return d!;}
 return {
  async recoverExpiredLeases(){const d=await db();const r=await d.execute(sql`UPDATE warehouse_quote_line_outbox SET status='UNKNOWN',last_error='LEASE_EXPIRED_ACCEPTANCE_UNKNOWN_NO_RESEND',locked_at=NULL,lease_token=NULL WHERE status='SENDING' AND locked_at<=${new Date(clock().getTime()-300000).toISOString()}::timestamptz RETURNING dedupe_key`);return r.rows.length;},
  async claim(){const d=await db();return d.transaction(async tx=>{const rows=(await tx.execute(sql`SELECT o.*,q.expires_at,q.state AS quote_state FROM warehouse_quote_line_outbox o JOIN warehouse_quote_notification_keys k ON k.dedupe_key=o.dedupe_key JOIN warehouse_sea_quotes q ON q.shipment_id=k.shipment_id AND q.quote_revision=k.quote_revision WHERE o.status IN('PENDING_CONFIGURATION','READY','RETRY') AND o.available_at<=now() ORDER BY o.available_at,o.dedupe_key LIMIT 1 FOR UPDATE OF o SKIP LOCKED`)).rows;if(!rows.length)return null;const r=rows[0],token=globalThis.crypto.randomUUID();const changed=(await tx.execute(sql`UPDATE warehouse_quote_line_outbox SET status='SENDING',attempts=attempts+1,locked_at=now(),lease_token=${token},first_attempt_at=coalesce(first_attempt_at,now()) WHERE dedupe_key=${r.dedupe_key} RETURNING attempts,first_attempt_at`)).rows;if(changed.length!==1)throw new Error('QUOTE_LINE_CLAIM_UNKNOWN');return {key:String(r.dedupe_key),ownerId:Number(r.owner_id),lineUserId:r.line_user_id?String(r.line_user_id):null,message:String(r.message),webLink:String(r.web_link),digest:String(r.retry_key),createdAt:new Date(String(r.created_at)),quoteExpiresAt:new Date(String(r.expires_at)),quoteState:String(r.quote_state),attempts:Number(changed[0].attempts),firstAttemptAt:new Date(String(changed[0].first_attempt_at)),leaseToken:token};});},
  async recipient(ownerId){const d=await db();const r=(await d.execute(sql`SELECT "isActive","lineUserId","notificationPrefs" FROM users WHERE id=${ownerId}`)).rows;if(r.length!==1)return null;const prefs=typeof r[0].notificationPrefs==='string'?JSON.parse(r[0].notificationPrefs):r[0].notificationPrefs;return {active:r[0].isActive===true,lineUserId:r[0].lineUserId?String(r[0].lineUserId):null,lineEnabled:(prefs as {line?:boolean}|null)?.line!==false};},
  async stillCurrent(job){const d=await db();const r=(await d.execute(sql`SELECT o.dedupe_key FROM warehouse_quote_line_outbox o JOIN warehouse_quote_notification_keys k ON k.dedupe_key=o.dedupe_key JOIN warehouse_sea_quotes q ON q.shipment_id=k.shipment_id AND q.quote_revision=k.quote_revision WHERE o.dedupe_key=${job.key} AND o.status='SENDING' AND o.lease_token=${job.leaseToken} AND q.state='AWAITING_ACCEPTANCE' AND q.expires_at>now()`)).rows;return r.length===1;},
  async finish(job,status,reason,delaySeconds=0){const d=await db();const r=(await d.execute(sql`UPDATE warehouse_quote_line_outbox SET status=${status},last_error=${reason.slice(0,1000)},available_at=now()+${delaySeconds}*interval '1 second',locked_at=NULL,lease_token=NULL,sent_at=CASE WHEN ${status}='SENT' THEN now() ELSE sent_at END WHERE dedupe_key=${job.key} AND status='SENDING' AND lease_token=${job.leaseToken} RETURNING dedupe_key`)).rows;if(r.length!==1)throw new Error('QUOTE_LINE_FINISH_LEASE_UNKNOWN');}
 };
}
/** Lazy original configuration functions; constructor/import never queries DB or provider. */
export function createDefaultWarehouseQuoteLineDispatcher(database:()=>Promise<NodePgDatabase<any>|null>){return createWarehouseQuoteLineDispatcher({store:createPostgresWarehouseQuoteLineStore(database),send:sendWarehouseQuoteLine,async configuration(){const [{getSettingByKey,getLinePushTemplateByEvent},{isLinePushEnabled},{ENV}]=await Promise.all([import('../db'),import('../linePush'),import('../_core/env')]);const [token,site,template,enabled]=await Promise.all([getSettingByKey('line_channel_access_token'),getSettingByKey('site_url'),getLinePushTemplateByEvent(WAREHOUSE_QUOTE_LINE_EVENT),isLinePushEnabled(WAREHOUSE_QUOTE_LINE_EVENT)]);return {credential:typeof token?.value==='string'?token.value:null,siteUrl:ENV.appUrl||(typeof site?.value==='string'?site.value:null),eventEnabled:enabled,templateEnabled:template?.isEnabled!==false,externalEffectsAllowed:!ENV.isStaging};}});}
