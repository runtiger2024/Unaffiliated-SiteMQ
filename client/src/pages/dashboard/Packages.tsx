import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import {
  Package, Plus, Loader2, Trash2, Edit, AlertTriangle, Weight, Ruler, Eye, ExternalLink,
  Combine, CheckCircle2, Clock, XCircle, ArrowRight, Box, Boxes,
} from "lucide-react";
import { useLocation } from "wouter";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import { ImageUpload } from "@/components/ImageUpload";

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  IN_TRANSIT: { label: "已預報", color: "bg-blue-100 text-blue-700" },
  ARRIVED: { label: "已到倉", color: "bg-green-100 text-green-700" },
  PACKING: { label: "打包中", color: "bg-purple-100 text-purple-700" },
  IN_SHIPMENT: { label: "已集運", color: "bg-amber-100 text-amber-700" },
  EXCEPTION: { label: "異常", color: "bg-red-100 text-red-700" },
  RETURNED: { label: "已退回", color: "bg-gray-100 text-gray-700" },
};

const PACK_STATUS_MAP: Record<string, { label: string; color: string; icon: any }> = {
  pending: { label: "待處理", color: "bg-amber-100 text-amber-700", icon: Clock },
  approved: { label: "已核准", color: "bg-blue-100 text-blue-700", icon: CheckCircle2 },
  processing: { label: "處理中", color: "bg-purple-100 text-purple-700", icon: Package },
  completed: { label: "已完成", color: "bg-green-100 text-green-700", icon: CheckCircle2 },
  rejected: { label: "已拒絕", color: "bg-red-100 text-red-700", icon: XCircle },
  cancelled: { label: "已取消", color: "bg-gray-100 text-gray-700", icon: XCircle },
};

export default function Packages() {
  return (
    <UserDashboardLayout>
      <PackagesContent />
    </UserDashboardLayout>
  );
}

