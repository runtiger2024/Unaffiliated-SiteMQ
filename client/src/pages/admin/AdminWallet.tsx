import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Wallet, Loader2, CheckCircle, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const TX_TYPE_MAP: Record<string, string> = {
  DEPOSIT: "儲値", WITHDRAWAL: "提款", PAYMENT: "付款", REFUND: "退款", REWARD: "獎勵", ADMIN_ADJUST: "管理員調整",
};
const TX_STATUS_MAP: Record<string, { label: string; color: string }> = {
  PENDING: { label: "待審核", color: "bg-yellow-100 text-yellow-700" },
  APPROVED: { label: "已通過", color: "bg-green-100 text-green-700" },
  REJECTED: { label: "已拒絕", color: "bg-red-100 text-red-700" },
  COMPLETED: { label: "已完成", color: "bg-blue-100 text-blue-700" },
};

export default function AdminWallet() {
  return <AdminDashboardLayout><AdminWalletContent /></AdminDashboardLayout>;
}

function AdminWalletContent() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string | undefined>("PENDING");
  const [typeFilter, setTypeFilter] = useState<string | undefined>();
  const [rejectId, setRejectId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.admin.transactions.list.useQuery({ page, limit: 20, status: statusFilter, type: typeFilter });

  const approveMutation = trpc.admin.transactions.approve.useMutation({
    onSuccess: () => { toast.success("交易已通過"); utils.admin.transactions.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const rejectMutation = trpc.admin.transactions.reject.useMutation({
    onSuccess: () => { toast.success("交易已拒絕"); setRejectId(null); setRejectReason(""); utils.admin.transactions.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">錢包管理</h1>
        <p className="text-muted-foreground">審核用戶的儲值與提款申請</p>
      </div>

      <div className="flex gap-2 flex-wrap">
        <Button variant={!statusFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setPage(1); }}>全部</Button>
        {Object.entries(TX_STATUS_MAP).map(([key, { label }]) => (
          <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setPage(1); }}>{label}</Button>
        ))}
      </div>
      {/* Type filter - highlight ADMIN_ADJUST for audit */}
      <div className="flex gap-2 flex-wrap items-center">
        <span className="text-xs text-muted-foreground">類型：</span>
        <Button variant={!typeFilter ? "secondary" : "outline"} size="sm" onClick={() => { setTypeFilter(undefined); setPage(1); }}>全部</Button>
        {Object.entries(TX_TYPE_MAP).map(([key, label]) => (
          <Button
            key={key}
            variant={typeFilter === key ? "default" : "outline"}
            size="sm"
            className={key === "ADMIN_ADJUST" ? "border-orange-400 text-orange-600 hover:bg-orange-50" : ""}
            onClick={() => { setTypeFilter(typeFilter === key ? undefined : key); setPage(1); }}
          >
            {label}
            {key === "ADMIN_ADJUST" && <span className="ml-1 text-[10px] bg-orange-100 text-orange-600 px-1 rounded">稽核</span>}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="pb-2 font-medium text-muted-foreground">ID</th>
                <th className="pb-2 font-medium text-muted-foreground">用戶</th>
                <th className="pb-2 font-medium text-muted-foreground">類型</th>
                <th className="pb-2 font-medium text-muted-foreground">金額</th>
                <th className="pb-2 font-medium text-muted-foreground">狀態</th>
                <th className="pb-2 font-medium text-muted-foreground">備註</th>
                <th className="pb-2 font-medium text-muted-foreground">時間</th>
                <th className="pb-2 font-medium text-muted-foreground">操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((tx: any) => (
                <tr key={tx.id} className="border-b hover:bg-muted/50">
                  <td className="py-3 text-muted-foreground">{tx.id}</td>
                  <td className="py-3">{tx.userName ?? tx.userId}</td>
                  <td className="py-3">{TX_TYPE_MAP[tx.type] ?? tx.type}</td>
                  <td className="py-3 font-medium">NT$ {tx.amount}</td>
                  <td className="py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${TX_STATUS_MAP[tx.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                      {TX_STATUS_MAP[tx.status]?.label ?? tx.status}
                    </span>
                  </td>
                  <td className="py-3 text-muted-foreground text-xs max-w-[150px] truncate">{tx.note || "-"}</td>
                  <td className="py-3 text-muted-foreground text-xs">{new Date(tx.createdAt).toLocaleDateString("zh-TW")}</td>
                  <td className="py-3">
                    {tx.status === "PENDING" && (
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-green-600" onClick={() => {
                          if (confirm("確定通過此交易？")) approveMutation.mutate({ id: tx.id });
                        }}><CheckCircle className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setRejectId(tx.id)}>
                          <XCircle className="h-4 w-4" />
                        </Button>
                      </div>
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
          <Wallet className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無交易紀錄</p>
        </div>
      )}

      <Dialog open={rejectId !== null} onOpenChange={(o) => { if (!o) { setRejectId(null); setRejectReason(""); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>拒絕交易</DialogTitle></DialogHeader>
          <div><Label>拒絕原因</Label><Textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} /></div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
            <Button variant="destructive" onClick={() => { rejectMutation.mutate({ id: rejectId!, reason: rejectReason || undefined }); }} disabled={rejectMutation.isPending}>
              {rejectMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}確認拒絕
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
