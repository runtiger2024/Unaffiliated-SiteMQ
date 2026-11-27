import { referralQualificationNotice, starBossQualification } from "@/lib/starBossPresentation";
import { useWHRead, useWHSession } from "@/lib/v402WH/useWHRead";
import { readNewClientFeatures } from "@shared/newClientFeatures";
import { useState, useMemo, useRef, useEffect } from "react";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import { validatedInvitationLink, invitationPointsLabel } from "@shared/referralInvitationPresentation";
import { Link } from "wouter";
import { FeatureHero, FeatureEmpty, FeatureDecoration } from "@/components/brand/FeatureArtwork";
import { MemberSummary } from "@/components/agentSubscription/MemberSummary";
import { ReadNotice } from "@/components/agentSubscription/Presentation";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { formatDate, formatDateShort } from "@/lib/format";
import { Copy, Share2, Users, UserCheck, RefreshCw } from "lucide-react";

export default function Referral() {
  const [inputCode, setInputCode] = useState("");
  const origin = useMemo(() => window.location.origin, []);
  const { user } = useAuth();
  const scope = useWHSession(), utils = trpc.useUtils();
  const featureQuery = trpc.public.clientFeatures.useQuery(undefined, { retry: false });
  const flags = readNewClientFeatures(featureQuery.isError ? null : featureQuery.data);
  const qualificationRead = useWHRead('referral-star-boss-qualification', () => utils.client.agentSubscriptions.getMyStatus.query(), !!scope.accountId && flags.agentSubscriptionEnabled);
  const status = !scope.accountId || !flags.agentSubscriptionEnabled || qualificationRead.pending || qualificationRead.failureKind ? null : qualificationRead.value;
  const qualifies = starBossQualification(status).active;
  const codeQuery = trpc.referral.getMyCode.useQuery();
  const linkQuery = trpc.referral.getShareLink.useQuery({ origin });
  const rewardsQuery = trpc.referral.myRewards.useQuery();
  const referrerQuery = trpc.referral.myReferrer.useQuery();
  const referredQuery = trpc.referral.myReferredUsers.useQuery();
  const configQuery = trpc.referral.getConfig.useQuery();
  const myCode = codeQuery.isError || codeQuery.isLoading ? undefined : codeQuery.data;
  const shareLink = linkQuery.isError || linkQuery.isLoading ? undefined : linkQuery.data;
  const rewards = rewardsQuery.isError || rewardsQuery.isLoading ? undefined : rewardsQuery.data;
  const myReferrer = referrerQuery.isError || referrerQuery.isLoading ? undefined : referrerQuery.data;
  const myReferredUsers = referredQuery.isError || referredQuery.isLoading ? undefined : referredQuery.data;
  const referralConfig = configQuery.isError || configQuery.isLoading ? undefined : configQuery.data;
  const isLoading = codeQuery.isLoading;
  const [bindingUnknown, setBindingUnknown] = useState(false);
  const [bindingConfirmed, setBindingConfirmed] = useState(false);
  const bindLock = useRef(false);
  const useCodeMutation = trpc.referral.useCode.useMutation({
    onSuccess: () => {
      bindLock.current = false;
      if (isCurrentWebSession(scope)) { setBindingConfirmed(true); toast.success("推薦關係已綁定，好友使用集運服務後依規則回饋積分。"); setInputCode(""); void utils.referral.myReferrer.invalidate(); }
    },
    onError: err => {
      bindLock.current = false;
      if (isCurrentWebSession(scope)) {
        const unknown = !err.data?.code || ["INTERNAL_SERVER_ERROR", "TIMEOUT"].includes(err.data.code);
        setBindingUnknown(unknown);
        toast.error(unknown ? "綁定結果待確認，請重新讀取介紹人，不要重複綁定。" : err.message);
      }
    },
  });
  const memberNo = myCode?.memberNo || user?.memberNo || "";
  const referralCode = myCode?.referralCode || memberNo;
  const invitationLink = shareLink?.code === referralCode ? validatedInvitationLink(shareLink.link, referralCode, origin) : null;
  const shareLock = useRef(false), live = useRef(false);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, [scope.accountId, scope.epoch]);
  const current = () => live.current && !!scope.accountId && user?.id === scope.accountId && isCurrentWebSession(scope);
  const handleCopyCode = async () => {
    if (!current() || shareLock.current || !referralCode || isLoading || codeQuery.isError) return;
    shareLock.current = true;
    try { await navigator.clipboard.writeText(referralCode); if (current()) toast.success("會員編號已複製到剪貼簿"); }
    catch { if (current()) toast.error("無法複製，請長按會員編號手動複製"); }
    finally { shareLock.current = false; }
  };
  const handleCopyLink = async () => {
    if (!current() || shareLock.current || !invitationLink) return;
    shareLock.current = true;
    try { await navigator.clipboard.writeText(invitationLink); if (current()) toast.success("邀請連結已複製到剪貼簿"); }
    catch { if (current()) toast.error("無法複製，請再試一次"); }
    finally { shareLock.current = false; }
  };
  const handleShare = async () => {
    if (!current() || shareLock.current || !invitationLink) return;
    if (!navigator.share) { await handleCopyLink(); return; }
    shareLock.current = true;
    try { await navigator.share({ title: "小跑豬物流 - 邀請好友", text: `使用我的會員編號 ${referralCode} 加入小跑豬物流，一起分享便利的集運服務。`, url: invitationLink }); }
    catch (error) { if (current() && !(error instanceof DOMException && error.name === "AbortError")) toast.error("分享未完成，您也可以複製邀請連結"); }
    finally { shareLock.current = false; }
  };
  const canBind = !!scope.accountId && myReferrer === null && referralConfig?.enableReferral === true && !bindingUnknown && !bindingConfirmed && !useCodeMutation.isPending;
  function bind() {
    if (!current() || !canBind || bindLock.current || !inputCode.trim()) return;
    bindLock.current = true;
    useCodeMutation.mutate({ code: inputCode.trim() });
  }
  function reload() { void codeQuery.refetch(); void linkQuery.refetch(); void rewardsQuery.refetch(); void referrerQuery.refetch(); void referredQuery.refetch(); void configQuery.refetch(); }

  return <UserDashboardLayout><div className="feature-page starboss-workspace space-y-6">
    <FeatureHero artwork={null} title="邀請好友・賺積分" description="分享便利的集運服務，好友核款且集運完成後依規則回饋整數積分。">
      <p role="status" className="font-semibold">{starBossQualification(status).label}</p>
    </FeatureHero>
    <div className="feature-two-column invitation-overview">
      <Card><CardContent>
        <div className="invitation-card-top"><div><h2 className="font-bold">我的會員編號</h2><p className="text-muted-foreground">即推薦碼</p></div><FeatureDecoration name="inviteBanner" /></div>
        <p className="text-muted-foreground">好友點連結註冊時會帶入您的會員編號；也能手動輸入會員編號綁定。</p>
        <p className="invitation-code font-mono" aria-live="polite">{isLoading ? "讀取中…" : codeQuery.isError || !referralCode ? "會員編號待確認" : referralCode}</p>
        <div className="invitation-actions">
          <Button onClick={handleCopyCode} disabled={!referralCode || isLoading || codeQuery.isError || !scope.accountId}><Copy aria-hidden="true" />複製會員編號</Button>
          <Button variant="outline" onClick={handleShare} disabled={!invitationLink || !scope.accountId}><Share2 aria-hidden="true" />分享給好友</Button>
          <Button variant="outline" onClick={handleCopyLink} disabled={!invitationLink || !scope.accountId}><Copy aria-hidden="true" />複製邀請連結</Button>
        </div>
        {!invitationLink && <p role="status" className="mt-3 text-muted-foreground">邀請連結待確認，確認前暫時無法分享。</p>}
      </CardContent></Card>
      <div className="space-y-4 invitation-summary"><MemberSummary invitation />
        <Card><CardHeader><CardTitle>積分折運費與提現</CardTitle></CardHeader><CardContent className="space-y-3">
          <p>{referralQualificationNotice(status)}</p>
          <div className="feature-actions">{flags.agentSubscriptionEnabled && <Link className="rounded-xl border border-[#9AB8D2] px-4 py-3 font-bold" href="/dashboard/agent-subscription">{qualifies ? "年費與續訂" : "申請星星老闆資格"}</Link>}{flags.agentLeaderboardEnabled && <Link className="underline" href="/dashboard/agent-rewards">排行榜與積分紀錄</Link>}{flags.agentWithdrawalEnabled && <Link className="underline" href="/dashboard/private-verification">提現本人資料</Link>}</div>
          {!flags.agentSubscriptionEnabled && <p className="text-muted-foreground">星星老闆資格申請目前尚未開放，已累積的積分與紀錄仍保留。</p>}
        </CardContent></Card>
      </div>
    </div>
    <div className="invitation-stats">{[
      ["已推薦好友", myReferredUsers?.length ?? (referredQuery.isLoading ? "讀取中…" : "待確認"), "已綁定的好友人數"],
      ["歷史累計回饋（非可用餘額）", invitationPointsLabel(myCode?.totalRewards), "累計紀錄不能當作可用餘額"],
      ["獎勵紀錄", rewards?.length ?? (rewardsQuery.isLoading ? "讀取中…" : "待確認"), "以逐筆入帳狀態為準"],
    ].map(([label, value, note]) => <Card key={String(label)}><CardContent><div><p className="invitation-stat-number">{value}</p><p className="font-medium">{label}</p></div><p className="text-muted-foreground">{note}</p></CardContent></Card>)}</div>
    <Card><CardHeader><CardTitle>介紹人</CardTitle></CardHeader><CardContent className="space-y-3">
      <p className="text-muted-foreground">每位會員只能綁定一次。註冊綁定不會立即贈點，後續使用集運服務後依規則回饋。</p>
      {myReferrer ? <div className="flex flex-wrap items-center gap-3"><UserCheck aria-hidden="true" /><p className="font-bold">{myReferrer.name || "好友"}{myReferrer.memberNo && <span className="ml-2 font-mono">({myReferrer.memberNo})</span>}</p><Badge variant="secondary">已綁定</Badge><p>已綁定，不再提供綁定表單。</p></div> : referrerQuery.isLoading ? <ReadNotice>正在讀取介紹人…</ReadNotice> : myReferrer === undefined ? <ReadNotice>介紹人資料待確認，暫時不能綁定。</ReadNotice> : <>
        {canBind ? <><label htmlFor="referral-member-code" className="block font-medium">輸入好友的會員編號</label><div className="invitation-bind-controls"><Input id="referral-member-code" placeholder="輸入會員編號" value={inputCode} onChange={e => setInputCode(e.target.value.toUpperCase())} className="font-mono" /><Button onClick={bind} disabled={!inputCode.trim() || !canBind}>確認使用</Button></div></> : <ReadNotice>{useCodeMutation.isPending ? "綁定處理中，請勿重複送出。" : bindingUnknown ? "綁定結果待確認，只重新讀取介紹人，不要重綁。" : bindingConfirmed ? "綁定已確認，正在核對介紹人資料；不再提供綁定表單。" : "邀請回饋尚未開放，可先分享會員編號與連結、查看歷史紀錄。"}</ReadNotice>}
      </>}
    </CardContent></Card>
    <Card className="invitation-rules"><CardHeader><CardTitle>邀請與回饋規則</CardTitle></CardHeader><CardContent className="space-y-4">
      <p>{referralQualificationNotice(status)}</p><p>1 點折 1 元，運費折抵上限 20%；待入帳、凍結與歷史累計都不是可用餘額。普通與歷史點永久只折運費，不追溯升級；到期保點，已受理案件仍保留辦理。</p>
      {referralConfig?.ordinaryRewardEnabled === false && <ReadNotice>一般邀請回饋尚未開放，可先分享會員編號與連結。</ReadNotice>}
      <ol className="grid grid-cols-1 md:grid-cols-3 gap-4">{[
        ["分享會員編號", "將您的會員編號或邀請連結分享給好友"],
        ["好友註冊使用", "點邀請連結註冊，或在邀請中心輸入您的會員編號；註冊與綁定不立即贈點"],
        ["核款且集運完成", "好友完成核款及集運服務後依規則回饋，積分可折運費；提現另需星星老闆資格"],
      ].map(([title, text], index) => <li key={title} className="space-y-2"><p className="font-bold text-[#205080]">{index + 1}・{title}</p><p>{text}</p></li>)}</ol>
      {referralConfig?.enableReferral === true && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-[#E6D7B3]"><div><p className="invitation-stat-number">{invitationPointsLabel(referralConfig.pointsPerShipment)}</p><p>每單回饋積分設定</p></div><div><p className="invitation-stat-number">{referralConfig.monthlyCapEnabled === false ? "未設上限" : invitationPointsLabel(referralConfig.maxMonthlyReferralPoints)}</p><p>每月推薦回饋積分上限</p></div><p className="sm:col-span-2 text-muted-foreground">註冊不立即贈點，完成服務後以入帳紀錄為準；設定值不代表功能已啟用。</p></div>}
    </CardContent></Card>
    <Card><CardHeader><CardTitle>推薦回饋紀錄</CardTitle></CardHeader><CardContent>
      {rewardsQuery.isLoading ? <ReadNotice>正在讀取推薦紀錄…</ReadNotice> : !rewards ? <ReadNotice>推薦紀錄暫時無法讀取，請稍後再試。</ReadNotice> : rewards.length === 0 ? <FeatureEmpty artwork="invite"><div className="text-muted-foreground"><p>尚無推薦紀錄</p><p>可先分享會員編號給好友。</p></div></FeatureEmpty> : <div className="space-y-3">{rewards.map((r: any) => <article key={r.id} className="invitation-record"><div><p className="font-medium">{r.rewardType === "signup" ? "歷史好友註冊紀錄" : r.rewardType === "first_shipment" ? "首次集運回饋" : "集運回饋"}{r.referredMemberNo && <span className="text-muted-foreground ml-1">({r.referredName} - {r.referredMemberNo})</span>}</p><p className="text-muted-foreground">{formatDate(r.createdAt)}</p></div><Badge variant={r.status === "credited" ? "default" : "secondary"}>{r.status === "credited" ? "已入帳" : r.status === "pending" ? "待入帳" : "已過期"}</Badge><strong>{invitationPointsLabel(r.points)} 點</strong></article>)}</div>}
    </CardContent></Card>
    <Card><CardHeader><CardTitle>我介紹的好友</CardTitle></CardHeader><CardContent>{referredQuery.isLoading ? <ReadNotice>正在讀取好友紀錄…</ReadNotice> : !myReferredUsers ? <ReadNotice>好友資料待確認。</ReadNotice> : !myReferredUsers.length ? <FeatureEmpty><p>目前尚無已綁定的好友。</p></FeatureEmpty> : <div className="space-y-3">{myReferredUsers.map((u: any) => <article key={u.id} className="invitation-record"><div className="flex items-center gap-3"><Users aria-hidden="true" /><div><p className="font-medium">{u.name || "用戶"}</p>{u.memberNo && <p className="font-mono text-muted-foreground">{u.memberNo}</p>}</div></div><p className="text-muted-foreground">{formatDateShort(u.createdAt)} 加入</p></article>)}</div>}</CardContent></Card>
    <Button className="w-full" variant="outline" disabled={codeQuery.isFetching || rewardsQuery.isFetching || referrerQuery.isFetching} onClick={reload}><RefreshCw aria-hidden="true" />重新讀取紀錄</Button>
  </div></UserDashboardLayout>;
}
