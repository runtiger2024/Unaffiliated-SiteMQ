import { useState, useEffect, useRef, useCallback } from "react";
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
import { FileText, Save, TestTube, ShieldCheck, Loader2, RefreshCw, CheckCircle2, XCircle } from "lucide-react";

const INVOICE_KEYS = [
  { key: "amego_app_key", label: "App Key", placeholder: "填入光茂提供的 App Key" },
  { key: "amego_company_ban", label: "公司統一編號", placeholder: "填入公司統編（8 碼）" },
  { key: "amego_seller_name", label: "賣方名稱", placeholder: "填入公司名稱" },
  { key: "amego_mode", label: "環境模式", placeholder: "test 或 production" },
];

const AUTO_INVOICE_KEYS = [
  { key: "auto_invoice_enabled", label: "啟用自動開立發票", description: "開啟後，符合條件的付款將自動觸發開立電子發票" },
  { key: "auto_invoice_on_shipment", label: "集運單付款自動開立", description: "集運單付款完成後自動開立發票" },
  { key: "auto_invoice_on_topup", label: "錢包儲值自動開立", description: "錢包儲值完成後自動開立發票" },
];

// Carrier types per Amego API docs
const CARRIER_TYPES = [
  { value: "0", label: "不使用載具（紙本發票）" },
  { value: "1", label: "會員載具（存入會員帳號）" },
  { value: "2", label: "自然人憑證條碼" },
  { value: "3", label: "手機條碼" },
];

