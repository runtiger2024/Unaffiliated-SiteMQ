import { AdminRecordShell, useAdminLeaveGuard } from "@/components/admin/AdminWorkspaces";
import { useShipmentWorkspaceState, type ShipmentWorkspaceState } from "@/components/admin/workspace-3-shipment";
import { UiText } from "@/components/UiText";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import type {
  CancellationPaymentCheck,
  ProviderClosureEvidence,
} from "@shared/shipmentCancellation";
import {
  getWebSession,
  isCurrentWebSession,
  subscribeWebSession,
} from "@/lib/v402W0/session";
import { CancellationStatus } from "./ShipmentCancellationPanel";
import {
  actionButtonClass,
  actionPanelClass,
  actionStorageKey,
  clearActionKey,
  isDefiniteRejection,
  newActionKey,
  readActionKey,
  saveActionKey,
  type ActionScope,
  type CancellationAdminAPI,
  type CancellationView,
} from "./contracts";

type PaymentCheckView = CancellationView & {
  paymentCheck?: CancellationPaymentCheck;
  canCheckNewebpay?: boolean;
};
const paymentCheckLabels: Record<CancellationPaymentCheck["outcome"], string> =
  {
    UNPAID_TERMINAL: "原付款已確定終止且未付款",
    PAID: "原付款已付款，回已付款取消審核",
    PENDING: "原付款仍待確認，保留原包裹綁定",
    NOT_FOUND: "尚無可確認的原付款結果，保留原包裹綁定",
    UNKNOWN: "原付款結果不明，保留原包裹綁定",
  };

