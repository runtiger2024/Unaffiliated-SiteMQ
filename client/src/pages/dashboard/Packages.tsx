import { WarehouseMark } from "@/components/WarehouseMark";
import { UiText } from "@/components/UiText";
import { useAutomaticReconciliation, readOriginalReceipt ,} from "@/hooks/useAutomaticReconciliation";
import { BILLING_MODE_CONFLICT_MESSAGE, isBillingModeConflict, assertBillingSelection ,} from "@shared/billingModeConflict";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogAction ,} from "@/components/ui/alert-dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  packagePhotoCandidates,
  httpProductUrl,
} from "@/lib/packagePhotoDisplay";
import {
  PACKAGE_QUICK_FILTERS,
  applyPackageQuickFilter,
  isPackageReadyToShip,
  visiblePackageSelection,
  toggleVisiblePackageSelection,
  invalidShipmentSelection,
  snapshotPackageShipmentSelection,
  type PackageShipmentSelectionSnapshot,
  type PackageQuickFilter,
} from "@/lib/packageQuickFilter";
import { PackagePhoto, PackagePhotoGroups } from "@/components/PackagePhoto";
import { useSearch } from "wouter";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { WarehousePicker } from "@/components/WarehousePicker";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogClose,
  DialogDescription,
} from "@/components/ui/dialog";
import { CreateShipmentWizard } from "./Shipments";
import { ShieldAlert } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Package,
  Plus,
  Loader2,
  Trash2,
  Edit,
  AlertTriangle,
  Weight,
  Ruler,
  Eye,
  ExternalLink,
  Boxes,
  Search,
  CheckCircle2,
  PackageSearch,
  Image as ImageIcon,
  Truck,
} from "lucide-react";
import { useState, useMemo, useEffect, useRef } from "react";
import { toast } from "sonner";
import { PrealertSteps } from "@/components/PrealertSteps";
import { MeasurementGuide } from "@/components/MeasurementGuide";
import { ImageUpload } from "@/components/ImageUpload";

import { StatusBadge, PaginationBar } from "@/components/StatusBadge";
import {
  CLIENT_PACKAGE_STATUS_MAP,
  clientPackageStatus,
  clientPackageBoxes,
  clientPackageBoxLabel,
  declaredProductQuantityLabel,
  hasCompletePackageReceipt,
} from "@/lib/packageClientDisplay";
import { useBillingCategoryLabel } from "@/hooks/useBillingCategoryLabel";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useAuth } from "@/_core/hooks/useAuth";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import {
  failureKind,
  recoveryMessage,
  createOperationController,
  saveOperationIndex,
  loadOperationIndex,
  type OperationLookup,
} from "@/lib/operationFeedback";
import { RecoverableSection } from "@/components/RecoverableSection";
import {
  OperationFeedback,
  ReadFreshness,
} from "@/components/OperationFeedback";
import { TrackingNumberCopy } from "@/components/TrackingNumberCopy";
import { SupplementDialog } from "@/components/v402WP/SupplementDialog";
import { ClaimProgress } from "@/components/v402WP/ClaimProgress";
import {
  loadWPQueue,
  removeWPQueueEntry,
  type QueueEntry,
} from "@/lib/v402WP/queue";
import {
  packageSearchError,
  newPackageOperationKey,
} from "@/lib/v402WP/controller";

// Keep inconsistent legacy review data out of the completed-information display.
// This is not shipping authority; selection still uses the existing shared policy.
function ClientClaimProgress({ pkg }: { pkg: Parameters<typeof ClaimProgress>[0]["pkg"] }) {
  if (["RECEIVED", "ARRIVED"].includes(pkg.status) && !hasCompletePackageReceipt(pkg)) {
    return (
      <section aria-label="補件進度" className="rounded-lg border p-3 text-sm space-y-1">
        <p className="font-semibold">{clientPackageStatus(pkg).label}</p>
        <p><UiText id="copy.f022774780eecbdd0efa" fallback={"資訊尚未完成；請確認補件與審核進度，不可付款或打包集運。"} /></p>
        {pkg.claimReviewStatus === "rejected" && <p>需補充原因：{pkg.claimPublicRejectReason?.trim() || "請補充資料；詳細原因請聯絡客服。"}</p>}
      </section>
    );
  }
  return <ClaimProgress pkg={pkg} />;
}

export default function Packages() {
  const { user, loading, sessionScope } = useAuth();
  return (
    <UserDashboardLayout>
      {user && user.id === sessionScope.accountId ? (
        <PackagesContent
          key={`${sessionScope.accountId}:${sessionScope.epoch}`}
        />
      ) : (
        <p role="status">
          {loading ? "正在確認登入狀態…" : "請登入後查看本人包裹。"}
        </p>
      )}
    </UserDashboardLayout>
  );
}