// Tax types per Amego API docs
const TAX_TYPES = [
  { value: "1", label: "應稅（含稅）" },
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
  const { data: settingsList } = trpc.admin.settings.list.useQuery({});
  const upsertSetting = trpc.admin.settings.upsert.useMutation();
  const utils = trpc.useUtils();
  // Track whether local state has been initialized from server data
  const initializedRef = useRef(false);

  const parseSettingsList = useCallback((list: any[]) => {
    const inv: Record<string, string> = {};
    const auto: Record<string, boolean> = {};
    let carrier = "1";
    let tax = "1";
    // Helper: JSON column may return boolean true/false or string "true"/"false"
    const parseBool = (v: any) => v === true || v === "true";
    // Helper: JSON column may return number or string
    const parseStr = (v: any) => (v !== null && v !== undefined) ? String(v) : "";
    list.forEach((s: any) => {
      if (INVOICE_KEYS.some(k => k.key === s.key)) inv[s.key] = parseStr(s.value);
      if (AUTO_INVOICE_KEYS.some(k => k.key === s.key)) auto[s.key] = parseBool(s.value);
      if (s.key === "invoice_default_carrier_type") carrier = parseStr(s.value) || "1";
      if (s.key === "invoice_default_tax_type") tax = parseStr(s.value) || "1";
    });
    return { inv, auto, carrier, tax };
  }, []);

  useEffect(() => {
    // Only initialize from server data once (on first load)
    // After user edits, we never override local state from server
    if (settingsList && !initializedRef.current) {
      initializedRef.current = true;
      const { inv, auto, carrier, tax } = parseSettingsList(settingsList as any[]);
      setInvoiceSettings(inv);
      setAutoSettings(auto);
      setDefaultCarrierType(carrier);
      setDefaultTaxType(tax);
    }
  }, [settingsList, parseSettingsList]);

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
      // Update the query cache directly with the new values so that
      // if the user navigates away and back, the data is fresh.
      // We do NOT call invalidate() here because that would trigger
      // a refetch which re-runs useEffect and resets the UI state.
      utils.admin.settings.list.setData({}, (old: any) => {
        if (!old) return old;
        const updatedKeys: Record<string, string> = {
          ...Object.fromEntries(Object.entries(invoiceSettings)),
          ...Object.fromEntries(Object.entries(autoSettings).map(([k, v]) => [k, String(v)])),
          invoice_default_carrier_type: defaultCarrierType,
          invoice_default_tax_type: defaultTaxType,
        };
        return old.map((item: any) =>
          updatedKeys[item.key] !== undefined
            ? { ...item, value: updatedKeys[item.key] }
            : item
        ).concat(
          Object.keys(updatedKeys)
            .filter(k => !old.some((item: any) => item.key === k))
            .map(k => ({ key: k, value: updatedKeys[k] }))
        );
      });
    } catch (err: any) {
      toast.error(err.message || "儲存失敗");
    } finally {
      setSaving(false);
    }
  };

  const testConnectionMutation = trpc.admin.invoices.testConnection.useMutation();

  const handleTestConnection = async () => {
    const appKey = invoiceSettings.amego_app_key;
    const ban = invoiceSettings.amego_company_ban;
    if (!appKey || !ban) {
      toast.error("請先填寫 App Key 和公司統一編號，並儲存設定後再測試");
      return;
    }
    setTestingConnection(true);
    setConnectionStatus("idle");
    try {
      // 透過後端 proxy 發送請求，避免 CORS 問題
      await testConnectionMutation.mutateAsync();
      setConnectionStatus("success");
      toast.success("光茂 API 連線成功！發票功能已就緒。");
    } catch (err: any) {
      setConnectionStatus("error");
      toast.error(`連線失敗：${err.message}`);
    } finally {
      setTestingConnection(false);
    }
  };

  const isTestMode = invoiceSettings.amego_mode !== "production";

  return (
    <AdminDashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">發票設定</h1>
            <p className="text-muted-foreground mt-1">設定光茂電子發票 API 和自動開立規則</p>
          </div>
          <Badge variant={isTestMode ? "secondary" : "default"} className="text-sm px-3 py-1">
            {isTestMode ? <><TestTube className="w-3 h-3 mr-1" /> 測試模式</> : <><ShieldCheck className="w-3 h-3 mr-1" /> 正式模式</>}
          </Badge>
        </div>

        <Tabs defaultValue="api">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="api">API 設定</TabsTrigger>
            <TabsTrigger value="auto">自動開立規則</TabsTrigger>
            <TabsTrigger value="defaults">預設參數</TabsTrigger>
          </TabsList>

          {/* API 設定 Tab */}
          <TabsContent value="api" className="space-y-4 mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><FileText className="w-5 h-5" /> 光茂電子發票 API</CardTitle>
                <CardDescription>
                  設定光茂電子發票的 API 金鑰和公司資訊。
                  <a href="https://invoice.amego.tw/api_doc/" target="_blank" rel="noopener noreferrer" className="text-primary ml-1 hover:underline">查看 API 文件 →</a>
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {INVOICE_KEYS.map(({ key, label, placeholder }) => (
                  <div key={key} className="space-y-1.5">
                    <Label>{label}</Label>
                    {key === "amego_mode" ? (
                      <div className="flex items-center gap-3">
                        <Switch
                          checked={invoiceSettings[key] === "production"}
                          onCheckedChange={(checked) => setInvoiceSettings(prev => ({ ...prev, [key]: checked ? "production" : "test" }))}
                        />
                        <span className="text-sm">{invoiceSettings[key] === "production" ? "正式環境（實際開立發票）" : "測試環境（不實際開立）"}</span>
                      </div>
                    ) : (
                      <Input
                        type={key.includes("api_key") ? "password" : "text"}
                        placeholder={placeholder}
                        value={invoiceSettings[key] || ""}
                        onChange={(e) => setInvoiceSettings(prev => ({ ...prev, [key]: e.target.value }))}
                      />
                    )}
                  </div>
                ))}
                <div className="flex items-center gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleTestConnection}
                    disabled={testingConnection}
                  >
                    {testingConnection ? (
                      <><Loader2 className="w-4 h-4 mr-2 animate-spin" />測試中...</>
                    ) : (
                      <><RefreshCw className="w-4 h-4 mr-2" />測試 API 連線</>
                    )}
                  </Button>
                  {connectionStatus === "success" && (
                    <span className="flex items-center gap-1.5 text-sm text-green-600">
                      <CheckCircle2 className="w-4 h-4" />連線成功
                    </span>
                  )}
                  {connectionStatus === "error" && (
                    <span className="flex items-center gap-1.5 text-sm text-red-600">
                      <XCircle className="w-4 h-4" />連線失敗
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* 自動開立規則 Tab */}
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
                <li>發票開立失敗時，系統將記錄錯誤並通知管理員</li>
              </ul>
            </div>
          </TabsContent>

          {/* 預設參數 Tab */}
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
                  <p className="text-xs text-muted-foreground">會員載具：發票存入會員帳號，可在電子發票平台查詢</p>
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
                  <p className="text-xs text-muted-foreground">一般商品服務使用「應稅（含稅）」，稅率 5%</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <div className="flex justify-end">
          <Button size="lg" onClick={handleSave} disabled={saving}>
            {saving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />儲存中...</> : <><Save className="w-4 h-4 mr-2" />儲存所有設定</>}
          </Button>
        </div>
      </div>
    </AdminDashboardLayout>
  );
}
