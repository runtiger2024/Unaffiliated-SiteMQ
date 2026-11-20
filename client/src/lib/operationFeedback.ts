import { readOriginalReceipt } from "@/hooks/useAutomaticReconciliation";
import { getWebSession, isCurrentWebSession, registerWebSessionCleaner, type WebSession } from './v402W0/session';
import { directReceiptLookupOnly, validDirectReceiptLookup, validIndexedLookup, indexedLookupOnly, sameIndexedLookup, parseReceiptIndex, mergeReceiptIndex, encodeReceiptIndex, receiptSubject, type ReceiptIndexEntry, type DirectReceiptLookup, type DirectReceiptKind, type IndexedOperationLookup } from './v402W0/receiptLookup';
export { createDirectReceiptController, validDirectReceiptLookup, directReceiptLookupOnly } from './v402W0/receiptLookup';
export type { DirectReceiptLookup, DirectReceiptKind, DirectReceiptResult, IndexedOperationLookup } from './v402W0/receiptLookup';
export type FailureKind = 'unavailable' | 'unauthenticated' | 'forbidden' | 'not_found' | 'conflict' | 'invalid';
export function failureKind(error: unknown): FailureKind {
  const e = error as { data?: { code?: string; httpStatus?: number }; status?: number; code?: string } | null;
  const code = e?.data?.code ?? e?.code; const status = e?.data?.httpStatus ?? e?.status;
  if (code === 'UNAUTHORIZED' || status === 401) return 'unauthenticated';
  if (code === 'FORBIDDEN' || status === 403) return 'forbidden';
  if (code === 'NOT_FOUND' || status === 404) return 'not_found';
  if (['CONFLICT', 'PRECONDITION_FAILED', 'PRECONDITION_REQUIRED'].includes(code ?? '') || [409, 412, 428].includes(status ?? 0)) return 'conflict';
  if (code === 'BAD_REQUEST' || status === 400) return 'invalid';
  return 'unavailable';
}
export function recoveryMessage(kind: FailureKind = 'unavailable', phase: 'initial' | 'refresh' | 'page' | 'ready' = 'initial', resource = '資料') {
  if (kind === 'unauthenticated') return '登入已失效，請重新登入後再操作。';
  if (kind === 'forbidden' || kind === 'not_found') return '目前無法存取這項資料，請返回重新確認。';
  if (kind === 'conflict') return '資料已更新，請重新讀取並再次確認。';
  if (kind === 'invalid') return '請檢查填寫內容後再試。';
  if (phase === 'refresh') return '更新暫時未完成，已保留目前內容。請重新整理。';
  if (phase === 'page') return '後續資料暫時無法取得，請重試載入更多。';
  return `暫時無法取得${resource}，請稍後再試。`;
}
export type Connectivity = 'unknown' | 'offline' | 'unavailable' | 'checking' | 'available';
let connectivity: Connectivity = 'unknown';
const connectionListeners = new Set<() => void>();
export const getConnectivity = () => connectivity;
export function subscribeConnectivity(listener: () => void) { connectionListeners.add(listener); return () => { connectionListeners.delete(listener); }; }
export function setConnectivity(next: Connectivity) { if (next !== connectivity) { connectivity = next; connectionListeners.forEach(fn => fn()); } }
/** Observe browser evidence only. No probes, no polling and no mutation replay. */
export function watchWebConnectivity() {
  if (typeof window === 'undefined') return () => {};
  const offline = () => setConnectivity('offline');
  const online = () => setConnectivity('unknown');
  if (navigator.onLine === false) offline();
  window.addEventListener('offline', offline); window.addEventListener('online', online);
  return () => { window.removeEventListener('offline', offline); window.removeEventListener('online', online); };
}
/** Preserve original response/error, URL, body and keys. HTTP success is transport evidence, not business success. */
export async function feedbackFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const expected = getWebSession();
  try {
    const response = await globalThis.fetch(input, { ...init, credentials: 'include', cache: 'no-store' });
    if (isCurrentWebSession(expected)) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) setConnectivity('offline');
      else if (response.ok) setConnectivity('available');
      // HTTP failures do not prove disconnection or lack of internet.
    }
    return response;
  } catch (error) {
    if (isCurrentWebSession(expected)) setConnectivity(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'unavailable');
    throw error;
  }
}
export type SubmitState = 'not_sent' | 'submitting' | 'succeeded' | 'rejected' | 'unknown' | 'checking';
export type OperationKind = 'package_create' | 'package_batch_create' | 'package_update' | 'package_claim_info' | 'mall_checkout' | 'shipment_create';
export interface OperationLookup { kind: OperationKind; key: string; packageId?: number }
export interface OperationResult { state: 'confirmed' | 'unconfirmed'; resourceType?: string; resourceIds?: number[]; confirmedAt?: string | Date | null }
export interface OperationAttempt extends OperationLookup { scope: WebSession; state: SubmitState }
export const submitMessages: Record<SubmitState, string> = {
  not_sent: '尚未送出，請確認填寫內容。', submitting: '正在送出，請勿重複操作。', succeeded: '操作已完成，請查看紀錄。',
  rejected: '本次未能送出，請重新確認填寫內容。', unknown: '處理結果尚未確認，請查看紀錄，勿重複送出。', checking: '正在確認送出結果，請勿重複送出。',
};
const KINDS: OperationKind[] = ['package_create', 'package_batch_create', 'package_update', 'package_claim_info', 'mall_checkout', 'shipment_create'];
/** Mirrors the actual shared/packageSupplement operationKeySchema and claimRequestIdSchema; no schema relaxation. */
export function validOperationLookup(value: unknown): value is OperationLookup {
  if (!value || typeof value !== 'object') return false;
  const row = value as OperationLookup;
  return KINDS.includes(row.kind) && typeof row.key === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(row.key) &&
    (row.packageId === undefined || (Number.isSafeInteger(row.packageId) && row.packageId > 0)) &&
    (row.kind !== 'package_claim_info' || (row.key.length <= 64 && row.packageId !== undefined));
}
export function operationLookupOnly(input: OperationLookup): OperationLookup {
  return { kind: input.kind, key: input.key, ...(input.packageId !== undefined ? { packageId: input.packageId } : {}) };
}
/** Controller owns no payload, performs only an injected READ, and never creates/replays a write. */
export function createOperationController(input: OperationLookup, scope: WebSession, isCurrent = () => isCurrentWebSession(scope)) {
  if (!validOperationLookup(input)) throw new Error('無法確認此操作，請返回查看紀錄。');
  const lookup = Object.freeze(operationLookupOnly(input));
  let state: SubmitState = 'not_sent'; let dispatched = false; let flight = false; let generation = 0; let alive = true;
  const current = () => alive && isCurrent();
  return {
    get state() { return current() ? state : 'not_sent' as const; }, get lookup() { return { ...lookup }; },
    dispatch() { if (!current() || flight || state !== 'not_sent') return false; dispatched = true; state = 'submitting'; return true; },
    success(validSuccess: boolean) { if (!current() || !dispatched || state === 'succeeded' || state === 'rejected') return; state = validSuccess ? 'succeeded' : 'unknown'; },
    fail(options: { rejectedBeforeWrite?: boolean } = {}) { if (current() && state !== 'succeeded') state = !dispatched ? 'not_sent' : options.rejectedBeforeWrite ? 'rejected' : 'unknown'; },
    async confirm(read: (input: OperationLookup) => Promise<OperationResult>) {
      if (!current() || flight || state !== 'unknown') return null;
      flight = true; state = 'checking'; const turn = ++generation;
      try {
        const result = await readOriginalReceipt(() => read({ ...lookup }));
        if (!current() || turn !== generation) return null;
        const idsValid = Array.isArray(result?.resourceIds) && result.resourceIds.length > 0 && result.resourceIds.every(id => Number.isSafeInteger(id) && id > 0);
        const targetValid = lookup.kind !== 'package_claim_info' || (result?.resourceIds?.length === 1 && result.resourceIds[0] === lookup.packageId);
        state = result?.state === 'confirmed' && idsValid && targetValid ? 'succeeded' : 'unknown';
        return result;
      } catch { if (current() && turn === generation) state = 'unknown'; return null; }
      finally { if (turn === generation) flight = false; }
    },
    invalidate() { alive = false; generation++; flight = false; },
  };
}
export interface ReadTicket { readonly scope: WebSession; readonly queryKey: string; readonly turn: number }
export function createRecoverableRead<T>(scope: WebSession, queryKey: string, isCurrent = () => isCurrentWebSession(scope)) {
  let turn = 0; let active: ReadTicket | null = null; let alive = true;
  let value: T | undefined; let confirmed = false; let lastFetchedAt: string | null = null; let error: FailureKind | null = null;
  const visible = () => alive && isCurrent();
  const current = (ticket: ReadTicket) => visible() && ticket === active && ticket.turn === turn && ticket.queryKey === queryKey && ticket.scope.epoch === scope.epoch && ticket.scope.accountId === scope.accountId;
  return {
    get snapshot() { return { value: visible() ? value : undefined, hasConfirmedData: visible() && confirmed, lastFetchedAt: visible() ? lastFetchedAt : null, failureKind: visible() ? error : null, pending: visible() && active !== null }; },
    begin(): ReadTicket | null { if (!visible() || active) return null; return active = Object.freeze({ scope, queryKey, turn: ++turn }); },
    accept(ticket: ReadTicket, next: T, readAt?: string | null) { if (!current(ticket)) return false; value = next; confirmed = true; lastFetchedAt = typeof readAt === 'string' && /^\d{4}-.*(?:Z|[+-]\d{2}:\d{2})$/.test(readAt) && Number.isFinite(Date.parse(readAt)) ? readAt : null; error = null; active = null; return true; },
    reject(ticket: ReadTicket, cause: unknown) { if (!current(ticket)) return false; error = failureKind(cause); active = null; if (['unauthenticated', 'forbidden', 'not_found'].includes(error)) { value = undefined; confirmed = false; lastFetchedAt = null; } return true; },
    invalidate() { alive = false; ++turn; active = null; value = undefined; confirmed = false; lastFetchedAt = null; error = null; },
  };
}
export const OPERATION_INDEX_KEY = 'runpiggy_v402_operation_index';
const TTL = 24 * 60 * 60 * 1000;
export type LegacyOperationIndexRead =
  | { state: 'found'; lookup: OperationLookup }
  | { state: 'empty' }
  | { state: 'unresolved'; reason: 'expired' | 'malformed' | 'unreadable' | 'multiple'; lookups?: OperationLookup[] };
