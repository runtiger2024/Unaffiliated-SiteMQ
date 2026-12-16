import { UiText } from "@/components/UiText";
import { starBossQualification, starBossText } from "@/lib/starBossPresentation";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { AgentStatusDTO, AgentPurchase } from "@shared/agentSubscription";
import { dateText, memberPointsNotice, moneyText, pointsText, planLabels, purchaseLabels, type OperationState } from "./model";

import { BrandArtwork } from "@/components/brand/BrandArtwork";
import { FeatureDecoration, FeatureHero } from "@/components/brand/FeatureArtwork";
import { Info } from "lucide-react";

export function SubscriptionHeader({ admin = false, redesigned = false }: { admin?: boolean; redesigned?: boolean }) {
  if (redesigned) return <FeatureHero admin={admin} artwork={admin ? "admin" : "subscription"} title={admin ? "星星老闆訂閱方案與人工審核" : "成為星星老闆・年費憑證"} description={admin ? "依真實事件、憑證與銀行入帳逐筆核對；保存設定不等於開放，核准後才開通或接續期間。" : "首年全額銀行轉帳、憑證必填；人工核款開通，續年僅以可用合規星星回饋全額付款，不混付。"} />;
  return <header className="feature-hero subscription-hero">
    <div className="brand-live-header"><BrandArtwork name="agentBadge" />
      <div className="brand-live-copy"><p className="text-xs font-bold tracking-widest">小跑豬・回饋積分</p><h1 className="mt-1 text-2xl font-black">{admin ? "星星老闆訂閱方案與人工審核" : "我的星星老闆訂閱"}</h1></div></div>
    <p className="mt-4 leading-7">{admin ? "依已核准的開放階段審核真實申請，一鍵通過後自動開通／接續星星老闆期間；保存設定不會啟用收費，也不會給予管理權限。" : "星星老闆年費 NT$3,600／12 個臺北曆月。首次全額銀行轉帳且截圖必填；續年可全額用會員積分，人工核准後才生效，不自動續扣。"}</p>
  </header>;
}
export function SubscriptionPanel({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return <section className={`feature-panel subscription-panel space-y-4 p-5 sm:p-6 ${className}`}><h2 className="feature-section-title text-lg font-bold">{title}</h2>{children}</section>;
}
export function ReadNotice({ children }: { children: ReactNode }) {
  return <div role="status" className="feature-notice px-4 py-3 text-sm leading-6 text-amber-950"><Info size={20} aria-hidden="true" /><div>{children}</div></div>;
}
export function OperationNotice({ state, error, onRecover }: { state: OperationState; error?: string | null; onRecover: () => void }) {
  if (error) return <ReadNotice>{error}</ReadNotice>;
  if (state.phase === "draft") return null;
  return <div aria-live="polite" className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
    <p>{state.message}</p><p className="break-all text-xs">原操作識別：{state.operation.input.operationKey}</p>
    {state.phase === "confirmed" && state.operation.kind === "CONFIG" && "config" in state.result && <p>保存結果：版本 {state.result.revision}；總開關草稿{state.result.config.enabled ? "開啟" : "關閉"}；條款版本 {state.result.config.termsVersion}</p>}
    {state.phase === "unknown" && <Button variant="outline" onClick={onRecover}>只查詢原操作收據</Button>}
  </div>;
}
export function RewardSummary({ status, compact = false }: { status: AgentStatusDTO | null | undefined; compact?: boolean }) {
  return <SubscriptionPanel title="資格與會員積分">
    {!compact && <div className="feature-summary-decoration"><FeatureDecoration name="rewardTrophy" /></div>}
    <p className="font-semibold">{starBossQualification(status).label}</p>
    {status?.activePeriod && <p className="text-sm">有效期間：{dateText(status.activePeriod.startAt)} 至 {dateText(status.activePeriod.endAt)}<UiText id="copy.7a99ac0d48dcc8bf006f" fallback={"（臺北時間，結束時間起不再有效）"} /></p>}
    <p className="text-sm text-slate-600">{compact ? "1 點折 1 元，運費折抵上限 20%。只有有效期間的新推薦合規回饋具提現來源；普通與歷史點只折運費，到期保點。" : memberPointsNotice}</p>
    <dl className="feature-stats">{[
      ["可用會員積分", pointsText(status?.rewardPoints.availablePoints)],
      ["具可提領來源的可用積分", pointsText(status?.settlementPolicy === "B_ELIGIBLE_SOURCES" ? status.rewardPoints.withdrawablePoints : null)],
      ["已凍結積分", pointsText(status?.rewardPoints.frozenPoints)],
    ].map(([label, value]) => <div key={label} className="rounded-xl bg-[#FFFDF3] p-4"><dt className="text-sm text-slate-600">{label}</dt><dd className="mt-2 text-xl font-bold">{value}</dd></div>)}</dl>
    <details open={!compact}><summary className="font-semibold"><UiText id="copy.916ab075f71ced0b46ae" fallback={"完整來源、資格與到期規則"} /></summary><ReadNotice><UiText id="copy.b1ce6d5b086bb1989ce6" fallback={"一般會員也可透過推薦累積折運費點。只有有效星星老闆期間的新推薦回饋才可能具可提現來源；其他來源、歷史與活動點永久只供折抵，不會因訂閱或續年升級，團購購物金不能轉現。同一筆回饋可折抵或提領但不能兩領，凍結案件不能再折抵。到期前取得可提領來源的待確認、可用及凍結積分保留；續訂不追溯補點、不重發、不重分類。身分文件採公司人工核對本人證件與本人銀行資料，不是政府或銀行驗真；私有文件、本人銀行或稅務覆核未完成時仍不能提領，文件審核通過也不代表已匯款。待確認不是零，不遷移或清零原積分。"} /></ReadNotice>
    <p className="text-sm">申請門檻：{pointsText(status?.minimumPoints)}<UiText id="copy.ba5dd82c6f401fca2302" fallback={"；門檻設定不代表已具備提領資格。到期後不能提出新的提領申請，餘額與已受理案件仍保留。"} /></p>
    {status?.rewardPoints.sources && <ul className="space-y-1 text-sm">{status.rewardPoints.sources.map(source => <li key={source.source}>{({ LEGACY: "歷史積分", PROMOTIONAL: "活動贈點", ELIGIBLE_COMMISSION: "已核定的有效星星老闆新規則回饋來源", CONSUME_ONLY: "既存只折運費來源（永久不升級）" })[source.source]}：{pointsText(source.availablePoints)}，凍結 {pointsText(source.frozenPoints)}</li>)}</ul>}
    {!status?.rewardPoints.sources && <p className="text-sm text-slate-600"><UiText id="copy.585e13c8b2e2731be93e" fallback={"來源分組尚待查詢，不將未知視為零；星星老闆積分頁以真帳本列出永久只折運費與有效星星老闆來源，續訂不重分類。"} /></p>}
    </details>
    <a href="/dashboard/agent-rewards" className="inline-block rounded-lg border border-amber-300 bg-[#FFFDF3] px-3 py-2 text-sm font-bold"><UiText id="copy.4548dc53f62b843d1f46" fallback={"查看來源積分／貢獻排行榜／申請案件"} /></a>
    {status && <p className="text-xs text-slate-500">查詢時間：{dateText(status.checkedAt)}。{starBossText(status.message)}</p>}
  </SubscriptionPanel>;
}
export function PurchaseSummary({ purchase: p }: { purchase: AgentPurchase }) {
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">訂單 #{p.id}・{planLabels[p.snapshot.planCode]}</h3><span className="rounded-full bg-amber-100 px-3 py-1 text-sm">{purchaseLabels[p.status]}</span></div>
    <p>此期費用：<strong>{moneyText(p.snapshot.moneyCents)}</strong> ／ {p.snapshot.months} 個月</p>
    {p.payment?.method === "POINTS" && <p className="text-sm">全額會員積分 {pointsText(p.payment.points)}・{({ RESERVED: "已預留，待人工審核", CONSUMED: "已核准消耗", RELEASED: "已退回釋放", NONE: "狀態待確認" })[p.payment.status]}。不需轉帳或截圖。</p>}
    <p className="text-sm">建立時間：{dateText(p.createdAt)}；價格設定版本 {p.snapshot.configRevision}；條款版本 {p.snapshot.termsVersion}</p>
    <p className="text-sm">{p.period ? `本期起訖：${dateText(p.period.startAt)} 至 ${dateText(p.period.endAt)}（臺北時間）` : "本期起訖：待人工核准後由伺服器確定；送出憑證不代表資格生效。"}</p>
    {p.customerReason && <ReadNotice>補件說明：{p.customerReason}</ReadNotice>}
    <details className="text-sm"><summary className="cursor-pointer font-medium"><UiText id="copy.04e77db01bcbb837b58a" fallback={"查看此筆訂單的條款與權益快照（名稱僅展示對應，原版本不變）"} /></summary><p className="mt-2 whitespace-pre-wrap leading-6">{starBossText(p.snapshot.termsText)}</p><p className="mt-2">本期回饋比例規則：{p.snapshot.commissionBps / 100}%；門檻 {pointsText(p.snapshot.minimumPoints)}<UiText id="copy.6cdf7f4078ce3d436cee" fallback={"。規則快照不代表已入帳或可提領。"} /></p></details>
  </div>;
}
