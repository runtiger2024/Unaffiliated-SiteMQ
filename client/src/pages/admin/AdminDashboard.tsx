import { formatMoney } from "@/lib/money";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { useEffect } from "react";
import { useLocation } from "wouter";
import { hasPermission } from "../../../../shared/permissions";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { trpc } from "@/lib/trpc";
import { packageStatusDistribution } from "@/lib/statusMaps";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { WarehouseOverview } from "@/components/warehouseOverview/WarehouseOverview";
import { AdminWorkSections } from "@/components/admin/AdminWorkspaces";
import {
  dashboardCanReadWarehouse,
  dashboardPendingWork,
  dashboardRedirectPath,
} from "@/components/admin/workspace-1-dashboard";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import {
  Package,
  Truck,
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
              type="button"
              size="sm"
              variant={viewMode === "daily" ? "default" : "outline"}
              className="min-h-11 px-3 whitespace-normal"
              onClick={() => setViewMode("daily")}
            >
              每日
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewMode === "weekly" ? "default" : "outline"}
              className="min-h-11 px-3 whitespace-normal"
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
  const [, setLocation] = useLocation();
  const {
    data: permissions,
    isLoading: permLoading,
    isError: permError,
    refetch: refetchPermissions,
  } = trpc.adminRoles.myPermissions.useQuery();

  // Permission guard: if user has no dashboard permission, redirect to first allowed page
  useEffect(() => {
    if (permLoading || permError || !permissions) return;
    const path = dashboardRedirectPath(permissions);
    if (path) setLocation(path);
  }, [permissions, permLoading, permError, setLocation]);

  const canViewDashboard =
    !permLoading && !permError && hasPermission(permissions ?? [], "dashboard");
  const canReadWarehouse =
    !permLoading && !permError && dashboardCanReadWarehouse(permissions ?? []);
  const {
    data,
    isLoading,
    isError: isDashboardError,
    error: dashboardError,
    refetch: refetchDashboard,
  } = trpc.admin.dashboard.useQuery(undefined, { enabled: canViewDashboard });

  if (permLoading || (canViewDashboard && isLoading)) {
    return (
      <div role="status" aria-label="正在載入管理總覽" className="flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (permError) {
    return <div role="alert" className="space-y-3 py-10">
      <p>目前無法確認管理權限，請重新載入。</p>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => refetchPermissions()}>重新載入權限</Button>
    </div>;
  }

  if (!canViewDashboard) {
    return <p role="status" className="py-10 text-muted-foreground">{dashboardRedirectPath(permissions ?? []) ? "正在前往已授權的管理工作…" : "目前沒有管理總覽權限，請從管理選單選擇已授權的工作。"}</p>;
  }

  if (isDashboardError) {
    return (
      <div role="alert" className="mx-auto max-w-md py-20 text-center">
        <p className="font-medium">無法載入管理總覽資料</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {dashboardError.message || "請確認網路連線後再試一次。"}
        </p>
        <Button
          type="button"
          className="mt-5 min-h-11"
          variant="outline"
          onClick={() => refetchDashboard()}
        >
          重新載入
        </Button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-20 text-muted-foreground">
        無法載入管理總覽資料
      </div>
    );
  }

  const work = dashboardPendingWork(data, permissions ?? []);
  return <div className="min-w-0 space-y-4">
    <p className="text-sm text-muted-foreground">先查看待處理工作；營運圖表與倉庫總覽可另外選擇。件數連至原清單，不會執行核款或入帳。</p>
    <AdminWorkSections initial="pending" label="管理總覽工作" sections={[
      {
        id: "pending",
        label: "待處理工作",
        content: <section aria-label="待處理工作件數" className="space-y-4">
          <h2 className="text-xl font-semibold">待處理工作</h2>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            {work.map(item => <Card key={item.id}>
              <CardHeader className="flex flex-row items-center justify-between gap-3 pb-2">
                <CardTitle className="text-base">{item.title}</CardTitle>
                {item.id === "shipments" ? <Truck aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" /> : <Wallet aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />}
              </CardHeader>
              <CardContent className="space-y-3">
                <a href={item.path} aria-label={`${item.title}：${item.count === null ? "件數待確認" : `${item.count} 筆`}，${item.action}`} className="inline-flex min-h-11 items-center gap-2 rounded-md text-3xl font-bold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {item.count === null ? "待確認" : item.count.toLocaleString()}<span className="text-sm font-normal">{item.count === null ? "" : "筆"}</span>
                </a>
                <p className="text-sm text-muted-foreground">{item.description}</p>
                <Button type="button" variant="outline" className="min-h-11 whitespace-normal" asChild><a href={item.path}>{item.action}</a></Button>
              </CardContent>
            </Card>)}
          </div>
          {work.length === 0 ? <p className="text-sm text-muted-foreground">目前沒有已授權的待處理清單。可切換營運圖表查看摘要，或從管理選單選擇其他工作。</p> : null}
        </section>,
      },
      { id: "analytics", label: "營運圖表", content: <AdminAnalyticsContent stats={data} permissions={permissions ?? []} /> },
      ...(canReadWarehouse ? [{ id: "warehouse", label: "倉庫總覽", content: <WarehouseOverview /> }] : []),
    ]} />
  </div>;
}

type DashboardStats = NonNullable<inferRouterOutputs<AppRouter>["admin"]["dashboard"]>;

function AdminAnalyticsContent({ stats, permissions }: { stats: DashboardStats; permissions: string[] }) {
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
        <h2 className="text-xl font-semibold tracking-tight">營運圖表</h2>
        <p className="text-muted-foreground">
          本月營運摘要 — {currentMonth}
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="本月營收"
          value={`NT$ ${formatMoney(stats.monthRevenue) || "0"}`}
          icon={DollarSign}
          trend={revenueTrend}
          trendLabel="較上月"
        />
        <StatCard
          title="本月訂單量"
          value={stats.monthNewShipments ?? 0}
          icon={Truck}
          trend={shipmentTrend}
          trendLabel="較上月"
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

      {/* Read-only activity and historical counts remain in analytics. */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">今日操作紀錄</CardTitle><Activity aria-hidden="true" className="h-4 w-4 text-muted-foreground" /></CardHeader>
          <CardContent className="space-y-2"><p className="text-2xl font-bold">{stats.todayActivity ?? 0}</p>{hasPermission(permissions, "logs") ? <Button type="button" variant="outline" className="min-h-11 whitespace-normal" asChild><a href="/admin/logs">查看操作紀錄</a></Button> : <p className="text-sm text-muted-foreground">尚無操作紀錄清單權限</p>}</CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">本月 LINE 通知</CardTitle><MessageSquare aria-hidden="true" className="h-4 w-4 text-muted-foreground" /></CardHeader>
          <CardContent className="space-y-2"><p className="text-2xl font-bold">{stats.monthLinePushSent ?? 0}</p><p className="text-sm text-muted-foreground">成功紀錄；失敗 {stats.monthLinePushFailed ?? 0} 筆</p>{hasPermission(permissions, "line_settings") ? <Button type="button" variant="outline" className="min-h-11 whitespace-normal" asChild><a href="/admin/line-settings#logs">查看通知紀錄</a></Button> : <p className="text-sm text-muted-foreground">尚無 LINE 通知紀錄權限</p>}</CardContent>
        </Card>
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
