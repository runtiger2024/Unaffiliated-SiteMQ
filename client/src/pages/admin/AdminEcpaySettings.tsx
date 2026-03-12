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
import { CreditCard, Save, TestTube, ShieldCheck } from "lucide-react";

const ECPAY_KEYS = [
  { key: "ecpay_merchant_id", label: "特店編號 (MerchantID)", placeholder: "例：2000132" },
  { key: "ecpay_hash_key", label: "HashKey", placeholder: "填入綠界提供的 HashKey" },
  { key: "ecpay_hash_iv", label: "HashIV", placeholder: "填入綠界提供的 HashIV" },
  { key: "ecpay_mode", label: "環境模式", placeholder: "test 或 production" },
];

const BANK_KEYS = [
  { key: "bank_name", label: "銀行名稱", placeholder: "例：中國信託" },
  { key: "bank_code", label: "銀行代碼", placeholder: "例：822" },
  { key: "bank_branch", label: "分行名稱", placeholder: "例：南京東路分行" },
  { key: "bank_account", label: "銀行帳號", placeholder: "填入收款帳號" },
  { key: "bank_account_name", label: "戶名", placeholder: "填入戶名" },
];

export default function AdminEcpaySettings() {
  const [ecpaySettings, setEcpaySettings] = useState<Record<string, string>>({});
  const [bankSettings, setBankSettings] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const allKeys = [...ECPAY_KEYS.map(k => k.key), ...BANK_KEYS.map(k => k.key)];

  // Load settings
  const { data: settingsList } = trpc.admin.settings.list.useQuery({});

  useEffect(() => {
    if (settingsList) {
      const ecpay: Record<string, string> = {};
      const bank: Record<string, string> = {};
      settingsList.forEach((s: any) => {
        if (ECPAY_KEYS.some(k => k.key === s.key)) ecpay[s.key] = s.value;
        if (BANK_KEYS.some(k => k.key === s.key)) bank[s.key] = s.value;
      });
      setEcpaySettings(ecpay);
      setBankSettings(bank);
    }
  }, [settingsList]);

  const upsertSetting = trpc.admin.settings.upsert.useMutation();
  const utils = trpc.useUtils();

  const handleSave = async () => {
    setSaving(true);
    try {
      const all = { ...ecpaySettings, ...bankSettings };
      for (const [key, value] of Object.entries(all)) {
        if (value) await upsertSetting.mutateAsync({ key, value });
      }
      toast.success("設定已儲存");
      utils.admin.settings.list.invalidate();
    } catch (err: any) {
      toast.error(err.message || "儲存失敗");
    } finally {
      setSaving(false);
    }
  };

  const isTestMode = ecpaySettings.ecpay_mode !== "production";

  return (
    <AdminDashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">金流設定</h1>
            <p className="text-muted-foreground mt-1">設定綠界 ECPay 金流和銀行轉帳資訊</p>
          </div>
          <Badge variant={isTestMode ? "secondary" : "default"} className="text-sm px-3 py-1">
            {isTestMode ? <><TestTube className="w-3 h-3 mr-1" /> 測試模式</> : <><ShieldCheck className="w-3 h-3 mr-1" /> 正式模式</>}
          </Badge>
        </div>

        {/* 綠界設定 */}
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

        {/* 銀行轉帳設定 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">🏦 銀行轉帳設定</CardTitle>
            <CardDescription>設定收款銀行帳號，用戶選擇轉帳付款時會顯示此資訊</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {BANK_KEYS.map(({ key, label, placeholder }) => (
              <div key={key} className="space-y-1.5">
                <Label>{label}</Label>
                <Input
                  placeholder={placeholder}
                  value={bankSettings[key] || ""}
                  onChange={(e) => setBankSettings(prev => ({ ...prev, [key]: e.target.value }))}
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
