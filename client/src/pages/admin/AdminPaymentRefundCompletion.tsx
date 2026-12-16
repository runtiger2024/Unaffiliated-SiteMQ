import { UiText } from "@/components/UiText";
import { formatMoneyCents } from "@/lib/money";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { CreateTRPCReact } from "@trpc/react-query";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { registerWebSessionCleaner } from "@/lib/v402W0/session";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AdminActionBar, AdminRecordShell, AdminRuleHelp, useAdminLeaveGuard } from "@/components/admin/AdminWorkspaces";
import {
  RefundApprovalConfirmation,
  RefundSelectedWork,
  originalRefundStateLabel,
  parseOriginalPaymentId,
  reviewRefundApproval,
  type RefundApprovalReview,
  type RefundWork,
} from "@/components/admin/workspace-18-refund";
import type { PaymentRefundCompletionRootRouter } from "../../../../server/routers/paymentRefundCompletion";

export { parseRefundMoney } from "@/components/admin/workspace-18-refund";
export const financeCompletionTrpc = trpc as unknown as CreateTRPCReact<PaymentRefundCompletionRootRouter, unknown>;
type Pending = { paymentId: number; kind: "APPROVAL" | "QUERY" | "CONFIRM"; operationKey: string };

export function AdminRefundCompletionContent({ accountId }: { accountId: number }) {
  const utils = financeCompletionTrpc.useUtils(), cache = useQueryClient(), storageKey = `finance-refund-pending-${accountId}`;
  const [paymentText, setPaymentText] = useState("");
  const [paymentId, setPaymentId] = useState<number | null>(null);
  const [amount, setAmount] = useState(""), [main, setMain] = useState(""), [evidence, setEvidence] = useState("");
  const [allocation, setAllocation] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<Pending | null>(null), [ready, setReady] = useState(false), [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [observation, setObservation] = useState<{ reference: string; refundOperationKey: string; matching: boolean } | null>(null), [ack, setAck] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false), [work, setWork] = useState<RefundWork>("review");
  const [review, setReview] = useState<RefundApprovalReview | null>(null), [dirty, setDirty] = useState(false);
  const [pickedRefund, setPickedRefund] = useState<string | null>(null);
  const scopeActive = useRef(true);
  const inFlight = useRef(false);
  const snapshot = financeCompletionTrpc.paymentRefundCompletion.adminSnapshot.useQuery({ paymentId: paymentId ?? 0 }, { enabled: paymentId !== null, retry: false });
  const approve = financeCompletionTrpc.paymentRefundCompletion.adminApprovePartial.useMutation({ retry: false });
  const query = financeCompletionTrpc.paymentRefundCompletion.adminQueryUnknown.useMutation({ retry: false });
  const confirm = financeCompletionTrpc.paymentRefundCompletion.adminConfirmAccepted.useMutation({ retry: false });
  const locked = !ready || busy || !!pending;
  const canLeave = useAdminLeaveGuard(dirty, locked);
  const data = snapshot.data?.paymentId === paymentId && !snapshot.error ? snapshot.data : null;
  const unknownRefunds = data?.intents.filter(intent => ["UNKNOWN", "DISPATCHING"].includes(intent.state)) ?? [];
  const selectedRefund = unknownRefunds.find(intent => intent.operationKey === pickedRefund) ?? (unknownRefunds.length === 1 ? unknownRefunds[0] : null);
  const snapshotUnavailable = !data || snapshot.isFetching || !!snapshot.error;

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const p = JSON.parse(raw);
        if (!["APPROVAL", "QUERY", "CONFIRM"].includes(p.kind) || !Number.isSafeInteger(p.paymentId) || p.paymentId <= 0 || !/^[A-Za-z0-9_-]{16,128}$/.test(p.operationKey)) throw Error("原操作識別待確認");
        setPending(p); setPaymentId(p.paymentId); setPaymentText(String(p.paymentId)); setWorkspaceOpen(true); setWork("result");
      }
      setReady(true);
    } catch { setMessage("無法可靠讀取原操作；請找管理員協助，不重送。"); }
  }, [storageKey]);
  useEffect(() => {
    scopeActive.current = true;
    const predicate = (q: { queryKey: readonly unknown[] }) => Array.isArray(q.queryKey[0]) && q.queryKey[0][0] === "paymentRefundCompletion";
    const clean = async () => {
      scopeActive.current = false;
      const p = cache.cancelQueries({ predicate }); cache.removeQueries({ predicate }); setObservation(null); setAllocation({}); await p;
    };
    const unregister = registerWebSessionCleaner(clean);
    return () => { unregister(); void clean(); };
  }, [cache]);

  async function accept(r: any, p: Pending) {
    if (!scopeActive.current) return;
    if (r?.state !== "CONFIRMED" || r.kind !== p.kind || r.operationKey !== p.operationKey) throw Error("保存結果仍待確認。");
    if (p.kind === "QUERY") {
      setObservation(r.canConfirmAccepted ? { reference: r.reference, refundOperationKey: r.refundOperationKey, matching: true } : null);
      setAck(false);
      setMessage(r.matching ? "已查到原交易的明確退刷紀錄；退款結果仍待確認且保持鎖定，須另行確認原動作已受理。" : "原查證已留紀錄，但證據不足，退款結果仍待確認，不能重送。");
    } else if (p.kind === "APPROVAL") {
      setMessage("已核准，尚未退刷。已保存這筆不可修改的部分退款核准紀錄。");
      setDirty(false); setReview(null);
    } else {
      setMessage("已受理，銀行入帳待核對。已確認原退刷動作接受，這不是銀行入帳證明。");
      setObservation(null); setAck(false);
    }
    sessionStorage.removeItem(storageKey);
    if (sessionStorage.getItem(storageKey) !== null) throw Error("原操作識別不能可靠清除。");
    setPending(null);
    await utils.paymentRefundCompletion.invalidate();
  }
  async function send(kind: Pending["kind"], fn: (operationKey: string) => Promise<unknown>) {
    if (!scopeActive.current || !ready || busy || inFlight.current || pending || !paymentId || sessionStorage.getItem(storageKey)) return;
    const p = { paymentId, kind, operationKey: crypto.randomUUID().replace(/-/g, "") };
    inFlight.current = true; setBusy(true);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(p));
      if (sessionStorage.getItem(storageKey) !== JSON.stringify(p)) throw Error("原識別未可靠保存。");
      setPending(p); await accept(await fn(p.operationKey), p);
    } catch (e) {
      if (scopeActive.current) { setPending(p); setMessage(`${e instanceof Error ? e.message : "結果未知"} 只查原操作，不換識別重送。`); }
    } finally { inFlight.current = false; if (scopeActive.current) setBusy(false); }
  }
  function touch() { setDirty(true); setReview(null); }
  function readOriginalPayment() {
    const nextId = parseOriginalPaymentId(paymentText);
    if (locked || nextId === null) return;
    if (paymentId !== null && nextId !== paymentId) {
      if (!canLeave()) return;
      setObservation(null); setAck(false); setAllocation({}); setAmount(""); setMain(""); setEvidence(""); setDirty(false); setReview(null); setPickedRefund(null); setMessage(""); setWork("review");
    }
    setWorkspaceOpen(true);
    if (nextId === paymentId) void snapshot.refetch();
    else setPaymentId(nextId);
  }
  function prepareApproval() {
    if (locked || snapshotUnavailable || !data?.approvalAllowed) return;
    try { setReview(reviewRefundApproval(data, { amount, main, evidence, allocation })); setMessage(""); }
    catch (e) { setMessage(e instanceof Error ? e.message : "金額不正確。"); }
  }
  function saveApproval() {
    if (locked || snapshotUnavailable || !data?.approvalAllowed || !review) return;
    try {
      const current = reviewRefundApproval(data, { amount, main, evidence, allocation });
      if (JSON.stringify(current) !== JSON.stringify(review)) { setReview(null); throw Error("原資料已更新，請重新核對這筆部分退款。"); }
      void send("APPROVAL", operationKey => approve.mutateAsync({ ...current, operationKey }));
    } catch (e) { setMessage(e instanceof Error ? e.message : "金額不正確。"); }
  }
  async function readPendingReceipt() {
    if (!pending || busy || inFlight.current || !scopeActive.current) return;
    const original = pending;
    inFlight.current = true; setBusy(true);
    try {
      const r = await utils.paymentRefundCompletion.adminOperationReceipt.fetch(original);
      if (!scopeActive.current) return;
      if (r.state === "UNKNOWN") setMessage("原操作仍未知，不能重送或自行清除。請由金融管理員查原付款。");
      else await accept(r, original);
    } catch (e) { if (scopeActive.current) setMessage(e instanceof Error ? e.message : "結果仍未知。"); }
    finally { inFlight.current = false; if (scopeActive.current) setBusy(false); }
  }
  const status = <div className="space-y-2">
    {snapshot.error && <p role="alert">{snapshot.error.message}<UiText id="copy.70a6662eda1c6dd8c676" fallback={"。沒有讀到不當成零或已通過。"} /></p>}
    {message && <p role="status" className="whitespace-pre-wrap break-words">{message}</p>}
    {pending && <section className="space-y-2 rounded-lg border p-3"><p className="break-all">待確認操作 {pending.operationKey}；新操作保持鎖住。</p><Button type="button" className="min-h-11 whitespace-normal" disabled={busy} onClick={() => void readPendingReceipt()}>只讀原操作收據，不重送</Button></section>}
  </div>;
  const reviewContent = <div className="space-y-4">
    {!data?.approvalAllowed && <p role="alert">原退款結果待確認，不能保存新的退款核准；請切換「查詢原結果」。</p>}
    {review && data ? <RefundApprovalConfirmation review={review} originalUnits={data.units} /> : <fieldset disabled={locked || snapshotUnavailable || !data?.approvalAllowed} className="space-y-4 rounded-lg border p-4">
      <legend className="px-2 font-semibold"><UiText id="copy.0f964ec52405475de614" fallback={"批准部分退款（保存後不可修改，不執行退刷）"} /></legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-2">退刷總額 NT$<Input inputMode="decimal" value={amount} onChange={e => { touch(); setAmount(e.target.value); }} /></label>
        <label className="space-y-2">其中主運費 NT$<Input inputMode="decimal" value={main} onChange={e => { touch(); setMain(e.target.value); }} /></label>
      </div>
      <label className="block space-y-2">審核依據／原案件識別<textarea className="min-h-28 w-full rounded-md border bg-background px-3 py-2 text-base" value={evidence} onChange={e => { touch(); setEvidence(e.target.value); }} /></label>
      {data?.units === null ? <p>{data.approvalAllowed ? "此單未選用運輸保障，請勿填寫無實際依據的終包分配。" : "原退款仍待查證，終包分配尚未提供；不推定未選保障，也不猜分配。"}</p> : data?.units?.map(unit => <label className="block space-y-2 break-words" key={unit.unitId}>原終包 {unit.unitId}；本箱剩餘 NT${formatMoneyCents(unit.cashCents)}；這次退主運費 NT$<Input inputMode="decimal" aria-label={`終包 ${unit.unitId} 退款金額`} value={allocation[unit.unitId] ?? ""} onChange={e => { touch(); setAllocation(value => ({ ...value, [unit.unitId]: e.target.value })); }} /></label>)}
      <p><UiText id="copy.27cf7bf1cf3552256100" fallback={"逐箱必須明確填金額；不退款的箱填 0。合計須等於主運費，不能平均猜分或跨箱超退。"} /></p>
    </fieldset>}
    <AdminRuleHelp title="部分退款核准規則">保存只核准原付款的部分退款，不執行退刷。金額、主運費與逐箱分配須依原案件核對，後端仍以原付款、原父單版本、已開發票與貨態驗證，不能以本頁核對繞過限制。</AdminRuleHelp>
  </div>;
  const resultContent = <div className="space-y-4">
    <section className="space-y-3 rounded-lg border p-4"><h3 className="font-semibold">選擇原退款紀錄</h3>
      {data?.intents.length === 0 && <p>本筆原付款目前沒有退款動作紀錄；不代表已退刷或銀行入帳。</p>}
      {data?.intents.map(intent => <section className="space-y-2 rounded-md border p-3" key={intent.operationKey}>
        <p className="break-all">原操作 {intent.operationKey}</p><p>{originalRefundStateLabel(intent.state)}；NT${formatMoneyCents(intent.amountMoneyCents)}</p>
        {["UNKNOWN", "DISPATCHING"].includes(intent.state) && <Button type="button" className="min-h-11 whitespace-normal" variant={selectedRefund?.operationKey === intent.operationKey ? "default" : "outline"} aria-pressed={selectedRefund?.operationKey === intent.operationKey} disabled={locked} onClick={() => { setPickedRefund(intent.operationKey); if (observation && observation.refundOperationKey !== intent.operationKey) { setObservation(null); setAck(false); } }}>選取這筆原退款</Button>}
      </section>)}
      {unknownRefunds.length > 1 && !selectedRefund && <p>請先選擇一筆原退款，再查詢原結果。</p>}
    </section>
    {observation && <section className="space-y-3 rounded-lg border p-4">
      <p className="break-all">這次核對的原退款 {observation.refundOperationKey}</p>
      <p className="break-all">查證收據 {observation.reference}<UiText id="copy.47052bd9713ed744d690" fallback={"。原退款紀錄已核對一致，不代表持卡人入帳。"} /></p>
      <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={ack} disabled={locked} onChange={e => setAck(e.target.checked)} /><UiText id="copy.1bf2ba3532c5dfe67c75" fallback={"我已核對原查證，明確確認退刷動作接受，了解不是銀行入帳"} /></label>
    </section>}
    <AdminRuleHelp title="原結果與銀行入帳">查詢原結果只查原退款並保存查證，不再送出退刷，也不自行解除原退款鎖。原退款動作被受理與持卡人銀行入帳不同；請以原紀錄核對，不手填成功或失敗。</AdminRuleHelp>
  </div>;

  return <main className="min-w-0 space-y-4">
    <h1 className="text-2xl font-semibold"><UiText id="copy.c2d44cd530f64f6522db" fallback={"退款案件：批准、查證與結果確認"} /></h1>
    <section hidden={workspaceOpen} inert={workspaceOpen ? true : undefined} className="space-y-4" aria-label="搜尋原付款與退款">
      <section className="space-y-3 rounded-lg border p-4"><h2 className="font-semibold">先找原付款與退款</h2>
        <label className="block space-y-2">原付款編號<Input value={paymentText} disabled={locked} onChange={e => setPaymentText(e.target.value)} /></label>
        <Button type="button" className="min-h-11 whitespace-normal" disabled={locked || parseOriginalPaymentId(paymentText) === null} onClick={readOriginalPayment}><UiText id="copy.2c7bf49f52c95a693696" fallback={"讀取原付款、終包與剩餘金額"} /></Button>
        <p className="text-sm text-muted-foreground">讀取後再選審核或查詢工作；讀取不會核准、退刷或確認受理。</p>
      </section>
      <nav aria-label="退款作業入口" className="space-y-3 rounded-lg border p-4">
        <p><UiText id="copy.00b27c235bc2df6eac18" fallback={"從原訂單處理退款，系統沿用原付款、退貨與發票證據。下方付款編號工具只適用本頁原有的部分退款批准／未知退款查證。"} /></p>
        <a className="block text-primary underline" href="/admin/shipments"><UiText id="copy.1fd83f0f88daea05da8c" fallback={"物流退款：集運單詳情 → 取消與原款退款"} /></a>
        <a className="block text-primary underline" href="/admin/mall/orders"><UiText id="copy.1ac3cfae3c6a513492ad" fallback={"商城退款：商城訂單詳情 → 退貨核准與原金流退款"} /></a>
        <a className="block text-primary underline" href="/admin/payments"><UiText id="copy.1a21f4716386b3c4415f" fallback={"付款管理：查原付款及物流退款"} /></a>
      </nav>
      {status}
    </section>
    {workspaceOpen && <AdminRecordShell title={`原付款 ${paymentId ?? "待讀取"}・退款作業`} summary={<div className="space-y-2">
      <p>這裡只核定原主運費與查原退款；已開發票、已出貨、無權限或未知金融結果仍由原規則阻擋。</p>
      {data && <p>原父單版本 {data.shipmentRevision ?? "待核對"}；可退 NT${data.remainingMoneyCents === null ? "待對帳" : formatMoneyCents(data.remainingMoneyCents)}；主運費剩餘 NT${data.remainingMainMoneyCents === null ? "待對帳" : formatMoneyCents(data.remainingMainMoneyCents)}</p>}
      {!data && !snapshot.error && <p role="status">正在讀取原付款與退款紀錄。</p>}
    </div>} dirty={dirty} blocked={locked} backLabel="返回查詢原付款" onBack={() => setWorkspaceOpen(false)}>
      {data && <RefundSelectedWork active={work} onSelect={setWork} review={reviewContent} result={resultContent} />}
      <AdminActionBar status={status}>
        {work === "review" && data && <>
          {review ? <><Button type="button" className="min-h-11 whitespace-normal" disabled={locked || snapshotUnavailable || !data.approvalAllowed} onClick={saveApproval}>保存這筆部分退款批准</Button><Button type="button" variant="outline" className="min-h-11" disabled={locked} onClick={() => setReview(null)}>返回修改金額與依據</Button></> : <Button type="button" className="min-h-11 whitespace-normal" disabled={locked || snapshotUnavailable || !data.approvalAllowed} onClick={prepareApproval}>核對部分退款內容</Button>}
        </>}
        {work === "result" && data && <>
          <Button type="button" className="min-h-11 whitespace-normal" disabled={locked || snapshotUnavailable || !selectedRefund} onClick={() => { if (selectedRefund) void send("QUERY", operationKey => query.mutateAsync({ paymentId: paymentId!, operationKey, refundOperationKey: selectedRefund.operationKey })); }}><UiText id="copy.24eee3b37b75002d200b" fallback={"查詢原退款結果（不會重複退刷，案件仍維持鎖定）"} /></Button>
          {observation && <Button type="button" className="min-h-11 whitespace-normal" disabled={locked || snapshotUnavailable || !ack} onClick={() => void send("CONFIRM", operationKey => confirm.mutateAsync({ paymentId: paymentId!, operationKey, refundOperationKey: observation.refundOperationKey, observationReference: observation.reference, acknowledgeNotBankSettlement: true }))}><UiText id="copy.c386a4f2763dd903c9fc" fallback={"確認原退款動作已被受理（寫入同一筆交易紀錄）"} /></Button>}
        </>}
        <Button type="button" variant="outline" className="min-h-11 whitespace-normal" disabled={busy || !paymentId} onClick={() => void snapshot.refetch()}>重新讀取原付款紀錄</Button>
      </AdminActionBar>
    </AdminRecordShell>}
  </main>;
}

export default function AdminPaymentRefundCompletion() {
  const auth = useAuth();
  return <AdminDashboardLayout>{auth.user?.role === "admin" ? <AdminRefundCompletionContent key={`${auth.user.id}:${auth.sessionScope.epoch}`} accountId={auth.user.id} /> : <p><UiText id="copy.61d298784f5a865444c6" fallback={"需要目前仍有效的完整管理員，其他職務不能批准金融退款。"} /></p>}</AdminDashboardLayout>;
}
