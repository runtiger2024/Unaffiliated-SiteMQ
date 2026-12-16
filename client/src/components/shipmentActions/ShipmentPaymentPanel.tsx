import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { ShipmentBenefitPanel } from "./ShipmentBenefitPanel";
import { SeaBenefitSelection } from "./SeaBenefitSelection";
import {
  getWebSession,
  isCurrentWebSession,
  subscribeWebSession,
} from "@/lib/v402W0/session";
import { cashMoney1211 } from "@/components/cashWallet1211";
import {
  actionButtonClass,
  actionPanelClass,
  actionStorageKey,
  clearActionKey,
  isDefiniteRejection,
  newActionKey,
  readActionKey,
  safePaymentHandoff,
  saveActionKey,
  validActionKey,
  type ActionScope,
  type CheckoutOptions,
  type CheckoutResult,
  type Gateway,
  type SeaFundingInput,
  type PaymentAPI,
} from "./contracts";

type Props = {
  shipmentId: number;
  shipmentNo: string | null;
  blocked?: boolean;
  onLock?: (locked: boolean) => void;
  onChanged?: () => void;
};
export function ShipmentPaymentPanel(props: Props) {
  const scope = useSyncExternalStore(
    subscribeWebSession,
    getWebSession,
    getWebSession
  );
  const utils = trpc.useUtils();
  const rpc = utils.client.shipments;
  const api: PaymentAPI = {
    options: input => rpc.checkoutOptions.query(input),
    receipt: input => rpc.checkoutReceipt.query(input),
    checkout: input => rpc.checkout.mutate(input),
  };
  if (scope.accountId === null) return <p><UiText id="copy.4a6528f2a926e95779df" fallback={"請登入後查看本人原付款。"} /></p>;
  return (
    <ShipmentPaymentContent
      key={`${scope.accountId}:${scope.epoch}:${props.shipmentId}`}
      {...props}
      scope={scope}
      api={api}
    />
  );
}

