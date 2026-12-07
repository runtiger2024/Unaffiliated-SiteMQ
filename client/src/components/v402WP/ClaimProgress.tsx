import { claimProgress, type SupplementPackage } from "@/lib/v402WP/controller";
const date = (value: string | Date | null | undefined) =>
  value && Number.isFinite(new Date(value).getTime())
    ? new Date(value).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })
    : "未提供";
export function ClaimProgress({ pkg }: { pkg: SupplementPackage }) {
  const state = claimProgress(pkg);
  if (!state) return null;
  return (
    <section
      aria-label="補件進度"
      className="rounded-lg border p-3 text-sm space-y-1"
    >
      <p className="font-semibold">{state}</p>
      <p>送審時間：{date(pkg.claimInfoSubmittedAt)}</p>
      <p>審核時間：{date(pkg.claimInfoReviewedAt)}</p>
      {pkg.status === "PENDING_INFO" && <p>請先補充商品資訊並送審；審核通過前不可付款或打包集運。</p>}
      {pkg.status === "PENDING_REVIEW" && <p>資料已送審；審核通過前不可付款或打包集運。</p>}
      {pkg.status === "PENDING_INFO" &&
        pkg.claimReviewStatus === "rejected" && (
          <p>
            需補充原因：
            {pkg.claimPublicRejectReason?.trim() ||
              "請補充資料；詳細原因請聯絡客服。"}
          </p>
        )}
      <p>以目前狀態為準；尚未確認的審核時間不作承諾。</p>
    </section>
  );
}
