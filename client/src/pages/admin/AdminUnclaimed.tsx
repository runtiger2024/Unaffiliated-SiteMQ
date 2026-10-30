import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { ensureHttps, getSafeHttpUrl } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  PackageSearch, Loader2, Search, UserPlus, Package, AlertCircle, Plus, Trash2, Eye,
  CheckCircle2, XCircle, ClipboardList, ExternalLink,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/ImageUpload";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// 物流編號遮碼：保留前 4 碼和後 3 碼，中間以 **** 取代
function maskTrackingNumber(tracking: string | null | undefined): string {
  if (!tracking) return "-";
  const t = tracking.trim();
  if (t.length <= 7) return t.slice(0, 2) + "****"; // 太短則部分遮碼
  const prefix = t.slice(0, 4);
  const suffix = t.slice(-3);
  return `${prefix}****${suffix}`;
}

type BillingCategoryConfig = { name?: string; description?: string };

function getSafeEvidenceUrls(images: unknown): string[] {
  if (!Array.isArray(images)) return [];
  return images
    .filter((image): image is string => typeof image === "string")
    .map((image) => getSafeHttpUrl(image))
    .filter((image): image is string => image !== null);
}

function EvidencePhotoGroup({
  title,
  images,
  altPrefix,
  compact = false,
}: {
  title: string;
  images: unknown;
  altPrefix: string;
  compact?: boolean;
}) {
  const safeImages = getSafeEvidenceUrls(images);
  const imageSize = compact ? "w-14 h-14" : "w-20 h-20";

  return (
    <section className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">
        {title} <span className="font-normal">（{safeImages.length} 張）</span>
      </p>
      {safeImages.length > 0 ? (
        <div className="flex gap-2 flex-wrap">
          {safeImages.map((imageUrl, index) => (
            <a
              key={imageUrl}
              href={ensureHttps(imageUrl)}
              target="_blank"
              rel="noopener noreferrer"
              title={`在新分頁開啟${title}`}
              className="block"
            >
              <img src={imageUrl} alt={`${altPrefix} ${index + 1}`} className={`${imageSize} object-cover rounded border`} />
            </a>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground rounded border border-dashed px-2 py-2">尚無{title}</p>
      )}
    </section>
  );
}

function ProductUrlLink({ productUrl, label = "商品連結" }: { productUrl: unknown; label?: string }) {
  const safeUrl = getSafeHttpUrl(typeof productUrl === "string" ? productUrl : null);
  if (!safeUrl) return null;

  return (
    <a href={ensureHttps(safeUrl)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs text-primary hover:underline">
      <ExternalLink className="h-3 w-3" />{label}
    </a>
  );
}

export default function AdminUnclaimed() {
  return <AdminDashboardLayout><AdminUnclaimedContent /></AdminDashboardLayout>;
}

function AdminUnclaimedContent() {
  const utils = trpc.useUtils();
  const [activeTab, setActiveTab] = useState<"unclaimed" | "review">("unclaimed");
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [viewPkg, setViewPkg] = useState<any>(null);
  const [warehouseImages, setWarehouseImages] = useState<string[]>([]);
  const [createBoxes, setCreateBoxes] = useState([{ length: "", width: "", height: "", weight: "" }]);

  // Review dialog state
  const [reviewPkg, setReviewPkg] = useState<any>(null);
  const [reviewBillingCategory, setReviewBillingCategory] = useState("");
  const [reviewNote, setReviewNote] = useState("");

  const { data, isLoading } = trpc.admin.packages.list.useQuery({
    page: 1,
    limit: 100,
    status: "UNCLAIMED",
  });

  // listPendingReview 同時包含 PENDING_INFO（客戶已認領但尚未補充資訊）和 PENDING_REVIEW（客戶已補充，等待管理員審核）
  const { data: reviewData, isLoading: reviewLoading } = trpc.admin.packages.listPendingReview.useQuery();
  // 與費率管理共用正式設定，品類可隨 rates.categories 動態增減及排序。
  const {
    data: calculatorConfig,
    isLoading: calculatorConfigLoading,
    isError: calculatorConfigError,
  } = trpc.calculator.config.useQuery();
  const billingCategories = useMemo<Record<string, BillingCategoryConfig>>(() => {
    const categories = calculatorConfig?.rates?.categories;
    if (!categories || typeof categories !== "object") return {};
    return categories as Record<string, BillingCategoryConfig>;
  }, [calculatorConfig]);
  const billingCategoryKeys = useMemo(() => {
    const keys = Object.keys(billingCategories);
    const categoryOrder = calculatorConfig?.rates?.categoryOrder;
    if (!Array.isArray(categoryOrder)) return keys;
    const orderedKeys = categoryOrder.filter(
      (key): key is string => typeof key === "string" && key in billingCategories,
    );
    return [...orderedKeys, ...keys.filter((key) => !orderedKeys.includes(key))];
  }, [billingCategories, calculatorConfig]);
  const billingCategoryLabel = (categoryKey: string | null | undefined) => {
    if (!categoryKey) return calculatorConfigLoading ? "載入中…" : "未設定";
    return billingCategories[categoryKey]?.name || categoryKey;
  };
  const canApproveClaim =
    !calculatorConfigLoading &&
    !calculatorConfigError &&
    billingCategoryKeys.length > 0 &&
    Boolean(billingCategories[reviewBillingCategory]);

  const createPkg = trpc.admin.packages.create.useMutation({
    onSuccess: () => {
      toast.success("無人認領包裹已新增");
      setShowCreate(false);
      setWarehouseImages([]);
      setCreateBoxes([{ length: "", width: "", height: "", weight: "" }]);
      utils.admin.packages.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const updatePkg = trpc.admin.packages.update.useMutation({
    onSuccess: () => {
      toast.success("操作成功");
      utils.admin.packages.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const deletePkg = trpc.admin.packages.delete.useMutation({
    onSuccess: () => {
      toast.success("包裹已刪除");
      utils.admin.packages.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  // 使用 useRef 保存 reviewAction，避免重新渲染後被重置為 "approve"
  const reviewActionRef = useRef<"approve" | "reject">("approve");

  const reviewClaimMutation = trpc.admin.packages.reviewClaim.useMutation({
    onSuccess: () => {
      toast.success(reviewActionRef.current === "approve" ? "已核准，包裹已設為入庫" : "已拒絕，客戶需重新補充資訊");
      setReviewPkg(null);
      utils.admin.packages.list.invalidate();
      utils.admin.packages.listPendingReview.invalidate();
    },
    onError: (e: any) => toast.error(e.message),
  });

  const [assignDialog, setAssignDialog] = useState<{ open: boolean; packageId: number | null }>({ open: false, packageId: null });
  const [assignSearch, setAssignSearch] = useState("");
  const [selectedUser, setSelectedUser] = useState<any>(null);

  const { data: usersData, isLoading: searchingUsers } = trpc.admin.users.list.useQuery(
    { page: 1, limit: 10, search: assignSearch },
    { enabled: assignSearch.length >= 2 }
  );
  const userResults = ((usersData)?.data ?? []);

  const items = ((data)?.data ?? []);
  // listPendingReview 直接返回陣列（不是 { data, total } 物件）
  const reviewItems = (reviewData ?? []);

  const filtered = search
    ? items.filter((p: any) =>
        (p.trackingNumber || "").toLowerCase().includes(search.toLowerCase()) ||
        (p.productName || "").toLowerCase().includes(search.toLowerCase())
      )
    : items;

  const filteredReview = search
    ? reviewItems.filter((p: any) =>
        (p.trackingNumber || "").toLowerCase().includes(search.toLowerCase()) ||
        (p.productName || "").toLowerCase().includes(search.toLowerCase())
      )
    : reviewItems;

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const trackingNumber = (fd.get("trackingNumber") as string)?.trim();
    const productName = (fd.get("productName") as string)?.trim();
    if (!trackingNumber) { toast.error("請填寫物流編號"); return; }
    createPkg.mutate({
      userId: 0,
      trackingNumber,
      productName: productName || "未知商品",
      quantity: parseInt(fd.get("quantity") as string) || 1,
      note: (fd.get("note") as string) || undefined,
      status: "UNCLAIMED",
      warehouseImages: warehouseImages.length > 0 ? warehouseImages : undefined,
      boxes: createBoxes
        .filter(b => b.length || b.width || b.height || b.weight)
        .map(b => ({
          length: b.length ? parseFloat(b.length) : undefined,
          width: b.width ? parseFloat(b.width) : undefined,
          height: b.height ? parseFloat(b.height) : undefined,
          weight: b.weight ? parseFloat(b.weight) : undefined,
        })),
    });
  };

  const handleAssign = () => {
    if (!assignDialog.packageId || !selectedUser) {
      toast.error("請選擇要指派的用戶");
      return;
    }
    updatePkg.mutate({
      id: assignDialog.packageId,
      userId: selectedUser.id,
      status: "RECEIVED",
      warehouseRemark: `由管理員指派給用戶 ${selectedUser.name || selectedUser.email}`,
    });
    setAssignDialog({ open: false, packageId: null });
    setSelectedUser(null);
    setAssignSearch("");
  };

  const openReview = (pkg: any) => {
    setReviewPkg(pkg);
    setReviewBillingCategory(pkg.billingCategory || "");
    setReviewNote("");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <PackageSearch className="h-6 w-6 text-primary" /> 無人認領包裹管理
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            管理無人認領包裹，以及審核客戶認領後補充的商品資訊與計費類型
          </p>
        </div>
        {activeTab === "unclaimed" && (
          <Button onClick={() => setShowCreate(true)} className="gap-1">
            <Plus className="h-4 w-4" /> 新增無人包裹
          </Button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b">
        <button
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === "unclaimed" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          onClick={() => setActiveTab("unclaimed")}
        >
          無人認領包裹
          {items.length > 0 && (
            <Badge variant="secondary" className="ml-2 text-xs">{items.length}</Badge>
          )}
        </button>
        <button
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === "review" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          onClick={() => setActiveTab("review")}
        >
          待審核認領
          {reviewItems.length > 0 && (
            <Badge variant="destructive" className="ml-2 text-xs">{reviewItems.length}</Badge>
          )}
        </button>
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="搜尋物流編號或商品名..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* ── Tab: Unclaimed ── */}
      {activeTab === "unclaimed" && (
        <>
          <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 text-amber-700 text-sm">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <p>以下包裹已到達倉庫但尚未被任何用戶認領。客戶可在「我的包裹」頁面透過完整物流單號搜尋認領，或由管理員手動指派。</p>
          </div>
          <div className="text-sm text-muted-foreground">共 {filtered.length} 個無人認領包裹</div>
          <Card>
            <CardContent className="p-0">
              {isLoading ? (
                <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
              ) : filtered.length > 0 ? (
                <>
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b bg-muted/30">
                          <th className="text-left px-4 py-3 font-medium text-muted-foreground">物流編號</th>
                          <th className="text-left px-4 py-3 font-medium text-muted-foreground">商品名稱</th>
                          <th className="text-left px-4 py-3 font-medium text-muted-foreground">到倉日期</th>
                          <th className="text-left px-4 py-3 font-medium text-muted-foreground">重量</th>
                          <th className="text-right px-4 py-3 font-medium text-muted-foreground">操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((pkg: any) => (
                          <tr key={pkg.id} className="border-b last:border-0 hover:bg-muted/20">
                            <td className="px-4 py-3 font-mono text-xs" title="物流編號已遮碼，變完整編號才能認領">{maskTrackingNumber(pkg.trackingNumber)}</td>
                            <td className="px-4 py-3">{pkg.productName || "未知商品"}</td>
                            <td className="px-4 py-3 text-muted-foreground text-xs">
                              {pkg.createdAt ? new Date(pkg.createdAt).toLocaleDateString("zh-TW") : "-"}
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">{pkg.weight ? `${pkg.weight} kg` : "-"}</td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setViewPkg(pkg)}>
                                  <Eye className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="gap-1 text-xs"
                                  onClick={() => { setAssignDialog({ open: true, packageId: pkg.id }); setSelectedUser(null); setAssignSearch(""); }}
                                >
                                  <UserPlus className="h-3 w-3" /> 指派
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive"
                                  onClick={() => { if (confirm("確定要刪除此無人包裹？")) deletePkg.mutate({ id: pkg.id }); }}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="sm:hidden space-y-3 p-4">
                    {filtered.map((pkg: any) => (
                      <div key={pkg.id} className="border rounded-lg p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs">{pkg.trackingNumber || "-"}</span>
                          <div className="flex gap-1">
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setViewPkg(pkg)}>
                              <Eye className="h-3 w-3" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-1 text-xs h-7"
                              onClick={() => { setAssignDialog({ open: true, packageId: pkg.id }); setSelectedUser(null); setAssignSearch(""); }}
                            >
                              <UserPlus className="h-3 w-3" /> 指派
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive"
                              onClick={() => { if (confirm("確定要刪除？")) deletePkg.mutate({ id: pkg.id }); }}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                        <p className="text-sm font-medium">{pkg.productName || "未知商品"}</p>
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>{pkg.createdAt ? new Date(pkg.createdAt).toLocaleDateString("zh-TW") : "-"}</span>
                          <span>{pkg.weight ? `${pkg.weight} kg` : "-"}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="text-center py-12">
                  <Package className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
                  <p className="text-sm text-muted-foreground">
                    {search ? "沒有符合搜尋條件的包裹" : "目前沒有無人認領的包裹"}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* ── Tab: Claim Review ── */}
      {activeTab === "review" && (
        <>
          <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50 text-blue-700 text-sm">
            <ClipboardList className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p>此列表包含兩種狀態的認領包裹：</p>
              <p className="mt-1">《等待客戶補充》 — 客戶已認領但尚未填寫商品資訊，請聯絡客戶盡快補充。</p>
              <p className="mt-0.5">《待審核計費》 — 客戶已補充商品資訊，請審核計費類型後核准入庫或拒絕。</p>
            </div>
          </div>
          <div className="text-sm text-muted-foreground">共 {filteredReview.length} 筆待處理</div>
          <Card>
            <CardContent className="p-0">
              {reviewLoading ? (
                <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
              ) : filteredReview.length > 0 ? (
                <div className="divide-y">
                  {filteredReview.map((pkg: any) => (
                    <div key={pkg.id} className="p-4 hover:bg-muted/20 transition-colors">
                      <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium">{pkg.productName || "未命名商品"}</span>
                            <span className="font-mono text-xs text-muted-foreground">{pkg.trackingNumber}</span>
                            {pkg.status === "PENDING_INFO" ? (
                              <Badge variant="outline" className="text-xs border-orange-300 text-orange-700 bg-orange-50">等待客戶補充</Badge>
                            ) : (
                              <Badge variant="outline" className="text-xs border-yellow-300 text-yellow-700 bg-yellow-50">待審核計費</Badge>
                            )}
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 text-sm">
                            <div><span className="text-muted-foreground">數量：</span>{pkg.quantity}</div>
                            {pkg.weight && <div><span className="text-muted-foreground">重量：</span>{pkg.weight} kg</div>}
                            {pkg.modelNumber && <div><span className="text-muted-foreground">型號：</span>{pkg.modelNumber}</div>}
                            {pkg.spec && <div><span className="text-muted-foreground">規格：</span>{pkg.spec}</div>}
                          </div>
                          <div className="flex items-center gap-3 text-sm flex-wrap">
                            <div>
                              <span className="text-muted-foreground">客戶建議計費類型：</span>
                              <span className="font-medium text-primary">{billingCategoryLabel(pkg.billingCategory)}</span>
                            </div>
                            <ProductUrlLink productUrl={pkg.productUrl} />
                          </div>
                          {pkg.note && (
                            <p className="text-xs text-muted-foreground bg-muted/50 rounded px-2 py-1">備註：{pkg.note}</p>
                          )}
                          <div className="grid gap-3 sm:grid-cols-2 pt-1">
                            <EvidencePhotoGroup title="客戶商品照片" images={pkg.productImages} altPrefix="客戶商品照片" compact />
                            <EvidencePhotoGroup title="倉庫入庫照片" images={pkg.warehouseImages} altPrefix="倉庫入庫照片" compact />
                          </div>
                          <p className="text-xs text-muted-foreground">
                            認領時間：{pkg.updatedAt ? new Date(pkg.updatedAt).toLocaleString("zh-TW") : "-"}
                          </p>
                        </div>
                        <div className="flex gap-2 shrink-0">
                          {pkg.status === "PENDING_REVIEW" ? (
                            <Button size="sm" className="gap-1 bg-green-600 hover:bg-green-700 text-white" onClick={() => openReview(pkg)}>
                              <CheckCircle2 className="h-3.5 w-3.5" />審核
                            </Button>
                          ) : (
                            <Button size="sm" variant="outline" disabled title="客戶尚未補充商品資訊，暫不可審核">
                              等待補充
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-12">
                  <ClipboardList className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
                  <p className="text-sm text-muted-foreground">
                    {search ? "沒有符合搜尋條件的待審核包裹" : "目前沒有待審核的認領包裹"}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* ── Review Dialog ── */}
      <Dialog open={!!reviewPkg} onOpenChange={(o) => !o && setReviewPkg(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>審核認領包裹計費類型</DialogTitle>
          </DialogHeader>
          {reviewPkg && (
            <div className="flex-1 min-h-0 space-y-4 overflow-y-auto pr-1">
              <div className="bg-muted/50 rounded-lg p-3 text-sm space-y-1">
                <p><span className="text-muted-foreground">商品名稱：</span><span className="font-medium">{reviewPkg.productName}</span></p>
                <p><span className="text-muted-foreground">物流編號：</span><span className="font-mono text-xs">{reviewPkg.trackingNumber}</span></p>
                {reviewPkg.modelNumber && <p><span className="text-muted-foreground">型號：</span>{reviewPkg.modelNumber}</p>}
                {reviewPkg.spec && <p><span className="text-muted-foreground">規格：</span>{reviewPkg.spec}</p>}
                <ProductUrlLink productUrl={reviewPkg.productUrl} label="查看商品連結" />
                <p><span className="text-muted-foreground">客戶建議類型：</span>
                  <span className="font-medium text-primary">{billingCategoryLabel(reviewPkg.billingCategory)}</span>
                </p>
              </div>
              <div className="rounded-lg border p-3 space-y-3">
                <p className="text-sm font-medium">審核證據照片</p>
                <EvidencePhotoGroup title="客戶商品照片" images={reviewPkg.productImages} altPrefix="客戶商品照片" />
                <EvidencePhotoGroup title="倉庫入庫照片" images={reviewPkg.warehouseImages} altPrefix="倉庫入庫照片" />
              </div>
              <div>
                <Label>確認計費類型 <span className="text-destructive">*</span></Label>
                <Select value={reviewBillingCategory} onValueChange={setReviewBillingCategory} disabled={calculatorConfigLoading || calculatorConfigError || billingCategoryKeys.length === 0}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder={calculatorConfigLoading ? "正在載入正式費率類別…" : "請選擇計費類型"} /></SelectTrigger>
                  <SelectContent>
                    {billingCategoryKeys.map((categoryKey) => (
                      <SelectItem key={categoryKey} value={categoryKey}>
                        {billingCategories[categoryKey]?.name || categoryKey}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {calculatorConfigLoading && <p className="mt-1 text-xs text-muted-foreground">正在載入正式費率類別；載入完成前不可核准。</p>}
                {calculatorConfigError && <p className="mt-1 text-xs text-destructive">無法載入正式費率類別，請重新整理後再核准。</p>}
                {!calculatorConfigLoading && !calculatorConfigError && billingCategoryKeys.length === 0 && <p className="mt-1 text-xs text-destructive">正式費率未設定任何計費類別，無法核准。</p>}
              </div>
              <div>
                <Label>審核備註（駁回時必填）</Label>
                <Textarea
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="如有調整計費類型，可說明原因"
                  className="h-20 mt-1"
                />
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              className="gap-1 text-destructive border-destructive/30 hover:bg-destructive/5"
              onClick={() => {
                reviewActionRef.current = "reject";
                reviewClaimMutation.mutate({
                  packageId: reviewPkg.id,
                  action: "reject",
                  billingCategory: reviewBillingCategory,
                  rejectReason: reviewNote || undefined,
                });
              }}
              disabled={reviewClaimMutation.isPending || !reviewNote.trim()}
            >
              <XCircle className="h-4 w-4" />拒絕，要求重新補充
            </Button>
            <Button
              className="gap-1 bg-green-600 hover:bg-green-700 text-white"
              onClick={() => {
                if (!canApproveClaim) {
                  toast.error("正式費率類別尚未載入或無效，無法核准");
                  return;
                }
                reviewActionRef.current = "approve";
                reviewClaimMutation.mutate({
                  packageId: reviewPkg.id,
                  action: "approve",
                  billingCategory: reviewBillingCategory,
                  rejectReason: reviewNote || undefined,
                });
              }}
              disabled={reviewClaimMutation.isPending || !canApproveClaim}
            >
              {reviewClaimMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              核准入庫
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Unclaimed Package Dialog */}
      <Dialog open={showCreate} onOpenChange={(o) => { setShowCreate(o); if (!o) setWarehouseImages([]); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新增無人認領包裹</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <Label>物流編號 <span className="text-destructive">*</span></Label>
              <Input name="trackingNumber" required placeholder="輸入物流編號" />
            </div>
            <div>
              <Label>商品名稱</Label>
              <Input name="productName" placeholder="例：辦公桌、沙發（選填）" />
            </div>
            <div>
              <Label>數量</Label>
              <Input name="quantity" type="number" defaultValue="1" min="1" />
            </div>
            <div>
              <Label>入庫照片（選填）</Label>
              <ImageUpload value={warehouseImages} onChange={setWarehouseImages} maxFiles={5} />
            </div>
            <div>
              <Label>備註</Label>
              <Textarea name="note" placeholder="包裹外觀描述、特殊標記等" />
            </div>
            <div className="rounded-md border border-dashed border-border p-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">分箱規格（選填）</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-primary"
                  onClick={() => setCreateBoxes(b => [...b, { length: "", width: "", height: "", weight: "" }])}
                >
                  + 新增第 {createBoxes.length + 1} 箱
                </Button>
              </div>
              {createBoxes.map((box, idx) => (
                <div key={idx} className="space-y-1">
                  {createBoxes.length > 1 && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">第 {idx + 1} 箱</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 text-xs text-destructive px-2"
                        onClick={() => setCreateBoxes(b => b.filter((_, i) => i !== idx))}
                      >刪除</Button>
                    </div>
                  )}
                  <div className="grid grid-cols-4 gap-2">
                    <div>
                      <Label className="text-xs">長 (cm)</Label>
                      <Input type="number" min="0" step="0.1" placeholder="cm" value={box.length}
                        onChange={(e) => setCreateBoxes(b => b.map((bx, i) => i === idx ? { ...bx, length: e.target.value } : bx))} />
                    </div>
                    <div>
                      <Label className="text-xs">寬 (cm)</Label>
                      <Input type="number" min="0" step="0.1" placeholder="cm" value={box.width}
                        onChange={(e) => setCreateBoxes(b => b.map((bx, i) => i === idx ? { ...bx, width: e.target.value } : bx))} />
                    </div>
                    <div>
                      <Label className="text-xs">高 (cm)</Label>
                      <Input type="number" min="0" step="0.1" placeholder="cm" value={box.height}
                        onChange={(e) => setCreateBoxes(b => b.map((bx, i) => i === idx ? { ...bx, height: e.target.value } : bx))} />
                    </div>
                    <div>
                      <Label className="text-xs">重量 (kg)</Label>
                      <Input type="number" min="0" step="0.01" placeholder="kg" value={box.weight}
                        onChange={(e) => setCreateBoxes(b => b.map((bx, i) => i === idx ? { ...bx, weight: e.target.value } : bx))} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
              <Button type="submit" disabled={createPkg.isPending} className="gap-1">
                {createPkg.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                新增
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* View Detail Dialog */}
      <Dialog open={!!viewPkg} onOpenChange={(o) => !o && setViewPkg(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>包裹詳情</DialogTitle></DialogHeader>
          {viewPkg && (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <div><span className="text-muted-foreground">物流編號：</span><span className="font-mono">{viewPkg.trackingNumber}</span></div>
                <div><span className="text-muted-foreground">商品名稱：</span>{viewPkg.productName || "未知"}</div>
                <div><span className="text-muted-foreground">數量：</span>{viewPkg.quantity}</div>
                {viewPkg.weight && <div><span className="text-muted-foreground">重量：</span>{viewPkg.weight} kg</div>}
              </div>
              {viewPkg.warehouseImages?.length > 0 && (
                <div>
                  <p className="text-muted-foreground mb-1">入庫照片</p>
                  <div className="flex gap-2 flex-wrap">
                    {viewPkg.warehouseImages.map((img: string, i: number) => (
                      <a key={i} href={img} target="_blank" rel="noopener noreferrer">
                        <img src={img} alt={`入庫照片 ${i + 1}`} className="w-20 h-20 object-cover rounded border" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
              {viewPkg.note && <p><span className="text-muted-foreground">備註：</span>{viewPkg.note}</p>}
              <p className="text-xs text-muted-foreground">
                到倉時間：{viewPkg.createdAt ? new Date(viewPkg.createdAt).toLocaleString("zh-TW") : "-"}
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Assign Dialog */}
      <Dialog open={assignDialog.open} onOpenChange={(open) => { setAssignDialog({ ...assignDialog, open }); if (!open) { setSelectedUser(null); setAssignSearch(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>指派包裹給用戶</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>搜尋用戶（輸入姓名或 Email）</Label>
              <Input
                placeholder="輸入至少 2 個字元搜尋..."
                value={assignSearch}
                onChange={(e) => { setAssignSearch(e.target.value); setSelectedUser(null); }}
                className="mt-1"
              />
            </div>
            {assignSearch.length >= 2 && (
              <div className="border rounded-lg max-h-40 overflow-y-auto">
                {searchingUsers ? (
                  <div className="flex justify-center py-4">
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  </div>
                ) : userResults.length > 0 ? (
                  <div className="divide-y">
                    {userResults.map((u: any) => (
                      <button
                        key={u.id}
                        type="button"
                        className={`w-full text-left px-3 py-2 hover:bg-muted/50 text-sm ${selectedUser?.id === u.id ? "bg-primary/10 border-l-2 border-primary" : ""}`}
                        onClick={() => setSelectedUser(u)}
                      >
                        <p className="font-medium">{u.name || "未命名"}</p>
                        <p className="text-xs text-muted-foreground">{u.email} · ID: {u.id}</p>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-center py-4 text-sm text-muted-foreground">沒有找到符合的用戶</p>
                )}
              </div>
            )}
            {selectedUser && (
              <div className="bg-primary/5 border border-primary/20 rounded-lg p-3 text-sm">
                <p className="font-medium">已選擇：{selectedUser.name || "未命名"}</p>
                <p className="text-xs text-muted-foreground">{selectedUser.email} · ID: {selectedUser.id}</p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignDialog({ open: false, packageId: null })}>
              取消
            </Button>
            <Button onClick={handleAssign} disabled={updatePkg.isPending || !selectedUser} className="gap-2">
              {updatePkg.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              確認指派
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
