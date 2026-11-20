import { useEffect, useRef, useState } from 'react';
import { trpc } from '@/lib/trpc';
import { RecoverableSection } from '@/components/RecoverableSection';
import { OperationFeedback, ReadFreshness } from '@/components/OperationFeedback';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { isCurrentWebSession, registerWebSessionCleaner } from '@/lib/v402W0/session';
import { invoiceRecordReviewSchema } from '@shared/invoiceReview';
import { useFinancialRead } from './useFinancialRead';
import { createFinancialAttempt, decimalLabel, newFinancialKey, operationMessage, safeOperationError, retainedFinancialAttempt, retainFinancialAttempt, releaseFinancialAttempt } from './financeState';
import { MallInvoiceOriginalActions } from './MallInvoiceOriginalActions';

export function InvoiceReviewPanel({ invoiceId, onChanged }: { invoiceId: number; onChanged: () => void | Promise<unknown> }) {
  const client = trpc.useUtils().client;
  const review = useFinancialRead(`invoice-review:${invoiceId}`, () => client.admin.invoices.review.query({ invoiceId }));
  const [decision, setDecision] = useState<'HANDOFF' | 'CONFIRMED'>('HANDOFF');
  const [reason, setReason] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState('');
  const [, tick] = useState(0);
  const alive = useRef(true);
  const attempt = useRef<ReturnType<typeof createFinancialAttempt> | null>(retainedFinancialAttempt('invoice-review', invoiceId, review.scope));
  useEffect(() => {
    alive.current = true;
    const clear = () => { attempt.current?.invalidate(); attempt.current = null; setReason(''); setAcknowledged(false); setConfirming(false); setMessage(''); };
    const unregister = registerWebSessionCleaner(clear);
    return () => { alive.current = false; attempt.current?.invalidate(); unregister(); };
  }, [review.fullKey]);
  const current = () => alive.current && isCurrentWebSession(review.scope);
  const data = review.value;
  const state = attempt.current?.state ?? 'not_sent';
  const eligible = !!data && data.allowedActions.includes(decision) && !review.failureKind && !review.pending && state === 'not_sent';
  const submit = async () => {
    if (!current() || !eligible || !acknowledged || !confirming || !reason.trim() || attempt.current) return;
    const operationKey = newFinancialKey();
    const input = invoiceRecordReviewSchema.parse({ invoiceId, operationKey, expectedUpdatedAt: data!.expectedUpdatedAt, reviewDigest: data!.reviewDigest,
      expectedReviewRevision: data!.expectedReviewRevision, expectedOrderRevision: data!.expectedOrderRevision, expectedIntentRevision: data!.expectedIntentRevision,
      decision, acknowledged: true, reason: reason.trim() });
    const own = createFinancialAttempt({ id: invoiceId, key: operationKey, eventType: 'RECORDED' }, review.scope, current);
    if (!retainFinancialAttempt('invoice-review', invoiceId, review.scope, own)) { own.invalidate(); setMessage('無法保存原操作查詢索引，本次未發出保存請求；請先恢復本機儲存。'); return; }
    attempt.current = own; if (!own.dispatch()) return; tick(v => v + 1);
    try {
      const result = await client.admin.invoices.recordReview.mutate(input);
      if (!current() || attempt.current !== own) return;
      own.settle(result);
      if (own.state === 'succeeded') { setConfirming(false); releaseFinancialAttempt('invoice-review', invoiceId, review.scope); }
      setMessage(operationMessage(result, '本次核對紀錄已保存；未改付款、票面、貨態或發票結果。'));
      await review.reload(); if (current()) await onChanged();
    } catch (error) { if (current() && attempt.current === own) { if (own.state === 'succeeded') { setMessage('原核對紀錄已有可靠結果，後續更新暫未完成；請重新讀取，勿重複保存。'); } else { own.fail(error); if (own.state === 'rejected') releaseFinancialAttempt('invoice-review', invoiceId, review.scope); setMessage(safeOperationError(error)); if (own.state === 'rejected') await review.reload(); } } }
    finally { if (current() && attempt.current === own) tick(v => v + 1); }
  };
  const confirm = async () => {
    const own = attempt.current; if (!own || !current()) return;
    const pending = own.confirm(async ({ key }) => {
      const latest = await client.admin.invoices.review.query({ invoiceId });
      const log = latest.history.find(event => event.details.operationKey === key && event.details.result === 'RECORDED');
      return log ? { state: 'confirmed', eventType: 'RECORDED', proofEventId: log.id } : { state: 'unconfirmed' };
    }); tick(v => v + 1);
    const confirmed = await pending; if (confirmed) releaseFinancialAttempt('invoice-review', invoiceId, review.scope);
    if (!current() || attempt.current !== own) return;
    if (confirmed) setConfirming(false);
    setMessage(confirmed ? '已查到原操作的核對紀錄；這不是發票配號證據。' : '原操作結果尚未確認，查無不代表未保存；請勿重複送出。');
    if (confirmed && current()) await onChanged(); if (current()) tick(v => v + 1);
  };
  return <div className="space-y-4">
    <RecoverableSection resourceLabel="發票原資料核對" phase={review.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={review.hasConfirmedData} failureKind={review.failureKind} pending={review.pending} onRetryRead={review.reload} resetKey={review.fullKey}>
      {data && <>
        <h3 className="font-semibold">核對与處理 · {data.originalFace.orderKey}</h3>
        <p>{data.invoiceNumber ? `原發票號碼：${data.invoiceNumber}` : '發票號碼尚未確認'}</p><p>開立時間：{data.invoiceDate ? new Date(data.invoiceDate).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '未提供'}</p>
        <div className="grid gap-2 sm:grid-cols-2"><p>原統編：{data.originalFace.buyerIdentifier && !/^0+$/.test(data.originalFace.buyerIdentifier) ? data.originalFace.buyerIdentifier : '未提供'}</p><p>原抬頭：{data.originalFace.buyerName || '未提供'}</p><p>原 Email：{data.originalFace.buyerEmail || '未提供'}</p><p>含稅：{decimalLabel(data.originalFace.totalAmount)}</p><p>未稅：{decimalLabel(data.originalFace.salesAmount)}</p><p>稅額：{decimalLabel(data.originalFace.taxAmount)}</p></div>
        <h4 className="font-medium">原票面品項（不可編輯）</h4>
        {data.originalFace.items.length ? data.originalFace.items.map((item, index) => <p key={index}>{item.description || '品名未提供'} × {item.quantity ?? '數量未提供'} · 單價 {decimalLabel(item.unitPrice)} · {decimalLabel(item.amount)}</p>) : <p>原品項未完整提供，待財務核對</p>}
        <h4 className="font-medium">核款依據</h4>
        {data.paymentBasis.length ? data.paymentBasis.map((payment, index) => <p key={index}>付款 #{payment.id} · {'purpose' in payment ? String(payment.purpose) : '集運款'} · {decimalLabel(payment.amount)} · {payment.status} · 核准時間 {payment.reviewedAt ? new Date(payment.reviewedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '未提供'}</p>) : <p>核款依據未提供</p>}
        {data.differences.map((difference, index) => <p role="alert" key={index}>{difference}</p>)}
        <p>核對紀錄不是配號或未送出證據；未知結果不重開，海快／歷史案件保持封閉並交接。</p>
        <h4 className="font-medium">可信核對歷程</h4>
        {!data.historyComplete && <p>歷史未完整記錄，未提供的結束時間不會補造。</p>}
        {data.history.map(event => <p key={event.id}>{({ HANDOFF: '交接', CONFIRMED: '核對確認', ISSUE: '原申請', LOOKUP: '原結果查詢' } as Record<string, string>)[event.details.action] || '核對'} · {({ RECORDED: '已記錄', STARTED: '已開始，結果待核對', ISSUED: '已配號', UNKNOWN: '結果未知', REJECTED: '受控拒絕', VOIDED: '已作廢' } as Record<string, string>)[event.details.result] || '待核對'} · {new Date(event.createdAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}{event.details.reason ? ` · ${event.details.reason}` : ''}</p>)}
        {data.allowedActions.some(action => ['HANDOFF', 'CONFIRMED'].includes(action)) && <div className="space-y-3 border-t pt-3">
          <label>核對動作<select aria-label="發票核對動作" value={decision} disabled={state !== 'not_sent'} onChange={e => { setDecision(e.target.value as 'HANDOFF' | 'CONFIRMED'); setConfirming(false); }}><option value="HANDOFF" disabled={!data.allowedActions.includes('HANDOFF')}>資料不符／交接財務核對</option><option value="CONFIRMED" disabled={!data.allowedActions.includes('CONFIRMED')}>已核對原資料</option></select></label>
          <Textarea aria-label="發票核對原因" maxLength={500} value={reason} disabled={state !== 'not_sent'} onChange={e => { setReason(e.target.value); setConfirming(false); }} />
          <label className="flex gap-2"><input type="checkbox" checked={acknowledged} disabled={state !== 'not_sent'} onChange={e => { setAcknowledged(e.target.checked); setConfirming(false); }} />已核對原票面、核款與差異</label>
          {!confirming ? <Button disabled={!eligible || !reason.trim() || !acknowledged} onClick={() => { if (current()) setConfirming(true); }}>核對後保存紀錄</Button> : <><p>再次確認：只追加核對紀錄，不會重新開票或修改款項。</p><Button disabled={!eligible || !reason.trim() || !acknowledged} onClick={() => void submit()}>確認保存核對紀錄</Button><Button variant="ghost" onClick={() => setConfirming(false)}>返回核對</Button></>}
        </div>}
      </>}
    </RecoverableSection>
    <ReadFreshness lastFetchedAt={review.lastFetchedAt} pending={review.pending} failed={!!review.failureKind} />
    {state !== 'not_sent' && <OperationFeedback operationIdentity={attempt.current} onViewRecord={() => { if (current()) void review.reload(); }} state={state} pending={state === 'submitting' || state === 'checking'} onConfirmResult={confirm} successLabel="原核對操作已有結果；發票須另依原紀錄確認。" />}
    {message && <p role="status">{message}</p>}
    {data?.business === 'MALL' && <MallInvoiceOriginalActions key={review.fullKey} invoiceId={invoiceId} onChanged={async () => { await review.reload(); await onChanged(); }} />}
  </div>;
}
