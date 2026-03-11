import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ClipboardList, Loader2, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

const ACTION_LABELS: Record<string, string> = {
  UPDATE_PACKAGE: "更新包裹",
  UPDATE_SHIPMENT: "更新集運單",
  APPROVE_TRANSACTION: "審核交易",
  REJECT_TRANSACTION: "拒絕交易",
  UPDATE_USER: "更新用戶",
  UPDATE_FURNITURE_ORDER: "更新傢俱訂單",
  UPDATE_SETTING: "更新設定",
  CREATE_NEWS: "建立新聞",
  UPDATE_NEWS: "更新新聞",
  DELETE_NEWS: "刪除新聞",
};

export default function AdminLogs() {
  return <AdminDashboardLayout><AdminLogsContent /></AdminDashboardLayout>;
}

function AdminLogsContent() {
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState<string>("all");
  const { data, isLoading } = trpc.admin.activityLogs.list.useQuery({
    page,
    limit: 20,
    action: actionFilter === "all" ? undefined : actionFilter,
  });

  const logs = ((data as any)?.data ?? []) as any[];
  const total = (data as any)?.total ?? 0;
  const totalPages = Math.ceil(total / 20);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <ClipboardList className="h-6 w-6 text-primary" /> 活動日誌
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          追蹤所有管理員操作記錄
        </p>
      </div>

      {/* Filter */}
      <div className="flex items-center gap-3">
        <Select value={actionFilter} onValueChange={setActionFilter}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="篩選操作類型" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部操作</SelectItem>
            {Object.entries(ACTION_LABELS).map(([key, label]) => (
              <SelectItem key={key} value={key}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-sm text-muted-foreground">共 {total} 筆記錄</span>
      </div>

      {/* Logs Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : logs.length > 0 ? (
            <>
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/30">
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">時間</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">操作</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">操作者</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">目標 ID</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">詳情</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log: any) => (
                      <tr key={log.id} className="border-b last:border-0 hover:bg-muted/20">
                        <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString("zh-TW")}
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium">
                            {ACTION_LABELS[log.action] || log.action}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs">{log.userEmail || log.userId || "-"}</td>
                        <td className="px-4 py-3 font-mono text-xs">{log.targetId || "-"}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground max-w-xs truncate">
                          {log.details || "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile */}
              <div className="sm:hidden space-y-3 p-4">
                {logs.map((log: any) => (
                  <div key={log.id} className="border rounded-lg p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium">
                        {ACTION_LABELS[log.action] || log.action}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {new Date(log.createdAt).toLocaleString("zh-TW")}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{log.userEmail || "-"}</p>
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
              <p className="text-sm text-muted-foreground">暫無活動日誌</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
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
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
