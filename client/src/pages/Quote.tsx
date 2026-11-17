import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import SEOHead from "@/components/SEOHead";
import { trpc } from "@/lib/trpc";
import {
  Calculator, ArrowLeft, Plus, Trash2, Package, CheckCircle2,
  AlertTriangle, MapPin, Info, Loader2,
} from "lucide-react";
import { useState, useMemo, useCallback } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { RemoteDeliveryControls, RemoteDeliveryNotice } from "@/components/RemoteDeliveryControls";
import { readPublicRemoteConfig, publicRemoteOptions, resolveDeliveryDecision, remoteSelectionForQuote } from "@/lib/remoteDeliveryUi";
import { useQuoteSnapshot } from "@/hooks/useQuoteSnapshot";
import { isSeaExpressCategory } from "@shared/seaExpress";
import type { SeaExpressPackedUnit } from "@shared/seaExpress";
import { SeaExpressPackingFields } from "@/components/SeaExpressPackingFields";
import { SeaExpressQuoteResults } from "@/components/SeaExpressQuoteResults";
import { buildEstimatedPackedUnits, emptyPackedUnit, formatQuoteTotal, isFinalPackedSeaExpressResult, type PackedUnitDraft, type CalculatorOutputs, type QuoteCategory } from "@/lib/seaExpressQuoteUi";
import { MeasurementGuide } from "@/components/MeasurementGuide";
import { furnitureCostBasis, furnitureVolumeLine } from "@/lib/seaRateDisplay";
import { BRAND_PALETTE as brand } from "@shared/brandVisuals";

interface ItemData {
  id: number;
  name: string;
  type: string;
  calcMethod: "dimensions" | "cbm";
  length: number;
  width: number;
  height: number;
  cbm: number;
  weight: number;
  quantity: number;
}

type CategoryRate = QuoteCategory;

function createEmptyItem(id: number): ItemData {
  return { id, name: "", type: "general", calcMethod: "dimensions", length: 0, width: 0, height: 0, cbm: 0, weight: 0, quantity: 1 };
}

