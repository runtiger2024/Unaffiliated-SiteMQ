import { useState } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { ArrowLeftRight, CheckCircle2, XCircle, Eye, AlertCircle } from "lucide-react";
import { format } from "date-fns";

const STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "待審核", variant: "secondary" },
  reviewing: { label: "審核中", variant: "outline" },
  approved: { label: "已確認", variant: "default" },
  confirmed: { label: "已確認", variant: "default" },
  rejected: { label: "已拒絕", variant: "destructive" },
};

export default function AdminTransfers() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [rejectDialog, setRejectDialog] = useState<{ open: boolean; id: number | null }>({ open: false, id: null });
  const [rejectReason, setRejectReason] = useState("");
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  const utils = trpc.useUtils();
  const { data: result, isLoading } = trpc.admin.transfers.list.useQuery({
    page, limit: 20,
    status: statusFilter === "all" ? undefined : statusFilter,
  });

  const approveMutation = trpc.admin.transfers.approve.useMutation({
    onSuccess: () => { toast.success("轉帳已確認，款項已入帳"); utils.admin.transfers.list.invalidate(); },
    onError: (err) => toast.error(err.message),
  });

  const rejectMutation = trpc.admin.transfers.reject.useMutation({
    onSuccess: () => { toast.success("轉帳已拒絕"); setRejectDialog({ open: false, id: null }); setRejectReason(""); utils.admin.transfers.list.invalidate(); },
    onError: (err) => toast.error(err.message),
  });

  const transfers = result?.data || [];
  const total = result?.total || 0;
  const pendingCount = transfers.filter((t: any) => t.status === "pending" || t.status === "reviewing").length;

  return (
    <AdminDashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">轉帳對帳管理</h1>
            <p className="text-muted-foreground mt-1">審核用戶的銀行轉帳憑證</p>
          </div>
          <div className="flex items-center gap-2">
            {pendingCount > 0 && (
              <Badge variant="destructive" className="text-sm px-3 py-1">
                <AlertCircle className="w-3 h-3 mr-1" /> {pendingCount} 筆待審核
              </Badge>
            )}
            <Badge variant="outline" className="text-lg px-3 py-1">共 {total} 筆</Badge>
          </div>
        </div>

        <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
          <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部狀態</SelectItem>
            <SelectItem value="pending">待審核</SelectItem>
            <SelectItem value="reviewing">審核中</SelectItem>
            <SelectItem value="confirmed">已確認</SelectItem>
            <SelectItem value="rejected">已拒絕</SelectItem>
          </SelectContent>
        </Select>

        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">載入中...</div>
        ) : transfers.length === 0 ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground">
            <ArrowLeftRight className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>尚無轉帳紀錄</p>
          </CardContent></Card>
        ) : (
          <div className="space-y-2">
            {transfers.map((t: any) => {
              const status = STATUS_MAP[t.status] || { label: t.status, variant: "outline" as const };
              return (
                <Card key={t.id} className={t.status === "pending" ? "border-amber-300 bg-amber-50/50" : ""}>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">轉帳 #{t.id}</span>
                          <Badge variant={status.variant}>{status.label}</Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          金額：NT$ {Number(t.amount).toLocaleString()}
                          · 帳號末五碼：{t.accountLast5 || "-"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(t.createdAt), "yyyy/MM/dd HH:mm")}
                          {t.transferDate && ` · 轉帳日期：${format(new Date(t.transferDate), "yyyy/MM/dd")}`}
                        </p>
                        {t.rejectReason && (
                          <p className="text-xs text-red-600">拒絕原因：{t.rejectReason}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {t.receiptUrl && (
                          <Button variant="outline" size="sm" onClick={() => setPreviewImg(t.receiptUrl)}>
                            <Eye className="w-3 h-3 mr-1" /> 查看憑證
                          </Button>
                        )}
                        {(t.status === "pending" || t.status === "reviewing") && (
                          <>
                            <Button size="sm" onClick={() => approveMutation.mutate({ id: t.id })}
                              disabled={approveMutation.isPending}>
                              <CheckCircle2 className="w-3 h-3 mr-1" /> 確認
                            </Button>
                            <Button variant="destructive" size="sm"
                              onClick={() => setRejectDialog({ open: true, id: t.id })}>
                              <XCircle className="w-3 h-3 mr-1" /> 拒絕
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {total > 20 && (
          <div className="flex justify-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
            <span className="text-sm text-muted-foreground self-center">第 {page} 頁</span>
            <Button variant="outline" size="sm" disabled={page * 20 >= total} onClick={() => setPage(p => p + 1)}>下一頁</Button>
          </div>
        )}
      </div>

      {/* 拒絕 Dialog */}
      <Dialog open={rejectDialog.open} onOpenChange={(o) => setRejectDialog({ open: o, id: o ? rejectDialog.id : null })}>
        <DialogContent>
          <DialogHeader><DialogTitle>拒絕轉帳</DialogTitle></DialogHeader>
          <Textarea placeholder="拒絕原因..." value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectDialog({ open: false, id: null })}>取消</Button>
            <Button variant="destructive" disabled={!rejectReason || rejectMutation.isPending}
              onClick={() => rejectDialog.id && rejectMutation.mutate({ id: rejectDialog.id, reason: rejectReason })}>
              {rejectMutation.isPending ? "處理中..." : "確認拒絕"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 圖片預覽 */}
      <Dialog open={!!previewImg} onOpenChange={() => setPreviewImg(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>轉帳憑證</DialogTitle></DialogHeader>
          {previewImg && <img src={previewImg} alt="轉帳憑證" className="w-full rounded-lg" />}
        </DialogContent>
      </Dialog>
    </AdminDashboardLayout>
  );
}
