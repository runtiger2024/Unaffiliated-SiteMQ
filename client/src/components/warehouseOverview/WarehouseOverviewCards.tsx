import { UiText } from "@/components/UiText";
import type { ReactNode } from "react";
import { BRAND_ASSETS } from "@shared/brandVisuals";
import type {
  WarehouseInventory,
  WarehouseRecentRow,
} from "../../../../server/services/warehouseOverview";
import "./warehouseOverview.css";

export type OverviewCardState<T> = {
  data?: T;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
};
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="warehouse-overview-card" aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
function State({ loading, error, onRetry }: OverviewCardState<unknown>) {
  if (error)
    return (
      <div role="alert">
        <p>目前無法讀取此區資料，請重新確認登入與倉庫權限。</p>
        {onRetry && (
          <button type="button" onClick={onRetry}>
            重新載入
          </button>
        )}
      </div>
    );
  if (loading)
    return (
      <p role="status" aria-live="polite">
        正在讀取倉庫資料…
      </p>
    );
  return null;
}
export function WarehouseCapacityCard({
  data,
  ...state
}: OverviewCardState<WarehouseInventory>) {
  const blocked = state.loading || state.error || !data;
  return (
    <Card title="當前倉庫容量統計">
      {blocked ? (
        <State {...state} loading={!state.error} />
      ) : (
        <>
          <p className="warehouse-overview-notice">尚未設定容量上限</p>
          <p className="warehouse-overview-caption"><UiText id="copy.a7a94505330831a8be44" fallback={"以下為目前可確認的在庫量。"} /></p>
          <dl className="warehouse-overview-metrics">
            <div>
              <dt>在庫包裹</dt>
              <dd>{data.packages.toLocaleString()} 件</dd>
            </div>
            <div>
              <dt>原分箱紀錄</dt>
              <dd>{data.originalBoxes.toLocaleString()} 箱</dd>
            </div>
            <div>
              <dt>已填貨架位置</dt>
              <dd>{data.locatedPackages.toLocaleString()} 件</dd>
            </div>
            <div>
              <dt>未填位置</dt>
              <dd>{data.unlocatedPackages.toLocaleString()} 件</dd>
            </div>
            <div>
              <dt>已集運待出庫</dt>
              <dd>{data.reservedPackages.toLocaleString()} 件</dd>
            </div>
            <div>
              <dt>待會員認領</dt>
              <dd>{data.unclaimedPackages.toLocaleString()} 件</dd>
            </div>
            <div>
              <dt>待補資訊／退回補件</dt>
              <dd>{data.pendingInfoPackages.toLocaleString()} 件</dd>
            </div>
            <div>
              <dt>待資料審核</dt>
              <dd>{data.pendingReviewPackages.toLocaleString()} 件</dd>
            </div>
            <div>
              <dt>在庫異常標記</dt>
              <dd>{data.exceptionPackages.toLocaleString()} 件</dd>
            </div>
          </dl>
          {data.packages === 0 ? (
            <p className="warehouse-overview-caption"><UiText id="copy.26c3adc18872edf2db2e" fallback={"目前沒有可確認的在庫包裹。"} /></p>
          ) : null}
          <div className="warehouse-overview-measurement">
            <h3>已量測原箱材積</h3>
            <p className="warehouse-overview-volume">
              {data.measuredCbm === null
                ? "尚無完整尺寸量測"
                : `${formatCbm(data.measuredCbm)} m³（CBM）`}
            </p>
            <p>
              {data.measuredBoxes} 箱已量測；{data.unmeasuredBoxes}{" "}
              箱尺寸不完整。
            </p>
            <p>{data.packagesWithoutBoxes} 件包裹尚無原分箱紀錄。</p>
            <p className="warehouse-overview-caption"><UiText id="copy.667197c8442232ae248a" fallback={"僅加總原箱長×寬×高（公分換算），未量測箱與未建箱包裹未計入。這是部分已量測材積；不含材積重。工作狀態可重疊。"} /></p>
          </div>
        </>
      )}
    </Card>
  );
}
/** Display up to six decimals without rounding tiny positive measured volume down to zero. */
export function formatCbm(value: string) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "量測資料待確認";
  if (n > 0 && n < 0.000001) return n.toExponential(3);
  return n.toLocaleString("zh-TW", { maximumFractionDigits: 6 });
}
export function WarehouseRecentCard({
  data,
  ...state
}: OverviewCardState<WarehouseRecentRow[]>) {
  const blocked = state.loading || state.error || !data;
  return (
    <Card title="最近入庫歷史記錄">
      {blocked ? (
        <State {...state} loading={!state.error} />
      ) : data.length === 0 ? (
        <div className="warehouse-overview-empty">
          <img src={BRAND_ASSETS.emptyParcel} alt="" loading="lazy" />
          <p><UiText id="copy.3726bcea11d38dabe2b7" fallback={"此範圍尚無掃碼入庫紀錄。"} /></p>
          <p className="warehouse-overview-caption"><UiText id="copy.55edba80f68bbdb34fcf" fallback={"僅列入實際掃碼日誌，預報建立時間不列入。"} /></p>
        </div>
      ) : (
        <>
          <p className="warehouse-overview-caption">
            最近 {data.length}<UiText id="copy.c75aa3ca169381a791e4" fallback={"筆實際掃碼日誌，依入庫時間排序。"} /></p>
          <ol className="warehouse-overview-history">
            {data.map(row => (
              <li key={row.auditId}>
                <p className="warehouse-overview-tracking">
                  {row.trackingNumber}
                </p>
                <p>{row.productName}</p>
                <p className="warehouse-overview-caption">
                  {row.warehouseName} ·{" "}
                  {row.action === "CREATE_AND_SCAN_IN"
                    ? "未預報到倉，待認領"
                    : "掃碼入庫"}
                </p>
                <p>目前貨架位置：{row.shelfLocation?.trim() || "尚未填寫"}</p>
                <time dateTime={row.scannedAt}>
                  {new Date(row.scannedAt).toLocaleString("zh-TW")}
                </time>
              </li>
            ))}
          </ol>
        </>
      )}
    </Card>
  );
}
