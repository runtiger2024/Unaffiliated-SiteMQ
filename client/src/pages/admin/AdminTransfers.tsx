import { useState } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { ArrowLeftRight, CheckCircle2, XCircle, Eye, AlertCircle, FileImage, CreditCard, RefreshCw, Search } from "lucide-react";
import { TRANSFER_STATUS_MAP as STATUS_MAP } from "@/lib/statusMaps";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatDateShort } from "@/lib/format";

// ─── 付款方式中文名稱 ───
function paymentMethodLabel(method: string) {
  const map: Record<string, string> = {
    TRANSFER: "銀行轉帳",
    WALLET: "錢包扣款",
    ECPAY_CREDIT: "綠界信用卡",
    ECPAY_ATM: "綠界ATM",
    ECPAY_CVS: "綠界超商",
    NEWEBPAY_CREDIT: "藍新信用卡",
    NEWEBPAY_VACC: "藍新ATM",
    NEWEBPAY_CVS: "藍新超商",
  };
  return map[method] || method;
}

function QueryErrorState({
  title,
  error,
  onRetry,
}: {
  title: string;
  error: { message?: string } | null;
  onRetry: () => void;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
        <AlertCircle className="h-10 w-10 text-destructive/70" />
        <div>
          <p className="font-medium">{title}載入失敗</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {error?.message || "暫時無法取得資料，請稍後再試。"}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />重新載入
        </Button>
      </CardContent>
    </Card>
  );
}

