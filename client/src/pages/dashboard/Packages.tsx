import { useLanguage } from "@/contexts/LanguageContext";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Package, Plus, Loader2, Trash2, Edit, AlertTriangle, Weight, Ruler, Eye, ExternalLink, Boxes,
  Search, CheckCircle2, PackageSearch, Image as ImageIcon, Truck,
} from "lucide-react";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import { ImageUpload } from "@/components/ImageUpload";
import { useLocation } from "wouter";
import { StatusBadge , PaginationBar} from "@/components/StatusBadge";
import { PACKAGE_STATUS_MAP } from "@/lib/statusMaps";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function Packages() {
  return (
    <UserDashboardLayout>
      <PackagesContent />
    </UserDashboardLayout>
  );
}

function PackagesContent() {
  const { t } = useLanguage();
  const [, navigate] = useLocation();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [showCreate, setShowCreate] = useState(false);
  const [editPkg, setEditPkg] = useState<any>(null);
  const [viewPkg, setViewPkg] = useState<any>(null);
  const [productImages, setProductImages] = useState<string[]>([]);
  const [showClaim, setShowClaim] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [claimInfoPkg, setClaimInfoPkg] = useState<any>(null);
  const [claimInfoForm, setClaimInfoForm] = useState<{ productName: string; quantity: string; productUrl: string; modelNumber: string; spec: string; billingCategory: "general" | "special_a" | "special_b" | "special_c"; note: string }>({ productName: "", quantity: "1", productUrl: "", modelNumber: "", spec: "", billingCategory: "general", note: "" });
  // Edit product images for RECEIVED packages
  const [editProductImages, setEditProductImages] = useState<string[]>([]);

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
    onSuccess: () => { toast.success("包裹已更新"); setEditPkg(null); setEditProductImages([]); utils.packages.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const submitClaimInfoMutation = trpc.packages.submitClaimInfo.useMutation({
    onSuccess: () => {
      toast.success("資訊已提交，等待管理員審核計費類型");
      setClaimInfoPkg(null);
      utils.packages.list.invalidate();
    },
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
    const updateData: any = { id: editPkg.id };

    // For PENDING packages, allow full edit
    if (editPkg.status === "PENDING") {
      updateData.trackingNumber = (fd.get("trackingNumber") as string) || undefined;
      updateData.productName = (fd.get("productName") as string) || undefined;
      updateData.quantity = parseInt(fd.get("quantity") as string) || undefined;
      updateData.modelNumber = (fd.get("modelNumber") as string) || undefined;
      updateData.spec = (fd.get("spec") as string) || undefined;
      updateData.note = (fd.get("note") as string) || undefined;
    }
    // For RECEIVED/other packages, only allow product URL and images
    updateData.productUrl = (fd.get("productUrl") as string) || undefined;
    if (editProductImages.length > 0) {
      updateData.productImages = editProductImages;
    }

    updateMutation.mutate(updateData);
  };

  const items = (data)?.data ?? [];
  const total = (data)?.total ?? 0;

  // Selectable items: RECEIVED or RETURNED packages without shipmentId
  const selectableItems = useMemo(() =>
    items.filter((pkg: any) => (pkg.status === "RECEIVED" || pkg.status === "RETURNED") && !pkg.shipmentId),
    [items]
  );

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === selectableItems.length && selectableItems.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(selectableItems.map((p: any) => p.id)));
    }
  };

  const handleApplyShipment = () => {
    if (selectedIds.size === 0) {
      toast.error("請先勾選要集運的包裹");
      return;
    }
    // Navigate to shipments page with selected package IDs
    const ids = Array.from(selectedIds).join(",");
    navigate(`/dashboard/shipments?create=1&packageIds=${ids}`);
  };

  const openEditDialog = (pkg: any) => {
    setEditPkg(pkg);
    setEditProductImages(pkg.productImages || []);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">我的包裹</h1>
          <p className="text-muted-foreground">管理您的所有包裹，已入庫的包裹可勾選後申請集運</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setShowClaim(true)} className="gap-1">
            <PackageSearch className="h-4 w-4" />認領包裹
          </Button>
          <Dialog open={showCreate} onOpenChange={(o) => { setShowCreate(o); if (!o) setProductImages([]); }}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-1" />{t("預報包裹")}</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>預報新包裹</DialogTitle></DialogHeader>
              <form onSubmit={handleCreate} className="space-y-4">
                <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-amber-800 dark:text-amber-300 rounded-lg p-2.5 text-xs">
                  <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5 text-amber-500" />
                  <span><strong>重要：</strong>請務必在購物平台收件人後方加上您的會員姓名或 ID，以免包裹無法識別。</span>
                </div>
                <div className="flex items-start gap-2 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/50 text-red-800 dark:text-red-300 rounded-lg p-2.5 text-xs">
                  <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5 text-red-500" />
                  <span><strong>提醒：</strong>請在購物平台中【關閉】號碼保護功能，避免入庫時無法正確顯示您的收件資訊，造成無法入庫。</span>
                </div>
                <div>
                  <Label>{t("商品名稱")} <span className="text-destructive">*</span></Label>
                  <Input name="productName" required placeholder="例：辦公桌、沙發" />
                </div>
                <div>
                  <Label>物流編號 (選填)</Label>
                  <Input name="trackingNumber" placeholder="如有物流編號請填寫" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>{t("數量")}</Label>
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
                  <Label>{t("備註")}</Label>
                  <Textarea name="remark" placeholder="特殊需求或注意事項" />
                </div>
                <DialogFooter>
                  <DialogClose asChild><Button variant="outline">{t("取消")}</Button></DialogClose>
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

      {/* Filters */}
      <div className="flex items-center gap-2 flex-wrap">
        <Button variant={!statusFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setPage(1); }}>
          全部 ({total})
        </Button>
        {Object.entries(PACKAGE_STATUS_MAP).map(([key, { label }]) => (
          <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setPage(1); }}>{label}</Button>
        ))}
      </div>

      {/* Batch Action Bar */}
      {selectableItems.length > 0 && (
        <div className="flex items-center gap-3 p-3 bg-primary/5 border border-primary/20 rounded-lg">
          <Checkbox
            checked={selectedIds.size === selectableItems.length && selectableItems.length > 0}
            onCheckedChange={toggleSelectAll}
          />
          <span className="text-sm text-muted-foreground">
            {selectedIds.size > 0
              ? `已選 ${selectedIds.size} 個已入庫包裹`
              : `${selectableItems.length} 個已入庫包裹可集運`}
          </span>
          <Button
            size="sm"
            onClick={handleApplyShipment}
            disabled={selectedIds.size === 0}
            className="gap-1 ml-auto"
          >
            <Truck className="h-4 w-4" />
            申請集運 ({selectedIds.size})
          </Button>
        </div>
      )}

      {/* Package List */}
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="space-y-3">
          {items.map((pkg: any) => {
            const isSelectable = (pkg.status === "RECEIVED" || pkg.status === "RETURNED") && !pkg.shipmentId;
            const isSelected = selectedIds.has(pkg.id);
            return (
              <Card key={pkg.id} className={`hover:shadow-sm transition-all ${isSelected ? "ring-2 ring-primary/50 bg-primary/5" : ""}`}>
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    {/* Checkbox for selectable packages */}
                    {isSelectable && (
                      <div className="pt-1 shrink-0">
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
                        <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${PACKAGE_STATUS_MAP[pkg.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                          {PACKAGE_STATUS_MAP[pkg.status]?.label ?? pkg.status}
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
                        <span>{formatDateShort(pkg.createdAt)}</span>
                      </div>
                      {pkg.note && <p className="text-xs text-muted-foreground mt-1">備註：{pkg.note}</p>}
                      {pkg.productUrl && (
                        <a href={pkg.productUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline mt-1 inline-flex items-center gap-0.5">
                          <ExternalLink className="h-3 w-3" />商品連結
                        </a>
                      )}
                      {/* 入庫照片 */}
                      {pkg.warehouseImages && Array.isArray(pkg.warehouseImages) && pkg.warehouseImages.length > 0 && (
                        <div className="mt-2">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-foreground mb-1">
                            <ImageIcon className="h-3.5 w-3.5 text-primary" />
                            入庫照片（{pkg.warehouseImages.length} 張）
                          </div>
                          <div className="flex gap-2 flex-wrap">
                            {pkg.warehouseImages.map((img: string, i: number) => (
                              <a key={i} href={img} target="_blank" rel="noopener noreferrer">
                                <img src={img} alt={`入庫照片 ${i + 1}`} className="w-16 h-16 object-cover rounded border" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                      {/* 已入庫包裹顯示分箱資訊 */}
                      {(pkg.status === "RECEIVED" || pkg.status === "SHIPPED") && pkg.arrivedBoxesJson && Array.isArray(pkg.arrivedBoxesJson) && pkg.arrivedBoxesJson.length > 0 && (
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
                              {box.type && <span className="text-primary/70">{box.type}</span>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setViewPkg(pkg)}>
                        <Eye className="h-4 w-4" />
                      </Button>
                      {/* PENDING: full edit + delete */}
                      {!pkg.shipmentId && pkg.status === "PENDING" && (
                        <>
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEditDialog(pkg)}>
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => {
                            if (confirm("確定要刪除此包裹？")) deleteMutation.mutate({ id: pkg.id });
                          }}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                      {/* RECEIVED: allow editing product URL and images only */}
                      {!pkg.shipmentId && pkg.status === "RECEIVED" && (
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEditDialog(pkg)} title="編輯商品連結和照片">
                          <Edit className="h-4 w-4" />
                        </Button>
                      )}
                      {/* PENDING_INFO: show fill-in info button */}
                      {pkg.status === "PENDING_INFO" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1 text-xs border-orange-300 text-orange-700 hover:bg-orange-50"
                          onClick={() => {
                            setClaimInfoForm({ productName: pkg.productName || "", quantity: String(pkg.quantity || 1), productUrl: pkg.productUrl || "", modelNumber: pkg.modelNumber || "", spec: pkg.spec || "", billingCategory: (pkg.billingCategory || "general") as "general" | "special_a" | "special_b" | "special_c", note: pkg.note || "" });
                            setClaimInfoPkg(pkg);
                          }}
                        >
                          <Edit className="h-3 w-3" />補充資訊
                        </Button>
                      )}
                      {/* PENDING_REVIEW: show waiting badge */}
                      {pkg.status === "PENDING_REVIEW" && (
                        <span className="text-xs text-yellow-600 bg-yellow-50 px-2 py-1 rounded border border-yellow-200">等待審核中</span>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
          <PaginationBar page={page} total={total} limit={20} onPageChange={setPage} />
        </div>
      ) : (
        <div className="text-center py-20">
          <Package className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground mb-2">暫無包裹記錄</p>
          <p className="text-sm text-muted-foreground mb-4">預報包裹後，我們會在到倉時通知您</p>
          <div className="flex gap-3 justify-center">
            <Button onClick={() => setShowCreate(true)}><Plus className="h-4 w-4 mr-1" />預報第一個包裹</Button>
            <Button variant="outline" onClick={() => setShowClaim(true)} className="gap-1">
              <PackageSearch className="h-4 w-4" />認領包裹
            </Button>
          </div>
        </div>
      )}

      {/* Claim Package Dialog */}
      <ClaimPackageDialog open={showClaim} onOpenChange={setShowClaim} />

      {/* Submit Claim Info Dialog */}
      <Dialog open={!!claimInfoPkg} onOpenChange={(o) => !o && setClaimInfoPkg(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>補充包裹資訊</DialogTitle>
          </DialogHeader>
          <div className="text-sm text-amber-700 bg-amber-50 rounded-lg p-3 border border-amber-200">
            您已認領此包裹，請補充商品資訊並選擇計費類型，管理員審核後將確認入庫。
          </div>
          <div className="space-y-3">
            <div>
              <Label>{t("商品名稱")} <span className="text-destructive">*</span></Label>
              <Input value={claimInfoForm.productName} onChange={e => setClaimInfoForm(p => ({ ...p, productName: e.target.value }))} placeholder="例：沙發、床架" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>{t("數量")}</Label>
                <Input type="number" min="1" value={claimInfoForm.quantity} onChange={e => setClaimInfoForm(p => ({ ...p, quantity: e.target.value }))} />
              </div>
              <div>
                <Label>商品型號（電器類必填）</Label>
                <Input value={claimInfoForm.modelNumber} onChange={e => setClaimInfoForm(p => ({ ...p, modelNumber: e.target.value }))} placeholder="例：V10" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>商品規格（電器類必填）</Label>
                <Input value={claimInfoForm.spec} onChange={e => setClaimInfoForm(p => ({ ...p, spec: e.target.value }))} placeholder="例：220V" />
              </div>
              <div>
                <Label>商品連結（報關必填）</Label>
                <Input value={claimInfoForm.productUrl} onChange={e => setClaimInfoForm(p => ({ ...p, productUrl: e.target.value }))} placeholder="淡寶商品網址" />
              </div>
            </div>
            <div>
              <Label>計費類型（請選擇最接近的類型） <span className="text-destructive">*</span></Label>
              <Select value={claimInfoForm.billingCategory} onValueChange={v => setClaimInfoForm(p => ({ ...p, billingCategory: v as "general" | "special_a" | "special_b" | "special_c" }))}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="general">一般傢俣（沙發、床架、桌椅、櫃子、書架…）</SelectItem>
                  <SelectItem value="special_a">特殊傢俣A（大理石、岩板傢俣、一般馬桶、床墯、地板…）</SelectItem>
                  <SelectItem value="special_b">特殊傢俣B（門、背景岩板、鏡子、玻璃屏風、智能傢俣…）</SelectItem>
                  <SelectItem value="special_c">特殊傢俣C（電器類：智能馬桶、冰算、洗衣機、熱泵…）</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">管理員審核後將根據實際包裹狀況確認最終計費類型</p>
            </div>
            <div>
              <Label>備註（選填）</Label>
              <Textarea value={claimInfoForm.note} onChange={e => setClaimInfoForm(p => ({ ...p, note: e.target.value }))} placeholder="其他說明" className="h-20" />
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">{t("取消")}</Button></DialogClose>
            <Button
              onClick={() => {
                if (!claimInfoForm.productName.trim()) { toast.error("請填寫商品名稱"); return; }
                submitClaimInfoMutation.mutate({
                  packageId: claimInfoPkg.id,
                  productName: claimInfoForm.productName,
                  quantity: parseInt(claimInfoForm.quantity) || 1,
                  productUrl: claimInfoForm.productUrl || undefined,
                  modelNumber: claimInfoForm.modelNumber || undefined,
                  spec: claimInfoForm.spec || undefined,
                  billingCategory: claimInfoForm.billingCategory,
                  note: claimInfoForm.note || undefined,
                });
              }}
              disabled={submitClaimInfoMutation.isPending}
            >
              {submitClaimInfoMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              提交審核
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Detail Dialog */}
      <Dialog open={!!viewPkg} onOpenChange={(o) => !o && setViewPkg(null)}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>包裹詳情</DialogTitle></DialogHeader>
          {viewPkg && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">物流編號：</span><span className="font-mono">{viewPkg.trackingNumber}</span></div>
                <div><span className="text-muted-foreground">狀態：</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${PACKAGE_STATUS_MAP[viewPkg.status]?.color ?? ""}`}>
                    {PACKAGE_STATUS_MAP[viewPkg.status]?.label ?? viewPkg.status}
                  </span>
                </div>
                <div><span className="text-muted-foreground">商品名稱：</span>{viewPkg.productName || "未命名"}</div>
                <div><span className="text-muted-foreground">數量：</span>{viewPkg.quantity}</div>
                {viewPkg.weight && <div><span className="text-muted-foreground">重量：</span>{viewPkg.weight} kg</div>}
                {viewPkg.length && <div><span className="text-muted-foreground">尺寸：</span>{viewPkg.length}x{viewPkg.width}x{viewPkg.height} cm</div>}
                {viewPkg.cbm && <div><span className="text-muted-foreground">材積：</span>{viewPkg.cbm} CBM</div>}
                {viewPkg.warehouseRemark && <div className="col-span-2"><span className="text-muted-foreground">倉庫備註：</span>{viewPkg.warehouseRemark}</div>}
              </div>
              {/* 入庫照片 */}
              {viewPkg.warehouseImages && Array.isArray(viewPkg.warehouseImages) && viewPkg.warehouseImages.length > 0 && (
                <div>
                  <p className="text-sm font-medium mb-2 flex items-center gap-1.5">
                    <ImageIcon className="h-4 w-4 text-primary" />入庫照片
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    {viewPkg.warehouseImages.map((img: string, i: number) => (
                      <a key={i} href={img} target="_blank" rel="noopener noreferrer">
                        <img src={img} alt={`入庫照片 ${i + 1}`} className="w-20 h-20 object-cover rounded-lg border" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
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
                        {box.type && <span className="text-primary/70">{box.type}</span>}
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
      <Dialog open={!!editPkg} onOpenChange={(open) => { if (!open) { setEditPkg(null); setEditProductImages([]); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editPkg?.status === "PENDING" ? "編輯包裹" : "編輯商品資訊"}
            </DialogTitle>
          </DialogHeader>
          {editPkg && (
            <form onSubmit={handleUpdate} className="space-y-4">
              {editPkg.status === "PENDING" ? (
                <>
                  <div><Label>{t("商品名稱")}</Label><Input name="productName" defaultValue={editPkg.productName} /></div>
                  <div><Label>物流編號</Label><Input name="trackingNumber" defaultValue={editPkg.trackingNumber} /></div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><Label>{t("數量")}</Label><Input name="quantity" type="number" defaultValue={editPkg.quantity} min="1" /></div>
                    <div><Label>商品型號</Label><Input name="modelNumber" defaultValue={editPkg.modelNumber} placeholder="電器類必填" /></div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><Label>商品規格</Label><Input name="spec" defaultValue={editPkg.spec} placeholder="電器類必填" /></div>
                    <div><Label>商品連結</Label><Input name="productUrl" defaultValue={editPkg.productUrl} /></div>
                  </div>
                  <div><Label>{t("備註")}</Label><Textarea name="note" defaultValue={editPkg.note} /></div>
                </>
              ) : (
                <>
                  <div className="bg-muted/50 rounded-lg p-3 text-sm space-y-1">
                    <p><span className="text-muted-foreground">物流編號：</span><span className="font-mono">{editPkg.trackingNumber}</span></p>
                    <p><span className="text-muted-foreground">商品名稱：</span>{editPkg.productName}</p>
                    <p className="text-xs text-muted-foreground">已入庫的包裹僅可修改商品連結和商品照片</p>
                  </div>
                  <div>
                    <Label>商品連結</Label>
                    <Input name="productUrl" defaultValue={editPkg.productUrl} placeholder="淘寶/天貓商品網址" />
                  </div>
                </>
              )}
              <div>
                <Label>商品照片</Label>
                <ImageUpload value={editProductImages} onChange={setEditProductImages} maxFiles={5} />
              </div>
              <DialogFooter>
                <DialogClose asChild><Button variant="outline">{t("取消")}</Button></DialogClose>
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

/** Claim package dialog - search by tracking number */
function ClaimPackageDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [searched, setSearched] = useState(false);
  const utils = trpc.useUtils();

  const { data: results, isLoading: searching, refetch } = trpc.packages.searchUnclaimed.useQuery(
    { trackingNumber: searchTerm },
    { enabled: false }
  );

  const claimMutation = trpc.packages.claim.useMutation({
    onSuccess: () => {
      toast.success("包裹認領成功！已加入您的包裹列表");
      utils.packages.list.invalidate();
      onOpenChange(false);
      setSearchTerm("");
      setSearched(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSearch = () => {
    if (!searchTerm.trim()) {
      toast.error("請輸入完整的物流單號");
      return;
    }
    setSearched(true);
    refetch();
  };

  const handleClaim = (packageId: number) => {
    claimMutation.mutate({ packageId });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setSearchTerm(""); setSearched(false); } }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackageSearch className="h-5 w-5 text-primary" />
            認領包裹
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            輸入您的包裹完整物流單號，搜尋倉庫中尚未認領的包裹並將其加入您的帳戶。
          </p>
          <div className="flex gap-2">
            <Input
              placeholder="輸入完整物流單號..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              className="flex-1"
            />
            <Button onClick={handleSearch} disabled={searching} className="gap-1 shrink-0">
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              搜尋
            </Button>
          </div>

          {searched && (
            <div className="border rounded-lg">
              {searching ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : (results)?.length ?? 0 > 0 ? (
                <div className="divide-y max-h-60 overflow-y-auto">
                  {(results)?.map((pkg: any) => (
                    <div key={pkg.id} className="flex items-center justify-between p-3 hover:bg-muted/50">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{pkg.productName || "未命名商品"}</p>
                        <p className="text-xs text-muted-foreground font-mono">{pkg.trackingNumber}</p>
                        {pkg.weight && <p className="text-xs text-muted-foreground">{pkg.weight} kg</p>}
                        <p className="text-xs text-muted-foreground">
                          到倉：{pkg.createdAt ? formatDateShort(pkg.createdAt) : "-"}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => handleClaim(pkg.id)}
                        disabled={claimMutation.isPending}
                        className="gap-1 shrink-0 ml-3"
                      >
                        {claimMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3" />}
                        認領
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8">
                  <Package className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">沒有找到符合的未認領包裹</p>
                  <p className="text-xs text-muted-foreground mt-1">請確認物流單號是否正確，或聯繫客服</p>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
