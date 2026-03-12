import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Package, Loader2, Search, Edit, Box, Plus, Trash2, Eye,
  UserCog, Weight, Ruler, ChevronDown, ChevronRight,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  PENDING: { label: "待處理", color: "bg-yellow-100 text-yellow-700" },
  IN_TRANSIT: { label: "已預報", color: "bg-blue-100 text-blue-700" },
  ARRIVED: { label: "已到倉", color: "bg-green-100 text-green-700" },
  IN_SHIPMENT: { label: "已集運", color: "bg-amber-100 text-amber-700" },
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
  const [boxPkg, setBoxPkg] = useState<any>(null); // Package for box management
  const [showAddBox, setShowAddBox] = useState(false);
  const [newBox, setNewBox] = useState({ length: "", width: "", height: "", weight: "", remark: "" });

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.admin.packages.list.useQuery({ page, limit: 20, status: statusFilter, search: search || undefined });

  const updateMutation = trpc.admin.packages.update.useMutation({
    onSuccess: () => { toast.success("包裹已更新"); setEditItem(null); utils.admin.packages.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const deletePackageMutation = trpc.admin.packages.delete.useMutation({
    onSuccess: () => { toast.success("包裹已刪除"); setEditItem(null); utils.admin.packages.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  // Impersonate mutation
  const impersonateMutation = trpc.impersonate.start.useMutation({
    onSuccess: (data) => {
      toast.success(`已切換為用戶 ${data.targetUser.name || data.targetUser.email}`);
      window.location.href = "/dashboard";
    },
    onError: (e) => toast.error(e.message),
  });

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">包裹管理</h1>
        <p className="text-muted-foreground">管理所有用戶的包裹，點擊分箱圖示管理入庫分箱</p>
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
                <th className="pb-2 font-medium text-muted-foreground">分箱</th>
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
                  <td className="py-3">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs gap-1"
                      onClick={() => setBoxPkg(pkg)}
                    >
                      <Box className="h-3.5 w-3.5" />
                      {pkg.arrivedBoxesJson?.length > 0 ? (
                        <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                          {pkg.arrivedBoxesJson.length}
                        </Badge>
                      ) : "管理"}
                    </Button>
                  </td>
                  <td className="py-3 text-muted-foreground text-xs">{new Date(pkg.createdAt).toLocaleDateString("zh-TW")}</td>
                  <td className="py-3">
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => {
                        setEditItem(pkg);
                        setEditForm({ status: pkg.status, warehouseRemark: pkg.warehouseRemark ?? "", exceptionNote: pkg.exceptionNote ?? "" });
                      }}>
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-blue-600"
                        title="模擬此用戶登入"
                        onClick={() => {
                          if (confirm(`確定要模擬用戶 ${pkg.userName || pkg.userId} 的登入？`)) {
                            impersonateMutation.mutate({ userId: pkg.userId });
                          }
                        }}
                        disabled={impersonateMutation.isPending}
                      >
                        <UserCog className="h-4 w-4" />
                      </Button>
                    </div>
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
            <DialogFooter className="flex justify-between sm:justify-between">
              <Button variant="destructive" onClick={() => {
                if (!editItem.shipmentId && confirm(`確定要刪除包裹 ${editItem.trackingNumber || '#' + editItem.id} 嗎？\n\n此操作無法復原。`)) {
                  deletePackageMutation.mutate({ id: editItem.id });
                } else if (editItem.shipmentId) {
                  toast.error("已加入集運單的包裹請先從集運單中移除");
                }
              }} disabled={deletePackageMutation.isPending}>
                {deletePackageMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}刪除包裹
              </Button>
              <div className="flex gap-2">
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
              </div>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Box Management Dialog */}
      <Dialog open={!!boxPkg} onOpenChange={(o) => { if (!o) { setBoxPkg(null); setShowAddBox(false); } }}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Box className="h-5 w-5" />
              分箱管理 - {boxPkg?.trackingNumber}
            </DialogTitle>
          </DialogHeader>
          {boxPkg && (
            <BoxManagement
              packageId={boxPkg.id}
              onUpdate={() => utils.admin.packages.list.invalidate()}
              showAddBox={showAddBox}
              setShowAddBox={setShowAddBox}
              newBox={newBox}
              setNewBox={setNewBox}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Box Management Component ───
function BoxManagement({
  packageId,
  onUpdate,
  showAddBox,
  setShowAddBox,
  newBox,
  setNewBox,
}: {
  packageId: number;
  onUpdate: () => void;
  showAddBox: boolean;
  setShowAddBox: (v: boolean) => void;
  newBox: { length: string; width: string; height: string; weight: string; remark: string };
  setNewBox: (v: any) => void;
}) {
  const utils = trpc.useUtils();
  const { data: boxes, isLoading } = trpc.packageBoxes.list.useQuery({ packageId });
  const { data: summary } = trpc.packageBoxes.summary.useQuery({ packageId });

  const createMutation = trpc.packageBoxes.create.useMutation({
    onSuccess: () => {
      toast.success("分箱已新增");
      setShowAddBox(false);
      setNewBox({ length: "", width: "", height: "", weight: "", remark: "" });
      utils.packageBoxes.list.invalidate();
      utils.packageBoxes.summary.invalidate();
      onUpdate();
    },
    onError: (e) => toast.error(e.message),
  });

  const deleteMutation = trpc.packageBoxes.delete.useMutation({
    onSuccess: () => {
      toast.success("分箱已刪除");
      utils.packageBoxes.list.invalidate();
      utils.packageBoxes.summary.invalidate();
      onUpdate();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleAddBox = () => {
    const nextBoxNum = (boxes?.length ?? 0) + 1;
    createMutation.mutate({
      packageId,
      boxNumber: nextBoxNum,
      length: newBox.length ? parseFloat(newBox.length) : undefined,
      width: newBox.width ? parseFloat(newBox.width) : undefined,
      height: newBox.height ? parseFloat(newBox.height) : undefined,
      weight: newBox.weight ? parseFloat(newBox.weight) : undefined,
      remark: newBox.remark || undefined,
    });
  };

  if (isLoading) return <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      {/* Summary */}
      {summary && (summary.totalBoxes > 0) && (
        <Card className="bg-muted/50">
          <CardContent className="p-4">
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-2xl font-bold">{summary.totalBoxes}</p>
                <p className="text-xs text-muted-foreground">總分箱數</p>
              </div>
              <div>
                <p className="text-2xl font-bold">{summary.totalWeight.toFixed(1)}</p>
                <p className="text-xs text-muted-foreground">總重量 (kg)</p>
              </div>
              <div>
                <p className="text-2xl font-bold">{summary.totalCbm.toFixed(4)}</p>
                <p className="text-xs text-muted-foreground">總材積 (CBM)</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Box List */}
      {boxes && boxes.length > 0 ? (
        <div className="space-y-2">
          {boxes.map((box: any) => (
            <Card key={box.id} className="border">
              <CardContent className="p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Badge variant="outline" className="font-mono">#{box.boxNumber}</Badge>
                    <div className="flex items-center gap-4 text-sm text-muted-foreground">
                      {(box.length || box.width || box.height) && (
                        <span className="flex items-center gap-1">
                          <Ruler className="h-3.5 w-3.5" />
                          {box.length}×{box.width}×{box.height} cm
                        </span>
                      )}
                      {box.weight && (
                        <span className="flex items-center gap-1">
                          <Weight className="h-3.5 w-3.5" />
                          {box.weight} kg
                        </span>
                      )}
                      {box.cbm && (
                        <span className="text-xs">
                          {box.cbm.toFixed(4)} CBM
                        </span>
                      )}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-destructive"
                    onClick={() => {
                      if (confirm(`確定刪除分箱 #${box.boxNumber}？`)) {
                        deleteMutation.mutate({ id: box.id, packageId });
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                {box.remark && <p className="text-xs text-muted-foreground mt-1">備註：{box.remark}</p>}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="text-center py-6 text-muted-foreground">
          <Box className="h-8 w-8 mx-auto mb-2 opacity-30" />
          <p className="text-sm">尚無分箱記錄</p>
        </div>
      )}

      {/* Add Box Form */}
      {showAddBox ? (
        <Card className="border-dashed border-2">
          <CardContent className="p-4 space-y-3">
            <p className="font-medium text-sm">新增分箱 #{(boxes?.length ?? 0) + 1}</p>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label className="text-xs">長 (cm)</Label>
                <Input type="number" placeholder="長" value={newBox.length} onChange={(e) => setNewBox((p: any) => ({ ...p, length: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs">寬 (cm)</Label>
                <Input type="number" placeholder="寬" value={newBox.width} onChange={(e) => setNewBox((p: any) => ({ ...p, width: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs">高 (cm)</Label>
                <Input type="number" placeholder="高" value={newBox.height} onChange={(e) => setNewBox((p: any) => ({ ...p, height: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">重量 (kg)</Label>
                <Input type="number" placeholder="重量" value={newBox.weight} onChange={(e) => setNewBox((p: any) => ({ ...p, weight: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs">備註</Label>
                <Input placeholder="選填" value={newBox.remark} onChange={(e) => setNewBox((p: any) => ({ ...p, remark: e.target.value }))} />
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" size="sm" onClick={() => setShowAddBox(false)}>取消</Button>
              <Button size="sm" onClick={handleAddBox} disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
                新增
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Button variant="outline" className="w-full border-dashed" onClick={() => setShowAddBox(true)}>
          <Plus className="h-4 w-4 mr-1" />新增分箱
        </Button>
      )}
    </div>
  );
}
