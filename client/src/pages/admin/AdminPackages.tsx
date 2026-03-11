import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Package, Loader2, Search, Edit } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  PENDING: { label: "待處理", color: "bg-yellow-100 text-yellow-700" },
  IN_TRANSIT: { label: "運送中", color: "bg-blue-100 text-blue-700" },
  ARRIVED: { label: "已到倉", color: "bg-green-100 text-green-700" },
  EXCEPTION: { label: "異常", color: "bg-red-100 text-red-700" },
  CONSOLIDATED: { label: "已集運", color: "bg-purple-100 text-purple-700" },
  RETURNED: { label: "已退回", color: "bg-gray-100 text-gray-700" },
};

export default function AdminPackages() {
  return <AdminDashboardLayout><AdminPackagesContent /></AdminDashboardLayout>;
}

function AdminPackagesContent() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [editItem, setEditItem] = useState<any>(null);
  const [editForm, setEditForm] = useState({ status: "", warehouseRemark: "", exceptionNote: "" });

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.admin.packages.list.useQuery({ page, limit: 20, status: statusFilter, search: search || undefined });

  const updateMutation = trpc.admin.packages.update.useMutation({
    onSuccess: () => { toast.success("包裹已更新"); setEditItem(null); utils.admin.packages.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">包裹管理</h1>
        <p className="text-muted-foreground">管理所有用戶的包裹</p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="搜尋追蹤號或商品名..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant={!statusFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setPage(1); }}>全部</Button>
          {Object.entries(STATUS_MAP).map(([key, { label }]) => (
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
                <th className="pb-2 font-medium text-muted-foreground">追蹤號</th>
                <th className="pb-2 font-medium text-muted-foreground">商品名</th>
                <th className="pb-2 font-medium text-muted-foreground">用戶</th>
                <th className="pb-2 font-medium text-muted-foreground">狀態</th>
                <th className="pb-2 font-medium text-muted-foreground">建立時間</th>
                <th className="pb-2 font-medium text-muted-foreground">操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((pkg: any) => (
                <tr key={pkg.id} className="border-b hover:bg-muted/50">
                  <td className="py-3 font-mono text-xs">{pkg.trackingNumber}</td>
                  <td className="py-3">{pkg.productName || "-"}</td>
                  <td className="py-3 text-muted-foreground">{pkg.userName ?? pkg.userId}</td>
                  <td className="py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[pkg.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                      {STATUS_MAP[pkg.status]?.label ?? pkg.status}
                    </span>
                  </td>
                  <td className="py-3 text-muted-foreground text-xs">{new Date(pkg.createdAt).toLocaleDateString("zh-TW")}</td>
                  <td className="py-3">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => {
                      setEditItem(pkg);
                      setEditForm({ status: pkg.status, warehouseRemark: pkg.warehouseRemark ?? "", exceptionNote: pkg.exceptionNote ?? "" });
                    }}>
                      <Edit className="h-4 w-4" />
                    </Button>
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
          <Package className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無包裹</p>
        </div>
      )}

      {/* Edit Dialog */}
      <Dialog open={!!editItem} onOpenChange={(o) => !o && setEditItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>編輯包裹 - {editItem?.trackingNumber}</DialogTitle></DialogHeader>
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
            <div>
              <Label>倉庫備註</Label>
              <Textarea value={editForm.warehouseRemark} onChange={(e) => setEditForm(f => ({ ...f, warehouseRemark: e.target.value }))} />
            </div>
            {editForm.status === "EXCEPTION" && (
              <div>
                <Label>異常說明</Label>
                <Textarea value={editForm.exceptionNote} onChange={(e) => setEditForm(f => ({ ...f, exceptionNote: e.target.value }))} />
              </div>
            )}
            <DialogFooter>
              <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
              <Button onClick={() => {
                updateMutation.mutate({
                  id: editItem.id,
                  status: editForm.status || undefined,
                  warehouseRemark: editForm.warehouseRemark || undefined,
                  exceptionNote: editForm.exceptionNote || undefined,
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
