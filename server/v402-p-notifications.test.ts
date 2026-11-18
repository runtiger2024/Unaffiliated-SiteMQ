import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
const state = vi.hoisted(() => ({ execute: vi.fn(), before: null as any }));
vi.mock('./db', () => {
  const chain: any = { from: () => chain, where: () => chain, for: async () => state.before ? [state.before] : [] };
  const db: any = { execute: state.execute, select: () => chain, transaction: (run: any) => run(db) };
  return { getDb: async () => db };
});
import { decodeNotificationCursor, hideNotification, listVisibleNotifications, markAllVisibleRead, notificationVisibilityStatus, restoreNotification } from './services/v402Notifications';
const dialect = new PgDialect();
const uuid = '12345678-1234-4234-8234-123456789012';
const item = (id: number) => ({ id, title: '包裹通知', message: '資料已更新', type: 'package', isRead: false, link: '/dashboard/packages', createdAt: '2026-11-18T00:00:00.000Z', tuple_at: '2026-11-18 00:00:00.000123', userId: 88, actor: 'private', operationKey: 'private' });
const sqlText = () => dialect.sqlToQuery(state.execute.mock.calls[0][0]).sql;
beforeEach(() => { state.execute.mockReset(); state.before = null; });
describe('V402 notification SQL and member-scoped behavior', () => {
  it('unread/read filters use the actual n alias, stable tuple and one read statement', async () => {
    for (const filter of ['unread', 'read'] as const) {
      state.execute.mockReset(); state.execute.mockResolvedValue({ rows: [{ data: [item(3)], total: 1, unread: 1, upper: 3 }] });
      const result = await listVisibleNotifications(88, { readState: filter, scope: 'screen', limit: 20 });
      expect(state.execute).toHaveBeenCalledTimes(1); expect(sqlText()).toContain('n."isRead" ='); expect(sqlText()).not.toContain('"notifications"."isRead"'); expect(sqlText()).toContain('matching AS MATERIALIZED');
      expect(result.data[0].createdAt).toBeInstanceOf(Date); expect(Object.keys(result.data[0])).toEqual(['id', 'title', 'message', 'type', 'isRead', 'link', 'createdAt']);
      expect(result.data[0]).not.toHaveProperty('tuple_at'); expect(result.data[0]).not.toHaveProperty('userId'); expect(result.data[0]).not.toHaveProperty('actor');
    }
  });
  it('cursor preserves DB microseconds and is bound to account/filter/scope/limit', async () => {
    state.execute.mockResolvedValue({ rows: [{ data: [item(7), item(6), item(5)], total: 7, unread: 7, upper: 7 }] });
    const result = await listVisibleNotifications(88, { readState: 'unread', scope: 'screen', limit: 2 });
    expect(result.hasMore).toBe(true); const token = result.nextCursor!;
    expect(decodeNotificationCursor(token, 88, 'unread', 'screen', 2)).toMatchObject({ id: 6, upper: 7, at: '2026-11-18 00:00:00.000123' });
    for (const [uid, filter, scope, limit] of [[89, 'unread', 'screen', 2], [88, 'all', 'screen', 2], [88, 'unread', 'other', 2], [88, 'unread', 'screen', 3]] as const) expect(() => decodeNotificationCursor(token, uid, filter, scope, limit)).toThrow('通知頁面已失效');
    expect(() => decodeNotificationCursor(token + 'x', 88, 'unread', 'screen', 2)).toThrow();
  });
  it('cursor page stays on its initial upper ID without OFFSET', async () => {
    state.execute.mockResolvedValueOnce({ rows: [{ data: [item(7), item(6), item(5)], total: 7, unread: 7, upper: 7 }] });
    const first = await listVisibleNotifications(88, { limit: 2 }); state.execute.mockClear();
    state.execute.mockResolvedValueOnce({ rows: [{ data: [item(5)], total: 8, unread: 8, upper: 8 }] });
    await listVisibleNotifications(88, { cursor: first.nextCursor!, page: 10, limit: 2 });
    const query = dialect.sqlToQuery(state.execute.mock.calls[0][0]); const offset = /OFFSET \$(\d+)/.exec(query.sql);
    expect(query.params).toContain(7); expect(offset).not.toBeNull(); expect(query.params[Number(offset![1]) - 1]).toBe(0); expect(query.sql).toContain('("createdAt",id) <');
  });
  it('empty visible scope has true zero and no invented items/cursor', async () => {
    state.execute.mockResolvedValue([{ data: [], total: 0, unread: 0, upper: 0 }]); expect(await listVisibleNotifications(88, {})).toMatchObject({ data: [], items: [], total: 0, unread: 0, hasMore: false, nextCursor: null });
  });
  it('malformed SQL result or date fails closed rather than showing a fake zero', async () => {
    state.execute.mockResolvedValue({ rows: [] }); await expect(listVisibleNotifications(88, {})).rejects.toThrow('通知暫時無法讀取');
    state.execute.mockResolvedValue({ rows: [{ data: [{ ...item(1), createdAt: 'invalid' }], total: 1, unread: 1, upper: 1 }] }); await expect(listVisibleNotifications(88, {})).rejects.toThrow('通知暫時無法讀取');
  });
  it('same hide operation replays its original deadline and never extends five seconds', async () => {
    const original = new Date('2026-01-01T00:00:05Z'); state.before = { id: 1, userId: 88, memberHiddenAt: new Date('2026-01-01'), memberHideOperationId: uuid, memberUndoUntil: original, memberVisibilityRevision: 1 };
    expect(await hideNotification(88, 1, uuid)).toMatchObject({ hidden: true, undoUntil: original, revision: 1 }); expect(state.execute).not.toHaveBeenCalled();
    await expect(hideNotification(88, 1, '12345678-1234-4234-8234-123456789013')).rejects.toThrow('通知已更新');
  });
  it('hide checks ownership, row lock and revision overflow before update', async () => {
    await expect(hideNotification(88, 1, uuid)).rejects.toThrow('通知不存在');
    state.before = { memberHiddenAt: null, memberVisibilityRevision: 2147483647 }; await expect(hideNotification(88, 1, uuid)).rejects.toThrow('通知已更新'); expect(state.execute).not.toHaveBeenCalled();
  });
  it('first hide stores DB-clock deadline and typed date only after successful update', async () => {
    state.before = { memberHiddenAt: null, memberVisibilityRevision: 0 }; state.execute.mockResolvedValue({ rows: [{ memberUndoUntil: '2026-11-18T00:00:05Z', memberVisibilityRevision: 1 }] });
    const result = await hideNotification(88, 1, uuid); expect(result.undoUntil).toBeInstanceOf(Date); expect(sqlText()).toContain("interval '5 seconds'"); expect(sqlText()).toContain('clock_timestamp()');
  });
  it('restore fails closed after its DB deadline and never changes read state', async () => {
    state.execute.mockResolvedValue({ rows: [] }); await expect(restoreNotification(88, 1, uuid)).rejects.toThrow('撤銷期限已過'); expect(sqlText()).toContain('clock_timestamp() <= "memberUndoUntil"'); expect(sqlText()).not.toContain('"isRead"=');
  });
  it('visibility requires same operation and does not leak another notification', async () => {
    state.execute.mockResolvedValue({ rows: [] }); await expect(notificationVisibilityStatus(88, 1, uuid)).rejects.toThrow('通知不存在');
    expect(sqlText()).toContain('"userId"='); expect(sqlText()).toContain('"memberHideOperationId"=');
  });
  it('mark all read selects only visible current unread IDs in one statement', async () => {
    state.execute.mockResolvedValue({ rows: [{ updatedCount: 4 }] }); expect(await markAllVisibleRead(88)).toEqual({ success: true, updatedCount: 4 }); expect(state.execute).toHaveBeenCalledTimes(1); expect(sqlText()).toContain('candidates AS MATERIALIZED'); expect(sqlText()).toContain('n.id=c.id'); expect(sqlText()).toContain('"memberHiddenAt" IS NULL');
  });
});
