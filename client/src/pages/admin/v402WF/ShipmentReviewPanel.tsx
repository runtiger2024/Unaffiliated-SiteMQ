import { useEffect, useRef, useState } from 'react';
import { trpc } from '@/lib/trpc';
import { RecoverableSection } from '@/components/RecoverableSection';
import { OperationFeedback, ReadFreshness } from '@/components/OperationFeedback';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { isCurrentWebSession, registerWebSessionCleaner } from '@/lib/v402W0/session';
import { useFinancialRead } from './useFinancialRead';
import { createFinancialAttempt, decimalLabel, newFinancialKey, operationEvidence, operationMessage, safeOperationError, retainedFinancialAttempt, retainFinancialAttempt, releaseFinancialAttempt } from './financeState';
import { proofReviewSchema, type ProofReason } from '@shared/paymentProof';

export type ShipmentProofDecision = 'APPROVED' | 'REJECTED';
export function ShipmentReviewPanel({ id, onChanged, initialDecision }: { id: number; onChanged: () => void | Promise<unknown>; initialDecision?: ShipmentProofDecision }) {
  const client = trpc.useUtils().client;
  const detail = useFinancialRead(`shipment-proof:${id}`, () => client.admin.shipments.getById.query({ id }));
  const [decision, setDecision] = useState<ShipmentProofDecision | null>(initialDecision ?? null);
  const [reasonCode, setReasonCode] = useState<ProofReason>('UNREADABLE');
  const [reason, setReason] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [message, setMessage] = useState('');
  const [, tick] = useState(0);
  const attempt = useRef<ReturnType<typeof createFinancialAttempt> | null>(retainedFinancialAttempt('shipment', id, detail.scope));
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    attempt.current = retainedFinancialAttempt('shipment', id, detail.scope);
    setDecision(initialDecision ?? null); setReason(''); setAcknowledged(false); setMessage('');
    const clear = () => { attempt.current?.invalidate(); attempt.current = null; setDecision(null); setReason(''); setAcknowledged(false); setMessage(''); };
    const unregister = registerWebSessionCleaner(clear);
    return () => { alive.current = false; attempt.current?.invalidate(); unregister(); };
  }, [detail.fullKey]);
  const current = () => alive.current && isCurrentWebSession(detail.scope);
  const shipment = detail.value;
  const proof = shipment?.proofReview;
  const proofUrl = (() => { try { const url = new URL(shipment?.paymentProof ?? ''); return ['https:', 'http:'].includes(url.protocol) ? url.href : null; } catch { return null; } })();
  // An acknowledgement belongs to the displayed version and exact original proof only.
  const round = `${detail.fullKey}:${shipment?.revision}:${proof?.proofEventId}:${shipment?.paymentProof}`;
  const acknowledgedRound = useRef<string | null>(null);
  useEffect(() => { acknowledgedRound.current = null; setAcknowledged(false); }, [round]);
  const allowed = shipment?.status === 'AWAITING_REVIEW' && shipment.paymentMethod === 'TRANSFER' && Number.isSafeInteger(shipment.revision) && shipment.revision > 0 && !!proofUrl &&
    !!proof && ['WAITING_REVIEW', 'REVIEWING'].includes(proof.displayState) && (proof.proofEventId === null || Number.isSafeInteger(proof.proofEventId) && proof.proofEventId > 0) && !shipment.completedAt && !detail.failureKind && !detail.pending;
  const state = attempt.current?.state ?? 'not_sent';
  const submit = async () => {
    if (!current() || !allowed || !decision || !acknowledged || acknowledgedRound.current !== round || attempt.current || (decision === 'REJECTED' && !reason.trim())) return;
    const operationKey = newFinancialKey();
    const parsed = proofReviewSchema.safeParse({ operationKey, expectedRevision: shipment!.revision, expectedProofEventId: proof!.proofEventId,
      ...(decision === 'REJECTED' ? { reasonCode, customerReason: reason.trim() } : {}) });
    if (!parsed.success) { setMessage('缺少有效核對條件或退回原因，請重新讀取並人工確認。'); return; }
    const conditions = parsed.data;
    const own = createFinancialAttempt({ id, key: operationKey, eventType: decision }, detail.scope, current);
    if (!retainFinancialAttempt('shipment', id, detail.scope, own)) { own.invalidate(); setMessage('無法保存原操作查詢索引，本次未發出核款請求；請先恢復本機儲存。'); return; }
    attempt.current = own; if (!own.dispatch()) return; tick(v => v + 1);
    try {
      const result = await client.admin.shipments.updateStatus.mutate({ id, status: decision === 'APPROVED' ? 'PENDING' : 'PENDING_PAYMENT', expectedRevision: shipment!.revision, proofReview: conditions });
      if (!current() || attempt.current !== own) return;
      own.settle(result); if (own.state === 'succeeded') releaseFinancialAttempt('shipment', id, detail.scope);
      setMessage(operationMessage(result, decision === 'APPROVED' ? '本次核款已確認，發票結果請另行核對。' : '本次付款憑證已退回，請查看最新紀錄。'));
      if (operationEvidence(result)) { await detail.reload(); if (current()) await onChanged(); }
    } catch (error) { if (current() && attempt.current === own) { if (own.state === 'succeeded') { setMessage('原操作已有可靠結果，後續更新暫未完成；請重新讀取，勿重複核款。'); } else { own.fail(error); if (own.state === 'rejected') releaseFinancialAttempt('shipment', id, detail.scope); setMessage(safeOperationError(error)); if (own.state === 'rejected') await detail.reload(); } } }
    finally { if (current() && attempt.current === own) tick(v => v + 1); }
  };
  const confirm = async () => {
    const own = attempt.current; if (!own || !current()) return;
    const pending = own.confirm(({ id: originalId, key }) => client.admin.shipments.proofReceipt.query({ id: originalId, key })); tick(v => v + 1);
    const confirmed = await pending; if (confirmed && current()) releaseFinancialAttempt('shipment', id, detail.scope);
    if (!current() || attempt.current !== own) return;
    setMessage(confirmed ? '已查到本次原操作回執，請查看最新紀錄；發票結果須另行核對。' : '尚未確認原操作結果，查無不代表未處理，請勿重複送出。');
    if (confirmed) { await detail.reload(); if (current()) await onChanged(); } if (current()) tick(v => v + 1);
  };
  return <div className="space-y-4">
    <Button variant="outline" disabled={detail.pending} onClick={() => { if (current()) void detail.reload(); }}>更新目前憑證（只讀）</Button>
    <RecoverableSection resourceLabel="付款憑證核對" phase={detail.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={detail.hasConfirmedData} failureKind={detail.failureKind} pending={detail.pending} onRetryRead={detail.reload} resetKey={detail.fullKey}>
      {shipment && <>
        <h3 className="font-semibold">{shipment.shipmentNo} · 付款憑證核對</h3>
        <p>應付金額：{decimalLabel(shipment.totalCost)}</p><p>會員編號：{shipment.userMemberNo || '未提供'}</p>
        <p>憑證上傳不代表核款完成；核款完成不代表發票已配號。</p>
        <p>送審時間：{proof?.submittedAt ? new Date(proof.submittedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '未提供'}</p>
        <p>目前版本：{shipment.revision ?? '未提供'} · 憑證輪次：{proof?.proofEventId === null ? '原憑證（無事件編號）' : proof?.proofEventId ?? '未提供'}</p>
        {proofUrl && <><img src={proofUrl} alt="目前付款憑證" className="max-h-64 max-w-full rounded border object-contain" /><a href={proofUrl} target="_blank" rel="noopener noreferrer" className="underline">查看原付款憑證</a></>}
        {proof?.history.map(event => <div key={event.id} className="border-t py-2 text-sm"><p>{({ SUBMITTED: '憑證送審', LEGACY_CAPTURE: '原憑證紀錄', REVIEW_STARTED: '開始核對', APPROVED: '核准', REJECTED: '退回' } as Record<string, string>)[event.eventType] || '付款紀錄'} · {event.createdAt ? new Date(event.createdAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '時間未提供'}</p>{event.customerReason && <p>{event.customerReason}</p>}</div>)}
        {!allowed && <p role="status">目前不可核款或退憑證，請更新後核對；缺少核對条件不會送出。</p>}
        <div className="flex flex-wrap gap-2"><Button disabled={!allowed || state !== 'not_sent'} onClick={() => { if (current()) { setDecision('APPROVED'); setAcknowledged(false); } }}>審核通過</Button><Button variant="destructive" disabled={!allowed || state !== 'not_sent'} onClick={() => { if (current()) { setDecision('REJECTED'); setAcknowledged(false); } }}>退回憑證</Button></div>
      </>}
    </RecoverableSection>
    <ReadFreshness lastFetchedAt={detail.lastFetchedAt} pending={detail.pending} failed={!!detail.failureKind} />
    {state === 'rejected' && <Button variant="outline" onClick={async () => { const own = attempt.current; const latest = await detail.reload(); if (current() && attempt.current === own && latest) { own?.invalidate(); attempt.current = null; setDecision(null); setAcknowledged(false); setMessage('請按最新原資料再次核對，不會自動送出。'); tick(v => v + 1); } }}>重新核對本輪</Button>}
    {decision && state === 'not_sent' && <div className="space-y-3 rounded-lg border p-3" role="group" aria-label="二次確認核款">
      <p>{decision === 'APPROVED' ? '請核對原憑證與全額入帳後，確認本輪核款。' : '請填寫可公開給會員的退回原因。'}</p>
      {decision === 'REJECTED' && <><label>退回類別<select aria-label="退回類別" value={reasonCode} onChange={e => setReasonCode(e.target.value as ProofReason)}><option value="UNREADABLE">憑證不清晰</option><option value="DETAIL_MISMATCH">資料不符</option><option value="OTHER">其他</option></select></label><Textarea aria-label="付款憑證退回原因" value={reason} maxLength={500} onChange={e => setReason(e.target.value)} /></>}
      <label className="flex gap-2"><input type="checkbox" checked={acknowledged} onChange={e => { acknowledgedRound.current = e.target.checked ? round : null; setAcknowledged(e.target.checked); }} />已核對這筆款項與原憑證</label>
      <Button disabled={!acknowledged || !allowed || (decision === 'REJECTED' && !reason.trim())} onClick={() => void submit()}>確認{decision === 'APPROVED' ? '本輪核款' : '退回憑證'}</Button><Button variant="ghost" onClick={() => setDecision(null)}>取消</Button>
    </div>}
    {state !== 'not_sent' && <OperationFeedback operationIdentity={attempt.current} onViewRecord={() => { if (current()) void detail.reload(); }} state={state} pending={state === 'submitting' || state === 'checking'} onConfirmResult={confirm} successLabel="原操作已有結果，請查看紀錄；不代表發票已開立。" />}
    {message && <p role="status">{message}</p>}
  </div>;
}
