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
import { toast } from "sonner";
import { ArrowLeftRight, CheckCircle2, XCircle, Eye, AlertCircle, FileImage } from "lucide-react";
import { TRANSFER_STATUS_MAP as STATUS_MAP } from "@/lib/statusMaps";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatDateShort } from "@/lib/format";

// ─── 付款憑證審核 Tab（集運單手動轉帳憑證）───
function ShipmentProofTab() {
  const [page, setPage] = useState(1);
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [rejectDialog, setRejectDialog] = useState<{ open: boolean; id: number | null }>({ open: false, id: null });
  const [rejectReason, setRejectReason] = useState("");
  const utils = trpc.useUtils();

  const { data: result, isLoading } = trpc.admin.shipments.list.useQuery({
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

// ─── 銀行轉帳申請 Tab（bank_transfers 表）───
function BankTransferTab() {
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
          <TabsList className="grid w-full grid-cols-2">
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
          </TabsList>
          <TabsContent value="proof" className="mt-4">
            <ShipmentProofTab />
          </TabsContent>
          <TabsContent value="bank" className="mt-4">
            <BankTransferTab />
          </TabsContent>
        </Tabs>
      </div>
    </AdminDashboardLayout>
  );
}
