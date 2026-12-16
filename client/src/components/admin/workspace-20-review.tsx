import type { ReactNode } from 'react';
import { AdminWorkSections } from './AdminWorkspaces';
import type { SubmitState } from '@/lib/operationFeedback';

export type TransferReviewWork = 'proof' | 'check' | 'review' | 'result' | 'history';
export type TransferWorkspaceState = { dirty: boolean; blocked: boolean };
export const EMPTY_TRANSFER_WORKSPACE: TransferWorkspaceState = { dirty: false, blocked: false };

export function transferWorkspaceState(state: SubmitState, hasDraft: boolean): TransferWorkspaceState {
  return { dirty: state === 'not_sent' && hasDraft, blocked: ['submitting', 'checking', 'unknown'].includes(state) };
}

export function transferProofUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : null; } catch { return null; }
}

export function TransferReviewSections({ active, onSelect, proof, check, review, result, history }: {
  active: TransferReviewWork;
  onSelect: (work: TransferReviewWork) => void;
  proof: ReactNode;
  check: ReactNode;
  review: ReactNode;
  result: ReactNode;
  history: ReactNode;
}) {
  return <AdminWorkSections active={active} label="本案核對工作" onSelect={id => onSelect(id as TransferReviewWork)} sections={[
    { id: 'proof', label: '1 看憑證', content: proof },
    { id: 'check', label: '2 核對金額', content: check },
    { id: 'review', label: '3 核准或退回', content: review },
    { id: 'result', label: '4 看結果', content: result },
    { id: 'history', label: '歷史紀錄', content: history },
  ]} />;
}

export function TransferCaseSummary({ record, member, amount, status, children }: {
  record: ReactNode; member: ReactNode; amount: ReactNode; status: ReactNode; children?: ReactNode;
}) {
  return <div className="space-y-2 rounded-lg border bg-background p-4" aria-label="本案摘要">
    <p className="font-semibold break-words">{record}</p>
    <div className="flex flex-wrap gap-x-6 gap-y-2"><p>會員：{member}</p><p>{amount}</p><p>目前狀態：{status}</p></div>
    {children}
  </div>;
}
