import { UiText } from "@/components/UiText";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { CashWalletPanel1211 } from "@/components/CashWalletPanel1211";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Star } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { useWSRead } from "@/lib/v402WS/state";
import { cashScopeCurrent1211 } from "@/components/cashWallet1211";
import { useState } from "react";
import "@/components/cashWallet1211.css";

export default function Wallet() {
  return (
    <UserDashboardLayout>
      <WalletContent />
    </UserDashboardLayout>
  );
}
export function WalletContent() {
  const { user, sessionScope } = useAuth();
  // Layout and route gates are controlled by the containing page. Cash never depends on
  // pointsEnabled. This page mounts no deposit/withdraw/payment writer.
  if (
    !user ||
    user.id !== sessionScope.accountId ||
    !cashScopeCurrent1211(sessionScope)
  ) {
    return <p role="status"><UiText id="copy.9daa76f6479b06913a50" fallback={"正在確認我的錢包登入身分…"} /></p>;
  }
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">我的錢包</h1>
        <p><UiText id="copy.6e67d8b386c34281bf9e" fallback={"現金與積分各自列示，不合併為同一餘額。"} /></p>
      </header>
      <CashWalletPanel1211 />
      <PointsSection1211
        key={`${sessionScope.accountId}:${sessionScope.epoch}`}
      />
    </div>
  );
}
function PointsSection1211() {
  const utils = trpc.useUtils();
  const [page, setPage] = useState(1);
  const points = useWSRead("wallet-1211-original-points", () =>
    utils.client.wallet.points.query()
  );
  const ledger = useWSRead(`wallet-1211-original-points-ledger:${page}`, () =>
    utils.client.wallet.pointsLedger.query({ page, limit: 20 })
  );
  return (
    <section className="cash1211" aria-label="原積分錢包">
      <Card className="bg-gradient-to-br from-amber-500/10 to-amber-500/5 border-amber-500/20">
        <CardContent className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">積分錢包</h2>
              <p>可用積分（非現金）</p>
              <p
                className="text-3xl font-bold text-amber-600"
                aria-live="polite"
              >
                {points.value?.availablePoints != null
                  ? `${points.value.availablePoints} 積分`
                  : points.pending
                    ? "載入積分…"
                    : "尚未取得積分"}
              </p>
            </div>
            <Star aria-hidden="true" className="h-10 w-10 text-amber-500/30" />
          </div>
          <p><UiText id="copy.b3252e650a5b7d61d3a4" fallback={"沿用原積分規則與獨立帳本；此頁不建立新的積分折抵功能。已有積分須先依原流程處理，再抵用現金。"} /></p>
          {points.failureKind && (
            <p role="alert"><UiText id="copy.53a6261b4719275ef2b0" fallback={"積分資料未更新，請重新讀取；現金資料仍獨立可查。"} /></p>
          )}
          <button
            type="button"
            disabled={points.pending}
            onClick={() => void points.reload()}
          >
            重新讀取積分
          </button>
        </CardContent>
      </Card>
      <Card className="mt-4">
        <CardHeader>
          <CardTitle>原積分交易紀錄</CardTitle>
        </CardHeader>
        <CardContent>
          {ledger.failureKind && (
            <p role="alert"><UiText id="copy.0c233feb096a30f1c114" fallback={"積分交易資料未更新，請重新讀取。"} /></p>
          )}
          {!ledger.value ? (
            <p>{ledger.pending ? "載入積分交易…" : "尚未取得積分紀錄"}</p>
          ) : ledger.value.data.length ? (
            <ul className="cash1211-ledger">
              {ledger.value.data.map(row => (
                <li key={row.id}>
                  <div className="cash1211-heading">
                    <strong>
                      {row.type === "POINTS_REDEEM"
                        ? "積分抵用"
                        : "積分入帳／退還"}
                    </strong>
                    <span>
                      {row.pointsChange == null
                        ? "尚未取得積分變動"
                        : `${row.pointsChange} 積分`}
                    </span>
                  </div>
                  <p>{row.description}</p>
                  <p>
                    狀態：{row.status} ·{" "}
                    <time dateTime={new Date(row.createdAt).toISOString()}>
                      {new Date(row.createdAt).toLocaleString("zh-TW")}
                    </time>
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p>尚無積分交易紀錄。</p>
          )}
          <div className="cash1211-heading">
            <button
              type="button"
              disabled={ledger.pending}
              onClick={() => void ledger.reload()}
            >
              重新讀取積分紀錄
            </button>
            <p>第 {page} 頁</p>
            <button
              type="button"
              disabled={page <= 1 || ledger.pending}
              onClick={() => setPage(value => value - 1)}
            >
              上一頁積分紀錄
            </button>
            <button
              type="button"
              disabled={
                ledger.pending ||
                !ledger.value ||
                page * 20 >= ledger.value.total
              }
              onClick={() => setPage(value => value + 1)}
            >
              下一頁積分紀錄
            </button>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
