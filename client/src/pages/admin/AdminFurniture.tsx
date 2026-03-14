import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sofa, Loader2, Edit } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FURNITURE_STATUS_MAP as STATUS_MAP } from "@/lib/statusMaps";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";

export default function AdminFurniture() {
  return <AdminDashboardLayout><AdminFurnitureContent /></AdminDashboardLayout>;
}

function AdminFurnitureContent() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [editItem, setEditItem] = useState<any>(null);
  const [editForm, setEditForm] = useState({ status: "", adminNote: "", quotedPrice: "" });

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.admin.furnitureOrders.list.useQuery({ page, limit: 20, status: statusFilter });

  const updateMutation = trpc.admin.furnitureOrders.update.useMutation({
    onSuccess: () => { toast.success("訂單已更新"); setEditItem(null); utils.admin.furnitureOrders.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">傢俱訂單管理</h1>
        <p className="text-muted-foreground">管理用戶的傢俱代購需求</p>
      </div>

      <div className="flex gap-2 flex-wrap">
        <Button variant={!statusFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setPage(1); }}>全部</Button>
        {Object.entries(STATUS_MAP).map(([key, { label }]) => (
          <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setPage(1); }}>{label}</Button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="pb-2 font-medium text-muted-foreground">商品名</th>
                <th className="pb-2 font-medium text-muted-foreground">用戶</th>
                <th className="pb-2 font-medium text-muted-foreground">數量</th>
                <th className="pb-2 font-medium text-muted-foreground">預算</th>
                <th className="pb-2 font-medium text-muted-foreground">報價</th>
                <th className="pb-2 font-medium text-muted-foreground">狀態</th>
                <th className="pb-2 font-medium text-muted-foreground">時間</th>
                <th className="pb-2 font-medium text-muted-foreground">操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((o: any) => (
                <tr key={o.id} className="border-b hover:bg-muted/50">
                  <td className="py-3">{o.productName}</td>
                  <td className="py-3 text-muted-foreground">{o.userName ?? o.userId}</td>
                  <td className="py-3">{o.quantity}</td>
                  <td className="py-3">{o.budget || "-"}</td>
                  <td className="py-3">{o.quotedPrice ? `NT$ ${o.quotedPrice}` : "-"}</td>
                  <td className="py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[o.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                      {STATUS_MAP[o.status]?.label ?? o.status}
                    </span>
                  </td>
                  <td className="py-3 text-muted-foreground text-xs">{formatDateShort(o.createdAt)}</td>
                  <td className="py-3">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => {
                      setEditItem(o);
                      setEditForm({ status: o.status, adminNote: o.adminNote ?? "", quotedPrice: o.quotedPrice ?? "" });
                    }}><Edit className="h-4 w-4" /></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <PaginationBar page={page} total={total} limit={20} onPageChange={setPage} />
        </div>
      ) : (
        <div className="text-center py-20">
          <Sofa className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無傢俱訂單</p>
        </div>
      )}

      <Dialog open={!!editItem} onOpenChange={(o) => !o && setEditItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>更新傢俱訂單</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="text-sm"><span className="text-muted-foreground">商品：</span>{editItem?.productName}</div>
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
            <div><Label>報價 (NT$)</Label><Input value={editForm.quotedPrice} onChange={(e) => setEditForm(f => ({ ...f, quotedPrice: e.target.value }))} type="number" /></div>
            <div><Label>管理員備註</Label><Textarea value={editForm.adminNote} onChange={(e) => setEditForm(f => ({ ...f, adminNote: e.target.value }))} /></div>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
              <Button onClick={() => {
                updateMutation.mutate({
                  id: editItem.id,
                  status: editForm.status || undefined,
                  quotedPrice: editForm.quotedPrice || undefined,
                  adminNote: editForm.adminNote || undefined,
                });
              }} disabled={updateMutation.isPending}>
                {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}更新
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
