import {
  PackageRecordSections,
  PackageIntakeSections,
} from "@/components/admin/workspace-2-sections";
import {
  AdminRecordShell,
  AdminWorkSections,
  AdminActionBar,
  useAdminLeaveGuard,
} from "@/components/admin/AdminWorkspaces";
import {
  packageDraftChanged,
  packageIntakeDirty,
  packageWorkspaceSafety,
  type PackageWorkspaceSafety,
} from "@/components/admin/workspace-2-package";
import { ClaimHistoryPanel } from "./v402WA/ClaimHistoryPanel";
import { UiText } from "@/components/UiText";
import { ActiveClaimEditPanel } from "./v402WA/ActiveClaimEditPanel";
import {
  PendingInformationPanel,
  canRequestInformation,
} from "./v402WA/PendingInformationPanel";
import { useWACurrent } from "./v402WA/core";
import { ClaimActionPanel } from "./v402WA/ClaimActionPanel";
import { WarehouseExceptionPanel } from "@/components/WarehouseExceptionPanel";
import { PackagePhotoGroups } from "@/components/PackagePhoto";
import { useWARead, useWASession, safeOperationError } from "./v402WA/core";
import { RecoverableSection } from "@/components/RecoverableSection";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import {
  PackageWarehouseInfo,
  WarehouseOperationPicker,
  isReceiveStatus,
  warehouseOperationPayload,
  type WarehouseBinding,
} from "@/components/WarehouseOperationPicker";
import { trpc } from "@/lib/trpc";
import { ensureHttps } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Package,
  Loader2,
  Search,
  Edit,
  Box,
  Plus,
  Trash2,
  Eye,
  UserCog,
  Weight,
  Ruler,
  CheckSquare,
  XSquare,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight as ChevronRightIcon,
  X,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
  return (
    <AdminDashboardLayout>
      <AdminPackagesSession />
    </AdminDashboardLayout>
  );
}

function AdminPackagesSession() {
  const scope = useWASession();
  return <AdminPackagesContent key={scope.epoch} />;
}
const isActiveClaim = (pkg: any) =>
  ["UNCLAIMED", "PENDING_INFO", "PENDING_REVIEW"].includes(pkg?.status);
const hasSource = (pkg: any) =>
  pkg?.sourceOrderId != null || pkg?.sourceOrderItemId != null;
const intakeInteger = (value: string, max = 200) =>
  value.trim() !== "" &&
  Number.isSafeInteger(Number(value)) &&
  Number(value) >= 1 &&
  Number(value) <= max;
const intakeMeasurementsError = (
  box: { length: string; width: string; height: string; weight: string },
  requireWeight = true
) => {
  const dimensions = [box.length, box.width, box.height];
  const positive = (value: string) =>
    value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) > 0;
  if (
    !dimensions.every(value => value.trim() === "") &&
    !dimensions.every(positive)
  )
    return "尺寸需全部留空，或長、寬、高全部為正數。";
  if (
    requireWeight
      ? !positive(box.weight)
      : box.weight.trim() !== "" && !positive(box.weight)
  )
    return "每箱重量需為大於 0 的有效數字。";
  return "";
};
const intakeFailureCode = (error: unknown) =>
  (error as { data?: { code?: string }; code?: string } | null)?.data?.code ??
  (error as { code?: string } | null)?.code;
const intakeKnownRejection = (error: unknown) =>
  [
    "BAD_REQUEST",
    "CONFLICT",
    "PRECONDITION_FAILED",
    "PRECONDITION_REQUIRED",
    "FORBIDDEN",
    "UNAUTHORIZED",
    "NOT_FOUND",
  ].includes(intakeFailureCode(error) ?? "");
