import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { StickyNote, Loader2, Eye, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Streamdown } from "streamdown";

export default function AdminNotes() {
  return <AdminDashboardLayout><AdminNotesContent /></AdminDashboardLayout>;
}

function AdminNotesContent() {
  const [page, setPage] = useState(1);
  const [viewItem, setViewItem] = useState<any>(null);

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.admin.activityLogs.list.useQuery({ page, limit: 20 });

  // Admin notes management uses notes.list from public + admin activity logs
  // For now, show activity logs as the admin notes management
  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">筆記管理</h1>
        <p className="text-muted-foreground">管理社區筆記與活動日誌</p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="pb-2 font-medium text-muted-foreground">ID</th>
                <th className="pb-2 font-medium text-muted-foreground">操作</th>
                <th className="pb-2 font-medium text-muted-foreground">操作者</th>
                <th className="pb-2 font-medium text-muted-foreground">目標 ID</th>
                <th className="pb-2 font-medium text-muted-foreground">時間</th>
                <th className="pb-2 font-medium text-muted-foreground">詳情</th>
              </tr>
            </thead>
            <tbody>
              {items.map((log: any) => (
                <tr key={log.id} className="border-b hover:bg-muted/50">
                  <td className="py-3 text-muted-foreground">{log.id}</td>
                  <td className="py-3">
                    <span className="text-xs px-2 py-0.5 rounded bg-blue-100 text-blue-700">{log.action}</span>
                  </td>
                  <td className="py-3">{log.userEmail || log.userId}</td>
                  <td className="py-3 text-muted-foreground">{log.targetId || "-"}</td>
                  <td className="py-3 text-muted-foreground text-xs">{new Date(log.createdAt).toLocaleString("zh-TW")}</td>
                  <td className="py-3">
                    {log.details && (
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setViewItem(log)}>
                        <Eye className="h-4 w-4" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {total > 20 && (
            <div className="flex justify-center gap-2 pt-4">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
              <span className="text-sm text-muted-foreground self-center">第 {page} / {Math.ceil(total / 20)} 頁</span>
              <Button variant="outline" size="sm" disabled={items.length < 20} onClick={() => setPage(p => p + 1)}>下一頁</Button>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-20">
          <StickyNote className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無活動日誌</p>
        </div>
      )}

      <Dialog open={!!viewItem} onOpenChange={(o) => !o && setViewItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>活動詳情</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-3">
              <div className="text-sm"><span className="text-muted-foreground">操作：</span>{viewItem.action}</div>
              <div className="text-sm"><span className="text-muted-foreground">操作者：</span>{viewItem.userEmail}</div>
              <div className="text-sm"><span className="text-muted-foreground">時間：</span>{new Date(viewItem.createdAt).toLocaleString("zh-TW")}</div>
              <div>
                <span className="text-sm text-muted-foreground">詳情：</span>
                <pre className="mt-1 text-xs bg-muted p-3 rounded overflow-auto max-h-60">
                  {(() => {
                    try { return JSON.stringify(JSON.parse(viewItem.details), null, 2); } catch { return viewItem.details; }
                  })()}
                </pre>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
