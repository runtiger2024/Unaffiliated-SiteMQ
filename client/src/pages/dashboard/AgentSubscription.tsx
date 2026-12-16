import { UiText } from "@/components/UiText";
import { FeatureHero, FeatureEmpty } from "@/components/brand/FeatureArtwork";
import { starBossText } from "@/lib/starBossPresentation";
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
import { annualPlans, canBuy, canUseRenewalPoints, canProvideProof, errorMessage, isPaymentImageURL, moneyText, pointsText, planLabels, proofInput, purchaseInput } from "@/components/agentSubscription/model";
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
    {auth.loading ? <ReadNotice>正在確認登入狀態…</ReadNotice> : !auth.user ? <ReadNotice><UiText id="copy.55258cf98f5ff1d44a47" fallback={"請先登入，再查看自己的星星老闆訂閱。"} /></ReadNotice> :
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
  const [paymentMethod, setPaymentMethod] = useState<"BANK_TRANSFER" | "POINTS">("BANK_TRANSFER");
  const version = plans.data ? `${plans.data.configRevision}:${plans.data.termsVersion}` : null;
  const accepted = !!version && acceptedVersion === version;
  const catalog = plans.error ? undefined : plans.data;
  const caps = purchases.error ? undefined : purchases.data?.capabilities;
  const pointsReady = canUseRenewalPoints(catalog);
  useEffect(() => { setPaymentMethod("BANK_TRANSFER"); setAcceptedVersion(null); }, [version, catalog?.renewal?.availablePoints, catalog?.renewal?.canUsePoints]);
  async function create(code: Parameters<typeof purchaseInput>[1]) {
    setLocalError(null);
    try {
      if (!catalog || operation.locked || plans.isFetching || purchases.error || !purchases.data?.purchases || (paymentMethod === "BANK_TRANSFER" && !bank)) throw new Error("方案或收款資訊待確認，目前沒有送出訂單。");
      const input = purchaseInput(catalog, code, accepted, newOperationKey(), paymentMethod);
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
  return <main className="feature-page starboss-workspace space-y-6 text-[#25354A]">
    <SubscriptionHeader redesigned />
    <OperationNotice state={operation.state} error={operation.error} onRecover={() => void operation.recover()} />
    {localError && <ReadNotice>{localError}</ReadNotice>}
    {status.error && <ReadNotice>資格資料待確認。{errorMessage(status.error)}<UiText id="copy.62268a3d268eeb2ca29b" fallback={"不會以本機角色或餘額推算資格。"} /></ReadNotice>}
    {status.isLoading && <ReadNotice><UiText id="copy.acc340b1a6f09e1c3b11" fallback={"正在讀取資格與會員積分…"} /></ReadNotice>}
    <RewardSummary compact status={status.error || status.isLoading ? null : status.data} />
    <div className="feature-two-column subscription-overview">
    <SubscriptionPanel title="年費方案與申請">
      <p className="text-sm leading-6"><UiText id="copy.b6705286a42a37375992" fallback={"年費 NT$3,600／12 個臺北曆月，不自動續扣。首次銀行轉帳且截圖必填；新續年僅能以可用合規星星回饋全額 3,600 點，不足則全額轉帳，不部分折抵。人工核准後自動開通／接續星星老闆期間，提前續年接現有最晚到期日；過期從審核日續起。"} /></p>
      {plans.isLoading ? <ReadNotice>正在讀取已配置的方案…</ReadNotice> : plans.error ? <ReadNotice><UiText id="copy.2c586fbfd83cc0a55641" fallback={"星星老闆訂閱尚未開放或方案資料待確認。"} />{errorMessage(plans.error)}</ReadNotice> :
        !catalog?.capabilities.canPurchase || !annualPlans(catalog).length ? <ReadNotice><UiText id="copy.bda96834e44f34c41f72" fallback={"年費方案尚未開放或資料待確認，目前尚未開放，請勿轉帳。"} /></ReadNotice> : <>
          <div className="grid gap-4">{annualPlans(catalog).map(plan => <article key={plan.code} className="feature-record space-y-3 p-5">
            <h3 className="font-bold">{planLabels[plan.code]}</h3><p className="subscription-plan">{moneyText(plan.moneyCents)} <span>／年</span></p><p className="text-sm">此期 {plan.months} 個月；不自動續扣</p>
          </article>)}</div>
          {catalog.renewal?.isRenewal ? <fieldset disabled={operation.locked || plans.isFetching} className="subscription-payment space-y-3 rounded-xl bg-slate-50 p-4"><legend className="text-sm font-bold">續年付款方式</legend><p className="text-sm">可用合規星星回饋積分：{pointsText(catalog.renewal.availablePoints)}</p><label className="customer-choice flex items-start gap-3 text-sm"><input type="radio" name="renewal-payment" checked={paymentMethod === "BANK_TRANSFER"} onChange={() => { setPaymentMethod("BANK_TRANSFER"); setAcceptedVersion(null); }} /><span><UiText id="copy.1bdca2a9270e02edf17a" fallback={"全額銀行轉帳 NT$3,600（截圖必填）"} /></span></label><label className="customer-choice flex items-start gap-3 text-sm"><input type="radio" name="renewal-payment" disabled={!pointsReady} checked={paymentMethod === "POINTS"} onChange={() => { setPaymentMethod("POINTS"); setAcceptedVersion(null); }} /><span><UiText id="copy.972c69dde284cc3e22e8" fallback={"全額會員積分 3,600 點（不需轉帳或截圖，限合規星星回饋）"} /></span></label>{!pointsReady && <p className="text-sm"><UiText id="copy.36ac4dbaf1fdc45a269d" fallback={"積分不足或待確認時只可全額轉帳，不部分折抵。"} /></p>}</fieldset> : <ReadNotice><UiText id="copy.89f2087c3f294d0a6fda" fallback={"首次申請僅銀行轉帳，截圖必填；人工核款後才開通。"} /></ReadNotice>}
          <details open className="feature-form"><summary className="font-semibold"><UiText id="copy.de41e8b9a2dd43457503" fallback={"本期條款與權益・名稱僅展示對應（"} />{catalog.termsVersion}）</summary><p className="mt-3 whitespace-pre-wrap text-sm leading-7">{starBossText(catalog.termsText)}</p></details>
          <label className="customer-choice flex items-start gap-3 text-sm"><input type="checkbox" checked={accepted} disabled={operation.locked} onChange={e => setAcceptedVersion(e.target.checked ? version : null)} className="mt-1" /><UiText id="copy.b2091f53838946562383" fallback={"我已閱讀此版本條款，同意本次全額付款方式及人工核准；積分預留不是核准，不自動續扣。提領須另經有效資格、來源、門檻、本人銀行及稅務確認。"} /></label>
          <div className="feature-actions">{annualPlans(catalog).map(plan => <Button key={plan.code} className="w-full" disabled={operation.locked || plans.isFetching || purchases.error != null || !purchases.data?.purchases || (paymentMethod === "POINTS" ? !pointsReady : !bank) || !canBuy(catalog, plan.code, accepted)} onClick={() => void create(plan.code)}>{paymentMethod === "POINTS" ? "送出全額積分續年申請" : "建立年費轉帳申請"}</Button>)}</div>
          <p className="text-xs text-slate-500">方案設定版本 {catalog.configRevision}<UiText id="copy.d3b8aa275889648947bf" fallback={"。保存價格或條款變更後，須重新確認，不能沿用先前同意。"} /></p>
        </>}
    </SubscriptionPanel>
    <SubscriptionPanel title="銀行轉帳資訊" className="subscription-bank">
      {bankSetting.isLoading ? <ReadNotice>正在確認收款資訊…</ReadNotice> : !bank ? <ReadNotice><UiText id="copy.e8d5386d2a2b55d3ab04" fallback={"收款帳號待確認，請勿自行轉帳。目前不會建立新的付款訂單。"} /></ReadNotice> :
        <dl className="text-sm"><div><dt className="text-slate-500">銀行／分行</dt><dd>{bank.bankName}{bank.branch ? `・${bank.branch}` : ""}</dd></div><div><dt className="text-slate-500">戶名</dt><dd>{bank.holder}</dd></div><div><dt className="text-slate-500">帳號</dt><dd className="break-all font-mono">{bank.account}</dd></div></dl>}
      <ReadNotice>{catalog?.capabilities.canPurchase ? "僅銀行轉帳申請須按該筆快照全額轉帳並上傳截圖。POINTS 申請不需轉帳或圖片；送出結果未知時不要再次轉帳或送出。" : "訂閱收費尚未開放，請不要為此方案轉帳。"}</ReadNotice>
      <p className="text-xs text-slate-500"><UiText id="copy.96cd38c230c0b31ae458" fallback={"憑證只限原付款用途，請遮蔽無關資訊，勿上傳身分證；付款圖片不等於已入帳。這是既有收款資訊，不會建立銀行扣款、信用卡付款或自動續扣。"} /></p>
    </SubscriptionPanel>
    </div>
    <SubscriptionPanel title="我的訂單與憑證" className="subscription-orders">
      {purchases.isLoading ? <ReadNotice>正在讀取訂單…</ReadNotice> : purchases.error || purchases.data?.purchases == null ? <ReadNotice><UiText id="copy.4a2d25d161229ae313dd" fallback={"訂單紀錄待確認，不能視為沒有歷史訂單。"} />{purchases.error ? errorMessage(purchases.error) : "目前無法讀取可靠資料。"}</ReadNotice> :
        purchases.data.purchases.length === 0 ? <FeatureEmpty artwork="subscription"><p>此頁目前沒有訂單紀錄。</p></FeatureEmpty> : <div className="space-y-5">{purchases.data.purchases.map(p => <article key={`${p.id}:${p.revision}`} className="feature-record space-y-4 p-4">
          <PurchaseSummary purchase={p} />
          {canProvideProof(p, caps) && <MemberProofForm purchase={p} caps={caps!} locked={operation.locked} onSubmit={url => submit(p, url)} />}
          {p.status === "SUBMITTED" && <ReadNotice><UiText id="copy.46f078ce43f4384cf60f" fallback={"正在等待人工核對，不需要重複轉帳；送審不代表核准或星星老闆資格有效。"} /></ReadNotice>}
        </article>)}</div>}
      <div className="feature-actions">{beforeId && <Button variant="outline" onClick={() => setBeforeId(undefined)}>回到最新紀錄</Button>}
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
    <p className="text-sm"><UiText id="copy.3c1c39e313ef732ac3f8" fallback={"只上傳此筆真實轉帳的收據，請遮蔽無關資訊。此沿用圖片服務不是私有文件服務，請勿上傳身分證或實名文件；圖片不代表銀行已入帳。"} /></p>
    <ImageUpload value={images} onChange={urls => { setImages(urls); setConfirmed(false); }} maxFiles={1} label="真實轉帳憑證圖片" />
    {images.length > 0 && !isPaymentImageURL(images[0]) && <ReadNotice><UiText id="copy.fd02cb1343aed9fb1134" fallback={"上傳回傳的圖片參照無法確認，請重新由系統上傳，不會提交可疑參照。"} /></ReadNotice>}
    <label className="customer-choice flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />我已核對這是訂單 #{purchase.id} 的真實轉帳收據。</label>
    <Button disabled={locked || !confirmed || !canProvideProof(purchase, caps) || images.length !== 1 || !isPaymentImageURL(images[0])} onClick={() => void onSubmit(images[0]).then(ok => { if (ok) setImages([]); })}>送出憑證，等待人工審核</Button>
  </fieldset>;
}
