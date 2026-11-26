import { trpc } from '@/lib/trpc';
import { useWHRead } from '@/lib/v402WH/useWHRead';
import { useEffect } from 'react';
export function pendingLabel(counts: { applications: number; proofs: number; total: number } | null | undefined): string | null {
  if (!counts || ![counts.applications, counts.proofs, counts.total].every(n => Number.isSafeInteger(n) && n >= 0) || counts.total !== counts.applications + counts.proofs) return null;
  return counts.total === 0 ? '' : counts.total > 99 ? '99+' : String(counts.total);
}
export function AgentPendingBadge({ collapsed = false }: { collapsed?: boolean }) {
  const utils = trpc.useUtils();
  const read = useWHRead('agent-subscription-pending-badge', () => utils.client.agentSubscriptions.adminPendingCount.query());
  useEffect(() => { const timer = setInterval(() => { void read.reload(); }, 30000); return () => clearInterval(timer); }, [read.reload]);
  const label = pendingLabel(read.pending || read.failureKind ? undefined : read.value);
  if (!label) return label === null ? <span className="sr-only">星星老闆待審數待確認</span> : null;
  return <span aria-label={`星星老闆待審 ${label} 筆`} className={collapsed ? 'absolute right-0 top-0 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground' : 'flex h-5 min-w-[20px] items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-bold text-destructive-foreground'}>{label}</span>;
}
