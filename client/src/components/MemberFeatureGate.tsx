import { UiText } from "@/components/UiText";
import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { trpc } from '@/lib/trpc';
import { readNewClientFeatures, type NewClientFeatureKey } from '@shared/newClientFeatures';
import UserDashboardLayout from './UserDashboardLayout';
import { FeatureHero, FeatureEmpty } from './brand/FeatureArtwork';

export function HiddenMemberFeature() {
  return <UserDashboardLayout><main className="feature-page space-y-5"><FeatureHero title="此服務目前未開放" description="開放狀態尚未確認時，不會提供申請或付款操作。" /><FeatureEmpty><p className="mb-4 leading-7"><UiText id="copy.b7b8317433073b55c640" fallback={"您仍可返回個人資料，查看目前可使用的會員服務。"} /></p><Link href="/dashboard/profile" className="inline-flex rounded-xl border-2 border-[#5A3817] bg-[#FEC0A2] px-4 py-3 font-medium focus-visible:ring-2">返回個人資料</Link></FeatureEmpty></main></UserDashboardLayout>;
}
export function MemberFeatureGate({ feature, children }: { feature: NewClientFeatureKey; children: ReactNode }) {
  const flags = trpc.public.clientFeatures.useQuery(undefined, { retry: false, refetchOnWindowFocus: true, staleTime: 0 });
  // Error and stale cached data never open a new feature.
  if (flags.isLoading || flags.isError || !readNewClientFeatures(flags.data)[feature]) return <HiddenMemberFeature />;
  return <>{children}</>;
}
