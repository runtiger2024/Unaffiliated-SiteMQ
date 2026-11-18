import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createNotificationController, type NotificationApi, type NotificationRow } from '../client/src/pages/dashboard/v402WN/controller';
import { getWebSession, resetWebSession } from '../client/src/lib/v402W0/session';
const row = (id = 1, isRead = false): NotificationRow => ({ id, title: `通知${id}`, message: '本機虛構通知', type: 'PACKAGE', isRead, link: '/dashboard/packages', createdAt: new Date('2026-11-18T00:00:00Z'), visibilityRevision: 0 });
const page = (data = [row()], extra = {}) => ({ data, items: data, total: 57, unread: 57, page: 1, limit: 20, hasMore: false, nextCursor: null, ...extra });
const uuid = '12345678-1234-4234-8234-123456789abc';
const uuid2 = '12345678-1234-4234-8234-123456789abd';
const visibility = (extra: Partial<Awaited<ReturnType<NotificationApi['visibilityStatus']>>> = {}): Awaited<ReturnType<NotificationApi['visibilityStatus']>> => ({ hidden: true, keyMatches: true, canRestore: true, undoUntil: new Date('2026-11-18T00:00:03Z'), revision: 1, operationKind: 'notification_visibility', state: 'confirmed', confirmedAction: 'hide', restoreProofAvailable: false, status: 'hidden', ...extra });
const deferred = <T,>() => { let resolve!: (v: T) => void; let reject!: (v: unknown) => void; const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; }); return { promise, resolve, reject }; };
function fixture() {
  let time = Date.parse('2026-11-18T00:00:00Z');
  const hiddenIds = new Set<number>();
  const api: NotificationApi = { list: vi.fn().mockImplementation(async () => page([row()].filter(n => !hiddenIds.has(n.id)))), markRead: vi.fn().mockResolvedValue({ success: true }), markAllRead: vi.fn().mockResolvedValue({ success: true, updatedCount: 57 }), hide: vi.fn().mockImplementation(async input => { hiddenIds.add(input.id); return { success: true, hidden: true, operationId: input.operationId, undoUntil: new Date(time + 5000), revision: (input.expectedVisibilityRevision ?? 0) + 1 }; }), restore: vi.fn().mockImplementation(async input => { hiddenIds.delete(input.id); return { success: true, restored: true, revision: (input.hiddenRevision ?? 1) + 1 }; }), visibilityStatus: vi.fn().mockImplementation(async input => { hiddenIds.add(input.id); return visibility({ undoUntil: new Date(time + 3000) }); }), refreshCounts: vi.fn().mockResolvedValue(undefined) };
  const navigate = vi.fn(); const makeUuid = vi.fn().mockReturnValue(uuid);
  const controller = createNotificationController(getWebSession(), api, { uuid: makeUuid, now: () => time, navigate });
  return { controller, api, navigate, makeUuid, advance: (ms: number) => { time += ms; controller.tick(); } };
}
beforeEach(async () => { await resetWebSession(11); });
describe('WN notification controller actual router DTO flow', () => {
  it('full本人 server unread/filter/cursor query, no local subset or id maximum', async () => { const h = fixture(); await h.controller.first(); expect(h.api.list).toHaveBeenLastCalledWith({ page: 1, limit: 20, readState: 'all', scope: `wn:11:${getWebSession().epoch}` }); h.controller.setFilter('unread'); await Promise.resolve(); expect(h.api.list).toHaveBeenLastCalledWith(expect.objectContaining({ readState: 'unread', page: 1 })); expect(h.controller.queryKey()).toContain('created_desc_id_desc'); });
  it('list success zero is confirmed, invalid DTO never becomes fake zero', async () => { const h = fixture(); vi.mocked(h.api.list).mockResolvedValueOnce(page([], { total: 0, unread: 0 })); await h.controller.first(); expect(h.controller.snapshot().confirmed).toBe(true); vi.mocked(h.api.list).mockResolvedValueOnce({} as any); await h.controller.read(); expect(h.controller.snapshot().readError).toBe('unavailable'); expect(h.controller.snapshot().total).toBe(0); });
  it('mark all displays actual 57 and retains operation-time new unread row from real reread', async () => { const h = fixture(); await h.controller.first(); vi.mocked(h.api.list).mockResolvedValueOnce(page([row(99)], { unread: 1 })); await h.controller.markAll(); expect(h.api.markAllRead).toHaveBeenCalledWith(); expect(h.controller.snapshot().feedback).toContain('57'); expect(h.controller.snapshot().rows[0].isRead).toBe(false); expect(h.controller.snapshot().unread).toBe(1); });
  it('zero actual bulk updates is success without global unread reset', async () => { const h = fixture(); vi.mocked(h.api.markAllRead).mockResolvedValue({ success: true, updatedCount: 0 }); await h.controller.markAll(); expect(h.controller.snapshot().feedback).toContain('本次沒有需要更新'); expect(h.controller.snapshot().unread).toBe(57); });
  it('bulk false/old DTO locks unknown, never estimates count or maps isRead', async () => { const h = fixture(); await h.controller.first(); vi.mocked(h.api.markAllRead).mockResolvedValue({ success: true } as any); await h.controller.markAll(); expect(h.controller.snapshot().unknownRead).toBe(true); expect(h.controller.snapshot().rows[0].isRead).toBe(false); await h.controller.markAll(); expect(h.api.markAllRead).toHaveBeenCalledOnce(); });
  it('confirmed bulk retains N when refresh fails; read retry never writes', async () => { const h = fixture(); await h.controller.first(); vi.mocked(h.api.list).mockRejectedValueOnce(new Error('raw SQL secret')); await h.controller.markAll(); expect(h.controller.snapshot().feedback).toContain('57'); expect(h.controller.snapshot().feedback).toContain('待更新'); await h.controller.retryRead(); expect(h.api.markAllRead).toHaveBeenCalledOnce(); });
  it('synchronous bulk double click is single flight', async () => { const h = fixture(); const d = deferred<any>(); vi.mocked(h.api.markAllRead).mockReturnValue(d.promise); const one = h.controller.markAll(); const two = h.controller.markAll(); expect(h.api.markAllRead).toHaveBeenCalledOnce(); d.resolve({ success: true, updatedCount: 1 }); await Promise.all([one, two]); });
  it('single read confirmation and refresh precede safe navigation', async () => { const h = fixture(); const d = deferred<any>(); vi.mocked(h.api.markRead).mockReturnValue(d.promise); const action = h.controller.open(row()); expect(h.navigate).not.toHaveBeenCalled(); d.resolve({ success: true }); await action; expect(h.api.refreshCounts).toHaveBeenCalledOnce(); expect(h.navigate).toHaveBeenCalledWith('/dashboard/packages'); });
  it('single rejected/invalid DTO and unsafe destination never navigate', async () => { const h = fixture(); vi.mocked(h.api.markRead).mockResolvedValueOnce({ success: false } as any); await h.controller.open(row()); expect(h.navigate).not.toHaveBeenCalled(); const second = fixture(); await second.controller.open({ ...row(1, true), link: '//evil.invalid' }); expect(second.navigate).not.toHaveBeenCalled(); });
  it('hide only after confirmed result; no markRead or navigation, fixed DB deadline', async () => { const h = fixture(); await h.controller.first(); const d = deferred<any>(); vi.mocked(h.api.hide).mockReturnValueOnce(d.promise); const action = h.controller.hide(row()); expect(h.controller.snapshot().rows).toHaveLength(1); vi.mocked(h.api.list).mockResolvedValueOnce(page([])); d.resolve({ success: true, hidden: true, operationId: uuid, undoUntil: new Date('2026-11-18T00:00:05Z'), revision: 1 }); await action; expect(h.controller.snapshot().rows).toHaveLength(0); expect(h.api.markRead).not.toHaveBeenCalled(); expect(h.navigate).not.toHaveBeenCalled(); h.advance(5000); await h.controller.restore(1); expect(h.api.restore).not.toHaveBeenCalled(); expect(h.controller.snapshot().undos[0].phase).toBe('expired'); });
  it('confirmed hide remains hidden when badge/list reread fails', async () => { const h = fixture(); await h.controller.first(); vi.mocked(h.api.list).mockRejectedValueOnce(new Error('list')); vi.mocked(h.api.refreshCounts).mockRejectedValueOnce(new Error('counts')); await h.controller.hide(row()); expect(h.controller.snapshot().rows).toHaveLength(0); expect(h.controller.snapshot().feedback).toContain('通知已隱藏'); expect(h.controller.snapshot().feedback).toContain('待更新'); });
  it('explicit hide conflict leaves row and original unread untouched', async () => { const h = fixture(); await h.controller.first(); vi.mocked(h.api.hide).mockRejectedValueOnce({ data: { code: 'CONFLICT' }, message: 'secret' }); await h.controller.hide(row()); expect(h.controller.snapshot().rows[0].isRead).toBe(false); expect(h.controller.snapshot().undos).toHaveLength(0); expect(h.controller.snapshot().interactionError).not.toContain('secret'); });
  it('unknown hide checks original key only; repeated click never produces another hide', async () => { const h = fixture(); await h.controller.first(); vi.mocked(h.api.hide).mockRejectedValueOnce(new Error('timeout')); await h.controller.hide(row()); expect(h.controller.snapshot().rows).toHaveLength(1); await h.controller.hide(row()); expect(h.api.hide).toHaveBeenCalledOnce(); await h.controller.confirm(1); expect(h.api.visibilityStatus).toHaveBeenCalledWith({ id: 1, operationId: uuid }); expect(h.controller.snapshot().rows).toHaveLength(0); expect(h.controller.snapshot().undos[0].deadline).toBe(Date.parse('2026-11-18T00:00:03Z')); });
  it('visible status after hide timeout remains unknown, never claims not sent', async () => { const h = fixture(); vi.mocked(h.api.hide).mockRejectedValueOnce(new Error('timeout')); await h.controller.hide(row()); vi.mocked(h.api.visibilityStatus).mockResolvedValueOnce(visibility({ hidden: false, keyMatches: false, canRestore: false, undoUntil: null, revision: 0, state: 'unknown', confirmedAction: null, status: 'unknown' })); await h.controller.confirm(1); expect(h.controller.snapshot().undos[0].phase).toBe('hide_unknown'); expect(h.controller.snapshot().feedback).toContain('目前可見'); });
  it('expired status never opens fresh five seconds', async () => { const h = fixture(); vi.mocked(h.api.hide).mockRejectedValueOnce(new Error('timeout')); await h.controller.hide(row()); vi.mocked(h.api.visibilityStatus).mockResolvedValueOnce(visibility({ canRestore: false, undoUntil: new Date('2026-11-18T00:00:00Z') })); vi.mocked(h.api.list).mockResolvedValueOnce(page([])); await h.controller.confirm(1); expect(h.controller.snapshot().undos[0].phase).toBe('expired'); await h.controller.restore(1); expect(h.api.restore).not.toHaveBeenCalled(); });
  it('two successful hides preserve two distinct windows', async () => { const h = fixture(); await h.controller.hide(row(1)); h.makeUuid.mockReturnValue(uuid2); vi.mocked(h.api.hide).mockResolvedValueOnce({ success: true, hidden: true, operationId: uuid2, undoUntil: new Date('2026-11-18T00:00:04Z'), revision: 1 }); await h.controller.hide(row(2)); expect(h.controller.snapshot().undos).toHaveLength(2); expect(h.controller.snapshot().undos.map(e => e.operationId)).toEqual([uuid, uuid2]); });
  it('restore only reads current DB isRead; it does not reinsert old unread snapshot', async () => { const h = fixture(); await h.controller.hide(row()); vi.mocked(h.api.list).mockResolvedValueOnce(page([row(1, true)], { unread: 0 })); await h.controller.restore(1); expect(h.api.restore).toHaveBeenCalledWith({ id: 1, operationId: uuid, hiddenRevision: 1 }); expect(h.controller.snapshot().rows[0].isRead).toBe(true); expect(h.controller.snapshot().undos).toHaveLength(0); });
  it('restore timeout remains unknown even when original-key readonly status is visible', async () => { const h = fixture(); await h.controller.hide(row()); vi.mocked(h.api.restore).mockRejectedValueOnce(new Error('timeout')); await h.controller.restore(1); expect(h.controller.snapshot().undos[0].phase).toBe('restore_unknown'); vi.mocked(h.api.visibilityStatus).mockResolvedValueOnce(visibility({ hidden: false, keyMatches: false, canRestore: false, undoUntil: null, revision: 2, state: 'unknown', confirmedAction: null, status: 'unknown' })); await h.controller.confirm(1); expect(h.controller.snapshot().undos[0].phase).toBe('restore_unknown'); expect(h.api.restore).toHaveBeenCalledOnce(); expect(h.api.visibilityStatus).toHaveBeenCalledWith({ id: 1, operationId: uuid }); expect(h.controller.snapshot().feedback).not.toContain('已撤銷'); });
  it('cursor page failure preserves rows/cursor and retries exact next cursor', async () => { const h = fixture(); vi.mocked(h.api.list).mockResolvedValueOnce(page([row()], { hasMore: true, nextCursor: 'opaque-next' })); await h.controller.first(); vi.mocked(h.api.list).mockRejectedValueOnce(new Error('failure')); await h.controller.next(); expect(h.controller.snapshot().rows[0].id).toBe(1); expect(h.controller.snapshot().cursor).toBeUndefined(); expect(h.controller.snapshot().readPhase).toBe('page'); vi.mocked(h.api.list).mockResolvedValueOnce(page([row(2)])); await h.controller.retryRead(); expect(h.api.list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'opaque-next', page: 1 })); expect(h.controller.snapshot().previous).toEqual([undefined]); });
  it('filter newer result rejects old response, error and finally', async () => { const h = fixture(); const d = deferred<any>(); vi.mocked(h.api.list).mockReturnValueOnce(d.promise).mockResolvedValueOnce(page([row(2)])); const old = h.controller.first(); h.controller.setFilter('unread'); await Promise.resolve(); d.resolve(page([row(1)])); await old; expect(h.controller.snapshot().filter).toBe('unread'); expect(h.controller.snapshot().rows[0].id).toBe(2); expect(h.controller.snapshot().readPending).toBe(false); });
  it('pre-mutation delayed list cannot revive confirmed hidden row', async () => { const h = fixture(); await h.controller.first(); const d = deferred<any>(); vi.mocked(h.api.list).mockReturnValueOnce(d.promise); const old = h.controller.read(); await h.controller.hide(row()); d.resolve(page([row()])); await old; expect(h.controller.snapshot().rows).toHaveLength(0); });
  it('forbidden read clears confirmed contents and fetched time', async () => { const h = fixture(); await h.controller.first(); vi.mocked(h.api.list).mockRejectedValueOnce({ status: 403 }); await h.controller.read(); expect(h.controller.snapshot().rows).toHaveLength(0); expect(h.controller.snapshot().confirmed).toBe(false); expect(h.controller.snapshot().lastFetchedAt).toBeNull(); });
  it.each(['hide', 'markAll', 'open'] as const)('A delayed %s never refreshes or navigates B', async method => { const h = fixture(); const d = deferred<any>(); if (method === 'hide') vi.mocked(h.api.hide).mockReturnValueOnce(d.promise); if (method === 'markAll') vi.mocked(h.api.markAllRead).mockReturnValueOnce(d.promise); if (method === 'open') vi.mocked(h.api.markRead).mockReturnValueOnce(d.promise); const action = method === 'markAll' ? h.controller.markAll() : method === 'hide' ? h.controller.hide(row()) : h.controller.open(row()); await resetWebSession(22); h.controller.invalidate(); d.resolve({ success: true, updatedCount: 57, hidden: true, operationId: uuid, undoUntil: new Date('2026-11-18T00:00:05Z'), revision: 1 }); await action; expect(h.api.list).not.toHaveBeenCalled(); expect(h.api.refreshCounts).not.toHaveBeenCalled(); expect(h.navigate).not.toHaveBeenCalled(); expect(h.controller.snapshot().undos).toHaveLength(0); });
  it('late lookup and invalidated stale handler cannot dispatch for B', async () => { const h = fixture(); vi.mocked(h.api.hide).mockRejectedValueOnce(new Error()); await h.controller.hide(row()); const d = deferred<any>(); vi.mocked(h.api.visibilityStatus).mockReturnValueOnce(d.promise); const action = h.controller.confirm(1); await resetWebSession(22); h.controller.invalidate(); d.resolve({ hidden: true, canRestore: true, undoUntil: new Date('2026-11-18T00:00:05Z'), revision: 1 }); await action; await h.controller.hide(row()); await h.controller.markAll(); expect(h.api.hide).toHaveBeenCalledOnce(); expect(h.api.markAllRead).not.toHaveBeenCalled(); expect(h.controller.snapshot().feedback).toBeNull(); });
});

