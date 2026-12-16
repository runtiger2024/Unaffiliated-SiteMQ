import { UiText } from "@/components/UiText";
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { AdminRuleHelp, AdminWorkSections } from "@/components/admin/AdminWorkspaces";
import { RecoverableSection } from "@/components/RecoverableSection";
import { LINE_NOTIFICATION_EVENT_LABELS } from "@shared/lineNotificationEvents";
import { reliableTime, useWARead } from "./core";

type LogStatus = "sent" | "failed" | "disabled";
type OutboxStatus = "PENDING" | "SENDING" | "RETRY" | "SENT" | "FAILED" | "SKIPPED";
const LOG_LABELS: Record<LogStatus, string> = { sent: "已送交 LINE（未確認送達／已讀）", failed: "未確認送出成功", disabled: "已停用" };
const OUTBOX_LABELS: Record<string, string> = { PENDING: "待處理", SENDING: "處理中", RETRY: "待再次處理", SENT: "已送交 LINE（未確認送達／已讀）", FAILED: "處理失敗", SKIPPED: "已略過" };
export const lineDiagnosticEventLabel = (event: string) => LINE_NOTIFICATION_EVENT_LABELS[event] ? `${LINE_NOTIFICATION_EVENT_LABELS[event]}（${event}）` : event;

