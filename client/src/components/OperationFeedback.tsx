import { UiText } from "@/components/UiText";
import { useAutomaticReconciliation } from "@/hooks/useAutomaticReconciliation";
import { useEffect, useSyncExternalStore } from 'react';
import { Button } from './ui/button';
import { getConnectivity, subscribeConnectivity, submitMessages, watchWebConnectivity, type SubmitState, type Connectivity } from '@/lib/operationFeedback';
export interface OperationFeedbackProps { state: SubmitState; operationIdentity?: string | object | null; pending?: boolean; onConfirmResult?: () => void | Promise<unknown>; onViewRecord?: () => void; successLabel?: string }
export function OperationFeedback({ state, operationIdentity, pending = false, onConfirmResult, onViewRecord, successLabel }: OperationFeedbackProps) {
  useAutomaticReconciliation(state === 'unknown', operationIdentity, onConfirmResult, pending);
  return <div role={state === 'unknown' || state === 'rejected' ? 'alert' : 'status'} className="space-y-2 rounded-lg border bg-muted/20 p-3 text-sm leading-6" aria-busy={pending || state === 'submitting' || state === 'checking'}>
    <p>{state === 'succeeded' ? successLabel ?? submitMessages.succeeded : submitMessages[state]}</p>
    <div className="flex flex-wrap gap-2">{['unknown', 'succeeded'].includes(state) && (onViewRecord ? <Button type="button" variant="outline" disabled={pending} onClick={onViewRecord}>查看紀錄</Button> : state === 'unknown' ? <Button type="button" variant="outline" disabled={pending} onClick={() => window.location.reload()}>重新整理</Button> : null)}</div>
  </div>;
}
export function ConnectivityFeedback({ state }: { state: Connectivity }) {
  const labels: Partial<Record<Connectivity, string>> = { offline: '目前離線；已顯示的內容可能不是最新資料。', unavailable: '暫時無法連線，請確認網路後再試。', checking: '正在更新，可繼續查看目前內容。' };
  return labels[state] ? <aside role="status" aria-live="polite" className="border-b bg-muted/40 px-4 py-2 text-sm leading-6">{labels[state]}</aside> : null;
}
export function WebConnectivityFeedback() {
  const state = useSyncExternalStore(subscribeConnectivity, getConnectivity, () => 'unknown' as const);
  useEffect(watchWebConnectivity, []);
  return <ConnectivityFeedback state={state} />;
}
export function ReadFreshness({ lastFetchedAt, pending = false, failed = false, showReadTime = true }: { lastFetchedAt?: string | Date | null; pending?: boolean; failed?: boolean; showReadTime?: boolean }) {
  const valid = lastFetchedAt && (lastFetchedAt instanceof Date || /(?:Z|[+-]\d{2}:\d{2})$/.test(lastFetchedAt)) && Number.isFinite(new Date(lastFetchedAt).getTime());
  if (!showReadTime && !pending && !failed) return null;
  return <div className="text-sm leading-6" aria-live="polite">{showReadTime && <p>{valid ? <>上次成功讀取：<time>{new Date(lastFetchedAt!).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false })}</time></> : '尚未取得資料'}</p>}{pending ? <p><UiText id="copy.be928ede3b3650f5112f" fallback={"正在更新，可繼續查看目前內容。"} /></p> : failed ? <p><UiText id="copy.d05458fb0817b353d061" fallback={"部分資料未更新，請重新整理。"} /></p> : null}</div>;
}
