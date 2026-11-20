import { readOriginalReceipt } from "@/hooks/useAutomaticReconciliation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createRecoverableRead, recoveryMessage, failureKind, type SubmitState } from "../operationFeedback";
import { getWebSession, subscribeWebSession, isCurrentWebSession, type WebSession } from "../v402W0/session";
import { savedMoney } from "@shared/customerFeeSummary";
import { formatShipmentInstant } from "@shared/shipmentFreshness";
import { OPERATION_INDEX_KEY } from "../operationFeedback";
import { validDirectReceiptLookup, validIndexedLookup, indexedLookupOnly, directReceiptLookupOnly, mergeReceiptIndex, removeReceiptIndex, encodeReceiptIndex, type ReceiptIndexEntry, type DirectReceiptLookup } from "../v402W0/receiptLookup";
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
/** TTL expiry never proves not-sent. Read only original lookup, never photos/forms. */
export function loadPendingShipmentProof(scope: WebSession, id: number, raw = sessionStorage.getItem(OPERATION_INDEX_KEY)): DirectReceiptLookup | null {
  if (!isCurrentWebSession(scope) || !scope.accountId) return null;
  if (raw === null) return null;
  const envelope = JSON.parse(raw);
  const rows = Array.isArray(envelope.entries) ? envelope.entries : [envelope];
  let found: DirectReceiptLookup | null = null;
  for (const row of rows) {
    if (!row || !Number.isSafeInteger(row.accountId) || !Number.isFinite(row.expiresAt) || !row.lookup || typeof row.lookup.kind !== "string") throw new Error("原操作索引無法讀取");
    if (row.accountId !== scope.accountId || row.lookup.kind !== "shipment_proof") continue;
    if (!validDirectReceiptLookup(row.lookup)) throw new Error("原操作索引無法讀取");
    if (row.lookup.kind === "shipment_proof" && row.lookup.shipmentId === id) {
      if (found && JSON.stringify(found) !== JSON.stringify(directReceiptLookupOnly(row.lookup))) throw new Error("原操作索引衝突");
      found = directReceiptLookupOnly(row.lookup);
    }
  }
  return found;
}
export interface ProofIndexIO { save: (lookup: DirectReceiptLookup) => boolean; clear: (lookup: DirectReceiptLookup) => boolean }
/** Retain stale entries too. Shared TTL filtering is not permission to discard
 * another pending subject/kind while saving or clearing this proof pointer. */
