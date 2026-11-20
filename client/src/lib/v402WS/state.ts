import { readOriginalReceipt } from "@/hooks/useAutomaticReconciliation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createRecoverableRead, recoveryMessage, failureKind, type SubmitState } from "../operationFeedback";
import { getWebSession, subscribeWebSession, isCurrentWebSession, type WebSession } from "../v402W0/session";
import { savedMoney } from "@shared/customerFeeSummary";
import { formatShipmentInstant } from "@shared/shipmentFreshness";
export { savedMoney, formatShipmentInstant };
export const safeOperationError = (error: unknown) => recoveryMessage(failureKind(error));
export function useWSSession() { return useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession); }
/** Complete keys and data are owned here; the common controller enforces single-flight and stale-session rejection. */
export function useWSRead<T>(key: string, read: () => Promise<T>, enabled = true, readAt?: (value: T) => string | null | undefined) {
  const scope = useWSSession();
  const controller = useMemo(() => createRecoverableRead<T>(scope, key), [scope.epoch, scope.accountId, key]);
  const callbacks = useRef({ read, readAt }); callbacks.current = { read, readAt };
  const [, change] = useState(0);
  const reload = async () => {
    if (!enabled || scope.accountId === null || !isCurrentWebSession(scope)) return;
    const ticket = controller.begin(); if (!ticket) return;
    change(n => n + 1);
    try { const next = await callbacks.current.read(); controller.accept(ticket, next, callbacks.current.readAt?.(next)); }
    catch (error) { controller.reject(ticket, error); }
    finally { if (isCurrentWebSession(scope)) change(n => n + 1); }
  };
  const reloadRef = useRef(reload); reloadRef.current = reload;
  useEffect(() => { void reloadRef.current(); return () => controller.invalidate(); }, [controller, enabled]);
  useEffect(() => {
    const resume = () => { if (document.visibilityState !== "hidden") void reloadRef.current(); };
    window.addEventListener("focus", resume); window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => { window.removeEventListener("focus", resume); window.removeEventListener("online", resume); document.removeEventListener("visibilitychange", resume); };
  }, []);
  return { ...controller.snapshot, reload };
}
export function togglePageSelection(selected: readonly number[], pageIds: readonly number[]) {
  const all = pageIds.length > 0 && pageIds.every(id => selected.includes(id));
  return all ? selected.filter(id => !pageIds.includes(id)) : Array.from(new Set([...selected, ...pageIds]));
}
export const WS_CANCEL_STATUSES = ["AWAITING_REVIEW", "PENDING_PAYMENT", "PENDING", "OCEAN_EXPRESS"] as const;
export async function revalidateShipmentSelection(ids: readonly number[], read: (id: number) => Promise<{ id: number; status: string }>) {
  const results = await Promise.all(ids.map(async id => { try { const row = await read(id); return WS_CANCEL_STATUSES.includes(row.status as typeof WS_CANCEL_STATUSES[number]) ? id : null; } catch (error) { return failureKind(error) === "not_found" ? null : id; } }));
  return results.filter((id): id is number => id !== null);
}
export function validRemoteRevision(value: unknown): value is string { return typeof value === "string" && /^[a-f0-9]{64}$/.test(value); }
export interface ProofConditions { id: number; expectedRevision: number; expectedProofEventId: number | null; canSubmitProof: boolean; paymentMethod: string | null; packingPending: boolean }
export function usableProofConditions(value: ProofConditions) {
  return Number.isSafeInteger(value.id) && value.id > 0 && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision > 0 && (value.expectedProofEventId === null || Number.isSafeInteger(value.expectedProofEventId) && value.expectedProofEventId > 0) && value.canSubmitProof === true && value.paymentMethod === "TRANSFER" && !value.packingPending;
}
export type ProofWriteInput = { id: number; proofUrl: string; submissionKey: string; expectedRevision: number; expectedProofEventId: number | null };
export function createProofAttempt(conditions: ProofConditions, key: string, scope: WebSession, isCurrent = () => isCurrentWebSession(scope)) {
  if (!usableProofConditions(conditions) || !/^[A-Za-z0-9_-]{8,128}$/.test(key)) throw new Error("請重新讀取本單付款資格後再試。");
  const frozen = Object.freeze({ ...conditions }); let alive = true, busy = false; let state: SubmitState = "not_sent";
  const current = () => alive && isCurrent();
  return {
    get state() { return current() ? state : "not_sent" as const; }, key,
    async submit(proofUrl: string, write: (input: ProofWriteInput) => Promise<unknown>) {
      if (!current() || busy || state !== "not_sent" || !/^https:\/\//.test(proofUrl)) return false;
      busy = true; state = "submitting";
      try {
        const result = await write({ id: frozen.id, proofUrl, submissionKey: key, expectedRevision: frozen.expectedRevision, expectedProofEventId: frozen.expectedProofEventId }) as { success?: boolean; id?: number; status?: string; revision?: number; proofEventId?: number | null; operation?: { outcome?: string; applied?: boolean } };
        if (!current()) return false;
        const outcome = result?.operation?.outcome;
        const valid = result?.success === true && result.id === frozen.id && Number.isSafeInteger(result.revision) && result.revision! > 0 && Number.isSafeInteger(result.proofEventId) && result.proofEventId! > 0 && typeof result.status === "string" && ["APPLIED", "REPLAYED", "ALREADY_SUBMITTED"].includes(outcome ?? "") && result.operation?.applied === (outcome === "APPLIED");
        state = valid ? "succeeded" : "unknown"; return valid;
      } catch { if (current()) state = "unknown"; return false; }
      finally { busy = false; }
    },
    async confirm(read: (input: { id: number; key: string }) => Promise<unknown>) {
      if (!current() || busy || state !== "unknown") return false;
      busy = true; state = "checking";
      try { const result = await readOriginalReceipt(() => read({ id: frozen.id, key })) as { state?: string; proofEventId?: number; eventType?: string }; if (!current()) return false;
        const valid = result?.state === "confirmed" && result.eventType === "SUBMITTED" && Number.isSafeInteger(result.proofEventId) && result.proofEventId! > 0;
        state = valid ? "succeeded" : "unknown"; return valid;
      } catch { if (current()) state = "unknown"; return false; }
      finally { busy = false; }
    },
    invalidate() { alive = false; busy = false; },
  };
}
export const newWSKey = () => `ws_${globalThis.crypto.randomUUID().replace(/-/g, "")}`;
export const moneyText = (value: unknown) => { const n = savedMoney(value); return n === null ? "待確認" : `NT$ ${n.toLocaleString("zh-TW", { maximumFractionDigits: 2 })}`; };
