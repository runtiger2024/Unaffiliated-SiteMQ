import { UiText } from "@/components/UiText";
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
import { AdminActionBar, AdminRuleHelp, useAdminLeaveGuard } from '@/components/admin/AdminWorkspaces';
import { TransferCaseSummary, TransferReviewSections, transferWorkspaceState, type TransferReviewWork, type TransferWorkspaceState } from '@/components/admin/workspace-20-review';
import { SHIPMENT_STATUS_MAP } from '@/lib/statusMaps';

export type ShipmentProofDecision = 'APPROVED' | 'REJECTED';
export function ShipmentReviewPanel({ id, onChanged, initialDecision, onWorkspaceState, parentReadBlocked = false }: { id: number; onChanged: () => void | Promise<unknown>; initialDecision?: ShipmentProofDecision; onWorkspaceState?: (state: TransferWorkspaceState) => void; parentReadBlocked?: boolean }) {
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
    !!proof && ['WAITING_REVIEW', 'REVIEWING'].includes(proof.displayState) && (proof.proofEventId === null || Number.isSafeInteger(proof.proofEventId) && proof.proofEventId > 0) && !shipment.completedAt && !detail.failureKind && !detail.pending && !parentReadBlocked;
  const state = attempt.current?.state ?? 'not_sent';
  const [work, setWork] = useState<TransferReviewWork>(attempt.current ? 'result' : initialDecision ? 'review' : 'proof');
  const workspace = transferWorkspaceState(state, !!decision || !!reason || acknowledged);
  useAdminLeaveGuard(workspace.dirty, workspace.blocked);
  useEffect(() => { onWorkspaceState?.(workspace); }, [workspace.dirty, workspace.blocked, onWorkspaceState]);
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
    setWork('result');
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
      {shipment && <TransferCaseSummary record={`${shipment.shipmentNo} · 付款憑證核對`} member={`${shipment.userMemberNo || '編號未提供'} · ${shipment.userName || '姓名未提供'}`} amount={`應付金額：${decimalLabel(shipment.totalCost)}`} status={SHIPMENT_STATUS_MAP[shipment.status]?.label || '待確認'}>
        <a className="underline" href={`/admin/shipments?id=${shipment.id}`} target="_blank" rel="noopener noreferrer">查看原集運單</a>
        <p><UiText id="copy.3a685f1bb0e28952b9cf" fallback={"憑證上傳不代表核款完成；核款完成不代表發票已配號。"} /></p>
      </TransferCaseSummary>}
    </RecoverableSection>
    <ReadFreshness lastFetchedAt={detail.lastFetchedAt} pending={detail.pending} failed={!!detail.failureKind} />
    {!allowed && <p role="status"><UiText id="copy.cfd91a254476556a6471" fallback={"目前不可核款或退憑證，請更新後核對；缺少核對條件不會送出。"} /></p>}
    <TransferReviewSections active={work} onSelect={setWork} proof={<>
        {proofUrl ? <><img src={proofUrl} alt="目前付款憑證" className="max-h-[60vh] max-w-full rounded border object-contain" /><a href={proofUrl} target="_blank" rel="noopener noreferrer" className="underline">查看原付款憑證</a></> : <p>尚無可查看的付款憑證，請重新讀取。</p>}
        <AdminActionBar><Button onClick={() => setWork('check')}>下一步：核對金額</Button></AdminActionBar>
      </>} check={<>
        <p>應付金額：{decimalLabel(shipment?.totalCost)}</p>
        <p>請人工核對原單、憑證金額與全額入帳證據；查閱金額不會核款。</p>
        <p>送審時間：{proof?.submittedAt ? new Date(proof.submittedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '未提供'}</p>
        <p>目前版本：{shipment?.revision ?? '未提供'} · 憑證輪次：{proof?.proofEventId === null ? '原憑證（無事件編號）' : proof?.proofEventId ?? '未提供'}</p>
        <AdminActionBar><Button onClick={() => setWork('review')}>下一步：核准或退回</Button></AdminActionBar>
      </>} review={<>
    {!decision && state === 'not_sent' && <AdminActionBar><Button disabled={!allowed} onClick={() => { if (current()) { setDecision('APPROVED'); setAcknowledged(false); } }}>審核通過</Button><Button variant="destructive" disabled={!allowed} onClick={() => { if (current()) { setDecision('REJECTED'); setAcknowledged(false); } }}>退回憑證</Button></AdminActionBar>}
    {decision && state === 'not_sent' && <div className="space-y-3 rounded-lg border p-3" role="group" aria-label="二次確認核款">
      <p>{decision === 'APPROVED' ? '請核對原憑證與全額入帳後，確認這筆核款。' : '請填寫可公開給會員的退回原因。'}</p>
      {decision === 'REJECTED' && <><label>退回類別<select aria-label="退回類別" value={reasonCode} onChange={e => setReasonCode(e.target.value as ProofReason)}><option value="UNREADABLE">憑證不清晰</option><option value="DETAIL_MISMATCH">資料不符</option><option value="OTHER">其他</option></select></label><Textarea aria-label="付款憑證退回原因" value={reason} maxLength={500} onChange={e => setReason(e.target.value)} /></>}
      <label className="flex gap-2"><input type="checkbox" checked={acknowledged} onChange={e => { acknowledgedRound.current = e.target.checked ? round : null; setAcknowledged(e.target.checked); }} />已核對這筆款項與原憑證</label>
      <AdminActionBar><Button disabled={!acknowledged || !allowed || (decision === 'REJECTED' && !reason.trim())} onClick={() => void submit()}>確認{decision === 'APPROVED' ? '這筆核款' : '退回憑證'}</Button><Button variant="ghost" onClick={() => setDecision(null)}>取消</Button></AdminActionBar>
    </div>}
    {state !== 'not_sent' && <p>本案已送出原操作，請至「看結果」核對，不會再次核款。</p>}
    <AdminRuleHelp title="付款憑證核對規則">請先確認原單、目前憑證與實際入帳證據，再選擇核准或填寫退回原因。核款與發票結果分別核對。</AdminRuleHelp>
    </>} result={<>
    {state === 'not_sent' && <p>尚未送出本次核款或退回操作；目前原單狀態不代表本次結果。</p>}
    {state === 'rejected' && <Button variant="outline" onClick={async () => { const own = attempt.current; const latest = await detail.reload(); if (current() && attempt.current === own && latest) { own?.invalidate(); attempt.current = null; setDecision(null); setAcknowledged(false); setMessage('請按最新原資料再次核對，不會自動送出。'); setWork('check'); tick(v => v + 1); } }}>重新核對憑證</Button>}
    {state !== 'not_sent' && <OperationFeedback operationIdentity={attempt.current} onViewRecord={() => { if (current()) void detail.reload(); }} state={state} pending={state === 'submitting' || state === 'checking'} onConfirmResult={confirm} successLabel="原操作已有結果，請查看紀錄；不代表發票已開立。" />}
    {state === 'unknown' && <AdminActionBar><Button variant="outline" onClick={() => void confirm()}>查詢原核款結果</Button></AdminActionBar>}
    </>} history={<>
      {!proof?.history.length && <p>目前沒有可顯示的憑證歷史。</p>}
      {proof?.history.map(event => <div key={event.id} className="border-t py-2 text-sm"><p>{({ SUBMITTED: '憑證送審', LEGACY_CAPTURE: '原憑證紀錄', REVIEW_STARTED: '開始核對', APPROVED: '核准', REJECTED: '退回' } as Record<string, string>)[event.eventType] || '付款紀錄'} · {event.createdAt ? new Date(event.createdAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '時間未提供'}</p>{event.customerReason && <p>{event.customerReason}</p>}</div>)}
    </>} />
    {message && <p role="status" className="rounded-lg border p-3">{message}</p>}
    {workspace.blocked && work !== 'result' && <AdminActionBar status="原操作尚未完成或結果待確認，請勿重複送出。"><Button variant="outline" onClick={() => setWork('result')}>查看本次結果</Button></AdminActionBar>}
  </div>;
}
