import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DollarSign, Save, Loader2, Info, Plus, Trash2, MapPin, Ship, Settings2 } from "lucide-react";
import { useState, useEffect } from "react";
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

interface RateConfig {
  seaFreight: Record<string, number>;
  constants: {
    EXCHANGE_RATE_RMB_TWD: number;
    PROCUREMENT_SERVICE_FEE_RATE: number;
    MIN_CHARGE_CBM: number;
  };
  destinations: Record<string, { label: string; surcharge: number }>;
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

  // ─── Shipping Rates State ───
  const [rates, setRates] = useState<RateConfig>({
    seaFreight: { GENERAL: 6500, SPECIAL_A: 8000, SPECIAL_B: 10000, SPECIAL_C: 12000 },
    constants: { EXCHANGE_RATE_RMB_TWD: 4.55, PROCUREMENT_SERVICE_FEE_RATE: 0.1, MIN_CHARGE_CBM: 1 },
    destinations: {
      TAOYUAN: { label: "桃園", surcharge: 0 },
      TAIPEI: { label: "台北", surcharge: 500 },
      HSINCHU: { label: "新竹", surcharge: 500 },
      TAICHUNG: { label: "台中", surcharge: 1000 },
      TAINAN: { label: "台南", surcharge: 1500 },
      KAOHSIUNG: { label: "高雄", surcharge: 2000 },
    },
  });

  // ─── Remote Areas State ───
  const [remoteAreas, setRemoteAreas] = useState<RemoteAreaItem[]>([
    { id: "0", name: "一般地區（無附加費）", fee: 0, areas: ["一般地區"] },
    { id: "1800", name: "東勢/新社/石岡/和平", fee: 1800, areas: ["東勢區", "新社區", "石岡區", "和平區"] },
    { id: "2000", name: "三芝/石門/烏來/坪林", fee: 2000, areas: ["三芝", "石門", "烏來", "坪林"] },
    { id: "2500", name: "名間/四湖/東勢鄉", fee: 2500, areas: ["名間鄉", "四湖鄉", "東勢鄉"] },
    { id: "4000", name: "南莊/獅潭/竹山", fee: 4000, areas: ["南莊鄉", "獅潭鄉", "竹山鎮"] },
    { id: "7000", name: "離島地區", fee: 7000, areas: ["小琉球", "綠島", "蘭嶼"] },
  ]);

  const [showAddArea, setShowAddArea] = useState(false);
  const [newAreaName, setNewAreaName] = useState("");
  const [newAreaFee, setNewAreaFee] = useState(0);
  const [newAreaLocations, setNewAreaLocations] = useState("");
  const [editingAreaId, setEditingAreaId] = useState<string | null>(null);

  // ─── Load from DB ───
  useEffect(() => {
    if (configData?.rates) {
      const r = configData.rates as any;
      setRates({
        seaFreight: r.seaFreight ?? rates.seaFreight,
        constants: r.constants ?? rates.constants,
        destinations: r.destinations ?? rates.destinations,
      });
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
    upsertSetting.mutate({ key: "shipping_rates", value: JSON.stringify(rates) });
  };

  const handleSaveRemoteAreas = () => {
    const remoteAreasObj: Record<string, string[]> = {};
    remoteAreas.forEach((item) => {
      remoteAreasObj[String(item.fee)] = item.areas;
    });
    upsertSetting.mutate({ key: "remote_areas", value: JSON.stringify(remoteAreasObj), category: "shipping" });
  };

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

  const seaFreightLabels: Record<string, string> = {
    GENERAL: "一般傢俱",
    SPECIAL_A: "特殊傢俱 A",
    SPECIAL_B: "特殊傢俱 B",
    SPECIAL_C: "特殊傢俱 C",
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <DollarSign className="h-6 w-6 text-primary" /> 費率管理
          </h1>
          <p className="text-muted-foreground text-sm mt-1">管理海運運費費率、系統常數和偏遠地區派送費</p>
        </div>
      </div>

      {/* ─── 海運運費費率 ─── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2"><Ship className="h-4 w-4" /> 海運運費費率 (TWD/CBM)</CardTitle>
              <CardDescription className="text-xs mt-1">每立方米的運費單價，依貨物類別分級計費</CardDescription>
            </div>
            <Button onClick={handleSaveRates} disabled={upsertSetting.isPending} size="sm" className="gap-1.5">
              {upsertSetting.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}儲存費率
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Object.entries(rates.seaFreight).map(([key, val]) => (
              <div key={key}>
                <Label className="text-xs text-muted-foreground">{seaFreightLabels[key] || key}</Label>
                <div className="relative mt-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">NT$</span>
                  <Input type="number" value={val} onChange={(e) => setRates({ ...rates, seaFreight: { ...rates.seaFreight, [key]: Number(e.target.value) } })} className="pl-10" />
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* ─── 系統常數 ─── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2"><Settings2 className="h-4 w-4" /> 計費常數</CardTitle>
              <CardDescription className="text-xs mt-1">匯率、服務費率和最低計費標準</CardDescription>
            </div>
            <Button onClick={handleSaveRates} disabled={upsertSetting.isPending} size="sm" className="gap-1.5">
              {upsertSetting.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}儲存常數
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label className="text-xs text-muted-foreground">RMB → TWD 匯率</Label>
              <Input type="number" step="0.01" value={rates.constants.EXCHANGE_RATE_RMB_TWD} onChange={(e) => setRates({ ...rates, constants: { ...rates.constants, EXCHANGE_RATE_RMB_TWD: Number(e.target.value) } })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">代購服務費率</Label>
              <div className="relative mt-1">
                <Input type="number" step="0.01" value={rates.constants.PROCUREMENT_SERVICE_FEE_RATE} onChange={(e) => setRates({ ...rates, constants: { ...rates.constants, PROCUREMENT_SERVICE_FEE_RATE: Number(e.target.value) } })} />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">({(rates.constants.PROCUREMENT_SERVICE_FEE_RATE * 100).toFixed(0)}%)</span>
              </div>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">最低計費 CBM</Label>
              <Input type="number" step="0.1" value={rates.constants.MIN_CHARGE_CBM} onChange={(e) => setRates({ ...rates, constants: { ...rates.constants, MIN_CHARGE_CBM: Number(e.target.value) } })} className="mt-1" />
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
          <p className="text-xs mt-1">
            海運運費 = MAX(重量運費, 材積運費) × 會員折扣 + 偏遠地區派送費。
            偏遠地區派送費 = 總材積(CBM) × 地區費率(TWD/方)。
            最低計費為 {rates.constants.MIN_CHARGE_CBM} CBM。
          </p>
        </div>
      </div>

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
