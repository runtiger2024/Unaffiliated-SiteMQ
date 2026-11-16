import { useRef, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { shipmentCompletionInputSchema, shipmentCompletionReasons, type ShipmentCompletionInput } from "@shared/shipmentCompletion";
import type { ShipmentCompletionDTO, ShipmentCompletionResultDTO } from "@shared/mallV397Lifecycle";

function displayTime(value: string | null | undefined) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return "未提供時間證據";
  return new Date(value).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false });
}
function reasonLabel(value: string | null | undefined) {
  return value && Object.prototype.hasOwnProperty.call(shipmentCompletionReasons, value)
    ? shipmentCompletionReasons[value as keyof typeof shipmentCompletionReasons]
    : "尚未取得可確認資格；請重新載入或聯絡客服。";
}
export function CompletionUI({ shipmentId, shipmentNo, status, completion, loading = false, loadError, pending = false, confirm, refresh, staff = false }: {
  shipmentId: number; shipmentNo: string | null; status: string; completion?: ShipmentCompletionDTO | null;
  loading?: boolean; loadError?: string; pending?: boolean; staff?: boolean;
  confirm: (input: ShipmentCompletionInput) => Promise<ShipmentCompletionResultDTO>;
  refresh: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const attempt = useRef<ShipmentCompletionInput | null>(null);
  const previewRevision = useRef<number | null>(null);
  const busy = pending || sending;
  const revision = completion?.revision;
  const eligible = !loading && !loadError && status === "DELIVERED" && completion?.canComplete === true && !completion.completedAt &&
    typeof revision === "number" && Number.isSafeInteger(revision) && revision > 0 &&
    !!completion.deliveredAt && Number.isFinite(new Date(completion.deliveredAt).getTime());
  const submit = async () => {
    if (!open || !eligible || busy) return;
    setError(""); setMessage(""); setSending(true);
    try {
      if (previewRevision.current !== revision) { setOpen(false); throw new Error("REVISION_CONFLICT：確認期間資料已更新，請重新載入並再次核對。"); }
      if (!attempt.current || attempt.current.shipmentId !== shipmentId || attempt.current.expectedRevision !== revision) {
        if (!globalThis.crypto?.randomUUID) throw new Error("無法建立安全請求識別，請更新瀏覽器後重試。");
        attempt.current = shipmentCompletionInputSchema.parse({ shipmentId, expectedRevision: revision, requestKey: crypto.randomUUID() });
      }
      const result = await confirm(attempt.current);
      if (result.shipmentId !== shipmentId || result.status !== "DELIVERED" || !result.completion.completedAt || !Number.isFinite(new Date(result.completion.completedAt).getTime()) || !result.completion.completedBy || !["MEMBER", "STAFF"].includes(result.completion.completedByRole ?? "")) {
        throw new Error("伺服器尚未回傳完整完成證據，請重新載入確認結果。");
      }
      setOpen(false);
      await refresh();
      setMessage(result.replayed ? "已保留首次確認結果；請核對下方紀錄。" : "已確認收貨；請核對更新後的首次確認紀錄。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "確認未成功，請重新載入核對；不會在此假設完成。");
      try { await refresh(); } catch { /* Preserve the original failure and request key for safe retry. */ }
    } finally { setSending(false); }
  };
  return <section className="space-y-3 rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm" aria-label="集運確認收貨">
    <h4 className="font-semibold">台灣收貨確認 · {shipmentNo || "未提供歷史單號"}</h4>
    <p className="text-muted-foreground">僅真正送達且全額人工核款、同倉來源證據齊備可確認。確認不更改原送達時間、不重複付款或開票，無退款流程。</p>
    {completion?.deliveredAt && <p>原送達時間：<time>{displayTime(completion.deliveredAt)}</time></p>}
    {completion?.completedAt ? <div role="status" className="space-y-1">
      <p className="font-semibold">已確認收貨完成</p>
      <p>首次確認：{completion.completedByRole === "MEMBER" ? "會員" : completion.completedByRole === "STAFF" ? "工作人員" : "角色未提供"} · 識別 {completion.completedBy ?? "未提供"} · <time>{displayTime(completion.completedAt)}</time></p>
    </div> : <>
      {loading ? <p role="status">正在驗證確認資格…</p> : !eligible && <p>{loadError || reasonLabel(completion?.ineligibleReason)}</p>}
      <Button className="min-h-11" disabled={!eligible || busy} onClick={() => { if (eligible && !busy) { previewRevision.current = revision ?? null; setMessage(""); setOpen(true); } }}>{staff ? "工作人員確認收貨完成" : "確認已收到貨物"}</Button>
    </>}
    <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => { setMessage(""); void refresh().catch(() => setError("重新載入失敗，請稍後再試。")); }}>重新載入收貨紀錄</Button>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 font-bold text-red-900">{error}</p>}
    {message && <p role="status">{message}</p>}
    <Dialog open={open && !completion?.completedAt} onOpenChange={value => { if (!busy) setOpen(value); }}>
      <DialogContent><DialogHeader><DialogTitle>再次確認已收到貨物</DialogTitle><DialogDescription>集運單 {shipmentNo}。{staff ? "請確認已核實本單收貨事實與職務授權。" : "請確認您已實際收到本單貨物。"}送出後保留第一次確認者與時間，本版不提供撤銷或退款。</DialogDescription></DialogHeader>
        <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>返回核對</Button><Button disabled={!eligible || busy} onClick={() => void submit()}>{busy ? "確認中…" : "確認收貨並結案"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}
export function MemberShipmentCompletion({ shipmentId, shipmentNo, status }: { shipmentId: number; shipmentNo: string | null; status: string }) {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const query = trpc.shipments.completionInfo.useQuery({ shipmentId }, { enabled: !!user, retry: false });
  const mutation = trpc.shipments.confirmComplete.useMutation();
  const refresh = async () => { await Promise.all([query.refetch(), utils.shipments.getById.invalidate({ id: shipmentId }), utils.shipments.list.invalidate()]); };
  return <CompletionUI key={shipmentId} shipmentId={shipmentId} shipmentNo={shipmentNo} status={status} completion={query.data} loading={query.isLoading} loadError={!user ? "請先登入本人帳戶。" : query.error?.message} pending={mutation.isPending} confirm={input => mutation.mutateAsync(input)} refresh={refresh} />;
}
export function StaffShipmentCompletion({ shipmentId, shipmentNo, status }: { shipmentId: number; shipmentNo: string | null; status: string }) {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const query = trpc.admin.shipments.completionInfo.useQuery({ shipmentId }, { enabled: !!user, retry: false });
  const mutation = trpc.admin.shipments.confirmComplete.useMutation();
  const refresh = async () => { await Promise.all([query.refetch(), utils.admin.shipments.getById.invalidate({ id: shipmentId }), utils.admin.shipments.list.invalidate()]); };
  return <CompletionUI key={shipmentId} staff shipmentId={shipmentId} shipmentNo={shipmentNo} status={status} completion={query.data} loading={query.isLoading} loadError={!user ? "請先登入具集運權限帳戶。" : query.error?.message} pending={mutation.isPending} confirm={input => mutation.mutateAsync(input)} refresh={refresh} />;
}