describe('WN additional visibility and authorization regressions', () => {
  it('a fresh current server-visible row after another-device restore is authoritative', async () => { const h = fixture(); await h.controller.hide(row()); vi.mocked(h.api.list).mockResolvedValueOnce(page([row(1, true)])); await h.controller.first(); expect(h.controller.snapshot().rows[0].isRead).toBe(true); expect(h.controller.snapshot().undos).toHaveLength(0); });
  it('unknown status error keeps original attempt and retry does not write', async () => { const h = fixture(); vi.mocked(h.api.hide).mockRejectedValueOnce(new Error()); await h.controller.hide(row()); vi.mocked(h.api.visibilityStatus).mockRejectedValueOnce(new Error('secret')); await h.controller.confirm(1); expect(h.controller.snapshot().undos[0].operationId).toBe(uuid); expect(h.controller.snapshot().undos[0].phase).toBe('hide_unknown'); expect(h.controller.snapshot().interactionError).not.toContain('secret'); expect(h.api.hide).toHaveBeenCalledOnce(); });
  it('forbidden reread also removes undo titles and operation capabilities', async () => { const h = fixture(); await h.controller.hide(row()); vi.mocked(h.api.list).mockRejectedValueOnce({ status: 403 }); await h.controller.first(); expect(h.controller.snapshot().undos).toHaveLength(0); expect(h.controller.snapshot().rows).toHaveLength(0); });
  it('invalid UUID fails before dispatch with safe not-sent feedback', async () => { const h = fixture(); h.makeUuid.mockReturnValue('bad'); await h.controller.hide(row()); expect(h.api.hide).not.toHaveBeenCalled(); expect(h.controller.snapshot().interactionError).toContain('尚未送出'); });
});