type Props = { onOpenShipment: (id: number) => void; onChanged?: () => void };
export function AdminCancellationWorkspace(props: Props) {
  const scope = useSyncExternalStore(
    subscribeWebSession,
    getWebSession,
    getWebSession
  );
  const utils = trpc.useUtils();
  const rpc = utils.client.admin.shipments;
  const api: CancellationAdminAPI = {
    status: input => rpc.cancellationStatus.query(input),
    queue: input => rpc.cancellationQueue.query(input),
    request: input => rpc.requestCancellation.mutate(input),
    review: input => rpc.reviewCancellation.mutate(input),
  };
  if (scope.accountId === null) return null;
  return (
    <AdminCancellationWorkspaceContent
      key={`${scope.accountId}:${scope.epoch}`}
      {...props}
      scope={scope}
      api={api}
    />
  );
}
export function AdminCancellationWorkspaceContent(
  props: Props & { scope: ActionScope; api: CancellationAdminAPI }
) {
  const [open, setOpen] = useState(true),
    [rows, setRows] = useState<CancellationView[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [recordStates, setRecordStates] = useState<Record<number, ShipmentWorkspaceState>>({});
  const reportRecord = useCallback((id: number, state: ShipmentWorkspaceState) => setRecordStates(current => current[id]?.dirty === state.dirty && current[id]?.blocked === state.blocked ? current : { ...current, [id]: state }), []);
  const canLeave = useAdminLeaveGuard(Object.values(recordStates).some(state => state.dirty), Object.values(recordStates).some(state => state.blocked));
  const alive = useRef(true),
    flight = useRef(false);
  const latest = useRef(props);
  latest.current = props;
  const current = () => alive.current && isCurrentWebSession(props.scope);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, [props.scope.epoch]);
  const reload = async () => {
    if (!current() || flight.current) return;
    flight.current = true;
    setBusy(true);
    setError("");
    try {
      const value = await latest.current.api.queue({ limit: 50 });
      if (current()) {
        if (!Array.isArray(value)) throw new Error("invalid queue");
        setRows(value);
      }
    } catch {
      if (current()) setError("取消申請暫時無法讀取，可重新查詢。");
    } finally {
      flight.current = false;
      if (current()) setBusy(false);
    }
  };
  useEffect(() => {
    void reload();
  }, [props.scope.accountId, props.scope.epoch]);
  return (
    <section className={actionPanelClass} aria-label="管理取消申請工作區">
      <Button
        className={actionButtonClass}
        variant="outline"
        aria-expanded={open}
        aria-controls="cancellation-queue"
        onClick={() => {
          if (!current()) return;
          setOpen(!open);
          if (!open) void reload();
        }}
      >
        取消申請{open ? "・收起" : "・展開"}
      </Button>
        <div id="cancellation-queue" hidden={!open} inert={!open ? true : undefined} className="space-y-4">
          <p><UiText id="copy.87866c741919705f7b26" fallback={"逐一核對原單、原付款、申請原因與原發票。核准取消不代表已退款；發票結果不明只能查核原票。"} /></p>
          <Button
            className={actionButtonClass}
            variant="outline"
            disabled={busy}
            onClick={() => void reload()}
          >
            重新讀取取消申請
          </Button>
          {error && <p role="alert">{error}</p>}
          {!busy && !error && !rows.length && <p><UiText id="copy.ed0fcf12139d4eca91c1" fallback={"目前沒有待處理取消申請。"} /></p>}
          <div hidden={selected !== null} inert={selected !== null ? true : undefined} className="space-y-2">
            {rows.map(row => <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3" key={`${row.shipmentId}:${row.requestKey}`}><div><p className="font-semibold">{row.shipmentNo || `#${row.shipmentId}`}</p><p>{row.customerReason ?? row.reason ?? "未提供申請原因"}</p></div><Button variant="outline" onClick={() => setSelected(row.shipmentId)}>查看取消申請</Button></div>)}
          </div>
          {rows.map(row => <div key={`${row.shipmentId}:${row.requestKey}`} hidden={selected !== row.shipmentId} inert={selected !== row.shipmentId ? true : undefined}>
            <AdminRecordShell title={`取消申請 · ${row.shipmentNo || `#${row.shipmentId}`}`} onBack={() => setSelected(null)} dirty={recordStates[row.shipmentId]?.dirty} blocked={recordStates[row.shipmentId]?.blocked}>
              <CancellationReviewCard value={row} scope={props.scope} api={props.api} onWorkspaceState={reportRecord} onOpenShipment={id => { if (canLeave()) props.onOpenShipment(id); }} onChanged={() => { void reload(); props.onChanged?.(); }} />
            </AdminRecordShell>
          </div>)}
        </div>
    </section>
  );
}

export function CancellationReviewCard(props: {
  value: CancellationView;
  inline?: boolean;
  refundLabel?: string;
  scope: ActionScope;
  api: CancellationAdminAPI;
  onOpenShipment: (id: number) => void;
  onChanged: () => void;
  onWorkspaceState?: (id: number, state: ShipmentWorkspaceState) => void;
}) {
  const [value, setValue] = useState(props.value),
    [decision, setDecision] = useState<
      "APPROVE" | "REJECT" | "CHECK" | "CLOSURE" | null
    >(null);
  const [closureReference, setClosureReference] = useState(""),
    [closureConfirmedAt, setClosureConfirmedAt] = useState(""),
    [closureEvidence, setClosureEvidence] = useState(""),
    [closureAttested, setClosureAttested] = useState(false),
    [closureUnknown, setClosureUnknown] = useState(false);
  const [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [unknown, setUnknown] = useState(false),
    [mustRefresh, setMustRefresh] = useState(false),
    [error, setError] = useState("");
  const latest = useRef(props);
  latest.current = props;
  const alive = useRef(true),
    flight = useRef(false),
    pendingKey = useRef<string | null>(null),
    closurePendingKey = useRef<string | null>(null);
  const id = props.value.shipmentId,
    requestKey = props.value.requestKey;
  const storageKey = actionStorageKey(
    `review-${requestKey ?? "none"}`,
    props.scope.accountId!,
    id
  );
  const closureStorageKey = actionStorageKey(
    `review-closure-${requestKey ?? "none"}`,
    props.scope.accountId!,
    id
  );
  const paymentCheck = (value as PaymentCheckView).paymentCheck;
  const canCheckNewebpay =
    (value as PaymentCheckView).canCheckNewebpay !== false;
  const canRecordClosure =
    value.state === "PAYMENT_CHECK_REQUIRED" &&
    canCheckNewebpay &&
    !!paymentCheck &&
    ["PENDING", "NOT_FOUND", "UNKNOWN"].includes(paymentCheck.outcome);
  const closureDate = new Date(closureConfirmedAt);
  const closureValid =
    closureReference.trim().length >= 4 &&
    closureReference.trim().length <= 200 &&
    !!closureConfirmedAt &&
    Number.isFinite(closureDate.getTime()) &&
    closureEvidence.trim().length >= 30 &&
    closureEvidence.trim().length <= 1000 &&
    closureAttested &&
    !!reason.trim();
  const clearPending = () => {
    const normalCleared = clearActionKey(storageKey);
    const closureCleared = clearActionKey(closureStorageKey);
    if (normalCleared) {
      pendingKey.current = null;
      setUnknown(false);
    }
    if (closureCleared) {
      closurePendingKey.current = null;
      setClosureUnknown(false);
    }
  };
  const clearOperation = (closure: boolean) => {
    if (!clearActionKey(closure ? closureStorageKey : storageKey)) return;
    if (closure) {
      closurePendingKey.current = null;
      setClosureUnknown(false);
    } else {
      pendingKey.current = null;
      setUnknown(false);
    }
  };
  const reconcileStatus = (fresh: CancellationView) => {
    if (
      ["CANCELLED", "REJECTED"].includes(fresh.state) ||
      (fresh.state === "PENDING_REVIEW" && fresh.paid)
    ) {
      clearPending();
      return;
    }
    // GET is read-only. Only an exact receipt proves the lost CHECK completed;
    // older servers without a receipt must leave the operation locked.
    const receipt = (fresh as PaymentCheckView).paymentCheck?.operationKey;
    if (receipt && receipt === pendingKey.current) clearOperation(false);
    if (receipt && receipt === closurePendingKey.current) clearOperation(true);
  };
  const dirty = !!reason || !!closureReference || !!closureConfirmedAt || !!closureEvidence || closureAttested;
  const blocked = busy || unknown || closureUnknown;
  useShipmentWorkspaceState(`cancel-review-${id}`, dirty, blocked);
  useEffect(() => { props.onWorkspaceState?.(id, { dirty, blocked }); }, [id, dirty, blocked, props.onWorkspaceState]);
  const current = () => alive.current && isCurrentWebSession(props.scope);
  useEffect(() => {
    setValue(props.value);
  }, [props.value]);
  useEffect(() => {
    alive.current = true;
    try {
      pendingKey.current = readActionKey(storageKey);
      if (pendingKey.current) setUnknown(true);
      closurePendingKey.current = readActionKey(closureStorageKey);
      if (closurePendingKey.current) setClosureUnknown(true);
    } catch {
      setUnknown(true);
      setClosureUnknown(true);
      setError("審核查詢紀錄無法讀取，請只查詢原單狀態。");
    }
    return () => {
      alive.current = false;
    };
  }, [id, requestKey, props.scope.epoch]);
  const refresh = async () => {
    if (!current() || flight.current) return;
    flight.current = true;
    setBusy(true);
    setError("");
    try {
      const fresh = await latest.current.api.status({ id });
      if (!current()) return;
      if (fresh.shipmentId !== id || fresh.requestKey !== requestKey) {
        setError("原申請身分已變更，請重新讀取工作區核對。");
        return;
      }
      setValue(fresh);
      setDecision(null);
      setMustRefresh(false);
      reconcileStatus(fresh);
      latest.current.onChanged();
    } catch {
      if (current())
        setError("原單查核暫時失敗，可再次查詢；不會重送審核或作廢。");
    } finally {
      flight.current = false;
      if (current()) setBusy(false);
    }
  };
  const review = async (action: "APPROVE" | "REJECT" | "CHECK") => {
    const checkingPayment =
      action === "CHECK" &&
      value.state === "PAYMENT_CHECK_REQUIRED" &&
      canCheckNewebpay;
    const recordingClosure = checkingPayment && decision === "CLOSURE";
    const operationStorageKey = recordingClosure
      ? closureStorageKey
      : storageKey;
    if (
      !current() ||
      flight.current ||
      closurePendingKey.current ||
      closureUnknown ||
      pendingKey.current ||
      unknown ||
      mustRefresh ||
      !requestKey ||
      (action !== "CHECK" && (decision !== action || !reason.trim())) ||
      (checkingPayment &&
        ((!recordingClosure && decision !== "CHECK") || !reason.trim())) ||
      (recordingClosure && (!canRecordClosure || !closureValid)) ||
      (action === "CHECK" &&
        !["VOID_PENDING", "PAYMENT_CHECK_REQUIRED"].includes(value.state)) ||
      (value.state === "VOID_PENDING" && action !== "CHECK") ||
      (action !== "CHECK" && value.state !== "PENDING_REVIEW")
    )
      return;
    try {
      const saved = readActionKey(operationStorageKey);
      if (saved) {
        if (recordingClosure) {
          closurePendingKey.current = saved;
          setClosureUnknown(true);
        } else {
          pendingKey.current = saved;
          setUnknown(true);
        }
        return;
      }
    } catch {
      setUnknown(true);
      if (recordingClosure) setClosureUnknown(true);
      setError("尚未送出：審核查詢紀錄無法儲存。");
      return;
    }
    const key = newActionKey();
    if (!saveActionKey(operationStorageKey, key)) {
      setError("尚未送出：無法保存原審核查詢紀錄。");
      return;
    }
    if (recordingClosure) {
      closurePendingKey.current = key;
      setClosureUnknown(true);
    } else {
      pendingKey.current = key;
      setUnknown(true);
    }
    flight.current = true;
    setBusy(true);
    setError("");
    setDecision(null);
    try {
      const input: Parameters<CancellationAdminAPI["review"]>[0] & {
        providerClosure?: ProviderClosureEvidence;
      } = {
        shipmentId: id,
        requestKey,
        expectedRevision: value.revision,
        operationKey: key,
        decision: action,
        reason:
          action === "CHECK" && !checkingPayment
            ? "只查核原發票作廢處理結果，不重複作廢、不送退款"
            : reason.trim(),
        ...(recordingClosure
          ? {
              providerClosure: {
                reference: closureReference.trim(),
                confirmedAt: closureDate.toISOString(),
                evidence: closureEvidence.trim(),
                scope: "ALL_PAYMENT_SESSIONS" as const,
                confirmed: true as const,
              },
            }
          : {}),
      };
      const fresh = await latest.current.api.review(input);
      if (!current()) return;
      if (fresh.shipmentId !== id || fresh.requestKey !== requestKey) {
        setError("審核結果與原申請不符，請只查詢原單。");
        return;
      }
      setValue(fresh);
      // The authoritative response acknowledges this operation even when the
      // payment remains unresolved. A later CHECK needs fresh human confirmation
      // and a new key; neither status reads nor queue refreshes dispatch CHECK.
      clearOperation(recordingClosure);
      setReason(""); setClosureReference(""); setClosureConfirmedAt(""); setClosureEvidence(""); setClosureAttested(false);
      reconcileStatus(fresh);
      try {
        const status = await latest.current.api.status({ id });
        if (
          current() &&
          status.shipmentId === id &&
          status.requestKey === requestKey
        ) {
          setValue(status);
          reconcileStatus(status);
        }
      } catch {
        if (current())
          setError(
            "本次審核已收到回覆，但原單狀態暫時無法更新；可只查詢原單狀態。"
          );
      }
      if (current()) latest.current.onChanged();
    } catch (e) {
      if (current()) {
        if (isDefiniteRejection(e) && clearActionKey(operationStorageKey)) {
          if (recordingClosure) {
            closurePendingKey.current = null;
            setClosureUnknown(false);
          } else pendingKey.current = null;
          setUnknown(!!pendingKey.current);
          setMustRefresh(true);
          setError("本次審核未受理，請先重新查詢原單狀態。");
        } else setError("審核結果待確認；請只查詢原申請，勿再次核准或作廢。");
      }
    } finally {
      flight.current = false;
      if (current()) setBusy(false);
    }
  };
  const label = value.shipmentNo || `#${id}`;
  return (
    <article
      className="min-w-0 rounded-lg border bg-background p-[12px] sm:p-4 space-y-3 [overflow-wrap:anywhere]"
      aria-label={`取消申請 ${label}`}
      aria-busy={busy}
    >
      <h4 className="font-semibold">
        原單 {label}（#{id}）
      </h4>
      <CancellationStatus value={value} refundLabel={props.refundLabel} />
      {paymentCheck && (
        <div
          className="min-w-0 space-y-2 whitespace-pre-wrap [overflow-wrap:anywhere]"
          aria-live="polite"
          aria-label="藍新原付款查核結果"
        >
          <p className="font-semibold">
            {paymentCheckLabels[paymentCheck.outcome]}
          </p>
          <p>{paymentCheck.message}</p>
          <p>查核時間：{paymentCheck.checkedAt}</p>
          {canRecordClosure && (
            <>
              <p><UiText id="copy.633a624df64beec4d0a1" fallback={"查無交易或未付款不代表付款頁已終止。若尚未取得藍新對所有原付款入口的關閉確認，請勿登錄或勾選。"} /></p>
              <Button
                variant="outline"
                className={actionButtonClass}
                disabled={busy || mustRefresh || unknown || closureUnknown}
                onClick={() => {
                  if (
                    !current() ||
                    pendingKey.current ||
                    closurePendingKey.current ||
                    unknown ||
                    closureUnknown
                  )
                    return;
                  setReason("");
                  setClosureReference("");
                  setClosureConfirmedAt("");
                  setClosureEvidence("");
                  setClosureAttested(false);
                  setDecision("CLOSURE");
                }}
              >
                已取得藍新關閉確認
              </Button>
            </>
          )}
        </div>
      )}
      {value.state === "CANCELLED" && (
        <p role="status"><UiText id="copy.355891dff73cf0530088" fallback={"本單已取消，包裹已恢復「已入庫」，可重新下單。"} /></p>
      )}
      {value.state === "PAYMENT_CHECK_REQUIRED" && (
        <p><UiText id="copy.4f34c95ac5285d62f245" fallback={"尚未完成取消；原付款結果未明前，保留原單與包裹綁定，不可重新使用包裹。"} /></p>
      )}
      {value.state === "VOID_PENDING" && (
        <p><UiText id="copy.26afee44ce8812f2a9e0" fallback={"此入口只查核原發票作廢結果，不執行藍新原付款查核，也不送退款。"} /></p>
      )}
      {props.inline ? (
        <p><UiText id="copy.f580178dc60f2350e923" fallback={"正在審核此原單的取消申請。核准不代表已完成取消或退款。"} /></p>
      ) : (
        <Button
          variant="outline"
          className={actionButtonClass}
          onClick={() => {
            if (current()) props.onOpenShipment(id);
          }}
        >
          查看原集運單
        </Button>
      )}
      {(unknown || closureUnknown) && (
        <p role="status">原審核待確認，現在只查詢狀態，不重送審核。</p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="sticky bottom-0 z-10 flex flex-wrap gap-2 rounded-lg border bg-background p-3">
        {!unknown && !closureUnknown && value.state === "PENDING_REVIEW" && (
          <>
            <Button
              className={actionButtonClass}
              disabled={busy || mustRefresh}
              onClick={() => setDecision("APPROVE")}
            >
              核對並核准取消
            </Button>
            <Button
              variant="outline"
              className={actionButtonClass}
              disabled={busy || mustRefresh}
              onClick={() => setDecision("REJECT")}
            >
              駁回申請
            </Button>
          </>
        )}
        {!unknown &&
          !closureUnknown &&
          canCheckNewebpay &&
          value.state === "PAYMENT_CHECK_REQUIRED" && (
            <Button
              className={actionButtonClass}
              disabled={busy || mustRefresh}
              onClick={() => {
                if (!current()) return;
                setReason("");
                setDecision("CHECK");
              }}
            >
              查核藍新原付款並取消
            </Button>
          )}
        {!unknown &&
          !closureUnknown &&
          (value.state === "VOID_PENDING" ||
            (value.state === "PAYMENT_CHECK_REQUIRED" &&
              !canCheckNewebpay)) && (
            <Button
              className={actionButtonClass}
              disabled={busy || mustRefresh}
              aria-label="查核原發票作廢結果"
              onClick={() => void review("CHECK")}
            ><UiText id="copy.4684b27a8046f6ac8f0d" fallback={"查核原付款／發票作廢結果"} /></Button>
          )}
        <Button
          variant="outline"
          className={actionButtonClass}
          disabled={busy}
          onClick={() => void refresh()}
        >
          只查詢原單取消狀態
        </Button>
      </div>
      {decision === "CHECK" &&
        !unknown &&
        !closureUnknown &&
        canCheckNewebpay &&
        value.state === "PAYMENT_CHECK_REQUIRED" && (
          <div
            className="min-w-0 rounded-lg border border-primary/40 bg-primary/5 p-[10px] sm:p-3 space-y-3 [overflow-wrap:anywhere]"
            role="group"
            aria-label="藍新原付款查核與取消確認"
          >
            <p className="font-bold">
              查核前核對：原單 {label}（#{id}）
            </p>
            <p>
              原申請原因：{value.customerReason ?? value.reason ?? "未提供"}
            </p>
            <p><UiText id="copy.4544aecf80913a15454a" fallback={"只查核藍新原付款，不送退款，也不建立新付款。"} /></p>
            <p><UiText id="copy.ad45f23b82a5c6a1c13b" fallback={"僅原付款已確定終止且未付款、無開票／實體出貨時，才取消原單並將包裹恢復「已入庫」，可重新下單。"} /></p>
            <p><UiText id="copy.8a7d6e8fea8a4d62ec26" fallback={"結果不明時保留原單與包裹綁定，不宣稱取消成功；若查到有付款，回已付款取消審核，不在此直接取消或退款。"} /></p>
            <label className="block" htmlFor={`payment-check-reason-${id}`}>
              原付款核對原因（必填）
            </label>
            <Textarea
              id={`payment-check-reason-${id}`}
              value={reason}
              maxLength={500}
              required
              className="min-h-24 min-w-0 px-[10px] whitespace-pre-wrap [overflow-wrap:anywhere]"
              onChange={e => setReason(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                className={actionButtonClass}
                disabled={busy || mustRefresh || !reason.trim()}
                onClick={() => void review("CHECK")}
              ><UiText id="copy.fa3b97a794ad900fa3b6" fallback={"確認查核此原付款並依結果取消"} /></Button>
              <Button
                variant="outline"
                className={actionButtonClass}
                disabled={busy}
                onClick={() => setDecision(null)}
              >
                返回，不送出查核
              </Button>
            </div>
          </div>
        )}
      {decision === "CLOSURE" &&
        canRecordClosure &&
        !unknown &&
        !closureUnknown && (
          <div
            className="min-w-0 rounded-lg border border-primary/40 bg-primary/5 p-[10px] sm:p-3 space-y-3 [overflow-wrap:anywhere]"
            role="group"
            aria-label="登錄藍新人工關閉確認依據"
          >
            <p className="font-bold">
              登錄前核對：原單 {label}（#{id}）
            </p>
            <p>
              原申請原因：{value.customerReason ?? value.reason ?? "未提供"}
            </p>
            <p><UiText id="copy.3ac26673703f2e525cf3" fallback={"這是人工核對取得的藍新確認依據，不是 API 自動關閉付款。尚未取得藍新完整關閉確認，請不要勾選或送出。"} /></p>
            <p><UiText id="copy.baa3e986a5503bb80954" fallback={"僅完整管理員可登錄。伺服器仍會再查官方原交易；若已付款、退款結果不符、原付款未確定終止或有開票／實體出貨，均不在此直接取消。查核不送退款；結果不明仍保留原單與包裹綁定。"} /></p>
            <label className="block" htmlFor={`closure-reference-${id}`}><UiText id="copy.868a7b121cc2736769da" fallback={"藍新客服案件／書面確認編號（必填）"} /></label>
            <Textarea
              id={`closure-reference-${id}`}
              required
              minLength={4}
              maxLength={200}
              value={closureReference}
              rows={2}
              className="min-h-24 min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]"
              onChange={e => setClosureReference(e.target.value)}
            />
            <label className="block" htmlFor={`closure-confirmed-at-${id}`}><UiText id="copy.e8523058fd1d1b3f8a6a" fallback={"藍新確認時間（本地時間，必填）"} /></label>
            <Input
              id={`closure-confirmed-at-${id}`}
              type="datetime-local"
              required
              value={closureConfirmedAt}
              className="min-h-11 min-w-0"
              onChange={e => setClosureConfirmedAt(e.target.value)}
            />
            <label className="block" htmlFor={`closure-evidence-${id}`}><UiText id="copy.f7d83dd62fb4ea3fec42" fallback={"藍新確認內容（必填 30～1000 字）"} /></label>
            <Textarea
              id={`closure-evidence-${id}`}
              required
              minLength={30}
              maxLength={1000}
              value={closureEvidence}
              className="min-h-24 min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]"
              onChange={e => setClosureEvidence(e.target.value)}
            />
            <label className="block" htmlFor={`closure-reason-${id}`}><UiText id="copy.42d0f9dba02651f8ca46" fallback={"原付款核對與登錄原因（必填）"} /></label>
            <Textarea
              id={`closure-reason-${id}`}
              required
              maxLength={500}
              value={reason}
              className="min-h-24 min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]"
              onChange={e => setReason(e.target.value)}
            />
            <label
              className="flex min-h-11 items-start gap-2 whitespace-normal [overflow-wrap:anywhere]"
              htmlFor={`closure-attestation-${id}`}
            >
              <input
                id={`closure-attestation-${id}`}
                type="checkbox"
                required
                checked={closureAttested}
                className="mt-1 h-5 w-5 shrink-0 accent-primary"
                onChange={e => setClosureAttested(e.target.checked)}
              />
              <span><UiText id="copy.1bcc70832a24b2b6704c" fallback={"藍新已確認原商店訂單所有舊付款頁、銀行3D驗證及同單號付款均已關閉，不會再成功扣款；不是僅查無交易或顧客口頭未付款"} /></span>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                className={actionButtonClass}
                disabled={busy || mustRefresh || !closureValid}
                onClick={() => void review("CHECK")}
              >
                登錄關閉依據並查核取消
              </Button>
              <Button
                variant="outline"
                className={actionButtonClass}
                disabled={busy}
                onClick={() => setDecision(null)}
              >
                返回，不登錄關閉依據
              </Button>
            </div>
          </div>
        )}
      {decision &&
        (decision === "APPROVE" || decision === "REJECT") &&
        !unknown &&
        !closureUnknown &&
        value.state === "PENDING_REVIEW" && (
          <div
            className="rounded-lg border border-destructive/40 p-[10px] sm:p-3 space-y-3"
            role="group"
            aria-label="原單取消審核確認"
          >
            <p className="font-bold">
              {decision === "APPROVE" ? "核准" : "駁回"}前核對：原單 {label}（#
              {id}）
            </p>
            <p>原申請原因：{value.reason ?? "未提供"}</p>
            <p><UiText id="copy.80efe17d8a514e82c518" fallback={"核准須先完成原票作廢確認，才可完成取消；退款仍需人工核對。"} /></p>
            <label htmlFor={`review-reason-${id}`}>
              核對與審核原因（必填）
            </label>
            <Textarea
              id={`review-reason-${id}`}
              value={reason}
              maxLength={500}
              className="min-h-24 px-[10px]"
              onChange={e => setReason(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                className={actionButtonClass}
                disabled={busy || mustRefresh || !reason.trim()}
                onClick={() => void review(decision)}
              >
                {decision === "APPROVE"
                  ? "確認核准此原單取消"
                  : "確認駁回此原單申請"}
              </Button>
              <Button
                variant="outline"
                className={actionButtonClass}
                onClick={() => setDecision(null)}
              >
                返回核對
              </Button>
            </div>
          </div>
        )}
    </article>
  );
}
