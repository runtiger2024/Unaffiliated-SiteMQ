import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { trpc } from '@/lib/trpc';
import { isCurrentWebSession } from '@/lib/v402W0/session';
import { cashMoney1211 } from '@/components/cashWallet1211';
import { benefitItems, benefitQuote, benefitReceipt, benefitResult, type BenefitAPI, type BenefitItem, type BenefitQuote, type BenefitResult } from '@/lib/shipmentBenefit';
import { actionButtonClass, actionPanelClass, newActionKey, validActionKey, type ActionScope } from './contracts';
type Props = { shipmentId: number; scope: ActionScope; blocked?: boolean; onLock?: (locked: boolean) => void; onChanged?: () => void };
type Original = { key: string; quote: BenefitQuote };
export function ShipmentBenefitPanel(props: Props) {
  const rpc = trpc.useUtils().client.shipments;
  const api: BenefitAPI = { inventory: input => rpc.benefitInventory.query(input), quote: input => rpc.benefitQuote.mutate(input), confirm: input => rpc.benefitConfirm.mutate(input), receipt: input => rpc.benefitReceipt.query(input) };
  return <ShipmentBenefitContent key={`${props.scope.accountId}:${props.scope.epoch}:${props.shipmentId}`} {...props} api={api} />;
}
export function ShipmentBenefitContent(props: Props & { api: BenefitAPI }) {
  const { shipmentId: id, scope } = props;
  const latest = useRef(props); latest.current = props;
  const alive = useRef(true), flight = useRef(false), original = useRef<Original | null>(null);
  const storage = `runpiggy_shipment_benefit_v1_${scope.accountId}_${id}`;
  const [phase, setPhase] = useState('loading'), [items, setItems] = useState<BenefitItem[]>([]), [quote, setQuote] = useState<BenefitQuote | null>(null), [result, setResult] = useState<BenefitResult | null>(null), [error, setError] = useState('');
  const current = () => alive.current && isCurrentWebSession(scope);
  const persist = (value: Original) => { const raw = JSON.stringify(value); window.localStorage.setItem(storage, raw); if (window.localStorage.getItem(storage) !== raw) throw new Error('storage'); };
  async function read() {
    if (!current() || flight.current) return;
    flight.current = true; latest.current.onLock?.(true); setPhase('loading'); setError('');
    try {
      const raw = window.localStorage.getItem(storage);
      let row = original.current;
      if (raw) { if (raw.length > 6000) throw new Error('storage'); const value = JSON.parse(raw); if (!value || !validActionKey(value.key)) throw new Error('storage'); row = { key: value.key, quote: benefitQuote(value.quote, id) }; original.current = row; }
      else if (row) throw new Error('missing original');
      const receipt = benefitReceipt(await latest.current.api.receipt({ id, ...(row ? { key: row.key } : {}) }), id, row ?? undefined);
      if (!current()) return;
      if (receipt) { setResult(receipt); setQuote(null); setPhase('saved'); latest.current.onChanged?.(); }
      else if (row) { setPhase('unknown'); setError('原抵用券結果待確認，查不到不代表失敗；請只查原收據，不重送。'); }
      else { const values = benefitItems(await latest.current.api.inventory({ id })); if (!current()) return; setItems(values); setPhase('idle'); }
    } catch { if (current()) { setItems([]); setPhase('blocked'); setError('本人券或原操作紀錄無法確認，不代表沒有券；請唯讀重新查詢。'); } }
    finally { flight.current = false; }
  }
  useEffect(() => { alive.current = true; void read(); return () => { alive.current = false; }; }, [id, scope.accountId, scope.epoch]);
  const locked = ['loading', 'saving', 'unknown', 'blocked', 'preview'].includes(phase);
  useEffect(() => { if (current()) latest.current.onLock?.(locked); }, [locked]);
  async function preview(inventoryId: string) {
    if (!current() || flight.current || original.current || latest.current.blocked || phase !== 'idle') return;
    flight.current = true; latest.current.onLock?.(true); setPhase('loading'); setError('');
    try { const value = benefitQuote(await latest.current.api.quote({ id, inventoryId }), id); if (!current()) return; if (value.inventoryId !== inventoryId) throw new Error('item'); setQuote(value); setPhase('preview'); }
    catch { if (current()) { setPhase('idle'); setError('此券或本單適用費用尚未確認，尚未用券；請重新讀取。'); } }
    finally { flight.current = false; }
  }
  async function confirm() {
    if (!current() || flight.current || original.current || latest.current.blocked || !quote || phase !== 'preview') return;
    flight.current = true; latest.current.onLock?.(true); setPhase('saving'); setError('');
    try {
      if (window.localStorage.getItem(storage)) throw new Error('original');
      const row = { key: newActionKey(), quote }; original.current = row; persist(row);
      const saved = benefitResult(await latest.current.api.confirm({ id, inventoryId: quote.inventoryId, expectedRevision: quote.revision, confirmationToken: quote.confirmationToken, operationKey: row.key }), id, row);
      if (!current()) return;
      const receipt = benefitReceipt(await latest.current.api.receipt({ id, key: row.key }), id, row);
      if (!current()) return; if (!receipt || receipt.useId !== saved.useId) throw new Error('receipt');
      setResult(receipt); setQuote(null); setPhase('saved'); latest.current.onChanged?.();
    } catch { if (current()) { setQuote(null); setPhase('unknown'); setError('原抵用券結果待確認，請只查原收據；不可重送或改走其他付款。'); } }
    finally { flight.current = false; }
  }
  if (!current()) return <p><UiText id="copy.f691f9c133f722dc8616" fallback={"登入身分已變更，請重新開啟本單。"} /></p>;
  return <section className={actionPanelClass} aria-label="本人運費優惠券" aria-busy={phase === 'loading' || phase === 'saving'}><h3>運費優惠券</h3><p><UiText id="copy.8f87036d679c90378db4" fallback={"每單選一張，與原運費優惠擇優；先預覽適用金額，再確認使用。不另設新客券滿額或期限。"} /></p>
    {phase === 'idle' ? items.map(item => <Button className={actionButtonClass} variant={item.selectedForShipment ? "default" : "outline"} aria-pressed={item.selectedForShipment} key={item.id} disabled={props.blocked || item.status === 'USED'} onClick={() => void preview(item.id)}>預覽 {item.title}{item.selectedForShipment ? '（本單已選）' : ''}</Button>) : null}
    {phase === 'idle' && !items.length ? <p><UiText id="copy.45e1759ee4b990240b88" fallback={"目前沒有可用的集運抵用券。"} /></p> : null}
    {quote ? <><p>{quote.title}：新增折抵 {cashMoney1211(String(quote.incrementalDiscountCents))}；本單應付 {cashMoney1211(quote.netCents)}</p>{quote.netCents === '0' ? <p><UiText id="copy.91982373101d0e9f912d" fallback={"確認後沿原全額抵用流程完成，不建立外部零元收款。"} /></p> : null}<Button className={actionButtonClass} disabled={props.blocked} onClick={() => void confirm()}>確認使用此券</Button><Button className={actionButtonClass} variant="outline" onClick={() => { if (!flight.current && !original.current) { setQuote(null); setPhase('idle'); } }}>取消券預覽</Button></> : null}
    {result ? <p>原抵用券已確認使用：{result.title}；折抵 {cashMoney1211(String(result.incrementalDiscountCents))}，收據 {result.useId}<UiText id="copy.c24ae0cf024efe6f58f9" fallback={"。已包含於本單費用，不會再重扣。"} /></p> : null}
    {error ? <p role="alert">{error}</p> : null}
    <Button className={actionButtonClass} variant="outline" disabled={phase === 'loading' || phase === 'saving'} onClick={() => void read()}><UiText id="copy.7e00ab16132f2eae5236" fallback={"查詢原抵用券結果（唯讀）"} /></Button>
  </section>;
}