function PackagesContent() {
  const [, navigate] = useLocation();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [showCreate, setShowCreate] = useState(false);
  const [editPkg, setEditPkg] = useState<any>(null);
  const [viewPkg, setViewPkg] = useState<any>(null);
  const [productImages, setProductImages] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [showMerge, setShowMerge] = useState(false);
  const [mergeNote, setMergeNote] = useState("");
  const [showMyRequests, setShowMyRequests] = useState(false);

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.packages.list.useQuery({ page, limit: 20, status: statusFilter });

  const createMutation = trpc.packages.create.useMutation({
    onSuccess: () => {
      toast.success("包裹已登記");
      setShowCreate(false);
      setProductImages([]);
      utils.packages.list.invalidate();
    },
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

  const mergeMutation = trpc.packRequests.create.useMutation({
    onSuccess: () => {
      toast.success("合併打包申請已提交，包裹已標記為「打包中」，請等待客服處理");
      setShowMerge(false);
      setSelectedIds(new Set());
      setMergeNote("");
      utils.packRequests.myRequests.invalidate();
      utils.packages.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const { data: myRequests } = trpc.packRequests.myRequests.useQuery();

  const cancelRequestMutation = trpc.packRequests.cancel.useMutation({
    onSuccess: () => {
      toast.success("申請已取消，包裹已退回「我的包裹」");
      utils.packRequests.myRequests.invalidate();
      utils.packages.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    createMutation.mutate({
      trackingNumber: (fd.get("trackingNumber") as string) || "",
      productName: (fd.get("productName") as string) || undefined,
      productUrl: (fd.get("productUrl") as string) || undefined,
      quantity: parseInt(fd.get("quantity") as string) || 1,
      modelNumber: (fd.get("modelNumber") as string) || undefined,
      spec: (fd.get("spec") as string) || undefined,
      productImages: productImages.length > 0 ? productImages : undefined,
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
      modelNumber: (fd.get("modelNumber") as string) || undefined,
      spec: (fd.get("spec") as string) || undefined,
      note: (fd.get("note") as string) || undefined,
    });
  };

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  // Packages eligible for merge: ARRIVED or IN_TRANSIT and not in a shipment
  const mergeableIds = useMemo(() => {
    return new Set<number>(
      items
        .filter((pkg: any) => !pkg.shipmentId && (pkg.status === "ARRIVED" || pkg.status === "IN_TRANSIT"))
        .map((pkg: any) => pkg.id as number)
    );
  }, [items]);

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    if (selectedIds.size === mergeableIds.size) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set<number>(mergeableIds));
    }
  };

  const selectedItems = items.filter((pkg: any) => selectedIds.has(pkg.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">我的包裹</h1>
          <p className="text-muted-foreground">管理您的所有包裹，勾選包裹可申請合併打包</p>
        </div>
        <div className="flex gap-2">
          {myRequests && myRequests.length > 0 && (
            <Button variant="outline" onClick={() => setShowMyRequests(true)}>
              <Combine className="h-4 w-4 mr-1" />
              打包申請
              <Badge variant="secondary" className="ml-1.5 h-5 px-1.5 text-[10px]">
                {myRequests.filter((r: any) => r.status === "pending" || r.status === "approved" || r.status === "processing").length}
              </Badge>
            </Button>
          )}
          <Dialog open={showCreate} onOpenChange={(o) => { setShowCreate(o); if (!o) setProductImages([]); }}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-1" />預報包裹</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>預報新包裹</DialogTitle></DialogHeader>
              <form onSubmit={handleCreate} className="space-y-4">
                <div>
                  <Label>商品名稱 <span className="text-destructive">*</span></Label>
                  <Input name="productName" required placeholder="例：辦公桌、沙發" />
                </div>
                <div>
                  <Label>追蹤號碼 (選填)</Label>
                  <Input name="trackingNumber" placeholder="如有追蹤號碼請填寫" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>數量</Label>
                    <Input name="quantity" type="number" defaultValue="1" min="1" />
                  </div>
                  <div>
                    <Label>商品型號 (電器類必填)</Label>
                    <Input name="modelNumber" placeholder="例：V10 / BPL01DM" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>商品規格 (電器類必填)</Label>
                    <Input name="spec" placeholder="例：220V/500W" />
                  </div>
                  <div>
                    <Label>商品連結 (電器類報關必填)</Label>
                    <Input name="productUrl" placeholder="淘寶/天貓商品網址" />
                  </div>
                </div>
                <div>
                  <Label>商品照片（選填）</Label>
                  <ImageUpload value={productImages} onChange={setProductImages} maxFiles={3} />
                </div>
                <div>
                  <Label>備註</Label>
                  <Textarea name="remark" placeholder="特殊需求或注意事項" />
                </div>
                <DialogFooter>
                  <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
                  <Button type="submit" disabled={createMutation.isPending}>
                    {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                    預報
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Merge Action Bar */}
      {selectedIds.size > 0 && (
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="p-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Combine className="h-5 w-5 text-primary" />
              <span className="text-sm font-medium">已選擇 <strong>{selectedIds.size}</strong> 個包裹</span>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setSelectedIds(new Set())}>
                取消選擇
              </Button>
              <Button size="sm" onClick={() => setShowMerge(true)} disabled={selectedIds.size < 2}>
                <Combine className="h-3.5 w-3.5 mr-1" />
                申請合併打包
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Filters */}
      <div className="flex items-center gap-2 flex-wrap">
        {mergeableIds.size > 0 && (
          <>
            <Button variant="outline" size="sm" onClick={selectAll} className="gap-1.5">
              <Checkbox
                checked={selectedIds.size > 0 && selectedIds.size === mergeableIds.size}
                className="pointer-events-none"
              />
              {selectedIds.size === mergeableIds.size ? "取消全選" : "全選可合併"}
            </Button>
            <Separator orientation="vertical" className="h-6" />
          </>
        )}
        <Button variant={!statusFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setPage(1); }}>
          全部 ({total})
        </Button>
        {Object.entries(STATUS_MAP).map(([key, { label }]) => (
          <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setPage(1); }}>{label}</Button>
        ))}
      </div>

      {/* Package List */}
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="space-y-3">
          {items.map((pkg: any) => {
            const isMergeable = mergeableIds.has(pkg.id);
            const isSelected = selectedIds.has(pkg.id);
            return (
              <Card
                key={pkg.id}
                className={`hover:shadow-sm transition-all ${isSelected ? "border-primary/50 bg-primary/5" : ""}`}
              >
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    {/* Checkbox */}
                    {isMergeable && (
                      <div className="pt-1">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleSelect(pkg.id)}
                        />
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <Package className="h-4 w-4 text-muted-foreground shrink-0" />
                        <span className="font-medium">{pkg.productName || "未命名商品"}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${STATUS_MAP[pkg.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                          {STATUS_MAP[pkg.status]?.label ?? pkg.status}
                        </span>
                        {pkg.isOverweight && (
                          <span className="text-xs px-1.5 py-0.5 rounded bg-red-100 text-red-700 flex items-center gap-0.5">
                            <AlertTriangle className="h-3 w-3" />超重
                          </span>
                        )}
                        {pkg.isOversized && (
                          <span className="text-xs px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 flex items-center gap-0.5">
                            <Ruler className="h-3 w-3" />超長
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground font-mono">{pkg.trackingNumber}</p>
                      <div className="flex items-center gap-4 text-xs text-muted-foreground mt-1.5 flex-wrap">
                        <span>數量：{pkg.quantity}</span>
                        {pkg.weight && (
                          <span className="flex items-center gap-0.5">
                            <Weight className="h-3 w-3" />{pkg.weight} kg
                          </span>
                        )}
                        {(pkg.length || pkg.width || pkg.height) && (
                          <span className="flex items-center gap-0.5">
                            <Ruler className="h-3 w-3" />{pkg.length}x{pkg.width}x{pkg.height} cm
                          </span>
                        )}
                        <span>{new Date(pkg.createdAt).toLocaleDateString("zh-TW")}</span>
                      </div>
                      {pkg.note && <p className="text-xs text-muted-foreground mt-1">備註：{pkg.note}</p>}
                      {pkg.productUrl && (
                        <a href={pkg.productUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline mt-1 inline-flex items-center gap-0.5">
                          <ExternalLink className="h-3 w-3" />商品連結
                        </a>
                      )}
                      {/* 已到倉包裹顯示分箱資訊 */}
                      {(pkg.status === "ARRIVED" || pkg.status === "PACKING" || pkg.status === "IN_SHIPMENT") && pkg.arrivedBoxesJson && Array.isArray(pkg.arrivedBoxesJson) && pkg.arrivedBoxesJson.length > 0 && (
                        <div className="mt-2 bg-muted/50 rounded-lg p-2.5 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                            <Boxes className="h-3.5 w-3.5 text-primary" />
                            分箱明細（{pkg.arrivedBoxesJson.length} 箱）
                          </div>
                          {pkg.arrivedBoxesJson.map((box: any, idx: number) => (
                            <div key={idx} className="flex items-center gap-3 text-xs text-muted-foreground pl-5">
                              <span className="font-medium text-foreground">第 {box.boxNumber || idx + 1} 箱</span>
                              {(box.length || box.width || box.height) && (
                                <span className="flex items-center gap-0.5">
                                  <Ruler className="h-3 w-3" />{box.length}×{box.width}×{box.height} cm
                                </span>
                              )}
                              {box.weight && (
                                <span className="flex items-center gap-0.5">
                                  <Weight className="h-3 w-3" />{box.weight} kg
                                </span>
                              )}
                              {box.cbm && <span>{box.cbm} CBM</span>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setViewPkg(pkg)}>
                        <Eye className="h-4 w-4" />
                      </Button>
                      {!pkg.shipmentId && pkg.status === "IN_TRANSIT" && (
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
            );
          })}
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
          <p className="text-muted-foreground mb-2">暫無包裹記錄</p>
          <p className="text-sm text-muted-foreground mb-4">預報包裹後，我們會在到倉時通知您</p>
          <Button onClick={() => setShowCreate(true)}><Plus className="h-4 w-4 mr-1" />預報第一個包裹</Button>
        </div>
      )}

      {/* Merge Pack Dialog */}
      <Dialog open={showMerge} onOpenChange={setShowMerge}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Combine className="h-5 w-5" />
              申請合併打包
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              以下 <strong>{selectedItems.length}</strong> 個包裹將申請合併打包，客服確認後會為您處理。
            </p>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {selectedItems.map((pkg: any) => (
                <Card key={pkg.id} className="border">
                  <CardContent className="p-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-sm">{pkg.productName || "未命名"}</p>
                        <p className="text-xs text-muted-foreground font-mono">{pkg.trackingNumber}</p>
                      </div>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[pkg.status]?.color ?? ""}`}>
                        {STATUS_MAP[pkg.status]?.label ?? pkg.status}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
            <div>
              <Label>備註（選填）</Label>
              <Textarea
                value={mergeNote}
                onChange={(e) => setMergeNote(e.target.value)}
                placeholder="例：請用大箱子合併、需要加固包裝..."
              />
            </div>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
              <Button
                onClick={() => {
                  mergeMutation.mutate({
                    packageIds: Array.from(selectedIds),
                    note: mergeNote || undefined,
                  });
                }}
                disabled={mergeMutation.isPending || selectedIds.size < 2}
              >
                {mergeMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                提交申請
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* My Pack Requests Dialog */}
      <Dialog open={showMyRequests} onOpenChange={setShowMyRequests}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Combine className="h-5 w-5" />
              我的合併打包申請
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {myRequests && myRequests.length > 0 ? (
              myRequests.map((req: any) => {
                const statusInfo = PACK_STATUS_MAP[req.status] || PACK_STATUS_MAP.pending;
                const StatusIcon = statusInfo.icon;
                const pkgIds = Array.isArray(req.packageIds) ? req.packageIds : (() => {
                  try { return JSON.parse(req.packageIds || "[]"); } catch { return []; }
                })();
                return (
                  <Card key={req.id}>
                    <CardContent className="p-3">
                      <div className="flex items-start justify-between">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="font-mono text-xs">#{req.id}</Badge>
                            <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${statusInfo.color}`}>
                              <StatusIcon className="h-3 w-3" />
                              {statusInfo.label}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            包含 {pkgIds.length} 個包裹 · {new Date(req.createdAt).toLocaleString("zh-TW")}
                          </p>
                          {req.note && <p className="text-xs text-muted-foreground">備註：{req.note}</p>}
                          {req.adminNote && (
                            <p className="text-xs bg-muted/50 rounded p-1.5">客服回覆：{req.adminNote}</p>
                          )}
                          {req.status === "completed" && req.resultShipmentId && (
                            <Button
                              variant="link"
                              size="sm"
                              className="h-auto p-0 text-xs text-primary"
                              onClick={() => {
                                setShowMyRequests(false);
                                navigate("/dashboard/shipments");
                              }}
                            >
                              <ArrowRight className="h-3 w-3 mr-1" />前往集運單查看
                            </Button>
                          )}
                          {req.status === "rejected" && (
                            <p className="text-xs text-amber-600">包裹已退回「我的包裹」，可重新申請合併打包</p>
                          )}
                        </div>
                        {req.status === "pending" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive"
                            onClick={() => {
                              if (confirm("確定要取消此申請？包裹將退回「我的包裹」")) {
                                cancelRequestMutation.mutate({ id: req.id });
                              }
                            }}
                            disabled={cancelRequestMutation.isPending}
                          >
                            取消
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            ) : (
              <p className="text-center text-muted-foreground py-8">暫無合併打包申請</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* View Detail Dialog */}
      <Dialog open={!!viewPkg} onOpenChange={(o) => !o && setViewPkg(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>包裹詳情</DialogTitle></DialogHeader>
          {viewPkg && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">追蹤號碼：</span><span className="font-mono">{viewPkg.trackingNumber}</span></div>
                <div><span className="text-muted-foreground">狀態：</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[viewPkg.status]?.color ?? ""}`}>
                    {STATUS_MAP[viewPkg.status]?.label ?? viewPkg.status}
                  </span>
                </div>
                <div><span className="text-muted-foreground">商品名稱：</span>{viewPkg.productName || "未命名"}</div>
                <div><span className="text-muted-foreground">數量：</span>{viewPkg.quantity}</div>
                {viewPkg.weight && <div><span className="text-muted-foreground">重量：</span>{viewPkg.weight} kg</div>}
                {viewPkg.length && <div><span className="text-muted-foreground">尺寸：</span>{viewPkg.length}x{viewPkg.width}x{viewPkg.height} cm</div>}
                {viewPkg.cbm && <div><span className="text-muted-foreground">材積：</span>{viewPkg.cbm} CBM</div>}
                {viewPkg.warehouseRemark && <div className="col-span-2"><span className="text-muted-foreground">倉庫備註：</span>{viewPkg.warehouseRemark}</div>}
              </div>
              {/* 分箱明細 */}
              {viewPkg.arrivedBoxesJson && Array.isArray(viewPkg.arrivedBoxesJson) && viewPkg.arrivedBoxesJson.length > 0 && (
                <div className="bg-muted/50 rounded-lg p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-sm font-medium">
                    <Boxes className="h-4 w-4 text-primary" />
                    分箱明細（{viewPkg.arrivedBoxesJson.length} 箱）
                  </div>
                  <div className="space-y-1.5">
                    {viewPkg.arrivedBoxesJson.map((box: any, idx: number) => (
                      <div key={idx} className="flex items-center gap-4 text-sm text-muted-foreground bg-background rounded px-3 py-2">
                        <span className="font-medium text-foreground min-w-[4rem]">第 {box.boxNumber || idx + 1} 箱</span>
                        {(box.length || box.width || box.height) && (
                          <span className="flex items-center gap-1">
                            <Ruler className="h-3.5 w-3.5" />{box.length}×{box.width}×{box.height} cm
                          </span>
                        )}
                        {box.weight && (
                          <span className="flex items-center gap-1">
                            <Weight className="h-3.5 w-3.5" />{box.weight} kg
                          </span>
                        )}
                        {box.cbm && <span>{box.cbm} CBM</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {viewPkg.productImages?.length > 0 && (
                <div>
                  <p className="text-sm text-muted-foreground mb-2">商品照片</p>
                  <div className="flex gap-2 flex-wrap">
                    {viewPkg.productImages.map((img: string, i: number) => (
                      <a key={i} href={img} target="_blank" rel="noopener noreferrer">
                        <img src={img} alt={`商品照片 ${i + 1}`} className="w-20 h-20 object-cover rounded-lg border" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
              {viewPkg.note && <div><p className="text-sm text-muted-foreground">備註：{viewPkg.note}</p></div>}
              <p className="text-xs text-muted-foreground">
                登記時間：{new Date(viewPkg.createdAt).toLocaleString("zh-TW")}
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!editPkg} onOpenChange={(open) => !open && setEditPkg(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>編輯包裹</DialogTitle></DialogHeader>
          {editPkg && (
            <form onSubmit={handleUpdate} className="space-y-4">
              <div><Label>商品名稱</Label><Input name="productName" defaultValue={editPkg.productName} /></div>
              <div><Label>追蹤號碼</Label><Input name="trackingNumber" defaultValue={editPkg.trackingNumber} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>數量</Label><Input name="quantity" type="number" defaultValue={editPkg.quantity} min="1" /></div>
                <div><Label>商品型號</Label><Input name="modelNumber" defaultValue={editPkg.modelNumber} placeholder="電器類必填" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>商品規格</Label><Input name="spec" defaultValue={editPkg.spec} placeholder="電器類必填" /></div>
                <div><Label>商品連結</Label><Input name="productUrl" defaultValue={editPkg.productUrl} /></div>
              </div>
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
