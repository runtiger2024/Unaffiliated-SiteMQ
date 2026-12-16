import { AdminActionBar, AdminRuleHelp } from "./AdminWorkspaces";
import { useWorkspace32Draft } from "./workspace-32-settings";
import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useWHRead } from "@/lib/v402WH/useWHRead";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { LogisticsTutorialView } from "@/components/LogisticsTutorial";
import { LOGISTICS_TUTORIAL_KEY, logisticsTutorialSchema, type LogisticsTutorial, type TutorialSection } from "@shared/logisticsTutorial";

export function LogisticsTutorialEditor() {
  const utils = trpc.useUtils();
  // The existing admin.settings.get permission is the gate. Never load defaults after a failed GET.
  const read = useWHRead("admin.settings.get:logistics_tutorial", async () => {
    const row = await utils.client.admin.settings.get.query({ key: LOGISTICS_TUTORIAL_KEY });
    if (!row) throw new Error("教學設定待確認");
    return logisticsTutorialSchema.parse(row.value);
  });
  const [draft, setDraft] = useState<{ key: string; value: LogisticsTutorial } | null>(null);
  const [feedback, setFeedback] = useState<{ key: string; text: string; state: "idle" | "saving" | "unknown" } | null>(null);
  const [preview, setPreview] = useState(false);
  const lock = useRef<string | null>(null);
  const serial = useRef(0);
  useEffect(() => { if (read.value) setDraft(old => old?.key === read.key ? old : { key: read.key, value: read.value! }); }, [read.value, read.key]);
  const value = draft?.key === read.key ? draft.value : null;
  const state = feedback?.key === read.key ? feedback.state : "idle";
  const tutorialDraft = useWorkspace32Draft("logistics_tutorial", value, !!value, state !== "idle", feedback?.key === read.key ? feedback.text : "");
  const disabled = state !== "idle" || read.pending || !!read.failureKind || !read.hasConfirmedData;
  const say = (text: string, next: "idle" | "saving" | "unknown" = "idle") => { if (read.isCurrent()) setFeedback({ key: read.key, text, state: next }); };
  const change = (next: LogisticsTutorial) => { if (!disabled && read.isCurrent()) { setDraft({ key: read.key, value: next }); say("草稿尚未保存。"); } };
  const editSection = (id: string, patch: Partial<TutorialSection>) => { if (value) change({ ...value, sections: value.sections.map(s => s.id === id ? { ...s, ...patch } : s) }); };
  const move = (index: number, offset: number) => {
    if (!value || index + offset < 0 || index + offset >= value.sections.length) return;
    const rows = [...value.sections]; [rows[index], rows[index + offset]] = [rows[index + offset], rows[index]];
    change({ ...value, sections: rows });
  };
  const save = async () => {
    if (!value || disabled || !read.isCurrent() || lock.current === read.key) return;
    const parsed = logisticsTutorialSchema.safeParse(value);
    if (!parsed.success) { say(parsed.error.issues[0]?.message ?? "請核對教學內容"); return; }
    lock.current = read.key; say("正在保存物流教學…", "saving");
    try {
      const result = await utils.client.admin.settings.upsert.mutate({ key: LOGISTICS_TUTORIAL_KEY, value: parsed.data, category: "display" });
      if (!read.isCurrent()) return;
      if (result?.success !== true) throw new Error("未確認保存");
      tutorialDraft.markSaved(parsed.data); read.replace(parsed.data);
      say("物流教學已保存，網站與 App 下次讀取會使用相同內容。");
    } catch { say("尚未確認物流教學保存結果。草稿已保留，請重新讀取核對後再決定是否保存。", "unknown"); }
    finally { if (lock.current === read.key) lock.current = null; }
  };
  const reload = async () => {
    const result = await read.reload();
    if (result && read.isCurrent()) say(state === "unknown" ? "已讀取目前內容供核對；不代表先前操作已確認成功。草稿保留，請核對後再明確保存。" : "已重新讀取目前內容，編輯草稿未被覆蓋。");
  };
  const parsedPreview = value ? logisticsTutorialSchema.safeParse(value) : null;
  return <section className="space-y-4" aria-label="物流教學編輯器">
    <h2 className="text-lg font-bold">物流教學內容管理</h2>
    <AdminRuleHelp title="物流教學使用說明"><p><UiText id="copy.8cd49d04786eb00d323a" fallback={"網站與公開 App 共用一份持久設定。以純文字呈現，不執行 HTML。四步教學進度與真實預報紀錄維持 V402 規則；可在各步新增多段說明並排序。此處不提供影片播放器。"} /></p></AdminRuleHelp>
    {read.pending && <p role="status">正在讀取物流教學…</p>}
    {read.failureKind && <p role="alert">物流教學讀取失敗或沒有設定權限；草稿如有保留，尚未保存。請重試或聯絡管理員。</p>}
    <Button variant="outline" disabled={read.pending || state === "saving"} onClick={() => void reload()}>重新讀取目前教學</Button>
    {value && <>
      <fieldset disabled={disabled} className="space-y-4">
        <label className="block">教學標題<Input aria-label="教學標題" maxLength={120} value={value.title} onChange={e => change({ ...value, title: e.target.value })} /></label>
        <label className="block">教學總說明<Textarea aria-label="教學總說明" maxLength={2000} value={value.description} onChange={e => change({ ...value, description: e.target.value })} /></label>
        {value.sections.map((s, index) => <fieldset key={s.id} className="space-y-3 rounded-xl border p-4">
          <legend>段落 {index + 1}</legend>
          <label className="block">所屬步驟<select aria-label={`段落 ${index + 1} 所屬步驟`} value={s.step} onChange={e => editSection(s.id, { step: Number(e.target.value) })} className="ml-3 rounded border p-2">{["會員與收件格式", "必要服務說明", "預報包裹", "通知與集運"].map((name, i) => <option key={name} value={i + 1}>{i + 1}. {name}</option>)}</select></label>
          <label className="block">標題<Input aria-label={`段落 ${index + 1} 標題`} maxLength={120} value={s.title} onChange={e => editSection(s.id, { title: e.target.value })} /></label>
          <label className="block">說明<Textarea aria-label={`段落 ${index + 1} 說明`} maxLength={5000} rows={4} value={s.description} onChange={e => editSection(s.id, { description: e.target.value })} /></label>
          <label className="block">教學連結（選填）<Input aria-label={`段落 ${index + 1} 連結`} value={s.linkUrl} placeholder="https://" onChange={e => editSection(s.id, { linkUrl: e.target.value })} /></label>
          <label className="block">圖片網址（選填）<Input aria-label={`段落 ${index + 1} 圖片`} value={s.imageUrl} placeholder="https://" onChange={e => editSection(s.id, { imageUrl: e.target.value })} /></label>
          <p className="text-sm text-muted-foreground"><UiText id="copy.705c2cbfdb0b715e327f" fallback={"只接受完整 http(s) 網址；不接受 javascript、data、相對網址或帶帳密網址。不會上傳資源。"} /></p>
          <div className="flex flex-wrap gap-2"><Button variant="outline" aria-label={`上移段落 ${index + 1}`} disabled={index === 0} onClick={() => move(index, -1)}>上移</Button><Button variant="outline" aria-label={`下移段落 ${index + 1}`} disabled={index === value.sections.length - 1} onClick={() => move(index, 1)}>下移</Button><Button variant="outline" aria-label={`刪除段落 ${index + 1}`} onClick={() => change({ ...value, sections: value.sections.filter(row => row.id !== s.id) })}>刪除段落</Button></div>
        </fieldset>)}
        <Button variant="outline" disabled={value.sections.length >= 40} onClick={() => { const id = `section_${Date.now()}_${++serial.current}`; change({ ...value, sections: [...value.sections, { id, step: 1, title: "新段落", description: "請填寫教學說明", linkUrl: "", imageUrl: "" }] }); }}>新增教學段落</Button>
      </fieldset>
      <AdminActionBar status={feedback?.key === read.key ? feedback.text : ""}><Button variant="outline" onClick={() => setPreview(v => !v)}>{preview ? "收合預覽" : "預覽教學"}</Button><Button disabled={disabled} onClick={() => void save()}>保存物流教學</Button></AdminActionBar>
      {preview && <aside aria-label="教學草稿預覽" className="rounded-xl border p-4">{parsedPreview?.success ? <LogisticsTutorialView tutorial={parsedPreview.data} /> : <p role="alert"><UiText id="copy.c544d1af32f33a10518c" fallback={"草稿含無效欄位或不安全網址，請修正後預覽。"} /></p>}</aside>}
      {state === "unknown" && <p><UiText id="copy.b270576de41647259ce5" fallback={"保存結果不明時不會自動重送，請先使用「重新讀取目前教學」。"} /></p>}
      {read.value && <details><summary><UiText id="copy.8436402ab94282179b6c" fallback={"核對目前已讀取的持久內容（不覆蓋草稿）"} /></summary><LogisticsTutorialView tutorial={read.value} /></details>}
    </>}
    <p role="status" aria-live="polite">{feedback?.key === read.key ? feedback.text : ""}</p>
  </section>;
}
