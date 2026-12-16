import { UiText } from "@/components/UiText";
import { formatMoney } from "@/lib/money";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { importRemoteDeliveryDraft } from "./remoteDeliveryImport";
import {
  applySeaExpressPreset,
  buildAdminCategoryUpdate,
  buildAdminSeaExpressUpdate,
  initializeAdminSeaExpressRates,
  SEA_EXPRESS_CONFIRMED_PRESET,
  type AdminCategoryForm,
  type AdminSeaExpressRates,
} from "./seaExpressAdmin";
import type { SeaCategoryRate } from "@shared/seaExpress";
import {
  SeaExpressAdminSettings,
  SeaExpressRuleEditor,
} from "./SeaExpressAdminSettings";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DollarSign,
  Save,
  Loader2,
  Info,
  Plus,
  Trash2,
  MapPin,
  Ship,
  Settings2,
  Weight,
  Ruler,
  Pencil,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Package,
  Search,
  Mountain,
  CheckCircle2,
  Zap,
} from "lucide-react";
import { RemoteAreaBadge } from "@/components/RemoteAreaBadge";
import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import {
  AdminActionBar,
  AdminRecordShell,
  AdminRuleHelp,
  AdminWorkSections,
  useAdminLeaveGuard,
} from "@/components/admin/AdminWorkspaces";
import {
  RATE_WORKS,
  canSelectRateWork,
  rateDraftChanged,
  remoteAreaFormValue,
  type RateWork,
} from "@/components/admin/workspace-28-state";
import {
  REMOTE_DELIVERY_DISCLAIMER,
  isRemoteResultUsable,
} from "@shared/remoteDeliveryConfig";
import {
  createAdminSavedDetectionGuard,
  parseRemoteAreaZipCodes,
} from "./remoteDeliveryAdminAdapter";
import {
  applyRemoteAreaEdit,
  assertAddressRuleSaveSupported,
  buildRemoteAreaUpdate,
  createAddressRuleDrafts,
  createEmptyAddressRuleDraft,
  formatAdminRemotePrice,
  initializeRemoteAreaEditor,
  inspectRemoteAreaDraft,
  updateAddressRuleDraft,
  type AdminRemoteAreaItem as RemoteAreaItem,
  type AdminRemoteAreaEditorSnapshot as RemoteAreaEditorSnapshot,
  type AdminRemoteAddressRuleDraft,
} from "./remoteAddressRulesAdmin";

export default function AdminRates() {
  return (
    <AdminDashboardLayout>
      <AdminRatesContent />
    </AdminDashboardLayout>
  );
}

type CategoryRate = SeaCategoryRate;

interface OversizedTier {
  threshold: number;
  fee: number;
}

// ─── Preset color palette for category cards ───
const PRESET_COLORS: Record<
  string,
  {
    label: string;
    bg: string;
    text: string;
    border: string;
    dot: string;
    preview: string;
  }
> = {
  blue: {
    label: "藍色",
    bg: "bg-blue-50 dark:bg-blue-950/30",
    text: "text-blue-700 dark:text-blue-300",
    border: "border-blue-200 dark:border-blue-800",
    dot: "bg-blue-500",
    preview: "#3b82f6",
  },
  amber: {
    label: "琥珀黃",
    bg: "bg-amber-50 dark:bg-amber-950/30",
    text: "text-amber-700 dark:text-amber-300",
    border: "border-amber-200 dark:border-amber-800",
    dot: "bg-amber-500",
    preview: "#f59e0b",
  },
  purple: {
    label: "紫色",
    bg: "bg-purple-50 dark:bg-purple-950/30",
    text: "text-purple-700 dark:text-purple-300",
    border: "border-purple-200 dark:border-purple-800",
    dot: "bg-purple-500",
    preview: "#a855f7",
  },
  red: {
    label: "紅色",
    bg: "bg-red-50 dark:bg-red-950/30",
    text: "text-red-700 dark:text-red-300",
    border: "border-red-200 dark:border-red-800",
    dot: "bg-red-500",
    preview: "#ef4444",
  },
  emerald: {
    label: "綠色",
    bg: "bg-emerald-50 dark:bg-emerald-950/30",
    text: "text-emerald-700 dark:text-emerald-300",
    border: "border-emerald-200 dark:border-emerald-800",
    dot: "bg-emerald-500",
    preview: "#10b981",
  },
  rose: {
    label: "玫瑰",
    bg: "bg-rose-50 dark:bg-rose-950/30",
    text: "text-rose-700 dark:text-rose-300",
    border: "border-rose-200 dark:border-rose-800",
    dot: "bg-rose-500",
    preview: "#f43f5e",
  },
  cyan: {
    label: "青色",
    bg: "bg-cyan-50 dark:bg-cyan-950/30",
    text: "text-cyan-700 dark:text-cyan-300",
    border: "border-cyan-200 dark:border-cyan-800",
    dot: "bg-cyan-500",
    preview: "#06b6d4",
  },
  orange: {
    label: "橙色",
    bg: "bg-orange-50 dark:bg-orange-950/30",
    text: "text-orange-700 dark:text-orange-300",
    border: "border-orange-200 dark:border-orange-800",
    dot: "bg-orange-500",
    preview: "#f97316",
  },
  gray: {
    label: "灰色",
    bg: "bg-muted/40",
    text: "text-foreground",
    border: "border-border",
    dot: "bg-muted-foreground",
    preview: "#6b7280",
  },
};

// Default color assignments for legacy keys
const LEGACY_COLOR_MAP: Record<string, string> = {
  general: "blue",
  special_a: "amber",
  special_b: "purple",
  special_c: "red",
};

function getCategoryColor(key: string, cat: CategoryRate) {
  const colorKey = cat.color || LEGACY_COLOR_MAP[key] || "gray";
  return PRESET_COLORS[colorKey] || PRESET_COLORS.gray;
}

interface RatesConfig {
  categories: Record<string, CategoryRate>;
  constants: {
    VOLUME_DIVISOR: number;
    CBM_TO_CAI_FACTOR: number;
    MINIMUM_CHARGE: number;
    OVERWEIGHT_LIMIT: number;
    OVERWEIGHT_FEE: number;
    OVERSIZED_TIERS: OversizedTier[];
    OVERSIZED_STEP_CM: number;
    OVERSIZED_STEP_FEE: number;
  };
  categoryOrder?: string[];
}