describe('WN closure exact revision and original-key receipt guards', () => {
  it('hide sends the current listed revision rather than a stale caller row', async () => {
    const h = fixture(); vi.mocked(h.api.list).mockResolvedValueOnce(page([{ ...row(), visibilityRevision: 8 }]));
    await h.controller.first(); await h.controller.hide(row());
    expect(h.api.hide).toHaveBeenCalledWith({ id: 1, operationId: uuid, expectedVisibilityRevision: 8 });
    expect(h.controller.snapshot().undos[0].revision).toBe(9);
    await h.controller.restore(1);
    expect(h.api.restore).toHaveBeenCalledWith({ id: 1, operationId: uuid, hiddenRevision: 9 });
  });
  it.each([undefined, -1, 0.5, 2147483647, Number.NaN])('missing/invalid list revision %s blocks before UUID or write', async visibilityRevision => {
    const h = fixture(); await h.controller.hide({ ...row(), visibilityRevision });
    expect(h.api.hide).not.toHaveBeenCalled(); expect(h.makeUuid).not.toHaveBeenCalled();
    expect(h.controller.snapshot().interactionError).toContain('先重新整理');
  });
  it.each([{ keyMatches: false }, { state: 'unknown' as const }, { confirmedAction: null }])('canRestore alone cannot prove original hide %j', async evidence => {
    const h = fixture(); vi.mocked(h.api.hide).mockRejectedValueOnce(new Error('timeout')); await h.controller.hide(row());
    vi.mocked(h.api.visibilityStatus).mockResolvedValueOnce(visibility(evidence)); await h.controller.confirm(1);
    expect(h.controller.snapshot().undos[0].phase).toBe('hide_unknown');
    await h.controller.hide(row()); await h.controller.restore(1);
    expect(h.api.hide).toHaveBeenCalledOnce(); expect(h.api.restore).not.toHaveBeenCalled();
    expect(h.api.visibilityStatus).toHaveBeenCalledWith({ id: 1, operationId: uuid });
    expect(h.controller.snapshot().feedback).not.toContain('通知目前已隱藏');
  });
  it('expired original key proves hide even with canRestore false and never sends another write', async () => {
    const h = fixture(); vi.mocked(h.api.hide).mockRejectedValueOnce(new Error('timeout')); await h.controller.hide(row()); h.advance(6000);
    vi.mocked(h.api.list).mockResolvedValue(page([]));
    vi.mocked(h.api.visibilityStatus).mockResolvedValueOnce(visibility({ canRestore: false })); await h.controller.confirm(1);
    expect(h.controller.snapshot().undos[0]).toMatchObject({ phase: 'expired', operationId: uuid, revision: 1 });
    expect(h.controller.snapshot().undos[0].deadline).toBe(Date.parse('2026-11-18T00:00:03Z'));
    await h.controller.hide(row()); await h.controller.restore(1); await h.controller.confirm(1);
    expect(h.api.hide).toHaveBeenCalledOnce(); expect(h.api.restore).not.toHaveBeenCalled(); expect(h.api.visibilityStatus).toHaveBeenCalledOnce();
  });
  it('same-key hide evidence never downgrades restore_unknown to a retryable hidden state', async () => {
    const h = fixture(); await h.controller.hide(row()); vi.mocked(h.api.restore).mockRejectedValueOnce(new Error('timeout')); await h.controller.restore(1);
    await h.controller.confirm(1); expect(h.controller.snapshot().undos[0].phase).toBe('restore_unknown');
    await h.controller.restore(1); h.advance(6000); await h.controller.confirm(1); await h.controller.restore(1);
    expect(h.controller.snapshot().undos[0].phase).toBe('restore_unknown'); expect(h.api.restore).toHaveBeenCalledOnce();
    expect(h.api.visibilityStatus).toHaveBeenNthCalledWith(1, { id: 1, operationId: uuid });
    expect(h.api.visibilityStatus).toHaveBeenNthCalledWith(2, { id: 1, operationId: uuid });
  });
  it('visible fresh list and repeated visible GET retain restore_unknown without fake restore success', async () => {
    const h = fixture(); await h.controller.hide(row()); vi.mocked(h.api.restore).mockRejectedValueOnce(new Error('timeout')); await h.controller.restore(1);
    vi.mocked(h.api.list).mockResolvedValue(page([{ ...row(1, true), visibilityRevision: 2 }]));
    vi.mocked(h.api.visibilityStatus).mockResolvedValue(visibility({ hidden: false, keyMatches: false, canRestore: false, undoUntil: null, revision: 2, state: 'unknown', confirmedAction: null, status: 'unknown' }));
    await h.controller.first(); await h.controller.confirm(1); await h.controller.confirm(1); await h.controller.hide(row()); await h.controller.restore(1);
    expect(h.controller.snapshot().rows[0].isRead).toBe(true); expect(h.controller.snapshot().undos[0].phase).toBe('restore_unknown');
    expect(h.api.hide).toHaveBeenCalledOnce(); expect(h.api.restore).toHaveBeenCalledOnce(); expect(h.api.visibilityStatus).toHaveBeenCalledTimes(2);
    expect(h.controller.snapshot().feedback).toContain('本次操作結果仍未確認'); expect(h.controller.snapshot().feedback).not.toContain('已撤銷');
  });
  it('a malformed successful hide revision stays unknown and cannot restore', async () => {
    const h = fixture(); vi.mocked(h.api.hide).mockResolvedValueOnce({ success: true, hidden: true, operationId: uuid, undoUntil: new Date('2026-11-18T00:00:05Z'), revision: 99 });
    await h.controller.hide(row()); await h.controller.restore(1);
    expect(h.controller.snapshot().undos[0].phase).toBe('hide_unknown'); expect(h.api.restore).not.toHaveBeenCalled();
  });
  it('a malformed successful restore revision remains unknown and is not resent', async () => {
    const h = fixture(); await h.controller.hide(row()); vi.mocked(h.api.restore).mockResolvedValueOnce({ success: true, restored: true, revision: 99 });
    await h.controller.restore(1); await h.controller.restore(1);
    expect(h.controller.snapshot().undos[0].phase).toBe('restore_unknown'); expect(h.api.restore).toHaveBeenCalledOnce();
  });
});

