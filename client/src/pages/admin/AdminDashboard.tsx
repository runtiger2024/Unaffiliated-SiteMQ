import { formatMoney } from "@/lib/money";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { useEffect } from "react";
import { useLocation } from "wouter";
import { hasPermission } from "../../../../shared/permissions";
import { trpc } from "@/lib/trpc";
import { packageStatusDistribution } from "@/lib/statusMaps";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { WarehouseOverview } from "@/components/warehouseOverview/WarehouseOverview";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import {
  Package,
  Truck,
  Users,
  Wallet,
  Loader2,
  Activity,
  TrendingUp,
  TrendingDown,
  DollarSign,
  UserPlus,
  BarChart3,
  MessageSquare,
} from "lucide-react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";

export default function AdminDashboard() {
  return (
    <AdminDashboardLayout>
      <AdminDashboardContent />
    </AdminDashboardLayout>
  );
}

// Status label mapping
const SHIPMENT_STATUS_LABELS: Record<string, string> = {
  PENDING_PAYMENT: "待付款",
  AWAITING_REVIEW: "待審核",
  APPROVED: "已審核",
  PROCESSING: "已裝櫃",
  IN_WAREHOUSE: "已入庫",
  SHIPPED: "已出貨",
  OCEAN_EXPRESS: "轉海快包裹",
  PENDING: "待處理",
  RECEIVED: "已入庫",
  DELIVERING: "配送中",
  DELIVERED: "已送達",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
  RETURNED: "已退回",
};

const PIE_COLORS = [
  "#3b82f6",
  "#f59e0b",
  "#10b981",
  "#8b5cf6",
  "#ef4444",
  "#06b6d4",
  "#ec4899",
  "#f97316",
  "#14b8a6",
  "#6366f1",
  "#84cc16",
];

function StatCard({
  title,
  value,
  icon: Icon,
  description,
  trend,
  trendLabel,
}: {
  title: string;
  value: string | number;
  icon: any;
  description?: string;
  trend?: number;
  trendLabel?: string;
}) {
  const isPositive = (trend ?? 0) >= 0;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {title}
        </CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        {trend !== undefined && (
          <div
            className={`flex items-center gap-1 text-xs mt-1 ${isPositive ? "text-green-600" : "text-red-500"}`}
          >
            {isPositive ? (
              <TrendingUp className="h-3 w-3" />
            ) : (
              <TrendingDown className="h-3 w-3" />
            )}
            <span>
              {isPositive ? "+" : ""}
              {trend}%
            </span>
            {trendLabel && (
              <span className="text-muted-foreground ml-1">{trendLabel}</span>
            )}
          </div>
        )}
        {description && !trend && (
          <p className="text-xs text-muted-foreground mt-1">{description}</p>
        )}
      </CardContent>
    </Card>
  );
}

// ─── New Member Trend Chart with daily/weekly toggle ───
function NewMemberTrendChart({
  trendData,
}: {
  trendData: {
    date: string;
    label: string;
    shipments: number;
    users: number;
  }[];
}) {
  const [viewMode, setViewMode] = useState<"daily" | "weekly">("daily");

  // Get current month data only
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  const monthlyDailyData = trendData.filter(d => {
    const date = new Date(d.date);
    return (
      date.getFullYear() === currentYear && date.getMonth() === currentMonth
    );
  });

  // Build weekly aggregated data for current month
  const weeklyData = (() => {
    const weeks: { label: string; users: number }[] = [];
    let weekNum = 1;
    let weekUsers = 0;
    let weekStart = "";
    monthlyDailyData.forEach((d, i) => {
      if (i % 7 === 0) {
        if (i > 0) {
          weeks.push({
            label: `第 ${weekNum} 週 (${weekStart})`,
            users: weekUsers,
          });
          weekNum++;
        }
        weekStart = d.label;
        weekUsers = 0;
      }
      weekUsers += d.users;
      if (i === monthlyDailyData.length - 1) {
        weeks.push({
          label: `第 ${weekNum} 週 (${weekStart})`,
          users: weekUsers,
        });
      }
    });
    return weeks;
  })();

  const chartData = viewMode === "daily" ? monthlyDailyData : weeklyData;
  const dataKey = "users";
  const xKey = viewMode === "daily" ? "label" : "label";
  const totalUsers = monthlyDailyData.reduce((sum, d) => sum + d.users, 0);
  const peakDay = monthlyDailyData.reduce(
    (max, d) => (d.users > max.users ? d : max),
    { label: "-", users: 0 }
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <CardTitle className="text-base">本月新增會員趨勢</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              本月共{" "}
              <span className="font-semibold text-foreground">
                {totalUsers}
              </span>{" "}
              位新會員
              {peakDay.users > 0 && (
                <span className="ml-2">
                  峰值日：{peakDay.label} ({peakDay.users} 位)
                </span>
              )}
            </p>
          </div>
          <div className="flex gap-1">
            <Button
              size="sm"
              variant={viewMode === "daily" ? "default" : "outline"}
              className="h-7 px-3 text-xs"
              onClick={() => setViewMode("daily")}
            >
              每日
            </Button>
            <Button
              size="sm"
              variant={viewMode === "weekly" ? "default" : "outline"}
              className="h-7 px-3 text-xs"
              onClick={() => setViewMode("weekly")}
            >
              每週
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-[280px]">
          {chartData.length === 0 ? (
            <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
              本月尚無會員資料
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={chartData}
                margin={{ top: 5, right: 10, left: -10, bottom: 5 }}
              >
                <defs>
                  <linearGradient id="colorUsers" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.15} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis
                  dataKey={xKey}
                  tick={{ fontSize: 11 }}
                  interval={viewMode === "daily" ? "preserveStartEnd" : 0}
                />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 8,
                    fontSize: 12,
                    border: "1px solid hsl(var(--border))",
                    background: "hsl(var(--card))",
                  }}
                  labelFormatter={v =>
                    `${viewMode === "daily" ? "日期" : "週次"}：${v}`
                  }
                  formatter={(value: number) => [`${value} 位`, "新會員"]}
                />
                <Line
                  type="monotone"
                  dataKey={dataKey}
                  name="新會員"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: "#10b981", strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: "#10b981" }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function AdminDashboardContent() {
  const {
    data: permissions,
    isLoading,
    isError,
  } = trpc.adminRoles.myPermissions.useQuery();
  const canReadWarehouse =
    !isLoading &&
    !isError &&
    ["super_admin", "warehouse_scan", "warehouse_find", "packages"].some(
      permission => permissions?.includes(permission)
    );
  return (
    <div className="space-y-6">
      {canReadWarehouse && <WarehouseOverview />}
      <AdminAnalyticsContent />
    </div>
  );
}

