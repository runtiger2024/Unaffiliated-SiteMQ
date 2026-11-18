import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRecoverableRead } from '@/lib/operationFeedback';
import { getWebSession, subscribeWebSession, registerWebSessionCleaner } from '@/lib/v402W0/session';

export function useFinancialRead<T>(queryKey: string, read: () => Promise<T>, enabled = true) {
  const scope = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  const fullKey = `${scope.accountId}:${scope.epoch}:${queryKey}:${enabled}`;
  const current = useRef<{ key: string; controller: ReturnType<typeof createRecoverableRead<T>> } | null>(null);
  if (current.current?.key !== fullKey) {
    current.current?.controller.invalidate();
    current.current = { key: fullKey, controller: createRecoverableRead<T>(scope, fullKey) };
  }
  const controller = current.current.controller;
  const reader = useRef(read); reader.current = read;
  const [, update] = useState(0);
  const reload = async () => {
    if (!enabled || scope.accountId === null) return false;
    const ticket = controller.begin(); if (!ticket) return false;
    update(v => v + 1);
    try { const result = await reader.current(); const accepted = controller.accept(ticket, result, new Date().toISOString()); if (accepted) update(v => v + 1); return accepted; }
    catch (error) { if (controller.reject(ticket, error)) update(v => v + 1); return false; }
  };
  useEffect(() => {
    const unregister = registerWebSessionCleaner(() => { controller.invalidate(); });
    void reload();
    return () => { controller.invalidate(); unregister(); };
  }, [fullKey, enabled]);
  return { ...controller.snapshot, reload, scope, fullKey };
}
