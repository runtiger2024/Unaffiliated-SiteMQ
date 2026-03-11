import UserDashboardLayout from "@/components/UserDashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Package, Truck, Wallet, Bell, ArrowRight, Loader2 } from "lucide-react";
import { useLocation } from "wouter";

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          歡迎回來，{user?.name || "用戶"}
        </h1>
        <p className="text-muted-foreground">這是您的集運服務總覽</p>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => setLocation("/dashboard/wallet")}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">錢包餘額</CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {walletLoading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                `NT$ ${wallet?.balance ?? "0"}`
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              點數：{wallet?.points ?? "0"}
            </p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => setLocation("/dashboard/packages")}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">我的包裹</CardTitle>
            <Package className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{(packages as any)?.total ?? 0}</div>
            <p className="text-xs text-muted-foreground mt-1">總包裹數</p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => setLocation("/dashboard/shipments")}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">集運單</CardTitle>
            <Truck className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{(shipments as any)?.total ?? 0}</div>
            <p className="text-xs text-muted-foreground mt-1">總集運單數</p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => setLocation("/dashboard/notifications")}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">通知</CardTitle>
            <Bell className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{(notifications as any)?.unreadCount ?? 0}</div>
            <p className="text-xs text-muted-foreground mt-1">未讀通知</p>
          </CardContent>
        </Card>
      </div>

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">快速操作</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Button variant="outline" className="justify-between h-auto py-3" onClick={() => setLocation("/dashboard/packages")}>
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4" />
                <span>登記包裹</span>
              </div>
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button variant="outline" className="justify-between h-auto py-3" onClick={() => setLocation("/dashboard/shipments")}>
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4" />
                <span>建立集運單</span>
              </div>
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button variant="outline" className="justify-between h-auto py-3" onClick={() => setLocation("/dashboard/wallet")}>
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4" />
                <span>儲值錢包</span>
              </div>
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button variant="outline" className="justify-between h-auto py-3" onClick={() => setLocation("/quote")}>
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4" />
                <span>運費試算</span>
              </div>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Recent Packages */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-lg">最近包裹</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => setLocation("/dashboard/packages")}>
            查看全部 <ArrowRight className="h-4 w-4 ml-1" />
          </Button>
        </CardHeader>
        <CardContent>
          {(packages as any)?.data?.length > 0 ? (
            <div className="space-y-3">
              {(packages as any).data.slice(0, 5).map((pkg: any) => (
                <div key={pkg.id} className="flex items-center justify-between py-2 border-b last:border-0">
                  <div>
                    <p className="font-medium text-sm">{pkg.productName || "未命名商品"}</p>
                    <p className="text-xs text-muted-foreground">{pkg.trackingNumber}</p>
                  </div>
                  <span className={`text-xs px-2 py-1 rounded-full ${
                    pkg.status === "ARRIVED" ? "bg-green-100 text-green-700" :
                    pkg.status === "IN_TRANSIT" ? "bg-blue-100 text-blue-700" :
                    pkg.status === "IN_SHIPMENT" ? "bg-amber-100 text-amber-700" :
                    "bg-gray-100 text-gray-700"
                  }`}>
                    {pkg.status === "ARRIVED" ? "已到倉" :
                     pkg.status === "IN_TRANSIT" ? "運送中" :
                     pkg.status === "IN_SHIPMENT" ? "已集運" :
                     pkg.status}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-8">暫無包裹記錄</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