function AdminAnalyticsContent() {
  const [, setLocation] = useLocation();
  const { data: permissions, isLoading: permLoading } =
    trpc.adminRoles.myPermissions.useQuery();

  // Permission guard: if user has no dashboard permission, redirect to first allowed page
  useEffect(() => {
    if (permLoading || !permissions) return;
    if (!hasPermission(permissions, "dashboard")) {
      // Find first page the user has permission for
      const permToPath: Record<string, string> = {
        warehouse_scan: "/admin/warehouse-scan",
        warehouse_find: "/admin/warehouse-find",
        packages: "/admin/packages",
        mall_products: "/admin/mall/products",
        mall_orders: "/admin/mall/orders",
        warehouses: "/admin/warehouses",
        shipments: "/admin/shipments",
        users: "/admin/users",
        wallet: "/admin/wallet",
        transfers: "/admin/transfers",
        payments: "/admin/payments",
        invoices: "/admin/invoices",
        logs: "/admin/logs",
        unclaimed: "/admin/unclaimed",
      };
      for (const perm of permissions) {
        if (permToPath[perm]) {
          setLocation(permToPath[perm]);
          return;
        }
      }
    }
  }, [permissions, permLoading, setLocation]);

  const canViewDashboard =
    !permLoading && hasPermission(permissions ?? [], "dashboard");
  const {
    data,
    isLoading,
    isError: isDashboardError,
    error: dashboardError,
    refetch: refetchDashboard,
  } = trpc.admin.dashboard.useQuery(undefined, { enabled: canViewDashboard });

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (isDashboardError) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="font-medium">無法載入儀表板資料</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {dashboardError.message || "請確認網路連線後再試一次。"}
        </p>
        <Button
          className="mt-5"
          variant="outline"
          onClick={() => refetchDashboard()}
        >
          重新載入
        </Button>
      </div>
    );
  }

  const stats = data;
  if (!stats) {
    return (
      <div className="text-center py-20 text-muted-foreground">
        無法載入儀表板資料
      </div>
    );
  }

  // Calculate month-over-month trends
  const shipmentTrend =
    stats.lastMonthShipments > 0
      ? Math.round(
          ((stats.monthNewShipments - stats.lastMonthShipments) /
            stats.lastMonthShipments) *
            100
        )
      : stats.monthNewShipments > 0
        ? 100
        : 0;

  const revenueTrend =
    stats.lastMonthRevenue > 0
      ? Math.round(
          ((stats.monthRevenue - stats.lastMonthRevenue) /
            stats.lastMonthRevenue) *
            100
        )
      : stats.monthRevenue > 0
        ? 100
        : 0;

  // Prepare chart data
  const shipmentStatusData = (stats.shipmentStatusDist || []).map((s: any) => ({
    name: SHIPMENT_STATUS_LABELS[s.status] || s.status,
    value: s.count,
  }));

  const pkgStatusData = packageStatusDistribution(
    stats.packageStatusDist || []
  );

  // Fill in missing days for trend chart
  const dailyShipmentsMap = new Map(
    (stats.dailyShipments || []).map((d: any) => [d.date, d.count])
  );
  const dailyUsersMap = new Map(
    (stats.dailyUsers || []).map((d: any) => [d.date, d.count])
  );
  const trendData: {
    date: string;
    label: string;
    shipments: number;
    users: number;
  }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().split("T")[0];
    const label = `${d.getMonth() + 1}/${d.getDate()}`;
    trendData.push({
      date: key,
      label,
      shipments: (dailyShipmentsMap.get(key) as number) || 0,
      users: (dailyUsersMap.get(key) as number) || 0,
    });
  }

  const currentMonth = new Date().toLocaleDateString("zh-TW", {
    year: "numeric",
    month: "long",
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">儀表板總覽</h1>
        <p className="text-muted-foreground">
          系統運營數據一覽 — {currentMonth}
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="本月營收"
          value={`NT$ ${formatMoney(stats.monthRevenue) || "0"}`}
          icon={DollarSign}
          trend={revenueTrend}
          trendLabel="vs 上月"
        />
        <StatCard
          title="本月訂單量"
          value={stats.monthNewShipments ?? 0}
          icon={Truck}
          trend={shipmentTrend}
          trendLabel="vs 上月"
        />
        <StatCard
          title="本月新會員"
          value={stats.monthNewUsers ?? 0}
          icon={UserPlus}
          description={`累計會員：${stats.totalUsers?.toLocaleString()}`}
        />
        <StatCard
          title="本月新包裹"
          value={stats.monthNewPackages ?? 0}
          icon={Package}
          description={`累計包裹：${stats.totalPackages?.toLocaleString()}`}
        />
      </div>

      {/* Pending items */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="待審核集運單"
          value={stats.pendingShipments ?? 0}
          icon={Truck}
          description="需要處理"
        />
        <StatCard
          title="待處理交易"
          value={stats.pendingDeposits ?? 0}
          icon={Wallet}
          description="待確認入帳"
        />
        <StatCard
          title="今日活動"
          value={stats.todayActivity ?? 0}
          icon={Activity}
          description="操作紀錄"
        />
        <StatCard
          title="本月 LINE 推播"
          value={stats.monthLinePushSent ?? 0}
          icon={MessageSquare}
          description={
            (stats.monthLinePushFailed ?? 0) > 0
              ? `失敗 ${stats.monthLinePushFailed} 筆`
              : "全部成功"
          }
        />
        <StatCard
          title="總集運單"
          value={stats.totalShipments?.toLocaleString() ?? 0}
          icon={BarChart3}
          description="歷史累計"
        />
      </div>

      {/* Charts Row 1: Trend */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">近 30 天訂單趨勢</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData}>
                  <defs>
                    <linearGradient
                      id="colorShipments"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    className="stroke-muted"
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11 }}
                    interval="preserveStartEnd"
                  />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 8,
                      fontSize: 12,
                      border: "1px solid hsl(var(--border))",
                      background: "hsl(var(--card))",
                    }}
                    labelFormatter={v => `日期：${v}`}
                  />
                  <Area
                    type="monotone"
                    dataKey="shipments"
                    name="集運單"
                    stroke="#3b82f6"
                    fillOpacity={1}
                    fill="url(#colorShipments)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <NewMemberTrendChart trendData={trendData} />
      </div>

      {/* Charts Row 2: Pie Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">集運單狀態分佈</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[280px]">
              {shipmentStatusData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={shipmentStatusData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      paddingAngle={2}
                      dataKey="value"
                      label={({ name, percent }) =>
                        `${name} ${(percent * 100).toFixed(0)}%`
                      }
                    >
                      {shipmentStatusData.map((_: any, i: number) => (
                        <Cell
                          key={i}
                          fill={PIE_COLORS[i % PIE_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: 8,
                        fontSize: 12,
                        border: "1px solid hsl(var(--border))",
                        background: "hsl(var(--card))",
                      }}
                      formatter={(value: number) => [`${value} 筆`, "數量"]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
                  暫無集運單資料
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">包裹狀態分佈</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[280px]">
              {pkgStatusData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pkgStatusData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      paddingAngle={2}
                      dataKey="value"
                      label={({ name, percent }) =>
                        `${name} ${(percent * 100).toFixed(0)}%`
                      }
                    >
                      {pkgStatusData.map((_: any, i: number) => (
                        <Cell
                          key={i}
                          fill={PIE_COLORS[i % PIE_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: 8,
                        fontSize: 12,
                        border: "1px solid hsl(var(--border))",
                        background: "hsl(var(--card))",
                      }}
                      formatter={(value: number) => [`${value} 筆`, "數量"]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
                  暫無包裹資料
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
