import { UiText } from "@/components/UiText";
import { FeatureHero, FeatureEmpty } from "@/components/brand/FeatureArtwork";
import { starBossText } from "@/lib/starBossPresentation";
import { useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { agentTrpc } from "@/components/agentSubscription/trpc";
import { newOperationKey, useAgentOperation } from "@/components/agentSubscription/useOperation";
import { useAgentQueryIsolation } from "@/components/agentSubscription/useQueryIsolation";
import { SubscriptionHeader, SubscriptionPanel, ReadNotice, PurchaseSummary, OperationNotice } from "@/components/agentSubscription/Presentation";
import { canManage, canReview, configDraft, configInput, currentProof, decimalText, errorMessage, moneyText, planLabels, reviewInput,
  stageDeclared, currentPointsApplication, pointsText, type ConfigDraft } from "@/components/agentSubscription/model";
import { agentPlanCodes, type AgentAdminConfigDTO, type AgentPurchase, type AgentReviewInput, type AgentConfigInput } from "@shared/agentSubscription";

export default function AdminAgentSubscriptions() {
  const auth = useAuth();
  useAgentQueryIsolation();
  return <AdminDashboardLayout>
    {auth.loading ? <ReadNotice>正在確認管理權限…</ReadNotice> : !canManage(auth.user?.role) ? <ReadNotice>此帳號沒有訂閱管理權限。星星老闆資格不會授予後台權限，委派職務目前不開放此頁。</ReadNotice> :
      <AdminAgentSubscriptionsContent key={`${auth.user!.id}:${auth.sessionScope.epoch}`} accountId={auth.user!.id} role={auth.user!.role} />}
  </AdminDashboardLayout>;
}
export function AdminAgentSubscriptionsContent({ accountId, role }: { accountId: number; role: string }) {
  const config = agentTrpc.agentSubscriptions.adminGetConfig.useQuery(undefined, { enabled: canManage(role), retry: false, refetchOnWindowFocus: false });
  const [beforeId, setBeforeId] = useState<number | undefined>();
  const [filter, setFilter] = useState<AgentPurchase["status"] | "ALL">("SUBMITTED");
  const list = agentTrpc.agentSubscriptions.adminListPurchases.useQuery({ limit: 30, ...(beforeId ? { beforeId } : {}), ...(filter === "ALL" ? {} : { status: filter }) },
    { enabled: canManage(role), retry: false, refetchOnWindowFocus: false });
  const save = agentTrpc.agentSubscriptions.adminSaveConfig.useMutation({ retry: false });
  const review = agentTrpc.agentSubscriptions.adminReviewPurchase.useMutation({ retry: false });
  const operation = useAgentOperation(accountId);
  const [localError, setLocalError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const dto = config.error ? undefined : config.data;
  async function saveConfig(input: AgentConfigInput) {
    setLocalError(null);
    try { return await operation.send({ kind: "CONFIG", input }, () => save.mutateAsync(input)); }
    catch (error) { setLocalError(errorMessage(error)); return false; }
  }
  async function reviewPurchase(input: AgentReviewInput) {
    setLocalError(null);
    try { return await operation.send({ kind: "REVIEW", input }, () => review.mutateAsync(input)); }
    catch (error) { setLocalError(errorMessage(error)); return false; }
  }
  if (!canManage(role)) return <ReadNotice>此帳號沒有訂閱管理權限。</ReadNotice>;
  return <main className="feature-page starboss-workspace space-y-6 text-[#25354A]">
    <SubscriptionHeader admin redesigned />
    <OperationNotice state={operation.state} error={operation.error} onRecover={() => void operation.recover()} />
    {localError && <ReadNotice>{localError}</ReadNotice>}
    <SubscriptionPanel title="目前設定版本與開放階段">
      {config.isLoading ? <ReadNotice>正在讀取伺服器設定…</ReadNotice> : !dto ? <ReadNotice><UiText id="copy.b01b2aded3026defd6ac" fallback={"設定資料待確認，不能以預設草稿冒充已保存設定。"} />{config.error ? errorMessage(config.error) : ""}</ReadNotice> : <>
        <p className="font-bold">目前設定版本：{dto.revision} ／ 條款版本：{dto.config.termsVersion}</p>
        <dl className="feature-stats text-sm"><div><dt>收費功能開放</dt><dd>{dto.stage.subscriptionsEnabled ? "已宣告開放" : "尚未開放"}</dd></div>
          <div><dt>金融階段核准</dt><dd>{dto.stage.financialStageApproved ? "已宣告核准" : "尚未核准"}</dd></div><div><dt>資料結構版本宣告</dt><dd>{dto.stage.schemaDeclaredVersion === 1 ? "版本 1（仍須伺服器確認實際資料表）" : "尚未準備完成"}</dd></div></dl>
        <ReadNotice>{starBossText(dto.message)}<UiText id="copy.b6ba683692d650f057f9" fallback={"這裡不會修改開放階段開關。草稿開啟方案，不等於會員可購買；只以會員接口的購買能力為準。"} /></ReadNotice>
        <Button variant="outline" onClick={() => setShowPreview(value => !value)}>{showPreview ? "收合" : "預覽"}伺服器當前設定</Button>
        {showPreview && <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-slate-50 p-4 text-xs">{JSON.stringify({ revision: dto.revision, config: dto.config }, null, 2)}</pre>}
      </>}
      <Button variant="outline" disabled={config.isFetching || operation.locked} onClick={() => void config.refetch()}><UiText id="copy.a4a90df5d567c6b148d8" fallback={"重新讀取設定（不會保存）"} /></Button>
    </SubscriptionPanel>
    {dto && <ConfigEditor key={dto.revision} dto={dto} role={role} locked={operation.locked} onSave={saveConfig} />}
    <SubscriptionPanel title="人工核款與補件">
      <ReadNotice><UiText id="copy.d0fcfdcfd96a79910152" fallback={"銀行申請須核對本次申請的原轉帳憑證、快照應收額與銀行實際入帳；積分申請核對真實申請事件與已鎖定點數，不需銀行憑證。一鍵通過後由伺服器同一交易核款／消耗積分並自動開通或接續星星老闆期間；不改管理角色，不自動續扣。未知結果只查原收據，不能重送。"} /></ReadNotice>
      <label className="flex flex-wrap items-center gap-3 text-sm">訂單狀態<select className="rounded-lg border bg-white px-3 py-2" value={filter} onChange={event => { setFilter(event.target.value as typeof filter); setBeforeId(undefined); }}>
        <option value="SUBMITTED">待人工審核</option><option value="AWAITING_PROOF">等待憑證</option><option value="REJECTED">退回補件</option><option value="APPROVED">已核准</option><option value="ALL">全部狀態</option>
      </select></label>
      {list.isLoading ? <ReadNotice>正在讀取待審資料…</ReadNotice> : list.error || !list.data ? <ReadNotice><UiText id="copy.334b82a3d09b902949bb" fallback={"訂單資料待確認，不能視為沒有待審案件。"} />{list.error ? errorMessage(list.error) : ""}</ReadNotice> :
        list.data.length === 0 ? <FeatureEmpty artwork="admin"><p><UiText id="copy.a6476d24daf50b71689c" fallback={"此頁目前沒有符合篩選的訂單。"} /></p></FeatureEmpty> : <div className="space-y-5">{list.data.map(p => <article key={`${p.id}:${p.revision}:${p.proofEventId}`} className="feature-record space-y-4 p-4">
          <PurchaseSummary purchase={p} />
          <p className="text-xs text-slate-600">會員識別 #{p.userId}；訂單 revision {p.revision}；本次申請的憑證事件 {p.proofEventId ?? "待確認"}</p>
          {p.status === "SUBMITTED" && <ReviewForm purchase={p} dto={dto} role={role} locked={operation.locked} onSubmit={reviewPurchase} />}
        </article>)}</div>}
      <div className="flex flex-wrap gap-2">{beforeId && <Button variant="outline" onClick={() => setBeforeId(undefined)}>回到最新案件</Button>}
        {!list.error && list.data?.length === 30 && <Button variant="outline" onClick={() => setBeforeId(list.data!.at(-1)!.id)}>查看較早案件</Button>}
        <Button variant="outline" disabled={list.isFetching} onClick={() => void list.refetch()}><UiText id="copy.7b4a714beb386695bc86" fallback={"重新讀取案件（不會核款）"} /></Button></div>
    </SubscriptionPanel>
  </main>;
}
function ConfigEditor({ dto, role, locked, onSave }: { dto: AgentAdminConfigDTO; role: string; locked: boolean; onSave: (input: AgentConfigInput) => Promise<boolean> }) {
  const [draft, setDraft] = useState<ConfigDraft>(() => configDraft(dto));
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<AgentConfigInput["config"] | null>(null);
  function update<K extends keyof ConfigDraft>(key: K, value: ConfigDraft[K]) { setDraft(d => ({ ...d, [key]: value })); setPreview(null); setError(null); }
  function prepare() { return configInput(dto, draft, role, newOperationKey()); }
  return <SubscriptionPanel title="方案草稿（保存不代表啟用）">
    <p className="text-sm">編輯基準版本 {dto.revision}<UiText id="copy.b46a169627ac0a309053" fallback={"。客戶只見年費 NT$3,600／12 個臺北曆月；月、季方案只保留歷史，不作新申請。保存不會正式啟用收費。"} /></p>
    {error && <ReadNotice>{error}</ReadNotice>}
    <fieldset disabled={locked} className="space-y-5">
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={draft.enabled} disabled={!stageDeclared(dto) && !draft.enabled} onChange={e => update("enabled", e.target.checked)} className="mt-1" /><UiText id="copy.ff18084941942436c7c1" fallback={"訂閱資格總開關草稿（未通過獨立開放階段時不可開啟，只能保存關閉草稿）"} /></label>
      <div className="grid gap-4">{(["YEARLY"] as const).map(code => <div key={code} className="feature-record space-y-3 p-4">
        <h3 className="font-bold">{planLabels[code]}</h3>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.plans[code].enabled} onChange={e => update("plans", { ...draft.plans, [code]: { ...draft.plans[code], enabled: e.target.checked } })} />此方案草稿啟用</label>
        <label className="block text-sm">本期獨立價格（NT$）<Input inputMode="decimal" value={draft.plans[code].price} placeholder="未配置" onChange={e => update("plans", { ...draft.plans, [code]: { ...draft.plans[code], price: e.target.value } })} /></label>
      </div>)}</div>
      <div className="grid gap-4 sm:grid-cols-2"><label className="text-sm"><UiText id="copy.8fbdfc8fd3547981edbc" fallback={"回饋比例（%，最多兩位小數）"} /><Input inputMode="decimal" value={draft.commissionPercent} onChange={e => update("commissionPercent", e.target.value)} /></label>
        <label className="text-sm">提領門檻（整數積分）<Input inputMode="numeric" value={draft.minimumPoints} onChange={e => update("minimumPoints", e.target.value)} /></label></div>
      <ReadNotice><UiText id="copy.5096bb75694e1340903d" fallback={"一般會員推薦可累積折運費點；只有有效星星老闆期間的新推薦回饋才可能具可提現來源，其他來源永久只折抵。此頁不能改變來源分類或追溯升級歷史積分；規則變更須核對新條款版本，不會改寫舊訂單。"} /></ReadNotice>
      <label className="block space-y-2 text-sm"><span><UiText id="copy.df13e1079e909fc1875a" fallback={"本人身分與銀行流程政策草稿"} /></span><select className="block w-full rounded-lg border bg-white p-2" value={draft.cashEligibilityPolicy} onChange={e => update("cashEligibilityPolicy", e.target.value as ConfigDraft["cashEligibilityPolicy"])}>
        <option value="NOT_READY">尚未準備完成</option><option value="VERIFIED_IDENTITY_AND_OWN_BANK"><UiText id="copy.7e92c3b2952c5d39308b" fallback={"規劃需本人身分及銀行驗證（並非已驗證）"} /></option></select></label>
      <ReadNotice><UiText id="copy.d3b3eb81c903a1da4a68" fallback={"來源規則已確認，不代表獨立帳本、提領、私有身分資料、本人銀行與稅務服務已串接。比例與門檻只保存規則草稿，不能假造入帳或銀行驗證成功；不以「保障」名稱取代合規確認。"} /></ReadNotice>
      <label className="block text-sm"><UiText id="copy.654b0c868f19a84730c2" fallback={"條款版本（變更價格或規則須換版）"} /><Input value={draft.termsVersion} onChange={e => update("termsVersion", e.target.value)} maxLength={80} /></label>
      <label className="block text-sm"><UiText id="copy.17caa8917049c31fa725" fallback={"會員可見條款與權益（此編輯欄保留原文；名稱展示映射不會自動回寫）"} /><Textarea rows={7} value={draft.termsText} onChange={e => update("termsText", e.target.value)} maxLength={12000} /></label>
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => { try { setPreview(prepare().config); setError(null); } catch (e) { setError(errorMessage(e)); } }}><UiText id="copy.66651c48f0a6371ed0b7" fallback={"驗證並預覽草稿（不保存）"} /></Button>
        <Button onClick={() => { try { const input = prepare(); setError(null); void onSave(input); } catch (e) { setError(errorMessage(e)); } }}><UiText id="copy.0f555b5b439cffefc3f7" fallback={"保存草稿，等待伺服器確認"} /></Button>
        <Button variant="outline" onClick={() => { setDraft(configDraft(dto)); setPreview(null); setError(null); }}>還原為此版本設定</Button></div>
      {preview && <div className="rounded-xl bg-slate-50 p-4 text-sm"><p className="font-bold"><UiText id="copy.2982ee1a28a120b1e79a" fallback={"待保存預覽（不是保存結果）・基準版本 "} />{dto.revision}</p>
        {agentPlanCodes.map(code => <p key={code}>{planLabels[code]}：{moneyText(preview.plans[code].moneyCents)} ／ 草稿{preview.plans[code].enabled ? "啟用" : "停用"}</p>)}
        <p>回饋比例 {decimalText(preview.commissionBps)}%；門檻 {preview.minimumPoints} 點；條款版本 {preview.termsVersion}</p><p className="mt-2 whitespace-pre-wrap">{starBossText(preview.termsText)}</p></div>}
    </fieldset>
  </SubscriptionPanel>;
}
export function ReviewForm({ purchase, dto, role, locked, onSubmit }: { purchase: AgentPurchase; dto?: AgentAdminConfigDTO; role: string; locked: boolean; onSubmit: (input: AgentReviewInput) => Promise<boolean> }) {
  const [form, setForm] = useState({ received: "", bankReference: "", reason: "", proofChecked: false, bankChecked: false });
  const [error, setError] = useState<string | null>(null);
  const points = purchase.payment?.method === "POINTS";
  const evidence = agentTrpc.agentSubscriptions.adminGetCurrentProof.useQuery({ purchaseId: purchase.id, expectedRevision: purchase.revision, expectedProofEventId: purchase.proofEventId ?? 0 }, { enabled: !points && canManage(role) && purchase.status === "SUBMITTED" && purchase.proofEventId !== null, retry: false, refetchOnWindowFocus: false });
  const proof = evidence.error || evidence.isFetching ? null : evidence.data;
  const ref = currentProof(purchase, proof);
  const ready = canReview(purchase, dto, role, proof);
  function submit(decision: "APPROVE" | "REJECT") {
    try {
      if (!dto || locked) throw new Error("設定或原操作結果待確認，沒有送出審核。");
      const input = reviewInput(purchase, dto, role, decision, form, newOperationKey(), proof);
      setError(null); void onSubmit(input);
    } catch (e) { setError(errorMessage(e)); }
  }
  return <div className="space-y-3">
    {points ? <ReadNotice>{currentPointsApplication(purchase) ? `真實積分申請 #${purchase.id}／版本 ${purchase.revision}／事件 #${purchase.proofEventId}，已鎖定 ${pointsText(purchase.payment!.points)}；不需轉帳截圖或銀行流水。` : "積分申請事件、版本或鎖定點數待確認，不能核准或退回。"}</ReadNotice> : !ref ? <ReadNotice>{evidence.isFetching ? "正在讀取本次申請的原付款憑證…" : "本次申請的憑證或版本待確認，不能核准或退回。"}<UiText id="copy.9e113e9382f5e5e3d2c1" fallback={"不以猜測網址或會員本機圖片替代。"} />{evidence.error ? errorMessage(evidence.error) : ""}</ReadNotice> :
      <div className="space-y-2"><p className="text-sm">本次申請的憑證事件 #{ref.eventId}<UiText id="copy.4edbfc5d518306866369" fallback={"（圖片不代表銀行實際入帳）"} /></p><a href={ref.url} target="_blank" rel="noopener noreferrer" className="text-sm underline">查看原付款憑證</a><img src={ref.url} alt={`訂單 ${purchase.id} 本次申請的轉帳憑證`} className="max-h-80 max-w-full rounded-xl border object-contain" /></div>}
    {!points && <Button size="sm" variant="outline" disabled={locked || evidence.isFetching} onClick={() => { setForm(f => ({ ...f, proofChecked: false, bankChecked: false })); void evidence.refetch(); }}>重新取得本次申請的憑證</Button>}
    {!stageDeclared(dto) && <ReadNotice><UiText id="copy.ce2400b19c7c7778c401" fallback={"金融階段或收費開關尚未開放，不會核准星星老闆資格。"} /></ReadNotice>}
    {error && <ReadNotice>{error}</ReadNotice>}
    <fieldset disabled={locked || !ready} className="space-y-3 rounded-xl bg-slate-50 p-4">
      <legend className="px-1 text-sm font-bold">{points ? "核對積分申請與鎖定點數" : "核對本次申請的憑證與銀行入帳"}</legend>
      <p className="text-sm font-bold">應收全額：{moneyText(purchase.snapshot.moneyCents)}<UiText id="copy.3bf742de2f1823782f8f" fallback={"（訂單快照，不使用目前方案價）"} /></p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.proofChecked} onChange={e => setForm(f => ({ ...f, proofChecked: e.target.checked }))} />{points ? "我已核對申請 ID、版本、真實事件與鎖定 3,600 點。" : "我已檢視本次申請的原付款憑證，且事件識別與訂單相符。"}</label>
      {!points && <><label className="block text-sm"><UiText id="copy.0ad3fafeb9ba335bacbc" fallback={"實際入帳金額（NT$，請人工輸入）"} /><Input inputMode="decimal" value={form.received} onChange={e => setForm(f => ({ ...f, received: e.target.value }))} /></label>
      <label className="block text-sm"><UiText id="copy.744aaefe176f766b1ed0" fallback={"銀行核款識別（不可重複使用）"} /><Input value={form.bankReference} onChange={e => setForm(f => ({ ...f, bankReference: e.target.value }))} maxLength={128} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.bankChecked} onChange={e => setForm(f => ({ ...f, bankChecked: e.target.checked }))} /><UiText id="copy.a7eee957c41035530141" fallback={"我已從銀行紀錄獨立確認全額入帳，非僅查看圖片。"} /></label></>}
      <label className="block text-sm"><UiText id="copy.18bbdc11f693753cb9e6" fallback={"退回／補件原因（會員看得懂的繁中文句）"} /><Textarea value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} maxLength={500} placeholder="例如：憑證未顯示轉帳日期，請補上完整收據，無須再次轉帳。" /></label>
      <div className="flex flex-wrap gap-2"><Button onClick={() => submit("APPROVE")}><UiText id="copy.9db88f1dcd1f18d8226f" fallback={"通過並自動開通／續年星星老闆"} /></Button><Button variant="outline" onClick={() => submit("REJECT")}>{points ? "退回並釋放積分" : "退回補件（不核准資格）"}</Button></div>
      <p className="text-xs text-slate-500">{points ? "核准才消耗已預留積分，拒絕則釋放；與星星老闆期間同一交易確認。" : "銀行補件沿用 REJECTED 狀態；會員可重新提交真憑證，提交圖片不當核款。"}</p>
    </fieldset>
  </div>;
}
