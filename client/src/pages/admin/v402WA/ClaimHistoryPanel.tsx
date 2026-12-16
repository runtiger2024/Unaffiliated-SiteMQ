import { useEffect, useState } from 'react';
import { UiText } from "@/components/UiText";
import { trpc } from '@/lib/trpc';
import { Button } from '@/components/ui/button';
import { RecoverableSection } from '@/components/RecoverableSection';
import { reliableTime, useWARead } from './core';

export function ClaimHistoryPanel({ packageId, active = true, refreshKey = 0 }: { packageId: number; active?: boolean; refreshKey?: number }) {
  const utils = trpc.useUtils();
  const [opened, setOpened] = useState(active);
  useEffect(() => { if (active) setOpened(true); }, [active]);
  const history = useWARead(`claim-history:${packageId}:${refreshKey}`, () => utils.admin.packages.claimHistory.fetch({ packageId }), active || opened);
  const labels: Record<string, string> = { accepted: '已送交 LINE（未確認送達／已讀）', failed: '寄送失敗待處理', disabled: '事件或模板未啟用', unbound: '尚未綁定', unknown: '通知結果待確認' };
  return <div className="min-w-0 space-y-3">
    <RecoverableSection phase={history.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={history.hasConfirmedData} pending={history.pending} failureKind={history.failureKind} onRetryRead={history.reload} resourceLabel="認領稽核摘要">
      <h3 className="font-medium">認領作業與通知摘要</h3>
      <section className="space-y-2" aria-label="認領作業紀錄">
        {history.value?.events.map((e: { id: number; action: string; createdAt: unknown }) => <p key={e.id}>{e.action} · {reliableTime(e.createdAt)}</p>)}
        {history.value && !history.value.events.length && <p>尚無可確認的認領作業紀錄。</p>}
      </section>
      <section className="space-y-2" aria-label="原LINE通知結果">
        {history.value?.notifications.map((n: { activityId: number; userId: number; state: string; attemptedAt: unknown }) => <p key={`${n.activityId}:${n.userId}`}>{labels[n.state] ?? labels.unknown} · {reliableTime(n.attemptedAt)}</p>)}
        {history.value && !history.value.notifications.length && <p>無精確關聯通知紀錄，結果待確認。</p>}
      </section>
      <p><UiText id="copy.ffc6d9849fa0dd6edfb1" fallback={"原生 Push 尚未啟用；不提供人工重寄。"} /></p>
    </RecoverableSection>
    {(active || opened) && <Button type="button" variant="outline" className="min-h-11 whitespace-normal" disabled={history.pending} onClick={() => void history.reload()}>查看最新原作業與通知紀錄</Button>}
  </div>;
}