export function PackagesContent() {
  const { user, sessionScope } = useAuth();
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const current = () =>
    alive.current &&
    !!user &&
    user.id === sessionScope.accountId &&
    isCurrentWebSession(sessionScope);
  const [searchDraft, setSearchDraft] = useState({
    search: "",
    dateFrom: "",
    dateTo: "",
  });
  const [searchError, setSearchError] = useState("");
  const [createTracking, setCreateTracking] = useState("");
  const [createOperation, setCreateOperation] = useState<ReturnType<
    typeof createOperationController
  > | null>(null);
  const [restoredLookup] = useState<OperationLookup | null>(() =>
    user ? loadOperationIndex(user.id) : null
  );
  const [restoredState, setRestoredState] = useState<
    "unknown" | "checking" | "succeeded"
  >("unknown");
  const [restoredQueue, setRestoredQueue] = useState<QueueEntry[]>(() =>
    user ? loadWPQueue(user.id) : []
  );
  const [, refreshOperation] = useState(0);
  const createBusy = useRef(false);
  const [supplementId, setSupplementId] = useState<number | null>(null);
  const { t } = useLanguage();
  const billingCategoryLabel = useBillingCategoryLabel();
  const [listInput, setListInput] = useState<{
    page: number;
    limit: number;
    status?: string;
    quickFilter?: PackageQuickFilter;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
  }>({ page: 1, limit: 20 });
  const { page, status: statusFilter, quickFilter } = listInput;
  const setPage = (page: number) => {
    if (current() && !listQuery.isFetching)
      setListInput(prev => ({ ...prev, page }));
  };
  const switchQuickFilter = (value: PackageQuickFilter | undefined) => {
    if (current()) setListInput(prev => applyPackageQuickFilter(prev, value));
  };
  const switchStatus = (status: string | undefined) => {
    if (["PENDING", "RECEIVED", "ARRIVED"].includes(status ?? "")) {
      switchQuickFilter(status === "PENDING" ? "pending_receipt" : "received");
      return;
    }
    if (current())
      setListInput(prev => ({
        ...prev,
        status,
        quickFilter: undefined,
        page: 1,
      }));
  };
  const [mixedDialog, setMixedDialog] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [disclaimerAgreed, setDisclaimerAgreed] = useState(false);
  const [showShipmentWizard, setShowShipmentWizard] = useState(false);
  const [pendingShipmentPkgIds, setPendingShipmentPkgIds] = useState<number[]>(
    []
  );
  const [pendingShipmentSnapshots, setPendingShipmentSnapshots] = useState<
    PackageShipmentSelectionSnapshot[]
  >([]);
  // Fetch disclaimer clauses from backend
  const { data: disclaimerData, isLoading: disclaimerLoading } =
    trpc.public.getDisclaimer.useQuery();
  const disclaimerClauses = disclaimerData?.clauses ?? [
    {
      num: 1,
      text: "請您誠實提供託運物品之真實品名、價值、數量等相關資訊，若因不實申報、隱瞞貨物性質導致貨物延誤、海關查驗、罰鍰或產生其他延伸費用，相關損失與費用均由您自行承擔。",
    },
    {
      num: 2,
      text: "傢俱、玻璃、陶瓷、大理石、岩板等易損物品，敬請託運人自行要求廠商加強包裝防護，運送過程中若發生破損，我方不予理賠。",
    },
    {
      num: 3,
      text: "海運服務僅配送至台灣指定地點，標準服務不含上樓、進門；如需上樓服務可另行加價，重物搬運請您主動協助配合。",
    },
    {
      num: 4,
      text: "超重貨物請您自行聯繫台灣當地堆高機業者協助作業，相關費用由您支付；如需堆高機聯繫資訊，可向配送司機詢問。",
    },
    {
      num: 5,
      text: "易碎品原則上不予承運，若您堅持託運並自行完善包裝，且自願承擔運送途中一切破碎、毀損風險，可視為例外情形。",
    },
    {
      num: 6,
      text: "本運送服務採保丟不保損約定，即僅對貨物遺失承擔約定責任，運送過程中因顛簸、碰撞等造成之破損、刮傷、變形等不在理賠範圍內。",
    },
  ];
  const [showCreate, setShowCreate] = useState(false);
  const search = useSearch();
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("prealert") !== "1") return;
    setShowCreate(true);
    url.searchParams.delete("prealert");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`
    );
  }, [search]);
  const [viewId, setViewId] = useState<number | null>(null);
  const [productImages, setProductImages] = useState<string[]>([]);
  const [showClaim, setShowClaim] = useState(false);
  const [selectedSnapshots, setSelectedSnapshots] = useState<
    Map<number, PackageShipmentSelectionSnapshot>
  >(new Map());
  const selectedIds = useMemo(
    () => new Set(selectedSnapshots.keys()),
    [selectedSnapshots]
  );
  const utils = trpc.useUtils();
  // Each filter/page has its own query key. Never show a previous key's placeholder rows/total.
  const listQuery = trpc.packages.list.useQuery(listInput, {
    enabled: !!user && user.id === sessionScope.accountId,
    retry: false,
    placeholderData: () => undefined,
    trpc: { abortOnUnmount: true },
  });
  const { data, isLoading, isError, refetch } = listQuery;
  const listDenied =
    isError &&
    ["unauthenticated", "forbidden", "not_found"].includes(
      failureKind(listQuery.error)
    );
  const detailQuery = trpc.packages.getById.useQuery(
    { id: viewId ?? 0 },
    {
      enabled: viewId !== null && !!user && user.id === sessionScope.accountId,
      retry: false,
      placeholderData: () => undefined,
      trpc: { abortOnUnmount: true },
    }
  );
  const viewPkg =
    detailQuery.data?.userId === sessionScope.accountId
      ? detailQuery.data
      : null;
  useEffect(() => {
    if (
      !isError &&
      data &&
      Number.isSafeInteger(data.total) &&
      data.total > 0 &&
      page > Math.ceil(data.total / 20)
    ) {
      setListInput(prev => ({
        ...prev,
        page: Math.max(1, Math.ceil(data.total / 20)),
      }));
      toast.info("資料已更新，已返回可查看頁面。");
    }
  }, [data, isError, page]);
  const commitSearch = (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!current()) return;
    const error = packageSearchError(searchDraft);
    setSearchError(error ?? "");
    if (!error)
      setListInput(prev => ({
        ...prev,
        search: searchDraft.search.trim() || undefined,
        dateFrom: searchDraft.dateFrom || undefined,
        dateTo: searchDraft.dateTo || undefined,
        page: 1,
      }));
  };
  useEffect(() => {
    const url = new URL(window.location.href);
    const filter = url.searchParams.get("quickFilter");
    if (PACKAGE_QUICK_FILTERS.some(option => option.value === filter)) {
      switchQuickFilter(filter as PackageQuickFilter);
      url.searchParams.delete("quickFilter");
      window.history.replaceState(
        window.history.state,
        "",
        `${url.pathname}${url.search}${url.hash}`
      );
    }
  }, [search]);
  const [validatingSelection, setValidatingSelection] = useState(false);
  const validationSequence = useRef(0);
  const validationBusy = useRef(false);
  const warehouseQuery = trpc.warehouses.list.useQuery(undefined, {
    enabled: showCreate,
    retry: false,
  });
  const memberQuery = trpc.auth.me.useQuery(undefined, { enabled: showCreate });
  const [warehouseId, setWarehouseId] = useState<number | null>(null);
  useEffect(() => {
    if (!showCreate || warehouseId !== null || !warehouseQuery.data) return;
    const selected = warehouseQuery.data.find(row => row.isDefault);
    if (selected) setWarehouseId(selected.id);
  }, [showCreate, warehouseId, warehouseQuery.data]);

  const createMutation = trpc.packages.create.useMutation({ retry: false });
  const deleteMutation = trpc.packages.delete.useMutation({
    retry: false,
    onSuccess: () => {
      if (current()) {
        toast.success("包裹已刪除");
        void utils.packages.list.invalidate();
      }
    },
    onError: error => {
      if (current()) toast.error(recoveryMessage(failureKind(error)));
    },
  });
  const confirmCreate = async () => {
    if (!current() || !createOperation || createBusy.current) return;
    createBusy.current = true;
    const checking = createOperation.confirm(input =>
      utils.operationResults.get.fetch(input, { staleTime: 0, retry: false })
    );
    refreshOperation(n => n + 1);
    await checking;
    if (current() && createOperation.state === "succeeded") {
      toast.success("包裹已登記");
      void utils.packages.list.invalidate();
    }
    createBusy.current = false;
    if (current()) refreshOperation(n => n + 1);
  };
  const confirmRestored = async () => {
    if (
      !current() ||
      !restoredLookup ||
      createBusy.current ||
      restoredState === "succeeded"
    )
      return;
    createBusy.current = true;
    setRestoredState("checking");
    try {
      const result = await readOriginalReceipt(() => utils.operationResults.get.fetch(restoredLookup, {
        staleTime: 0, retry: false,
      }));
      if (current())
        setRestoredState(
          result.state === "confirmed" &&
            result.resourceIds?.length &&
            result.resourceIds.every(
              id => Number.isSafeInteger(id) && id > 0
            ) &&
            (restoredLookup.kind !== "package_claim_info" ||
              (result.resourceIds.length === 1 &&
                result.resourceIds[0] === restoredLookup.packageId))
            ? "succeeded"
            : "unknown"
        );
    } catch {
      if (current()) setRestoredState("unknown");
    } finally {
      createBusy.current = false;
    }
  };

  const confirmQueue = async (entry: QueueEntry) => {
    if (!current() || createBusy.current) return;
    createBusy.current = true;
    try {
      const result = await readOriginalReceipt(() => utils.operationResults.get.fetch(entry.lookup, {
        staleTime: 0, retry: false,
      }));
      if (
        current() &&
        result.state === "confirmed" &&
        result.resourceIds?.length &&
        result.resourceIds.every(id => Number.isSafeInteger(id) && id > 0)
      ) {
        if (restoredLookup?.key === entry.lookup.key) setRestoredState("succeeded");
        if (user) removeWPQueueEntry(user.id, entry.lookup.key);
        setRestoredQueue(prev =>
          prev.filter(row => row.lookup.key !== entry.lookup.key)
        );
        toast.success("預報結果已確認，請查看本人包裹。");
        void refetch();
      } else if (current())
        toast.info("送出結果仍未確認，請保留紀錄並聯絡客服。");
    } catch {
      if (current()) toast.error("暫時無法確認送出結果，請稍後再查。");
    } finally {
      createBusy.current = false;
    }
  };

  useAutomaticReconciliation(restoredQueue.length > 0 || !!restoredLookup, "restored-package-operations", async () => {
    const entries = [...restoredQueue];
    for (const entry of entries) { if (!current()) return; await confirmQueue(entry); }
    if (current() && restoredLookup && !entries.some(entry => entry.lookup.key === restoredLookup.key)) await confirmRestored();
  });
  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!current() || createBusy.current || createOperation) return;
    if (
      warehouseQuery.isError ||
      !warehouseId ||
      !warehouseQuery.data?.some(row => row.id === warehouseId)
    ) {
      toast.error("請選擇可使用的收貨倉庫，或聯絡客服確認");
      return;
    }
    if (productImages.length < 1) {
      toast.error("請至少上傳 1 張商品照片，供報關與客服確認計價類別");
      return;
    }
    const fd = new FormData(e.currentTarget);
    const quantity = Number(fd.get("quantity"));
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      toast.error("數量須為至少 1 的整數。");
      return;
    }
    const operationKey = newPackageOperationKey();
    const operation = createOperationController(
      { kind: "package_create", key: operationKey },
      sessionScope
    );
    if (!operation.dispatch()) return;
    createBusy.current = true;
    setCreateOperation(operation);
    if (user) saveOperationIndex(user.id, operation.lookup);
    try {
      const result = await createMutation.mutateAsync({
        operationKey,
        warehouseId,
        trackingNumber: (fd.get("trackingNumber") as string) || "",
        productName: (fd.get("productName") as string) || undefined,
        productUrl: (fd.get("productUrl") as string) || undefined,
        quantity,
        modelNumber: (fd.get("modelNumber") as string) || undefined,
        spec: (fd.get("spec") as string) || undefined,
        productImages,
        remark: (fd.get("remark") as string) || undefined,
      });
      operation.success(Number.isSafeInteger(result?.id) && result.id > 0);
      if (current() && operation.state === "succeeded") {
        toast.success("包裹已登記");
        setShowCreate(false);
        setProductImages([]);
        setCreateTracking("");
        setWarehouseId(null);
        void utils.packages.list.invalidate();
      }
    } catch (error) {
      operation.fail();
      if (current())
        toast.error(recoveryMessage(failureKind(error), "initial", "送出結果"));
    } finally {
      createBusy.current = false;
      if (current()) refreshOperation(n => n + 1);
    }
  };

  const items =
    current() && !listDenied
      ? (data?.data.filter(pkg => pkg.userId === sessionScope.accountId) ?? [])
      : [];
  const total = current() && !listDenied && data ? data.total : 0;
  const viewBoxes = clientPackageBoxes(viewPkg?.arrivedBoxesJson);
  const statusSelectValue = statusFilter ?? (quickFilter === "pending_receipt" ? "PENDING" : quickFilter === "received" ? "RECEIVED" : "all");

  // Shared status/review/category policy, including explicitly approved legacy ARRIVED only.
  const selectableItems = useMemo(
    () => items.filter(isPackageReadyToShip),
    [items]
  );
  const selectableIds = selectableItems.map(pkg => pkg.id);
  const pageSelection = visiblePackageSelection(selectedIds, selectableIds);

  const toggleSelect = (id: number) => {
    if (!current() || validationBusy.current) return;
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
    if (!current() || validationBusy.current) return;
    setSelectedSnapshots(prev => {
      const ids = toggleVisiblePackageSelection(
        new Set(prev.keys()),
        selectableIds
      );
      const next = new Map(prev);
      for (const id of Array.from(prev.keys()))
        if (!ids.has(id)) next.delete(id);
      for (const pkg of selectableItems)
        if (ids.has(pkg.id) && !next.has(pkg.id))
          next.set(pkg.id, snapshotPackageShipmentSelection(pkg));
      return next;
    });
  };

  const cancelSelectionValidation = () => {
    validationSequence.current += 1;
    validationBusy.current = false;
    setValidatingSelection(false);
  };
  useEffect(
    () => () => {
      validationSequence.current += 1;
    },
    []
  );

  const validateSelection = async (
    ids: number[],
    snapshots: readonly PackageShipmentSelectionSnapshot[]
  ) => {
    if (!current() || validationBusy.current) return false;
    const sequence = ++validationSequence.current;
    validationBusy.current = true;
    setValidatingSelection(true);
    try {
      // getById enforces ctx.user.id; fetch with staleTime 0 rechecks hidden pages too.
      const rows: Awaited<ReturnType<typeof utils.packages.getById.fetch>>[] =
        [];
      for (let start = 0; start < ids.length; start += 5) {
        rows.push(
          ...(await Promise.all(
            ids
              .slice(start, start + 5)
              .map(id => utils.packages.getById.fetch({ id }, { staleTime: 0 }))
          ))
        );
        if (!current() || sequence !== validationSequence.current) return false;
      }
      const invalidIds = invalidShipmentSelection(ids, rows, snapshots);
      if (invalidIds.length) {
        toast.error(
          `包裹 ${invalidIds.join("、")} 已不可集運或所屬倉庫已更新，請取消這些勾選並重新確認後再試。其餘勾選已保留。`
        );
        return false;
      }
      const config = await utils.calculator.config.fetch(undefined, { staleTime: 0 ,});
      if (!current() || sequence !== validationSequence.current) return false;
      assertBillingSelection(rows, config.rates);
      return true;
    } catch (error) {
      if (current() && sequence === validationSequence.current && isBillingModeConflict(error)) { setMixedDialog(true); return false; }
      if (current() && sequence === validationSequence.current)
        toast.error(
          "無法確認所選包裹的最新狀態，請重試。勾選已保留，尚未提交。 "
        );
      return false;
    } finally {
      if (current() && sequence === validationSequence.current) {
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
    if (!(await validateSelection(ids, snapshots))) return;
    setPendingShipmentPkgIds(ids);
    setPendingShipmentSnapshots(snapshots);
    setShowDisclaimer(true);
  };

  const openEditDialog = (pkg: { id: number }) => {
    if (current()) setSupplementId(pkg.id);
  };

  return (
    <div className="min-w-0 space-y-6 pb-32">
      <AlertDialog open={mixedDialog} onOpenChange={setMixedDialog}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>計費類型需確認</AlertDialogTitle><AlertDialogDescription>{BILLING_MODE_CONFLICT_MESSAGE}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogAction>我知道了</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">我的包裹</h1>
          <p className="text-muted-foreground">
            管理您的所有包裹</p>
        </div>
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => setShowClaim(true)}
            className="gap-1"
          >
            <PackageSearch className="h-4 w-4" />
            認領包裹
          </Button>
          <Dialog
            open={showCreate}
            onOpenChange={o => {
              if (createBusy.current) return;
              setShowCreate(o);
              if (!o) {
                setProductImages([]);
                setWarehouseId(null);
                setCreateTracking("");
              } else if (createOperation?.state === "succeeded")
                setCreateOperation(null);
            }}
          >
            <DialogTrigger asChild>
              <Button>
                <Plus className="h-4 w-4 mr-1" />
                {t("預報包裹")}
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>預報新包裹</DialogTitle>
              </DialogHeader>
              <PrealertSteps />
              <form onSubmit={handleCreate} className="space-y-4">
                <fieldset disabled={!!createOperation} className="space-y-4">
                  <WarehousePicker
                    warehouses={warehouseQuery.data ?? []}
                    value={warehouseId}
                    onChange={setWarehouseId}
                    loading={warehouseQuery.isLoading}
                    error={warehouseQuery.isError}
                    disabled={createMutation.isPending}
                    memberNo={current() && !memberQuery.isError && !memberQuery.isPlaceholderData && memberQuery.data?.id === user?.id ? memberQuery.data?.memberNo : null}
                  />
                  <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-amber-800 dark:text-amber-300 rounded-lg p-2.5 text-xs">
                    <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5 text-amber-500" />
                    <span>
                      <strong>重要：</strong><UiText id="copy.990f67e7e5d4b42c3b24" fallback={"請務必在購物平台收件人後方加上您的會員姓名或 ID，以免包裹無法識別。"} /></span>
                  </div>
                  <div className="flex items-start gap-2 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/50 text-red-800 dark:text-red-300 rounded-lg p-2.5 text-xs">
                    <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5 text-red-500" />
                    <span>
                      <strong>提醒：</strong><UiText id="copy.84c67b320a1c34fd5718" fallback={"請在購物平台中【關閉】號碼保護功能，避免入庫時無法正確顯示您的收件資訊，造成無法入庫。"} /></span>
                  </div>
                  <div>
                    <Label>
                      {t("商品名稱")}{" "}
                      <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      name="productName"
                      required
                      placeholder="例：辦公桌、沙發"
                    />
                  </div>
                  <div>
                    <Label>物流編號 (選填)</Label>
                    <Input
                      name="trackingNumber"
                      placeholder="如有物流編號請填寫"
                      value={createTracking}
                      onChange={e => setCreateTracking(e.target.value)}
                    />
                    <TrackingNumberCopy
                      value={createTracking}
                      recordKey="prealert"
                      dataScope={sessionScope}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>{t("數量")}</Label>
                      <Input
                        name="quantity"
                        type="number"
                        defaultValue="1"
                        min="1"
                      />
                    </div>
                    <div>
                      <Label><UiText id="copy.1c419548d3e0c18ca9cd" fallback={"商品型號 (電器類必填)"} /></Label>
                      <Input
                        name="modelNumber"
                        placeholder="例：V10 / BPL01DM"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label><UiText id="copy.60e2fdf63904fb0ef9c0" fallback={"商品規格 (電器類必填)"} /></Label>
                      <Input name="spec" placeholder="例：220V/500W" />
                    </div>
                    <div>
                      <Label><UiText id="copy.7fa282657a6774139f08" fallback={"商品連結 (電器類報關必填)"} /></Label>
                      <Input
                        name="productUrl"
                        placeholder="淘寶/天貓商品網址"
                      />
                    </div>
                  </div>
                  <div>
                    <details className="text-sm">
                      <summary className="cursor-pointer min-h-12 flex items-center text-primary">
                        尺寸測量教學
                      </summary>
                      <MeasurementGuide />
                    </details>
                    <Label>
                      商品照片 <span className="text-destructive">*</span>
                    </Label>
                    <ImageUpload
                      value={productImages}
                      onChange={setProductImages}
                      maxFiles={3}
                    />
                  </div>
                  <div>
                    <Label>{t("備註")}</Label>
                    <Textarea name="remark" placeholder="特殊需求或注意事項" />
                  </div>
                </fieldset>
                {createOperation && (
                  <OperationFeedback
                    operationIdentity={createOperation} state={createOperation.state}
                    successLabel="包裹已登記。"
                    onConfirmResult={confirmCreate}
                    onViewRecord={() => {
                      void refetch();
                    }}
                  />
                )}
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="outline">{t("取消")}</Button>
                  </DialogClose>
                  <Button
                    type="submit"
                    disabled={
                      !!createOperation ||
                      createMutation.isPending ||
                      warehouseQuery.isLoading ||
                      warehouseQuery.isError ||
                      !warehouseId
                    }
                  >
                    {createMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-1" />
                    ) : null}
                    預報
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {restoredQueue.length > 0 && (
        <section aria-label="尚待確認的批次處理結果">
          <p>先前預報結果尚未確認，請勿重複送出。照片不會恢復。</p>
          {restoredQueue.map((entry, index) => (<p role="status" key={entry.lookup.key}>先前第 {index + 1} 筆結果待確認；查無不代表未送出。</p>))}
          <Button variant="outline" onClick={() => { if (current()) void refetch(); }}>查看本人包裹</Button>
          <Button variant="outline" onClick={() => window.location.reload()}>重新整理</Button>
        </section>
      )}
      {restoredLookup && (
        <section aria-label="上次操作結果">
          <p><UiText id="copy.30f6ef365a0bb9140488" fallback={"可在此確認上次結果；查無紀錄或紀錄已過期，都不代表未送出。"} /></p>
          <OperationFeedback
            operationIdentity={restoredQueue.some(entry => entry.lookup.key === restoredLookup.key) ? null : restoredLookup.key} state={restoredState}
            onViewRecord={() => {
              void refetch();
            }}
          />
        </section>
      )}
      <form
        aria-label="本人包裹搜尋"
        onSubmit={commitSearch}
        className="space-y-3"
      >
        <label>
          搜尋物流編號／商品名稱
          <Input
            aria-label="搜尋物流編號／商品名稱"
            value={searchDraft.search}
            maxLength={256}
            onChange={e =>
              setSearchDraft(prev => ({ ...prev, search: e.target.value }))
            }
            onKeyDown={e => {
              if (e.key === "Enter" && e.nativeEvent.isComposing)
                e.preventDefault();
            }}
          />
        </label>
        <details>
          <summary>建立日期</summary>
          <label>
            建立日期起日
            <Input
              aria-label="建立日期起日"
              type="date"
              value={searchDraft.dateFrom}
              onChange={e =>
                setSearchDraft(prev => ({ ...prev, dateFrom: e.target.value }))
              }
            />
          </label>
          <label>
            建立日期迄日
            <Input
              aria-label="建立日期迄日"
              type="date"
              value={searchDraft.dateTo}
              onChange={e =>
                setSearchDraft(prev => ({ ...prev, dateTo: e.target.value }))
              }
            />
          </label>
        </details>
        {searchError && <p role="alert">{searchError}</p>}
        <Button type="submit">搜尋本人包裹</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setSearchDraft(prev => ({ ...prev, search: "" }));
            setListInput(prev => ({ ...prev, search: undefined, page: 1 }));
            setSearchError("");
          }}
        >
          清除搜尋
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setSearchDraft(prev => ({ ...prev, dateFrom: "", dateTo: "" }));
            setListInput(prev => ({
              ...prev,
              dateFrom: undefined,
              dateTo: undefined,
              page: 1,
            }));
            setSearchError("");
          }}
        >
          清除日期
        </Button>
      </form>
      {/* Filters */}
      <section
        aria-label="包裹快速篩選"
        className="rounded-xl border border-primary/20 bg-primary/5 p-3 space-y-3"
      >
        <Select value={statusFilter === "SHIPPED" ? "shipped" : statusFilter ? "status" : quickFilter ?? "all"} onValueChange={value => value === "shipped" ? switchStatus("SHIPPED") : switchQuickFilter(value === "all" ? undefined : value as PackageQuickFilter)}>
          <SelectTrigger aria-label="全部包裹、待入庫、已入庫、待補件、可集運或已集運" className="h-auto data-[size=default]:h-auto min-h-12 w-full min-w-0 whitespace-normal font-semibold [&_[data-slot=select-value]]:block [&_[data-slot=select-value]]:line-clamp-none [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:whitespace-normal [&_[data-slot=select-value]]:break-words"><SelectValue placeholder="選擇包裹篩選" /></SelectTrigger>
          <SelectContent className="min-w-0 w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)] [&_[data-slot=select-item]]:min-w-0 [&_[data-slot=select-item]]:whitespace-normal [&_[data-slot=select-item]>span:last-child]:block [&_[data-slot=select-item]>span:last-child]:min-w-0 [&_[data-slot=select-item]>span:last-child]:break-words">
            {statusFilter && statusFilter !== "SHIPPED" ? <SelectItem value="status" disabled>依狀態：{CLIENT_PACKAGE_STATUS_MAP[statusFilter]?.label ?? "待確認"}</SelectItem> : null}
            {PACKAGE_QUICK_FILTERS.map(filter => <SelectItem key={filter.label} value={filter.value ?? "all"}>{filter.label}</SelectItem>)}
            <SelectItem value="shipped">已集運</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {statusFilter
            ? CLIENT_PACKAGE_STATUS_MAP[statusFilter]?.label
            : PACKAGE_QUICK_FILTERS.find(filter => filter.value === quickFilter)
                ?.description}
          {!listDenied && data ? `・共 ${total} 筆包裹` : ""}
        </p>
      </section>
      <details className="space-y-2">
        <summary className="cursor-pointer text-sm text-muted-foreground min-h-10 flex items-center">
          依狀態篩選
          {statusFilter
            ? `：${CLIENT_PACKAGE_STATUS_MAP[statusFilter]?.label ?? statusFilter}`
            : ""}
        </summary>
        <Select value={statusSelectValue} onValueChange={value => switchStatus(value === "all" ? undefined : value)}>
          <SelectTrigger aria-label="包裹狀態篩選" className="h-auto data-[size=default]:h-auto min-h-12 w-full min-w-0 whitespace-normal [&_[data-slot=select-value]]:block [&_[data-slot=select-value]]:line-clamp-none [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:whitespace-normal [&_[data-slot=select-value]]:break-words"><SelectValue placeholder="選擇包裹狀態" /></SelectTrigger>
          <SelectContent className="min-w-0 w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)] [&_[data-slot=select-item]]:min-w-0 [&_[data-slot=select-item]]:whitespace-normal [&_[data-slot=select-item]>span:last-child]:block [&_[data-slot=select-item]>span:last-child]:min-w-0 [&_[data-slot=select-item]>span:last-child]:break-words"><SelectItem value="all">不限狀態</SelectItem>{Object.entries(CLIENT_PACKAGE_STATUS_MAP).filter(([key]) => key !== "ARRIVED").map(([key, { label }]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
        </Select>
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
              ? `已選 ${selectedIds.size} 筆包裹（含其他頁／篩選；本頁 ${pageSelection.count} 筆）`
              : `本頁 ${selectableItems.length} 筆包裹可集運`}
          </span>
          {selectedIds.size > 0 && (
            <Button
              variant="ghost"
              size="sm"
              disabled={validatingSelection}
              onClick={() => setSelectedSnapshots(new Map())}
            >
              取消所有勾選
            </Button>
          )}
          <Button
            size="sm"
            onClick={handleApplyShipment}
            disabled={selectedIds.size === 0 || validatingSelection}
            className="gap-1 ml-auto"
          >
            {validatingSelection ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Truck className="h-4 w-4" />
            )}
            打包回台灣 ({selectedIds.size})
          </Button>
          {selectedIds.size > pageSelection.count && (
            <div className="w-full flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
              <span>其他頁／篩選的勾選：</span>
              {Array.from(selectedIds)
                .filter(id => !selectableIds.includes(id))
                .map(id => (
                  <Button
                    key={id}
                    variant="outline"
                    size="sm"
                    disabled={validatingSelection}
                    aria-label={`取消勾選包裹 ${id}`}
                    onClick={() => toggleSelect(id)}
                  >
                    #{id} ×
                  </Button>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Package List */}
      <ReadFreshness showReadTime={false}
        lastFetchedAt={
          data && listQuery.dataUpdatedAt
            ? new Date(listQuery.dataUpdatedAt)
            : null
        }
        pending={listQuery.isFetching}
        failed={isError}
      />
      <RecoverableSection
        resourceLabel="包裹資料"
        resetKey={JSON.stringify([
          sessionScope.accountId,
          sessionScope.epoch,
          listInput,
        ])}
        phase={data ? "refresh" : "initial"}
        hasConfirmedData={!!data && !listDenied}
        failureKind={isError ? failureKind(listQuery.error) : null}
        pending={listQuery.isFetching}
        onRetryRead={() => refetch()}
      >
        {isLoading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : isError && !data ? (
          <div role="alert" className="text-center py-12 space-y-3">
            <p><UiText id="copy.337dd37a5542fce7bc95" fallback={"暫時無法載入包裹，請稍後重試。"} /></p>
            <Button
              onClick={() => {
                void refetch();
              }}
            >
              重新載入包裹
            </Button>
          </div>
        ) : items.length > 0 ? (
          <div className="space-y-3">
            {items.map((pkg: any) => {
              const isSelectable = isPackageReadyToShip(pkg);
              const isSelected = selectedIds.has(pkg.id);
              const displayStatus = clientPackageStatus(pkg);
              const boxes = clientPackageBoxes(pkg.arrivedBoxesJson);
              return (
                <Card
                  key={pkg.id}
                  className={`hover:shadow-sm transition-all ${isSelected ? "ring-2 ring-primary/50 bg-primary/5" : ""}`}
                >
                  <CardContent className="p-4">
                    <div className="flex min-w-0 flex-wrap items-start gap-3">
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
                      <PackagePhoto
                        candidates={packagePhotoCandidates(pkg)}
                        expandable
                      />
                      <div className="flex-1 min-w-0 basis-[min(100%,10rem)] [overflow-wrap:anywhere]">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <Package className="h-4 w-4 text-muted-foreground shrink-0" />
                          <span className="font-medium">
                            {pkg.productName || "未命名商品"}
                          </span>
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${displayStatus.color}`}
                          >
                            {displayStatus.label}
                          </span>
                          {pkg.isOverweight && (
                            <span className="text-xs px-1.5 py-0.5 rounded bg-red-100 text-red-700 flex items-center gap-0.5">
                              <AlertTriangle className="h-3 w-3" />
                              超重
                            </span>
                          )}
                          {pkg.isOversized && (
                            <span className="text-xs px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 flex items-center gap-0.5">
                              <Ruler className="h-3 w-3" />
                              超長
                            </span>
                          )}
                        </div>
                        <TrackingNumberCopy
                          value={pkg.trackingNumber}
                          recordKey={`list-${pkg.id}`}
                          dataScope={sessionScope}
                        />
                        <p className="mt-1 text-xs text-muted-foreground"><WarehouseMark warehouse={pkg.warehouse?.id === pkg.warehouseId ? pkg.warehouse : null} /></p>
                        <ClientClaimProgress pkg={pkg} />
                        <div className="flex items-center gap-4 text-xs text-muted-foreground mt-1.5 flex-wrap">
                          <span>{clientPackageBoxLabel(boxes)}</span>
                          <span>{declaredProductQuantityLabel(pkg.quantity)}</span>
                          {pkg.weight && (
                            <span className="flex items-center gap-0.5">
                              <Weight className="h-3 w-3" />
                              {pkg.weight} kg
                            </span>
                          )}
                          {(pkg.length || pkg.width || pkg.height) && (
                            <span className="flex items-center gap-0.5">
                              <Ruler className="h-3 w-3" />
                              {pkg.length}x{pkg.width}x{pkg.height} cm
                            </span>
                          )}
                          <span>{formatDateShort(pkg.createdAt)}</span>
                        </div>

                        {httpProductUrl(pkg.productUrl) && (
                          <a
                            href={httpProductUrl(pkg.productUrl)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-primary hover:underline mt-1 inline-flex items-center gap-0.5"
                          >
                            <ExternalLink className="h-3 w-3" />
                            商品連結
                          </a>
                        )}
                        {boxes ? (
                          <p className="text-xs text-muted-foreground mt-2">
                            照片與分箱請查看詳情
                          </p>
                        ) : null}
                      </div>
                      <div className="flex min-w-0 max-w-full flex-wrap gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="min-h-12 px-3 gap-1"
                          aria-label="查看包裹詳情"
                          onClick={() => setViewId(pkg.id)}
                        >
                          <Eye className="h-4 w-4" />
                          詳情
                        </Button>
                        {/* PENDING: full edit + delete */}
                        {!pkg.shipmentId && pkg.status === "PENDING" && (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-12 w-12"
                              aria-label="編輯預報或補交商品照片與連結"
                              onClick={() => openEditDialog(pkg)}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            {pkg.sourceOrderId == null &&
                              pkg.sourceOrderItemId == null && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-12 w-12 text-destructive"
                                  aria-label="刪除預報包裹"
                                  onClick={() => {
                                    if (confirm("確定要刪除此包裹？"))
                                      deleteMutation.mutate({ id: pkg.id });
                                  }}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                          </>
                        )}
                        {/* Evidence only: preserve review, warehouse status and billing. */}
                        {pkg.shipmentId == null && ["RECEIVED", "ARRIVED", "PENDING_REVIEW"].includes(pkg.status) && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-12 w-12"
                            aria-label="補交商品照片與連結"
                            onClick={() => openEditDialog(pkg)}
                            title="編輯商品連結和照片"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                        )}
                        {/* PENDING_INFO: show fill-in info button */}
                        {pkg.status === "PENDING_INFO" &&
                          pkg.shipmentId == null && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-1 text-xs border-orange-300 text-orange-700 hover:bg-orange-50"
                              onClick={() => setSupplementId(pkg.id)}
                            >
                              <Edit className="h-3 w-3" />
                              補充資訊
                            </Button>
                          )}
                        {/* PENDING_REVIEW: show waiting badge */}
                        {pkg.status === "PENDING_REVIEW" && (
                          <span className="text-xs text-yellow-600 bg-yellow-50 px-2 py-1 rounded border border-yellow-200">
                            等待審核中
                          </span>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <PackagePhoto candidates={[]} className="w-48 mx-auto" />
            <p>
              {statusFilter ||
              quickFilter ||
              listInput.search ||
              listInput.dateFrom ||
              listInput.dateTo
                ? "目前篩選沒有符合的包裹"
                : "目前沒有包裹紀錄"}
            </p>
            <p className="text-sm text-muted-foreground">
              {statusFilter ||
              quickFilter ||
              listInput.search ||
              listInput.dateFrom ||
              listInput.dateTo
                ? "沒有符合搜尋條件的本人包裹；可清除搜尋或調整建立日期。"
                : "預報後，包裹到倉時會通知您。"}
            </p>
            <div className="flex gap-3 justify-center">
              {statusFilter ||
              quickFilter ||
              listInput.search ||
              listInput.dateFrom ||
              listInput.dateTo ? (
                <Button
                  variant="outline"
                  onClick={() => switchQuickFilter(undefined)}
                >
                  顯示全部包裹
                </Button>
              ) : (
                <>
                  <Button onClick={() => setShowCreate(true)}>
                    預報新包裹
                  </Button>
                  <Button variant="outline" onClick={() => setShowClaim(true)}>
                    認領包裹
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </RecoverableSection>
      <PaginationBar
        page={page}
        total={total}
        limit={20}
        className="min-w-0 flex-wrap justify-start gap-3 [&>span]:w-full [&>div]:min-w-0 [&>div]:max-w-full [&>div]:flex-wrap [&_button]:min-h-[44px] [&_button]:min-w-[44px] [&_button]:scroll-mb-40"
        onPageChange={setPage}
      />
      {/* Disclaimer Dialog for Shipment */}
      <Dialog
        open={showDisclaimer}
        onOpenChange={o => {
          setShowDisclaimer(o);
          if (!o) {
            setDisclaimerAgreed(false);
            cancelSelectionValidation();
          }
        }}
      >
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600">
              <ShieldAlert className="h-5 w-5" />
              免責聲明
            </DialogTitle>
            <DialogDescription><UiText id="copy.50c2bcbac0cddce3edd5" fallback={"下單前請務必詳閱以下條款，訂單提交並完成付款即視為您已充分閱讀、理解並同意本聲明全部內容。"} /></DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            {disclaimerLoading ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : (
              disclaimerClauses.map(({ num, text }) => (
                <div
                  key={num}
                  className="flex gap-3 p-3 rounded-lg bg-muted/50 border border-border"
                >
                  <span className="flex-shrink-0 w-6 h-6 rounded-full bg-amber-100 text-amber-700 text-xs font-bold flex items-center justify-center mt-0.5">
                    {num}
                  </span>
                  <p className="text-muted-foreground leading-relaxed">
                    {text}
                  </p>
                </div>
              ))
            )}
          </div>
          <div className="flex items-start gap-3 p-3 rounded-lg border border-primary/30 bg-primary/5 mt-2">
            <Checkbox
              id="pkg-disclaimer-agree"
              checked={disclaimerAgreed}
              onCheckedChange={v => setDisclaimerAgreed(!!v)}
              className="mt-0.5"
            />
            <label
              htmlFor="pkg-disclaimer-agree"
              className="text-sm font-medium cursor-pointer leading-relaxed"
            ><UiText id="copy.49ef11150ff2409468a8" fallback={"我已詳細閱讀並充分理解以上免責聲明，同意接受上述所有條款約定。"} /></label>
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setShowDisclaimer(false);
                setDisclaimerAgreed(false);
                cancelSelectionValidation();
              }}
            >
              {t("取消")}
            </Button>
            <Button
              disabled={!disclaimerAgreed || validatingSelection}
              onClick={async () => {
                if (
                  !(await validateSelection(
                    pendingShipmentPkgIds,
                    pendingShipmentSnapshots
                  ))
                )
                  return;
                setShowDisclaimer(false);
                setDisclaimerAgreed(false);
                setShowShipmentWizard(true);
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
        onOpenChange={o => {
          setShowShipmentWizard(o);
        }}
        key={
          showShipmentWizard
            ? `pkg-wizard-${pendingShipmentPkgIds.join("-")}`
            : "pkg-wizard-closed"
        }
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0">
          <DialogTitle className="sr-only">建立集運單</DialogTitle>
          <DialogDescription className="sr-only"><UiText id="copy.df184864dc4f57d72b0d" fallback={"選擇包裹並填寫收件人資訊以建立集運單"} /></DialogDescription>
          <CreateShipmentWizard
            onClose={() => {
              setShowShipmentWizard(false);
              setPendingShipmentPkgIds([]);
            }}
            initialPackageIds={pendingShipmentPkgIds}
            disclaimerAgreedByUser={true}
          />
        </DialogContent>
      </Dialog>

      {/* Claim Package Dialog */}
      <ClaimPackageDialog
        open={showClaim}
        onOpenChange={setShowClaim}
        onClaimSuccess={pkg => {
          if (current()) setSupplementId(pkg.id);
        }}
      />
      {supplementId !== null && (
        <SupplementDialog
          key={`${sessionScope.epoch}:${supplementId}`}
          packageId={supplementId}
          onClose={() => setSupplementId(null)}
        />
      )}

      {/* View Detail Dialog */}
      <Dialog open={viewId !== null} onOpenChange={o => !o && setViewId(null)}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-lg max-h-[85vh] overflow-y-auto [&>[data-slot=dialog-close]]:z-10 [&>[data-slot=dialog-close]]:min-h-[44px] [&>[data-slot=dialog-close]]:min-w-[44px]">
          <DialogHeader className="min-w-0 pr-12">
            <DialogTitle className="min-w-0 break-words text-left">包裹詳情</DialogTitle>
          </DialogHeader>
          <RecoverableSection
            resourceLabel="包裹詳情"
            resetKey={`${sessionScope.epoch}:${viewId}`}
            phase={viewPkg ? "refresh" : "initial"}
            hasConfirmedData={!!viewPkg}
            pending={detailQuery.isFetching}
            failureKind={
              detailQuery.isError ? failureKind(detailQuery.error) : null
            }
            onRetryRead={() => detailQuery.refetch()}
          >
            {viewPkg && (
              <div className="space-y-4">
                <div className="grid min-w-0 grid-cols-1 gap-3 text-sm [overflow-wrap:anywhere] sm:grid-cols-2">
                  <div>
                    <TrackingNumberCopy
                      value={viewPkg.trackingNumber}
                      recordKey={`detail-${viewId}`}
                      dataScope={sessionScope}
                    />
                  </div>
                  <div>
                    <span className="text-muted-foreground">狀態：</span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${clientPackageStatus(viewPkg).color}`}
                    >
                      {clientPackageStatus(viewPkg).label}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">商品名稱：</span>
                    {viewPkg.productName || "未命名"}
                  </div>
                  <div>
                    {declaredProductQuantityLabel(viewPkg.quantity)}
                  </div>
                  <div>
                    {clientPackageBoxLabel(viewBoxes)}
                  </div>
                </div>
                {httpProductUrl(viewPkg.productUrl) ? (
                  <a
                    href={httpProductUrl(viewPkg.productUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline inline-flex min-h-12 items-center gap-1"
                  >
                    <ExternalLink className="h-4 w-4" />
                    開啟商品連結
                  </a>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    尚未提供有效的商品連結
                  </p>
                )}
                <ClientClaimProgress pkg={viewPkg} />
                <PackagePhotoGroups item={viewPkg} />
                {/* 分箱明細 */}
                {viewBoxes && (
                    <div className="bg-muted/50 rounded-lg p-3 space-y-2">
                      <div className="flex items-center gap-1.5 text-sm font-medium">
                        <Boxes className="h-4 w-4 text-primary" />
                        分箱明細（{viewBoxes.length} 箱）
                      </div>
                      <div className="space-y-1.5">
                        {viewBoxes.map(
                          (box: any, idx: number) => (
                            <div
                              key={idx}
                              className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 break-words text-sm text-muted-foreground bg-background rounded px-3 py-2"
                            >
                              <span className="font-medium text-foreground min-w-[4rem]">
                                第 {box.boxNumber || idx + 1} 箱
                              </span>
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
                              {box.cbm && <span>{box.cbm} CBM</span>}
                              {box.type && (
                                <span className="text-primary/70">
                                  {billingCategoryLabel(box.type)}
                                </span>
                              )}
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  )}
                <p className="text-xs text-muted-foreground">
                  登記時間：
                  {new Date(viewPkg.createdAt).toLocaleString("zh-TW")}
                </p>
              </div>
            )}
          </RecoverableSection>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Claim package dialog - search by tracking number */
export function ClaimPackageDialog({
  open,
  onOpenChange,
  onClaimSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClaimSuccess?: (pkg: any) => void;
}) {
  const { user, sessionScope } = useAuth();
  const active = useRef(open);
  active.current = open;
  const current = () =>
    active.current &&
    !!user &&
    user.id === sessionScope.accountId &&
    isCurrentWebSession(sessionScope);
  const claimBusy = useRef(false);
  const [claimUnknown, setClaimUnknown] = useState(false);
  const claimedRef = useRef<number | null>(null);
  const [claimedId, setClaimedId] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [searched, setSearched] = useState(false);
  const utils = trpc.useUtils();

  const {
    data: results,
    isFetching: searching,
    isError: searchFailed,
    refetch,
  } = trpc.packages.searchUnclaimed.useQuery(
    { trackingNumber: searchTerm },
    { enabled: false }
  );

  const claimMutation = trpc.packages.claim.useMutation({ retry: false });

  const handleSearch = () => {
    if (!searchTerm.trim()) {
      toast.error("請輸入完整的物流單號");
      return;
    }
    if (!current()) return;
    setSearched(true);
    refetch();
  };

  const handleClaim = async (packageId: number) => {
    const pkg = results?.find(pkg => pkg.id === packageId);
    if (!current() || claimBusy.current || claimUnknown || claimedId !== null)
      return;
    if (!pkg || !Number.isSafeInteger(pkg.claimInfoRevision)) {
      toast.error("請重新搜尋取得最新包裹資料。");
      return;
    }
    claimBusy.current = true;
    try {
      const result = await claimMutation.mutateAsync({
        packageId,
        requestId: newPackageOperationKey(),
        expectedRevision: pkg.claimInfoRevision,
      });
      if (!current()) return;
      if (result?.success !== true) {
        setClaimUnknown(true);
        return;
      }
      claimedRef.current = packageId;
      setClaimedId(packageId);
      // The unclaimed search snapshot cannot supply the newly owned revision.
      const owned = await utils.packages.getById.fetch(
        { id: packageId },
        { staleTime: 0 }
      );
      if (!current()) return;
      toast.success("包裹認領已確認，請補充商品資訊。");
      void utils.packages.list.invalidate();
      onOpenChange(false);
      setSearchTerm("");
      setSearched(false);
      onClaimSuccess?.(owned);
    } catch (error) {
      if (current()) {
        if (claimedRef.current === null) setClaimUnknown(true);
        toast.error(recoveryMessage(failureKind(error), "initial", "認領結果"));
      }
    } finally {
      claimBusy.current = false;
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={o => {
        onOpenChange(o);
        if (!o) {
          setSearchTerm("");
          setSearched(false);
        }
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackageSearch className="h-5 w-5 text-primary" />
            認領包裹
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground"><UiText id="copy.72070871af0a1c7de84a" fallback={"輸入您的包裹完整物流單號，搜尋倉庫中尚未認領的包裹並將其加入您的帳戶。"} /></p>
          <div className="flex gap-2">
            <Input
              placeholder="輸入完整物流單號..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              onKeyDown={e =>
                e.key === "Enter" &&
                !e.nativeEvent.isComposing &&
                handleSearch()
              }
              className="flex-1"
            />
            <Button
              onClick={handleSearch}
              disabled={searching}
              className="gap-1 shrink-0"
            >
              {searching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              搜尋
            </Button>
          </div>

          {claimedId !== null && (
            <div role="status">
              <p><UiText id="copy.7816eca9a68e20bcd6ca" fallback={"包裹已認領，請重新取得補件資料。"} /></p>
              <Button
                variant="outline"
                onClick={async () => {
                  if (!current() || claimBusy.current) return;
                  claimBusy.current = true;
                  try {
                    const owned = await utils.packages.getById.fetch(
                      { id: claimedId },
                      { staleTime: 0 }
                    );
                    if (current()) {
                      onClaimSuccess?.(owned);
                      onOpenChange(false);
                    }
                  } catch {
                    if (current())
                      toast.error("暫時無法取得包裹資料，請稍後再試。");
                  } finally {
                    claimBusy.current = false;
                  }
                }}
              >
                重新取得補件資料
              </Button>
            </div>
          )}
          {claimUnknown && (
            <p role="alert">
              認領結果尚未確認，請到包裹列表重新整理或聯絡客服，勿重複送出。
            </p>
          )}
          {searched && (
            <div className="border rounded-lg">
              {searching ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : searchFailed ? (
                <div role="alert">
                  <p><UiText id="copy.8fe5b15d97e58ded12e0" fallback={"暫時無法取得認領搜尋結果，請重新搜尋。"} /></p>
                </div>
              ) : (results?.length ?? 0) > 0 ? (
                <div className="divide-y max-h-60 overflow-y-auto">
                  {results?.map((pkg: any) => (
                    <div
                      key={pkg.id}
                      className="flex items-center justify-between p-3 hover:bg-muted/50"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">
                          {pkg.productName || "未命名商品"}
                        </p>
                        <p className="text-xs text-muted-foreground font-mono">
                          {pkg.trackingNumber}
                        </p>
                        {pkg.weight && (
                          <p className="text-xs text-muted-foreground">
                            {pkg.weight} kg
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          登記：
                          {pkg.createdAt ? formatDateShort(pkg.createdAt) : "-"}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => handleClaim(pkg.id)}
                        disabled={
                          claimMutation.isPending ||
                          claimUnknown ||
                          claimedId !== null
                        }
                        className="gap-1 shrink-0 ml-3"
                      >
                        {claimMutation.isPending ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3" />
                        )}
                        認領
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8">
                  <Package className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground"><UiText id="copy.e90645a57dd8ceed091c" fallback={"沒有找到符合的未認領包裹"} /></p>
                  <p className="text-xs text-muted-foreground mt-1"><UiText id="copy.aeaff3ae8eaf70315195" fallback={"請確認物流單號是否正確，或聯繫客服"} /></p>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
