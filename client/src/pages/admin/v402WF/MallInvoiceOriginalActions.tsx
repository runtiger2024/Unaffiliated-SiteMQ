import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from 'react';
import { trpc } from '@/lib/trpc';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { RecoverableSection } from '@/components/RecoverableSection';
import { isCurrentWebSession } from '@/lib/v402W0/session';
import { useFinancialRead } from './useFinancialRead';
import { invoiceResultMessage, safeOperationError } from './financeState';
import { AdminActionBar } from '@/components/admin/AdminWorkspaces';

/** The backend frozen original invoice id resolves merchant/key/payload; never accept provider evidence. */
export function MallInvoiceOriginalActions({ invoiceId, onChanged, onStatusChange, operationBlocked = false }: { invoiceId: number; onChanged: () => void | Promise<unknown>; onStatusChange?: (status: { dirty: boolean; blocked: boolean }) => void; operationBlocked?: boolean }) {
  const client = trpc.useUtils().client;
  const original = useFinancialRead(`invoice-original-actions:${invoiceId}`, () => client.admin.invoices.review.query({ invoiceId }));
  const key = original.value?.originalFace.orderKey ?? '';
  const orderId = /^MALL-[1-9]\d*$/.test(key) ? Number(key.slice(5)) : null;
  const finance = useFinancialRead(`mall-invoice-state:${invoiceId}:${orderId}`, () => client.admin.invoices.mallState.query({ orderId: orderId! }), orderId !== null && original.value?.business === 'MALL');
  const [reason, setReason] = useState('');
  const [ack, setAck] = useState(false);
  const [confirmation, setConfirmation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, [original.fullKey]);
  const current = () => alive.current && isCurrentWebSession(original.scope);
  const data = original.value;
  const state = finance.value;
  const bound = !!data && data.business === 'MALL' && !!orderId && Number.isSafeInteger(orderId) && data.allowedActions.includes('VIEW_ORIGINAL') && !data.differences.length && !!state && state.invoiceId === invoiceId && state.orderId === orderId && state.revision === data.expectedOrderRevision && 'intentRevision' in state && state.intentRevision === data.expectedIntentRevision && !original.failureKind && !finance.failureKind && !original.pending && !finance.pending;
  const issued = !!data?.invoiceNumber || state?.invoiceStatus === 'ISSUED' || state?.invoiceStatus === 'VOIDED';
  const lookupOnly = bound && !issued && ['UNKNOWN', 'SENDING'].includes(data!.originalIntentState ?? '') && state!.intentState === data!.originalIntentState;
  const retryable = bound && !issued && !unknown && !operationBlocked && ['NOT_SENT', 'REJECTED'].includes(data!.originalIntentState ?? '') && state!.intentState === data!.originalIntentState;
  useEffect(() => { onStatusChange?.({ dirty: !issued && (!!reason || ack || confirmation), blocked: busy || unknown }); }, [reason, ack, confirmation, issued, busy, unknown, onStatusChange]);
  const act = async (lookup: boolean) => {
    if (!current() || lock.current || (lookup ? !lookupOnly : !retryable || !ack || !confirmation || !reason.trim())) return;
    const expectedRevision = data!.expectedOrderRevision;
    const expectedIntentRevision = data!.expectedIntentRevision;
    if (!lookup && (!expectedRevision || !expectedIntentRevision)) return;
    lock.current = true; setBusy(true);
    try {
      const result = lookup ? await client.admin.invoices.retry.mutate({ id: invoiceId }) : await client.admin.invoices.retryMallSameKey.mutate({ orderId: orderId!, expectedRevision: expectedRevision!, expectedIntentRevision: expectedIntentRevision!, reason: reason.trim() });
      if (!current()) return;
      const evidence = invoiceResultMessage(result); setMessage(evidence.message); setUnknown(!evidence.confirmed);
      await original.reload(); if (current()) await finance.reload(); if (current()) await onChanged();
    } catch (error) { if (current()) { setUnknown(true); setMessage(safeOperationError(error)); await original.reload(); if (current()) await finance.reload(); } }
    finally { if (current()) { lock.current = false; setBusy(false); } }
  };
  if (!data || data.business !== 'MALL' || !orderId) return null;
  return <div className="space-y-3 rounded-lg border p-3">
    <h4 className="font-medium">原商城發票處理</h4>
    <p>只核對原發票識別、商家與原票面；未知只查原結果，查無不代表未送出。</p>
    <RecoverableSection resourceLabel="原發票處理條件" phase={finance.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={finance.hasConfirmedData} failureKind={finance.failureKind || original.failureKind} pending={finance.pending || original.pending} onRetryRead={async () => { await original.reload(); await finance.reload(); }} resetKey={finance.fullKey}>
      {issued ? <p>已有原結果，不得再次開票。</p> : lookupOnly ? <AdminActionBar><Button busy={busy} onClick={() => void act(true)}>核對原發票結果</Button></AdminActionBar> : retryable ? <div className="space-y-3"><p><UiText id="copy.5a746563b1deedf926fa" fallback={"服務已確認此原意圖可同 key 受控重送；不變更商家、票面或金額。"} /></p><Textarea aria-label="原發票同 key 重送原因" maxLength={1000} value={reason} disabled={busy || unknown} onChange={e => { setReason(e.target.value); setConfirmation(false); }} /><label className="flex gap-2"><input type="checkbox" checked={ack} disabled={busy || unknown} onChange={e => { setAck(e.target.checked); setConfirmation(false); }} /><UiText id="copy.cabd0381ae45269f7eb1" fallback={"已核對原資料與可靠未送出／拒絕條件"} /></label><AdminActionBar>{confirmation ? <><p><UiText id="copy.260484d8487b2fc46ca5" fallback={"再次確認：只送出這筆原發票申請。"} /></p><Button busy={busy} disabled={!reason.trim() || !ack} onClick={() => void act(false)}><UiText id="copy.63d9c22df192ca2387be" fallback={"確認同 key 重送原申請"} /></Button></> : <Button disabled={!reason.trim() || !ack || busy} onClick={() => setConfirmation(true)}>核對後同 key 重送</Button>}</AdminActionBar></div> : <p><UiText id="copy.9f5f5edfb5d4d7cbc27c" fallback={"目前沒有可安全重送條件，保持封閉並核對／交接；未配號不代表未送出。"} /></p>}
    </RecoverableSection>
    {unknown && <p role="alert">原發票結果尚未確認，禁止再次重送；只有原意圖為未知時可查詢原結果。</p>}
    {message && <p role="status">{message}</p>}
  </div>;
}