// ─── 付款憑證審核 Tab（集運單手動轉帳憑證）───
function ShipmentProofTab() {
  const [page, setPage] = useState(1);
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [rejectDialog, setRejectDialog] = useState<{ open: boolean; id: number | null }>({ open: false, id: null });
  const [rejectReason, setRejectReason] = useState("");
  const utils = trpc.useUtils();

  const { data: result, isLoading, isError, error, refetch } = trpc.admin.shipments.list.useQuery({
page,
limit: 20,
status: "AWAITING_REVIEW",
    hasProof: true,
  });

  const approveMutation = trpc.admin.shipments.updateStatus.useMutation({
    onSuccess: () => {
      toast.success("付款憑證已審核通過，集運單已進入待處理狀態");
      utils.admin.shipments.list.invalidate();
      utils.admin.badgeCounts.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const rejectMutation = trpc.admin.shipments.updateStatus.useMutation({
    onSuccess: () => {
      toast.success("已退回付款憑證，集運單已退回待付款狀態");
      setRejectDialog({ open: false, id: null });
      setRejectReason("");
      utils.admin.shipments.list.invalidate();
      utils.admin.badgeCounts.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const items = (result?.data ?? []) as any[];
  const total = result?.total ?? 0;

  return (
    <div className="space-y-4">
      {isLoading ? (
        <div className="text-center py-12 text-muted-foreground">載入中...</div>
      ) : isError ? (
        <QueryErrorState title="付款憑證審核清單" error={error} onRetry={() => void refetch()} />
      ) : items.length === 0 ? (
<Card>
<CardContent className="py-12 text-center text-muted-foreground">
<FileImage className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p className="font-medium">目前無待審核的付款憑證</p>
            <p className="text-sm mt-1">客戶上傳轉帳憑證後會顯示在此處</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((s: any) => (
            <Card key={s.id} className="border-amber-300 bg-amber-50/30">
              <CardContent className="p-4">
                <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-base">{s.shipmentNo}</span>
                      <Badge variant="outline" className="text-amber-700 border-amber-400 bg-amber-50">待審核</Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-sm text-muted-foreground">
                      <span>客戶：<span className="text-foreground font-medium">{s.userName || s.recipientName || "-"}</span></span>
                      <span>會員編號：<span className="text-foreground">{s.userMemberNo || "-"}</span></span>
                      <span>應付金額：<span className="text-foreground font-semibold text-red-600">NT$ {Number(s.totalCost || 0).toLocaleString()}</span></span>
                      <span>包裹數：<span className="text-foreground">{s.packageCount || "-"} 件</span></span>
                    </div>
                    {s.paymentProofUploadedAt && (
                      <p className="text-xs text-muted-foreground">
                        憑證上傳時間：{new Date(s.paymentProofUploadedAt).toLocaleString("zh-TW")}
                      </p>
                    )}
                    {s.note && <p className="text-xs text-muted-foreground">客戶備註：{s.note}</p>}
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {s.paymentProof && (
                      <Button variant="outline" size="sm" onClick={() => setPreviewImg(s.paymentProof)}>
                        <Eye className="w-3 h-3 mr-1" /> 查看憑證
                      </Button>
                    )}
                    <Button
                      size="sm"
                      className="bg-green-600 hover:bg-green-700 text-white"
                      onClick={() => approveMutation.mutate({ id: s.id, status: "PENDING" })}
                      disabled={approveMutation.isPending}
                    >
                      <CheckCircle2 className="w-3 h-3 mr-1" /> 審核通過
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => setRejectDialog({ open: true, id: s.id })}
                    >
                      <XCircle className="w-3 h-3 mr-1" /> 退回
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <PaginationBar page={page} total={total} limit={20} onPageChange={setPage} />

      {/* 退回 Dialog */}
      <Dialog open={rejectDialog.open} onOpenChange={(o) => setRejectDialog({ open: o, id: o ? rejectDialog.id : null })}>
        <DialogContent>
          <DialogHeader><DialogTitle>退回付款憑證</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">退回後集運單狀態將回到「待付款」，請填寫退回原因讓客戶知道需要重新上傳。</p>
          <Textarea
            placeholder="退回原因（例如：憑證圖片不清晰、金額不符等）"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectDialog({ open: false, id: null })}>取消</Button>
            <Button
              variant="destructive"
              disabled={!rejectReason || rejectMutation.isPending}
              onClick={() => rejectDialog.id && rejectMutation.mutate({
                id: rejectDialog.id,
                status: "PENDING_PAYMENT",
                adminNote: `付款憑證退回：${rejectReason}`,
              } as any)}
            >
              {rejectMutation.isPending ? "處理中..." : "確認退回"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 圖片預覽 */}
      <Dialog open={!!previewImg} onOpenChange={() => setPreviewImg(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>付款憑證</DialogTitle></DialogHeader>
          {previewImg && <img src={previewImg} alt="付款憑證" className="w-full rounded-lg max-h-[70vh] object-contain" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── 線上付款記錄 Tab（藍新/綠界已付款集運單）───
function OnlinePaymentTab() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");

  const { data: result, isLoading, isError, error, refetch } = trpc.admin.shipments.list.useQuery({
page,
limit: 20,
onlinePayment: true,
    search: search || undefined,
  });

  const items = (result?.data ?? []) as any[];
  const total = result?.total ?? 0;

  function handleSearch() {
    setSearch(searchInput);
    setPage(1);
  }

  function getOnlinePaymentInfo(paymentProof: string) {
    if (paymentProof?.startsWith("ECPAY:")) {
      return { label: "綠界支付", color: "text-blue-600", orderNo: paymentProof.replace("ECPAY:", "") };
    }
    if (paymentProof?.startsWith("NEWEBPAY:")) {
      return { label: "藍新金流", color: "text-indigo-600", orderNo: paymentProof.replace("NEWEBPAY:", "") };
    }
    return { label: "線上付款", color: "text-gray-600", orderNo: paymentProof };
  }

  return (
    <div className="space-y-4">
      {/* 搜尋列 */}
      <div className="flex gap-2">
        <Input
          placeholder="搜尋集運單編號或收件人..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSearch()}
          className="max-w-xs"
        />
        <Button variant="outline" size="sm" onClick={handleSearch}>
          <Search className="w-4 h-4 mr-1" /> 搜尋
        </Button>
        {search && (
          <Button variant="ghost" size="sm" onClick={() => { setSearch(""); setSearchInput(""); setPage(1); }}>
            清除
          </Button>
        )}
        <Badge variant="outline" className="ml-auto text-sm px-3 py-1">共 {total} 筆</Badge>
      </div>

      {isLoading ? (
        <div className="text-center py-12 text-muted-foreground">載入中...</div>
      ) : isError ? (
        <QueryErrorState title="線上付款記錄" error={error} onRetry={() => void refetch()} />
      ) : items.length === 0 ? (
<Card>
<CardContent className="py-12 text-center text-muted-foreground">
<CreditCard className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p className="font-medium">目前無線上付款記錄</p>
            <p className="text-sm mt-1">客戶透過藍新金流或綠界支付完成付款後會顯示在此處</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((s: any) => {
            const payInfo = getOnlinePaymentInfo(s.paymentProof || "");
            return (
              <Card key={s.id} className="border-blue-200 bg-blue-50/20">
                <CardContent className="p-4">
                  <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                    <div className="flex-1 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-base">{s.shipmentNo}</span>
                        <Badge variant="outline" className={`border-blue-300 bg-blue-50 ${payInfo.color}`}>
                          <CreditCard className="w-3 h-3 mr-1" />
                          {payInfo.label}已付款
                        </Badge>
                        <Badge variant="secondary" className="text-xs">
                          {s.status === "AWAITING_REVIEW" ? "已付款" :
                           s.status === "PENDING" ? "已付款" :
                           s.status === "PROCESSING" ? "處理中" :
                           s.status === "SHIPPED" ? "已出貨" :
                           s.status === "DELIVERED" ? "已送達" :
                           s.status === "CANCELLED" ? "已取消" : s.status}
                        </Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-sm text-muted-foreground">
                        <span>客戶：<span className="text-foreground font-medium">{s.userName || s.recipientName || "-"}</span></span>
                        <span>會員編號：<span className="text-foreground">{s.userMemberNo || "-"}</span></span>
                        <span>付款金額：<span className="text-foreground font-semibold text-green-600">NT$ {Number(s.totalCost || 0).toLocaleString()}</span></span>
                        <span>付款方式：<span className="text-foreground">{paymentMethodLabel(s.paymentMethod || "")}</span></span>
                      </div>
                      <div className="text-xs text-muted-foreground space-y-0.5">
                        <p>交易編號：<span className="font-mono text-foreground">{payInfo.orderNo}</span></p>
                        {s.paymentProofUploadedAt && (
                          <p>付款時間：{new Date(s.paymentProofUploadedAt).toLocaleString("zh-TW")}</p>
                        )}
                        {!s.paymentProofUploadedAt && s.updatedAt && (
                          <p>更新時間：{new Date(s.updatedAt).toLocaleString("zh-TW")}</p>
                        )}
                      </div>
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
  );
}

// ─── 銀行轉帳申請 Tab（bank_transfers 表）───
function BankTransferTab() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [rejectDialog, setRejectDialog] = useState<{ open: boolean; id: number | null }>({ open: false, id: null });
  const [rejectReason, setRejectReason] = useState("");
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const utils = trpc.useUtils();

  const { data: result, isLoading, isError, error, refetch } = trpc.admin.transfers.list.useQuery({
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
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {pendingCount > 0 && (
            <Badge variant="destructive" className="animate-pulse">{pendingCount} 筆待處理</Badge>
          )}
          <Badge variant="outline" className="text-lg px-3 py-1">共 {total} 筆</Badge>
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
      </div>
      {isLoading ? (
        <div className="text-center py-12 text-muted-foreground">載入中...</div>
      ) : isError ? (
        <QueryErrorState title="銀行轉帳申請" error={error} onRetry={() => void refetch()} />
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
                        {formatDate(t.createdAt)}
                        {t.transferDate && ` · 轉帳日期：${formatDateShort(t.transferDate)}`}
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
                            <CheckCircle2 className="w-3 h-3 mr-1" /> 確認入帳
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
      <PaginationBar page={page} total={total} limit={20} onPageChange={setPage} />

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

      <Dialog open={!!previewImg} onOpenChange={() => setPreviewImg(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>轉帳憑證</DialogTitle></DialogHeader>
          {previewImg && <img src={previewImg} alt="轉帳憑證" className="w-full rounded-lg" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── 主頁面 ───
export default function AdminTransfers() {
  const { data: badgeCounts } = trpc.admin.badgeCounts.useQuery(undefined, { refetchInterval: 30000 });
  const bc = badgeCounts as any;
  const proofCount = Number(bc?.shipmentsWithProof || 0);
  const transferCount = Number(bc?.transfers || 0);
  const onlinePaymentCount = Number(bc?.onlinePayments || 0);

  return (
    <AdminDashboardLayout>
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <ArrowLeftRight className="w-6 h-6 text-primary" />
          <h1 className="text-2xl font-bold">轉帳對帳</h1>
          {(proofCount + transferCount) > 0 && (
            <Badge variant="destructive" className="animate-pulse">
              {proofCount + transferCount} 筆待處理
            </Badge>
          )}
        </div>

        {(proofCount + transferCount) > 0 && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>
              {proofCount > 0 && `${proofCount} 筆集運單付款憑證待審核`}
              {proofCount > 0 && transferCount > 0 && "，"}
              {transferCount > 0 && `${transferCount} 筆銀行轉帳申請待確認`}
            </span>
          </div>
        )}

        <Tabs defaultValue="proof">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="proof" className="relative">
              付款憑證審核
              {proofCount > 0 && (
                <Badge variant="destructive" className="ml-2 text-xs px-1.5 py-0 h-5">
                  {proofCount}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="bank" className="relative">
              銀行轉帳申請
              {transferCount > 0 && (
                <Badge variant="destructive" className="ml-2 text-xs px-1.5 py-0 h-5">
                  {transferCount}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="online" className="relative">
              線上付款記錄
              {onlinePaymentCount > 0 && (
                <Badge variant="secondary" className="ml-2 text-xs px-1.5 py-0 h-5 bg-blue-100 text-blue-700">
                  {onlinePaymentCount}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="proof" className="mt-4">
            <ShipmentProofTab />
          </TabsContent>
          <TabsContent value="bank" className="mt-4">
            <BankTransferTab />
          </TabsContent>
          <TabsContent value="online" className="mt-4">
            <OnlinePaymentTab />
          </TabsContent>
        </Tabs>
      </div>
    </AdminDashboardLayout>
  );
}
