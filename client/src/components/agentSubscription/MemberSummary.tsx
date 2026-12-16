import { UiText } from "@/components/UiText";
import { trpc } from '@/lib/trpc';
import { useWHRead, useWHSession } from '@/lib/v402WH/useWHRead';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from 'wouter';
import { readNewClientFeatures } from '@shared/newClientFeatures';
import { starBossQualification } from "@/lib/starBossPresentation";
import { dateText, memberPointsNotice, pointsText } from './model';
import type { AgentStatusDTO } from '@shared/agentSubscription';

export function OrdinaryPointsText({ value }: { value?: { availablePoints: string | null; walletExists: boolean; unit: string } }) {
  const text = value?.unit === 'POINTS' && value.walletExists && typeof value.availablePoints === 'string' && /^\d+(?:\.\d+)?$/.test(value.availablePoints) ? value.availablePoints.split('.')[0].replace(/^0+(?=\d)/, '') + ' 點' : '待確認';
  return <span>{text}</span>;
}
export function MemberSummaryContent({ status, ordinary, pointsEnabled, agentEnabled, invitation = false }: { status?: AgentStatusDTO; ordinary?: { availablePoints: string | null; walletExists: boolean; unit: string }; pointsEnabled: boolean; agentEnabled: boolean; invitation?: boolean }) {
  const balances = status?.memberPoints ?? status?.rewardPoints;
  const period = status?.activePeriod ?? status?.periods?.at(-1);
  const qualification = starBossQualification(status).label;
  return <Card className={invitation ? "invitation-summary" : "mb-5 border-amber-200 bg-amber-50/50"}><CardHeader className="pb-3"><CardTitle className="text-lg">{invitation ? '積分摘要' : `會員積分${agentEnabled ? '與星星老闆' : ''}`}</CardTitle></CardHeader><CardContent className="space-y-3">
    {agentEnabled ? <><p className="font-medium">{qualification}・到期日：{dateText(period?.endAt)}</p><dl className="grid gap-3 sm:grid-cols-3">{[['可用會員積分', balances?.availablePoints], ['具可提領來源的可用積分', status?.settlementPolicy === 'B_ELIGIBLE_SOURCES' ? balances?.withdrawablePoints : null], ['凍結積分', balances?.frozenPoints]].map(([label, value]) => <div key={String(label)}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-bold">{pointsText(value as number | null | undefined)}</dd></div>)}</dl></> : <p>普通／活動可用積分：<OrdinaryPointsText value={ordinary} />（非星星老闆合計）</p>}
    <p className="text-sm leading-6 text-muted-foreground">{memberPointsNotice}</p><div className="flex flex-wrap gap-3">{pointsEnabled && <Link href="/dashboard/shipments" className="font-medium underline">我的集運單／運費折抵</Link>}{agentEnabled && !invitation && <Link href="/dashboard/referral" className="font-medium underline">邀請好友與積分</Link>}</div>
    {!pointsEnabled && <p className="text-sm text-muted-foreground"><UiText id="copy.4e65c51c3fdfa48ea506" fallback={"運費積分服務尚未確認開放，不能在此折抵。"} /></p>}
  </CardContent></Card>;
}
/** No wallet.my: all requests are pure reads; account+epoch fencing drops late data. */
export function MemberSummary({ invitation = false }: { invitation?: boolean }) {
  const scope = useWHSession(), utils = trpc.useUtils();
  const featureQuery = trpc.public.clientFeatures.useQuery(undefined, { retry: false });
  const raw = featureQuery.isError ? undefined : featureQuery.data;
  const agentEnabled = readNewClientFeatures(raw).agentSubscriptionEnabled;
  const pointsEnabled = raw?.pointsEnabled === true;
  const status = useWHRead('member-summary-agent', () => utils.client.agentSubscriptions.getMyStatus.query(), !!scope.accountId && agentEnabled);
  const ordinary = useWHRead('member-summary-ordinary', () => utils.client.wallet.points.query(), !!scope.accountId && pointsEnabled && !agentEnabled);
  if (!agentEnabled && !pointsEnabled && !invitation) return null;
  return <MemberSummaryContent invitation={invitation} agentEnabled={agentEnabled} pointsEnabled={pointsEnabled} status={status.pending || status.failureKind ? undefined : status.value} ordinary={ordinary.pending || ordinary.failureKind ? undefined : ordinary.value} />;
}
