import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Package, Plus, Loader2, Trash2, Edit, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  IN_TRANSIT: { label: "運送中", color: "bg-blue-100 text-blue-700" },
  ARRIVED: { label: "已到倉", color: "bg-green-100 text-green-700" },
  IN_SHIPMENT: { label: "已集運", color: "bg-amber-100 text-amber-700" },
  EXCEPTION: { label: "異常", color: "bg-red-100 text-red-700" },
  RETURNED: { label: "已退回", color: "bg-gray-100 text-gray-700" },
};

export default function Packages() {
  return (
    <UserDashboardLayout>
      <PackagesContent />
    </UserDashboardLayout>
  );
}

function PackagesContent() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [showCreate, setShowCreate] = useState(false);
  const [editPkg, setEditPkg] = useState<any>(null);

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.packages.list.useQuery({ page, limit: 20, status: statusFilter });

  const createMutation = trpc.packages.create.useMutation({
    onSuccess: () => { toast.success("包裹已登記"); setShowCreate(false); utils.packages.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const updateMutation = trpc.packages.update.useMutation({
    onSuccess: () => { toast.success("包裹已更新"); setEditPkg(null); utils.packages.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const deleteMutation = trpc.packages.delete.useMutation({
    onSuccess: () => { toast.success("包裹已刪除"); utils.packages.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    createMutation.mutate({
      trackingNumber: fd.get("trackingNumber") as string,
      productName: (fd.get("productName") as string) || undefined,
      productUrl: (fd.get("productUrl") as string) || undefined,
      quantity: parseInt(fd.get("quantity") as string) || 1,
      remark: (fd.get("remark") as string) || undefined,
    });
  };

  const handleUpdate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    updateMutation.mutate({
      id: editPkg.id,
      trackingNumber: (fd.get("trackingNumber") as string) || undefined,
      productName: (fd.get("productName") as string) || undefined,
      productUrl: (fd.get("productUrl") as string) || undefined,
      quantity: parseInt(fd.get("quantity") as string) || undefined,
      note: (fd.get("note") as string) || undefined,
    });
  };

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">我的包裹</h1>
          <p className="text-muted-foreground">管理您的所有包裹</p>
        </div>
        <Dialog open={showCreate} onOpenChange={setShowCreate}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4 mr-1" />登記包裹</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>登記新包裹</DialogTitle></DialogHeader>
            <form onSubmit={handleCreate} className="space-y-4">
              <div><Label>追蹤號碼 *</Label><Input name="trackingNumber" required /></div>
              <div><Label>商品名稱</Label><Input name="productName" /></div>
              <div><Label>商品連結</Label><Input name="productUrl" /></div>
              <div><Label>數量</Label><Input name="quantity" type="number" defaultValue="1" min="1" /></div>
              <div><Label>備註</Label><Textarea name="remark" /></div>
              <DialogFooter>
                <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                  登記
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Filters */}
      <div className="flex gap-2 flex-wrap">
        <Button variant={!statusFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setPage(1); }}>全部</Button>
        {Object.entries(STATUS_MAP).map(([key, { label }]) => (
          <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setPage(1); }}>{label}</Button>
        ))}
      </div>

      {/* Package List */}
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="space-y-3">
          {items.map((pkg: any) => (
            <Card key={pkg.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Package className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="font-medium truncate">{pkg.productName || "未命名商品"}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${STATUS_MAP[pkg.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                        {STATUS_MAP[pkg.status]?.label ?? pkg.status}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground">追蹤號碼：{pkg.trackingNumber}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      數量：{pkg.quantity} | 登記時間：{new Date(pkg.createdAt).toLocaleDateString("zh-TW")}
                    </p>
                    {pkg.note && <p className="text-xs text-muted-foreground mt-1">備註：{pkg.note}</p>}
                  </div>
                  <div className="flex gap-1 shrink-0">
                    {!pkg.shipmentId && (
                      <>
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditPkg(pkg)}>
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => {
                          if (confirm("確定要刪除此包裹？")) deleteMutation.mutate({ id: pkg.id });
                        }}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
          {/* Pagination */}
          {total > 20 && (
            <div className="flex justify-center gap-2 pt-4">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
              <span className="text-sm text-muted-foreground self-center">第 {page} 頁</span>
              <Button variant="outline" size="sm" disabled={items.length < 20} onClick={() => setPage(p => p + 1)}>下一頁</Button>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-20">
          <Package className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground mb-4">暫無包裹記錄</p>
          <Button onClick={() => setShowCreate(true)}><Plus className="h-4 w-4 mr-1" />登記第一個包裹</Button>
        </div>
      )}

      {/* Edit Dialog */}
      <Dialog open={!!editPkg} onOpenChange={(open) => !open && setEditPkg(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>編輯包裹</DialogTitle></DialogHeader>
          {editPkg && (
            <form onSubmit={handleUpdate} className="space-y-4">
              <div><Label>追蹤號碼</Label><Input name="trackingNumber" defaultValue={editPkg.trackingNumber} /></div>
              <div><Label>商品名稱</Label><Input name="productName" defaultValue={editPkg.productName} /></div>
              <div><Label>商品連結</Label><Input name="productUrl" defaultValue={editPkg.productUrl} /></div>
              <div><Label>數量</Label><Input name="quantity" type="number" defaultValue={editPkg.quantity} min="1" /></div>
              <div><Label>備註</Label><Textarea name="note" defaultValue={editPkg.note} /></div>
              <DialogFooter>
                <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
                <Button type="submit" disabled={updateMutation.isPending}>
                  {updateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                  更新
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
