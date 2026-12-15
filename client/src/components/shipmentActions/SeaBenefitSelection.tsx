import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { trpc } from '@/lib/trpc';
import { benefitItems, type BenefitItem } from '@/lib/shipmentBenefit';
import { isCurrentWebSession } from '@/lib/v402W0/session';
import { cashMoney1211 } from '@/components/cashWallet1211';
import { actionButtonClass, type ActionScope, type SeaFundingInput, type SeaFundingPreview } from './contracts';
export function SeaBenefitSelection({ id, scope, preview, disabled, onPreview, inventory }: { id: number; scope: ActionScope; preview: SeaFundingPreview; disabled: boolean; onPreview: (funding: SeaFundingInput) => Promise<void>; inventory?: (input: { id: number }) => Promise<unknown> }) {
  const rpc = trpc.useUtils().client.shipments;
  const [items, setItems] = useState<BenefitItem[]>([]), [failed, setFailed] = useState(false), [busy, setBusy] = useState(false);
  const alive = useRef(true), flight = useRef(false);
  const current = () => alive.current && isCurrentWebSession(scope);
  async function read() {
    if (!current() || flight.current) return; flight.current = true; setBusy(true); setFailed(false);
    try { const values = benefitItems(await (inventory ? inventory({ id }) : rpc.benefitInventory.query({ id }))); if (current()) setItems(values); }
    catch { if (current()) { setFailed(true); setItems([]); } }
    finally { flight.current = false; if (current()) setBusy(false); }
  }
  useEffect(() => { alive.current = true; void read(); return () => { alive.current = false; }; }, [id, scope.accountId, scope.epoch]);
  const select = async (inventoryId?: string) => {
    if (!current() || disabled || flight.current) return;
    flight.current = true; setBusy(true);
    try { const { inventoryId: _, ...other } = preview.input; await onPreview({ ...other, ...(inventoryId ? { inventoryId } : {}) }); }
    finally { flight.current = false; if (current()) setBusy(false); }
  };
  if (!current()) return null;
  return <section aria-label="海快本人運費券"><h4>本人可用運費券</h4><p>每單選一張；選券僅更新原報價，不先扣券。確認付款才沿原交易抵用。</p>
    {failed ? <p role="alert">本人可用券暫時無法讀取，不代表沒有券。</p> : null}
    <Button className={actionButtonClass} variant="outline" disabled={disabled || busy} onClick={() => void select()}>不使用抵用券</Button>
    {items.map(item => <Button className={actionButtonClass} variant={preview.input.inventoryId === item.id ? 'default' : 'outline'} key={item.id} disabled={disabled || busy || item.status === 'USED'} onClick={() => void select(item.id)}>{item.title}{item.selectedForShipment ? '（本單已選）' : ''}{item.status === 'USED' ? '（已使用）' : ''}</Button>)}
    {preview.requestedItems.filter(item => !items.some(row => row.id === item.inventoryId)).map(item => <p key={item.inventoryId}>{item.title}（本單已選）</p>)}
    {!busy && !failed && !items.length ? <p>目前沒有可用的集運抵用券。</p> : null}
    <Button className={actionButtonClass} variant="outline" disabled={busy || disabled} onClick={() => void read()}>重新讀取本人可用券（唯讀）</Button>
    <p>本單券折抵：{cashMoney1211(preview.itemDiscountCents)}；小豬幣折抵：{cashMoney1211(preview.coinDiscountCents)}；本次錢包抵用：{cashMoney1211(preview.cashCents)}；應付運費：{cashMoney1211(preview.netCents)}</p>
    {preview.netCents === '0' ? <p>本單已全額抵用，請於原付款介面確認完成；不建立外部零元收款。</p> : null}
  </section>;
}