function retainedProofIndex(raw: string | null): ReceiptIndexEntry[] {
  if (raw === null) return [];
  const envelope = JSON.parse(raw), rows = Array.isArray(envelope.entries) ? envelope.entries : [envelope];
  return rows.map((row: ReceiptIndexEntry) => {
    if (!row || !Number.isSafeInteger(row.accountId) || row.accountId < 1 || !Number.isFinite(row.expiresAt) || !validIndexedLookup(row.lookup)) throw new Error("原操作索引無法讀取");
    return { accountId: row.accountId, expiresAt: row.expiresAt, lookup: indexedLookupOnly(row.lookup) };
  });
}
const proofIndexIO = (scope: WebSession): ProofIndexIO => ({
  save: lookup => {
    if (!isCurrentWebSession(scope) || !scope.accountId) return false;
    try {
      const rows = retainedProofIndex(sessionStorage.getItem(OPERATION_INDEX_KEY));
      if (rows.some(row => row.accountId !== scope.accountId)) return false;
      const merged = mergeReceiptIndex(rows, scope.accountId, lookup, Date.now());
      if (!merged) return false;
      sessionStorage.setItem(OPERATION_INDEX_KEY, encodeReceiptIndex(merged)); return true;
    } catch { return false; }
  },
  clear: lookup => {
    if (!isCurrentWebSession(scope) || !scope.accountId) return false;
    try {
      const rows = retainedProofIndex(sessionStorage.getItem(OPERATION_INDEX_KEY));
      if (rows.some(row => row.accountId !== scope.accountId)) return false;
      sessionStorage.setItem(OPERATION_INDEX_KEY, encodeReceiptIndex(removeReceiptIndex(rows, lookup))); return true;
    } catch { return false; }
  },
});
export function restoreProofAttempt(lookup: DirectReceiptLookup, scope: WebSession, isCurrent = () => isCurrentWebSession(scope), io = proofIndexIO(scope)) {
  if (lookup.kind !== "shipment_proof" || !validDirectReceiptLookup(lookup)) throw new Error("原操作索引無法讀取");
  const frozen = Object.freeze({ ...lookup }); let alive = true, busy = false; let state: SubmitState = "unknown";
  const current = () => alive && isCurrent();
  return {
    get state() { return current() ? state : "not_sent" as const; }, key: lookup.key,
    async confirm(read: (input: { id: number; key: string }) => Promise<unknown>) {
      if (!current() || busy || state !== "unknown") return false;
      busy = true; state = "checking";
      try {
        const r = await readOriginalReceipt(() => read({ id: frozen.shipmentId, key: frozen.key })) as { state?: string; eventType?: string; proofEventId?: number };
        if (!current()) return false;
        const valid = r?.state === "confirmed" && r.eventType === "SUBMITTED" && Number.isSafeInteger(r.proofEventId) && r.proofEventId! > 0;
        const cleared = valid && io.clear(frozen);
        state = cleared ? "succeeded" : "unknown"; return cleared;
      } catch { if (current()) state = "unknown"; return false; }
      finally { busy = false; }
    },
    invalidate() { alive = false; },
  };
}
export function createProofAttempt(conditions: ProofConditions, key: string, scope: WebSession, isCurrent = () => isCurrentWebSession(scope), io = proofIndexIO(scope)) {
  if (!usableProofConditions(conditions) || !/^[A-Za-z0-9_-]{8,128}$/.test(key)) throw new Error("請重新讀取本單付款資格後再試。");
  const frozen = Object.freeze({ ...conditions }); let alive = true, busy = false; let state: SubmitState = "not_sent";
  const current = () => alive && isCurrent();
  const lookup: DirectReceiptLookup = { kind: "shipment_proof", shipmentId: frozen.id, action: "SUBMITTED", key };
  let prepared = false;
  return {
    get state() { return current() ? state : "not_sent" as const; }, key,
    prepare() { if (!current() || busy || state !== "not_sent") return false; prepared = io.save(lookup); return prepared && current(); },
    async submit(proofUrl: string, write: (input: ProofWriteInput) => Promise<unknown>) {
      if (!current() || busy || !prepared || state !== "not_sent" || !/^https:\/\//.test(proofUrl)) return false;
      busy = true; state = "submitting";
      try {
        const result = await write({ id: frozen.id, proofUrl, submissionKey: key, expectedRevision: frozen.expectedRevision, expectedProofEventId: frozen.expectedProofEventId }) as { success?: boolean; id?: number; status?: string; revision?: number; proofEventId?: number | null; operation?: { outcome?: string; applied?: boolean } };
        if (!current()) return false;
        const outcome = result?.operation?.outcome;
        const valid = result?.success === true && result.id === frozen.id && Number.isSafeInteger(result.revision) && result.revision! > 0 && Number.isSafeInteger(result.proofEventId) && result.proofEventId! > 0 && typeof result.status === "string" && ["APPLIED", "REPLAYED", "ALREADY_SUBMITTED"].includes(outcome ?? "") && result.operation?.applied === (outcome === "APPLIED");
        const cleared = valid && io.clear(lookup);
        state = cleared ? "succeeded" : "unknown"; return cleared;
      } catch { if (current()) state = "unknown"; return false; }
      finally { busy = false; }
    },
    async confirm(read: (input: { id: number; key: string }) => Promise<unknown>) {
      if (!current() || busy || state !== "unknown") return false;
      busy = true; state = "checking";
      try { const result = await readOriginalReceipt(() => read({ id: frozen.id, key })) as { state?: string; proofEventId?: number; eventType?: string }; if (!current()) return false;
        const valid = result?.state === "confirmed" && result.eventType === "SUBMITTED" && Number.isSafeInteger(result.proofEventId) && result.proofEventId! > 0;
        const cleared = valid && io.clear(lookup);
        state = cleared ? "succeeded" : "unknown"; return cleared;
      } catch { if (current()) state = "unknown"; return false; }
      finally { busy = false; }
    },
    invalidate() { alive = false; busy = false; },
  };
}
export const newWSKey = () => `ws_${globalThis.crypto.randomUUID().replace(/-/g, "")}`;
export const moneyText = (value: unknown) => { const n = savedMoney(value); return n === null ? "待確認" : `NT$ ${n.toLocaleString("zh-TW", { maximumFractionDigits: 2 })}`; };
