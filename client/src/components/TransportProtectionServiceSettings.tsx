import { useEffect, useState } from 'react';
import { useAuth } from '@/_core/hooks/useAuth';
import { trpc } from '@/lib/trpc';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PROTECTION_BASIS_TEXT } from '@/lib/transportProtectionDisplay';
import { formatTransportProtectionPercentInput, parseTransportProtectionPercentInput } from '@/lib/transportProtectionPercentInput';
import type { TransportProtectionConfig } from '@shared/transportProtectionService';
import { toast } from 'sonner';

export function TransportProtectionServiceSettings() {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const query = trpc.transportProtectionService.adminGet.useQuery(undefined, { retry: false, staleTime: 0, enabled: user?.role === 'admin' });
  const [draft, setDraft] = useState({ name: '運輸保障', ratePercent: '5', termsVersion: '1', termsText: '' });
  const [expectedConfig, setExpectedConfig] = useState<TransportProtectionConfig | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [loadedRevision, setLoadedRevision] = useState('');
  useEffect(() => {
    if (!query.data || query.isError || query.data.invalid || dirty) return;
    const { config, serviceItem } = query.data;
    setDraft({ name: serviceItem?.name ?? '運輸保障', ratePercent: formatTransportProtectionPercentInput(config?.rateBps ?? 500), termsVersion: config?.termsVersion ?? '1', termsText: config?.termsText ?? '' });
    setExpectedConfig(config); setLoadedRevision(JSON.stringify(query.data)); setHydrated(true);
  }, [query.data, query.dataUpdatedAt, query.isError, dirty]);
  const invalidate = () => {
    void utils.transportProtectionService.adminGet.invalidate();
    void utils.admin.serviceItems.list.invalidate();
    void utils.shipments.listServiceItems.invalidate();
    void utils.public.clientFeatures.invalidate();
  };
  const save = trpc.transportProtectionService.adminSave.useMutation({
    onSuccess: result => { setDirty(false); setHydrated(false); invalidate(); toast.success(result.createdInactive ? '保障設定已建立，服務保持停用；尚未開放給會員。' : '保障設定已儲存，舊訂單不變。'); },
    onError: error => { setHydrated(false); toast.error(error.message); },
  });
  const toggle = trpc.transportProtectionService.adminSetActive.useMutation({
    retry: false,
    onSuccess: result => { setHydrated(false); invalidate(); toast.success(result.isActive ? '保障服務已啟用；會員功能開關未變更。' : '保障服務已停用；會員功能開關未變更。'); },
    onError: error => { setHydrated(false); toast.error(`${error.message} 請重新讀取保障設定後再操作。`); },
  });
  const stale = !!query.data && loadedRevision !== JSON.stringify(query.data);
  const blocked = !hydrated || query.isLoading || query.isFetching || query.isError || !query.data || query.data.invalid || stale || save.isPending || toggle.isPending;
  const rateBps = parseTransportProtectionPercentInput(draft.ratePercent);
  const valid = !!draft.name.trim() && draft.name.trim().length <= 128 && rateBps !== null && !!draft.termsVersion.trim() && draft.termsVersion.trim().length <= 64 && !!draft.termsText.trim() && draft.termsText.trim().length <= 4000;
  const patch = (next: Partial<typeof draft>) => { setDirty(true); setDraft(old => ({ ...old, ...next })); };
  const item = query.data?.serviceItem;
  return <Card id="transport-protection-settings"><CardHeader><CardTitle>運輸保障設定</CardTitle></CardHeader><CardContent className="space-y-4">
    <p className="text-sm">{PROTECTION_BASIS_TEXT} 名稱、比例與賠付標準可在此調整；舊訂單不變。</p>
    {query.isLoading ? <p>正在讀取保障設定…</p> : null}
    {query.isError || query.data?.invalid || stale || (!hydrated && query.data && !query.isFetching) ? <p role="alert">保障設定讀取失敗、無效或已更新，禁止儲存。請重新讀取後再編輯。</p> : null}
    <Button variant="outline" disabled={save.isPending || toggle.isPending} onClick={() => { setDirty(false); setHydrated(false); void query.refetch(); }}>重新讀取保障設定</Button>
    <div><Label htmlFor="protection-name">服務名稱</Label><Input id="protection-name" maxLength={128} value={draft.name} disabled={!hydrated || save.isPending || toggle.isPending} onChange={e => patch({ name: e.target.value })} /></div>
    <div><Label htmlFor="protection-rate">保障比例（%）</Label><Input id="protection-rate" type="number" min={0} max={100} step={0.01} value={draft.ratePercent} disabled={!hydrated || save.isPending || toggle.isPending} onChange={e => patch({ ratePercent: e.target.value })} /></div>
    <div><Label htmlFor="protection-version">條款版本 *</Label><Input id="protection-version" maxLength={64} value={draft.termsVersion} disabled={!hydrated || save.isPending || toggle.isPending} onChange={e => patch({ termsVersion: e.target.value })} /><p className="text-xs text-muted-foreground">比例或賠付文字變更時，請一併更新條款版本。</p></div>
    <div><Label htmlFor="protection-terms">保障／賠付標準（必填）</Label><Textarea id="protection-terms" maxLength={4000} rows={5} value={draft.termsText} disabled={!hydrated || save.isPending || toggle.isPending} onChange={e => patch({ termsText: e.target.value })} /></div>
    <Button disabled={blocked || !valid} onClick={() => { if (blocked || !valid || rateBps === null) return; save.mutate({ expectedConfig, name: draft.name.trim(), rateBps, termsVersion: draft.termsVersion.trim(), termsText: draft.termsText.trim() }); }}>{save.isPending ? '儲存中…' : '儲存保障設定'}</Button>
    {item ? <div className="border rounded p-3 space-y-2"><p>綁定服務：{item.name}（#{item.id}）・{item.isActive ? '啟用' : '停用'}</p><p className="text-xs">此啟停只改服務項目，不會自動開啟會員功能開關。比例定價不能用一般固定價格表單修改。</p><Button variant="outline" disabled={blocked || dirty || !query.data?.config} onClick={() => { if (blocked || dirty || !item || !query.data?.config) return; toggle.mutate({ expectedConfig: query.data.config, expectedIsActive: item.isActive, isActive: !item.isActive }); }}>{item.isActive ? '停用保障服務' : '啟用保障服務'}</Button></div> : <p className="text-xs">首次儲存會建立停用中的服務；不會自動啟用。</p>}
  </CardContent></Card>;
}
