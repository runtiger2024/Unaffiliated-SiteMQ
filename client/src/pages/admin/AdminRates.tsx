import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DollarSign, Save, Loader2, Info, Plus, Trash2, MapPin, Ship, Settings2, Weight, Ruler, Pencil, GripVertical, ArrowUp, ArrowDown, Package, Search, Mountain, CheckCircle2, Zap } from "lucide-react";
import { RemoteAreaBadge } from "@/components/RemoteAreaBadge";
import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";

export default function AdminRates() {
  return <AdminDashboardLayout><AdminRatesContent /></AdminDashboardLayout>;
}

interface RemoteAreaItem {
  id: string;
  name: string;
  fee: number;
  areas: string[];
  level: "normal" | "remote_1" | "remote_2" | "island";
  zipCodes: string[];
}

interface CategoryRate {
  name: string;
  description: string;
  weightRate: number;
  volumeRate: number;
  color?: string; // color key from PRESET_COLORS, e.g. "blue", "amber", "purple"
}

interface OversizedTier {
  threshold: number;
  fee: number;
}

// ─── Preset color palette for category cards ───
const PRESET_COLORS: Record<string, { label: string; bg: string; text: string; border: string; dot: string; preview: string }> = {
  blue:   { label: "蓝色",   bg: "bg-blue-50 dark:bg-blue-950/30",     text: "text-blue-700 dark:text-blue-300",     border: "border-blue-200 dark:border-blue-800",     dot: "bg-blue-500",   preview: "#3b82f6" },
  amber:  { label: "琥珀黃", bg: "bg-amber-50 dark:bg-amber-950/30",   text: "text-amber-700 dark:text-amber-300",   border: "border-amber-200 dark:border-amber-800",   dot: "bg-amber-500",  preview: "#f59e0b" },
  purple: { label: "紫色",   bg: "bg-purple-50 dark:bg-purple-950/30", text: "text-purple-700 dark:text-purple-300", border: "border-purple-200 dark:border-purple-800", dot: "bg-purple-500", preview: "#a855f7" },
  red:    { label: "紅色",   bg: "bg-red-50 dark:bg-red-950/30",       text: "text-red-700 dark:text-red-300",       border: "border-red-200 dark:border-red-800",       dot: "bg-red-500",    preview: "#ef4444" },
  emerald:{ label: "綠色",   bg: "bg-emerald-50 dark:bg-emerald-950/30", text: "text-emerald-700 dark:text-emerald-300", border: "border-emerald-200 dark:border-emerald-800", dot: "bg-emerald-500", preview: "#10b981" },
  rose:   { label: "玫瑰",   bg: "bg-rose-50 dark:bg-rose-950/30",     text: "text-rose-700 dark:text-rose-300",     border: "border-rose-200 dark:border-rose-800",     dot: "bg-rose-500",   preview: "#f43f5e" },
  cyan:   { label: "青色",   bg: "bg-cyan-50 dark:bg-cyan-950/30",     text: "text-cyan-700 dark:text-cyan-300",     border: "border-cyan-200 dark:border-cyan-800",     dot: "bg-cyan-500",   preview: "#06b6d4" },
  orange: { label: "橙色",   bg: "bg-orange-50 dark:bg-orange-950/30", text: "text-orange-700 dark:text-orange-300", border: "border-orange-200 dark:border-orange-800", dot: "bg-orange-500", preview: "#f97316" },
  gray:   { label: "灰色",   bg: "bg-muted/40",                        text: "text-foreground",                     border: "border-border",                           dot: "bg-muted-foreground", preview: "#6b7280" },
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
  const { data: configData, isLoading } = trpc.calculator.config.useQuery();
  const upsertSetting = trpc.admin.settings.upsert.useMutation({
    onSuccess: () => {
      toast.success("設定已儲存");
      utils.calculator.config.invalidate();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const updateSeaFreightMutation = trpc.calculator.updateSeaFreightRates.useMutation({
    onSuccess: () => {
      toast.success("海運費率與附加費規則已儲存");
      utils.calculator.config.invalidate();
    },
    onError: (e: any) => toast.error(e.message),
  });

  // ─── Rates State ───
  const [rates, setRates] = useState<RatesConfig>({
    categories: {
      general: { name: "一般傢俱", description: "沙發、床架床組、桌椅、櫃子、書架..", weightRate: 22, volumeRate: 125 },
      special_a: { name: "特殊傢俱A", description: "大理石、岩板傢俱、一般馬桶、床墊、地板..", weightRate: 32, volumeRate: 184 },
      special_b: { name: "特殊傢俱B", description: "門、背景岩板、鏡子、玻璃屏風、智能傢俱..", weightRate: 40, volumeRate: 224 },
      special_c: { name: "特殊傢俱C (電器類)", description: "智能馬桶、冰箱、洗衣機、熱泵..", weightRate: 50, volumeRate: 274 },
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

  // ─── Category Dialog State ───
  const [showCategoryDialog, setShowCategoryDialog] = useState(false);
  const [editingCategoryKey, setEditingCategoryKey] = useState<string | null>(null);
  const [categoryForm, setCategoryForm] = useState({
    key: "",
    name: "",
    description: "",
    weightRate: 0,
    volumeRate: 0,
    color: "blue",
  });
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);

  // ─── Remote Areas State ───
  const [remoteAreas, setRemoteAreas] = useState<RemoteAreaItem[]>([
    { id: "normal", name: "一般地區", fee: 0, areas: ["一般地區"], level: "normal", zipCodes: [] },
  ]);

  const [showAddArea, setShowAddArea] = useState(false);
  const [newAreaName, setNewAreaName] = useState("");
  const [newAreaFee, setNewAreaFee] = useState(0);
  const [newAreaLocations, setNewAreaLocations] = useState("");
  const [newAreaLevel, setNewAreaLevel] = useState<"normal" | "remote_1" | "remote_2" | "island">("remote_1");
  const [newAreaZipCodes, setNewAreaZipCodes] = useState("");
  const [editingAreaId, setEditingAreaId] = useState<string | null>(null);

  // ─── Sea Express Rates State ───
  const [seaExpressRates, setSeaExpressRates] = useState({
    ratePerKg: 45,
    volumeDivisor: 9000,
    actualWeightFactor: 0.5,
    minWeightForFreeDelivery: 11,
    underweightDeliveryFee: 100,
    minimumCharge: 200,
  });
  const hasLoadedSeaExpress = useRef(false);
  const updateSeaExpressMutation = trpc.calculator.updateSeaExpressRates.useMutation({
    onSuccess: () => { toast.success("海快費率已儲存"); utils.calculator.config.invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });

  // ─── Test Address Detection ───
  const [testAddress, setTestAddress] = useState("");
  const [testResult, setTestResult] = useState<any>(null);
  const [testDetecting, setTestDetecting] = useState(false);
  const testDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const detectMutation = trpc.calculator.detectRemoteArea.useMutation();
  const { data: remoteAreaConfig } = trpc.calculator.getRemoteAreaConfig.useQuery();

  // ─── Ordered category keys ───
  const orderedKeys = rates.categoryOrder && rates.categoryOrder.length > 0
    ? rates.categoryOrder.filter(k => k in rates.categories)
    : Object.keys(rates.categories);

  // ─── Load from DB (only once on initial load) ───
  const hasLoadedRates = useRef(false);
  const hasLoadedRemoteAreas = useRef(false);

  // Load sea express rates from DB once
  useEffect(() => {
    if (!hasLoadedSeaExpress.current && configData?.rates) {
      const r = configData.rates;
      if (r.seaExpress) {
        hasLoadedSeaExpress.current = true;
        setSeaExpressRates(prev => ({
          ...prev,
          ...r.seaExpress,
        }));
      }
    }
  }, [configData]);

  useEffect(() => {
    // Only load rates from DB once — never overwrite local edits after initial load
    if (!hasLoadedRates.current && configData?.rates) {
      const r = configData.rates;
      if (r.categories) {
        hasLoadedRates.current = true;
        setRates({
          categories: r.categories,
          constants: { ...{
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
          }, ...(r.constants || {}) },
          categoryOrder: r.categoryOrder || Object.keys(r.categories),
        });
      }
    }
    // Load remote area zipcode config (also only once)
    if (!hasLoadedRemoteAreas.current) {
      if (remoteAreaConfig?.zones) {
        const items: RemoteAreaItem[] = remoteAreaConfig.zones.map((z: any) => ({
          id: z.id,
          name: z.label,
          fee: z.fee,
          areas: z.zipCodes.length > 0 ? [] : ["一般地區"],
          level: z.level,
          zipCodes: z.zipCodes,
        }));
        if (items.length > 0) {
          hasLoadedRemoteAreas.current = true;
          setRemoteAreas(items);
        }
      } else if (configData?.remoteAreas) {
        const ra = configData.remoteAreas as Record<string, string[]>;
        const items: RemoteAreaItem[] = Object.entries(ra).map(([fee, areas]) => ({
          id: fee,
          name: areas.join("/"),
          fee: Number(fee),
          areas,
          level: "remote_1" as const,
          zipCodes: [],
        }));
        if (items.length > 0) {
          hasLoadedRemoteAreas.current = true;
          setRemoteAreas(items);
        }
      }
    }
  }, [configData, remoteAreaConfig]);

  // ─── Save Handlers ───
  const handleSaveRates = () => {
    updateSeaFreightMutation.mutate(rates);
  };

  const handleSaveRemoteAreas = () => {
    // Save old format for backward compat
    const remoteAreasObj: Record<string, string[]> = {};
    remoteAreas.forEach((item) => {
      remoteAreasObj[String(item.fee)] = item.areas.length > 0 ? item.areas : [item.name];
    });
    upsertSetting.mutate({ key: "remote_areas", value: remoteAreasObj, category: "shipping" });

    // Save new zipcode-based config
    const zones = remoteAreas.map((item) => ({
      id: item.id,
      label: item.name,
      level: item.level,
      fee: item.fee,
      zipCodes: item.zipCodes,
    }));
    upsertSetting.mutate({ key: "remote_area_zipcodes", value: { zones }, category: "shipping" });
  };

  // ─── Category Rate Update (inline) ───
  const updateCategoryRate = (key: string, field: "weightRate" | "volumeRate" | "name" | "description", value: string | number) => {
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

  const updateOversizedTier = (index: number, field: keyof OversizedTier, value: number) => {
    setRates(prev => ({
      ...prev,
      constants: {
        ...prev.constants,
        OVERSIZED_TIERS: prev.constants.OVERSIZED_TIERS.map((tier, tierIndex) =>
          tierIndex === index ? { ...tier, [field]: value } : tier
        ),
      },
    }));
  };

  const addOversizedTier = () => {
    setRates(prev => {
      const tiers = [...prev.constants.OVERSIZED_TIERS].sort((a, b) => a.threshold - b.threshold);
      const lastTier = tiers[tiers.length - 1] || { threshold: 200, fee: 1000 };
      return {
        ...prev,
        constants: {
          ...prev.constants,
          OVERSIZED_TIERS: [...tiers, {
            threshold: lastTier.threshold + prev.constants.OVERSIZED_STEP_CM,
            fee: lastTier.fee + prev.constants.OVERSIZED_STEP_FEE,
          }],
        },
      };
    });
  };

  const removeOversizedTier = (index: number) => {
    setRates(prev => ({
      ...prev,
      constants: {
        ...prev.constants,
        OVERSIZED_TIERS: prev.constants.OVERSIZED_TIERS.filter((_, tierIndex) => tierIndex !== index),
      },
    }));
  };

  // ─── Category CRUD ───
  const openAddCategory = () => {
    setEditingCategoryKey(null);
    setCategoryForm({ key: "", name: "", description: "", weightRate: 0, volumeRate: 0, color: "blue" });
    setShowCategoryDialog(true);
  };

  const openEditCategory = (key: string) => {
    const cat = rates.categories[key];
    if (!cat) return;
    setEditingCategoryKey(key);
    setCategoryForm({
      key,
      name: cat.name,
      description: cat.description,
      weightRate: cat.weightRate,
      volumeRate: cat.volumeRate,
      color: cat.color || LEGACY_COLOR_MAP[key] || "gray",
    });
    setShowCategoryDialog(true);
  };

  const handleSaveCategory = () => {
    if (!categoryForm.name.trim()) {
      toast.error("請輸入品類名稱");
      return;
    }
    if (categoryForm.weightRate <= 0 || categoryForm.volumeRate <= 0) {
      toast.error("費率必須大於 0");
      return;
    }

    const catData: CategoryRate = {
      name: categoryForm.name.trim(),
      description: categoryForm.description.trim(),
      weightRate: categoryForm.weightRate,
      volumeRate: categoryForm.volumeRate,
      color: categoryForm.color || "gray",
    };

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
        categoryOrder: [...(prev.categoryOrder || Object.keys(prev.categories)), newKey],
      }));
      toast.success(`品類「${catData.name}」已新增，請記得點擊「儲存費率」`);
    }
    setShowCategoryDialog(false);
  };

  const handleDeleteCategory = (key: string) => {
    const catName = rates.categories[key]?.name || key;
    setRates(prev => {
      const newCategories = { ...prev.categories };
      delete newCategories[key];
      const newOrder = (prev.categoryOrder || Object.keys(prev.categories)).filter(k => k !== key);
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
    if (!newAreaName.trim()) { toast.error("請輸入地區名稱"); return; }
    const areas = newAreaLocations.split(/[,，、\n]/).map(s => s.trim()).filter(Boolean);
    const zipCodes = newAreaZipCodes.split(/[,，、\n\s]/).map(s => s.trim()).filter(s => /^\d{3}$/.test(s));
    const id = editingAreaId || `custom_${Date.now()}`;

    const newItem: RemoteAreaItem = {
      id,
      name: newAreaName,
      fee: newAreaFee,
      areas,
      level: newAreaLevel,
      zipCodes,
    };

    if (editingAreaId) {
      setRemoteAreas(prev => prev.map(a => a.id === editingAreaId ? newItem : a));
    } else {
      setRemoteAreas(prev => [...prev, newItem]);
    }
    setShowAddArea(false);
    setNewAreaName("");
    setNewAreaFee(0);
    setNewAreaLocations("");
    setNewAreaLevel("remote_1");
    setNewAreaZipCodes("");
    setEditingAreaId(null);
  };

  const handleEditArea = (item: RemoteAreaItem) => {
    setEditingAreaId(item.id);
    setNewAreaName(item.name);
    setNewAreaFee(item.fee);
    setNewAreaLocations(item.areas.join("、"));
    setNewAreaLevel(item.level || "remote_1");
    setNewAreaZipCodes(item.zipCodes?.join(", ") || "");
    setShowAddArea(true);
  };

  const handleDeleteArea = (id: string) => {
    setRemoteAreas(prev => prev.filter(a => a.id !== id));
  };

  if (isLoading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <DollarSign className="h-6 w-6 text-primary" /> 費率管理
          </h1>
          <p className="text-muted-foreground text-sm mt-1">管理貨物品類、海運運費費率、計費常數和偏遠地區派送費</p>
        </div>
      </div>

      {/* ─── 貨物品類管理 + 海運運費費率 ─── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2"><Ship className="h-4 w-4" /> 貨物品類與運費費率</CardTitle>
              <CardDescription className="text-xs mt-1">管理貨物品類，每個品類分別設定「公斤重」和「材積重」費率，計費時取兩者較高者</CardDescription>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={openAddCategory} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" /> 新增品類
              </Button>
              <Button onClick={handleSaveRates} disabled={updateSeaFreightMutation.isPending} size="sm" className="gap-1.5">
                {updateSeaFreightMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}儲存費率
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {orderedKeys.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <Package className="h-10 w-10 mx-auto mb-3 opacity-50" />
              <p className="text-sm">尚未建立任何品類</p>
              <p className="text-xs mt-1">點擊「新增品類」開始建立貨物品類</p>
            </div>
          ) : (
            <div className="space-y-3">
              {orderedKeys.map((key, idx) => {
                const cat = rates.categories[key];
                if (!cat) return null;
                return (
                  <div key={key} className="border rounded-lg p-4 bg-muted/10 hover:bg-muted/20 transition-colors">
                    <div className="flex items-start gap-3">
                      {/* Sort Controls */}
                      <div className="flex flex-col gap-0.5 pt-1">
                        <button
                          onClick={() => moveCategoryUp(key)}
                          disabled={idx === 0}
                          className="h-5 w-5 flex items-center justify-center rounded hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <div className="h-5 w-5 flex items-center justify-center text-muted-foreground">
                          <GripVertical className="h-3 w-3" />
                        </div>
                        <button
                          onClick={() => moveCategoryDown(key)}
                          disabled={idx === orderedKeys.length - 1}
                          className="h-5 w-5 flex items-center justify-center rounded hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed"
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
                          <span className="font-semibold text-sm">{cat.name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono">{key}</span>
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-2">{cat.description || "無說明"}</p>

                        {/* Inline Rate Display */}
                        <div className="flex items-center gap-4 mt-2.5">
                          <div className="flex items-center gap-1.5 text-sm">
                            <Weight className="h-3.5 w-3.5 text-blue-500" />
                            <span className="text-muted-foreground text-xs">公斤重：</span>
                            <span className="font-mono font-semibold text-blue-600">${cat.weightRate}/KG</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-sm">
                            <Ruler className="h-3.5 w-3.5 text-emerald-500" />
                            <span className="text-muted-foreground text-xs">材積重：</span>
                            <span className="font-mono font-semibold text-emerald-600">${cat.volumeRate}/材</span>
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex gap-1 shrink-0">
                        <Button variant="ghost" size="sm" onClick={() => openEditCategory(key)} className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost" size="sm"
                          onClick={() => setShowDeleteConfirm(key)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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
            <span>計費方式：每件商品分別計算「總重量 × 公斤單價」和「總材積 × 材積單價」，取兩者較高者為該件運費。品類順序即為前台顯示順序。</span>
          </div>
        </CardContent>
      </Card>

      {/* ─── 計費常數 ─── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2"><Settings2 className="h-4 w-4" /> 計費常數</CardTitle>
              <CardDescription className="text-xs mt-1">單筆低消、超長費、超重費和材積換算常數</CardDescription>
            </div>
            <Button onClick={handleSaveRates} disabled={updateSeaFreightMutation.isPending} size="sm" className="gap-1.5">
              {updateSeaFreightMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}儲存常數
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* 單筆低消 */}
          <div className="p-4 rounded-lg border bg-amber-50/50 border-amber-200/50">
            <div className="flex items-center gap-2 mb-3">
              <DollarSign className="h-4 w-4 text-amber-600" />
              <span className="font-semibold text-sm text-amber-800">單筆低消</span>
              <span className="text-xs text-amber-600">（整筆訂單的最低運費金額）</span>
            </div>
            <div className="max-w-xs">
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">NT$</span>
                <Input
                  type="number"
                  value={rates.constants.MINIMUM_CHARGE}
                  onChange={(e) => updateConstant("MINIMUM_CHARGE", Number(e.target.value))}
                  className="pl-12"
                />
              </div>
              <p className="text-xs text-muted-foreground mt-1.5">當整筆訂單的基本運費加總低於此金額時，以此金額計費</p>
            </div>
          </div>

          {/* 超長費 + 超重費 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* 超長費 */}
            <div className="p-4 rounded-lg border bg-red-50/50 border-red-200/50">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Ruler className="h-4 w-4 text-red-600" />
                  <span className="font-semibold text-sm text-red-800">超長費級距</span>
                  <span className="text-xs text-red-600">（整筆訂單僅收最高級距一次）</span>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={addOversizedTier} className="h-7 gap-1 border-red-200 text-red-700 hover:bg-red-100">
                  <Plus className="h-3.5 w-3.5" />新增級距
                </Button>
              </div>
              <div className="space-y-2">
                {rates.constants.OVERSIZED_TIERS.map((tier, index) => (
                  <div key={`${tier.threshold}-${index}`} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-md border border-red-100 bg-background/70 p-2.5">
                    <div>
                      <Label className="text-[11px] text-muted-foreground">最長邊達到（含）</Label>
                      <div className="relative mt-1">
                        <Input type="number" min={1} value={tier.threshold} onChange={(e) => updateOversizedTier(index, "threshold", Number(e.target.value))} className="pr-8" />
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">cm</span>
                      </div>
                    </div>
                    <div>
                      <Label className="text-[11px] text-muted-foreground">整單收取</Label>
                      <div className="relative mt-1">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">NT$</span>
                        <Input type="number" min={0} value={tier.fee} onChange={(e) => updateOversizedTier(index, "fee", Number(e.target.value))} className="pl-9" />
                      </div>
                    </div>
                    <Button type="button" variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground hover:text-destructive" disabled={rates.constants.OVERSIZED_TIERS.length <= 1} onClick={() => removeOversizedTier(index)} aria-label={`刪除 ${tier.threshold}cm 級距`}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground pt-1">判定採 <strong>大於或等於（≥）</strong>；若命中多個級距，系統自動採用最高金額。</p>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <Label className="text-[11px] text-muted-foreground">最高級距後每增加 (cm)</Label>
                    <Input type="number" min={1} value={rates.constants.OVERSIZED_STEP_CM} onChange={(e) => updateConstant("OVERSIZED_STEP_CM", Number(e.target.value))} className="mt-1" />
                  </div>
                  <div>
                    <Label className="text-[11px] text-muted-foreground">每級距增加金額 (TWD)</Label>
                    <Input type="number" min={0} value={rates.constants.OVERSIZED_STEP_FEE} onChange={(e) => updateConstant("OVERSIZED_STEP_FEE", Number(e.target.value))} className="mt-1" />
                  </div>
                </div>
              </div>
            </div>

            {/* 超重費 */}
            <div className="p-4 rounded-lg border bg-orange-50/50 border-orange-200/50">
              <div className="flex items-center gap-2 mb-3">
                <Weight className="h-4 w-4 text-orange-600" />
                <span className="font-semibold text-sm text-orange-800">超重費</span>
                <span className="text-xs text-orange-600">（整筆訂單僅收一次）</span>
              </div>
              <div className="space-y-3">
                <div>
                  <Label className="text-xs text-muted-foreground">超重門檻 (kg)</Label>
                  <div className="relative mt-1">
                    <Input
                      type="number"
                      value={rates.constants.OVERWEIGHT_LIMIT}
                      onChange={(e) => updateConstant("OVERWEIGHT_LIMIT", Number(e.target.value))}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">kg</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">單件重量大於或等於此值即為超重件，整筆訂單僅收一次</p>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">超重費金額</Label>
                  <div className="relative mt-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">NT$</span>
                    <Input
                      type="number"
                      value={rates.constants.OVERWEIGHT_FEE}
                      onChange={(e) => updateConstant("OVERWEIGHT_FEE", Number(e.target.value))}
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
                <Label className="text-xs text-muted-foreground">體積除數 (cm³ → 材)</Label>
                <Input
                  type="number"
                  value={rates.constants.VOLUME_DIVISOR}
                  onChange={(e) => updateConstant("VOLUME_DIVISOR", Number(e.target.value))}
                  className="mt-1"
                />
                <p className="text-xs text-muted-foreground mt-1">材數 = 長×寬×高 / {rates.constants.VOLUME_DIVISOR}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">CBM → 材 換算係數</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={rates.constants.CBM_TO_CAI_FACTOR}
                  onChange={(e) => updateConstant("CBM_TO_CAI_FACTOR", Number(e.target.value))}
                  className="mt-1"
                />
                <p className="text-xs text-muted-foreground mt-1">1 CBM ≈ {rates.constants.CBM_TO_CAI_FACTOR} 材</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ─── 偏遠地區派送費（郵遞區號自動判別） ─── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2"><MapPin className="h-4 w-4" /> 偏遠地區派送費</CardTitle>
              <CardDescription className="text-xs mt-1">依配送地區收取額外派送費用（每立方米），系統根據郵遞區號自動判別偏遠地區</CardDescription>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => { setEditingAreaId(null); setNewAreaName(""); setNewAreaFee(0); setNewAreaLocations(""); setNewAreaLevel("remote_1"); setNewAreaZipCodes(""); setShowAddArea(true); }} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" /> 新增地區
              </Button>
              <Button onClick={handleSaveRemoteAreas} disabled={upsertSetting.isPending} size="sm" className="gap-1.5">
                {upsertSetting.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}儲存地區
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* 地區列表 */}
          <div className="space-y-2">
            {remoteAreas.map((item) => (
              <div key={item.id} className="flex items-center gap-3 p-3 rounded-lg border bg-muted/20 hover:bg-muted/40 transition-colors">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm">{item.name}</span>
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-semibold ${item.fee === 0 ? "bg-emerald-100 text-emerald-700" : item.fee >= 5000 ? "bg-red-100 text-red-700" : item.fee >= 3000 ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"}`}>
                      {item.fee === 0 ? "免費" : `+NT$${item.fee.toLocaleString()}/方`}
                    </span>
                    {item.zipCodes && item.zipCodes.length > 0 && (
                      <span className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                        {item.zipCodes.length} 個郵遞區號
                      </span>
                    )}
                  </div>
                  {item.zipCodes && item.zipCodes.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {item.zipCodes.slice(0, 15).map((zip, i) => (
                        <span key={i} className="inline-flex items-center px-1.5 py-0.5 rounded bg-background border text-xs font-mono">{zip}</span>
                      ))}
                      {item.zipCodes.length > 15 && (
                        <span className="text-xs text-muted-foreground self-center">…及其他 {item.zipCodes.length - 15} 個</span>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex gap-1 shrink-0">
                  <Button variant="ghost" size="sm" onClick={() => handleEditArea(item)} className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground">
                    <Settings2 className="h-3.5 w-3.5" />
                  </Button>
                  {item.fee !== 0 && (
                    <Button variant="ghost" size="sm" onClick={() => handleDeleteArea(item.id)} className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* 地址判別測試 */}
          <div className="border-t pt-4">
            <Label className="text-sm font-medium flex items-center gap-1.5 mb-2">
              <Search className="h-3.5 w-3.5" />
              地址判別測試
            </Label>
            <p className="text-xs text-muted-foreground mb-2">輸入地址測試自動判別結果，確認設定是否正確</p>
            <div className="relative">
              <Input
                value={testAddress}
                onChange={(e) => {
                  const addr = e.target.value;
                  setTestAddress(addr);
                  if (testDebounceRef.current) clearTimeout(testDebounceRef.current);
                  if (addr.length < 2) { setTestResult(null); return; }
                  testDebounceRef.current = setTimeout(async () => {
                    setTestDetecting(true);
                    try {
                      const result = await detectMutation.mutateAsync({ address: addr });
                      setTestResult(result);
                    } catch { setTestResult(null); }
                    finally { setTestDetecting(false); }
                  }, 400);
                }}
                placeholder="輸入地址測試，例如：974 或 花蓮縣壽豐鄉..."
                className="pr-10"
              />
              {testDetecting ? (
                <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
              ) : (
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              )}
            </div>
            {testResult && testResult.matchMethod !== "none" && (
              <div className="mt-2 space-y-2">
                <RemoteAreaBadge
                  isRemote={testResult.isRemote}
                  level={testResult.level}
                  label={testResult.label}
                  fee={testResult.fee}
                  matchedCity={testResult.matchedCity}
                  matchedDistrict={testResult.matchedDistrict}
                  confidence={testResult.confidence}
                />
                <div className="text-xs text-muted-foreground bg-muted/50 rounded p-2 space-y-0.5">
                  <p>判別方式：{testResult.matchMethod === "zipcode" ? "郵遞區號比對" : testResult.matchMethod === "address_parse" ? "地址解析" : "模糊匹配"}</p>
                  {testResult.matchedZipCode && <p>匹配郵遞區號：{testResult.matchedZipCode}</p>}
                  <p>信心度：{testResult.confidence === "high" ? "高" : testResult.confidence === "medium" ? "中" : "低"}</p>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ─── 海快包裹費率設定 ─── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-500" />
                海快包裹費率
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                海運快遞（海快）包裹的計費標準：實重計費或拋貨計費（取較高者），未滿門滝重量加收台灣端派送費
              </CardDescription>
            </div>
            <Button
              onClick={() => updateSeaExpressMutation.mutate(seaExpressRates)}
              disabled={updateSeaExpressMutation.isPending}
              size="sm"
              className="gap-1.5"
            >
              {updateSeaExpressMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}儲存海快費率
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* 基本費率 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border bg-amber-50/50 border-amber-200/50">
              <div className="flex items-center gap-2 mb-3">
                <Weight className="h-4 w-4 text-amber-600" />
                <span className="font-semibold text-sm text-amber-800">基本費率</span>
              </div>
              <div className="space-y-3">
                <div>
                  <Label className="text-xs text-muted-foreground">每公斤費率 (TWD/kg)</Label>
                  <div className="relative mt-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">NT$</span>
                    <Input
                      type="number"
                      value={seaExpressRates.ratePerKg}
                      onChange={(e) => setSeaExpressRates(prev => ({ ...prev, ratePerKg: Number(e.target.value) }))}
                      className="pl-10"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">/kg</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">實重或拋貨重量 × 此費率 = 運費</p>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">單筆低消 (TWD)</Label>
                  <div className="relative mt-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">NT$</span>
                    <Input
                      type="number"
                      value={seaExpressRates.minimumCharge}
                      onChange={(e) => setSeaExpressRates(prev => ({ ...prev, minimumCharge: Number(e.target.value) }))}
                      className="pl-10"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">每筆訂單的最低運費金額</p>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-lg border bg-blue-50/50 border-blue-200/50">
              <div className="flex items-center gap-2 mb-3">
                <Ruler className="h-4 w-4 text-blue-600" />
                <span className="font-semibold text-sm text-blue-800">拋貨計算</span>
              </div>
              <div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs text-muted-foreground">體積重除數</Label>
                    <Input
                      type="number"
                      min={1}
                      value={seaExpressRates.volumeDivisor}
                      onChange={(e) => setSeaExpressRates(prev => ({ ...prev, volumeDivisor: Number(e.target.value) }))}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">實重計入係數</Label>
                    <Input
                      type="number"
                      min={0}
                      step="0.1"
                      value={seaExpressRates.actualWeightFactor}
                      onChange={(e) => setSeaExpressRates(prev => ({ ...prev, actualWeightFactor: Number(e.target.value) }))}
                      className="mt-1"
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  計費重 = 長(cm) × 寬(cm) × 高(cm) ÷ {seaExpressRates.volumeDivisor} + 實重 × {seaExpressRates.actualWeightFactor}
                </p>
                <div className="mt-3 p-2.5 rounded bg-blue-100/50 text-blue-700 text-xs">
                  <p className="font-medium mb-1">計費規則</p>
                  <p>每件包裹皆以「體積重 + 實重係數」直接計費，不再採實重與體積重取較高者。</p>
                </div>
              </div>
            </div>
          </div>

          {/* 台灣端派送費 */}
          <div className="p-4 rounded-lg border bg-orange-50/50 border-orange-200/50">
            <div className="flex items-center gap-2 mb-3">
              <MapPin className="h-4 w-4 text-orange-600" />
              <span className="font-semibold text-sm text-orange-800">台灣端派送費（未滿門滝加收）</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-xs text-muted-foreground">免收派送費門滝 (kg)</Label>
                <div className="relative mt-1">
                  <Input
                    type="number"
                    step="0.5"
                    value={seaExpressRates.minWeightForFreeDelivery}
                    onChange={(e) => setSeaExpressRates(prev => ({ ...prev, minWeightForFreeDelivery: Number(e.target.value) }))}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">kg</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">實重未滿此值時加收派送費</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">加收派送費金額 (TWD/件)</Label>
                <div className="relative mt-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">NT$</span>
                  <Input
                    type="number"
                    value={seaExpressRates.underweightDeliveryFee}
                    onChange={(e) => setSeaExpressRates(prev => ({ ...prev, underweightDeliveryFee: Number(e.target.value) }))}
                    className="pl-10"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">/件</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">每件未滿門滝包裹加收此金額</p>
              </div>
            </div>
          </div>

          <div className="mt-2 p-3 rounded bg-amber-50 text-amber-700 text-xs flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">海快計費邏輯</p>
              <p className="mt-0.5">1. 計費重 = 長×寬×高 ÷ {seaExpressRates.volumeDivisor} + 實重 × {seaExpressRates.actualWeightFactor}</p>
              <p className="mt-0.5">2. 運費 = 計費重量 × NT${seaExpressRates.ratePerKg}/kg，最低 NT${seaExpressRates.minimumCharge}</p>
              <p className="mt-0.5">3. 計費重量 &lt; {seaExpressRates.minWeightForFreeDelivery}kg 時，每件加收 NT${seaExpressRates.underweightDeliveryFee} 台灣端派送費</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ─── 費率說明 ─── */}
      <div className="flex items-start gap-2 p-4 rounded-lg bg-blue-50 text-blue-700 text-sm">
        <Info className="h-4 w-4 shrink-0 mt-0.5" />
        <div>
          <p className="font-medium">費率計算說明</p>
          <div className="text-xs mt-1 space-y-1">
            <p>1. 每件商品分別計算「重量費 = 總重(kg) × 公斤單價」和「材積費 = 總材積(材) × 材積單價」，取兩者較高者。</p>
            <p>2. 整筆訂單所有商品運費加總後，若低於單筆低消 NT${rates.constants.MINIMUM_CHARGE.toLocaleString()}，則以低消金額計費。</p>
            <p>3. 超長費：訂單最長單一邊依設定級距採 ≥ 判定；命中多個級距時採最高金額，整筆訂單僅收一次。</p>
            <p>4. 超重費：訂單中任一商品單件重量 ≥ {rates.constants.OVERWEIGHT_LIMIT}kg，整筆訂單加收 NT${rates.constants.OVERWEIGHT_FEE.toLocaleString()}（僅收一次）。</p>
            <p>5. 偏遠地區派送費 = 總材積(CBM) × 地區費率(TWD/方)，另外加計。</p>
          </div>
        </div>
      </div>

      {/* ─── Add/Edit Category Dialog ─── */}
      <Dialog open={showCategoryDialog} onOpenChange={setShowCategoryDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="h-5 w-5" />
              {editingCategoryKey ? "編輯品類" : "新增品類"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>品類名稱 <span className="text-destructive">*</span></Label>
              <Input
                value={categoryForm.name}
                onChange={(e) => setCategoryForm(prev => ({ ...prev, name: e.target.value }))}
                placeholder="例如：一般傢俱"
                className="mt-1"
              />
            </div>
            <div>
              <Label>品類說明</Label>
              <textarea
                value={categoryForm.description}
                onChange={(e) => setCategoryForm(prev => ({ ...prev, description: e.target.value }))}
                placeholder="例如：沙發、床架床組、桌椅、櫃子、書架..."
                rows={2}
                className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="flex items-center gap-1.5">
                  <Weight className="h-3.5 w-3.5 text-blue-500" />
                  公斤重費率 <span className="text-destructive">*</span>
                </Label>
                <div className="relative mt-1">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">$</span>
                  <Input
                    type="number"
                    value={categoryForm.weightRate || ""}
                    onChange={(e) => setCategoryForm(prev => ({ ...prev, weightRate: Number(e.target.value) }))}
                    className="pl-7 pr-10"
                    placeholder="22"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">/KG</span>
                </div>
              </div>
              <div>
                <Label className="flex items-center gap-1.5">
                  <Ruler className="h-3.5 w-3.5 text-emerald-500" />
                  材積重費率 <span className="text-destructive">*</span>
                </Label>
                <div className="relative mt-1">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">$</span>
                  <Input
                    type="number"
                    value={categoryForm.volumeRate || ""}
                    onChange={(e) => setCategoryForm(prev => ({ ...prev, volumeRate: Number(e.target.value) }))}
                    className="pl-7 pr-10"
                    placeholder="125"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">/材</span>
                </div>
              </div>
            </div>
            {/* ─── Color Picker ─── */}
            <div>
              <Label className="flex items-center gap-1.5 mb-2">
                <span
                  className="w-3.5 h-3.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: PRESET_COLORS[categoryForm.color]?.preview || "#6b7280" }}
                />
                卡片顏色
                <span className="text-xs text-muted-foreground ml-1">(在客戶端收費標準顯示)</span>
              </Label>
              <div className="grid grid-cols-9 gap-1.5">
                {Object.entries(PRESET_COLORS).map(([colorKey, colorDef]) => (
                  <button
                    key={colorKey}
                    type="button"
                    title={colorDef.label}
                    onClick={() => setCategoryForm(prev => ({ ...prev, color: colorKey }))}
                    className={`w-7 h-7 rounded-full transition-all focus:outline-none ${
                      categoryForm.color === colorKey
                        ? "ring-2 ring-offset-2 ring-foreground scale-110"
                        : "hover:scale-110 opacity-80 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: colorDef.preview }}
                  />
                ))}
              </div>
              {/* Preview card */}
              <div className={`mt-3 rounded-lg border p-2.5 ${PRESET_COLORS[categoryForm.color]?.bg || "bg-muted/40"} ${PRESET_COLORS[categoryForm.color]?.border || "border-border"}`}>
                <div className="flex items-center gap-1.5">
                  <div className={`w-2 h-2 rounded-full ${PRESET_COLORS[categoryForm.color]?.dot || "bg-muted-foreground"}`} />
                  <span className={`text-xs font-bold ${PRESET_COLORS[categoryForm.color]?.text || "text-foreground"}`}>
                    {categoryForm.name || "品類名稱"}
                  </span>
                  <span className="text-[10px] text-muted-foreground ml-auto">預覽</span>
                </div>
                <div className="flex gap-2 mt-1.5">
                  <div className="flex-1 bg-background/70 rounded px-2 py-1 text-center">
                    <div className="text-[9px] text-muted-foreground">重量</div>
                    <div className={`text-xs font-bold font-mono ${PRESET_COLORS[categoryForm.color]?.text || "text-foreground"}`}>
                      ${categoryForm.weightRate || 0}<span className="text-[9px] font-normal">/kg</span>
                    </div>
                  </div>
                  <div className="flex-1 bg-background/70 rounded px-2 py-1 text-center">
                    <div className="text-[9px] text-muted-foreground">材積</div>
                    <div className={`text-xs font-bold font-mono ${PRESET_COLORS[categoryForm.color]?.text || "text-foreground"}`}>
                      ${categoryForm.volumeRate || 0}<span className="text-[9px] font-normal">/材</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCategoryDialog(false)}>取消</Button>
            <Button onClick={handleSaveCategory}>{editingCategoryKey ? "更新品類" : "新增品類"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Delete Category Confirm Dialog ─── */}
      <Dialog open={!!showDeleteConfirm} onOpenChange={() => setShowDeleteConfirm(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-destructive flex items-center gap-2">
              <Trash2 className="h-5 w-5" /> 確認刪除品類
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm">
              確定要刪除品類「<span className="font-semibold">{showDeleteConfirm ? rates.categories[showDeleteConfirm]?.name : ""}</span>」嗎？
            </p>
            <div className="flex items-start gap-2 p-3 rounded bg-amber-50 text-amber-700 text-xs">
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>刪除後需點擊「儲存費率」才會生效。如果有客戶的訂單使用了此品類，歷史紀錄不會受到影響。</span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDeleteConfirm(null)}>取消</Button>
            <Button variant="destructive" onClick={() => showDeleteConfirm && handleDeleteCategory(showDeleteConfirm)}>確認刪除</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Add/Edit Remote Area Dialog ─── */}
      <Dialog open={showAddArea} onOpenChange={setShowAddArea}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingAreaId ? "編輯偏遠地區" : "新增偏遠地區"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>地區名稱 *</Label>
              <Input value={newAreaName} onChange={(e) => setNewAreaName(e.target.value)} placeholder="例如：花東偏遠地區" className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>偏遠等級</Label>
                <select
                  value={newAreaLevel}
                  onChange={(e) => setNewAreaLevel(e.target.value as "normal" | "remote_1" | "remote_2" | "island")}
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="normal">一般地區</option>
                  <option value="remote_1">本島偏遠地區</option>
                  <option value="remote_2">花東偏遠地區</option>
                  <option value="island">離島地區</option>
                </select>
              </div>
              <div>
                <Label>派送費（TWD/方）</Label>
                <div className="relative mt-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">NT$</span>
                  <Input type="number" value={newAreaFee} onChange={(e) => setNewAreaFee(Number(e.target.value))} className="pl-10" placeholder="2000" />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">/方</span>
                </div>
              </div>
            </div>
            <div>
              <Label>郵遞區號（用於自動判別）</Label>
              <p className="text-xs text-muted-foreground mt-0.5 mb-1">輸入 3 碼郵遞區號，用逗號、空格或換行分隔</p>
              <textarea
                value={newAreaZipCodes}
                onChange={(e) => setNewAreaZipCodes(e.target.value)}
                placeholder="例如：972, 974, 975, 976"
                rows={3}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-mono ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {newAreaZipCodes && (
                <p className="text-xs text-muted-foreground mt-1">
                  已輸入 {newAreaZipCodes.split(/[,，、\n\s]/).filter(s => /^\d{3}$/.test(s.trim())).length} 個有效郵遞區號
                </p>
              )}
            </div>
            <div>
              <Label>包含地區名稱（選填，用於顯示）</Label>
              <p className="text-xs text-muted-foreground mt-0.5 mb-1">多個地區請用逗號、頓號或換行分隔</p>
              <textarea
                value={newAreaLocations}
                onChange={(e) => setNewAreaLocations(e.target.value)}
                placeholder="例如：花蓮市、吉安鄉、新城鄉"
                rows={2}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddArea(false)}>取消</Button>
            <Button onClick={handleAddArea}>{editingAreaId ? "更新" : "新增"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
