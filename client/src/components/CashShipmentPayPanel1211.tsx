import { UiText } from "@/components/UiText";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import {
  getWebSession,
  subscribeWebSession,
  type WebSession,
} from "@/lib/v402W0/session";
import {
  cashMoney1211,
  cashInputCents1211,
  cashLookupIO1211,
  cashScopeCurrent1211,
  createCashPayment1211,
  type CashShipmentAPI1211,
  type CashLookupIO1211,
  type CashResult1211,
  type CashReceipt1211,
} from "./cashWallet1211";
import "./cashWallet1211.css";

export interface CashShipmentPayCommonProps1211 {
  shipmentId: number;
  revision: number;
  shipmentStatus: string;
  packingPending: boolean;
  /** Parent supplies the authorized rollout gate. Defaults to false. */
  writeEnabled?: boolean;
  /** Any change to parent pricing/points/proof identity invalidates a preview. Never a financial authority. */
  invalidationKey?: string;
  onLock?: (locked: boolean) => void;
  onApplied?: (result: CashResult1211) => void;
  onReceipt?: (receipt: CashReceipt1211) => void;
}
export type CashShipmentPayPanelProps1211 = CashShipmentPayCommonProps1211 &
  (
    | {
        api: CashShipmentAPI1211;
        scope: WebSession;
        lookupIO?: CashLookupIO1211;
      }
    | { api?: undefined; scope?: undefined; lookupIO?: undefined }
  );
