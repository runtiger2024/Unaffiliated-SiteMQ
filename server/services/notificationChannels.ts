import { and, eq, inArray, sql } from 'drizzle-orm';
import { TRPCError } from '@trpc/server';
import { users, linePushTemplates, mallSettings } from '../../drizzle/schema';
import { getDb, getSettingByKey, withTransaction } from '../db';

// Audited public event allowlist; never import the sending service or its true defaults.
export const MEMBER_LINE_EVENTS = [
  ['status_pending','集運單狀態：已審核'], ['status_ocean_express','集運單狀態：已轉海快'],
  ['status_processing','集運單狀態：已裝櫃'], ['status_customs_inspection','集運單狀態：海關查驗'],
  ['status_shipped','集運單狀態：派送中'], ['status_delivered','集運單狀態：已送達'],
  ['status_cancelled','集運單狀態：已取消'], ['status_returned','集運單狀態：已退回'],
  ['status_pending_payment','集運單狀態：待付款'], ['status_awaiting_review','集運單狀態：付款審核中'],
  ['fee_adjusted','集運單費用調整通知'], ['package_received','包裹已入庫通知'],
  ['claim_review_approved','認領審核通過'], ['claim_review_rejected','認領審核拒絕'],
  ['mall_order','商城訂單通知'],
] as const;
type Member = { lineUserId: string | null; notificationPrefs: Record<string,boolean> | null };
export type EventState = 'enabled' | 'disabled' | 'unknown';
export type ChannelEvidence = { settings?: unknown; templates?: readonly {event:string;isEnabled:boolean}[]; mallEnabled?: boolean };
export function storedLinePreference(prefs: Member['notificationPrefs']): boolean | null {
  return typeof prefs?.line === 'boolean' ? prefs.line : null;
}
function settingRecord(value: unknown): Record<string,unknown> | null {
  try { if (typeof value === 'string') value = JSON.parse(value); } catch { return null; }
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : null;
}
export function channelDTO(row: Member, evidence: ChannelEvidence = {}) {
  const stored = storedLinePreference(row.notificationPrefs);
  const bound = !!row.lineUserId;
  const settings = settingRecord(evidence.settings);
  const events = MEMBER_LINE_EVENTS.map(([key,label]) => {
    const event = settings?.[key];
    const template = evidence.templates?.find(t => t.event === key);
    // An explicit disabled gate proves disabled; every enabling gate needs evidence.
    const state: EventState = event === false || template?.isEnabled === false || (key === 'mall_order' && evidence.mallEnabled === false)
      ? 'disabled' : event === true && evidence.templates !== undefined && (key !== 'mall_order' || evidence.mallEnabled === true)
        ? 'enabled' : 'unknown';
    return { key, label, state, preferenceManaged: key === 'mall_order' };
  });
  return {
    // Preserve original scalar fields used by V402 frontend. Add full fields without a type-breaking replacement.
    inApp: true as const, inAppDetails: { available: true as const }, email: row.notificationPrefs?.email !== false,
    line: { bound, enabled: bound && stored !== false, scope: 'mall' as const,
      binding: bound ? 'linked' as const : 'unlinked' as const, reception: 'unknown' as const,
      friendship: 'unknown' as const, devicePermission: 'unknown' as const, events,
      preferenceScope: 'mall_order' as const,
      preference: { key: 'line' as const, scope: 'mall_order' as const, stored, effective: stored !== false, editable: bound },
    },
    push: { enabled: false as const },
    nativePush: { state: 'not_enabled' as const, permission: 'not_available' as const, events: [] as never[] },
  };
}
export async function getNotificationChannels(userId: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({code:'SERVICE_UNAVAILABLE',message:'提醒設定暫時無法讀取'});
  const [u] = await db.select({lineUserId:users.lineUserId, notificationPrefs:users.notificationPrefs}).from(users).where(eq(users.id,userId));
  if (!u) throw new TRPCError({code:'NOT_FOUND',message:'會員資料不存在'});
  const evidence: ChannelEvidence = {};
  try { evidence.settings = (await getSettingByKey('line_push_settings'))?.value; } catch { /* unknown, never sending defaults */ }
  try { evidence.templates = await db.select({event:linePushTemplates.event,isEnabled:linePushTemplates.isEnabled}).from(linePushTemplates).where(inArray(linePushTemplates.event, MEMBER_LINE_EVENTS.map(e=>e[0]))); } catch { /* unknown */ }
  try { const [m] = await db.select({enabled:mallSettings.enabled}).from(mallSettings).where(eq(mallSettings.id,1)); if (m) evidence.mallEnabled = m.enabled; } catch { /* unknown */ }
  return channelDTO(u,evidence);
}
export async function updateNotificationChannels(userId:number, patch:{email?:boolean;line?:boolean;expectedStored?:boolean|null}) {
  if (Object.keys(patch).some(k=>!['email','line','expectedStored'].includes(k)) || (patch.email !== undefined && typeof patch.email !== 'boolean') || (patch.line !== undefined && typeof patch.line !== 'boolean') || (patch.expectedStored !== undefined && patch.expectedStored !== null && typeof patch.expectedStored !== 'boolean'))
    throw new TRPCError({code:'BAD_REQUEST',message:'通知偏好格式無效'});
  return withTransaction(async tx => {
    const [u] = await tx.select().from(users).where(eq(users.id,userId)).for('update');
    if (!u || !u.isActive) throw new TRPCError({code:'FORBIDDEN',message:'請重新登入'});
    if (patch.expectedStored !== undefined && storedLinePreference(u.notificationPrefs) !== patch.expectedStored)
      throw new TRPCError({code:'CONFLICT',message:'提醒設定已更新，請重新載入'});
    if (patch.line === true && !u.lineUserId) throw new TRPCError({code:'BAD_REQUEST',message:'請先綁定 LINE 再啟用商城提醒'});
    const values = { ...(patch.email !== undefined ? {email:patch.email}:{}), ...(patch.line !== undefined ? {line:patch.line}:{}) };
    if (!Object.keys(values).length) return channelDTO(u);
    const [after] = await tx.update(users).set({
      notificationPrefs: sql`(coalesce(${users.notificationPrefs}::jsonb, '{}'::jsonb) || ${JSON.stringify(values)}::jsonb)::json`, updatedAt:new Date(),
    }).where(and(eq(users.id,userId),eq(users.isActive,true))).returning({lineUserId:users.lineUserId,notificationPrefs:users.notificationPrefs});
    if (!after) throw new TRPCError({code:'CONFLICT',message:'提醒設定已更新，請重新載入'});
    // No post-commit read whose failure could mislabel a successful save.
    return channelDTO(after);
  });
}
export async function updateLinePreference(userId:number,input:{enabled:boolean;expectedStored:boolean|null}) {
  if (!Object.hasOwn(input,'expectedStored') || typeof input.enabled !== 'boolean' || (input.expectedStored !== null && typeof input.expectedStored !== 'boolean'))
    throw new TRPCError({code:'BAD_REQUEST',message:'請重新載入提醒設定'});
  return updateNotificationChannels(userId,{line:input.enabled,expectedStored:input.expectedStored});
}
