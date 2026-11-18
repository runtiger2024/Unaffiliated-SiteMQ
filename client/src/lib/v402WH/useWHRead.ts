import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createRecoverableRead } from '@/lib/operationFeedback';
import { getWebSession, isCurrentWebSession, subscribeWebSession } from '@/lib/v402W0/session';
export function useWHSession() { return useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession); }
/** Own feature reads only. Full query key plus account/epoch; no mutation retries. */
export function useWHRead<T>(queryKey: string, read: () => Promise<T>, enabled = true) {
  const scope = useWHSession(); const key = JSON.stringify([scope.accountId, scope.epoch, queryKey]);
  type Controller = ReturnType<typeof createRecoverableRead<T>>;
  const slot = useMemo(() => ({ alive: false, controller: null as Controller | null }), [key, enabled]);
  const reader = useRef(read); reader.current = read;
  const [, redraw] = useState(0); const update = () => redraw(n => n + 1);
  const current = () => slot.alive && isCurrentWebSession(scope);
  const reload = useCallback(async () => {
    if (!enabled || !slot.alive || !isCurrentWebSession(scope)) return undefined;
    const controller = slot.controller; if (!controller) return undefined;
    const ticket = controller.begin(); if (!ticket) return undefined;
    update();
    try { const value = await reader.current(); if (controller.accept(ticket, value, new Date().toISOString())) { update(); return value; } }
    catch (error) { if (controller.reject(ticket, error)) update(); }
    return undefined;
  }, [slot, enabled]);
  useEffect(() => {
    slot.alive = true;
    const controller: Controller = createRecoverableRead<T>(scope, key, (): boolean => slot.alive && slot.controller === controller && isCurrentWebSession(scope));
    slot.controller = controller;
    if (enabled) void reload();
    return () => { slot.alive = false; controller.invalidate(); };
  }, [slot, enabled, reload]);
  const replace = (value: T) => { if (!current()) return; const controller = slot.controller; const ticket = controller?.begin(); if (ticket && controller?.accept(ticket, value, new Date().toISOString())) update(); };
  const empty = { value: undefined as T | undefined, hasConfirmedData: false, lastFetchedAt: null, failureKind: null, pending: false };
  return { ...(slot.controller?.snapshot ?? empty), reload, replace, scope, key, isCurrent: current };
}
