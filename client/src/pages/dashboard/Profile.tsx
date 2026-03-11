import UserDashboardLayout from "@/components/UserDashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { User, Loader2, Save } from "lucide-react";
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