describe('WN closure authoritative listed revision', () => {
  it('a current row missing revision never falls back to a stale handler revision', async () => {
    const h = fixture(); vi.mocked(h.api.list).mockResolvedValueOnce(page([{ ...row(), visibilityRevision: undefined }]));
    await h.controller.first(); await h.controller.hide({ ...row(), visibilityRevision: 2 });
    expect(h.api.hide).not.toHaveBeenCalled(); expect(h.makeUuid).not.toHaveBeenCalled();
    expect(h.controller.snapshot().interactionError).toContain('先重新整理');
  });
});

describe('WN explicit first-page cursor and same-page refresh regressions', () => {
  it('next 503 retains page 1, retry reaches page 2, then previous requests no cursor and returns 8101', async () => {
    const h = fixture(); let failNext = true;
    vi.mocked(h.api.list).mockImplementation(async input => {
      if (input.cursor === 'WN_SHARED_OPAQUE_NEXT') {
        if (failNext) { failNext = false; throw { status: 503 }; }
        return page([row(8102)]);
      }
      return page([row(8101)], { hasMore: true, nextCursor: 'WN_SHARED_OPAQUE_NEXT' });
    });
    const firstInput = { page: 1, limit: 20, readState: 'all', scope: `wn:11:${getWebSession().epoch}` };
    expect(await h.controller.first()).toBe(true);
    expect(await h.controller.next()).toBe(false);
    expect(h.api.list).toHaveBeenLastCalledWith({ ...firstInput, cursor: 'WN_SHARED_OPAQUE_NEXT' });
    expect(h.controller.snapshot()).toMatchObject({ rows: [expect.objectContaining({ id: 8101 })], cursor: undefined, previous: [], readError: 'unavailable' });
    expect(await h.controller.retryRead()).toBe(true);
    expect(h.api.list).toHaveBeenLastCalledWith({ ...firstInput, cursor: 'WN_SHARED_OPAQUE_NEXT' });
    expect(h.controller.snapshot()).toMatchObject({ rows: [expect.objectContaining({ id: 8102 })], cursor: 'WN_SHARED_OPAQUE_NEXT', previous: [undefined], readError: null });
    expect(await h.controller.previous()).toBe(true);
    expect(h.api.list).toHaveBeenLastCalledWith(firstInput);
    expect(vi.mocked(h.api.list).mock.calls[3][0]).not.toHaveProperty('cursor');
    expect(h.controller.snapshot()).toMatchObject({ rows: [expect.objectContaining({ id: 8101 })], cursor: undefined, previous: [], readError: null });
    expect(JSON.parse(h.controller.queryKey()).at(-1)).toBe(1);
    expect(h.api.list).toHaveBeenCalledTimes(4);
    expect(h.api.markRead).not.toHaveBeenCalled(); expect(h.api.markAllRead).not.toHaveBeenCalled();
    expect(h.api.hide).not.toHaveBeenCalled(); expect(h.api.restore).not.toHaveBeenCalled();
  });

  it('first from page 2 requests page 1 without cursor and resets history', async () => {
    const h = fixture();
    vi.mocked(h.api.list).mockImplementation(async input => input.cursor === 'WN_SHARED_OPAQUE_NEXT' ? page([row(8102)]) : page([row(8101)], { hasMore: true, nextCursor: 'WN_SHARED_OPAQUE_NEXT' }));
    await h.controller.first(); await h.controller.next();
    expect(h.controller.snapshot().rows[0].id).toBe(8102);
    expect(await h.controller.first()).toBe(true);
    expect(h.api.list).toHaveBeenLastCalledWith({ page: 1, limit: 20, readState: 'all', scope: `wn:11:${getWebSession().epoch}` });
    expect(h.controller.snapshot()).toMatchObject({ rows: [expect.objectContaining({ id: 8101 })], cursor: undefined, previous: [] });
    expect(JSON.parse(h.controller.queryKey()).at(-1)).toBe(1);
  });

  it('failed first retains page 2 and retry keeps its explicit no-cursor first-page target', async () => {
    const h = fixture();
    vi.mocked(h.api.list).mockImplementation(async input => input.cursor === 'WN_SHARED_OPAQUE_NEXT' ? page([row(8102)]) : page([row(8101)], { hasMore: true, nextCursor: 'WN_SHARED_OPAQUE_NEXT' }));
    await h.controller.first(); await h.controller.next();
    const before = h.controller.snapshot();
    vi.mocked(h.api.list).mockRejectedValueOnce({ status: 503 });
    expect(await h.controller.first()).toBe(false);
    expect(h.api.list).toHaveBeenLastCalledWith({ page: 1, limit: 20, readState: 'all', scope: `wn:11:${getWebSession().epoch}` });
    expect(h.controller.snapshot().rows).toBe(before.rows);
    expect(h.controller.snapshot()).toMatchObject({ cursor: 'WN_SHARED_OPAQUE_NEXT', previous: [undefined], readError: 'unavailable', lastFetchedAt: before.lastFetchedAt });
    expect(JSON.parse(h.controller.queryKey()).at(-1)).toBe(2);
    expect(await h.controller.retryRead()).toBe(true);
    expect(h.api.list).toHaveBeenLastCalledWith({ page: 1, limit: 20, readState: 'all', scope: `wn:11:${getWebSession().epoch}` });
    expect(h.controller.snapshot()).toMatchObject({ rows: [expect.objectContaining({ id: 8101 })], cursor: undefined, previous: [], readError: null });
    expect(JSON.parse(h.controller.queryKey()).at(-1)).toBe(1);
  });

  it('zero-argument read refreshes page 2, retains it on 503, and retries the same cursor', async () => {
    const h = fixture();
    vi.mocked(h.api.list).mockImplementation(async input => input.cursor === 'WN_SHARED_OPAQUE_NEXT' ? page([row(8102)]) : page([row(8101)], { hasMore: true, nextCursor: 'WN_SHARED_OPAQUE_NEXT' }));
    await h.controller.first(); await h.controller.next();
    const page2Input = { page: 1, limit: 20, readState: 'all', scope: `wn:11:${getWebSession().epoch}`, cursor: 'WN_SHARED_OPAQUE_NEXT' };
    expect(await h.controller.read()).toBe(true);
    expect(h.api.list).toHaveBeenLastCalledWith(page2Input);
    const before = h.controller.snapshot();
    vi.mocked(h.api.list).mockRejectedValueOnce({ status: 503 });
    expect(await h.controller.read()).toBe(false);
    expect(h.api.list).toHaveBeenLastCalledWith(page2Input);
    expect(h.controller.snapshot().rows).toBe(before.rows);
    expect(h.controller.snapshot()).toMatchObject({ cursor: 'WN_SHARED_OPAQUE_NEXT', previous: [undefined], readError: 'unavailable', lastFetchedAt: before.lastFetchedAt });
    expect(await h.controller.retryRead()).toBe(true);
    expect(h.api.list).toHaveBeenLastCalledWith(page2Input);
    expect(h.controller.snapshot()).toMatchObject({ rows: [expect.objectContaining({ id: 8102 })], cursor: 'WN_SHARED_OPAQUE_NEXT', previous: [undefined], readError: null });
    expect(JSON.parse(h.controller.queryKey()).at(-1)).toBe(2);
  });

  it('read with one explicit undefined cursor is not a zero-argument current-page refresh', async () => {
    const h = fixture();
    vi.mocked(h.api.list).mockImplementation(async input => input.cursor === 'WN_SHARED_OPAQUE_NEXT' ? page([row(8102)]) : page([row(8101)], { hasMore: true, nextCursor: 'WN_SHARED_OPAQUE_NEXT' }));
    await h.controller.first(); await h.controller.next();
    expect(await h.controller.read(undefined)).toBe(true);
    expect(h.api.list).toHaveBeenLastCalledWith({ page: 1, limit: 20, readState: 'all', scope: `wn:11:${getWebSession().epoch}` });
    expect(h.controller.snapshot().rows.map(item => item.id)).toEqual([8101]);
    expect(h.controller.snapshot().cursor).toBeUndefined();
  });
});
