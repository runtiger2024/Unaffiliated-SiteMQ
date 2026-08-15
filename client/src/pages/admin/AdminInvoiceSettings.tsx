import { useState, useEffect, useRef } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { FileText, Save, TestTube, ShieldCheck, Loader2, RefreshCw, CheckCircle2, XCircle, AlertTriangle } from "lucide-react";

/**
 * 設定 key 對照表（與後端 amego.ts 完全一致）：
 *   amego_company_ban  → 公司統一編號（CompanyId header）
 *   amego_api_key      → 光茂 App Key（AppKey header）
 *   amego_seller_name  → 賣方名稱（用於發票備註）
 *   amego_mode         → 環境模式（test / production）
 */
const INVOICE_KEYS = [
  { key: "amego_company_ban", label: "公司統一編號（CompanyId）", placeholder: "填入公司統編（8 碼），例：12345678", type: "text" },
  { key: "amego_api_key", label: "App Key（AppKey）", placeholder: "填入光茂提供的 App Key", type: "password" },
  { key: "amego_seller_name", label: "賣方名稱", placeholder: "填入公司名稱，例：小跑豬物流有限公司", type: "text" },
];

const AUTO_INVOICE_KEYS = [
  { key: "auto_invoice_enabled", label: "啟用自動開立發票", description: "開啟後，符合條件的付款將自動觸發開立電子發票" },
  { key: "auto_invoice_on_shipment", label: "集運單付款自動開立", description: "集運單銀行轉帳付款核准後自動開立發票（錢包付款不重複開立）" },
  { key: "auto_invoice_on_topup", label: "錢包儲值自動開立", description: "錢包儲值完成後自動開立發票" },
];

const CARRIER_TYPES = [
  { value: "0", label: "不使用載具（紙本發票）" },
  { value: "1", label: "會員載具（存入會員帳號）" },
  { value: "2", label: "自然人憑證條碼" },
  { value: "3", label: "手機條碼" },
];

const TAX_TYPES = [
  { value: "1", label: "應稅（含稅，稅率 5%）" },
  { value: "2", label: "零稅率" },
  { value: "3", label: "免稅" },
  { value: "9", label: "混合稅率" },
];

