import { useEffect, useRef, useSyncExternalStore } from "react";
import { trpc } from "@/lib/trpc";
import { getWebSession, isCurrentWebSession, subscribeWebSession } from "@/lib/v402W0/session";
import { toast } from "sonner";

export type Recipient1211Fields = {
  recipientName: string; phone: string; shippingAddress: string;
  idNumber: string; taxId: string; invoiceTitle: string;
};
type SavedRecipientFields = {
  name?: string | null; phone?: string | null; address?: string | null;
  idNumber?: string | null; taxId?: string | null; invoiceTitle?: string | null;
};
export function applyRecipient1211(row: SavedRecipientFields): Recipient1211Fields {
  return {
    recipientName: row.name ?? "", phone: row.phone ?? "", shippingAddress: row.address ?? "",
    idNumber: row.idNumber ?? "", taxId: row.taxId ?? "", invoiceTitle: row.invoiceTitle ?? "",
  };
}
export function recipient1211Payload(fields: Recipient1211Fields) {
  return {
    name: fields.recipientName.trim(), phone: fields.phone.trim(), address: fields.shippingAddress.trim(),
    idNumber: fields.idNumber.trim(), taxId: fields.taxId.trim(), invoiceTitle: fields.invoiceTitle.trim(),
    isDefault: false as const,
  };
}
type Payload = ReturnType<typeof recipient1211Payload>;
const completeFields = ["name", "phone", "address", "idNumber", "taxId", "invoiceTitle"] as const;
function signature(payload: Payload) { return JSON.stringify(completeFields.map(key => payload[key])); }
export function recipient1211Validation(payload: Payload): string | null {
  if (!payload.name || !payload.phone || !payload.address || !payload.idNumber) return "請填寫完整收件人資訊";
  if (payload.name.length > 128 || payload.phone.length > 32 || payload.idNumber.length > 32 || payload.invoiceTitle.length > 128) return "收件人資訊超過可保存長度，請縮短後再試";
  if (!payload.taxId && !payload.invoiceTitle) return null;
  if (!/^[0-9]{8}$/.test(payload.taxId)) return "公司統一編號須為 8 碼數字";
  if (!payload.invoiceTitle) return "開立公司發票時，請填寫公司發票抬頭";
  return null;
}
export function hasRecipient1211(rows: readonly (SavedRecipientFields & { userId: number })[], accountId: number, payload: Payload) {
  return rows.some(row => row.userId === accountId && completeFields.every(key => (row[key] ?? "").trim() === payload[key]));
}
type Phase = "idle" | "saving" | "unknown" | "checking";
type SaveScope = { phase: Phase; busy: boolean; unknown: Payload | null; saved: Set<string> };
// Session-memory only: no recipient PII in storage or operation/receipt indexes.
// Closing/reopening the dialog cannot remove an ambiguous POST lock. Account
// reset clears this memory synchronously, and old callbacks cannot populate it.
const scopes = new Map<string, SaveScope>();
const listeners = new Set<() => void>();
let version = 0;
function publish() { version++; listeners.forEach(listener => listener()); }
subscribeWebSession(() => { scopes.clear(); publish(); });
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => version;

/** No shipment, payment, default update or automatic mutation retries.
 * Only a fresh account-owned complete match can resolve the original payload.
 */
export function useRecipient1211Save(fields: Recipient1211Fields, reload: () => Promise<unknown>) {
  const utils = trpc.useUtils();
  // Read-only hosts must fail closed rather than invent a writer.
  const mutation = trpc.recipients?.create?.useMutation({ retry: false });
  const owner = useRef(getWebSession()).current;
  const scopeKey = `${owner.accountId}:${owner.epoch}`;
  const scopeRef = useRef<SaveScope | null>(null);
  if (!scopeRef.current) {
    const existing = scopes.get(scopeKey);
    scopeRef.current = existing ?? { phase: "idle", busy: false, unknown: null, saved: new Set() };
    if (!existing && isCurrentWebSession(owner)) scopes.set(scopeKey, scopeRef.current);
  }
  const scope = scopeRef.current;
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const alive = useRef(true);
  const ownerCurrent = () => owner.accountId !== null && isCurrentWebSession(owner) && scopes.get(scopeKey) === scope;
  const current = () => alive.current && ownerCurrent();
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const payload = recipient1211Payload(fields), key = signature(payload);
  const latestKey = useRef(key); latestKey.current = key;
  const change = (phase: Phase) => { if (ownerCurrent()) { scope.phase = phase; publish(); } };
  const freshList = () => utils.recipients.list.fetch(undefined, { staleTime: 0, retry: false });
  const markSaved = (original: Payload) => {
    if (!ownerCurrent()) return;
    scope.saved.add(signature(original)); scope.unknown = null; change("idle");
    if (current()) { toast.success("已保存為常用收件人，未變更預設收件人。"); void reload(); }
  };
  const save = async () => {
    if (!current() || scope.busy || scope.unknown || latestKey.current !== key || scope.saved.has(key)) return;
    const error = recipient1211Validation(payload);
    if (error) { toast.error(error); return; }
    if (!mutation) { toast.error("目前無法保存常用收件人，請稍後再試。"); return; }
    scope.busy = true; change("saving");
    const original = Object.freeze({ ...payload });
    let dispatched = false;
    try {
      const rows = await freshList();
      if (!ownerCurrent()) return;
      if (hasRecipient1211(rows, owner.accountId!, original)) { markSaved(original); return; }
      // A closed/edited form may not dispatch an obsolete unsent payload.
      if (!current() || latestKey.current !== key) { change("idle"); return; }
      scope.unknown = original; dispatched = true;
      const result = await mutation.mutateAsync(original);
      if (!ownerCurrent()) return;
      if (!Number.isSafeInteger(result?.id) || result.id < 1) { change("unknown"); return; }
      markSaved(original);
    } catch {
      if (!ownerCurrent()) return;
      if (dispatched) change("unknown");
      else { change("idle"); if (current()) toast.error("未送出保存：暫時無法讀取本人常用收件人，請稍後再試。"); }
    } finally { scope.busy = false; if (ownerCurrent()) publish(); }
  };
  const confirm = async () => {
    const original = scope.unknown;
    if (!current() || scope.busy || !original || scope.phase !== "unknown") return;
    scope.busy = true; change("checking");
    try {
      const rows = await freshList();
      if (!ownerCurrent()) return;
      if (hasRecipient1211(rows, owner.accountId!, original)) markSaved(original);
      else change("unknown");
    } catch { if (ownerCurrent()) change("unknown"); }
    finally { scope.busy = false; if (ownerCurrent()) publish(); }
  };
  return {
    save, confirm, phase: scope.phase,
    disabled: !current() || scope.busy || !!scope.unknown || scope.saved.has(key),
    savedCurrent: scope.saved.has(key),
    savedPrevious: scope.saved.size > 0 && !scope.saved.has(key),
  };
}
