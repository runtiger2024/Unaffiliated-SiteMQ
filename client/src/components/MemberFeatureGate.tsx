import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { trpc } from '@/lib/trpc';
import { readNewClientFeatures, type NewClientFeatureKey } from '@shared/newClientFeatures';
import UserDashboardLayout from './UserDashboardLayout';

export function HiddenMemberFeature() {
  return <UserDashboardLayout><section className="rounded-2xl border bg-card p-5 space-y-3"><h1 className="text-lg font-bold">此服務目前未開放</h1><Link href="/dashboard/profile" className="inline-flex rounded-lg border px-4 py-2 font-medium focus-visible:ring-2">返回個人資料</Link></section></UserDashboardLayout>;
}
export function MemberFeatureGate({ feature, children }: { feature: NewClientFeatureKey; children: ReactNode }) {
  const flags = trpc.public.clientFeatures.useQuery(undefined, { retry: false, refetchOnWindowFocus: true, staleTime: 0 });
  // Error and stale cached data never open a new feature.
  if (flags.isLoading || flags.isError || !readNewClientFeatures(flags.data)[feature]) return <HiddenMemberFeature />;
  return <>{children}</>;
}
