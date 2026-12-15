import { formatMoney } from "@/lib/money";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Settings, Loader2, Save, Building2, Warehouse, Landmark, Megaphone, ShoppingBag, Info, Shield, Wallet, CreditCard, Mail, FileText, Plus, Trash2, GripVertical, Cloud, MessageSquare, Eye, EyeOff, CheckCircle2, XCircle, Zap, ToggleLeft, ToggleRight, TestTube, ShieldCheck, AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ImageUpload } from "@/components/ImageUpload";
import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { announcementPlainText, normalizeHomeAnnouncement, parseAnnouncementDocument, validateHomeAnnouncementSetting, type HomeAnnouncementSetting, type AnnouncementBlock, type AnnouncementRun } from "@shared/homeAnnouncement";
import { useWHSession, useWHRead } from "@/lib/v402WH/useWHRead";
import { createWHAnnouncementSaveController } from "@/lib/v402WH/announcementSave";
import { HomeAnnouncementContent } from "@/components/HomeAnnouncement";
import { LogisticsTutorialEditor } from "@/components/admin/LogisticsTutorialEditor";
import { buildAdminMemberSettings, readAdminMemberSettings } from "@shared/adminReferralSettings";
import { starBossFeatureLabel } from "@/lib/starBossPresentation";
import { agentMasterEntryPatch, DEFAULT_NEW_CLIENT_FEATURES, NEW_CLIENT_FEATURES, readNewClientFeatures } from "@shared/newClientFeatures";
import { readAdminStarBossFeatureConfig, withoutNewClientFeatureEntries } from '@shared/adminStarBossFeatures';
import { createAdminStarBossFeatureSaveController } from '@/lib/adminStarBossFeatureSave';
import { useAuth } from '@/_core/hooks/useAuth';
import { ADMIN_SETTINGS_TABS, useAdminContentTab } from '@/lib/adminContentNavigation';
import { AdminCoinRankingPanel } from '@/components/admin/AdminCoinRankingPanel';
import { createContentSettingSaveController } from '@/lib/contentSettingSave';
import { LINE_NOTIFICATION_EVENT_LABELS } from '@shared/lineNotificationEvents';
import { AdminContentWorkIndex } from '@/components/admin/AdminContentWorkIndex';

export default function AdminSettings() {
  const scope = useWHSession();
  return <AdminDashboardLayout><AdminSettingsContent key={`${scope.accountId}:${scope.epoch}`} /></AdminDashboardLayout>;
}

// ─── Setting Section Component ───
function SettingField({ label, description, children }: { label: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm font-medium">{label}</Label>
      {description && <p className="text-xs text-muted-foreground">{description}</p>}
      {children}
    </div>
  );
}

