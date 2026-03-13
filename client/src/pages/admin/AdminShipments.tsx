import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Truck, Loader2, Search, Edit, Eye, Package, Printer, FileSpreadsheet, XCircle, CheckCircle2, AlertTriangle, Trash2, ImageIcon, ZoomIn, Pencil, Save, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useState, useRef } from "react";
import { toast } from "sonner";

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  PENDING_PAYMENT: { label: "待付款", color: "bg-orange-100 text-orange-700" },
  AWAITING_REVIEW: { label: "待審核", color: "bg-yellow-100 text-yellow-700" },
  PENDING: { label: "待處理", color: "bg-blue-100 text-blue-700" },
  PROCESSING: { label: "處理中", color: "bg-indigo-100 text-indigo-700" },
  SHIPPED: { label: "已出貨", color: "bg-purple-100 text-purple-700" },
  DELIVERED: { label: "已送達", color: "bg-green-100 text-green-700" },
  CANCELLED: { label: "已取消", color: "bg-gray-100 text-gray-700" },
  RETURNED: { label: "已退回", color: "bg-red-100 text-red-700" },
};

export default function AdminShipments() {
  return <AdminDashboardLayout><AdminShipmentsContent /></AdminDashboardLayout>;
}

function AdminShipmentsContent() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [hasProofFilter, setHasProofFilter] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [viewId, setViewId] = useState<number | null>(null);
  const [printId, setPrintId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({
    status: "", adminNote: "", totalCost: "", totalWeight: "", trackingNumberTW: "",
  });

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.admin.shipments.list.useQuery({ page, limit: 20, status: statusFilter, search: search || undefined, hasProof: hasProofFilter || undefined });
  const { data: badgeCounts } = trpc.admin.badgeCounts.useQuery(undefined, { refetchInterval: 30000 });
  const proofPendingCount = (badgeCounts as any)?.shipmentsWithProof ?? 0;
  const { data: detail, isLoading: detailLoading } = trpc.admin.shipments.getById.useQuery(
    { id: viewId! }, { enabled: viewId !== null }
  );
  const { data: printDetail, isLoading: printLoading } = trpc.admin.shipments.getById.useQuery(
    { id: printId! }, { enabled: printId !== null }
  );

  const [rejectItem, setRejectItem] = useState<any>(null);
  const [proofImageUrl, setProofImageUrl] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const [noteValue, setNoteValue] = useState("");

  const updateMutation = trpc.admin.shipments.updateStatus.useMutation({
    onSuccess: () => { toast.success("集運單已更新"); setEditItem(null); utils.admin.shipments.list.invalidate(); utils.admin.shipments.getById.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const saveNoteMutation = trpc.admin.shipments.updateStatus.useMutation({
    onSuccess: () => {
      toast.success("備註已儲存");
      setEditingNote(false);
      utils.admin.shipments.list.invalidate();
      utils.admin.shipments.getById.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const rejectMutation = trpc.admin.shipments.reject.useMutation({
    onSuccess: () => { toast.success("集運單已退回，費用已退還"); setRejectItem(null); setRejectReason(""); utils.admin.shipments.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const batchDeleteMutation = trpc.admin.shipments.batchDelete.useMutation({
    onSuccess: (result) => {
      toast.success(`已删除 ${result.deleted} 筆集運單${result.skipped > 0 ? `，${result.skipped} 筆無法删除（狀態不符）` : ""}`);
      setSelectedIds([]); setSelectMode(false);
      utils.admin.shipments.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const batchApproveMutation = trpc.admin.shipments.batchApprove.useMutation({
    onSuccess: (result) => {
      toast.success(`已審核通過 ${result.approved} 筆集運單${result.skipped > 0 ? `，${result.skipped} 筆非待審核狀態已跳過` : ""}`);
      setSelectedIds([]); setSelectMode(false);
      utils.admin.shipments.list.invalidate();
      utils.admin.badgeCounts.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const [overdueDays, setOverdueDays] = useState(3);
  const [showOverduePanel, setShowOverduePanel] = useState(false);
  const sendOverdueRemindersMutation = trpc.admin.shipments.sendOverdueReminders.useMutation({
    onSuccess: (result) => {
      toast.success(`已發送 ${result.sent} 封提醒（共 ${result.total} 筆逾期）${result.failed > 0 ? `，${result.failed} 封發送失敗` : ""}`);
      setShowOverduePanel(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const deleteMutation = trpc.admin.shipments.delete.useMutation({
    onSuccess: () => {
      toast.success("集運單已刪除");
      utils.admin.shipments.list.invalidate();
      utils.admin.badgeCounts.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const exportMutation = trpc.admin.shipments.export.useMutation({
    onSuccess: (result) => {
      // Convert base64 to blob and download
      const byteChars = atob(result.base64);
      const byteNums = new Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
      const byteArray = new Uint8Array(byteNums);
      const blob = new Blob([byteArray], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`已匯出 ${result.count} 筆集運單`);
    },
    onError: (e) => toast.error(`匯出失敗: ${e.message}`),
  });

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  const DELETABLE = ["CANCELLED", "RETURNED", "PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"];
  const deletableItems = items.filter((s: any) => DELETABLE.includes(s.status));
  const toggleSelect = (id: number) => setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const toggleSelectAll = () => {
    const deletableIds = deletableItems.map((s: any) => s.id);
    setSelectedIds(prev => prev.length === deletableIds.length ? [] : deletableIds);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">集運單管理</h1>
          <p className="text-muted-foreground">管理所有集運單</p>
        </div>
        {proofPendingCount > 0 && (
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 cursor-pointer hover:bg-red-100 transition-colors"
            onClick={() => { setStatusFilter("AWAITING_REVIEW"); setHasProofFilter(false); setPage(1); }}
            title="有付款憑證待審核"
          >
            <ImageIcon className="h-4 w-4" />
            <span className="text-sm font-medium">付款憑證待審核</span>
            <span className="inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1 rounded-full bg-red-500 text-white text-xs font-bold">
              {proofPendingCount > 99 ? "99+" : proofPendingCount}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="搜尋集運單號..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <Button
          variant="outline" size="sm"
          disabled={exportMutation.isPending}
          onClick={() => exportMutation.mutate({ status: statusFilter, search: search || undefined })}
        >
          {exportMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <FileSpreadsheet className="h-4 w-4 mr-1" />}
          匯出 Excel
        </Button>
        <div className="flex gap-2 flex-wrap">
          <Button variant={!statusFilter && !hasProofFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setHasProofFilter(false); setPage(1); }}>全部</Button>
          {Object.entries(STATUS_MAP).slice(0, 5).map(([key, { label }]) => (
            <Button key={key} variant={statusFilter === key && !hasProofFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setHasProofFilter(false); setPage(1); }}>{label}</Button>
          ))}
          <Button
            variant={hasProofFilter ? "default" : "outline"}
            size="sm"
            className={hasProofFilter ? "" : "border-orange-300 text-orange-700 hover:bg-orange-50"}
            onClick={() => { setHasProofFilter(!hasProofFilter); setStatusFilter(undefined); setPage(1); }}
          >
            <ImageIcon className="h-3.5 w-3.5 mr-1" />
            有憑證
          </Button>
        </div>
      </div>

      {/* Batch Actions */}
      {items.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => { setSelectMode(!selectMode); setSelectedIds([]); }}>
            {selectMode ? "取消選取" : "批量操作"}
          </Button>
          {selectMode && (
            <>
              <Button variant="outline" size="sm" onClick={toggleSelectAll}>
                {selectedIds.length === deletableItems.length && deletableItems.length > 0 ? "取消全選" : "全選可删除"}
              </Button>
              <Button
                size="sm"
                className="bg-green-600 hover:bg-green-700 text-white"
                disabled={selectedIds.length === 0 || batchApproveMutation.isPending}
                onClick={() => {
                  const awaitingIds = selectedIds.filter(id => items.find((s: any) => s.id === id)?.status === "AWAITING_REVIEW");
                  if (awaitingIds.length === 0) { toast.error("所選集運單中沒有待審核狀態的訂單"); return; }
                  if (confirm(`確定審核通過 ${awaitingIds.length} 筆待審核集運單？`)) {
                    batchApproveMutation.mutate({ ids: awaitingIds });
                  }
                }}
              >
                {batchApproveMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <CheckCircle2 className="h-3 w-3 mr-1" />}
                批量審核 ({selectedIds.filter(id => items.find((s: any) => s.id === id)?.status === "AWAITING_REVIEW").length})
              </Button>
              <Button
                variant="destructive" size="sm"
                disabled={selectedIds.length === 0 || batchDeleteMutation.isPending}
                onClick={() => {
                  if (confirm(`確定要批量删除 ${selectedIds.length} 筆集運單？未取消的集運單將自動取消並退款，包裹將退回已入倉狀態。`)) {
                    batchDeleteMutation.mutate({ ids: selectedIds });
                  }
                }}
              >
                {batchDeleteMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Trash2 className="h-3 w-3 mr-1" />}
                批量删除 ({selectedIds.length})
              </Button>
            </>
          )}
          {/* Overdue Reminder Button */}
          <Button
            variant="outline" size="sm"
            className="ml-auto border-amber-300 text-amber-700 hover:bg-amber-50"
            onClick={() => setShowOverduePanel(!showOverduePanel)}
          >
            逾期付款提醒
          </Button>
        </div>
      )}
      {/* Overdue Reminder Panel */}
      {showOverduePanel && (
        <div className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
          <span className="text-sm text-amber-800">對 PENDING_PAYMENT 超過</span>
          <Input
            type="number"
            min={1} max={30}
            value={overdueDays}
            onChange={(e) => setOverdueDays(Number(e.target.value))}
            className="w-16 h-8 text-center"
          />
          <span className="text-sm text-amber-800">天未上傳憑證的客戶發送 LINE 提醒</span>
          <Button
            size="sm"
            className="bg-amber-600 hover:bg-amber-700 text-white"
            disabled={sendOverdueRemindersMutation.isPending}
            onClick={() => {
              if (confirm(`確定對所有超過 ${overdueDays} 天未付款的客戶發送 LINE 提醒？`)) {
                sendOverdueRemindersMutation.mutate({ overdueDays });
              }
            }}
          >
            {sendOverdueRemindersMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
            發送提醒
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShowOverduePanel(false)}><X className="h-4 w-4" /></Button>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                {selectMode && <th className="pb-2 w-8"></th>}
                <th className="pb-2 font-medium text-muted-foreground">集運單號</th>
                <th className="pb-2 font-medium text-muted-foreground">收件人</th>
                <th className="pb-2 font-medium text-muted-foreground">狀態</th>
                <th className="pb-2 font-medium text-muted-foreground">費用</th>
                <th className="pb-2 font-medium text-muted-foreground">建立時間</th>
                <th className="pb-2 font-medium text-muted-foreground">操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((s: any) => (
                <tr key={s.id} className={`border-b hover:bg-muted/50 ${selectedIds.includes(s.id) ? "bg-primary/5" : ""}`}>
                  {selectMode && (
                    <td className="py-3">
                      {DELETABLE.includes(s.status) && (
                        <Checkbox checked={selectedIds.includes(s.id)} onCheckedChange={() => toggleSelect(s.id)} />
                      )}
                    </td>
                  )}
                  <td className="py-3 font-mono text-xs">
                    <div className="flex items-center gap-1.5">
                      {s.shipmentNo}
                      {s.paymentProof && s.paymentProof !== "WALLET_PAY" && s.status === "AWAITING_REVIEW" && (
                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-red-500 text-white text-[10px] font-bold" title="有付款憑證待審核">!</span>
                      )}
                    </div>
                  </td>
                  <td className="py-3">{s.recipientName}</td>
                  <td className="py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[s.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                      {STATUS_MAP[s.status]?.label ?? s.status}
                    </span>
                  </td>
                  <td className="py-3">{s.totalCost ? `NT$ ${s.totalCost}` : "-"}</td>
                  <td className="py-3 text-muted-foreground text-xs">{new Date(s.createdAt).toLocaleDateString("zh-TW")}</td>
                  <td className="py-3 flex gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setViewId(s.id)} title="查看詳情"><Eye className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => {
                      setEditItem(s);
                      setEditForm({
                        status: s.status, adminNote: s.adminNote ?? "",
                        totalCost: s.totalCost ?? "", totalWeight: s.totalWeight ?? "",
                        trackingNumberTW: s.trackingNumberTW ?? "",
                      });
                    }} title="編輯"><Edit className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setPrintId(s.id)} title="列印/報關"><Printer className="h-4 w-4" /></Button>
                    {s.status === "AWAITING_REVIEW" && (
                      <>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-green-600" onClick={() => {
                          if (confirm("確定審核通過此集運單？")) {
                            updateMutation.mutate({ id: s.id, status: "PENDING" });
                          }
                        }} title="審核通過"><CheckCircle2 className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-red-600" onClick={() => {
                          setRejectItem(s);
                          setRejectReason("");
                        }} title="退回"><XCircle className="h-4 w-4" /></Button>
                      </>
                    )}
                    {["CANCELLED", "RETURNED", "PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"].includes(s.status) && (
                      <Button
                        variant="ghost" size="icon"
                        className="h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50"
                        disabled={deleteMutation.isPending}
                        onClick={() => {
                          if (confirm(`確定要永久刪除集運單 ${s.shipmentNo}？\n此操作無法復原，相關包裹將被釋放回包裹清單。`)) {
                            deleteMutation.mutate({ id: s.id });
                          }
                        }}
                        title="永久刪除"
                      >
                        <Trash2 className="h-4 w-4" />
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
          <Truck className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無集運單</p>
        </div>
      )}

      {/* Edit Dialog */}
      <Dialog open={!!editItem} onOpenChange={(o) => !o && setEditItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>更新集運單 - {editItem?.shipmentNo}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>狀態</Label>
              <Select value={editForm.status} onValueChange={(v) => setEditForm(f => ({ ...f, status: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(STATUS_MAP).map(([key, { label }]) => (
                    <SelectItem key={key} value={key}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div><Label>費用 (NT$)</Label><Input value={editForm.totalCost} onChange={(e) => setEditForm(f => ({ ...f, totalCost: e.target.value }))} type="number" /></div>
              <div><Label>總重 (kg)</Label><Input value={editForm.totalWeight} onChange={(e) => setEditForm(f => ({ ...f, totalWeight: e.target.value }))} type="number" /></div>
            </div>
            <div><Label>台灣追蹤號</Label><Input value={editForm.trackingNumberTW} onChange={(e) => setEditForm(f => ({ ...f, trackingNumberTW: e.target.value }))} /></div>
            <div><Label>管理員備註</Label><Textarea value={editForm.adminNote} onChange={(e) => setEditForm(f => ({ ...f, adminNote: e.target.value }))} /></div>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
              <Button onClick={() => {
                updateMutation.mutate({
                  id: editItem.id,
                  status: editForm.status,
                  adminNote: editForm.adminNote || undefined,
                  totalCost: editForm.totalCost ? parseFloat(editForm.totalCost) : undefined,
                  totalWeight: editForm.totalWeight ? parseFloat(editForm.totalWeight) : undefined,
                  trackingNumberTW: editForm.trackingNumberTW || undefined,
                });
              }} disabled={updateMutation.isPending}>
                {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}更新
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Detail Dialog */}
      <Dialog open={viewId !== null} onOpenChange={(o) => { if (!o) { setViewId(null); setEditingNote(false); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>集運單詳情</DialogTitle></DialogHeader>
          {detailLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : detail ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">集運單號：</span>{detail.shipmentNo}</div>
                <div><span className="text-muted-foreground">狀態：</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[detail.status]?.color ?? ""}`}>
                    {STATUS_MAP[detail.status]?.label ?? detail.status}
                  </span>
                </div>
                <div><span className="text-muted-foreground">收件人：</span>{detail.recipientName}</div>
                <div><span className="text-muted-foreground">電話：</span>{detail.phone}</div>
                <div className="col-span-2"><span className="text-muted-foreground">地址：</span>{detail.shippingAddress}</div>
                {detail.idNumber && <div><span className="text-muted-foreground">身分證：</span>{detail.idNumber}</div>}
                {detail.totalCost && <div><span className="text-muted-foreground">費用：</span>NT$ {detail.totalCost}</div>}
                {detail.totalWeight && <div><span className="text-muted-foreground">總重：</span>{detail.totalWeight} kg</div>}
                {detail.trackingNumberTW && <div className="col-span-2"><span className="text-muted-foreground">台灣追蹤號：</span>{detail.trackingNumberTW}</div>}
              </div>
              {/* Payment Proof Section */}
              {detail.paymentProof && (
                <div className="border rounded-lg p-3">
                  <h4 className="font-medium mb-2 flex items-center gap-2">
                    <ImageIcon className="h-4 w-4" />
                    付款憑證
                    {detail.paymentProof !== "WALLET_PAY" && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-normal">銀行轉帳</span>
                    )}
                  </h4>
                  {detail.paymentProof === "WALLET_PAY" ? (
                    <p className="text-sm text-muted-foreground">此訂單使用錢包餘額付款</p>
                  ) : (
                    <div className="space-y-2">
                      <div
                        className="relative cursor-pointer group"
                        onClick={() => setProofImageUrl(detail.paymentProof)}
                      >
                        <img
                          src={detail.paymentProof}
                          alt="付款憑證"
                          className="max-w-full rounded-lg border max-h-48 object-contain"
                        />
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 rounded-lg transition-colors flex items-center justify-center">
                          <ZoomIn className="h-6 w-6 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">點擊圖片可放大查看</p>
                      {(detail as any).paymentProofUploadedAt && (
                        <p className="text-xs text-muted-foreground">
                          上傳時間：{new Date((detail as any).paymentProofUploadedAt).toLocaleString("zh-TW")}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
              {/* Admin Note Inline Edit */}
              <div className="border rounded-lg p-3">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-medium text-sm flex items-center gap-1.5">
                    <Pencil className="h-3.5 w-3.5" />
                    管理員備註
                  </h4>
                  {!editingNote && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => { setNoteValue(detail.adminNote ?? ""); setEditingNote(true); }}
                    >
                      <Pencil className="h-3 w-3 mr-1" />
                      編輯
                    </Button>
                  )}
                </div>
                {editingNote ? (
                  <div className="space-y-2">
                    <Textarea
                      value={noteValue}
                      onChange={(e) => setNoteValue(e.target.value)}
                      placeholder="輸入管理員備註..."
                      rows={3}
                      className="text-sm"
                      autoFocus
                    />
                    <div className="flex gap-2 justify-end">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => setEditingNote(false)}
                        disabled={saveNoteMutation.isPending}
                      >
                        <X className="h-3 w-3 mr-1" />
                        取消
                      </Button>
                      <Button
                        size="sm"
                        className="h-7 px-3 text-xs"
                        onClick={() => saveNoteMutation.mutate({ id: detail.id, adminNote: noteValue })}
                        disabled={saveNoteMutation.isPending}
                      >
                        {saveNoteMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Save className="h-3 w-3 mr-1" />}
                        儲存
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground min-h-[2rem]">
                    {detail.adminNote || <span className="italic">尚無備註</span>}
                  </p>
                )}
              </div>
              {/* Quick Approve/Reject for AWAITING_REVIEW */}
              {detail.status === "AWAITING_REVIEW" && (
                <div className="flex gap-2 pt-1">
                  <Button
                    className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                    onClick={() => {
                      if (confirm(`確定審核通過集運單 ${detail.shipmentNo}？`)) {
                        updateMutation.mutate({ id: detail.id, status: "PENDING" });
                        setViewId(null);
                      }
                    }}
                    disabled={updateMutation.isPending}
                  >
                    <CheckCircle2 className="h-4 w-4 mr-1" />
                    審核通過
                  </Button>
                  <Button
                    variant="destructive"
                    className="flex-1"
                    onClick={() => {
                      setRejectItem(detail);
                      setRejectReason("");
                      setViewId(null);
                    }}
                  >
                    <XCircle className="h-4 w-4 mr-1" />
                    退回
                  </Button>
                </div>
              )}
              {(detail as any).packages?.length > 0 && (
                <div>
                  <h4 className="font-medium mb-2">包含包裹 ({(detail as any).packages.length})</h4>
                  <div className="space-y-2">
                    {(detail as any).packages.map((pkg: any) => (
                      <div key={pkg.id} className="flex items-center gap-2 text-sm p-2 bg-muted/50 rounded">
                        <Package className="h-4 w-4 text-muted-foreground" />
                        <span>{pkg.productName || "未命名"}</span>
                        <span className="text-muted-foreground">({pkg.trackingNumber})</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Payment Proof Lightbox */}
      <Dialog open={!!proofImageUrl} onOpenChange={(o) => !o && setProofImageUrl(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader><DialogTitle>付款憑證</DialogTitle></DialogHeader>
          {proofImageUrl && (
            <div className="flex justify-center">
              <img
                src={proofImageUrl}
                alt="付款憑證"
                className="max-w-full max-h-[70vh] object-contain rounded-lg"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Print / Customs Dialog */}
      <PrintCustomsDialog
        open={printId !== null}
        onOpenChange={(o) => !o && setPrintId(null)}
        detail={printDetail}
        loading={printLoading}
      />

      {/* Reject Dialog */}
      <Dialog open={!!rejectItem} onOpenChange={(o) => !o && setRejectItem(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="h-5 w-5" />
              退回集運單 - {rejectItem?.shipmentNo}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              退回後，包裹將釋放回客戶的包裹清單（狀態恢復為已入庫），已收取的費用將退回客戶錢包餘額和積分。
            </p>
            <div>
              <Label>退回原因 *</Label>
              <Textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="請說明退回原因..."
                rows={3}
              />
            </div>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
              <Button
                variant="destructive"
                onClick={() => {
                  if (!rejectReason.trim()) { toast.error("請填寫退回原因"); return; }
                  rejectMutation.mutate({ id: rejectItem.id, returnReason: rejectReason });
                }}
                disabled={rejectMutation.isPending}
              >
                {rejectMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                確認退回
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Print / Customs Declaration Dialog ───
function PrintCustomsDialog({ open, onOpenChange, detail, loading }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: any;
  loading: boolean;
}) {
  const printRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"shipment" | "customs">("shipment");

  const handlePrint = () => {
    if (!printRef.current) return;
    const printContent = printRef.current.innerHTML;
    const win = window.open("", "_blank", "width=800,height=600");
    if (!win) { toast.error("無法開啟列印視窗，請允許彈出視窗"); return; }
    win.document.write(`
      <!DOCTYPE html>
      <html><head><title>${mode === "shipment" ? "集運單" : "報關明細"} - ${detail?.shipmentNo ?? ""}</title>
      <style>
        body { font-family: "Noto Sans TC", "Microsoft JhengHei", sans-serif; padding: 20px; color: #111; }
        table { width: 100%; border-collapse: collapse; margin: 12px 0; }
        th, td { border: 1px solid #333; padding: 6px 10px; text-align: left; font-size: 13px; }
        th { background: #f0f0f0; font-weight: 600; }
        h1 { font-size: 20px; text-align: center; margin-bottom: 4px; }
        h2 { font-size: 15px; margin: 16px 0 8px; border-bottom: 1px solid #ccc; padding-bottom: 4px; }
        .header-info { display: flex; justify-content: space-between; font-size: 12px; color: #555; margin-bottom: 16px; }
        .stamp-area { margin-top: 40px; display: flex; justify-content: space-around; }
        .stamp-box { text-align: center; width: 120px; }
        .stamp-box .line { border-top: 1px solid #333; margin-top: 60px; padding-top: 4px; font-size: 12px; }
        @media print { body { padding: 10px; } }
      </style></head><body>${printContent}</body></html>
    `);
    win.document.close();
    win.focus();
    setTimeout(() => { win.print(); }, 300);
  };

  const pkgs = (detail as any)?.packages ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {mode === "shipment" ? <Printer className="h-5 w-5" /> : <FileSpreadsheet className="h-5 w-5" />}
            {mode === "shipment" ? "集運單列印" : "報關明細"}
          </DialogTitle>
        </DialogHeader>

        {/* Mode Toggle */}
        <div className="flex gap-2 mb-2">
          <Button variant={mode === "shipment" ? "default" : "outline"} size="sm" onClick={() => setMode("shipment")} className="gap-1">
            <Printer className="h-3.5 w-3.5" /> 集運單
          </Button>
          <Button variant={mode === "customs" ? "default" : "outline"} size="sm" onClick={() => setMode("customs")} className="gap-1">
            <FileSpreadsheet className="h-3.5 w-3.5" /> 報關明細
          </Button>
        </div>

        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : detail ? (
          <>
            {/* Printable Content */}
            <div ref={printRef} className="border rounded-lg p-4 bg-white text-black text-sm">
              {mode === "shipment" ? (
                <ShipmentPrintContent detail={detail} pkgs={pkgs} />
              ) : (
                <CustomsPrintContent detail={detail} pkgs={pkgs} />
              )}
            </div>

            <DialogFooter className="gap-2">
              <DialogClose asChild><Button variant="outline">關閉</Button></DialogClose>
              <Button onClick={handlePrint} className="gap-1">
                <Printer className="h-4 w-4" /> 列印
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ShipmentPrintContent({ detail, pkgs }: { detail: any; pkgs: any[] }) {
  return (
    <div>
      <h1>小跑豬物流 - 集運單</h1>
      <div className="header-info" style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", color: "#555", marginBottom: "16px" }}>
        <span>集運單號：{detail.shipmentNo}</span>
        <span>日期：{new Date(detail.createdAt).toLocaleDateString("zh-TW")}</span>
      </div>

      <h2 style={{ fontSize: "15px", margin: "16px 0 8px", borderBottom: "1px solid #ccc", paddingBottom: "4px" }}>收件人資訊</h2>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "12px 0" }}>
        <tbody>
          <tr>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600, width: "120px" }}>收件人</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.recipientName}</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600, width: "120px" }}>電話</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.phone}</td>
          </tr>
          <tr>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>身分證號</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.idNumber || "-"}</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>配送方式</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.carrierType || "專車派送"}</td>
          </tr>
          <tr>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>地址</td>
            <td colSpan={3} style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.shippingAddress}</td>
          </tr>
          {detail.note && (
            <tr>
              <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>備註</td>
              <td colSpan={3} style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.note}</td>
            </tr>
          )}
        </tbody>
      </table>

      <h2 style={{ fontSize: "15px", margin: "16px 0 8px", borderBottom: "1px solid #ccc", paddingBottom: "4px" }}>包裹明細 ({pkgs.length} 件)</h2>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "12px 0" }}>
        <thead>
          <tr>
            <th style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>#</th>
            <th style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>追蹤號碼</th>
            <th style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>商品名稱</th>
            <th style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>數量</th>
          </tr>
        </thead>
        <tbody>
          {pkgs.map((pkg: any, idx: number) => (
            <tr key={pkg.id}>
              <td style={{ border: "1px solid #333", padding: "6px 10px", textAlign: "center" }}>{idx + 1}</td>
              <td style={{ border: "1px solid #333", padding: "6px 10px", fontFamily: "monospace", fontSize: "12px" }}>{pkg.trackingNumber || "-"}</td>
              <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{pkg.productName || "未命名"}</td>
              <td style={{ border: "1px solid #333", padding: "6px 10px", textAlign: "center" }}>{pkg.quantity ?? 1}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 style={{ fontSize: "15px", margin: "16px 0 8px", borderBottom: "1px solid #ccc", paddingBottom: "4px" }}>費用摘要</h2>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "12px 0" }}>
        <tbody>
          <tr>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600, width: "150px" }}>總重量</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.totalWeight ? `${detail.totalWeight} kg` : "待秤重"}</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600, width: "150px" }}>總費用</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px", fontWeight: 600 }}>{detail.totalCost ? `NT$ ${Number(detail.totalCost).toLocaleString()}` : "待報價"}</td>
          </tr>
          {detail.trackingNumberTW && (
            <tr>
              <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>台灣追蹤號</td>
              <td colSpan={3} style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.trackingNumberTW}</td>
            </tr>
          )}
        </tbody>
      </table>

      <div style={{ marginTop: "40px", display: "flex", justifyContent: "space-around" }}>
        <div style={{ textAlign: "center", width: "120px" }}>
          <div style={{ borderTop: "1px solid #333", marginTop: "60px", paddingTop: "4px", fontSize: "12px" }}>倉庫確認</div>
        </div>
        <div style={{ textAlign: "center", width: "120px" }}>
          <div style={{ borderTop: "1px solid #333", marginTop: "60px", paddingTop: "4px", fontSize: "12px" }}>客戶簽收</div>
        </div>
      </div>
    </div>
  );
}

function CustomsPrintContent({ detail, pkgs }: { detail: any; pkgs: any[] }) {
  return (
    <div>
      <h1>報關明細表</h1>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", color: "#555", marginBottom: "16px" }}>
        <span>集運單號：{detail.shipmentNo}</span>
        <span>日期：{new Date().toLocaleDateString("zh-TW")}</span>
      </div>

      <h2 style={{ fontSize: "15px", margin: "16px 0 8px", borderBottom: "1px solid #ccc", paddingBottom: "4px" }}>進口人資訊</h2>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "12px 0" }}>
        <tbody>
          <tr>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600, width: "120px" }}>進口人</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.recipientName}</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600, width: "120px" }}>身分證號</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.idNumber || "-"}</td>
          </tr>
          <tr>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>電話</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.phone}</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>統一編號</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.taxId || "-"}</td>
          </tr>
          <tr>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>地址</td>
            <td colSpan={3} style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.shippingAddress}</td>
          </tr>
        </tbody>
      </table>

      <h2 style={{ fontSize: "15px", margin: "16px 0 8px", borderBottom: "1px solid #ccc", paddingBottom: "4px" }}>貨物明細</h2>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "12px 0" }}>
        <thead>
          <tr>
            <th style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>序號</th>
            <th style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>追蹤號碼</th>
            <th style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>品名</th>
            <th style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>數量</th>
            <th style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>商品連結</th>
          </tr>
        </thead>
        <tbody>
          {pkgs.map((pkg: any, idx: number) => (
            <tr key={pkg.id}>
              <td style={{ border: "1px solid #333", padding: "6px 10px", textAlign: "center" }}>{idx + 1}</td>
              <td style={{ border: "1px solid #333", padding: "6px 10px", fontFamily: "monospace", fontSize: "12px" }}>{pkg.trackingNumber || "-"}</td>
              <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{pkg.productName || "未命名"}</td>
              <td style={{ border: "1px solid #333", padding: "6px 10px", textAlign: "center" }}>{pkg.quantity ?? 1}</td>
              <td style={{ border: "1px solid #333", padding: "6px 10px", fontSize: "11px", wordBreak: "break-all" }}>{pkg.productUrl || "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 style={{ fontSize: "15px", margin: "16px 0 8px", borderBottom: "1px solid #ccc", paddingBottom: "4px" }}>運輸資訊</h2>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "12px 0" }}>
        <tbody>
          <tr>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600, width: "150px" }}>包裹件數</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{pkgs.length} 件</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600, width: "150px" }}>總重量</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.totalWeight ? `${detail.totalWeight} kg` : "待秤重"}</td>
          </tr>
          <tr>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>配送方式</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.carrierType || "專車派送"}</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px", background: "#f0f0f0", fontWeight: 600 }}>申報金額</td>
            <td style={{ border: "1px solid #333", padding: "6px 10px" }}>{detail.totalCost ? `NT$ ${Number(detail.totalCost).toLocaleString()}` : "待報價"}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ marginTop: "24px", fontSize: "11px", color: "#666" }}>
        <p>* 本報關明細僅供參考，實際報關以海關核定為準。</p>
        <p>* 所有進口貨物均依中華民國海關規定辦理報關手續。</p>
      </div>

      <div style={{ marginTop: "40px", display: "flex", justifyContent: "space-around" }}>
        <div style={{ textAlign: "center", width: "120px" }}>
          <div style={{ borderTop: "1px solid #333", marginTop: "60px", paddingTop: "4px", fontSize: "12px" }}>報關行</div>
        </div>
        <div style={{ textAlign: "center", width: "120px" }}>
          <div style={{ borderTop: "1px solid #333", marginTop: "60px", paddingTop: "4px", fontSize: "12px" }}>進口人</div>
        </div>
      </div>
    </div>
  );
}
