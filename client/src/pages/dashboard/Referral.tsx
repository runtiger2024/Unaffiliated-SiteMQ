import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Gift, Copy, Share2, Users, Coins, ArrowRight,
  QrCode, CheckCircle2, Clock,
} from "lucide-react";
import { format } from "date-fns";

export default function Referral() {
  const [inputCode, setInputCode] = useState("");
  const origin = useMemo(() => window.location.origin, []);

  const { data: myCode, isLoading } = trpc.referral.getMyCode.useQuery();
  const { data: shareLink } = trpc.referral.getShareLink.useQuery({ origin });
  const { data: rewards } = trpc.referral.myRewards.useQuery();

  const useCodeMutation = trpc.referral.useCode.useMutation({
    onSuccess: (data) => {
      toast.success(`推薦碼使用成功！獲得 ${data.pointsEarned} 積分`);
      setInputCode("");
    },
    onError: (err) => toast.error(err.message),
  });

  const handleCopyCode = () => {
    if (myCode?.referralCode) {
      navigator.clipboard.writeText(myCode.referralCode);
      toast.success("推薦碼已複製到剪貼簿");
    }
  };

  const handleCopyLink = () => {
    if (shareLink?.link) {
      navigator.clipboard.writeText(shareLink.link);
      toast.success("分享連結已複製到剪貼簿");
    }
  };

  const handleShare = async () => {
    if (shareLink?.link && navigator.share) {
      try {
        await navigator.share({
          title: "小跑豬物流 - 邀請好友",
          text: `使用我的推薦碼 ${myCode?.referralCode} 加入小跑豬物流，雙方都能獲得積分獎勵！`,
          url: shareLink.link,
        });
      } catch {
        handleCopyLink();
      }
    } else {
      handleCopyLink();
    }
  };

  return (
    <UserDashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">推薦好友</h1>
          <p className="text-muted-foreground mt-1">邀請好友加入，雙方都能獲得積分獎勵</p>
        </div>

        {/* 我的推薦碼 */}
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="p-6">
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="flex-shrink-0">
                <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center">
                  <Gift className="w-10 h-10 text-primary" />
                </div>
              </div>
              <div className="flex-1 text-center md:text-left">
                <h2 className="text-lg font-semibold mb-1">我的推薦碼</h2>
                <div className="flex items-center justify-center md:justify-start gap-3 mb-3">
                  <span className="text-3xl font-mono font-bold text-primary tracking-wider">
                    {isLoading ? "..." : myCode?.referralCode || "生成中"}
                  </span>
                  <Button variant="outline" size="sm" onClick={handleCopyCode}>
                    <Copy className="w-4 h-4" />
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
                <p className="text-2xl font-bold">{myCode?.totalReferred || 0}</p>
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
                <p className="text-2xl font-bold">{myCode?.totalRewards || 0}</p>
                <p className="text-sm text-muted-foreground">累計獲得積分</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5 flex items-center gap-4">
              <div className="w-12 h-12 rounded-lg bg-green-100 flex items-center justify-center">
                <Gift className="w-6 h-6 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{rewards?.length || 0}</p>
                <p className="text-sm text-muted-foreground">獎勵紀錄</p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* 使用推薦碼 */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">使用推薦碼</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-3">
              如果您是被好友推薦的，請輸入推薦碼以獲得積分獎勵（每位用戶僅能使用一次）
            </p>
            <div className="flex gap-2 max-w-md">
              <Input
                placeholder="輸入推薦碼..."
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                className="font-mono"
              />
              <Button
                onClick={() => useCodeMutation.mutate({ code: inputCode })}
                disabled={!inputCode || useCodeMutation.isPending}
              >
                {useCodeMutation.isPending ? "處理中..." : "使用"}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* 獎勵規則 */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">獎勵規則</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="flex items-start gap-3 p-4 rounded-lg bg-muted/50">
                <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold flex-shrink-0">1</div>
                <div>
                  <p className="font-medium">分享推薦碼</p>
                  <p className="text-sm text-muted-foreground">將您的推薦碼或邀請連結分享給好友</p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-4 rounded-lg bg-muted/50">
                <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold flex-shrink-0">2</div>
                <div>
                  <p className="font-medium">好友註冊</p>
                  <p className="text-sm text-muted-foreground">好友使用推薦碼完成註冊</p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-4 rounded-lg bg-muted/50">
                <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold flex-shrink-0">3</div>
                <div>
                  <p className="font-medium">雙方獲獎</p>
                  <p className="text-sm text-muted-foreground">推薦者和被推薦者都能獲得積分獎勵</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 推薦紀錄 */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">推薦紀錄</CardTitle>
          </CardHeader>
          <CardContent>
            {!rewards || rewards.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <Users className="w-10 h-10 mx-auto mb-2 opacity-50" />
                <p>尚無推薦紀錄</p>
                <p className="text-sm">快分享推薦碼給好友吧！</p>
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
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(r.createdAt), "yyyy/MM/dd HH:mm")}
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
