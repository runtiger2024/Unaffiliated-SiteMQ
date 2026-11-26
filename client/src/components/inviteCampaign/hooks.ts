import { useEffect, useRef, useState } from 'react';
import type { createTRPCReact } from '@trpc/react-query';
import type { router } from '../../../../server/_core/trpc';
import type { createInviteCampaignRouter } from '../../../../server/routers/inviteCampaign';
import { campaignReceiptInput } from '@shared/inviteCampaign';
import { trpc } from '@/lib/trpc';
/** Reuses the existing authenticated provider; integrator mounts this exact namespace. */
type CampaignRoot = ReturnType<typeof router<{ inviteCampaign: ReturnType<typeof createInviteCampaignRouter> }>>;
export const campaignTrpc = trpc as unknown as ReturnType<typeof createTRPCReact<CampaignRoot>>;
export const campaignQueryOptions = { retry: false as const, refetchOnWindowFocus: false };
export const campaignOperationKey = () => crypto.randomUUID().replace(/-/g, '');
type PendingOperation = { operationKey: string; kind: 'CONFIG' | 'BIND' | 'CLAIM' | 'EVENT' | 'RISK' | 'REVIEW' | 'BATCH' | 'RESULT' };
const unknownStorage: PendingOperation = { operationKey: 'storage-unknown', kind: 'CLAIM' };
function readPending(storageKey: string): PendingOperation | null {
  const raw = localStorage.getItem(storageKey);
  if (raw === null) return null;
  const value = campaignReceiptInput.parse(JSON.parse(raw));
  if (value.kind === 'CONSUME') throw new Error('Not an invite UI operation');
  return { operationKey: value.operationKey, kind: value.kind };
}
/** A later tab/session identity is never erased by an old completion. */
function clearMatchingPending(storageKey: string, operation: PendingOperation) {
  const stored = readPending(storageKey);
  if (!stored || stored.operationKey !== operation.operationKey || stored.kind !== operation.kind) throw new Error('Pending identity changed');
  localStorage.removeItem(storageKey);
  if (localStorage.getItem(storageKey) !== null) throw new Error('Pending identity not removed');
}
export function useCampaignOperation(accountId: number) {
  const storageKey = `invite-campaign-operation:${accountId}`;
  const [pending, setPending] = useState<PendingOperation | null>(() => { try { return readPending(storageKey); } catch { return unknownStorage; } });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const alive = useRef(true), flight = useRef(false);
  const query = campaignTrpc.inviteCampaign.getOperationReceipt.useQuery(pending ?? { operationKey: 'not-sent-key', kind: 'CLAIM' }, { ...campaignQueryOptions, enabled: false });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function send<T>(kind: PendingOperation['kind'], key: string, fn: () => Promise<{ state: 'CONFIRMED'; operationKey: string; result: T }>): Promise<T | null> {
    if (!alive.current || pending || busy || flight.current) return null;
    flight.current = true;
    const operation = { operationKey: key, kind };
    try { localStorage.setItem(storageKey, JSON.stringify(operation)); }
    catch { flight.current = false; setError('無法保存操作識別，未送出'); return null; }
    setPending(operation); setBusy(true); setError('');
    try {
      const result = await fn();
      if (!alive.current) return null;
      if (result.state !== 'CONFIRMED' || result.operationKey !== key) throw new Error('Original result unknown');
      clearMatchingPending(storageKey, operation);
      setPending(null);
      return result.result;
    } catch {
      if (alive.current) setError('原操作尚未確認。請查原收據，不要重送或更換識別。');
      return null;
    } finally { flight.current = false; if (alive.current) setBusy(false); }
  }
  async function recover() {
    if (!alive.current || !pending || busy || flight.current) return;
    flight.current = true; setBusy(true);
    try {
      const result = await query.refetch();
      if (!alive.current) return;
      if (!result.error && result.data?.state === 'CONFIRMED' && result.data.operationKey === pending.operationKey) {
        clearMatchingPending(storageKey, pending);
        setPending(null); setError('已確認原操作；請重新讀取資料');
      } else setError('結果仍待確認，不會自動重送或更換原識別');
    } catch { if (alive.current) setError('收據目前未知，保留原識別'); }
    finally { flight.current = false; if (alive.current) setBusy(false); }
  }
  return { send, recover, pending, busy, locked: !!pending || busy, error };
}