/** Storage maintenance never ages out an unknown write or erases another actor. */
function durableIndexRows(raw: string | null): ReceiptIndexEntry[] {
  if (raw === null) return [];
  const envelope: unknown = JSON.parse(raw);
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) throw new Error('原操作索引無法讀取。');
  const object = envelope as Record<string, unknown>;
  if ('entries' in object && !Array.isArray(object.entries)) throw new Error('原操作索引無法讀取。');
  const rows = Array.isArray(object.entries) ? object.entries : [object];
  return rows.map(value => {
    const row = value as ReceiptIndexEntry | null;
    if (!row || !Number.isSafeInteger(row.accountId) || row.accountId < 1 || !Number.isFinite(row.expiresAt) || !validIndexedLookup(row.lookup)) throw new Error('原操作索引無法讀取。');
    return { accountId: row.accountId, lookup: indexedLookupOnly(row.lookup), expiresAt: row.expiresAt };
  });
}
/** Kind-specific recovery: no newest-row guess, TTL extension, key synthesis or write. */
export function loadLegacyOperationIndex(accountId: number, kind: OperationKind, now = Date.now()): LegacyOperationIndexRead {
  if (getWebSession().accountId !== accountId || !Number.isFinite(now)) return { state: 'unresolved', reason: 'unreadable' };
  let raw: string | null;
  try { raw = sessionStorage.getItem(OPERATION_INDEX_KEY); } catch { return { state: 'unresolved', reason: 'unreadable' }; }
  let rows: ReceiptIndexEntry[];
  try { rows = durableIndexRows(raw); } catch { return { state: 'unresolved', reason: 'malformed' }; }
  const candidates = rows.filter(row => row.accountId === accountId && validOperationLookup(row.lookup) && row.lookup.kind === kind);
  const unique = candidates.filter((row, index) => candidates.findIndex(other => sameIndexedLookup(row.lookup, other.lookup)) === index);
  if (!unique.length) return { state: 'empty' };
  const lookups = unique.map(row => operationLookupOnly(row.lookup as OperationLookup));
  if (unique.length > 1) return { state: 'unresolved', reason: 'multiple', lookups };
  if (candidates.some(row => row.expiresAt > now + TTL)) return { state: 'unresolved', reason: 'malformed', lookups };
  if (candidates.some(row => row.expiresAt <= now)) return { state: 'unresolved', reason: 'expired', lookups };
  return { state: 'found', lookup: lookups[0] };
}
/** Safe lookup indexes only; no payload, photos, credentials or business success claim. */
export function saveOperationIndex(accountId: number, lookup: IndexedOperationLookup, now = Date.now()) {
  if (getWebSession().accountId !== accountId || !(validOperationLookup(lookup) || validDirectReceiptLookup(lookup)) || !Number.isFinite(now)) return false;
  const scope = getWebSession();
  try {
    const before = durableIndexRows(sessionStorage.getItem(OPERATION_INDEX_KEY));
    const own = before.filter(row => row.accountId === accountId), others = before.filter(row => row.accountId !== accountId);
    // A pending shipment create has no replaceable subject yet: a second key is unsafe.
    if (lookup.kind === 'shipment_create' && own.some(row => row.lookup.kind === lookup.kind && !sameIndexedLookup(row.lookup, lookup))) return false;
    const merged = mergeReceiptIndex(own, accountId, lookup, now);
    if (!merged) return false;
    const encoded = encodeReceiptIndex([...others, ...merged]);
    if (!isCurrentWebSession(scope)) return false;
    sessionStorage.setItem(OPERATION_INDEX_KEY, encoded);
    // A silent/no-op/quota-backed adapter is not durable preparation evidence.
    return isCurrentWebSession(scope) && sessionStorage.getItem(OPERATION_INDEX_KEY) === encoded;
  } catch { return false; }
}
export function loadOperationIndex(accountId: number, now = Date.now()): OperationLookup | null {
  if (getWebSession().accountId !== accountId || !Number.isFinite(now)) return null;
  try {
    const row = parseReceiptIndex(sessionStorage.getItem(OPERATION_INDEX_KEY), accountId, now).reverse().find(r => validOperationLookup(r.lookup));
    return row && validOperationLookup(row.lookup) ? operationLookupOnly(row.lookup) : null;
  } catch { return null; }
}
/** Null/miss is NOT not-sent evidence. Malformed/unavailable storage throws for direct callers to retain a readable lock. */
export function loadDirectReceiptIndex(accountId: number, kind: DirectReceiptKind, subjectId?: number, now = Date.now()): DirectReceiptLookup | null {
  if (getWebSession().accountId !== accountId) return null;
  const row = parseReceiptIndex(sessionStorage.getItem(OPERATION_INDEX_KEY), accountId, now).find(r => validDirectReceiptLookup(r.lookup) && r.lookup.kind === kind && (subjectId === undefined || receiptSubject(r.lookup) === `${kind}:${subjectId}`));
  return row && validDirectReceiptLookup(row.lookup) ? directReceiptLookupOnly(row.lookup) : null;
}
/** Success cleanup is exact; false means the original readable lock must be retained. */
export function removeOperationIndex(accountId: number, lookup: IndexedOperationLookup, now = Date.now()): boolean {
  if (getWebSession().accountId !== accountId || !Number.isFinite(now)) return false;
  try {
    const rows = durableIndexRows(sessionStorage.getItem(OPERATION_INDEX_KEY));
    const encoded = encodeReceiptIndex(rows.filter(row => row.accountId !== accountId || !sameIndexedLookup(row.lookup, lookup)));
    sessionStorage.setItem(OPERATION_INDEX_KEY, encoded);
    return sessionStorage.getItem(OPERATION_INDEX_KEY) === encoded;
  } catch { return false; }
}
export function clearDirectReceiptIndex(accountId: number, lookup: DirectReceiptLookup, now = Date.now()): boolean {
  return validDirectReceiptLookup(lookup) && removeOperationIndex(accountId, lookup, now);
}
export function clearOperationIndex(): boolean { try { sessionStorage.removeItem(OPERATION_INDEX_KEY); return true; } catch { return false; } }
registerWebSessionCleaner(previous => {
  setConnectivity(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'unknown');
  if ((previous.accountId !== null || getWebSession().accountId === null) && !clearOperationIndex()) throw new Error('操作查詢紀錄未能清除。');
});
