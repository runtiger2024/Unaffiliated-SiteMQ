import { useState, useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { Button } from './ui/button';
import { RemoteAreaBadge } from './RemoteAreaBadge';
import { RemoteDeliveryNotice } from './RemoteDeliveryControls';
import { useRemoteDeliveryDetection } from '@/hooks/useRemoteDeliveryDetection';
import { usableAddressCallback } from '@/lib/remoteDeliveryUi';
import { getWebSession, isCurrentWebSession, subscribeWebSession } from '@/lib/v402W0/session';
export interface AddressInputProps {
  value?: string; defaultAddress?: string; scopeKey?: string | number; onAddressChange?: (fullAddress: string) => void;
  /** null always means unconfirmed; never a zero delivery fee. */
  onRemoteDetected?: (result: { isRemote: boolean; level: string; fee: number; label: string; resolutionStatus?: string; requiresConfirmation?: boolean } | null) => void;
  required?: boolean; name?: string; showRemoteBadge?: boolean; compact?: boolean; className?: string;
}
export function applyAddressPostalCode(address: string, postalCode: string): { address: string; error?: string } {
  const zip = postalCode.trim();
  if (!/^(?:\d{3}|\d{5}|\d{6})$/.test(zip)) return { address, error: '請輸入三、五或六位郵遞區號。' };
  const existing = /^\s*(\d{3,6})(?=\s|[^\d]|$)/.exec(address)?.[1];
  if (existing && existing !== zip) return { address, error: '地址已有不同郵遞區號，請先自行核對並修正。' };
  return { address: existing ? address : `${zip} ${address}` };
}
/** All stored text is the exact full address. Auxiliary parsing must never swallow ZIP, village or floor. */
export function AddressInput(props: AddressInputProps) {
  const session = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  return <AddressField key={`${session.epoch}:${props.scopeKey ?? ''}`} {...props} />;
}
function AddressField({ value, defaultAddress = '', onAddressChange, onRemoteDetected, required = false, name = 'address', showRemoteBadge = true, className = '' }: AddressInputProps) {
  const id = useId(); const [local, setLocal] = useState(defaultAddress); const [postal, setPostal] = useState(''); const [postalError, setPostalError] = useState(''); const [retry, setRetry] = useState(0);
  const address = value !== undefined ? value : local;
  const session = getWebSession(); const detection = useRemoteDeliveryDetection(address, JSON.stringify({ scope: session.epoch, retry }));
  const callbacks = useRef({ onAddressChange, onRemoteDetected }); callbacks.current = { onAddressChange, onRemoteDetected };
  const alive = useRef(true); const current = () => alive.current && isCurrentWebSession(session);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const previousDefault = useRef(defaultAddress);
  useEffect(() => { if (current() && value === undefined && previousDefault.current !== defaultAddress) { previousDefault.current = defaultAddress; detection.invalidate(); setLocal(defaultAddress); callbacks.current.onRemoteDetected?.(null); } }, [defaultAddress, value]);
  useEffect(() => { if (current()) callbacks.current.onRemoteDetected?.(usableAddressCallback(detection.result)); }, [address, detection.result]);
  const edit = (next: string) => { if (!current()) return; detection.invalidate(); callbacks.current.onRemoteDetected?.(null); setPostalError(''); if (value === undefined) setLocal(next); callbacks.current.onAddressChange?.(next); };
  return <div className={`space-y-3 text-sm leading-6 ${className}`}>
    <Label htmlFor={`${id}-address`} className="text-base">派送地址{required && '（必填）'}</Label>
    <Textarea id={`${id}-address`} name={name} value={address} onChange={event => edit(event.target.value)} placeholder="請輸入完整地址（含縣市、區域、門牌與樓層）" required={required} autoComplete="street-address" aria-describedby={showRemoteBadge ? `${id}-status` : undefined} className="text-base" />
    <div className="flex flex-wrap items-end gap-2"><label htmlFor={`${id}-postal`} className="space-y-1">郵遞區號輔助（選填）<input id={`${id}-postal`} aria-label="郵遞區號輔助" inputMode="numeric" maxLength={6} value={postal} onChange={event => { setPostal(event.target.value); setPostalError(''); }} className="block min-h-11 rounded-md border px-3 text-base" /></label><Button type="button" variant="outline" onClick={() => { const result = applyAddressPostalCode(address, postal); if (result.error) setPostalError(result.error); else edit(result.address); }}>套用郵遞區號</Button></div>
    {postalError && <p role="alert">{postalError}</p>}
    {showRemoteBadge && <div id={`${id}-status`} aria-live="polite" role="status" className="space-y-2">
      {!address.trim() ? <p>請填寫完整地址。</p> : detection.detecting ? <p>地址已變更，派送費需重新確認。</p> : detection.error ? <p>派送費尚未確認，請重新判別或聯絡客服。</p> : !usableAddressCallback(detection.result) ? <p>派送費尚未確認，請補充完整地址、重新判別或聯絡客服。</p> : null}
      {detection.result ? <RemoteAreaBadge {...detection.result} /> : <RemoteDeliveryNotice />}
      {!!address.trim() && <Button type="button" variant="outline" busy={detection.detecting} onClick={() => { detection.invalidate(); callbacks.current.onRemoteDetected?.(null); setRetry(previous => previous + 1); }}>重新判別地址</Button>}
    </div>}
  </div>;
}
export default AddressInput;
