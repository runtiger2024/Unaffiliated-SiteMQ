import { useState } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { FileText, Search, Ban, Receipt } from "lucide-react";
import { format } from "date-fns";

const STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  issued: { label: "已開立", variant: "default" },
  voided: { label: "已作廢", variant: "destructive" },
  allowance: { label: "已折讓", variant: "secondary" },
  failed: { label: "開立失敗", variant: "destructive" },
};

export default function AdminInvoices() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [voidDialog, setVoidDialog] = useState<{ open: boolean; id: number | null }>({ open: false, id: null });
  const [voidReason, setVoidReason] = useState("");
  const [allowanceDialog, setAllowanceDialog] = useState<{ open: boolean; id: number | null }>({ open: false, id: null });
  const [allowanceAmount, setAllowanceAmount] = useState("");
  const [allowanceReason, setAllowanceReason] = useState("");

  const utils = trpc.useUtils();
  const { data: result, isLoading } = trpc.admin.invoices.list.useQuery({
    page, limit: 20,
    status: statusFilter === "all" ? undefined : statusFilter,
    search: search || undefined,
  });

  const voidMutation = trpc.admin.invoices.void.useMutation({
    onSuccess: () => { toast.success("發票已作廢"); setVoidDialog({ open: false, id: null }); setVoidReason(""); utils.admin.invoices.list.invalidate(); },
    onError: (err) => toast.error(err.message),
  });

  const allowanceMutation = trpc.admin.invoices.allowance.useMutation({
    onSuccess: () => { toast.success("折讓已建立"); setAllowanceDialog({ open: false, id: null }); setAllowanceAmount(""); setAllowanceReason(""); utils.admin.invoices.list.invalidate(); },
    onError: (err) => toast.error(err.message),
  });

  const invoices = result?.data || [];
  const total = result?.total || 0;

  return (
    <AdminDashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">發票管理</h1>
            <p className="text-muted-foreground mt-1">管理電子發票開立、作廢、折讓</p>
          </div>
          <Badge variant="outline" className="text-lg px-3 py-1">
            共 {total} 筆
          </Badge>
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="搜尋發票號碼..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="pl-9" />
          </div>
          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部狀態</SelectItem>
              <SelectItem value="issued">已開立</SelectItem>
              <SelectItem value="voided">已作廢</SelectItem>
              <SelectItem value="allowance">已折讓</SelectItem>
              <SelectItem value="failed">開立失敗</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">載入中...</div>
        ) : invoices.length === 0 ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground">
            <FileText className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>尚無發票紀錄</p>
          </CardContent></Card>
        ) : (
          <div className="space-y-2">
            {invoices.map((inv: any) => (
              <Card key={inv.id}>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold">{inv.invoiceNumber || "待開立"}</span>
                        <Badge variant={STATUS_MAP[inv.status]?.variant || "outline"}>
                          {STATUS_MAP[inv.status]?.label || inv.status}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        訂單：{inv.orderId} · 買受人：{inv.buyerName || "個人"}
                        {inv.buyerTaxId && ` · 統編：${inv.buyerTaxId}`}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {inv.invoiceDate ? format(new Date(inv.invoiceDate), "yyyy/MM/dd") : "-"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-lg">NT$ {Number(inv.totalAmount).toLocaleString()}</span>
                      {inv.status === "issued" && (
                        <>
                          <Button variant="outline" size="sm" onClick={() => setVoidDialog({ open: true, id: inv.id })}>
                            <Ban className="w-3 h-3 mr-1" /> 作廢
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => setAllowanceDialog({ open: true, id: inv.id })}>
                            <Receipt className="w-3 h-3 mr-1" /> 折讓
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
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

      {/* 作廢 Dialog */}
      <Dialog open={voidDialog.open} onOpenChange={(o) => setVoidDialog({ open: o, id: o ? voidDialog.id : null })}>
        <DialogContent>
          <DialogHeader><DialogTitle>作廢發票</DialogTitle></DialogHeader>
          <Textarea placeholder="作廢原因..." value={voidReason} onChange={(e) => setVoidReason(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setVoidDialog({ open: false, id: null })}>取消</Button>
            <Button variant="destructive" disabled={!voidReason || voidMutation.isPending}
              onClick={() => voidDialog.id && voidMutation.mutate({ id: voidDialog.id, reason: voidReason })}>
              {voidMutation.isPending ? "處理中..." : "確認作廢"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 折讓 Dialog */}
      <Dialog open={allowanceDialog.open} onOpenChange={(o) => setAllowanceDialog({ open: o, id: o ? allowanceDialog.id : null })}>
        <DialogContent>
          <DialogHeader><DialogTitle>建立折讓</DialogTitle></DialogHeader>
          <Input type="number" placeholder="折讓金額" value={allowanceAmount} onChange={(e) => setAllowanceAmount(e.target.value)} />
          <Textarea placeholder="折讓原因..." value={allowanceReason} onChange={(e) => setAllowanceReason(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setAllowanceDialog({ open: false, id: null })}>取消</Button>
            <Button disabled={!allowanceAmount || !allowanceReason || allowanceMutation.isPending}
              onClick={() => allowanceDialog.id && allowanceMutation.mutate({ invoiceId: allowanceDialog.id, amount: Number(allowanceAmount), reason: allowanceReason })}>
              {allowanceMutation.isPending ? "處理中..." : "確認折讓"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminDashboardLayout>
  );
}
