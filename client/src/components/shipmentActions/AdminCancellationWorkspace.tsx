import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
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
  useEffect(() => { void reload(); }, [props.scope.accountId, props.scope.epoch]);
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
      {open && (
        <div id="cancellation-queue" className="space-y-4">
          <p>
            逐一核對原單、原付款、申請原因與原發票。核准取消不代表已退款；發票結果不明只能查核原票。
          </p>
          <Button
            className={actionButtonClass}
            variant="outline"
            disabled={busy}
            onClick={() => void reload()}
          >
            重新讀取取消申請
          </Button>
          {error && <p role="alert">{error}</p>}
          {!busy && !error && !rows.length && <p>目前沒有待處理取消申請。</p>}
          {rows.map(row => (
            <CancellationReviewCard
              key={`${row.shipmentId}:${row.requestKey}`}
              value={row}
              scope={props.scope}
              api={props.api}
              onOpenShipment={props.onOpenShipment}
              onChanged={() => {
                void reload();
                props.onChanged?.();
              }}
            />
          ))}
        </div>
      )}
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
}) {
  const [value, setValue] = useState(props.value),
    [decision, setDecision] = useState<"APPROVE" | "REJECT" | null>(null);
  const [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [unknown, setUnknown] = useState(false),
    [error, setError] = useState("");
  const latest = useRef(props);
  latest.current = props;
  const alive = useRef(true),
    flight = useRef(false),
    pendingKey = useRef<string | null>(null);
  const id = props.value.shipmentId,
    requestKey = props.value.requestKey;
  const storageKey = actionStorageKey(
    `review-${requestKey ?? "none"}`,
    props.scope.accountId!,
    id
  );
  const current = () => alive.current && isCurrentWebSession(props.scope);
  useEffect(() => {
    setValue(props.value);
  }, [props.value]);
  useEffect(() => {
    alive.current = true;
    try {
      pendingKey.current = readActionKey(storageKey);
      if (pendingKey.current) setUnknown(true);
    } catch {
      setUnknown(true);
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
      if (
        ["CANCELLED", "REJECTED"].includes(fresh.state) &&
        clearActionKey(storageKey)
      ) {
        pendingKey.current = null;
        setUnknown(false);
      }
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
    if (
      !current() ||
      flight.current ||
      pendingKey.current ||
      unknown ||
      !requestKey ||
      (action !== "CHECK" && (!decision || !reason.trim())) ||
      (value.state === "VOID_PENDING" && action !== "CHECK") ||
      (action !== "CHECK" && value.state !== "PENDING_REVIEW")
    )
      return;
    try {
      const saved = readActionKey(storageKey);
      if (saved) {
        pendingKey.current = saved;
        setUnknown(true);
        return;
      }
    } catch {
      setUnknown(true);
      setError("尚未送出：審核查詢紀錄無法儲存。");
      return;
    }
    const key = newActionKey();
    if (!saveActionKey(storageKey, key)) {
      setError("尚未送出：無法保存原審核查詢紀錄。");
      return;
    }
    pendingKey.current = key;
    flight.current = true;
    setBusy(true);
    setUnknown(true);
    setError("");
    setDecision(null);
    try {
      const fresh = await latest.current.api.review({
        shipmentId: id,
        requestKey,
        expectedRevision: value.revision,
        operationKey: key,
        decision: action,
        reason:
          action === "CHECK"
            ? "查核原付款與原票處理結果，不重複作廢"
            : reason.trim(),
      });
      if (!current()) return;
      if (fresh.shipmentId !== id || fresh.requestKey !== requestKey) {
        setError("審核結果與原申請不符，請只查詢原單。");
        return;
      }
      setValue(fresh);
      if (clearActionKey(storageKey)) {
        pendingKey.current = null;
        setUnknown(false);
      }
      // Always refresh the original status and the queue after CHECK / review.
      const status = await latest.current.api.status({ id });
      if (
        current() &&
        status.shipmentId === id &&
        status.requestKey === requestKey
      )
        setValue(status);
      if (current()) latest.current.onChanged();
    } catch (e) {
      if (current()) {
        if (isDefiniteRejection(e) && clearActionKey(storageKey)) {
          pendingKey.current = null;
          setUnknown(false);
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
    >
      <h4 className="font-semibold">
        原單 {label}（#{id}）
      </h4>
      <CancellationStatus value={value} refundLabel={props.refundLabel} />
      {props.inline ? <p>正在審核此原單的取消申請。核准不代表已完成取消或退款。</p> : <Button
        variant="outline"
        className={actionButtonClass}
        onClick={() => {
          if (current()) props.onOpenShipment(id);
        }}
      >
        查看原集運單
      </Button>}
      {unknown && (
        <p role="status">原審核待確認，現在只查詢狀態，不重送審核。</p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {!unknown && value.state === "PENDING_REVIEW" && (
          <>
            <Button
              className={actionButtonClass}
              disabled={busy}
              onClick={() => setDecision("APPROVE")}
            >
              核對並核准取消
            </Button>
            <Button
              variant="outline"
              className={actionButtonClass}
              disabled={busy}
              onClick={() => setDecision("REJECT")}
            >
              駁回申請
            </Button>
          </>
        )}
        {!unknown &&
          ["VOID_PENDING", "PAYMENT_CHECK_REQUIRED"].includes(value.state) && (
            <Button
              className={actionButtonClass}
              disabled={busy}
              onClick={() => void review("CHECK")}
            >
              查核原付款／發票作廢結果
            </Button>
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
      {decision && !unknown && value.state === "PENDING_REVIEW" && (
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
          <p>核准須先完成原票作廢確認，才可完成取消；退款仍需人工核對。</p>
          <label htmlFor={`review-reason-${id}`}>核對與審核原因（必填）</label>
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
              disabled={busy || !reason.trim()}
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
