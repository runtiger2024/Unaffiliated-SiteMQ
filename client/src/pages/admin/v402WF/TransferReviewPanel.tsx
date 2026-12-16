import { UiText } from "@/components/UiText";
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
import { AdminActionBar, AdminRuleHelp, useAdminLeaveGuard } from '@/components/admin/AdminWorkspaces';
import { EMPTY_TRANSFER_WORKSPACE, TransferCaseSummary, TransferReviewSections, transferProofUrl, transferWorkspaceState, type TransferReviewWork, type TransferWorkspaceState } from '@/components/admin/workspace-20-review';
import { TRANSFER_STATUS_MAP } from '@/lib/statusMaps';

const approveSchema = transferProofOperationSchema.omit({ proofUrl: true, reasonCode: true, customerReason: true });
const rejectSchema = transferProofOperationSchema.omit({ proofUrl: true }).required({ reasonCode: true, customerReason: true });
export function TransferReviewPanel({ id, onChanged, onWorkspaceState }: { id: number; onChanged: () => void | Promise<unknown>; onWorkspaceState?: (state: TransferWorkspaceState) => void }) {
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
  const [work, setWork] = useState<TransferReviewWork>(attempt.current ? 'result' : 'proof');
  const [canonicalWorkspace, setCanonicalWorkspace] = useState<TransferWorkspaceState>(EMPTY_TRANSFER_WORKSPACE);
  const ownWorkspace = transferWorkspaceState(state, !!decision || !!reason || acknowledged);
  const canonical = row?.reviewEntry === 'SHIPMENT_CANONICAL';
  const workspace = { dirty: ownWorkspace.dirty || canonical && canonicalWorkspace.dirty, blocked: ownWorkspace.blocked || canonical && canonicalWorkspace.blocked };
  useAdminLeaveGuard(workspace.dirty, workspace.blocked);
  useEffect(() => { onWorkspaceState?.(workspace); }, [workspace.dirty, workspace.blocked, onWorkspaceState]);
  const member = useFinancialRead(`transfer-member:${row?.userId ?? 'none'}`, () => client.admin.users.getById.query({ id: row!.userId }), !!row && !detail.failureKind);
  const receiptUrl = transferProofUrl(row?.receiptImageUrl);
  const snapshot = expectedTransferSchema.safeParse(row?.expectedTransfer);
  const eventId = row?.proofReview?.proofEventId;
  const linkedRevision = row?.paymentId == null || (Number.isSafeInteger(row.revision) && row.revision! > 0 && Number.isSafeInteger(row.shipmentId) && row.shipmentId! > 0);
  const originalShipment = useFinancialRead(`transfer-original-shipment:${row?.shipmentId ?? 'none'}`, () => client.admin.shipments.getById.query({ id: row!.shipmentId! }), !!row?.shipmentId && linkedRevision && !canonical && !detail.failureKind);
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
    setWork('result');
    try {
      const result = decision === 'APPROVED'
        ? await client.admin.transfers.approve.mutate(approveSchema.parse(common))
        : await client.admin.transfers.reject.mutate(rejectSchema.parse({ ...common, reasonCode, customerReason: reason.trim() }));
      if (!current() || attempt.current !== own) return;
      own.settle(result); if (own.state === 'succeeded') releaseFinancialAttempt('transfer', id, detail.scope);
      setMessage(operationMessage(result, decision === 'APPROVED' ? '本次轉帳核對已確認，發票結果須另行核對。' : '本次轉帳憑證已退回，請查看原紀錄。'));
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
    <Button variant="outline" disabled={detail.pending || canonicalWorkspace.blocked} onClick={() => { if (current()) void detail.reload(); }}>更新原轉帳資料（只讀）</Button>
    <RecoverableSection resourceLabel="原轉帳核對資料" phase={detail.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={detail.hasConfirmedData} failureKind={detail.failureKind} pending={detail.pending} onRetryRead={detail.reload} resetKey={detail.fullKey}>
      {row && <TransferCaseSummary record={`轉帳 #${row.id}`} member={member.value ? `${member.value.memberNo || '編號未提供'} · ${member.value.name || '姓名未提供'}` : '待核對'} amount={`轉帳金額：${decimalLabel(row.amount)}`} status={TRANSFER_STATUS_MAP[row.status]?.label || '待核對'}>
        {row.shipmentId ? <a href={`/admin/shipments?id=${row.shipmentId}`} target="_blank" rel="noopener noreferrer" className="underline">查看原集運單</a> : <p>原集運單：無可靠關聯</p>}
        <a href="/admin/users" target="_blank" rel="noopener noreferrer" className="underline">開啟會員查詢</a>
        <p>帳號末五碼：{row.accountLast5 || '未提供'} · 銀行：{row.bankName || '未提供'}</p>
        <p><UiText id="copy.9002966af7891705d86f" fallback={"目前狀態只供核對，不是本次操作成功證據。"} /></p>
        {!canonical && <p>原單應付金額：{decimalLabel(originalShipment.value?.totalCost)}</p>}
      </TransferCaseSummary>}
    </RecoverableSection>
    {member.failureKind && <p role="status">會員資料尚未更新，請另查原會員，不以轉帳金額推定會員身份。</p>}
    {originalShipment.failureKind && <p role="status">原集運單金額尚未更新，請查看原單核對，不以轉帳金額補值。</p>}
    {canonical && <p><UiText id="copy.22591e2e536bf136dd20" fallback={"海快只由集運憑證受控入口核款；轉帳入口不提供拒絕或繞過金融核對。"} /></p>}
    {!canonical && <>
      <p><UiText id="copy.d8fbd5848e60122968c2" fallback={"只按原轉帳條件核對；不新增錢包、退款或發票操作。"} /></p>
      {!allowed && <p role="status"><UiText id="copy.9c8ffc1c90d071ae40fa" fallback={"缺少完整核對條件或目前不可處理，請重新讀取；不會直接變更款項。"} /></p>}
    </>}
    <div hidden={canonical && state === 'not_sent'} inert={canonical && state === 'not_sent' ? true : undefined}>
    <TransferReviewSections active={work} onSelect={setWork} proof={<>
      {receiptUrl ? <><img src={receiptUrl} alt="原轉帳憑證" className="max-h-[60vh] max-w-full rounded border object-contain" /><a href={receiptUrl} target="_blank" rel="noopener noreferrer" className="underline">查看原轉帳憑證</a></> : <p>目前沒有可查看的轉帳憑證，請重新讀取。</p>}
      <AdminActionBar><Button onClick={() => setWork('check')}>下一步：核對金額</Button></AdminActionBar>
    </>} check={<>
      <p>轉帳金額：{decimalLabel(row?.amount)}</p>
      <p>原單應付金額：{decimalLabel(originalShipment.value?.totalCost)}</p>
      <p>銀行：{row?.bankName || '未提供'} · 帳號末五碼：{row?.accountLast5 || '未提供'}</p>
      <p>轉帳日期：{row?.transferDate ? new Date(row.transferDate).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '未提供'}</p>
      <p>核款時間：{row?.reviewedAt ? new Date(row.reviewedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '未提供'}</p>
      <p>請人工核對本筆金額、原付款及憑證與實際入帳證據；此步驟不會變更款項。</p>
      <AdminActionBar><Button onClick={() => setWork('review')}>下一步：核准或退回</Button></AdminActionBar>
    </>} review={<>
    {!decision && state === 'not_sent' && <AdminActionBar>
      <Button disabled={!allowed} onClick={() => { if (current()) { setDecision('APPROVED'); setAcknowledged(false); } }}>核准這筆轉帳</Button>
      <Button variant="destructive" disabled={!allowed} onClick={() => { if (current()) { setDecision('REJECTED'); setAcknowledged(false); } }}>退回這筆轉帳</Button>
    </AdminActionBar>}
    {decision && state === 'not_sent' && <div role="group" aria-label="轉帳二次確認" className="space-y-3 border p-3">
      <p><UiText id="copy.04aedeee151eea0dc817" fallback={"再次確認這筆轉帳與原憑證；本次核款不承諾發票結果。"} /></p>
      {decision === 'REJECTED' && <><select aria-label="轉帳退回類別" value={reasonCode} onChange={e => setReasonCode(e.target.value as ProofReason)}><option value="UNREADABLE">憑證不清晰</option><option value="DETAIL_MISMATCH">資料不符</option><option value="OTHER">其他</option></select><Textarea aria-label="轉帳退回原因" value={reason} maxLength={500} onChange={e => setReason(e.target.value)} /></>}
      <label><input type="checkbox" checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} />已核對本筆轉帳與原憑證</label>
      <AdminActionBar><Button disabled={!allowed || !acknowledged || (decision === 'REJECTED' && !reason.trim())} onClick={() => void submit()}>確認{decision === 'APPROVED' ? '這筆轉帳核准' : '這筆轉帳退回'}</Button><Button variant="ghost" onClick={() => setDecision(null)}>取消轉帳核對</Button></AdminActionBar>
    </div>}
    {state !== 'not_sent' && <p>已送出原轉帳操作，請至「看結果」查詢，不會再次核款。</p>}
    <AdminRuleHelp title="轉帳核對規則">請先核對原轉帳身份、金額、目前憑證及全額入帳證據。核准與退回均須二次確認；核款完成不代表發票已開立。</AdminRuleHelp>
    </>} result={<>
    {state === 'not_sent' && <p>尚未送出本次轉帳核准或退回操作；請按原資料人工核對。</p>}
    {state === 'rejected' && <Button onClick={async () => { const own = attempt.current; const latest = await detail.reload(); if (current() && attempt.current === own && latest) { own?.invalidate(); attempt.current = null; setDecision(null); setAcknowledged(false); setWork('check'); tick(v => v + 1); } }}>重新核對轉帳</Button>}
    {state !== 'not_sent' && <OperationFeedback operationIdentity={attempt.current} onViewRecord={() => { if (current()) void detail.reload(); }} state={state} pending={state === 'submitting' || state === 'checking'} onConfirmResult={confirm} successLabel="原轉帳操作已有結果；發票另行核對。" />}
    {state === 'unknown' && <AdminActionBar><Button variant="outline" onClick={() => void confirm()}>查詢原轉帳結果</Button></AdminActionBar>}
    </>} history={<>
      {!row?.proofReview?.history.length && <p>目前沒有可顯示的轉帳憑證歷史。</p>}
      {row?.proofReview?.history.map(event => <p key={event.id}>{event.eventType === 'APPROVED' ? '原核准紀錄' : event.eventType === 'REJECTED' ? '原退回紀錄' : '原憑證紀錄'} · {event.createdAt ? new Date(event.createdAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '時間未提供'}{event.customerReason ? ` · ${event.customerReason}` : ''}</p>)}
    </>} />
    </div>
    {message && <p role="status" className="rounded-lg border p-3">{message}</p>}
    {ownWorkspace.blocked && work !== 'result' && <AdminActionBar status="原轉帳操作尚未完成或結果待確認，請勿重複送出。"><Button variant="outline" onClick={() => setWork('result')}>查看本次結果</Button></AdminActionBar>}
    {canonical && row.shipmentId && <div hidden={state !== 'not_sent'} inert={state !== 'not_sent' ? true : undefined}><ShipmentReviewPanel key={`${detail.scope.epoch}:${row.shipmentId}`} id={row.shipmentId} onWorkspaceState={setCanonicalWorkspace} parentReadBlocked={detail.pending || !!detail.failureKind || state !== 'not_sent'} onChanged={async () => { await detail.reload(); await onChanged(); }} /></div>}
  </div>;
}
