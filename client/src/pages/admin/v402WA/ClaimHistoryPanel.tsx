import { trpc } from '@/lib/trpc';
import { RecoverableSection } from '@/components/RecoverableSection';
import { reliableTime, useWARead } from './core';
export function ClaimHistoryPanel({packageId}:{packageId:number}) {
  const utils=trpc.useUtils(); const history=useWARead(`claim-history:${packageId}`,()=>utils.admin.packages.claimHistory.fetch({packageId}));
  const labels:Record<string,string>={accepted:'已送交 LINE（未確認送達／已讀）',failed:'寄送失敗待處理',disabled:'事件或模板未啟用',unbound:'尚未綁定',unknown:'通知結果待確認'};
  return <RecoverableSection phase={history.hasConfirmedData?'refresh':'initial'} hasConfirmedData={history.hasConfirmedData} pending={history.pending} failureKind={history.failureKind} onRetryRead={history.reload} resourceLabel="認領稽核摘要">
    <h3>認領作業與通知摘要</h3>
    {history.value?.events.map((e:{id:number;action:string;createdAt:unknown})=><p key={e.id}>{e.action} · {reliableTime(e.createdAt)}</p>)}
    {history.value?.notifications.map((n:{activityId:number;userId:number;state:string;attemptedAt:unknown})=><p key={`${n.activityId}:${n.userId}`}>{labels[n.state]??labels.unknown} · {reliableTime(n.attemptedAt)}</p>)}
    {history.value&&!history.value.notifications.length&&<p>無精確關聯通知紀錄，結果待確認。</p>}
    <p>原生 Push 尚未啟用；不提供人工重寄。</p>
  </RecoverableSection>;
}
