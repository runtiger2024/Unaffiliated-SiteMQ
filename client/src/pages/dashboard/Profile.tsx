import UserDashboardLayout from "@/components/UserDashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { User, Loader2, Save, Link2, Unlink, MessageCircle } from "lucide-react";
import { useState, useEffect } from "react";
import { toast } from "sonner";

export default function Profile() {
  return <UserDashboardLayout><ProfileContent /></UserDashboardLayout>;
}

function ProfileContent() {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const [form, setForm] = useState({
    name: "",
    phone: "",
    defaultAddress: "",
    defaultTaxId: "",
    defaultInvoiceTitle: "",
  });

  useEffect(() => {
    if (user) {
      setForm({
        name: (user as any).name ?? "",
        phone: (user as any).phone ?? "",
        defaultAddress: (user as any).defaultAddress ?? "",
        defaultTaxId: (user as any).defaultTaxId ?? "",
        defaultInvoiceTitle: (user as any).defaultInvoiceTitle ?? "",
      });
    }
  }, [user]);

  const updateMutation = trpc.auth.updateProfile.useMutation({
    onSuccess: () => { toast.success("個人資料已更新"); utils.auth.me.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({
      name: form.name || undefined,
      phone: form.phone || undefined,
      defaultAddress: form.defaultAddress || undefined,
      defaultTaxId: form.defaultTaxId || undefined,
      defaultInvoiceTitle: form.defaultInvoiceTitle || undefined,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">個人資料</h1>
        <p className="text-muted-foreground">管理您的帳號資訊</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            基本資料
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
            <div>
              <Label>Email</Label>
              <Input value={user?.email ?? ""} disabled className="bg-muted" />
            </div>
            <div>
              <Label>姓名</Label>
              <Input value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} />
            </div>
            <div>
              <Label>電話</Label>
              <Input value={form.phone} onChange={(e) => setForm(f => ({ ...f, phone: e.target.value }))} />
            </div>
            <div>
              <Label>預設地址</Label>
              <Input value={form.defaultAddress} onChange={(e) => setForm(f => ({ ...f, defaultAddress: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>預設統一編號</Label>
                <Input value={form.defaultTaxId} onChange={(e) => setForm(f => ({ ...f, defaultTaxId: e.target.value }))} />
              </div>
              <div>
                <Label>預設發票抬頭</Label>
                <Input value={form.defaultInvoiceTitle} onChange={(e) => setForm(f => ({ ...f, defaultInvoiceTitle: e.target.value }))} />
              </div>
            </div>
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              <Save className="h-4 w-4 mr-1" />儲存變更
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* LINE 帳號綁定 */}
      <LineBindingCard />

      {/* Account Info */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">帳號資訊</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 text-sm max-w-md">
            <div className="flex justify-between py-2 border-b">
              <span className="text-muted-foreground">會員等級</span>
              <span className="font-medium">{(user as any)?.level ?? "一般會員"}</span>
            </div>
            <div className="flex justify-between py-2 border-b">
              <span className="text-muted-foreground">推薦碼</span>
              <span className="font-mono">{(user as any)?.referralCode ?? "-"}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-muted-foreground">註冊時間</span>
              <span>{user?.createdAt ? new Date(user.createdAt).toLocaleDateString("zh-TW") : "-"}</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function LineBindingCard() {
  const lineStatus = trpc.line.getStatus.useQuery();
  const lineLoginUrl = trpc.line.getLoginUrl.useQuery({ origin: window.location.origin });
  const unlinkMutation = trpc.line.unlinkAccount.useMutation({
    onSuccess: () => {
      toast.success("已解除 LINE 綁定");
      lineStatus.refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  // Handle LINE callback code from URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");
    if (code && state) {
      // Remove query params from URL
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const linked = lineStatus.data?.linked;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5 text-[#06C755]" />
          LINE 帳號綁定
        </CardTitle>
      </CardHeader>
      <CardContent>
        {lineStatus.isLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> 載入中...
          </div>
        ) : linked ? (
          <div className="space-y-4 max-w-md">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-[#06C755]/10 border border-[#06C755]/20">
              {lineStatus.data?.pictureUrl && (
                <img src={lineStatus.data.pictureUrl} alt="" className="h-10 w-10 rounded-full" />
              )}
              <div className="flex-1">
                <p className="font-medium text-sm">{lineStatus.data?.displayName}</p>
                <p className="text-xs text-muted-foreground">
                  已綁定 {lineStatus.data?.linkedAt ? new Date(lineStatus.data.linkedAt).toLocaleDateString("zh-TW") : ""}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (confirm("確定要解除 LINE 綁定嗎？解除後將無法收到 LINE 推播通知。")) {
                    unlinkMutation.mutate();
                  }
                }}
                disabled={unlinkMutation.isPending}
                className="text-destructive hover:text-destructive"
              >
                {unlinkMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlink className="h-4 w-4 mr-1" />}
                解除綁定
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              綁定 LINE 後，系統會透過 LINE 推播通知您包裹狀態更新、集運單進度等重要訊息。
            </p>
          </div>
        ) : (
          <div className="space-y-4 max-w-md">
            <p className="text-sm text-muted-foreground">
              綁定 LINE 帳號後，可接收包裹到貨通知、集運單狀態更新、付款提醒等即時推播訊息。
            </p>
            {lineLoginUrl.data?.configured ? (
              <Button
                onClick={() => {
                  if (lineLoginUrl.data?.url) {
                    window.location.href = lineLoginUrl.data.url;
                  }
                }}
                className="bg-[#06C755] hover:bg-[#05B04C] text-white"
              >
                <Link2 className="h-4 w-4 mr-1" />
                綁定 LINE 帳號
              </Button>
            ) : (
              <div className="p-3 rounded-lg bg-muted text-sm text-muted-foreground">
                LINE Login 功能尚未設定。請聯繫管理員在後台設定 LINE Channel ID 和 Channel Secret。
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
