import { UiText } from "@/components/UiText";
import { FeatureHero, FeatureEmpty } from "@/components/brand/FeatureArtwork";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { CreateTRPCReact } from "@trpc/react-query";
import type { ProtectionDraftRootRouter } from "../../../../server/routers/transportProtectionDraft";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { registerWebSessionCleaner } from "@/lib/v402W0/session";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TRANSPORT_PROTECTION_COPY, PROTECTION_APPLICATION_STATUS_LABELS, type ProtectionDraftCase, type ProtectionOperationKind, type ProtectionMutationReceipt } from "@shared/transportProtectionDraft";
/** Scope the original authenticated proxy without changing or creating providers. */
export const protectionTrpc = trpc as unknown as CreateTRPCReact<ProtectionDraftRootRouter, unknown>;
export const protectionMoney = (value: number | null | undefined) => value == null ? "待確認（不是零元）" : `NT$${(value / 100).toLocaleString("zh-TW", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export function useProtectionIsolation() {
  const cache = useQueryClient();
  useEffect(() => { const predicate = (q: { queryKey: readonly unknown[] }) => Array.isArray(q.queryKey[0]) && q.queryKey[0][0] === "transportProtectionDraft";
    const clear = async () => { const p = cache.cancelQueries({ predicate }); cache.removeQueries({ predicate }); await p; };
    const unregister = registerWebSessionCleaner(clear); return () => { unregister(); void clear(); };
  }, [cache]);
}
export function useProtectionOperation(accountId: number) {
  const utils = protectionTrpc.useUtils();
  const key = `protection-draft-operation-v1-${accountId}`;
  const [pending, setPending] = useState<{ kind: ProtectionOperationKind; operationKey: string } | null>(null);
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => { try { const raw = localStorage.getItem(key); if (raw) { const op = JSON.parse(raw);
    if (!["CONFIG", "PREVIEW", "CASE", "TRANSITION", "ASSESSMENT"].includes(op.kind) || !/^[A-Za-z0-9_-]{16,128}$/.test(op.operationKey)) throw new Error();
    setPending(op); } setReady(true); } catch { setMessage("原操作記錄無法讀取；目前不能送出新操作，請洽客服。"); } }, [key]);
  async function confirm(receipt: ProtectionMutationReceipt, op: { kind: ProtectionOperationKind; operationKey: string }) {
    if (receipt.state !== "CONFIRMED" || receipt.kind !== op.kind || receipt.operationKey !== op.operationKey || receipt.draftOnly !== true) throw new Error("原結果待確認。");
    localStorage.removeItem(key); setPending(null); setMessage("伺服器已確認草案保存；不是已承保、核款或賠付。"); await utils.transportProtectionDraft.invalidate();
  }
  return { pending, busy, message, locked: !ready || busy || !!pending,
    async send<T>(kind: ProtectionOperationKind, dispatch: (operationKey: string) => Promise<ProtectionMutationReceipt<T>>) {
      if (!ready || busy || pending || localStorage.getItem(key)) return;
      const op = { kind, operationKey: crypto.randomUUID().replace(/-/g, "") };
      setBusy(true); setMessage("");
      try { localStorage.setItem(key, JSON.stringify(op)); if (localStorage.getItem(key) !== JSON.stringify(op)) throw new Error("原操作未可靠保存。"); setPending(op);
        await confirm(await dispatch(op.operationKey), op);
      } catch (e) { setPending(op); setMessage(`${e instanceof Error ? e.message : "結果待確認"} 請查詢原操作，勿換識別重送。`); } finally { setBusy(false); }
    },
    async recover() { if (!pending || busy) return; setBusy(true);
      try { const r = await utils.transportProtectionDraft.getOperationReceipt.fetch(pending); if (r.state === "UNKNOWN") setMessage("原操作仍未知，不能重送；請保留識別並洽客服。"); else await confirm(r, pending); }
      catch (e) { setMessage(e instanceof Error ? e.message : "原結果仍待確認。"); } finally { setBusy(false); }
    },
  };
}
export function ProtectionCaseSummary({ value }: { value: ProtectionDraftCase }) {
  return <article className="feature-record space-y-3 p-4"><h3 className="font-bold">案件草案 {value.id}・{PROTECTION_APPLICATION_STATUS_LABELS[value.status]}</h3>
    <p>費用：{protectionMoney(value.feeCents)}；運單參照未核實。條款 {value.termsVersion}，版本 {value.revision}。</p>
    <p><UiText id="copy.99bdd1a5888b779a75a0" fallback={"未開放／未承保／未要求付款。"} />{value.assessment?.state === "UNSUPPORTED_PARTIAL_CONTENT" ? "部分商品內容範圍未定義，不支援試算。" : value.assessment?.estimate ? `合成資料運費損失上限 ${protectionMoney(value.assessment.estimate.maximumAdditionalLossCents)}（非商品賠付）` : "退款、賠付與運費損失待確認，不代表零元。"}</p>
    <details><summary>條款快照與不可變歷程</summary><p className="whitespace-pre-wrap">{value.termsText}</p>{value.events.map(e => <div key={e.id} className="mt-3 border-t pt-2"><p>{new Date(e.occurredAt).toLocaleString("zh-TW")}・{PROTECTION_APPLICATION_STATUS_LABELS[e.status]}・{e.customerReason}</p>
      <p>私有附件資訊：{e.documentMetadata.length ? e.documentMetadata.map(d => `${d.documentId}（${d.mime}）`).join("、") : "無"}</p></div>)}</details>
  </article>;
}
export default function TransportProtectionDraft() {
  const auth = useAuth(); useProtectionIsolation();
  return <UserDashboardLayout>{!auth.user ? <p><UiText id="copy.e6261231a07fa38befad" fallback={"請先登入，僅可查看本人案件草案。"} /></p> : <ProtectionCustomerContent key={`${auth.user.id}:${auth.sessionScope.epoch}`} accountId={auth.user.id} />}</UserDashboardLayout>;
}
export function ProtectionCustomerContent({ accountId }: { accountId: number }) {
  const terms = protectionTrpc.transportProtectionDraft.getTermsPreview.useQuery(undefined, { retry: false });
  const cases = protectionTrpc.transportProtectionDraft.getMyCases.useQuery({ limit: 20 }, { retry: false });
  const submit = protectionTrpc.transportProtectionDraft.submitCaseDraft.useMutation({ retry: false });
  const transition = protectionTrpc.transportProtectionDraft.transitionCase.useMutation({ retry: false });
  const operation = useProtectionOperation(accountId);
  const [reference, setReference] = useState(""), [reason, setReason] = useState(""), [quote, setQuote] = useState("");
  const [quoteMessage, setQuoteMessage] = useState(""), utils = protectionTrpc.useUtils();
  return <main className="feature-page space-y-6"><FeatureHero title="運輸遺失保障・未開放草案" description={<UiText id="copy.aa3022d2ecc2dc032b15" fallback={"目前僅預覽與保存案件草案，不收費、不承保、不核款、不賠付。"} />} />
    <section className="feature-panel feature-warning space-y-3 p-5"><p>{TRANSPORT_PROTECTION_COPY.unavailable}</p><p>{TRANSPORT_PROTECTION_COPY.paidNature}</p><p>{TRANSPORT_PROTECTION_COPY.existingLiability}</p>
      <p><UiText id="copy.57dd56159e1cbd75b684" fallback={"僅預覽運費範圍；不包含商品價值，不代表可免除合規確認。終包內部分商品範圍未定義。"} /></p></section>
    {terms.isLoading ? <p>正在讀取條款…</p> : terms.error || !terms.data?.config ? <p><UiText id="copy.fe2a55f577be4f0a0b6e" fallback={"已保存條款待確認；不以預設值冒充已保存。"} />{terms.error?.message}</p> : <section className="feature-panel space-y-4"><h2 className="feature-section-title font-bold">條款草案 {terms.data.config.termsVersion}</h2><p className="whitespace-pre-wrap">{terms.data.config.termsText}</p><p>費率草案 {terms.data.config.rateBps == null ? "待設定" : `${terms.data.config.rateBps / 100}%`}，不是可購買報價。</p></section>}
    <label className="block">運費報價參照<Input value={quote} onChange={e => setQuote(e.target.value)} /></label><Button variant="outline" disabled={!quote} onClick={() => void utils.transportProtectionDraft.getQuotePreview.fetch({ quoteReference: quote }).then(r => setQuoteMessage(`${r.message} 費用：${protectionMoney(r.feeCents)}`)).catch(e => setQuoteMessage(String(e.message)))}><UiText id="copy.d8862398a9275ec96eb3" fallback={"查詢草案報價預覽（不加購）"} /></Button><p>{quoteMessage}</p>
    <section className="feature-panel space-y-4 p-5"><h2 className="font-bold"><UiText id="copy.9430821bdbd349d3d152" fallback={"建立客服案件草案（不是理賠申請）"} /></h2><p><UiText id="copy.35f130ce7d979726727e" fallback={"只收件與人工處理，不會核款、承保或賠付。私有文件服務未配置前請勿貼公開文件網址或個資。"} /></p>
      <Input aria-label="未核實運單參照" placeholder="運單參照（未核實）" value={reference} onChange={e => setReference(e.target.value)} /><Textarea aria-label="案件說明" value={reason} onChange={e => setReason(e.target.value)} />
      <Button disabled={operation.locked || !terms.data?.config || !reference || reason.trim().length < 2} onClick={() => void operation.send("CASE", operationKey => submit.mutateAsync({ operationKey, reportedShipmentReference: reference, customerReason: reason, documentIds: [] }))}>保存本人案件草案</Button></section>
    {operation.message && <p role="status">{operation.message}</p>}{operation.pending && <><p>原操作：{operation.pending.operationKey}</p><Button disabled={operation.busy} onClick={() => void operation.recover()}>只查詢原草案操作結果</Button></>}
    <h2 className="font-bold">我的案件草案</h2>{cases.error || !cases.data ? <p><UiText id="copy.c0011a751ef417b95017" fallback={"案件紀錄待確認，不是沒有案件。"} />{cases.error?.message}</p> : cases.data.length === 0 ? <FeatureEmpty><p>目前無案件草案。</p></FeatureEmpty> : cases.data.map(c => <div key={c.id}><ProtectionCaseSummary value={c} />{c.status === "NEEDS_INFORMATION" && <Button disabled={operation.locked || reason.trim().length < 2} onClick={() => void operation.send("TRANSITION", operationKey => transition.mutateAsync({ operationKey, caseId: c.id, expectedRevision: c.revision, nextStatus: "PENDING_REVIEW", customerReason: reason, documentIds: [] }))}>以案件說明補充此草案</Button>}</div>)}
    {cases.data?.length === 20 && <p><UiText id="copy.a018b8a95ffbe16ddf9e" fallback={"僅最新20件；完整歷程可由案件參照向客服查核。"} /></p>}<Button variant="outline" onClick={() => { void terms.refetch(); void cases.refetch(); }}>重新讀取（不送出）</Button>
  </main>;
}
