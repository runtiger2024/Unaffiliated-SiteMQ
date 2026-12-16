import { UiText } from "@/components/UiText";
import { FeatureHero, FeatureEmpty } from "@/components/brand/FeatureArtwork";
import { useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { protectionTrpc, protectionMoney, useProtectionIsolation, useProtectionOperation, ProtectionCaseSummary } from "../dashboard/TransportProtectionDraft";
import { protectionDraftEditInput, type ProtectionDraftConfig, type ProtectionDraftEdit } from "@shared/transportProtectionDraft";
export default function AdminTransportProtection() {
  const auth = useAuth(); useProtectionIsolation();
  return <AdminDashboardLayout>{auth.user?.role !== "admin" ? <p>此功能僅真管理員可用，星星老闆或委派職務不授予權限。</p> : <ProtectionAdminContent key={`${auth.user.id}:${auth.sessionScope.epoch}`} accountId={auth.user.id} />}</AdminDashboardLayout>;
}
export function ProtectionAdminContent({ accountId }: { accountId: number }) {
  const config = protectionTrpc.transportProtectionDraft.adminGetConfig.useQuery(undefined, { retry: false });
  const list = protectionTrpc.transportProtectionDraft.adminListCases.useQuery({ limit: 30 }, { retry: false });
  const save = protectionTrpc.transportProtectionDraft.adminSaveConfig.useMutation({ retry: false });
  const transition = protectionTrpc.transportProtectionDraft.transitionCase.useMutation({ retry: false });
  const preview = protectionTrpc.transportProtectionDraft.adminCreateSyntheticPreview.useMutation({ retry: false });
  const submit = protectionTrpc.transportProtectionDraft.submitCaseDraft.useMutation({ retry: false });
  const assess = protectionTrpc.transportProtectionDraft.adminRecordDraftAssessment.useMutation({ retry: false });
  const op = useProtectionOperation(accountId), [reason, setReason] = useState(""), [sourceJSON, setSourceJSON] = useState(""), [priorJSON, setPriorJSON] = useState("null"), [lostUnits, setLostUnits] = useState(""), [error, setError] = useState("");
  const [savedPreview, setSavedPreview] = useState<{ id: string; feeCents: number } | null>(null);
  function checked(action: () => void) { try { setError(""); action(); } catch (e) { setError(e instanceof Error ? e.message : "草案輸入不正確"); } }
  return <main className="feature-page space-y-6"><FeatureHero title="運輸遺失保障・草案管理" description={<UiText id="copy.f574b5d757509a7d821b" fallback={"管理員專用・僅持久化草案。未開放、不收費、不承保、不付款。"} />} /><section className="feature-panel feature-warning space-y-3 p-5"><p><UiText id="copy.fb4b790d60b36d56d3c7" fallback={"僅持久化草案，未開放／不收費／不承保／不付款。"} /></p><p>書面商品授權與服務提供者驗證尚未完成設定；上層核准或送審狀態不能作為合法商品的書面證據。不得以改名、布林或不賠商品價值跳過合規。</p><p><UiText id="copy.ed23891e955114c2d632" fallback={"未加購客戶仍保有法律與原運送契約責任，不能削減。"} /></p></section>
    {config.error || !config.data || config.data.state !== "READY" ? <p><UiText id="copy.fbf2cd464cb1ec5d5006" fallback={"草案儲存狀態待確認；不允許保存。"} />{config.error?.message}</p> : <DraftEditor key={config.data.config?.revision ?? 0} current={config.data.config} locked={op.locked} onSave={edit => void op.send("CONFIG", operationKey => save.mutateAsync({ operationKey, expectedRevision: config.data?.config?.revision ?? 0, edit }))} />}
    <section className="feature-panel space-y-4 p-5"><h2 className="font-bold"><UiText id="copy.5090cb0f54fd5a4f51f8" fallback={"合成主運費試算（不是正式報價）"} /></h2><p><UiText id="copy.0be21d4addae663f2ac1" fallback={"只接受明確SYNTHETIC_LOCAL與完整主運費拆分，不可貼真客資、商品總額或運單。"} /></p><Textarea aria-label="合成主運費JSON" rows={7} value={sourceJSON} onChange={e => setSourceJSON(e.target.value)} />
      <Button disabled={op.locked || !sourceJSON} onClick={() => checked(() => { const source: unknown = JSON.parse(sourceJSON); void op.send("PREVIEW", async operationKey => { const r = await preview.mutateAsync({ operationKey, source }); setSavedPreview({ id: r.result.id, feeCents: r.result.preview.feeCents }); return r; }); })}>保存合成試算快照</Button>
      {savedPreview && <><p>合成試算 {savedPreview.id}，費用 {protectionMoney(savedPreview.feeCents)}（不收費）</p><Button disabled={op.locked || reason.trim().length < 2} onClick={() => void op.send("CASE", operationKey => submit.mutateAsync({ operationKey, reportedShipmentReference: "synthetic-shipment", previewId: savedPreview.id, customerReason: reason, documentIds: [] }))}><UiText id="copy.67b3932ce6aea7961046" fallback={"以此快照建立管理員本人合成案件"} /></Button></>}
    </section>
    <label className="block">人工說明（必填，不得當合規核准證據）<Textarea value={reason} onChange={e => setReason(e.target.value)} /></label>
    {error || op.message ? <p role="status">{error || op.message}</p> : null}{op.pending && <><p>待確認原操作：{op.pending.operationKey}</p><Button disabled={op.busy} onClick={() => void op.recover()}>只查原操作，不重送</Button></>}
    <section className="feature-panel space-y-4"><h2 className="font-bold"><UiText id="copy.a4cd8b84bb99b62f4882" fallback={"案件草案／退款offset與歷程"} /></h2><p><UiText id="copy.52a7e417d0c876f1c371" fallback={"未知既有退款、已賠付與保留一律保持null。僅完整終包合成數學支援；終包內部分商品內容範圍未定義。不付款。"} /></p>
      <label className="block"><UiText id="copy.a76e8278b1d2786f27b5" fallback={"原終包既有claimed/refunded/reserved現金及積分價值JSON（未知填null）"} /><Textarea rows={4} value={priorJSON} onChange={e => setPriorJSON(e.target.value)} /></label>
      <label><UiText id="copy.82bf50bdb5b1ca2ced56" fallback={"完整遺失終包識別（逗號分隔）"} /><Input value={lostUnits} onChange={e => setLostUnits(e.target.value)} /></label>
      {list.error || !list.data ? <p><UiText id="copy.08959c9622862c5f494a" fallback={"案件資料待確認，不是沒有案件。"} />{list.error?.message}</p> : list.data.length === 0 ? <FeatureEmpty><p>尚無案件草案。</p></FeatureEmpty> : list.data.map(c => <div key={c.id} className="feature-record space-y-3"><ProtectionCaseSummary value={c} />
        {c.status !== "REJECTED" && <><div className="flex flex-wrap gap-2">{(["NEEDS_INFORMATION", "PENDING_REVIEW", "MANUAL_HANDLING", "REJECTED"] as const).map(nextStatus => <Button variant="outline" key={nextStatus} disabled={op.locked || reason.trim().length < 2} onClick={() => void op.send("TRANSITION", operationKey => transition.mutateAsync({ operationKey, caseId: c.id, expectedRevision: c.revision, nextStatus, customerReason: reason, documentIds: [] }))}>記錄{({ NEEDS_INFORMATION: "待補件", PENDING_REVIEW: "待審核", MANUAL_HANDLING: "待人工", REJECTED: "拒絕" })[nextStatus]}</Button>)}</div>
          {(["COMPLETE_FINAL_UNITS", "PARTIAL_CONTENT_UNKNOWN"] as const).map(scope => <Button key={scope} disabled={op.locked || reason.trim().length < 2} onClick={() => checked(() => { const prior = JSON.parse(priorJSON); void op.send("ASSESSMENT", operationKey => assess.mutateAsync({ operationKey, caseId: c.id, expectedRevision: c.revision, customerReason: reason, scope, lostUnitIds: lostUnits.split(",").map(s => s.trim()).filter(Boolean), prior })); })}>{scope === "COMPLETE_FINAL_UNITS" ? "保存完整終包草案offset審核" : "記錄部分商品scope未知"}</Button>)}
        </>}
      </div>)}
    </section><Button variant="outline" onClick={() => { void config.refetch(); void list.refetch(); }}>重新讀取，不保存</Button>
  </main>;
}
function DraftEditor({ current, locked, onSave }: { current: ProtectionDraftConfig | null; locked: boolean; onSave: (edit: ProtectionDraftEdit) => void }) {
  const [fields, setFields] = useState({ status: current?.status ?? "DRAFT", rateVersion: current?.rateVersion ?? "draft-v2", termsVersion: current?.termsVersion ?? "draft-terms-v2", termsStatus: current?.termsStatus ?? "DRAFT", termsText: current?.termsText ?? "運輸遺失保障尚未開放；若將來合法開放僅運費，不含商品價值，未加購不影響既有運送責任。",
    rateBps: current?.rateBps == null ? "" : String(current.rateBps / 100), minimumFeeCents: current?.minimumFeeCents == null ? "" : String(current.minimumFeeCents / 100), maximumFeeCents: current?.maximumFeeCents == null ? "" : String(current.maximumFeeCents / 100), maximumLossCents: current?.maximumLossCents == null ? "" : String(current.maximumLossCents / 100) });
  const [error, setError] = useState("");
  function amount(s: string): number | null { if (!s.trim()) return null; if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error("請填非負金額或百分比，最多兩位小數；空白代表未知，不是0。"); const [whole, fraction = ""] = s.split("."); const cents = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0")); if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("金額超出安全範圍。"); return Number(cents); }
  return <fieldset disabled={locked} className="feature-form-grid grid gap-4 sm:grid-cols-2"><legend><UiText id="copy.cad8f97cd26f2ae3e021" fallback={"版本化費率與條款草案（目前revision "} />{current?.revision ?? "未保存"}）</legend><p className="sm:col-span-2"><UiText id="copy.754f9481f9abda008d87" fallback={"改費率需新費率及條款版本；歷史版本不可重用不同內容。送審不是啟用。"} /></p>
    {(["rateVersion", "termsVersion", "rateBps", "minimumFeeCents", "maximumFeeCents", "maximumLossCents"] as const).map(k => <label className="block" key={k}>{({ rateVersion: "費率版本", termsVersion: "條款版本", rateBps: "費率（%）", minimumFeeCents: "最低費用（NT$）", maximumFeeCents: "最高費用（NT$）", maximumLossCents: "運費損失上限（NT$）" })[k]}<Input value={fields[k]} onChange={e => setFields(f => ({ ...f, [k]: e.target.value }))} /></label>)}
    <label className="sm:col-span-2">條款草案<Textarea rows={7} value={fields.termsText} onChange={e => setFields(f => ({ ...f, termsText: e.target.value }))} /></label>
    <label><input type="checkbox" checked={fields.status === "REVIEW_REQUESTED"} onChange={e => setFields(f => ({ ...f, status: e.target.checked ? "REVIEW_REQUESTED" : "DRAFT", termsStatus: e.target.checked ? "REVIEW_REQUESTED" : "DRAFT" }))} /><UiText id="copy.1e3cad2bb229d3a5603e" fallback={"記錄請求送審（非書面授權／非provider驗證）"} /></label>
    {error && <p role="alert">{error}</p>}<Button onClick={() => { try { const edit = protectionDraftEditInput.parse({ ...fields, rateBps: amount(fields.rateBps), minimumFeeCents: amount(fields.minimumFeeCents), maximumFeeCents: amount(fields.maximumFeeCents), maximumLossCents: amount(fields.maximumLossCents) }); setError(""); onSave(edit); } catch (e) { setError(e instanceof Error ? e.message : "輸入不正確"); } }}>保存關閉草案</Button>
  </fieldset>;
}
