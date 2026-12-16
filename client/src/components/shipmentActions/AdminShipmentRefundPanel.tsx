import { UiText } from "@/components/UiText";
import { formatMoney } from "@/lib/money";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { getWebSession, isCurrentWebSession, subscribeWebSession } from "@/lib/v402W0/session";
import type { AdminShipmentRefundView } from "@shared/shipmentRefund";
import { AdminActionBar } from "@/components/admin/AdminWorkspaces";
import { actionButtonClass, actionPanelClass, actionStorageKey, clearActionKey, newActionKey, readActionKey, saveActionKey, type ActionScope } from "./contracts";

type RefundInput = {
  shipmentId: number;
  paymentId: number;
  expectedRevision: number;
  expectedRefundedAmount: string;
  amount: string;
  operationKey: string;
  confirmed: true;
};
export type AdminShipmentRefundAPI = {
  status(input: { shipmentId: number }): Promise<AdminShipmentRefundView>;
  refund(input: RefundInput): Promise<AdminShipmentRefundView>;
  check(input: { shipmentId: number; paymentId: number; operationKey?: string }): Promise<AdminShipmentRefundView>;
};
const labels: Record<AdminShipmentRefundView["state"], string> = {
  UNAVAILABLE: "原付款待核對",
  NOT_REQUESTED: "尚未辦理刷退",
  PROCESSING: "刷退處理中",
  UNKNOWN: "刷退結果待確認",
  REFUNDED: "原路刷退已確認",
  FAILED: "刷退未完成",
};
const money = (value: string) => /^\d+(?:\.\d{1,2})?$/.test(value)
  ? `NT$ ${formatMoney(value)}`
  : "待核對";

export type AdminRefundWorkspaceState = { dirty: boolean; blocked: boolean };
type Props = { shipmentId: number; onChanged?: () => void; onWorkspaceStateChange?: (state: AdminRefundWorkspaceState) => void };
export function AdminShipmentRefundPanel(props: Props) {
  const scope = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  const utils = trpc.useUtils();
  if (scope.accountId === null) return null;
  const rpc = utils.client.admin.payments;
  const api: AdminShipmentRefundAPI = {
    status: input => rpc.shipmentRefundStatus.query(input),
    refund: input => rpc.refundShipment.mutate(input),
    check: input => rpc.checkShipmentRefund.mutate(input),
  };
  return <AdminShipmentRefundContent key={`${scope.accountId}:${scope.epoch}:${props.shipmentId}`} {...props} scope={scope} api={api} />;
}

