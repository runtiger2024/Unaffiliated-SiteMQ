import { useShipmentWorkspaceState } from "@/components/admin/workspace-3-shipment";
import { UiText } from "@/components/UiText";
import { CancellationReviewCard } from "./AdminCancellationWorkspace";
import { AdminShipmentRefundPanel } from "./AdminShipmentRefundPanel";
import { cancellationDisplayLabels } from "@shared/shipmentCancellationDisplay";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import {
  getWebSession,
  isCurrentWebSession,
  subscribeWebSession,
} from "@/lib/v402W0/session";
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
  type CancellationAPI,
  type CancellationAdminAPI,
  type CancellationView,
} from "./contracts";

export const cancellationStateLabel: Record<CancellationView["state"], string> =
  {
    NONE: "尚無取消申請",
    PENDING_REVIEW: cancellationDisplayLabels.PENDING_REVIEW,
    PAYMENT_CHECK_REQUIRED: cancellationDisplayLabels.PAYMENT_CHECK_REQUIRED,
    VOID_PENDING: cancellationDisplayLabels.VOID_PENDING,
    CANCELLED: "本單已取消",
    REJECTED: "取消申請已駁回",
  };
const invoiceLabel: Record<CancellationView["invoiceStatus"], string> = {
  NONE: "未開立",
  ISSUED: "已開立",
  VOID_PENDING: "原票作廢待確認",
  VOIDED: "原票已作廢",
  UNKNOWN: "原票狀態待核對",
};
export function CancellationStatus({ value, refundLabel }: { value: CancellationView; refundLabel?: string }) {
  return (
    <div className="space-y-2" aria-live="polite">
      <p className="font-semibold">{cancellationStateLabel[value.state]}</p>
      {value.state === "PENDING_REVIEW" && <p><UiText id="copy.45c2a3ef09b9bf169a28" fallback={"取消申請待審核；尚未完成取消。"} /></p>}
      {value.state === "VOID_PENDING" && <p>原發票作廢結果待確認；尚未完成取消。</p>}
      <p>
        原付款：{value.paid ? "已付款（取消不抹除原付款）" : "依原付款紀錄核對"}
      </p>
      <p>發票：{invoiceLabel[value.invoiceStatus]}</p>
      <p>
        退款：
        {refundLabel ?? (value.refundStatus === "MANUAL_REVIEW"
          ? "待人工核對處理；尚未自動退款"
          : "依原付款與退款紀錄核對；取消不代表已退款")}
      </p>
      {value.reason && (
        <p className="whitespace-pre-wrap">申請原因：{value.reason}</p>
      )}
      {value.blockReason && <p>{value.blockReason}</p>}
    </div>
  );
}
function RetainedAdminRefund({ shipmentId, onChanged }: { shipmentId: number; onChanged?: () => void }) {
  const [dirty, setDirty] = useState(false), [blocked, setBlocked] = useState(false);
  const scope = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  useShipmentWorkspaceState(`refund-${shipmentId}`, dirty, blocked);
  useEffect(() => {
    const read = () => { try { setBlocked(!!readActionKey(actionStorageKey("admin-refund", scope.accountId!, shipmentId))); } catch { setBlocked(true); } };
    read(); const timer = window.setInterval(read, 150); return () => window.clearInterval(timer);
  }, [scope.accountId, scope.epoch, shipmentId]);
  return <div onChangeCapture={() => setDirty(true)}><AdminShipmentRefundPanel shipmentId={shipmentId} onChanged={() => { setDirty(false); onChanged?.(); }} /></div>;
}
type Props = {
  shipmentId: number;
  shipmentNo: string | null;
  admin?: boolean;
  blocked?: boolean;
  onChanged?: () => void;
  reviewAPI?: CancellationAdminAPI;
  refundLabel?: string;
};
export function ShipmentCancellationPanel(props: Props) {
  const scope = useSyncExternalStore(
    subscribeWebSession,
    getWebSession,
    getWebSession
  );
  const utils = trpc.useUtils();
  const rpc = props.admin
    ? utils.client.admin.shipments
    : utils.client.shipments;
  const api: CancellationAPI = {
    status: input => rpc.cancellationStatus.query(input),
    request: input => rpc.requestCancellation.mutate(input),
  };
  if (scope.accountId === null) return null;
  return (
    <>
    <ShipmentCancellationContent
      key={`${scope.accountId}:${scope.epoch}:${props.shipmentId}:${props.admin}`}
      {...props}
      scope={scope}
      api={api}
      reviewAPI={props.admin ? { ...api, queue: input => utils.client.admin.shipments.cancellationQueue.query(input), review: input => utils.client.admin.shipments.reviewCancellation.mutate(input) } : undefined}
    />
    {props.admin && <RetainedAdminRefund key={`refund:${scope.accountId}:${scope.epoch}:${props.shipmentId}`} shipmentId={props.shipmentId} onChanged={props.onChanged}/>}
    </>
  );
}
export function ShipmentCancellationContent(
  props: Props & { scope: ActionScope; api: CancellationAPI }
) {
  const { shipmentId: id, scope } = props;
  const latest = useRef(props);
  latest.current = props;
  const alive = useRef(true),
    flight = useRef(false),
    originalKey = useRef<string | null>(null),
    requestIdentity = useRef<string | null>(null);
  const storageKey = actionStorageKey(
    props.admin ? "admin-cancel" : "cancel",
    scope.accountId!,
    id
  );
  const viewSignature = useRef<string | null>(null);
  const [view, setView] = useState<CancellationView | null>(null),
    [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false),
    [storageBlocked, setStorageBlocked] = useState(false);
  const [reason, setReason] = useState(""),
    [confirming, setConfirming] = useState(false),
    [error, setError] = useState("");
  useShipmentWorkspaceState(`cancel-request-${id}`, !!reason, busy || unknown || storageBlocked);
  const current = () => alive.current && isCurrentWebSession(scope);
  const accept = (value: CancellationView, fromRequest = false) => {
    if (!current() || value.shipmentId !== id) return false;
    const signature = `${value.revision}:${value.state}:${value.requestKey}`;
    const changed = viewSignature.current !== null && viewSignature.current !== signature;
    const firstFinalized = viewSignature.current === null && value.state === "CANCELLED";
    viewSignature.current = signature;
    setView(value);
    if (!fromRequest && (changed || firstFinalized)) latest.current.onChanged?.();
    // requestKey is server-generated, not the client operationKey. Adopt only
    // this original shipment's server request; unknown never dispatches another POST.
    if (originalKey.current && value.requestKey && !requestIdentity.current) {
      requestIdentity.current = value.requestKey;
      saveActionKey(`${storageKey}:request`, value.requestKey);
    }
    const terminalOriginal =
      value.requestKey === requestIdentity.current &&
      ["CANCELLED", "REJECTED"].includes(value.state);
    if (fromRequest || (originalKey.current && terminalOriginal)) {
      setReason("");
      if (clearActionKey(storageKey)) {
        clearActionKey(`${storageKey}:request`);
        originalKey.current = null;
        setUnknown(false);
      }
    }
    return true;
  };
  const refresh = async () => {
    if (!current() || flight.current) return;
    flight.current = true;
    setBusy(true);
    setError("");
    try {
      const value = await latest.current.api.status({ id });
      if (current() && !accept(value))
        setError("取消狀態與原單不符，請重新查詢。");
    } catch {
      if (current())
        setError("取消狀態暫時無法讀取，請重新查詢；不會再次送出取消。");
    } finally {
      flight.current = false;
      if (current()) setBusy(false);
    }
  };
  useEffect(() => {
    alive.current = true;
    try {
      requestIdentity.current = readActionKey(`${storageKey}:request`);
      const saved = readActionKey(storageKey);
      if (saved) {
        originalKey.current = saved;
        setUnknown(true);
      }
    } catch {
      setStorageBlocked(true);
      setError("本機取消查詢紀錄無法讀取，請先查詢原單狀態。");
    }
    void refresh();
    return () => {
      alive.current = false;
    };
  }, [id, scope.accountId, scope.epoch]);
  const submit = async () => {
    if (
      !current() ||
      flight.current ||
      originalKey.current ||
      storageBlocked ||
      props.blocked ||
      !confirming ||
      !view ||
      !(view.canCancelDirect || view.canRequestReview) ||
      (view.paid && !reason.trim())
    )
      return;
    try {
      const saved = readActionKey(storageKey);
      if (saved) {
        originalKey.current = saved;
        setUnknown(true);
        setConfirming(false);
        return;
      }
    } catch {
      setStorageBlocked(true);
      setError("尚未送出：本機取消查詢紀錄無法儲存。");
      return;
    }
    const key = newActionKey();
    if (!saveActionKey(storageKey, key)) {
      setError("尚未送出：請先允許瀏覽器儲存原取消查詢紀錄。");
      return;
    }
    requestIdentity.current = null;
    clearActionKey(`${storageKey}:request`);
    originalKey.current = key;
    flight.current = true;
    setBusy(true);
    setUnknown(true);
    setConfirming(false);
    setError("");
    try {
      const value = await latest.current.api.request({
        shipmentId: id,
        expectedRevision: view.revision,
        operationKey: key,
        reason: reason.trim() || "本人確認取消未付款原單",
      });
      if (!current()) return;
      if (accept(value, true)) latest.current.onChanged?.();
      else setError("取消結果未能核對，請只查詢原單狀態。");
    } catch (e) {
      if (current()) {
        if (isDefiniteRejection(e) && clearActionKey(storageKey)) {
          originalKey.current = null;
          setUnknown(false);
          setView(null);
          setError("本次取消未受理，請重新查詢原單能力與原因後再確認。");
        } else
          setError(
            "取消送出結果不明；已保留原操作，請只查詢狀態，不要重複申請。"
          );
      }
    } finally {
      flight.current = false;
      if (current()) setBusy(false);
    }
  };
  const needsReview = !!view?.paid || !view?.canCancelDirect;
  const canRequest =
    !!view &&
    (view.canCancelDirect || view.canRequestReview) &&
    !unknown &&
    !storageBlocked &&
    !props.blocked;
  return (
    <section
      className={actionPanelClass}
      aria-label={props.admin ? "管理端原單取消申請" : "本單取消與退款狀態"}
      aria-busy={busy}
    >
      <h3 className="font-bold">
        {props.admin ? "取消狀態與管理審核" : "取消與退款狀態"}
      </h3>
      <p>
        原集運單：{props.shipmentNo}（#{id}）
      </p>
      {view && (props.admin && props.reviewAPI && view.requestKey && ["PENDING_REVIEW", "VOID_PENDING", "PAYMENT_CHECK_REQUIRED"].includes(view.state) ? <CancellationReviewCard
        key={`${id}:${view.requestKey}`} value={view} scope={scope} api={props.reviewAPI}
        onOpenShipment={() => { /* Already on this exact original shipment. */ }}
        inline refundLabel={props.refundLabel}
        onChanged={() => { void refresh(); latest.current.onChanged?.(); }}
      /> : <CancellationStatus value={view} refundLabel={props.refundLabel} />)}
      {unknown && (
        <p role="status">
          取消操作待確認；只查詢同一原單與原申請，不重複送出。
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {canRequest && !confirming && (
        <Button
          variant="outline"
          className={actionButtonClass}
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          {needsReview ? "申請取消" : "取消本單"}
        </Button>
      )}
      {canRequest && confirming && (
        <div
          className="space-y-3 rounded-lg border bg-background p-3"
          role="group"
          aria-label="確認取消原單"
        >
          <p className="font-semibold">
            請再次核對原單 {props.shipmentNo}（#{id}）
          </p>
          <p>
            {needsReview
              ? "此為取消申請，需管理端核對原付款與原發票；不代表已取消，也不會自動退款。"
              : "確認後取消原單，合法釋回包裹及預留；如已有外部付款，將保留取消意向待核對，不會假稱取消成功。"}
          </p>
          <label htmlFor={`cancel-reason-${id}`}>
            取消原因{needsReview ? "（必填）" : "（選填）"}
          </label>
          <Textarea
            id={`cancel-reason-${id}`}
            value={reason}
            maxLength={500}
            onChange={e => setReason(e.target.value)}
            className="min-h-24"
          />
          <div className="sticky bottom-0 z-10 flex flex-wrap gap-2 rounded-lg border bg-background p-3">
            <Button
              variant="destructive"
              className={actionButtonClass}
              disabled={busy || (needsReview && !reason.trim())}
              onClick={() => void submit()}
            >
              {needsReview ? "確認送出取消申請" : "確認取消本單"}
            </Button>
            <Button
              variant="outline"
              className={actionButtonClass}
              disabled={busy}
              onClick={() => setConfirming(false)}
            >
              返回，不送出
            </Button>
          </div>
        </div>
      )}
      <Button
        variant="outline"
        className={actionButtonClass}
        disabled={busy}
        onClick={() => void refresh()}
      >
        重新查詢取消狀態
      </Button>
    </section>
  );
}
