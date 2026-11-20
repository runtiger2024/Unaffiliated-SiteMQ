import { useEffect, useRef, useState } from 'react';
import { trpc } from '@/lib/trpc';
import { RecoverableSection } from '@/components/RecoverableSection';
import { OperationFeedback } from '@/components/OperationFeedback';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { isCurrentWebSession, registerWebSessionCleaner } from '@/lib/v402W0/session';
import { expectedTransferSchema, transferProofOperationSchema, type ProofReason } from '@shared/paymentProof';
import { useFinancialRead } from './useFinancialRead';
import { ShipmentReviewPanel } from './ShipmentReviewPanel';
import { createFinancialAttempt, decimalLabel, newFinancialKey, operationEvidence, operationMessage, safeOperationError, retainedFinancialAttempt, retainFinancialAttempt, releaseFinancialAttempt } from './financeState';

const approveSchema = transferProofOperationSchema.omit({ proofUrl: true, reasonCode: true, customerReason: true });
const rejectSchema = transferProofOperationSchema.omit({ proofUrl: true }).required({ reasonCode: true, customerReason: true });
export function TransferReviewPanel({ id, onChanged }: { id: number; onChanged: () => void | Promise<unknown> }) {
  const client = trpc.useUtils().client;
  const detail = useFinancialRead(`transfer-review:${id}`, () => client.admin.transfers.getById.query({ id }));
  const [decision, setDecision] = useState<'APPROVED' | 'REJECTED' | null>(null);
  const [reasonCode, setReasonCode] = useState<ProofReason>('UNREADABLE');
  const [reason, setReason] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [message, setMessage] = useState('');
  const [, tick] = useState(0);
  const alive = useRef(true);
  const attempt = useRef<ReturnType<typeof createFinancialAttempt> | null>(retainedFinancialAttempt('transfer', id, detail.scope));
  useEffect(() => {
    alive.current = true;
    const clear = () => { attempt.current?.invalidate(); attempt.current = null; setDecision(null); setReason(''); setAcknowledged(false); setMessage(''); };
    const unregister = registerWebSessionCleaner(clear);
    return () => { alive.current = false; attempt.current?.invalidate(); unregister(); };
  }, [detail.fullKey]);
  const current = () => alive.current && isCurrentWebSession(detail.scope);
  const row = detail.value;
  const state = attempt.current?.state ?? 'not_sent';
  const snapshot = expectedTransferSchema.safeParse(row?.expectedTransfer);
  const eventId = row?.proofReview?.proofEventId;
  const linkedRevision = row?.paymentId == null || (Number.isSafeInteger(row.revision) && row.revision! > 0 && Number.isSafeInteger(row.shipmentId) && row.shipmentId! > 0);
  const allowed = !!row && row.reviewEntry === 'TRANSFER_CAS' && row.proofScope === 'BANK_TRANSFER' && row.status === 'reviewing' && !!row.receiptImageUrl &&
    snapshot.success && snapshot.data.status === row.status && snapshot.data.receiptImageUrl === row.receiptImageUrl &&
    !!row.proofReview && ['WAITING_REVIEW', 'REVIEWING'].includes(row.proofReview.displayState) && (eventId === null || (Number.isSafeInteger(eventId) && eventId! > 0)) && linkedRevision && !detail.pending && !detail.failureKind;
  const submit = async () => {
    if (!current() || !allowed || !row || !decision || !acknowledged || attempt.current || (decision === 'REJECTED' && !reason.trim())) return;
    const common = { id, operationKey: newFinancialKey(), expectedTransfer: row.expectedTransfer, expectedProofEventId: row.proofReview.proofEventId,
      ...(row.revision !== null ? { expectedRevision: row.revision } : {}) };
    const own = createFinancialAttempt({ id, key: common.operationKey, eventType: decision }, detail.scope, current);
    if (!retainFinancialAttempt('transfer', id, detail.scope, own)) { own.invalidate(); setMessage('無法保存原操作查詢索引，本次未發出轉帳核對請求；請先恢復本機儲存。'); return; }
    attempt.current = own; if (!own.dispatch()) return; tick(v => v + 1);
    try {
      const result = decision === 'APPROVED'
        ? await client.admin.transfers.approve.mutate(approveSchema.parse(common))
        : await client.admin.transfers.reject.mutate(rejectSchema.parse({ ...common, reasonCode, customerReason: reason.trim() }));
      if (!current() || attempt.current !== own) return;
      own.settle(result); if (own.state === 'succeeded') releaseFinancialAttempt('transfer', id, detail.scope);
      setMessage(operationMessage(result, decision === 'APPROVED' ? '本次轉帳核對已確認，發票結果須另行核對。' : '本次转帳憑證已退回，請查看原紀錄。'));
      if (operationEvidence(result)) { await detail.reload(); if (current()) await onChanged(); }
    } catch (error) {
      if (current() && attempt.current === own) {
        if (own.state === 'succeeded') setMessage('原操作已有可靠結果，後續更新暫未完成；請重新讀取，勿重複核款。');
        else { own.fail(error); if (own.state === 'rejected') releaseFinancialAttempt('transfer', id, detail.scope); setMessage(safeOperationError(error)); if (own.state === 'rejected') await detail.reload(); }
      }
    } finally { if (current() && attempt.current === own) tick(v => v + 1); }
  };
  const confirm = async () => {
    const own = attempt.current; if (!current() || !own) return;
    const pending = own.confirm(({ id: originalId, key }) => client.admin.transfers.transferReceipt.query({ id: originalId, key })); tick(v => v + 1);
    const confirmed = await pending; if (confirmed) releaseFinancialAttempt('transfer', id, detail.scope);
    if (!current() || attempt.current !== own) return;
    setMessage(confirmed ? '已查到本次原轉帳操作回執；不代表發票已開立。' : '原轉帳結果尚未確認，查無不代表未處理；請勿重複送出。');
    if (confirmed) { await detail.reload(); if (current()) await onChanged(); } if (current()) tick(v => v + 1);
  };
  return <div className="space-y-4">
    <RecoverableSection resourceLabel="原轉帳核對資料" phase={detail.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={detail.hasConfirmedData} failureKind={detail.failureKind} pending={detail.pending} onRetryRead={detail.reload} resetKey={detail.fullKey}>
      {row && <><h3>轉帳 #{row.id} · {decimalLabel(row.amount)}</h3><p>目前狀態只供核對，不是本次操作成功證據。</p>
        {row.receiptImageUrl && <a href={row.receiptImageUrl} target="_blank" rel="noopener noreferrer" className="underline">查看原轉帳憑證</a>}
        <p>核款時間：{row.reviewedAt ? new Date(row.reviewedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '未提供'}</p>
        {row.proofReview?.history.map(event => <p key={event.id}>{event.eventType === 'APPROVED' ? '原核准紀錄' : event.eventType === 'REJECTED' ? '原退回紀錄' : '原憑證紀錄'} · {event.createdAt ? new Date(event.createdAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '時間未提供'}{event.customerReason ? ` · ${event.customerReason}` : ''}</p>)}
        {row.reviewEntry === 'SHIPMENT_CANONICAL' && <p>海快只由集運憑證受控入口核款；轉帳入口不提供拒絕或繞過金融核對。</p>}
        {row.reviewEntry !== 'SHIPMENT_CANONICAL' && <><p>只按原轉帳條件核對；不新增錢包、退款或發票操作。</p>
          {!allowed && <p role="status">缺少完整核對條件或目前不可處理，請重新讀取；不會直接變更款項。</p>}
          <Button disabled={!allowed || state !== 'not_sent'} onClick={() => { setDecision('APPROVED'); setAcknowledged(false); }}>核准本輪轉帳</Button>
          <Button variant="destructive" disabled={!allowed || state !== 'not_sent'} onClick={() => { setDecision('REJECTED'); setAcknowledged(false); }}>退回本輪轉帳</Button></>}
      </>}
    </RecoverableSection>
    {decision && state === 'not_sent' && <div role="group" aria-label="轉帳二次確認" className="space-y-3 border p-3">
      <p>再次確認這筆轉帳與原憑證；本次核款不承諾發票結果。</p>
      {decision === 'REJECTED' && <><select aria-label="轉帳退回類別" value={reasonCode} onChange={e => setReasonCode(e.target.value as ProofReason)}><option value="UNREADABLE">憑證不清晰</option><option value="DETAIL_MISMATCH">資料不符</option><option value="OTHER">其他</option></select><Textarea aria-label="轉帳退回原因" value={reason} maxLength={500} onChange={e => setReason(e.target.value)} /></>}
      <label><input type="checkbox" checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} />已核對本筆轉帳與原憑證</label>
      <Button disabled={!allowed || !acknowledged || (decision === 'REJECTED' && !reason.trim())} onClick={() => void submit()}>確認{decision === 'APPROVED' ? '本輪轉帳核准' : '本輪轉帳退回'}</Button><Button variant="ghost" onClick={() => setDecision(null)}>取消轉帳核對</Button>
    </div>}
    {state === 'rejected' && <Button onClick={async () => { const own = attempt.current; const latest = await detail.reload(); if (current() && attempt.current === own && latest) { own?.invalidate(); attempt.current = null; setDecision(null); setAcknowledged(false); tick(v => v + 1); } }}>重新核對轉帳本輪</Button>}
    {state !== 'not_sent' && <OperationFeedback operationIdentity={attempt.current} onViewRecord={() => { if (current()) void detail.reload(); }} state={state} pending={state === 'submitting' || state === 'checking'} onConfirmResult={confirm} successLabel="原轉帳操作已有結果；發票另行核對。" />}
    {message && <p role="status">{message}</p>}
    {row?.reviewEntry === 'SHIPMENT_CANONICAL' && row.shipmentId && state === 'not_sent' && !detail.pending && !detail.failureKind && <ShipmentReviewPanel key={`${detail.scope.epoch}:${row.shipmentId}`} id={row.shipmentId} onChanged={async () => { await detail.reload(); await onChanged(); }} />}
  </div>;
}
