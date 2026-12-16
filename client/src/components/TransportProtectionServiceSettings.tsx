import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/_core/hooks/useAuth';
import { trpc } from '@/lib/trpc';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { AdminActionBar, AdminRecordShell, AdminRuleHelp, AdminWorkSections } from '@/components/admin/AdminWorkspaces';
import { PROTECTION_BASIS_TEXT } from '@/lib/transportProtectionDisplay';
import { buildProtectionAdminSave, protectionSettingsDraft, type ProtectionSettingsDraft } from '../lib/transportProtectionSettingsDomain';
import { readProtectionMultipliers } from '../lib/transportProtectionTerms';
import type { TransportProtectionConfig } from '@shared/transportProtectionService';
import { toast } from 'sonner';

/** AdminServiceItems 使用此設定元件；不建立新路徑或會員頁面。 */
export function TransportProtectionServiceSettings({ workspaceOpen = true, onOpen, onBack = () => {} }: { workspaceOpen?: boolean; onOpen?: () => void; onBack?: () => void }) {
  const { user, sessionScope, isCurrentSession } = useAuth();
  const utils = trpc.useUtils();
  const identity = user?.role === 'admin' ? `${user.id}:${sessionScope.epoch}` : '';
  const liveIdentity = useRef(identity); liveIdentity.current = identity;
  const mounted = useRef(true), actionLock = useRef(false), readTurn = useRef(0);
  const writePermit = useRef<string | null>(null);
  const query = trpc.transportProtectionService.adminGet.useQuery(undefined, { retry: false, staleTime: 0, enabled: !!identity });
  const save = trpc.transportProtectionService.adminSave.useMutation({ retry: false });
  const toggle = trpc.transportProtectionService.adminSetActive.useMutation({ retry: false });
  const [draft, setDraft] = useState<ProtectionSettingsDraft>(() => protectionSettingsDraft(null));
  const [expectedConfig, setExpectedConfig] = useState<TransportProtectionConfig | null>(null);
  const [hydrated, setHydrated] = useState(false), [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false);
  const [loadedRevision, setLoadedRevision] = useState(''), [notice, setNotice] = useState(''), [unknown, setUnknown] = useState(false);
  const [work, setWork] = useState('fee');
  const pullStart = useRef<number | null>(null), pullDistance = useRef(0);
  const [pulling, setPulling] = useState(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; readTurn.current++; }; }, []);
  useEffect(() => { readTurn.current++; setHydrated(false); setDirty(false); setExpectedConfig(null); setLoadedRevision(''); setNotice(''); setUnknown(false); }, [identity]);
  useEffect(() => {
    if (!identity || !query.data || query.isError || query.data.invalid || dirty || unknown || actionLock.current) return;
    const { config, serviceItem } = query.data;
    setDraft(protectionSettingsDraft(config, serviceItem?.name ?? '運輸保障'));
    setExpectedConfig(config); setLoadedRevision(JSON.stringify(query.data)); setHydrated(true);
  }, [identity, query.data, query.dataUpdatedAt, query.isError, dirty, unknown]);
  const invalidate = () => {
    void utils.transportProtectionService.adminGet.invalidate(); void utils.admin.serviceItems.list.invalidate();
    void utils.shipments.listServiceItems.invalidate(); void utils.public.clientFeatures.invalidate();
  };
  const stale = !!query.data && loadedRevision !== JSON.stringify(query.data);
  const blocked = !identity || !hydrated || busy || actionLock.current || unknown || query.isLoading || query.isFetching || query.isError || !query.data || query.data.invalid || stale || save.isPending || toggle.isPending;
  writePermit.current = blocked ? null : loadedRevision;
  let payload: ReturnType<typeof buildProtectionAdminSave> | null = null, validation = '';
  try { payload = buildProtectionAdminSave(draft, expectedConfig); } catch (error) { validation = error instanceof Error ? error.message : '設定待確認'; }
  const patch = (next: Partial<ProtectionSettingsDraft>) => { if (blocked) return; setDirty(true); setDraft(old => ({ ...old, ...next })); };
  const item = query.data?.serviceItem;
  async function execute(kind: 'save' | 'toggle') {
    if (blocked || actionLock.current || !identity || !isCurrentSession(sessionScope) || liveIdentity.current !== identity || writePermit.current !== loadedRevision || kind === 'save' && !payload || kind === 'toggle' && (dirty || !item || !query.data?.config)) return;
    writePermit.current = null; actionLock.current = true; setBusy(true); setNotice(''); const actor = identity;
    const current = () => mounted.current && actor === liveIdentity.current && isCurrentSession(sessionScope);
    try {
      if (kind === 'save') {
        const result = await save.mutateAsync(payload!);
        if (!current()) return;
        if (!result?.config || result.config.rateBps !== payload!.rateBps || result.config.termsVersion !== payload!.termsVersion || result.config.termsText !== payload!.termsText) throw new Error('保障設定保存回應待核對');
        const message = result.createdInactive ? '保障設定已建立，服務保持停用；尚未開放給會員。' : '保障設定已儲存，舊訂單不變。';
        toast.success(message); setNotice(message);
      } else {
        const desired = !item!.isActive;
        const result = await toggle.mutateAsync({ expectedConfig: query.data!.config!, expectedIsActive: item!.isActive, isActive: desired });
        if (!current()) return;
        if (result?.isActive !== desired) throw new Error('保障啟停結果待核對');
        const message = desired ? '保障服務已啟用；會員功能開關未變更。' : '保障服務已停用；會員功能開關未變更。';
        toast.success(message); setNotice(message);
      }
      setDirty(false); setHydrated(false); invalidate();
    } catch (error) {
      if (!current()) return;
      setUnknown(true); setHydrated(false);
      setNotice(`${error instanceof Error ? error.message : '保障設定結果待確認'}。原操作結果待確認，不自動重送；請先唯讀重新讀取。`);
    } finally { actionLock.current = false; if (mounted.current) setBusy(false); }
  }
  async function reload() {
    if (!identity || !isCurrentSession(sessionScope) || actionLock.current || busy || save.isPending || toggle.isPending) return;
    const actor = identity, turn = ++readTurn.current; setHydrated(false);
    try {
      const result = await query.refetch();
      if (!mounted.current || !isCurrentSession(sessionScope) || liveIdentity.current !== actor || readTurn.current !== turn) return;
      if (result.isError || !result.data || result.data.invalid) throw new Error('保障設定無法確認，請聯繫客服');
      const { config, serviceItem } = result.data;
      if (dirty) {
        const unchanged = loadedRevision === JSON.stringify(result.data);
        setUnknown(false); setHydrated(unchanged);
        setNotice(unchanged ? '已唯讀更新保障設定，保留尚未送出的輸入；未重送任何操作。' : '設定版本已變更，保留尚未送出的輸入並停止儲存，請另行核對差異。');
      } else {
        setDraft(protectionSettingsDraft(config, serviceItem?.name ?? '運輸保障')); setExpectedConfig(config);
        setLoadedRevision(JSON.stringify(result.data)); setUnknown(false); setNotice('已唯讀更新保障設定，未重送任何操作。'); setHydrated(true);
      }
    } catch (error) { if (mounted.current && liveIdentity.current === actor && readTurn.current === turn) setNotice(error instanceof Error ? error.message : '保障設定讀取失敗'); }
  }
  function startPull(y: number) {
    pullStart.current = window.scrollY <= 0 && !query.isFetching ? y : null;
    pullDistance.current = 0;
  }
  function movePull(y: number) {
    pullDistance.current = pullStart.current === null ? 0 : Math.max(0, y - pullStart.current);
    setPulling(pullDistance.current >= 72);
  }
  function finishPull() {
    const shouldRead = pullStart.current !== null && pullDistance.current >= 72;
    pullStart.current = null; pullDistance.current = 0; setPulling(false);
    if (shouldRead) void reload();
  }
  if (!identity) return null;
  const readReady = !!query.data && !query.isLoading && !query.isError && !query.data.invalid;
  const savedConfig = readReady ? query.data!.config : null;
  const savedItem = readReady ? item : undefined;
  const savedRate = savedConfig ? `${savedConfig.rateBps / 100}%` : '尚未設定';
  const operationPending = busy || save.isPending || toggle.isPending;
  const steps = ['fee', 'claim', 'terms', 'confirm'];
  const stepIndex = steps.indexOf(work);
  const blockReason = unknown ? '原操作結果待確認，僅可唯讀重新讀取；不重送儲存或啟停。' : operationPending ? '操作處理中，請等候原結果。' : query.isLoading || query.isFetching ? '正在唯讀讀取，暫時不能儲存。' : query.isError || !query.data || query.data.invalid ? '保障設定未能確認，禁止儲存。請唯讀重新讀取。' : stale && dirty ? '設定版本已變更，草稿仍保留；請先唯讀核對差異。' : !hydrated || stale ? '正在核對設定版本，暫時不能儲存。' : dirty && validation ? validation : '';

  return <>
    <Card hidden={workspaceOpen} inert={workspaceOpen ? true : undefined} style={workspaceOpen ? { display: 'none' } : undefined} className="border-[#184B83]/20" aria-label="運輸保障附加服務">
      <CardHeader><CardTitle>運輸保障</CardTitle></CardHeader>
      <CardContent className="flex min-w-0 flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="break-words font-medium">{savedItem?.name ?? '運輸保障'}</p>
          <p className="text-sm">收費方式：按純基本運費比例（{readReady ? savedRate : '待確認'}）</p>
          <Badge className="max-w-full whitespace-normal break-words overflow-visible" variant={savedItem?.isActive ? 'default' : 'secondary'}>{!readReady ? '開放狀態待確認' : savedItem ? savedItem.isActive ? '服務已啟用' : '服務未啟用' : '尚未建立（首次儲存保持停用）'}</Badge>
          <p className="text-sm text-muted-foreground">條款版本：{!readReady ? '待確認' : savedConfig?.termsVersion ?? '尚未設定'}・會員功能開關另依原設定判定</p>
        </div>
        <Button type="button" variant="outline" className="min-h-11 whitespace-normal" onClick={onOpen}>編輯保障設定</Button>
      </CardContent>
    </Card>
    <div hidden={!workspaceOpen} inert={!workspaceOpen ? true : undefined}>
      <AdminRecordShell title="運輸保障設定" onBack={onBack} dirty={workspaceOpen && dirty} blocked={workspaceOpen && (operationPending || unknown)} backLabel="返回附加服務清單"
        summary={<><p>收費方式：純基本運費比例・目前費率：{readReady ? savedRate : '待確認'}・條款版本：{readReady ? savedConfig?.termsVersion ?? '尚未設定' : '待確認'}</p><p>{!readReady ? '服務狀態待確認' : savedItem ? `綁定服務：${savedItem.name}（#${savedItem.id}）・${savedItem.isActive ? '已啟用' : '未啟用'}` : '首次儲存會建立停用中的服務'}；會員功能開關獨立判定，舊單沿原快照。</p></>}>
        <Card id="transport-protection-settings" className="border-[#184B83]/20 text-base" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
          onTouchStart={e => startPull(e.touches[0]?.clientY ?? 0)} onTouchMove={e => movePull(e.touches[0]?.clientY ?? 0)} onTouchEnd={finishPull} onTouchCancel={() => { pullStart.current = null; setPulling(false); }}
          onPointerDown={e => { if (e.pointerType === 'mouse' && e.target instanceof Element && !e.target.closest('input, textarea, button')) startPull(e.clientY); }}
          onPointerMove={e => { if (e.pointerType === 'mouse' && pullStart.current !== null) movePull(e.clientY); }}
          onPointerUp={e => { if (e.pointerType === 'mouse') finishPull(); }} onPointerCancel={() => { pullStart.current = null; setPulling(false); }}>
          <CardHeader style={{ touchAction: 'pan-x' }}><CardTitle>本次保障設定</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm">{PROTECTION_BASIS_TEXT}<UiText id="copy.4f41f36476362b6a0a31" fallback={"可調啟停、費率、分類賠付倍數及條款；舊訂單沿原快照，不重新計價。"} /></p>
            <AdminRuleHelp title="如何計費與確認操作結果"><span aria-label="運輸保障設定說明"><UiText id="copy.b2030df0644ea83f24c3" fallback={"？ 如何計費與確認操作結果"} /></span><p>保障預設為純基本運費 5%，不含低消補差、偏遠、派送或其他附加費。分類賠付預設為普貨 3 倍、特殊貨 2 倍、高價貨 1 倍。更改比例、倍率或文字必須更換條款版本。操作回應不明時鎖定，不自動重送；下拉只讀取資料並保留草稿。</p></AdminRuleHelp>
            {query.isLoading ? <p>正在讀取保障設定…</p> : null}
            {notice ? <p role="status" aria-live="polite">{notice}</p> : null}
            {blockReason ? <p role="alert" className="text-sm text-destructive">{blockReason}</p> : null}
            <Button type="button" variant="outline" className="min-h-11 whitespace-normal" disabled={busy || save.isPending || toggle.isPending || query.isFetching} onClick={() => void reload()}><UiText id="copy.dc1e012b566a6a2d0567" fallback={"重新讀取保障設定（唯讀）"} /></Button>
            {dirty && stale && !unknown && !query.isFetching && !query.isError && !query.data?.invalid ? <Button type="button" variant="outline" className="min-h-11 whitespace-normal" disabled={busy} onClick={() => { if (busy || actionLock.current || !query.data || query.data.invalid || !isCurrentSession(sessionScope)) return; setDraft(protectionSettingsDraft(query.data.config, query.data.serviceItem?.name ?? '運輸保障')); setExpectedConfig(query.data.config); setLoadedRevision(JSON.stringify(query.data)); setDirty(false); setHydrated(true); setNotice('已採用唯讀資料，清除本頁草稿；未重送操作。'); }}><UiText id="copy.856f08b56c50d156628d" fallback={"採用已讀取設定（清除草稿）"} /></Button> : null}
            <p role="status" aria-live="polite" className="text-sm text-[#184B83]">{query.isFetching ? '正在唯讀更新保障設定…' : pulling ? '放開以唯讀更新保障設定' : '頁面頂端從保障標題向下拉可更新（唯讀），不重送儲存或啟停；保留未送出的輸入。'}</p>
            <AdminWorkSections active={work} onSelect={setWork} disabled={operationPending} label="保障設定工作" sections={[
              { id: 'fee', label: '收費', content: <>
                <div><Label htmlFor="protection-name">服務名稱</Label><Input id="protection-name" maxLength={128} value={draft.name} disabled={blocked} onChange={e => patch({ name: e.target.value })} /></div>
                <div><Label htmlFor="protection-rate">純基本運費比例（%）</Label><Input id="protection-rate" type="text" inputMode="decimal" value={draft.ratePercent} disabled={blocked} onChange={e => patch({ ratePercent: e.target.value })} /></div>
                <p className="text-sm">只以純基本運費計算，不含低消補差、偏遠、派送或其他附加費。</p>
              </> },
              { id: 'claim', label: '理賠', content: <>
                <fieldset className="grid gap-3 sm:grid-cols-3"><legend>分類賠付倍數</legend>{([{ key: 'general', label: '普貨' }, { key: 'special', label: '特殊貨' }, { key: 'highValue', label: '高價貨' }] as const).map(({ key, label }) => <div key={key}><Label htmlFor={`protection-${key}`}>{label}（倍）</Label><Input id={`protection-${key}`} type="text" inputMode="decimal" value={draft[key]} disabled={blocked} onChange={e => patch({ [key]: e.target.value })} /></div>)}</fieldset>
                {!readProtectionMultipliers(draft.termsText) ? <p role="alert"><UiText id="copy.c5e205b81320b80b8f49" fallback={"原條款沒有可辨識的分類倍數，保留原文；請人工確認條款後再保存。"} /></p> : null}
              </> },
              { id: 'terms', label: '條款', content: <>
                <div><Label htmlFor="protection-version">條款版本 *</Label><Input id="protection-version" maxLength={64} value={draft.termsVersion} disabled={blocked} onChange={e => patch({ termsVersion: e.target.value })} /><p className="text-xs text-muted-foreground"><UiText id="copy.c6e17dca5788bb1e24a2" fallback={"費率、倍數或條款變更時，必須更新版本。"} /></p></div>
                <div><Label htmlFor="protection-terms">保障／賠付條款 *</Label><Textarea id="protection-terms" maxLength={4000} rows={8} value={draft.termsText} disabled={blocked} onChange={e => { const termsText = e.target.value, values = readProtectionMultipliers(termsText); patch({ termsText, ...(values ? { general: String(values.general), special: String(values.special), highValue: String(values.highValue) } : {}) }); }} /></div>
              </> },
              { id: 'confirm', label: '確認', content: <>
                <h3 className="font-semibold">確認本次儲存範圍</h3>
                <dl className="grid gap-2 text-sm sm:grid-cols-2">
                  <div><dt className="text-muted-foreground">服務名稱</dt><dd className="break-words">{expectedConfig ? item?.name : '尚未建立'} → {draft.name}</dd></div>
                  <div><dt className="text-muted-foreground">純基本運費比例</dt><dd>{expectedConfig ? `${expectedConfig.rateBps / 100}%` : '尚未設定'} → {draft.ratePercent}%</dd></div>
                  <div><dt className="text-muted-foreground">分類賠付倍數（本次）</dt><dd>普貨 {draft.general} 倍／特殊貨 {draft.special} 倍／高價貨 {draft.highValue} 倍</dd></div>
                  <div><dt className="text-muted-foreground">條款版本</dt><dd className="break-words">{expectedConfig?.termsVersion ?? '尚未設定'} → {draft.termsVersion}</dd></div>
                </dl>
                {payload ? <AdminRuleHelp title="本次保存條款全文"><p className="break-words">{payload.termsText}</p></AdminRuleHelp> : <p role="alert">{validation}</p>}
                <p className="text-sm">本次只儲存保障名稱、費率、分類倍數與條款版本，不重算舊訂單，也不變更會員功能開關。</p>
                {!item ? <p className="text-sm"><UiText id="copy.3615e4d9d509d0d5b5ea" fallback={"首次儲存會建立停用中的服務；不會自動啟用。"} /></p> : null}
              </> },
            ]} />
          </CardContent>
        </Card>
        <AdminActionBar status={<>{notice ? <p>{notice}</p> : null}{blockReason ? <p role="alert" className="text-destructive">{blockReason}</p> : <p>{dirty ? '尚有未儲存內容；切換工作會保留輸入。' : '設定已讀取；選擇工作不會送出操作。'}</p>}</>}>
          {stepIndex > 0 ? <Button type="button" variant="outline" className="min-h-11" disabled={operationPending} onClick={() => setWork(steps[stepIndex - 1])}>上一步</Button> : null}
          {work !== 'confirm' ? <Button type="button" className="min-h-11" disabled={operationPending} onClick={() => setWork(steps[stepIndex + 1])}>下一步：{['收費', '理賠', '條款', '確認'][stepIndex + 1]}</Button> : <Button type="button" className="min-h-11" disabled={blocked || !payload} onClick={() => void execute('save')}>{busy && save.isPending ? '儲存中…' : '儲存保障設定'}</Button>}
          {item ? <div className="min-w-0 space-y-1 rounded border p-2">
            <div className="flex flex-wrap items-center gap-2"><Switch id="protection-active" aria-label={item.isActive ? '停用保障服務' : '啟用保障服務'} checked={item.isActive} disabled={blocked || dirty || !query.data?.config} onCheckedChange={() => void execute('toggle')} /><Label htmlFor="protection-active">保障服務：{item.isActive ? '已啟用' : '未啟用'}（獨立儲存）</Label></div>
            <p className="text-xs"><UiText id="copy.ca3c2a8ce161c9e6e0c1" fallback={"只改本附加服務啟停，不自動變更會員功能開關。比例定價不能用一般固定價格表單修改。"} /></p>
            {dirty ? <p className="text-xs">請先儲存或核對草稿，才能變更保障啟停。</p> : null}
          </div> : null}
        </AdminActionBar>
      </AdminRecordShell>
    </div>
  </>;
}