function AdminRatesContent() {
  const utils = trpc.useUtils();
  const [activeWork, setActiveWork] = useState<RateWork>("categories");
  const [savedRates, setSavedRates] = useState<string | null>(null);
  const [savedSeaExpress, setSavedSeaExpress] = useState<string | null>(null);
  const [ratesSaveError, setRatesSaveError] = useState<string | null>(null);
  const [ratesSaved, setRatesSaved] = useState(false);
  const [seaExpressSaveError, setSeaExpressSaveError] = useState<string | null>(
    null
  );
  const [seaExpressSaved, setSeaExpressSaved] = useState(false);
  const [categoryInitial, setCategoryInitial] = useState<string | null>(null);
  const [areaInitial, setAreaInitial] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [areaError, setAreaError] = useState<string | null>(null);
  const [categorySearch, setCategorySearch] = useState("");
  const [areaSearch, setAreaSearch] = useState("");
  const { data: configData, isLoading } = trpc.calculator.config.useQuery();
  const updateSeaFreightMutation =
    trpc.calculator.updateSeaFreightRates.useMutation({
      onSuccess: (_result, variables) => {
        setSavedRates(JSON.stringify(variables));
        setRatesSaveError(null);
        setRatesSaved(true);
        toast.success("海運費率與附加費規則已儲存");
        utils.calculator.config.invalidate();
      },
      onError: (e: any) => {
        setRatesSaveError(e.message);
        toast.error(e.message);
      },
    });

  // ─── Rates State ───
  const [rates, setRates] = useState<RatesConfig>({
    categories: {
      general: {
        name: "一般傢俱",
        description: "沙發、床架床組、桌椅、櫃子、書架..",
        weightRate: 22,
        volumeRate: 125,
      },
      special_a: {
        name: "特殊傢俱A",
        description: "大理石、岩板傢俱、一般馬桶、床墊、地板..",
        weightRate: 32,
        volumeRate: 184,
      },
      special_b: {
        name: "特殊傢俱B",
        description: "門、背景岩板、鏡子、玻璃屏風、智能傢俱..",
        weightRate: 40,
        volumeRate: 224,
      },
      special_c: {
        name: "特殊傢俱C (電器類)",
        description: "智能馬桶、冰箱、洗衣機、熱泵..",
        weightRate: 50,
        volumeRate: 274,
      },
    },
    constants: {
      VOLUME_DIVISOR: 28317,
      CBM_TO_CAI_FACTOR: 35.3,
      MINIMUM_CHARGE: 2000,
      OVERWEIGHT_LIMIT: 100,
      OVERWEIGHT_FEE: 1000,
      OVERSIZED_TIERS: [
        { threshold: 300, fee: 1500 },
        { threshold: 400, fee: 2000 },
      ],
      OVERSIZED_STEP_CM: 100,
      OVERSIZED_STEP_FEE: 500,
    },
    categoryOrder: ["general", "special_a", "special_b", "special_c"],
  });

  // ─── Category editor state ───
  const [showCategoryEditor, setShowCategoryEditor] = useState(false);
  const [editingCategoryKey, setEditingCategoryKey] = useState<string | null>(
    null
  );
  const [categoryForm, setCategoryForm] = useState<AdminCategoryForm>({
    key: "",
    name: "",
    description: "",
    weightRate: 0,
    volumeRate: 0,
    color: "blue",
  });
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(
    null
  );

  // ─── Remote Areas State ───
  const [remoteAreas, setRemoteAreas] = useState<RemoteAreaItem[]>([]);
  const [remoteSnapshot, setRemoteSnapshot] =
    useState<RemoteAreaEditorSnapshot | null>(null);
  const [remoteDirty, setRemoteDirty] = useState(false);
  const [remoteLoadError, setRemoteLoadError] = useState<string | null>(null);
  const [remoteSaveError, setRemoteSaveError] = useState<string | null>(null);
  const [showRemoteImport, setShowRemoteImport] = useState(false);
  const [remoteImportText, setRemoteImportText] = useState("");
  const [remoteImportError, setRemoteImportError] = useState<string | null>(
    null
  );
  const [remoteImportPreview, setRemoteImportPreview] =
    useState<RemoteAreaEditorSnapshot | null>(null);

  const [showAddArea, setShowAddArea] = useState(false);
  const [newAreaName, setNewAreaName] = useState("");
  const [newAreaFee, setNewAreaFee] = useState(0);
  const [newAreaLocations, setNewAreaLocations] = useState("");
  const [newAreaLevel, setNewAreaLevel] = useState<
    "normal" | "remote_1" | "remote_2" | "island"
  >("remote_1");
  const [newAreaZipCodes, setNewAreaZipCodes] = useState("");
  const [editingAreaId, setEditingAreaId] = useState<string | null>(null);
  const [addressRuleDrafts, setAddressRuleDrafts] = useState<
    AdminRemoteAddressRuleDraft[]
  >([]);
  const [addressRulesChanged, setAddressRulesChanged] = useState(false);

  // ─── Sea Express Rates State ───
  const [seaExpressRates, setSeaExpressRates] =
    useState<AdminSeaExpressRates | null>(null);
  const [seaExpressLoadError, setSeaExpressLoadError] = useState<string | null>(
    null
  );
  const hasLoadedSeaExpress = useRef(false);
  const updateSeaExpressMutation =
    trpc.calculator.updateSeaExpressRates.useMutation({
      onSuccess: (_result, variables) => {
        const saved = initializeAdminSeaExpressRates(variables);
        setSeaExpressRates(saved);
        setSavedSeaExpress(JSON.stringify(saved));
        setSeaExpressSaveError(null);
        setSeaExpressSaved(true);
        toast.success("海快費率已儲存");
        utils.calculator.config.invalidate();
      },
      onError: e => {
        setSeaExpressSaveError(e.message);
        toast.error(e.message);
      },
    });

  // ─── Test Address Detection ───
  const [testAddress, setTestAddress] = useState("");
  const [testResult, setTestResult] = useState<any>(null);
  const [testDetecting, setTestDetecting] = useState(false);
  const testDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const testGuard = useRef(createAdminSavedDetectionGuard());
  const [testError, setTestError] = useState<string | null>(null);
  const [testedAddress, setTestedAddress] = useState("");
  const detectMutation = trpc.calculator.detectRemoteArea.useMutation();
  const remoteAreaQuery = trpc.calculator.getRemoteAreaConfig.useQuery();

  const resetSavedTest = useCallback(() => {
    testGuard.current.invalidate();
    if (testDebounceRef.current) clearTimeout(testDebounceRef.current);
    setTestResult(null);
    setTestError(null);
    setTestDetecting(false);
    setTestedAddress("");
  }, []);

  const applyRemoteSnapshot = useCallback(
    (raw: unknown) => {
      const snapshot = initializeRemoteAreaEditor(raw);
      setRemoteSnapshot(snapshot);
      setRemoteAreas(snapshot.items);
      setRemoteDirty(false);
      setRemoteLoadError(null);
      setRemoteSaveError(null);
      resetSavedTest();
    },
    [resetSavedTest]
  );

  const updateRemoteAreaMutation =
    trpc.calculator.updateRemoteAreaConfig.useMutation({
      onSuccess: result => {
        try {
          applyRemoteSnapshot({ ...result.config, revision: result.revision });
          // Save config omits capability; retain only the support from its loaded revision.
          setRemoteSnapshot(
            current =>
              current && {
                ...current,
                addressRuleSupport: remoteSnapshot?.addressRuleSupport,
              }
          );
          toast.success("偏遠地區設定已儲存");
        } catch (error) {
          setRemoteLoadError(
            error instanceof Error
              ? error.message
              : "保存回應不完整，請重新載入。"
          );
        }
        void utils.calculator.config.invalidate();
        void utils.calculator.getRemoteAreaConfig.invalidate();
      },
      onError: error => {
        setRemoteSaveError(
          error.data?.code === "CONFLICT"
            ? `設定版本衝突：${error.message} 請按「重新載入」取得最新設定後，再核對並修改。`
            : error.message
        );
        toast.error(error.message);
      },
    });
  const addressRulesSupported = remoteSnapshot?.addressRuleSupport === 1;
  const remoteReady =
    remoteSnapshot !== null && !remoteAreaQuery.isError && !remoteLoadError;
  const remoteDraftStatus = inspectRemoteAreaDraft(remoteAreas);
  const remoteWarnings = [
    ...(remoteSnapshot?.warnings ?? []),
    ...remoteDraftStatus.warnings,
  ].filter(
    (warning, index, all) =>
      all.findIndex(
        other =>
          other.code === warning.code &&
          other.zoneId === warning.zoneId &&
          other.message === warning.message
      ) === index
  );
  const remoteBusy =
    !remoteReady ||
    remoteAreaQuery.isFetching ||
    updateRemoteAreaMutation.isPending;

  useEffect(() => {
    // Only the complete canonical query may initialize the editor, never config.remoteAreas.
    if (remoteSnapshot === null && remoteAreaQuery.isSuccess) {
      try {
        applyRemoteSnapshot(remoteAreaQuery.data);
      } catch (error) {
        setRemoteLoadError(
          error instanceof Error ? error.message : "設定載入失敗"
        );
      }
    }
  }, [
    remoteAreaQuery.data,
    remoteAreaQuery.isSuccess,
    remoteSnapshot,
    applyRemoteSnapshot,
  ]);

  useEffect(() => {
    resetSavedTest();
  }, [remoteAreaQuery.dataUpdatedAt, resetSavedTest]);
  useEffect(() => {
    if (!remoteReady || remoteAreaQuery.isFetching) resetSavedTest();
  }, [remoteReady, remoteAreaQuery.isFetching, resetSavedTest]);
  useEffect(
    () => () => {
      testGuard.current.invalidate();
      if (testDebounceRef.current) clearTimeout(testDebounceRef.current);
    },
    []
  );

  const currentAreaForm = remoteAreaFormValue(
    newAreaName,
    newAreaFee,
    newAreaLocations,
    newAreaLevel,
    newAreaZipCodes,
    addressRuleDrafts
  );
  const categoryDirty =
    showCategoryEditor && rateDraftChanged(categoryForm, categoryInitial);
  const areaDirty =
    showAddArea && rateDraftChanged(currentAreaForm, areaInitial);
  const ratesDirty = rateDraftChanged(rates, savedRates);
  const seaExpressDirty = rateDraftChanged(seaExpressRates, savedSeaExpress);
  const saving =
    updateSeaFreightMutation.isPending ||
    updateSeaExpressMutation.isPending ||
    updateRemoteAreaMutation.isPending;
  const dirty =
    ratesDirty ||
    seaExpressDirty ||
    remoteDirty ||
    categoryDirty ||
    areaDirty ||
    (showRemoteImport && !!remoteImportText.trim());
  const canLeaveWork = useAdminLeaveGuard(dirty, saving);

  const reloadRemoteAreas = async () => {
    if (
      remoteDirty &&
      !window.confirm("重新載入將捨棄尚未儲存的地區草稿，是否繼續？")
    )
      return;
    resetSavedTest();
    const result = await remoteAreaQuery.refetch();
    if (!result.isSuccess) return;
    try {
      applyRemoteSnapshot(result.data);
      setShowAddArea(false);
    } catch (error) {
      setRemoteLoadError(
        error instanceof Error ? error.message : "設定載入失敗"
      );
    }
  };

  const handleTestAddressChange = (address: string) => {
    setTestAddress(address);
    resetSavedTest();
    if (!remoteReady || updateRemoteAreaMutation.isPending || !address.trim())
      return;
    const token = testGuard.current.begin();
    setTestDetecting(true);
    testDebounceRef.current = setTimeout(async () => {
      try {
        const result = await detectMutation.mutateAsync({
          address: address.trim(),
        });
        if (!testGuard.current.isCurrent(token)) return;
        setTestResult(result);
        setTestedAddress(address.trim());
      } catch (error) {
        if (!testGuard.current.isCurrent(token)) return;
        setTestError(
          error instanceof Error
            ? error.message
            : "已儲存設定測試失敗，請重試；不能視為免收派送費。"
        );
      } finally {
        if (testGuard.current.isCurrent(token)) setTestDetecting(false);
      }
    }, 400);
  };

  // ─── Ordered category keys ───
  const orderedKeys =
    rates.categoryOrder && rates.categoryOrder.length > 0
      ? rates.categoryOrder.filter(k => k in rates.categories)
      : Object.keys(rates.categories);

  // ─── Load from DB (only once on initial load) ───
  const hasLoadedRates = useRef(false);

  // Load sea express rates from DB once
  useEffect(() => {
    if (!hasLoadedSeaExpress.current && configData?.rates) {
      const r = configData.rates;
      try {
        const loaded = initializeAdminSeaExpressRates(r.seaExpress);
        setSeaExpressRates(loaded);
        setSavedSeaExpress(JSON.stringify(loaded));
        setSeaExpressLoadError(null);
        hasLoadedSeaExpress.current = true;
      } catch (error) {
        setSeaExpressLoadError(
          error instanceof Error
            ? error.message
            : "海快設定載入失敗，禁止保存。"
        );
      }
    }
  }, [configData]);

  useEffect(() => {
    // Only load rates from DB once — never overwrite local edits after initial load
    if (!hasLoadedRates.current && configData?.rates) {
      const r = configData.rates;
      if (r.categories) {
        hasLoadedRates.current = true;
        const loadedRates: RatesConfig = {
          categories: r.categories,
          constants: {
            ...{
              VOLUME_DIVISOR: 28317,
              CBM_TO_CAI_FACTOR: 35.3,
              MINIMUM_CHARGE: 2000,
              OVERWEIGHT_LIMIT: 100,
              OVERWEIGHT_FEE: 1000,
              OVERSIZED_TIERS: [
                { threshold: 300, fee: 1500 },
                { threshold: 400, fee: 2000 },
              ],
              OVERSIZED_STEP_CM: 100,
              OVERSIZED_STEP_FEE: 500,
            },
            ...(r.constants || {}),
          },
          categoryOrder: r.categoryOrder || Object.keys(r.categories),
        };
        setRates(loadedRates);
        setSavedRates(JSON.stringify(loadedRates));
      }
    }
  }, [configData]);

  // ─── Save Handlers ───
  const handleSaveRates = () => {
    if (!hasLoadedRates.current) {
      toast.error(
        "完整費率尚未載入，禁止以預設家具或海快草稿覆蓋現有設定，請重新載入。"
      );
      return;
    }
    if (updateSeaFreightMutation.isPending || showCategoryEditor) return;
    setRatesSaveError(null);
    updateSeaFreightMutation.mutate(rates);
  };

  const handleSaveSeaExpress = () => {
    if (updateSeaExpressMutation.isPending) return;
    try {
      setSeaExpressSaveError(null);
      updateSeaExpressMutation.mutate(
        buildAdminSeaExpressUpdate(seaExpressRates)
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "海快草稿驗證失敗";
      setSeaExpressSaveError(message);
      toast.error(message);
    }
  };

  const handleImportRemoteDraft = () => {
    if (remoteBusy || showAddArea || !remoteImportPreview) return;
    if (
      !window.confirm(
        "確認以已核對的完整匯入內容取代本頁地區草稿？正式設定仍須另按儲存地區才會生效。"
      )
    )
      return;
    try {
      const imported = importRemoteDeliveryDraft(
        remoteImportText,
        remoteSnapshot
      );
      setRemoteSnapshot(imported);
      setRemoteAreas(imported.items);
      setRemoteDirty(true);
      setRemoteImportError(null);
      setRemoteSaveError(null);
      resetSavedTest();
      setShowRemoteImport(false);
      toast.success(
        `已匯入${imported.items.length}組地區草稿；核對後按「儲存地區」才會生效。`
      );
    } catch (error) {
      setRemoteImportError(
        error instanceof Error ? error.message : "地區匯入驗證失敗"
      );
    }
  };

  const handleSaveRemoteAreas = () => {
    if (remoteBusy || showAddArea || showRemoteImport) return;
    try {
      assertAddressRuleSaveSupported(remoteAreas, remoteSnapshot);
      const payload = buildRemoteAreaUpdate(
        remoteAreas,
        remoteSnapshot?.revision,
        remoteReady
      );
      setRemoteSaveError(null);
      resetSavedTest();
      updateRemoteAreaMutation.mutate({
        ...payload,
        acknowledgeAddressRules: true,
        ...(remoteSnapshot?.coveragePolicy === undefined
          ? {}
          : { coveragePolicy: remoteSnapshot.coveragePolicy }),
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "地區設定驗證失敗";
      setRemoteSaveError(message);
      toast.error(message);
    }
  };

  // ─── Category Rate Update (inline) ───
  const updateCategoryRate = (
    key: string,
    field: "weightRate" | "volumeRate" | "name" | "description",
    value: string | number
  ) => {
    setRates(prev => ({
      ...prev,
      categories: {
        ...prev.categories,
        [key]: { ...prev.categories[key], [field]: value },
      },
    }));
  };

  const updateConstant = (field: string, value: number) => {
    setRates(prev => ({
      ...prev,
      constants: { ...prev.constants, [field]: value },
    }));
  };

  const updateOversizedTier = (
    index: number,
    field: keyof OversizedTier,
    value: number
  ) => {
    setRates(prev => ({
      ...prev,
      constants: {
        ...prev.constants,
        OVERSIZED_TIERS: prev.constants.OVERSIZED_TIERS.map(
          (tier, tierIndex) =>
            tierIndex === index ? { ...tier, [field]: value } : tier
        ),
      },
    }));
  };

  const addOversizedTier = () => {
    setRates(prev => {
      const tiers = [...prev.constants.OVERSIZED_TIERS].sort(
        (a, b) => a.threshold - b.threshold
      );
      const lastTier = tiers[tiers.length - 1] || { threshold: 200, fee: 1000 };
      return {
        ...prev,
        constants: {
          ...prev.constants,
          OVERSIZED_TIERS: [
            ...tiers,
            {
              threshold: lastTier.threshold + prev.constants.OVERSIZED_STEP_CM,
              fee: lastTier.fee + prev.constants.OVERSIZED_STEP_FEE,
            },
          ],
        },
      };
    });
  };

  const removeOversizedTier = (index: number) => {
    setRates(prev => ({
      ...prev,
      constants: {
        ...prev.constants,
        OVERSIZED_TIERS: prev.constants.OVERSIZED_TIERS.filter(
          (_, tierIndex) => tierIndex !== index
        ),
      },
    }));
  };

  const verifyRemoteImport = () => {
    if (remoteBusy) return;
    try {
      setRemoteImportPreview(
        importRemoteDeliveryDraft(remoteImportText, remoteSnapshot)
      );
      setRemoteImportError(null);
    } catch (error) {
      setRemoteImportPreview(null);
      setRemoteImportError(
        error instanceof Error ? error.message : "地區匯入驗證失敗"
      );
    }
  };

  // ─── Category CRUD ───
  const openAddCategory = () => {
    setEditingCategoryKey(null);
    const form = {
      key: "",
      name: "",
      description: "",
      weightRate: 0,
      volumeRate: 0,
      color: "blue",
    };
    setCategoryForm(form);
    setCategoryInitial(JSON.stringify(form));
    setCategoryError(null);
    setShowCategoryEditor(true);
  };

  const openEditCategory = (key: string) => {
    const cat = rates.categories[key];
    if (!cat) return;
    setEditingCategoryKey(key);
    const form: AdminCategoryForm = {
      key,
      name: cat.name,
      description: cat.description,
      weightRate: cat.weightRate,
      volumeRate: cat.volumeRate,
      color: cat.color || LEGACY_COLOR_MAP[key] || "gray",
      pricingMode: cat.pricingMode,
      seaExpress: cat.seaExpress ? { ...cat.seaExpress } : undefined,
    };
    setCategoryForm(form);
    setCategoryInitial(JSON.stringify(form));
    setCategoryError(null);
    setShowCategoryEditor(true);
  };

  const handleSaveCategory = () => {
    let catData: CategoryRate;
    try {
      catData = buildAdminCategoryUpdate(
        categoryForm,
        editingCategoryKey ? rates.categories[editingCategoryKey] : undefined
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "品類草稿驗證失敗";
      setCategoryError(message);
      toast.error(message);
      return;
    }

    if (editingCategoryKey) {
      // Edit existing
      setRates(prev => ({
        ...prev,
        categories: { ...prev.categories, [editingCategoryKey]: catData },
      }));
      toast.success(`品類「${catData.name}」已更新，請記得點擊「儲存費率」`);
    } else {
      // Add new - generate a unique key
      const newKey = `cat_${Date.now()}`;
      setRates(prev => ({
        ...prev,
        categories: { ...prev.categories, [newKey]: catData },
        categoryOrder: [
          ...(prev.categoryOrder || Object.keys(prev.categories)),
          newKey,
        ],
      }));
      toast.success(`品類「${catData.name}」已新增，請記得點擊「儲存費率」`);
    }
    setShowCategoryEditor(false);
  };

  const handleDeleteCategory = (key: string) => {
    const catName = rates.categories[key]?.name || key;
    setRates(prev => {
      const newCategories = { ...prev.categories };
      delete newCategories[key];
      const newOrder = (
        prev.categoryOrder || Object.keys(prev.categories)
      ).filter(k => k !== key);
      return { ...prev, categories: newCategories, categoryOrder: newOrder };
    });
    setShowDeleteConfirm(null);
    toast.success(`品類「${catName}」已刪除，請記得點擊「儲存費率」`);
  };

  const moveCategoryUp = useCallback((key: string) => {
    setRates(prev => {
      const order = [...(prev.categoryOrder || Object.keys(prev.categories))];
      const idx = order.indexOf(key);
      if (idx <= 0) return prev;
      [order[idx - 1], order[idx]] = [order[idx], order[idx - 1]];
      return { ...prev, categoryOrder: order };
    });
  }, []);

  const moveCategoryDown = useCallback((key: string) => {
    setRates(prev => {
      const order = [...(prev.categoryOrder || Object.keys(prev.categories))];
      const idx = order.indexOf(key);
      if (idx < 0 || idx >= order.length - 1) return prev;
      [order[idx], order[idx + 1]] = [order[idx + 1], order[idx]];
      return { ...prev, categoryOrder: order };
    });
  }, []);

  // ─── Remote Area CRUD ───
  const handleAddArea = () => {
    if (remoteBusy) return;
    if (!newAreaName.trim()) {
      setAreaError("請輸入地區名稱");
      toast.error("請輸入地區名稱");
      return;
    }
    const areas = newAreaLocations
      .split(/[,，、\n]/)
      .map(s => s.trim())
      .filter(Boolean);
    const zipCodes = parseRemoteAreaZipCodes(newAreaZipCodes);
    const id = editingAreaId || `custom_${globalThis.crypto.randomUUID()}`;

    const existing = remoteAreas.find(item => item.id === editingAreaId);
    const newItem = applyRemoteAreaEdit(
      existing,
      {
        id,
        name: newAreaName.trim(),
        fee: newAreaFee,
        areas,
        level: newAreaLevel,
        zipCodes,
      },
      addressRuleDrafts,
      addressRulesChanged
    );

    const items = editingAreaId
      ? remoteAreas.map(item => (item.id === editingAreaId ? newItem : item))
      : [...remoteAreas, newItem];
    if (addressRulesChanged && !addressRulesSupported) {
      setAreaError(
        "伺服器尚未支援詳細地址規則，禁止套用或儲存規則；請重新載入。"
      );
      toast.error(
        "伺服器尚未支援詳細地址規則，禁止套用或儲存規則；請待相容程式上線後重新載入。"
      );
      return;
    }
    try {
      buildRemoteAreaUpdate(items, remoteSnapshot?.revision, remoteReady);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "地區設定驗證失敗";
      setAreaError(message);
      toast.error(message);
      return;
    }
    setRemoteAreas(items);
    setRemoteDirty(true);
    setRemoteSaveError(null);
    resetSavedTest();
    setShowAddArea(false);
    setNewAreaName("");
    setNewAreaFee(0);
    setNewAreaLocations("");
    setNewAreaLevel("remote_1");
    setNewAreaZipCodes("");
    setEditingAreaId(null);
    setAddressRuleDrafts([]);
    setAddressRulesChanged(false);
  };

  const handleEditArea = (item: RemoteAreaItem) => {
    if (remoteBusy) return;
    setEditingAreaId(item.id);
    setNewAreaName(item.name);
    setNewAreaFee(item.fee);
    setNewAreaLocations(item.areas.join("、"));
    setNewAreaLevel(item.level || "remote_1");
    setNewAreaZipCodes(item.zipCodes?.join(", ") || "");
    setAddressRuleDrafts(createAddressRuleDrafts(item.addressRules));
    setAddressRulesChanged(false);
    setAreaInitial(
      JSON.stringify(
        remoteAreaFormValue(
          item.name,
          item.fee,
          item.areas.join("、"),
          item.level || "remote_1",
          item.zipCodes?.join(", ") || "",
          createAddressRuleDrafts(item.addressRules)
        )
      )
    );
    setAreaError(null);
    setShowAddArea(true);
  };

  const handleDeleteArea = (id: string) => {
    if (remoteBusy) return;
    const item = remoteAreas.find(area => area.id === id);
    if (
      !item ||
      !window.confirm(`確定從草稿刪除「${item.name}」？需儲存地區才會生效。`)
    )
      return;
    setRemoteAreas(prev => prev.filter(a => a.id !== id));
    setRemoteDirty(true);
    setRemoteSaveError(null);
    resetSavedTest();
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const categoryContent = (
    <>
      <div
        hidden={showCategoryEditor}
        inert={showCategoryEditor ? true : undefined}
        className="space-y-4"
      >
        {" "}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <CardTitle className="text-base flex items-center gap-2">
                  <Ship className="h-4 w-4" /> 貨物品類與運費費率
                </CardTitle>
                <CardDescription className="text-xs mt-1">
                  <UiText
                    id="copy.59df91d43ce51bf51471"
                    fallback={
                      "管理貨物品類，每個品類分別設定「公斤重」和「材積重」費率，計費時取兩者較高者"
                    }
                  />
                </CardDescription>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={openAddCategory}
                  disabled={saving}
                  className="gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" /> 新增品類
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Input
              aria-label="搜尋品類"
              placeholder="搜尋品類名稱或代碼"
              value={categorySearch}
              onChange={event => setCategorySearch(event.target.value)}
              className="mb-3"
            />
            {orderedKeys.length === 0 ? (
              <div className="text-center py-10 text-muted-foreground">
                <Package className="h-10 w-10 mx-auto mb-3 opacity-50" />
                <p className="text-sm">尚未建立任何品類</p>
                <p className="text-xs mt-1">
                  <UiText
                    id="copy.34fd67be7e5905de04f6"
                    fallback={"點擊「新增品類」開始建立貨物品類"}
                  />
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {orderedKeys.map((key, idx) => {
                  const cat = rates.categories[key];
                  if (
                    !cat ||
                    !`${cat.name} ${key} ${cat.description}`
                      .toLocaleLowerCase()
                      .includes(categorySearch.trim().toLocaleLowerCase())
                  )
                    return null;
                  return (
                    <div
                      key={key}
                      className="border rounded-lg p-4 bg-muted/10 hover:bg-muted/20 transition-colors"
                    >
                      <div className="flex flex-wrap items-start gap-3">
                        {/* Sort Controls */}
                        <div className="flex flex-col gap-0.5 pt-1">
                          <button
                            aria-label={`上移 ${cat.name}`}
                            onClick={() => moveCategoryUp(key)}
                            disabled={saving || idx === 0}
                            className="min-h-11 min-w-11 flex items-center justify-center rounded hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <div className="h-5 w-5 flex items-center justify-center text-muted-foreground">
                            <GripVertical className="h-3 w-3" />
                          </div>
                          <button
                            aria-label={`下移 ${cat.name}`}
                            onClick={() => moveCategoryDown(key)}
                            disabled={saving || idx === orderedKeys.length - 1}
                            className="min-h-11 min-w-11 flex items-center justify-center rounded hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>

                        {/* Category Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            {/* Color dot preview */}
                            <span
                              className={`w-3 h-3 rounded-full flex-shrink-0 ${getCategoryColor(key, cat).dot}`}
                              title={`顏色：${PRESET_COLORS[cat.color || LEGACY_COLOR_MAP[key] || "gray"]?.label || "灰色"}`}
                            />
                            <span className="font-semibold text-sm">
                              {cat.name}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono">
                              {key}
                            </span>
                            {cat.pricingMode === "sea_express" && (
                              <span className="text-xs text-amber-700">
                                海快（最後打包出貨包）
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground break-words">
                            {cat.description || "無說明"}
                          </p>

                          {/* Inline Rate Display */}
                          <div className="flex flex-wrap items-center gap-4 mt-2.5">
                            <div className="flex items-center gap-1.5 text-sm">
                              <Weight className="h-3.5 w-3.5 text-blue-500" />
                              <span className="text-muted-foreground text-xs">
                                公斤重：
                              </span>
                              <span className="font-mono font-semibold text-blue-600">
                                ${formatMoney(cat.weightRate)}/KG
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-sm">
                              <Ruler className="h-3.5 w-3.5 text-emerald-500" />
                              <span className="text-muted-foreground text-xs">
                                材積重：
                              </span>
                              <span className="font-mono font-semibold text-emerald-600">
                                ${formatMoney(cat.volumeRate)}/材
                              </span>
                            </div>
                          </div>
                          {cat.pricingMode === "sea_express" && (
                            <p className="text-xs text-amber-700 mt-2">
                              <UiText
                                id="copy.06c58eae0ac0a95d865a"
                                fallback={
                                  "海快使用 max(最後外箱材積重，整包總實重) × 此品類現有公斤單價；上方材費欄位僅保留原設定，不參與海快計價。"
                                }
                              />
                            </p>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="flex gap-1 shrink-0">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={saving}
                            onClick={() => openEditCategory(key)}
                            className="gap-1 text-muted-foreground hover:text-foreground"
                            aria-label={`編輯 ${cat.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            編輯
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={saving}
                            onClick={() => setShowDeleteConfirm(key)}
                            className="gap-1 text-muted-foreground hover:text-destructive"
                            aria-label={`刪除 ${cat.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            刪除
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="mt-3 p-2.5 rounded bg-blue-50 text-blue-700 text-xs flex items-start gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>
                <UiText
                  id="copy.14ef40913de744cbdf5a"
                  fallback={
                    "家具計費方式：每件商品分別計算「總重量 × 公斤單價」和「總材積 × 材積單價」，取兩者較高者為該件運費。只有在編輯品類中明確選擇海快模式，才採最後出貨包的海快規則；不依名稱或 ID 猜測。品類順序即為前台顯示順序。"
                  }
                />
              </span>
            </div>
          </CardContent>
        </Card>
        <AdminActionBar
          status={
            updateSeaFreightMutation.isPending
              ? "海運費率儲存中，請勿重複送出。"
              : ratesDirty
                ? "品類、排序或計費規則尚未儲存。"
                : ratesSaved
                  ? "海運費率與計費規則已儲存。"
                  : !hasLoadedRates.current
                    ? "完整海運費率尚未載入，禁止儲存。"
                    : "已載入海運費率。"
          }
        >
          <Button
            onClick={handleSaveRates}
            disabled={
              !hasLoadedRates.current ||
              updateSeaFreightMutation.isPending ||
              showCategoryEditor
            }
          >
            <Save className="h-4 w-4" />
            {activeWork === "rules" ? "儲存常數" : "儲存費率"}
          </Button>
          <p className="text-xs text-muted-foreground">
            一次儲存全部品類、順序及計費規則；不包含偏遠派送或共用海快設定。
          </p>
          {ratesSaveError && (
            <p role="alert" className="text-sm text-destructive">
              未儲存：{ratesSaveError}；草稿已保留。
            </p>
          )}
        </AdminActionBar>
      </div>
      <section
        hidden={!showCategoryEditor}
        inert={!showCategoryEditor ? true : undefined}
      >
        <AdminRecordShell
          title={editingCategoryKey ? "編輯品類" : "新增品類"}
          summary="更新本品類只套入頁面草稿；品類、排序與計費規則仍須另按儲存費率才會生效。"
          dirty={categoryDirty}
          blocked={saving}
          onBack={() => setShowCategoryEditor(false)}
          backLabel="返回品類清單"
        >
          <fieldset disabled={saving} className="min-w-0">
            {" "}
            <div className="space-y-4">
              <div>
                <Label htmlFor="rate-category-name">
                  品類名稱 <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="rate-category-name"
                  value={categoryForm.name}
                  onChange={e =>
                    setCategoryForm(prev => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="例如：一般傢俱"
                  className="mt-1"
                />
              </div>
              <div>
                <Label>品類說明</Label>
                <textarea
                  value={categoryForm.description}
                  onChange={e =>
                    setCategoryForm(prev => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  placeholder="例如：沙發、床架床組、桌椅、櫃子、書架..."
                  rows={2}
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
              <div>
                <Label htmlFor="sea-category-pricing-mode">
                  <UiText
                    id="copy.30d98919a070c1e8e8c9"
                    fallback={"計價模式（須明確選擇海快）"}
                  />
                </Label>
                <select
                  id="sea-category-pricing-mode"
                  value={categoryForm.pricingMode ?? "legacy"}
                  onChange={event => {
                    const mode = event.target.value;
                    setCategoryForm(prev => ({
                      ...prev,
                      pricingMode:
                        mode === "sea_express"
                          ? "sea_express"
                          : mode === "sea_furniture"
                            ? "sea_furniture"
                            : undefined,
                    }));
                  }}
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option
                    value="legacy"
                    disabled={
                      !!editingCategoryKey &&
                      rates.categories[editingCategoryKey]?.pricingMode !==
                        undefined
                    }
                  >
                    <UiText
                      id="copy.d9882dbfbcdbd95a3193"
                      fallback={"沿用原家具（未指定模式）"}
                    />
                  </option>
                  <option value="sea_furniture">原家具模式</option>
                  <option value="sea_express">海快：最後打包出貨包</option>
                </select>
                <p className="text-xs text-muted-foreground mt-1">
                  <UiText
                    id="copy.824f726c67dec5e33e92"
                    fallback={
                      "變更模式不更動此品類單價、材費、名稱或家具常數。更新品類後仍需按「儲存費率」。"
                    }
                  />
                </p>
              </div>
              {categoryForm.pricingMode === "sea_express" && (
                <div className="rounded border border-amber-200 p-3 space-y-3">
                  <p className="text-sm font-medium">此海快品類的規則覆寫</p>
                  <p className="text-xs text-muted-foreground">
                    <UiText
                      id="copy.0b586c4986f1a3a4aa0d"
                      fallback={
                        "未覆寫欄位沿用已載入的共用海快設定；只改此品類規則，不修改家具。若此處已有覆寫，保存共用規則不會自動蓋掉它。"
                      }
                    />
                  </p>
                  <SeaExpressRuleEditor
                    idPrefix="sea-express-category"
                    values={categoryForm.seaExpress ?? {}}
                    inherited={configData?.rates?.seaExpress}
                    onChange={rules =>
                      setCategoryForm(prev => ({ ...prev, seaExpress: rules }))
                    }
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const preset = SEA_EXPRESS_CONFIRMED_PRESET;
                      if (
                        !window.confirm(
                          `確認將此品類套入 ${preset.volumeDivisor}／${preset.minWeightForFreeDelivery}／${preset.underweightDeliveryFee}／${preset.maxPackedWeight}／${preset.transferBoardThresholdCai} 五項海快規則草稿？不更動單價、低消、材數換算或家具設定；更新品類後仍須儲存費率。`
                        )
                      )
                        return;
                      setCategoryForm(prev => ({
                        ...prev,
                        seaExpress: applySeaExpressPreset(
                          prev.seaExpress ?? {}
                        ),
                      }));
                    }}
                  >
                    <UiText
                      id="copy.35d6c33dbe843981dab6"
                      fallback={"確認套用此品類五項海快草稿"}
                    />
                  </Button>
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="flex items-center gap-1.5">
                    <Weight className="h-3.5 w-3.5 text-blue-500" />
                    公斤重費率 <span className="text-destructive">*</span>
                  </Label>
                  <div className="relative mt-1">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                      $
                    </span>
                    <Input
                      type="number"
                      value={categoryForm.weightRate || ""}
                      onChange={e =>
                        setCategoryForm(prev => ({
                          ...prev,
                          weightRate: Number(e.target.value),
                        }))
                      }
                      className="pl-7 pr-10"
                      placeholder="22"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                      /KG
                    </span>
                  </div>
                </div>
                <div>
                  <Label className="flex items-center gap-1.5">
                    <Ruler className="h-3.5 w-3.5 text-emerald-500" />
                    材積重費率 <span className="text-destructive">*</span>
                  </Label>
                  <div className="relative mt-1">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                      $
                    </span>
                    <Input
                      type="number"
                      value={categoryForm.volumeRate || ""}
                      onChange={e =>
                        setCategoryForm(prev => ({
                          ...prev,
                          volumeRate: Number(e.target.value),
                        }))
                      }
                      className="pl-7 pr-10"
                      placeholder="125"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                      /材
                    </span>
                  </div>
                </div>
              </div>
              {/* ─── Color Picker ─── */}
              <div>
                <Label className="flex items-center gap-1.5 mb-2">
                  <span
                    className="w-3.5 h-3.5 rounded-full flex-shrink-0"
                    style={{
                      backgroundColor:
                        PRESET_COLORS[categoryForm.color]?.preview || "#6b7280",
                    }}
                  />
                  卡片顏色
                  <span className="text-xs text-muted-foreground ml-1">
                    <UiText
                      id="copy.6c11fa522895785ffd9b"
                      fallback={"(在客戶端收費標準顯示)"}
                    />
                  </span>
                </Label>
                <div className="grid grid-cols-5 sm:grid-cols-9 gap-1.5">
                  {Object.entries(PRESET_COLORS).map(([colorKey, colorDef]) => (
                    <button
                      key={colorKey}
                      type="button"
                      title={colorDef.label}
                      onClick={() =>
                        setCategoryForm(prev => ({ ...prev, color: colorKey }))
                      }
                      className={`min-w-11 min-h-11 rounded-full transition-all focus:outline-none ${
                        categoryForm.color === colorKey
                          ? "ring-2 ring-offset-2 ring-foreground scale-110"
                          : "hover:scale-110 opacity-80 hover:opacity-100"
                      }`}
                      style={{ backgroundColor: colorDef.preview }}
                    />
                  ))}
                </div>
                {/* Preview card */}
                <div
                  className={`mt-3 rounded-lg border p-2.5 ${PRESET_COLORS[categoryForm.color]?.bg || "bg-muted/40"} ${PRESET_COLORS[categoryForm.color]?.border || "border-border"}`}
                >
                  <div className="flex items-center gap-1.5">
                    <div
                      className={`w-2 h-2 rounded-full ${PRESET_COLORS[categoryForm.color]?.dot || "bg-muted-foreground"}`}
                    />
                    <span
                      className={`text-xs font-bold ${PRESET_COLORS[categoryForm.color]?.text || "text-foreground"}`}
                    >
                      {categoryForm.name || "品類名稱"}
                    </span>
                    <span className="text-[10px] text-muted-foreground ml-auto">
                      預覽
                    </span>
                  </div>
                  <div className="flex gap-2 mt-1.5">
                    <div className="flex-1 bg-background/70 rounded px-2 py-1 text-center">
                      <div className="text-[9px] text-muted-foreground">
                        重量
                      </div>
                      <div
                        className={`text-xs font-bold font-mono ${PRESET_COLORS[categoryForm.color]?.text || "text-foreground"}`}
                      >
                        ${formatMoney(categoryForm.weightRate || 0)}
                        <span className="text-[9px] font-normal">/kg</span>
                      </div>
                    </div>
                    <div className="flex-1 bg-background/70 rounded px-2 py-1 text-center">
                      <div className="text-[9px] text-muted-foreground">
                        材積
                      </div>
                      <div
                        className={`text-xs font-bold font-mono ${PRESET_COLORS[categoryForm.color]?.text || "text-foreground"}`}
                      >
                        ${formatMoney(categoryForm.volumeRate || 0)}
                        <span className="text-[9px] font-normal">/材</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </fieldset>
          <AdminActionBar
            status={
              categoryDirty ? "本品類尚未套入草稿。" : "請核對本品類資料。"
            }
          >
            {categoryError && (
              <p role="alert" className="text-sm text-destructive">
                {categoryError}
              </p>
            )}
            <Button disabled={saving} onClick={handleSaveCategory}>
              {editingCategoryKey ? "更新品類" : "新增品類"}
            </Button>
          </AdminActionBar>
        </AdminRecordShell>
      </section>
    </>
  );
  const rulesContent = (
    <AdminRecordShell
      title="計費規則"
      summary="最低計費、超長超重與材積換算；與全部品類及排序共用原海運保存範圍。"
      dirty={ratesDirty}
      onBack={() => setActiveWork("categories")}
      blocked={saving}
      backLabel="返回品類費率"
    >
      <fieldset disabled={saving} className="space-y-4 min-w-0">
        {" "}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Settings2 className="h-4 w-4" /> 計費常數
                </CardTitle>
                <CardDescription className="text-xs mt-1">
                  <UiText
                    id="copy.bbcd631a37afa8817fb6"
                    fallback={"單筆低消、超長費、超重費和材積換算常數"}
                  />
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {/* 單筆低消 */}
            <div className="p-4 rounded-lg border bg-amber-50/50 border-amber-200/50">
              <div className="flex items-center gap-2 mb-3">
                <DollarSign className="h-4 w-4 text-amber-600" />
                <span className="font-semibold text-sm text-amber-800">
                  單筆低消
                </span>
                <span className="text-xs text-amber-600">
                  <UiText
                    id="copy.1e5ed2f3fe21b7251e1b"
                    fallback={"（整筆訂單的最低運費金額）"}
                  />
                </span>
              </div>
              <div className="max-w-xs">
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                    NT$
                  </span>
                  <Input
                    type="number"
                    value={rates.constants.MINIMUM_CHARGE}
                    onChange={e =>
                      updateConstant("MINIMUM_CHARGE", Number(e.target.value))
                    }
                    className="pl-12"
                  />
                </div>
                <p className="text-xs text-muted-foreground mt-1.5">
                  <UiText
                    id="copy.45269fb98afad2f999ca"
                    fallback={
                      "當整筆訂單的基本運費加總低於此金額時，以此金額計費"
                    }
                  />
                </p>
              </div>
            </div>

            {/* 超長費 + 超重費 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* 超長費 */}
              <div className="p-4 rounded-lg border bg-red-50/50 border-red-200/50">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <Ruler className="h-4 w-4 text-red-600" />
                    <span className="font-semibold text-sm text-red-800">
                      超長費級距
                    </span>
                    <span className="text-xs text-red-600">
                      <UiText
                        id="copy.6d0a98dd427a52c37a5f"
                        fallback={"（整筆訂單僅收最高級距一次）"}
                      />
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addOversizedTier}
                    className="h-7 gap-1 border-red-200 text-red-700 hover:bg-red-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新增級距
                  </Button>
                </div>
                <div className="space-y-2">
                  {rates.constants.OVERSIZED_TIERS.map((tier, index) => (
                    <div
                      key={`${tier.threshold}-${index}`}
                      className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-md border border-red-100 bg-background/70 p-2.5"
                    >
                      <div>
                        <Label className="text-[11px] text-muted-foreground">
                          最長邊達到（含）
                        </Label>
                        <div className="relative mt-1">
                          <Input
                            type="number"
                            min={1}
                            value={tier.threshold}
                            onChange={e =>
                              updateOversizedTier(
                                index,
                                "threshold",
                                Number(e.target.value)
                              )
                            }
                            className="pr-8"
                          />
                          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                            cm
                          </span>
                        </div>
                      </div>
                      <div>
                        <Label className="text-[11px] text-muted-foreground">
                          整單收取
                        </Label>
                        <div className="relative mt-1">
                          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                            NT$
                          </span>
                          <Input
                            type="number"
                            min={0}
                            value={tier.fee}
                            onChange={e =>
                              updateOversizedTier(
                                index,
                                "fee",
                                Number(e.target.value)
                              )
                            }
                            className="pl-9"
                          />
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 text-muted-foreground hover:text-destructive"
                        disabled={rates.constants.OVERSIZED_TIERS.length <= 1}
                        onClick={() => removeOversizedTier(index)}
                        aria-label={`刪除 ${tier.threshold}cm 級距`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground pt-1">
                    判定採 <strong>大於或等於（≥）</strong>
                    <UiText
                      id="copy.d45ff86454891c1dd58f"
                      fallback={"；若命中多個級距，系統自動採用最高金額。"}
                    />
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <Label className="text-[11px] text-muted-foreground">
                        <UiText
                          id="copy.a61dd6e3c2449b2ab436"
                          fallback={"最高級距後每增加 (cm)"}
                        />
                      </Label>
                      <Input
                        type="number"
                        min={1}
                        value={rates.constants.OVERSIZED_STEP_CM}
                        onChange={e =>
                          updateConstant(
                            "OVERSIZED_STEP_CM",
                            Number(e.target.value)
                          )
                        }
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] text-muted-foreground">
                        <UiText
                          id="copy.db0d84fd9ace1c06eba4"
                          fallback={"每級距增加金額 (TWD)"}
                        />
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        value={rates.constants.OVERSIZED_STEP_FEE}
                        onChange={e =>
                          updateConstant(
                            "OVERSIZED_STEP_FEE",
                            Number(e.target.value)
                          )
                        }
                        className="mt-1"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* 超重費 */}
              <div className="p-4 rounded-lg border bg-orange-50/50 border-orange-200/50">
                <div className="flex items-center gap-2 mb-3">
                  <Weight className="h-4 w-4 text-orange-600" />
                  <span className="font-semibold text-sm text-orange-800">
                    超重費
                  </span>
                  <span className="text-xs text-orange-600">
                    （整筆訂單僅收一次）
                  </span>
                </div>
                <div className="space-y-3">
                  <div>
                    <Label className="text-xs text-muted-foreground">
                      超重門檻 (kg)
                    </Label>
                    <div className="relative mt-1">
                      <Input
                        type="number"
                        value={rates.constants.OVERWEIGHT_LIMIT}
                        onChange={e =>
                          updateConstant(
                            "OVERWEIGHT_LIMIT",
                            Number(e.target.value)
                          )
                        }
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                        kg
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      <UiText
                        id="copy.ae58345bde5ad558f473"
                        fallback={
                          "單件重量大於或等於此值即為超重件，整筆訂單僅收一次"
                        }
                      />
                    </p>
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">
                      超重費金額
                    </Label>
                    <div className="relative mt-1">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                        NT$
                      </span>
                      <Input
                        type="number"
                        value={rates.constants.OVERWEIGHT_FEE}
                        onChange={e =>
                          updateConstant(
                            "OVERWEIGHT_FEE",
                            Number(e.target.value)
                          )
                        }
                        className="pl-10"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 材積換算常數 */}
            <div className="p-4 rounded-lg border">
              <div className="flex items-center gap-2 mb-3">
                <Settings2 className="h-4 w-4 text-muted-foreground" />
                <span className="font-semibold text-sm">材積換算常數</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs text-muted-foreground">
                    體積除數 (cm³ → 材)
                  </Label>
                  <Input
                    type="number"
                    value={rates.constants.VOLUME_DIVISOR}
                    onChange={e =>
                      updateConstant("VOLUME_DIVISOR", Number(e.target.value))
                    }
                    className="mt-1"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    材數 = 長×寬×高 / {rates.constants.VOLUME_DIVISOR}
                  </p>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">
                    CBM → 材 換算係數
                  </Label>
                  <Input
                    type="number"
                    step="0.1"
                    value={rates.constants.CBM_TO_CAI_FACTOR}
                    onChange={e =>
                      updateConstant(
                        "CBM_TO_CAI_FACTOR",
                        Number(e.target.value)
                      )
                    }
                    className="mt-1"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    1 CBM ≈ {rates.constants.CBM_TO_CAI_FACTOR} 材
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
        <AdminRuleHelp title="家具計費說明">
          <Info className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">
              <UiText
                id="copy.a59065a513405b7b2702"
                fallback={"原家具模式費率計算說明（海快依上方獨立規則）"}
              />
            </p>
            <div className="text-xs mt-1 space-y-1">
              <p>
                <UiText
                  id="copy.a566d6cbf501464e3ec2"
                  fallback={
                    "1. 每件商品分別計算「重量費 = 總重(kg) × 公斤單價」和「材積費 = 總材積(材) × 材積單價」，取兩者較高者。"
                  }
                />
              </p>
              <p>
                <UiText
                  id="copy.b839e690067d7acacacd"
                  fallback={"2. 整筆訂單所有商品運費加總後，若低於單筆低消 NT$"}
                />
                {formatMoney(rates.constants.MINIMUM_CHARGE)}
                ，則以低消金額計費。
              </p>
              <p>
                <UiText
                  id="copy.c53add74bcf1ce004a1e"
                  fallback={
                    "3. 超長費：訂單最長單一邊依設定級距採 ≥ 判定；命中多個級距時採最高金額，整筆訂單僅收一次。"
                  }
                />
              </p>
              <p>
                <UiText
                  id="copy.1a4dd0f9fab6ce13788d"
                  fallback={"4. 超重費：訂單中任一商品單件重量 ≥ "}
                />
                {rates.constants.OVERWEIGHT_LIMIT}
                <UiText
                  id="copy.7881045bdc1ef3ed6b6f"
                  fallback={"kg，整筆訂單加收 NT$"}
                />
                {formatMoney(rates.constants.OVERWEIGHT_FEE)}（僅收一次）。
              </p>
              <p>
                <UiText
                  id="copy.ca82d10daba2e816e2a4"
                  fallback={
                    "5. 偏遠地區派送費 = 總材積(CBM) × 地區費率(TWD/方)，另外加計。"
                  }
                />
              </p>
            </div>
          </div>
        </AdminRuleHelp>
      </fieldset>
      <AdminActionBar
        status={
          updateSeaFreightMutation.isPending
            ? "海運費率儲存中，請勿重複送出。"
            : ratesDirty
              ? "品類、排序或計費規則尚未儲存。"
              : ratesSaved
                ? "海運費率與計費規則已儲存。"
                : !hasLoadedRates.current
                  ? "完整海運費率尚未載入，禁止儲存。"
                  : "已載入海運費率。"
        }
      >
        <Button
          onClick={handleSaveRates}
          disabled={
            !hasLoadedRates.current ||
            updateSeaFreightMutation.isPending ||
            showCategoryEditor
          }
        >
          <Save className="h-4 w-4" />
          {activeWork === "rules" ? "儲存常數" : "儲存費率"}
        </Button>
        <p className="text-xs text-muted-foreground">
          一次儲存全部品類、順序及計費規則；不包含偏遠派送或共用海快設定。
        </p>
        {ratesSaveError && (
          <p role="alert" className="text-sm text-destructive">
            未儲存：{ratesSaveError}；草稿已保留。
          </p>
        )}
      </AdminActionBar>
    </AdminRecordShell>
  );
  const remoteContent = (
    <AdminWorkSections
      label="偏遠派送工作"
      beforeSelect={() => canLeaveWork()}
      disabled={saving}
      sections={[
        {
          id: "areas",
          label: "地區清單與設定",
          content: (
            <>
              <div
                hidden={showAddArea || showRemoteImport}
                inert={showAddArea || showRemoteImport ? true : undefined}
                className="space-y-4"
              >
                {" "}
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-base flex items-center gap-2">
                          <MapPin className="h-4 w-4" /> 偏遠地區派送費
                        </CardTitle>
                        <CardDescription className="text-xs mt-1">
                          <UiText
                            id="copy.765adfb7a39c6aec8178"
                            fallback={
                              "依已確認全區郵碼或詳細地址規則收取額外派送費用（每立方米起價）；不從群組標籤推算涵蓋範圍。"
                            }
                          />
                        </CardDescription>
                      </div>
                      <div className="flex gap-2 flex-wrap justify-end">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={reloadRemoteAreas}
                          disabled={
                            remoteAreaQuery.isFetching ||
                            updateRemoteAreaMutation.isPending
                          }
                        >
                          重新載入
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={
                            remoteBusy || showAddArea || !addressRulesSupported
                          }
                          onClick={() => {
                            setRemoteImportError(null);
                            setRemoteImportPreview(null);
                            setShowRemoteImport(true);
                          }}
                        >
                          匯入地區JSON
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={remoteBusy}
                          onClick={() => {
                            setEditingAreaId(null);
                            setNewAreaName("");
                            setNewAreaFee(0);
                            setNewAreaLocations("");
                            setNewAreaLevel("remote_1");
                            setNewAreaZipCodes("");
                            setAddressRuleDrafts([]);
                            setAddressRulesChanged(false);
                            setAreaError(null);
                            setAreaInitial(
                              JSON.stringify(
                                remoteAreaFormValue(
                                  "",
                                  0,
                                  "",
                                  "remote_1",
                                  "",
                                  []
                                )
                              )
                            );
                            setShowAddArea(true);
                          }}
                          className="gap-1.5"
                        >
                          <Plus className="h-3.5 w-3.5" /> 新增地區
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="text-xs text-muted-foreground">
                      {REMOTE_DELIVERY_DISCLAIMER}
                    </p>
                    {remoteAreaQuery.isLoading && (
                      <p
                        role="status"
                        className="text-sm text-muted-foreground"
                      >
                        <UiText
                          id="copy.43760f90ef3c3e4d4549"
                          fallback={
                            "正在載入完整地區設定，載入成功前不能編輯或保存。"
                          }
                        />
                      </p>
                    )}
                    {(remoteAreaQuery.isError || remoteLoadError) && (
                      <div
                        role="alert"
                        className="rounded border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
                      >
                        <p>
                          偏遠地區設定載入失敗，禁止保存；不會使用預設值覆蓋已儲存設定。
                        </p>
                        <p className="mt-1 text-xs">
                          {remoteLoadError || remoteAreaQuery.error?.message}
                        </p>
                        <p className="mt-1 text-xs">
                          <UiText
                            id="copy.24525962f751b711a607"
                            fallback={
                              "請重新載入。尚未儲存的草稿不會自動覆蓋。"
                            }
                          />
                        </p>
                      </div>
                    )}
                    {remoteReady && !addressRulesSupported && (
                      <p role="alert" className="text-xs text-amber-700">
                        伺服器尚未支援詳細地址規則；規則表單已停用，包含規則的設定禁止儲存。請待相容程式上線後重新載入，不會假儲存成功。
                      </p>
                    )}
                    {remoteReady && (
                      <p className="text-xs text-muted-foreground">
                        {remoteDirty
                          ? "尚未儲存的地區草稿"
                          : "已載入已儲存設定"}
                        <UiText
                          id="copy.014f8787d6f0a90bec02"
                          fallback={
                            "；同價群組仍保留各自 ID、名稱、地名和郵碼。新增／編輯後需按「儲存地區」才會生效。"
                          }
                        />
                      </p>
                    )}
                    {showAddArea && (
                      <p role="status" className="text-xs text-amber-700">
                        <UiText
                          id="copy.51b1598127f0a999d329"
                          fallback={
                            "地區編輯視窗尚未套用，請先更新或取消，再儲存地區。"
                          }
                        />
                      </p>
                    )}
                    {remoteWarnings.length > 0 && (
                      <div
                        role="alert"
                        className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 space-y-1"
                      >
                        <p className="font-semibold">
                          <UiText
                            id="copy.c1c95ace5371d527b43f"
                            fallback={
                              "設定警告／待營運確認（保留現有費率與範圍）"
                            }
                          />
                        </p>
                        <p>
                          <UiText
                            id="copy.0cc4e6181baaec3dcc77"
                            fallback={
                              "包含載入時既有警告及草稿驗證。草稿尚未生效；已儲存設定的警告會在保存成功或重新載入後更新。"
                            }
                          />
                        </p>
                        {remoteWarnings.map((warning, index) => (
                          <p
                            key={`${warning.code}-${warning.zoneId ?? "all"}-${index}`}
                          >
                            {warning.zoneId && (
                              <span className="font-mono">
                                [{warning.zoneId}]{" "}
                              </span>
                            )}
                            {warning.message}
                          </p>
                        ))}
                      </div>
                    )}
                    {remoteReady && remoteDraftStatus.error && (
                      <p role="alert" className="text-sm text-destructive">
                        草稿不能保存：{remoteDraftStatus.error}
                      </p>
                    )}
                    {remoteSaveError && (
                      <div
                        role="alert"
                        className="rounded border border-destructive/30 p-3 text-sm text-destructive"
                      >
                        <p>地區設定未儲存：{remoteSaveError}</p>
                        <p className="mt-1 text-xs">
                          草稿已保留。若版本已變更，請重新載入並核對差異，不要直接覆寫他人的設定。
                        </p>
                      </div>
                    )}
                    <p className="text-xs text-amber-700">
                      <UiText
                        id="copy.566fc21edd79b075347e"
                        fallback={
                          "空全區郵碼收費群組可保留並儲存：有完整詳細規則時僅比對該細範圍，沒有規則時僅供手動選擇／人工確認，不是一般地區。多義地名、香山／300、陽明山、梨山、宜蘭其他地區與全縣例外，請先確認範圍；系統不會推測或自動補郵碼。"
                        }
                      />
                    </p>
                    {/* 地區列表 */}
                    <div className="space-y-2">
                      <Input
                        aria-label="搜尋偏遠地區"
                        placeholder="搜尋地區名稱、代碼或郵遞區號"
                        value={areaSearch}
                        onChange={event => setAreaSearch(event.target.value)}
                      />
                      {remoteAreas
                        .filter(item =>
                          `${item.name} ${item.id} ${item.areas.join(" ")} ${item.zipCodes.join(" ")}`
                            .toLocaleLowerCase()
                            .includes(areaSearch.trim().toLocaleLowerCase())
                        )
                        .map(item => (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center gap-3 p-3 rounded-lg border bg-muted/20 hover:bg-muted/40 transition-colors"
                          >
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-medium text-sm">
                                  {item.name}
                                </span>
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-semibold ${item.fee === 0 ? "bg-emerald-100 text-emerald-700" : item.fee >= 5000 ? "bg-red-100 text-red-700" : item.fee >= 3000 ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"}`}
                                >
                                  {formatAdminRemotePrice(item.fee)}
                                </span>
                                <span className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                                  {item.addressRules?.length ?? 0} 個詳細規則
                                </span>
                                {item.addressRules?.some(
                                  rule => rule.requiresConfirmation
                                ) && (
                                  <span className="text-xs text-amber-700">
                                    {
                                      item.addressRules.filter(
                                        rule => rule.requiresConfirmation
                                      ).length
                                    }{" "}
                                    個需客服確認
                                  </span>
                                )}
                                {item.zipCodes && item.zipCodes.length > 0 && (
                                  <span className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                                    {item.zipCodes.length} 個全區郵遞區號
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] font-mono text-muted-foreground mt-1">
                                ID：{item.id}
                              </p>
                              {item.areas.length > 0 && (
                                <p className="text-xs text-muted-foreground mt-1">
                                  包含地名：{item.areas.join("、")}
                                </p>
                              )}
                              {item.fee > 0 && item.zipCodes.length === 0 && (
                                <p className="text-xs text-amber-700 mt-1">
                                  <UiText
                                    id="copy.6133476976e7d352b368"
                                    fallback={
                                      "沒有全區郵碼涵蓋：僅依完整詳細規則判別，其他範圍仍須手動選擇／人工確認；不會把細規則郵碼當成全區收費。"
                                    }
                                  />
                                </p>
                              )}
                              {item.zipCodes && item.zipCodes.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {item.zipCodes.slice(0, 15).map((zip, i) => (
                                    <span
                                      key={i}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded bg-background border text-xs font-mono"
                                    >
                                      {zip}
                                    </span>
                                  ))}
                                  {item.zipCodes.length > 15 && (
                                    <span className="text-xs text-muted-foreground self-center">
                                      …及其他 {item.zipCodes.length - 15} 個
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                            <div className="flex gap-1 shrink-0">
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={remoteBusy}
                                aria-label={`編輯 ${item.name}`}
                                onClick={() => handleEditArea(item)}
                                className="gap-1 text-muted-foreground hover:text-foreground"
                              >
                                <Settings2 className="h-3.5 w-3.5" />
                                編輯
                              </Button>
                              {item.fee !== 0 && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={remoteBusy}
                                  aria-label={`刪除 ${item.name}`}
                                  onClick={() => handleDeleteArea(item.id)}
                                  className="gap-1 text-muted-foreground hover:text-destructive"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  刪除
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                    </div>
                  </CardContent>
                </Card>
                <AdminActionBar
                  status={
                    updateRemoteAreaMutation.isPending
                      ? "地區設定儲存中，請勿重複送出。"
                      : remoteDirty
                        ? "地區草稿尚未儲存。"
                        : !remoteReady
                          ? "完整地區設定尚未載入，禁止儲存。"
                          : "已載入已儲存地區設定。"
                  }
                >
                  {" "}
                  <Button
                    onClick={handleSaveRemoteAreas}
                    disabled={
                      remoteBusy ||
                      showAddArea ||
                      showRemoteImport ||
                      !!remoteDraftStatus.error ||
                      (!addressRulesSupported &&
                        (remoteAreas.some(
                          item => item.addressRules !== undefined
                        ) ||
                          !!remoteSnapshot?.items.some(
                            item => item.addressRules !== undefined
                          )))
                    }
                    size="sm"
                    className="gap-1.5"
                  >
                    {updateRemoteAreaMutation.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    儲存地區
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    儲存整份地區、詳細規則與涵蓋設定，保留原版本核對；不儲存其他費率。
                  </p>
                </AdminActionBar>
              </div>
              <section
                hidden={!showAddArea}
                inert={!showAddArea ? true : undefined}
              >
                <AdminRecordShell
                  title={editingAreaId ? "編輯偏遠地區" : "新增偏遠地區"}
                  summary={`${editingAreaId || "新地區"}｜更新只套入地區草稿，須另按儲存地區才會生效。`}
                  dirty={areaDirty}
                  blocked={saving}
                  onBack={() => setShowAddArea(false)}
                  backLabel="返回地區清單"
                >
                  <AdminWorkSections
                    label="地區編輯內容"
                    sections={[
                      {
                        id: "details",
                        label: "地區資料",
                        content: (
                          <>
                            {" "}
                            <fieldset disabled={remoteBusy} className="min-w-0">
                              {" "}
                              <div className="space-y-4">
                                <div>
                                  <Label htmlFor="rate-area-name">
                                    地區名稱 *
                                  </Label>
                                  <Input
                                    id="rate-area-name"
                                    value={newAreaName}
                                    onChange={e =>
                                      setNewAreaName(e.target.value)
                                    }
                                    placeholder="例如：花東偏遠地區"
                                    className="mt-1"
                                  />
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                  <div>
                                    <Label>偏遠等級</Label>
                                    <select
                                      value={newAreaLevel}
                                      disabled={remoteBusy}
                                      onChange={e =>
                                        setNewAreaLevel(
                                          e.target.value as
                                            | "normal"
                                            | "remote_1"
                                            | "remote_2"
                                            | "island"
                                        )
                                      }
                                      className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                                    >
                                      <option value="normal">一般地區</option>
                                      <option value="remote_1">
                                        本島偏遠地區
                                      </option>
                                      <option value="remote_2">
                                        花東偏遠地區
                                      </option>
                                      <option value="island">離島地區</option>
                                    </select>
                                  </div>
                                  <div>
                                    <Label>
                                      <UiText
                                        id="copy.e4175807a5a040f81da8"
                                        fallback={"派送費起價（TWD/方）"}
                                      />
                                    </Label>
                                    <div className="relative mt-1">
                                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                                        NT$
                                      </span>
                                      <Input
                                        type="number"
                                        min={0}
                                        disabled={remoteBusy}
                                        value={
                                          Number.isNaN(newAreaFee)
                                            ? ""
                                            : newAreaFee
                                        }
                                        onChange={e =>
                                          setNewAreaFee(
                                            e.target.value === ""
                                              ? NaN
                                              : Number(e.target.value)
                                          )
                                        }
                                        className="pl-10"
                                        placeholder="2000"
                                      />
                                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                                        ／方起
                                      </span>
                                    </div>
                                  </div>
                                </div>
                                <div>
                                  <Label>
                                    <UiText
                                      id="copy.c1dd8ea7d3d2ef01a83f"
                                      fallback={
                                        "全區郵遞區號（整個行政區涵蓋）"
                                      }
                                    />
                                  </Label>
                                  <p className="text-xs text-muted-foreground mt-0.5 mb-1">
                                    <UiText
                                      id="copy.9c7395662d4181b91ac8"
                                      fallback={
                                        "輸入已確認的有效 3 碼郵遞區號，用逗號、空格或換行分隔。格式錯誤、組內或跨組重複都不能保存，不會自動移除錯字。"
                                      }
                                    />
                                  </p>
                                  <p className="text-xs text-amber-700 mb-1">
                                    <UiText
                                      id="copy.b3c663c52c0f5e9bf9a2"
                                      fallback={
                                        "局部里／道路／地標的郵碼請只填下方詳細規則，不能加入此全區欄位；同郵碼的其他地址不會因此收取此群組費率。"
                                      }
                                    />
                                  </p>
                                  <textarea
                                    value={newAreaZipCodes}
                                    disabled={remoteBusy}
                                    onChange={e =>
                                      setNewAreaZipCodes(e.target.value)
                                    }
                                    placeholder="例如：972, 974, 975, 976"
                                    rows={3}
                                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-mono ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  />
                                  {newAreaZipCodes && (
                                    <p className="text-xs text-muted-foreground mt-1">
                                      已輸入{" "}
                                      {
                                        parseRemoteAreaZipCodes(newAreaZipCodes)
                                          .length
                                      }
                                      <UiText
                                        id="copy.d0ffc3335ebe9d58f96f"
                                        fallback={
                                          "筆郵碼；更新時會驗證格式、有效郵碼及重複情形。"
                                        }
                                      />
                                    </p>
                                  )}
                                  {newAreaFee > 0 &&
                                    parseRemoteAreaZipCodes(newAreaZipCodes)
                                      .length === 0 && (
                                      <p className="text-xs text-amber-700 mt-1">
                                        <UiText
                                          id="copy.2a39d29706425e14f074"
                                          fallback={
                                            "可保留空全區郵碼並儲存此收費群組；僅依完整詳細規則判別，其餘範圍須手動選擇／人工確認，不是一般地區。不會從下方地名或細規則自動補全區郵碼。"
                                          }
                                        />
                                      </p>
                                    )}
                                </div>
                                <div>
                                  <Label>
                                    <UiText
                                      id="copy.c4fc50393723b8a84f1f"
                                      fallback={
                                        "包含地區名稱（保留逐項手動選擇地名）"
                                      }
                                    />
                                  </Label>
                                  <p className="text-xs text-muted-foreground mt-0.5 mb-1">
                                    <UiText
                                      id="copy.873bca9e844206a1a95e"
                                      fallback={
                                        "多個地區請用逗號、頓號或換行分隔。群組名稱只作標籤，不會取代這些地名或拆斜線推算郵碼。"
                                      }
                                    />
                                  </p>
                                  <textarea
                                    value={newAreaLocations}
                                    disabled={remoteBusy}
                                    onChange={e =>
                                      setNewAreaLocations(e.target.value)
                                    }
                                    placeholder="例如：花蓮市、吉安鄉、新城鄉"
                                    rows={2}
                                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  />
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  {REMOTE_DELIVERY_DISCLAIMER}
                                </p>
                              </div>
                            </fieldset>
                          </>
                        ),
                      },
                      {
                        id: "addressRules",
                        label: "詳細地址規則",
                        content: (
                          <>
                            {" "}
                            <RemoteAddressRuleEditor
                              drafts={addressRuleDrafts}
                              fee={newAreaFee}
                              disabled={remoteBusy}
                              supported={addressRulesSupported}
                              onChange={drafts => {
                                setAddressRuleDrafts(drafts);
                                setAddressRulesChanged(true);
                              }}
                            />
                          </>
                        ),
                      },
                      {
                        id: "review",
                        label: "核對本地區草稿",
                        content: (
                          <section
                            className="space-y-3 rounded border p-4"
                            aria-label="本地區草稿核對"
                          >
                            <h3 className="font-semibold">
                              {newAreaName || "未填地區名稱"}
                            </h3>
                            <p className="text-sm">
                              地區代碼：{editingAreaId || "新增時產生"}；等級：
                              {newAreaLevel}；
                              {Number.isFinite(newAreaFee)
                                ? formatAdminRemotePrice(newAreaFee)
                                : "派送費待填"}
                            </p>
                            <p className="text-sm">
                              全區郵碼：{newAreaZipCodes || "無全區郵碼"}
                              ；地名：{newAreaLocations || "無"}
                            </p>
                            {addressRuleDrafts.map((draft, index) => (
                              <article
                                key={index}
                                className="rounded border p-3 text-sm break-words"
                              >
                                <h4 className="font-medium">
                                  {draft.rule.label || "未填標籤"}｜
                                  {draft.rule.id}
                                </h4>
                                <p>
                                  {draft.rule.county}
                                  {draft.rule.district}；規則郵碼{" "}
                                  {draft.zipCodesText}；比對詞{" "}
                                  {draft.matchTermsText || "無"}；
                                  {draft.rule.requiresConfirmation
                                    ? "需客服確認"
                                    : "不需客服確認"}
                                </p>
                                <p>來源／備註：{draft.rule.note || "無"}</p>
                              </article>
                            ))}
                            <p className="text-sm text-amber-700">
                              更新只套入本頁草稿，不會保存或測試地址；仍須返回地區清單按儲存地區。
                            </p>
                          </section>
                        ),
                      },
                    ]}
                  />
                  <AdminActionBar
                    status={
                      areaDirty
                        ? "本地區尚未套入草稿。"
                        : "請核對此地區與詳細地址規則。"
                    }
                  >
                    {areaError && (
                      <p role="alert" className="text-sm text-destructive">
                        {areaError}
                      </p>
                    )}
                    <Button disabled={remoteBusy} onClick={handleAddArea}>
                      {editingAreaId ? "更新草稿" : "新增至草稿"}
                    </Button>
                  </AdminActionBar>
                </AdminRecordShell>
              </section>
              <section
                hidden={!showRemoteImport}
                inert={!showRemoteImport ? true : undefined}
              >
                <AdminRecordShell
                  title="匯入完整偏遠地區設定"
                  summary="先驗證完整內容，再核對全部群組；確認套用只取代本頁地區草稿，不會立即保存。"
                  dirty={showRemoteImport && !!remoteImportText.trim()}
                  blocked={saving}
                  onBack={() => setShowRemoteImport(false)}
                  backLabel="返回地區清單"
                >
                  <div className="space-y-4">
                    {" "}
                    <p className="text-sm text-amber-800">
                      <UiText
                        id="copy.46baf889a2e10d845984"
                        fallback={
                          "將取代本頁偏遠設定草稿，不會立即修改正式資料。必須含目前expectedRevision、完整zones與規則確認欄位；核對全部群組後再按「儲存地區」。不會更改貨物品類或其他費率。"
                        }
                      />
                    </p>
                    <Label htmlFor="remote-import-json">完整地區JSON</Label>
                    <Textarea
                      id="remote-import-json"
                      value={remoteImportText}
                      onChange={event => {
                        setRemoteImportText(event.target.value);
                        setRemoteImportPreview(null);
                      }}
                      disabled={remoteBusy}
                      maxLength={200000}
                      className="field-sizing-fixed h-64 min-h-64 max-h-64 overflow-y-auto font-mono text-xs"
                    />
                    {remoteImportError && (
                      <p role="alert" className="text-sm text-destructive">
                        {remoteImportError}
                      </p>
                    )}
                  </div>
                  {remoteImportPreview && (
                    <section
                      aria-label="完整匯入核對"
                      className="space-y-3 rounded border p-4"
                    >
                      <h3 className="font-semibold">
                        核對全部 {remoteImportPreview.items.length} 組地區
                      </h3>
                      <p className="text-sm">
                        目前版本：{remoteImportPreview.revision}；原草稿{" "}
                        {remoteAreas.length} 組將被整份取代。
                      </p>
                      {remoteImportPreview.items.map(item => (
                        <article
                          key={item.id}
                          className="rounded border p-3 text-sm space-y-2"
                        >
                          <h4 className="font-medium">
                            {item.name}｜{item.id}｜
                            {formatAdminRemotePrice(item.fee)}
                          </h4>
                          <p>
                            等級：{item.level}；全區郵碼：
                            {item.zipCodes.join("、") || "無全區郵碼"}；地名：
                            {item.areas.join("、") || "無"}
                          </p>
                          {item.addressRules?.map(rule => (
                            <p key={rule.id}>
                              詳細規則：{rule.id}／{rule.label}；
                              {rule.scopeType}；{rule.county}
                              {rule.district}；郵碼 {rule.zipCodes.join("、")}
                              ；比對詞 {rule.matchTerms.join("、")}；
                              {rule.requiresConfirmation
                                ? "需客服確認"
                                : "不需客服確認"}
                              ；{rule.note || "無備註"}
                            </p>
                          ))}
                        </article>
                      ))}
                      <AdminRuleHelp title="匯入涵蓋範圍設定">
                        <pre className="whitespace-pre-wrap break-words">
                          {JSON.stringify(
                            remoteImportPreview.coveragePolicy ?? {},
                            null,
                            2
                          )}
                        </pre>
                      </AdminRuleHelp>
                      {remoteImportPreview.warnings.map((warning, index) => (
                        <p key={index} role="alert" className="text-amber-700">
                          {warning.zoneId} {warning.message}
                        </p>
                      ))}
                    </section>
                  )}
                  <AdminActionBar
                    status={
                      remoteImportPreview
                        ? "驗證已完成，請核對全部群組後才確認套用。"
                        : "匯入尚未套用；請先驗證完整內容。"
                    }
                  >
                    <Button
                      variant="outline"
                      onClick={verifyRemoteImport}
                      disabled={remoteBusy || !remoteImportText.trim()}
                    >
                      驗證並預覽完整匯入
                    </Button>
                    <Button
                      onClick={handleImportRemoteDraft}
                      disabled={remoteBusy || !remoteImportPreview}
                    >
                      確認套用地區草稿（不儲存）
                    </Button>
                  </AdminActionBar>
                </AdminRecordShell>
              </section>
            </>
          ),
        },
        {
          id: "test",
          label: "地址測試（已儲存設定）",
          content: (
            <Card>
              <CardContent className="pt-4">
                {" "}
                {/* 地址判別測試 */}
                <div className="border-t pt-4">
                  <Label className="text-sm font-medium flex items-center gap-1.5 mb-2">
                    <Search className="h-3.5 w-3.5" />
                    <UiText
                      id="copy.4a978a70513b8baf41c3"
                      fallback={"地址判別測試（已儲存設定）"}
                    />
                  </Label>
                  <p className="text-xs text-muted-foreground mb-2">
                    <UiText
                      id="copy.e1e1224617a5d584c06e"
                      fallback={
                        "此測試只讀伺服器目前已儲存設定，不套用本頁尚未儲存的草稿。需先儲存地區，才可驗證變更；未知或待確認結果不能視為免收派送費。"
                      }
                    />
                  </p>
                  {remoteDirty && (
                    <p className="text-xs text-amber-700 mb-2">
                      <UiText
                        id="copy.3ec62f013a9539babaa6"
                        fallback={"目前有未儲存草稿，以下結果仍是已儲存設定。"}
                      />
                    </p>
                  )}
                  <div className="relative">
                    <Input
                      value={testAddress}
                      disabled={remoteBusy}
                      aria-label="以已儲存設定測試地址"
                      onChange={e => handleTestAddressChange(e.target.value)}
                      placeholder="輸入地址測試，例如：974 或 花蓮縣壽豐鄉..."
                      className="pr-10"
                    />
                    {testDetecting ? (
                      <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
                    ) : (
                      <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    )}
                  </div>
                  {testError && (
                    <p role="alert" className="text-xs text-destructive mt-2">
                      已儲存設定測試失敗：{testError}；不能視為免收派送費。
                    </p>
                  )}
                  {testResult && (
                    <div className="mt-2 space-y-2">
                      <p className="text-xs text-muted-foreground">
                        已儲存設定測試地址：{testedAddress}
                      </p>
                      {isRemoteResultUsable(testResult) ? (
                        <RemoteAreaBadge
                          isRemote={testResult.isRemote}
                          level={testResult.level}
                          label={testResult.label}
                          fee={testResult.fee}
                          matchedCity={testResult.matchedCity}
                          matchedDistrict={testResult.matchedDistrict}
                          confidence={testResult.confidence}
                        />
                      ) : (
                        <p role="alert" className="text-sm text-amber-700">
                          <UiText
                            id="copy.94f484019bd2d7b5e2de"
                            fallback={
                              "需要人工確認，不能判為一般地區或免收派送費。"
                            }
                          />
                          {testResult.reason ||
                            "請補充完整縣市行政區，或核對設定涵蓋範圍。"}
                        </p>
                      )}
                      {isRemoteResultUsable(testResult) && (
                        <p className="text-xs text-muted-foreground">
                          {formatAdminRemotePrice(testResult.fee)}
                        </p>
                      )}
                      <div className="text-xs text-muted-foreground bg-muted/50 rounded p-2 space-y-0.5">
                        <p>
                          判別方式：
                          {testResult.matchMethod === "address_rule"
                            ? "詳細地址規則"
                            : testResult.matchMethod === "zipcode"
                              ? "郵遞區號比對"
                              : testResult.matchMethod === "address_parse"
                                ? "地址解析"
                                : testResult.matchMethod === "fuzzy"
                                  ? "模糊匹配"
                                  : "未匹配"}
                        </p>
                        {testResult.resolutionStatus && (
                          <p>
                            狀態：
                            {(
                              {
                                matched: "已匹配",
                                unresolved: "未能辨識",
                                ambiguous: "多義，需補充縣市",
                                conflict: "地址與郵碼矛盾",
                                config_gap: "設定涵蓋待確認",
                              } as Record<string, string>
                            )[testResult.resolutionStatus] || "待確認"}
                          </p>
                        )}
                        {testResult.matchedZipCode && (
                          <p>匹配郵遞區號：{testResult.matchedZipCode}</p>
                        )}
                        <p>
                          信心度：
                          {testResult.confidence === "high"
                            ? "高"
                            : testResult.confidence === "medium"
                              ? "中"
                              : "低"}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ),
        },
      ]}
    />
  );
  return (
    <div className="min-w-0 space-y-5">
      <header>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <DollarSign className="h-6 w-6 text-primary" />
          費率管理
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          <UiText
            id="copy.76913faa4c0adf424a1b"
            fallback="管理貨物品類、海運運費費率、計費常數和偏遠地區派送費"
          />
        </p>
      </header>
      <AdminWorkSections
        label="費率設定工作"
        active={activeWork}
        disabled={saving}
        beforeSelect={next => canSelectRateWork(next, saving) && canLeaveWork()}
        onSelect={next => {
          if (canSelectRateWork(next, saving)) setActiveWork(next);
        }}
        sections={[
          { ...RATE_WORKS[0], content: categoryContent },
          { ...RATE_WORKS[1], content: rulesContent },
          { ...RATE_WORKS[2], content: remoteContent },
          {
            ...RATE_WORKS[3],
            content: (
              <>
                {" "}
                <SeaExpressAdminSettings
                  rates={seaExpressRates}
                  loadError={seaExpressLoadError}
                  dirty={seaExpressDirty}
                  saved={seaExpressSaved}
                  saveError={seaExpressSaveError}
                  busy={updateSeaExpressMutation.isPending}
                  onChange={setSeaExpressRates}
                  onSave={handleSaveSeaExpress}
                  onReload={() => {
                    void utils.calculator.config.invalidate();
                  }}
                />
              </>
            ),
          },
        ]}
      />
      {/* ─── Delete Category Confirm Dialog ─── */}
      <Dialog
        open={!!showDeleteConfirm}
        onOpenChange={() => setShowDeleteConfirm(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-destructive flex items-center gap-2">
              <Trash2 className="h-5 w-5" /> 確認刪除品類
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm">
              確定要刪除品類「
              <span className="font-semibold">
                {showDeleteConfirm
                  ? rates.categories[showDeleteConfirm]?.name
                  : ""}
              </span>
              」嗎？
            </p>
            <div className="flex items-start gap-2 p-3 rounded bg-amber-50 text-amber-700 text-xs">
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>
                <UiText
                  id="copy.35799c3ad92f84cf0fac"
                  fallback={
                    "刪除後需點擊「儲存費率」才會生效。如果有客戶的訂單使用了此品類，歷史紀錄不會受到影響。"
                  }
                />
              </span>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowDeleteConfirm(null)}
            >
              取消
            </Button>
            <Button
              variant="destructive"
              disabled={saving}
              onClick={() =>
                showDeleteConfirm && handleDeleteCategory(showDeleteConfirm)
              }
            >
              確認刪除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Local, prop-driven repeater: changes remain draft-only until the full atomic save. */
export function RemoteAddressRuleEditor({
  drafts,
  fee,
  disabled,
  supported,
  onChange,
}: {
  drafts: AdminRemoteAddressRuleDraft[];
  fee: number;
  disabled: boolean;
  supported: boolean;
  onChange: (drafts: AdminRemoteAddressRuleDraft[]) => void;
}) {
  const update = (
    index: number,
    field: Parameters<typeof updateAddressRuleDraft>[1],
    value: string | boolean
  ) => {
    onChange(
      drafts.map((draft, i) =>
        i === index ? updateAddressRuleDraft(draft, field, value) : draft
      )
    );
  };
  return (
    <section aria-label="詳細地址規則" className="space-y-3 border-t pt-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-sm font-semibold">
            詳細地址規則（{drafts.length} 個）
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            所有規則繼承此群組
            {Number.isFinite(fee)
              ? ` ${formatAdminRemotePrice(fee)}`
              : "派送費起價"}
            ，不另設單價。
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || !supported}
          onClick={() =>
            onChange([
              ...drafts,
              createEmptyAddressRuleDraft(
                `rule_${globalThis.crypto.randomUUID()}`
              ),
            ])
          }
          className="gap-1.5"
        >
          <Plus className="h-3.5 w-3.5" />
          新增詳細規則
        </Button>
      </div>
      <p className="text-xs text-amber-700">
        <UiText
          id="copy.4b5fe5b8cee7bcb6834f"
          fallback={
            "規則郵碼只限制此條詳細地址，絕不加入全區郵碼涵蓋。不同細規則可共用三碼郵碼；相同細度不同費率的重疊命中需客服確認。"
          }
        />
      </p>
      <p className="text-xs text-muted-foreground">
        <UiText
          id="copy.797fb10ac427614233cd"
          fallback={
            "請填已核對的縣市與行政區。比對詞是里名、路名、地名字面詞，不是正規表示式；不編造未確認路段或六碼門牌。邊界未決請勾選需客服確認並註明來源。"
          }
        />
      </p>
      {!supported && (
        <p role="alert" className="text-xs text-amber-700">
          <UiText
            id="copy.bea44f24cadc18167468"
            fallback={
              "伺服器尚未支援詳細地址規則，表單已停用；請待相容程式上線後重新載入。"
            }
          />
        </p>
      )}
      {drafts.length === 0 && (
        <p className="text-xs text-muted-foreground rounded border border-dashed p-3">
          <UiText
            id="copy.79b43d8fbc5cbe9809c7"
            fallback={
              "尚無詳細規則。局部地名請新增規則，不要將整個行政區郵碼加入全區欄位。"
            }
          />
        </p>
      )}
      {drafts.map((draft, index) => {
        const prefix = `address-rule-${index}`;
        return (
          <fieldset
            key={index}
            disabled={disabled || !supported}
            className="rounded-lg border p-3 space-y-3 min-w-0 disabled:opacity-60"
          >
            <legend className="text-xs font-semibold px-1">
              規則 {index + 1}：{draft.rule.label || "未填標籤"}
              {draft.rule.requiresConfirmation ? " · 需客服確認" : ""}
            </legend>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`刪除詳細規則 ${index + 1}`}
                className="h-7 gap-1 text-destructive"
                onClick={() => onChange(drafts.filter((_, i) => i !== index))}
              >
                <Trash2 className="h-3.5 w-3.5" />
                刪除規則
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor={`${prefix}-id`}>規則 ID *</Label>
                <Input
                  id={`${prefix}-id`}
                  required
                  value={draft.rule.id}
                  maxLength={128}
                  onChange={e => update(index, "id", e.target.value)}
                  className="mt-1 font-mono"
                />
                <p className="text-[11px] text-muted-foreground mt-1">
                  <UiText
                    id="copy.698ac8f4bd717cac63c2"
                    fallback={"全設定唯一；既有 ID 請勿任意更換。"}
                  />
                </p>
              </div>
              <div>
                <Label htmlFor={`${prefix}-label`}>規則標籤 *</Label>
                <Input
                  id={`${prefix}-label`}
                  required
                  value={draft.rule.label}
                  maxLength={2000}
                  onChange={e => update(index, "label", e.target.value)}
                  className="mt-1"
                  placeholder="供客服／手選識別的範圍名稱"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label htmlFor={`${prefix}-scope`}>範圍類型 *</Label>
                <select
                  id={`${prefix}-scope`}
                  required
                  value={draft.rule.scopeType}
                  onChange={e => update(index, "scopeType", e.target.value)}
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="district">行政區（全區）</option>
                  <option value="village">村／里</option>
                  <option value="road">道路</option>
                  <option value="landmark">地名／地標</option>
                </select>
              </div>
              <div>
                <Label htmlFor={`${prefix}-county`}>縣市 *</Label>
                <Input
                  id={`${prefix}-county`}
                  required
                  value={draft.rule.county}
                  maxLength={128}
                  onChange={e => update(index, "county", e.target.value)}
                  className="mt-1"
                  placeholder="完整縣市名稱"
                />
              </div>
              <div>
                <Label htmlFor={`${prefix}-district`}>鄉鎮市區 *</Label>
                <Input
                  id={`${prefix}-district`}
                  required
                  value={draft.rule.district}
                  maxLength={128}
                  onChange={e => update(index, "district", e.target.value)}
                  className="mt-1"
                  placeholder="官方行政區名稱"
                />
              </div>
            </div>
            <div>
              <Label htmlFor={`${prefix}-zips`}>規則三碼郵碼 *</Label>
              <Input
                id={`${prefix}-zips`}
                required
                value={draft.zipCodesText}
                onChange={e => update(index, "zipCodesText", e.target.value)}
                className="mt-1 font-mono"
                placeholder="只填此規則行政區的三碼郵碼"
              />
              <p className="text-[11px] text-muted-foreground mt-1">
                <UiText
                  id="copy.8835ff4b74dac1014a85"
                  fallback={
                    "用逗號、空格分隔；不自動從縣市／行政區或比對詞補郵碼。"
                  }
                />
              </p>
            </div>
            <div>
              <Label htmlFor={`${prefix}-terms`}>
                里／路／地名字面比對詞
                {draft.rule.scopeType !== "district" ? " *" : ""}
              </Label>
              <textarea
                id={`${prefix}-terms`}
                required={draft.rule.scopeType !== "district"}
                value={draft.matchTermsText}
                rows={2}
                onChange={e => update(index, "matchTermsText", e.target.value)}
                className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="以逗號、頓號或換行分隔，勿輸入正規表示式"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                id={`${prefix}-confirmation`}
                type="checkbox"
                checked={draft.rule.requiresConfirmation === true}
                onChange={e =>
                  update(index, "requiresConfirmation", e.target.checked)
                }
                className="h-4 w-4 accent-primary focus-visible:ring-2 focus-visible:ring-ring"
              />
              <Label
                htmlFor={`${prefix}-confirmation`}
                className="text-xs text-amber-700"
              >
                <UiText
                  id="copy.c7e0ac34dbb2f4593d21"
                  fallback={"需客服確認（邊界／價格未決，不能當有效免收選擇）"}
                />
              </Label>
            </div>
            <div>
              <Label htmlFor={`${prefix}-note`}>來源／備註（選填）</Label>
              <textarea
                id={`${prefix}-note`}
                value={draft.rule.note ?? ""}
                maxLength={2000}
                rows={2}
                onChange={e => update(index, "note", e.target.value)}
                className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="記錄核對來源、業務邊界與未決事項；不自行推測"
              />
            </div>
          </fieldset>
        );
      })}
    </section>
  );
}
