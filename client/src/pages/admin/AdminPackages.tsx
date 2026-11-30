import { ActiveClaimEditPanel } from "./v402WA/ActiveClaimEditPanel";
import { useWACurrent } from "./v402WA/core";
import { ClaimActionPanel } from "./v402WA/ClaimActionPanel";
import { WarehouseExceptionPanel } from "@/components/WarehouseExceptionPanel";
import { PackagePhotoGroups } from "@/components/PackagePhoto";
import { useWARead, useWASession, safeOperationError } from "./v402WA/core";
import { RecoverableSection } from "@/components/RecoverableSection";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { PackageWarehouseInfo, WarehouseOperationPicker, isReceiveStatus, warehouseOperationPayload, type WarehouseBinding } from "@/components/WarehouseOperationPicker";
import { trpc } from "@/lib/trpc";
import { ensureHttps } from "@/lib/utils";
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
  ChevronLeft, ChevronRight as ChevronRightIcon, X,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useState, useMemo, useEffect, useRef } from "react";
import { toast } from "sonner";
import { ImageUpload } from "@/components/ImageUpload";
import { Image as ImageIcon } from "lucide-react";

// CATEGORY_MAP is now loaded dynamically from calculator.config (see useCategoryMap hook below)


import { PACKAGE_STATUS_MAP as STATUS_MAP } from "@/lib/statusMaps";
import { normalizePackageStatus } from "@shared/packageStatus";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";

export default function AdminPackages() {
  return <AdminDashboardLayout><AdminPackagesSession /></AdminDashboardLayout>;
}

