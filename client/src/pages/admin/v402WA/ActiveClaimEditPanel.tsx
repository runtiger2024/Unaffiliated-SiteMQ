import { useEffect, useRef, useState } from 'react';
import { trpc } from '@/lib/trpc';
import { Button } from '@/components/ui/button';
import { RecoverableSection } from '@/components/RecoverableSection';
import { OperationFeedback } from '@/components/OperationFeedback';
import { isCurrentWebSession } from '@/lib/v402W0/session';
import { createWAAttempt, requestKey, useWARead, useWASession } from './core';

export function ActiveClaimEditPanel({ packageId, onCompleted }: { packageId: number; onCompleted?: () => void }) {
  const utils = trpc.useUtils(); const scope = useWASession();
  const read = useWARead(`claim-edit:${packageId}`, () => utils.admin.packages.getById.fetch({ id: packageId }));
  const permissions = useWARead('claim-edit:permissions', () => utils.adminRoles.myPermissions.fetch());
  const auth = trpc.auth.me.useQuery();
  const canWrite = permissions.hasConfirmedData && !permissions.failureKind && (auth.data?.role === 'admin' || permissions.value?.includes('super_admin'));
  const [name, setName] = useState(''); const [quantity, setQuantity] = useState(''); const [spec, setSpec] = useState('');
  const [initialized, setInitialized] = useState(false); const [preview, setPreview] = useState(false); const [error, setError] = useState(''); const [, render] = useState(0);
  const attempt = useRef<ReturnType<typeof createWAAttempt<{ requestId: string; id: number; expectedRevision: number; productName: string; quantity: number; spec: string }>> | null>(null);
  useEffect(() => () => attempt.current?.invalidate(), [scope.epoch, packageId]);
  const alive = useRef(true); const subject = useRef(packageId); subject.current = packageId;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const currentOperation = () => alive.current && subject.current === packageId && isCurrentWebSession(scope);
  const usable = canWrite && read.hasConfirmedData && !read.failureKind && !!read.value && ['UNCLAIMED', 'PENDING_INFO', 'PENDING_REVIEW'].includes(read.value.status);
  const initialize = () => { const row = read.value; if (!usable || !row) return; setName(row.productName); setQuantity(String(row.quantity)); setSpec(row.spec ?? ''); setInitialized(true); };
  const prepare = () => {
    const row = read.value;
    if (!usable || !row || !Number.isSafeInteger(row.claimInfoRevision) || !name.trim() || !Number.isSafeInteger(Number(quantity)) || Number(quantity) < 1) { setError('請重新讀取並確認商品名稱與數量。'); return; }
    const expectedRevision = row.claimInfoRevision;
    attempt.current?.invalidate();
    attempt.current = createWAAttempt({ id: packageId, productName: name.trim(), quantity: Number(quantity), spec, requestId: requestKey(), expectedRevision }, scope, value => {
      const result = value as { success?: boolean; packageId?: number; revision?: number };
      return result?.success === true && result.packageId === packageId && result.revision === expectedRevision + 1;
    });
    setPreview(true); setError('');
  };
  const refreshAfterSuccess = async () => { await read.reload(); if (isCurrentWebSession(scope)) onCompleted?.(); };
  const submit = async () => {
    const a = attempt.current; if (!a || !canWrite || !isCurrentWebSession(scope)) return;
    const p = a.submit(input => utils.client.admin.packages.update.mutate(input)); render(n => n + 1);
    const ok = await p; if (a !== attempt.current || !currentOperation()) return; render(n => n + 1);
    if (ok) await refreshAfterSuccess();
  };
  const confirm = async () => {
    const a = attempt.current; if (!a || !isCurrentWebSession(scope)) return;
    const p = a.confirm(async requestId => {
      const receipt = await utils.admin.packages.updateReceipt.fetch({ packageId, requestId }, { staleTime: 0, retry: false });
      return receipt.state === 'confirmed' && receipt.packageId === packageId && receipt.revision === a.payload.expectedRevision + 1 && Number.isSafeInteger(receipt.activityId) && receipt.activityId > 0 && typeof receipt.confirmedAt === 'string' && /^\d{4}-.*Z$/.test(receipt.confirmedAt) && Number.isFinite(Date.parse(receipt.confirmedAt));
    });
    render(n => n + 1); const ok = await p; if (a !== attempt.current || !currentOperation()) return; render(n => n + 1);
    if (ok) await refreshAfterSuccess();
  };
  return <section className="border rounded p-3 space-y-2" aria-label="活動認領商品資料修改"><h3>活動認領商品資料修改</h3><p>僅修改商品內容，不經此入口歸戶、改貨態或計價。</p>
    <RecoverableSection phase={read.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={read.hasConfirmedData} failureKind={read.failureKind} pending={read.pending} onRetryRead={read.reload} resourceLabel="認領商品資料"><p>{read.value?.productName}</p></RecoverableSection>
    {!canWrite && <p>請確認既有完整管理員權限；讀取失敗不授予寫入資格。</p>}
    {!initialized ? <Button disabled={!usable} onClick={initialize}>載入最新內容到編輯表單</Button> : !preview ? <fieldset className="space-y-2" disabled={!usable}><label>商品名稱<input aria-label="認領商品名稱" value={name} onChange={e => setName(e.target.value)} /></label><label>數量<input aria-label="認領商品數量" value={quantity} onChange={e => setQuantity(e.target.value)} /></label><label>規格<textarea aria-label="認領商品規格" value={spec} onChange={e => setSpec(e.target.value)} /></label><Button onClick={prepare}>預覽認領商品修改</Button></fieldset> : <div><h4>確認修改商品內容</h4><p>{name} · 數量 {quantity} · {spec}</p>{attempt.current?.state === 'not_sent' && <><Button disabled={!canWrite} onClick={submit}>最後確認商品修改</Button><Button variant="outline" onClick={() => { attempt.current?.invalidate(); attempt.current = null; setPreview(false); }}>返回商品修改</Button></>}
      <OperationFeedback operationIdentity={attempt.current} state={attempt.current?.state ?? 'not_sent'} onConfirmResult={confirm} successLabel="商品資料已確認保存" />
      {attempt.current?.state === 'unknown' && <p role="alert">結果尚未確認，請查詢原操作保存紀錄；不自動重送，也不把目前內容相同當作本次已成功。查無紀錄不代表未送出。</p>}
      {attempt.current?.state === 'rejected' && <Button onClick={async () => { await read.reload(); if (!isCurrentWebSession(scope)) return; attempt.current?.invalidate(); attempt.current = null; setPreview(false); }}>讀取最新商品資料並重新確認</Button>}
    </div>}{error && <p role="alert">{error}</p>}
  </section>;
}
