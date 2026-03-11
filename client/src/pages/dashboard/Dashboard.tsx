import UserDashboardLayout from "@/components/UserDashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Package, Truck, Wallet, Bell, ArrowRight, Loader2, Sofa,
  Search, BoxIcon, Upload, User, ChevronRight, FileText,
} from "lucide-react";
import { useLocation } from "wouter";
import { useState } from "react";
import { toast } from "sonner";

export default function Dashboard() {
  return (
    <UserDashboardLayout>
      <DashboardContent />
    </UserDashboardLayout>
  );
}

function DashboardContent() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const { data: wallet, isLoading: walletLoading } = trpc.wallet.my.useQuery();
  const { data: packages } = trpc.packages.list.useQuery({ page: 1, limit: 5 });
  const { data: shipments } = trpc.shipments.list.useQuery({ page: 1, limit: 5 });
  const { data: notifications } = trpc.notifications.list.useQuery({ page: 1, limit: 5 });
  const [showForecast, setShowForecast] = useState(false);

  return (
    <div className="space-y-5">
      {/* ─── Hero Welcome + Wallet ─── */}
      <div className="rounded-xl bg-gradient-to-r from-primary to-primary/80 text-primary-foreground p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold">
              您好，{user?.name || "用戶"} 👋
            </h1>
            <div className="flex items-center gap-3 mt-2 text-sm opacity-90">
              <span className="bg-white/15 border border-white/25 px-2 py-0.5 rounded text-xs font-mono">
                ID: {user?.openId?.slice(0, 8) || "---"}
              </span>
              <span className="text-xs">
                {user?.email || ""}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="mt-3 text-primary-foreground/90 hover:text-primary-foreground hover:bg-white/10 border border-white/20 h-8 text-xs"
              onClick={() => setLocation("/dashboard/profile")}
            >
              <User className="h-3.5 w-3.5 mr-1" /> 帳號設定
            </Button>
          </div>
          <div
            className="bg-white/10 backdrop-blur rounded-lg p-4 cursor-pointer hover:bg-white/15 transition-colors min-w-[160px]"
            onClick={() => setLocation("/dashboard/wallet")}
          >
            <div className="text-xs opacity-80">可用餘額 (TWD)</div>
            <div className="text-2xl sm:text-3xl font-bold mt-1">
              {walletLoading ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                `$${Number(wallet?.balance ?? 0).toLocaleString()}`
              )}
            </div>
            <div className="text-[11px] opacity-70 mt-1.5 flex items-center gap-1">
              上傳憑證或查看帳務 <ChevronRight className="h-3 w-3" />
            </div>
          </div>
        </div>
      </div>

      {/* ─── Quick Actions ─── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { icon: BoxIcon, label: "預報包裹", action: () => setShowForecast(!showForecast), color: "text-blue-500 bg-blue-50" },
          { icon: Truck, label: "申請集運", action: () => setLocation("/dashboard/shipments"), color: "text-green-500 bg-green-50" },
          { icon: Sofa, label: "傢俱代採", action: () => setLocation("/dashboard/furniture"), color: "text-amber-500 bg-amber-50" },
          { icon: Search, label: "認領包裹", action: () => toast.info("功能開發中，敬請期待"), color: "text-purple-500 bg-purple-50" },
        ].map((item) => (
          <button
            key={item.label}
            onClick={item.action}
            className="flex flex-col items-center gap-2 p-4 rounded-xl border bg-card hover:shadow-md transition-all"
          >
            <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${item.color}`}>
              <item.icon className="h-5 w-5" />
            </div>
            <span className="text-sm font-medium">{item.label}</span>
          </button>
        ))}
      </div>

      {/* ─── Forecast Form (Collapsible) ─── */}
      {showForecast && <ForecastForm onClose={() => setShowForecast(false)} />}

      {/* ─── Stats Cards ─── */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="我的包裹"
          value={(packages as any)?.total ?? 0}
          icon={Package}
          onClick={() => setLocation("/dashboard/packages")}
        />
        <StatCard
          title="集運單"
          value={(shipments as any)?.total ?? 0}
          icon={Truck}
          onClick={() => setLocation("/dashboard/shipments")}
        />
        <StatCard
          title="未讀通知"
          value={(notifications as any)?.unreadCount ?? 0}
          icon={Bell}
          onClick={() => setLocation("/dashboard/notifications")}
        />
        <StatCard
          title="積分"
          value={wallet?.points ?? 0}
          icon={Wallet}
          onClick={() => setLocation("/dashboard/wallet")}
        />
      </div>

      {/* ─── Recent Packages ─── */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base">最近包裹</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => setLocation("/dashboard/packages")} className="text-xs">
            查看全部 <ArrowRight className="h-3.5 w-3.5 ml-1" />
          </Button>
        </CardHeader>
        <CardContent>
          {(packages as any)?.data?.length > 0 ? (
            <div className="space-y-2">
              {(packages as any).data.slice(0, 5).map((pkg: any) => (
                <div key={pkg.id} className="flex items-center justify-between py-2.5 border-b last:border-0">
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{pkg.productName || "未命名商品"}</p>
                    <p className="text-xs text-muted-foreground font-mono">{pkg.trackingNumber || "無追蹤號"}</p>
                  </div>
                  <StatusBadge status={pkg.status} />
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-10">
              <Package className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">暫無包裹記錄</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => setShowForecast(true)}>
                預報第一個包裹
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ─── Recent Shipments ─── */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base">最近集運單</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => setLocation("/dashboard/shipments")} className="text-xs">
            查看全部 <ArrowRight className="h-3.5 w-3.5 ml-1" />
          </Button>
        </CardHeader>
        <CardContent>
          {(shipments as any)?.data?.length > 0 ? (
            <div className="space-y-2">
              {(shipments as any).data.slice(0, 3).map((s: any) => (
                <div key={s.id} className="flex items-center justify-between py-2.5 border-b last:border-0">
                  <div className="min-w-0">
                    <p className="font-medium text-sm">集運單 #{s.id}</p>
                    <p className="text-xs text-muted-foreground">
                      {s.packageCount ?? 0} 個包裹 · NT$ {Number(s.totalAmount ?? 0).toLocaleString()}
                    </p>
                  </div>
                  <StatusBadge status={s.status} />
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8">
              <Truck className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">暫無集運單</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Stat Card ───
function StatCard({ title, value, icon: Icon, onClick }: { title: string; value: number | string; icon: any; onClick: () => void }) {
  return (
    <Card className="cursor-pointer hover:shadow-md transition-shadow" onClick={onClick}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-muted-foreground">{title}</span>
          <Icon className="h-4 w-4 text-muted-foreground/50" />
        </div>
        <div className="text-xl font-bold">{typeof value === "number" ? value.toLocaleString() : value}</div>
      </CardContent>
    </Card>
  );
}

// ─── Status Badge ───
function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { bg: string; label: string }> = {
    PENDING: { bg: "bg-gray-100 text-gray-600", label: "待處理" },
    ARRIVED: { bg: "bg-green-100 text-green-700", label: "已到倉" },
    IN_TRANSIT: { bg: "bg-blue-100 text-blue-700", label: "運送中" },
    IN_SHIPMENT: { bg: "bg-amber-100 text-amber-700", label: "已集運" },
    DELIVERED: { bg: "bg-emerald-100 text-emerald-700", label: "已送達" },
    CANCELLED: { bg: "bg-red-100 text-red-700", label: "已取消" },
    PROCESSING: { bg: "bg-yellow-100 text-yellow-700", label: "處理中" },
    SHIPPED: { bg: "bg-indigo-100 text-indigo-700", label: "已出貨" },
    COMPLETED: { bg: "bg-emerald-100 text-emerald-700", label: "已完成" },
    PAID: { bg: "bg-green-100 text-green-700", label: "已付款" },
    UNPAID: { bg: "bg-orange-100 text-orange-700", label: "未付款" },
  };
  const c = config[status] || { bg: "bg-gray-100 text-gray-600", label: status };
  return <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${c.bg}`}>{c.label}</span>;
}

// ─── Forecast Form ───
function ForecastForm({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({
    trackingNumber: "",
    productName: "",
    quantity: 1,
    modelNumber: "",
    spec: "",
    productUrl: "",
    note: "",
  });
  const createPackage = trpc.packages.create.useMutation();
  const utils = trpc.useUtils();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.productName.trim()) {
      toast.error("請填寫商品名稱");
      return;
    }
    try {
      await createPackage.mutateAsync({
        trackingNumber: form.trackingNumber || "",
        productName: form.productName,
        quantity: form.quantity,
        remark: [form.modelNumber && `型號: ${form.modelNumber}`, form.spec && `規格: ${form.spec}`, form.productUrl && `連結: ${form.productUrl}`, form.note].filter(Boolean).join(" | "),
      });
      toast.success("包裹預報成功！");
      utils.packages.list.invalidate();
      setForm({ trackingNumber: "", productName: "", quantity: 1, modelNumber: "", spec: "", productUrl: "", note: "" });
      onClose();
    } catch (err: any) {
      toast.error(err.message || "預報失敗");
    }
  };

  return (
    <Card className="border-primary/20">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" /> 快速預報包裹
          </CardTitle>
          <Button variant="ghost" size="sm" onClick={onClose} className="text-xs">收起</Button>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">追蹤號碼 (選填)</Label>
              <Input placeholder="如有追蹤號碼請填寫" value={form.trackingNumber} onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })} className="h-9 mt-1" />
            </div>
            <div>
              <Label className="text-xs">商品名稱 <span className="text-destructive">*</span></Label>
              <Input placeholder="例：佛山傢俱" value={form.productName} onChange={(e) => setForm({ ...form, productName: e.target.value })} className="h-9 mt-1" required />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label className="text-xs">數量</Label>
              <Input type="number" min={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: parseInt(e.target.value) || 1 })} className="h-9 mt-1" />
            </div>
            <div>
              <Label className="text-xs">商品型號 (電器類必填)</Label>
              <Input placeholder="例：V10 / BPL01DM" value={form.modelNumber} onChange={(e) => setForm({ ...form, modelNumber: e.target.value })} className="h-9 mt-1" />
            </div>
            <div>
              <Label className="text-xs">商品規格 (電器類必填)</Label>
              <Input placeholder="例：220V/500W" value={form.spec} onChange={(e) => setForm({ ...form, spec: e.target.value })} className="h-9 mt-1" />
            </div>
          </div>
          <div>
            <Label className="text-xs">商品購買連結 (電器類報關必填)</Label>
            <Input type="url" placeholder="請貼上商品網址 https://..." value={form.productUrl} onChange={(e) => setForm({ ...form, productUrl: e.target.value })} className="h-9 mt-1" />
          </div>
          <div>
            <Label className="text-xs">備註</Label>
            <Input placeholder="如有特殊包裝需求請在此備註" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="h-9 mt-1" />
          </div>
          <div className="flex justify-end pt-1">
            <Button type="submit" disabled={createPackage.isPending} className="gap-2">
              {createPackage.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              提交預報
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
