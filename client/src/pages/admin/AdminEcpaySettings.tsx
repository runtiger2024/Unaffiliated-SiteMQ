import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { CreditCard, Save, TestTube, ShieldCheck, AlertTriangle, Info, FileText } from "lucide-react";

const ECPAY_KEYS = [
  { key: "ecpay_merchant_id", label: "特店編號 (MerchantID)", placeholder: "例：2000132" },
  { key: "ecpay_hash_key", label: "HashKey", placeholder: "填入綠界提供的 HashKey" },
  { key: "ecpay_hash_iv", label: "HashIV", placeholder: "填入綠界提供的 HashIV" },
  { key: "ecpay_mode", label: "環境模式", placeholder: "test 或 production" },
];

const INVOICE_KEYS = [
  { key: "amego_api_url", label: "API 網址", placeholder: "例：https://invoice.amego.tw/api" },
  { key: "amego_api_key", label: "API Key", placeholder: "填入光茂提供的 API Key" },
  { key: "amego_company_ban", label: "公司統一編號", placeholder: "填入公司統編" },
  { key: "amego_seller_name", label: "賣方名稱", placeholder: "填入公司名稱" },
  { key: "amego_mode", label: "環境模式", placeholder: "test 或 production" },
];

const AUTO_INVOICE_KEYS = [
  { key: "auto_invoice_enabled", label: "自動開立發票", description: "付款完成後自動開立電子發票" },
  { key: "auto_invoice_on_shipment", label: "集運單付款自動開立", description: "集運單付款完成後自動開立發票" },
  { key: "auto_invoice_on_topup", label: "錢包儲值自動開立", description: "錢包儲值完成後自動開立發票" },
];

