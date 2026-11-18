import { and, count, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { linePushLogs, notificationOutbox } from '../../drizzle/schema';
import { getDb } from '../db';

export const lineLogInput = z.object({page:z.number().int().min(1).default(1),limit:z.number().int().min(1).max(100).default(50),status:z.enum(['sent','failed','disabled']).optional(),event:z.string().regex(/^[a-z_]{1,64}$/).optional()}).strict();
export const lineOutboxInput = z.object({page:z.number().int().min(1).default(1),limit:z.number().int().min(1).max(100).default(50),status:z.enum(['PENDING','SENDING','RETRY','SENT','FAILED','SKIPPED']).optional(),event:z.string().regex(/^[a-z_]{1,64}$/).optional(),userId:z.number().int().positive().optional()}).strict();
export type LineReasonCode = 'EVENT_DISABLED'|'TEMPLATE_DISABLED'|'UNLINKED_OR_CHANGED'|'PREFERENCE_DISABLED'|'RECIPIENT_UNAVAILABLE'|'CONFIGURATION_UNCONFIRMED'|'PROVIDER_NOT_ACCEPTED'|'CONNECTION_FAILURE'|'EVENT_OR_TEMPLATE_DISABLED'|'UNKNOWN';
const REASONS: Record<LineReasonCode,{reasonText:string;nextAction:string}> = {
  EVENT_DISABLED:{reasonText:'事件已停用',nextAction:'由既有有權管理員確認事件設定'},
  TEMPLATE_DISABLED:{reasonText:'模板已停用',nextAction:'由既有有權管理員確認模板設定'},
  EVENT_OR_TEMPLATE_DISABLED:{reasonText:'事件或模板已停用',nextAction:'核對既有事件與模板設定'},
  UNLINKED_OR_CHANGED:{reasonText:'LINE 已解除或改綁',nextAction:'確認目前綁定；不補送歷史訊息'},
  PREFERENCE_DISABLED:{reasonText:'會員已關閉商城 LINE 提醒',nextAction:'尊重目前偏好；不補送歷史訊息'},
  RECIPIENT_UNAVAILABLE:{reasonText:'會員目前不可用',nextAction:'由既有有權管理員核對會員狀態'},
  CONFIGURATION_UNCONFIRMED:{reasonText:'服務設定待管理員確認',nextAction:'由既有有權管理員核對服務設定'},
  PROVIDER_NOT_ACCEPTED:{reasonText:'外部服務未接受',nextAction:'核對既有服務紀錄；不能推定封鎖或送達'},
  CONNECTION_FAILURE:{reasonText:'暫時連線失敗',nextAction:'核對既有排程狀態，不承諾送達時間'},
  UNKNOWN:{reasonText:'原因未提供或無法確認',nextAction:'核對既有管理紀錄；不能推定未送出或送達'},
};
/** Classify exact existing evidence only. Never echo raw body, URL, stack, credentials or notes. */
export function classifyLineReason(error:unknown,status?:string) {
  let code:LineReasonCode='UNKNOWN';
  if (typeof error==='string') {
    if (/^LINE event disabled: [a-z_]{1,64}$/.test(error)) code='EVENT_DISABLED';
    else if (/^LINE template disabled: [a-z_]{1,64}$/.test(error)) code='TEMPLATE_DISABLED';
    else if (error==='LINE account unlinked or changed') code='UNLINKED_OR_CHANGED';
    else if (error==='LINE member notifications disabled') code='PREFERENCE_DISABLED';
    else if (error==='LINE recipient unavailable') code='RECIPIENT_UNAVAILABLE';
    else if (error==='Channel access token not configured') code='CONFIGURATION_UNCONFIRMED';
    else if (/^HTTP [45]\d{2}:/.test(error)) code='PROVIDER_NOT_ACCEPTED';
    else if (/^(?:fetch failed|connect ETIMEDOUT|connect ECONNREFUSED|read ECONNRESET)$/.test(error)) code='CONNECTION_FAILURE';
  }
  if (code==='UNKNOWN' && status==='disabled' && !error) code='EVENT_OR_TEMPLATE_DISABLED';
  return {reasonCode:code,...REASONS[code]};
}
function safeEvent(value:string) { return /^[a-z_]{1,64}$/.test(value) ? value : 'unknown'; }
export function lineLogDTO(row:Pick<typeof linePushLogs.$inferSelect,'id'|'event'|'status'|'userId'|'createdAt'|'errorMessage'>) {
  return {id:row.id,event:safeEvent(row.event),status:row.status,userId:row.userId,createdAt:row.createdAt,
    ...classifyLineReason(row.errorMessage,row.status),
    statusText:row.status==='sent'?'已送交 LINE（未確認送達）':row.status==='disabled'?'已停用':'未確認送出成功',
    delivery:'unknown' as const,reception:'unknown' as const,outboxAssociation:'unknown' as const};
}
export function lineOutboxDTO(row:Pick<typeof notificationOutbox.$inferSelect,'id'|'notificationId'|'event'|'status'|'userId'|'attempts'|'availableAt'|'lockedAt'|'sentAt'|'createdAt'|'updatedAt'|'lastError'>) {
  return {id:row.id,notificationId:row.notificationId,event:safeEvent(row.event),status:row.status,userId:row.userId,attempts:row.attempts,
    availableAt:row.availableAt,availableAtLabel:'下次可處理時間',lockedAt:row.lockedAt,sentAt:row.sentAt,createdAt:row.createdAt,updatedAt:row.updatedAt,
    ...classifyLineReason(row.lastError),statusText:row.status==='SENT'?'已送交 LINE（未確認送達）':row.status,
    delivery:'unknown' as const,reception:'unknown' as const,logAssociation:'unknown' as const};
}
async function database(){const db=await getDb();if(!db)throw new TRPCError({code:'SERVICE_UNAVAILABLE',message:'LINE 記錄暫時無法讀取，請稍後重試'});return db;}
// CF must mount BOTH under the existing adminProcedure and admin.linePushLogs prefix.
// These are internal reads, not public APIs and never dispatch/retry jobs.
export async function listSafeLinePushLogs(input:z.input<typeof lineLogInput>={}) {
  const opts=lineLogInput.parse(input),db=await database();
  const conditions=[...(opts.status?[eq(linePushLogs.status,opts.status)]:[]),...(opts.event?[eq(linePushLogs.event,opts.event)]:[])];
  const where=conditions.length?and(...conditions):undefined;
  const [rows,totals]=await Promise.all([
    db.select({id:linePushLogs.id,event:linePushLogs.event,status:linePushLogs.status,userId:linePushLogs.userId,createdAt:linePushLogs.createdAt,errorMessage:linePushLogs.errorMessage}).from(linePushLogs).where(where).orderBy(desc(linePushLogs.createdAt),desc(linePushLogs.id)).limit(opts.limit).offset((opts.page-1)*opts.limit),
    db.select({count:count()}).from(linePushLogs).where(where),
  ]);
  if (!totals[0]) throw new TRPCError({code:'SERVICE_UNAVAILABLE',message:'LINE 記錄暫時無法讀取'});
  return {data:rows.map(lineLogDTO),total:totals[0].count,page:opts.page,limit:opts.limit};
}
export async function listSafeLineOutbox(input:z.input<typeof lineOutboxInput>={}) {
  const opts=lineOutboxInput.parse(input),db=await database();
  const conditions=[...(opts.status?[eq(notificationOutbox.status,opts.status)]:[]),...(opts.event?[eq(notificationOutbox.event,opts.event)]:[]),...(opts.userId?[eq(notificationOutbox.userId,opts.userId)]:[])];
  const where=conditions.length?and(...conditions):undefined;
  const [rows,totals]=await Promise.all([
    db.select({id:notificationOutbox.id,notificationId:notificationOutbox.notificationId,event:notificationOutbox.event,status:notificationOutbox.status,userId:notificationOutbox.userId,attempts:notificationOutbox.attempts,availableAt:notificationOutbox.availableAt,lockedAt:notificationOutbox.lockedAt,sentAt:notificationOutbox.sentAt,createdAt:notificationOutbox.createdAt,updatedAt:notificationOutbox.updatedAt,lastError:notificationOutbox.lastError}).from(notificationOutbox).where(where).orderBy(desc(notificationOutbox.createdAt),desc(notificationOutbox.id)).limit(opts.limit).offset((opts.page-1)*opts.limit),
    db.select({count:count()}).from(notificationOutbox).where(where),
  ]);
  if (!totals[0]) throw new TRPCError({code:'SERVICE_UNAVAILABLE',message:'LINE 排程記錄暫時無法讀取'});
  return {data:rows.map(lineOutboxDTO),total:totals[0].count,page:opts.page,limit:opts.limit};
}
