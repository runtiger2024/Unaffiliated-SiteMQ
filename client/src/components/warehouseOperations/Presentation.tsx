import { AdminRuleHelp } from "@/components/admin/AdminWorkspaces";
import { UiText } from "@/components/UiText";
import type {
  SeaQuoteDTO,
  RemoteOperationsSummary,
  InspectionSnapshot,
} from "@shared/warehouseOperations";
import { formatWarehouseMoney } from "@shared/warehouseOperations";
import { warehouseStatusLabel } from "@/lib/warehouseUi";
import { FeatureDecoration } from "@/components/brand/FeatureArtwork";

export function RemoteOperationsCard({
  value,
}: {
  value: RemoteOperationsSummary;
}) {
  return (
    <section className="feature-panel space-y-4 p-5">
      <h2 className="feature-section-title font-semibold">偏遠派送核對</h2>
      <p>
        派送地區：{value.areaName ?? "待確認"} · {value.level ?? "等級待確認"} ·{" "}
        {value.resolutionStatus === "CONFIRMED" ? "已核對" : "待核對"}
      </p>
      <p>{value.matchedRuleId ? "已保存判定依據" : "未保存判定依據"}</p>
      <p>
        估算 {value.estimatedCbm ?? "待確認"} m³ × NT$
        {value.ratePerCbm ?? "待確認"}/m³
      </p>
      <div className="feature-data-grid">
        <div>
          <p>預估偏遠費：</p>
          <p className="font-bold">
            {formatWarehouseMoney(value.estimatedMoneyCents)}
          </p>
        </div>
        <div>
          <p>客服核定偏遠費：</p>
          <p className="font-bold">
            {formatWarehouseMoney(value.customerQuoteMoneyCents)}
          </p>
        </div>
        <div>
          <p>相對預估差額：</p>
          <p className="font-bold">
            {formatWarehouseMoney(value.differenceMoneyCents)}
          </p>
        </div>
      </div>
      <AdminRuleHelp title="已儲存費用與未知金額">
        <UiText
          id="copy.47001790b7c64d3c5b68"
          fallback={
            "只顯示本單已保存資料，不用目前費率回算舊單；預估費以客服確認報價為準，未知不是零元。"
          }
        />
      </AdminRuleHelp>
    </section>
  );
}
export function InspectionSnapshotCard({
  value,
}: {
  value: InspectionSnapshot;
}) {
  return (
    <section className="feature-panel space-y-4 p-5">
      <h2 className="feature-section-title font-semibold">
        客戶已選購的開箱服務
      </h2>
      <p className="feature-total font-bold">
        {value.quantity} 原始包裹 × {formatWarehouseMoney(value.unitMoneyCents)}{" "}
        = {formatWarehouseMoney(value.totalMoneyCents)}
      </p>
      <p>
        原包 {value.packageIds.join("、")}
        <UiText
          id="copy.1cb79d7cfef1d68d720b"
          fallback={"（拆成多外箱仍一次，合箱不減原包數）"}
        />
      </p>
      <AdminRuleHelp title="本案已同意的開箱服務說明">
        {value.terms}
      </AdminRuleHelp>
      <p>
        服務說明版號 {value.termsVersion} · 客戶同意時間{" "}
        {new Date(value.authorizedAt).toLocaleString("zh-TW")}
      </p>
    </section>
  );
}
export function SeaQuoteCard({ quote }: { quote: SeaQuoteDTO }) {
  return (
    <section className="feature-panel feature-quote space-y-4 p-5">
      <div className="brand-live-header">
        <FeatureDecoration name="logo" />
        <div className="brand-live-copy">
          <h2 className="text-xl font-semibold">
            海快報價 第{quote.quoteRevision}版
          </h2>
          <p>
            狀態：{warehouseStatusLabel(quote.state)} ／ 有效至：
            {new Date(quote.expiresAt).toLocaleString("zh-TW")}
          </p>
        </div>
      </div>
      <p>{quote.reason}</p>
      <h3 className="feature-section-title font-bold">
        最終外箱明細・箱數：{quote.packedUnits.length}
      </h3>
      <div
        className="feature-table-wrap"
        role="region"
        aria-label="最終外箱尺寸與來源明細，可橫向捲動"
        tabIndex={0}
      >
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th>最終外箱</th>
              <th>
                <UiText
                  id="copy.dad260ab91dcfecc99fb"
                  fallback={"每箱尺寸：長×寬×高（cm）"}
                />
              </th>
              <th>含包材重量（kg）</th>
              <th>內含原包裹／原箱號</th>
            </tr>
          </thead>
          <tbody>
            {quote.packedUnits.map((p) => (
              <tr key={p.id}>
                <td>{p.id}</td>
                <td>
                  {p.length}×{p.width}×{p.height}
                </td>
                <td>{p.weight}</td>
                <td>
                  {p.sources
                    .map((s) => `${s.packageId}/${s.sourceBoxNumber}`)
                    .join("、")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 className="feature-section-title font-bold">本版費用明細</h3>
      {quote.feeRows.map((r, i) => (
        <p className="feature-fee-row" key={i}>
          <span>{r.label}</span>
          <span className="font-semibold">
            {formatWarehouseMoney(r.moneyCents)}
          </span>
        </p>
      ))}
      <p className="feature-total font-bold text-xl">
        核定應付 {formatWarehouseMoney(quote.totalMoneyCents)}
      </p>
      <p className="text-sm leading-7">
        <UiText
          id="copy.01a582aaa65a881dd4a2"
          fallback={
            "到貨原箱不是最後外箱。客戶同意本版後才建立待付款；上傳憑證仍不等於核款。通知不是已讀／同意。"
          }
        />
      </p>
    </section>
  );
}
