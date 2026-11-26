import { referralQualificationNotice, starBossQualification } from "@/lib/starBossPresentation";
import { useWHRead, useWHSession } from "@/lib/v402WH/useWHRead";
import { readNewClientFeatures } from "@shared/newClientFeatures";
import { useLanguage } from "@/contexts/LanguageContext";
import { useState, useMemo, useRef, useEffect } from "react";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import { validatedInvitationLink, invitationPointsLabel } from "@shared/referralInvitationPresentation";
import { Link } from "wouter";
import { FeatureHero, FeatureEmpty } from "@/components/brand/FeatureArtwork";
import { MemberSummary } from "@/components/agentSubscription/MemberSummary";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";
import {
  Gift, Copy, Share2, Users, Coins,
  IdCard, Sparkles, UserCheck, UserPlus,
} from "lucide-react";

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

  const { data: myCode, isLoading } = trpc.referral.getMyCode.useQuery();
  const { data: shareLink } = trpc.referral.getShareLink.useQuery({ origin });
  const { data: rewards } = trpc.referral.myRewards.useQuery();
  const { data: myReferrer } = trpc.referral.myReferrer.useQuery();
  const { data: myReferredUsers } = trpc.referral.myReferredUsers.useQuery();
  // 推薦獎勵規則設定（從管理後台動態讀取）
  const { data: referralConfig } = trpc.referral.getConfig.useQuery();

  const useCodeMutation = trpc.referral.useCode.useMutation({
    onSuccess: data => {
      if (isCurrentWebSession(scope)) { toast.success("推薦關係已綁定，好友使用集運服務後依規則回饋積分。"); setInputCode(""); void utils.referral.myReferrer.invalidate(); }
    },
    onError: err => { if (isCurrentWebSession(scope)) toast.error(err.message); },
  });

  const memberNo = myCode?.memberNo || user?.memberNo || "";
  const referralCode = myCode?.referralCode || memberNo;
  const invitationLink = shareLink?.code === referralCode ? validatedInvitationLink(shareLink.link, referralCode, origin) : null;
  const shareLock = useRef(false), live = useRef(false);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, [scope.accountId, scope.epoch]);
  const current = () => live.current && !!scope.accountId && user?.id === scope.accountId && isCurrentWebSession(scope);
  const handleCopyCode = async () => {
    if (!current() || shareLock.current || !referralCode || isLoading) return;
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
    try { await navigator.share({title: "小跑豬物流 - 邀請好友", text: `使用我的會員編號 ${referralCode} 加入小跑豬物流，一起分享便利的集運服務。`, url: invitationLink}); }
    catch (error) { if (current() && !(error instanceof DOMException && error.name === "AbortError")) toast.error("分享未完成，您也可以複製邀請連結"); }
    finally { shareLock.current = false; }
  };

  return (
    <UserDashboardLayout>
      <div className="feature-page space-y-6">
        <FeatureHero artwork="inviteBanner" title="邀請好友・賺積分" description="分享會員編號或邀請連結，好友註冊並使用集運服務後，依規則回饋積分。一般會員也能賺積分折運費。" />
        <MemberSummary />
        <Card className="bg-[#FFF8D5]"><CardHeader><CardTitle>積分折運費與提現</CardTitle></CardHeader><CardContent className="space-y-4"><p>{referralQualificationNotice(status)}</p><div className="flex flex-wrap gap-3">{flags.agentSubscriptionEnabled && <Link className="rounded-xl border-2 border-[#DBC2A2] bg-white px-4 py-3 font-bold" href="/dashboard/agent-subscription">{qualifies ? "年費與續訂" : "申請星星老闆資格"}</Link>}{flags.agentLeaderboardEnabled && <Link className="rounded-xl border-2 border-[#DBC2A2] bg-white px-4 py-3 font-bold" href="/dashboard/agent-rewards">排行榜與積分紀錄</Link>}{flags.agentWithdrawalEnabled && <Link className="rounded-xl border-2 border-[#DBC2A2] bg-white px-4 py-3 font-bold" href="/dashboard/private-verification">提現本人資料</Link>}</div>{!flags.agentSubscriptionEnabled && <p className="text-sm text-muted-foreground">星星老闆資格申請目前尚未開放，已累積的積分與紀錄仍保留。</p>}</CardContent></Card>

        {/* 我的介紹人 */}
        {myReferrer && (
          <Card className="border-green-200 bg-green-50/50 dark:bg-green-950/20 dark:border-green-800">
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-green-100 dark:bg-green-900 flex items-center justify-center flex-shrink-0">
                  <UserCheck className="w-5 h-5 text-green-600 dark:text-green-400" />
                </div>
                <div>
                  <p className="text-sm font-medium text-green-800 dark:text-green-300">您是由以下好友介紹加入的</p>
                  <p className="text-base font-bold text-green-900 dark:text-green-200">
                    {myReferrer.name || "好友"}
                    {myReferrer.memberNo && (
                      <span className="ml-2 text-sm font-mono text-green-700 dark:text-green-400">({myReferrer.memberNo})</span>
                    )}
                  </p>
                </div>
                <Badge variant="outline" className="ml-auto border-green-400 text-green-700 dark:text-green-400">介紹人</Badge>
              </div>
            </CardContent>
          </Card>
        )}

        {/* 會員編號 + 推薦碼 */}
        <Card className="border-primary/20 bg-gradient-to-br from-primary/5 to-primary/10">
          <CardContent className="p-6">
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="flex-shrink-0">
                <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center">
                  <IdCard className="w-10 h-10 text-primary" />
                </div>
              </div>
              <div className="flex-1 text-center md:text-left">
                <div className="flex items-center justify-center md:justify-start gap-2 mb-1">
                  <h2 className="text-lg font-semibold">我的會員編號</h2>
                  <Badge variant="outline" className="text-xs">即推薦碼</Badge>
                </div>
                <p className="text-sm text-muted-foreground mb-3">
                  好友點連結註冊時會帶入您的會員編號；也能手動輸入會員編號綁定
                </p>
                <div className="flex items-center justify-center md:justify-start gap-3 mb-4">
                  <div className="bg-background border-2 border-primary/30 rounded-lg px-6 py-3">
                    <span className="text-3xl font-mono font-bold text-primary tracking-widest">
                      {isLoading ? "..." : referralCode}
                    </span>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleCopyCode} disabled={!referralCode || isLoading || !scope.accountId} className="gap-1">
                    <Copy className="w-4 h-4" />
                    複製
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2 justify-center md:justify-start">
                  <Button onClick={handleShare} disabled={!invitationLink || !scope.accountId} className="gap-2">
                    <Share2 className="w-4 h-4" />
                    分享給好友
                  </Button>
                  <Button variant="outline" onClick={handleCopyLink} disabled={!invitationLink || !scope.accountId} className="gap-2">
                    <Copy className="w-4 h-4" />
                    複製邀請連結
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 統計 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardContent className="p-5 flex items-center gap-4">
              <div className="w-12 h-12 rounded-lg bg-blue-100 flex items-center justify-center">
                <Users className="w-6 h-6 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{myReferredUsers?.length ?? "待確認"}</p>
                <p className="text-sm text-muted-foreground">已推薦好友</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5 flex items-center gap-4">
              <div className="w-12 h-12 rounded-lg bg-amber-100 flex items-center justify-center">
                <Coins className="w-6 h-6 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{invitationPointsLabel(myCode?.totalRewards)}</p>
                <p className="text-sm text-muted-foreground">歷史累計回饋（非可用餘額）</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5 flex items-center gap-4">
              <div className="w-12 h-12 rounded-lg bg-green-100 flex items-center justify-center">
                <Gift className="w-6 h-6 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{rewards?.length ?? "待確認"}</p>
                <p className="text-sm text-muted-foreground">獎勵紀錄</p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* 我介紹的好友列表 */}
        {myReferredUsers && myReferredUsers.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-primary" />
                我介紹的好友
                <Badge variant="secondary" className="ml-auto">{myReferredUsers.length} 人</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {myReferredUsers.map((u: any) => (
                  <div key={u.id} className="flex items-center justify-between p-3 rounded-lg border bg-muted/30">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                        <Users className="w-4 h-4 text-primary" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">{u.name || "用戶"}</p>
                        {u.memberNo && (
                          <p className="text-xs text-muted-foreground font-mono">{u.memberNo}</p>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formatDateShort(u.createdAt)} 加入
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* 使用推薦碼 */}
        {!myReferrer && (<Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-primary" />
              輸入好友的會員編號
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-3">
              輸入好友的會員編號綁定推薦關係，每位會員只能綁定一次。註冊綁定不會立即贈點，後續使用集運服務後依規則回饋。
              </p>
            <div className="flex gap-2 max-w-md">
              <Input
                placeholder="輸入會員編號，例如 RP1079241"
                value={inputCode}
                onChange={e => setInputCode(e.target.value.toUpperCase())}
                className="font-mono"
              />
              <Button
                onClick={() => useCodeMutation.mutate({ code: inputCode })}
                disabled={!inputCode || useCodeMutation.isPending || referralConfig?.enableReferral !== true}
              >
                {useCodeMutation.isPending ? "處理中..." : "確認使用"}
              </Button>
            </div>
          </CardContent>
        </Card>)}

        {/* 獎勵規則 */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">推薦獎勵規則</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4"><p role="status" className="rounded-lg bg-amber-50 p-3 text-sm">{referralQualificationNotice(status)}</p>
            {referralConfig?.ordinaryRewardEnabled === false && <p role="status" className="text-sm text-muted-foreground">一般邀請回饋尚未開放，可先分享會員編號與連結。</p>}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="flex items-start gap-3 p-4 rounded-lg bg-muted/50">
                <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold flex-shrink-0">1</div>
                <div>
                  <p className="font-medium">分享會員編號</p>
                  <p className="text-sm text-muted-foreground">將您的會員編號或邀請連結分享給好友</p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-4 rounded-lg bg-muted/50">
                <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold flex-shrink-0">2</div>
                <div>
                  <p className="font-medium">好友註冊使用</p>
                  <p className="text-sm text-muted-foreground">點邀請連結註冊，或在邀請中心輸入您的會員編號</p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-4 rounded-lg bg-muted/50">
                <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold flex-shrink-0">3</div>
                <div>
                  <p className="font-medium">獲得積分折運費</p>
                  <p className="text-sm text-muted-foreground">好友完成核款及集運服務後依規則回饋，積分可折運費；提現另需星星老闆資格</p>
                </div>
              </div>
            </div>
            {/* 動態獎勵金額顯示（從管理後台讀取） */}
            {referralConfig?.enableReferral === true && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t">
                <div className="text-center p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30">
                  <p className="text-2xl font-bold text-blue-600">{invitationPointsLabel(referralConfig.pointsPerShipment)}</p>
                  <p className="text-sm text-muted-foreground mt-1">每單回饋積分設定</p>
                </div>
                <div className="text-center p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30">
                  <p className="text-2xl font-bold text-amber-600">{referralConfig.monthlyCapEnabled === false ? "未設上限" : invitationPointsLabel(referralConfig.maxMonthlyReferralPoints)}</p>
                  <p className="text-sm text-muted-foreground mt-1">每月推薦回饋積分上限</p>
                </div>
                <p className="sm:col-span-2 text-sm text-muted-foreground">註冊不立即贈點，完成服務後以入帳紀錄為準；設定值不代表功能已啟用。</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 推薦紀錄 */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">推薦獎勵紀錄</CardTitle>
          </CardHeader>
          <CardContent>
            {!rewards ? <p role="status">推薦紀錄暫時無法讀取，請稍後再試。</p> : rewards.length === 0 ? (
              <FeatureEmpty><div className="text-muted-foreground">
                <p>尚無推薦紀錄</p>
                <p className="text-sm">快分享會員編號給好友吧！</p>
              </div></FeatureEmpty>
            ) : (
              <div className="space-y-3">
                {rewards.map((r: any) => (
                  <div key={r.id} className="flex items-center justify-between p-3 rounded-lg border">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                        <Gift className="w-4 h-4 text-primary" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">
                          {r.rewardType === "signup" ? "好友註冊獎勵" :
                           r.rewardType === "first_shipment" ? "首次集運獎勵" : "集運獎勵"}
                          {r.referredMemberNo && (
                            <span className="text-muted-foreground ml-1">
                              ({r.referredName} - {r.referredMemberNo})
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(r.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={r.status === "credited" ? "default" : "secondary"}>
                        {r.status === "credited" ? "已入帳" : r.status === "pending" ? "待入帳" : "已過期"}
                      </Badge>
                      <span className="font-bold text-primary">+{invitationPointsLabel(r.points)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </UserDashboardLayout>
  );
}