export function CashShipmentPayPanel1211(props: CashShipmentPayPanelProps1211) {
  return props.api ? (
    <ScopedCashShipment1211
      key={`${props.scope.accountId}:${props.scope.epoch}:${props.shipmentId}:${props.revision}`}
      {...props}
    />
  ) : (
    <ConnectedCashShipment1211 {...props} />
  );
}
function ConnectedCashShipment1211(props: CashShipmentPayCommonProps1211) {
  const { user, sessionScope } = useAuth();
  const utils = trpc.useUtils();
  const mutation = trpc.cashWallet.applyShipment.useMutation({ retry: false });
  const api: CashShipmentAPI1211 = {
    previewShipment: input =>
      utils.cashWallet.previewShipment.fetch(input, {
        staleTime: 0,
        retry: false,
      }),
    applyShipment: input => mutation.mutateAsync(input),
    operationReceipt: input =>
      utils.cashWallet.operationReceipt.fetch(input, {
        staleTime: 0,
        retry: false,
      }),
  };
  if (!user || user.id !== sessionScope.accountId)
    return (
      <section className="cash1211">
        <p role="status">請先確認登入身分。</p>
      </section>
    );
  return (
    <ScopedCashShipment1211
      key={`${sessionScope.accountId}:${sessionScope.epoch}:${props.shipmentId}:${props.revision}`}
      {...props}
      api={api}
      scope={sessionScope}
    />
  );
}
function ScopedCashShipment1211(
  props: CashShipmentPayCommonProps1211 & {
    api: CashShipmentAPI1211;
    scope: WebSession;
    lookupIO?: CashLookupIO1211;
  }
) {
  const { scope, shipmentId, revision } = props;
  useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  const callbacks = useRef(props);
  callbacks.current = props;
  const [amount, setAmount] = useState("");
  const [approved, setApproved] = useState(false);
  const controller = useMemo(
    () =>
      createCashPayment1211({
        scope,
        shipmentId,
        revision,
        api: {
          previewShipment: input =>
            callbacks.current.api.previewShipment(input),
          applyShipment: input => callbacks.current.api.applyShipment(input),
          operationReceipt: input =>
            callbacks.current.api.operationReceipt(input),
        },
        io: props.lookupIO ?? cashLookupIO1211(scope.accountId!, shipmentId),
        canApply: () =>
          callbacks.current.writeEnabled === true &&
          callbacks.current.shipmentStatus === "PENDING_PAYMENT" &&
          !callbacks.current.packingPending,
        onLock: locked => callbacks.current.onLock?.(locked),
        onApplied: result => callbacks.current.onApplied?.(result),
        onReceipt: receipt => callbacks.current.onReceipt?.(receipt),
      }),
    [scope.accountId, scope.epoch, shipmentId, revision, props.lookupIO]
  );
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot
  );
  useEffect(() => {
    if (controller.getSnapshot().operationKey) {
      callbacks.current.onLock?.(true);
      void controller.receipt();
    } else if (controller.getSnapshot().phase === "blocked")
      callbacks.current.onLock?.(true);
    return () => controller.dispose();
  }, [controller]);
  useEffect(() => {
    controller.invalidatePreview();
    setApproved(false);
  }, [
    controller,
    props.invalidationKey,
    props.writeEnabled,
    props.packingPending,
    props.shipmentStatus,
  ]);
  if (!cashScopeCurrent1211(scope))
    return (
      <section className="cash1211">
        <p role="status"><UiText id="copy.542486b50fa63f4018c8" fallback={"登入身分已變更，請重新確認。"} /></p>
      </section>
    );
  const localEligible =
    props.writeEnabled === true &&
    props.shipmentStatus === "PENDING_PAYMENT" &&
    !props.packingPending &&
    Number.isSafeInteger(shipmentId) &&
    shipmentId > 0;
  const irrevocable = !!state.operationKey || state.phase === "blocked";
  const p = state.preview;
  const cents = cashInputCents1211(amount);
  const canConfirm =
    localEligible &&
    !irrevocable &&
    state.phase === "preview" &&
    !!p?.eligible &&
    !!p.confirmationToken &&
    p.requestedCashCents !== "0" &&
    p.requestedCashCents === cents &&
    approved;
  return (
    <section
      className="cash1211"
      aria-label="現金抵用集運運費"
      aria-busy={
        state.phase === "applying" ||
        state.phase === "previewing" ||
        state.checkingReceipt
      }
    >
      <h2>現金抵用集運運費</h2>
      <p><UiText id="copy.cbb06916cb48f26d756e" fallback={"只適用已存在、已核價、未付的集運單。已有積分先依原規則折抵，再以現金付款；現金不改變原應收與付款金額。抵用後不可新增積分折抵或修改抵用額。"} /></p>
      {!irrevocable &&
        (!localEligible ? (
          <p className="cash1211-notice">
            {!props.writeEnabled
              ? "現金抵用尚未開放；仍可在我的錢包查看現金資產。"
              : props.packingPending
                ? "本單尚在打包／核價，不能抵用現金。"
                : "本單目前非已核價未付狀態，不能抵用現金。"}
          </p>
        ) : (
          <>
            <label
              className="cash1211-label"
              htmlFor={`cash1211-amount-${shipmentId}`}
            ><UiText id="copy.db13cc8b5c59048fcf8e" fallback={"現金抵用金額（NT$，最多兩位小數）"} /></label>
            <input
              id={`cash1211-amount-${shipmentId}`}
              inputMode="decimal"
              value={amount}
              onChange={event => {
                setAmount(event.target.value);
                setApproved(false);
                controller.invalidatePreview();
              }}
            />
            {amount && cents === null && (
              <p role="alert"><UiText id="copy.00541e3622135ec0398a" fallback={"請輸入有效台幣金額，最多兩位小數；不會自動四捨五入。"} /></p>
            )}
            <button
              type="button"
              disabled={cents === null || state.phase === "previewing"}
              onClick={() => {
                setApproved(false);
                void controller.preview(cents!);
              }}
            ><UiText id="copy.27079effdb648167f6a9" fallback={"重新讀取並預覽抵用（尚未扣款）"} /></button>
          </>
        ))}
      {p && !irrevocable && (
        <div className="cash1211-preview" aria-live="polite">
          <h3>抵用預覽 · 尚未扣款</h3>
          <dl className="cash1211-breakdown">
            <dt><UiText id="copy.4ce1a8f16dc26192d1d7" fallback={"原應收 D（既有積分折抵後）"} /></dt>
            <dd>{cashMoney1211(p.feeCents)}</dd>
            <dt>可用現金</dt>
            <dd>{cashMoney1211(p.availableCashCents)}</dd>
            <dt>現金抵用 C</dt>
            <dd>{cashMoney1211(p.requestedCashCents)}</dd>
            <dt>本次餘款轉帳 T</dt>
            <dd>{cashMoney1211(p.remainingTransferCents)}</dd>
            <dt>預計抵用後現金餘額</dt>
            <dd>
              {p.availableCashCents !== null &&
              BigInt(p.availableCashCents) >= BigInt(p.requestedCashCents)
                ? cashMoney1211(
                    (
                      BigInt(p.availableCashCents) -
                      BigInt(p.requestedCashCents)
                    ).toString()
                  )
                : "尚未取得有效餘額"}
            </dd>
          </dl>
          {!p.eligible ? (
            <p className="cash1211-notice"><UiText id="copy.17639113ed06cda00646" fallback={"本單不符合現金抵用資格："} />{p.ineligibleReason ?? "資格尚未確認"}
            </p>
          ) : p.requestedCashCents === "0" ? (
            <p><UiText id="copy.cd1852d71943e4caf65e" fallback={"此預覽未選用現金，尚未扣款。"} /></p>
          ) : (
            <>
              <p><UiText id="copy.351b4b5b57b91034c5a4" fallback={"請核對 D = C + T。確認後即扣除現金；部分抵用仍須轉帳餘款，不能以預覽視為已付款。"} /></p>
              <label className="customer-choice cash1211-confirm">
                <input
                  type="checkbox"
                  checked={approved}
                  onChange={event => setApproved(event.target.checked)}
                /><UiText id="copy.64526f1f836d85104dee" fallback={"我已核對抵用金額與餘款，同意最後確認扣款。"} /></label>
              <button
                type="button"
                disabled={!canConfirm}
                onClick={() => void controller.apply()}
              >
                最後確認並扣除現金
              </button>
            </>
          )}
        </div>
      )}
      <div aria-live="polite">
        {state.phase === "applying" && (
          <p><UiText id="copy.7937e8adc0834c8773f7" fallback={"正在送出原現金抵用，請勿再次付款。"} /></p>
        )}
        {state.error && (
          <p role="alert" className="cash1211-notice">
            {state.error}
          </p>
        )}
        {state.result && (
          <div className="cash1211-result">
            <h3>
              {state.receipt?.authoritative.shipment?.releaseOperationId
                ? "原現金抵用收據（已退還）"
                : state.result.mode === "CASH_FULL"
                  ? "已以現金全額付款"
                  : "現金抵用已確認，仍須轉帳餘款"}
            </h3>
            <p>原應收 D：{cashMoney1211(state.result.feeCents)}</p>
            <p>
              實際現金抵用 C：{cashMoney1211(state.result.cashAppliedCents)}
            </p>
            <p>
              尚須轉帳 T：{cashMoney1211(state.result.remainingTransferCents)}
            </p>
            <p>抵用後餘額：{cashMoney1211(state.result.balanceAfterCents)}</p>
            <p>原操作收據：{state.result.operationId}</p>
            <p>
              原付款 #{state.result.paymentId} · 提交時集運狀態：
              {state.result.shipmentStatus}
            </p>
            {state.result.mode === "CASH_FULL" ? (
              <p><UiText id="copy.e3c9c9111bb61b284ac6" fallback={"此款使用現金，並非銀行轉帳；不需建立轉帳憑證。"} /></p>
            ) : (
              <p><UiText id="copy.ab96b9e264cc464d5b18" fallback={"請待原集運單重新讀取後，依原轉帳／憑證流程繳付餘款；本面板不提交憑證。"} /></p>
            )}
          </div>
        )}
        {state.receipt && (
          <div>
            <p>
              目前確認餘額：
              {cashMoney1211(state.receipt.authoritative.balanceCents)}
            </p>
            {state.receipt.authoritative.shipment && (
              <p>
                目前集運狀態：{state.receipt.authoritative.shipment.status} ·
                付款狀態：{state.receipt.authoritative.shipment.paymentStatus}
                {state.receipt.authoritative.shipment.releaseOperationId
                  ? " · 現金抵用已退還；原收據為歷史提交結果，不代表目前已付款。"
                  : ""}
              </p>
            )}
          </div>
        )}
      </div>
      {state.operationKey && (
        <button
          type="button"
          disabled={state.phase === "applying" || state.checkingReceipt}
          onClick={() => void controller.receipt()}
        ><UiText id="copy.a2222fe7e047f28ad22e" fallback={"查看原付款結果（不重新扣款）"} /></button>
      )}
    </section>
  );
}
