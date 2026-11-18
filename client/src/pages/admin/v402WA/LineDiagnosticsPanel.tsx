import { useState } from 'react';
import { trpc } from '@/lib/trpc';
import { Button } from '@/components/ui/button';
import { RecoverableSection } from '@/components/RecoverableSection';
import { reliableTime, useWARead } from './core';

type LogStatus = 'sent' | 'failed' | 'disabled';
type OutboxStatus = 'PENDING' | 'SENDING' | 'RETRY' | 'SENT' | 'FAILED' | 'SKIPPED';
const LOG_LABELS: Record<LogStatus, string> = { sent: '已送交 LINE（未確認送達／已讀）', failed: '未確認送出成功', disabled: '已停用' };
const OUTBOX_LABELS: Record<string, string> = { PENDING: '待處理', SENDING: '處理中', RETRY: '待再次處理', SENT: '已送交 LINE（未確認送達／已讀）', FAILED: '處理失敗', SKIPPED: '已略過' };
export function LineDiagnosticsPanel({ enabled = true }: { enabled?: boolean }) {
  const utils = trpc.useUtils();
  const [mode, setMode] = useState<'logs' | 'outbox'>('logs');
  const [page, setPage] = useState(1);
  const [event, setEvent] = useState('');
  const [logStatus, setLogStatus] = useState<LogStatus | ''>('');
  const [outboxStatus, setOutboxStatus] = useState<OutboxStatus | ''>('');
  const validEvent = event === '' || /^[a-z_]{1,64}$/.test(event);
  const logs = useWARead(`line-logs:${page}:${logStatus}:${event}`, () => utils.admin.linePushLogs.list.fetch({ page, limit: 50, status: logStatus || undefined, event: event || undefined }), enabled && mode === 'logs' && validEvent);
  const outbox = useWARead(`line-outbox:${page}:${outboxStatus}:${event}`, () => utils.admin.linePushLogs.outbox.fetch({ page, limit: 50, status: outboxStatus || undefined, event: event || undefined }), enabled && mode === 'outbox' && validEvent);
  const read = mode === 'logs' ? logs : outbox;
  return <section aria-label="LINE 安全診斷" className="space-y-3">
    <h2>LINE 記錄與排程（唯讀）</h2>
    <p>頁內已讀不代表 LINE 送達或已讀；原生 Push 尚未啟用。</p>
    <p>日誌與排程分開查詢，無精確關聯不能推定某筆日誌有重試排程；查無不代表未送出。不提供人工重送。</p>
    <div className="flex flex-wrap gap-2"><Button variant={mode === 'logs' ? 'default' : 'outline'} onClick={() => { setMode('logs'); setPage(1); }}>LINE 發送日誌</Button><Button variant={mode === 'outbox' ? 'default' : 'outline'} onClick={() => { setMode('outbox'); setPage(1); }}>LINE 排程記錄</Button></div>
    <label>事件代碼<input aria-label="LINE 診斷事件" value={event} maxLength={64} onChange={e => { setEvent(e.target.value); setPage(1); }} /></label>
    {!validEvent && <p role="alert">事件代碼僅接受小寫英文字母與底線，請清除或重新填寫。</p>}
    {mode === 'logs' ? <label>日誌狀態<select aria-label="LINE 日誌狀態" value={logStatus} onChange={e => { setLogStatus(e.target.value as LogStatus | ''); setPage(1); }}><option value="">全部日誌</option>{Object.entries(LOG_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label> : <label>排程狀態<select aria-label="LINE 排程狀態" value={outboxStatus} onChange={e => { setOutboxStatus(e.target.value as OutboxStatus | ''); setPage(1); }}><option value="">全部排程</option>{Object.entries(OUTBOX_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
    <Button disabled={!enabled || read.pending || !validEvent} onClick={read.reload}>重新讀取 LINE 診斷</Button>
    {validEvent && <RecoverableSection phase={read.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={read.hasConfirmedData} failureKind={read.failureKind} pending={read.pending} onRetryRead={read.reload} resourceLabel="LINE 診斷記錄">
      {mode === 'logs' && logs.value?.data.map(row => <article key={row.id} className="border rounded p-3"><p>日誌 {row.id} · 事件：{row.event} · 會員識別：{row.userId ?? '未提供'}</p><p>{LOG_LABELS[row.status] ?? '送出狀態待確認'}</p><p>記錄時間：{reliableTime(row.createdAt)}</p><p>原因：{row.reasonText}</p><p>下一步：{row.nextAction}</p><p>送達／已讀：待確認 · 排程關聯：未確認</p></article>)}
      {mode === 'outbox' && outbox.value?.data.map(row => <article key={row.id} className="border rounded p-3"><p>排程 {row.id} · 通知識別：{row.notificationId} · 事件：{row.event} · 會員識別：{row.userId}</p><p>{OUTBOX_LABELS[row.status] ?? '排程狀態待確認'} · 嘗試次數：{row.attempts}</p><p>下次可處理時間：{reliableTime(row.availableAt)}（不是送達時間承諾）</p><p>鎖定時間：{reliableTime(row.lockedAt)} · 送交時間：{reliableTime(row.sentAt)}</p><p>建立時間：{reliableTime(row.createdAt)} · 排程更新：{reliableTime(row.updatedAt)}</p><p>原因：{row.reasonText}</p><p>下一步：{row.nextAction}</p><p>送達／已讀：待確認 · 日誌關聯：未確認</p></article>)}
      {read.hasConfirmedData && !read.value?.data.length && <p>目前沒有符合條件的 LINE 記錄；不代表未送出。</p>}
    </RecoverableSection>}
    <div className="flex gap-2"><Button disabled={page <= 1 || read.pending || !validEvent} onClick={() => setPage(p => p - 1)}>LINE 上一頁</Button><span>第 {page} 頁／共 {validEvent ? read.value?.total ?? '待確認' : '待確認'} 筆</span><Button disabled={!read.hasConfirmedData || !!read.failureKind || read.pending || !validEvent || page * 50 >= (read.value?.total ?? 0)} onClick={() => setPage(p => p + 1)}>LINE 下一頁</Button></div>
  </section>;
}
