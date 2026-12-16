import { UiText } from "@/components/UiText";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { ClipboardList, Loader2, ChevronLeft, ChevronRight, Search, Eye, Calendar, User, Filter, X, RefreshCw } from "lucide-react";
import { useState, useMemo } from "react";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";

// Comprehensive action labels
const ACTION_LABELS: Record<string, string> = {
  UPDATE_PACKAGE: "更新包裹",
  UPDATE_SHIPMENT_STATUS: "更新集運單狀態",
  APPROVE_TRANSACTION: "審核交易通過",
  REJECT_TRANSACTION: "拒絕交易",
  UPDATE_USER: "更新用戶資料",
  UPDATE_FURNITURE_ORDER: "更新傢俱訂單",
  UPDATE_SETTING: "更新系統設定",
  CREATE_NEWS: "建立新聞",
  UPDATE_NEWS: "更新新聞",
  DELETE_NEWS: "刪除新聞",
  CREATE_LINE_BROADCAST: "建立 LINE 推播",
  SEND_LINE_BROADCAST: "發送 LINE 推播",
  VOID_INVOICE: "作廢發票",
  CREATE_ALLOWANCE: "建立折讓",
  UPDATE_PAYMENT_STATUS: "更新付款狀態",
  APPROVE_TRANSFER: "審核轉帳通過",
  REJECT_TRANSFER: "拒絕轉帳",
  UPDATE_REFERRAL_STATUS: "更新推薦狀態",
  BATCH_APPROVE_SHIPMENTS: "批量審核集運單",
  BATCH_DELETE_SHIPMENTS: "批量刪除集運單",
  REJECT_SHIPMENT: "退回集運單",
  SEND_OVERDUE_REMINDERS: "發送逾期付款提醒",
  EXPORT_SHIPMENTS: "匯出集運單",
  CREATE_PACKAGE: "建立包裹",
  DELETE_PACKAGE: "刪除包裹",
  BATCH_UPDATE_PACKAGE_STATUS: "批量更新包裹狀態",
  BATCH_DELETE_PACKAGES: "批量刪除包裹",
  CREATE_ADMIN_ROLE: "建立管理角色",
  UPDATE_ADMIN_ROLE: "更新管理角色",
  DELETE_ADMIN_ROLE: "刪除管理角色",
  ASSIGN_ADMIN_ROLE: "指派管理角色",
  REMOVE_ADMIN_ROLE: "移除管理角色",
  CREATE_MEMBER_LEVEL: "建立會員等級",
  UPDATE_MEMBER_LEVEL: "更新會員等級",
  DELETE_MEMBER_LEVEL: "刪除會員等級",
  UPDATE_USER_LEVEL: "調整用戶等級",
};

// Group actions by category for easier filtering
const ACTION_GROUPS = [
  { label: "包裹/集運", actions: ["UPDATE_PACKAGE", "CREATE_PACKAGE", "DELETE_PACKAGE", "BATCH_UPDATE_PACKAGE_STATUS", "BATCH_DELETE_PACKAGES", "UPDATE_SHIPMENT_STATUS", "BATCH_APPROVE_SHIPMENTS", "BATCH_DELETE_SHIPMENTS", "REJECT_SHIPMENT", "EXPORT_SHIPMENTS", "SEND_OVERDUE_REMINDERS"] },
  { label: "財務", actions: ["APPROVE_TRANSACTION", "REJECT_TRANSACTION", "UPDATE_PAYMENT_STATUS", "APPROVE_TRANSFER", "REJECT_TRANSFER"] },
  { label: "用戶", actions: ["UPDATE_USER", "UPDATE_USER_LEVEL"] },
  { label: "系統設定", actions: ["UPDATE_SETTING"] },
  { label: "內容管理", actions: ["CREATE_NEWS", "UPDATE_NEWS", "DELETE_NEWS", "UPDATE_FURNITURE_ORDER"] },
  { label: "LINE", actions: ["CREATE_LINE_BROADCAST", "SEND_LINE_BROADCAST"] },
  { label: "發票", actions: ["VOID_INVOICE", "CREATE_ALLOWANCE"] },
  { label: "推薦", actions: ["UPDATE_REFERRAL_STATUS"] },
  { label: "權限", actions: ["CREATE_ADMIN_ROLE", "UPDATE_ADMIN_ROLE", "DELETE_ADMIN_ROLE", "ASSIGN_ADMIN_ROLE", "REMOVE_ADMIN_ROLE"] },
  { label: "會員等級", actions: ["CREATE_MEMBER_LEVEL", "UPDATE_MEMBER_LEVEL", "DELETE_MEMBER_LEVEL"] },
];

function getActionColor(action: string): string {
  if (action.includes("APPROVE") || action.includes("CREATE")) return "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400";
  if (action.includes("REJECT") || action.includes("DELETE") || action.includes("VOID") || action.includes("REMOVE")) return "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400";
  if (action.includes("UPDATE") || action.includes("ASSIGN")) return "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400";
  if (action.includes("SEND")) return "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400";
  return "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400";
}

export default function AdminLogs() {
  return <AdminDashboardLayout><AdminLogsContent /></AdminDashboardLayout>;
}

