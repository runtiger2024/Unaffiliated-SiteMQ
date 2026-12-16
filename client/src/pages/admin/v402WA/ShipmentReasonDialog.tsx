import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { validateShipmentPublicReason, type ShipmentPublicReasonCode } from "@shared/shipmentCustomerGuidance";
import { PublicReasonSelect } from "./ShipmentDisplay";
import { useWACurrent } from "./core";

export type ShipmentReasonAction =
  | { kind: "reject"; id: number; label: string | null }
  | { kind: "cancel"; ids: number[]; label: string | null; batch: boolean };
export type ShipmentCancelResult = { cancelled: number[]; skipped: Array<{ id: number; code: string; reason: string }> };

type Props = {
  action: ShipmentReasonAction | null;
  onClose: () => void;
  onConfirmed: (action: ShipmentReasonAction, result: { success: boolean } | ShipmentCancelResult) => void;
};

/** No receipt API exists for these original writers. A lost response must not become a retry or a current-status receipt. */
export function ShipmentReasonDialog({ action, onClose, onConfirmed }: Props) {
  const utils = trpc.useUtils();
  const current = useWACurrent();
  const [reason, setReason] = useState("");
  const [publicReason, setPublicReason] = useState<ShipmentPublicReasonCode | "">("");
  const [state, setState] = useState<"ready" | "submitting" | "unknown">("ready");
  const [error, setError] = useState("");
  const flight = useRef(false);
  // Kept while the owning session is mounted, including closing/reopening either dedicated entry.
  const unresolvedIds = useRef(new Set<number>());
  useEffect(() => { setReason(""); setPublicReason(""); setError(""); setState("ready"); }, [action]);
  const ids = action ? action.kind === "reject" ? [action.id] : action.ids : [];
  const blocked = ids.some(id => unresolvedIds.current.has(id));
  const pending = state === "submitting";

  const submit = async () => {
    if (!action || !current() || flight.current || ids.some(id => unresolvedIds.current.has(id))) return;
    if (!reason.trim()) { setError(action.kind === "reject" ? "請填寫退回原因" : "請填寫取消原因"); return; }
    if (action.kind === "cancel" && reason.trim().length > 500) { setError("取消原因最多 500 字"); return; }
    try { validateShipmentPublicReason(publicReason || undefined, action.kind === "reject" ? "RETURNED" : "CANCELLED"); }
    catch { setError("請重新明選適用於本次操作的公開原因"); return; }
    flight.current = true;
    ids.forEach(id => unresolvedIds.current.add(id));
    setState("submitting"); setError("");
    try {
      const result = action.kind === "reject"
        ? await utils.client.admin.shipments.reject.mutate({ id: action.id, returnReason: reason.trim(), ...(publicReason === "REVIEW_RETURNED" ? { publicReasonCode: publicReason } : {}) })
        : await utils.client.admin.shipments.batchCancel.mutate({ ids: [...action.ids], reason: reason.trim(), ...(publicReason === "CUSTOMER_REQUEST_CANCEL" ? { publicReasonCode: publicReason } : {}) });
      if (!current()) return;
      if (action.kind === "reject") {
        if (!(result && "success" in result && result.success === true)) throw new Error("UNCONFIRMED_RESULT");
      } else {
        if (!(result && "cancelled" in result && Array.isArray(result.cancelled) && Array.isArray(result.skipped))) throw new Error("UNCONFIRMED_RESULT");
        const reported = [...result.cancelled, ...result.skipped.map(row => row.id)];
        if (reported.length !== new Set(ids).size || new Set(reported).size !== reported.length || reported.some(id => !ids.includes(id)) || result.skipped.some(row => typeof row.code !== "string" || typeof row.reason !== "string")) throw new Error("UNCONFIRMED_RESULT");
      }
      ids.forEach(id => unresolvedIds.current.delete(id));
      setState("ready");
      onConfirmed(action, result);
      onClose();
    } catch {
      if (current()) setState("unknown");
    } finally {
      flight.current = false;
    }
  };

  return <Dialog open={action !== null} onOpenChange={open => { if (!open && !flight.current) onClose(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>{action?.kind === "reject" ? "退回集運單" : "取消集運單"} - {action?.label}</DialogTitle></DialogHeader>
      <p className="text-sm text-muted-foreground">{action?.kind === "cancel" ? "取消後包裹會回到已入倉，已提交的匯款憑證會保留；取消不代表退款或付款撤銷，若已實際匯款，請聯絡客服核對款項。" : "沿原受控流程處理並保留紀錄；包裹與帳務結果以實際紀錄為準，不承諾退款或新增錢包操作。"}</p>
      <fieldset disabled={pending || blocked} className="space-y-4">
        <Label>內部{action?.kind === "reject" ? "退回" : "取消"}原因 *</Label>
        <Textarea aria-label="專用操作內部原因" value={reason} onChange={event => setReason(event.target.value)} rows={3} />
        <p className="text-sm"><UiText id="copy.c4fc93d3b08676e55cbe" fallback={"內部原因不會自動轉為公開原因；客戶說明僅使用下方明選的受控文字。"} /></p>
        <PublicReasonSelect status={action?.kind === "reject" ? "RETURNED" : "CANCELLED"} value={publicReason} onChange={setPublicReason} />
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {!pending && (blocked || state === "unknown") && <p role="status"><UiText id="copy.aef29ab8b3ab26329778" fallback={"尚未確認本次操作結果，已停止再次送出。關閉或重讀目前狀態都不能證明本次成功或未送出；請核對原操作紀錄，不要盲目重送。"} /></p>}
      <DialogFooter>
        <Button variant="outline" disabled={pending} onClick={onClose}>關閉</Button>
        <Button variant="destructive" disabled={pending || blocked} onClick={() => { void submit(); }}>{pending ? "處理中…" : action?.kind === "reject" ? "確認退回" : "確認取消"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