/** An exported real component, with only the external RPC seam injectable for offline tests. */
export function ShipmentPaymentContent(
  props: Props & { scope: ActionScope; api: PaymentAPI }
) {
  const { shipmentId: id, scope } = props;
  const latest = useRef(props);
  latest.current = props;
  const alive = useRef(true),
    flight = useRef(false),
    lookupFlight = useRef(false),
    lastReceipt = useRef(-Infinity);
  const operationKey = useRef<string | null>(null);
  const storageKey = actionStorageKey("payment", scope.accountId!, id);
  const [options, setOptions] = useState<CheckoutOptions | null>(null);
  const [result, setResult] = useState<CheckoutResult | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false),
    [reading, setReading] = useState(false);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const benefitLock = useRef(false);
  const [benefitLocked, setBenefitLocked] = useState(false);
  const lockBenefit = (locked: boolean) => { benefitLock.current = locked; setBenefitLocked(locked); };
  const [method, setMethod] = useState<"transfer" | Gateway | null>(null),
    [confirming, setConfirming] = useState(false);
  const [storageBlocked, setStorageBlocked] = useState(false);
  const [storedBenefit, setStoredBenefit] = useState(false);
  const current = () => alive.current && isCurrentWebSession(scope);
  const adoptKey = (value: string) => {
    operationKey.current = value;
    setKey(value);
  };
  const validResult = (value: CheckoutResult, expected: string) =>
    value.shipmentId === id &&
    value.operationKey === expected &&
    validActionKey(value.operationKey) &&
    ["ready", "paid", "unknown"].includes(value.state);
  const accept = (value: CheckoutResult, expected: string) => {
    if (!current() || !validResult(value, expected)) return false;
    setResult(value);
    if (value.state === "paid") {
      clearActionKey(storageKey);
      latest.current.onChanged?.();
    }
    return true;
  };
  const refreshOptions = async (seaFunding?: SeaFundingInput) => {
    if (!current() || lookupFlight.current || flight.current) return;
    lookupFlight.current = true;
    setReading(true);
    setError("");
    try {
      setConfirming(false);
      setMethod(null);
      const value = await latest.current.api.options({ id, ...(seaFunding ? { seaFunding } : {}) });
      if (!current()) return;
      if (value.shipmentId !== id) throw new Error("wrong shipment");
      setOptions(value);
      setConfirming(false);
      setMethod(null);
      if (value.operation) {
        const original = value.operation;
        if (
          original.shipmentId !== id ||
          !validActionKey(original.operationKey)
        )
          throw new Error("invalid original payment");
        // Server identity survives logout, local storage loss and another device.
        adoptKey(original.operationKey);
        saveActionKey(storageKey, original.operationKey);
        // Deliberately strip any accidental handoff from metadata discovery.
        const { appPaymentHandoff: _ignored, ...metadata } =
          original as CheckoutResult;
        setResult(metadata);
        if (original.state === "paid") clearActionKey(storageKey);
      }
    } catch {
      if (current()) {
        setOptions(null);
        setError("暫時無法讀取原單付款；可重新查詢，不會另建付款。");
      }
    } finally {
      lookupFlight.current = false;
      if (current()) setReading(false);
    }
  };
  useEffect(() => {
    alive.current = true;
    try {
      const saved = readActionKey(storageKey);
      if (saved) adoptKey(saved);
      setStoredBenefit(window.localStorage.getItem(`runpiggy_shipment_benefit_v1_${scope.accountId}_${id}`) !== null);
    } catch {
      setStorageBlocked(true);
      setError(
        "本機付款查詢紀錄無法讀取；先重新查詢伺服器原單，請勿另行付款。"
      );
    }
    void refreshOptions();
    return () => {
      alive.current = false;
    };
  }, [id, scope.accountId, scope.epoch]);
  const locked =
    !options ||
    reading ||
    benefitLocked ||
    storageBlocked ||
    (!!key && result?.state !== "paid");
  useEffect(() => {
    if (current()) latest.current.onLock?.(locked);
  }, [locked]);
  const openBlank = () => {
    try {
      const popup = window.open("about:blank", "_blank");
      if (popup) popup.opener = null;
      return popup;
    } catch {
      return null;
    }
  };
  const navigateHandoff = (value: CheckoutResult, popup: Window | null) => {
    if (!current()) {
      popup?.close();
      return;
    }
    if (value.method === "transfer") { popup?.close(); return; }
    const url =
      value.state === "ready" &&
      value.appPaymentHandoff?.gateway === value.method
        ? safePaymentHandoff(value.appPaymentHandoff.url)
        : null;
    if (!url) {
      popup?.close();
      if (value.state === "ready")
        setError("原付款連結尚未確認，請再次查詢原付款；不會重新送出。");
      return;
    }
    if (popup) {
      if (!popup.closed) popup.location.replace(url);
      else setNotice("原付款頁已關閉；付款狀態未改變，可再次點選續接原付款。");
    } else {
      // Same-page fallback retains an exact original-order return entry.
      const returnPath = `/dashboard/shipments?shipmentId=${id}&pay=1`;
      window.history.replaceState(window.history.state, "", returnPath);
      window.location.assign(url);
    }
  };
  const checkOriginal = async (resume = false) => {
    const original = operationKey.current;
    if (!current() || !original || flight.current || lookupFlight.current)
      return;
    if (Date.now() - lastReceipt.current < 1500) {
      setNotice("請稍候再查詢原付款；不會再次扣款。");
      return;
    }
    lastReceipt.current = Date.now();
    flight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const popup = resume ? openBlank() : null;
    try {
      const value = await latest.current.api.receipt({ id, key: original });
      if (!current()) {
        popup?.close();
        return;
      }
      if (value.state === "unconfirmed") {
        popup?.close();
        setNotice("原付款結果仍待確認，請稍後再查詢；請勿改用另一種方式付款。");
        return;
      }
      if (!accept(value, original)) {
        popup?.close();
        setError("原付款資料未能核對，請重新查詢。");
        return;
      }
      if (resume) navigateHandoff(value, popup);
    } catch {
      popup?.close();
      if (current())
        setError("原付款查詢暫時失敗，仍可重新查詢；不會重新送出付款。");
    } finally {
      flight.current = false;
      if (current()) setBusy(false);
    }
  };
  const submit = async () => {
    const snapshot = options,
      selected = method;
    if (
      !current() ||
      flight.current ||
      lookupFlight.current ||
      operationKey.current ||
      storageBlocked ||
      latest.current.blocked ||
      benefitLock.current ||
      !confirming ||
      !snapshot?.payable ||
      !snapshot.confirmationToken ||
      !selected ||
      !snapshot.options.some(o => o.id === selected)
    )
      return;
    // Check another tab's original key immediately before dispatch.
    try {
      const saved = readActionKey(storageKey);
      if (saved) {
        adoptKey(saved);
        setConfirming(false);
        return;
      }
    } catch {
      setStorageBlocked(true);
      setError("本機無法保存原操作，尚未送出付款。");
      return;
    }
    const original = newActionKey();
    if (!saveActionKey(storageKey, original)) {
      setError("尚未送出：請先允許瀏覽器儲存原付款查詢紀錄。");
      return;
    }
    flight.current = true;
    adoptKey(original);
    setBusy(true);
    setConfirming(false);
    setError("");
    const popup = openBlank();
    try {
      const value = await latest.current.api.checkout({
        id,
        method: selected,
        expectedRevision: snapshot.revision,
        confirmationToken: snapshot.confirmationToken,
        operationKey: original,
        ...(snapshot.seaPreview ? { seaFunding: snapshot.seaPreview.input } : {}),
      });
      if (!current()) {
        popup?.close();
        return;
      }
      if (accept(value, original)) navigateHandoff(value, popup);
      else {
        popup?.close();
        setNotice("付款結果未確認，請只查詢原付款。");
      }
    } catch (e) {
      popup?.close();
      if (current()) {
        if (isDefiniteRejection(e) && clearActionKey(storageKey)) {
          operationKey.current = null;
          setKey(null);
          setOptions(null);
          setMethod(null);
          setError("本次付款未受理，請重新讀取本單付款資格後再確認。");
        } else
          setNotice(
            "付款送出結果不明；已保留原操作，請只查詢原付款，勿重複付款。"
          );
      }
    } finally {
      flight.current = false;
      if (current()) setBusy(false);
    }
  };
  const selected = options?.options.find(o => o.id === method);
  const transfer =
    !key &&
    !benefitLocked &&
    options?.transferEnabled &&
    options.options.some(o => o.id === "transfer");
  return (
    <section
      id={`shipment-payment-${id}`}
      tabIndex={-1}
      className={actionPanelClass}
      aria-label="本單付款"
      aria-busy={busy || reading}
    >
      <h3 className="font-bold text-lg">繼續付款</h3>
      <p>
        原集運單：{props.shipmentNo}（#{id}）
      </p>
      <p className="text-sm"><UiText id="copy.6bb180dc8bbbde9bf839" fallback={"只處理本單原付款。關閉付款頁或返回本站不代表已付款，結果以伺服器原付款紀錄為準。"} /></p>
      {!key && !storageBlocked && options && (storedBenefit || options.payable && options.pointsEnabled) && !options.seaPreview ? <ShipmentBenefitPanel shipmentId={id} scope={scope} blocked={props.blocked || busy || reading || !options.payable || !options.pointsEnabled} onLock={lockBenefit} onChanged={() => { lockBenefit(false); void refreshOptions(); latest.current.onChanged?.(); }} /> : null}
      {!key && !storageBlocked && options?.seaPreview ? <SeaBenefitSelection id={id} scope={scope} preview={options.seaPreview} disabled={busy || reading || !!props.blocked} onPreview={refreshOptions} /> : null}
      <div aria-live="polite">
        {result?.state === "paid" ? (
          <p className="font-semibold"><UiText id="copy.c83248b2eb0236e57dac" fallback={"本單原付款已確認付款，請勿再次支付。"} /></p>
        ) : key ? (
          <p className="font-semibold">
            {result?.state === "ready"
              ? "原付款已準備，可續接同一筆付款。"
              : "原付款結果待確認，請勿重複付款或改用轉帳。"}
          </p>
        ) : (
          <p>
            {options?.reason ??
              (reading
                ? "正在讀取本單付款資格…"
                : "請依本單最新付款資格操作。")}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      {result && (
        <dl className="space-y-1">
          <div>本單金額：{cashMoney1211(result.baseCents)}</div>
          <div>手續費：{cashMoney1211(result.feeCents)}</div>
          <div className="font-semibold">
            合計：{cashMoney1211(result.totalCents)}
          </div>
        </dl>
      )}
      {key && result?.state !== "paid" && (
        <div className="flex flex-wrap gap-2">
          <Button
            className={actionButtonClass}
            disabled={busy || reading}
            onClick={() => void checkOriginal(false)}
          >
            查詢原付款結果
          </Button>
          {result?.state === "ready" && (
            <Button
              className={actionButtonClass}
              disabled={busy || reading || props.blocked}
              onClick={() => void checkOriginal(true)}
            >
              {result.method === "transfer" ? "查看原轉帳付款資料" : "繼續原信用卡付款"}
            </Button>
          )}
        </div>
      )}
      {!key && !storageBlocked && !benefitLocked && options?.payable && !props.blocked && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {options.options
              .filter(o => o.id !== "transfer" || !!options.seaPreview)
              .map(o => (
                <Button
                  key={o.id}
                  className={actionButtonClass}
                  aria-pressed={method === o.id}
                  variant={method === o.id ? "default" : "outline"}
                  disabled={busy || reading}
                  onClick={() => {
                    setMethod(o.id);
                    setConfirming(true);
                  }}
                >
                  {o.label}・{cashMoney1211(o.totalCents)}
                </Button>
              ))}
          </div>
          {confirming && selected && (
            <div
              className="rounded-lg border bg-background p-3 space-y-3"
              role="group"
              aria-label="確認本單付款"
            >
              <p className="font-semibold">
                請核對原單 {props.shipmentNo} 的 {selected.label}
              </p>
              <p>
                本單金額 {cashMoney1211(selected.baseCents)}；手續費{" "}
                {cashMoney1211(selected.feeCents)}；合計{" "}
                {cashMoney1211(selected.totalCents)}
              </p>
              <Button
                className={actionButtonClass}
                disabled={busy || reading}
                onClick={() => void submit()}
              >
                確認並前往付款
              </Button>
            </div>
          )}
        </div>
      )}
      {transfer && <BankTransferInfo shipmentId={id} />}
      <Button
        variant="outline"
        className={actionButtonClass}
        disabled={busy || reading}
        onClick={() => void refreshOptions(options?.seaPreview?.input)}
      >
        重新讀取本單付款資格
      </Button>
    </section>
  );
}

