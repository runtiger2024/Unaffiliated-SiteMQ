import { isCurrentWebSession } from "@/lib/v402W0/session";
import { useEffect, useRef, useState } from 'react';
import { trpc } from '@/lib/trpc';
import { Button } from '@/components/ui/button';
import { RecoverableSection } from '@/components/RecoverableSection';
import { OperationFeedback } from '@/components/OperationFeedback';
import { PackagePhotoGroups } from '@/components/PackagePhoto';
import { assignClaimInput, reviewClaimInput } from '@shared/claimQueue';
import { createWAAttempt, claimReceiptMatches, requestKey, safeOperationError, useWARead, useWASession } from './core';
export function ClaimActionPanel({ packageId, mode, onCompleted }: { packageId: number; mode: 'assign' | 'review'; onCompleted?: () => void }) {
  const utils = trpc.useUtils(); const scope = useWASession();
  const snapshot = useWARead(`claim:${packageId}`, () => utils.admin.packages.getById.fetch({ id: packageId }));
  const permissions = useWARead('claim:permissions', () => utils.adminRoles.myPermissions.fetch());
  const full = permissions.hasConfirmedData && (permissions.value?.includes('super_admin') || snapshot.value && scope.accountId !== null);
  // Backend remains the authority. auth role and grants, never role names, gate the high-risk UI.
  const auth = trpc.auth.me.useQuery(); const canWrite = !!full && (auth.data?.role === 'admin' || permissions.value?.includes('super_admin'));
  const [search, setSearch] = useState(''); const [userId, setUserId] = useState<number | null>(null);
  const members = useWARead(`claim-members:${search.trim()}`, () => utils.admin.packages.searchUsers.fetch({ keyword: search.trim() }), mode === 'assign' && canWrite && search.trim().length >= 2);
  const config = useWARead('claim:categories', () => utils.calculator.config.fetch(), mode === 'review');
  const [reason, setReason] = useState(''); const [category, setCategory] = useState(''); const [action, setAction] = useState<'approve' | 'reject'>('approve');
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null); const [error, setError] = useState(''); const [, render] = useState(0);
  type Attempt = ReturnType<typeof createWAAttempt<{requestId:string}>>;
  const attempt = useRef<Attempt | null>(null);
  useEffect(() => () => attempt.current?.invalidate(), [scope.epoch, packageId]);
  const alive = useRef(true); const subject = useRef(packageId); subject.current = packageId;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const currentOperation = () => alive.current && subject.current === packageId && isCurrentWebSession(scope);
  const row = snapshot.value; const selected = members.value?.find(u => u.id === userId);
  const categories = config.value?.rates?.categories ?? {};
  const usable = canWrite && snapshot.hasConfirmedData && !snapshot.failureKind && !!row && Number.isSafeInteger(row.claimInfoRevision) && (mode === 'review' ? row.status === 'PENDING_REVIEW' : row.userId === 0 && ['UNCLAIMED','RECEIVED','ARRIVED'].includes(row.status) && row.warehouseId !== null);
  const prepare = () => {
    if (!usable || !row) return;
    try {
      const payload = mode === 'assign' ? assignClaimInput.parse({packageId,userId,reason,warehouseId:row.warehouseId,requestId:requestKey(),expectedRevision:row.claimInfoRevision}) : reviewClaimInput.parse({packageId,action,billingCategory:action === 'approve' ? category : undefined,rejectReason:action === 'reject' ? reason : undefined,requestId:requestKey(),expectedRevision:row.claimInfoRevision});
      if (mode === 'assign' && !selected) throw new Error();
      if (mode === 'review' && action === 'approve' && (!config.hasConfirmedData || config.failureKind || !(category in categories))) throw new Error();
      attempt.current?.invalidate(); attempt.current = createWAAttempt(payload, scope, value => { const r = value as {success?:boolean;packageId?:number;revision?:number}; return r?.success === true && r.packageId === packageId && Number.isSafeInteger(r.revision); });
      setPreview(payload); setError('');
    } catch { setError('請填妥原因、會員或正式計費類別，並重新讀取案件。'); }
  };
  const submit = async () => {
    const a = attempt.current; if (!a || !preview) return;
    const promise = a.submit(payload => mode === 'assign' ? utils.client.admin.packages.assignUser.mutate(assignClaimInput.parse(payload)) : utils.client.admin.packages.reviewClaim.mutate(reviewClaimInput.parse(payload)));
    render(n => n + 1); const success = await promise;
    if (attempt.current !== a) return; render(n => n + 1);
    if (success) { await snapshot.reload(); if (currentOperation() && a === attempt.current) onCompleted?.(); }
  };
  const confirm = async () => {
    const a = attempt.current; if (!a || !currentOperation()) return;
    const p = a.confirm(async key => claimReceiptMatches(await utils.admin.packages.claimHistory.fetch({packageId}, { staleTime: 0, retry: false }), key, packageId));
    render(n => n + 1); const success = await p; if (!currentOperation() || a !== attempt.current) return; render(n => n + 1);
    if (success) { await snapshot.reload(); if (currentOperation() && a === attempt.current) onCompleted?.(); }
  };
  return <section aria-label={mode === 'assign' ? '認領指派作業' : '認領審核作業'} className="space-y-3">
    <RecoverableSection phase={snapshot.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={snapshot.hasConfirmedData} failureKind={snapshot.failureKind} pending={snapshot.pending} onRetryRead={snapshot.reload} resourceLabel="認領詳情">
      {row && <><p>物流編號：{row.trackingNumber} · 原倉：{row.warehouseId ?? '未提供'}</p><p>商品：{row.productName}</p><PackagePhotoGroups item={row}/></>}
    </RecoverableSection>
    {!canWrite && <p role="status">僅既有完整管理員可執行歸戶及認領審核；請確認目前權限。</p>}
    {!preview ? <fieldset disabled={!usable} className="space-y-3">
      {mode === 'assign' ? <><label>會員編號或姓名<input aria-label="認領會員搜尋" className="border p-2 w-full" value={search} onChange={e => {setSearch(e.target.value);setUserId(null);}}/></label>
        {members.failureKind && <p role="alert">會員搜尋暫時無法完成。<Button onClick={members.reload}>重試會員搜尋</Button></p>}
        {members.value?.map(u => <Button key={u.id} variant={userId === u.id ? 'default' : 'outline'} onClick={() => setUserId(u.id)}>會員編號：{u.memberNo || '未提供'} · 姓名：{u.name || '未提供'}</Button>)}</> : <>
        <label>審核動作<select aria-label="審核動作" value={action} onChange={e => setAction(e.target.value as 'approve'|'reject')}><option value="approve">核准入庫 ARRIVED</option><option value="reject">要求重新補充</option></select></label>
        <label>正式計費類別<select aria-label="正式計費類別" value={category} onChange={e=>setCategory(e.target.value)}><option value="">請選擇</option>{Object.entries(categories).map(([key,c])=><option key={key} value={key}>{(c as {name?:string}).name || key}</option>)}</select></label>
        {config.failureKind && <Button onClick={config.reload}>重新讀取正式費率</Button>}</>}
      <label>{mode === 'assign' ? '歸戶原因（必填）' : '會員可見補件原因（駁回必填，請勿填內部備註）'}<textarea aria-label="認領操作原因" className="border p-2 w-full" maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <Button onClick={prepare}>預覽認領操作</Button>
    </fieldset> : <div className="border rounded p-3 space-y-2"><h3>確認認領操作</h3><p>包裹：{row?.trackingNumber} · 原倉：{row?.warehouseId ?? '未提供'}</p><p>{mode === 'assign' ? `會員編號：${selected?.memberNo || '未提供'} · 姓名：${selected?.name || '未提供'}` : action === 'approve' ? `核准入庫，類別：${category}` : '退回補充資料'}</p><p>原因：{reason || '未填寫'}</p><p>成功不等於 LINE 已送達或已讀。</p>
      {attempt.current?.state === 'not_sent' && <><Button onClick={submit}>最後確認認領操作</Button><Button variant="outline" onClick={()=>{attempt.current?.invalidate();attempt.current=null;setPreview(null);}}>返回修改</Button></>}
      <OperationFeedback operationIdentity={attempt.current} state={attempt.current?.state ?? 'not_sent'} onConfirmResult={confirm} successLabel={mode === 'assign' ? '包裹已確認歸戶' : '認領審核已完成'}/>
      {attempt.current?.state === 'rejected' && <><p role="alert">{safeOperationError({code:'CONFLICT'})}目前輸入仍保留。</p><Button onClick={async()=>{await snapshot.reload();attempt.current?.invalidate();attempt.current=null;setPreview(null);}}>讀取最新案件並重新確認</Button></>}
    </div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
