import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRecoverableRead } from "@/lib/operationFeedback";
import { getWebSession, subscribeWebSession } from "@/lib/v402W0/session";

/** Owner read state uses the W0 session and full resource/filter/page key; no writes/retry queue. */
export function useWMRead<T>(queryKey: string, read: () => Promise<T>, enabled = true) {
  const scope = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  const key = JSON.stringify([scope.accountId, scope.epoch, queryKey]);
  const loader = useRef(read); loader.current = read;
  const [state, setState] = useState(() => ({ key, data: undefined as T | undefined, error: null as unknown, pending: false, lastFetchedAt: null as Date | string | null }));
  const controller = useRef({ key, value: createRecoverableRead<T>(scope, key) });
  if (controller.current.key !== key) {
    controller.current.value.invalidate();
    controller.current = { key, value: createRecoverableRead<T>(scope, key) };
  }
  const reload = useCallback(async () => {
    if (!enabled) return null;
    const c = controller.current; const ticket = c.value.begin();
    if (!ticket) return null;
    setState(old => ({ ...(old.key === key ? old : {key, data:undefined, lastFetchedAt:null}), key, pending:true, error:null }));
    try {
      const result = await loader.current();
      if (!c.value.accept(ticket, result, new Date().toISOString())) return null;
      const snapshot = c.value.snapshot;
      setState({key, data:result, error:null, pending:false, lastFetchedAt:snapshot.lastFetchedAt});
      return result;
    } catch (error) {
      if (c.value.reject(ticket, error)) {
        const snapshot = c.value.snapshot;
        setState({key, data:snapshot.value, error, pending:false, lastFetchedAt:snapshot.lastFetchedAt});
      }
      return null;
    }
  }, [key, enabled]);
  useEffect(() => { controller.current.value.invalidate(); controller.current={key,value:createRecoverableRead<T>(scope,key)}; void reload(); const c=controller.current; return () => c.value.invalidate(); }, [reload]);
  return state.key === key ? {...state, reload} : {key, data:undefined, error:null, pending:enabled, lastFetchedAt:null, reload};
}
