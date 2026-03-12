import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { FileText, Save, TestTube, ShieldCheck } from "lucide-react";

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

export default function AdminInvoiceSettings() {
  const [invoiceSettings, setInvoiceSettings] = useState<Record<string, string>>({});
  const [autoSettings, setAutoSettings] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  const { data: settingsList } = trpc.admin.settings.list.useQuery({});
  const upsertSetting = trpc.admin.settings.upsert.useMutation();
  const utils = trpc.useUtils();

  useEffect(() => {
    if (settingsList) {
      const inv: Record<string, string> = {};
      const auto: Record<string, boolean> = {};
      settingsList.forEach((s: any) => {
        if (INVOICE_KEYS.some(k => k.key === s.key)) inv[s.key] = s.value;
        if (AUTO_INVOICE_KEYS.some(k => k.key === s.key)) auto[s.key] = s.value === "true";
      });
      setInvoiceSettings(inv);
      setAutoSettings(auto);
    }
  }, [settingsList]);

  const handleSave = async () => {
    setSaving(true);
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
      setSaving(false);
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

        {/* 光茂 API 設定 */}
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

        {/* 自動開立設定 */}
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
          <Button size="lg" onClick={handleSave} disabled={saving}>
            <Save className="w-4 h-4 mr-2" /> {saving ? "儲存中..." : "儲存所有設定"}
          </Button>
        </div>
      </div>
    </AdminDashboardLayout>
  );
}
