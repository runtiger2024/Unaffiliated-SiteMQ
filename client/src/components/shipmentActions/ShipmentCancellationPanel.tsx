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
  type CancellationView,
} from "./contracts";

export const cancellationStateLabel: Record<CancellationView["state"], string> =
  {
    NONE: "尚無取消申請",
    PENDING_REVIEW: "取消申請待審核",
    PAYMENT_CHECK_REQUIRED: "取消意向已保留，原付款待核對",
    VOID_PENDING: "原發票作廢結果待確認，尚未完成取消",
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
export function CancellationStatus({ value }: { value: CancellationView }) {
  return (
    <div className="space-y-2" aria-live="polite">
      <p className="font-semibold">{cancellationStateLabel[value.state]}</p>
      <p>
        原付款：{value.paid ? "已付款（取消不抹除原付款）" : "依原付款紀錄核對"}
      </p>
      <p>發票：{invoiceLabel[value.invoiceStatus]}</p>
      <p>
        退款：
        {value.refundStatus === "MANUAL_REVIEW"
          ? "待人工核對處理；尚未自動退款"
          : "不需退款"}
      </p>
      {value.reason && (
        <p className="whitespace-pre-wrap">申請原因：{value.reason}</p>
      )}
      {value.blockReason && <p>{value.blockReason}</p>}
    </div>
  );
}
type Props = {
  shipmentId: number;
  shipmentNo: string | null;
  admin?: boolean;
  blocked?: boolean;
  onChanged?: () => void;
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
    <ShipmentCancellationContent
      key={`${scope.accountId}:${scope.epoch}:${props.shipmentId}:${props.admin}`}
      {...props}
      scope={scope}
      api={api}
    />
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
  const [view, setView] = useState<CancellationView | null>(null),
    [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false),
    [storageBlocked, setStorageBlocked] = useState(false);
  const [reason, setReason] = useState(""),
    [confirming, setConfirming] = useState(false),
    [error, setError] = useState("");
  const current = () => alive.current && isCurrentWebSession(scope);
  const accept = (value: CancellationView, fromRequest = false) => {
    if (!current() || value.shipmentId !== id) return false;
    setView(value);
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
        {props.admin ? "代提出取消／原單狀態" : "取消與退款狀態"}
      </h3>
      <p>
        原集運單：{props.shipmentNo}（#{id}）
      </p>
      {view && <CancellationStatus value={view} />}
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
          <div className="flex flex-wrap gap-2">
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