export default function AdminEcpaySettings() {
  const [ecpaySettings, setEcpaySettings] = useState<Record<string, string>>({});
  const [invoiceSettings, setInvoiceSettings] = useState<Record<string, string>>({});
  const [autoSettings, setAutoSettings] = useState<Record<string, boolean>>({});
  const [savingEcpay, setSavingEcpay] = useState(false);
  const [savingInvoice, setSavingInvoice] = useState(false);

  const { data: settingsList } = trpc.admin.settings.list.useQuery({});
  const upsertSetting = trpc.admin.settings.upsert.useMutation();
  const utils = trpc.useUtils();

  useEffect(() => {
    if (settingsList) {
      const ecpay: Record<string, string> = {};
      const inv: Record<string, string> = {};
      const auto: Record<string, boolean> = {};
      settingsList.forEach((s: any) => {
        if (ECPAY_KEYS.some(k => k.key === s.key)) ecpay[s.key] = s.value;
        if (INVOICE_KEYS.some(k => k.key === s.key)) inv[s.key] = s.value;
        if (AUTO_INVOICE_KEYS.some(k => k.key === s.key)) auto[s.key] = s.value === "true";
      });
      setEcpaySettings(ecpay);
      setInvoiceSettings(inv);
      setAutoSettings(auto);
    }
  }, [settingsList]);

  const handleSaveEcpay = async () => {
    setSavingEcpay(true);
    try {
      for (const [key, value] of Object.entries(ecpaySettings)) {
        if (value) await upsertSetting.mutateAsync({ key, value });
      }
      toast.success("綠界設定已儲存");
      utils.admin.settings.list.invalidate();
    } catch (err: any) {
      toast.error(err.message || "儲存失敗");
    } finally {
      setSavingEcpay(false);
    }
  };

  const handleSaveInvoice = async () => {
    setSavingInvoice(true);
    try {
      for (const [key, value] of Object.entries(invoiceSettings)) {
        if (value) await upsertSetting.mutateAsync({ key, value });
      }
      for (const [key, value] of Object.entries(autoSettings)) {
        await upsertSetting.mutateAsync({ key, value: String(value) });
      }
      toast.success("發票設定已儲存");
      utils.admin.settings.list.invalidate();
    } catch (err: any) {
      toast.error(err.message || "儲存失敗");
    } finally {
      setSavingInvoice(false);
    }
  };

  const isEcpayTestMode = ecpaySettings.ecpay_mode !== "production";
  const isInvoiceTestMode = invoiceSettings.amego_mode !== "production";

  return (
    <AdminDashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">金流設定</h1>
          <p className="text-muted-foreground mt-1">管理綠界 ECPay 金流與光茂電子發票設定</p>
        </div>

        <Tabs defaultValue="ecpay">
          <TabsList>
            <TabsTrigger value="ecpay" className="gap-1.5">
              <CreditCard className="h-4 w-4" /> 綠界 ECPay
            </TabsTrigger>
            <TabsTrigger value="invoice" className="gap-1.5">
              <FileText className="h-4 w-4" /> 電子發票
            </TabsTrigger>
          </TabsList>

          {/* ── ECPay Tab ── */}
          <TabsContent value="ecpay" className="mt-4 space-y-6">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">設定綠界 ECPay 金流（信用卡、ATM、超商代碼）</p>
              <Badge variant={isEcpayTestMode ? "secondary" : "default"} className="text-sm px-3 py-1">
                {isEcpayTestMode ? <><TestTube className="w-3 h-3 mr-1" /> 測試模式</> : <><ShieldCheck className="w-3 h-3 mr-1" /> 正式模式</>}
              </Badge>
            </div>

            {!isEcpayTestMode && (
              <div className="flex items-start gap-3 p-4 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700">
                <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold text-amber-800 dark:text-amber-400">目前為正式環境—真實金流已啟用</p>
                  <p className="text-amber-700 dark:text-amber-500 mt-1">正式環境的付款會真實扣款。請確認 MerchantID、HashKey、HashIV 均為綠界正式帳號的資料，而非測試帳號資料。</p>
                </div>
              </div>
            )}

            <Card className="border-blue-200 dark:border-blue-800">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base"><Info className="w-4 h-4 text-blue-600" /> 正式環境設定步驟</CardTitle>
              </CardHeader>
              <CardContent>
                <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
                  <li>登入綠界 <a href="https://vendor.ecpay.com.tw" target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">vendor.ecpay.com.tw</a> 正式帳號</li>
                  <li>從「帳號管理 → API 金鑰管理」取得正式 <strong>MerchantID</strong>、<strong>HashKey</strong>、<strong>HashIV</strong></li>
                  <li>將三組數值填入下方表單，並將「環境模式」切換為「正式環境」</li>
                  <li>點擊「儲存設定」後，以小額訂單實際測試跳轉至綠界付款頁面</li>
                  <li>測試成功後即可正式上線</li>
                </ol>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><CreditCard className="w-5 h-5" /> 綠界 ECPay 設定</CardTitle>
                <CardDescription>設定綠界金流的特店編號和金鑰，支援信用卡、ATM、超商代碼付款</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {ECPAY_KEYS.map(({ key, label, placeholder }) => (
                  <div key={key} className="space-y-1.5">
                    <Label>{label}</Label>
                    {key === "ecpay_mode" ? (
                      <div className="flex items-center gap-3">
                        <Switch
                          checked={ecpaySettings[key] === "production"}
                          onCheckedChange={(checked) => setEcpaySettings(prev => ({ ...prev, [key]: checked ? "production" : "test" }))}
                        />
                        <span className="text-sm">{ecpaySettings[key] === "production" ? "正式環境" : "測試環境"}</span>
                      </div>
                    ) : (
                      <Input
                        type={key.includes("hash") ? "password" : "text"}
                        placeholder={placeholder}
                        value={ecpaySettings[key] || ""}
                        onChange={(e) => setEcpaySettings(prev => ({ ...prev, [key]: e.target.value }))}
                      />
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>

            <div className="flex justify-end">
              <Button size="lg" onClick={handleSaveEcpay} disabled={savingEcpay}>
                <Save className="w-4 h-4 mr-2" /> {savingEcpay ? "儲存中..." : "儲存 ECPay 設定"}
              </Button>
            </div>
          </TabsContent>

          {/* ── Invoice Tab ── */}
          <TabsContent value="invoice" className="mt-4 space-y-6">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">設定光茂電子發票 API 和自動開立規則</p>
              <Badge variant={isInvoiceTestMode ? "secondary" : "default"} className="text-sm px-3 py-1">
                {isInvoiceTestMode ? <><TestTube className="w-3 h-3 mr-1" /> 測試模式</> : <><ShieldCheck className="w-3 h-3 mr-1" /> 正式模式</>}
              </Badge>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><FileText className="w-5 h-5" /> 光茂電子發票 API</CardTitle>
                <CardDescription>設定光茂電子發票的 API 金鑰和公司資訊</CardDescription>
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
                        <span className="text-sm">{invoiceSettings[key] === "production" ? "正式環境" : "測試環境"}</span>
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
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>自動開立規則</CardTitle>
                <CardDescription>設定哪些付款完成後自動開立電子發票</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {AUTO_INVOICE_KEYS.map(({ key, label, description }) => (
                  <div key={key} className="flex items-center justify-between py-2 border-b last:border-0">
                    <div>
                      <p className="font-medium">{label}</p>
                      <p className="text-sm text-muted-foreground">{description}</p>
                    </div>
                    <Switch
                      checked={autoSettings[key] || false}
                      onCheckedChange={(checked) => setAutoSettings(prev => ({ ...prev, [key]: checked }))}
                    />
                  </div>
                ))}
              </CardContent>
            </Card>

            <div className="flex justify-end">
              <Button size="lg" onClick={handleSaveInvoice} disabled={savingInvoice}>
                <Save className="w-4 h-4 mr-2" /> {savingInvoice ? "儲存中..." : "儲存發票設定"}
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </AdminDashboardLayout>
  );
}
