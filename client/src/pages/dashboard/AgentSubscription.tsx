import { useEffect, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { ImageUpload } from "@/components/ImageUpload";
import { agentTrpc } from "@/components/agentSubscription/trpc";
import { newOperationKey, useAgentOperation } from "@/components/agentSubscription/useOperation";
import { useAgentQueryIsolation } from "@/components/agentSubscription/useQueryIsolation";
import { SubscriptionHeader, SubscriptionPanel, ReadNotice, RewardSummary, PurchaseSummary, OperationNotice } from "@/components/agentSubscription/Presentation";
import { canBuy, canProvideProof, errorMessage, isPaymentImageURL, moneyText, planLabels, proofInput, purchaseInput } from "@/components/agentSubscription/model";
import type { AgentPurchase, AgentCapabilities } from "@shared/agentSubscription";
import { z } from "zod";

export function configuredBank(raw: unknown) {
  try {
    const value = typeof raw === "string" ? JSON.parse(raw) : raw;
    const parsed = z.object({ bankName: z.string().trim().min(1), account: z.string().trim().min(1), holder: z.string().trim().min(1), branch: z.string().optional() }).safeParse(value);
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}
export default function AgentSubscription() {
  const auth = useAuth();
  useAgentQueryIsolation();
  return <UserDashboardLayout>
    {auth.loading ? <ReadNotice>正在確認登入狀態…</ReadNotice> : !auth.user ? <ReadNotice>請先登入，再查看自己的代理訂閱。</ReadNotice> :
      <AgentSubscriptionContent key={`${auth.user.id}:${auth.sessionScope.epoch}`} accountId={auth.user.id} />}
  </UserDashboardLayout>;
}
export function AgentSubscriptionContent({ accountId }: { accountId: number }) {
  const plans = agentTrpc.agentSubscriptions.getPlans.useQuery(undefined, { retry: false, refetchOnWindowFocus: false });
  const status = agentTrpc.agentSubscriptions.getMyStatus.useQuery(undefined, { retry: false, refetchOnWindowFocus: false });
  const [beforeId, setBeforeId] = useState<number | undefined>();
  const purchases = agentTrpc.agentSubscriptions.getMyPurchases.useQuery({ limit: 30, ...(beforeId ? { beforeId } : {}) }, { retry: false, refetchOnWindowFocus: false });
  // Use the existing setting without calculator's hard-coded bank fallback.
  const bankSetting = trpc.public.setting.useQuery({ key: "bank_info" }, { retry: false, refetchOnWindowFocus: false });
  const bank = bankSetting.error ? null : configuredBank(bankSetting.data?.value);
  const buy = agentTrpc.agentSubscriptions.createPurchase.useMutation({ retry: false });
  const proof = agentTrpc.agentSubscriptions.submitProof.useMutation({ retry: false });
  const operation = useAgentOperation(accountId);
  const [acceptedVersion, setAcceptedVersion] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const version = plans.data ? `${plans.data.configRevision}:${plans.data.termsVersion}` : null;
  const accepted = !!version && acceptedVersion === version;
  const catalog = plans.error ? undefined : plans.data;
  const caps = purchases.error ? undefined : purchases.data?.capabilities;
  async function create(code: Parameters<typeof purchaseInput>[1]) {
    setLocalError(null);
    try {
      if (!catalog || !bank || operation.locked) throw new Error("方案或收款資訊待確認，目前沒有送出訂單。");
      const input = purchaseInput(catalog, code, accepted, newOperationKey());
      await operation.send({ kind: "PURCHASE", input }, () => buy.mutateAsync(input));
    } catch (error) { setLocalError(errorMessage(error)); }
  }
  async function submit(p: AgentPurchase, url: string) {
    setLocalError(null);
    try {
      if (!caps || operation.locked) throw new Error("憑證提交功能尚未開放，沒有送出。");
      const input = proofInput(p, caps, url, newOperationKey());
      return await operation.send({ kind: "PROOF", input }, () => proof.mutateAsync(input));
    } catch (error) { setLocalError(errorMessage(error)); return false; }
  }
  return <main className="space-y-6 text-[#25354A]">
    <SubscriptionHeader />
    <OperationNotice state={operation.state} error={operation.error} onRecover={() => void operation.recover()} />
    {localError && <ReadNotice>{localError}</ReadNotice>}
    {status.error && <ReadNotice>資格資料待確認。{errorMessage(status.error)} 不會以本機角色或餘額推算資格。</ReadNotice>}
    <RewardSummary status={status.error ? null : status.data} />
    <SubscriptionPanel title="選擇本期方案">
      <p className="text-sm leading-6">每期全額手動銀行轉帳，不自動續扣。核准後取得本期代理資格，起訖由伺服器依臺北時間計算；續期不追改已購買期間。回饋規則與提領仍須另行確認，訂閱不是實名或本人銀行驗證。</p>
      {plans.isLoading ? <ReadNotice>正在讀取已配置的方案…</ReadNotice> : plans.error ? <ReadNotice>代理訂閱尚未開放或方案資料待確認。{errorMessage(plans.error)}</ReadNotice> :
        !catalog?.capabilities.canPurchase || !catalog.plans.length ? <ReadNotice>{catalog?.message ?? "代理訂閱尚未開放，現在不會收取訂閱費。"}</ReadNotice> : <>
          <div className="grid gap-4 sm:grid-cols-3">{catalog.plans.map(plan => <article key={plan.code} className="space-y-3 rounded-2xl border border-amber-200 bg-[#FFFDF3] p-5">
            <h3 className="font-bold">{planLabels[plan.code]}</h3><p className="text-2xl font-black">{moneyText(plan.moneyCents)}</p><p className="text-sm">此期 {plan.months} 個月；不自動續扣</p>
            <Button className="w-full" disabled={operation.locked || !bank || !canBuy(catalog, plan.code, accepted)} onClick={() => void create(plan.code)}>建立本期轉帳訂單</Button>
          </article>)}</div>
          <details open className="rounded-xl bg-slate-50 p-4"><summary className="font-semibold">本期條款與權益（{catalog.termsVersion}）</summary><p className="mt-3 whitespace-pre-wrap text-sm leading-7">{catalog.termsText}</p></details>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={accepted} disabled={operation.locked} onChange={e => setAcceptedVersion(e.target.checked ? version : null)} className="mt-1" />我已閱讀此版本條款，了解須全額轉帳與人工核准；提領須另經有效資格、來源、門檻、本人銀行及稅務確認，不保證可領。</label>
          <p className="text-xs text-slate-500">方案設定版本 {catalog.configRevision}。保存價格或條款變更後，須重新確認，不能沿用先前同意。</p>
        </>}
    </SubscriptionPanel>
    <SubscriptionPanel title="手動銀行轉帳資訊">
      {bankSetting.isLoading ? <ReadNotice>正在確認收款資訊…</ReadNotice> : !bank ? <ReadNotice>收款帳號待確認，請勿自行轉帳。目前不會建立新的付款訂單。</ReadNotice> :
        <dl className="grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-slate-500">銀行／分行</dt><dd>{bank.bankName}{bank.branch ? `・${bank.branch}` : ""}</dd></div><div><dt className="text-slate-500">戶名</dt><dd>{bank.holder}</dd></div><div><dt className="text-slate-500">帳號</dt><dd className="break-all font-mono">{bank.account}</dd></div></dl>}
      <ReadNotice>{catalog?.capabilities.canPurchase ? "請先確認已建立訂單，再按該筆訂單費用全額轉帳。轉帳一次即可；送出結果未知時不要再次轉帳。" : "訂閱收費尚未開放，請不要為此方案轉帳。"}</ReadNotice>
      <p className="text-xs text-slate-500">這是既有收款資訊，不會建立銀行扣款、信用卡付款或自動續扣。</p>
    </SubscriptionPanel>
    <SubscriptionPanel title="我的訂單與憑證">
      {purchases.isLoading ? <ReadNotice>正在讀取訂單…</ReadNotice> : purchases.error || purchases.data?.purchases == null ? <ReadNotice>訂單紀錄待確認，不能視為沒有歷史訂單。{purchases.error ? errorMessage(purchases.error) : "目前無法讀取可靠資料。"}</ReadNotice> :
        purchases.data.purchases.length === 0 ? <p>此頁目前沒有訂單紀錄。</p> : <div className="space-y-5">{purchases.data.purchases.map(p => <article key={`${p.id}:${p.revision}`} className="space-y-4 rounded-xl border p-4">
          <PurchaseSummary purchase={p} />
          {canProvideProof(p, caps) && <MemberProofForm purchase={p} caps={caps!} locked={operation.locked} onSubmit={url => submit(p, url)} />}
          {p.status === "SUBMITTED" && <ReadNotice>正在等待人工核對，不需要重複轉帳；送審不代表核准或代理資格有效。</ReadNotice>}
        </article>)}</div>}
      <div className="flex gap-2">{beforeId && <Button variant="outline" onClick={() => setBeforeId(undefined)}>回到最新紀錄</Button>}
        {!purchases.error && purchases.data?.nextBeforeId && <Button variant="outline" onClick={() => setBeforeId(purchases.data!.nextBeforeId!)}>查看較早紀錄</Button>}
        <Button variant="outline" disabled={purchases.isFetching} onClick={() => { void purchases.refetch(); void status.refetch(); void plans.refetch(); }}>重新讀取真實資料</Button></div>
    </SubscriptionPanel>
  </main>;
}
function MemberProofForm({ purchase, caps, locked, onSubmit }: { purchase: AgentPurchase; caps: AgentCapabilities; locked: boolean; onSubmit: (url: string) => Promise<boolean> }) {
  const [images, setImages] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => { setImages([]); setConfirmed(false); }, [purchase.id, purchase.revision]);
  return <fieldset disabled={locked} className="space-y-3 rounded-xl bg-slate-50 p-4">
    <legend className="px-1 text-sm font-bold">上傳此筆訂單的轉帳憑證</legend>
    <p className="text-sm">只上傳此筆真實轉帳的收據，請遮蔽無關資訊。此沿用圖片服務不是私有文件服務，請勿上傳身分證或實名文件；圖片不代表銀行已入帳。</p>
    <ImageUpload value={images} onChange={urls => { setImages(urls); setConfirmed(false); }} maxFiles={1} label="真實轉帳憑證圖片" />
    {images.length > 0 && !isPaymentImageURL(images[0]) && <ReadNotice>上傳回傳的圖片參照無法確認，請重新由系統上傳，不會提交可疑參照。</ReadNotice>}
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />我已核對這是訂單 #{purchase.id} 的真實轉帳收據。</label>
    <Button disabled={locked || !confirmed || !canProvideProof(purchase, caps) || images.length !== 1 || !isPaymentImageURL(images[0])} onClick={() => void onSubmit(images[0]).then(ok => { if (ok) setImages([]); })}>送出憑證，等待人工審核</Button>
  </fieldset>;
}