export default function Quote() {
  const { t } = useLanguage();
  const [, setLocation] = useLocation();
  const { data: config, isLoading: configLoading } = trpc.calculator.config.useQuery();
  const calculateMutation = trpc.calculator.calculateSea.useMutation();

  const [items, setItems] = useState<ItemData[]>([createEmptyItem(1)]);
  const [nextId, setNextId] = useState(2);
  const [packedUnits, setPackedUnits] = useState<PackedUnitDraft[]>([emptyPackedUnit(1)]);
  const [manualSelectionId, setManualSelectionId] = useState<string | null>(null);
  const remoteConfig = useMemo(() => readPublicRemoteConfig(config), [config]);
  const deliveryOptions = useMemo(() => publicRemoteOptions(remoteConfig), [remoteConfig]);
  const deliveryDecision = resolveDeliveryDecision(deliveryOptions, manualSelectionId, null);
  type QuoteSnapshot = CalculatorOutputs["calculateSea"] & { deliverySnapshot: { label: string; fee: number } };
  const quote = useQuoteSnapshot<QuoteSnapshot>(JSON.stringify([items, packedUnits, manualSelectionId, deliveryDecision, config]));
  const calcResult = quote.result;

  const categories = useMemo(() => {
    if (!config?.rates?.categories) return {};
    return config.rates.categories as Record<string, CategoryRate>;
  }, [config]);

  const usesFinalPacking = items.some(item => isSeaExpressCategory(categories[item.type]));

  const updateItem = useCallback((id: number, data: Partial<ItemData>) => {
    quote.invalidate();
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...data } : it)));
  }, [quote.invalidate]);

  const removeItem = useCallback((id: number) => {
    quote.invalidate();
    setItems((prev) => prev.filter((it) => it.id !== id));
  }, [quote.invalidate]);

  const addItem = useCallback(() => {
    quote.invalidate();
    setItems((prev) => [...prev, createEmptyItem(nextId)]);
    setNextId((n) => n + 1);
  }, [nextId, quote.invalidate]);

  const handleCalculate = async () => {
    if (configLoading || deliveryDecision.status !== "ready") {
      toast.error("請選擇配送目的地！");
      return;
    }
    const hasInvalidWeight = items.some((it) => !it.weight || it.weight <= 0);
    if (hasInvalidWeight) {
      toast.error("請填寫每件商品的重量（必須大於 0）");
      return;
    }
    if (usesFinalPacking && !items.every(item => isSeaExpressCategory(categories[item.type]))) {
      toast.error("海快與其他海運類別請分開試算，避免混用低消與附加費。");
      return;
    }
    let finalPackedUnits: SeaExpressPackedUnit[] | undefined;
    try {
      finalPackedUnits = usesFinalPacking ? buildEstimatedPackedUnits(packedUnits, items, categories, config?.rates.seaExpress ?? {}, true) : undefined;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "請核對最後出貨包量測與來源分配");
      return;
    }
    const token = quote.begin();
    const deliverySnapshot = { ...deliveryDecision };
    try {
      const res = await calculateMutation.mutateAsync({
        ...(usesFinalPacking ? { packedUnits: finalPackedUnits } : {}),
        items: items.map((it) => ({
          name: it.name || `商品 ${it.id}`,
          type: it.type,
          calcMethod: it.calcMethod,
          length: it.length,
          width: it.width,
          height: it.height,
          cbm: it.cbm,
          weight: it.weight,
          quantity: it.quantity,
        })),
        deliveryLocationRate: deliveryDecision.fee,
        remoteSelection: remoteSelectionForQuote(remoteConfig, deliveryDecision),
      });
      if (res.success && quote.accept(token, { ...res, deliverySnapshot })) {
        toast.success("運費計算完成！");
        setTimeout(() => {
          if (quote.isCurrent(token)) document.getElementById("quote-results")?.scrollIntoView({ behavior: "smooth" });
        }, 100);
      }
    } catch (err: any) {
      if (quote.isCurrent(token)) toast.error(err.message || "計算失敗，請檢查輸入");
    } finally {
      quote.finish(token);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="運費試算 | 小跑豬海運"
        description="即時計算海運集運費用，支援多種商品類別、偏遠地區加價、添加服務費用計算。"
        keywords="運費試算,海運費用,集運費用,傢俱運費"
      />
      <nav className="sticky top-0 z-50 border-b border-border/80 bg-background/95 backdrop-blur-xl">
        <div className="container flex h-16 items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/")}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            返回首頁
          </Button>
          <span className="font-semibold">{t("運費試算")}</span>
        </div>
      </nav>

      <div className="container py-8 max-w-3xl space-y-5 pb-28">
        <div className="relative overflow-hidden rounded-[28px] px-6 py-7 text-white shadow-sm sm:px-8" style={{ background: brand.blue }}>
          <div className="absolute -right-8 -top-10 h-36 w-36 rounded-full bg-white/10" />
          <div className="absolute -bottom-14 right-20 h-28 w-28 rounded-full border border-white/15" />
          <div className="relative flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/15 shadow-sm">
              <Calculator className="h-7 w-7" />
            </div>
            <div>
              <p className="text-xs font-bold tracking-[0.18em] text-blue-100">RUN PIGGY · QUOTE</p>
              <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">{t("運費試算")}</h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100">家具逐箱比較材積費與重量費；海快以最後出貨包的材積重與整包實重比較，取得運費預估。</p>
            </div>
          </div>
        </div>
        <MeasurementGuide kind={usesFinalPacking ? "sea" : "furniture"} />

        {configLoading ? (
          <Card><CardContent className="p-8 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" /></CardContent></Card>
        ) : (
          <>
            {/* Rate Table */}
            {Object.keys(categories).length > 0 && (
              <Card className="overflow-hidden border-primary/15 shadow-sm">
                <CardHeader className="border-b border-primary/10 bg-primary/[0.035] pb-3">
                  <CardTitle className="flex items-center gap-2 text-base"><Info className="h-4 w-4 text-primary" />費率摘要</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b">
                          <th className="text-left pb-2 font-medium text-muted-foreground">商品類別</th>
                          <th className="text-right pb-2 font-medium text-muted-foreground">材積費 ($/材)</th>
                          <th className="text-right pb-2 font-medium text-muted-foreground">重量費 ($/kg)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(categories).map(([key, cat]) => (
                          <tr key={key} className="border-b border-border/70 last:border-0">
                            <td className="py-2">{cat.name}{isSeaExpressCategory(cat) ? "（海快）" : ""}</td>
                            <td className="py-2 text-right font-mono">{isSeaExpressCategory(cat) ? "最後外箱材積重／實重取高" : `$${cat.volumeRate}`}</td>
                            <td className="py-2 text-right font-mono">${cat.weightRate}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Calculator */}
            <Card className="overflow-hidden border-primary/20 shadow-[0_12px_32px_rgba(32,62,170,0.08)]">
              <CardHeader className="border-b border-primary/10 bg-gradient-to-r from-primary/[0.06] to-transparent pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Calculator className="h-5 w-5 text-primary" />
                    <CardTitle className="text-base">{t("運費試算")}</CardTitle>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {usesFinalPacking && <p className="text-sm leading-6">包內來源商品不是配送計價單位。海快需另填最後外箱與整包總實重；來源尺寸不會加總冒充終包。</p>}
                {/* Item List */}
                <div className="space-y-3">
                  {items.map((item, i) => (
                    <ItemInput
                      key={item.id} item={item} index={i}
                      categories={categories}
                      onUpdate={updateItem} onRemove={removeItem}
                      canRemove={items.length > 1}
                    />
                  ))}
                </div>

                <Button variant="outline" className="w-full border-dashed border-primary/35 bg-primary/[0.02] py-5 font-bold text-primary hover:bg-primary/[0.07] gap-2" onClick={addItem}>
                  <Plus className="h-4 w-4" /> 加入下一件商品
                </Button>

                {usesFinalPacking && <SeaExpressPackingFields id="quote-final-packing" drafts={packedUnits} sources={items} categories={categories} globalRules={config?.rates.seaExpress ?? {}} ratePerKg={config?.rates.seaExpress.ratePerKg ?? null} categoryRoute onChange={value => { quote.invalidate(); setPackedUnits(value); }} />}
                {/* Delivery Location */}
                <div className="rounded-2xl border border-primary/10 bg-primary/[0.025] p-4">
                  <Label className="text-sm flex items-center gap-1.5 mb-2">
                    <MapPin className="h-4 w-4 text-primary" />
                    配送目的地 <span className="text-destructive">*</span>
                  </Label>
                  <RemoteDeliveryControls id="quote-delivery-region" options={deliveryOptions} manualId={manualSelectionId} decision={deliveryDecision} loading={configLoading}
                    onManualChange={(id) => { quote.invalidate(); setManualSelectionId(id); }} />
                </div>
              </CardContent>
            </Card>

            {/* Results */}
            {calcResult?.calculationResult && (
              <div id="quote-results">
                <p className="mb-3 text-base leading-6">本次派送地區：{calcResult.deliverySnapshot.label}（手動確認），參考費率 NT${calcResult.deliverySnapshot.fee.toLocaleString()}/CBM</p>
                {isFinalPackedSeaExpressResult(calcResult.calculationResult) ? <SeaExpressQuoteResults result={calcResult.calculationResult} rules={calcResult.rulesApplied} quoteId={calcResult.quoteId} isQuoteCurrent={quote.isResultCurrent} /> : <ResultsDisplay result={calcResult.calculationResult} rules={calcResult.rulesApplied} />}
              </div>
            )}
          </>
        )}
      </div>

      {/* Sticky Footer Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-primary/15 bg-background/95 shadow-[0_-10px_30px_rgba(15,23,42,0.08)] backdrop-blur-xl">
        <div className="container flex max-w-3xl items-center justify-between gap-3 py-3">
          <div className="text-sm">
            <span className="block text-[11px] font-semibold text-muted-foreground">預估總運費</span>
            <span className="text-2xl font-black tracking-tight text-primary">
              {formatQuoteTotal(calcResult?.calculationResult.finalTotal, !!calcResult)}
            </span>
          </div>
          <Button onClick={handleCalculate} disabled={quote.pending || configLoading || deliveryDecision.status !== "ready"} className="gap-2 rounded-xl px-5 py-5 font-bold shadow-lg shadow-primary/20">
            {quote.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calculator className="h-4 w-4" />}
            {quote.pending ? "計算中..." : "開始計算"}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── Item Input ───
function ItemInput({ item, index, categories, onUpdate, onRemove, canRemove }: {
  item: ItemData;
  index: number;
  categories: Record<string, CategoryRate>;
  onUpdate: (id: number, data: Partial<ItemData>) => void;
  onRemove: (id: number) => void;
  canRemove: boolean;
}) {
  const { t } = useLanguage();
  return (
    <Card className="border-primary/15 bg-gradient-to-br from-white to-primary/[0.018] shadow-sm">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-bold text-primary">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary/10 text-[11px]">{index + 1}</span><Package className="h-3.5 w-3.5" /> 商品資訊
          </span>
          {canRemove && (
            <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-destructive" onClick={() => onRemove(item.id)}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label className="text-xs">{t("商品名稱")}</Label>
            <Input className="h-8 text-sm" placeholder="例：沙發" value={item.name} onChange={(e) => onUpdate(item.id, { name: e.target.value })} />
          </div>
          <div>
            <Label className="text-xs">商品類別</Label>
            <Select value={item.type} onValueChange={(v) => onUpdate(item.id, { type: v })}>
              <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(categories).map(([key, cat]) => (
                  <SelectItem key={key} value={key}>{cat.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div>
          <Label className="text-xs mb-1 block">計算方式</Label>
          <RadioGroup value={item.calcMethod} onValueChange={(v) => onUpdate(item.id, { calcMethod: v as "dimensions" | "cbm" })} className="flex gap-4">
            <div className="flex items-center gap-1.5">
              <RadioGroupItem value="dimensions" id={`dim-${item.id}`} />
              <Label htmlFor={`dim-${item.id}`} className="text-xs cursor-pointer">依尺寸</Label>
            </div>
            <div className="flex items-center gap-1.5">
              <RadioGroupItem value="cbm" id={`cbm-${item.id}`} />
              <Label htmlFor={`cbm-${item.id}`} className="text-xs cursor-pointer">依立方米</Label>
            </div>
          </RadioGroup>
        </div>

        {item.calcMethod === "dimensions" ? (
          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label className="text-xs">長 (cm)</Label>
              <Input className="h-8 text-sm" type="number" placeholder="0" value={item.length || ""} onChange={(e) => onUpdate(item.id, { length: parseFloat(e.target.value) || 0 })} />
            </div>
            <div>
              <Label className="text-xs">寬 (cm)</Label>
              <Input className="h-8 text-sm" type="number" placeholder="0" value={item.width || ""} onChange={(e) => onUpdate(item.id, { width: parseFloat(e.target.value) || 0 })} />
            </div>
            <div>
              <Label className="text-xs">高 (cm)</Label>
              <Input className="h-8 text-sm" type="number" placeholder="0" value={item.height || ""} onChange={(e) => onUpdate(item.id, { height: parseFloat(e.target.value) || 0 })} />
            </div>
          </div>
        ) : (
          <div>
            <Label className="text-xs">立方米 (CBM)</Label>
            <Input className="h-8 text-sm" type="number" placeholder="0.00" value={item.cbm || ""} onChange={(e) => onUpdate(item.id, { cbm: parseFloat(e.target.value) || 0 })} />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label className="text-xs">單件重量 (kg) <span className="text-destructive">*</span></Label>
            <Input className="h-8 text-sm" type="number" placeholder="0.0" value={item.weight || ""} onChange={(e) => onUpdate(item.id, { weight: parseFloat(e.target.value) || 0 })} />
          </div>
          <div>
            <Label className="text-xs">{t("數量")}</Label>
            <Input className="h-8 text-sm" type="number" min={1} value={item.quantity} onChange={(e) => onUpdate(item.id, { quantity: parseInt(e.target.value) || 1 })} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Results Display ───
function ResultsDisplay({ result, rules }: { result: any; rules: any }) {
  const { t } = useLanguage();
  if (!result) return null;
  const items = result.allItemsData || [];
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold flex items-center gap-2">
        <CheckCircle2 className="h-5 w-5 text-green-500" /> 試算結果
      </h3>
      <RemoteDeliveryNotice />
      {items.map((item: any, i: number) => {
        const isVolWin = item.itemVolumeCost >= item.itemWeightCost;
        return (
          <Card key={i} className="overflow-hidden">
            <div className="bg-muted/50 px-4 py-2.5 flex items-center justify-between text-sm">
              <span className="font-semibold flex items-center gap-1.5">
                <Package className="h-4 w-4 text-primary" />
                {item.name || `商品 #${i + 1}`}
              </span>
              <span className="text-xs text-muted-foreground">
                {item.rateInfo?.name || item.type}
              </span>
            </div>
            <CardContent className="p-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-muted/30 rounded p-2">
                  <span className="text-muted-foreground">{t("數量")}</span>
                  <div className="font-semibold">{item.quantity} 件</div>
                </div>
                <div className="bg-muted/30 rounded p-2">
                  <span className="text-muted-foreground">總重</span>
                  <div className="font-semibold">{item.totalWeight} kg</div>
                </div>
                <div className="bg-muted/30 rounded p-2">
                  <span className="text-muted-foreground">總材積</span>
                  <div className="font-semibold">{item.totalVolume} 材</div>
                </div>
                <div className="bg-muted/30 rounded p-2">
                  <span className="text-muted-foreground">本項小計</span>
                  <div className="font-semibold text-primary">${item.itemFinalCost?.toLocaleString()}</div>
                </div>
              </div>
              <div className="space-y-1.5">
                <p className="text-xs leading-6">{furnitureVolumeLine(item, rules)}</p>
                <div className={`flex justify-between items-center rounded px-2.5 py-1.5 text-xs ${isVolWin ? "bg-primary/10 font-semibold" : "bg-muted/30"}`}>
                  <span>材積費 ({item.totalVolume} 材 × NT${item.rateInfo?.volumeRate}/材)</span>
                  <span>${item.itemVolumeCost?.toLocaleString()} {isVolWin && <CheckCircle2 className="inline h-3.5 w-3.5 ml-1 text-primary" />}</span>
                </div>
                <div className={`flex justify-between items-center rounded px-2.5 py-1.5 text-xs ${!isVolWin ? "bg-primary/10 font-semibold" : "bg-muted/30"}`}>
                  <span>重量費 ({item.totalWeight} kg × NT${item.rateInfo?.weightRate}/kg)</span>
                  <span>${item.itemWeightCost?.toLocaleString()} {!isVolWin && <CheckCircle2 className="inline h-3.5 w-3.5 ml-1 text-primary" />}</span>
                </div>
                <p className="rounded-lg p-2 text-xs font-semibold" style={{ background: brand.cream, color: brand.blue }}>採用：{furnitureCostBasis(item.itemWeightCost, item.itemVolumeCost)}；本項運費 NT${item.itemFinalCost?.toLocaleString()}，兩費不相加。</p>
              </div>
              {item.hasOversizedItem && (
                <div className="bg-destructive/10 text-destructive text-xs rounded p-2 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5" /> 此商品尺寸超長，整單將加收超長費
                </div>
              )}
              {item.isOverweight && (
                <div className="bg-destructive/10 text-destructive text-xs rounded p-2 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5" /> 此商品單件超重，整單將加收超重費
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      {/* Summary */}
      <Card className="border-primary/30 bg-gradient-to-br from-primary/5 to-background">
        <CardContent className="p-5 space-y-3">
          <h4 className="font-bold text-base flex items-center gap-2">費用總結</h4>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span>基本運費加總</span><span className="font-semibold">${result.initialSeaFreightCost?.toLocaleString()}</span></div>
            {result.finalSeaFreightCost > result.initialSeaFreightCost && (
              <div className="flex justify-between text-green-600 bg-green-50 dark:bg-green-900/20 rounded px-2 py-1">
                <span>未達低消，以低消計</span><span className="font-semibold">${rules?.MINIMUM_CHARGE?.toLocaleString()}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>偏遠地區費 (${result.remoteAreaRate}/方)</span>
              <span className="font-semibold">+${result.remoteFee?.toLocaleString()}</span>
            </div>
            {result.totalOverweightFee > 0 && (
              <div className="flex justify-between text-amber-600">
                <span>超重附加費</span><span className="font-semibold">+${result.totalOverweightFee?.toLocaleString()}</span>
              </div>
            )}
            {result.totalOversizedFee > 0 && (
              <div className="flex justify-between text-amber-600">
                <span>超長附加費{result.oversizedTier ? `（最長邊 ≥ ${result.oversizedTier.threshold}cm）` : ""}</span><span className="font-semibold">+${result.totalOversizedFee?.toLocaleString()}</span>
              </div>
            )}
            {result.isDiscounted && (
              <div className="flex justify-between text-green-600">
                <span>會員折扣 ({result.userLevel})</span><span className="font-semibold">-${result.totalSaved?.toLocaleString()}</span>
              </div>
            )}
          </div>
          <div className="border-t pt-3 mt-3">
            <div className="text-center">
              <div className="text-xs text-muted-foreground mb-1">預估總運費 (台幣)</div>
              <div className="text-3xl font-bold text-primary">NT$ {result.finalTotal?.toLocaleString()}</div>
            </div>
          </div>
          {result.hasAnyOverweightItem && (
            <div className="bg-destructive/10 border border-destructive/30 text-destructive text-xs rounded-md p-3 text-center font-semibold">
              該貨物超重(單件&gt;={rules?.OVERWEIGHT_LIMIT}kg)，請客戶於台灣端自行安排堆高機。
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
