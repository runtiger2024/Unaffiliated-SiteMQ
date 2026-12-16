import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import {
  getWebSession,
  subscribeWebSession,
  type WebSession,
} from "@/lib/v402W0/session";
import {
  cashMoney1211,
  cashScopeCurrent1211,
  type CashWalletAPI1211,
  type CashBalance1211,
  type CashOperations1211,
  type CashCursor1211,
} from "./cashWallet1211";
import "./cashWallet1211.css";

export type CashWalletPanelProps1211 =
  | { api: CashWalletAPI1211; scope: WebSession }
  | { api?: undefined; scope?: undefined };
export function CashWalletPanel1211(props: CashWalletPanelProps1211 = {}) {
  return props.api ? (
    <ScopedCashWallet1211
      key={`${props.scope.accountId}:${props.scope.epoch}`}
      {...props}
    />
  ) : (
    <ConnectedCashWallet1211 />
  );
}
function ConnectedCashWallet1211() {
  const { user, sessionScope } = useAuth();
  const utils = trpc.useUtils();
  const api: CashWalletAPI1211 = {
    balance: input =>
      utils.cashWallet.balance.fetch(input, { staleTime: 0, retry: false }),
    operations: input =>
      utils.cashWallet.operations.fetch(input, { staleTime: 0, retry: false }),
  };
  if (!user || user.id !== sessionScope.accountId)
    return (
      <section className="cash1211">
        <p role="status">請先確認登入身分。</p>
      </section>
    );
  return (
    <ScopedCashWallet1211
      key={`${sessionScope.accountId}:${sessionScope.epoch}`}
      api={api}
      scope={sessionScope}
    />
  );
}
function ScopedCashWallet1211({
  api,
  scope,
}: {
  api: CashWalletAPI1211;
  scope: WebSession;
}) {
  useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  const [balance, setBalance] = useState<CashBalance1211 | null>(null);
  const [operations, setOperations] = useState<CashOperations1211 | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true),
    ticket = useRef(0),
    flight = useRef(false);
  const apiRef = useRef(api);
  apiRef.current = api;
  const current = () => alive.current && cashScopeCurrent1211(scope);
  async function reload(cursor?: CashCursor1211) {
    if (!current() || flight.current) return;
    flight.current = true;
    const generation = ++ticket.current;
    setBusy(true);
    setError(null);
    try {
      const [nextBalance, nextOperations] = await Promise.all([
        apiRef.current.balance({}),
        apiRef.current.operations({ limit: 20, ...(cursor ? { cursor } : {}) }),
      ]);
      if (!current() || generation !== ticket.current) return;
      setBalance(nextBalance);
      setOperations(old =>
        cursor && old
          ? {
              ...nextOperations,
              data: [
                ...old.data,
                ...nextOperations.data.filter(
                  row => !old.data.some(item => item.id === row.id)
                ),
              ],
            }
          : nextOperations
      );
    } catch {
      if (current() && generation === ticket.current)
        setError(
          "未能更新現金資料；最後確認資料未更新，請重新讀取。此頁不提供抵用送出。"
        );
    } finally {
      flight.current = false;
      if (current() && generation === ticket.current) setBusy(false);
    }
  }
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    alive.current = true;
    void reloadRef.current();
    return () => {
      alive.current = false;
      ticket.current++;
    };
  }, [scope.accountId, scope.epoch]);
  if (!current())
    return (
      <section className="cash1211">
        <p role="status"><UiText id="copy.542486b50fa63f4018c8" fallback={"登入身分已變更，請重新確認。"} /></p>
      </section>
    );
  return (
    <section className="cash1211" aria-label="現金錢包" aria-busy={busy}>
      <header className="cash1211-heading">
        <h2>現金錢包</h2>
        <button type="button" onClick={() => void reload()} disabled={busy}>
          重新讀取現金資料
        </button>
      </header>
      <p><UiText id="copy.606600cd6e131d948d18" fallback={"已核准的溢繳款可抵用下一張已核價、未付的集運單運費。現金與積分分開計算，不提供儲值、提款或轉出。"} /></p>
      <div aria-live="polite">
        <p>台幣可用餘額</p>
        <p className="cash1211-amount">
          {balance
            ? balance.walletExists
              ? cashMoney1211(balance.balanceCents)
              : "尚無現金帳戶"
            : busy
              ? "載入現金餘額…"
              : "尚未取得餘額"}
        </p>
        {balance && (
          <p>
            最後確認：
            <time dateTime={balance.dataReadAt}>
              {dateText(balance.dataReadAt)}
            </time>
          </p>
        )}
        {error && (
          <p role="alert" className="cash1211-notice">
            {error}
          </p>
        )}
      </div>
      <h3>現金交易紀錄</h3>
      {!operations ? (
        <p>{busy ? "載入現金交易紀錄…" : "尚未取得現金交易紀錄"}</p>
      ) : !operations.data.length ? (
        <p><UiText id="copy.5f50821f120ad6aa657f" fallback={"尚無新現金交易紀錄；此處不代替舊積分紀錄。"} /></p>
      ) : (
        <ul className="cash1211-ledger">
          {operations.data.map(row => (
            <li key={row.id}>
              <div className="cash1211-heading">
                <strong>
                  {
                    {
                      OVERPAYMENT_CREDIT: "溢繳款入帳",
                      SHIPMENT_APPLY: "集運運費抵用",
                      SHIPMENT_RELEASE: "集運抵用退還",
                    }[row.kind]
                  }
                </strong>
                <span className="cash1211-money">
                  {row.direction === "CREDIT" ? "+" : "−"}
                  {cashMoney1211(row.amountCents)}
                </span>
              </div>
              <p>
                已入帳 ·{" "}
                <time dateTime={row.createdAt}>{dateText(row.createdAt)}</time>
              </p>
              <p>{row.description}</p>
              <p>操作後餘額：{cashMoney1211(row.balanceAfterCents)}</p>
              {row.shipmentId ? (
                <>
                  <p>
                    {row.kind === "OVERPAYMENT_CREDIT"
                      ? "來源集運單"
                      : "抵用集運單"}{" "}
                    #{row.shipmentId}
                  </p>
                  <a href={`/dashboard/shipments?shipmentId=${row.shipmentId}`}>
                    查看原集運單 #{row.shipmentId}
                  </a>
                </>
              ) : (
                <p>原集運單資料未提供</p>
              )}
            </li>
          ))}
        </ul>
      )}
      {operations?.nextCursor && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void reload(operations.nextCursor!)}
        >
          載入更多現金紀錄
        </button>
      )}
    </section>
  );
}
function dateText(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "時間尚未取得"
    : date.toLocaleString("zh-TW");
}