function AdminSettingsContent() {
  const [activeTab, setActiveTab] = useAdminContentTab(ADMIN_SETTINGS_TABS, "company");
  const utils = trpc.useUtils();
  const { data: allSettings, isLoading, isError: settingsError, isFetching: settingsFetching, refetch: refetchSettings } = trpc.admin.settings.list.useQuery({});
  const { user, loading: authLoading, error: authError } = useAuth();
  const featureScope = useWHSession();
  const featureAdmin = !authLoading && !authError && user?.role === 'admin' && user.id === featureScope.accountId;
  const featureRead = useWHRead('admin.settings.starBossFeatures', () => utils.client.admin.settings.starBossFeatures.query(), featureAdmin);
  const featureSaveController = useMemo(() => createAdminStarBossFeatureSaveController(), [featureScope.epoch, user?.role]);
  const featureWriteLock = useMemo(() => ({ current: false }), [featureScope.epoch, user?.role]);
  const [masterAction, setMasterAction] = useState<boolean | null>(null);
  const [, redrawFeatures] = useState(0);
  useEffect(() => () => featureSaveController.invalidate(), [featureSaveController]);

  const upsertMutation = trpc.admin.settings.upsert.useMutation({
    retry: false,
    onSuccess: () => { toast.success("設定已儲存"); utils.admin.settings.list.invalidate(); utils.public.clientFeatures.invalidate(); utils.public.setting.invalidate({ key: "feature_config" }); },
    onError: (e: any) => toast.error(e.message),
    onSettled: () => { featureWriteLock.current = false; redrawFeatures(n => n + 1); },
  });

  // ─── State for each settings group ───
  const [siteUrl, setSiteUrl] = useState("");
  const [companyInfo, setCompanyInfo] = useState({
    companyName: "跑得快國際貸易",
    companyPhone: "",
    companyEmail: "",
    companyAddress: "",
    lineOfficialUrl: "",
    facebookUrl: "",
    instagramUrl: "",
  });

  const [warehouseInfo, setWarehouseInfo] = useState({
    recipient: "小跑豬+[您的姓名]",
    phone: "13652554906",
    zip: "523920",
    address: "广东省东莞市虎门镇龙眼工业路28号139鋪",
  });

  const [bankInfo, setBankInfo] = useState({
    bankName: "",
    branch: "",
    account: "",
    holder: "",
    swiftCode: "",
  });

  const contentReady = !authLoading && !authError && !!user && user.id === featureScope.accountId
    && !isLoading && !settingsError && !settingsFetching && Array.isArray(allSettings);
  const bankSave = useMemo(() => createContentSettingSaveController(), [featureScope.epoch]);
  const [, redrawBank] = useState(0);
  const [bankMessage, setBankMessage] = useState("");
  useEffect(() => () => bankSave.invalidate(), [bankSave]);
  const saveBank = async () => {
    if (!contentReady || upsertMutation.isPending || featureWriteLock.current) return;
    if (![bankInfo.bankName, bankInfo.account, bankInfo.holder].every(value => typeof value === 'string' && value.trim())) { setBankMessage('請填寫銀行名稱、帳號與戶名。'); return; }
    const pending = bankSave.save(contentReady, { bank_info: bankInfo }, (key, value) => utils.client.admin.settings.upsert.mutate({ key, value, category: 'payment' }));
    redrawBank(n => n + 1);
    const result = await pending;
    if (!bankSave.isCurrent() || result === 'ignored') return;
    setBankMessage(result === 'saved' ? '銀行帳戶已儲存。' : '尚未確認保存結果，請核對目前銀行帳戶，勿重送。');
    redrawBank(n => n + 1);
    if (result === 'saved') void utils.admin.settings.list.invalidate();
  };
  const confirmBank = async () => {
    const ok = await bankSave.confirm(async key => (await utils.client.admin.settings.get.query({ key }))?.value);
    if (!bankSave.isCurrent()) return;
    setBankMessage(ok ? '已核對目前銀行帳戶與原送出內容相同。' : '目前銀行帳戶尚未確認，請聯繫管理員核對；不得重送。'); redrawBank(n => n + 1);
  };

  const [announcement, setAnnouncement] = useState<HomeAnnouncementSetting>(emptyAnnouncementEditor());
  const announcementScope = useWHSession();
  const announcementController = useMemo(() => createWHAnnouncementSaveController(), [announcementScope.epoch]);
  const [announcementMessage, setAnnouncementMessage] = useState("");
  const [checkedAnnouncement, setCheckedAnnouncement] = useState<ReturnType<typeof normalizeHomeAnnouncement>>(null);
  const [, redrawAnnouncement] = useState(0);
  useEffect(() => { setAnnouncementMessage(""); setCheckedAnnouncement(null); return () => announcementController.invalidate(); }, [announcementController]);
  const saveAnnouncement = async () => {
    if (!contentReady || !announcementController.isCurrent()) return;
    const promise = announcementController.save(announcement, value => utils.client.admin.settings.upsert.mutate({ key: "announcement", value, category: "display" }));
    redrawAnnouncement(n => n + 1);
    const result = await promise;
    if (result === "ignored") return;
    setAnnouncementMessage(result === "saved" ? "公告已保存。" : result === "invalid" ? "公告內容或日期無效，請核對後再試。" : "尚未確認公告保存結果，請先讀取目前公告核對，勿重複送出。");
    redrawAnnouncement(n => n + 1);
  };
  const confirmAnnouncement = async () => {
    const ok = await announcementController.confirm(async () => { const stored = await utils.client.admin.settings.get.query({ key: "announcement" }); if (announcementController.isCurrent()) setCheckedAnnouncement(normalizeHomeAnnouncement(stored?.value)); });
    if (ok) { setAnnouncementMessage("已取得目前公告，可保留草稿核對後再明確保存；不代表先前操作已確認成功。"); redrawAnnouncement(n => n + 1); }
  };

  const [procurementConfig, setProcurementConfig] = useState({
    exchangeRate: 4.65,
    serviceFeeRate: 0.05,
    minServiceFee: 500,
  });

  const [featureConfig, setFeatureConfig] = useState({
    ...DEFAULT_NEW_CLIENT_FEATURES,
    walletEnabled: false,
    onlinePaymentsEnabled: false,
    ecpayEnabled: false,
    ecpayFeeRate: 0.03,
    newebpayEnabled: false,
    newebpayFeeRate: 0.02,
    sinopacEnabled: false,
    sinopacFeeRate: 0.02,
    transferEnabled: true,
    furnitureEnabled: true,
    communityEnabled: true,
  });

  const loadedMemberSettings = useMemo(() => readAdminMemberSettings(allSettings?.find(s => s.key === "member_config")?.value), [allSettings]);
  const [memberConfig, setMemberConfig] = useState(() => readAdminMemberSettings(undefined).draft);
  const [hydratedMemberSettings, setHydratedMemberSettings] = useState<typeof allSettings>(undefined);
  const memberSettingsReady = !isLoading && !settingsError && !settingsFetching
    && !!loadedMemberSettings.stored && hydratedMemberSettings === allSettings;
  useEffect(() => {
    setMemberConfig(loadedMemberSettings.draft);
    setHydratedMemberSettings(allSettings);
  }, [allSettings, loadedMemberSettings]);
  const saveMemberSettings = () => {
    if (!memberSettingsReady || upsertMutation.isPending || featureWriteLock.current || featureSaveController.state !== 'idle') {
      toast.error("尚未確認目前會員設定，請重新讀取後再儲存。");
      return;
    }
    try {
      const value = buildAdminMemberSettings(loadedMemberSettings.stored, memberConfig);
      featureWriteLock.current = true;
      upsertMutation.mutate({ key: "member_config", value, category: "member" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "會員設定無效，請核對。");
    }
  };

  const [hydratedFeatureSettings, setHydratedFeatureSettings] = useState<Record<string, unknown> | undefined>(undefined);
  const [validFeatureSettings, setValidFeatureSettings] = useState(false);
  const featureSettingsReady = featureAdmin && featureRead.isCurrent() && featureRead.hasConfirmedData
    && !featureRead.pending && !featureRead.failureKind && !isLoading && !settingsError && !settingsFetching
    && validFeatureSettings && hydratedFeatureSettings === featureRead.value;
  const featureBusy = upsertMutation.isPending || featureWriteLock.current || featureSaveController.state !== 'idle';
  useEffect(() => {
    setValidFeatureSettings(false); setMasterAction(null);
    try {
      const stored = readAdminStarBossFeatureConfig(featureRead.value);
      setFeatureConfig({ ...DEFAULT_NEW_CLIENT_FEATURES, walletEnabled: false, onlinePaymentsEnabled: false, ecpayEnabled: false, ecpayFeeRate: 0.03, newebpayEnabled: false, newebpayFeeRate: 0.02, sinopacEnabled: false, sinopacFeeRate: 0.02, transferEnabled: true, furnitureEnabled: true, communityEnabled: true, ...stored, ...readNewClientFeatures(stored) });
      setValidFeatureSettings(true);
    } catch { /* Never enable from missing, invalid or previous-scope data. */ }
    setHydratedFeatureSettings(featureRead.value);
  }, [featureRead.value, featureScope.epoch, user?.role]);
  const reloadFeatureSettings = async () => {
    if (!featureAdmin || featureWriteLock.current || upsertMutation.isPending || featureSaveController.state === 'saving') return;
    const ok = await featureSaveController.confirm(async () => {
      const value = await featureRead.reload();
      if (!value) throw Error('目前設定未確認');
      return value;
    });
    if (!featureSaveController.isCurrent()) return;
    if (!ok) toast.error('目前功能設定未確認，不能重送。');
    redrawFeatures(n => n + 1);
  };
  const saveNewFeatureSettings = async () => {
    if (!featureSettingsReady || featureBusy || !featureAdmin) return;
    featureWriteLock.current = true;
    const pending = featureSaveController.save(featureSettingsReady, featureRead.value, featureConfig, masterAction,
      input => utils.client.admin.settings.saveStarBossFeatures.mutate(input));
    redrawFeatures(n => n + 1);
    const result = await pending;
    featureWriteLock.current = false;
    if (!featureSaveController.isCurrent()) return;
    redrawFeatures(n => n + 1);
    if (result === 'saved') {
      setMasterAction(null); toast.success('新功能開關已儲存');
      void utils.admin.settings.list.invalidate(); void utils.public.clientFeatures.invalidate(); void utils.public.setting.invalidate({ key: 'feature_config' });
      void featureRead.reload();
    } else if (result === 'unknown') toast.error('尚未確認保存結果，請重新讀取目前設定核對，勿重送。');
    else if (result === 'invalid') toast.error('目前主開關或操作無效，請重新讀取後明確切換。');
  };

  // ─── Load settings from DB ───
  useEffect(() => {
    if (!allSettings) return;
    const settingsMap: Record<string, any> = {};
    (allSettings).forEach((s: any) => { settingsMap[s.key] = s.value; });

    if (settingsMap.site_url) {
      setSiteUrl(typeof settingsMap.site_url === "string" ? settingsMap.site_url : String(settingsMap.site_url));
    }
    if (settingsMap.company_info) {
      try { setCompanyInfo(prev => ({ ...prev, ...(typeof settingsMap.company_info === "string" ? JSON.parse(settingsMap.company_info) : settingsMap.company_info) })); } catch {}
    }
    if (settingsMap.warehouse_info) {
      try { setWarehouseInfo(typeof settingsMap.warehouse_info === "string" ? JSON.parse(settingsMap.warehouse_info) : settingsMap.warehouse_info); } catch {}
    }
    if (settingsMap.bank_info) {
      try { setBankInfo(typeof settingsMap.bank_info === "string" ? JSON.parse(settingsMap.bank_info) : settingsMap.bank_info); } catch {}
    }
    if (settingsMap.announcement) {
      try {
        const raw = typeof settingsMap.announcement === "string" ? JSON.parse(settingsMap.announcement) : settingsMap.announcement;
        setAnnouncement(toAnnouncementEditor(raw));
      } catch {}
    }
    if (settingsMap.furniture_config) {
      try { setProcurementConfig(typeof settingsMap.furniture_config === "string" ? JSON.parse(settingsMap.furniture_config) : settingsMap.furniture_config); } catch {}
    }
  }, [allSettings]);

  const saveSection = (key: string, value: any, category: string) => {
    if (featureWriteLock.current || featureSaveController.state !== 'idle' || upsertMutation.isPending) return;
    if (key === "feature_config" && !featureSettingsReady) {
      toast.error("尚未確認目前功能設定，請重新讀取後再儲存。"); return;
    }
    // Legacy financial/provider UI remains compatible; it cannot save master/points incidentally.
    featureWriteLock.current = true;
    upsertMutation.mutate({ key, value: key === 'feature_config' ? withoutNewClientFeatureEntries(value) : value, category });
  };

  if (isLoading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Settings className="h-6 w-6 text-primary" /> 系統設定
        </h1>
        <p className="text-muted-foreground text-sm mt-1">管理系統各項配置參數，所有設定修改後即時生效</p>
      </div>

      <AdminContentWorkIndex role={featureAdmin ? user?.role : undefined} />
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid grid-cols-4 lg:grid-cols-8 h-auto">
          <TabsTrigger value="company" className="text-xs gap-1"><Building2 className="h-3.5 w-3.5" />公司資訊</TabsTrigger>
          <TabsTrigger value="warehouse" className="text-xs gap-1"><Warehouse className="h-3.5 w-3.5" />倉庫設定</TabsTrigger>
          <TabsTrigger value="bank" className="text-xs gap-1"><Landmark className="h-3.5 w-3.5" />銀行帳戶</TabsTrigger>
          <TabsTrigger value="announcement" className="text-xs gap-1"><Megaphone className="h-3.5 w-3.5" />公告管理</TabsTrigger>
          <TabsTrigger value="logistics_tutorial" className="text-xs gap-1"><FileText className="h-3.5 w-3.5" />物流教學</TabsTrigger>
          <TabsTrigger value="procurement" className="text-xs gap-1"><ShoppingBag className="h-3.5 w-3.5" />傢俱代購</TabsTrigger>
          <TabsTrigger value="member" className="text-xs gap-1"><Shield className="h-3.5 w-3.5" />會員設定</TabsTrigger>
          <TabsTrigger value="features" className="text-xs gap-1"><CreditCard className="h-3.5 w-3.5" />功能設定</TabsTrigger>
          <TabsTrigger value="smtp" className="text-xs gap-1"><Mail className="h-3.5 w-3.5" />Email 設定</TabsTrigger>
          <TabsTrigger value="disclaimer" className="text-xs gap-1"><FileText className="h-3.5 w-3.5" />免責聲明</TabsTrigger>
          <TabsTrigger value="wallet_disclaimer" className="text-xs gap-1"><Wallet className="h-3.5 w-3.5" />儲值聲明</TabsTrigger>
          <TabsTrigger value="fee_reasons" className="text-xs gap-1"><Settings className="h-3.5 w-3.5" />費用調整原因</TabsTrigger>
          <TabsTrigger value="cloudinary" className="text-xs gap-1"><Cloud className="h-3.5 w-3.5" />Cloudinary</TabsTrigger>
          <TabsTrigger value="ranking" className="text-xs gap-1"><ShieldCheck className="h-3.5 w-3.5" />榜單核對</TabsTrigger>
          <TabsTrigger value="push_templates" className="text-xs gap-1"><MessageSquare className="h-3.5 w-3.5" />LINE 推播模板</TabsTrigger>
          <TabsTrigger value="payment_api" className="text-xs gap-1"><Zap className="h-3.5 w-3.5" />金流 API 設定</TabsTrigger>
        </TabsList>

        {/* ─── 公司資訊 ─── */}
        <TabsContent value="company">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">公司基本資訊</CardTitle>
              <CardDescription>設定公司名稱、聯絡方式和社群連結，這些資訊會顯示在網站各處</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SettingField label="公司名稱" description="顯示在網站標題和發票上">
                  <Input value={companyInfo.companyName} onChange={(e) => setCompanyInfo(v => ({ ...v, companyName: e.target.value }))} />
                </SettingField>
                <SettingField label="聯絡電話" description="客服電話號碼">
                  <Input value={companyInfo.companyPhone} onChange={(e) => setCompanyInfo(v => ({ ...v, companyPhone: e.target.value }))} placeholder="02-1234-5678" />
                </SettingField>
                <SettingField label="聯絡信箱" description="客服 Email 信箱">
                  <Input value={companyInfo.companyEmail} onChange={(e) => setCompanyInfo(v => ({ ...v, companyEmail: e.target.value }))} placeholder="service@piggy.com" />
                </SettingField>
                <SettingField label="公司地址" description="台灣辦公室地址">
                  <Input value={companyInfo.companyAddress} onChange={(e) => setCompanyInfo(v => ({ ...v, companyAddress: e.target.value }))} placeholder="台北市..." />
                </SettingField>
              </div>
              <div className="border-t pt-4">
                <p className="text-sm font-medium mb-3">社群連結</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <SettingField label="LINE 官方帳號" description="LINE@ 連結">
                    <Input value={companyInfo.lineOfficialUrl} onChange={(e) => setCompanyInfo(v => ({ ...v, lineOfficialUrl: e.target.value }))} placeholder="https://line.me/R/ti/p/..." />
                  </SettingField>
                  <SettingField label="Facebook 粉絲頁" description="FB 專頁網址">
                    <Input value={companyInfo.facebookUrl} onChange={(e) => setCompanyInfo(v => ({ ...v, facebookUrl: e.target.value }))} placeholder="https://facebook.com/..." />
                  </SettingField>
                  <SettingField label="Instagram" description="IG 帳號網址">
                    <Input value={companyInfo.instagramUrl} onChange={(e) => setCompanyInfo(v => ({ ...v, instagramUrl: e.target.value }))} placeholder="https://instagram.com/..." />
                  </SettingField>
                </div>
              </div>
              <div className="border-t pt-4">
                <p className="text-sm font-medium mb-1">網站 URL 設定</p>
                <p className="text-xs text-muted-foreground mb-3">LINE 推播「查看詳情」連結的基底網址，請填入您的正式網域（例如 https://run-piggy.com）</p>
                <div className="flex gap-2 items-center">
                  <Input
                    value={siteUrl}
                    onChange={(e) => setSiteUrl(e.target.value)}
                    placeholder="https://run-piggy.com"
                    className="font-mono text-sm"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => { if (featureWriteLock.current || featureSaveController.state !== 'idle' || upsertMutation.isPending) return; featureWriteLock.current = true; upsertMutation.mutate({ key: "site_url", value: siteUrl.trim().replace(/\/$/, ""), category: "system", group: "網站設定", type: "string", description: "LINE 推播連結的基底網址" }); }}
                    disabled={upsertMutation.isPending || featureWriteLock.current || featureSaveController.state !== 'idle'}
                  >
                    {upsertMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              </div>
              <div className="flex justify-end">
                <Button onClick={() => saveSection("company_info", companyInfo, "company")} disabled={upsertMutation.isPending} className="gap-2">
                  {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存公司資訊
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ─── 倉庫設定 ─── */}
        <TabsContent value="warehouse">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">大陸倉庫資訊</CardTitle>
              <CardDescription>會員寄送包裹的收件地址，顯示在首頁和會員面板中</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SettingField label="收件人" description="倉庫收件人名稱格式">
                  <Input value={warehouseInfo.recipient} onChange={(e) => setWarehouseInfo(v => ({ ...v, recipient: e.target.value }))} />
                </SettingField>
                <SettingField label="聯絡電話" description="倉庫聯絡電話">
                  <Input value={warehouseInfo.phone} onChange={(e) => setWarehouseInfo(v => ({ ...v, phone: e.target.value }))} />
                </SettingField>
                <SettingField label="郵遞區號" description="倉庫所在地郵遞區號">
                  <Input value={warehouseInfo.zip} onChange={(e) => setWarehouseInfo(v => ({ ...v, zip: e.target.value }))} />
                </SettingField>
                <SettingField label="詳細地址" description="倉庫完整地址">
                  <Input value={warehouseInfo.address} onChange={(e) => setWarehouseInfo(v => ({ ...v, address: e.target.value }))} />
                </SettingField>
              </div>
              <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 text-amber-700 text-sm">
                <Info className="h-4 w-4 shrink-0 mt-0.5" />
                <p>修改倉庫地址後，首頁和會員面板中的倉庫資訊會即時更新。請確保地址正確，以免會員寄錯地址。</p>
              </div>
              <div className="flex justify-end">
                <Button onClick={() => saveSection("warehouse_info", warehouseInfo, "warehouse")} disabled={upsertMutation.isPending} className="gap-2">
                  {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存倉庫設定
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ─── 銀行帳戶 ─── */}
        <TabsContent value="bank">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">收款銀行帳戶</CardTitle>
              <CardDescription>會員使用銀行轉帳付款時顯示的收款帳戶資訊</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SettingField label="銀行名稱" description="銀行全名（含代碼）">
                  <Input value={bankInfo.bankName} onChange={(e) => setBankInfo(v => ({ ...v, bankName: e.target.value }))} placeholder="第一銀行 (007)" />
                </SettingField>
                <SettingField label="分行名稱" description="開戶分行">
                  <Input value={bankInfo.branch} onChange={(e) => setBankInfo(v => ({ ...v, branch: e.target.value }))} placeholder="台南分行" />
                </SettingField>
                <SettingField label="帳號" description="銀行帳號">
                  <Input value={bankInfo.account} onChange={(e) => setBankInfo(v => ({ ...v, account: e.target.value }))} placeholder="60110066477" />
                </SettingField>
                <SettingField label="戶名" description="帳戶持有人名稱">
                  <Input value={bankInfo.holder} onChange={(e) => setBankInfo(v => ({ ...v, holder: e.target.value }))} placeholder="跑得快國際貿易" />
                </SettingField>
                <SettingField label="SWIFT Code" description="國際轉帳用（選填）">
                  <Input value={bankInfo.swiftCode} onChange={(e) => setBankInfo(v => ({ ...v, swiftCode: e.target.value }))} placeholder="FCBKTWTP" />
                </SettingField>
              </div>
              <div className="flex justify-end">
                <Button onClick={() => void saveBank()} disabled={!contentReady || bankSave.state !== "idle" || upsertMutation.isPending} className="gap-2">
                  {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存銀行帳戶
                </Button>
                {bankSave.state === "unknown" && <Button variant="outline" onClick={() => void confirmBank()}>核對目前銀行帳戶</Button>}
                <p role="status">{bankMessage}</p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ─── 公告管理 ─── */}
        <TabsContent value="announcement">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">首頁公告</CardTitle>
              <CardDescription>在首頁頂部顯示重要公告訊息，適合通知運費調整、休假公告等</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <Switch checked={announcement.enabled} onCheckedChange={(v) => setAnnouncement(a => ({ ...a, enabled: v }))} />
                <Label>{announcement.enabled ? "公告已啟用" : "公告已停用"}</Label>
              </div>
              <AnnouncementEditor value={announcement} onChange={setAnnouncement} />
              <p role="status" aria-live="polite">{announcementMessage}</p>
              {checkedAnnouncement && <aside aria-label="目前公告核對預覽" className="rounded-xl border p-3"><h3>目前已讀取公告（草稿保留在上方）</h3><HomeAnnouncementContent announcement={checkedAnnouncement} /></aside>}
              {announcementController.state === "unknown" && <Button variant="outline" onClick={() => void confirmAnnouncement()}>核對目前公告</Button>}
              <div className="flex justify-end">
                <Button onClick={() => void saveAnnouncement()} disabled={!contentReady || announcementController.state !== "idle"} className="gap-2">
                  {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存公告設定
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ranking"><AdminCoinRankingPanel /></TabsContent>

        <TabsContent value="logistics_tutorial"><Card><CardContent className="pt-6"><LogisticsTutorialEditor /></CardContent></Card></TabsContent>

        {/* ─── 傢俱代購設定 ─── */}
        <TabsContent value="procurement">
          <div className="space-y-4">
          {/* 傢俱代購功能開關 */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2"><ShoppingBag className="h-5 w-5 text-amber-600" />傢俱代購功能開關</CardTitle>
              <CardDescription>控制傢俱代購相關功能的顯示與隱藏，關閉後客戶端和公開頁面將完全隱藏傢俱代採入口</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/30">
                <div className="space-y-1">
                  <Label className="text-sm font-medium">啟用傢俱代購功能</Label>
                  <p className="text-xs text-muted-foreground">關閉後，公開導航列、客戶端側邊欄和 Dashboard 快捷入口將隱藏「傢俱代採」選項，直接訪問頁面將被重導向</p>
                </div>
                <Switch
                  checked={featureConfig.furnitureEnabled !== false}
                  onCheckedChange={(v) => setFeatureConfig(c => ({ ...c, furnitureEnabled: v }))}
                />
              </div>
              {featureConfig.furnitureEnabled === false && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 text-amber-700 text-sm">
                  <Info className="h-4 w-4 shrink-0 mt-0.5" />
                  <p>傢俱代購功能已關閉。公開導航列、客戶端側邊欄和 Dashboard 快捷入口將不顯示傢俱代採選項。管理端傢俱訂單管理仍可正常使用。</p>
                </div>
              )}
              <div className="flex justify-end">
                <Button onClick={() => saveSection("feature_config", featureConfig, "features")} disabled={upsertMutation.isPending} className="gap-2">
                  {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存傢俱代購開關
                </Button>
              </div>
            </CardContent>
          </Card>
          {/* 傢俱代購參數設定 */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">傢俱代購參數</CardTitle>
              <CardDescription>設定傢俱代購服務的匯率、服務費率等計算參數</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <SettingField label="人民幣匯率 (RMB → TWD)" description="用於將人民幣商品價格換算為台幣">
                  <Input type="number" step="0.01" value={procurementConfig.exchangeRate} onChange={(e) => setProcurementConfig(v => ({ ...v, exchangeRate: Number(e.target.value) }))} />
                </SettingField>
                <SettingField label="代購服務費率" description={`目前為 ${(procurementConfig.serviceFeeRate * 100).toFixed(0)}%，即商品總價的 ${(procurementConfig.serviceFeeRate * 100).toFixed(0)}%`}>
                  <Input type="number" step="0.01" value={procurementConfig.serviceFeeRate} onChange={(e) => setProcurementConfig(v => ({ ...v, serviceFeeRate: Number(e.target.value) }))} />
                </SettingField>
                <SettingField label="最低服務費 (TWD)" description="代購服務費不低於此金額">
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">NT$</span>
                    <Input type="number" value={procurementConfig.minServiceFee} onChange={(e) => setProcurementConfig(v => ({ ...v, minServiceFee: Number(e.target.value) }))} className="pl-10" />
                  </div>
                </SettingField>
              </div>
              <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50 text-blue-700 text-sm">
                <Info className="h-4 w-4 shrink-0 mt-0.5" />
                <p>代購總費用 = 商品價格(RMB) × 匯率 + MAX(商品價格(TWD) × 服務費率, 最低服務費)</p>
              </div>
              <div className="flex justify-end">
                <Button onClick={() => saveSection("furniture_config", procurementConfig, "procurement")} disabled={upsertMutation.isPending} className="gap-2">
                  {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存代購設定
                </Button>
              </div>
            </CardContent>
          </Card>
          </div>
        </TabsContent>

        {/* ─── 功能設定 ─── */}
        <TabsContent value="features">
          <Card className="mb-4 border-amber-200">
            <CardHeader><CardTitle className="text-lg">會員新功能開關</CardTitle><CardDescription>星星老闆預設關閉。獨立前置審核與資料準備完成後，本人管理員明確開啟主開關並儲存，同次開啟原積分使用；子入口仍可單獨限制。</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              {(!featureSettingsReady || featureSaveController.state === 'unknown') && <div role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{featureSaveController.state === 'unknown' ? '尚未確認保存結果，禁止重送；請讀取目前設定核對。' : '目前功能設定待確認，暫時不能修改。'}<Button type="button" variant="outline" size="sm" className="ml-2" disabled={!featureAdmin || featureWriteLock.current || upsertMutation.isPending || featureRead.pending || featureSaveController.state === 'saving'} onClick={() => void reloadFeatureSettings()}>重新讀取</Button></div>}
              {NEW_CLIENT_FEATURES.map(({ key, label }) => <div key={key} className="flex items-center justify-between gap-4 rounded-xl border p-3"><div><Label htmlFor={'feature-' + key}>{key === 'agentSubscriptionEnabled' ? label : starBossFeatureLabel(key, label)}</Label><p className="mt-1 text-xs text-muted-foreground">{key === 'agentSubscriptionEnabled' ? '單一主開關：切換時連動三入口草稿。本人明確由關閉改為開啟並保存時，同次啟用積分；關閉只關主／排行／提現，不關全站積分。禁止新訂閱、新合資格推薦與新回饋／提現，不回溯補發；歷史查詢、原案件人工處理及退款返還保留。' : key.startsWith('agent') ? '主開關開啟時，此子入口才可生效；可單獨關閉限制使用。' : key === 'seaExpressQuoteEnabled' ? '入口位於原集運單詳情' : key === 'transportProtectionServiceEnabled' ? '入口位於建立集運的附加服務' : '會員邀請活動入口'}</p></div><Switch id={'feature-' + key} aria-label={key === 'agentSubscriptionEnabled' ? label : starBossFeatureLabel(key, label)} checked={featureConfig[key] === true} disabled={!featureSettingsReady || featureBusy || (key.startsWith('agent') && key !== 'agentSubscriptionEnabled' && featureConfig.agentSubscriptionEnabled !== true)} onCheckedChange={value => { if (!featureSettingsReady || featureBusy || featureWriteLock.current || typeof value !== 'boolean') return; if (key === 'agentSubscriptionEnabled') setMasterAction(value); setFeatureConfig(previous => ({ ...previous, ...(key === 'agentSubscriptionEnabled' ? agentMasterEntryPatch(value) : { [key]: value }) })); }} /></div>)}
              <p className="text-xs text-muted-foreground">主開關預設關閉、points 未啟用；只有本人管理員明確 false→true 的本次保存會開啟 pointsEnabled。此處不修改金融／schema／business／provider 核准、transferEnabled、錢包或 member_config.enableReferral。原積分開關目前關閉時，續年積分與運費折抵仍不可用；運費另需原轉帳開關及每點 NT$1、20% 上限政策。新推薦回饋比例請至 <a className="underline" href="/admin/agent-rewards">星星老闆回饋管理的直推回饋比例設定（commissionBps）</a> 調整；新政策／觀察期未確認時仍拒絕／等待。</p>
              <p className="text-xs text-muted-foreground">保障草案、版本核准及文件對帳頁僅供管理端核對，不提供會員入口。</p>
              <Button type="button" disabled={!featureSettingsReady || featureBusy} onClick={saveNewFeatureSettings}>儲存新功能開關</Button>
            </CardContent>
          </Card>
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2"><Wallet className="h-5 w-5 text-primary" />錢包功能設定</CardTitle>
                <CardDescription>控制錢包相關功能的顯示與隱藏，關閉後客戶端將看不到錢包、儲值、積分等功能</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/30">
                  <div className="space-y-1">
                    <Label className="text-sm font-medium">啟用錢包功能</Label>
                    <p className="text-xs text-muted-foreground">關閉後，客戶端側邊欄將隱藏「錢包」選項，集運單付款也不會顯示「錢包扣款」選項</p>
                  </div>
                  <Switch
                    checked={featureConfig.walletEnabled}
                    onCheckedChange={(v) => setFeatureConfig(c => ({ ...c, walletEnabled: v }))}
                  />
                </div>
                {!featureConfig.walletEnabled && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 text-amber-700 text-sm">
                    <Info className="h-4 w-4 shrink-0 mt-0.5" />
                    <p>錢包功能已關閉。客戶端將無法看到錢包餘額、儲值功能和積分資訊。集運單付款將只顯示銀行轉帳和綠界支付選項。</p>
                  </div>
                )}
                <div className="flex justify-end">
                  <Button onClick={() => saveSection("feature_config", featureConfig, "features")} disabled={upsertMutation.isPending} className="gap-2">
                    {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存功能設定
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2"><CreditCard className="h-5 w-5 text-slate-700" />線上付款總開關</CardTitle>
                <CardDescription>信用卡與虛擬帳號必須同時開啟此總開關及各金流開關才會對會員顯示；預設關閉，避免未完成服務出現在網站、iOS 或 Android。</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/30">
                  <div className="space-y-1">
                    <Label className="text-sm font-medium">啟用線上信用卡與虛擬帳號付款</Label>
                    <p className="text-xs text-muted-foreground">關閉時會員端只保留銀行轉帳；即使舊版 App 或網頁直接呼叫金流 API，伺服器也會拒絕。</p>
                  </div>
                  <Switch
                    checked={featureConfig.onlinePaymentsEnabled === true}
                    onCheckedChange={(v) => setFeatureConfig(c => ({ ...c, onlinePaymentsEnabled: v }))}
                  />
                </div>
                {!featureConfig.onlinePaymentsEnabled && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 text-amber-700 text-sm">
                    <Info className="h-4 w-4 shrink-0 mt-0.5" />
                    <p>線上付款總開關已關閉。會員端不會顯示信用卡、ATM 虛擬帳號或超商代碼付款；既有交易紀錄與管理端對帳不受影響。</p>
                  </div>
                )}
                <div className="flex justify-end">
                  <Button onClick={() => saveSection("feature_config", featureConfig, "features")} disabled={upsertMutation.isPending} className="gap-2">
                    {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存線上付款開關
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2"><MessageSquare className="h-5 w-5 text-violet-600" />筆記與社群功能開關</CardTitle>
                <CardDescription>控制會員端的我的筆記與社群入口。關閉後，網站、iOS 與 Android 會員端都會隱藏入口並由伺服器拒絕讀寫。</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/30">
                  <div className="space-y-1">
                    <Label className="text-sm font-medium">啟用筆記與社群</Label>
                    <p className="text-xs text-muted-foreground">關閉後會員不能瀏覽、發布、留言、按讚或操作社群內容；管理端仍可維護既有內容與內容安全。</p>
                  </div>
                  <Switch
                    checked={featureConfig.communityEnabled !== false}
                    onCheckedChange={(v) => setFeatureConfig(c => ({ ...c, communityEnabled: v }))}
                  />
                </div>
                {featureConfig.communityEnabled === false && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-violet-50 text-violet-700 text-sm">
                    <Info className="h-4 w-4 shrink-0 mt-0.5" />
                    <p>筆記與社群已關閉。會員端入口、直接頁面與 API 皆會停止使用；管理端內容審核不受影響。</p>
                  </div>
                )}
                <div className="flex justify-end">
                  <Button onClick={() => saveSection("feature_config", featureConfig, "features")} disabled={upsertMutation.isPending} className="gap-2">
                    {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存社群開關設定
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2"><CreditCard className="h-5 w-5 text-green-600" />綠界支付功能開關</CardTitle>
                <CardDescription>一鍵開啟或關閉所有綠界相關功能，包含信用卡、ATM、超商付款選項及金流設定頁面</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/30">
                  <div className="space-y-1">
                    <Label className="text-sm font-medium">啟用綠界支付</Label>
                    <p className="text-xs text-muted-foreground">關閉後，客戶端集運單和錢包儲值頁面將隱藏所有綠界付款選項，管理端側欄也將隱藏「金流設定」項目</p>
                  </div>
                  <Switch
                    checked={featureConfig.ecpayEnabled !== false}
                    onCheckedChange={(v) => setFeatureConfig(c => ({ ...c, ecpayEnabled: v }))}
                  />
                </div>
                {featureConfig.ecpayEnabled === false && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 text-red-700 text-sm">
                    <Info className="h-4 w-4 shrink-0 mt-0.5" />
                    <p>綠界支付已關閉。客戶端集運單和錢包儲值頁面將不顯示綠界付款選項，管理端側欄也將隱藏「金流設定」項目。即使客戶端嘗試呼叫綠界 API，後端也會拒絕處理。</p>
                  </div>
                )}
                <div className="flex justify-end">
                  <Button onClick={() => saveSection("feature_config", featureConfig, "features")} disabled={upsertMutation.isPending} className="gap-2">
                    {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存綠界開關設定
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2"><CreditCard className="h-5 w-5 text-green-600" />綠界支付手續費設定</CardTitle>
                <CardDescription>設定使用綠界支付時加收的手續費率，此費率會在付款頁面明確告知客戶</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <SettingField label="綠界支付手續費率" description={`目前設定：${(featureConfig.ecpayFeeRate * 100).toFixed(1)}%（例如 NT$1,000 的訂單，手續費為 NT$${formatMoney((1000 * featureConfig.ecpayFeeRate))}）`}>
                  <div className="flex items-center gap-3 max-w-xs">
                    <Input
                      type="number"
                      step="0.001"
                      min="0"
                      max="0.1"
                      value={featureConfig.ecpayFeeRate}
                      onChange={(e) => setFeatureConfig(v => ({ ...v, ecpayFeeRate: Number(e.target.value) }))}
                    />
                    <span className="text-sm text-muted-foreground whitespace-nowrap">
                      = {(featureConfig.ecpayFeeRate * 100).toFixed(1)}%
                    </span>
                  </div>
                </SettingField>
                <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50 text-blue-700 text-sm">
                  <Info className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium mb-1">手續費計算說明</p>
                    <p>手續費 = 原始金額 × 手續費率，四捨五入至整數。例如：NT$1,000 × 3% = NT$30，客戶實際付款 NT$1,030。</p>
                    <p className="mt-1">此費率適用於：集運單綠界支付、錢包儲值綠界支付。</p>
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button onClick={() => saveSection("feature_config", featureConfig, "features")} disabled={upsertMutation.isPending} className="gap-2">
                    {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存手續費設定
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* ─── 藍新金流功能開關 ─── */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2"><Zap className="h-5 w-5 text-blue-600" />藍新金流功能開關</CardTitle>
                <CardDescription>一鍵開啟或關閉藍新金流付款選項，包含信用卡、ATM 轉帳、超商代碼</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/30">
                  <div className="space-y-1">
                    <Label className="text-sm font-medium">啟用藍新金流</Label>
                    <p className="text-xs text-muted-foreground">關閉後，客戶端集運單和錢包儲值頁面將隱藏所有藍新付款選項</p>
                  </div>
                  <Switch
                    checked={featureConfig.newebpayEnabled === true}
                    onCheckedChange={(v) => setFeatureConfig(c => ({ ...c, newebpayEnabled: v }))}
                  />
                </div>
                {!featureConfig.newebpayEnabled && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 text-amber-700 text-sm">
                    <Info className="h-4 w-4 shrink-0 mt-0.5" />
                    <p>藍新金流已關閉。客戶端集運單和錢包儲值頁面將不顯示藍新付款選項。即使客戶端嘗試呼叫藍新 API，後端也會拒絕處理。</p>
                  </div>
                )}
                <div className="flex justify-end">
                  <Button onClick={() => saveSection("feature_config", featureConfig, "features")} disabled={upsertMutation.isPending} className="gap-2">
                    {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存藍新開關設定
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* ─── 藍新手續費設定 ─── */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2"><Zap className="h-5 w-5 text-blue-600" />藍新支付手續費設定</CardTitle>
                <CardDescription>設定使用藍新支付時加收的手續費率，此費率會在付款頁面明確告知客戶</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <SettingField label="藍新支付手續費率" description={`目前設定：${(featureConfig.newebpayFeeRate * 100).toFixed(1)}%（例如 NT$1,000 的訂單，手續費為 NT$${formatMoney((1000 * featureConfig.newebpayFeeRate))}）`}>
                  <div className="flex items-center gap-3 max-w-xs">
                    <Input
                      type="number"
                      step="0.001"
                      min="0"
                      max="0.1"
                      value={featureConfig.newebpayFeeRate}
                      onChange={(e) => setFeatureConfig(v => ({ ...v, newebpayFeeRate: Number(e.target.value) }))}
                    />
                    <span className="text-sm text-muted-foreground whitespace-nowrap">
                      = {(featureConfig.newebpayFeeRate * 100).toFixed(1)}%
                    </span>
                  </div>
                </SettingField>
                <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50 text-blue-700 text-sm">
                  <Info className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium mb-1">手續費計算說明</p>
                    <p>手續費 = 原始金額 × 手續費率，四捨五入至整數。例如：NT$1,000 × 2% = NT$20，客戶實際付款 NT$1,020。</p>
                    <p className="mt-1">此費率適用於：集運單藍新支付、錢包儲值藍新支付。</p>
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button onClick={() => saveSection("feature_config", featureConfig, "features")} disabled={upsertMutation.isPending} className="gap-2">
                    {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存藍新手續費設定
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* ─── 豐收款功能開關 ─── */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2"><CreditCard className="h-5 w-5 text-purple-600" />豐收款功能開關</CardTitle>
                <CardDescription>一鍵開啟或關閉永豐銀行豐收款付款選項，包含信用卡、帳號轉帳</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/30">
                  <div className="space-y-1">
                    <Label className="text-sm font-medium">啟用豐收款</Label>
                    <p className="text-xs text-muted-foreground">關閉後，客戶端集運單和錢包儲值頁面將隱藏所有豐收款付款選項</p>
                  </div>
                  <Switch
                    checked={featureConfig.sinopacEnabled === true}
                    onCheckedChange={(v) => setFeatureConfig(c => ({ ...c, sinopacEnabled: v }))}
                  />
                </div>
                {!featureConfig.sinopacEnabled && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 text-amber-700 text-sm">
                    <Info className="h-4 w-4 shrink-0 mt-0.5" />
                    <p>豐收款已關閉。客戶端集運單和錢包儲值頁面將不顯示豐收款付款選項。即使客戶端嘗試呼叫豐收款 API，後端也會拒絕處理。</p>
                  </div>
                )}
                <div className="flex justify-end">
                  <Button onClick={() => saveSection("feature_config", featureConfig, "features")} disabled={upsertMutation.isPending} className="gap-2">
                    {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存豐收款開關設定
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* ─── 豐收款手續費設定 ─── */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2"><CreditCard className="h-5 w-5 text-purple-600" />豐收款手續費設定</CardTitle>
                <CardDescription>設定使用豐收款時加收的手續費率，此費率會在付款頁面明確告知客戶</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <SettingField label="豐收款手續費率" description={`目前設定：${((featureConfig.sinopacFeeRate ?? 0.02) * 100).toFixed(1)}%（例如 NT$1,000 的訂單，手續費為 NT$${formatMoney((1000 * (featureConfig.sinopacFeeRate ?? 0.02)))}）`}>
                  <div className="flex items-center gap-3 max-w-xs">
                    <Input
                      type="number"
                      step="0.001"
                      min="0"
                      max="0.1"
                      value={featureConfig.sinopacFeeRate ?? 0.02}
                      onChange={(e) => setFeatureConfig(v => ({ ...v, sinopacFeeRate: Number(e.target.value) }))}
                    />
                    <span className="text-sm text-muted-foreground whitespace-nowrap">
                      = {((featureConfig.sinopacFeeRate ?? 0.02) * 100).toFixed(1)}%
                    </span>
                  </div>
                </SettingField>
                <div className="flex items-start gap-2 p-3 rounded-lg bg-purple-50 text-purple-700 text-sm">
                  <Info className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium mb-1">手續費計算說明</p>
                    <p>手續費 = 原始金額 × 手續費率，四捨五入至整數。例如：NT$1,000 × 2% = NT$20，客戶實際付款 NT$1,020。</p>
                    <p className="mt-1">此費率適用於：集運單豐收款支付、錢包儲值豐收款支付。</p>
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button onClick={() => saveSection("feature_config", featureConfig, "features")} disabled={upsertMutation.isPending} className="gap-2">
                    {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存豐收款手續費設定
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* ─── 銀行轉帳開關 ─── */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2"><Landmark className="h-5 w-5 text-amber-600" />銀行轉帳功能開關</CardTitle>
                <CardDescription>控制銀行轉帳付款選項的顯示，關閉後客戶無法選擇手動上傳轉帳憑證</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/30">
                  <div className="space-y-1">
                    <Label className="text-sm font-medium">啟用銀行轉帳</Label>
                    <p className="text-xs text-muted-foreground">關閉後，客戶端集運單和錢包儲值頁面將隱藏銀行轉帳選項</p>
                  </div>
                  <Switch
                    checked={featureConfig.transferEnabled !== false}
                    onCheckedChange={(v) => setFeatureConfig(c => ({ ...c, transferEnabled: v }))}
                  />
                </div>
                {featureConfig.transferEnabled === false && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 text-amber-700 text-sm">
                    <Info className="h-4 w-4 shrink-0 mt-0.5" />
                    <p>銀行轉帳已關閉。客戶端將不顯示銀行轉帳付款選項。</p>
                  </div>
                )}
                <div className="flex justify-end">
                  <Button onClick={() => saveSection("feature_config", featureConfig, "features")} disabled={upsertMutation.isPending} className="gap-2">
                    {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存銀行轉帳開關
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* ─── 會員設定 ─── */}
        <TabsContent value="member">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">會員與推薦設定</CardTitle>
              <CardDescription>設定一般推薦分享、真服務完成回饋平額與個人月總上限；星星老闆回饋比例另由專屬規則管理</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <p role="status" className="text-sm text-muted-foreground">
                {memberSettingsReady ? `已讀取伺服器推薦開關：${loadedMemberSettings.stored?.enableReferral === true ? "開啟" : "關閉"}。下方修改為草稿，儲存後才生效。` : "會員設定尚未載入、讀取失敗或資料無效；無法確認推薦開關，暫停編輯與儲存，不以本地預設值啟用。"}
              </p>
              {!memberSettingsReady && <Button variant="outline" onClick={() => void refetchSettings()} disabled={settingsFetching}>重新讀取會員設定</Button>}
              <fieldset disabled={!memberSettingsReady || upsertMutation.isPending} className="space-y-6">
              <div>
                <p className="text-sm font-medium mb-3">會員編號規則</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <SettingField label="編號前綴" description="會員編號的固定前綴">
                    <Input value={memberConfig.memberNoPrefix} onChange={(e) => setMemberConfig(v => ({ ...v, memberNoPrefix: e.target.value }))} disabled />
                  </SettingField>
                  <SettingField label="起始編號" description="第一位會員的編號數字">
                    <Input type="number" value={memberConfig.memberNoStart} disabled />
                  </SettingField>
                  <SettingField label="預設等級" description="新會員的預設等級">
                    <Input value={memberConfig.defaultLevel} onChange={(e) => setMemberConfig(v => ({ ...v, defaultLevel: e.target.value }))} />
                  </SettingField>
                </div>
              </div>
              <div className="border-t pt-4">
                <div className="flex items-center gap-3 mb-4">
                  <Switch aria-label="啟用一般推薦碼分享與綁定" checked={memberSettingsReady && memberConfig.enableReferral === true} disabled={!memberSettingsReady || upsertMutation.isPending} onCheckedChange={(v) => setMemberConfig(c => ({ ...c, enableReferral: v }))} />
                  <div>
                    <Label className="text-sm font-medium">啟用一般推薦碼分享與綁定</Label>
                    <p className="text-xs text-muted-foreground">member_config.enableReferral 只有布林 true 允許一般分享／綁碼。普通新回饋還須 pointsEnabled、既有金融／schema 核准、新欄位及統一政策起點；正式金融開關仍關閉。關閉不清除原綁定與積分，也不阻擋既受理來源維護；可與星星分享並存。</p>
                  </div>
                </div>
                <p className="text-xs text-amber-700 mb-4">註冊不贈點，不補發歷史。一般會員推薦回饋僅限原綁定時符合資格的新客；可信主運費核款確認後先預留積分，集運服務確認完成後才入帳；任何完成前成功退款（含部分退款）取消該單預留。普通／歷史積分僅折運費，不付年費或提現。原資格合格星星同單優先只走 <a href="/admin/agent-rewards" className="underline">星星老闆直推比例（commissionBps）</a>，即使 B 為 0 也不另送普通平額。</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <SettingField label="推薦者平額積分（歷史欄位）" description="member_config.referrerPoints；舊發點已停用，不參與新星星老闆回饋">
                      <Input type="number" min="0" step="1" value={memberConfig.referrerPoints} onChange={(e) => setMemberConfig(v => ({ ...v, referrerPoints: e.target.value }))} />
                    </SettingField>
                    <SettingField label="被推薦者平額積分（歷史欄位）" description="member_config.refereePoints；舊發點已停用，不承諾新用戶贈點">
                      <Input type="number" min="0" step="1" value={memberConfig.refereePoints} onChange={(e) => setMemberConfig(v => ({ ...v, refereePoints: e.target.value }))} />
                    </SettingField>
                    <SettingField label="普通每筆服務完成積分" description="member_config.pointsPerShipment；核款並真完成才入點，整數平額，0／未設定不發，無 100／50 預設">
                      <Input type="number" min="0" step="1" value={memberConfig.pointsPerShipment} onChange={(e) => setMemberConfig(v => ({ ...v, pointsPerShipment: e.target.value }))} />
                    </SettingField>
                    <SettingField label="普通推薦者個人月總上限" description="maxMonthlyReferralPoints；Asia/Taipei 各新客合計，pending＋credited 占額，expired 釋放；0／缺值不限，正小數 floor0 是零上限">
                      <Input type="number" min="0" step="1" value={memberConfig.maxMonthlyReferralPoints} onChange={(e) => setMemberConfig(v => ({ ...v, maxMonthlyReferralPoints: e.target.value }))} />
                    </SettingField>
                    <SettingField label="集運推薦每月門檻（歷史欄位）" description="member_config.monthlyMaxPoints；舊writer已停止，0／未設定不會啟用發點，不參與新回饋">
                      <Input type="number" min="0" step="1" value={memberConfig.monthlyMaxPoints} onChange={(e) => setMemberConfig(v => ({ ...v, monthlyMaxPoints: e.target.value }))} />
                    </SettingField>
                  </div>
                <p className="text-xs text-muted-foreground mt-3">上述欄位全都保存在 member_config。reward_config 的 points_to_cash_rate、max_redeem_percent 是另一套積分折抵設定，此開關不會啟用、修改它們或現金錢包。兩個每月欄位不會自動同步或遷移；修改的積分欄位只接受非負整數。</p>
              </div>
              </fieldset>
              <div className="flex justify-end">
                <Button onClick={saveMemberSettings} disabled={!memberSettingsReady || upsertMutation.isPending} className="gap-2">
                  {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}儲存會員設定
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ─── SMTP Email 設定 ─── */}
        <TabsContent value="smtp">
          <SmtpSettingsTab />
        </TabsContent>

        {/* ─── 免責聲明編輯 ─── */}
        <TabsContent value="disclaimer">
          <DisclaimerSettingsTab />
        </TabsContent>
        <TabsContent value="wallet_disclaimer">
          <WalletDepositDisclaimerSettingsTab />
        </TabsContent>
        <TabsContent value="fee_reasons">
          <FeeAdjustReasonsTab allSettings={allSettings} saveSection={saveSection} isPending={upsertMutation.isPending} />
        </TabsContent>
        <TabsContent value="cloudinary">
          <CloudinarySettingsTab />
        </TabsContent>
        <TabsContent value="push_templates">
          <PushTemplatesTab />
        </TabsContent>
        <TabsContent value="payment_api">
          <PaymentApiSettingsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ─── SMTP Settings Tab Component ───
function SmtpSettingsTab() {
  const [smtpConfig, setSmtpConfig] = useState({
    host: "",
    port: "587",
    user: "",
    pass: "",
    from: "",
    fromName: "",
    secure: false,
  });
  const [loading, setLoading] = useState(true);

  const [testEmailTo, setTestEmailTo] = useState("");
  const smtpQuery = trpc.admin.settings.get.useQuery({ key: "smtp_config" });
  const testEmailMutation = trpc.admin.settings.testEmail.useMutation({
    onSuccess: () => toast.success("測試信件已發送，請檢查收件匣"),
    onError: (e) => toast.error(e.message),
  });
  const upsertMutation = trpc.admin.settings.upsert.useMutation({
    onSuccess: () => toast.success("SMTP 設定已儲存"),
    onError: (e: any) => toast.error(e.message),
  });

  useEffect(() => {
    if (!smtpQuery.isLoading) {
      if (smtpQuery.data?.value) {
        try {
          const stored = typeof smtpQuery.data.value === "string"
            ? JSON.parse(smtpQuery.data.value)
            : smtpQuery.data.value;
          setSmtpConfig(prev => ({ ...prev, ...stored }));
        } catch {}
      }
      setLoading(false);
    }
  }, [smtpQuery.isLoading, smtpQuery.data?.value]);

  const handleSave = async () => {
    upsertMutation.mutate({
      key: "smtp_config",
      value: smtpConfig,
      category: "email",
      group: "Email 設定",
      type: "json",
      description: "SMTP 郵件伺服器設定",
    });
  };

  if (loading) return (
    <div className="flex items-center justify-center py-12 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin mr-2" /> 載入設定中...
    </div>
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-primary" />
            SMTP 郵件伺服器設定
          </CardTitle>
          <CardDescription>
            設定 SMTP 伺服器後，系統可寄送 Email 驗證信、發票通知等。支援 Gmail SMTP、Outlook、自架 SMTP 等。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SettingField label="SMTP 伺服器位址" description="例如：smtp.gmail.com">
              <Input
                value={smtpConfig.host}
                onChange={(e) => setSmtpConfig(v => ({ ...v, host: e.target.value }))}
                placeholder="smtp.gmail.com"
              />
            </SettingField>
            <SettingField label="連接埠" description="一般為 587（TLS）或 465（SSL）">
              <Input
                type="number"
                value={smtpConfig.port}
                onChange={(e) => setSmtpConfig(v => ({ ...v, port: e.target.value }))}
                placeholder="587"
              />
            </SettingField>
            <SettingField label="登入帳號" description="SMTP 登入使用的郵件地址">
              <Input
                type="email"
                value={smtpConfig.user}
                onChange={(e) => setSmtpConfig(v => ({ ...v, user: e.target.value }))}
                placeholder="your@gmail.com"
              />
            </SettingField>
            <SettingField label="登入密碼" description="Gmail 請使用《應用程式密碼》，非登入密碼">
              <Input
                type="password"
                value={smtpConfig.pass}
                onChange={(e) => setSmtpConfig(v => ({ ...v, pass: e.target.value }))}
                placeholder="應用程式密碼"
              />
            </SettingField>
            <SettingField label="發件人 Email" description="顧客收到郵件時看到的發件地址">
              <Input
                type="email"
                value={smtpConfig.from}
                onChange={(e) => setSmtpConfig(v => ({ ...v, from: e.target.value }))}
                placeholder="noreply@yourdomain.com"
              />
            </SettingField>
            <SettingField label="發件人名稱" description="顧客收到郵件時看到的發件人名稱">
              <Input
                value={smtpConfig.fromName}
                onChange={(e) => setSmtpConfig(v => ({ ...v, fromName: e.target.value }))}
                placeholder="小跑豬家具專線"
              />
            </SettingField>
          </div>
          <div className="flex items-center gap-3">
            <Switch
              checked={smtpConfig.secure}
              onCheckedChange={(v) => setSmtpConfig(prev => ({ ...prev, secure: v }))}
              id="smtp-secure"
            />
            <Label htmlFor="smtp-secure">啟用 SSL/TLS（連接埠 465 時選擇）</Label>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t">
            <Button onClick={handleSave} disabled={upsertMutation.isPending}>
              {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
              儲存 SMTP 設定
            </Button>
            <div className="flex gap-2 items-center">
              <Input
                type="email"
                placeholder="測試收件信箱"
                value={testEmailTo}
                onChange={(e) => setTestEmailTo(e.target.value)}
                className="h-9 w-52"
              />
              <Button
                variant="outline"
                onClick={() => testEmailMutation.mutate({ to: testEmailTo })}
                disabled={testEmailMutation.isPending || !testEmailTo}
              >
                {testEmailMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Mail className="h-4 w-4 mr-1" />}
                發送測試信
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">設定說明</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-3">
          <div>
            <p className="font-medium text-foreground mb-1">Gmail SMTP 設定步驟</p>
            <ol className="list-decimal list-inside space-y-1">
              <li>登入 Google 帳號，前往《帳戶設定》 → 《安全性》</li>
              <li>開啟《兩步驗證》</li>
              <li>前往《應用程式密碼》，產生一組密碼</li>
              <li>將應用程式密碼填入上方《登入密碼》欄位</li>
              <li>SMTP 伺服器：<code className="bg-muted px-1 rounded">smtp.gmail.com</code>，連接埠：587</li>
            </ol>
          </div>
          <div>
            <p className="font-medium text-foreground mb-1">未設定 SMTP 時的行為</p>
            <p>若 SMTP 未設定，系統將不寄送 Email 驗證信，但不影響其他功能。客戶仍可正常使用系統，僅 Email 驗證狀態會顯示「未驗證」。</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Disclaimer Settings Tab Component ───
function DisclaimerSettingsTab() {
  const DEFAULT_CLAUSES = [
    { num: 1, text: "請您誠實提供託運物品之真實品名、價值、數量等相關資訊，若因不實申報、隱瞞貨物性質導致貨物延誤、海關查驗、罰鍰或產生其他延伸費用，相關損失與費用均由您自行承擔。" },
    { num: 2, text: "傢俱、玻璃、陶瓷、大理石、岩板等易損物品，敬請託運人自行要求廠商加強包裝防護，運送過程中若發生破損，我方不予理賠。" },
    { num: 3, text: "海運服務僅配送至台灣指定地點，標準服務不含上樓、進門；如需上樓服務可另行加價，重物搬運請您主動協助配合。" },
    { num: 4, text: "超重貨物請您自行聯繫台灣當地堆高機業者協助作業，相關費用由您支付；如需堆高機聯繫資訊，可向配送司機詢問。" },
    { num: 5, text: "易碎品原則上不予承運，若您堅持託運並自行完善包裝，且自願承擔運送途中一切破碎、毀損風險，可視為例外情形。" },
    { num: 6, text: "本運送服務採保丟不保損約定，即僅對貨物遺失承擔約定責任，運送過程中因顛簸、碰撞等造成之破損、刮傷、變形等不在理賠範圍內。" },
  ];

  const [clauses, setClauses] = useState<{ num: number; text: string }[]>([]);
  const [loaded, setLoaded] = useState(false);

  const query = trpc.admin.settings.get.useQuery({ key: "disclaimer_clauses" });
  const upsertMutation = trpc.admin.settings.upsert.useMutation({
    onSuccess: () => toast.success("免責聲明已儲存"),
    onError: (e: any) => toast.error(e.message),
  });

  useEffect(() => {
    if (query.isLoading) return;
    if (query.data?.value) {
      try {
        const val = typeof query.data.value === "string"
          ? JSON.parse(query.data.value)
          : query.data.value;
        if (Array.isArray(val) && val.length > 0) {
          setClauses(val);
          setLoaded(true);
          return;
        }
      } catch {}
    }
    setClauses(DEFAULT_CLAUSES);
    setLoaded(true);
  }, [query.isLoading, query.data?.value]);

  const handleSave = () => {
    const normalized = clauses.map((c, i) => ({ num: i + 1, text: c.text }));
    upsertMutation.mutate({
      key: "disclaimer_clauses",
      value: normalized,
      category: "legal",
      group: "法律聲明",
      type: "json",
      description: "客戶建立集運單前顯示的免責聲明條款",
    });
  };

  const addClause = () => {
    setClauses(prev => [...prev, { num: prev.length + 1, text: "" }]);
  };

  const removeClause = (idx: number) => {
    setClauses(prev => prev.filter((_, i) => i !== idx).map((c, i) => ({ ...c, num: i + 1 })));
  };

  const updateClause = (idx: number, text: string) => {
    setClauses(prev => prev.map((c, i) => i === idx ? { ...c, text } : c));
  };

  const resetToDefault = () => {
    setClauses(DEFAULT_CLAUSES);
    toast.info("已還原為預設條款（尚未儲存）");
  };

  if (!loaded) return (
    <div className="flex items-center justify-center py-12 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin mr-2" /> 載入設定中...
    </div>
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            免責聲明條款管理
          </CardTitle>
          <CardDescription>
            客戶建立集運單前必須閱讀並同意的免責聲明。修改後即時生效，客戶下次建立集運單時將看到最新版本。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3">
            {clauses.map((clause, idx) => (
              <div key={idx} className="flex gap-2 items-start group">
                <div className="flex-shrink-0 w-7 h-7 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center mt-1">
                  {idx + 1}
                </div>
                <Textarea
                  value={clause.text}
                  onChange={(e) => updateClause(idx, e.target.value)}
                  rows={3}
                  className="flex-1 text-sm resize-none"
                  placeholder={`第 ${idx + 1} 條條款內容...`}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="flex-shrink-0 h-7 w-7 mt-1 text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                  onClick={() => removeClause(idx)}
                  disabled={clauses.length <= 1}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t">
            <Button variant="outline" size="sm" onClick={addClause}>
              <Plus className="h-4 w-4 mr-1" />
              新增條款
            </Button>
            <Button variant="outline" size="sm" onClick={resetToDefault}>
              還原預設
            </Button>
            <Button onClick={handleSave} disabled={upsertMutation.isPending} className="ml-auto">
              {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
              儲存免責聲明
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">使用說明</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-2">
          <p>• 客戶每次建立集運單時，系統會顯示最新版本的免責聲明，客戶必須勾選同意後才能繼續。</p>
          <p>• 每筆集運單的同意時間戳會記錄在資料庫中，可在集運單詳情頁查閱，作為日後糾紛處理的佐證。</p>
          <p>• 條款順序即為顯示順序，可透過刪除後重新新增的方式調整順序。</p>
          <p>• 建議修改條款後通知客戶，讓客戶有機會重新閱讀最新版本。</p>
        </CardContent>
      </Card>
    </div>
  );
}

const DEFAULT_WALLET_DEPOSIT_CLAUSES = [
  { num: 1, text: "錢包餘額僅限消費使用，不可提現或轉出至任何外部帳戶。" },
  { num: 2, text: "儲值後不可轉讓給其他帳號，也不可用於任何商業目的。" },
  { num: 3, text: "儲值金額不可兌換現金，亦不計息。" },
  { num: 4, text: "帳號停用時，未使用餘額依本公司服務條款處理，不保證退款。" },
  { num: 5, text: "儲值實際入帳時間依審核流程而定，一般為 1 至 3 個工作日。" },
  { num: 6, text: "本公司保留對儲值金額進行審核的權利，如發現異常儲值將不予入帳。" },
];

function WalletDepositDisclaimerSettingsTab() {
  const [clauses, setClauses] = useState<{ num: number; text: string }[]>([]);
  const [loaded, setLoaded] = useState(false);
  const query = trpc.admin.settings.get.useQuery({ key: "wallet_deposit_disclaimer_clauses" });
  const upsertMutation = trpc.admin.settings.upsert.useMutation({
    onSuccess: () => toast.success("儲值免責聲明已儲存"),
    onError: (e: any) => toast.error(e.message),
  });

  useEffect(() => {
    if (query.isLoading) return;
    if (query.data?.value) {
      try {
        const value = typeof query.data.value === "string" ? JSON.parse(query.data.value) : query.data.value;
        if (Array.isArray(value) && value.length > 0) {
          setClauses(value);
          setLoaded(true);
          return;
        }
      } catch {}
    }
    setClauses(DEFAULT_WALLET_DEPOSIT_CLAUSES);
    setLoaded(true);
  }, [query.isLoading, query.data?.value]);

  const updateClause = (index: number, text: string) => {
    setClauses((current) => current.map((clause, idx) => idx === index ? { ...clause, text } : clause));
  };

  const removeClause = (index: number) => {
    setClauses((current) => current.filter((_, idx) => idx !== index).map((clause, idx) => ({ ...clause, num: idx + 1 })));
  };

  const save = () => {
    const normalized = clauses.map((clause, index) => ({ num: index + 1, text: clause.text.trim() }));
    if (normalized.some((clause) => !clause.text)) {
      toast.error("每一條儲值免責聲明都必須填寫內容");
      return;
    }
    upsertMutation.mutate({
      key: "wallet_deposit_disclaimer_clauses",
      value: normalized,
      category: "legal",
      group: "法律聲明",
      type: "json",
      description: "客戶開始錢包儲值前顯示的免責聲明條款",
    });
  };

  if (!loaded) {
    return <div className="flex justify-center py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin mr-2" />載入設定中...</div>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Wallet className="h-5 w-5 text-primary" />錢包儲值免責聲明</CardTitle>
        <CardDescription>客戶每次點選儲值時必須閱讀並勾選同意，才可進入付款與轉帳憑證流程。修改後立即對後續儲值生效。</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-3">
          {clauses.map((clause, index) => (
            <div key={index} className="flex gap-2 items-start group">
              <div className="flex-shrink-0 w-7 h-7 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center mt-1">{index + 1}</div>
              <Textarea value={clause.text} onChange={(event) => updateClause(index, event.target.value)} rows={3} className="flex-1 text-sm resize-none" placeholder={`第 ${index + 1} 條儲值條款內容...`} />
              <Button variant="ghost" size="icon" className="flex-shrink-0 h-7 w-7 mt-1 text-muted-foreground hover:text-destructive" onClick={() => removeClause(index)} disabled={clauses.length <= 1}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 pt-2 border-t">
          <Button variant="outline" size="sm" onClick={() => setClauses((current) => [...current, { num: current.length + 1, text: "" }])}><Plus className="h-4 w-4 mr-1" />新增條款</Button>
          <Button variant="outline" size="sm" onClick={() => setClauses(DEFAULT_WALLET_DEPOSIT_CLAUSES)}>還原預設</Button>
          <Button onClick={save} disabled={upsertMutation.isPending} className="ml-auto">{upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}儲存儲值聲明</Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Fee Adjust Reasons Tab ───
const DEFAULT_FEE_REASONS = ["超重補收", "尺寸重新計算", "體積計費調整", "偏遠地區加收", "特殊包裹加收", "客戶申請調整"];

function FeeAdjustReasonsTab({ allSettings, saveSection, isPending }: {
  allSettings: any;
  saveSection: (key: string, value: any, category: string) => void;
  isPending: boolean;
}) {
  const [reasons, setReasons] = useState<string[]>(DEFAULT_FEE_REASONS);
  const [newReason, setNewReason] = useState("");

  useEffect(() => {
    if (!allSettings) return;
    const settingsMap: Record<string, any> = {};
    (allSettings).forEach((s: any) => { settingsMap[s.key] = s.value; });
    if (settingsMap.fee_adjust_reasons) {
      try {
        const parsed = typeof settingsMap.fee_adjust_reasons === "string"
          ? JSON.parse(settingsMap.fee_adjust_reasons)
          : settingsMap.fee_adjust_reasons;
        if (Array.isArray(parsed) && parsed.length > 0) setReasons(parsed);
      } catch {}
    }
  }, [allSettings]);

  const addReason = () => {
    const trimmed = newReason.trim();
    if (!trimmed) return;
    if (reasons.includes(trimmed)) { toast.error("此原因已存在"); return; }
    setReasons(prev => [...prev, trimmed]);
    setNewReason("");
  };

  const removeReason = (idx: number) => {
    setReasons(prev => prev.filter((_, i) => i !== idx));
  };

  const handleSave = () => {
    saveSection("fee_adjust_reasons", reasons, "shipment");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">費用調整常用原因管理</CardTitle>
        <CardDescription>管理集運單費用調整時的快選按鈕文字，管理員可在此新增或刪除常用原因，無需修改程式碼</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label className="text-sm font-medium">目前快選按鈕</Label>
          <p className="text-xs text-muted-foreground">以下原因會顯示在集運單費用調整對話框中，點選可快速填入調整備註</p>
          <div className="flex flex-wrap gap-2 p-3 border rounded-lg bg-muted/30 min-h-[60px]">
            {reasons.length === 0 ? (
              <p className="text-sm text-muted-foreground">尚無快選原因，請在下方新增</p>
            ) : reasons.map((reason, idx) => (
              <div key={idx} className="flex items-center gap-1 px-3 py-1 rounded-full border border-amber-300 bg-amber-50 text-amber-800 text-sm">
                <span>{reason}</span>
                <button
                  type="button"
                  onClick={() => removeReason(idx)}
                  className="ml-1 text-amber-500 hover:text-red-500 transition-colors"
                  title="刪除此原因"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <Input
            value={newReason}
            onChange={(e) => setNewReason(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addReason(); } }}
            placeholder="輸入新的調整原因..."
            className="flex-1"
            maxLength={30}
          />
          <Button type="button" variant="outline" onClick={addReason} disabled={!newReason.trim()}>
            <Plus className="h-4 w-4 mr-1" />新增
          </Button>
        </div>
        <div className="flex items-center justify-between pt-2 border-t">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setReasons(DEFAULT_FEE_REASONS)}
            className="text-muted-foreground"
          >
            還原預設
          </Button>
          <Button onClick={handleSave} disabled={isPending}>
            {isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
            儲存快選原因
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Cloudinary Settings Tab Component ───
function CloudinarySettingsTab() {
  const utils = trpc.useUtils();
  const { data: settings, isLoading } = trpc.admin.cloudinary.getSettings.useQuery();
  const [form, setForm] = useState({ cloudName: "", apiKey: "", apiSecret: "" });
  const [showSecret, setShowSecret] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    if (settings) {
      setForm(prev => ({ ...prev, cloudName: settings.cloudName, apiKey: settings.apiKey }));
    }
  }, [settings]);

  const saveMutation = trpc.admin.cloudinary.saveSettings.useMutation({
    onSuccess: () => {
      toast.success("Cloudinary 設定已儲存");
      utils.admin.cloudinary.getSettings.invalidate();
    },
    onError: (e: any) => toast.error(e.message),
  });

  const testMutation = trpc.admin.cloudinary.testConnection.useMutation({
    onSuccess: (result: any) => {
      setTestResult(result);
      if (result.success) toast.success("Cloudinary 連線測試成功！");
      else toast.error(`連線測試失敗：${result.message}`);
    },
    onError: (e: any) => {
      setTestResult({ success: false, message: e.message });
      toast.error(`連線測試失敗：${e.message}`);
    },
  });

  const handleSave = () => {
    if (!form.cloudName || !form.apiKey || !form.apiSecret) {
      toast.error("請填寫所有欄位");
      return;
    }
    saveMutation.mutate(form);
  };

  const handleTest = () => {
    if (!form.cloudName || !form.apiKey || !form.apiSecret) {
      toast.error("請先填寫所有欄位再測試");
      return;
    }
    setTestResult(null);
    testMutation.mutate(form);
  };

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2"><Cloud className="h-5 w-5" />Cloudinary 設定</CardTitle>
        <CardDescription>設定 Cloudinary 圖片上傳憑證，管理員在此填寫後即可覆蓋環境變數設定</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg p-3 text-sm text-amber-800 dark:text-amber-200">
          <p className="font-medium mb-1">⚠️ 安全提醒</p>
          <p>API Secret 為高度敏感資訊，儲存後不會顯示於畫面。請確保只有授權人員可存取此頁面。</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SettingField label="Cloud Name" description="Cloudinary 帳號的 Cloud Name">
            <Input
              value={form.cloudName}
              onChange={(e) => setForm(v => ({ ...v, cloudName: e.target.value }))}
              placeholder="your-cloud-name"
            />
          </SettingField>
          <SettingField label="API Key" description="Cloudinary API Key">
            <Input
              value={form.apiKey}
              onChange={(e) => setForm(v => ({ ...v, apiKey: e.target.value }))}
              placeholder="123456789012345"
            />
          </SettingField>
          <SettingField label="API Secret" description="Cloudinary API Secret（填寫後才能儲存）">
            <div className="relative">
              <Input
                type={showSecret ? "text" : "password"}
                value={form.apiSecret}
                onChange={(e) => setForm(v => ({ ...v, apiSecret: e.target.value }))}
                placeholder={settings?.cloudName ? "已設定（重新輸入以更新）" : "輸入 API Secret"}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowSecret(!showSecret)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </SettingField>
        </div>
        {testResult && (
          <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${testResult.success ? "bg-emerald-50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200" : "bg-red-50 dark:bg-red-950/20 text-red-700 dark:text-red-300 border border-red-200"}`}>
            {testResult.success ? <CheckCircle2 className="h-4 w-4 flex-shrink-0" /> : <XCircle className="h-4 w-4 flex-shrink-0" />}
            <span>{testResult.success ? "連線成功！Cloudinary 憑證有效。" : `連線失敗：${testResult.message}`}</span>
          </div>
        )}
        <div className="flex items-center gap-2 justify-end">
          <Button
            variant="outline"
            onClick={handleTest}
            disabled={testMutation.isPending || !form.cloudName || !form.apiKey || !form.apiSecret}
          >
            {testMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
            測試連線
          </Button>
          <Button onClick={handleSave} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
            儲存設定
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Push Templates Tab Component ───
const LINE_PUSH_EVENT_LABELS = LINE_NOTIFICATION_EVENT_LABELS;

function PushTemplatesTab() {
  const utils = trpc.useUtils();
  const { data: templates, isLoading, isError, isFetching } = trpc.admin.pushTemplates.list.useQuery(undefined, { retry: false });
  const [editingEvent, setEditingEvent] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ title: "", body: "", isAdminTarget: false, isEnabled: true });

  const upsertMutation = trpc.admin.pushTemplates.upsert.useMutation({
    onSuccess: () => {
      toast.success("推播模板已儲存");
      setEditingEvent(null);
      utils.admin.pushTemplates.list.invalidate();
    },
    onError: (e: any) => toast.error(e.message),
  });

  const deleteMutation = trpc.admin.pushTemplates.delete.useMutation({
    onSuccess: () => {
      toast.success("已刪除自訂模板，將使用預設內容");
      utils.admin.pushTemplates.list.invalidate();
    },
    onError: (e: any) => toast.error(e.message),
  });

  const handleEdit = (event: string) => {
    if (isError || isFetching || !templates) return;
    const existing = (templates)?.find((t: any) => t.event === event);
    setEditForm({
      title: existing?.title ?? "",
      body: existing?.body ?? "{{message}}",
      isAdminTarget: existing?.isAdminTarget ?? event.endsWith("_admin"),
      isEnabled: existing?.isEnabled ?? true,
    });
    setEditingEvent(event);
  };

  const handleSave = () => {
    if (!editingEvent || isError || isFetching || !templates) return;
    if (!editForm.title.trim() || !editForm.body.trim()) {
      toast.error("請填寫標題和內容");
      return;
    }
    upsertMutation.mutate({ event: editingEvent, ...editForm });
  };

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  if (isError || !templates) return <p role="alert">推播模板讀取未確認，請重新讀取後再編輯。</p>;

  const templateMap = new Map((templates ?? []).map((t: any) => [t.event, t]));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2"><MessageSquare className="h-5 w-5" />LINE 推播模板管理</CardTitle>
          <CardDescription>自訂各類 LINE 推播通知的標題和內容。未自訂的事件將使用系統預設模板。</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-xs text-muted-foreground mb-3 p-2 bg-muted rounded-lg">
            <p className="font-medium mb-1">可用變數說明：</p>
            <p>{'{{message}}'} - 原事件通知完整內容；請保留此變數以顯示原付款、憑證與狀態資訊。</p>
          </div>
          <div className="space-y-2">
            {Object.entries(LINE_PUSH_EVENT_LABELS).map(([event, label]) => {
              const template = templateMap.get(event);
              const isCustomized = !!template;
              return (
                <div key={event} className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{label}</span>
                      {isCustomized ? (
                        <span className="text-xs px-1.5 py-0.5 bg-primary/10 text-primary rounded-full">已自訂</span>
                      ) : (
                        <span className="text-xs px-1.5 py-0.5 bg-muted text-muted-foreground rounded-full">使用預設</span>
                      )}
                      {isCustomized && !template.isEnabled && (
                        <span className="text-xs px-1.5 py-0.5 bg-red-100 text-red-600 rounded-full">已停用</span>
                      )}
                    </div>
                    {isCustomized && (
                      <p className="text-xs text-muted-foreground mt-0.5 truncate">{template.title}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 ml-2">
                    <Button size="sm" variant="outline" onClick={() => handleEdit(event)}>
                      編輯
                    </Button>
                    {isCustomized && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-red-500 hover:text-red-700"
                        onClick={() => deleteMutation.mutate({ event })}
                        disabled={deleteMutation.isPending}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Edit Dialog */}
      {editingEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <Card className="w-full max-w-lg mx-4">
            <CardHeader>
              <CardTitle className="text-base">編輯推播模板：{LINE_PUSH_EVENT_LABELS[editingEvent] ?? editingEvent}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <SettingField label="推播標題">
                <Input
                  value={editForm.title}
                  onChange={(e) => setEditForm(v => ({ ...v, title: e.target.value }))}
                  placeholder="例：【小跑豬】包裹已入庫"
                />
              </SettingField>
              <SettingField label="推播內容" description="可使用 {{message}} 保留原事件完整內容">
                <Textarea
                  value={editForm.body}
                  onChange={(e) => setEditForm(v => ({ ...v, body: e.target.value }))}
                  placeholder="{{message}}"
                  rows={4}
                />
              </SettingField>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <Switch
                    checked={editForm.isEnabled}
                    onCheckedChange={(v) => setEditForm(prev => ({ ...prev, isEnabled: v }))}
                  />
                  <Label className="text-sm">啟用此推播</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={editForm.isAdminTarget}
                    onCheckedChange={(v) => setEditForm(prev => ({ ...prev, isAdminTarget: v }))}
                  />
                  <Label className="text-sm">同時推播給管理員</Label>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setEditingEvent(null)}>取消</Button>
                <Button onClick={handleSave} disabled={upsertMutation.isPending}>
                  {upsertMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
                  儲存模板
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

// ─── 金流 API 設定 Tab Component ───
const ECPAY_KEYS = [
  { key: "ecpay_merchant_id", label: "特店編號 (MerchantID)", placeholder: "例：2000132" },
  { key: "ecpay_hash_key", label: "HashKey", placeholder: "填入綠界提供的 HashKey" },
  { key: "ecpay_hash_iv", label: "HashIV", placeholder: "填入綠界提供的 HashIV" },
  { key: "ecpay_mode", label: "環境模式", placeholder: "test 或 production" },
];

const NEWEBPAY_KEYS = [
  { key: "newebpay_merchant_id", label: "商店代號 (MerchantID)", placeholder: "例：MS12345678" },
  { key: "newebpay_hash_key", label: "HashKey", placeholder: "填入藍新提供的 HashKey" },
  { key: "newebpay_hash_iv", label: "HashIV", placeholder: "填入藍新提供的 HashIV" },
  { key: "newebpay_mode", label: "環境模式", placeholder: "test 或 production" },
];

const SINOPAC_KEYS = [
  { key: "sinopac_merchant_id", label: "商店編號 (MerchantID)", placeholder: "例：NA0639_001" },
  { key: "sinopac_a1", label: "A1 金鑰", placeholder: "豐收款 A1 金鑰（16 位十六進位）" },
  { key: "sinopac_a2", label: "A2 金鑰", placeholder: "豐收款 A2 金鑰（16 位十六進位）" },
  { key: "sinopac_b1", label: "B1 金鑰", placeholder: "豐收款 B1 金鑰（16 位十六進位）" },
  { key: "sinopac_b2", label: "B2 金鑰", placeholder: "豐收款 B2 金鑰（16 位十六進位）" },
  { key: "sinopac_x_key", label: "X-Key (授權金鑰)", placeholder: "UUID 格式，例：1f078484-87fe-4c61-a77d-22d865eeb4f4" },
  { key: "sinopac_mode", label: "環境模式", placeholder: "test 或 production" },
];

function PaymentApiSettingsTab() {
  const [ecpaySettings, setEcpaySettings] = useState<Record<string, string>>({});
  const [newebpaySettings, setNewebpaySettings] = useState<Record<string, string>>({});
  const [sinopacSettings, setSinopacSettings] = useState<Record<string, string>>({});
  const [savingEcpay, setSavingEcpay] = useState(false);
  const [savingNewebpay, setSavingNewebpay] = useState(false);
  const [savingSinopac, setSavingSinopac] = useState(false);
  const [showEcpayKeys, setShowEcpayKeys] = useState<Record<string, boolean>>({});
  const [showNewebpayKeys, setShowNewebpayKeys] = useState<Record<string, boolean>>({});
  const [showSinopacKeys, setShowSinopacKeys] = useState<Record<string, boolean>>({});

  const { data: settingsList } = trpc.admin.settings.list.useQuery({});
  const upsertSetting = trpc.admin.settings.upsert.useMutation();
  const utils = trpc.useUtils();

  useEffect(() => {
    if (settingsList) {
      const ecpay: Record<string, string> = {};
      const newebpay: Record<string, string> = {};
      const sinopac: Record<string, string> = {};
      settingsList.forEach((s: any) => {
        if (ECPAY_KEYS.some(k => k.key === s.key)) {
          ecpay[s.key] = typeof s.value === "string" ? s.value : String(s.value ?? "");
        }
        if (NEWEBPAY_KEYS.some(k => k.key === s.key)) {
          newebpay[s.key] = typeof s.value === "string" ? s.value : String(s.value ?? "");
        }
        if (SINOPAC_KEYS.some(k => k.key === s.key)) {
          sinopac[s.key] = typeof s.value === "string" ? s.value : String(s.value ?? "");
        }
      });
      setEcpaySettings(ecpay);
      setNewebpaySettings(newebpay);
      setSinopacSettings(sinopac);
    }
  }, [settingsList]);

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

  const handleSaveSinopac = async () => {
    setSavingSinopac(true);
    try {
      for (const { key } of SINOPAC_KEYS) {
        const value = sinopacSettings[key];
        if (value !== undefined) {
          await upsertSetting.mutateAsync({ key, value, category: "payment", group: "sinopac" });
        }
      }
      toast.success("豐收款設定已儲存");
      utils.admin.settings.list.invalidate();
    } catch (err: any) {
      toast.error(err.message || "儲存失敗");
    } finally {
      setSavingSinopac(false);
    }
  };

  const isEcpayTestMode = ecpaySettings.ecpay_mode !== "production";
  const isNewebpayTestMode = newebpaySettings.newebpay_mode !== "production";
  const isSinopacTestMode = sinopacSettings.sinopac_mode !== "production";

  return (
    <div className="space-y-8">
      {/* ─── 綠界 ECPay 設定 ─── */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-green-600" />
              綠界 ECPay 金鑰設定
            </h2>
            <p className="text-sm text-muted-foreground mt-0.5">設定綠界金流特店編號與加密金鑰</p>
          </div>
          <Badge variant={isEcpayTestMode ? "secondary" : "default"} className="text-sm px-3 py-1">
            {isEcpayTestMode
              ? <><TestTube className="w-3 h-3 mr-1 inline" /> 測試模式</>
              : <><ShieldCheck className="w-3 h-3 mr-1 inline" /> 正式模式</>}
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
                ) : key.includes("hash") ? (
                  <div className="relative">
                    <Input
                      type={showEcpayKeys[key] ? "text" : "password"}
                      placeholder={placeholder}
                      value={ecpaySettings[key] || ""}
                      onChange={(e) => setEcpaySettings(prev => ({ ...prev, [key]: e.target.value }))}
                      className="pr-10 font-mono text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEcpayKeys(prev => ({ ...prev, [key]: !prev[key] }))}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                      title={showEcpayKeys[key] ? "隱藏" : "顯示"}
                    >
                      {showEcpayKeys[key] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                ) : (
                  <Input
                    type="text"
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
          <Button onClick={handleSaveEcpay} disabled={savingEcpay} className="gap-2">
            {savingEcpay ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            儲存綠界設定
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
              藍新金流 NewebPay 金鑰設定
            </h2>
            <p className="text-sm text-muted-foreground mt-0.5">設定藍新金流商店代號與加密金鑰</p>
          </div>
          <Badge variant={isNewebpayTestMode ? "secondary" : "default"} className="text-sm px-3 py-1">
            {isNewebpayTestMode
              ? <><TestTube className="w-3 h-3 mr-1 inline" /> 測試模式</>
              : <><ShieldCheck className="w-3 h-3 mr-1 inline" /> 正式模式</>}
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
                ) : key.includes("hash") ? (
                  <div className="relative">
                    <Input
                      type={showNewebpayKeys[key] ? "text" : "password"}
                      placeholder={placeholder}
                      value={newebpaySettings[key] || ""}
                      onChange={(e) => setNewebpaySettings(prev => ({ ...prev, [key]: e.target.value }))}
                      className="pr-10 font-mono text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewebpayKeys(prev => ({ ...prev, [key]: !prev[key] }))}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                      title={showNewebpayKeys[key] ? "隱藏" : "顯示"}
                    >
                      {showNewebpayKeys[key] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                ) : (
                  <Input
                    type="text"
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
          <Button onClick={handleSaveNewebpay} disabled={savingNewebpay} className="gap-2">
            {savingNewebpay ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            儲存藍新設定
          </Button>
        </div>
      </div>

      <Separator />

      {/* ─── 永豐銀行豐收款設定 ─── */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-purple-600" />
              永豐銀行豐收款金鑰設定
            </h2>
            <p className="text-sm text-muted-foreground mt-0.5">設定永豐銀行豐收款商店編號與加密金鑰（A1/A2/B1/B2 + X-Key）</p>
          </div>
          <Badge variant={isSinopacTestMode ? "secondary" : "default"} className="text-sm px-3 py-1">
            {isSinopacTestMode
              ? <><TestTube className="w-3 h-3 mr-1 inline" /> 測試模式</>
              : <><ShieldCheck className="w-3 h-3 mr-1 inline" /> 正式模式</>}
          </Badge>
        </div>

        {!isSinopacTestMode && (
          <div className="flex items-start gap-3 p-4 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700">
            <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold text-amber-800 dark:text-amber-400">目前為正式環境—真實金流已啟用</p>
              <p className="text-amber-700 dark:text-amber-500 mt-1">正式環境的付款會真實扣款。請確認所有金鑰均為正式帳號資料。</p>
            </div>
          </div>
        )}

        <Card className="border-purple-200 dark:border-purple-800">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Info className="w-4 h-4 text-purple-600" /> 永豐銀行豐收款測試環境資訊
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
              <li>登入永豐銀行豐收款沙盒 <a href="https://sandbox.sinopac.com/DSF.Portal/" target="_blank" rel="noopener noreferrer" className="text-purple-600 underline">sandbox.sinopac.com/DSF.Portal</a></li>
              <li>從測試環境串接資訊取得 <strong>商店編號</strong>、<strong>A1/A2/B1/B2</strong> 四組金鑰及 <strong>X-Key</strong></li>
              <li>填入下方表單，並切換環境模式為「測試環境」</li>
              <li>確認後端 BackendURL 已設定為：<code className="bg-muted px-1 rounded text-xs">/api/sinopac/notify</code></li>
              <li>點擊儲存後，以小額訂單測試跳轉至豐收款付款頁面</li>
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6 space-y-4">
            {SINOPAC_KEYS.map(({ key, label, placeholder }) => (
              <div key={key} className="space-y-1.5">
                <Label>{label}</Label>
                {key === "sinopac_mode" ? (
                  <div className="flex items-center gap-3">
                    <Switch
                      checked={sinopacSettings[key] === "production"}
                      onCheckedChange={(checked) =>
                        setSinopacSettings(prev => ({ ...prev, [key]: checked ? "production" : "test" }))
                      }
                    />
                    <span className="text-sm">{sinopacSettings[key] === "production" ? "正式環境" : "測試環境"}</span>
                  </div>
                ) : (key.includes("_a1") || key.includes("_a2") || key.includes("_b1") || key.includes("_b2") || key.includes("x_key")) ? (
                  <div className="relative">
                    <Input
                      type={showSinopacKeys[key] ? "text" : "password"}
                      placeholder={placeholder}
                      value={sinopacSettings[key] || ""}
                      onChange={(e) => setSinopacSettings(prev => ({ ...prev, [key]: e.target.value }))}
                      className="pr-10 font-mono text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSinopacKeys(prev => ({ ...prev, [key]: !prev[key] }))}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                      title={showSinopacKeys[key] ? "隱藏" : "顯示"}
                    >
                      {showSinopacKeys[key] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                ) : (
                  <Input
                    type="text"
                    placeholder={placeholder}
                    value={sinopacSettings[key] || ""}
                    onChange={(e) => setSinopacSettings(prev => ({ ...prev, [key]: e.target.value }))}
                  />
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button onClick={handleSaveSinopac} disabled={savingSinopac} className="gap-2">
            {savingSinopac ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            儲存豐收款設定
          </Button>
        </div>
      </div>
    </div>
  );
}


function emptyAnnouncementEditor(): HomeAnnouncementSetting {
  return { enabled: false, text: "", color: "info", imageUrl: "", schemaVersion: 2, title: "", summary: "", body: [], imageAlt: "", imageCaption: "", imageFallbackText: "" };
}
export function toAnnouncementEditor(raw: any): HomeAnnouncementSetting {
  try {
    const valid = validateHomeAnnouncementSetting(raw);
    if (valid.schemaVersion === 2) return valid;
    return { ...emptyAnnouncementEditor(), ...valid, body: valid.text ? [{ type: "paragraph", runs: [{ text: valid.text, size: 18, bold: false, color: "neutral" }] }] : [], imageAlt: valid.imageUrl ? "服務公告圖片" : "", imageFallbackText: valid.imageUrl ? "圖片暫時無法顯示，請聯絡客服取得完整公告資訊。" : "" };
  } catch { toast.error("公告格式無法編輯，請確認原內容後重新輸入。"); }
  return { ...emptyAnnouncementEditor(), enabled: raw?.enabled === true, text: typeof raw?.text === "string" ? raw.text : "", color: ["info", "warning", "success", "error"].includes(raw?.color) ? raw.color : "info", imageUrl: typeof raw?.imageUrl === "string" ? raw.imageUrl : "", body: raw?.text ? [{ type: "paragraph", runs: [{ text: raw.text, size: 18, bold: false, color: "neutral" }] }] : [], imageAlt: raw?.imageUrl ? "服務公告圖片" : "", imageFallbackText: raw?.imageUrl ? "圖片暫時無法顯示，請聯絡客服取得完整公告資訊。" : "" };
}
const blankRun = (): AnnouncementRun => ({ text: "", size: 18, bold: false, color: "neutral" });
export function AnnouncementEditor({ value, onChange }: { value: HomeAnnouncementSetting; onChange: (value: HomeAnnouncementSetting) => void }) {
  const [selected, setSelected] = useState({ block: 0, item: 0, run: 0 });
  const update = (patch: Partial<HomeAnnouncementSetting>) => {
    const next = { ...value, ...patch };
    // Preserve all entered content while editing, including over-limit content; saving validates explicitly.
    const doc = { schemaVersion: 2 as const, title: next.title ?? "", summary: next.summary ?? "", body: next.body ?? [], imageAlt: next.imageAlt ?? "", imageCaption: next.imageCaption ?? "", imageFallbackText: next.imageFallbackText ?? "" };
    onChange({ ...next, text: announcementPlainText(doc) });
  };
  const block = value.body?.[selected.block];
  const activeRun = block?.type === "bullet" ? block.items[selected.item]?.[selected.run] : block?.runs[selected.run];
  const changeRun = (patch: Partial<AnnouncementRun>) => update({ body: (value.body ?? []).map((current, bi) => {
    if (bi !== selected.block) return current;
    if (current.type === "bullet") return { ...current, items: current.items.map((item, ii) => ii === selected.item ? item.map((run, ri) => ri === selected.run ? { ...run, ...patch } : run) : item) };
    return { ...current, runs: current.runs.map((run, ri) => ri === selected.run ? { ...run, ...patch } : run) };
  }) });
  const addBlock = (type: "paragraph" | "bullet" | "important") => {
    const body = [...(value.body ?? []), type === "bullet" ? { type, items: [[blankRun()]] } : { type, runs: [blankRun()] }];
    update({ body }); setSelected({ block: body.length - 1, item: 0, run: 0 });
  };
  const template = (important: boolean) => update({ color: important ? "warning" : "info", body: (value.body ?? []).map(current => current.type === "bullet" ? { ...current, items: current.items.map(item => item.map(run => ({ ...run, size: 18, bold: important, color: important ? "blue" : "neutral" }))) } : { type: important ? "important" : "paragraph", runs: current.runs.map(run => ({ ...run, size: 18, bold: important, color: important ? "blue" : "neutral" })) }) as AnnouncementBlock[] });
  let preview = null;
  let validation = "";
  try {
    const valid = validateHomeAnnouncementSetting({ ...value, enabled: false });
    const doc = parseAnnouncementDocument(valid);
    preview = { importance: valid.importance, actionKind: valid.actionKind, startsAt: valid.startsAt, endsAt: valid.endsAt, text: valid.text, tone: valid.color, imageUrl: valid.imageUrl || undefined, version: "admin-preview", rich: doc };
  } catch (cause) { validation = cause instanceof Error ? cause.message : "請檢查公告內容"; }
  return <div className="space-y-4 rounded-xl border p-4">
    <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="公告文字工具列">
      <Button type="button" variant="outline" onClick={() => template(false)}>一般樣式</Button><Button type="button" variant="outline" onClick={() => template(true)}>重要樣式</Button>
      <label className="text-sm">字級 <select aria-label="公告文字字級" disabled={!activeRun} value={activeRun?.size ?? 18} onChange={event => changeRun({ size: Number(event.target.value) as 16 | 18 | 20 })} className="rounded border p-2">{[16, 18, 20].map(size => <option key={size} value={size}>{size}</option>)}</select></label>
      <Button type="button" variant="outline" disabled={!activeRun} aria-pressed={activeRun?.bold ?? false} onClick={() => changeRun({ bold: !activeRun?.bold })}>粗體</Button>
      <label className="text-sm">文字顏色 <select aria-label="公告文字顏色" disabled={!activeRun} value={activeRun?.color ?? "neutral"} onChange={event => changeRun({ color: event.target.value as AnnouncementRun["color"] })} className="rounded border p-2"><option value="neutral">中性深色</option><option value="blue">品牌藍</option><option value="red">提醒紅</option></select></label>
    </div>
    <p className="text-xs text-muted-foreground">先選取下方文字區塊，再調整字級、粗體或顏色。樣式模板只調整外觀，不會新增或改寫營運內容。全文與圖片說明合計最多 2,500 字。</p>
    <SettingField label="公告重要性"><select aria-label="公告重要性" className="min-h-12 rounded border p-2" value={value.importance ?? "general"} onChange={event => { const importance = event.target.value as "general" | "important" | "action"; update({ importance, actionKind: importance === "action" ? value.actionKind === "support" ? "support" : "service_info" : "none" }); }}><option value="general">一般公告</option><option value="important">重要公告</option><option value="action">需採取行動</option></select></SettingField>
    {value.importance === "action" && <SettingField label="公告操作"><select aria-label="公告操作" className="min-h-12 rounded border p-2" value={value.actionKind ?? "service_info"} onChange={event => update({ actionKind: event.target.value as "service_info" | "support" })}><option value="service_info">查看服務說明</option><option value="support">聯絡客服</option></select></SettingField>}
    <p className="text-sm">關閉僅表示本次不顯示，不建立會員確認紀錄、不阻擋其他功能。</p>
    <SettingField label="開始時間（台北時間，選填）"><input aria-label="公告開始時間" type="datetime-local" className="min-h-12 rounded border p-2" value={value.startsAt ? new Date(Date.parse(value.startsAt) + 8 * 60 * 60 * 1000).toISOString().slice(0, 16) : ""} onChange={event => update({ startsAt: event.target.value ? `${event.target.value}:00+08:00` : null })} /></SettingField>
    <SettingField label="結束時間（台北時間，選填）"><input aria-label="公告結束時間" type="datetime-local" className="min-h-12 rounded border p-2" value={value.endsAt ? new Date(Date.parse(value.endsAt) + 8 * 60 * 60 * 1000).toISOString().slice(0, 16) : ""} onChange={event => update({ endsAt: event.target.value ? `${event.target.value}:00+08:00` : null })} /></SettingField>
    <SettingField label="公告標題"><Input value={value.title ?? ""} onChange={event => update({ title: event.target.value })} maxLength={120} /></SettingField>
    <SettingField label="短摘要" description="首頁與彈窗先顯示摘要；完整正文仍可閱讀。"><Textarea value={value.summary ?? ""} onChange={event => update({ summary: event.target.value })} maxLength={300} rows={2} /></SettingField>
    <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={() => addBlock("paragraph")}>新增段落</Button><Button type="button" variant="outline" onClick={() => addBlock("bullet")}>新增條列</Button><Button type="button" variant="outline" onClick={() => addBlock("important")}>新增重點</Button></div>
    {(value.body ?? []).map((current, bi) => <div key={bi} className={`space-y-2 rounded-lg border p-3 ${selected.block === bi ? "border-blue-300 bg-blue-50/30" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">{current.type === "bullet" ? "條列" : current.type === "important" ? "重點" : "段落"} {bi + 1}</strong><div className="flex gap-2"><Button type="button" variant="ghost" disabled={bi === 0} onClick={() => { const body = [...(value.body ?? [])]; [body[bi - 1], body[bi]] = [body[bi], body[bi - 1]]; update({ body }); setSelected({ block: bi - 1, item: 0, run: 0 }); }}>上移</Button><Button type="button" variant="ghost" onClick={() => update({ body: value.body?.filter((_, index) => index !== bi) })}>移除區塊</Button></div></div>
      {(current.type === "bullet" ? current.items : [current.runs]).map((item, ii) => <div key={ii} className="space-y-2">{item.map((run, ri) => <div key={ri} className="flex gap-2"><Textarea aria-label={`公告區塊${bi + 1}項目${ii + 1}文字${ri + 1}`} value={run.text} rows={2} onFocus={() => setSelected({ block: bi, item: ii, run: ri })} onChange={event => {
        update({ body: (value.body ?? []).map((b, index) => index !== bi ? b : b.type === "bullet" ? { ...b, items: b.items.map((i, itemIndex) => itemIndex !== ii ? i : i.map((r, runIndex) => runIndex === ri ? { ...r, text: event.target.value } : r)) } : { ...b, runs: b.runs.map((r, runIndex) => runIndex === ri ? { ...r, text: event.target.value } : r) }) });
      }} style={{ fontSize: run.size, fontWeight: '400', color: run.color === "blue" ? "#2B6490" : run.color === "red" ? "#B42318" : "#25354A" }} /><Button type="button" variant="ghost" disabled={item.length <= 1} onClick={() => update({ body: (value.body ?? []).map((b, index) => index !== bi ? b : b.type === "bullet" ? { ...b, items: b.items.map((i, itemIndex) => itemIndex !== ii ? i : i.filter((_, runIndex) => runIndex !== ri)) } : { ...b, runs: b.runs.filter((_, runIndex) => runIndex !== ri) }) })}>移除文字</Button></div>)}<Button type="button" variant="outline" onClick={() => update({ body: (value.body ?? []).map((b, index) => index !== bi ? b : b.type === "bullet" ? { ...b, items: b.items.map((i, itemIndex) => itemIndex === ii ? [...i, blankRun()] : i) } : { ...b, runs: [...b.runs, blankRun()] }) })}>新增可獨立樣式文字</Button>{current.type === "bullet" ? <Button type="button" variant="ghost" disabled={current.items.length <= 1} onClick={() => update({ body: (value.body ?? []).map((b, index) => index === bi && b.type === "bullet" ? { ...b, items: b.items.filter((_, itemIndex) => itemIndex !== ii) } : b) })}>移除條列項目</Button> : null}</div>)}
      {current.type === "bullet" ? <Button type="button" variant="outline" onClick={() => update({ body: (value.body ?? []).map((b, index) => index === bi && b.type === "bullet" ? { ...b, items: [...b.items, [blankRun()]] } : b) })}>新增條列項目</Button> : null}
    </div>)}
    <SettingField label="公告圖片（選填）" description="保留單張 JPG、PNG 或 WebP 上傳，單檔不超過 10MB。"><ImageUpload value={value.imageUrl ? [value.imageUrl] : []} onChange={urls => update({ imageUrl: urls[0] ?? "" })} maxFiles={1} label="公告圖片" /></SettingField>
    <SettingField label="圖片替代描述 alt"><Input value={value.imageAlt ?? ""} onChange={event => update({ imageAlt: event.target.value })} maxLength={200} /></SettingField>
    <SettingField label="圖片說明 caption"><Textarea value={value.imageCaption ?? ""} onChange={event => update({ imageCaption: event.target.value })} maxLength={300} rows={2} /></SettingField>
    <SettingField label="圖片無法載入時的完整文字備援" description="有圖片時必填，請確保必要訊息可用文字閱讀。"><Textarea value={value.imageFallbackText ?? ""} onChange={event => update({ imageFallbackText: event.target.value })} maxLength={500} rows={2} /></SettingField>
    <SettingField label="公告色調"><select aria-label="公告色調" value={value.color} onChange={event => update({ color: event.target.value as HomeAnnouncementSetting["color"] })} className="rounded border p-2"><option value="info">資訊</option><option value="warning">重要提醒</option><option value="success">成功</option><option value="error">緊急</option></select></SettingField>
    <p className="text-sm">文字長度：{value.text.length + (value.summary?.length ?? 0) + (value.imageAlt?.length ?? 0)} / 2,500</p>
    {validation ? <p role="alert" className="text-sm text-red-700">{validation}</p> : null}
    <div><p className="mb-2 font-semibold">App 大小即時預覽</p><div className="max-w-[390px] rounded-2xl border bg-[#FFFDF3] p-4">{preview ? <HomeAnnouncementContent announcement={preview} /> : <p className="text-sm">請完善內容後查看預覽。</p>}</div></div>
  </div>;
}
