import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { shipmentCompletionInputSchema, type ShipmentCompletionInput } from "@shared/shipmentCompletion";
import type { ShipmentCompletionDTO, ShipmentCompletionResultDTO } from "@shared/mallV397Lifecycle";
import { customerCompletionReason } from "@shared/customerCompletionCopy";
import { getWebSession, isCurrentWebSession, subscribeWebSession } from "@/lib/v402W0/session";
import { failureKind } from "@/lib/operationFeedback";

function displayTime(value: string | null | undefined) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return "時間尚未提供";
  return new Date(value).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false });
}
function reasonLabel(value: string | null | undefined) {
  return customerCompletionReason(value);
}
export type CompletionUIProps = {
  shipmentId: number; shipmentNo: string | null; status: string; completion?: ShipmentCompletionDTO | null;
  loading?: boolean; loadError?: string; pending?: boolean; staff?: boolean;
  confirm: (input: ShipmentCompletionInput) => Promise<ShipmentCompletionResultDTO>;
  refresh: () => Promise<unknown>;
  onSafetyChange?: (state: { dirty: boolean; blocked: boolean }) => void;
};
export function CompletionUI(props: CompletionUIProps) {
  const session = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  return <CompletionDisplay key={`${session.epoch}:${props.shipmentId}`} {...props} />;
}
function CompletionDisplay({ shipmentId, shipmentNo, status, completion, loading = false, loadError, pending = false, confirm, refresh, staff = false, onSafetyChange }: CompletionUIProps) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [unknown, setUnknown] = useState(false);
  const flight = useRef(false);
  const confirmed = useRef(false);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const renderedScope = getWebSession();
  const attempt = useRef<ShipmentCompletionInput | null>(null);
  const previewRevision = useRef<number | null>(null);
  const busy = pending || sending;
  const revision = completion?.revision;
  useEffect(() => {
    onSafetyChange?.({ dirty: open && !completion?.completedAt, blocked: busy || (unknown && !completion?.completedAt) });
  }, [onSafetyChange, open, busy, unknown, completion?.completedAt]);
  useEffect(() => () => { onSafetyChange?.({ dirty: false, blocked: false }); }, [onSafetyChange]);
  const eligible = !loading && !loadError && status === "DELIVERED" && completion?.canComplete === true && !completion.completedAt &&
    typeof revision === "number" && Number.isSafeInteger(revision) && revision > 0 &&
    !!completion.deliveredAt && Number.isFinite(new Date(completion.deliveredAt).getTime());
  const submit = async () => {
    if (!open || !eligible || busy || unknown || flight.current || confirmed.current || !alive.current || !isCurrentWebSession(renderedScope)) return;
    flight.current = true;
    const scope = renderedScope;
    let dispatched = false;
    setError(""); setMessage(""); setSending(true);
    try {
      if (previewRevision.current !== revision) { setOpen(false); throw new Error("確認期間資料已更新，請重新載入並再次核對。"); }
      if (!attempt.current || attempt.current.shipmentId !== shipmentId || attempt.current.expectedRevision !== revision) {
        if (!globalThis.crypto?.randomUUID) throw new Error("目前無法送出確認，請更新瀏覽器後重試。");
        attempt.current = shipmentCompletionInputSchema.parse({ shipmentId, expectedRevision: revision, requestKey: crypto.randomUUID() });
      }
      dispatched = true;
      const result = await confirm(attempt.current);
      if (!alive.current || !isCurrentWebSession(scope)) return;
      if (result.shipmentId !== shipmentId || result.status !== "DELIVERED" || !result.completion.completedAt || !Number.isFinite(new Date(result.completion.completedAt).getTime()) || !result.completion.completedBy || !["MEMBER", "STAFF"].includes(result.completion.completedByRole ?? "")) {
        throw new Error("尚未確認收貨成功，請重新載入確認結果。");
      }
      confirmed.current = true;
      setOpen(false);
      setMessage(result.replayed ? "已確認收貨，請查看下方首次確認紀錄。" : "已確認收貨，請查看更新後的紀錄。");
      try { await refresh(); } catch { if (alive.current && isCurrentWebSession(scope)) setMessage("收貨已確認，物流資料暫時無法更新，請重新載入紀錄。"); }
    } catch (cause) {
      if (!alive.current || !isCurrentWebSession(scope)) return;
      if (dispatched) { setUnknown(true); setOpen(false); setError("尚未確認收貨結果，請先重新載入收貨紀錄，勿重複送出。"); }
      else setError(failureKind(cause) === 'conflict' ? "集運資料已更新，請重新載入後再確認。" : "收貨確認尚未完成，請重新載入確認結果或聯絡客服。");
      try { await refresh(); } catch { /* Preserve the original failure and request key for safe retry. */ }
    } finally { flight.current = false; if (alive.current && isCurrentWebSession(scope)) setSending(false); }
  };
  return <section className="space-y-3 rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm" aria-label="集運確認收貨">
    <h4 className="font-semibold">台灣收貨確認 · {shipmentNo || "單號尚未提供"}</h4>
    <p className="text-muted-foreground"><UiText id="copy.5cc47772962518c987f3" fallback={"收到貨物後，您或工作人員都可確認收貨。付款與包裹資料須已核對，送出後保留首次確認紀錄。"} /></p>
    {completion?.deliveredAt && <p>送達時間：<time>{displayTime(completion.deliveredAt)}</time></p>}
    {completion?.completedAt ? <div role="status" className="space-y-1">
      <p className="font-semibold">已確認收貨完成</p>
      <p>首次確認：{completion.completedByRole === "MEMBER" ? "會員" : completion.completedByRole === "STAFF" ? "工作人員" : "確認者尚未提供"} · <time>{displayTime(completion.completedAt)}</time></p>
    </div> : <>
      {loading ? <p role="status">正在確認是否可收貨…</p> : !eligible && <p>{loadError ? "收貨資格暫時無法確認，請重新載入或聯絡客服。" : reasonLabel(completion?.ineligibleReason)}</p>}
      <Button className="min-h-11" disabled={!eligible || busy || unknown || confirmed.current} onClick={() => { if (eligible && !busy && !unknown && !confirmed.current) { previewRevision.current = revision ?? null; setMessage(""); setOpen(true); } }}>{staff ? "工作人員確認收貨完成" : "確認已收到貨物"}</Button>
    </>}
    <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => { const scope = getWebSession(); void refresh().catch(() => { if (alive.current && isCurrentWebSession(scope)) setError("重新載入失敗，請稍後再試。"); }); }}>重新載入收貨紀錄</Button>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 font-bold text-red-900">{error}</p>}
    {message && <p role="status">{message}</p>}
    <Dialog open={open && !completion?.completedAt} onOpenChange={value => { if (!busy) setOpen(value); }}>
      <DialogContent><DialogHeader><DialogTitle>再次確認已收到貨物</DialogTitle><DialogDescription>集運單 {shipmentNo}。{staff ? "請確認已核實本單貨物送達。" : "請確認您已實際收到本單貨物。"}<UiText id="copy.1ea53d4aa3005b2421e1" fallback={"送出後保留第一次確認者與時間，無法撤銷。"} /></DialogDescription></DialogHeader>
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
  const refresh = async () => { const result = await query.refetch(); if (result.error) throw result.error; await Promise.all([utils.shipments.getById.invalidate({ id: shipmentId }), utils.shipments.list.invalidate()]); };
  return <CompletionUI key={shipmentId} shipmentId={shipmentId} shipmentNo={shipmentNo} status={status} completion={query.data} loading={query.isLoading} loadError={!user ? "請先登入本人帳戶。" : query.error?.message} pending={mutation.isPending} confirm={input => mutation.mutateAsync(input)} refresh={refresh} />;
}
export function StaffShipmentCompletion({ shipmentId, shipmentNo, status, onSafetyChange }: { shipmentId: number; shipmentNo: string | null; status: string; onSafetyChange?: CompletionUIProps["onSafetyChange"] }) {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const query = trpc.admin.shipments.completionInfo.useQuery({ shipmentId }, { enabled: !!user, retry: false });
  const mutation = trpc.admin.shipments.confirmComplete.useMutation();
  const refresh = async () => { const result = await query.refetch(); if (result.error) throw result.error; await Promise.all([utils.admin.shipments.getById.invalidate({ id: shipmentId }), utils.admin.shipments.list.invalidate()]); };
  return <CompletionUI key={shipmentId} staff shipmentId={shipmentId} shipmentNo={shipmentNo} status={status} completion={query.data} loading={query.isLoading} loadError={!user ? "請先登入具集運權限帳戶。" : query.error?.message} pending={mutation.isPending} confirm={input => mutation.mutateAsync(input)} refresh={refresh} onSafetyChange={onSafetyChange} />;
}