function BankTransferInfo({ shipmentId }: { shipmentId: number }) {
  const { data, refetch, isError } = trpc.public.setting.useQuery(
    { key: "bank_info" },
    { retry: false }
  );
  let bank: Record<string, unknown> | null = null;
  try {
    const raw = data?.value;
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      bank = parsed as Record<string, unknown>;
  } catch {
    /* read-only configuration */
  }
  return (
    <BankTransferDisplay
      shipmentId={shipmentId}
      bank={bank}
      failed={isError}
      onRetry={() => void refetch()}
    />
  );
}
export function BankTransferDisplay({
  shipmentId,
  bank,
  failed,
  onRetry,
}: {
  shipmentId: number;
  bank: Record<string, unknown> | null;
  failed?: boolean;
  onRetry?: () => void;
}) {
  const [notice, setNotice] = useState("");
  const rows = [
    ["銀行", bank?.bankName],
    ["分行", bank?.branch],
    ["戶名", bank?.holder],
    ["帳號", bank?.account],
  ].filter(
    (row): row is [string, string] => typeof row[1] === "string" && !!row[1]
  );
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setNotice("銀行資訊已複製");
    } catch {
      setNotice("無法自動複製，請選取上方銀行資訊複製。");
    }
  };
  return (
    <div
      className="rounded-lg border bg-background p-3 space-y-2"
      aria-label="本單銀行轉帳資訊"
    >
      <h4 className="font-semibold">銀行轉帳</h4>
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <p>
            {label}：<span className="break-all">{value}</span>
          </p>
          <Button
            variant="outline"
            className={actionButtonClass}
            onClick={() => void copy(value)}
          >
            複製{label}
          </Button>
        </div>
      ))}
      {rows.length ? (
        <Button
          variant="outline"
          className={actionButtonClass}
          onClick={() =>
            void copy(rows.map(([k, v]) => `${k}：${v}`).join("\n"))
          }
        >
          一鍵複製全部銀行資訊
        </Button>
      ) : (
        <p><UiText id="copy.f34db31c95932551af3a" fallback={"銀行資訊暫未取得，請先重新查詢，不要使用未核對帳號。"} /></p>
      )}
      {failed && (
        <Button
          variant="outline"
          className={actionButtonClass}
          onClick={onRetry}
        >
          重新讀取銀行資訊
        </Button>
      )}
      <p><UiText id="copy.6f6b3fac0f63573526ff" fallback={"轉帳後請使用本頁既有憑證上傳；仍須人工核款。"} /></p>
      <a
        className="inline-flex min-h-11 items-center underline"
        href={`#shipment-proof-${shipmentId}`}
      >
        前往本單轉帳憑證
      </a>
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}

export function ShipmentPaymentCTA({
  shipmentId,
  onOpen,
}: {
  shipmentId: number;
  onOpen: (id: number) => void;
}) {
  return (
    <Button
      className={`${actionButtonClass} font-bold my-2`}
      onClick={() => onOpen(shipmentId)}
    >
      繼續付款
    </Button>
  );
}
