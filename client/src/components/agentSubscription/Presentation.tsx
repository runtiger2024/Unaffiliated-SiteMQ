import type { ReactNode } from "react";
import { PiggyBank } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AgentStatusDTO, AgentPurchase } from "@shared/agentSubscription";
import { BRAND_PALETTE } from "@shared/brandVisuals";
import { dateText, moneyText, pointsText, planLabels, purchaseLabels, type OperationState } from "./model";

import { BrandArtwork } from "@/components/brand/BrandArtwork";

export function SubscriptionHeader({ admin = false }: { admin?: boolean }) {
  return <header className="rounded-3xl border p-6 sm:p-8" style={{ background: BRAND_PALETTE.cream, borderColor: BRAND_PALETTE.yellow, color: BRAND_PALETTE.ink }}>
    <div className="brand-live-header">{admin ? <span className="rounded-2xl bg-white/80 p-3"><PiggyBank aria-hidden className="h-8 w-8" /></span> : <BrandArtwork name="agentBadge" />}
      <div className="brand-live-copy"><p className="text-xs font-bold tracking-widest">小跑豬・回饋積分</p><h1 className="mt-1 text-2xl font-black">{admin ? "代理訂閱方案與人工審核" : "我的代理訂閱"}</h1></div></div>
    <p className="mt-4 leading-7">{admin ? "先保存方案草稿，再依已核准的開放階段處理真實訂單。保存設定不會啟用收費，也不會給予管理權限。" : "按月、季或年選擇繳費期間，都是同一種代理資格，不是三級會員。僅提供已開放的方案；採手動銀行轉帳，人工核准後才取得代理資格，不自動續扣。"}</p>
  </header>;
}
export function SubscriptionPanel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-4 rounded-2xl border bg-white p-5 sm:p-6" style={{ borderColor: BRAND_PALETTE.border }}><h2 className="text-lg font-bold">{title}</h2>{children}</section>;
}
export function ReadNotice({ children }: { children: ReactNode }) {
  return <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">{children}</p>;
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
export function RewardSummary({ status }: { status: AgentStatusDTO | null | undefined }) {
  const labels = { ACTIVE: "代理資格有效", EXPIRED: "代理資格已到期", INACTIVE: "尚未取得代理資格", UNAVAILABLE: "資格資料待確認" };
  return <SubscriptionPanel title="資格與回饋積分">
    <p className="font-semibold">{status ? labels[status.state] : "資格資料待確認"}</p>
    {status?.activePeriod && <p className="text-sm">有效期間：{dateText(status.activePeriod.startAt)} 至 {dateText(status.activePeriod.endAt)}（臺北時間，結束時間起不再有效）</p>}
    <p className="text-sm text-slate-600">資格與可提領數都以伺服器查詢結果為準，不以會員角色或繳費畫面判定。一般會員的回饋積分只能折抵運費。</p>
    <dl className="grid gap-3 sm:grid-cols-3">{[
      ["運費折抵餘額（回饋積分）", pointsText(status?.rewardPoints.availablePoints)],
      ["可提領額（回饋積分）", pointsText(status?.rewardPoints.withdrawablePoints)],
      ["已凍結積分", pointsText(status?.rewardPoints.frozenPoints)],
    ].map(([label, value]) => <div key={label} className="rounded-xl bg-[#FFFDF3] p-4"><dt className="text-sm text-slate-600">{label}</dt><dd className="mt-2 text-xl font-bold">{value}</dd></div>)}</dl>
    <ReadNotice>來源政策採 B：歷史積分與活動贈點只折運費，團購購物金不能轉現。同一筆新回饋可折抵或提領但不能兩領，凍結案件不能再折抵。到期前取得可提領來源的待確認、可用及凍結積分保留；斷訂期間新回饋永久只折運費，續訂也不追溯提領。續訂只恢復申請資格，不重發或重分類。新來源餘額、本人貢獻、排行與申請請至代理積分頁查詢真帳本。身分文件採公司人工核對本人證件與本人銀行資料，不是政府或銀行驗真；私有文件、本人銀行或稅務覆核未完成時仍不能提領，文件審核通過也不代表已匯款。待確認不是零，不遷移或清零原積分。</ReadNotice>
    <p className="text-sm">申請門檻：{pointsText(status?.minimumPoints)}；門檻設定不代表已具備提領資格。到期後不能提出新的提領申請，餘額與已受理案件仍保留。</p>
    {status?.rewardPoints.sources && <ul className="space-y-1 text-sm">{status.rewardPoints.sources.map(source => <li key={source.source}>{({ LEGACY: "歷史積分", PROMOTIONAL: "活動贈點", ELIGIBLE_COMMISSION: "核款時有效代理的新規則回饋來源", CONSUME_ONLY: "斷訂／未知資格來源（永久只折運費）" })[source.source]}：{pointsText(source.availablePoints)}，凍結 {pointsText(source.frozenPoints)}</li>)}</ul>}
    {!status?.rewardPoints.sources && <p className="text-sm text-slate-600">來源分組尚待查詢，不將未知視為零；代理積分頁以真帳本列出永久只折運費與有效代理來源，續訂不重分類。</p>}
    <a href="/dashboard/agent-rewards" className="inline-block rounded-lg border border-amber-300 bg-[#FFFDF3] px-3 py-2 text-sm font-bold">查看來源積分／貢獻排行榜／申請案件</a>
    {status && <p className="text-xs text-slate-500">查詢時間：{dateText(status.checkedAt)}。{status.message}</p>}
  </SubscriptionPanel>;
}
export function PurchaseSummary({ purchase: p }: { purchase: AgentPurchase }) {
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">訂單 #{p.id}・{planLabels[p.snapshot.planCode]}</h3><span className="rounded-full bg-amber-100 px-3 py-1 text-sm">{purchaseLabels[p.status]}</span></div>
    <p>此期費用：<strong>{moneyText(p.snapshot.moneyCents)}</strong> ／ {p.snapshot.months} 個月</p>
    <p className="text-sm">建立時間：{dateText(p.createdAt)}；價格設定版本 {p.snapshot.configRevision}；條款版本 {p.snapshot.termsVersion}</p>
    <p className="text-sm">{p.period ? `本期起訖：${dateText(p.period.startAt)} 至 ${dateText(p.period.endAt)}（臺北時間）` : "本期起訖：待人工核准後由伺服器確定；送出憑證不代表資格生效。"}</p>
    {p.customerReason && <ReadNotice>補件說明：{p.customerReason}</ReadNotice>}
    <details className="text-sm"><summary className="cursor-pointer font-medium">查看此筆訂單的條款與權益快照</summary><p className="mt-2 whitespace-pre-wrap leading-6">{p.snapshot.termsText}</p><p className="mt-2">本期回饋比例規則：{p.snapshot.commissionBps / 100}%；門檻 {pointsText(p.snapshot.minimumPoints)}。規則快照不代表已入帳或可提領。</p></details>
  </div>;
}
