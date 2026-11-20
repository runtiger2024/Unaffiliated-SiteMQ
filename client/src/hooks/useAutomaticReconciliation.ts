import { useEffect, useRef } from "react";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";

/** One original-operation READ per mounted operation identity. Never replays a write.
 * Microtask dispatch survives StrictMode effect replay without double-reading; the
 * identity is consumed before calling, including read failures and unknown misses.
 */
export function useAutomaticReconciliation(
  unknown: boolean,
  identity: string | object | null | undefined,
  reconcile: (() => void | Promise<unknown>) | undefined,
  pending = false,
) {
  const callbacks = useRef(reconcile);
  callbacks.current = reconcile;
  const attempted = useRef(new Map<string | object, string>());
  const scope = getWebSession();
  const scopeKey = `${scope.accountId}:${scope.epoch}`;
  useEffect(() => {
    let active = true;
    if (unknown && identity != null && !pending && reconcile && attempted.current.get(identity) !== scopeKey) {
      void Promise.resolve().then(async () => {
        if (!active || !isCurrentWebSession(scope) || attempted.current.get(identity) === scopeKey) return;
        attempted.current.set(identity, scopeKey);
        try { await callbacks.current?.(); } catch { /* A failed read is not business success or failure. */ }
      });
    }
    return () => { active = false; };
  }, [unknown, identity, pending, scopeKey, !!reconcile]);
}

/** Bound only the original receipt READ; timeout is unknown evidence, never permission to retry a write. */
export async function readOriginalReceipt<T>(read: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(read),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("原操作查核暫時無法完成")), 10_000); }),
    ]);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}
