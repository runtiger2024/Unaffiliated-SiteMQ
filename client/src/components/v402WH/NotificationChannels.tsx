import { UiText } from "@/components/UiText";
import { useRef, useState } from 'react';
import { useAuth } from '@/_core/hooks/useAuth';
import { trpc } from '@/lib/trpc';
import { Button } from '@/components/ui/button';
import { RecoverableSection } from '@/components/RecoverableSection';
import { useWHRead } from '@/lib/v402WH/useWHRead';
type Channels = {
  inApp: true; email: boolean;
  line: { bound: boolean; enabled: boolean; scope: 'mall'; binding: 'linked' | 'unlinked'; reception: 'unknown'; friendship: 'unknown'; devicePermission: 'unknown';
    events: { key: string; label: string; state: 'enabled' | 'disabled' | 'unknown'; preferenceManaged: boolean ;}[];
    preferenceScope: 'mall_order'; preference: { key: 'line'; scope: 'mall_order'; stored: boolean | null; effective: boolean; editable: boolean ;} ;};
  push: { enabled: false };
};
function valid(value: Channels): Channels {
  const p = value?.line?.preference;
  if (value?.inApp !== true || typeof value.email !== 'boolean' || value.line?.scope !== 'mall' || typeof value.line.bound !== 'boolean' || typeof value.line.enabled !== 'boolean' || value.push?.enabled !== false || value.line.preferenceScope !== 'mall_order' || p?.key !== 'line' || p.scope !== 'mall_order' || !(p.stored === null || typeof p.stored === 'boolean') || typeof p.effective !== 'boolean' || typeof p.editable !== 'boolean' || !Array.isArray(value.line.events) || value.line.events.some(e => typeof e.key !== 'string' || typeof e.label !== 'string' || !['enabled', 'disabled', 'unknown'].includes(e.state))) throw new Error('提醒設定待確認');
  return value;
}
const eventLabel = { enabled: '已開啟，送達狀態未確認', disabled: '設定已停用', unknown: '設定待確認' ,};
export function NotificationChannels() {
  const { user } = useAuth(); const utils = trpc.useUtils();
  const read = useWHRead('notifications.channels', async () => valid(await utils.client.notifications.channels.query()), !!user);
  const [draft, setDraft] = useState<{ key: string; line: boolean } | null>(null);
  const [notice, setNotice] = useState<{ key: string; text: string } | null>(null);
  const [state, setState] = useState<{ key: string; value: 'idle' | 'saving' | 'unknown' ;} | null>(null);
  const flight = useRef<{ key: string } | null>(null);
  const channels = read.value; const status = state?.key === read.key ? state.value : 'idle';
  const line = draft?.key === read.key ? draft.line : channels?.line.preference.effective;
  const save = async () => {
    if (!read.isCurrent() || !channels || read.failureKind || read.pending || draft?.key !== read.key || status !== 'idle' || flight.current?.key === read.key) return;
    const ticket = { key: read.key }; flight.current = ticket; setState({ key: read.key, value: 'saving' });
    try {
      const value = valid(await utils.client.notifications.updateLinePreference.mutate({ enabled: draft.line, expectedStored: channels.line.preference.stored ,}));
      if (!read.isCurrent()) return;
      if (value.line.preference.stored !== draft.line) throw new Error('保存結果待確認');
      read.replace(value); setDraft(null); setState({ key: read.key, value: 'idle' }); setNotice({ key: read.key, text: '商城訂單的 LINE 提醒已保存。' });
    } catch { if (read.isCurrent()) { setState({ key: read.key, value: 'unknown' }); setNotice({ key: read.key, text: '儲存結果尚未確認，請重新讀取設定，請勿重複送出。' ,}); } }
    finally { if (read.isCurrent() && flight.current === ticket) flight.current = null; }
  };
  const confirm = async () => { const data = await read.reload(); if (data && read.isCurrent()) { setDraft(null); setState({ key: read.key, value: 'idle' }); setNotice({ key: read.key, text: '已讀取目前設定，請核對後再操作；先前變更的結果仍待確認。' ,}); } };
  return (<div className="space-y-4"><section className="rounded-xl border bg-white p-4"><h3 className="font-bold">頁內通知</h3><p><UiText id="copy.f9dc6308ca64e615bce9" fallback={"登入後可查看本人通知；紅點代表未讀。已讀不代表 LINE 已送達。"} /></p><a href="/dashboard/notifications" className="inline-flex min-h-12 items-center text-primary">查看通知中心</a></section>
    <section aria-label="LINE提醒設定" className="rounded-xl border bg-white p-4"><h3 className="font-bold">LINE 提醒</h3><RecoverableSection phase={read.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={read.hasConfirmedData} pending={read.pending} failureKind={read.failureKind} onRetryRead={read.reload} resourceLabel="提醒設定" resetKey={read.key}>
      <p>{channels ? channels.line.bound ? '已綁定 LINE' : '尚未綁定 LINE' : '綁定狀態待確認'}</p><p>實際接收狀態待確認。</p>
      
      {channels && (<><ul aria-label="LINE事件設定" className="space-y-2">{channels.line.events.map(event => (<li key={event.key}>{event.label}：{eventLabel[event.state]}</li>))}</ul><label className="customer-choice flex min-h-12 items-center gap-3"><input type="checkbox" checked={line ?? false} disabled={status !== 'idle' || read.pending || !!read.failureKind || !channels.line.preference.editable} onChange={e => { if (read.isCurrent()) setDraft({ key: read.key, line: e.target.checked }); }} /><UiText id="copy.886a4c154dfda7ff026c" fallback={"商城訂單的 LINE 提醒"} /></label><p>已儲存的設定：{channels.line.preference.stored === null ? '沿用既有設定（尚未手動保存）' : channels.line.preference.stored ? '開啟' : '關閉'}；目前使用的設定：{channels.line.preference.effective ? '開啟' : '關閉'}<UiText id="copy.41062c8c5df70636d9ba" fallback={"。開啟設定不代表提醒已啟用或送達。"} /></p>{draft?.key === read.key && (<Button disabled={status !== 'idle' || read.pending || !!read.failureKind} onClick={() => void save()}><UiText id="copy.687258593fdb0b3333ae" fallback={"保存商城 LINE 提醒"} /></Button>)}</>)}
    </RecoverableSection>{status === 'unknown' && (<Button variant="outline" disabled={read.pending} onClick={() => void confirm()}>重新讀取提醒設定</Button>)}<p role="status" aria-live="polite">{notice?.key === read.key ? notice.text : status === 'saving' ? '正在保存…' : ''}</p></section>
    <section className="rounded-xl border bg-white p-4"><h3 className="font-bold">裝置推播</h3><p><UiText id="copy.bd0242fb21632cf81b13" fallback={"目前不提供裝置推播提醒。"} /></p></section>
    
  </div>);
}
