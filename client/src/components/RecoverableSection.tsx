import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button } from './ui/button';
import { recoveryMessage, type FailureKind } from '@/lib/operationFeedback';
import { getWebSession, isCurrentWebSession, subscribeWebSession } from '@/lib/v402W0/session';
export interface RecoverableSectionProps {
  phase: 'initial' | 'refresh' | 'page' | 'ready'; hasConfirmedData: boolean; failureKind?: FailureKind | null;
  resourceLabel?: string; pending?: boolean; onRetryRead: () => void | Promise<unknown>; onBack?: () => void;
  onContact?: () => void; children: ReactNode; className?: string; resetKey?: string | number;
}
/** Parent must pass only current-scope data. Retry callbacks are GET/query/refetch only, never a mutation. */
export function RecoverableSection(props: RecoverableSectionProps) {
  const scope = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  return <RecoverableDisplay key={`${scope.epoch}:${props.resetKey ?? ''}`} {...props} />;
}
function RecoverableDisplay({ phase, hasConfirmedData, failureKind, resourceLabel = '資料', pending = false, onRetryRead, onBack, onContact, children, className = '' }: RecoverableSectionProps) {
  const [retrying, setRetrying] = useState(false); const [retryFailed, setRetryFailed] = useState(false); const lock = useRef(false);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const renderedScope = getWebSession();
  const inaccessible = ['unauthenticated', 'forbidden', 'not_found'].includes(failureKind ?? '');
  const retain = hasConfirmedData && !inaccessible;
  const busy = pending || retrying;
  const retry = async () => {
    if (lock.current || busy || !alive.current || !isCurrentWebSession(renderedScope)) return; lock.current = true; setRetrying(true); setRetryFailed(false); const scope = renderedScope;
    try { await onRetryRead(); } catch { if (alive.current && isCurrentWebSession(scope)) setRetryFailed(true); }
    finally { lock.current = false; if (alive.current && isCurrentWebSession(scope)) setRetrying(false); }
  };
  return <section className={`space-y-3 text-sm leading-6 ${className}`} aria-label={resourceLabel} aria-busy={busy}>
    {busy && <p role="status">{phase === 'page' ? '正在載入後續資料…' : retain ? '正在更新，可繼續查看目前內容。' : `正在載入${resourceLabel}…`}</p>}
    {retain && children}
    {(failureKind || retryFailed) && <div role="alert" className="space-y-2 rounded-lg border bg-muted/20 p-3">
      <p>{recoveryMessage(failureKind ?? 'unavailable', retain ? phase === 'page' ? 'page' : 'refresh' : 'initial', resourceLabel)}</p>
      <div className="flex flex-wrap gap-2"><Button variant="outline" busy={busy} onClick={() => void retry()}>{phase === 'page' ? '重試載入更多' : '重新整理'}</Button>{onBack && <Button variant="ghost" onClick={onBack}>返回</Button>}{onContact && <Button variant="ghost" onClick={onContact}>聯絡客服</Button>}</div>
    </div>}
  </section>;
}
export default RecoverableSection;