export function AdminShipmentRefundContent(props: Props & { scope: ActionScope; api: AdminShipmentRefundAPI }) {
  const { shipmentId, scope } = props;
  const latest = useRef(props); latest.current = props;
  const alive = useRef(true), flight = useRef(false), originalKey = useRef<string | null>(null);
  const storageKey = actionStorageKey("admin-refund", scope.accountId!, shipmentId);
  const [view, setView] = useState<AdminShipmentRefundView | null>(null);
  const [quote, setQuote] = useState<AdminShipmentRefundView | null>(null);
  const [busy, setBusy] = useState(false), [unknown, setUnknown] = useState(false);
  const [storageBlocked, setStorageBlocked] = useState(false), [consented, setConsented] = useState(false);
  const [error, setError] = useState("");
  const current = () => alive.current && isCurrentWebSession(scope);
  const accept = (next: AdminShipmentRefundView) => {
    if (!current() || next.shipmentId !== shipmentId) return false;
    setView(next);
    if (originalKey.current && next.operationKey === originalKey.current && ["REFUNDED", "FAILED"].includes(next.state)) {
      if (clearActionKey(storageKey)) { originalKey.current = null; setUnknown(false); }
    }
    return true;
  };
  const refresh = async (): Promise<AdminShipmentRefundView | null> => {
    if (!current() || flight.current) return null;
    flight.current = true; setBusy(true); setError("");
    try {
      const next = await latest.current.api.status({ shipmentId });
      if (!accept(next)) { if (current()) setError("退款資料與原單不符，請重新查詢。"); return null; }
      return next;
    } catch {
      if (current()) setError("暫時無法核對原付款，或您沒有刷退權限；請重新查詢，不會送出退款。");
      return null;
    } finally { flight.current = false; if (current()) setBusy(false); }
  };
  useEffect(() => {
    alive.current = true;
    try { originalKey.current = readActionKey(storageKey); if (originalKey.current) setUnknown(true); }
    catch { setStorageBlocked(true); setError("本機退款紀錄無法讀取；請先查詢原付款，勿重複送出刷退。"); }
    void refresh();
    return () => { alive.current = false; };
  }, [shipmentId, scope.accountId, scope.epoch]);
  const preview = async () => {
    setQuote(null); setConsented(false);
    const next = await refresh();
    if (next?.canRefund && current() && !originalKey.current && !storageBlocked) setQuote(next);
  };
  const submit = async () => {
    if (!current() || flight.current || !quote?.canRefund || quote.paymentId === null || !consented || originalKey.current || storageBlocked) return;
    flight.current = true; setBusy(true); setError("");
    let key: string;
    try { key = newActionKey(); }
    catch {
      setError("無法建立單次刷退紀錄，尚未送出。請重新查詢原付款後再處理。");
      flight.current = false; setBusy(false); return;
    }
    if (!saveActionKey(storageKey, key)) {
      setStorageBlocked(true); setError("無法保存單次刷退紀錄，尚未送出。請查詢原付款後再處理。");
      flight.current = false; setBusy(false); return;
    }
    originalKey.current = key; setUnknown(true); setQuote(null); setConsented(false);
    try {
      const next = await latest.current.api.refund({ shipmentId, paymentId: quote.paymentId, expectedRevision: quote.revision, expectedRefundedAmount: quote.refundedAmount, amount: quote.remainingAmount, operationKey: key, confirmed: true });
      if (current()) {
        if (!accept(next)) setError("回應與原單不符，請查詢原退款；不要重複送出。");
        latest.current.onChanged?.();
      }
    } catch {
      if (current()) setError("尚未確認刷退結果。請按「查詢原退款結果」，不要重新申請刷退。");
    } finally { flight.current = false; if (current()) setBusy(false); }
  };
  const check = async () => {
    if (!current() || flight.current || !view || view.paymentId === null) return;
    flight.current = true; setBusy(true); setError(""); setQuote(null); setConsented(false);
    try {
      const key = originalKey.current ?? view.operationKey ?? undefined;
      const next = await latest.current.api.check({ shipmentId, paymentId: view.paymentId, ...(key ? { operationKey: key } : {}) });
      if (current()) {
        if (!accept(next)) setError("查詢結果與原單不符，請保留原紀錄並聯繫客服。");
        latest.current.onChanged?.();
      }
    } catch { if (current()) setError("暫時無法確認原退款。請稍後再查詢；不會再次送出刷退。"); }
    finally { flight.current = false; if (current()) setBusy(false); }
  };
  const unresolved = unknown || ["PROCESSING", "UNKNOWN"].includes(view?.state ?? "");
  useEffect(() => {
    latest.current.onWorkspaceStateChange?.({ dirty: quote !== null, blocked: busy || unresolved });
  }, [quote, busy, unresolved]);
  return <section className={actionPanelClass} aria-label="信用卡原路刷退">
    <h3 className="font-semibold">信用卡原路刷退</h3>
    <p className="text-sm"><UiText id="copy.8e4ad6d69b9b673f611e" fallback={"取消訂單、作廢發票與退款是不同進度；請在這裡核對原付款後辦理。"} /></p>
    {view && <div className="space-y-1" aria-live="polite">
      <p className="font-semibold">{labels[view.state]}</p>
      <p>原單：{view.shipmentNo || `集運單 ${shipmentId}`}</p>
      <p>付款方式：{view.methodLabel}</p>
      <p>原付款金額：{money(view.paidAmount)}</p>
      <p>已確認退款：{money(view.refundedAmount)}</p>
      <p>尚可退金額：{money(view.remainingAmount)}</p>
      {view.blockReason && <p>{view.blockReason}</p>}
    </div>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {unresolved && <p role="status"><UiText id="copy.172fd868587f0339fd15" fallback={"原刷退仍待確認，請只查詢原交易，不要再次送出。"} /></p>}
    {quote && <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
      <p className="font-semibold">確認將 {money(quote.remainingAmount)} 退回這筆原信用卡交易</p>
      <p>集運單：{quote.shipmentNo}；原付款紀錄：{quote.paymentId}<UiText id="copy.08e06a1f3975366277e8" fallback={"。不會轉入會員錢包。發卡銀行實際入帳時間依銀行作業。"} /></p>
      <label className="flex min-h-11 items-start gap-2 py-2"><input type="checkbox" checked={consented} onChange={event => setConsented(event.target.checked)} className="mt-1 h-5 w-5 shrink-0" /><span><UiText id="copy.595f1d363f307aa6a59e" fallback={"我已核對原單、原付款及退款金額，確認辦理原路刷退。"} /></span></label>
    </div>}
    <AdminActionBar status={busy ? "正在核對原付款與退款，請勿重複操作。" : unresolved ? "刷退結果待確認，請查詢原退款結果。" : quote ? "請核對原交易與金額，確認後才會送出刷退。" : view ? labels[view.state] : "原付款資料待核對"}>
      {quote && <><Button className={actionButtonClass} disabled={busy || !consented || unresolved || storageBlocked} onClick={() => void submit()}>確認刷退 {money(quote.remainingAmount)}</Button><Button variant="outline" className={actionButtonClass} disabled={busy} onClick={() => { setQuote(null); setConsented(false); }}>返回，不送出</Button></>}
      {(!unresolved || !view || view.paymentId === null) && !quote && <Button variant="outline" className={actionButtonClass} disabled={busy} onClick={() => { setQuote(null); setConsented(false); void refresh(); }}>{busy ? "正在核對…" : "重新讀取退款進度"}</Button>}
      {view?.canRefund && !quote && !unresolved && <Button className={actionButtonClass} disabled={busy || storageBlocked} onClick={() => void preview()}>辦理原路刷退</Button>}
      {view?.paymentId !== null && view && (view.canCheck || unresolved) && <Button variant="outline" className={actionButtonClass} disabled={busy} onClick={() => void check()}>查詢原退款結果</Button>}
    </AdminActionBar>
  </section>;
}
