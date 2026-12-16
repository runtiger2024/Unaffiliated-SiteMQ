import { UiText } from "@/components/UiText";
import { useState, useEffect, useRef } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdminActionBar, AdminWorkSections, AdminRuleHelp, useAdminLeaveGuard } from "@/components/admin/AdminWorkspaces";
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

  const [ecpayDirty, setEcpayDirty] = useState(false);
  const [newebpayDirty, setNewebpayDirty] = useState(false);
  const [unknown, setUnknown] = useState<"ecpay" | "newebpay" | null>(null);
  const [notice, setNotice] = useState("");
  const flight = useRef(false);
  const drafts = useRef({ ecpay: false, newebpay: false });
  drafts.current = { ecpay: ecpayDirty || unknown === "ecpay" || savingEcpay, newebpay: newebpayDirty || unknown === "newebpay" || savingNewebpay };
  useAdminLeaveGuard(ecpayDirty || newebpayDirty, savingEcpay || savingNewebpay || !!unknown);
  const settingsQuery = trpc.admin.settings.list.useQuery({}, { retry: false });
  const { data: settingsList } = settingsQuery;
  const upsertSetting = trpc.admin.settings.upsert.useMutation({ retry: false });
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

      if (!drafts.current.ecpay) setEcpaySettings(ecpay);
      if (!drafts.current.newebpay) setNewebpaySettings(newebpay);
    }
  }, [settingsList]);

  // ─── 儲存綠界設定 ───
  const handleSaveEcpay = async () => {
    if (flight.current || unknown || settingsQuery.isError || settingsQuery.isLoading) return;
    flight.current = true; setSavingEcpay(true);
    try {
      for (const { key } of ECPAY_KEYS) {
        const value = ecpaySettings[key];
        if (value !== undefined) {
          await upsertSetting.mutateAsync({ key, value, category: "payment", group: "ecpay" });
        }
      }
      setEcpayDirty(false); setNotice("綠界設定已儲存");
      toast.success("綠界設定已儲存");
      utils.admin.settings.list.invalidate();
    } catch (err: any) {
      setUnknown("ecpay"); setNotice(err.message || "儲存結果待確認，請核對已儲存設定。");
    } finally {
      flight.current = false; setSavingEcpay(false);
    }
  };

  // ─── 儲存藍新設定 ───
  const handleSaveNewebpay = async () => {
    if (flight.current || unknown || settingsQuery.isError || settingsQuery.isLoading) return;
    flight.current = true; setSavingNewebpay(true);
    try {
      for (const { key } of NEWEBPAY_KEYS) {
        const value = newebpaySettings[key];
        if (value !== undefined) {
          await upsertSetting.mutateAsync({ key, value, category: "payment", group: "newebpay" });
        }
      }
      setNewebpayDirty(false); setNotice("藍新設定已儲存");
      toast.success("藍新設定已儲存");
      utils.admin.settings.list.invalidate();
    } catch (err: any) {
      setUnknown("newebpay"); setNotice(err.message || "儲存結果待確認，請核對已儲存設定。");
    } finally {
      flight.current = false; setSavingNewebpay(false);
    }
  };

  const checkSaved = async () => {
    const result = await settingsQuery.refetch();
    if (result.isError || !Array.isArray(result.data)) { setNotice("目前無法核對已儲存設定。"); return; }
    const current = unknown === "ecpay" ? ecpaySettings : newebpaySettings;
    const saved = result.data;
    if (Object.entries(current).every(([key, value]) => saved.some(row => row.key === key && String(row.value ?? "") === value))) {
      if (unknown === "ecpay") setEcpayDirty(false); else setNewebpayDirty(false);
      setUnknown(null); setNotice("已確認設定儲存完成。");
    } else setNotice("已儲存設定與草稿不同，儲存結果仍待確認。");
  };
  const isEcpayTestMode = ecpaySettings.ecpay_mode !== "production";
  const isNewebpayTestMode = newebpaySettings.newebpay_mode !== "production";

  return (
    <AdminDashboardLayout>
      <div className="min-w-0 space-y-8 break-words">
        {/* ─── 頁首 ─── */}
        <div>
          <h1 className="text-2xl font-bold">金流 / API 設定</h1>
          <p className="text-muted-foreground mt-1"><UiText id="copy.933a0c0662f407939a5d" fallback={"管理綠界、藍新金流串接設定；付款方式開關請至系統設定管理。"} /></p>
        </div>

        {/* ─── 支付方式開關集中管理 ─── */}
        <Card className="border-amber-200 bg-amber-50/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><UiText id="copy.bfbf189a8066676ea149" fallback={"支付方式開關由系統設定集中管理"} /></CardTitle>
            <CardDescription><UiText id="copy.790751fc96d7ab27340a" fallback={"本頁只保存金流商店 API 設定；付款方式總開關與現有 feature_config 鍵由系統設定頁唯一管理，避免多入口覆寫其他功能開關。"} /></CardDescription>
          </CardHeader>
          <CardContent>
            <a href="/admin/settings#features" className="text-sm font-medium text-primary underline underline-offset-4"><UiText id="copy.48d6a5ca35594a963a6b" fallback={"前往系統設定管理付款方式開關"} /></a>
          </CardContent>
        </Card>

        <Separator />

        {settingsQuery.isError ? <p role="alert">金流設定讀取失敗，暫停儲存。</p> : null}
        <AdminWorkSections disabled={savingEcpay || savingNewebpay} sections={[
          { id: "ecpay", label: "綠界設定", content: (<>        {/* ─── 綠界 ECPay 設定 ─── */}
        <div className="space-y-4">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold flex min-w-0 flex-wrap items-center gap-2">
                <CreditCard className="w-5 h-5 text-green-600" />
                綠界 ECPay 設定
              </h2>
              <p className="text-sm text-muted-foreground mt-0.5"><UiText id="copy.9de5e398fd008a1d8229" fallback={"設定綠界金流特店編號與金鑰"} /></p>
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
                <p className="font-semibold text-amber-800 dark:text-amber-400"><UiText id="copy.0f3980b5a3d457698ae0" fallback={"目前為正式環境—真實金流已啟用"} /></p>
                <p className="text-amber-700 dark:text-amber-500 mt-1"><UiText id="copy.d5f9b2b206ab4f570040" fallback={"正式環境的付款會真實扣款。請確認所有金鑰均為正式帳號資料。"} /></p>
              </div>
            </div>
          )}

<AdminRuleHelp title="正式環境設定步驟">          <Card className="border-green-200 dark:border-green-800">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Info className="w-4 h-4 text-blue-600" /> 正式環境設定步驟
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
                <li>登入綠界 <a href="https://vendor.ecpay.com.tw" target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">vendor.ecpay.com.tw</a> 正式帳號</li>
                <li><UiText id="copy.1b8cdae00dd445ac6f32" fallback={"從「帳號管理 → API 金鑰管理」取得正式 "} /><strong>MerchantID</strong>、<strong>HashKey</strong>、<strong>HashIV</strong></li>
                <li><UiText id="copy.b0c4a5b5c5531d365441" fallback={"填入下方表單，並切換環境模式為「正式環境」"} /></li>
                <li><UiText id="copy.e6395c1deaf33581997e" fallback={"點擊儲存後，以小額訂單測試跳轉至綠界付款頁面"} /></li>
              </ol>
            </CardContent>
          </Card></AdminRuleHelp>

          <Card>
            <CardContent className="pt-6 space-y-4">
              {ECPAY_KEYS.map(({ key, label, placeholder }) => (
                <div key={key} className="space-y-1.5">
                  <Label>{label}</Label>
                  {key === "ecpay_mode" ? (
                    <div className="flex items-center gap-3">
                      <Select disabled={savingEcpay || savingNewebpay || !!unknown} value={ecpaySettings[key] === "production" ? "production" : "test"} onValueChange={value => { setEcpayDirty(true); setEcpaySettings(prev => ({ ...prev, [key]: value })); }}>
                        <SelectTrigger aria-label="綠界環境模式" className="h-auto min-h-11 min-w-0 w-full whitespace-normal [&_[data-slot=select-value]]:whitespace-normal [&_[data-slot=select-value]]:break-words"><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="test">測試環境</SelectItem><SelectItem value="production">正式環境（實際扣款）</SelectItem></SelectContent>
                      </Select>
                    </div>
                  ) : (
                    <Input disabled={savingEcpay || savingNewebpay || !!unknown}
                      type={key.includes("hash") ? "password" : "text"}
                      placeholder={placeholder}
                      value={ecpaySettings[key] || ""}
                      onChange={(e) => { setEcpayDirty(true); setEcpaySettings(prev => ({ ...prev, [key]: e.target.value })); }}
                    />
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          <AdminActionBar status={notice || (ecpayDirty || newebpayDirty ? "尚有未儲存設定" : "本次僅儲存選中的金流商店設定")}>
            <Button onClick={handleSaveEcpay} disabled={savingEcpay || savingNewebpay || !!unknown || settingsQuery.isLoading || settingsQuery.isError}>
              <Save className="w-4 h-4 mr-2" />
              {savingEcpay ? "儲存中..." : "儲存綠界設定"}
            </Button>
            {unknown ? <Button type="button" variant="outline" onClick={() => void checkSaved()} disabled={settingsQuery.isFetching}>核對已儲存設定</Button> : null}
          </AdminActionBar>
        </div>

</>) },
          { id: "newebpay", label: "藍新設定", content: (<>        {/* ─── 藍新 NewebPay 設定 ─── */}
        <div className="space-y-4">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold flex min-w-0 flex-wrap items-center gap-2">
                <Zap className="w-5 h-5 text-blue-600" /><UiText id="copy.59b390149d6fd4e236ae" fallback={"藍新金流 NewebPay 設定"} /></h2>
              <p className="text-sm text-muted-foreground mt-0.5"><UiText id="copy.b4d5bf6b7b840099ac5f" fallback={"設定藍新金流商店代號與金鑰"} /></p>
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
                <p className="font-semibold text-amber-800 dark:text-amber-400"><UiText id="copy.0f3980b5a3d457698ae0" fallback={"目前為正式環境—真實金流已啟用"} /></p>
                <p className="text-amber-700 dark:text-amber-500 mt-1"><UiText id="copy.d5f9b2b206ab4f570040" fallback={"正式環境的付款會真實扣款。請確認所有金鑰均為正式帳號資料。"} /></p>
              </div>
            </div>
          )}

<AdminRuleHelp title="正式環境設定步驟">          <Card className="border-blue-200 dark:border-blue-800">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Info className="w-4 h-4 text-blue-600" /> 正式環境設定步驟
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
                <li>登入藍新金流 <a href="https://www.newebpay.com" target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">newebpay.com</a> 後台</li>
                <li><UiText id="copy.2eb0d4ab031fe7740841" fallback={"從「商店管理 → 商店資料」取得 "} /><strong>商店代號（MerchantID）</strong></li>
                <li><UiText id="copy.fff512fe6b0b9c79c097" fallback={"從「商店管理 → 商店資料 → API 串接金鑰」取得 "} /><strong>HashKey</strong> 與 <strong>HashIV</strong></li>
                <li><UiText id="copy.b0c4a5b5c5531d365441" fallback={"填入下方表單，並切換環境模式為「正式環境」"} /></li>
                <li><UiText id="copy.a567dae2fc6d6039a238" fallback={"確認後端 NotifyURL 已設定為："} /><code className="bg-muted px-1 rounded text-xs">/api/newebpay/notify</code></li>
                <li><UiText id="copy.4bd9d42a55a7f042c7f6" fallback={"點擊儲存後，以小額訂單測試跳轉至藍新付款頁面"} /></li>
              </ol>
            </CardContent>
          </Card></AdminRuleHelp>

          <Card>
            <CardContent className="pt-6 space-y-4">
              {NEWEBPAY_KEYS.map(({ key, label, placeholder }) => (
                <div key={key} className="space-y-1.5">
                  <Label>{label}</Label>
                  {key === "newebpay_mode" ? (
                    <div className="flex items-center gap-3">
                      <Select disabled={savingEcpay || savingNewebpay || !!unknown} value={newebpaySettings[key] === "production" ? "production" : "test"} onValueChange={value => { setNewebpayDirty(true); setNewebpaySettings(prev => ({ ...prev, [key]: value })); }}>
                        <SelectTrigger aria-label="藍新環境模式" className="h-auto min-h-11 min-w-0 w-full whitespace-normal [&_[data-slot=select-value]]:whitespace-normal [&_[data-slot=select-value]]:break-words"><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="test">測試環境</SelectItem><SelectItem value="production">正式環境（實際扣款）</SelectItem></SelectContent>
                      </Select>
                    </div>
                  ) : (
                    <Input disabled={savingEcpay || savingNewebpay || !!unknown}
                      type={key.includes("hash") ? "password" : "text"}
                      placeholder={placeholder}
                      value={newebpaySettings[key] || ""}
                      onChange={(e) => { setNewebpayDirty(true); setNewebpaySettings(prev => ({ ...prev, [key]: e.target.value })); }}
                    />
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          <AdminActionBar status={notice || (ecpayDirty || newebpayDirty ? "尚有未儲存設定" : "本次僅儲存選中的金流商店設定")}>
            <Button onClick={handleSaveNewebpay} disabled={savingEcpay || savingNewebpay || !!unknown || settingsQuery.isLoading || settingsQuery.isError}>
              <Save className="w-4 h-4 mr-2" />
              {savingNewebpay ? "儲存中..." : "儲存藍新設定"}
            </Button>
            {unknown ? <Button type="button" variant="outline" onClick={() => void checkSaved()} disabled={settingsQuery.isFetching}>核對已儲存設定</Button> : null}
          </AdminActionBar>
        </div>
</>) },
        ]} />
      </div>
    </AdminDashboardLayout>
  );
}
