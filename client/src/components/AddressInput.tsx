import { UiText } from "@/components/UiText";
import { useState, useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { Button } from './ui/button';
import { RemoteAreaBadge } from './RemoteAreaBadge';
import { RemoteDeliveryNotice } from './RemoteDeliveryControls';
import { useRemoteDeliveryDetection } from '@/hooks/useRemoteDeliveryDetection';
import { usableAddressCallback } from '@/lib/remoteDeliveryUi';
import { hasTaiwanDeliveryDetail, normalizeTaiwanPostalCode, taiwanAddressPostalPrefix } from '@shared/taiwanAddress';
import { trpc } from '@/lib/trpc';
import { getWebSession, isCurrentWebSession, subscribeWebSession } from '@/lib/v402W0/session';
export type AddressDeliveryResolution = { isRemote: boolean; level: string; fee: number; label: string; resolutionStatus?: string; requiresConfirmation?: boolean; configRevision?: string; remoteSelection?: {source: "auto" | "manual"; address: string; optionId?: string; expectedRevision: string} };
export interface AddressInputProps {
  value?: string; defaultAddress?: string; scopeKey?: string | number; onAddressChange?: (fullAddress: string) => void;
  /** null always means unconfirmed; never a zero delivery fee. */
  onRemoteDetected?: (result: AddressDeliveryResolution | null) => void;
  shipmentDelivery?: boolean;
  required?: boolean; name?: string; showRemoteBadge?: boolean; compact?: boolean; className?: string;
}
export function applyAddressPostalCode(address: string, postalCode: string): { address: string; error?: string } {
  const zip = normalizeTaiwanPostalCode(postalCode);
  if (!zip) return { address, error: '請輸入三、五或六位郵遞區號。' };
  const existing = taiwanAddressPostalPrefix(address);
  if (existing && existing !== zip) return { address, error: '地址已有不同郵遞區號，請先自行核對並修正。' };
  return { address: existing ? address : `${zip} ${address}` };
}
/** All stored text is the exact full address. Auxiliary parsing must never swallow ZIP, village or floor. */
export function AddressInput(props: AddressInputProps) {
  const session = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  return <AddressField key={`${session.epoch}:${props.scopeKey ?? ''}`} {...props} />;
}
function AddressField({ value, defaultAddress = '', onAddressChange, onRemoteDetected, required = false, name = 'address', showRemoteBadge = true, shipmentDelivery = false, className = '' }: AddressInputProps) {
  const id = useId(); const [local, setLocal] = useState(defaultAddress); const [postal, setPostal] = useState(''); const [postalError, setPostalError] = useState(''); const [retry, setRetry] = useState(0);
  const address = value !== undefined ? value : local;
  const addressGeneration = useRef({address, version: 0});
  if (addressGeneration.current.address !== address) { addressGeneration.current.address = address; addressGeneration.current.version++; }
  const [manual, setManual] = useState<{address: string; version: number; result: AddressDeliveryResolution} | null>(null);
  const manualOptions = trpc.shipments.deliveryOptions.useQuery(undefined, {enabled: shipmentDelivery});
  const boundManual = manual?.address === address && manual.version === addressGeneration.current.version ? manual : null;
  const staleManual = !!boundManual && boundManual.result.configRevision !== manualOptions.data?.configRevision;
  const complete = !shipmentDelivery || hasTaiwanDeliveryDetail(address);
  const session = getWebSession(); const detection = useRemoteDeliveryDetection(address, JSON.stringify({ scope: session.epoch, retry }));
  const callbacks = useRef({ onAddressChange, onRemoteDetected }); callbacks.current = { onAddressChange, onRemoteDetected };
  const alive = useRef(true); const current = () => alive.current && isCurrentWebSession(session);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const previousDefault = useRef(defaultAddress);
  useEffect(() => { if (current() && value === undefined && previousDefault.current !== defaultAddress) { previousDefault.current = defaultAddress; detection.invalidate(); setLocal(defaultAddress); callbacks.current.onRemoteDetected?.(null); } }, [defaultAddress, value]);
  useEffect(() => {
    if (!current()) return;
    const result = staleManual ? null : boundManual ? boundManual.result : usableAddressCallback(detection.result);
    const revision = result?.configRevision;
    callbacks.current.onRemoteDetected?.(!complete || !result || shipmentDelivery && (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) ? null : {...result, ...(shipmentDelivery ? {remoteSelection: boundManual ? boundManual.result.remoteSelection : {source: 'auto' as const, address: address.trim(), expectedRevision: revision!}} : {})});
  }, [address, detection.result, manual, complete, shipmentDelivery, manualOptions.data?.configRevision, staleManual]);
  const edit = (next: string) => { if (!current()) return; detection.invalidate(); setManual(null); callbacks.current.onRemoteDetected?.(null); setPostalError(''); if (value === undefined) setLocal(next); callbacks.current.onAddressChange?.(next); };
  return <div className={`space-y-3 text-sm leading-6 ${className}`}>
    <Label htmlFor={`${id}-address`} className="text-base">派送地址{required && '（必填）'}</Label>
    <Textarea id={`${id}-address`} name={name} value={address} onChange={event => edit(event.target.value)} placeholder="請輸入完整地址（含縣市、區域、門牌與樓層）" required={required} autoComplete="street-address" aria-describedby={showRemoteBadge ? `${id}-status` : undefined} className="text-base" />
    <div className="flex flex-wrap items-end gap-2"><label htmlFor={`${id}-postal`} className="space-y-1">郵遞區號輔助（選填）<input id={`${id}-postal`} aria-label="郵遞區號輔助" inputMode="numeric" maxLength={10} value={postal} onChange={event => { setPostal(event.target.value); setPostalError(''); }} className="block min-h-11 rounded-md border px-3 text-base" /></label><Button type="button" variant="outline" onClick={() => { const result = applyAddressPostalCode(address, postal); if (result.error) setPostalError(result.error); else edit(result.address); }}>套用郵遞區號</Button></div>
    {postalError && <p role="alert">{postalError}</p>}
    {showRemoteBadge && <div id={`${id}-status`} aria-live="polite" role="status" className="space-y-2">
      {!complete && address.trim() ? <p><UiText id="copy.f1b765f467eb93aa2a69" fallback={"請補齊縣市、行政區與門牌；村里巷弄地址也可使用。"} /></p> : null}
      {!address.trim() ? <p>請填寫完整地址。</p> : detection.detecting ? <p><UiText id="copy.b444556cd76b213316fb" fallback={"地址已變更，派送費需重新確認。"} /></p> : detection.error ? <p><UiText id="copy.9109c11d68df4b96d2cf" fallback={"派送費尚未確認，請重新判別或聯絡客服。"} /></p> : !usableAddressCallback(detection.result) ? <p><UiText id="copy.10a4a73d45cc455db749" fallback={"派送費尚未確認，請補充完整地址、重新判別或聯絡客服。"} /></p> : null}
      {staleManual ? <p><UiText id="copy.9a2c7b80a70d53f88618" fallback={"派送費率已更新，請重新判別地址或重新選擇派送地區。"} /></p> : boundManual ? <p>已手動確認：{boundManual.result.label}，參考派送費率 NT${boundManual.result.fee}<UiText id="copy.6cc5a8ad356a17f4e8d9" fallback={"/CBM；正式費用依本單預覽。"} /></p> : detection.result ? <RemoteAreaBadge {...detection.result} /> : <RemoteDeliveryNotice />}
      {!!address.trim() && <Button type="button" variant="outline" busy={detection.detecting} onClick={() => { if (!current()) return; detection.invalidate(); setManual(null); callbacks.current.onRemoteDetected?.(null); setRetry(previous => previous + 1); if (shipmentDelivery) void manualOptions.refetch?.().catch(() => undefined); }}>重新判別地址</Button>}
      {shipmentDelivery && manualOptions.data && <label className="block space-y-1"><UiText id="copy.0ea66ddfe25b82d49cab" fallback={"手動選擇派送地區（自行核對後確認）"} /><select aria-label="手動選擇派送地區" className="block min-h-11 border rounded px-3 text-base w-full" value={boundManual && !staleManual ? boundManual.result.remoteSelection?.optionId ?? '' : ''} disabled={!complete || manualOptions.isFetching || manualOptions.isError} onChange={event => {
        if (!current() || !complete) return;
        const data = manualOptions.data, option = data?.manualOptions.find(item => item.id === event.target.value);
        if (!data || !/^[a-f0-9]{64}$/.test(data.configRevision) || !option || option.requiresConfirmation || option.fee === null || !Number.isFinite(option.fee) || option.fee < 0) return;
        detection.invalidate(); callbacks.current.onRemoteDetected?.(null);
        setManual({address, version: addressGeneration.current.version, result: {isRemote: option.fee > 0, level: option.level, fee: option.fee, label: option.areaName, resolutionStatus: 'matched', requiresConfirmation: false, configRevision: data.configRevision, remoteSelection: {source: 'manual', optionId: option.id, address: address.trim(), expectedRevision: data.configRevision}}});
      }}><option value="">請選擇已確認的派送地區</option>{manualOptions.data.manualOptions.map(option => <option key={option.id} value={option.id} disabled={option.requiresConfirmation || option.fee === null}>{option.areaName}{option.requiresConfirmation ? '（需客服確認）' : `（NT$${option.fee}/CBM）`}</option>)}</select></label>}
    </div>}
  </div>;
}
export default AddressInput;
