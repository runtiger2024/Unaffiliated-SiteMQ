import { UiText } from "@/components/UiText";
import { useLanguage } from "@/contexts/LanguageContext";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Sofa, Plus, Loader2, Factory, Tag, Link2, Layers, DollarSign,
  Camera, MessageSquare, Send, Info, History, ExternalLink,
} from "lucide-react";
import { useState, useMemo, useEffect } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { ImageUpload } from "@/components/ImageUpload";
import { FURNITURE_STATUS_MAP as STATUS_MAP } from "@/lib/statusMaps";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";

export default function Furniture() {
  return <UserDashboardLayout><FurnitureContent /></UserDashboardLayout>;
}

function FurnitureContent() {
  const { t } = useLanguage();
  const utils = trpc.useUtils();
  const [, setLocation] = useLocation();
  const { data: featureConfigSetting } = trpc.public.setting.useQuery({ key: "feature_config" });
  const furnitureEnabled = (() => {
    try {
      const raw = (featureConfigSetting as any)?.value;
      const cfg = raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : {};
      return cfg?.furnitureEnabled !== false;
    } catch { return true; }
  })();
  useEffect(() => {
    if (featureConfigSetting !== undefined && !furnitureEnabled) {
      setLocation("/dashboard");
    }
  }, [featureConfigSetting, furnitureEnabled, setLocation]);
  const { data: configData } = trpc.calculator.config.useQuery();
  const { data, isLoading } = trpc.furniture.list.useQuery();

  const createMutation = trpc.furniture.create.useMutation({
    onSuccess: () => {
      toast.success("代採購申請已提交！");
      utils.furniture.list.invalidate();
      resetForm();
    },
    onError: (e) => toast.error(e.message),
  });

  // ─── Form State ───
  const [form, setForm] = useState({
    factoryName: "",
    productName: "",
    productUrl: "",
    quantity: 1,
    priceRMB: 0,
    note: "",
  });
  const [imageUrls, setImageUrls] = useState<string[]>([]);

  const resetForm = () => {
    setForm({ factoryName: "", productName: "", productUrl: "", quantity: 1, priceRMB: 0, note: "" });
    setImageUrls([]);
  };

  // ─── Price Calculation ───
  // 傢俱代購設定從 rates.procurement 讀取（由管理後台傢俱代購設定頁統一管理）
  const exchangeRate = useMemo(() => {
    const proc = (configData?.rates)?.procurement;
    if (proc?.exchangeRate) return proc.exchangeRate;
    return 4.65;
  }, [configData]);

  const serviceFeeRate = useMemo(() => {
    const proc = (configData?.rates)?.procurement;
    if (proc?.serviceFeeRate != null) return proc.serviceFeeRate;
    return 0.05;
  }, [configData]);

  const minServiceFee = useMemo(() => {
    const proc = (configData?.rates)?.procurement;
    if (proc?.minServiceFee != null) return proc.minServiceFee;
    return 500;
  }, [configData]);

  const subtotalRMB = form.priceRMB * form.quantity;
  const rawServiceFee = subtotalRMB * serviceFeeRate;
  const serviceFee = Math.max(rawServiceFee, minServiceFee > 0 ? minServiceFee / exchangeRate : 0); // 最低服務費以人民幣計算
  const serviceFeeActual = Math.max(rawServiceFee * exchangeRate, minServiceFee); // 實際收取的服務費（TWD）
  const totalTWD = Math.round(subtotalRMB * exchangeRate + serviceFeeActual);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.factoryName.trim()) { toast.error("請填寫工廠名稱"); return; }
    if (!form.productName.trim()) { toast.error("請填寫商品名稱"); return; }
    if (form.priceRMB <= 0) { toast.error("請填寫人民幣單價"); return; }

    createMutation.mutate({
      productName: `[${form.factoryName}] ${form.productName}`,
      productUrl: form.productUrl || undefined,
      quantity: form.quantity,
      budget: `¥${subtotalRMB.toFixed(2)} + 服務費NT$${serviceFeeActual.toLocaleString()} ≈ NT$${totalTWD.toLocaleString()}`,
      description: `工廠: ${form.factoryName} | 單價: ¥${form.priceRMB} | 數量: ${form.quantity}${imageUrls.length > 0 ? ` | 照片: ${imageUrls.join(", ")}` : ""}`,
      contactInfo: form.note || undefined,
    });
  };

  const items = (data) ?? [];

  return (
    <div className="space-y-5">
      {/* ─── Header ─── */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Sofa className="h-6 w-6 text-primary" /> 傢俱代採購
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          填寫以下表單，我們將為您代為採購傢俱並安排海運回台。
          推薦廠家優惠服務費 8%（聯繫客服修改）。
        </p>
      </div>

      {/* ─── Rate Info ─── */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 rounded-lg bg-blue-50 text-blue-700 text-sm">
        <Info className="h-4 w-4 shrink-0" />
        <span>當前匯率：<strong>1 RMB = {exchangeRate} TWD</strong></span>
        <span className="text-blue-300 hidden sm:inline">|</span>
        <span>服務費率：<strong>{(serviceFeeRate * 100).toFixed(0)}%</strong></span>
        {minServiceFee > 0 && (
          <>
            <span className="text-blue-300 hidden sm:inline">|</span>
            <span>最低服務費：<strong>NT${minServiceFee.toLocaleString()}</strong></span>
          </>
        )}
      </div>

      {/* ─── Procurement Form ─── */}
      <Card>
        <CardContent className="p-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Factory Name */}
            <div>
              <Label className="flex items-center gap-1.5 text-sm font-medium">
                <Factory className="h-3.5 w-3.5 text-muted-foreground" />
                傢俱工廠名稱 <span className="text-destructive">*</span>
              </Label>
              <Input
                className="mt-1.5"
                placeholder="請輸入工廠全名或代號"
                value={form.factoryName}
                onChange={(e) => setForm({ ...form, factoryName: e.target.value })}
                required
              />
            </div>

            {/* Product Name + URL */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="flex items-center gap-1.5 text-sm font-medium">
                  <Tag className="h-3.5 w-3.5 text-muted-foreground" />
                  代採購商品品名 <span className="text-destructive">*</span>
                </Label>
                <Input
                  className="mt-1.5"
                  placeholder="例：實木沙發、餐桌"
                  value={form.productName}
                  onChange={(e) => setForm({ ...form, productName: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label className="flex items-center gap-1.5 text-sm font-medium">
                  <Link2 className="h-3.5 w-3.5 text-muted-foreground" />
                  商品參考網址 (選填)
                </Label>
                <Input
                  className="mt-1.5"
                  type="url"
                  placeholder="請貼上淘寶/天貓/京東連結"
                  value={form.productUrl}
                  onChange={(e) => setForm({ ...form, productUrl: e.target.value })}
                />
              </div>
            </div>

            {/* Quantity + Price */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="flex items-center gap-1.5 text-sm font-medium">
                  <Layers className="h-3.5 w-3.5 text-muted-foreground" />
                  {t("數量")} <span className="text-destructive">*</span>
                </Label>
                <Input
                  className="mt-1.5"
                  type="number"
                  min={1}
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: parseInt(e.target.value) || 1 })}
                  required
                />
              </div>
              <div>
                <Label className="flex items-center gap-1.5 text-sm font-medium">
                  <DollarSign className="h-3.5 w-3.5 text-muted-foreground" />
                  人民幣單價 (RMB) <span className="text-destructive">*</span>
                </Label>
                <Input
                  className="mt-1.5"
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={form.priceRMB || ""}
                  onChange={(e) => setForm({ ...form, priceRMB: parseFloat(e.target.value) || 0 })}
                  required
                />
              </div>
            </div>

            {/* ─── Price Calculation Display ─── */}
            <div className="rounded-lg border bg-muted/30 p-4 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">商品小計：</span>
                <span className="font-mono font-semibold">¥ {subtotalRMB.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">服務費（含 5% 品項發票）：</span>
                <span className="font-mono font-semibold">¥ {serviceFee.toFixed(2)}</span>
              </div>
              <div className="border-t pt-2 flex justify-between text-base">
                <span className="font-medium"><UiText id="copy.3694e3ee05796f752c34" fallback={"預計支付總額 (TWD)："} /></span>
                <span className="font-mono font-bold text-primary text-lg">
                  $ {totalTWD.toLocaleString()}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground text-center pt-1"><UiText id="copy.c82ae0e613223f3f609f" fallback={"* 實際支付總額以管理員審核結果為準"} /></p>
            </div>

            {/* Image Upload */}
            <ImageUpload
              value={imageUrls}
              onChange={setImageUrls}
              maxFiles={5}
              label="商品參考照片"
            />

            {/* Note */}
            <div>
              <Label className="flex items-center gap-1.5 text-sm font-medium">
                <MessageSquare className="h-3.5 w-3.5 text-muted-foreground" />
                備註需求
              </Label>
              <Textarea
                className="mt-1.5"
                rows={3}
                placeholder="如有特定規格、顏色或工廠聯繫方式請在此註明..."
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </div>

            {/* Submit */}
            <Button
              type="submit"
              className="w-full h-12 text-base gap-2"
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Send className="h-5 w-5" />
              )}
              提交代採購申請
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* ─── History ─── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <History className="h-4 w-4 text-muted-foreground" />
            我的申請紀錄
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : items.length > 0 ? (
            <>
              {/* Desktop Table */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/30">
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">申請日期</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">工廠與商品</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">{t("金額")}</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">{t("狀態")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item: any) => (
                      <tr key={item.id} className="border-b last:border-0 hover:bg-muted/20">
                        <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                          {formatDateShort(item.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium">{item.productName}</p>
                          <p className="text-xs text-muted-foreground">數量：{item.quantity}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-sm">
                          {item.budget || "-"}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[item.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                            {STATUS_MAP[item.status]?.label ?? item.status}
                          </span>
                          {item.adminRemark && (
                            <p className="text-xs text-muted-foreground mt-1">管理員備註：{item.adminRemark}</p>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile Cards */}
              <div className="sm:hidden space-y-3 p-4">
                {items.map((item: any) => (
                  <div key={item.id} className="border rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm">{item.productName}</span>
                      <span className={`text-[11px] px-2 py-0.5 rounded-full ${STATUS_MAP[item.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                        {STATUS_MAP[item.status]?.label ?? item.status}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>{formatDateShort(item.createdAt)}</span>
                      <span>數量：{item.quantity}</span>
                    </div>
                    {item.budget && <p className="text-xs font-mono">{item.budget}</p>}
                    {item.adminRemark && <p className="text-xs text-muted-foreground">管理員備註：{item.adminRemark}</p>}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="text-center py-12">
              <Sofa className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">暫無申請紀錄</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