export function LineDiagnosticsPanel({ enabled = true }: { enabled?: boolean }) {
  const utils = trpc.useUtils();
  const [mode, setMode] = useState("logs");
  const [logPage, setLogPage] = useState(1);
  const [outboxPage, setOutboxPage] = useState(1);
  const [logEvent, setLogEvent] = useState("");
  const [outboxEvent, setOutboxEvent] = useState("");
  const [logStatus, setLogStatus] = useState<LogStatus | "">("");
  const [outboxStatus, setOutboxStatus] = useState<OutboxStatus | "">("");
  const validLogEvent = logEvent === "" || /^[a-z_]{1,64}$/.test(logEvent);
  const validOutboxEvent = outboxEvent === "" || /^[a-z_]{1,64}$/.test(outboxEvent);
  const logs = useWARead(`line-logs:${logPage}:${logStatus}:${logEvent}`, () => utils.admin.linePushLogs.list.fetch({ page: logPage, limit: 50, status: logStatus || undefined, event: logEvent || undefined }), enabled && mode === "logs" && validLogEvent);
  const outbox = useWARead(`line-outbox:${outboxPage}:${outboxStatus}:${outboxEvent}`, () => utils.admin.linePushLogs.outbox.fetch({ page: outboxPage, limit: 50, status: outboxStatus || undefined, event: outboxEvent || undefined }), enabled && mode === "outbox" && validOutboxEvent);
  const content = (kind: "logs" | "outbox") => {
    const isLogs = kind === "logs";
    const read = isLogs ? logs : outbox;
    const event = isLogs ? logEvent : outboxEvent;
    const page = isLogs ? logPage : outboxPage;
    const validEvent = isLogs ? validLogEvent : validOutboxEvent;
    const setPage = isLogs ? setLogPage : setOutboxPage;
    return <div className="space-y-3">
      <div className="sticky top-0 z-10 flex flex-wrap items-end gap-3 rounded-lg border bg-background p-3">
        <label className="space-y-1">通知種類<select className="block min-h-11 rounded-md border bg-background p-2" aria-label={isLogs ? "發送紀錄通知種類" : "排程紀錄通知種類"} value={LINE_NOTIFICATION_EVENT_LABELS[event] ? event : ""} onChange={e => { (isLogs ? setLogEvent : setOutboxEvent)(e.target.value); setPage(1); }}><option value="">全部通知種類</option>{Object.entries(LINE_NOTIFICATION_EVENT_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label className="space-y-1">事件代碼<input className="block min-h-11 rounded-md border bg-background p-2" aria-label={isLogs ? "LINE 發送紀錄事件" : "LINE 排程紀錄事件"} value={event} maxLength={64} onChange={e => { (isLogs ? setLogEvent : setOutboxEvent)(e.target.value); setPage(1); }} /></label>
        {isLogs ? <label className="space-y-1">發送狀態<select className="block min-h-11 rounded-md border bg-background p-2" aria-label="LINE 日誌狀態" value={logStatus} onChange={e => { setLogStatus(e.target.value as LogStatus | ""); setLogPage(1); }}><option value="">全部日誌</option>{Object.entries(LOG_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label> : <label className="space-y-1">排程狀態<select className="block min-h-11 rounded-md border bg-background p-2" aria-label="LINE 排程狀態" value={outboxStatus} onChange={e => { setOutboxStatus(e.target.value as OutboxStatus | ""); setOutboxPage(1); }}><option value="">全部排程</option>{Object.entries(OUTBOX_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
        <Button disabled={!enabled || mode !== kind || read.pending || !validEvent} onClick={read.reload}><UiText id="copy.08cbb4ee1b68166bb9da" fallback="重新讀取 LINE 診斷" /></Button>
      </div>
      {!validEvent && <p role="alert"><UiText id="copy.879190189a1aec628845" fallback="事件代碼僅接受小寫英文字母與底線，請清除或重新填寫。" /></p>}
      {validEvent && <RecoverableSection phase={read.hasConfirmedData ? "refresh" : "initial"} hasConfirmedData={read.hasConfirmedData} failureKind={read.failureKind} pending={read.pending} onRetryRead={read.reload} resourceLabel={isLogs ? "LINE 發送紀錄" : "LINE 排程紀錄"}>
        {isLogs ? logs.value?.data.map(row => <article key={row.id} className="break-words rounded border p-3"><p>日誌 {row.id} · 事件：{lineDiagnosticEventLabel(row.event)} · 會員識別：{row.userId ?? "未提供"}</p><p>{LOG_LABELS[row.status] ?? "送出狀態待確認"}</p><p>記錄時間：{reliableTime(row.createdAt)}</p><p>原因：{row.reasonText}</p><p>下一步：{row.nextAction}</p><p><UiText id="copy.2a3662f0bba80ff0aed9" fallback="送達／已讀：待確認 · 排程關聯：未確認" /></p></article>) : outbox.value?.data.map(row => <article key={row.id} className="break-words rounded border p-3"><p>排程 {row.id} · 通知識別：{row.notificationId} · 事件：{lineDiagnosticEventLabel(row.event)} · 會員識別：{row.userId}</p><p>{OUTBOX_LABELS[row.status] ?? "排程狀態待確認"} · 嘗試次數：{row.attempts}</p><p>下次可處理時間：{reliableTime(row.availableAt)}（不是送達時間承諾）</p><p>鎖定時間：{reliableTime(row.lockedAt)} · 送交時間：{reliableTime(row.sentAt)}</p><p>建立時間：{reliableTime(row.createdAt)} · 排程更新：{reliableTime(row.updatedAt)}</p><p>原因：{row.reasonText}</p><p>下一步：{row.nextAction}</p><p><UiText id="copy.5f0816efda1f5cce2362" fallback="送達／已讀：待確認 · 日誌關聯：未確認" /></p></article>)}
        {read.hasConfirmedData && !read.value?.data.length && <p><UiText id="copy.f9fa963016ceb5fb7533" fallback="目前沒有符合條件的 LINE 記錄；不代表未送出。" /></p>}
      </RecoverableSection>}
      <div className="flex flex-wrap items-center gap-2"><Button disabled={!enabled || mode !== kind || page <= 1 || read.pending || !validEvent} onClick={() => setPage(p => p - 1)}>LINE 上一頁</Button><span>第 {page} 頁／共 {validEvent ? read.value?.total ?? "待確認" : "待確認"} 筆</span><Button disabled={!enabled || mode !== kind || !read.hasConfirmedData || !!read.failureKind || read.pending || !validEvent || page * 50 >= (read.value?.total ?? 0)} onClick={() => setPage(p => p + 1)}>LINE 下一頁</Button></div>
    </div>;
  };
  return <section aria-label="LINE 安全診斷" className="space-y-3">
    <h2><UiText id="copy.737f875c4cdf481e72e5" fallback="LINE 記錄與排程（唯讀）" /></h2>
    <p><UiText id="copy.de756fc2a6fa8542f4d9" fallback="頁內已讀不代表 LINE 送達或已讀；原生 Push 尚未啟用。" /></p>
    <p role="status">結果待確認時只查原紀錄；查無不代表未送出，不提供人工重送。</p>
    <AdminRuleHelp title="發送與排程紀錄判讀"><UiText id="copy.fa7e37c8b34f6ff29d83" fallback="日誌與排程分開查詢，無精確關聯不能推定某筆日誌有重試排程；查無不代表未送出。不提供人工重送。" /></AdminRuleHelp>
    <AdminWorkSections label="紀錄查詢工作" active={mode} onSelect={setMode} sections={[
      { id: "logs", label: "LINE 發送紀錄", content: content("logs") },
      { id: "outbox", label: "LINE 排程紀錄", content: content("outbox") },
    ]} />
  </section>;
}