function AdminLogsContent() {
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [detailLog, setDetailLog] = useState<any>(null);

  const queryInput = useMemo(() => ({
    page,
    limit: 20,
    action: actionFilter === "all" ? undefined : actionFilter,
    startDate: startDate ? new Date(startDate + "T00:00:00") : undefined,
    endDate: endDate ? new Date(endDate + "T23:59:59") : undefined,
  }), [page, actionFilter, startDate, endDate]);

  const { data, isLoading, isError, error, refetch } = trpc.admin.activityLogs.list.useQuery(queryInput);

  const logs = ((data)?.data ?? []);
  const total = (data)?.total ?? 0;
  const totalPages = Math.ceil(total / 20);

  const clearFilters = () => {
    setActionFilter("all");
    setStartDate("");
    setEndDate("");
    setPage(1);
  };

  const hasFilters = actionFilter !== "all" || startDate || endDate;

  const formatDetails = (details: string) => {
    if (!details) return "-";
    try {
      const parsed = JSON.parse(details);
      return JSON.stringify(parsed, null, 2);
    } catch {
      return details;
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <ClipboardList className="h-6 w-6 text-primary" /> 操作日誌
        </h1>
        <p className="text-muted-foreground text-sm mt-1"><UiText id="copy.4e8bd51580c3022e18f2" fallback={"追蹤所有管理員操作記錄，方便追蹤責任歸屬"} /></p>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="sticky top-0 z-10 bg-background p-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-3">
            <div className="flex-1 min-w-0 w-full sm:w-auto">
              <label className="text-xs text-muted-foreground mb-1 block flex items-center gap-1">
                <Filter className="h-3 w-3" /> 操作類型
              </label>
              <Select value={actionFilter} onValueChange={(v) => { setActionFilter(v); setPage(1); }}>
                <SelectTrigger className="w-full sm:w-56">
                  <SelectValue placeholder="篩選操作類型" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部操作</SelectItem>
                  {ACTION_GROUPS.map(group => (
                    <div key={group.label}>
                      <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">{group.label}</div>
                      {group.actions.map(action => (
                        <SelectItem key={action} value={action}>
                          {ACTION_LABELS[action] || action}
                        </SelectItem>
                      ))}
                    </div>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-full sm:w-auto">
              <label className="text-xs text-muted-foreground mb-1 block flex items-center gap-1">
                <Calendar className="h-3 w-3" /> 開始日期
              </label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
                className="w-full sm:w-40"
              />
            </div>
            <div className="w-full sm:w-auto">
              <label className="text-xs text-muted-foreground mb-1 block flex items-center gap-1">
                <Calendar className="h-3 w-3" /> 結束日期
              </label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
                className="w-full sm:w-40"
              />
            </div>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="text-muted-foreground">
                <X className="h-4 w-4 mr-1" /> 清除篩選
              </Button>
            )}
          </div>
          <div className="mt-2 text-xs text-muted-foreground">
            共 {total} 筆記錄
          </div>
        </CardContent>
      </Card>

      {/* Logs Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
              <ClipboardList className="h-10 w-10 text-destructive/70" />
              <div>
                <p className="text-sm font-medium">操作日誌載入失敗</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {error.message || "暫時無法取得操作日誌，請稍後再試。"}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />重新載入
              </Button>
            </div>
          ) : logs.length > 0 ? (
            <>
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/30">
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground w-40">時間</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground w-36">操作</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground w-40">操作者</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground w-24">目標 ID</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">詳情</th>
                      <th className="text-center px-4 py-3 font-medium text-muted-foreground w-16">查看</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log: any) => (
                      <tr key={log.id} className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                        <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString("zh-TW")}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${getActionColor(log.action)}`}>
                            {ACTION_LABELS[log.action] || log.action}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs">{log.userEmail || `用戶 #${log.userId}` || "-"}</td>
                        <td className="px-4 py-3 font-mono text-xs">{log.targetId || "-"}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground max-w-xs truncate">
                          {log.details ? (log.details.length > 60 ? log.details.substring(0, 60) + "..." : log.details) : "-"}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <Button variant="ghost" size="sm" className="min-h-11 px-3" onClick={() => setDetailLog(log)}>
                            <Eye className="mr-1 h-3.5 w-3.5" />查看紀錄
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile */}
              <div className="sm:hidden space-y-3 p-4">
                {logs.map((log: any) => (
                  <div
                    key={log.id}
                    className="border rounded-lg p-3 space-y-1.5 cursor-pointer hover:bg-muted/20 transition-colors"
                    onClick={() => setDetailLog(log)}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getActionColor(log.action)}`}>
                        {ACTION_LABELS[log.action] || log.action}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {new Date(log.createdAt).toLocaleString("zh-TW")}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <User className="h-3 w-3" /> {log.userEmail || "-"}
                    </p>
                    {log.details && (
                      <p className="text-xs text-muted-foreground/70 truncate">{log.details}</p>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="text-center py-12">
              <ClipboardList className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">
                {hasFilters ? "沒有符合篩選條件的記錄" : "暫無操作日誌"}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft className="h-4 w-4" />上一頁
          </Button>
          <span className="text-sm text-muted-foreground">
            {page} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight className="h-4 w-4" />下一頁
          </Button>
        </div>
      )}

      {/* Detail Dialog */}
      <Dialog open={!!detailLog} onOpenChange={() => setDetailLog(null)}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-primary" /> 操作詳情
            </DialogTitle>
          </DialogHeader>
          {detailLog && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">操作類型</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getActionColor(detailLog.action)}`}>
                    {ACTION_LABELS[detailLog.action] || detailLog.action}
                  </span>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">時間</p>
                  <p className="font-medium">{new Date(detailLog.createdAt).toLocaleString("zh-TW")}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">操作者</p>
                  <p className="font-medium">{detailLog.userEmail || `用戶 #${detailLog.userId}`}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">目標 ID</p>
                  <p className="font-mono font-medium">{detailLog.targetId || "-"}</p>
                </div>
              </div>
              {detailLog.details && (
                <div>
                  <details><summary className="cursor-pointer text-sm">查看完整原始紀錄</summary>
                  <pre className="bg-muted/50 rounded-lg p-3 text-xs overflow-auto max-h-64 whitespace-pre-wrap break-all">
                    {formatDetails(detailLog.details)}
                  </pre></details>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
