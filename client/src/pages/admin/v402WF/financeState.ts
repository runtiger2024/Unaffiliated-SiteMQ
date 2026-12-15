import { formatMoney } from "@/lib/money";
import { readOriginalReceipt } from "@/hooks/useAutomaticReconciliation";
import { failureKind, recoveryMessage, type SubmitState } from '@/lib/operationFeedback';
import { getWebSession, isCurrentWebSession, type WebSession } from '@/lib/v402W0/session';
import type { PaymentOperation } from '@shared/paymentProof';
import { saveFinancialLookup, loadFinancialLookup, clearFinancialLookup, type FinancialKind, type FinancialLookup } from './financialIndex';
export type { FinancialLookup } from './financialIndex';

export const safeOperationError = (error: unknown) => recoveryMessage(failureKind(error));
export function decimalLabel(value: unknown): string {
  if ((typeof value !== 'string' && typeof value !== 'number') || !/^-?\d+(?:\.\d+)?$/.test(String(value)) ) return '待財務核對';
  return `NT$ ${formatMoney(value)}`;
}
export function operationEvidence(value: unknown): value is { success: true; operation: PaymentOperation } {
  if (!value || typeof value !== 'object') return false;
  const row = value as { success?: unknown; operation?: PaymentOperation };
  const op = row.operation;
  return row.success === true && !!op && ['APPLIED', 'REPLAYED', 'ALREADY_SUBMITTED', 'ALREADY_REVIEWED', 'STATE_CHANGED'].includes(op.outcome) &&
    op.applied === (op.outcome === 'APPLIED') && ['VIEW', 'REFRESH', 'RESUBMIT', 'NONE'].includes(op.nextAction);
}
export function operationMessage(value: unknown, appliedLabel: string): string {
  if (!operationEvidence(value)) return '結果仍待確認，請先核對原紀錄，勿重複送出。';
  if (value.operation.outcome === 'APPLIED') return appliedLabel;
  if (value.operation.outcome === 'STATE_CHANGED') return '資料已更新，本次未變更，請重新讀取並再次核對。';
  if (value.operation.outcome === 'ALREADY_SUBMITTED') return '這筆款項已送出，本次未變更，請查看原憑證與最新狀態。';
  return '此筆已有處理結果，本次未新增變更，請查看最新紀錄。';
}
export function invoiceResultMessage(value: unknown): { confirmed: boolean; message: string } {
  const r = value as { success?: unknown; status?: unknown; invoiceNumber?: unknown } | null;
  const number = typeof r?.invoiceNumber === 'string' && /^[A-Z]{2}\d{8}$/.test(r.invoiceNumber);
  const confirmed = !!number && r?.success !== false && (r?.success === true || r?.status === 'ISSUED') && (r?.status === undefined || r.status === 'ISSUED' || r.status === 'issued');
  return { confirmed, message: confirmed ? `已確認原發票號碼：${r!.invoiceNumber}` : '狀態已更新，發票結果仍待確認；已核准款項不受影響。' };
}
export function newFinancialKey() { return globalThis.crypto.randomUUID(); }
/** Only a frozen original-key lookup. No payload, automatic retry or new operationResults kind. */
export function createFinancialAttempt(lookup: FinancialLookup, scope: WebSession = getWebSession(), current = () => isCurrentWebSession(scope)) {
  const original = Object.freeze({ ...lookup });
  let state: SubmitState = 'not_sent', alive = true, flight = false, turn = 0;
  const valid = () => alive && current();
  return {
    get state(): SubmitState { return valid() ? state : 'not_sent'; },
    get lookup() { return { ...original }; },
    dispatch() { if (!valid() || flight || state !== 'not_sent') return false; state = 'submitting'; flight = true; return true; },
    settle(value: unknown) { if (!valid() || state !== 'submitting') return false; flight = false; state = operationEvidence(value) ? 'succeeded' : 'unknown'; return true; },
    fail(error: unknown) { if (!valid() || state === 'succeeded') return false; flight = false; state = failureKind(error) === 'unavailable' ? 'unknown' : 'rejected'; return true; },
    async confirm(read: (input: FinancialLookup) => Promise<{ state: string; proofEventId?: number; eventType?: string }>) {
      if (!valid() || flight || state !== 'unknown') return false;
      flight = true; state = 'checking'; const ticket = ++turn;
      try { const receipt = await readOriginalReceipt(() => read({ ...original })); if (!valid() || ticket !== turn) return false;
        state = receipt?.state === 'confirmed' && receipt.eventType === original.eventType && Number.isSafeInteger(receipt.proofEventId) && receipt.proofEventId! > 0 ? 'succeeded' : 'unknown'; return state === 'succeeded';
      } catch { if (valid() && ticket === turn) state = 'unknown'; return false; }
      finally { if (ticket === turn) flight = false; }
    },
    invalidate() { alive = false; ++turn; flight = false; },
  };
}

export function retainedFinancialAttempt(kind: FinancialKind, id: number, scope: WebSession) {
  const lookup = loadFinancialLookup(kind, id, scope); if (!lookup) return null;
  const restored = createFinancialAttempt(lookup, scope); restored.dispatch(); restored.fail({}); return restored;
}
export function retainFinancialAttempt(kind: FinancialKind, id: number, scope: WebSession, attempt: ReturnType<typeof createFinancialAttempt>) { return attempt.lookup.id === id && saveFinancialLookup(kind, attempt.lookup, scope); }
export function releaseFinancialAttempt(kind: FinancialKind, id: number, scope: WebSession) { return clearFinancialLookup(kind, id, scope); }
