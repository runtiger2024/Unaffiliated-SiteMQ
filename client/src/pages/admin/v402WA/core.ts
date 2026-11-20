import { readOriginalReceipt } from "@/hooks/useAutomaticReconciliation";
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRecoverableRead, failureKind, recoveryMessage, type SubmitState } from '@/lib/operationFeedback';
import { getWebSession, isCurrentWebSession, subscribeWebSession, type WebSession } from '@/lib/v402W0/session';
export const safeOperationError = (error: unknown) => recoveryMessage(failureKind(error));
export const useWASession = () => useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
export function requestKey() { return `wa_${globalThis.crypto.randomUUID().replace(/-/g, '')}`; }
export function reliableTime(value: unknown) {
  if (!(value instanceof Date) && typeof value !== 'string') return '未提供';
  const d = new Date(value); if (!Number.isFinite(d.getTime())) return '未提供';
  return d.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}
export function useWARead<T>(key: string, read: () => Promise<T>, enabled = true) {
  const scope = useWASession(); const completeKey = `${scope.accountId}:${scope.epoch}:${enabled}:${key}`;
  const readRef = useRef(read); readRef.current = read;
  const controller = useRef<ReturnType<typeof createRecoverableRead<T>> | null>(null);
  const currentKey = useRef('');
  if (currentKey.current !== completeKey) {
    controller.current?.invalidate(); currentKey.current = completeKey;
    controller.current = createRecoverableRead<T>(scope, completeKey);
  }
  const [, refresh] = useState(0);
  const reload = async () => {
    if (!enabled || scope.accountId === null || currentKey.current !== completeKey || !isCurrentWebSession(scope)) return;
    const c = controller.current!; const ticket = c.begin(); if (!ticket) return;
    refresh(n => n + 1);
    try { c.accept(ticket, await readRef.current()); } catch (error) { c.reject(ticket, error); }
    if (c === controller.current && isCurrentWebSession(scope)) refresh(n => n + 1);
  };
  useEffect(() => { const c = controller.current; void reload(); return () => c?.invalidate(); }, [completeKey, enabled]);
  const snapshot = controller.current!.snapshot;
  return { ...snapshot, reload, scope };
}
/** Dedicated endpoint receipt reader; no unknown OperationResult kind and no replay capability. */
export function createWAAttempt<T extends { requestId: string }>(input: T, scope: WebSession, valid: (value: unknown) => boolean) {
  const payload = Object.freeze({ ...input }); let state: SubmitState = 'not_sent'; let flight = false; let alive = true;
  const current = () => alive && isCurrentWebSession(scope);
  return {
    payload, get state() { return state; }, invalidate() { alive = false; },
    async submit(write: (input: T) => Promise<unknown>) {
      if (!current() || flight || state !== 'not_sent') return false;
      flight = true; state = 'submitting';
      try { const result = await write(payload as T); if (!current()) return false; state = valid(result) ? 'succeeded' : 'unknown'; return state === 'succeeded'; }
      catch (error) { if (current()) state = ['invalid', 'conflict', 'forbidden', 'unauthenticated', 'not_found'].includes(failureKind(error)) ? 'rejected' : 'unknown'; return false; }
      finally { flight = false; }
    },
    async confirm(read: (requestId: string) => Promise<boolean>) {
      if (!current() || flight || state !== 'unknown') return false;
      flight = true; state = 'checking';
      try { const confirmed = await readOriginalReceipt(() => read(payload.requestId)); if (!current()) return false; state = confirmed ? 'succeeded' : 'unknown'; return confirmed; }
      catch { if (current()) state = 'unknown'; return false; }
      finally { flight = false; }
    },
  };
}
export function claimReceiptMatches(history: { events: unknown[]; fullAudit: boolean }, requestId: string, packageId: number) {
  if (!history.fullAudit) return false;
  return history.events.some(value => {
    const event = value as { targetId?: string; details?: string; action?: string };
    if (event.targetId !== String(packageId) || !['ASSIGN_PACKAGE_USER', 'APPROVE_CLAIM_REVIEW', 'REJECT_CLAIM_REVIEW'].includes(event.action ?? '')) return false;
    try { const detail = JSON.parse(event.details ?? ''); return detail.requestId === requestId && detail.result?.packageId === packageId; } catch { return false; }
  });
}

export function useWACurrent() { const scope = useWASession(); const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []); return () => alive.current && isCurrentWebSession(scope); }
