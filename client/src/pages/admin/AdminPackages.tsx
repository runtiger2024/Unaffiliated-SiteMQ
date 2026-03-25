import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Package, Loader2, Search, Edit, Box, Plus, Trash2, Eye,
  UserCog, Weight, Ruler, CheckSquare, XSquare, ArrowUpDown,
  ChevronLeft, ChevronRight as ChevronRightIcon, Zap, Check, X,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useState, useMemo, useEffect, useRef } from "react";
import { toast } from "sonner";
import { ImageUpload } from "@/components/ImageUpload";
import { Image as ImageIcon } from "lucide-react";

// CATEGORY_MAP is now loaded dynamically from calculator.config (see useCategoryMap hook below)


import { PACKAGE_STATUS_MAP as STATUS_MAP } from "@/lib/statusMaps";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";

export default function AdminPackages() {
  return <AdminDashboardLayout><AdminPackagesContent /></AdminDashboardLayout>;
}

function AdminPackagesContent() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  // Dialogs
  const [editItem, setEditItem] = useState<any>(null);
  const [viewItem, setViewItem] = useState<any>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [boxPkg, setBoxPkg] = useState<any>(null);
  const [showAddBox, setShowAddBox] = useState(false);
  const [newBox, setNewBox] = useState({ length: "", width: "", height: "", weight: "", type: "general", remark: "" });
  const [newBoxImages, setNewBoxImages] = useState<string[]>([]);

  // Quick entry state: packageId -> box form
  const [quickEntryPkgId, setQuickEntryPkgId] = useState<number | null>(null);
  type QuickBoxForm = { length: string; width: string; height: string; weight: string };
  const emptyQuickBox = (): QuickBoxForm => ({ length: "", width: "", height: "", weight: "" });
  const [quickBoxes, setQuickBoxes] = useState<QuickBoxForm[]>([emptyQuickBox()]);
  // Tooltip boxes cache: packageId -> boxes
  const [tooltipBoxes, setTooltipBoxes] = useState<Record<number, any[]>>({});

  // Batch dialogs
  const [batchStatusOpen, setBatchStatusOpen] = useState(false);
  const [batchStatus, setBatchStatus] = useState("RECEIVED");
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);

  // Create form - memberNo/name search
  const [memberNoSearch, setMemberNoSearch] = useState("");
  const [memberNoResult, setMemberNoResult] = useState<{ id: number; name: string; memberNo: string } | null>(null);
  const [memberNoError, setMemberNoError] = useState("");
  const [memberNoSearching, setMemberNoSearching] = useState(false);
  const [memberNoSuggestions, setMemberNoSuggestions] = useState<Array<{ id: number; name: string | null; email: string | null; memberNo: string | null }>>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const memberNoDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  type BoxForm = { length: string; width: string; height: string; weight: string };
  const emptyBox = (): BoxForm => ({ length: "", width: "", height: "", weight: "" });
  const [createBoxes, setCreateBoxes] = useState<BoxForm[]>([emptyBox()]);

  const [createForm, setCreateForm] = useState({
    userId: "",
    trackingNumber: "",
    productName: "",
    quantity: "1",
    note: "",
    productUrl: "",
    modelNumber: "",
    spec: "",
    status: "PENDING",
    boxLength: "",
    boxWidth: "",
    boxHeight: "",
    boxWeight: "",
  });

  // Edit form
  const [editForm, setEditForm] = useState({
    trackingNumber: "",
    productName: "",
    quantity: "1",
    note: "",
    productUrl: "",
    modelNumber: "",
    spec: "",
    status: "",
    warehouseRemark: "",
    exceptionNote: "",
  });
  const [editWarehouseImages, setEditWarehouseImages] = useState<string[]>([]);
  const [createWarehouseImages, setCreateWarehouseImages] = useState<string[]>([]);

  const utils = trpc.useUtils();

  // Search user by memberNo or name
  const searchUserByMemberNo = async (keyword: string) => {
    if (!keyword.trim()) {
      setMemberNoResult(null);
      setMemberNoError("");
      setMemberNoSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    setMemberNoSearching(true);
    setMemberNoError("");
    try {
      const results = await utils.admin.users.searchByKeyword.fetch({ keyword: keyword.trim() });
      if (results.length === 1) {
        // Exact match: auto-select
        const found = results[0];
        setMemberNoResult({ id: found.id, name: found.name || found.email || "", memberNo: found.memberNo || keyword.trim() });
        setCreateForm(f => ({ ...f, userId: String(found.id) }));
        setMemberNoSuggestions([]);
        setShowSuggestions(false);
      } else if (results.length > 1) {
        // Multiple matches: show dropdown
        setMemberNoSuggestions(results);
        setShowSuggestions(true);
        setMemberNoResult(null);
        setCreateForm(f => ({ ...f, userId: "" }));
      } else {
        setMemberNoResult(null);
        setMemberNoSuggestions([]);
        setShowSuggestions(false);
        setMemberNoError("找不到符合的會員，請確認會員編號或姓名");
        setCreateForm(f => ({ ...f, userId: "" }));
      }
    } catch (err: any) {
      setMemberNoResult(null);
      setMemberNoSuggestions([]);
      setShowSuggestions(false);
      setMemberNoError("搜尋失敗，請重試");
      setCreateForm(f => ({ ...f, userId: "" }));
    } finally {
      setMemberNoSearching(false);
    }
  };

  const selectSuggestion = (user: { id: number; name: string | null; email: string | null; memberNo: string | null }) => {
    setMemberNoResult({ id: user.id, name: user.name || user.email || "", memberNo: user.memberNo || "" });
    setMemberNoSearch(user.memberNo || user.name || "");
    setCreateForm(f => ({ ...f, userId: String(user.id) }));
    setMemberNoSuggestions([]);
    setShowSuggestions(false);
    setMemberNoError("");
  };

  const { data, isLoading } = trpc.admin.packages.list.useQuery({
    page, limit: 20, status: statusFilter, search: search || undefined,
  });

  // Dynamic category map from DB (synced with AdminRates)
  const { data: calcConfig } = trpc.calculator.config.useQuery();
  const CATEGORY_MAP = useMemo<Record<string, string>>(() => {
    const cats = (calcConfig?.rates as any)?.categories as Record<string, { name: string }> | undefined;
    if (cats && Object.keys(cats).length > 0) {
      return Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, v.name]));
    }
    return { general: "一般傢俱", special_a: "特殊傢俱A", special_b: "特殊傢俱B", special_c: "特殊傢俱C (電器類)" };
  }, [calcConfig]);

  const createMutation = trpc.admin.packages.create.useMutation({
    onSuccess: () => {
      toast.success("包裹已新增");
      setCreateOpen(false);
      setCreateForm({ userId: "", trackingNumber: "", productName: "", quantity: "1", note: "", productUrl: "", modelNumber: "", spec: "", status: "RECEIVED", boxLength: "", boxWidth: "", boxHeight: "", boxWeight: "" });
      setCreateBoxes([emptyBox()]);
      setCreateWarehouseImages([]);
      setMemberNoSearch(""); setMemberNoResult(null); setMemberNoError("");
      utils.admin.packages.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const updateMutation = trpc.admin.packages.update.useMutation({
    onSuccess: () => { toast.success("包裹已更新"); setEditItem(null); utils.admin.packages.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const deletePackageMutation = trpc.admin.packages.delete.useMutation({
    onSuccess: () => { toast.success("包裹已刪除"); setEditItem(null); utils.admin.packages.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const batchUpdateMutation = trpc.admin.packages.batchUpdateStatus.useMutation({
    onSuccess: (res) => {
      toast.success(`已批量更新 ${res.updated} 個包裹狀態`);
      setBatchStatusOpen(false);
      setSelectedIds(new Set());
      utils.admin.packages.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const batchDeleteMutation = trpc.admin.packages.batchDelete.useMutation({
    onSuccess: (res) => {
      toast.success(`已刪除 ${res.deleted} 個包裹${res.skipped > 0 ? `，${res.skipped} 個因已加入集運單而跳過` : ""}`);
      setBatchDeleteOpen(false);
      setSelectedIds(new Set());
      utils.admin.packages.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const impersonateMutation = trpc.impersonate.start.useMutation({
    onSuccess: (data) => {
      toast.success(`已切換為用戶 ${data.targetUser.name || data.targetUser.email}`);
      window.location.href = "/dashboard";
    },
    onError: (e) => toast.error(e.message),
  });

  // Silent update mutation for quick entry (no toast, used internally)
  const silentUpdateMutation = trpc.admin.packages.update.useMutation({
    onSuccess: () => { utils.admin.packages.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  // Quick entry: create box(es) for a package inline
  const quickCreateBoxMutation = trpc.admin.packages.boxes.create.useMutation({
    onSuccess: () => {
      utils.admin.packages.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleQuickEntry = async (pkgId: number) => {
    const validBoxes = quickBoxes.filter(b => b.length || b.width || b.height || b.weight);
    if (validBoxes.length === 0) {
      toast.error("請至少填寫一箱的尺寸或重量");
      return;
    }
    try {
      for (const b of validBoxes) {
        await quickCreateBoxMutation.mutateAsync({
          packageId: pkgId,
          length: b.length ? parseFloat(b.length) : undefined,
          width: b.width ? parseFloat(b.width) : undefined,
          height: b.height ? parseFloat(b.height) : undefined,
          weight: b.weight ? parseFloat(b.weight) : undefined,
        });
      }
      // Auto-set status to RECEIVED after quick entry
      const pkg = items.find((p: any) => p.id === pkgId);
      if (pkg && pkg.status !== "RECEIVED") {
        await silentUpdateMutation.mutateAsync({ id: pkgId, status: "RECEIVED" });
        toast.success(`已新增 ${validBoxes.length} 箱分箱資料，包裹狀態已更新為「已入庫」`);
      } else {
        toast.success(`已新增 ${validBoxes.length} 箱分箱資料`);
      }
      setQuickEntryPkgId(null);
      setQuickBoxes([emptyQuickBox()]);
      // Refresh tooltip cache
      const boxes = await utils.admin.packages.boxes.list.fetch({ packageId: pkgId });
      setTooltipBoxes(prev => ({ ...prev, [pkgId]: boxes }));
    } catch (e) {
      // error already shown by mutation
    }
  };

  const loadTooltipBoxes = async (pkgId: number) => {
    if (tooltipBoxes[pkgId] !== undefined) return;
    try {
      const boxes = await utils.admin.packages.boxes.list.fetch({ packageId: pkgId });
      setTooltipBoxes(prev => ({ ...prev, [pkgId]: boxes }));
    } catch (e) {
      setTooltipBoxes(prev => ({ ...prev, [pkgId]: [] }));
    }
  };

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;
  const totalPages = Math.ceil(total / 20);

  // Selection helpers
  const allOnPageSelected = useMemo(() => {
    if (items.length === 0) return false;
    return items.every((pkg: any) => selectedIds.has(pkg.id));
  }, [items, selectedIds]);

  const toggleSelectAll = () => {
    if (allOnPageSelected) {
      const next = new Set(selectedIds);
      items.forEach((pkg: any) => next.delete(pkg.id));
      setSelectedIds(next);
    } else {
      const next = new Set(selectedIds);
      items.forEach((pkg: any) => next.add(pkg.id));
      setSelectedIds(next);
    }
  };

  const toggleSelect = (id: number) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelectedIds(next);
  };

  const openEdit = (pkg: any) => {
    setEditItem(pkg);
    setEditForm({
      trackingNumber: pkg.trackingNumber ?? "",
      productName: pkg.productName ?? "",
      quantity: String(pkg.quantity ?? 1),
      note: pkg.note ?? "",
      productUrl: pkg.productUrl ?? "",
      modelNumber: pkg.modelNumber ?? "",
      spec: pkg.spec ?? "",
      status: pkg.status,
      warehouseRemark: pkg.warehouseRemark ?? "",
      exceptionNote: pkg.exceptionNote ?? "",
    });
    setEditWarehouseImages(pkg.warehouseImages ?? []);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">包裹管理</h1>
          <p className="text-muted-foreground text-sm">管理所有用戶的包裹，支援批量操作</p>
        </div>
        <Button onClick={() => setCreateOpen(true)} className="gap-1.5">
          <Plus className="h-4 w-4" /> 新增包裹
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="搜尋物流編號、商品名、會員編號或姓名..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant={!statusFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setPage(1); }}>全部</Button>
          {Object.entries(STATUS_MAP).map(([key, { label }]) => (
            <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setPage(1); }}>{label}</Button>
          ))}
        </div>
      </div>

      {/* Batch Actions Bar */}
      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 p-3 bg-primary/5 border border-primary/20 rounded-lg">
          <span className="text-sm font-medium">已選取 {selectedIds.size} 個包裹</span>
          <div className="flex gap-2 ml-auto">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setBatchStatusOpen(true)}>
              <ArrowUpDown className="h-3.5 w-3.5" /> 批量更新狀態
            </Button>
            <Button variant="destructive" size="sm" className="gap-1.5" onClick={() => setBatchDeleteOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" /> 批量刪除
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
              <XSquare className="h-3.5 w-3.5" /> 取消選取
            </Button>
          </div>
        </div>
      )}

      {/* Table */}
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="pb-2 pr-2 w-10">
                  <Checkbox
                    checked={allOnPageSelected}
                    onCheckedChange={toggleSelectAll}
                    aria-label="全選"
                  />
                </th>
                <th className="pb-2 font-medium text-muted-foreground">物流編號</th>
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
                <>
                <tr key={pkg.id} className={`border-b hover:bg-muted/50 ${selectedIds.has(pkg.id) ? "bg-primary/5" : ""} ${quickEntryPkgId === pkg.id ? "bg-amber-50/50 dark:bg-amber-950/20" : ""}`}>
                  <td className="py-3 pr-2">
                    <Checkbox
                      checked={selectedIds.has(pkg.id)}
                      onCheckedChange={() => toggleSelect(pkg.id)}
                      aria-label={`選取 ${pkg.trackingNumber}`}
                    />
                  </td>
                  <td className="py-3 font-mono text-xs">{pkg.trackingNumber || "-"}</td>
                  <td className="py-3 max-w-[150px] truncate">{pkg.productName || "-"}</td>
                  <td className="py-3 text-muted-foreground text-xs">{pkg.userName ?? pkg.userId}</td>
                  <td className="py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[pkg.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                      {STATUS_MAP[pkg.status]?.label ?? pkg.status}
                    </span>
                  </td>
                  <td className="py-3">
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => setBoxPkg(pkg)} onMouseEnter={() => loadTooltipBoxes(pkg.id)}>
                            <Box className="h-3.5 w-3.5" />
                            {pkg.arrivedBoxesJson?.length > 0 ? (
                              <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">{pkg.arrivedBoxesJson.length}</Badge>
                            ) : "管理"}
                          </Button>
                        </TooltipTrigger>
                        {pkg.arrivedBoxesJson?.length > 0 && (
                          <TooltipContent side="right" className="max-w-[220px] p-2">
                            {tooltipBoxes[pkg.id] ? (
                              <div className="space-y-1">
                                {tooltipBoxes[pkg.id].map((box: any, i: number) => (
                                  <div key={i} className="text-xs">
                                    <span className="font-medium">第 {i + 1} 箱：</span>
                                    {box.length && box.width && box.height ? `${box.length}×${box.width}×${box.height}cm` : ""}
                                    {box.weight ? ` ${box.weight}kg` : ""}
                                    {box.cbm ? ` (${Number(box.cbm).toFixed(4)}CBM)` : ""}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">載入中...</span>
                            )}
                          </TooltipContent>
                        )}
                      </Tooltip>
                    </TooltipProvider>
                  </td>
                  <td className="py-3 text-muted-foreground text-xs">{formatDateShort(pkg.createdAt)}</td>
                  <td className="py-3">
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="查看詳情" onClick={() => setViewItem(pkg)}>
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="編輯" onClick={() => openEdit(pkg)}>
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost" size="icon" className="h-8 w-8 text-amber-600" title="快速入庫"
                        onClick={() => {
                          if (quickEntryPkgId === pkg.id) {
                            setQuickEntryPkgId(null);
                            setQuickBoxes([emptyQuickBox()]);
                          } else {
                            setQuickEntryPkgId(pkg.id);
                            setQuickBoxes([emptyQuickBox()]);
                          }
                        }}
                      >
                        <Zap className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost" size="icon" className="h-8 w-8 text-blue-600" title="模擬此用戶登入"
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
                {/* Quick Entry Inline Row */}
                {quickEntryPkgId === pkg.id && (
                  <tr className="border-b bg-amber-50/80 dark:bg-amber-950/30">
                    <td colSpan={8} className="py-3 px-4">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                            <Zap className="h-3.5 w-3.5" />
                            快速入庫：{pkg.trackingNumber}
                          </span>
                          <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => { setQuickEntryPkgId(null); setQuickBoxes([emptyQuickBox()]); }}>
                            <X className="h-3 w-3 mr-1" />取消
                          </Button>
                        </div>
                        {quickBoxes.map((box, idx) => (
                          <div key={idx} className="grid grid-cols-5 gap-2 items-end">
                            <div>
                              <Label className="text-[10px] text-muted-foreground">第 {idx + 1} 箱 長(cm)</Label>
                              <Input className="h-7 text-xs" placeholder="長" value={box.length} onChange={e => setQuickBoxes(bs => bs.map((b, i) => i === idx ? { ...b, length: e.target.value } : b))} />
                            </div>
                            <div>
                              <Label className="text-[10px] text-muted-foreground">寬(cm)</Label>
                              <Input className="h-7 text-xs" placeholder="寬" value={box.width} onChange={e => setQuickBoxes(bs => bs.map((b, i) => i === idx ? { ...b, width: e.target.value } : b))} />
                            </div>
                            <div>
                              <Label className="text-[10px] text-muted-foreground">高(cm)</Label>
                              <Input className="h-7 text-xs" placeholder="高" value={box.height} onChange={e => setQuickBoxes(bs => bs.map((b, i) => i === idx ? { ...b, height: e.target.value } : b))} />
                            </div>
                            <div>
                              <Label className="text-[10px] text-muted-foreground">重量(kg)</Label>
                              <Input className="h-7 text-xs" placeholder="重量" value={box.weight} onChange={e => setQuickBoxes(bs => bs.map((b, i) => i === idx ? { ...b, weight: e.target.value } : b))} />
                            </div>
                            <div className="flex gap-1">
                              {quickBoxes.length > 1 && (
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => setQuickBoxes(bs => bs.filter((_, i) => i !== idx))}>
                                  <X className="h-3 w-3" />
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                        <div className="flex items-center gap-2">
                          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setQuickBoxes(bs => [...bs, emptyQuickBox()])}>
                            <Plus className="h-3 w-3 mr-1" />新增第 {quickBoxes.length + 1} 箱
                          </Button>
                          <Button size="sm" className="h-7 text-xs bg-amber-600 hover:bg-amber-700 text-white" onClick={() => handleQuickEntry(pkg.id)} disabled={quickCreateBoxMutation.isPending}>
                            {quickCreateBoxMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Check className="h-3 w-3 mr-1" />}
                            確認入庫
                          </Button>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
                </>
              ))}
            </tbody>
          </table>
          {/* Pagination */}
          <PaginationBar page={page} total={total} limit={20} onPageChange={setPage} />
        </div>
      ) : (
        <div className="text-center py-20">
          <Package className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無包裹</p>
        </div>
      )}

      {/* ─── Create Package Dialog ─── */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>新增包裹</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>會員編號 / 姓名 <span className="text-destructive">*</span></Label>
                <div className="relative">
                  <Input
                    placeholder="輸入會員編號或姓名搜尋"
                    value={memberNoSearch}
                    onChange={(e) => {
                      const v = e.target.value;
                      setMemberNoSearch(v);
                      setMemberNoResult(null);
                      setCreateForm(f => ({ ...f, userId: "" }));
                      if (memberNoDebounce.current) clearTimeout(memberNoDebounce.current);
                      memberNoDebounce.current = setTimeout(() => searchUserByMemberNo(v), 400);
                    }}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                    onFocus={() => memberNoSuggestions.length > 0 && setShowSuggestions(true)}
                  />
                  {memberNoSearching && <Loader2 className="absolute right-2 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />}
                  {showSuggestions && memberNoSuggestions.length > 0 && (
                    <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-popover border border-border rounded-md shadow-lg max-h-48 overflow-y-auto">
                      {memberNoSuggestions.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          className="w-full text-left px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground flex items-center justify-between gap-2"
                          onMouseDown={() => selectSuggestion(u)}
                        >
                          <span className="font-medium">{u.name || u.email || `ID:${u.id}`}</span>
                          <span className="text-xs text-muted-foreground">{u.memberNo || "無編號"}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {memberNoResult && (
                  <p className="text-xs text-green-600 mt-1">✓ {memberNoResult.name}（{memberNoResult.memberNo}）</p>
                )}
                {memberNoError && (
                  <p className="text-xs text-destructive mt-1">{memberNoError}</p>
                )}
              </div>
              <div>
                <Label>狀態</Label>
                <Select value={createForm.status} onValueChange={(v) => setCreateForm(f => ({ ...f, status: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(STATUS_MAP).map(([key, { label }]) => (
                      <SelectItem key={key} value={key}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>物流編號 <span className="text-destructive">*</span></Label>
              <Input placeholder="輸入物流編號" value={createForm.trackingNumber} onChange={(e) => setCreateForm(f => ({ ...f, trackingNumber: e.target.value }))} />
            </div>
            <div>
              <Label>商品名稱 <span className="text-destructive">*</span></Label>
              <Input placeholder="輸入商品名稱" value={createForm.productName} onChange={(e) => setCreateForm(f => ({ ...f, productName: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>數量</Label>
                <Input type="number" value={createForm.quantity} onChange={(e) => setCreateForm(f => ({ ...f, quantity: e.target.value }))} />
              </div>
              <div>
                <Label>型號/規格</Label>
                <Input placeholder="選填" value={createForm.modelNumber} onChange={(e) => setCreateForm(f => ({ ...f, modelNumber: e.target.value }))} />
              </div>
            </div>
            <div>
              <Label>商品連結</Label>
              <Input placeholder="選填" value={createForm.productUrl} onChange={(e) => setCreateForm(f => ({ ...f, productUrl: e.target.value }))} />
            </div>
            <div>
              <Label>備註</Label>
              <Textarea placeholder="選填" value={createForm.note} onChange={(e) => setCreateForm(f => ({ ...f, note: e.target.value }))} />
            </div>
            {/* Multi-Box Dimensions */}
            <div className="rounded-md border border-dashed border-border p-3 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">分箱規格（選填，入庫時可直接填入）</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-primary"
                  onClick={() => setCreateBoxes(b => [...b, emptyBox()])}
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
          </div>
          {/* ─── Warehouse Images ─── */}
          <div className="space-y-2">
            <Label className="text-sm font-medium">入庫照片（選填）</Label>
            <ImageUpload value={createWarehouseImages} onChange={setCreateWarehouseImages} maxFiles={5} />
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
            <Button
              onClick={() => {
                if (!createForm.userId || !memberNoResult) {
                  toast.error("請輸入有效的會員編號");
                  return;
                }
                if (!createForm.trackingNumber || !createForm.productName) {
                  toast.error("請填寫必填欄位");
                  return;
                }
                createMutation.mutate({
                  userId: parseInt(createForm.userId),
                  trackingNumber: createForm.trackingNumber,
                  productName: createForm.productName,
                  quantity: parseInt(createForm.quantity) || 1,
                  note: createForm.note || undefined,
                  productUrl: createForm.productUrl || undefined,
                  modelNumber: createForm.modelNumber || undefined,
                  spec: createForm.spec || undefined,
                  status: "RECEIVED",
                  warehouseImages: createWarehouseImages.length > 0 ? createWarehouseImages : undefined,
                  boxes: createBoxes
                    .filter(b => b.length || b.width || b.height || b.weight)
                    .map(b => ({
                      length: b.length ? parseFloat(b.length) : undefined,
                      width: b.width ? parseFloat(b.width) : undefined,
                      height: b.height ? parseFloat(b.height) : undefined,
                      weight: b.weight ? parseFloat(b.weight) : undefined,
                    })),
                });
              }}
              disabled={createMutation.isPending}
            >
              {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              新增
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── View Detail Dialog ─── */}
      <Dialog open={!!viewItem} onOpenChange={(o) => !o && setViewItem(null)}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>包裹詳情</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-muted-foreground text-xs">物流編號</p>
                  <p className="font-mono font-medium">{viewItem.trackingNumber || "-"}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">狀態</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[viewItem.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                    {STATUS_MAP[viewItem.status]?.label ?? viewItem.status}
                  </span>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">商品名稱</p>
                  <p>{viewItem.productName || "-"}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">數量</p>
                  <p>{viewItem.quantity ?? 1}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">用戶</p>
                  <p>{viewItem.userName ?? `ID: ${viewItem.userId}`}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">建立時間</p>
                  <p>{new Date(viewItem.createdAt).toLocaleString("zh-TW")}</p>
                </div>
                {viewItem.modelNumber && (
                  <div>
                    <p className="text-muted-foreground text-xs">型號</p>
                    <p>{viewItem.modelNumber}</p>
                  </div>
                )}
                {viewItem.spec && (
                  <div>
                    <p className="text-muted-foreground text-xs">規格</p>
                    <p>{viewItem.spec}</p>
                  </div>
                )}
              </div>
              {viewItem.productUrl && (
                <div className="text-sm">
                  <p className="text-muted-foreground text-xs mb-1">商品連結</p>
                  <a href={viewItem.productUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline break-all">{viewItem.productUrl}</a>
                </div>
              )}
              {viewItem.note && (
                <div className="text-sm">
                  <p className="text-muted-foreground text-xs mb-1">備註</p>
                  <p className="whitespace-pre-wrap">{viewItem.note}</p>
                </div>
              )}
              {viewItem.warehouseRemark && (
                <div className="text-sm">
                  <p className="text-muted-foreground text-xs mb-1">倉庫備註</p>
                  <p className="whitespace-pre-wrap">{viewItem.warehouseRemark}</p>
                </div>
              )}
              {viewItem.exceptionNote && (
                <div className="text-sm">
                  <p className="text-muted-foreground text-xs mb-1">異常說明</p>
                  <p className="whitespace-pre-wrap text-destructive">{viewItem.exceptionNote}</p>
                </div>
              )}
              {viewItem.arrivedBoxesJson?.length > 0 && (
                <div>
                  <p className="text-muted-foreground text-xs mb-2">分箱資訊（{viewItem.arrivedBoxesJson.length} 箱）</p>
                  <div className="space-y-1">
                    {viewItem.arrivedBoxesJson.map((box: any, i: number) => (
                      <div key={i} className="flex items-center gap-3 text-sm bg-muted/50 rounded px-3 py-1.5">
                        <Badge variant="outline" className="font-mono text-[10px]">#{i + 1}</Badge>
                        {(box.length || box.width || box.height) && (
                          <span className="flex items-center gap-1 text-xs">
                            <Ruler className="h-3 w-3" /> {box.length}×{box.width}×{box.height} cm
                          </span>
                        )}
                        {box.weight && (
                          <span className="flex items-center gap-1 text-xs">
                            <Weight className="h-3 w-3" /> {box.weight} kg
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {(viewItem.productImages?.length > 0 || viewItem.warehouseImages?.length > 0) && (
                <div>
                  <p className="text-muted-foreground text-xs mb-2">照片</p>
                  <div className="flex gap-2 flex-wrap">
                    {(viewItem.productImages ?? []).map((url: string, i: number) => (
                      <img key={`p-${i}`} src={url} alt="商品照片" className="w-20 h-20 object-cover rounded border" />
                    ))}
                    {(viewItem.warehouseImages ?? []).map((url: string, i: number) => (
                      <img key={`w-${i}`} src={url} alt="倉庫照片" className="w-20 h-20 object-cover rounded border" />
                    ))}
                  </div>
                </div>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => { setViewItem(null); openEdit(viewItem); }}>
                  <Edit className="h-4 w-4 mr-1" /> 編輯
                </Button>
                <Button variant="outline" onClick={() => { setViewItem(null); setBoxPkg(viewItem); }}>
                  <Box className="h-4 w-4 mr-1" /> 管理分箱
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── Edit Dialog ─── */}
      <Dialog open={!!editItem} onOpenChange={(o) => !o && setEditItem(null)}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>編輯包裹 - {editItem?.trackingNumber}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>物流編號</Label>
                <Input value={editForm.trackingNumber} onChange={(e) => setEditForm(f => ({ ...f, trackingNumber: e.target.value }))} />
              </div>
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
            </div>
            <div>
              <Label>商品名稱</Label>
              <Input value={editForm.productName} onChange={(e) => setEditForm(f => ({ ...f, productName: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>數量</Label>
                <Input type="number" value={editForm.quantity} onChange={(e) => setEditForm(f => ({ ...f, quantity: e.target.value }))} />
              </div>
              <div>
                <Label>型號/規格</Label>
                <Input value={editForm.modelNumber} onChange={(e) => setEditForm(f => ({ ...f, modelNumber: e.target.value }))} />
              </div>
            </div>
            <div>
              <Label>商品連結</Label>
              <Input value={editForm.productUrl} onChange={(e) => setEditForm(f => ({ ...f, productUrl: e.target.value }))} />
            </div>
            <div>
              <Label>規格說明</Label>
              <Textarea value={editForm.spec} onChange={(e) => setEditForm(f => ({ ...f, spec: e.target.value }))} />
            </div>
            <div>
              <Label>備註</Label>
              <Textarea value={editForm.note} onChange={(e) => setEditForm(f => ({ ...f, note: e.target.value }))} />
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
            <div>
              <Label className="flex items-center gap-1.5">
                <ImageIcon className="h-4 w-4 text-primary" />入庫照片
              </Label>
              <p className="text-xs text-muted-foreground mb-2">拍照上傳包裹入庫照片，客戶可在「我的包裹」中查看</p>
              <ImageUpload value={editWarehouseImages} onChange={setEditWarehouseImages} maxFiles={5} />
            </div>
            <DialogFooter className="flex justify-between sm:justify-between">
              <Button variant="destructive" onClick={() => {
                if (!editItem.shipmentId && confirm(`確定要刪除包裹 ${editItem.trackingNumber || '#' + editItem.id} 嗎？\n\n此操作無法復原。`)) {
                  deletePackageMutation.mutate({ id: editItem.id });
                } else if (editItem.shipmentId) {
                  toast.error("已加入集運單的包裹請先從集運單中移除");
                }
              }} disabled={deletePackageMutation.isPending}>
                {deletePackageMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}刪除
              </Button>
              <div className="flex gap-2">
                <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
                <Button onClick={() => {
                  const data: any = {};
                  if (editForm.trackingNumber !== editItem.trackingNumber) data.trackingNumber = editForm.trackingNumber;
                  if (editForm.productName !== (editItem.productName ?? "")) data.productName = editForm.productName;
                  if (parseInt(editForm.quantity) !== (editItem.quantity ?? 1)) data.quantity = parseInt(editForm.quantity);
                  if (editForm.note !== (editItem.note ?? "")) data.note = editForm.note;
                  if (editForm.productUrl !== (editItem.productUrl ?? "")) data.productUrl = editForm.productUrl;
                  if (editForm.modelNumber !== (editItem.modelNumber ?? "")) data.modelNumber = editForm.modelNumber;
                  if (editForm.spec !== (editItem.spec ?? "")) data.spec = editForm.spec;
                  if (editForm.status !== editItem.status) data.status = editForm.status;
                  if (editForm.warehouseRemark !== (editItem.warehouseRemark ?? "")) data.warehouseRemark = editForm.warehouseRemark;
                  if (editForm.exceptionNote !== (editItem.exceptionNote ?? "")) data.exceptionNote = editForm.exceptionNote;
                  // Always send warehouse images if changed
                  const origImages = editItem.warehouseImages ?? [];
                  if (JSON.stringify(editWarehouseImages) !== JSON.stringify(origImages)) data.warehouseImages = editWarehouseImages;
                  updateMutation.mutate({ id: editItem.id, ...data });
                }} disabled={updateMutation.isPending}>
                  {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}更新
                </Button>
              </div>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Batch Update Status Dialog ─── */}
      <Dialog open={batchStatusOpen} onOpenChange={setBatchStatusOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>批量更新狀態</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">將選取的 {selectedIds.size} 個包裹狀態更新為：</p>
            <Select value={batchStatus} onValueChange={setBatchStatus}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(STATUS_MAP).map(([key, { label }]) => (
                  <SelectItem key={key} value={key}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
            <Button onClick={() => batchUpdateMutation.mutate({ ids: Array.from(selectedIds), status: batchStatus })} disabled={batchUpdateMutation.isPending}>
              {batchUpdateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              確認更新
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Batch Delete Dialog ─── */}
      <Dialog open={batchDeleteOpen} onOpenChange={setBatchDeleteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>批量刪除包裹</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-sm">確定要刪除選取的 <strong>{selectedIds.size}</strong> 個包裹嗎？</p>
            <p className="text-sm text-destructive">此操作無法復原。已加入集運單的包裹將被跳過。</p>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
            <Button variant="destructive" onClick={() => batchDeleteMutation.mutate({ ids: Array.from(selectedIds) })} disabled={batchDeleteMutation.isPending}>
              {batchDeleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              確認刪除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Box Management Dialog ─── */}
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
              newBoxImages={newBoxImages}
              setNewBoxImages={setNewBoxImages}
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
  newBoxImages,
  setNewBoxImages,
}: {
  packageId: number;
  onUpdate: () => void;
  showAddBox: boolean;
  setShowAddBox: (v: boolean) => void;
  newBox: { length: string; width: string; height: string; weight: string; type: string; remark: string };
  setNewBox: (v: any) => void;
  newBoxImages: string[];
  setNewBoxImages: (v: string[]) => void;
}) {
  const utils = trpc.useUtils();
  const { data: boxes, isLoading } = trpc.packageBoxes.list.useQuery({ packageId });
  const { data: summary } = trpc.packageBoxes.summary.useQuery({ packageId });

  // Dynamic category map from DB (synced with AdminRates)
  const { data: calcConfig } = trpc.calculator.config.useQuery();
  const CATEGORY_MAP = useMemo<Record<string, string>>(() => {
    const cats = (calcConfig?.rates as any)?.categories as Record<string, { name: string }> | undefined;
    if (cats && Object.keys(cats).length > 0) {
      return Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, v.name]));
    }
    return { general: "一般傢俱", special_a: "特殊傢俱A", special_b: "特殊傢俱B", special_c: "特殊傢俱C (電器類)" };
  }, [calcConfig]);

  // Edit box state (local to BoxManagement)
  const [editingBoxId, setEditingBoxId] = useState<number | null>(null);
  const [editBoxForm, setEditBoxForm] = useState({ length: "", width: "", height: "", weight: "", type: "general", remark: "" });

  const createMutation = trpc.packageBoxes.create.useMutation({
    onSuccess: () => {
      toast.success("分箱已新增");
      setShowAddBox(false);
      setNewBox({ length: "", width: "", height: "", weight: "", type: "general", remark: "" });
      setNewBoxImages([]);
      utils.packageBoxes.list.invalidate();
      utils.packageBoxes.summary.invalidate();
      onUpdate();
    },
    onError: (e) => toast.error(e.message),
  });

  const updateBoxMutation = trpc.packageBoxes.update.useMutation({
    onSuccess: () => {
      toast.success("分箱已更新");
      setEditingBoxId(null);
      utils.packageBoxes.list.invalidate();
      utils.packageBoxes.summary.invalidate();
      onUpdate();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleEditBox = (box: any) => {
    setEditingBoxId(box.id);
    setEditBoxForm({
      length: box.length ? String(box.length) : "",
      width: box.width ? String(box.width) : "",
      height: box.height ? String(box.height) : "",
      weight: box.weight ? String(box.weight) : "",
      type: box.type || "general",
      remark: box.remark || "",
    });
    setShowAddBox(false);
  };

  const handleSaveEditBox = (boxId: number) => {
    updateBoxMutation.mutate({
      id: boxId,
      packageId,
      length: editBoxForm.length ? parseFloat(editBoxForm.length) : undefined,
      width: editBoxForm.width ? parseFloat(editBoxForm.width) : undefined,
      height: editBoxForm.height ? parseFloat(editBoxForm.height) : undefined,
      weight: editBoxForm.weight ? parseFloat(editBoxForm.weight) : undefined,
      type: editBoxForm.type || "general",
      remark: editBoxForm.remark || undefined,
    });
  };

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
      type: newBox.type || "general",
      remark: newBox.remark || undefined,
      warehouseImages: newBoxImages.length > 0 ? newBoxImages : undefined,
    });
  };

  if (isLoading) return <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="space-y-4">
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

      {boxes && boxes.length > 0 ? (
        <div className="space-y-2">
          {boxes.map((box: any) => (
            <Card key={box.id} className={`border ${editingBoxId === box.id ? "border-primary" : ""}`}>
              <CardContent className="p-3">
                {editingBoxId === box.id ? (
                  // ─── Inline Edit Form ───
                  <div className="space-y-3">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-medium text-sm">編輯分箱 #{box.boxNumber}</span>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditingBoxId(null)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <Label className="text-xs">長 (cm)</Label>
                        <Input type="number" placeholder="長" value={editBoxForm.length} onChange={(e) => setEditBoxForm(p => ({ ...p, length: e.target.value }))} />
                      </div>
                      <div>
                        <Label className="text-xs">寬 (cm)</Label>
                        <Input type="number" placeholder="寬" value={editBoxForm.width} onChange={(e) => setEditBoxForm(p => ({ ...p, width: e.target.value }))} />
                      </div>
                      <div>
                        <Label className="text-xs">高 (cm)</Label>
                        <Input type="number" placeholder="高" value={editBoxForm.height} onChange={(e) => setEditBoxForm(p => ({ ...p, height: e.target.value }))} />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <Label className="text-xs">重量 (kg)</Label>
                        <Input type="number" placeholder="重量" value={editBoxForm.weight} onChange={(e) => setEditBoxForm(p => ({ ...p, weight: e.target.value }))} />
                      </div>
                      <div>
                        <Label className="text-xs">計價類別</Label>
                        <Select value={editBoxForm.type || "general"} onValueChange={(v) => setEditBoxForm(p => ({ ...p, type: v }))}>
                          <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {Object.entries(CATEGORY_MAP).map(([key, label]) => (
                              <SelectItem key={key} value={key}>{label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-xs">備註</Label>
                        <Input placeholder="選填" value={editBoxForm.remark} onChange={(e) => setEditBoxForm(p => ({ ...p, remark: e.target.value }))} />
                      </div>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <Button variant="outline" size="sm" onClick={() => setEditingBoxId(null)}>取消</Button>
                      <Button size="sm" onClick={() => handleSaveEditBox(box.id)} disabled={updateBoxMutation.isPending}>
                        {updateBoxMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
                        儲存
                      </Button>
                    </div>
                  </div>
                ) : (
                  // ─── Display Mode ───
                  <>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Badge variant="outline" className="font-mono">#{box.boxNumber}</Badge>
                        <div className="flex items-center gap-4 text-sm text-muted-foreground">
                          <Badge variant="secondary" className="text-[10px]">
                            {CATEGORY_MAP[box.type as string] || box.type || "一般"}
                          </Badge>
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
                            <span className="text-xs">{box.cbm.toFixed(4)} CBM</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          onClick={() => handleEditBox(box)}
                        >
                          <Edit className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost" size="icon" className="h-7 w-7 text-destructive"
                          onClick={() => {
                            if (confirm(`確定刪除分箱 #${box.boxNumber}？`)) {
                              deleteMutation.mutate({ id: box.id, packageId });
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                    {box.remark && <p className="text-xs text-muted-foreground mt-1">備註：{box.remark}</p>}
                  </>
                )}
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
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label className="text-xs">重量 (kg)</Label>
                <Input type="number" placeholder="重量" value={newBox.weight} onChange={(e) => setNewBox((p: any) => ({ ...p, weight: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs">計價類別</Label>
                <Select value={newBox.type || "general"} onValueChange={(v) => setNewBox((p: any) => ({ ...p, type: v }))}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(CATEGORY_MAP).map(([key, label]) => (
                      <SelectItem key={key} value={key}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">備註</Label>
                <Input placeholder="選填" value={newBox.remark} onChange={(e) => setNewBox((p: any) => ({ ...p, remark: e.target.value }))} />
              </div>
            </div>
            {/* 入庫照片上傳 */}
            <div>
              <Label className="text-xs">入庫照片（選填）</Label>
              <div className="mt-1">
                <ImageUpload value={newBoxImages} onChange={setNewBoxImages} maxFiles={8} label="上傳入庫照片" />
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" size="sm" onClick={() => { setShowAddBox(false); setNewBoxImages([]); }}>取消</Button>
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
