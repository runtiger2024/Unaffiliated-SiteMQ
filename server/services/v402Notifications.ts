import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { TRPCError } from '@trpc/server';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { notifications } from '../../drizzle/schema';
import { getDb } from '../db';

const cursorKey = randomBytes(32);
type Notification = typeof notifications.$inferSelect;
export type NotificationListItem = Pick<Notification, 'id' | 'title' | 'message' | 'type' | 'isRead' | 'link' | 'createdAt'> & { visibilityRevision?: number };
type RawNotification = Omit<NotificationListItem, 'createdAt'> & { createdAt: string | Date; tuple_at: string };
type Cursor = { uid: number; filter: string; scope: string; limit: number; id: number; upper: number; at: string };
export const visibleNotification = (userId: number) => and(eq(notifications.userId, userId), isNull(notifications.memberHiddenAt));

async function database() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: '通知暫時無法讀取，請稍後重試' });
  return db;
}
function queryRows<T>(result: unknown): T[] {
  const value = result && typeof result === 'object' && 'rows' in result ? result.rows : result;
  if (!Array.isArray(value)) throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: '通知暫時無法讀取，請稍後重試' });
  return value as T[];
}
function encodeCursor(value: Cursor) {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
  return payload + '.' + createHmac('sha256', cursorKey).update(payload).digest('base64url');
}
export function decodeNotificationCursor(token: string, uid: number, filter: string, scope: string, limit: number): Cursor {
  try {
    const [payload, signature, ...rest] = token.split('.');
    if (rest.length || !payload || !signature) throw new Error();
    const expected = createHmac('sha256', cursorKey).update(payload).digest();
    const supplied = Buffer.from(signature, 'base64url');
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw new Error();
    const cursor: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!cursor || typeof cursor !== 'object') throw new Error();
    const c = cursor as Cursor;
    if (c.uid !== uid || c.filter !== filter || c.scope !== scope || c.limit !== limit || !Number.isSafeInteger(c.id) || c.id < 1 || !Number.isSafeInteger(c.upper) || c.upper < c.id || typeof c.at !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/.test(c.at)) throw new Error();
    return c;
  } catch {
    throw new TRPCError({ code: 'BAD_REQUEST', message: '通知頁面已失效，請重新整理' });
  }
}
export async function listVisibleNotifications(userId: number, input: { page?: number; limit?: number; readState?: 'all' | 'unread' | 'read'; cursor?: string; scope?: string }) {
  const db = await database();
  const page = input.page ?? 1;
  const limit = input.limit ?? 20;
  const filter = input.readState ?? 'all';
  const scope = input.scope ?? 'default';
  const cursor = input.cursor ? decodeNotificationCursor(input.cursor, userId, filter, scope, limit) : null;
  const readPredicate = filter === 'all' ? sql`true` : sql`n."isRead" = ${filter === 'read'}`;
  // One statement view for page/count/upper. Preserve DB microseconds in the private cursor.
  const result = await db.execute(sql`WITH bounds AS (
    SELECT COALESCE(MAX(id),0) upper FROM notifications WHERE "userId"=${userId}
  ), matching AS MATERIALIZED (
    SELECT n.* FROM notifications n WHERE n."userId"=${userId} AND n."memberHiddenAt" IS NULL AND ${readPredicate}
  ), page_rows AS (
    SELECT id,title,message,type,"isRead",link,"createdAt","memberVisibilityRevision" "visibilityRevision",to_char("createdAt",'YYYY-MM-DD HH24:MI:SS.US') tuple_at
    FROM matching WHERE id <= ${cursor?.upper ?? sql`(SELECT upper FROM bounds)`}
    AND ${cursor ? sql`("createdAt",id) < (${cursor.at}::timestamp,${cursor.id})` : sql`true`}
    ORDER BY "createdAt" DESC,id DESC LIMIT ${limit + 1} OFFSET ${cursor ? 0 : (page - 1) * limit}
  ) SELECT COALESCE((SELECT json_agg(p) FROM page_rows p),'[]'::json) data,
    (SELECT COUNT(*) FROM matching)::int total,
    (SELECT COUNT(*) FROM notifications WHERE "userId"=${userId} AND "memberHiddenAt" IS NULL AND "isRead"=false)::int unread,
    (SELECT upper FROM bounds) upper`);
  const row = queryRows<{ data: RawNotification[]; total: number; unread: number; upper: number }>(result)[0];
  if (!row || !Array.isArray(row.data) || !Number.isSafeInteger(row.total) || row.total < 0 || !Number.isSafeInteger(row.unread) || row.unread < 0) throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: '通知暫時無法讀取，請稍後重試' });
  const data = row.data.slice(0, limit);
  const hasMore = row.data.length > limit;
  const last = data.at(-1);
  const nextCursor = hasMore && last ? encodeCursor({ uid: userId, filter, scope, limit, id: last.id, at: last.tuple_at, upper: cursor?.upper ?? row.upper }) : null;
  const clean: NotificationListItem[] = data.map(n => ({ id: n.id, title: n.title, message: n.message, type: n.type, isRead: n.isRead, link: n.link, createdAt: new Date(n.createdAt), ...(n.visibilityRevision !== undefined ? {visibilityRevision:n.visibilityRevision}: {}) }));
  if (clean.some(n => !Number.isFinite(n.createdAt.getTime()))) throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: '通知暫時無法讀取，請稍後重試' });
  return { data: clean, items: clean, total: row.total, unread: row.unread, page, limit, hasMore, nextCursor };
}
export async function hideNotification(userId: number, id: number, operationId: string, expectedVisibilityRevision?: number) {
  const db = await database();
  return db.transaction(async tx => {
    const [before] = await tx.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.id, id))).for('update');
    if (!before) throw new TRPCError({ code: 'NOT_FOUND', message: '通知不存在' });
    if (before.memberHiddenAt) {
      if (before.memberHideOperationId !== operationId) throw new TRPCError({ code: 'CONFLICT', message: '通知已更新，請重新整理' });
      return { success: true, hidden: true, operationId, undoUntil: before.memberUndoUntil, revision: before.memberVisibilityRevision };
    }
    // Restoring clears the original key under the frozen CHECK. Without a revision,
    // an old timed-out hide must not become a fresh write after a restore.
    if ((expectedVisibilityRevision === undefined && before.memberVisibilityRevision !== 0) ||
        (expectedVisibilityRevision !== undefined && expectedVisibilityRevision !== before.memberVisibilityRevision))
      throw new TRPCError({code:'CONFLICT',message:'通知已更新，請重新整理'});
    if (before.memberVisibilityRevision >= 2147483647) throw new TRPCError({ code: 'CONFLICT', message: '通知已更新，請重新整理' });
    const result = await tx.execute(sql`UPDATE notifications SET "memberHiddenAt"=clock_timestamp(),"memberHideOperationId"=${operationId}::uuid,"memberUndoUntil"=clock_timestamp()+interval '5 seconds',"memberVisibilityRevision"="memberVisibilityRevision"+1 WHERE id=${id} AND "userId"=${userId} RETURNING "memberUndoUntil", "memberVisibilityRevision"`);
    const after = queryRows<{ memberUndoUntil: Date | string; memberVisibilityRevision: number }>(result)[0];
    if (!after) throw new TRPCError({ code: 'CONFLICT', message: '通知已更新，請重新整理' });
    return { success: true, hidden: true, operationId, undoUntil: new Date(after.memberUndoUntil), revision: after.memberVisibilityRevision };
  });
}
export async function restoreNotification(userId: number, id: number, operationId: string, hiddenRevision?: number) {
  const db = await database();
  const result = await db.execute(sql`UPDATE notifications SET "memberHiddenAt"=NULL,"memberHideOperationId"=NULL,"memberUndoUntil"=NULL,"memberVisibilityRevision"="memberVisibilityRevision"+1 WHERE id=${id} AND "userId"=${userId} AND "memberHideOperationId"=${operationId}::uuid AND ${hiddenRevision === undefined ? sql`true` : sql`"memberVisibilityRevision"=${hiddenRevision}`} AND clock_timestamp() <= "memberUndoUntil" AND "memberVisibilityRevision"<2147483647 RETURNING "memberVisibilityRevision"`);
  const after = queryRows<{ memberVisibilityRevision: number }>(result)[0];
  if (!after) throw new TRPCError({ code: 'CONFLICT', message: '撤銷期限已過或通知已更新' });
  return { success: true, restored: true, revision: after.memberVisibilityRevision };
}
export async function notificationVisibilityStatus(userId: number, id: number, operationId: string) {
  const db = await database();
  const result = await db.execute(sql`SELECT "memberHiddenAt" IS NOT NULL hidden,COALESCE("memberHideOperationId"=${operationId}::uuid,false) "keyMatches",COALESCE("memberHideOperationId"=${operationId}::uuid AND clock_timestamp() <= "memberUndoUntil",false) "canRestore",CASE WHEN "memberHideOperationId"=${operationId}::uuid THEN "memberUndoUntil" ELSE NULL END "undoUntil","memberVisibilityRevision" revision FROM notifications WHERE id=${id} AND "userId"=${userId}`);
  const after = queryRows<{ hidden: boolean; keyMatches?: boolean; canRestore: boolean; undoUntil: Date | string | null; revision: number }>(result)[0];
  if (!after) throw new TRPCError({ code: 'NOT_FOUND', message: '通知不存在' });
  // Visible now is not an original-key restore receipt. No notification_visibility
  // history exists in the frozen model; never synthesize APPLIED/restored/not-sent.
  const hideConfirmed = after.hidden && after.keyMatches === true;
  return { ...after, undoUntil: after.undoUntil ? new Date(after.undoUntil) : null,
    operationKind:'notification_visibility' as const, state:hideConfirmed?'confirmed' as const:'unknown' as const,
    confirmedAction:hideConfirmed?'hide' as const:null, restoreProofAvailable:false as const,
    status:hideConfirmed?'hidden' as const:'unknown' as const };
}
export async function markAllVisibleRead(userId: number) {
  const db = await database();
  const result = await db.execute(sql`WITH candidates AS MATERIALIZED (
    SELECT id FROM notifications WHERE "userId"=${userId} AND "memberHiddenAt" IS NULL AND "isRead"=false
  ), changed AS (
    UPDATE notifications n SET "isRead"=true FROM candidates c WHERE n.id=c.id AND n."userId"=${userId} AND n."memberHiddenAt" IS NULL AND n."isRead"=false RETURNING n.id
  ) SELECT COUNT(*)::int "updatedCount" FROM changed`);
  const after = queryRows<{ updatedCount: number }>(result)[0];
  if (!after) throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: '通知暫時無法更新，請稍後重試' });
  return { success: true, updatedCount: after.updatedCount };
}