function AdminPackagesSession(){ const scope=useWASession(); return <AdminPackagesContent key={scope.epoch}/>; }
const isActiveClaim = (pkg: any) => ["UNCLAIMED", "PENDING_INFO", "PENDING_REVIEW"].includes(pkg?.status);
const hasSource = (pkg: any) => pkg?.sourceOrderId != null || pkg?.sourceOrderItemId != null;
export function AdminPackagesContent() {
  const waCurrent = useWACurrent();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  // Dialogs
  const [editItem, setEditItem] = useState<any>(null);
  const editSubject = useRef<number | null>(null); editSubject.current = editItem?.id ?? null;
  const editReadTicket = useRef(0);
  const [claimPanelGeneration, setClaimPanelGeneration] = useState(0);
  const [batchClaimSkipped, setBatchClaimSkipped] = useState<number[]>([]);
  const [viewItem, setViewItem] = useState<any>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [boxPkg, setBoxPkg] = useState<any>(null);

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
  // 預報配對相關狀態
  type ForecastedMatch = {
    id: number;
    warehouseId: number | null;
    trackingNumber: string;
    productName: string | null;
    quantity: number | null;
    note: string | null;
    userId: number;
    userName: string | null;
    userEmail: string | null;
    memberNo: string | null;
  };
  const [forecastedMatch, setForecastedMatch] = useState<ForecastedMatch | null>(null);
  const [forecastedLoading, setForecastedLoading] = useState(false);
  // null=尚未選擇, number=已選擇配對的 id, -1=已忽略
  const [matchForecastedId, setMatchForecastedId] = useState<number | null>(null);
  const trackingDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  type BoxForm = { length: string; width: string; height: string; weight: string; type: string; qty: string };
  const emptyBox = (defaultType = "general"): BoxForm => ({ length: "", width: "", height: "", weight: "", type: defaultType, qty: "1" });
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
    billingCategory: "general", // 包裹層級計費類別（分箱預設值來源）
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

  // 指派歸戶相關 state
  const [assignSearch, setAssignSearch] = useState("");
  const [assignResult, setAssignResult] = useState<{ id: number; name: string; memberNo: string; hasLine: boolean } | null>(null);
  const [assignError, setAssignError] = useState("");
  const [assignSearching, setAssignSearching] = useState(false);
  const [assignSuggestions, setAssignSuggestions] = useState<Array<{ id: number; name: string | null; email: string | null; memberNo: string | null; lineUserId: string | null }>>([]);
  const [showAssignSuggestions, setShowAssignSuggestions] = useState(false);
  const assignDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const utils = trpc.useUtils();
  const warehouseQuery = trpc.warehouse.selectableWarehouses.useQuery();
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<number | null>(null);
  const [batchWarehouseChecking, setBatchWarehouseChecking] = useState(false);
  const warehouseRows = warehouseQuery.data ?? [];
  const warehouseReady = !!warehouseQuery.data && !warehouseQuery.isLoading && !warehouseQuery.error;
  const warehousePayload = <T extends object>(payload: T, bindings?: readonly WarehouseBinding[]) =>
    warehouseOperationPayload(payload, warehouseRows, selectedWarehouseId, bindings, warehouseReady);
  const warehouseBlock = (bindings?: readonly WarehouseBinding[]): string | null => {
    try { warehousePayload({}, bindings); return null; }
    catch (failure) { return failure instanceof Error ? failure.message : "請確認實際作業倉庫"; }
  };
  const warehouseControls = (id: string) => <WarehouseOperationPicker id={id} warehouses={warehouseRows} value={selectedWarehouseId} onChange={setSelectedWarehouseId} loading={warehouseQuery.isLoading} error={!!warehouseQuery.error} disabled={createMutation.isPending || updateMutation.isPending || batchUpdateMutation.isPending || batchWarehouseChecking} />;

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
      if (!waCurrent()) return;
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

  const listRead = useWARead(`admin-packages:${page}:${statusFilter ?? ''}:${search.trim()}`,()=>utils.admin.packages.list.fetch({page,limit:20,status:statusFilter,search:search.trim()||undefined}));
  const data = listRead.value; const isLoading=listRead.pending&&!listRead.hasConfirmedData; const isError=!!listRead.failureKind&&!listRead.hasConfirmedData; const error=listRead.failureKind; const refetch=listRead.reload;
  useEffect(()=>{setSelectedIds(new Set());},[search,statusFilter]);
  useEffect(()=>{ if(data && page > Math.max(1,Math.ceil(data.total/20))) setPage(Math.max(1,Math.ceil(data.total/20))); },[data,page]);
  // Dynamic category map from DB (synced with AdminRates)
  const { data: calcConfig } = trpc.calculator.config.useQuery();
  const CATEGORY_MAP = useMemo<Record<string, string>>(() => {
    const cats = (calcConfig?.rates)?.categories as Record<string, { name: string }> | undefined;
    if (cats && Object.keys(cats).length > 0) {
      return Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, v.name]));
    }
    return { general: "一般傢俱", special_a: "特殊傢俱A", special_b: "特殊傢俱B", special_c: "特殊傢俱C (電器類)" };
  }, [calcConfig]);

  // 查詢預報包裹的函式
  const lookupForecastedPackage = async (trackingNumber: string) => {
    const trimmed = trackingNumber.trim();
    if (!trimmed || trimmed.length < 3) {
      setForecastedMatch(null);
      setMatchForecastedId(null);
      return;
    }
    setForecastedLoading(true);
    try {
      const result = await utils.admin.packages.lookupForecasted.fetch({ trackingNumber: trimmed });
      if (!waCurrent()) return;
      setForecastedMatch(result ?? null);
      // 若找到配對且尚未選擇，重置選擇狀態（讓管理員重新選擇）
      if (result) setMatchForecastedId(null);
      else setMatchForecastedId(null);
    } catch {
      setForecastedMatch(null);
    } finally {
      setForecastedLoading(false);
    }
  };

  const createMutation = trpc.admin.packages.create.useMutation({
    onSuccess: (_, variables) => { if (!waCurrent()) return;
      const isMatched = !!(variables as any).matchForecastedId;
      toast.success(isMatched
        ? `包裹已配對入庫！已直接歸屬至客戶【${forecastedMatch?.userName ?? "未知客戶"}】`
        : "包裹已新增"
      );
      setCreateOpen(false);
      setCreateForm({ userId: "", trackingNumber: "", productName: "", quantity: "1", note: "", productUrl: "", modelNumber: "", spec: "", status: "RECEIVED", billingCategory: "general", boxLength: "", boxWidth: "", boxHeight: "", boxWeight: "" });
      setCreateBoxes([emptyBox()]);
      setCreateWarehouseImages([]);
      setMemberNoSearch(""); setMemberNoResult(null); setMemberNoError("");
      setForecastedMatch(null); setMatchForecastedId(null);
      utils.admin.packages.list.invalidate();
    },
    onError: (e) => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });

  // 指派歸戶搜尋函式
  const searchUserForAssign = async (keyword: string) => {
    if (!keyword.trim()) {
      setAssignResult(null);
      setAssignError("");
      setAssignSuggestions([]);
      setShowAssignSuggestions(false);
      return;
    }
    setAssignSearching(true);
    setAssignError("");
    try {
      const results = await utils.admin.packages.searchUsers.fetch({ keyword: keyword.trim() });
      if (results.length === 1) {
        const u = results[0];
        setAssignResult({ id: u.id, name: u.name || u.email || "", memberNo: u.memberNo || "", hasLine: !!u.lineUserId });
        setAssignSuggestions([]);
        setShowAssignSuggestions(false);
      } else if (results.length > 1) {
        setAssignSuggestions(results);
        setShowAssignSuggestions(true);
        setAssignResult(null);
      } else {
        setAssignResult(null);
        setAssignSuggestions([]);
        setShowAssignSuggestions(false);
        setAssignError("找不到符合的會員，請確認會員編號或姓名");
      }
    } catch {
      setAssignResult(null);
      setAssignSuggestions([]);
      setShowAssignSuggestions(false);
      setAssignError("搜尋失敗，請重試");
    } finally {
      setAssignSearching(false);
    }
  };

  const selectAssignSuggestion = (u: { id: number; name: string | null; email: string | null; memberNo: string | null; lineUserId: string | null }) => {
    setAssignResult({ id: u.id, name: u.name || u.email || "", memberNo: u.memberNo || "", hasLine: !!u.lineUserId });
    setAssignSearch(u.memberNo || u.name || "");
    setAssignSuggestions([]);
    setShowAssignSuggestions(false);
    setAssignError("");
  };

  const updateMutation = trpc.admin.packages.update.useMutation({
    onSuccess: () => { if (!waCurrent()) return; toast.success("包裹已更新"); setEditItem(null); utils.admin.packages.list.invalidate(); },
    onError: (e) => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });

  const deletePackageMutation = trpc.admin.packages.delete.useMutation({
    onSuccess: () => { if (!waCurrent()) return; toast.success("包裹已刪除"); setEditItem(null); utils.admin.packages.list.invalidate(); },
    onError: (e) => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });

  const batchUpdateMutation = trpc.admin.packages.batchUpdateStatus.useMutation({
    onSuccess: (res, variables) => { if (!waCurrent()) return;
      toast.success(`已批量更新 ${res.updated} 個包裹狀態`);
      setBatchStatusOpen(false);
      setSelectedIds(previous => new Set(Array.from(previous).filter(id => !variables.ids.includes(id))));
      void listRead.reload();
      utils.admin.packages.list.invalidate();
    },
    onError: (e) => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });

  const batchDeleteMutation = trpc.admin.packages.batchDelete.useMutation({
    onSuccess: (res) => { if (!waCurrent()) return;
      toast.success(`已刪除 ${res.deleted} 個包裹${res.skipped > 0 ? `，${res.skipped} 個因已加入集運單而跳過` : ""}`);
      setBatchDeleteOpen(false);
      setSelectedIds(new Set());
      utils.admin.packages.list.invalidate();
    },
    onError: (e) => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });

  const impersonateMutation = trpc.impersonate.start.useMutation({
    onSuccess: (data) => { if (!waCurrent()) return;
      toast.success(`已切換為用戶 ${data.targetUser.name || data.targetUser.email}`);
      window.location.href = "/dashboard";
    },
    onError: (e) => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });



  const items = (data)?.data ?? [];
  const total = (data)?.total ?? 0;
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

  const setEditSnapshot = (pkg: any) => {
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
    // 重置指派歸戶 state
    setAssignSearch("");
    setAssignResult(null);
    setAssignError("");
    setAssignSuggestions([]);
    setShowAssignSuggestions(false);
  };

  const openEdit = async (candidate: any) => {
    const ticket = ++editReadTicket.current;
    try {
      const pkg = await utils.admin.packages.getById.fetch({ id: candidate.id }, { staleTime: 0, retry: false });
      if (!waCurrent() || ticket !== editReadTicket.current) return;
      setEditSnapshot(pkg); setClaimPanelGeneration(g => g + 1);
    } catch (failure) { if (waCurrent()) toast.error(safeOperationError(failure)); }
  };
  const refreshClaimPanels = async (id: number) => {
    try {
      const pkg = await utils.admin.packages.getById.fetch({ id }, { staleTime: 0, retry: false });
      if (!waCurrent() || editSubject.current !== id) return;
      setEditSnapshot(pkg); setClaimPanelGeneration(g => g + 1);
    } catch (failure) {
      if (waCurrent() && editSubject.current === id) { setEditItem(null); toast.error("操作已保存，但最新案件讀取失敗；請重新開啟案件確認，勿重送。"); }
    }
    if (waCurrent()) { await listRead.reload(); await utils.admin.packages.list.invalidate(); }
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
          {Object.entries(STATUS_MAP).filter(([key]) => key !== "ARRIVED").map(([key, { label }]) => (
            <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setPage(1); }}>{label}</Button>
          ))}
        </div>
      </div>

      <WarehouseExceptionPanel/>
      {/* Batch Actions Bar */}
      {selectedIds.size > 0 && !listRead.failureKind && !listRead.pending && (
        <div className="flex flex-wrap items-center gap-3 p-3 bg-primary/5 border border-primary/20 rounded-lg">
          <span className="text-sm font-medium">已選取 {selectedIds.size} 個包裹</span>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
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
      <RecoverableSection phase={listRead.hasConfirmedData?"refresh":"initial"} hasConfirmedData={listRead.hasConfirmedData} pending={listRead.pending} failureKind={listRead.failureKind} onRetryRead={refetch} resourceLabel="管理包裹"><span/></RecoverableSection>
      <PaginationBar page={page} total={total} limit={20} onPageChange={p=>{if(!listRead.pending)setPage(p);}}/>
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : isError ? (
        <div className="text-center py-20 space-y-3">
          <Package className="h-12 w-12 text-destructive/40 mx-auto" />
          <p className="text-sm text-muted-foreground">包裹列表載入失敗：{safeOperationError({code:error})}</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>重新載入</Button>
        </div>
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
                <tr key={pkg.id} className={`border-b hover:bg-muted/50 ${selectedIds.has(pkg.id) ? "bg-primary/5" : ""}`}>
                  <td className="py-3 pr-2">
                    <Checkbox
                      checked={selectedIds.has(pkg.id)}
                      onCheckedChange={() => toggleSelect(pkg.id)}
                      aria-label={`選取 ${pkg.trackingNumber}`}
                    />
                  </td>
                  <td className="py-3 font-mono text-xs">{pkg.trackingNumber || "-"}<p className="mt-1 text-muted-foreground">#{pkg.id} · {pkg.warehouseId === null ? "legacy 未確認倉庫" : warehouseRows.find(row => row.id === pkg.warehouseId)?.name ?? `倉庫 ${pkg.warehouseId ?? "資料未確認"}`}</p></td>
                  <td className="py-3 max-w-[150px] truncate">{pkg.productName || "-"}</td>
                  <td className="py-3 text-muted-foreground text-xs">{pkg.userId===0?"未歸戶":<>會員編號：{pkg.memberNo||"未提供"} · 姓名：{pkg.userName||"未提供"}</>}</td>
                  <td className="py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[pkg.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                      {STATUS_MAP[pkg.status]?.label ?? pkg.status}
                    </span>
                  </td>
                  <td className="py-3">
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => setBoxPkg(pkg)}>
                            <Box className="h-3.5 w-3.5" />
                            {pkg.arrivedBoxesJson?.length > 0 ? (
                              <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">{pkg.arrivedBoxesJson.length}</Badge>
                            ) : "管理"}
                          </Button>
                        </TooltipTrigger>
                        {pkg.arrivedBoxesJson?.length > 0 && (
                          <TooltipContent side="right" className="max-w-[220px] p-2">
                            <span className="text-xs text-muted-foreground">點擊可管理與查看完整分箱資訊</span>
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
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="編輯" aria-label={`編輯包裹 ${pkg.trackingNumber}`} onClick={() => openEdit(pkg)}>
                        <Edit className="h-4 w-4" />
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

                </>
              ))}
            </tbody>
          </table>
          {/* Pagination */}

        </div>
      ) : (
        <div className="text-center py-20">
          <Package className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無包裹</p>
        </div>
      )}

      {/* ─── Create Package Dialog ─── */}
      <Dialog open={createOpen} onOpenChange={(open) => {
        setCreateOpen(open);
        if (!open) {
          setCreateForm({ userId: "", trackingNumber: "", productName: "", quantity: "1", note: "", productUrl: "", modelNumber: "", spec: "", status: "RECEIVED", billingCategory: "general", boxLength: "", boxWidth: "", boxHeight: "", boxWeight: "" });
          setCreateBoxes([emptyBox(createForm.billingCategory || "general")]);
          setCreateWarehouseImages([]);
          setMemberNoSearch(""); setMemberNoResult(null); setMemberNoError("");
        }
      }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="h-5 w-5" />
              包裹入庫
            </DialogTitle>
          </DialogHeader>

          {warehouseControls("package-create-warehouse")}
          {forecastedMatch && matchForecastedId === forecastedMatch.id && <PackageWarehouseInfo pkg={forecastedMatch} warehouses={warehouseRows} />}
          {warehouseBlock(forecastedMatch && matchForecastedId === forecastedMatch.id ? [forecastedMatch] : undefined) && <p role="alert" className="text-sm text-destructive">{warehouseBlock(forecastedMatch && matchForecastedId === forecastedMatch.id ? [forecastedMatch] : undefined)}</p>}
          {/* ─── 識別資訊 ─── */}
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 sm:col-span-1">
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
              <div className="col-span-2 sm:col-span-1">
                <Label>物流編號 <span className="text-destructive">*</span></Label>
                <div className="relative">
                  <Input
                    placeholder="輸入物流編號"
                    value={createForm.trackingNumber}
                    onChange={(e) => {
                      const v = e.target.value;
                      setCreateForm(f => ({ ...f, trackingNumber: v }));
                      // 清除之前的配對狀態
                      setForecastedMatch(null);
                      setMatchForecastedId(null);
                      // debounce 查詢預報包裹
                      if (trackingDebounce.current) clearTimeout(trackingDebounce.current);
                      trackingDebounce.current = setTimeout(() => lookupForecastedPackage(v), 500);
                    }}
                  />
                  {forecastedLoading && (
                    <Loader2 className="absolute right-2 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />
                  )}
                </div>
                {/* 預報配對提示卡 */}
                {forecastedMatch && matchForecastedId === null && (
                  <div className="mt-2 rounded-lg border-2 border-amber-400 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="text-amber-600 dark:text-amber-400 text-xs font-bold">⚠️ 找到客戶預報記錄！</span>
                    </div>
                    <div className="text-xs space-y-0.5 text-foreground">
                      <p><span className="text-muted-foreground">客戶：</span><span className="font-semibold">{forecastedMatch.userName ?? forecastedMatch.userEmail ?? `ID:${forecastedMatch.userId}`}</span>{forecastedMatch.memberNo && <span className="ml-1 text-muted-foreground">({forecastedMatch.memberNo})</span>}</p>
                      <p><span className="text-muted-foreground">商品：</span>{forecastedMatch.productName ?? "未命名"}{forecastedMatch.quantity && forecastedMatch.quantity > 1 ? ` ×${forecastedMatch.quantity}` : ""}</p>
                      {forecastedMatch.note && <p><span className="text-muted-foreground">備註：</span>{forecastedMatch.note}</p>}
                    </div>
                    <div className="flex gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 text-xs bg-amber-500 hover:bg-amber-600 text-white flex-1"
                        onClick={() => {
                          // 選擇配對：自動填入客戶資訊並鎖定
                          setMatchForecastedId(forecastedMatch.id);
                          setCreateForm(f => ({
                            ...f,
                            userId: String(forecastedMatch.userId),
                            productName: forecastedMatch.productName ?? f.productName,
                            quantity: String(forecastedMatch.quantity ?? f.quantity),
                          }));
                          setMemberNoResult({
                            id: forecastedMatch.userId,
                            name: forecastedMatch.userName ?? forecastedMatch.userEmail ?? `ID:${forecastedMatch.userId}`,
                            memberNo: forecastedMatch.memberNo ?? "",
                          });
                          setMemberNoSearch(forecastedMatch.memberNo ?? forecastedMatch.userName ?? "");
                          setMemberNoError("");
                        }}
                      >
                        ✓ 使用此預報，直接入庫至客戶
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs flex-1"
                        onClick={() => setMatchForecastedId(-1)}
                      >
                        忽略，建立無主包裹
                      </Button>
                    </div>
                  </div>
                )}
                {/* 已選擇配對提示 */}
                {forecastedMatch && matchForecastedId === forecastedMatch.id && (
                  <div className="mt-2 rounded-lg border border-green-400 bg-green-50 dark:bg-green-950/30 p-2 flex items-center justify-between">
                    <span className="text-xs text-green-700 dark:text-green-400 font-medium">
                      ✓ 將配對至【{forecastedMatch.userName ?? forecastedMatch.userEmail}】的預報包裹，入庫後直接歸屬客戶
                    </span>
                    <button type="button" className="text-xs text-muted-foreground hover:text-foreground ml-2" onClick={() => setMatchForecastedId(null)}>取消</button>
                  </div>
                )}
                {/* 已忽略預報提示 */}
                {forecastedMatch && matchForecastedId === -1 && (
                  <p className="text-xs text-muted-foreground mt-1">已忽略預報配對，將建立新的無主包裹</p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <Label>商品名稱 <span className="text-destructive">*</span></Label>
                <Input placeholder="輸入商品名稱" value={createForm.productName} onChange={(e) => setCreateForm(f => ({ ...f, productName: e.target.value }))} />
              </div>
              <div>
                <Label>數量</Label>
                <Input type="number" min="1" value={createForm.quantity} onChange={(e) => setCreateForm(f => ({ ...f, quantity: e.target.value }))} />
              </div>
            </div>
            <div>
              <Label>備註 <span className="text-xs text-muted-foreground font-normal">（選填）</span></Label>
              <Input placeholder="倉庫備註、特殊說明..." value={createForm.note} onChange={(e) => setCreateForm(f => ({ ...f, note: e.target.value }))} />
            </div>
          </div>

          {/* ─── 分箱規格（主要填寫區） ─── */}
          <div className="mt-4 rounded-lg border-2 border-primary/20 bg-primary/5 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Box className="h-4 w-4 text-primary" />
                <p className="text-sm font-semibold text-primary">分箱規格</p>
                <span className="text-xs text-muted-foreground">（共 {createBoxes.length} 箱）</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setCreateBoxes(b => [...b, emptyBox(createForm.billingCategory || "general")])}
              >
                <Plus className="h-3 w-3 mr-1" />
                新增第 {createBoxes.length + 1} 箱
              </Button>
            </div>
            {/* 全域計費類別選擇器：設定後所有新增分箱預設繼承此類別 */}
            <div className="flex items-center gap-2 bg-background rounded-md border border-border px-3 py-2">
              <span className="text-xs text-muted-foreground whitespace-nowrap">預設計費類別：</span>
              <Select
                value={createForm.billingCategory || "general"}
                onValueChange={(v) => {
                  setCreateForm(f => ({ ...f, billingCategory: v }));
                  // 同步更新所有尚未個別修改的分箱類別
                  setCreateBoxes(b => b.map(bx => ({ ...bx, type: v })));
                }}
              >
                <SelectTrigger className="h-7 text-xs flex-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(CATEGORY_MAP).map(([k, label]) => (
                    <SelectItem key={k} value={k} className="text-xs">{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-xs text-muted-foreground whitespace-nowrap">（套用至所有分箱）</span>
            </div>
            {createBoxes.map((box, idx) => (
              <div key={idx} className="bg-background rounded-md border border-border p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">第 {idx + 1} 箱</span>
                  {createBoxes.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 text-xs text-destructive px-2"
                      onClick={() => setCreateBoxes(b => b.filter((_, i) => i !== idx))}
                    >
                      <X className="h-3 w-3 mr-1" />移除
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <Label className="text-xs text-muted-foreground">長 (cm)</Label>
                    <Input
                      type="number" min="0" step="0.1" placeholder="cm"
                      value={box.length}
                      onChange={(e) => setCreateBoxes(b => b.map((bx, i) => i === idx ? { ...bx, length: e.target.value } : bx))}
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">寬 (cm)</Label>
                    <Input
                      type="number" min="0" step="0.1" placeholder="cm"
                      value={box.width}
                      onChange={(e) => setCreateBoxes(b => b.map((bx, i) => i === idx ? { ...bx, width: e.target.value } : bx))}
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">高 (cm)</Label>
                    <Input
                      type="number" min="0" step="0.1" placeholder="cm"
                      value={box.height}
                      onChange={(e) => setCreateBoxes(b => b.map((bx, i) => i === idx ? { ...bx, height: e.target.value } : bx))}
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">重量 (kg)</Label>
                    <Input
                      type="number" min="0" step="0.01" placeholder="kg"
                      value={box.weight}
                      onChange={(e) => setCreateBoxes(b => b.map((bx, i) => i === idx ? { ...bx, weight: e.target.value } : bx))}
                    />
                  </div>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">類別</Label>
                  <Select
                    value={box.type || "general"}
                    onValueChange={(v) => setCreateBoxes(b => b.map((bx, i) => i === idx ? { ...bx, type: v } : bx))}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(CATEGORY_MAP).map(([k, label]) => (
                        <SelectItem key={k} value={k} className="text-xs">{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="col-span-4">
                  <Label className="text-xs text-muted-foreground">此規格數量（筆）
                    <span className="ml-1 text-primary font-medium">→ 送出時自動建立 {parseInt(box.qty) > 1 ? parseInt(box.qty) : 1} 筆相同規格分箱</span>
                  </Label>
                  <div className="flex items-center gap-2 mt-1">
                    <button
                      type="button"
                      onClick={() => setCreateBoxes(b => b.map((bx, i) => i === idx ? { ...bx, qty: String(Math.max(1, (parseInt(bx.qty) || 1) - 1)) } : bx))}
                      className="w-7 h-7 rounded border flex items-center justify-center text-sm hover:bg-muted font-bold"
                    >-</button>
                    <Input
                      type="number" min="1" max="500"
                      value={box.qty}
                      onChange={(e) => setCreateBoxes(b => b.map((bx, i) => i === idx ? { ...bx, qty: e.target.value } : bx))}
                      className="h-7 text-sm text-center w-16"
                    />
                    <button
                      type="button"
                      onClick={() => setCreateBoxes(b => b.map((bx, i) => i === idx ? { ...bx, qty: String(Math.min(500, (parseInt(bx.qty) || 1) + 1)) } : bx))}
                      className="w-7 h-7 rounded border flex items-center justify-center text-sm hover:bg-muted font-bold"
                    >+</button>
                    <span className="text-xs text-muted-foreground">筆（最多 500）</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* ─── 入庫照片 ─── */}
          <div className="mt-3 space-y-2">
            <Label className="text-sm font-medium">入庫照片 <span className="text-xs text-muted-foreground font-normal">（選填）</span></Label>
            <ImageUpload value={createWarehouseImages} onChange={setCreateWarehouseImages} maxFiles={5} />
          </div>

          <DialogFooter className="mt-4">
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
                try { createMutation.mutate(warehousePayload({
                  userId: parseInt(createForm.userId),
                  trackingNumber: createForm.trackingNumber,
                  productName: createForm.productName,
                  quantity: parseInt(createForm.quantity) || 1,
                  note: createForm.note || undefined,
                  status: "RECEIVED",
                  warehouseImages: createWarehouseImages.length > 0 ? createWarehouseImages : undefined,
                  matchForecastedId: (matchForecastedId !== null && matchForecastedId > 0) ? matchForecastedId : undefined,
                  boxes: createBoxes
                    .filter(b => b.length || b.width || b.height || b.weight)
                    .flatMap(b => {
                      const count = Math.max(1, Math.min(500, parseInt(b.qty) || 1));
                      return Array.from({ length: count }, () => ({
                        length: b.length ? parseFloat(b.length) : undefined,
                        width: b.width ? parseFloat(b.width) : undefined,
                        height: b.height ? parseFloat(b.height) : undefined,
                        weight: b.weight ? parseFloat(b.weight) : undefined,
                        type: b.type || "general",
                      }));
                    }),
                }, forecastedMatch && matchForecastedId === forecastedMatch.id ? [forecastedMatch] : undefined)); }
                catch (failure) { toast.error(failure instanceof Error ? failure.message : "請確認實際作業倉庫"); }
              }}
              disabled={createMutation.isPending || !!warehouseBlock(forecastedMatch && matchForecastedId === forecastedMatch.id ? [forecastedMatch] : undefined)}
            >
              {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              <Package className="h-4 w-4 mr-1" />
              入庫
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
              <PackageWarehouseInfo pkg={viewItem} warehouses={warehouseRows} />
              <div className="grid grid-cols-2 gap-4 text-sm">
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
                {/* 計費類別：從分箱資料推導 */}
                {(() => {
                  const boxes = viewItem.arrivedBoxesJson;
                  if (!boxes?.length) return null;
                  const types = Array.from(new Set<string>(boxes.map((b: any) => b.type).filter(Boolean)));
                  if (types.length === 0) return null;
                  const allSame = types.length === 1;
                  const label = allSame
                    ? (CATEGORY_MAP[types[0] as string] ?? types[0])
                    : `混合類別（${types.map((t: any) => CATEGORY_MAP[t] ?? t).join("、")}）`;
                  return (
                    <div className="col-span-2">
                      <p className="text-muted-foreground text-xs">計費類別</p>
                      <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${
                        allSame ? "bg-primary/10 text-primary" : "bg-amber-500/10 text-amber-600"
                      }`}>
                        {label}
                      </span>
                    </div>
                  );
                })()}
              </div>
              {viewItem.productUrl && (
                <div className="text-sm">
                  <p className="text-muted-foreground text-xs mb-1">商品連結</p>
                  <a href={ensureHttps(viewItem.productUrl)} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline break-all">{viewItem.productUrl}</a>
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
                      <div key={i} className="flex items-center gap-3 text-sm bg-muted/50 rounded px-3 py-1.5 flex-wrap">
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
                        {box.cbm && (
                          <span className="flex items-center gap-1 text-xs text-muted-foreground">
                            {box.cbm.toFixed(4)} m³
                          </span>
                        )}
                        {box.type && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium">
                            {CATEGORY_MAP[box.type] ?? box.type}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <PackagePhotoGroups item={viewItem}/>
              <WarehouseExceptionPanel packageId={viewItem.id} observedWarehouseId={selectedWarehouseId}/>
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
      <Dialog open={!!editItem} onOpenChange={(o) => { if (!o) { editReadTicket.current++; editSubject.current = null; setEditItem(null); } }}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>編輯包裹 - {editItem?.trackingNumber}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            {editItem && <PackageWarehouseInfo pkg={editItem} warehouses={warehouseRows} />}
            {!isActiveClaim(editItem) && <>
            {hasSource(editItem) && <p role="status" className="text-sm text-muted-foreground">採購來源包裹的商品、物流與貨態由採購／倉庫流程處理；此處僅補充照片、連結及倉庫備註。</p>}
            {editItem && editForm.status !== editItem.status && isReceiveStatus(editForm.status) && <>{warehouseControls("package-edit-receive-warehouse")}{warehouseBlock([editItem]) && <p role="alert" className="text-sm text-destructive">{warehouseBlock([editItem])}</p>}</>}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>物流編號</Label>
                <Input disabled={hasSource(editItem)} value={editForm.trackingNumber} onChange={(e) => setEditForm(f => ({ ...f, trackingNumber: e.target.value }))} />
              </div>
              <div>
                <Label>狀態</Label>
                <Select disabled={hasSource(editItem)} value={normalizePackageStatus(editForm.status)} onValueChange={(v) => setEditForm(f => ({ ...f, status: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(STATUS_MAP).filter(([key]) => !["ARRIVED", "UNCLAIMED", "PENDING_INFO", "PENDING_REVIEW"].includes(key)).map(([key, { label }]) => (
                      <SelectItem key={key} value={key}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>商品名稱</Label>
              <Input disabled={hasSource(editItem)} value={editForm.productName} onChange={(e) => setEditForm(f => ({ ...f, productName: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>數量</Label>
                <Input disabled={hasSource(editItem)} type="number" value={editForm.quantity} onChange={(e) => setEditForm(f => ({ ...f, quantity: e.target.value }))} />
              </div>
              <div>
                <Label>型號/規格</Label>
                <Input disabled={hasSource(editItem)} value={editForm.modelNumber} onChange={(e) => setEditForm(f => ({ ...f, modelNumber: e.target.value }))} />
              </div>
            </div>
            <div>
              <Label>商品連結</Label>
              <Input value={editForm.productUrl} onChange={(e) => setEditForm(f => ({ ...f, productUrl: e.target.value }))} />
            </div>
            <div>
              <Label>規格說明</Label>
              <Textarea disabled={hasSource(editItem)} value={editForm.spec} onChange={(e) => setEditForm(f => ({ ...f, spec: e.target.value }))} />
            </div>
            <div>
              <Label>備註</Label>
              <Textarea disabled={hasSource(editItem)} value={editForm.note} onChange={(e) => setEditForm(f => ({ ...f, note: e.target.value }))} />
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
            </>}
            {editItem && isActiveClaim(editItem) && <>
              <p role="status" className="text-sm">活動認領案件不可使用通用貨態更新。請先保存商品／照片證據，再以最新案件版本逐筆審核；待補件與待審核不可直接打包。</p>
              <ActiveClaimEditPanel key={`edit:${editItem.id}:${editItem.claimInfoRevision}:${claimPanelGeneration}`} packageId={editItem.id} onCompleted={()=>refreshClaimPanels(editItem.id)}/>
            </>}
            {editItem && <div className="space-y-3"><h3 className="font-medium">{editItem.status === "PENDING_REVIEW" ? "計費審核與貨態" : "指派包裹給會員"}</h3>
              {editItem.status === "PENDING_INFO" ? <p role="status" className="text-sm">已歸戶，等待會員補件；此階段只能安全修改證據，尚不可核准貨態或再次指派會員。</p> : <ClaimActionPanel key={`action:${editItem.id}:${editItem.status}:${editItem.claimInfoRevision}:${claimPanelGeneration}`} packageId={editItem.id} mode={editItem.status === "PENDING_REVIEW" ? "review" : "assign"} onCompleted={()=>refreshClaimPanels(editItem.id)}/>}
            </div>}
            {editItem && <WarehouseExceptionPanel packageId={editItem.id} observedWarehouseId={selectedWarehouseId}/>}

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
                {!isActiveClaim(editItem) && <Button onClick={() => {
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
                  try { if (["UNCLAIMED","PENDING_INFO","PENDING_REVIEW"].includes(editItem.status)) { toast.error("活動認領案件請使用專用指派／審核入口，避免過時內容覆寫。"); return; } updateMutation.mutate(isReceiveStatus(data.status) ? warehousePayload({ id: editItem.id, ...data }, [editItem]) : { id: editItem.id, ...data }); }
                  catch (failure) { toast.error(failure instanceof Error ? failure.message : "請確認實際作業倉庫"); }
                }} disabled={updateMutation.isPending || (editForm.status !== editItem?.status && isReceiveStatus(editForm.status) && !!warehouseBlock(editItem ? [editItem] : []))}>
                  {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}更新
                </Button>}
              </div>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Batch Update Status Dialog ─── */}
      <Dialog open={batchStatusOpen} onOpenChange={setBatchStatusOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>批量更新狀態</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">將選取的 {selectedIds.size} 個包裹核對後更新狀態：</p>
            <p role="status" className="text-sm">活動認領案件不會批量變更貨態，會保留選取供逐筆計費審核；其餘合法包裹照常處理。</p>
            {!!batchClaimSkipped.length && <p role="status" className="text-sm">需逐筆處理的活動案件：{batchClaimSkipped.join("、")}。請開啟各案件完成計費審核。</p>}
            <Select value={batchStatus} onValueChange={setBatchStatus}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(STATUS_MAP).filter(([key]) => !["ARRIVED", "UNCLAIMED", "PENDING_INFO", "PENDING_REVIEW"].includes(key)).map(([key, { label }]) => (
                  <SelectItem key={key} value={key}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isReceiveStatus(batchStatus) && <>{warehouseControls("package-batch-receive-warehouse")}<p className="text-sm leading-6 text-muted-foreground">批次入庫會重新讀取每個 packageId 的所屬倉庫；跨倉、legacy 混合或多倉 legacy 必須先分開處理。<a href="/admin/warehouses" className="text-primary underline">管理員確認並指派 legacy 倉庫</a></p></>}
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
            <Button onClick={async () => {
              setBatchWarehouseChecking(true);
              try {
                // Selection may span pages: always preflight every id, for every target status.
                const rows: any[] = [];
                for (const id of Array.from(selectedIds)) {
                  const row = await utils.admin.packages.getById.fetch({ id }, { staleTime: 0, retry: false });
                  if (!waCurrent()) return;
                  if (row?.id !== id) throw new Error("案件資料不符，請重新讀取");
                  rows.push(row);
                }
                const active = rows.filter(isActiveClaim).map(row => row.id);
                const legal = rows.filter(row => !isActiveClaim(row));
                setBatchClaimSkipped(active);
                if (active.length) toast.info(`${active.length} 個活動認領案件保留逐筆計費審核，不批量改貨態`);
                if (!legal.length) return;
                const payload = { ids: legal.map(row => row.id), status: batchStatus };
                batchUpdateMutation.mutate(isReceiveStatus(batchStatus) ? warehousePayload(payload, legal) : payload);
              } catch (failure) { if (waCurrent()) toast.error(failure instanceof Error ? failure.message : "包裹資料讀取失敗，請重試"); }
              finally { if (waCurrent()) setBatchWarehouseChecking(false); }
            }} disabled={batchUpdateMutation.isPending || batchWarehouseChecking || (isReceiveStatus(batchStatus) && !warehouseReady)}>
              {batchUpdateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              {batchWarehouseChecking ? "核對包裹倉庫中…" : "確認更新"}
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
      <Dialog open={!!boxPkg} onOpenChange={(o) => { if (!o) setBoxPkg(null); }}>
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
              billingCategory={boxPkg.billingCategory || "general"}
              status={boxPkg.status}
              claimReviewStatus={boxPkg.claimReviewStatus}
              onUpdate={() => { void listRead.reload(); void utils.admin.packages.list.invalidate(); }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Box Management Component (self-managed state) ───
function BoxManagement({
  packageId,
  billingCategory,
  status,
  claimReviewStatus,
  onUpdate,
}: {
  packageId: number;
  billingCategory?: string;
  status?: string;
  claimReviewStatus?: string | null;
  onUpdate: () => void;
}) {
  const waCurrent = useWACurrent();
  const utils = trpc.useUtils();
  const { data: boxes, isLoading } = trpc.packageBoxes.list.useQuery({ packageId });
  const { data: summary } = trpc.packageBoxes.summary.useQuery({ packageId });

  const observedStatus = summary?.packageStatus ?? status;
  const observedReview = summary?.claimReviewStatus ?? claimReviewStatus;
  const pendingReview = !observedStatus || ["PENDING_INFO", "PENDING_REVIEW"].includes(observedStatus) || ["pending_info", "pending_review", "rejected"].includes(observedReview ?? "");
  const nextBoxNumber = Math.max(0, ...(boxes ?? []).map(box => box.boxNumber)) + 1;
  // Dynamic category map from DB (synced with AdminRates)
  const { data: calcConfig } = trpc.calculator.config.useQuery();
  const CATEGORY_MAP = useMemo<Record<string, string>>(() => {
    const cats = (calcConfig?.rates)?.categories as Record<string, { name: string }> | undefined;
    if (cats && Object.keys(cats).length > 0) {
      return Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, v.name]));
    }
    return { general: "一般傢俱", special_a: "特殊傢俱A", special_b: "特殊傢俱B", special_c: "特殊傢俱C (電器類)" };
  }, [calcConfig]);

  // ─── Local state ───
  type BoxFormState = { length: string; width: string; height: string; weight: string; type: string; remark: string };
  // 預設 type 繼承包裹的 billingCategory，確保新增分箱計費類別一致
  const emptyBoxForm: BoxFormState = { length: "", width: "", height: "", weight: "", type: pendingReview ? "pending_review" : (summary?.billingCategory || billingCategory || "general"), remark: "" };
  const [showAddBox, setShowAddBox] = useState(false);
  const [newBox, setNewBox] = useState<BoxFormState>(emptyBoxForm);
  const [newBoxImages, setNewBoxImages] = useState<string[]>([]);
  const [editingBoxId, setEditingBoxId] = useState<number | null>(null);
  const [editBox, setEditBox] = useState<BoxFormState>(emptyBoxForm);

  const invalidateAll = () => {
    utils.packageBoxes.list.invalidate();
    void utils.packageBoxes.summary.invalidate();
    void utils.admin.packages.getById.invalidate({ id: packageId });
    void utils.admin.packages.claimQueue.invalidate();
    onUpdate();
  };

  const createMutation = trpc.packageBoxes.create.useMutation({
    onSuccess: () => { if (!waCurrent()) return;
      toast.success("分箱已新增");
      setShowAddBox(false);
      setNewBox(emptyBoxForm);
      setNewBoxImages([]);
      invalidateAll();
    },
    onError: (e) => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });

  const updateMutation = trpc.packageBoxes.update.useMutation({
    onSuccess: () => { if (!waCurrent()) return;
      toast.success("分箱已更新");
      setEditingBoxId(null);
      invalidateAll();
    },
    onError: (e) => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });

  const deleteMutation = trpc.packageBoxes.delete.useMutation({
    onSuccess: () => { if (!waCurrent()) return;
      toast.success("分箱已刪除");
      invalidateAll();
    },
    onError: (e) => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });

  const handleAddBox = () => {
    createMutation.mutate({
      packageId,
      length: newBox.length ? parseFloat(newBox.length) : undefined,
      width: newBox.width ? parseFloat(newBox.width) : undefined,
      height: newBox.height ? parseFloat(newBox.height) : undefined,
      weight: newBox.weight ? parseFloat(newBox.weight) : undefined,
      type: pendingReview ? "pending_review" : (newBox.type || "general"),
      remark: newBox.remark || undefined,
      warehouseImages: newBoxImages.length > 0 ? newBoxImages : undefined,
    });
  };

  const handleStartEdit = (box: any) => {
    setEditingBoxId(box.id);
    setShowAddBox(false);
    setEditBox({
      length: box.length != null ? String(box.length) : "",
      width: box.width != null ? String(box.width) : "",
      height: box.height != null ? String(box.height) : "",
      weight: box.weight != null ? String(box.weight) : "",
      type: pendingReview ? "pending_review" : (box.type || "general"),
      remark: box.remark || "",
    });
  };

  const handleSaveEdit = (boxId: number) => {
    updateMutation.mutate({
      id: boxId,
      packageId,
      length: editBox.length ? parseFloat(editBox.length) : null,
      width: editBox.width ? parseFloat(editBox.width) : null,
      height: editBox.height ? parseFloat(editBox.height) : null,
      weight: editBox.weight ? parseFloat(editBox.weight) : null,
      type: pendingReview ? "pending_review" : (editBox.type || "general"),
      remark: editBox.remark || undefined,
    });
  };

  if (isLoading) return <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="min-w-0 space-y-4 break-words [&_input]:min-w-0 [&_button]:max-w-full">
      {pendingReview && <p role="status" className="rounded-lg border bg-amber-50 p-3 text-sm text-amber-900">待審核計費：可以新增或修改分箱尺寸、重量與備註；計費類別由管理員審核後確認。</p>}
      {summary && (summary.totalBoxes > 0) && (
        <Card className="bg-muted/50">
          <CardContent className="p-4">
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-4 text-center">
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
            <Card key={box.id} className={`border transition-colors ${editingBoxId === box.id ? "border-primary/50 bg-primary/5" : ""}`}>
              <CardContent className="p-3">
                {editingBoxId === box.id ? (
                  // ─── Inline Edit Form ───
                  <div className="space-y-3">
                    <div className="flex items-center justify-between mb-1">
                      <p className="font-medium text-sm">編輯分箱 #{box.boxNumber}</p>
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setEditingBoxId(null)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
                      <div>
                        <Label className="text-xs">長 (cm)</Label>
                        <Input type="number" placeholder="長" value={editBox.length} onChange={(e) => setEditBox((p) => ({ ...p, length: e.target.value }))} />
                      </div>
                      <div>
                        <Label className="text-xs">寬 (cm)</Label>
                        <Input type="number" placeholder="寬" value={editBox.width} onChange={(e) => setEditBox((p) => ({ ...p, width: e.target.value }))} />
                      </div>
                      <div>
                        <Label className="text-xs">高 (cm)</Label>
                        <Input type="number" placeholder="高" value={editBox.height} onChange={(e) => setEditBox((p) => ({ ...p, height: e.target.value }))} />
                      </div>
                    </div>
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
                      <div>
                        <Label className="text-xs">重量 (kg)</Label>
                        <Input type="number" placeholder="重量" value={editBox.weight} onChange={(e) => setEditBox((p) => ({ ...p, weight: e.target.value }))} />
                      </div>
                      <div>
                        <Label className="text-xs">計價類別</Label>
                        <Select disabled={pendingReview} value={pendingReview ? "pending_review" : (editBox.type || "general")} onValueChange={(v) => setEditBox((p) => ({ ...p, type: v }))}>
                          <SelectTrigger className="min-w-0 w-full min-h-9 h-auto [&_[data-slot=select-value]]:line-clamp-none [&_[data-slot=select-value]]:whitespace-normal [&_[data-slot=select-value]]:break-words"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {pendingReview && <SelectItem value="pending_review">待審核／未核價</SelectItem>}
                            {Object.entries(CATEGORY_MAP).map(([key, label]) => (
                              <SelectItem key={key} value={key}>{label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-xs">備註</Label>
                        <Input placeholder="選填" value={editBox.remark} onChange={(e) => setEditBox((p) => ({ ...p, remark: e.target.value }))} />
                      </div>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <Button variant="outline" size="sm" onClick={() => setEditingBoxId(null)}>取消</Button>
                      <Button size="sm" onClick={() => handleSaveEdit(box.id)} disabled={updateMutation.isPending}>
                        {updateMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
                        儲存
                      </Button>
                    </div>
                  </div>
                ) : (
                  // ─── Display Mode ───
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-3">
                        <Badge variant="outline" className="font-mono">#{box.boxNumber}</Badge>
                        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
                          <Badge variant="secondary" className="text-[10px]">
                            {pendingReview || box.type === "pending_review" ? "待審核／未核價" : (CATEGORY_MAP[box.type as string] || box.type || "一般")}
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
                          aria-label={`編輯分箱 #${box.boxNumber}`}
                          onClick={() => handleStartEdit(box)}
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
            <p className="font-medium text-sm">新增分箱 #{nextBoxNumber}</p>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
              <div>
                <Label className="text-xs">長 (cm)</Label>
                <Input type="number" placeholder="長" value={newBox.length} onChange={(e) => setNewBox((p) => ({ ...p, length: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs">寬 (cm)</Label>
                <Input type="number" placeholder="寬" value={newBox.width} onChange={(e) => setNewBox((p) => ({ ...p, width: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs">高 (cm)</Label>
                <Input type="number" placeholder="高" value={newBox.height} onChange={(e) => setNewBox((p) => ({ ...p, height: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
              <div>
                <Label className="text-xs">重量 (kg)</Label>
                <Input type="number" placeholder="重量" value={newBox.weight} onChange={(e) => setNewBox((p) => ({ ...p, weight: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs">計價類別</Label>
                <Select disabled={pendingReview} value={pendingReview ? "pending_review" : (newBox.type || "general")} onValueChange={(v) => setNewBox((p) => ({ ...p, type: v }))}>
                  <SelectTrigger className="min-w-0 w-full min-h-9 h-auto [&_[data-slot=select-value]]:line-clamp-none [&_[data-slot=select-value]]:whitespace-normal [&_[data-slot=select-value]]:break-words"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {pendingReview && <SelectItem value="pending_review">待審核／未核價</SelectItem>}
                    {Object.entries(CATEGORY_MAP).map(([key, label]) => (
                      <SelectItem key={key} value={key}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">備註</Label>
                <Input placeholder="選填" value={newBox.remark} onChange={(e) => setNewBox((p) => ({ ...p, remark: e.target.value }))} />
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
              <Button variant="outline" size="sm" onClick={() => { setShowAddBox(false); setNewBoxImages([]); setNewBox(emptyBoxForm); }}>取消</Button>
              <Button size="sm" onClick={handleAddBox} disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
                新增
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Button variant="outline" className="w-full border-dashed" onClick={() => { setShowAddBox(true); setEditingBoxId(null); }}>
          <Plus className="h-4 w-4 mr-1" />新增分箱
        </Button>
      )}
    </div>
  );
}
