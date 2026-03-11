import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Truck, Loader2, Search, Edit, Eye, Package } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  AWAITING_REVIEW: { label: "待審核", color: "bg-yellow-100 text-yellow-700" },
  PENDING: { label: "待處理", color: "bg-blue-100 text-blue-700" },
  PROCESSING: { label: "處理中", color: "bg-indigo-100 text-indigo-700" },
  AWAITING_PAYMENT: { label: "待付款", color: "bg-orange-100 text-orange-700" },
  PAYMENT_CONFIRMED: { label: "已付款", color: "bg-teal-100 text-teal-700" },
  SHIPPED: { label: "已出貨", color: "bg-purple-100 text-purple-700" },
  DELIVERED: { label: "已送達", color: "bg-green-100 text-green-700" },
  CANCELLED: { label: "已取消", color: "bg-gray-100 text-gray-700" },
};

export default function AdminShipments() {
  return <AdminDashboardLayout><AdminShipmentsContent /></AdminDashboardLayout>;
}

function AdminShipmentsContent() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [editItem, setEditItem] = useState<any>(null);
  const [viewId, setViewId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({
    status: "", adminNote: "", totalCost: "", totalWeight: "", trackingNumberTW: "",
  });

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.admin.shipments.list.useQuery({ page, limit: 20, status: statusFilter, search: search || undefined });
  const { data: detail, isLoading: detailLoading } = trpc.admin.shipments.getById.useQuery(
    { id: viewId! }, { enabled: viewId !== null }
  );

  const updateMutation = trpc.admin.shipments.updateStatus.useMutation({
    onSuccess: () => { toast.success("集運單已更新"); setEditItem(null); utils.admin.shipments.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">集運單管理</h1>
        <p className="text-muted-foreground">管理所有集運單</p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="搜尋集運單號..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant={!statusFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setPage(1); }}>全部</Button>
          {Object.entries(STATUS_MAP).slice(0, 5).map(([key, { label }]) => (
            <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setPage(1); }}>{label}</Button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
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
                <tr key={s.id} className="border-b hover:bg-muted/50">
                  <td className="py-3 font-mono text-xs">{s.shipmentNo}</td>
                  <td className="py-3">{s.recipientName}</td>
                  <td className="py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[s.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                      {STATUS_MAP[s.status]?.label ?? s.status}
                    </span>
                  </td>
                  <td className="py-3">{s.totalCost ? `NT$ ${s.totalCost}` : "-"}</td>
                  <td className="py-3 text-muted-foreground text-xs">{new Date(s.createdAt).toLocaleDateString("zh-TW")}</td>
                  <td className="py-3 flex gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setViewId(s.id)}><Eye className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => {
                      setEditItem(s);
                      setEditForm({
                        status: s.status, adminNote: s.adminNote ?? "",
                        totalCost: s.totalCost ?? "", totalWeight: s.totalWeight ?? "",
                        trackingNumberTW: s.trackingNumberTW ?? "",
                      });
                    }}><Edit className="h-4 w-4" /></Button>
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
      <Dialog open={viewId !== null} onOpenChange={(o) => !o && setViewId(null)}>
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
                {detail.totalCost && <div><span className="text-muted-foreground">費用：</span>NT$ {detail.totalCost}</div>}
                {detail.totalWeight && <div><span className="text-muted-foreground">總重：</span>{detail.totalWeight} kg</div>}
              </div>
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
    </div>
  );
}
