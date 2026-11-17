import { useLanguage } from "@/contexts/LanguageContext";
import { packagePhotoCandidates, httpProductUrl } from "@/lib/packagePhotoDisplay";
import { PACKAGE_QUICK_FILTERS, applyPackageQuickFilter, isPackageReadyToShip, visiblePackageSelection, toggleVisiblePackageSelection, invalidShipmentSelection, snapshotPackageShipmentSelection, type PackageShipmentSelectionSnapshot, type PackageQuickFilter } from "@/lib/packageQuickFilter";
import { PackagePhoto, PackagePhotoGroups } from "@/components/PackagePhoto";
import { useSearch } from "wouter";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { WarehousePicker } from "@/components/WarehousePicker";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose, DialogDescription } from "@/components/ui/dialog";
import { CreateShipmentWizard } from "./Shipments";
import { ShieldAlert } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Package, Plus, Loader2, Trash2, Edit, AlertTriangle, Weight, Ruler, Eye, ExternalLink, Boxes,
  Search, CheckCircle2, PackageSearch, Image as ImageIcon, Truck,
} from "lucide-react";
import { useState, useMemo, useEffect, useRef } from "react";
import { toast } from "sonner";
import { PrealertSteps } from "@/components/PrealertSteps";
import { MeasurementGuide } from "@/components/MeasurementGuide";
import { ImageUpload } from "@/components/ImageUpload";

