import { useState } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { CreditCard, Building2, Store, ArrowLeftRight } from "lucide-react";
import { format } from "date-fns";

const STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "處理中", variant: "secondary" },
  paid: { label: "已付款", variant: "default" },
  failed: { label: "失敗", variant: "destructive" },
  refunded: { label: "已退款", variant: "outline" },
  expired: { label: "已過期", variant: "destructive" },
};

const METHOD_ICONS: Record<string, any> = {
  credit_card: CreditCard, atm: Building2, cvs_code: Store, barcode: Store, transfer: ArrowLeftRight,
};
const METHOD_LABELS: Record<string, string> = {
  credit_card: "信用卡", atm: "ATM", cvs_code: "超商代碼", barcode: "超商條碼", transfer: "銀行轉帳",
};

export default function AdminPayments() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");

  const utils = trpc.useUtils();
  const { data: result, isLoading } = trpc.admin.payments.list.useQuery({
    page, limit: 20,
    status: statusFilter === "all" ? undefined : statusFilter,
    relatedType: typeFilter === "all" ? undefined : typeFilter,
  });

  const updateStatusMutation = trpc.admin.payments.updateStatus.useMutation({
    onSuccess: () => { toast.success("狀態已更新"); utils.admin.payments.list.invalidate(); },
    onError: (err) => toast.error(err.message),
  });

  const payments = result?.data || [];
  const total = result?.total || 0;

  return (
    <AdminDashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">付款管理</h1>
            <p className="text-muted-foreground mt-1">管理所有付款紀錄和交易狀態</p>
          </div>
          <Badge variant="outline" className="text-lg px-3 py-1">共 {total} 筆</Badge>
        </div>

        <div className="flex gap-3">
          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部狀態</SelectItem>
              <SelectItem value="pending">處理中</SelectItem>
              <SelectItem value="paid">已付款</SelectItem>
              <SelectItem value="failed">失敗</SelectItem>
              <SelectItem value="refunded">已退款</SelectItem>
              <SelectItem value="expired">已過期</SelectItem>
            </SelectContent>
          </Select>
          <Select value={typeFilter} onValueChange={(v) => { setTypeFilter(v); setPage(1); }}>
            <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部類型</SelectItem>
              <SelectItem value="shipment">集運單</SelectItem>
              <SelectItem value="wallet_topup">錢包儲值</SelectItem>
              <SelectItem value="furniture">傢俱訂單</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">載入中...</div>
        ) : payments.length === 0 ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground">
            <CreditCard className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>尚無付款紀錄</p>
          </CardContent></Card>
        ) : (
          <div className="space-y-2">
            {payments.map((p: any) => {
              const Icon = METHOD_ICONS[p.paymentMethod] || CreditCard;
              const status = STATUS_MAP[p.status] || { label: p.status, variant: "outline" as const };
              return (
                <Card key={p.id}>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                          <Icon className="w-5 h-5 text-primary" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{METHOD_LABELS[p.paymentMethod] || p.paymentMethod}</span>
                            <Badge variant={status.variant}>{status.label}</Badge>
                            <Badge variant="outline">
                              {p.relatedType === "shipment" ? "集運單" : p.relatedType === "wallet_topup" ? "儲值" : "傢俱"}
                            </Badge>
                          </div>
                          <p className="text-sm text-muted-foreground font-mono">{p.merchantTradeNo}</p>
                          <p className="text-xs text-muted-foreground">
                            {format(new Date(p.createdAt), "yyyy/MM/dd HH:mm")}
                            {p.ecpayTradeNo && ` · ECPay: ${p.ecpayTradeNo}`}
                          </p>
                        </div>
                      </div>
                      <div className="text-right flex items-center gap-3">
                        <span className="font-bold text-lg">NT$ {Number(p.amount).toLocaleString()}</span>
                        {p.status === "pending" && (
                          <Button variant="outline" size="sm"
                            onClick={() => updateStatusMutation.mutate({ id: p.id, status: "paid" })}>
                            標記已付
                          </Button>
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
    </AdminDashboardLayout>
  );
}
