import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import {
  CreditCard, Save, TestTube, ShieldCheck, AlertTriangle, Info,
  Zap,
} from "lucide-react";

// ─── 綠界設定欄位 ───
const ECPAY_KEYS = [
  { key: "ecpay_merchant_id", label: "特店編號 (MerchantID)", placeholder: "例：2000132" },
  { key: "ecpay_hash_key", label: "HashKey", placeholder: "填入綠界提供的 HashKey" },
  { key: "ecpay_hash_iv", label: "HashIV", placeholder: "填入綠界提供的 HashIV" },
  { key: "ecpay_mode", label: "環境模式", placeholder: "test 或 production" },
];

// ─── 藍新設定欄位 ───
const NEWEBPAY_KEYS = [
  { key: "newebpay_merchant_id", label: "商店代號 (MerchantID)", placeholder: "例：MS12345678" },
  { key: "newebpay_hash_key", label: "HashKey", placeholder: "填入藍新提供的 HashKey" },
  { key: "newebpay_hash_iv", label: "HashIV", placeholder: "填入藍新提供的 HashIV" },
  { key: "newebpay_mode", label: "環境模式", placeholder: "test 或 production" },
];

export default function AdminEcpaySettings() {
  const [ecpaySettings, setEcpaySettings] = useState<Record<string, string>>({});
  const [newebpaySettings, setNewebpaySettings] = useState<Record<string, string>>({});
  const [savingEcpay, setSavingEcpay] = useState(false);
  const [savingNewebpay, setSavingNewebpay] = useState(false);

  const { data: settingsList } = trpc.admin.settings.list.useQuery({});
  const upsertSetting = trpc.admin.settings.upsert.useMutation();
  const utils = trpc.useUtils();

  useEffect(() => {
    if (settingsList) {
      const ecpay: Record<string, string> = {};
      const newebpay: Record<string, string> = {};

      settingsList.forEach((s: any) => {
        if (ECPAY_KEYS.some(k => k.key === s.key)) {
          ecpay[s.key] = typeof s.value === "string" ? s.value : String(s.value ?? "");
        }
        if (NEWEBPAY_KEYS.some(k => k.key === s.key)) {
          newebpay[s.key] = typeof s.value === "string" ? s.value : String(s.value ?? "");
        }
      });

      setEcpaySettings(ecpay);
      setNewebpaySettings(newebpay);
    }
  }, [settingsList]);

  // ─── 儲存綠界設定 ───
  const handleSaveEcpay = async () => {
    setSavingEcpay(true);
    try {
      for (const { key } of ECPAY_KEYS) {
        const value = ecpaySettings[key];
        if (value !== undefined) {
          await upsertSetting.mutateAsync({ key, value, category: "payment", group: "ecpay" });
        }
      }
      toast.success("綠界設定已儲存");
      utils.admin.settings.list.invalidate();
    } catch (err: any) {
      toast.error(err.message || "儲存失敗");
    } finally {
      setSavingEcpay(false);
    }
  };

  // ─── 儲存藍新設定 ───
  const handleSaveNewebpay = async () => {
    setSavingNewebpay(true);
    try {
      for (const { key } of NEWEBPAY_KEYS) {
        const value = newebpaySettings[key];
        if (value !== undefined) {
          await upsertSetting.mutateAsync({ key, value, category: "payment", group: "newebpay" });
        }
      }
      toast.success("藍新設定已儲存");
      utils.admin.settings.list.invalidate();
    } catch (err: any) {
      toast.error(err.message || "儲存失敗");
    } finally {
      setSavingNewebpay(false);
    }
  };

  const isEcpayTestMode = ecpaySettings.ecpay_mode !== "production";
  const isNewebpayTestMode = newebpaySettings.newebpay_mode !== "production";

  return (
    <AdminDashboardLayout>
      <div className="space-y-8">
        {/* ─── 頁首 ─── */}
        <div>
          <h1 className="text-2xl font-bold">金流 / API 設定</h1>
          <p className="text-muted-foreground mt-1">管理綠界、藍新金流串接設定；付款方式開關請至系統設定管理。</p>
        </div>

        {/* ─── 支付方式開關集中管理 ─── */}
        <Card className="border-amber-200 bg-amber-50/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">支付方式開關由系統設定集中管理</CardTitle>
            <CardDescription>本頁只保存金流商店 API 設定；付款方式總開關與現有 feature_config 鍵由系統設定頁唯一管理，避免多入口覆寫其他功能開關。</CardDescription>
          </CardHeader>
          <CardContent>
            <a href="/admin/settings" className="text-sm font-medium text-primary underline underline-offset-4">前往系統設定管理付款方式開關</a>
          </CardContent>
        </Card>

        <Separator />

        {/* ─── 綠界 ECPay 設定 ─── */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-green-600" />
                綠界 ECPay 設定
              </h2>
              <p className="text-sm text-muted-foreground mt-0.5">設定綠界金流特店編號與金鑰</p>
            </div>
            <Badge variant={isEcpayTestMode ? "secondary" : "default"} className="text-sm px-3 py-1">
              {isEcpayTestMode
                ? <><TestTube className="w-3 h-3 mr-1" /> 測試模式</>
                : <><ShieldCheck className="w-3 h-3 mr-1" /> 正式模式</>}
            </Badge>
          </div>

          {!isEcpayTestMode && (
            <div className="flex items-start gap-3 p-4 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700">
              <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-amber-800 dark:text-amber-400">目前為正式環境—真實金流已啟用</p>
                <p className="text-amber-700 dark:text-amber-500 mt-1">正式環境的付款會真實扣款。請確認所有金鑰均為正式帳號資料。</p>
              </div>
            </div>
          )}

          <Card className="border-green-200 dark:border-green-800">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Info className="w-4 h-4 text-blue-600" /> 正式環境設定步驟
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
                <li>登入綠界 <a href="https://vendor.ecpay.com.tw" target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">vendor.ecpay.com.tw</a> 正式帳號</li>
                <li>從「帳號管理 → API 金鑰管理」取得正式 <strong>MerchantID</strong>、<strong>HashKey</strong>、<strong>HashIV</strong></li>
                <li>填入下方表單，並切換環境模式為「正式環境」</li>
                <li>點擊儲存後，以小額訂單測試跳轉至綠界付款頁面</li>
              </ol>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6 space-y-4">
              {ECPAY_KEYS.map(({ key, label, placeholder }) => (
                <div key={key} className="space-y-1.5">
                  <Label>{label}</Label>
                  {key === "ecpay_mode" ? (
                    <div className="flex items-center gap-3">
                      <Switch
                        checked={ecpaySettings[key] === "production"}
                        onCheckedChange={(checked) =>
                          setEcpaySettings(prev => ({ ...prev, [key]: checked ? "production" : "test" }))
                        }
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
            <Button onClick={handleSaveEcpay} disabled={savingEcpay}>
              <Save className="w-4 h-4 mr-2" />
              {savingEcpay ? "儲存中..." : "儲存綠界設定"}
            </Button>
          </div>
        </div>

        <Separator />

        {/* ─── 藍新 NewebPay 設定 ─── */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Zap className="w-5 h-5 text-blue-600" />
                藍新金流 NewebPay 設定
              </h2>
              <p className="text-sm text-muted-foreground mt-0.5">設定藍新金流商店代號與金鑰</p>
            </div>
            <Badge variant={isNewebpayTestMode ? "secondary" : "default"} className="text-sm px-3 py-1">
              {isNewebpayTestMode
                ? <><TestTube className="w-3 h-3 mr-1" /> 測試模式</>
                : <><ShieldCheck className="w-3 h-3 mr-1" /> 正式模式</>}
            </Badge>
          </div>

          {!isNewebpayTestMode && (
            <div className="flex items-start gap-3 p-4 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700">
              <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-amber-800 dark:text-amber-400">目前為正式環境—真實金流已啟用</p>
                <p className="text-amber-700 dark:text-amber-500 mt-1">正式環境的付款會真實扣款。請確認所有金鑰均為正式帳號資料。</p>
              </div>
            </div>
          )}

          <Card className="border-blue-200 dark:border-blue-800">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Info className="w-4 h-4 text-blue-600" /> 正式環境設定步驟
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
                <li>登入藍新金流 <a href="https://www.newebpay.com" target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">newebpay.com</a> 後台</li>
                <li>從「商店管理 → 商店資料」取得 <strong>商店代號（MerchantID）</strong></li>
                <li>從「商店管理 → 商店資料 → API 串接金鑰」取得 <strong>HashKey</strong> 與 <strong>HashIV</strong></li>
                <li>填入下方表單，並切換環境模式為「正式環境」</li>
                <li>確認後端 NotifyURL 已設定為：<code className="bg-muted px-1 rounded text-xs">/api/newebpay/notify</code></li>
                <li>點擊儲存後，以小額訂單測試跳轉至藍新付款頁面</li>
              </ol>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6 space-y-4">
              {NEWEBPAY_KEYS.map(({ key, label, placeholder }) => (
                <div key={key} className="space-y-1.5">
                  <Label>{label}</Label>
                  {key === "newebpay_mode" ? (
                    <div className="flex items-center gap-3">
                      <Switch
                        checked={newebpaySettings[key] === "production"}
                        onCheckedChange={(checked) =>
                          setNewebpaySettings(prev => ({ ...prev, [key]: checked ? "production" : "test" }))
                        }
                      />
                      <span className="text-sm">{newebpaySettings[key] === "production" ? "正式環境" : "測試環境"}</span>
                    </div>
                  ) : (
                    <Input
                      type={key.includes("hash") ? "password" : "text"}
                      placeholder={placeholder}
                      value={newebpaySettings[key] || ""}
                      onChange={(e) => setNewebpaySettings(prev => ({ ...prev, [key]: e.target.value }))}
                    />
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="flex justify-end">
            <Button onClick={handleSaveNewebpay} disabled={savingNewebpay}>
              <Save className="w-4 h-4 mr-2" />
              {savingNewebpay ? "儲存中..." : "儲存藍新設定"}
            </Button>
          </div>
        </div>
      </div>
    </AdminDashboardLayout>
  );
}
