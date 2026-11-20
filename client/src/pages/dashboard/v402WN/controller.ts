import { readOriginalReceipt } from "@/hooks/useAutomaticReconciliation";
import type { inferRouterInputs, inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '../../../../../server/routers';
import { failureKind, recoveryMessage, type FailureKind } from '@/lib/operationFeedback';
import { isCurrentWebSession, type WebSession } from '@/lib/v402W0/session';
import { notificationDestination } from '@/lib/notificationDestination';

type Inputs = inferRouterInputs<AppRouter>['notifications'];
type Outputs = inferRouterOutputs<AppRouter>['notifications'];
export type NotificationRow = Outputs['list']['data'][number];
export interface NotificationApi {
  list(input: Inputs['list']): Promise<Outputs['list']>;
  markRead(input: Inputs['markRead']): Promise<Outputs['markRead']>;
  markAllRead(): Promise<Outputs['markAllRead']>;
  hide(input: Inputs['hide']): Promise<Outputs['hide']>;
  restore(input: Inputs['restore']): Promise<Outputs['restore']>;
  visibilityStatus(input: Inputs['visibilityStatus']): Promise<Outputs['visibilityStatus']>;
  refreshCounts(): Promise<unknown>;
}
export type UndoEntry = { id: number; operationId: string; title: string; phase: 'hidden' | 'hide_unknown' | 'restore_unknown' | 'expired'; deadline: number | null; revision: number | null };
export interface NotificationState {
  rows: NotificationRow[]; confirmed: boolean; total: number | null; unread: number | null;
  filter: 'all' | 'unread'; cursor: string | undefined; previous: (string | undefined)[];
  hasMore: boolean; nextCursor: string | null; readPending: boolean; readPhase: 'initial' | 'refresh' | 'page' | 'ready';
  readError: FailureKind | null; lastFetchedAt: string | null; busy: boolean;
  feedback: string | null; interactionError: string | null; unknownRead: boolean; undos: UndoEntry[];
}
const initial = (): NotificationState => ({ rows: [], confirmed: false, total: null, unread: null, filter: 'all', cursor: undefined, previous: [], hasMore: false, nextCursor: null, readPending: false, readPhase: 'initial', readError: null, lastFetchedAt: null, busy: false, feedback: null, interactionError: null, unknownRead: false, undos: [] });
const dateMs = (value: unknown): number | null => {
  if (!(value instanceof Date) && typeof value !== 'string') return null;
  const result = new Date(value).getTime(); return Number.isFinite(result) ? result : null;
};
/** Owns only page memory. DTOs are inferred from the actual router; no backend, retry queue or persistent payload. */
export function createNotificationController(scope: WebSession, api: NotificationApi, options: { isCurrent?: () => boolean; uuid?: () => string; now?: () => number; navigate?: (path: string) => void } = {}) {
  const now = options.now ?? Date.now;
  const uuid = options.uuid ?? (() => globalThis.crypto.randomUUID());
  const listeners = new Set<() => void>(); let state = initial(); let alive = true;
  let readTurn = 0; let writeLock = false; let lookupLock = false;
  let retryTarget: { cursor: string | undefined; direction: 'same' | 'next' | 'previous' | 'first' } | null = null;
  const hidden = new Set<number>();
  const current = () => alive && scope.accountId !== null && (options.isCurrent?.() ?? isCurrentWebSession(scope));
  const publish = (patch: Partial<NotificationState>) => { if (current()) { state = { ...state, ...patch }; listeners.forEach(fn => fn()); } };
  const updateUndo = (entry: UndoEntry) => publish({ undos: [...state.undos.filter(row => row.id !== entry.id), entry] });
  const safeError = (error: unknown) => recoveryMessage(failureKind(error), 'initial', '通知');
  const blocked = () => writeLock || lookupLock || state.unknownRead || ['unauthenticated', 'forbidden', 'not_found'].includes(state.readError ?? '');
  function beginWrite() {
    if (!current() || blocked()) return false;
    writeLock = true; ++readTurn; publish({ busy: true, readPending: false, interactionError: null, feedback: null }); return true;
  }
  function endWrite() { writeLock = false; publish({ busy: false }); }
  async function read(...args: [cursor?: string, direction?: 'same' | 'next' | 'previous' | 'first']) {
    let [cursor, direction = 'same'] = args;
    if (args.length === 0) cursor = state.cursor;
    if (!current() || (state.readPending && direction === 'same')) return false;
    const turn = ++readTurn; const filter = state.filter;
    const phase = direction === 'next' || direction === 'previous' ? 'page' : state.confirmed ? 'refresh' : 'initial';
    retryTarget = { cursor, direction }; publish({ readPending: true, readPhase: phase, readError: null });
    try {
      const result = await api.list({ page: 1, limit: 20, readState: filter, ...(cursor ? { cursor } : {}), scope: `wn:${scope.accountId}:${scope.epoch}` });
      if (!current() || turn !== readTurn || filter !== state.filter) return false;
      if (!Array.isArray(result?.data) || !Number.isSafeInteger(result.total) || result.total < 0 || !Number.isSafeInteger(result.unread) || result.unread < 0 || typeof result.hasMore !== 'boolean' || (result.hasMore && typeof result.nextCursor !== 'string')) throw new Error('INVALID_NOTIFICATION_LIST');
      const previous = direction === 'first' ? [] : direction === 'next' ? [...state.previous, state.cursor] : direction === 'previous' ? state.previous.slice(0, -1) : state.previous;
      retryTarget = null;
      // This request began after the visibility write. A current server-visible row may have
      // been restored on another device; do not suppress it with a stale local hide snapshot.
      const visibleIds = new Set(result.data.map(row => row.id));
      const undos = state.undos.filter(entry => !visibleIds.has(entry.id) || ['hide_unknown', 'restore_unknown'].includes(entry.phase));
      visibleIds.forEach(id => hidden.delete(id));
      publish({ rows: result.data, undos, confirmed: true, total: result.total, unread: result.unread, cursor, previous, hasMore: result.hasMore, nextCursor: result.nextCursor, readError: null, readPending: false, readPhase: 'ready', lastFetchedAt: new Date(now()).toISOString() }); return true;
    } catch (error) {
      if (!current() || turn !== readTurn) return false;
      const kind = failureKind(error); const inaccessible = ['unauthenticated', 'forbidden', 'not_found'].includes(kind);
      if (inaccessible) hidden.clear();
      publish({ readError: kind, readPending: false, ...(inaccessible ? { rows: [], undos: [], confirmed: false, total: null, unread: null, lastFetchedAt: null } : {}) }); return false;
    }
  }
  async function refreshed(label: string) {
    if (!current()) return;
    const listOk = await read(undefined, 'first');
    if (!current()) return;
    let countsOk = true;
    try { await api.refreshCounts(); } catch { countsOk = false; }
    if (current()) publish({ feedback: listOk && countsOk ? label : `${label}；通知內容或未讀數待更新，請重新整理。` });
  }
  async function open(row: NotificationRow) {
    if (!current() || state.undos.some(entry => entry.id === row.id) || !beginWrite()) return;
    let confirmed = row.isRead;
    try {
      if (!row.isRead) { const result = await api.markRead({ id: row.id }); confirmed = result?.success === true; }
      if (!current()) return;
      if (!confirmed) { publish({ unknownRead: true, interactionError: '尚未確認已讀結果，請重新整理通知，勿重複操作。' }); return; }
      if (!row.isRead) await refreshed('通知已標示為已讀');
      if (current()) { const destination = notificationDestination(row.link); if (destination) options.navigate?.(destination); }
    } catch (error) {
      if (current()) publish({ unknownRead: failureKind(error) === 'unavailable', interactionError: failureKind(error) === 'unavailable' ? '尚未確認已讀結果，請重新整理通知，勿重複操作。' : safeError(error) });
    } finally { endWrite(); }
  }
  async function markAll() {
    if (!beginWrite()) return;
    try {
      const result = await api.markAllRead();
      if (!current()) return;
      if (result?.success !== true || !Number.isSafeInteger(result.updatedCount) || result.updatedCount < 0) { publish({ unknownRead: true, interactionError: '處理結果暫時無法確認，請重新載入通知，勿重複操作。' }); return; }
      await refreshed(result.updatedCount === 0 ? '本次沒有需要更新的通知，可能已在其他裝置閱讀' : `已將 ${result.updatedCount} 則通知標示為已讀`);
    } catch (error) {
      publish({ unknownRead: failureKind(error) === 'unavailable', interactionError: failureKind(error) === 'unavailable' ? '尚未確認全部已讀結果，請重新整理通知，勿重複操作。' : safeError(error) });
    } finally { endWrite(); }
  }
  async function hide(row: NotificationRow) {
    if (!current() || state.undos.some(entry => entry.id === row.id) || blocked()) return;
    const currentRow = state.rows.find(item => item.id === row.id) ?? row;
    const expectedVisibilityRevision = currentRow.visibilityRevision;
    if (typeof expectedVisibilityRevision !== 'number' || !Number.isSafeInteger(expectedVisibilityRevision) || expectedVisibilityRevision < 0 || expectedVisibilityRevision > 2147483646) {
      publish({ interactionError: '通知狀態待更新，請先重新整理通知。' }); return;
    }
    let operationId: string;
    try { operationId = uuid(); if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operationId)) throw new Error(); }
    catch { publish({ interactionError: '尚未送出，請重新開啟通知頁後再試。' }); return; }
    if (!beginWrite()) return;
    const entry: UndoEntry = { id: row.id, operationId, title: row.title, phase: 'hide_unknown', deadline: null, revision: null };
    try {
      const result = await api.hide({ id: row.id, operationId, expectedVisibilityRevision });
      if (!current()) return;
      const deadline = dateMs(result?.undoUntil);
      if (result?.success !== true || result.hidden !== true || result.operationId !== operationId || deadline === null || result.revision !== expectedVisibilityRevision + 1) { updateUndo(entry); publish({ interactionError: '尚未確認隱藏結果，請查看通知或重新整理，勿重複刪除。' }); return; }
      hidden.add(row.id); updateUndo({ ...entry, phase: deadline > now() ? 'hidden' : 'expired', deadline, revision: result.revision });
      publish({ rows: state.rows.filter(item => item.id !== row.id) });
      await refreshed('通知已隱藏');
    } catch (error) {
      if (failureKind(error) === 'unavailable') { updateUndo(entry); publish({ interactionError: '尚未確認隱藏結果，請查看通知或重新整理，勿重複刪除。' }); }
      else publish({ interactionError: safeError(error) });
    } finally { endWrite(); }
  }
  async function restore(id: number) {
    const entry = state.undos.find(row => row.id === id);
    if (!current() || !entry || entry.phase !== 'hidden' || entry.deadline === null || entry.deadline <= now() || entry.revision === null || !Number.isSafeInteger(entry.revision) || entry.revision < 1 || entry.revision > 2147483646 || !beginWrite()) return;
    try {
      const result = await api.restore({ id, operationId: entry.operationId, hiddenRevision: entry.revision });
      if (!current()) return;
      if (result?.success !== true || result.restored !== true || result.revision !== entry.revision + 1) { updateUndo({ ...entry, phase: 'restore_unknown' }); return; }
      hidden.delete(id); publish({ undos: state.undos.filter(row => row.id !== id) });
      // Never restore an old isRead snapshot; only fetch the current DB row.
      await refreshed('通知已撤銷隱藏');
    } catch (error) {
      if (failureKind(error) === 'unavailable') { updateUndo({ ...entry, phase: 'restore_unknown' }); publish({ interactionError: '尚未確認撤銷結果，請查看通知或重新整理，勿重複操作。' }); }
      else { updateUndo({ ...entry, phase: 'expired' }); publish({ interactionError: safeError(error) }); }
    } finally { endWrite(); }
  }
  async function confirm(id: number) {
    const entry = state.undos.find(row => row.id === id);
    if (!current() || !entry || !['hide_unknown', 'restore_unknown'].includes(entry.phase) || writeLock || lookupLock) return;
    lookupLock = true; publish({ busy: true });
    try {
      const result = await readOriginalReceipt(() => api.visibilityStatus({ id, operationId: entry.operationId }));
      if (!current()) return;
      if (typeof result?.hidden !== 'boolean' || typeof result.canRestore !== 'boolean' || !Number.isSafeInteger(result.revision)) return;
      const deadline = dateMs(result.undoUntil);
      const confirmsHide = result.hidden && result.state === 'confirmed' && result.confirmedAction === 'hide' && result.keyMatches === true && result.revision >= 1;
      if (entry.phase === 'hide_unknown' && confirmsHide) {
        hidden.add(id); publish({ rows: state.rows.filter(row => row.id !== id) });
        // Only exact original-key hide evidence confirms hide, even after expiry.
        // canRestore controls the remaining DB window, never proof of an unsent write.
        updateUndo({ ...entry, phase: result.canRestore && deadline !== null && deadline > now() ? 'hidden' : 'expired', deadline, revision: result.revision });
        await refreshed('通知目前已隱藏');
      } else {
        // This GET has no restore receipt. Visible, a different key, or even a
        // confirmed original hide cannot settle a timed-out restore or permit resend.
        if (!result.hidden) hidden.delete(id);
        await refreshed(result.hidden ? '本次操作結果仍未確認，已重新讀取通知' : '通知目前可見，本次操作結果仍未確認');
      }
    } catch { publish({ interactionError: '目前仍無法確認操作結果，請查看通知或重新整理，勿重複操作。' }); }
    finally { lookupLock = false; publish({ busy: false }); }
  }
  return {
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    snapshot: () => state,
    queryKey: () => JSON.stringify(['notifications', scope.accountId, scope.epoch, state.filter, 'created_desc_id_desc', 20, state.cursor ?? '', state.previous.length + 1]),
    read, open, hide, restore, confirm, markAll,
    retryRead: () => retryTarget ? read(retryTarget.cursor, retryTarget.direction) : read(),
    first: () => read(undefined, 'first'),
    next: () => current() && !state.readPending && state.hasMore && state.nextCursor ? read(state.nextCursor, 'next') : Promise.resolve(false),
    previous: () => current() && !state.readPending && state.previous.length ? read(state.previous[state.previous.length - 1], 'previous') : Promise.resolve(false),
    setFilter(filter: 'all' | 'unread') { if (!current() || state.filter === filter || blocked()) return; ++readTurn; retryTarget = null; publish({ filter, rows: [], confirmed: false, total: null, unread: null, cursor: undefined, previous: [], hasMore: false, nextCursor: null, readPending: false, readError: null, lastFetchedAt: null }); void read(undefined, 'first'); },
    tick() { if (current()) publish({ undos: state.undos.map(entry => entry.phase === 'hidden' && entry.deadline !== null && entry.deadline <= now() ? { ...entry, phase: 'expired' } : entry) }); },
    invalidate() { alive = false; ++readTurn; writeLock = false; lookupLock = false; hidden.clear(); state = initial(); listeners.forEach(fn => fn()); listeners.clear(); },
  };
}
export type NotificationController = ReturnType<typeof createNotificationController>;
