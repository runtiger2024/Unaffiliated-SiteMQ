import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  Package, Plus, Loader2, Trash2, Edit, AlertTriangle, Weight, Ruler, Eye, ExternalLink, Boxes,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ImageUpload } from "@/components/ImageUpload";

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  IN_TRANSIT: { label: "已預報", color: "bg-blue-100 text-blue-700" },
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
  const [viewPkg, setViewPkg] = useState<any>(null);
  const [productImages, setProductImages] = useState<string[]>([]);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">我的包裹</h1>
          <p className="text-muted-foreground">管理您的所有包裹，已到倉的包裹可前往集運單頁面建立集運</p>
        </div>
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

      {/* Filters */}
      <div className="flex items-center gap-2 flex-wrap">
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
          {items.map((pkg: any) => (
            <Card key={pkg.id} className="hover:shadow-sm transition-all">
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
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
                    {(pkg.status === "ARRIVED" || pkg.status === "IN_SHIPMENT") && pkg.arrivedBoxesJson && Array.isArray(pkg.arrivedBoxesJson) && pkg.arrivedBoxesJson.length > 0 && (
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
          ))}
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
