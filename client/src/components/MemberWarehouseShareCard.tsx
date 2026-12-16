import { WarehouseMark } from "./WarehouseMark";
import { useEffect, useRef, useState } from 'react';
import { trpc } from '@/lib/trpc';
import { useAuth } from '@/_core/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { RecoverableSection } from '@/components/RecoverableSection';
import { useWHRead } from '@/lib/v402WH/useWHRead';
import { buildMemberWarehouseCard, sameWarehouseCard, serializeSelectedFields, shareFields, type ShareField ,} from '@shared/memberWarehouseShare';
import type { PublicWarehouse } from '@shared/warehouse';
const labels: Record<ShareField, string> = { memberNo: '會員編號', recipient: '收件人', phone: '電話', postalCode: '郵遞區號', address: '地址' ,};
function validWarehouses(rows: PublicWarehouse[]) { if (!Array.isArray(rows) || rows.some(w => !Number.isSafeInteger(w.id) || w.id <= 0 || !w.recipient?.trim() || !w.address?.trim() || !w.phone?.trim())) throw new Error('倉庫資料待確認'); return rows; }
export function MemberWarehouseShareCard({ memberNo, memberReady, mode = 'inline' ,}: { memberNo?: string | null; memberReady: boolean; mode?: 'inline' | 'modal' ;}) {
  const { user } = useAuth(); const utils = trpc.useUtils();
  const read = useWHRead('warehouses.list:share', async () => validWarehouses(await utils.client.warehouses.list.query()));
  const [choice, setChoice] = useState<{ key: string; id: number | null; explicit: boolean ;} | null>(null);
  const [selection, setSelection] = useState<{ key: string; fields: ShareField[] ;} | null>(null);
  const [notice, setNotice] = useState<{ key: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false); const flight = useRef<{ key: string } | null>(null);
  const rows = read.value ?? []; const defaults = rows.filter(w => w.isDefault);
  const id = choice?.key === read.key ? choice.id : defaults.length === 1 ? defaults[0].id : null;
  const warehouse = rows.find(w => w.id === id) ?? null;
  useEffect(() => { if (read.hasConfirmedData && choice?.key !== read.key) setChoice({ key: read.key, id: defaults.length === 1 ? defaults[0].id : null, explicit: true ,}); }, [read.hasConfirmedData, read.key]);
  const ownMember = memberReady && user?.id === read.scope.accountId && user?.memberNo === memberNo ? user.memberNo : null;
  const card = buildMemberWarehouseCard({ memberNo: ownMember, warehouse });
  const fields = selection?.key === read.key ? selection.fields : [...shareFields];
  const text = serializeSelectedFields(card, fields);
  const preview = JSON.stringify([read.key, id, fields, card.values]);
  const currentPreview = useRef(preview); currentPreview.current = preview;
  const usable = read.hasConfirmedData && !read.failureKind && !read.pending && !!warehouse;
  const current = () => read.isCurrent();
  const message = (text: string) => { if (current()) setNotice({ key: read.key, text }); };
  const operate = async (kind: 'single' | 'copy' | 'share', field?: ShareField) => {
    if (!current() || !usable || flight.current?.key === read.key || (kind !== 'single' && (!card.canExport || !text))) return;
    const ticket = { key: read.key }; flight.current = ticket; setBusy(true);
    const samePreview = () => current() && currentPreview.current === preview;
    try {
      let output = field ? card.values[field] : text; if (!output) return;
      if (kind !== 'single') {
        const [freshRows, me] = await Promise.all([utils.client.warehouses.list.query(), utils.client.auth.me.query(),]);
        if (!samePreview()) return;
        const list = validWarehouses(freshRows); const fresh = buildMemberWarehouseCard({ memberNo: me?.id === read.scope.accountId ? me.memberNo : null, warehouse: list.find(w => w.id === id) ?? null ,});
        read.replace(list);
        // Once a chosen warehouse is gone, retain null, never infer a replacement default.
        setChoice({ key: read.key, id: fresh.warehouseId, explicit: true });
        if (me?.id !== read.scope.accountId || !sameWarehouseCard(card, fresh)) { message('收件資訊已更新，請核對預覽後再次操作。'); return; }
        if (!fresh.canExport) { message('會員或倉庫資訊待確認，暫時無法分享完整卡片。'); return; }
        output = serializeSelectedFields(fresh, fields);
      }
      if (!samePreview()) return;
      if (kind === 'share') {
        if (typeof navigator.share !== 'function') { message('此裝置未提供分享，可複製已選欄位後自行分享。'); return; }
        await navigator.share({ title: '倉庫收件資訊', text: output }); if (samePreview()) message('已開啟分享，請確認對方是否收到。');
      } else { await navigator.clipboard.writeText(output); if (samePreview()) message('已複製。'); }
    } catch (error) { if (samePreview()) { if ((error as { name?: string })?.name === 'AbortError') message('已取消分享。'); else message('暫時無法完成，請重試或手動選取預覽內容。'); } }
    finally { if (current() && flight.current === ticket) { flight.current = null; setBusy(false); } }
  };
  return (<section aria-label="倉庫收件分享卡" className="rounded-xl border bg-white p-4 space-y-3" data-mode={mode}>
    <h3 className="font-bold">倉庫收件資訊</h3>
    <RecoverableSection phase={read.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={read.hasConfirmedData} pending={read.pending} failureKind={read.failureKind} resourceLabel="倉庫資訊" onRetryRead={read.reload} resetKey={read.key}>
      <label className="block">選擇倉庫
          <select aria-label="選擇倉庫" className="min-h-12 border rounded ml-2" value={id ?? ''} disabled={(!usable && !rows.length )|| read.pending} onChange={e => { if (current()) { currentPreview.current = ''; setNotice(null); setChoice({ key: read.key, id: e.target.value ? Number(e.target.value) : null, explicit: true ,}); } }}><option value="">請選擇倉庫</option>{rows.map(w => (<option key={w.id} value={w.id}>{w.name}</option>))}</select></label>
      {warehouse && <p className="text-sm font-medium"><WarehouseMark warehouse={warehouse} /></p>}
      {shareFields.map(field => (<div key={field} className="flex flex-wrap items-center gap-2"><label className="customer-choice min-h-12 flex items-center gap-2"><input type="checkbox" checked={fields.includes(field)} disabled={!card.values[field]} onChange={() => { if (current()) { currentPreview.current = ''; setNotice(null); setSelection({ key: read.key, fields: fields.includes(field) ? fields.filter(k => k !== field) : [...fields, field] ,}); } }} />{labels[field]}：{card.values[field] || (field === 'postalCode' ? '未提供' : '待確認')}</label><Button variant="outline" disabled={!usable || !card.values[field] || (busy && flight.current?.key === read.key)} aria-label={`複製${labels[field]}`} onClick={() => void operate('single', field)}>複製</Button></div>))}
      <pre aria-label="收件分享預覽" className="whitespace-pre-wrap break-words rounded bg-slate-50 p-3">{text}</pre><div className="flex flex-wrap gap-2"><Button disabled={!usable || !card.canExport || !text || (busy && flight.current?.key === read.key)} onClick={() => void operate('copy')}>複製已選欄位</Button><Button variant="outline" disabled={!usable || !card.canExport || !text || (busy && flight.current?.key === read.key)} onClick={() => void operate('share')}>分享給廠商
          </Button></div>
    </RecoverableSection><p role="status" aria-live="polite">{notice?.key === read.key ? notice.text : ''}</p>
  </section>);
}