export default function AdminInvoiceSettings() {
  const [invoiceSettings, setInvoiceSettings] = useState<Record<string, string>>({});
  const [autoSettings, setAutoSettings] = useState<Record<string, boolean>>({});
  const [defaultCarrierType, setDefaultCarrierType] = useState("1");
  const [defaultTaxType, setDefaultTaxType] = useState("1");
  const [saving, setSaving] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<"idle" | "success" | "error">("idle");
  const [connectionMessage, setConnectionMessage] = useState("");
  // Ref to prevent useEffect from overriding state after save
  const skipNextEffect = useRef(false);

  const { data: settingsList } = trpc.admin.settings.list.useQuery({});
  const upsertSetting = trpc.admin.settings.upsert.useMutation();
  const testConnectionMutation = trpc.admin.invoices.testConnection.useMutation();
  const utils = trpc.useUtils();

  useEffect(() => {
    if (settingsList) {
      if (skipNextEffect.current) {
        skipNextEffect.current = false;
        return;
      }
      const inv: Record<string, string> = {};
      const auto: Record<string, boolean> = {};
      settingsList.forEach((s: any) => {
        if (INVOICE_KEYS.some(k => k.key === s.key)) inv[s.key] = String(s.value ?? "");
        if (AUTO_INVOICE_KEYS.some(k => k.key === s.key)) {
          // parseBool: handle both boolean and string values from PostgreSQL JSON
          auto[s.key] = s.value === true || s.value === "true";
        }
        if (s.key === "invoice_default_carrier_type") setDefaultCarrierType(String(s.value ?? "1"));
        if (s.key === "invoice_default_tax_type") setDefaultTaxType(String(s.value ?? "1"));
      });
      setInvoiceSettings(inv);
      setAutoSettings(auto);
    }
  }, [settingsList]);

  const handleSave = async () => {
    setSaving(true);
    try {
      for (const [key, value] of Object.entries(invoiceSettings)) {
        if (value !== undefined) await upsertSetting.mutateAsync({ key, value });
      }
      for (const [key, value] of Object.entries(autoSettings)) {
        await upsertSetting.mutateAsync({ key, value: String(value) });
      }
      await upsertSetting.mutateAsync({ key: "invoice_default_carrier_type", value: defaultCarrierType });
      await upsertSetting.mutateAsync({ key: "invoice_default_tax_type", value: defaultTaxType });
      toast.success("發票設定已儲存");
      skipNextEffect.current = true;
      utils.admin.settings.list.invalidate();
    } catch (err: any) {
      toast.error(err.message || "儲存失敗");
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    const ban = invoiceSettings.amego_company_ban;
    const apiKey = invoiceSettings.amego_api_key;
    if (!ban || !apiKey) {
      toast.error("請先填寫公司統一編號和 App Key");
      return;
    }
    // 先儲存設定，再測試連線（確保後端讀到最新值）
    try {
      await upsertSetting.mutateAsync({ key: "amego_company_ban", value: ban });
      await upsertSetting.mutateAsync({ key: "amego_api_key", value: apiKey });
    } catch { /* ignore */ }

    setTestingConnection(true);
    setConnectionStatus("idle");
    setConnectionMessage("");
    try {
      const result = await testConnectionMutation.mutateAsync();
      if (result.success) {
        setConnectionStatus("success");
        setConnectionMessage("API 連線成功！設定正確。");
        toast.success("API 連線成功！");
      } else {
        setConnectionStatus("error");
        setConnectionMessage(result.error || "連線失敗");
        toast.error(`API 連線失敗：${result.error}`);
      }
    } catch (err: any) {
      setConnectionStatus("error");
      setConnectionMessage(err.message || "連線失敗");
      toast.error(`連線失敗：${err.message}`);
    } finally {
      setTestingConnection(false);
    }
  };

  const isProductionMode = invoiceSettings.amego_mode === "production";
  const hasApiConfig = !!(invoiceSettings.amego_company_ban && invoiceSettings.amego_api_key);

  return (
    <AdminDashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">發票設定</h1>
            <p className="text-muted-foreground mt-1">設定光茂電子發票 API 和自動開立規則</p>
          </div>
          <div className="flex items-center gap-2">
            {!hasApiConfig && (
              <Badge variant="destructive" className="text-xs">
                <AlertTriangle className="w-3 h-3 mr-1" /> API 未設定
              </Badge>
            )}
            <Badge variant={isProductionMode ? "default" : "secondary"} className="text-sm px-3 py-1">
              {isProductionMode
                ? <><ShieldCheck className="w-3 h-3 mr-1" /> 正式模式</>
                : <><TestTube className="w-3 h-3 mr-1" /> 測試模式</>
              }
            </Badge>
          </div>
        </div>

        <Tabs defaultValue="api">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="api">API 設定</TabsTrigger>
            <TabsTrigger value="auto">自動開立規則</TabsTrigger>
            <TabsTrigger value="defaults">預設參數</TabsTrigger>
          </TabsList>

          {/* ─── API 設定 Tab ─── */}
          <TabsContent value="api" className="space-y-4 mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileText className="w-5 h-5" /> 光茂電子發票 API
                </CardTitle>
                <CardDescription>
                  設定光茂電子發票的 API 認證資訊。認證方式：HTTP Header（CompanyId + AppKey）。
                  <a href="https://invoice.amego.tw/api_doc/" target="_blank" rel="noopener noreferrer"
                    className="text-primary ml-1 hover:underline">查看 API 文件 →</a>
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {INVOICE_KEYS.map(({ key, label, placeholder, type }) => (
                  <div key={key} className="space-y-1.5">
                    <Label>{label}</Label>
                    <Input
                      type={type}
                      placeholder={placeholder}
                      value={invoiceSettings[key] || ""}
                      onChange={(e) => setInvoiceSettings(prev => ({ ...prev, [key]: e.target.value }))}
                    />
                  </div>
                ))}

                {/* 環境模式 */}
                <div className="space-y-1.5">
                  <Label>環境模式</Label>
                  <div className="flex items-center gap-3 p-3 rounded-lg border bg-muted/30">
                    <Switch
                      checked={isProductionMode}
                      onCheckedChange={(checked) =>
                        setInvoiceSettings(prev => ({ ...prev, amego_mode: checked ? "production" : "test" }))
                      }
                    />
                    <div>
                      <p className="text-sm font-medium">
                        {isProductionMode ? "正式環境（實際開立發票）" : "測試環境（不實際開立）"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {isProductionMode
                          ? "開立的發票將實際回報至財政部，請確認設定正確"
                          : "測試模式下 API 呼叫不會實際開立發票"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 連線測試 */}
                <div className="flex items-center gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleTestConnection}
                    disabled={testingConnection || !hasApiConfig}
                  >
                    {testingConnection ? (
                      <><Loader2 className="w-4 h-4 mr-2 animate-spin" />測試中...</>
                    ) : (
                      <><RefreshCw className="w-4 h-4 mr-2" />測試 API 連線</>
                    )}
                  </Button>
                  {connectionStatus === "success" && (
                    <span className="flex items-center gap-1.5 text-sm text-green-600">
                      <CheckCircle2 className="w-4 h-4" />{connectionMessage}
                    </span>
                  )}
                  {connectionStatus === "error" && (
                    <span className="flex items-center gap-1.5 text-sm text-red-600 max-w-xs">
                      <XCircle className="w-4 h-4 flex-shrink-0" />
                      <span className="truncate">{connectionMessage}</span>
                    </span>
                  )}
                </div>
                {!hasApiConfig && (
                  <p className="text-xs text-amber-600 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> 請先填寫公司統一編號和 App Key 後再測試連線
                  </p>
                )}
              </CardContent>
            </Card>

            {/* 說明卡片 */}
            <Card className="border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20">
              <CardContent className="p-4 text-sm text-blue-800 dark:text-blue-200 space-y-1">
                <p className="font-semibold">光茂 API 認證說明</p>
                <p>每次簽名 API 請求會以表單格式傳送：</p>
                <ul className="list-disc list-inside space-y-0.5 text-xs mt-1">
                  <li><code className="bg-blue-100 dark:bg-blue-900 px-1 rounded">application/x-www-form-urlencoded</code>：請求內容格式</li>
                  <li><code className="bg-blue-100 dark:bg-blue-900 px-1 rounded">invoice</code>：公司統一編號（8 碼）</li>
                  <li><code className="bg-blue-100 dark:bg-blue-900 px-1 rounded">data</code>、<code className="bg-blue-100 dark:bg-blue-900 px-1 rounded">time</code>、<code className="bg-blue-100 dark:bg-blue-900 px-1 rounded">sign</code>：系統會以 App Key 計算 <code className="bg-blue-100 dark:bg-blue-900 px-1 rounded">md5(data + time + App Key)</code></li>
                </ul>
                <p className="text-xs mt-1">系統會自動同步官方時間以維持時間戳記誤差；API Base URL：<code className="bg-blue-100 dark:bg-blue-900 px-1 rounded">https://invoice-api.amego.tw</code></p>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ─── 自動開立規則 Tab ─── */}
          <TabsContent value="auto" className="space-y-4 mt-4">
            <Card>
              <CardHeader>
                <CardTitle>自動開立規則</CardTitle>
                <CardDescription>設定哪些付款完成後自動開立電子發票。請確保 API 設定正確後再啟用。</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {AUTO_INVOICE_KEYS.map(({ key, label, description }) => (
                  <div key={key} className="flex items-center justify-between py-3 border-b last:border-0">
                    <div>
                      <p className="font-medium">{label}</p>
                      <p className="text-sm text-muted-foreground">{description}</p>
                    </div>
                    <Switch
                      checked={autoSettings[key] ?? false}
                      onCheckedChange={(checked) => setAutoSettings(prev => ({ ...prev, [key]: checked }))}
                    />
                  </div>
                ))}
              </CardContent>
            </Card>
            <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4 text-sm text-amber-800 dark:text-amber-200">
              <p className="font-semibold mb-1">注意事項</p>
              <ul className="list-disc list-inside space-y-1 text-xs">
                <li>自動開立發票需先完成 API 設定並測試連線成功</li>
                <li>測試環境下的發票不會實際開立，請切換至正式環境後再啟用</li>
                <li>發票開立失敗時，系統將記錄錯誤，可至「發票管理」頁面手動重試</li>
                <li>錢包付款集運單不重複開立（充值時已開立），避免重複發票</li>
              </ul>
            </div>
          </TabsContent>

          {/* ─── 預設參數 Tab ─── */}
          <TabsContent value="defaults" className="space-y-4 mt-4">
            <Card>
              <CardHeader>
                <CardTitle>發票預設參數</CardTitle>
                <CardDescription>設定自動開立發票時的預設值，可在開立時個別覆蓋</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label>預設載具類型</Label>
                  <Select value={defaultCarrierType} onValueChange={setDefaultCarrierType}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CARRIER_TYPES.map(ct => (
                        <SelectItem key={ct.value} value={ct.value}>{ct.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    會員載具：發票存入光茂會員帳號，可在電子發票平台查詢
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label>預設稅率類型</Label>
                  <Select value={defaultTaxType} onValueChange={setDefaultTaxType}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TAX_TYPES.map(tt => (
                        <SelectItem key={tt.value} value={tt.value}>{tt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    一般商品服務使用「應稅（含稅）」，稅額計算：TotalAmount - Round(TotalAmount / 1.05)
                  </p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <div className="flex justify-end">
          <Button size="lg" onClick={handleSave} disabled={saving}>
            {saving
              ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />儲存中...</>
              : <><Save className="w-4 h-4 mr-2" />儲存所有設定</>
            }
          </Button>
        </div>
      </div>
    </AdminDashboardLayout>
  );
}