import { StatusBadge , PaginationBar} from "@/components/StatusBadge";
import { PACKAGE_STATUS_MAP } from "@/lib/statusMaps";
import { useBillingCategoryLabel } from "@/hooks/useBillingCategoryLabel";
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
  const billingCategoryLabel = useBillingCategoryLabel();
  const [listInput, setListInput] = useState<{ page: number; limit: number; status?: string; quickFilter?: PackageQuickFilter }>({ page: 1, limit: 20 });
  const { page, status: statusFilter, quickFilter } = listInput;
  const setPage = (page: number) => setListInput(prev => ({ ...prev, page }));
  const switchQuickFilter = (value: PackageQuickFilter | undefined) => setListInput(prev => applyPackageQuickFilter(prev, value));
  const switchStatus = (status: string | undefined) => setListInput(prev => ({ ...prev, status, quickFilter: undefined, page: 1 }));
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [disclaimerAgreed, setDisclaimerAgreed] = useState(false);
  const [showShipmentWizard, setShowShipmentWizard] = useState(false);
  const [pendingShipmentPkgIds, setPendingShipmentPkgIds] = useState<number[]>([]);
  const [pendingShipmentSnapshots, setPendingShipmentSnapshots] = useState<PackageShipmentSelectionSnapshot[]>([]);
  // Fetch disclaimer clauses from backend
  const { data: disclaimerData, isLoading: disclaimerLoading } = trpc.public.getDisclaimer.useQuery();
  const disclaimerClauses = disclaimerData?.clauses ?? [
    { num: 1, text: "請您誠實提供託運物品之真實品名、價值、數量等相關資訊，若因不實申報、隱瞞貨物性質導致貨物延誤、海關查驗、罰鍰或產生其他延伸費用，相關損失與費用均由您自行承擔。" },
    { num: 2, text: "傢俱、玻璃、陶瓷、大理石、岩板等易損物品，敬請託運人自行要求廠商加強包裝防護，運送過程中若發生破損，我方不予理賠。" },
    { num: 3, text: "海運服務僅配送至台灣指定地點，標準服務不含上樓、進門；如需上樓服務可另行加價，重物搬運請您主動協助配合。" },
    { num: 4, text: "超重貨物請您自行聯繫台灣當地堆高機業者協助作業，相關費用由您支付；如需堆高機聯繫資訊，可向配送司機詢問。" },
    { num: 5, text: "易碎品原則上不予承運，若您堅持託運並自行完善包裝，且自願承擔運送途中一切破碎、毀損風險，可視為例外情形。" },
    { num: 6, text: "本運送服務採保丟不保損約定，即僅對貨物遺失承擔約定責任，運送過程中因顛簸、碰撞等造成之破損、刮傷、變形等不在理賠範圍內。" },
  ];
  const [showCreate, setShowCreate] = useState(false);
  const search = useSearch();
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("prealert") !== "1") return;
    setShowCreate(true);
    url.searchParams.delete("prealert");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [search]);
  const [editPkg, setEditPkg] = useState<any>(null);
  const [viewPkg, setViewPkg] = useState<any>(null);
  const [productImages, setProductImages] = useState<string[]>([]);
  const [showClaim, setShowClaim] = useState(false);
  const [selectedSnapshots, setSelectedSnapshots] = useState<Map<number, PackageShipmentSelectionSnapshot>>(new Map());
  const selectedIds = useMemo(() => new Set(selectedSnapshots.keys()), [selectedSnapshots]);
  const [claimInfoPkg, setClaimInfoPkg] = useState<any>(null);
  const [claimInfoForm, setClaimInfoForm] = useState<{ productName: string; quantity: string; productUrl: string; productImages: string[]; modelNumber: string; spec: string; billingCategory: "general" | "special_a" | "special_b" | "special_c" | "special_equipment"; note: string }>({ productName: "", quantity: "1", productUrl: "", productImages: [], modelNumber: "", spec: "", billingCategory: "general", note: "" });
  // Edit product images for RECEIVED packages
  const [editProductImages, setEditProductImages] = useState<string[]>([]);

  const utils = trpc.useUtils();
  // Each filter/page has its own query key. Never show a previous key's placeholder rows/total.
  const { data, isLoading, isError, refetch } = trpc.packages.list.useQuery(listInput, { placeholderData: () => undefined, trpc: { abortOnUnmount: true } });
  const [validatingSelection, setValidatingSelection] = useState(false);
  const validationSequence = useRef(0);
  const validationBusy = useRef(false);
  const warehouseQuery = trpc.warehouses.list.useQuery(undefined, { enabled: showCreate, retry: false });
  const memberQuery = trpc.auth.me.useQuery(undefined, { enabled: showCreate });
  const [warehouseId, setWarehouseId] = useState<number | null>(null);
  useEffect(() => {
    if (!showCreate || warehouseId !== null || !warehouseQuery.data) return;
    const selected = warehouseQuery.data.find(row => row.isDefault);
    if (selected) setWarehouseId(selected.id);
  }, [showCreate, warehouseId, warehouseQuery.data]);

  const createMutation = trpc.packages.create.useMutation({
    onSuccess: () => {
      toast.success("包裹已登記");
      setShowCreate(false);
      setProductImages([]);
      setWarehouseId(null);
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
    if (warehouseQuery.isError || !warehouseId || !warehouseQuery.data?.some(row => row.id === warehouseId)) {
      toast.error("請選擇可使用的收貨倉庫，或聯絡客服確認");
      return;
    }
    if (productImages.length < 1) {
      toast.error("請至少上傳 1 張商品照片，供報關與客服確認計價類別");
      return;
    }
    const fd = new FormData(e.currentTarget);
    createMutation.mutate({
      warehouseId,
      trackingNumber: (fd.get("trackingNumber") as string) || "",
      productName: (fd.get("productName") as string) || undefined,
      productUrl: (fd.get("productUrl") as string) || undefined,
      quantity: parseInt(fd.get("quantity") as string) || 1,
      modelNumber: (fd.get("modelNumber") as string) || undefined,
      spec: (fd.get("spec") as string) || undefined,
      productImages,
      remark: (fd.get("remark") as string) || undefined,
    });
  };

  const handleUpdate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const updateData: any = { id: editPkg.id };

    // For PENDING packages, allow full edit
    if (editPkg.status === "PENDING" && editPkg.sourceOrderId == null && editPkg.sourceOrderItemId == null) {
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
    items.filter(isPackageReadyToShip),
    [items]
  );
  const selectableIds = selectableItems.map(pkg => pkg.id);
  const pageSelection = visiblePackageSelection(selectedIds, selectableIds);

  const toggleSelect = (id: number) => {
    if (validationBusy.current) return;
    setSelectedSnapshots(prev => {
      const next = new Map(prev);
      if (next.has(id)) next.delete(id);
      else {
        const pkg = selectableItems.find(pkg => pkg.id === id);
        if (pkg) next.set(id, snapshotPackageShipmentSelection(pkg));
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (validationBusy.current) return;
    setSelectedSnapshots(prev => {
      const ids = toggleVisiblePackageSelection(new Set(prev.keys()), selectableIds);
      const next = new Map(prev);
      for (const id of Array.from(prev.keys())) if (!ids.has(id)) next.delete(id);
      for (const pkg of selectableItems) if (ids.has(pkg.id) && !next.has(pkg.id)) next.set(pkg.id, snapshotPackageShipmentSelection(pkg));
      return next;
    });
  };

  const cancelSelectionValidation = () => {
    validationSequence.current += 1;
    validationBusy.current = false;
    setValidatingSelection(false);
  };
  useEffect(() => () => { validationSequence.current += 1; }, []);

  const validateSelection = async (ids: number[], snapshots: readonly PackageShipmentSelectionSnapshot[]) => {
    if (validationBusy.current) return false;
    const sequence = ++validationSequence.current;
    validationBusy.current = true;
    setValidatingSelection(true);
    try {
      // getById enforces ctx.user.id; fetch with staleTime 0 rechecks hidden pages too.
      const rows: Awaited<ReturnType<typeof utils.packages.getById.fetch>>[] = [];
      for (let start = 0; start < ids.length; start += 5) {
        rows.push(...await Promise.all(ids.slice(start, start + 5).map(id => utils.packages.getById.fetch({ id }, { staleTime: 0 }))));
        if (sequence !== validationSequence.current) return false;
      }
      const invalidIds = invalidShipmentSelection(ids, rows, snapshots);
      if (invalidIds.length) {
        toast.error(`包裹 ${invalidIds.join("、")} 已不可集運或所屬倉庫已更新，請取消這些勾選並重新確認後再試。其餘勾選已保留。`);
        return false;
      }
      return true;
    } catch {
      if (sequence === validationSequence.current) toast.error("無法確認所選包裹的最新狀態，請重試。勾選已保留，尚未提交。 ");
      return false;
    } finally {
      if (sequence === validationSequence.current) {
        validationBusy.current = false;
        setValidatingSelection(false);
      }
    }
  };

  const handleApplyShipment = async () => {
    if (selectedIds.size === 0) {
      toast.error("請先勾選要集運的包裹");
      return;
    }
    const ids = Array.from(selectedIds);
    const snapshots = Array.from(selectedSnapshots.values());
    if (!await validateSelection(ids, snapshots)) return;
    setPendingShipmentPkgIds(ids);
    setPendingShipmentSnapshots(snapshots);
    setShowDisclaimer(true);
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
          <Dialog open={showCreate} onOpenChange={(o) => { setShowCreate(o); if (!o) { setProductImages([]); setWarehouseId(null); } }}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-1" />{t("預報包裹")}</Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85vh] overflow-y-auto">
              <DialogHeader><DialogTitle>預報新包裹</DialogTitle></DialogHeader>
              <PrealertSteps />
              <form onSubmit={handleCreate} className="space-y-4">
                <WarehousePicker warehouses={warehouseQuery.data ?? []} value={warehouseId} onChange={setWarehouseId} loading={warehouseQuery.isLoading} error={warehouseQuery.isError} disabled={createMutation.isPending} memberNo={memberQuery.data?.memberNo} />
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
                  <details className="text-sm"><summary className="cursor-pointer min-h-12 flex items-center text-primary">查看外箱長寬高量測說明</summary><MeasurementGuide /></details>
                  <Label>商品照片 <span className="text-destructive">*</span></Label>
                  <ImageUpload value={productImages} onChange={setProductImages} maxFiles={3} />
                </div>
                <div>
                  <Label>{t("備註")}</Label>
                  <Textarea name="remark" placeholder="特殊需求或注意事項" />
                </div>
                <DialogFooter>
                  <DialogClose asChild><Button variant="outline">{t("取消")}</Button></DialogClose>
                  <Button type="submit" disabled={createMutation.isPending || warehouseQuery.isLoading || warehouseQuery.isError || !warehouseId}>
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
      <section aria-label="包裹快速篩選" className="rounded-xl border border-primary/20 bg-primary/5 p-3 space-y-3">
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="全部包裹、待補件或可集運">
          {PACKAGE_QUICK_FILTERS.map(filter => (
            <Button key={filter.label} variant={!statusFilter && quickFilter === filter.value ? "default" : "outline"} aria-pressed={!statusFilter && quickFilter === filter.value} className="min-h-12 font-semibold" onClick={() => switchQuickFilter(filter.value)}>
              {filter.label}
            </Button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {statusFilter ? PACKAGE_STATUS_MAP[statusFilter]?.label : PACKAGE_QUICK_FILTERS.find(filter => filter.value === quickFilter)?.description}
          {!isError && !isLoading ? `・共 ${total} 個包裹` : ""}
        </p>
      </section>
      <details className="space-y-2">
        <summary className="cursor-pointer text-sm text-muted-foreground min-h-10 flex items-center">依狀態篩選{statusFilter ? `：${PACKAGE_STATUS_MAP[statusFilter]?.label ?? statusFilter}` : ""}</summary>
        <div className="flex items-center gap-2 flex-wrap" role="group" aria-label="包裹狀態篩選">
          {Object.entries(PACKAGE_STATUS_MAP).map(([key, { label }]) => (
            <Button key={key} variant={statusFilter === key ? "default" : "outline"} aria-pressed={statusFilter === key} size="sm" onClick={() => switchStatus(key)}>{label}</Button>
          ))}
        </div>
      </details>

      {/* Batch Action Bar */}
      {(selectableItems.length > 0 || selectedIds.size > 0) && (
        <div className="flex items-center gap-3 flex-wrap p-3 bg-primary/5 border border-primary/20 rounded-lg">
          <Checkbox
            aria-label="勾選或取消本頁可集運包裹"
            checked={pageSelection.checked}
            disabled={!selectableItems.length || validatingSelection}
            onCheckedChange={toggleSelectAll}
          />
          <span className="text-sm text-muted-foreground">
            {selectedIds.size > 0
              ? `已選 ${selectedIds.size} 個包裹（含其他頁／篩選；本頁 ${pageSelection.count} 個）`
              : `本頁 ${selectableItems.length} 個包裹可集運`}
          </span>
          {selectedIds.size > 0 && <Button variant="ghost" size="sm" disabled={validatingSelection} onClick={() => setSelectedSnapshots(new Map())}>取消所有勾選</Button>}
          <Button
            size="sm"
            onClick={handleApplyShipment}
            disabled={selectedIds.size === 0 || validatingSelection}
            className="gap-1 ml-auto"
          >
            {validatingSelection ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
            申請集運 ({selectedIds.size})
          </Button>
          {selectedIds.size > pageSelection.count && <div className="w-full flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
            <span>其他頁／篩選的勾選：</span>
            {Array.from(selectedIds).filter(id => !selectableIds.includes(id)).map(id => <Button key={id} variant="outline" size="sm" disabled={validatingSelection} aria-label={`取消勾選包裹 ${id}`} onClick={() => toggleSelect(id)}>#{id} ×</Button>)}
          </div>}
        </div>
      )}

      {/* Package List */}
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : isError ? (
        <div role="alert" className="text-center py-12 space-y-3"><p>暫時無法載入包裹，請稍後重試。</p><Button onClick={() => { void refetch(); }}>重新載入包裹</Button></div>
      ) : items.length > 0 ? (
        <div className="space-y-3">
          {items.map((pkg: any) => {
            const isSelectable = isPackageReadyToShip(pkg);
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
                          aria-label={`勾選包裹 ${pkg.trackingNumber || pkg.id}`}
                          disabled={validatingSelection}
                          onCheckedChange={() => toggleSelect(pkg.id)}
                        />
                      </div>
                    )}
                    <PackagePhoto candidates={packagePhotoCandidates(pkg)} expandable />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <Package className="h-4 w-4 text-muted-foreground shrink-0" />
                        <span className="font-medium">{pkg.productName || "未命名商品"}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${PACKAGE_STATUS_MAP[pkg.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                          {PACKAGE_STATUS_MAP[pkg.status]?.label ?? "狀態更新中"}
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
                      <p className="text-sm text-muted-foreground font-mono">{pkg.trackingNumber || "物流編號待補"}</p>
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

                      {httpProductUrl(pkg.productUrl) && (
                        <a href={httpProductUrl(pkg.productUrl)!} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline mt-1 inline-flex items-center gap-0.5">
                          <ExternalLink className="h-3 w-3" />商品連結
                        </a>
                      )}
                      {pkg.arrivedBoxesJson?.length > 0 ? <p className="text-xs text-muted-foreground mt-2">已入庫 {pkg.arrivedBoxesJson.length} 箱・照片與分箱請查看詳情</p> : null}
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Button variant="ghost" size="icon" className="min-h-12 px-3 gap-1" aria-label="查看包裹詳情" onClick={() => setViewPkg(pkg)}>
                        <Eye className="h-4 w-4" />詳情
                      </Button>
                      {/* PENDING: full edit + delete */}
                      {!pkg.shipmentId && pkg.status === "PENDING" && (
                        <>
                          <Button variant="ghost" size="icon" className="h-12 w-12" aria-label="編輯預報或補交商品照片與連結" onClick={() => openEditDialog(pkg)}>
                            <Edit className="h-4 w-4" />
                          </Button>
                          {pkg.sourceOrderId == null && pkg.sourceOrderItemId == null && (
                          <Button variant="ghost" size="icon" className="h-12 w-12 text-destructive" aria-label="刪除預報包裹" onClick={() => {
                            if (confirm("確定要刪除此包裹？")) deleteMutation.mutate({ id: pkg.id });
                          }}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                          )}
                        </>
                      )}
                      {/* RECEIVED: allow editing product URL and images only */}
                      {!pkg.shipmentId && pkg.status === "RECEIVED" && (
                        <Button variant="ghost" size="icon" className="h-12 w-12" aria-label="補交商品照片與連結" onClick={() => openEditDialog(pkg)} title="編輯商品連結和照片">
                          <Edit className="h-4 w-4" />
                        </Button>
                      )}
                      {/* PENDING_INFO: 顯示管理員拒絕原因（若有） */}
                      {pkg.status === "PENDING_INFO" && pkg.exceptionNote && (
                        <div className="mt-1 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5 flex items-start gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                          <span><span className="font-medium">拒絕原因：</span>{pkg.exceptionNote}</span>
                        </div>
                      )}
                      {/* PENDING_INFO: show fill-in info button */}
                      {pkg.status === "PENDING_INFO" && !pkg.shipmentId && pkg.sourceOrderId == null && pkg.sourceOrderItemId == null && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1 text-xs border-orange-300 text-orange-700 hover:bg-orange-50"
                          onClick={() => {
                            setClaimInfoForm({ productName: pkg.productName || "", quantity: String(pkg.quantity || 1), productUrl: pkg.productUrl || "", productImages: pkg.productImages || [], modelNumber: pkg.modelNumber || "", spec: pkg.spec || "", billingCategory: (pkg.billingCategory || "general") as "general" | "special_a" | "special_b" | "special_c" | "special_equipment", note: pkg.note || "" });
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
        <div className="text-center py-12 space-y-3">
          <PackagePhoto candidates={[]} className="w-48 mx-auto" />
          <p>{statusFilter || quickFilter ? "目前篩選沒有符合的包裹" : "目前沒有包裹紀錄"}</p>
          <p className="text-sm text-muted-foreground">{statusFilter || quickFilter ? "可切換全部包裹，查看其他紀錄。" : "預報後，包裹到倉時會通知您。"}</p>
          <div className="flex gap-3 justify-center">{statusFilter || quickFilter ? <Button variant="outline" onClick={() => switchQuickFilter(undefined)}>顯示全部包裹</Button> : <><Button onClick={() => setShowCreate(true)}>預報新包裹</Button><Button variant="outline" onClick={() => setShowClaim(true)}>認領包裹</Button></>}</div>
        </div>
      )}

      {/* Disclaimer Dialog for Shipment */}
      <Dialog open={showDisclaimer} onOpenChange={(o) => { setShowDisclaimer(o); if (!o) { setDisclaimerAgreed(false); cancelSelectionValidation(); } }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600">
              <ShieldAlert className="h-5 w-5" />
              免責聲明
            </DialogTitle>
            <DialogDescription>下單前請務必詳閱以下條款，訂單提交並完成付款即視為您已充分閱讀、理解並同意本聲明全部內容。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            {disclaimerLoading ? (
              <div className="flex items-center justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
            ) : disclaimerClauses.map(({ num, text }) => (
              <div key={num} className="flex gap-3 p-3 rounded-lg bg-muted/50 border border-border">
                <span className="flex-shrink-0 w-6 h-6 rounded-full bg-amber-100 text-amber-700 text-xs font-bold flex items-center justify-center mt-0.5">{num}</span>
                <p className="text-muted-foreground leading-relaxed">{text}</p>
              </div>
            ))}
          </div>
          <div className="flex items-start gap-3 p-3 rounded-lg border border-primary/30 bg-primary/5 mt-2">
            <Checkbox
              id="pkg-disclaimer-agree"
              checked={disclaimerAgreed}
              onCheckedChange={(v) => setDisclaimerAgreed(!!v)}
              className="mt-0.5"
            />
            <label htmlFor="pkg-disclaimer-agree" className="text-sm font-medium cursor-pointer leading-relaxed">
              我已詳細閱讀並充分理解以上免責聲明，同意接受上述所有條款約定。
            </label>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setShowDisclaimer(false); setDisclaimerAgreed(false); cancelSelectionValidation(); }}>{t("取消")}</Button>
            <Button
              disabled={!disclaimerAgreed || validatingSelection}
              onClick={async () => {
                if (!await validateSelection(pendingShipmentPkgIds, pendingShipmentSnapshots)) return;
                setShowDisclaimer(false); setDisclaimerAgreed(false); setShowShipmentWizard(true);
              }}
            >
              {validatingSelection ? "正在確認包裹…" : "同意並繼續"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Shipment Wizard Dialog (opened after disclaimer agreement) */}
      <Dialog
        open={showShipmentWizard}
        onOpenChange={(o) => { setShowShipmentWizard(o); }}
        key={showShipmentWizard ? `pkg-wizard-${pendingShipmentPkgIds.join("-")}` : "pkg-wizard-closed"}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0">
          <DialogTitle className="sr-only">建立集運單</DialogTitle>
          <DialogDescription className="sr-only">選擇包裹並填寫收件人資訊以建立集運單</DialogDescription>
          <CreateShipmentWizard
            onClose={() => { setShowShipmentWizard(false); setPendingShipmentPkgIds([]); }}
            initialPackageIds={pendingShipmentPkgIds}
            disclaimerAgreedByUser={true}
          />
        </DialogContent>
      </Dialog>

      {/* Claim Package Dialog */}
      <ClaimPackageDialog open={showClaim} onOpenChange={setShowClaim} onClaimSuccess={(pkg) => {
        // 認領成功後自動開啟補充資訊 dialog
        setClaimInfoPkg(pkg);
        setClaimInfoForm({ productName: pkg.productName || "", quantity: String(pkg.quantity || 1), productUrl: pkg.productUrl || "", productImages: pkg.productImages || [], modelNumber: pkg.modelNumber || "", spec: pkg.spec || "", billingCategory: "general", note: pkg.note || "" });
      }} />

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
                <Label>商品連結（與照片擇一）</Label>
                <Input value={claimInfoForm.productUrl} onChange={e => setClaimInfoForm(p => ({ ...p, productUrl: e.target.value }))} placeholder="淡寶商品網址" />
              </div>
            </div>
            <div>
              <Label>商品照片（與商品連結擇一，建議上傳）</Label>
              <ImageUpload value={claimInfoForm.productImages} onChange={(productImages) => setClaimInfoForm(p => ({ ...p, productImages }))} maxFiles={5} />
            </div>
            <div>
              <Label>計費類型（請選擇最接近的類型） <span className="text-destructive">*</span></Label>
              <Select value={claimInfoForm.billingCategory} onValueChange={v => setClaimInfoForm(p => ({ ...p, billingCategory: v as "general" | "special_a" | "special_b" | "special_c" | "special_equipment" }))}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="general">一般傢俱（沙發、床架、桌椅、櫃子、書架…）</SelectItem>
                  <SelectItem value="special_a">特殊傢俱A（大理石、岩板傢俱、一般馬桶、床墊、地板…）</SelectItem>
                  <SelectItem value="special_b">特殊傢俱B（門、背景岩板、鏡子、玻璃屏風、智能傢俱…）</SelectItem>
                  <SelectItem value="special_c">特殊傢俱C（電器類：智能馬桶、冰箱、洗衣機、熱泵…）</SelectItem>
                  <SelectItem value="special_equipment">特殊設備／機械類</SelectItem>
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
                if (!claimInfoForm.productImages.length && !claimInfoForm.productUrl.trim()) { toast.error("請至少提供一張商品照片或商品連結，供報關與計價確認"); return; }
                submitClaimInfoMutation.mutate({
                  packageId: claimInfoPkg.id,
                  productName: claimInfoForm.productName,
                  quantity: parseInt(claimInfoForm.quantity) || 1,
                  productUrl: claimInfoForm.productUrl || undefined,
                  productImages: claimInfoForm.productImages,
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
                    {PACKAGE_STATUS_MAP[viewPkg.status]?.label ?? "狀態更新中"}
                  </span>
                </div>
                <div><span className="text-muted-foreground">商品名稱：</span>{viewPkg.productName || "未命名"}</div>
                <div><span className="text-muted-foreground">數量：</span>{viewPkg.quantity}</div>
                {viewPkg.weight && <div><span className="text-muted-foreground">重量：</span>{viewPkg.weight} kg</div>}
                {viewPkg.length && <div><span className="text-muted-foreground">尺寸：</span>{viewPkg.length}x{viewPkg.width}x{viewPkg.height} cm</div>}
                {viewPkg.cbm && <div><span className="text-muted-foreground">材積：</span>{viewPkg.cbm} CBM</div>}
                {viewPkg.warehouseRemark && <div className="col-span-2"><span className="text-muted-foreground">倉庫備註：</span>{viewPkg.warehouseRemark}</div>}
              </div>
              {httpProductUrl(viewPkg.productUrl) ? <a href={httpProductUrl(viewPkg.productUrl)!} target="_blank" rel="noopener noreferrer" className="text-primary underline inline-flex min-h-12 items-center gap-1"><ExternalLink className="h-4 w-4" />開啟商品連結</a> : <p className="text-sm text-muted-foreground">尚未提供有效的商品連結</p>}
              <PackagePhotoGroups item={viewPkg} />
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
                        {box.type && <span className="text-primary/70">{billingCategoryLabel(box.type)}</span>}
                      </div>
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
              {editPkg?.status === "PENDING" && editPkg.sourceOrderId == null && editPkg.sourceOrderItemId == null ? "編輯包裹" : "編輯商品資訊"}
            </DialogTitle>
          </DialogHeader>
          {editPkg && (
            <form onSubmit={handleUpdate} className="space-y-4">
              {editPkg.status === "PENDING" && editPkg.sourceOrderId == null && editPkg.sourceOrderItemId == null ? (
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
                    <p><span className="text-muted-foreground">數量：</span>{editPkg.quantity} {editPkg.spec && `／${editPkg.spec}`}</p>
                    <p className="text-xs text-muted-foreground">{editPkg.sourceOrderId != null || editPkg.sourceOrderItemId != null ? "採購包裹僅可補交商品連結與照片；商品或物流資料如需確認，請聯絡客服。" : "已入庫的包裹僅可修改商品連結和商品照片"}</p>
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
function ClaimPackageDialog({ open, onOpenChange, onClaimSuccess }: { open: boolean; onOpenChange: (open: boolean) => void; onClaimSuccess?: (pkg: any) => void }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [searched, setSearched] = useState(false);
  const utils = trpc.useUtils();

  const { data: results, isLoading: searching, refetch } = trpc.packages.searchUnclaimed.useQuery(
    { trackingNumber: searchTerm },
    { enabled: false }
  );

  const claimMutation = trpc.packages.claim.useMutation({
    onSuccess: (_data, variables) => {
      // 找到剛認領的包裹資料，傳給上層開啟補充資訊 dialog
      const claimedPkg = results?.find((p: any) => p.id === variables.packageId);
      toast.success("包裹認領成功！請補充商品資訊以完成入庫流程。");
      utils.packages.list.invalidate();
      onOpenChange(false);
      setSearchTerm("");
      setSearched(false);
      if (claimedPkg && onClaimSuccess) onClaimSuccess(claimedPkg);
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
