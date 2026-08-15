import { useState } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { CreditCard, Building2, Store, ArrowLeftRight, Search, User, Phone, Mail, Hash, Calendar, ExternalLink, RefreshCw } from "lucide-react";
import { PAYMENT_STATUS_MAP as STATUS_MAP } from "@/lib/statusMaps";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatCurrency } from "@/lib/format";

const METHOD_ICONS: Record<string, any> = {
  credit_card: CreditCard, atm: Building2, cvs_code: Store, barcode: Store, transfer: ArrowLeftRight,
};
const METHOD_LABELS: Record<string, string> = {
  credit_card: "信用卡", atm: "ATM 轉帳", cvs_code: "超商代碼", barcode: "超商條碼", transfer: "銀行轉帳",
};
const RELATED_TYPE_LABELS: Record<string, string> = {
  shipment: "集運單", wallet_topup: "錢包儲值", furniture: "傢俱訂單",
};

export default function AdminPayments() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedPaymentIds, setSelectedPaymentIds] = useState<number[]>([]);
  const utils = trpc.useUtils();

  const { data: result, isLoading, isError, error: listError, refetch: refetchPayments } = trpc.admin.payments.list.useQuery({
    page, limit: 20,
    status: statusFilter === "all" ? undefined : statusFilter,
    relatedType: typeFilter === "all" ? undefined : typeFilter,
    search: search || undefined,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
  });

  const updateStatusMutation = trpc.admin.payments.updateStatus.useMutation({
    onSuccess: () => {
      toast.success("狀態已更新，集運單狀態已同步更新");
      utils.admin.payments.list.invalidate();
      // 後端會同步更新集運單狀態，需一並重新整理集運單列表
      utils.admin.shipments.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const payments = result?.data || [];
  const total = result?.total || 0;
  const pendingVisibleIds = payments.filter((payment: any) => payment.status === "pending").map((payment: any) => payment.id);
  const allPendingSelected = pendingVisibleIds.length > 0 && pendingVisibleIds.every((id: number) => selectedPaymentIds.includes(id));

  const handleSearch = () => { setSearch(searchInput); setPage(1); };
  const toggleSelected = (id: number) => setSelectedPaymentIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  const toggleAllPending = () => setSelectedPaymentIds(allPendingSelected ? [] : pendingVisibleIds);
  const handleBulkStatus = async (status: "paid" | "failed") => {
    if (!selectedPaymentIds.length) return;
    const selectedIds = [...selectedPaymentIds];
    const results = await Promise.allSettled(selectedIds.map((id) => updateStatusMutation.mutateAsync({ id, status })));
    const succeeded = results.filter((result) => result.status === "fulfilled").length;
    const failed = results.length - succeeded;
    if (succeeded) toast.success(`已完成 ${succeeded} 筆付款${status === "paid" ? "確認" : "駁回"}`);
    if (failed) toast.error(`${failed} 筆付款未完成，請重新整理後確認狀態。`);
    setSelectedPaymentIds([]);
    await utils.admin.payments.list.invalidate();
    await utils.admin.shipments.list.invalidate();
  };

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

        {selectedPaymentIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3">
            <span className="text-sm font-medium">已選取 {selectedPaymentIds.length} 筆待處理付款</span>
            <Button size="sm" onClick={() => handleBulkStatus("paid")} disabled={updateStatusMutation.isPending}>批量標記已付</Button>
            <Button size="sm" variant="destructive" onClick={() => handleBulkStatus("failed")} disabled={updateStatusMutation.isPending}>批量駁回</Button>
            <Button size="sm" variant="ghost" onClick={() => setSelectedPaymentIds([])} disabled={updateStatusMutation.isPending}>取消選取</Button>
          </div>
        )}

        {/* 篩選列 */}
        <div className="flex flex-wrap gap-3">
          <div className="flex gap-2 flex-1 min-w-[240px]">
            <Input
              placeholder="搜尋會員姓名、編號、Email..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              className="flex-1"
            />
            <Button variant="outline" size="icon" onClick={handleSearch}>
              <Search className="w-4 h-4" />
            </Button>
          </div>
          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部狀態</SelectItem>
              <SelectItem value="pending">處理中</SelectItem>
              <SelectItem value="paid">已付款</SelectItem>
              <SelectItem value="failed">失敗</SelectItem>
              <SelectItem value="refunded">已退款</SelectItem>
              <SelectItem value="cancelled">已取消</SelectItem>
            </SelectContent>
          </Select>
          <Select value={typeFilter} onValueChange={(v) => { setTypeFilter(v); setPage(1); }}>
            <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部類型</SelectItem>
              <SelectItem value="shipment">集運單</SelectItem>
              <SelectItem value="wallet_topup">錢包儲值</SelectItem>
              <SelectItem value="furniture">傢俱訂單</SelectItem>
            </SelectContent>
          </Select>
          <Input type="date" aria-label="開始日期" value={startDate} onChange={(e) => { setStartDate(e.target.value); setPage(1); }} className="w-[150px]" />
          <Input type="date" aria-label="結束日期" value={endDate} onChange={(e) => { setEndDate(e.target.value); setPage(1); }} className="w-[150px]" />
          {(search || statusFilter !== "all" || typeFilter !== "all" || startDate || endDate) && (
            <Button variant="ghost" size="sm" onClick={() => { setSearch(""); setSearchInput(""); setStatusFilter("all"); setTypeFilter("all"); setStartDate(""); setEndDate(""); setPage(1); }}>
              <RefreshCw className="w-4 h-4 mr-1" /> 清除篩選
            </Button>
          )}
        </div>

        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">載入中...</div>
        ) : isError ? (
          <Card className="border-destructive/30 bg-destructive/5">
            <CardContent className="py-12 text-center">
              <p className="font-medium text-destructive">無法載入付款紀錄</p>
              <p className="mt-1 text-sm text-muted-foreground">{listError?.message || "請確認網路連線後再試一次。"}</p>
              <Button variant="outline" className="mt-4" onClick={() => refetchPayments()}>重新載入</Button>
            </CardContent>
          </Card>
        ) : payments.length === 0 ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground">
            <CreditCard className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>尚無付款紀錄</p>
          </CardContent></Card>
        ) : (
          <div className="space-y-3">
            {pendingVisibleIds.length > 0 && (
              <label className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
                <input type="checkbox" checked={allPendingSelected} onChange={toggleAllPending} disabled={updateStatusMutation.isPending} />
                全選本頁 {pendingVisibleIds.length} 筆待處理付款
              </label>
            )}
            {payments.map((p: any) => {
              const Icon = METHOD_ICONS[p.paymentMethod] || CreditCard;
              const status = STATUS_MAP[p.status] || { label: p.status, variant: "outline" as const };
              return (
                <Card key={p.id} className="hover:shadow-md transition-shadow">
                  <CardContent className="p-4">
                    <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                      {p.status === "pending" && (
                        <input
                          type="checkbox"
                          aria-label={`選取付款 ${p.id}`}
                          checked={selectedPaymentIds.includes(p.id)}
                          onChange={() => toggleSelected(p.id)}
                          disabled={updateStatusMutation.isPending}
                          className="mt-3 h-4 w-4"
                        />
                      )}
                      {/* 付款方式圖示 */}
                      <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <Icon className="w-5 h-5 text-primary" />
                      </div>

                      {/* 主要資訊 */}
                      <div className="flex-1 min-w-0 space-y-2">
                        {/* 第一行：付款方式、狀態、類型 */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{METHOD_LABELS[p.paymentMethod] || p.paymentMethod}</span>
                          <Badge variant={status.variant}>{status.label}</Badge>
                          <Badge variant="outline" className="bg-muted/50">
                            {RELATED_TYPE_LABELS[p.relatedType] || p.relatedType}
                            {p.relatedType === "shipment" && p.shipmentNo ? `：${p.shipmentNo}` : p.relatedId ? ` #${p.relatedId}` : ""}
                          </Badge>
                        </div>

                        {/* 第二行：會員資訊 */}
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                          {p.userName && (
                            <span className="flex items-center gap-1">
                              <User className="w-3.5 h-3.5" />
                              {p.userName}
                            </span>
                          )}
                          {p.userMemberNo && (
                            <span className="flex items-center gap-1">
                              <Hash className="w-3.5 h-3.5" />
                              {p.userMemberNo}
                            </span>
                          )}
                          {p.userPhone && (
                            <span className="flex items-center gap-1">
                              <Phone className="w-3.5 h-3.5" />
                              {p.userPhone}
                            </span>
                          )}
                          {p.userEmail && (
                            <span className="flex items-center gap-1">
                              <Mail className="w-3.5 h-3.5" />
                              {p.userEmail}
                            </span>
                          )}
                        </div>

                        {/* 第三行：交易編號、時間 */}
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span className="font-mono">訂單號：{p.merchantTradeNo}</span>
                          {p.ecpayTradeNo && <span className="font-mono">ECPay：{p.ecpayTradeNo}</span>}
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            建立：{formatDate(p.createdAt)}
                          </span>
                          {p.paymentDate && (
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              付款：{formatDate(p.paymentDate)}
                            </span>
                          )}
                        </div>

                        {/* ATM/超商 虛擬帳號資訊 */}
                        {(p.vAccount || p.paymentNo) && (
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs bg-muted/50 rounded px-2 py-1">
                            {p.bankCode && <span>銀行代碼：<span className="font-mono font-medium">{p.bankCode}</span></span>}
                            {p.vAccount && <span>虛擬帳號：<span className="font-mono font-medium">{p.vAccount}</span></span>}
                            {p.paymentNo && <span>繳費代碼：<span className="font-mono font-medium">{p.paymentNo}</span></span>}
                            {p.expireDate && <span>到期：{formatDate(p.expireDate)}</span>}
                          </div>
                        )}

                        {/* 錯誤訊息 */}
                        {p.errorMessage && (
                          <p className="text-xs text-destructive bg-destructive/10 rounded px-2 py-1">{p.errorMessage}</p>
                        )}
                      </div>

                      {/* 右側：金額與操作 */}
                      <div className="flex flex-col items-end gap-2 flex-shrink-0">
                        <span className="font-bold text-xl">{formatCurrency(Number(p.amount))}</span>
                        {p.refundAmount && Number(p.refundAmount) > 0 && (
                          <span className="text-xs text-muted-foreground">退款：{formatCurrency(Number(p.refundAmount))}</span>
                        )}
                        {p.status === "pending" && (
                          <Button variant="outline" size="sm"
                            onClick={() => updateStatusMutation.mutate({ id: p.id, status: "paid" })}
                            disabled={updateStatusMutation.isPending}>
                            標記已付
                          </Button>
                        )}
                        {p.relatedType === "shipment" && p.relatedId && (
                          <Button variant="ghost" size="sm" asChild>
                            <a href={`/admin/shipments?id=${p.relatedId}`} className="flex items-center gap-1 text-xs">
                              <ExternalLink className="w-3 h-3" /> 查看集運單
                            </a>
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
        <PaginationBar page={page} total={total} limit={20} onPageChange={setPage} />
      </div>
    </AdminDashboardLayout>
  );
}
