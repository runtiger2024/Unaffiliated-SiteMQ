import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DollarSign, Save, Loader2, Info, Plus, Trash2, MapPin, Ship, Settings2, Weight, Ruler, Pencil, GripVertical, ArrowUp, ArrowDown, Package } from "lucide-react";
import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";

export default function AdminRates() {
  return <AdminDashboardLayout><AdminRatesContent /></AdminDashboardLayout>;
}

interface RemoteAreaItem {
  id: string;
  name: string;
  fee: number;
  areas: string[];
}

interface CategoryRate {
  name: string;
  description: string;
  weightRate: number;
  volumeRate: number;
}

interface RatesConfig {
  categories: Record<string, CategoryRate>;
  constants: {
    VOLUME_DIVISOR: number;
    CBM_TO_CAI_FACTOR: number;
    MINIMUM_CHARGE: number;
    OVERSIZED_LIMIT: number;
    OVERSIZED_FEE: number;
    OVERWEIGHT_LIMIT: number;
    OVERWEIGHT_FEE: number;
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
      OVERSIZED_LIMIT: 300,
      OVERSIZED_FEE: 800,
      OVERWEIGHT_LIMIT: 100,
      OVERWEIGHT_FEE: 800,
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
  });
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);

  // ─── Remote Areas State ───
  const [remoteAreas, setRemoteAreas] = useState<RemoteAreaItem[]>([
    { id: "0", name: "一般地區（無附加費）", fee: 0, areas: ["一般地區"] },
  ]);

  const [showAddArea, setShowAddArea] = useState(false);
  const [newAreaName, setNewAreaName] = useState("");
  const [newAreaFee, setNewAreaFee] = useState(0);
  const [newAreaLocations, setNewAreaLocations] = useState("");
  const [editingAreaId, setEditingAreaId] = useState<string | null>(null);

  // ─── Ordered category keys ───
  const orderedKeys = rates.categoryOrder && rates.categoryOrder.length > 0
    ? rates.categoryOrder.filter(k => k in rates.categories)
    : Object.keys(rates.categories);

  // ─── Load from DB ───
  useEffect(() => {
    if (configData?.rates) {
      const r = configData.rates as any;
      if (r.categories) {
        setRates(prev => ({
          categories: r.categories || prev.categories,
          constants: { ...prev.constants, ...(r.constants || {}) },
          categoryOrder: r.categoryOrder || Object.keys(r.categories || prev.categories),
        }));
      }
    }
    if (configData?.remoteAreas) {
      const ra = configData.remoteAreas as Record<string, string[]>;
      const items: RemoteAreaItem[] = Object.entries(ra).map(([fee, areas]) => ({
        id: fee,
        name: areas.join("/"),
        fee: Number(fee),
        areas,
      }));
      if (items.length > 0) setRemoteAreas(items);
    }
  }, [configData]);

  // ─── Save Handlers ───
  const handleSaveRates = () => {
    upsertSetting.mutate({ key: "rates_config", value: JSON.stringify(rates), category: "shipping" });
  };

  const handleSaveRemoteAreas = () => {
    const remoteAreasObj: Record<string, string[]> = {};
    remoteAreas.forEach((item) => {
      remoteAreasObj[String(item.fee)] = item.areas;
    });
    upsertSetting.mutate({ key: "remote_areas", value: JSON.stringify(remoteAreasObj), category: "shipping" });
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

  // ─── Category CRUD ───
  const openAddCategory = () => {
    setEditingCategoryKey(null);
    setCategoryForm({ key: "", name: "", description: "", weightRate: 0, volumeRate: 0 });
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
    if (!newAreaLocations.trim()) { toast.error("請輸入地區名稱"); return; }
    const areas = newAreaLocations.split(/[,，、\n]/).map(s => s.trim()).filter(Boolean);
    const id = editingAreaId || `custom_${Date.now()}`;

    if (editingAreaId) {
      setRemoteAreas(prev => prev.map(a => a.id === editingAreaId ? { ...a, name: newAreaName || areas.join("/"), fee: newAreaFee, areas } : a));
    } else {
      setRemoteAreas(prev => [...prev, { id, name: newAreaName || areas.join("/"), fee: newAreaFee, areas }]);
    }
    setShowAddArea(false);
    setNewAreaName("");
    setNewAreaFee(0);
    setNewAreaLocations("");
    setEditingAreaId(null);
  };

  const handleEditArea = (item: RemoteAreaItem) => {
    setEditingAreaId(item.id);
    setNewAreaName(item.name);
    setNewAreaFee(item.fee);
    setNewAreaLocations(item.areas.join("、"));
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
              <Button onClick={handleSaveRates} disabled={upsertSetting.isPending} size="sm" className="gap-1.5">
                {upsertSetting.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}儲存費率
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
            <Button onClick={handleSaveRates} disabled={upsertSetting.isPending} size="sm" className="gap-1.5">
              {upsertSetting.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}儲存常數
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
              <div className="flex items-center gap-2 mb-3">
                <Ruler className="h-4 w-4 text-red-600" />
                <span className="font-semibold text-sm text-red-800">超長費</span>
                <span className="text-xs text-red-600">（整筆訂單僅收一次）</span>
              </div>
              <div className="space-y-3">
                <div>
                  <Label className="text-xs text-muted-foreground">超長門檻 (cm)</Label>
                  <div className="relative mt-1">
                    <Input
                      type="number"
                      value={rates.constants.OVERSIZED_LIMIT}
                      onChange={(e) => updateConstant("OVERSIZED_LIMIT", Number(e.target.value))}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">cm</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">任一邊長超過此值即為超長件</p>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">超長費金額</Label>
                  <div className="relative mt-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">NT$</span>
                    <Input
                      type="number"
                      value={rates.constants.OVERSIZED_FEE}
                      onChange={(e) => updateConstant("OVERSIZED_FEE", Number(e.target.value))}
                      className="pl-10"
                    />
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
                  <p className="text-xs text-muted-foreground mt-1">單件重量超過此值即為超重件</p>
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

      {/* ─── 偏遠地區派送費 ─── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2"><MapPin className="h-4 w-4" /> 偏遠地區派送費</CardTitle>
              <CardDescription className="text-xs mt-1">依配送地區收取額外派送費用（每立方米），可自由新增、修改或刪除地區</CardDescription>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => { setEditingAreaId(null); setNewAreaName(""); setNewAreaFee(0); setNewAreaLocations(""); setShowAddArea(true); }} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" /> 新增地區
              </Button>
              <Button onClick={handleSaveRemoteAreas} disabled={upsertSetting.isPending} size="sm" className="gap-1.5">
                {upsertSetting.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}儲存地區
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {remoteAreas.map((item) => (
              <div key={item.id} className="flex items-center gap-3 p-3 rounded-lg border bg-muted/20 hover:bg-muted/40 transition-colors">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-semibold ${item.fee === 0 ? "bg-emerald-100 text-emerald-700" : item.fee >= 5000 ? "bg-red-100 text-red-700" : item.fee >= 3000 ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"}`}>
                      {item.fee === 0 ? "免費" : `+NT$${item.fee.toLocaleString()}/方`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {item.areas.map((area, i) => (
                      <span key={i} className="inline-flex items-center px-2 py-0.5 rounded-full bg-background border text-xs">{area}</span>
                    ))}
                  </div>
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
            <p>3. 超長費：訂單中任一商品任一邊長 ≥ {rates.constants.OVERSIZED_LIMIT}cm，整筆訂單加收 NT${rates.constants.OVERSIZED_FEE.toLocaleString()}（僅收一次）。</p>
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingAreaId ? "編輯偏遠地區" : "新增偏遠地區"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>地區名稱（選填，用於備註）</Label>
              <Input value={newAreaName} onChange={(e) => setNewAreaName(e.target.value)} placeholder="例如：花東偏遠地區" className="mt-1" />
            </div>
            <div>
              <Label>派送費（每立方米 / TWD）</Label>
              <div className="relative mt-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">NT$</span>
                <Input type="number" value={newAreaFee} onChange={(e) => setNewAreaFee(Number(e.target.value))} className="pl-10" placeholder="2000" />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">/方</span>
              </div>
            </div>
            <div>
              <Label>包含地區</Label>
              <p className="text-xs text-muted-foreground mt-0.5 mb-1">多個地區請用逗號、頓號或換行分隔</p>
              <textarea
                value={newAreaLocations}
                onChange={(e) => setNewAreaLocations(e.target.value)}
                placeholder="例如：花蓮市、吉安鄉、新城鄉"
                rows={3}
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
