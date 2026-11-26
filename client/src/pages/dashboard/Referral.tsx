import { referralQualificationNotice, starBossQualification } from "@/lib/starBossPresentation";
import { useWHRead, useWHSession } from "@/lib/v402WH/useWHRead";
import { readNewClientFeatures } from "@shared/newClientFeatures";
import { useLanguage } from "@/contexts/LanguageContext";
import { useState, useMemo } from "react";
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
      toast.success("推薦碼已使用；是否獲得積分請以真入帳紀錄為準。普通會員推薦不給新點。");
      setInputCode("");
    },
    onError: err => toast.error(err.message),
  });

  const handleCopyCode = () => {
    const code = myCode?.referralCode || user?.memberNo;
    if (code) {
      navigator.clipboard.writeText(code);
      toast.success("會員編號已複製到剪貼簿");
    }
  };

  const handleCopyLink = () => {
    if (shareLink?.link) {
      navigator.clipboard.writeText(shareLink.link);
      toast.success("分享連結已複製到剪貼簿");
    }
  };

  const handleShare = async () => {
    const code = myCode?.referralCode || user?.memberNo;
    if (shareLink?.link && navigator.share) {
      try {
        await navigator.share({
          title: "小跑豬物流 - 邀請好友",
          text: `使用我的會員編號 ${code} 加入小跑豬物流，一起分享便利的集運服務。`,
          url: shareLink.link,
        });
      } catch {
        handleCopyLink();
      }
    } else {
      handleCopyLink();
    }
  };

  const memberNo = myCode?.memberNo || user?.memberNo || "";
  const referralCode = myCode?.referralCode || memberNo;

  return (
    <UserDashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">推薦好友</h1>
          <p className="text-muted-foreground mt-1">分享您的會員編號邀請好友加入；普通會員推薦不給新積分
          </p>
        </div>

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
                  分享會員編號或邀請連結；綁推薦關係不代表取得積分
                </p>
                <div className="flex items-center justify-center md:justify-start gap-3 mb-4">
                  <div className="bg-background border-2 border-primary/30 rounded-lg px-6 py-3">
                    <span className="text-3xl font-mono font-bold text-primary tracking-widest">
                      {isLoading ? "..." : referralCode}
                    </span>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleCopyCode} className="gap-1">
                    <Copy className="w-4 h-4" />
                    複製
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2 justify-center md:justify-start">
                  <Button onClick={handleShare} className="gap-2">
                    <Share2 className="w-4 h-4" />
                    分享給好友
                  </Button>
                  <Button variant="outline" onClick={handleCopyLink} className="gap-2">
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
                <p className="text-2xl font-bold">{myCode?.totalReferred ?? "待確認"}</p>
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
                <p className="text-2xl font-bold">{myCode?.totalRewards ?? "待確認"}</p>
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
              如果您是被好友推薦的，可輸入好友的會員編號綁定推薦關係。每位用戶僅能使用一次；普通會員推薦不給新點。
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
                disabled={!inputCode || useCodeMutation.isPending}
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
                  <p className="font-medium">好友輸入編號</p>
                  <p className="text-sm text-muted-foreground">好友在「推薦好友」頁面輸入您的會員編號</p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-4 rounded-lg bg-muted/50">
                <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold flex-shrink-0">3</div>
                <div>
                  <p className="font-medium">核對資格與紀錄</p>
                  <p className="text-sm text-muted-foreground">只有有效星星老闆推薦新用戶才可能取得推薦積分，以後端規則及真事件為準</p>
                </div>
              </div>
            </div>
            {/* 動態獎勵金額顯示（從管理後台讀取） */}
            {qualifies && referralConfig?.enableReferral === true && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t">
                <div className="text-center p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30">
                  <p className="text-2xl font-bold text-amber-600">{referralConfig.referrerPoints}</p>
                  <p className="text-xs text-muted-foreground mt-1">有效星星老闆推薦設定（非已入帳）</p>
                </div>
                <div className="text-center p-3 rounded-lg bg-green-50 dark:bg-green-950/30">
                  <p className="text-2xl font-bold text-green-600">{referralConfig.refereePoints}</p>
                  <p className="text-xs text-muted-foreground mt-1">符合條件新會員設定（非已入帳）</p>
                </div>
                <div className="text-center p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30">
                  <p className="text-2xl font-bold text-blue-600">{referralConfig.pointsPerShipment}</p>
                  <p className="text-xs text-muted-foreground mt-1">核定運費事件設定（非保證獎勵）</p>
                </div>
                <div className="text-center p-3 rounded-lg bg-purple-50 dark:bg-purple-950/30">
                  <p className="text-2xl font-bold text-purple-600">{referralConfig.maxMonthlyReferralPoints}</p>
                  <p className="text-xs text-muted-foreground mt-1">每月上限積分</p>
                </div>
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
            {!rewards ? <p role="status">推薦紀錄待確認，未知不是 0 筆。</p> : rewards.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <Users className="w-10 h-10 mx-auto mb-2 opacity-50" />
                <p>尚無推薦紀錄</p>
                <p className="text-sm">快分享會員編號給好友吧！</p>
              </div>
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
                      <span className="font-bold text-primary">+{Number(r.points)}</span>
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