export function AdminPackagesContent() {
  const waCurrent = useWACurrent();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const [listWork, setListWork] = useState("packages");
  const [recordWork, setRecordWork] = useState("data");
  const [claimEditSafety, setClaimEditSafety] =
    useState<PackageWorkspaceSafety>({ dirty: false, blocked: false });
  const [claimActionSafety, setClaimActionSafety] =
    useState<PackageWorkspaceSafety>({ dirty: false, blocked: false });
  const [boxSafety, setBoxSafety] = useState<PackageWorkspaceSafety>({
    dirty: false,
    blocked: false,
  });

  // Selected package workspaces
  const [editItem, setEditItem] = useState<any>(null);
  const editSubject = useRef<number | null>(null);
  editSubject.current = editItem?.id ?? null;
  const editReadTicket = useRef(0);
  const [pendingInfoLocked, setPendingInfoLocked] = useState(false);
  const pendingInfoLock = useRef(false);
  const lockPendingInfo = (locked: boolean) => {
    if (locked) ++editReadTicket.current;
    pendingInfoLock.current = locked;
    setPendingInfoLocked(locked);
  };
  const [claimPanelGeneration, setClaimPanelGeneration] = useState(0);
  const [batchClaimSkipped, setBatchClaimSkipped] = useState<number[]>([]);
  const [viewItem, setViewItem] = useState<any>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [boxPkg, setBoxPkg] = useState<any>(null);
  const [boxBusy, setBoxBusy] = useState(false);

  // Batch dialogs
  const [batchStatusOpen, setBatchStatusOpen] = useState(false);
  const [batchStatus, setBatchStatus] = useState("RECEIVED");
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);

  // Create form - memberNo/name search
  const [memberNoSearch, setMemberNoSearch] = useState("");
  const [memberNoResult, setMemberNoResult] = useState<{
    id: number;
    name: string;
    memberNo: string;
  } | null>(null);
  const [memberNoError, setMemberNoError] = useState("");
  const [memberNoSearching, setMemberNoSearching] = useState(false);
  const [memberNoSuggestions, setMemberNoSuggestions] = useState<
    Array<{
      id: number;
      name: string | null;
      email: string | null;
      memberNo: string | null;
    }>
  >([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const memberNoDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 預報配對相關狀態
  type ForecastedMatch = {
    id: number;
    warehouseId: number | null;
    trackingNumber: string;
    productName: string | null;
    quantity: number | null;
    productImages: string[] | null;
    productUrl: string | null;
    modelNumber: string | null;
    spec: string | null;
    note: string | null;
    userId: number;
    userName: string | null;
    userEmail: string | null;
    memberNo: string | null;
    updatedAt: Date | string;
    sourceOrderId?: number | null;
    sourceOrderItemId?: number | null;
  };
  const [forecastedMatch, setForecastedMatch] =
    useState<ForecastedMatch | null>(null);
  const [forecastedLoading, setForecastedLoading] = useState(false);
  const [forecastedError, setForecastedError] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createFailure, setCreateFailure] = useState("");
  const [createUncertain, setCreateUncertain] = useState(false);
  const createFlight = useRef(false);
  const createGeneration = useRef(0);
  const lookupTicket = useRef(0);
  const memberTicket = useRef(0);
  type IntakeContext = {
    generation: number;
    tracking: string;
    member: string;
    memberSearch: string;
  };
  const createCurrent = useRef({
    open: false,
    tracking: "",
    member: "",
    memberSearch: "",
  });
  const forecastContext = useRef<IntakeContext | null>(null);
  const contextNow = (): IntakeContext => ({
    generation: createGeneration.current,
    tracking: createCurrent.current.tracking.trim(),
    member: createCurrent.current.member,
    memberSearch: createCurrent.current.memberSearch,
  });
  const sameContext = (a: IntakeContext | null, b: IntakeContext) =>
    !!a &&
    a.generation === b.generation &&
    a.tracking === b.tracking &&
    a.member === b.member &&
    a.memberSearch === b.memberSearch;
  const currentContext = (context: IntakeContext) =>
    waCurrent() &&
    createCurrent.current.open &&
    sameContext(context, contextNow());
  // null=尚未選擇, number=精確配對 id, -1=拒絕配對（不可另建同物流）
  const [matchForecastedId, setMatchForecastedId] = useState<number | null>(
    null
  );
  const trackingDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const invalidateForecast = () => {
    ++lookupTicket.current;
    if (trackingDebounce.current) clearTimeout(trackingDebounce.current);
    forecastContext.current = null;
    setForecastedMatch(null);
    setMatchForecastedId(null);
    setForecastedError("");
    setForecastedLoading(false);
  };
  useEffect(
    () => () => {
      ++createGeneration.current;
      ++lookupTicket.current;
      ++memberTicket.current;
      if (trackingDebounce.current) clearTimeout(trackingDebounce.current);
      if (memberNoDebounce.current) clearTimeout(memberNoDebounce.current);
    },
    []
  );

  type BoxForm = {
    length: string;
    width: string;
    height: string;
    weight: string;
    type: string;
    qty: string;
  };
  const emptyBox = (defaultType = "general"): BoxForm => ({
    length: "",
    width: "",
    height: "",
    weight: "",
    type: defaultType,
    qty: "1",
  });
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
    status: "RECEIVED",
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
  const [createWarehouseImages, setCreateWarehouseImages] = useState<string[]>(
    []
  );
  createCurrent.current = {
    open: createOpen,
    tracking: createForm.trackingNumber,
    member: createForm.userId,
    memberSearch: memberNoSearch,
  };
  const changeCreateOpen = (open: boolean) => {
    if (createFlight.current) return;
    ++createGeneration.current;
    ++memberTicket.current;
    createCurrent.current = {
      open,
      tracking: "",
      member: "",
      memberSearch: "",
    };
    invalidateForecast();
    if (memberNoDebounce.current) clearTimeout(memberNoDebounce.current);
    setCreateOpen(open);
    setCreateForm({
      userId: "",
      trackingNumber: "",
      productName: "",
      quantity: "1",
      note: "",
      productUrl: "",
      modelNumber: "",
      spec: "",
      status: "RECEIVED",
      billingCategory: "general",
      boxLength: "",
      boxWidth: "",
      boxHeight: "",
      boxWeight: "",
    });
    setCreateBoxes([emptyBox()]);
    setCreateWarehouseImages([]);
    setMemberNoSearch("");
    setMemberNoResult(null);
    setMemberNoError("");
    setMemberNoSearching(false);
    setMemberNoSuggestions([]);
    setShowSuggestions(false);
    if (!createUncertain) setCreateFailure("");
  };

  // 指派歸戶相關 state
  const [assignSearch, setAssignSearch] = useState("");
  const [assignResult, setAssignResult] = useState<{
    id: number;
    name: string;
    memberNo: string;
    hasLine: boolean;
  } | null>(null);
  const [assignError, setAssignError] = useState("");
  const [assignSearching, setAssignSearching] = useState(false);
  const [assignSuggestions, setAssignSuggestions] = useState<
    Array<{
      id: number;
      name: string | null;
      email: string | null;
      memberNo: string | null;
      lineUserId: string | null;
    }>
  >([]);
  const [showAssignSuggestions, setShowAssignSuggestions] = useState(false);
  const assignDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const utils = trpc.useUtils();
  const warehouseQuery = trpc.warehouse.selectableWarehouses.useQuery();
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<number | null>(
    null
  );
  const [batchWarehouseChecking, setBatchWarehouseChecking] = useState(false);
  const warehouseRows = warehouseQuery.data ?? [];
  const warehouseReady =
    !!warehouseQuery.data && !warehouseQuery.isLoading && !warehouseQuery.error;
  const warehousePayload = <T extends object>(
    payload: T,
    bindings?: readonly WarehouseBinding[]
  ) =>
    warehouseOperationPayload(
      payload,
      warehouseRows,
      selectedWarehouseId,
      bindings,
      warehouseReady
    );
  const warehouseBlock = (
    bindings?: readonly WarehouseBinding[]
  ): string | null => {
    try {
      warehousePayload({}, bindings);
      return null;
    } catch (failure) {
      return failure instanceof Error ? failure.message : "請確認實際作業倉庫";
    }
  };
  const warehouseControls = (id: string) => (
    <WarehouseOperationPicker
      id={id}
      warehouses={warehouseRows}
      value={selectedWarehouseId}
      onChange={setSelectedWarehouseId}
      loading={warehouseQuery.isLoading}
      error={!!warehouseQuery.error}
      disabled={
        createMutation.isPending ||
        updateMutation.isPending ||
        batchUpdateMutation.isPending ||
        batchWarehouseChecking
      }
    />
  );

  // Search user by memberNo or name
  const searchUserByMemberNo = async (keyword: string) => {
    const ticket = ++memberTicket.current;
    const generation = createGeneration.current;
    const current = () =>
      waCurrent() &&
      createCurrent.current.open &&
      generation === createGeneration.current &&
      ticket === memberTicket.current &&
      createCurrent.current.memberSearch === keyword;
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
      const results = await utils.admin.users.searchByKeyword.fetch(
        { keyword: keyword.trim() },
        { staleTime: 0, retry: false }
      );
      if (!current()) return;
      if (results.length === 1) {
        // Exact match: auto-select
        const found = results[0];
        invalidateForecast();
        createCurrent.current.member = String(found.id);
        setMemberNoResult({
          id: found.id,
          name: found.name || found.email || "",
          memberNo: found.memberNo || keyword.trim(),
        });
        setCreateForm(f => ({ ...f, userId: String(found.id) }));
        scheduleForecast();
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
      if (!current()) return;
      setMemberNoResult(null);
      setMemberNoSuggestions([]);
      setShowSuggestions(false);
      setMemberNoError("搜尋失敗，請重試");
      setCreateForm(f => ({ ...f, userId: "" }));
    } finally {
      if (current()) setMemberNoSearching(false);
    }
  };

  const selectSuggestion = (user: {
    id: number;
    name: string | null;
    email: string | null;
    memberNo: string | null;
  }) => {
    if (createFlight.current || createUncertain) return;
    ++memberTicket.current;
    invalidateForecast();
    createCurrent.current.member = String(user.id);
    createCurrent.current.memberSearch = user.memberNo || user.name || "";
    setMemberNoResult({
      id: user.id,
      name: user.name || user.email || "",
      memberNo: user.memberNo || "",
    });
    setMemberNoSearch(user.memberNo || user.name || "");
    setCreateForm(f => ({ ...f, userId: String(user.id) }));
    setMemberNoSuggestions([]);
    setShowSuggestions(false);
    setMemberNoError("");
    scheduleForecast();
  };

  const listRead = useWARead(
    `admin-packages:${page}:${statusFilter ?? ""}:${search.trim()}`,
    () =>
      utils.admin.packages.list.fetch({
        page,
        limit: 20,
        status: statusFilter,
        search: search.trim() || undefined,
      })
  );
  const data = listRead.value;
  const isLoading = listRead.pending && !listRead.hasConfirmedData;
  const isError = !!listRead.failureKind && !listRead.hasConfirmedData;
  const error = listRead.failureKind;
  const refetch = listRead.reload;
  useEffect(() => {
    setSelectedIds(new Set());
  }, [search, statusFilter]);
  useEffect(() => {
    if (data && page > Math.max(1, Math.ceil(data.total / 20)))
      setPage(Math.max(1, Math.ceil(data.total / 20)));
  }, [data, page]);
  // Dynamic category map from DB (synced with AdminRates)
  const intakeCategoryRead = trpc.calculator.config.useQuery(undefined, {
    retry: false,
  });
  const calcConfig = intakeCategoryRead.data;
  const configuredIntakeCategories = useMemo<Record<string, string>>(() => {
    const cats = calcConfig?.rates?.categories as
      | Record<string, { name: string }>
      | undefined;
    return cats
      ? Object.fromEntries(
          Object.entries(cats)
            .filter(
              ([key, value]) =>
                key.length <= 32 &&
                key !== "pending_review" &&
                typeof value?.name === "string" &&
                value.name.trim()
            )
            .map(([key, value]) => [key, value.name])
        )
      : {};
  }, [calcConfig]);
  const intakeCategoriesReady =
    !intakeCategoryRead.isFetching &&
    !intakeCategoryRead.isError &&
    Object.keys(configuredIntakeCategories).length > 0;
  const CATEGORY_MAP = useMemo<Record<string, string>>(() => {
    const cats = calcConfig?.rates?.categories as
      | Record<string, { name: string }>
      | undefined;
    if (cats && Object.keys(cats).length > 0) {
      return Object.fromEntries(
        Object.entries(cats).map(([k, v]) => [k, v.name])
      );
    }
    return {
      general: "一般傢俱",
      special_a: "特殊傢俱A",
      special_b: "特殊傢俱B",
      special_c: "特殊傢俱C (電器類)",
    };
  }, [calcConfig]);

  // Every response belongs to one dialog, request, tracking number and member context.
  const lookupForecastedPackage = async (context: IntakeContext) => {
    const ticket = ++lookupTicket.current;
    if (!context.tracking || !currentContext(context)) return;
    const current = () =>
      currentContext(context) && ticket === lookupTicket.current;
    setForecastedLoading(true);
    setForecastedError("");
    try {
      const result = await utils.admin.packages.lookupForecasted.fetch(
        { trackingNumber: context.tracking },
        { staleTime: 0, retry: false }
      );
      if (!current()) return;
      forecastContext.current = context;
      setForecastedMatch(result ?? null);
      setMatchForecastedId(null);
    } catch (failure) {
      if (!current()) return;
      forecastContext.current = null;
      setForecastedMatch(null);
      setMatchForecastedId(null);
      setForecastedError(
        `預報查詢失敗，尚不能確認是否有預報。${safeOperationError(failure)} 請重新查詢，勿直接另建。`
      );
    } finally {
      if (current()) setForecastedLoading(false);
    }
  };
  const scheduleForecast = () => {
    const context = contextNow();
    if (!context.tracking) return;
    setForecastedLoading(true);
    if (trackingDebounce.current) clearTimeout(trackingDebounce.current);
    trackingDebounce.current = setTimeout(() => {
      void lookupForecastedPackage(context);
    }, 500);
  };

  const createMutation = trpc.admin.packages.create.useMutation({
    retry: false,
  });
  const activeCreateBoxes = createBoxes.filter(
    box =>
      Number(box.qty) > 1 ||
      [box.length, box.width, box.height, box.weight].some(
        value => value.trim() !== ""
      )
  );
  const createBoxCount = activeCreateBoxes.reduce(
    (total, box) => total + (intakeInteger(box.qty) ? Number(box.qty) : 0),
    0
  );
  const createBoxesError = createBoxes.some(box => !intakeInteger(box.qty))
    ? "每種規格箱數需為 1–200 的整數，不可留空或輸入小數。"
    : createBoxCount > 200
      ? "分箱合計不可超過 200 箱。"
      : (activeCreateBoxes
          .map(box => intakeMeasurementsError(box))
          .find(Boolean) ?? "");
  const submitIntake = async () => {
    if (
      !waCurrent() ||
      !createCurrent.current.open ||
      createFlight.current ||
      createUncertain
    )
      return;
    const context = contextNow();
    if (
      !sameContext(forecastContext.current, context) ||
      forecastedLoading ||
      forecastedError
    ) {
      setCreateFailure("請先完成目前物流與會員的預報查詢，再確認入庫。");
      return;
    }
    if (forecastedMatch && matchForecastedId !== forecastedMatch.id) {
      setCreateFailure(
        "已有此物流的預報，請確認並使用原預報；不可忽略後另建同物流包裹。"
      );
      return;
    }
    const matched =
      forecastedMatch && matchForecastedId === forecastedMatch.id
        ? forecastedMatch
        : null;
    if (
      !memberNoResult ||
      Number(createForm.userId) !== memberNoResult.id ||
      (matched && matched.userId !== memberNoResult.id)
    ) {
      setCreateFailure("請確認有效的會員編號及預報原會員。");
      return;
    }
    if (
      !context.tracking ||
      !createForm.productName.trim() ||
      !intakeInteger(createForm.quantity, Number.MAX_SAFE_INTEGER)
    ) {
      setCreateFailure("請填寫物流、商品名稱與正整數商品數量。");
      return;
    }
    if (createBoxesError) {
      setCreateFailure(createBoxesError);
      return;
    }
    if (
      !intakeCategoriesReady ||
      !Object.hasOwn(configuredIntakeCategories, createForm.billingCategory) ||
      activeCreateBoxes.some(
        box => !Object.hasOwn(configuredIntakeCategories, box.type)
      )
    ) {
      setCreateFailure("請重新讀取費率設定，並選擇有效的計價類別後入庫。");
      return;
    }
    let payload: Parameters<typeof createMutation.mutateAsync>[0];
    try {
      if (
        matched &&
        !(matched.updatedAt instanceof Date) &&
        (typeof matched.updatedAt !== "string" || !matched.updatedAt.trim())
      )
        throw new Error("預報版本未確認，請重新查詢預報後再入庫。");
      const matchedVersion = matched
        ? matched.updatedAt instanceof Date
          ? matched.updatedAt
          : new Date(matched.updatedAt)
        : null;
      if (matchedVersion && !Number.isFinite(matchedVersion.getTime()))
        throw new Error("預報版本未確認，請重新查詢預報後再入庫。");
      payload = warehousePayload(
        {
          userId: memberNoResult.id,
          trackingNumber: context.tracking,
          productName: createForm.productName.trim(),
          quantity: Number(createForm.quantity),
          note: createForm.note || undefined,
          productUrl: createForm.productUrl || undefined,
          modelNumber: createForm.modelNumber || undefined,
          spec: createForm.spec || undefined,
          status: "RECEIVED",
          warehouseImages: createWarehouseImages.length
            ? [...createWarehouseImages]
            : undefined,
          billingCategory: createForm.billingCategory,
          matchForecastedId: matched?.id,
          matchForecastedUpdatedAt: matchedVersion?.toISOString(),
          ...(matched &&
          !hasSource(matched) &&
          createForm.productName.trim() !== (matched.productName ?? "").trim()
            ? { updateMatchedProductName: true }
            : {}),
          boxes: activeCreateBoxes.flatMap(box =>
            Array.from({ length: Number(box.qty) }, () => ({
              length: box.length.trim() ? Number(box.length) : undefined,
              width: box.width.trim() ? Number(box.width) : undefined,
              height: box.height.trim() ? Number(box.height) : undefined,
              weight: Number(box.weight),
              type: box.type || "general",
            }))
          ),
        },
        matched ? [matched] : undefined
      );
    } catch (failure) {
      setCreateFailure(
        failure instanceof Error ? failure.message : "請確認實際作業倉庫"
      );
      return;
    }
    createFlight.current = true;
    setCreateBusy(true);
    setCreateFailure("");
    try {
      const result = await createMutation.mutateAsync(payload);
      if (!currentContext(context)) return;
      if (
        !result?.success ||
        !Number.isSafeInteger(result.id) ||
        result.id <= 0 ||
        (matched && result.id !== matched.id)
      )
        throw new Error("INTAKE_RESULT_UNCONFIRMED");
      toast.success(
        matched
          ? `原預報 #${matched.id} 已配對入庫，商品照片保留於原包裹。`
          : "包裹已新增入庫"
      );
      createFlight.current = false;
      setCreateBusy(false);
      changeCreateOpen(false);
      void listRead.reload();
      void utils.admin.packages.list.invalidate();
    } catch (failure) {
      if (!currentContext(context)) return;
      const known = intakeKnownRejection(failure);
      setCreateUncertain(!known);
      setCreateFailure(
        known
          ? `入庫未完成：${safeOperationError(failure)} 請重新查詢並確認原預報／會員，勿直接另建。`
          : "入庫結果尚未確認；可能已保存。請唯讀重新讀取包裹列表並核對物流，勿再次送出或另建。此表單已鎖定，確認結果後再重新開啟頁面。"
      );
      if (known) invalidateForecast();
    } finally {
      createFlight.current = false;
      if (currentContext(context)) setCreateBusy(false);
    }
  };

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
      const results = await utils.admin.packages.searchUsers.fetch({
        keyword: keyword.trim(),
      });
      if (results.length === 1) {
        const u = results[0];
        setAssignResult({
          id: u.id,
          name: u.name || u.email || "",
          memberNo: u.memberNo || "",
          hasLine: !!u.lineUserId,
        });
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

  const selectAssignSuggestion = (u: {
    id: number;
    name: string | null;
    email: string | null;
    memberNo: string | null;
    lineUserId: string | null;
  }) => {
    setAssignResult({
      id: u.id,
      name: u.name || u.email || "",
      memberNo: u.memberNo || "",
      hasLine: !!u.lineUserId,
    });
    setAssignSearch(u.memberNo || u.name || "");
    setAssignSuggestions([]);
    setShowAssignSuggestions(false);
    setAssignError("");
  };

  const updateMutation = trpc.admin.packages.update.useMutation({
    onSuccess: () => {
      if (!waCurrent()) return;
      toast.success("包裹已更新");
      setEditItem(null);
      setViewItem(null);
      setBoxPkg(null);
      utils.admin.packages.list.invalidate();
    },
    onError: e => {
      if (waCurrent()) toast.error(safeOperationError(e));
    },
  });

  const deletePackageMutation = trpc.admin.packages.delete.useMutation({
    onSuccess: () => {
      if (!waCurrent()) return;
      toast.success("包裹已刪除");
      setEditItem(null);
      setViewItem(null);
      setBoxPkg(null);
      utils.admin.packages.list.invalidate();
    },
    onError: e => {
      if (waCurrent()) toast.error(safeOperationError(e));
    },
  });

  const batchUpdateMutation = trpc.admin.packages.batchUpdateStatus.useMutation(
    {
      onSuccess: (res, variables) => {
        if (!waCurrent()) return;
        toast.success(`已批量更新 ${res.updated} 個包裹狀態`);
        setBatchStatusOpen(false);
        setSelectedIds(
          previous =>
            new Set(
              Array.from(previous).filter(id => !variables.ids.includes(id))
            )
        );
        void listRead.reload();
        utils.admin.packages.list.invalidate();
      },
      onError: e => {
        if (waCurrent()) toast.error(safeOperationError(e));
      },
    }
  );

  const batchDeleteMutation = trpc.admin.packages.batchDelete.useMutation({
    onSuccess: res => {
      if (!waCurrent()) return;
      toast.success(
        `已刪除 ${res.deleted} 個包裹${res.skipped > 0 ? `，${res.skipped} 個因已加入集運單而跳過` : ""}`
      );
      setBatchDeleteOpen(false);
      setSelectedIds(new Set());
      utils.admin.packages.list.invalidate();
    },
    onError: e => {
      if (waCurrent()) toast.error(safeOperationError(e));
    },
  });

  const impersonateMutation = trpc.impersonate.start.useMutation({
    onSuccess: data => {
      if (!waCurrent()) return;
      toast.success(
        `已切換為用戶 ${data.targetUser.name || data.targetUser.email}`
      );
      window.location.href = "/dashboard";
    },
    onError: e => {
      if (waCurrent()) toast.error(safeOperationError(e));
    },
  });

  const items = data?.data ?? [];
  const total = data?.total ?? 0;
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
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const setEditSnapshot = (pkg: any) => {
    lockPendingInfo(false);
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

  const openRecord = async (candidate: any, work = "data") => {
    if (pendingInfoLock.current) return;
    const ticket = ++editReadTicket.current;
    try {
      const pkg = await utils.admin.packages.getById.fetch(
        { id: candidate.id },
        { staleTime: 0, retry: false }
      );
      if (
        !waCurrent() ||
        ticket !== editReadTicket.current ||
        pendingInfoLock.current
      )
        return;
      setEditSnapshot(pkg);
      setViewItem(pkg);
      setBoxPkg(pkg);
      setRecordWork(work);
      setClaimEditSafety({ dirty: false, blocked: false });
      setClaimActionSafety({ dirty: false, blocked: false });
      setBoxSafety({ dirty: false, blocked: false });
      setClaimPanelGeneration(g => g + 1);
    } catch (failure) {
      if (waCurrent()) toast.error(safeOperationError(failure));
    }
  };
  const refreshClaimPanels = async (id: number) => {
    try {
      const pkg = await utils.admin.packages.getById.fetch(
        { id },
        { staleTime: 0, retry: false }
      );
      if (!waCurrent() || editSubject.current !== id) return;
      setEditSnapshot(pkg);
      setViewItem(pkg);
      setBoxPkg(pkg);
      setClaimEditSafety({ dirty: false, blocked: false });
      setClaimActionSafety({ dirty: false, blocked: false });
      setClaimPanelGeneration(g => g + 1);
    } catch (failure) {
      if (waCurrent() && editSubject.current === id) {
        lockPendingInfo(false);
        setEditItem(null);
        setViewItem(null);
        setBoxPkg(null);
        toast.error(
          "操作已保存，但最新案件讀取失敗；請重新開啟案件確認，勿重送。"
        );
      }
    }
    if (waCurrent()) {
      await listRead.reload();
      await utils.admin.packages.list.invalidate();
    }
  };
  const createDirty =
    createOpen &&
    packageIntakeDirty(
      createForm,
      createBoxes,
      createWarehouseImages,
      memberNoSearch
    );
  const canLeaveCreate = useAdminLeaveGuard(
    createDirty,
    createBusy || createUncertain
  );
  const recordSafety = packageWorkspaceSafety([
    {
      dirty:
        !!editItem &&
        !isActiveClaim(editItem) &&
        packageDraftChanged(editItem, editForm, editWarehouseImages),
      blocked:
        pendingInfoLocked ||
        boxBusy ||
        updateMutation.isPending ||
        deletePackageMutation.isPending,
    },
    claimEditSafety,
    claimActionSafety,
    boxSafety,
  ]);
  const closeRecord = () => {
    if (recordSafety.blocked || pendingInfoLock.current) return;
    ++editReadTicket.current;
    editSubject.current = null;
    setViewItem(null);
    setEditItem(null);
    setBoxPkg(null);
  };
  return (
    <div className="min-w-0 space-y-6">
      <section
        hidden={createOpen || !!viewItem}
        inert={createOpen || !!viewItem ? true : undefined}
        className="min-w-0 space-y-4"
      >
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">包裹管理</h1>
            <p className="text-muted-foreground text-sm">
              <UiText
                id="copy.0d37c3b0ef9c52c1857f"
                fallback={"管理所有用戶的包裹，支援批量操作"}
              />
            </p>
          </div>
          <Button
            onClick={() => changeCreateOpen(true)}
            className="gap-1.5"
            disabled={createBusy || createUncertain}
          >
            <Plus className="h-4 w-4" /> 新增包裹
          </Button>
        </div>

        <AdminWorkSections
          active={listWork}
          onSelect={setListWork}
          label="包裹清單工作"
          sections={[
            {
              id: "packages",
              label: "搜尋包裹",
              content: (
                <>
                  {/* Filters */}
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        className="pl-9"
                        placeholder="搜尋物流編號、商品名、會員編號或姓名..."
                        value={search}
                        onChange={e => {
                          setSearch(e.target.value);
                          setPage(1);
                        }}
                      />
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      <Button
                        variant={!statusFilter ? "default" : "outline"}
                        size="sm"
                        onClick={() => {
                          setStatusFilter(undefined);
                          setPage(1);
                        }}
                      >
                        全部
                      </Button>
                      {Object.entries(STATUS_MAP)
                        .filter(([key]) => key !== "ARRIVED")
                        .map(([key, { label }]) => (
                          <Button
                            key={key}
                            variant={
                              statusFilter === key ? "default" : "outline"
                            }
                            size="sm"
                            onClick={() => {
                              setStatusFilter(key);
                              setPage(1);
                            }}
                          >
                            {label}
                          </Button>
                        ))}
                    </div>
                  </div>

                  {/* Batch Actions Bar */}
                  {selectedIds.size > 0 &&
                    !listRead.failureKind &&
                    !listRead.pending && (
                      <div className="flex flex-wrap items-center gap-3 p-3 bg-primary/5 border border-primary/20 rounded-lg">
                        <span className="text-sm font-medium">
                          已選取 {selectedIds.size} 個包裹
                        </span>
                        <div className="flex flex-wrap gap-2 sm:ml-auto">
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5"
                            onClick={() => setBatchStatusOpen(true)}
                          >
                            <ArrowUpDown className="h-3.5 w-3.5" /> 批量更新狀態
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            className="gap-1.5"
                            onClick={() => setBatchDeleteOpen(true)}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> 批量刪除
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedIds(new Set())}
                          >
                            <XSquare className="h-3.5 w-3.5" /> 取消選取
                          </Button>
                        </div>
                      </div>
                    )}

                  {/* Table */}
                  <RecoverableSection
                    phase={listRead.hasConfirmedData ? "refresh" : "initial"}
                    hasConfirmedData={listRead.hasConfirmedData}
                    pending={listRead.pending}
                    failureKind={listRead.failureKind}
                    onRetryRead={refetch}
                    resourceLabel="管理包裹"
                  >
                    <span />
                  </RecoverableSection>
                  <PaginationBar
                    page={page}
                    total={total}
                    limit={20}
                    onPageChange={p => {
                      if (!listRead.pending) setPage(p);
                    }}
                  />
                  {isLoading ? (
                    <div className="flex justify-center py-20">
                      <Loader2 className="h-8 w-8 animate-spin text-primary" />
                    </div>
                  ) : isError ? (
                    <div className="text-center py-20 space-y-3">
                      <Package className="h-12 w-12 text-destructive/40 mx-auto" />
                      <p className="text-sm text-muted-foreground">
                        包裹列表載入失敗：{safeOperationError({ code: error })}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => refetch()}
                      >
                        重新載入
                      </Button>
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
                            <th className="pb-2 font-medium text-muted-foreground">
                              物流編號
                            </th>
                            <th className="pb-2 font-medium text-muted-foreground">
                              商品名
                            </th>
                            <th className="pb-2 font-medium text-muted-foreground">
                              用戶
                            </th>
                            <th className="pb-2 font-medium text-muted-foreground">
                              狀態
                            </th>
                            <th className="pb-2 font-medium text-muted-foreground">
                              分箱
                            </th>
                            <th className="pb-2 font-medium text-muted-foreground">
                              建立時間
                            </th>
                            <th className="pb-2 font-medium text-muted-foreground">
                              操作
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((pkg: any) => (
                            <>
                              <tr
                                key={pkg.id}
                                className={`border-b hover:bg-muted/50 ${selectedIds.has(pkg.id) ? "bg-primary/5" : ""}`}
                              >
                                <td className="py-3 pr-2">
                                  <Checkbox
                                    checked={selectedIds.has(pkg.id)}
                                    onCheckedChange={() => toggleSelect(pkg.id)}
                                    aria-label={`選取 ${pkg.trackingNumber}`}
                                  />
                                </td>
                                <td className="py-3 font-mono text-xs">
                                  {pkg.trackingNumber || "-"}
                                  <p className="mt-1 text-muted-foreground">
                                    #{pkg.id} ·{" "}
                                    {pkg.warehouseId === null
                                      ? "legacy 未確認倉庫"
                                      : (warehouseRows.find(
                                          row => row.id === pkg.warehouseId
                                        )?.name ??
                                        `倉庫 ${pkg.warehouseId ?? "資料未確認"}`)}
                                  </p>
                                </td>
                                <td className="py-3 max-w-[150px] truncate">
                                  {pkg.productName || "-"}
                                </td>
                                <td className="py-3 text-muted-foreground text-xs">
                                  {pkg.userId === 0 ? (
                                    "未歸戶"
                                  ) : (
                                    <>
                                      會員編號：{pkg.memberNo || "未提供"} ·
                                      姓名：{pkg.userName || "未提供"}
                                    </>
                                  )}
                                </td>
                                <td className="py-3">
                                  <span
                                    className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[pkg.status]?.color ?? "bg-gray-100 text-gray-700"}`}
                                  >
                                    {STATUS_MAP[pkg.status]?.label ??
                                      pkg.status}
                                  </span>
                                </td>
                                <td className="py-3">
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          className="h-7 text-xs gap-1"
                                          onClick={() =>
                                            openRecord(pkg, "boxes")
                                          }
                                        >
                                          <Box className="h-3.5 w-3.5" />
                                          {pkg.arrivedBoxesJson?.length > 0 ? (
                                            <Badge
                                              variant="secondary"
                                              className="h-5 px-1.5 text-[10px]"
                                            >
                                              {pkg.arrivedBoxesJson.length}
                                            </Badge>
                                          ) : (
                                            "管理"
                                          )}
                                        </Button>
                                      </TooltipTrigger>
                                      {pkg.arrivedBoxesJson?.length > 0 && (
                                        <TooltipContent
                                          side="right"
                                          className="max-w-[220px] p-2"
                                        >
                                          <span className="text-xs text-muted-foreground">
                                            <UiText
                                              id="copy.e86d7cca4521293dd30c"
                                              fallback={
                                                "點擊可管理與查看完整分箱資訊"
                                              }
                                            />
                                          </span>
                                        </TooltipContent>
                                      )}
                                    </Tooltip>
                                  </TooltipProvider>
                                </td>
                                <td className="py-3 text-muted-foreground text-xs">
                                  {formatDateShort(pkg.createdAt)}
                                </td>
                                <td className="py-3">
                                  <div className="flex flex-wrap gap-1">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="min-h-11 gap-1"
                                      title="查看詳情"
                                      onClick={() => openRecord(pkg)}
                                    >
                                      <Eye className="h-4 w-4" />
                                      查看
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="min-h-11 gap-1"
                                      title="編輯"
                                      aria-label={`編輯包裹 ${pkg.trackingNumber}`}
                                      onClick={() => openRecord(pkg, "edit")}
                                    >
                                      <Edit className="h-4 w-4" />
                                      編輯
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="min-h-11 gap-1 text-blue-600"
                                      title="模擬此用戶登入"
                                      onClick={() => {
                                        if (
                                          confirm(
                                            `確定要模擬用戶 ${pkg.userName || pkg.userId} 的登入？`
                                          )
                                        ) {
                                          impersonateMutation.mutate({
                                            userId: pkg.userId,
                                          });
                                        }
                                      }}
                                      disabled={impersonateMutation.isPending}
                                    >
                                      <UserCog className="h-4 w-4" />
                                      模擬會員登入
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
                </>
              ),
            },
            {
              id: "exceptions",
              label: "查詢異常包裹",
              content: <WarehouseExceptionPanel />,
            },
          ]}
        />
      </section>

      {createOpen && (
        <AdminRecordShell
          title="包裹入庫"
          summary={`物流編號：${createForm.trackingNumber || "尚未填寫"} · 會員編號：${memberNoResult?.memberNo || "尚未選取"}`}
          dirty={createDirty}
          blocked={createBusy || createUncertain}
          onBack={() => changeCreateOpen(false)}
        >
          {warehouseControls("package-create-warehouse")}
          {forecastedMatch && matchForecastedId === forecastedMatch.id && (
            <PackageWarehouseInfo
              pkg={forecastedMatch}
              warehouses={warehouseRows}
            />
          )}
          {warehouseBlock(
            forecastedMatch && matchForecastedId === forecastedMatch.id
              ? [forecastedMatch]
              : undefined
          ) && (
            <p role="alert" className="text-sm text-destructive">
              {warehouseBlock(
                forecastedMatch && matchForecastedId === forecastedMatch.id
                  ? [forecastedMatch]
                  : undefined
              )}
            </p>
          )}
          {createFailure && (
            <div
              role="alert"
              className="space-y-2 rounded-lg border p-3 text-sm text-destructive"
            >
              <p>{createFailure}</p>
              {createUncertain && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => {
                      void listRead.reload();
                    }}
                  >
                    查看原包裹最新資料
                  </Button>
                  <div aria-label="入庫原包裹查詢結果">
                    {listRead.pending ? (
                      <p>包裹查詢中</p>
                    ) : (
                      items
                        .filter((pkg: any) =>
                          pkg.trackingNumber?.includes(
                            createForm.trackingNumber.trim()
                          )
                        )
                        .map((pkg: any) => (
                          <p key={pkg.id}>
                            包裹 #{pkg.id} · {pkg.trackingNumber} ·{" "}
                            {STATUS_MAP[pkg.status]?.label ?? pkg.status}
                          </p>
                        ))
                    )}
                    <p>
                      只顯示目前清單條件的結果；查無資料不代表未保存。請保留本表單，另開包裹清單核對物流。
                    </p>
                  </div>
                </>
              )}
            </div>
          )}
          <PackageIntakeSections
            member={
              <fieldset
                disabled={createBusy || createUncertain}
                className="min-w-0 space-y-3"
              >
                {/* ─── 識別資訊 ─── */}
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2 sm:col-span-1">
                      <Label>
                        會員編號 / 姓名{" "}
                        <span className="text-destructive">*</span>
                      </Label>
                      <div className="relative">
                        <Input
                          placeholder="輸入會員編號或姓名搜尋"
                          aria-label="入庫會員搜尋"
                          value={memberNoSearch}
                          onChange={e => {
                            const v = e.target.value;
                            ++memberTicket.current;
                            invalidateForecast();
                            createCurrent.current.memberSearch = v;
                            createCurrent.current.member = "";
                            setMemberNoSearch(v);
                            setMemberNoResult(null);
                            setCreateForm(f => ({ ...f, userId: "" }));
                            setMemberNoSearching(false);
                            setMemberNoSuggestions([]);
                            setShowSuggestions(false);
                            if (memberNoDebounce.current)
                              clearTimeout(memberNoDebounce.current);
                            memberNoDebounce.current = setTimeout(
                              () => searchUserByMemberNo(v),
                              400
                            );
                            scheduleForecast();
                          }}
                          onBlur={() =>
                            setTimeout(() => setShowSuggestions(false), 200)
                          }
                          onFocus={() =>
                            memberNoSuggestions.length > 0 &&
                            setShowSuggestions(true)
                          }
                        />
                        {memberNoSearching && (
                          <Loader2 className="absolute right-2 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />
                        )}
                        {showSuggestions && memberNoSuggestions.length > 0 && (
                          <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-popover border border-border rounded-md shadow-lg max-h-48 overflow-y-auto">
                            {memberNoSuggestions.map(u => (
                              <button
                                key={u.id}
                                type="button"
                                className="w-full text-left px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground flex items-center justify-between gap-2"
                                onMouseDown={() => selectSuggestion(u)}
                              >
                                <span className="font-medium">
                                  {u.name || u.email || `ID:${u.id}`}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                  {u.memberNo || "無編號"}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      {memberNoResult && (
                        <p className="text-xs text-green-600 mt-1">
                          ✓ {memberNoResult.name}（{memberNoResult.memberNo}）
                        </p>
                      )}
                      {memberNoError && (
                        <p className="text-xs text-destructive mt-1">
                          {memberNoError}
                        </p>
                      )}
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <Label>
                        物流編號 <span className="text-destructive">*</span>
                      </Label>
                      <div className="relative">
                        <Input
                          placeholder="輸入物流編號"
                          aria-label="入庫物流編號"
                          value={createForm.trackingNumber}
                          onChange={e => {
                            const v = e.target.value;
                            invalidateForecast();
                            createCurrent.current.tracking = v;
                            setCreateForm(f => ({ ...f, trackingNumber: v }));
                            scheduleForecast();
                          }}
                        />
                        {forecastedLoading && (
                          <Loader2 className="absolute right-2 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />
                        )}
                      </div>
                      {/* 預報配對提示卡 */}
                      {!forecastedMatch &&
                        !forecastedLoading &&
                        !forecastedError &&
                        sameContext(forecastContext.current, contextNow()) && (
                          <p role="status" className="mt-2 text-sm">
                            <UiText
                              id="copy.413b737cedfc110f2237"
                              fallback={
                                "已完成目前物流與會員的查詢，未找到可配對預報；後端仍會再次檢查，避免重複新增。"
                              }
                            />
                          </p>
                        )}
                      {forecastedLoading && (
                        <p role="status" className="mt-2 text-sm">
                          <UiText
                            id="copy.7e396e7f8d97245f4780"
                            fallback={"正在確認目前物流與會員的預報…"}
                          />
                        </p>
                      )}
                      {forecastedError && (
                        <p
                          role="alert"
                          className="mt-2 text-sm text-destructive"
                        >
                          {forecastedError}
                        </p>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-2"
                        disabled={
                          forecastedLoading || !createForm.trackingNumber.trim()
                        }
                        onClick={() => {
                          invalidateForecast();
                          void lookupForecastedPackage(contextNow());
                        }}
                      >
                        重新查詢預報
                      </Button>
                      {forecastedMatch && (
                        <section
                          aria-label="原會員預報配對證據"
                          className="mt-2 min-w-0 rounded-lg border-2 border-amber-400 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-3"
                        >
                          <p className="text-sm font-bold">
                            找到原會員預報 #{forecastedMatch.id}
                          </p>
                          <div className="text-sm space-y-1 text-foreground break-words [overflow-wrap:anywhere]">
                            <p>
                              原會員：
                              {forecastedMatch.userName ??
                                forecastedMatch.userEmail ??
                                `ID:${forecastedMatch.userId}`}
                              （{forecastedMatch.memberNo ?? "未提供會員編號"}）
                            </p>
                            <p>原物流：{forecastedMatch.trackingNumber}</p>
                            <p>
                              商品名稱：
                              {forecastedMatch.productName ?? "未命名"}
                            </p>
                            <p>商品數量：{forecastedMatch.quantity ?? 1}</p>
                            {forecastedMatch.modelNumber && (
                              <p>型號：{forecastedMatch.modelNumber}</p>
                            )}
                            {forecastedMatch.spec && (
                              <p>規格：{forecastedMatch.spec}</p>
                            )}
                            {forecastedMatch.productUrl &&
                              /^https?:\/\//i.test(
                                ensureHttps(forecastedMatch.productUrl)
                              ) && (
                                <a
                                  href={ensureHttps(forecastedMatch.productUrl)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block text-primary underline"
                                >
                                  原商品連結
                                </a>
                              )}
                            {forecastedMatch.note && (
                              <p>
                                <span className="text-muted-foreground">
                                  備註：
                                </span>
                                {forecastedMatch.note}
                              </p>
                            )}
                          </div>
                          <PackagePhotoGroups
                            item={{
                              productImages: forecastedMatch.productImages,
                            }}
                          />
                          <p className="text-sm leading-6">
                            <UiText
                              id="copy.90e6d841ac4682a8ac1d"
                              fallback={
                                "使用原預報入庫會保留會員商品照片、商品連結及規格。上方是商品照片，不是入庫照片；實物入庫照片請在下方另外上傳。"
                              }
                            />
                          </p>
                          {matchForecastedId === null && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              <Button
                                type="button"
                                className="bg-amber-500 hover:bg-amber-600 text-white grow"
                                onClick={() => {
                                  if (
                                    !sameContext(
                                      forecastContext.current,
                                      contextNow()
                                    ) ||
                                    !waCurrent()
                                  )
                                    return;
                                  ++memberTicket.current;
                                  if (memberNoDebounce.current)
                                    clearTimeout(memberNoDebounce.current);
                                  createCurrent.current.member = String(
                                    forecastedMatch.userId
                                  );
                                  createCurrent.current.memberSearch =
                                    forecastedMatch.memberNo ??
                                    forecastedMatch.userName ??
                                    "";
                                  forecastContext.current = contextNow();
                                  setMatchForecastedId(forecastedMatch.id);
                                  setCreateForm(f => ({
                                    ...f,
                                    userId: String(forecastedMatch.userId),
                                    productName:
                                      forecastedMatch.productName ??
                                      f.productName,
                                    quantity: String(
                                      forecastedMatch.quantity ?? f.quantity
                                    ),
                                    productUrl:
                                      forecastedMatch.productUrl ?? "",
                                    modelNumber:
                                      forecastedMatch.modelNumber ?? "",
                                    spec: forecastedMatch.spec ?? "",
                                  }));
                                  setMemberNoResult({
                                    id: forecastedMatch.userId,
                                    name:
                                      forecastedMatch.userName ??
                                      forecastedMatch.userEmail ??
                                      `ID:${forecastedMatch.userId}`,
                                    memberNo: forecastedMatch.memberNo ?? "",
                                  });
                                  setMemberNoSearch(
                                    forecastedMatch.memberNo ??
                                      forecastedMatch.userName ??
                                      ""
                                  );
                                  setMemberNoError("");
                                  setMemberNoSearching(false);
                                  setMemberNoSuggestions([]);
                                  setShowSuggestions(false);
                                }}
                              >
                                使用此預報入庫
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                className="grow"
                                onClick={() => setMatchForecastedId(-1)}
                              >
                                不使用此預報
                              </Button>
                            </div>
                          )}
                          {matchForecastedId === forecastedMatch.id && (
                            <div className="space-y-2">
                              <p className="text-sm text-green-700">
                                將使用原預報 #{forecastedMatch.id}
                                <UiText
                                  id="copy.2c3d790aeda90d50c69c"
                                  fallback={
                                    "配對入庫，保留商品照片，不另建同物流包裹。"
                                  }
                                />
                              </p>
                              <Button
                                type="button"
                                variant="outline"
                                onClick={invalidateForecast}
                              >
                                取消配對
                              </Button>
                            </div>
                          )}
                          {matchForecastedId === -1 && (
                            <p
                              role="alert"
                              className="text-sm text-destructive"
                            >
                              <UiText
                                id="copy.7a3df793a183b710d177"
                                fallback={
                                  "已選擇不使用原預報；不可另建同物流包裹。請重新查詢並核對會員與物流，或取消入庫。"
                                }
                              />
                            </p>
                          )}
                        </section>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-3">
                    <div>
                      <Label>
                        商品名稱 <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        placeholder="輸入商品名稱"
                        value={createForm.productName}
                        onChange={e =>
                          setCreateForm(f => ({
                            ...f,
                            productName: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div>
                      <Label>數量</Label>
                      <Input
                        type="number"
                        min="1"
                        value={createForm.quantity}
                        onChange={e =>
                          setCreateForm(f => ({
                            ...f,
                            quantity: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <Label>
                      備註{" "}
                      <span className="text-xs text-muted-foreground font-normal">
                        （選填）
                      </span>
                    </Label>
                    <Input
                      placeholder="倉庫備註、特殊說明..."
                      value={createForm.note}
                      onChange={e =>
                        setCreateForm(f => ({ ...f, note: e.target.value }))
                      }
                    />
                  </div>
                </div>
              </fieldset>
            }
            boxes={
              <fieldset
                disabled={createBusy || createUncertain}
                className="min-w-0 space-y-3"
              >
                <div className="mt-4 rounded-lg border-2 border-primary/20 bg-primary/5 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Box className="h-4 w-4 text-primary" />
                      <p className="text-sm font-semibold text-primary">
                        分箱規格
                      </p>
                      <span className="text-sm text-muted-foreground">
                        {createBoxes.length} 種規格，共新增 {createBoxCount}{" "}
                        箱（上限 200 箱）
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={createBoxes.length >= 200}
                      onClick={() =>
                        setCreateBoxes(b => [
                          ...b,
                          emptyBox(createForm.billingCategory || "general"),
                        ])
                      }
                    >
                      <Plus className="h-3 w-3 mr-1" />
                      新增一種規格
                    </Button>
                  </div>
                  {createBoxesError && (
                    <p role="alert" className="text-sm text-destructive">
                      {createBoxesError}
                    </p>
                  )}
                  {/* 全域計費類別選擇器：設定後所有新增分箱預設繼承此類別 */}
                  <div className="flex flex-wrap items-center gap-2 bg-background rounded-md border border-border px-3 py-2">
                    <span className="text-sm text-muted-foreground">
                      預設計費類別：
                    </span>
                    <Select
                      value={createForm.billingCategory || "general"}
                      disabled={
                        createBusy || createUncertain || !intakeCategoriesReady
                      }
                      onValueChange={v => {
                        setCreateForm(f => ({ ...f, billingCategory: v }));
                        // 同步更新所有尚未個別修改的分箱類別
                        setCreateBoxes(b => b.map(bx => ({ ...bx, type: v })));
                      }}
                    >
                      <SelectTrigger className="min-w-0 w-full min-h-11 h-auto [&_[data-slot=select-value]]:line-clamp-none [&_[data-slot=select-value]]:whitespace-normal [&_[data-slot=select-value]]:break-words">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(configuredIntakeCategories).map(
                          ([k, label]) => (
                            <SelectItem key={k} value={k} className="text-xs">
                              {label}
                            </SelectItem>
                          )
                        )}
                      </SelectContent>
                    </Select>
                    <span className="text-sm text-muted-foreground">
                      （套用至所有分箱）
                    </span>
                  </div>
                  {!intakeCategoriesReady && (
                    <div className="space-y-2">
                      <p role="alert" className="text-sm">
                        <UiText
                          id="copy.babdc6749c91cfa53e39"
                          fallback={
                            "計價類別尚未讀取成功，請重新讀取費率設定。"
                          }
                        />
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={createBusy || intakeCategoryRead.isFetching}
                        onClick={() => intakeCategoryRead.refetch()}
                      >
                        重新讀取入庫計價類別
                      </Button>
                    </div>
                  )}
                  {createBoxes.map((box, idx) => (
                    <div
                      key={idx}
                      className="bg-background rounded-md border border-border p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-muted-foreground">
                          規格 {idx + 1}
                        </span>
                        {createBoxes.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 text-xs text-destructive px-2"
                            onClick={() =>
                              setCreateBoxes(b => b.filter((_, i) => i !== idx))
                            }
                          >
                            <X className="h-3 w-3 mr-1" />
                            移除
                          </Button>
                        )}
                      </div>
                      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
                        <div>
                          <Label className="text-xs text-muted-foreground">
                            長 (cm)
                          </Label>
                          <Input
                            type="number"
                            min="0"
                            step="0.1"
                            placeholder="cm"
                            value={box.length}
                            onChange={e =>
                              setCreateBoxes(b =>
                                b.map((bx, i) =>
                                  i === idx
                                    ? { ...bx, length: e.target.value }
                                    : bx
                                )
                              )
                            }
                          />
                        </div>
                        <div>
                          <Label className="text-xs text-muted-foreground">
                            寬 (cm)
                          </Label>
                          <Input
                            type="number"
                            min="0"
                            step="0.1"
                            placeholder="cm"
                            value={box.width}
                            onChange={e =>
                              setCreateBoxes(b =>
                                b.map((bx, i) =>
                                  i === idx
                                    ? { ...bx, width: e.target.value }
                                    : bx
                                )
                              )
                            }
                          />
                        </div>
                        <div>
                          <Label className="text-xs text-muted-foreground">
                            高 (cm)
                          </Label>
                          <Input
                            type="number"
                            min="0"
                            step="0.1"
                            placeholder="cm"
                            value={box.height}
                            onChange={e =>
                              setCreateBoxes(b =>
                                b.map((bx, i) =>
                                  i === idx
                                    ? { ...bx, height: e.target.value }
                                    : bx
                                )
                              )
                            }
                          />
                        </div>
                        <div>
                          <Label className="text-sm text-muted-foreground">
                            每箱重量 (kg)
                          </Label>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="kg"
                            value={box.weight}
                            onChange={e =>
                              setCreateBoxes(b =>
                                b.map((bx, i) =>
                                  i === idx
                                    ? { ...bx, weight: e.target.value }
                                    : bx
                                )
                              )
                            }
                          />
                        </div>
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">
                          類別
                        </Label>
                        <Select
                          value={box.type || "general"}
                          disabled={
                            createBusy ||
                            createUncertain ||
                            !intakeCategoriesReady
                          }
                          onValueChange={v =>
                            setCreateBoxes(b =>
                              b.map((bx, i) =>
                                i === idx ? { ...bx, type: v } : bx
                              )
                            )
                          }
                        >
                          <SelectTrigger className="min-w-0 w-full min-h-11 h-auto [&_[data-slot=select-value]]:line-clamp-none [&_[data-slot=select-value]]:whitespace-normal [&_[data-slot=select-value]]:break-words">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(configuredIntakeCategories).map(
                              ([k, label]) => (
                                <SelectItem
                                  key={k}
                                  value={k}
                                  className="text-xs"
                                >
                                  {label}
                                </SelectItem>
                              )
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="col-span-4">
                        <Label className="text-sm text-muted-foreground">
                          相同尺寸分箱數量（箱）
                          <span className="ml-1 text-primary font-medium">
                            {intakeInteger(box.qty)
                              ? `送出時建立 ${Number(box.qty)} 箱，每箱使用上述重量（不是總重量）`
                              : "請輸入 1–200 整數"}
                          </span>
                        </Label>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <button
                            type="button"
                            aria-label={`規格 ${idx + 1} 減少箱數`}
                            onClick={() =>
                              setCreateBoxes(b =>
                                b.map((bx, i) =>
                                  i === idx
                                    ? {
                                        ...bx,
                                        qty: String(
                                          Math.max(
                                            1,
                                            (intakeInteger(bx.qty)
                                              ? Number(bx.qty)
                                              : 1) - 1
                                          )
                                        ),
                                      }
                                    : bx
                                )
                              )
                            }
                            className="w-7 h-7 rounded border flex items-center justify-center text-sm hover:bg-muted font-bold"
                          >
                            -
                          </button>
                          <Input
                            type="number"
                            min="1"
                            max="200"
                            step="1"
                            aria-label={`規格 ${idx + 1} 箱數`}
                            value={box.qty}
                            onChange={e =>
                              setCreateBoxes(b =>
                                b.map((bx, i) =>
                                  i === idx
                                    ? { ...bx, qty: e.target.value }
                                    : bx
                                )
                              )
                            }
                            className="h-7 text-sm text-center w-16"
                          />
                          <button
                            type="button"
                            aria-label={`規格 ${idx + 1} 增加箱數`}
                            onClick={() =>
                              setCreateBoxes(b =>
                                b.map((bx, i) =>
                                  i === idx
                                    ? {
                                        ...bx,
                                        qty: String(
                                          Math.min(
                                            200,
                                            (intakeInteger(bx.qty)
                                              ? Number(bx.qty)
                                              : 1) + 1
                                          )
                                        ),
                                      }
                                    : bx
                                )
                              )
                            }
                            className="w-7 h-7 rounded border flex items-center justify-center text-sm hover:bg-muted font-bold"
                          >
                            +
                          </button>
                          <span className="text-sm text-muted-foreground">
                            箱（合計最多 200）
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </fieldset>
            }
            photos={
              <fieldset
                disabled={createBusy || createUncertain}
                className="min-w-0 space-y-3"
              >
                <div className="mt-3 space-y-2">
                  <Label className="text-sm font-medium">
                    入庫照片{" "}
                    <span className="text-xs text-muted-foreground font-normal">
                      （選填）
                    </span>
                  </Label>
                  <ImageUpload
                    value={createWarehouseImages}
                    onChange={setCreateWarehouseImages}
                    maxFiles={5}
                  />
                </div>
              </fieldset>
            }
          />
          <AdminActionBar
            status={
              createBusy
                ? "入庫處理中"
                : "本次儲存：會員、預報配對、包裹與分箱入庫"
            }
          >
            <Button
              variant="outline"
              disabled={createBusy || createUncertain}
              onClick={() => {
                if (canLeaveCreate()) changeCreateOpen(false);
              }}
            >
              返回清單
            </Button>
            <Button
              onClick={submitIntake}
              disabled={
                createBusy ||
                createUncertain ||
                !intakeCategoriesReady ||
                !Object.hasOwn(
                  configuredIntakeCategories,
                  createForm.billingCategory
                ) ||
                forecastedLoading ||
                !!forecastedError ||
                !sameContext(forecastContext.current, contextNow()) ||
                (!!forecastedMatch &&
                  matchForecastedId !== forecastedMatch.id) ||
                !!createBoxesError ||
                !!warehouseBlock(
                  forecastedMatch && matchForecastedId === forecastedMatch.id
                    ? [forecastedMatch]
                    : undefined
                )
              }
            >
              {createBusy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              <Package className="h-4 w-4 mr-1" />
              入庫
            </Button>
          </AdminActionBar>
        </AdminRecordShell>
      )}

      {viewItem && editItem && boxPkg && (
        <AdminRecordShell
          title={`包裹 #${viewItem.id} · ${viewItem.trackingNumber || "未提供物流編號"}`}
          summary={
            <>
              <p>
                會員編號：{viewItem.memberNo || "未提供"} · 姓名：
                {viewItem.userName ||
                  (viewItem.userId === 0 ? "未歸戶" : "未提供")}{" "}
                · {STATUS_MAP[viewItem.status]?.label ?? viewItem.status}
              </p>
              <PackageWarehouseInfo pkg={viewItem} warehouses={warehouseRows} />
            </>
          }
          dirty={recordSafety.dirty}
          blocked={recordSafety.blocked}
          onBack={closeRecord}
        >
          <PackageRecordSections
            active={recordWork}
            onSelect={setRecordWork}
            data={
              <>
                {" "}
                <PackageWarehouseInfo
                  pkg={viewItem}
                  warehouses={warehouseRows}
                />
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-muted-foreground text-xs">物流編號</p>
                    <p className="font-mono font-medium">
                      {viewItem.trackingNumber || "-"}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground text-xs">狀態</p>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[viewItem.status]?.color ?? "bg-gray-100 text-gray-700"}`}
                    >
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
                    <p>
                      {new Date(viewItem.createdAt).toLocaleString("zh-TW")}
                    </p>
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
                    const types = Array.from(
                      new Set<string>(
                        boxes.map((b: any) => b.type).filter(Boolean)
                      )
                    );
                    if (types.length === 0) return null;
                    const allSame = types.length === 1;
                    const label = allSame
                      ? (CATEGORY_MAP[types[0] as string] ?? types[0])
                      : `混合類別（${types.map((t: any) => CATEGORY_MAP[t] ?? t).join("、")}）`;
                    return (
                      <div className="col-span-2">
                        <p className="text-muted-foreground text-xs">
                          計費類別
                        </p>
                        <span
                          className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${
                            allSame
                              ? "bg-primary/10 text-primary"
                              : "bg-amber-500/10 text-amber-600"
                          }`}
                        >
                          {label}
                        </span>
                      </div>
                    );
                  })()}
                </div>
                {viewItem.productUrl && (
                  <div className="text-sm">
                    <p className="text-muted-foreground text-xs mb-1">
                      商品連結
                    </p>
                    <a
                      href={ensureHttps(viewItem.productUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline break-all"
                    >
                      {viewItem.productUrl}
                    </a>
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
                    <p className="text-muted-foreground text-xs mb-1">
                      倉庫備註
                    </p>
                    <p className="whitespace-pre-wrap">
                      {viewItem.warehouseRemark}
                    </p>
                  </div>
                )}
                {viewItem.exceptionNote && (
                  <div className="text-sm">
                    <p className="text-muted-foreground text-xs mb-1">
                      異常說明
                    </p>
                    <p className="whitespace-pre-wrap text-destructive">
                      {viewItem.exceptionNote}
                    </p>
                  </div>
                )}
                <AdminActionBar>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setRecordWork("edit")}
                  >
                    <Edit className="mr-1 h-4 w-4" />
                    編輯包裹資料
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setRecordWork("boxes")}
                  >
                    <Box className="mr-1 h-4 w-4" />
                    管理分箱與計價
                  </Button>
                </AdminActionBar>
              </>
            }
            edit={
              <>
                {editItem && (
                  <PackageWarehouseInfo
                    pkg={editItem}
                    warehouses={warehouseRows}
                  />
                )}
                {!isActiveClaim(editItem) && (
                  <fieldset
                    disabled={pendingInfoLocked}
                    className="min-w-0 space-y-4"
                  >
                    {hasSource(editItem) && (
                      <p
                        role="status"
                        className="text-sm text-muted-foreground"
                      >
                        <UiText
                          id="copy.5c566585dad6f9c1ceff"
                          fallback={
                            "採購來源包裹的商品、物流與貨態由採購／倉庫流程處理；此處僅補充照片、連結及倉庫備註。"
                          }
                        />
                      </p>
                    )}
                    {editItem &&
                      editForm.status !== editItem.status &&
                      isReceiveStatus(editForm.status) && (
                        <>
                          {warehouseControls("package-edit-receive-warehouse")}
                          {warehouseBlock([editItem]) && (
                            <p
                              role="alert"
                              className="text-sm text-destructive"
                            >
                              {warehouseBlock([editItem])}
                            </p>
                          )}
                        </>
                      )}
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-3">
                      <div>
                        <Label>物流編號</Label>
                        <Input
                          disabled={hasSource(editItem)}
                          value={editForm.trackingNumber}
                          onChange={e =>
                            setEditForm(f => ({
                              ...f,
                              trackingNumber: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div>
                        <Label>狀態</Label>
                        <Select
                          disabled={hasSource(editItem) || pendingInfoLocked}
                          value={normalizePackageStatus(editForm.status)}
                          onValueChange={v => {
                            if (!pendingInfoLock.current)
                              setEditForm(f => ({ ...f, status: v }));
                          }}
                        >
                          <SelectTrigger className="w-full min-w-0 h-auto min-h-9 whitespace-normal [&_[data-slot=select-value]]:whitespace-normal">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(STATUS_MAP)
                              .filter(
                                ([key]) =>
                                  ![
                                    "ARRIVED",
                                    "UNCLAIMED",
                                    "PENDING_REVIEW",
                                  ].includes(key) &&
                                  (key !== "PENDING_INFO" ||
                                    canRequestInformation(editItem))
                              )
                              .map(([key, { label }]) => (
                                <SelectItem key={key} value={key}>
                                  {label}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div>
                      <Label>商品名稱</Label>
                      <Input
                        disabled={hasSource(editItem)}
                        value={editForm.productName}
                        onChange={e =>
                          setEditForm(f => ({
                            ...f,
                            productName: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label>數量</Label>
                        <Input
                          disabled={hasSource(editItem)}
                          type="number"
                          value={editForm.quantity}
                          onChange={e =>
                            setEditForm(f => ({
                              ...f,
                              quantity: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div>
                        <Label>型號/規格</Label>
                        <Input
                          disabled={hasSource(editItem)}
                          value={editForm.modelNumber}
                          onChange={e =>
                            setEditForm(f => ({
                              ...f,
                              modelNumber: e.target.value,
                            }))
                          }
                        />
                      </div>
                    </div>
                    <div>
                      <Label>商品連結</Label>
                      <Input
                        value={editForm.productUrl}
                        onChange={e =>
                          setEditForm(f => ({
                            ...f,
                            productUrl: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div>
                      <Label>規格說明</Label>
                      <Textarea
                        disabled={hasSource(editItem)}
                        value={editForm.spec}
                        onChange={e =>
                          setEditForm(f => ({ ...f, spec: e.target.value }))
                        }
                      />
                    </div>
                    <div>
                      <Label>備註</Label>
                      <Textarea
                        disabled={hasSource(editItem)}
                        value={editForm.note}
                        onChange={e =>
                          setEditForm(f => ({ ...f, note: e.target.value }))
                        }
                      />
                    </div>
                    <div>
                      <Label>倉庫備註</Label>
                      <Textarea
                        value={editForm.warehouseRemark}
                        onChange={e =>
                          setEditForm(f => ({
                            ...f,
                            warehouseRemark: e.target.value,
                          }))
                        }
                      />
                    </div>
                    {editForm.status === "EXCEPTION" && (
                      <div>
                        <Label>異常說明</Label>
                        <Textarea
                          value={editForm.exceptionNote}
                          onChange={e =>
                            setEditForm(f => ({
                              ...f,
                              exceptionNote: e.target.value,
                            }))
                          }
                        />
                      </div>
                    )}
                  </fieldset>
                )}
                {editItem &&
                  !isActiveClaim(editItem) &&
                  editForm.status === "PENDING_INFO" && (
                    <PendingInformationPanel
                      key={`pending-info:${editItem.id}:${editItem.claimInfoRevision}`}
                      packageId={editItem.id}
                      expectedRevision={editItem.claimInfoRevision}
                      onLockChange={lockPendingInfo}
                      onCompleted={() => refreshClaimPanels(editItem.id)}
                    />
                  )}
                {editItem && isActiveClaim(editItem) && (
                  <>
                    <p role="status" className="text-sm">
                      <UiText
                        id="copy.2a0b232d404da9d589f7"
                        fallback={
                          "活動認領案件不可使用通用貨態更新。請先保存商品／照片證據，再以最新案件版本逐筆審核；待補件與待審核不可直接打包。"
                        }
                      />
                    </p>
                    <ActiveClaimEditPanel
                      key={`edit:${editItem.id}:${editItem.claimInfoRevision}:${claimPanelGeneration}`}
                      packageId={editItem.id}
                      onCompleted={() => refreshClaimPanels(editItem.id)}
                      onWorkspaceState={setClaimEditSafety}
                    />
                  </>
                )}
                <AdminActionBar
                  status={
                    updateMutation.isPending
                      ? "包裹儲存中"
                      : "本次儲存：包裹資料與入庫照片；認領及分箱各自確認"
                  }
                >
                  <Button
                    variant="destructive"
                    onClick={() => {
                      if (
                        !editItem.shipmentId &&
                        confirm(
                          `確定要刪除包裹 ${editItem.trackingNumber || "#" + editItem.id} 嗎？\n\n此操作無法復原。`
                        )
                      ) {
                        deletePackageMutation.mutate({ id: editItem.id });
                      } else if (editItem.shipmentId) {
                        toast.error("已加入集運單的包裹請先從集運單中移除");
                      }
                    }}
                    disabled={
                      recordSafety.blocked ||
                      deletePackageMutation.isPending ||
                      pendingInfoLocked
                    }
                  >
                    {deletePackageMutation.isPending && (
                      <Loader2 className="h-4 w-4 animate-spin mr-1" />
                    )}
                    刪除包裹
                  </Button>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={recordSafety.blocked}
                      onClick={() => setRecordWork("data")}
                    >
                      查看包裹資料
                    </Button>
                    {!isActiveClaim(editItem) &&
                      editForm.status !== "PENDING_INFO" && (
                        <Button
                          onClick={() => {
                            if (
                              pendingInfoLock.current ||
                              editForm.status === "PENDING_INFO"
                            )
                              return;
                            const data: any = {};
                            if (
                              editForm.trackingNumber !==
                              editItem.trackingNumber
                            )
                              data.trackingNumber = editForm.trackingNumber;
                            if (
                              editForm.productName !==
                              (editItem.productName ?? "")
                            )
                              data.productName = editForm.productName;
                            if (
                              parseInt(editForm.quantity) !==
                              (editItem.quantity ?? 1)
                            )
                              data.quantity = parseInt(editForm.quantity);
                            if (editForm.note !== (editItem.note ?? ""))
                              data.note = editForm.note;
                            if (
                              editForm.productUrl !==
                              (editItem.productUrl ?? "")
                            )
                              data.productUrl = editForm.productUrl;
                            if (
                              editForm.modelNumber !==
                              (editItem.modelNumber ?? "")
                            )
                              data.modelNumber = editForm.modelNumber;
                            if (editForm.spec !== (editItem.spec ?? ""))
                              data.spec = editForm.spec;
                            if (editForm.status !== editItem.status)
                              data.status = editForm.status;
                            if (
                              editForm.warehouseRemark !==
                              (editItem.warehouseRemark ?? "")
                            )
                              data.warehouseRemark = editForm.warehouseRemark;
                            if (
                              editForm.exceptionNote !==
                              (editItem.exceptionNote ?? "")
                            )
                              data.exceptionNote = editForm.exceptionNote;
                            // Always send warehouse images if changed
                            const origImages = editItem.warehouseImages ?? [];
                            if (
                              JSON.stringify(editWarehouseImages) !==
                              JSON.stringify(origImages)
                            )
                              data.warehouseImages = editWarehouseImages;
                            try {
                              if (
                                [
                                  "UNCLAIMED",
                                  "PENDING_INFO",
                                  "PENDING_REVIEW",
                                ].includes(editItem.status)
                              ) {
                                toast.error(
                                  "活動認領案件請使用專用指派／審核入口，避免過時內容覆寫。"
                                );
                                return;
                              }
                              updateMutation.mutate(
                                isReceiveStatus(data.status)
                                  ? warehousePayload(
                                      { id: editItem.id, ...data },
                                      [editItem]
                                    )
                                  : { id: editItem.id, ...data }
                              );
                            } catch (failure) {
                              toast.error(
                                failure instanceof Error
                                  ? failure.message
                                  : "請確認實際作業倉庫"
                              );
                            }
                          }}
                          disabled={
                            recordSafety.blocked ||
                            updateMutation.isPending ||
                            (editForm.status !== editItem?.status &&
                              isReceiveStatus(editForm.status) &&
                              !!warehouseBlock(editItem ? [editItem] : []))
                          }
                        >
                          {updateMutation.isPending && (
                            <Loader2 className="h-4 w-4 animate-spin mr-1" />
                          )}
                          儲存包裹
                        </Button>
                      )}
                  </div>
                </AdminActionBar>
              </>
            }
            boxes={
              <BoxManagement
                packageId={boxPkg.id}
                billingCategory={boxPkg.billingCategory ?? undefined}
                status={boxPkg.status}
                claimReviewStatus={boxPkg.claimReviewStatus}
                onBusyChange={setBoxBusy}
                onWorkspaceState={setBoxSafety}
                onUpdate={() => {
                  void listRead.reload();
                  void utils.admin.packages.list.invalidate();
                }}
              />
            }
            photos={
              <>
                <PackagePhotoGroups item={viewItem} />
                {!isActiveClaim(editItem) && (
                  <fieldset disabled={recordSafety.blocked}>
                    {" "}
                    <div>
                      <Label className="flex items-center gap-1.5">
                        <ImageIcon className="h-4 w-4 text-primary" />
                        入庫照片
                      </Label>
                      <p className="text-xs text-muted-foreground mb-2">
                        <UiText
                          id="copy.83e478c27cb9354a6424"
                          fallback={
                            "拍照上傳包裹入庫照片，客戶可在「我的包裹」中查看"
                          }
                        />
                      </p>
                      <ImageUpload
                        value={editWarehouseImages}
                        onChange={setEditWarehouseImages}
                        maxFiles={5}
                      />
                    </div>
                  </fieldset>
                )}
                <AdminActionBar>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setRecordWork("edit")}
                  >
                    前往編輯包裹確認照片並儲存
                  </Button>
                </AdminActionBar>
              </>
            }
            claim={
              <>
                {" "}
                {editItem && (
                  <div className="space-y-3">
                    <h3 className="font-medium">
                      {editItem.status === "PENDING_REVIEW"
                        ? "計費審核與貨態"
                        : "指派包裹給會員"}
                    </h3>
                    {editItem.status === "PENDING_INFO" ? (
                      <p role="status" className="text-sm">
                        <UiText
                          id="copy.77f7705723e52e346bb3"
                          fallback={
                            "已歸戶，等待會員補件；此階段只能安全修改證據，尚不可核准貨態或再次指派會員。"
                          }
                        />
                      </p>
                    ) : (
                      <ClaimActionPanel
                        key={`action:${editItem.id}:${editItem.status}:${editItem.claimInfoRevision}:${claimPanelGeneration}`}
                        packageId={editItem.id}
                        mode={
                          editItem.status === "PENDING_REVIEW"
                            ? "review"
                            : "assign"
                        }
                        onCompleted={() => refreshClaimPanels(editItem.id)}
                        onWorkspaceState={setClaimActionSafety}
                      />
                    )}
                  </div>
                )}
              </>
            }
            history={<ClaimHistoryPanel packageId={viewItem.id} />}
            exception={
              <WarehouseExceptionPanel
                packageId={viewItem.id}
                observedWarehouseId={selectedWarehouseId}
              />
            }
          />
        </AdminRecordShell>
      )}

      {/* ─── Batch Update Status Dialog ─── */}
      <Dialog open={batchStatusOpen} onOpenChange={setBatchStatusOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>批量更新狀態</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              將選取的 {selectedIds.size} 個包裹核對後更新狀態：
            </p>
            <p role="status" className="text-sm">
              <UiText
                id="copy.d9cfcee33a050404e1bb"
                fallback={
                  "活動認領案件不會批量變更貨態，會保留選取供逐筆計費審核；其餘合法包裹照常處理。"
                }
              />
            </p>
            {!!batchClaimSkipped.length && (
              <p role="status" className="text-sm">
                需逐筆處理的活動案件：{batchClaimSkipped.join("、")}
                <UiText
                  id="copy.2521b67cbb0ec526abfd"
                  fallback={"。請開啟各案件完成計費審核。"}
                />
              </p>
            )}
            <Select value={batchStatus} onValueChange={setBatchStatus}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(STATUS_MAP)
                  .filter(
                    ([key]) =>
                      ![
                        "ARRIVED",
                        "UNCLAIMED",
                        "PENDING_INFO",
                        "PENDING_REVIEW",
                      ].includes(key)
                  )
                  .map(([key, { label }]) => (
                    <SelectItem key={key} value={key}>
                      {label}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            {isReceiveStatus(batchStatus) && (
              <>
                {warehouseControls("package-batch-receive-warehouse")}
                <p className="text-sm leading-6 text-muted-foreground">
                  <UiText
                    id="copy.4a811d6e838fbc7a6452"
                    fallback={
                      "批次入庫會重新讀取每個 packageId 的所屬倉庫；跨倉、legacy 混合或多倉 legacy 必須先分開處理。"
                    }
                  />
                  <a
                    href="/admin/warehouses"
                    className="text-primary underline"
                  >
                    <UiText
                      id="copy.bade6d11ffd14fa5b43f"
                      fallback={"管理員確認並指派 legacy 倉庫"}
                    />
                  </a>
                </p>
              </>
            )}
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">取消</Button>
            </DialogClose>
            <Button
              onClick={async () => {
                setBatchWarehouseChecking(true);
                try {
                  // Selection may span pages: always preflight every id, for every target status.
                  const rows: any[] = [];
                  for (const id of Array.from(selectedIds)) {
                    const row = await utils.admin.packages.getById.fetch(
                      { id },
                      { staleTime: 0, retry: false }
                    );
                    if (!waCurrent()) return;
                    if (row?.id !== id)
                      throw new Error("案件資料不符，請重新讀取");
                    rows.push(row);
                  }
                  const active = rows.filter(isActiveClaim).map(row => row.id);
                  const legal = rows.filter(row => !isActiveClaim(row));
                  setBatchClaimSkipped(active);
                  if (active.length)
                    toast.info(
                      `${active.length} 個活動認領案件保留逐筆計費審核，不批量改貨態`
                    );
                  if (!legal.length) return;
                  const payload = {
                    ids: legal.map(row => row.id),
                    status: batchStatus,
                  };
                  batchUpdateMutation.mutate(
                    isReceiveStatus(batchStatus)
                      ? warehousePayload(payload, legal)
                      : payload
                  );
                } catch (failure) {
                  if (waCurrent())
                    toast.error(
                      failure instanceof Error
                        ? failure.message
                        : "包裹資料讀取失敗，請重試"
                    );
                } finally {
                  if (waCurrent()) setBatchWarehouseChecking(false);
                }
              }}
              disabled={
                batchUpdateMutation.isPending ||
                batchWarehouseChecking ||
                (isReceiveStatus(batchStatus) && !warehouseReady)
              }
            >
              {batchUpdateMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              )}
              {batchWarehouseChecking ? "核對包裹倉庫中…" : "確認更新"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Batch Delete Dialog ─── */}
      <Dialog open={batchDeleteOpen} onOpenChange={setBatchDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>批量刪除包裹</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm">
              確定要刪除選取的 <strong>{selectedIds.size}</strong> 個包裹嗎？
            </p>
            <p className="text-sm text-destructive">
              <UiText
                id="copy.b151320a8f2b4f219423"
                fallback={"此操作無法復原。已加入集運單的包裹將被跳過。"}
              />
            </p>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">取消</Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() =>
                batchDeleteMutation.mutate({ ids: Array.from(selectedIds) })
              }
              disabled={batchDeleteMutation.isPending}
            >
              {batchDeleteMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              )}
              確認刪除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Box Management Component (self-managed state) ───
export { BoxManagement };
function BoxManagement({
  packageId,
  billingCategory,
  status,
  claimReviewStatus,
  onUpdate,
  onBusyChange,
  onWorkspaceState,
}: {
  packageId: number;
  billingCategory?: string;
  status?: string;
  claimReviewStatus?: string | null;
  onUpdate: () => void;
  onBusyChange?: (busy: boolean) => void;
  onWorkspaceState?: (state: PackageWorkspaceSafety) => void;
}) {
  const waCurrent = useWACurrent();
  const utils = trpc.useUtils();
  const boxesRead = trpc.packageBoxes.list.useQuery(
    { packageId },
    { retry: false, refetchOnWindowFocus: false }
  );
  const summaryRead = trpc.packageBoxes.summary.useQuery(
    { packageId },
    { retry: false, refetchOnWindowFocus: false }
  );
  const { data: boxes, isLoading } = boxesRead;
  const { data: summary } = summaryRead;

  const observedStatus = summary?.packageStatus ?? status;
  const observedReview = summary?.claimReviewStatus ?? claimReviewStatus;
  const pendingReview =
    !observedStatus ||
    !summary?.billingCategory ||
    summary.billingCategory === "pending_review" ||
    ["PENDING_INFO", "PENDING_REVIEW"].includes(observedStatus) ||
    ["pending_info", "pending_review", "rejected"].includes(
      observedReview ?? ""
    );
  const nextBoxNumber =
    Math.max(0, ...(boxes ?? []).map(box => box.boxNumber)) + 1;
  // Dynamic category map from DB (synced with AdminRates)
  const categoryRead = trpc.calculator.config.useQuery(undefined, {
    retry: false,
  });
  const calcConfig = categoryRead.data;
  const CATEGORY_MAP = useMemo<Record<string, string>>(() => {
    const cats = calcConfig?.rates?.categories as
      | Record<string, { name: string }>
      | undefined;
    return cats
      ? Object.fromEntries(
          Object.entries(cats)
            .filter(
              ([key, value]) =>
                key.length <= 32 &&
                key !== "pending_review" &&
                typeof value?.name === "string" &&
                value.name.trim()
            )
            .map(([key, value]) => [key, value.name])
        )
      : {};
  }, [calcConfig]);
  const categoriesReady =
    !categoryRead.isFetching &&
    !categoryRead.isError &&
    Object.keys(CATEGORY_MAP).length > 0;
  const canEditCategory =
    (summary as typeof summary & { canEditBillingCategory?: boolean })
      ?.canEditBillingCategory === true;
  const validCategory = (value: string) =>
    value === "pending_review" || Object.hasOwn(CATEGORY_MAP, value);

  // ─── Local state ───
  type BoxFormState = {
    length: string;
    width: string;
    height: string;
    weight: string;
    type: string;
    remark: string;
  };
  // 預設 type 繼承包裹的 billingCategory，確保新增分箱計費類別一致
  const emptyBoxForm: BoxFormState = {
    length: "",
    width: "",
    height: "",
    weight: "",
    type:
      summary?.billingCategory &&
      Object.hasOwn(CATEGORY_MAP, summary.billingCategory)
        ? summary.billingCategory
        : "pending_review",
    remark: "",
  };
  const [showAddBox, setShowAddBox] = useState(false);
  const [newBox, setNewBox] = useState<BoxFormState>(emptyBoxForm);
  const [newBoxImages, setNewBoxImages] = useState<string[]>([]);
  const [editingBoxId, setEditingBoxId] = useState<number | null>(null);
  const [editBox, setEditBox] = useState<BoxFormState>(emptyBoxForm);
  const [quantity, setQuantity] = useState("1");
  const [busy, setBusy] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const [operationMessage, setOperationMessage] = useState("");
  const [packageCategory, setPackageCategory] = useState("pending_review");
  const [changingPackageCategory, setChangingPackageCategory] = useState(false);
  const flight = useRef(false);
  const subject = useRef(packageId);
  subject.current = packageId;
  const generation = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    ++generation.current;
    setShowAddBox(false);
    setEditingBoxId(null);
    setQuantity("1");
    setNewBox(emptyBoxForm);
    setNewBoxImages([]);
    setBusy(false);
    setReadOnly(false);
    setOperationMessage("");
    setChangingPackageCategory(false);
    setPackageCategory("pending_review");
    return () => {
      alive.current = false;
      ++generation.current;
    };
  }, [packageId]);
  const current = (id: number, ticket: number) =>
    alive.current &&
    waCurrent() &&
    subject.current === id &&
    generation.current === ticket;
  const existingCount = summary?.totalBoxes ?? boxes?.length ?? 0;
  const remaining = Math.max(0, 200 - existingCount);
  const revision = summary?.claimInfoRevision;
  const readsReady =
    !!boxes &&
    !!summary &&
    !boxesRead.error &&
    !summaryRead.error &&
    !boxesRead.isFetching &&
    !summaryRead.isFetching &&
    Number.isSafeInteger(revision) &&
    Number(revision) >= 0 &&
    existingCount === boxes.length;
  const newBoxError = !intakeInteger(quantity, remaining)
    ? `新增箱數需為 1–${remaining} 的整數，不可留空或輸入小數。`
    : intakeMeasurementsError(newBox);
  const controlsDisabled = busy || readOnly || !readsReady;
  const editingOriginal = boxes?.find(box => box.id === editingBoxId);
  const boxDirty =
    (showAddBox &&
      (quantity !== "1" ||
        newBoxImages.length > 0 ||
        Object.entries(newBox).some(
          ([key, value]) => value !== emptyBoxForm[key as keyof BoxFormState]
        ))) ||
    (!!editingOriginal &&
      Object.entries(editBox).some(([key, value]) => {
        const original = editingOriginal[key as keyof typeof editingOriginal];
        return (
          value !== String(original ?? (key === "type" ? "pending_review" : ""))
        );
      })) ||
    (changingPackageCategory &&
      packageCategory !== (summary?.billingCategory || "pending_review"));
  useEffect(() => {
    onWorkspaceState?.({ dirty: boxDirty, blocked: busy || readOnly });
  }, [boxDirty, busy, readOnly, onWorkspaceState]);

  const readLatest = async () => {
    if (flight.current || !waCurrent()) return;
    const id = packageId,
      ticket = generation.current;
    flight.current = true;
    setBusy(true);
    onBusyChange?.(true);
    try {
      const results = await Promise.all([
        boxesRead.refetch(),
        summaryRead.refetch(),
      ]);
      if (!current(id, ticket)) return;
      if (results.some(result => result.error)) throw new Error("READ_FAILED");
      setOperationMessage(
        readOnly
          ? "已唯讀重新讀取；請核對最新箱號與箱數。原操作結果不可由箱數推定，請確認後關閉並重新開啟，不要盲目重送。"
          : "已重新讀取最新分箱資料。"
      );
    } catch {
      if (current(id, ticket))
        setOperationMessage("重新讀取失敗；請稍後唯讀重查，勿重送操作。");
    } finally {
      flight.current = false;
      if (current(id, ticket)) {
        setBusy(false);
        onBusyChange?.(false);
      }
    }
  };

  const createMutation = trpc.packageBoxes.create.useMutation({ retry: false });
  const updateMutation = trpc.packageBoxes.update.useMutation({ retry: false });
  const deleteMutation = trpc.packageBoxes.delete.useMutation({ retry: false });
  const runBoxOperation = async (
    write: () => Promise<unknown>,
    success: string
  ) => {
    if (flight.current || controlsDisabled || !waCurrent()) return;
    const id = packageId,
      ticket = generation.current;
    flight.current = true;
    setBusy(true);
    onBusyChange?.(true);
    setOperationMessage("");
    let saved = false;
    try {
      await write();
      saved = true;
      if (!current(id, ticket)) return;
      setShowAddBox(false);
      setEditingBoxId(null);
      setNewBox(emptyBoxForm);
      setNewBoxImages([]);
      setQuantity("1");
      setChangingPackageCategory(false);
      await Promise.all([
        utils.packageBoxes.list.invalidate({ packageId: id }),
        utils.packageBoxes.summary.invalidate({ packageId: id }),
        utils.admin.packages.getById.invalidate({ id }),
        utils.admin.packages.claimQueue.invalidate(),
      ]);
      if (!current(id, ticket)) return;
      const latest = await Promise.all([
        boxesRead.refetch(),
        summaryRead.refetch(),
      ]);
      if (!current(id, ticket)) return;
      if (latest.some(result => result.error))
        throw new Error("READ_FAILED_AFTER_SAVE");
      toast.success(success);
      onUpdate();
    } catch (failure) {
      if (!current(id, ticket)) return;
      setReadOnly(true);
      setOperationMessage(
        saved
          ? "操作已保存，但最新分箱資料未讀取成功；請唯讀重新讀取，勿重送。"
          : intakeFailureCode(failure) === "CONFLICT"
            ? "分箱資料已被其他作業更新；此表單已鎖定。請唯讀重新讀取、核對箱數後再開啟，勿盲目重送。"
            : `分箱操作結果尚未確認或未完成：${safeOperationError(failure)} 請唯讀重新讀取、核對原操作，勿重送。`
      );
    } finally {
      flight.current = false;
      if (current(id, ticket)) {
        setBusy(false);
        onBusyChange?.(false);
      }
    }
  };

  const handleAddBox = () => {
    if (
      newBoxError ||
      controlsDisabled ||
      flight.current ||
      (canEditCategory && (!categoriesReady || !validCategory(newBox.type)))
    )
      return;
    const payload = {
      packageId,
      quantity: Number(quantity),
      expectedRevision: revision!,
      length: newBox.length.trim() ? Number(newBox.length) : undefined,
      width: newBox.width.trim() ? Number(newBox.width) : undefined,
      height: newBox.height.trim() ? Number(newBox.height) : undefined,
      weight: Number(newBox.weight),
      ...(canEditCategory ? { type: newBox.type } : {}),
      remark: newBox.remark || undefined,
      warehouseImages: newBoxImages.length > 0 ? [...newBoxImages] : undefined,
    };
    void runBoxOperation(async () => {
      const result = await createMutation.mutateAsync(payload);
      if (!result || !Number.isSafeInteger(result.id) || result.id <= 0)
        throw new Error("BOX_RESULT_UNCONFIRMED");
      return result;
    }, `已新增 ${payload.quantity} 箱相同尺寸分箱`);
  };

  const handleStartEdit = (box: any) => {
    if (controlsDisabled || flight.current) return;
    setEditingBoxId(box.id);
    setShowAddBox(false);
    setEditBox({
      length: box.length != null ? String(box.length) : "",
      width: box.width != null ? String(box.width) : "",
      height: box.height != null ? String(box.height) : "",
      weight: box.weight != null ? String(box.weight) : "",
      type: box.type || "pending_review",
      remark: box.remark || "",
    });
  };

  const handleSaveEdit = (boxId: number) => {
    if (controlsDisabled || flight.current) return;
    const invalid = intakeMeasurementsError(editBox, false);
    if (invalid) {
      setOperationMessage(invalid);
      return;
    }
    if (
      canEditCategory &&
      editBox.type !== boxes?.find(box => box.id === boxId)?.type &&
      (!categoriesReady || !validCategory(editBox.type))
    ) {
      setOperationMessage("計價類別尚未確認，請重新讀取費率設定。");
      return;
    }
    const payload = {
      id: boxId,
      packageId,
      length: editBox.length ? parseFloat(editBox.length) : null,
      width: editBox.width ? parseFloat(editBox.width) : null,
      height: editBox.height ? parseFloat(editBox.height) : null,
      weight: editBox.weight ? parseFloat(editBox.weight) : null,
      expectedRevision: revision!,
      ...(canEditCategory &&
      editBox.type !== boxes?.find(box => box.id === boxId)?.type
        ? { type: editBox.type }
        : {}),
      remark: editBox.remark || undefined,
    };
    void runBoxOperation(async () => {
      const result = await updateMutation.mutateAsync(payload);
      if (!result?.success) throw new Error("BOX_RESULT_UNCONFIRMED");
      return result;
    }, "分箱已更新");
  };

  if (isLoading)
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );

  return (
    <div className="min-w-0 space-y-4 break-words [overflow-wrap:anywhere] [&_input]:min-w-0 [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:h-auto [&_button]:min-h-11 [&_button]:py-2">
      {operationMessage && (
        <p role="alert" className="rounded-lg border p-3 text-sm leading-6">
          {operationMessage}
        </p>
      )}
      {(!readsReady || readOnly) && (
        <div className="space-y-2">
          <p className="text-sm">
            分箱與版本資料未確認，或本次結果待核對；目前不可修改。
          </p>
          <Button variant="outline" disabled={busy} onClick={readLatest}>
            唯讀重新讀取分箱
          </Button>
        </div>
      )}
      {pendingReview && (
        <p
          role="status"
          className="rounded-lg border bg-amber-50 p-3 text-sm text-amber-900"
        >
          <UiText
            id="copy.e4a630cf2e7efcd5305c"
            fallback={
              "待補件／待審核：管理員可先選定分箱計價類別；包裹仍須完成補件與審核，才可付款或申請集運。"
            }
          />
        </p>
      )}
      {readsReady && !canEditCategory && (
        <p role="status" className="text-sm">
          目前帳號可處理分箱量測；調整計價類別需有包裹管理權限的人員操作。
        </p>
      )}
      {canEditCategory && !categoriesReady && (
        <div className="space-y-2">
          <p role="alert" className="text-sm">
            <UiText
              id="copy.f6076eb2c594d6224228"
              fallback={"費率設定尚未確認，暫不可選定新類別。"}
            />
          </p>
          <Button
            variant="outline"
            disabled={busy || categoryRead.isFetching}
            onClick={() => categoryRead.refetch()}
          >
            重新讀取計價類別
          </Button>
        </div>
      )}
      {canEditCategory && (
        <section
          className="rounded-lg border p-3 space-y-3"
          aria-label="包裹計價類別調整"
        >
          <p className="text-sm">
            <UiText
              id="copy.c9fe700da4e2301534e3"
              fallback={
                "單箱可在下方編輯類別。若全部分箱使用同一類別，可一次調整整個包裹；已核定費用不會重新計算。"
              }
            />
          </p>
          {!changingPackageCategory ? (
            <Button
              variant="outline"
              disabled={controlsDisabled || !categoriesReady}
              onClick={() => {
                setPackageCategory(
                  summary?.billingCategory &&
                    Object.hasOwn(CATEGORY_MAP, summary.billingCategory)
                    ? summary.billingCategory
                    : "pending_review"
                );
                setChangingPackageCategory(true);
              }}
            >
              調整整個包裹計價類別
            </Button>
          ) : (
            <>
              <Label>全部分箱使用的計價類別</Label>
              <Select
                value={packageCategory}
                disabled={controlsDisabled || !categoriesReady}
                onValueChange={setPackageCategory}
              >
                <SelectTrigger
                  aria-label="整個包裹計價類別"
                  className="w-full min-w-0 h-auto min-h-11 data-[size=default]:h-auto [&>[data-slot=select-value]]:block [&>[data-slot=select-value]]:min-w-0 [&>[data-slot=select-value]]:flex-1 [&>[data-slot=select-value]]:line-clamp-none [&>[data-slot=select-value]]:whitespace-normal [&>[data-slot=select-value]]:break-words [&>[data-slot=select-value]]:text-left"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending_review">待審核／未核價</SelectItem>
                  {Object.entries(CATEGORY_MAP).map(([key, label]) => (
                    <SelectItem key={key} value={key}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p role="status" className="text-sm">
                確認後將更新包裹及目前 {existingCount}
                <UiText
                  id="copy.c40a8c6c7d3c61d42dc9"
                  fallback={"箱的類別；不改貨態、審核結果或既有費用。"}
                />
              </p>
              <AdminActionBar>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setChangingPackageCategory(false)}
                >
                  取消類別調整
                </Button>
                <Button
                  disabled={
                    controlsDisabled ||
                    !categoriesReady ||
                    packageCategory === "pending_review" ||
                    !validCategory(packageCategory)
                  }
                  onClick={() => {
                    if (
                      !canEditCategory ||
                      !categoriesReady ||
                      packageCategory === "pending_review" ||
                      !validCategory(packageCategory)
                    )
                      return;
                    const payload = {
                      id: packageId,
                      billingCategory: packageCategory,
                      expectedRevision: revision!,
                    };
                    void runBoxOperation(async () => {
                      const result =
                        await utils.client.admin.packages.update.mutate(
                          payload
                        );
                      if (!result?.success)
                        throw new Error("CATEGORY_RESULT_UNCONFIRMED");
                    }, "包裹與分箱計價類別已保存");
                  }}
                >
                  確認更新全部分箱類別
                </Button>
              </AdminActionBar>
            </>
          )}
        </section>
      )}
      {summary && summary.totalBoxes > 0 && (
        <Card className="bg-muted/50">
          <CardContent className="p-4">
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-4 text-center">
              <div>
                <p className="text-2xl font-bold">{summary.totalBoxes}</p>
                <p className="text-xs text-muted-foreground">總分箱數</p>
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {summary.totalWeight.toFixed(1)}
                </p>
                <p className="text-xs text-muted-foreground">總重量 (kg)</p>
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {summary.totalCbm.toFixed(4)}
                </p>
                <p className="text-xs text-muted-foreground">總材積 (CBM)</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {boxes && boxes.length > 0 ? (
        <div className="space-y-2">
          {boxes.map((box: any) => (
            <Card
              key={box.id}
              className={`border transition-colors ${editingBoxId === box.id ? "border-primary/50 bg-primary/5" : ""}`}
            >
              <CardContent className="p-3">
                {editingBoxId === box.id ? (
                  // ─── Inline Edit Form ───
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <p className="font-medium text-sm">
                        編輯分箱 #{box.boxNumber}
                      </p>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        disabled={busy}
                        onClick={() => setEditingBoxId(null)}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <fieldset
                      disabled={controlsDisabled}
                      className="min-w-0 space-y-3"
                    >
                      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
                        <div>
                          <Label className="text-xs">長 (cm)</Label>
                          <Input
                            type="number"
                            placeholder="長"
                            value={editBox.length}
                            onChange={e =>
                              setEditBox(p => ({
                                ...p,
                                length: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div>
                          <Label className="text-xs">寬 (cm)</Label>
                          <Input
                            type="number"
                            placeholder="寬"
                            value={editBox.width}
                            onChange={e =>
                              setEditBox(p => ({ ...p, width: e.target.value }))
                            }
                          />
                        </div>
                        <div>
                          <Label className="text-xs">高 (cm)</Label>
                          <Input
                            type="number"
                            placeholder="高"
                            value={editBox.height}
                            onChange={e =>
                              setEditBox(p => ({
                                ...p,
                                height: e.target.value,
                              }))
                            }
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
                        <div>
                          <Label className="text-sm">每箱重量 (kg)</Label>
                          <Input
                            type="number"
                            placeholder="重量"
                            value={editBox.weight}
                            onChange={e =>
                              setEditBox(p => ({
                                ...p,
                                weight: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div>
                          <Label className="text-xs">計價類別</Label>
                          <Select
                            disabled={
                              !canEditCategory ||
                              !categoriesReady ||
                              controlsDisabled
                            }
                            value={editBox.type || "pending_review"}
                            onValueChange={v =>
                              setEditBox(p => ({ ...p, type: v }))
                            }
                          >
                            <SelectTrigger className="min-w-0 w-full min-h-9 h-auto data-[size=default]:h-auto [&>[data-slot=select-value]]:block [&>[data-slot=select-value]]:min-w-0 [&>[data-slot=select-value]]:flex-1 [&>[data-slot=select-value]]:line-clamp-none [&>[data-slot=select-value]]:whitespace-normal [&>[data-slot=select-value]]:break-words [&>[data-slot=select-value]]:text-left">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="pending_review">
                                待審核／未核價
                              </SelectItem>
                              {editBox.type !== "pending_review" &&
                                !Object.hasOwn(CATEGORY_MAP, editBox.type) && (
                                  <SelectItem value={editBox.type} disabled>
                                    原類別（請重新選擇）
                                  </SelectItem>
                                )}
                              {Object.entries(CATEGORY_MAP).map(
                                ([key, label]) => (
                                  <SelectItem key={key} value={key}>
                                    {label}
                                  </SelectItem>
                                )
                              )}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label className="text-xs">備註</Label>
                          <Input
                            placeholder="選填"
                            value={editBox.remark}
                            onChange={e =>
                              setEditBox(p => ({
                                ...p,
                                remark: e.target.value,
                              }))
                            }
                          />
                        </div>
                      </div>
                    </fieldset>
                    {!!intakeMeasurementsError(editBox, false) && (
                      <p role="alert" className="text-sm text-destructive">
                        {intakeMeasurementsError(editBox, false)}
                      </p>
                    )}
                    <AdminActionBar>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => setEditingBoxId(null)}
                      >
                        取消
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleSaveEdit(box.id)}
                        disabled={
                          controlsDisabled ||
                          !!intakeMeasurementsError(editBox, false)
                        }
                      >
                        {busy && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                        )}
                        儲存
                      </Button>
                    </AdminActionBar>
                  </div>
                ) : (
                  // ─── Display Mode ───
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-3">
                        <Badge variant="outline" className="font-mono">
                          #{box.boxNumber}
                        </Badge>
                        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
                          <Badge variant="secondary" className="text-[10px]">
                            {!box.type || box.type === "pending_review"
                              ? "待審核／未核價"
                              : CATEGORY_MAP[box.type as string] ||
                                "原類別（請確認費率設定）"}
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
                            <span className="text-xs">
                              {box.cbm.toFixed(4)} CBM
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-h-11 gap-1 text-muted-foreground hover:text-foreground"
                          aria-label={`編輯分箱 #${box.boxNumber}`}
                          disabled={controlsDisabled}
                          onClick={() => handleStartEdit(box)}
                        >
                          <Edit className="h-3.5 w-3.5" />
                          編輯分箱
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-h-11 gap-1 text-destructive"
                          aria-label={`刪除分箱 #${box.boxNumber}`}
                          disabled={controlsDisabled}
                          onClick={() => {
                            if (
                              !controlsDisabled &&
                              !flight.current &&
                              confirm(`確定刪除分箱 #${box.boxNumber}？`)
                            ) {
                              const payload = { id: box.id, packageId };
                              void runBoxOperation(async () => {
                                const result =
                                  await deleteMutation.mutateAsync(payload);
                                if (!result?.success)
                                  throw new Error("BOX_RESULT_UNCONFIRMED");
                                return result;
                              }, "分箱已刪除");
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          刪除分箱
                        </Button>
                      </div>
                    </div>
                    {box.remark && (
                      <p className="text-xs text-muted-foreground mt-1">
                        備註：{box.remark}
                      </p>
                    )}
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
            <p className="font-medium text-sm">批量新增相同尺寸分箱</p>
            <fieldset disabled={controlsDisabled} className="min-w-0 space-y-3">
              <div>
                <Label htmlFor={`box-quantity-${packageId}`}>
                  <UiText
                    id="copy.1ecca010dd5df2390f1e"
                    fallback={"新增箱數（整數，最多剩餘 "}
                  />
                  {remaining} 箱）
                </Label>
                <Input
                  id={`box-quantity-${packageId}`}
                  aria-label="相同尺寸新增箱數"
                  type="number"
                  min="1"
                  max={remaining}
                  step="1"
                  value={quantity}
                  onChange={e => setQuantity(e.target.value)}
                />
              </div>
              <p role="status" className="text-sm leading-6">
                {intakeInteger(quantity, remaining)
                  ? `一次送出新增 ${Number(quantity)} 箱；預計新增箱號 #${nextBoxNumber}–#${nextBoxNumber + Number(quantity) - 1}；總箱數 ${existingCount} → ${existingCount + Number(quantity)}（上限 200）。每箱皆為獨立分箱，使用相同尺寸及每箱重量。`
                  : `請輸入有效整數箱數；目前 ${existingCount} 箱，上限 200 箱。`}
              </p>
              {newBoxError && (
                <p role="alert" className="text-sm text-destructive">
                  {newBoxError}
                </p>
              )}
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
                <div>
                  <Label className="text-xs">長 (cm)</Label>
                  <Input
                    type="number"
                    placeholder="長"
                    value={newBox.length}
                    onChange={e =>
                      setNewBox(p => ({ ...p, length: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <Label className="text-xs">寬 (cm)</Label>
                  <Input
                    type="number"
                    placeholder="寬"
                    value={newBox.width}
                    onChange={e =>
                      setNewBox(p => ({ ...p, width: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <Label className="text-xs">高 (cm)</Label>
                  <Input
                    type="number"
                    placeholder="高"
                    value={newBox.height}
                    onChange={e =>
                      setNewBox(p => ({ ...p, height: e.target.value }))
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
                <div>
                  <Label className="text-sm">
                    <UiText
                      id="copy.19493b400171eaacdb37"
                      fallback={"每箱重量 (kg)，不是總重量"}
                    />
                  </Label>
                  <Input
                    type="number"
                    placeholder="重量"
                    value={newBox.weight}
                    onChange={e =>
                      setNewBox(p => ({ ...p, weight: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <Label className="text-xs">計價類別</Label>
                  <Select
                    disabled={
                      !canEditCategory || !categoriesReady || controlsDisabled
                    }
                    value={newBox.type || "pending_review"}
                    onValueChange={v => setNewBox(p => ({ ...p, type: v }))}
                  >
                    <SelectTrigger className="min-w-0 w-full min-h-9 h-auto data-[size=default]:h-auto [&>[data-slot=select-value]]:block [&>[data-slot=select-value]]:min-w-0 [&>[data-slot=select-value]]:flex-1 [&>[data-slot=select-value]]:line-clamp-none [&>[data-slot=select-value]]:whitespace-normal [&>[data-slot=select-value]]:break-words [&>[data-slot=select-value]]:text-left">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending_review">
                        待審核／未核價
                      </SelectItem>
                      {Object.entries(CATEGORY_MAP).map(([key, label]) => (
                        <SelectItem key={key} value={key}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">備註</Label>
                  <Input
                    placeholder="選填"
                    value={newBox.remark}
                    onChange={e =>
                      setNewBox(p => ({ ...p, remark: e.target.value }))
                    }
                  />
                </div>
              </div>
              {/* 入庫照片上傳 */}
              <div>
                <Label className="text-xs">入庫照片（選填）</Label>
                <div className="mt-1">
                  <ImageUpload
                    value={newBoxImages}
                    onChange={setNewBoxImages}
                    maxFiles={8}
                    label="上傳入庫照片"
                  />
                </div>
              </div>
            </fieldset>
            <AdminActionBar>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setShowAddBox(false);
                  setNewBoxImages([]);
                  setNewBox(emptyBoxForm);
                  setQuantity("1");
                }}
              >
                取消
              </Button>
              <Button
                size="sm"
                onClick={handleAddBox}
                disabled={
                  controlsDisabled ||
                  !!newBoxError ||
                  (canEditCategory &&
                    (!categoriesReady || !validCategory(newBox.type)))
                }
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
                新增
              </Button>
            </AdminActionBar>
          </CardContent>
        </Card>
      ) : (
        <Button
          variant="outline"
          className="w-full border-dashed"
          disabled={controlsDisabled || remaining === 0}
          onClick={() => {
            if (flight.current) return;
            setShowAddBox(true);
            setEditingBoxId(null);
            setQuantity("1");
            setNewBox(emptyBoxForm);
          }}
        >
          <Plus className="h-4 w-4 mr-1" />
          新增分箱
        </Button>
      )}
    </div>
  );
}
