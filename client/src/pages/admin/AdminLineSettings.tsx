import { useWACurrent } from "./v402WA/core";
import { WAPageScope } from "./v402WA/PageScope";
import { LineDiagnosticsPanel } from "./v402WA/LineDiagnosticsPanel";
import { useWARead, useWASession } from "./v402WA/core";
import { RecoverableSection } from "@/components/RecoverableSection";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { lineSettingsTabFromHash } from "@/lib/adminLineSettingsTab";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  MessageCircle, Save, Loader2, ExternalLink, Shield, Key, Hash, Bell, BellOff,
  Clock, CheckCircle2, XCircle, MinusCircle, History, Settings2, RefreshCw, Send, Users,
} from "lucide-react";
import { useState, useEffect } from "react";
import { toast } from "sonner";

const LINE_SETTINGS = [
  { key: "line_channel_id", label: "LINE Login Channel ID", icon: Hash, description: "LINE Login 的 Channel ID，用於用戶綁定 LINE 帳號", placeholder: "例：1234567890" },
  { key: "line_channel_secret", label: "LINE Login Channel Secret", icon: Key, description: "LINE Login 的 Channel Secret", placeholder: "例：abcdef1234567890abcdef1234567890", sensitive: true },
  { key: "line_channel_access_token", label: "LINE Messaging API Channel Access Token", icon: Shield, description: "LINE Messaging API 的 Channel Access Token，用於推播訊息", placeholder: "長效 Token", sensitive: true },
];

const PUSH_EVENT_GROUPS = [
  {
    group: "集運單狀態變更",
    description: "當集運單狀態更新時，推播通知給已綁定 LINE 的客戶",
    events: [
      { key: "status_pending", label: "已審核", description: "集運單審核通過" },
      { key: "status_processing", label: "已裝櫃", description: "集運單已裝櫃，正在運輸中" },
      { key: "status_shipped", label: "派送中", description: "集運單已出貨，正在派送" },
      { key: "status_delivered", label: "已送達", description: "集運單已送達，請確認收貨" },
      { key: "status_cancelled", label: "已取消", description: "集運單已取消" },
      { key: "status_returned", label: "已退回", description: "集運單審核不通過，已退回" },
      { key: "status_pending_payment", label: "待付款", description: "集運單建立，等待付款" },
      { key: "status_awaiting_review", label: "付款審核中", description: "付款憑證已收到，正在審核" },
    ],
  },
  {
    group: "費用與儲値",
    description: "費用調整及儲値相關通知",
    events: [
      { key: "fee_adjusted", label: "集運單費用調整", description: "管理員調整集運單費用時通知客戶" },
      { key: "deposit_approved", label: "儲値審核通過", description: "儲値申請審核通過時通知客戶" },
      { key: "deposit_rejected", label: "儲値審核拒絕", description: "儲値申請審核拒絕時通知客戶" },
    ],
  },
  {
    group: "包裹入庫通知",
    description: "包裹入庫相關通知",
    events: [
      { key: "package_received", label: "包裹入庫通知", description: "包裹入庫時通知客戶" },
      { key: "claim_review_approved", label: "認領審核通過", description: "管理員審核通過客戶的包裹認領申請" },
      { key: "claim_review_rejected", label: "認領審核拒絕", description: "管理員拒絕客戶的包裹認領申請" },
    ],
  },
  {
    group: "星星老闆資格通知",
    description: "人工核准完成後，通知已綁定 LINE 的申請會員；與管理員待審提醒分開控制",
    events: [
      { key: "agent_subscription_approved", label: "星星老闆資格已核准", description: "銀行轉帳或積分續年申請核准後通知會員資格期間，不會自動續扣" },
    ],
  },
  {
    group: "自動提醒",
    description: "系統自動排程發送的提醒通知",
    events: [
      { key: "overdue_reminder", label: "逆期付款提醒", description: "系統每日自動提醒逆期未付款的客戶" },
    ],
  },
];

/** 管理員推播事件組 */
const ADMIN_PUSH_EVENT_GROUPS = [
  {
    group: "管理員通知",
    description: "當客戶執行以下操作時，自動推播通知給已綁定 LINE 的管理員",
    events: [
      { key: "new_shipment_admin", label: "新集運單建立", description: "客戶建立新集運單時通知管理員" },
      { key: "topup_request_admin", label: "新儲値申請", description: "客戶提交儲値申請時通知管理員審核" },
      { key: "payment_proof_admin", label: "新付款憑證上傳", description: "客戶上傳集運單付款憑證時通知管理員審核" },
      { key: "agent_application_admin", label: "星星老闆申請", description: "會員申請或續年星星老闆時通知管理員" },
      { key: "agent_payment_proof_admin", label: "星星老闆費用憑證", description: "會員上傳星星老闆年費轉帳憑證時通知管理員審核" },
      { key: "claim_request_admin", label: "無主包裹認領申請", description: "客戶認領無主包裹時通知管理員審核" },
      { key: "package_received_admin", label: "包裹入庫通知（管理員）", description: "包裹入庫時通知所有管理員" },
      { key: "package_pre_alert_admin", label: "客戶預報包裹（管理員）", description: "客戶預報包裹時通知管理員審核" },
    ],
  },
  {
    group: "家具訂單通知",
    description: "家具訂單狀態更新時通知客戶",
    events: [
      { key: "furniture_status", label: "家具訂單狀態更新", description: "管理員更新家具訂單狀態時通知客戶" },
    ],
  },
];

const DEFAULT_PUSH_SETTINGS: Record<string, boolean> = {
  status_pending: true,
  status_processing: true,
  status_shipped: true,
  status_delivered: true,
  status_cancelled: true,
  status_returned: true,
  status_pending_payment: true,
  status_awaiting_review: true,
  fee_adjusted: true,
  deposit_approved: true,
  deposit_rejected: true,
  overdue_reminder: true,
  furniture_status: true,
  new_shipment_admin: true,
  topup_request_admin: true,
  payment_proof_admin: true,
  agent_application_admin: false,
  agent_payment_proof_admin: false,
  agent_subscription_approved: true,
  claim_request_admin: true,
  package_received: true,
  package_received_admin: true,
  package_pre_alert_admin: true,
  claim_review_approved: true,
  claim_review_rejected: true,
};

const LOG_STATUS_CONFIG: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  sent: { label: "已送交 LINE（未確認送達／已讀）", icon: CheckCircle2, color: "text-green-600" },
  failed: { label: "發送失敗", icon: XCircle, color: "text-red-500" },
  disabled: { label: "已停用", icon: MinusCircle, color: "text-gray-400" },
};

const EVENT_LABEL_MAP: Record<string, string> = {
  status_pending: "已審核",
  status_processing: "已裝櫃",
  status_shipped: "派送中",
  status_delivered: "已送達",
  status_cancelled: "已取消",
  status_returned: "已退回",
  status_pending_payment: "待付款",
  status_awaiting_review: "付款審核中",
  fee_adjusted: "費用調整",
  deposit_approved: "儲値通過",
  deposit_rejected: "儲値拒絕",
  overdue_reminder: "逆期提醒",
  new_shipment_admin: "新集運單（管理員）",
  topup_request_admin: "新儲値申請（管理員）",
  payment_proof_admin: "新付款憑證（管理員）",
  agent_application_admin: "星星老闆申請（管理員）",
  agent_payment_proof_admin: "星星老闆費用憑證（管理員）",
  agent_subscription_approved: "星星老闆資格核准（客戶）",
  claim_request_admin: "無主包裹認領（管理員）",
  package_received: "包裹入庫通知",
  package_received_admin: "包裹入庫（管理員）",
  package_pre_alert_admin: "預報包裹（管理員）",
  furniture_status: "家具訂單狀態更新",
  claim_review_approved: "認領審核通過",
  claim_review_rejected: "認領審核拒絕",
};

export default function AdminLineSettings() {
  return <AdminDashboardLayout><WAPageScope><LineSettingsContent /></WAPageScope></AdminDashboardLayout>;
}

function LineSettingsContent() {
  const waCurrent = useWACurrent();
  const [activeTab, setActiveTab] = useState<string>(() => lineSettingsTabFromHash(
    typeof window === "undefined" ? "" : window.location.hash
  ));
  useEffect(() => {
    const onHashChange = () => setActiveTab(lineSettingsTabFromHash(window.location.hash));
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  const [values, setValues] = useState<Record<string, string>>({});
  const [pushSettings, setPushSettings] = useState<Record<string, boolean>>(DEFAULT_PUSH_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [savingPush, setSavingPush] = useState(false);
  // Overdue scheduler settings
  const [overdueAutoEnabled, setOverdueAutoEnabled] = useState(false);
  const [overdueDays, setOverdueDays] = useState("3");
  const [savingScheduler, setSavingScheduler] = useState(false);

  const utils = trpc.useUtils();

  const settingsQueries = LINE_SETTINGS.map(s =>
    trpc.admin.settings.get.useQuery({ key: s.key })
  );
  const pushSettingsQuery = trpc.admin.settings.get.useQuery({ key: "line_push_settings" });
  const overdueAutoQuery = trpc.admin.settings.get.useQuery({ key: "overdue_reminder_auto" });
  const overdueDaysQuery = trpc.admin.settings.get.useQuery({ key: "overdue_reminder_days" });

  useEffect(() => {
    const allLoaded = settingsQueries.every(q => !q.isLoading)
      && !pushSettingsQuery.isLoading
      && !overdueAutoQuery.isLoading
      && !overdueDaysQuery.isLoading;
    if (allLoaded) {
      const vals: Record<string, string> = {};
      LINE_SETTINGS.forEach((s, i) => { vals[s.key] = settingsQueries[i].data?.value ?? ""; });
      setValues(vals);
      if (pushSettingsQuery.data?.value) {
        try {
          const stored = typeof pushSettingsQuery.data.value === "string"
            ? JSON.parse(pushSettingsQuery.data.value)
            : pushSettingsQuery.data.value;
          setPushSettings({ ...DEFAULT_PUSH_SETTINGS, ...stored });
        } catch { setPushSettings(DEFAULT_PUSH_SETTINGS); }
      }
      setOverdueAutoEnabled(overdueAutoQuery.data?.value === true || overdueAutoQuery.data?.value === "true");
      setOverdueDays(overdueDaysQuery.data?.value ?? "3");
      setLoading(false);
    }
  }, [
    settingsQueries.map(q => q.isLoading).join(","),
    settingsQueries.map(q => q.data?.value).join(","),
    pushSettingsQuery.isLoading, pushSettingsQuery.data?.value,
    overdueAutoQuery.isLoading, overdueAutoQuery.data?.value,
    overdueDaysQuery.isLoading, overdueDaysQuery.data?.value,
  ]);

  const upsertMutation = trpc.admin.settings.upsert.useMutation({
    onSuccess: () => { if (!waCurrent()) return; toast.success("設定已儲存"); },
    onError: (e) => { if (waCurrent()) toast.error(e.message); },
  });

  const handleSave = async (key: string) => {
    await upsertMutation.mutateAsync({
      key, value: values[key] || "",
      category: "line", group: "LINE 整合", type: "string",
      description: LINE_SETTINGS.find(s => s.key === key)?.description,
    });
  };

  const handleSaveAll = async () => {
    for (const s of LINE_SETTINGS) {
      await upsertMutation.mutateAsync({
        key: s.key, value: values[s.key] || "",
        category: "line", group: "LINE 整合", type: "string", description: s.description,
      });
    }
    toast.success("所有 LINE 設定已儲存");
  };

  const handleTogglePush = (eventKey: string, enabled: boolean) => {
    setPushSettings(prev => ({ ...prev, [eventKey]: enabled }));
  };

  const handleToggleGroup = (groupEvents: { key: string }[], enabled: boolean) => {
    setPushSettings(prev => {
      const next = { ...prev };
      groupEvents.forEach(e => { next[e.key] = enabled; });
      return next;
    });
  };

  const handleSavePushSettings = async () => {
    setSavingPush(true);
    try {
      await upsertMutation.mutateAsync({
        key: "line_push_settings", value: pushSettings,
        category: "line", group: "LINE 推播設定", type: "json",
        description: "LINE 推播事件開關設定",
      });
      toast.success("推播設定已儲存");
    } finally { setSavingPush(false); }
  };

  const handleSaveScheduler = async () => {
    setSavingScheduler(true);
    try {
      await upsertMutation.mutateAsync({
        key: "overdue_reminder_auto", value: overdueAutoEnabled ? "true" : "false",
        category: "line", group: "LINE 排程設定", type: "boolean",
        description: "逾期付款提醒自動排程開關",
      });
      await upsertMutation.mutateAsync({
        key: "overdue_reminder_days", value: overdueDays,
        category: "line", group: "LINE 排程設定", type: "number",
        description: "逾期付款提醒天數",
      });
      toast.success("排程設定已儲存");
    } finally { setSavingScheduler(false); }
  };

  // Count only customer-facing events for the header display
  const customerEventKeys = PUSH_EVENT_GROUPS.flatMap(g => g.events.map(e => e.key));
  const enabledCount = customerEventKeys.filter(k => pushSettings[k]).length;
  const totalCount = customerEventKeys.length;
  // Count admin events
  const adminEventKeys = ADMIN_PUSH_EVENT_GROUPS.flatMap(g => g.events.map(e => e.key));
  const adminEnabledCount = adminEventKeys.filter(k => pushSettings[k]).length;
  const adminTotalCount = adminEventKeys.length;

  // 測試推播
  const [testLineUserId, setTestLineUserId] = useState("");
  const [showTestInput, setShowTestInput] = useState(false);
  const sendTestMutation = trpc.admin.lineBroadcast.sendTest.useMutation({
    onSuccess: (data) => { if (!waCurrent()) return;
      if (data.success) {
        toast.success("測試推播已發送！請檢查您的 LINE 訊息。");
        setShowTestInput(false);
        setTestLineUserId("");
      } else {
        toast.error("發送失敗，請檢查 Channel Access Token 設定。");
      }
    },
    onError: (e) => { if (waCurrent()) toast.error(e.message); },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">LINE 設定</h1>
        <p className="text-muted-foreground">設定 LINE Login 和 Messaging API 的金鑰，啟用 LINE 綁定和推播功能</p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="settings" className="gap-1.5"><Settings2 className="h-4 w-4" />API 金鑰設定</TabsTrigger>
          <TabsTrigger value="push" className="gap-1.5"><Bell className="h-4 w-4" />推播開關</TabsTrigger>
          <TabsTrigger value="scheduler" className="gap-1.5"><Clock className="h-4 w-4" />自動排程</TabsTrigger>
          <TabsTrigger value="logs" className="gap-1.5"><History className="h-4 w-4" />推播記錄</TabsTrigger>
          <TabsTrigger value="broadcast" className="gap-1.5"><Users className="h-4 w-4" />群發推播</TabsTrigger>
        </TabsList>

        {/* ── Tab 1: API Keys ── */}
        <TabsContent value="settings" className="mt-4">
          <Card className="border-[#06C755]/20">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageCircle className="h-5 w-5 text-[#06C755]" />
                LINE 開發者設定
              </CardTitle>
              <CardDescription>
                請前往{" "}
                <a href="https://developers.line.biz/console/" target="_blank" rel="noopener noreferrer" className="text-primary underline inline-flex items-center gap-1">
                  LINE Developers Console <ExternalLink className="h-3 w-3" />
                </a>{" "}
                取得以下設定值。您需要建立一個 LINE Login Channel 和一個 Messaging API Channel。
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex items-center justify-center py-8 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" /> 載入設定中...
                </div>
              ) : (
                <div className="space-y-6">
                  {LINE_SETTINGS.map((s) => (
                    <div key={s.key} className="space-y-2">
                      <div className="flex items-center gap-2">
                        <s.icon className="h-4 w-4 text-muted-foreground" />
                        <Label className="font-medium">{s.label}</Label>
                      </div>
                      <p className="text-xs text-muted-foreground">{s.description}</p>
                      <div className="flex gap-2">
                        <Input
                          type={s.sensitive ? "password" : "text"}
                          value={values[s.key] ?? ""}
                          onChange={(e) => setValues(v => ({ ...v, [s.key]: e.target.value }))}
                          placeholder={s.placeholder}
                          className="font-mono text-sm"
                        />
                        <Button variant="outline" size="sm" onClick={() => handleSave(s.key)} disabled={upsertMutation.isPending}>
                          <Save className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                  <div className="pt-4 border-t">
                    <Button onClick={handleSaveAll} disabled={upsertMutation.isPending}>
                      {upsertMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                      <Save className="h-4 w-4 mr-1" /> 儲存所有設定
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* 測試推播區塊 */}
          <Card className="mt-4 border-[#06C755]/20">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Send className="h-4 w-4 text-[#06C755]" />
                發送測試推播
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                發送一則測試訊息給指定的 LINE 用戶，確認推播格式與品牌 Logo 是否正確顯示。
              </p>
            </CardHeader>
            <CardContent>
              {!showTestInput ? (
                <Button
                  variant="outline"
                  className="border-[#06C755]/40 text-[#06C755] hover:bg-[#06C755]/10"
                  onClick={() => setShowTestInput(true)}
                >
                  <Send className="h-4 w-4 mr-2" />
                  發送測試推播
                </Button>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="test-line-user-id">測試對象的 LINE User ID</Label>
                    <p className="text-xs text-muted-foreground">
                      可在《會員管理》頁面查看會員的 LINE User ID，或輸入您自己的 LINE User ID。
                    </p>
                    <div className="flex gap-2">
                      <Input
                        id="test-line-user-id"
                        placeholder="U1234567890abcdef..."
                        value={testLineUserId}
                        onChange={(e) => setTestLineUserId(e.target.value)}
                        className="font-mono text-sm"
                      />
                      <Button
                        onClick={() => sendTestMutation.mutate({ lineUserId: testLineUserId.trim() })}
                        disabled={!testLineUserId.trim() || sendTestMutation.isPending}
                        className="bg-[#06C755] hover:bg-[#06C755]/90 text-white"
                      >
                        {sendTestMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      </Button>
                      <Button variant="ghost" onClick={() => { setShowTestInput(false); setTestLineUserId(""); }}>
                        取消
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="mt-4">
            <CardHeader><CardTitle className="text-lg">設定說明</CardTitle></CardHeader>
            <CardContent className="text-sm text-muted-foreground space-y-3">
              <div>
                <p className="font-medium text-foreground mb-1">1. LINE Login Channel</p>
                <p>用於會員綁定 LINE 帳號。在 LINE Developers Console 建立 LINE Login Channel，取得 Channel ID 和 Channel Secret。</p>
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">2. Messaging API Channel</p>
                <p>用於推播訊息給已綁定 LINE 的會員。在 LINE Developers Console 建立 Messaging API Channel，取得 Channel Access Token（長效）。</p>
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">3. Callback URL 設定</p>
                <p>在 LINE Login Channel 的設定中，將 Callback URL 設為：<code className="bg-muted px-1.5 py-0.5 rounded text-xs">{window.location.origin}/dashboard/profile</code></p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab 2: Push Toggles ── */}
        <TabsContent value="push" className="mt-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Bell className="h-5 w-5 text-amber-500" />
                    推播通知開關
                  </CardTitle>
                  <CardDescription className="mt-1">
                    控制哪些事件要推播 LINE 訊息。客戶通知已啟用 {enabledCount}/{totalCount} 項；管理員通知已啟用 {adminEnabledCount}/{adminTotalCount} 項。
                  </CardDescription>
                </div>
                <Button onClick={handleSavePushSettings} disabled={savingPush || upsertMutation.isPending} size="sm">
                  {savingPush ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
                  儲存開關設定
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex items-center justify-center py-8 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" /> 載入設定中...
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Customer push events */}
                  <div className="mb-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">客戶通知</p>
                  </div>
                  {PUSH_EVENT_GROUPS.map((group, gi) => {
                    const groupEnabled = group.events.every(e => pushSettings[e.key]);
                    const groupPartial = group.events.some(e => pushSettings[e.key]) && !groupEnabled;
                    return (
                      <div key={gi}>
                        <div className="flex items-center justify-between mb-3">
                          <div>
                            <p className="font-medium text-sm">{group.group}</p>
                            <p className="text-xs text-muted-foreground">{group.description}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground">
                              {groupPartial ? "部分啟用" : groupEnabled ? "全部啟用" : "全部停用"}
                            </span>
                            <Switch
                              checked={groupEnabled}
                              onCheckedChange={(v) => handleToggleGroup(group.events, v)}
                              className="data-[state=checked]:bg-[#06C755]"
                            />
                          </div>
                        </div>
                        <div className="space-y-2 pl-4 border-l-2 border-border">
                          {group.events.map((event) => (
                            <div key={event.key} className="flex items-center justify-between py-2">
                              <div className="flex items-center gap-2">
                                {pushSettings[event.key]
                                  ? <Bell className="h-3.5 w-3.5 text-[#06C755]" />
                                  : <BellOff className="h-3.5 w-3.5 text-muted-foreground" />}
                                <div>
                                  <p className="text-sm font-medium">{event.label}</p>
                                  <p className="text-xs text-muted-foreground">{event.description}</p>
                                </div>
                              </div>
                              <Switch
                                checked={pushSettings[event.key] ?? true}
                                onCheckedChange={(v) => handleTogglePush(event.key, v)}
                                className="data-[state=checked]:bg-[#06C755]"
                              />
                            </div>
                          ))}
                        </div>
                        {gi < PUSH_EVENT_GROUPS.length - 1 && <Separator className="mt-4" />}
                      </div>
                    );
                  })}
                  {/* Admin push events section */}
                  <Separator className="my-2" />
                  <div className="mt-4">
                    <div className="flex items-center gap-2 mb-3">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">管理員通知</p>
                      <span className="text-xs bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full">
                        已啟用 {adminEnabledCount}/{adminTotalCount}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mb-4">管理員推播會發送給所有已綁定 LINE 的管理員帳號（角色為 admin 的會員）</p>
                    {ADMIN_PUSH_EVENT_GROUPS.map((group, gi) => {
                      const groupEnabled = group.events.every(e => pushSettings[e.key]);
                      const groupPartial = group.events.some(e => pushSettings[e.key]) && !groupEnabled;
                      return (
                        <div key={gi}>
                          <div className="flex items-center justify-between mb-3">
                            <div>
                              <p className="font-medium text-sm">{group.group}</p>
                              <p className="text-xs text-muted-foreground">{group.description}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-muted-foreground">
                                {groupPartial ? "部分啟用" : groupEnabled ? "全部啟用" : "全部停用"}
                              </span>
                              <Switch
                                checked={groupEnabled}
                                onCheckedChange={(v) => handleToggleGroup(group.events, v)}
                                className="data-[state=checked]:bg-blue-500"
                              />
                            </div>
                          </div>
                          <div className="space-y-2 pl-4 border-l-2 border-blue-200 dark:border-blue-800">
                            {group.events.map((event) => (
                              <div key={event.key} className="flex items-center justify-between py-2">
                                <div className="flex items-center gap-2">
                                  {pushSettings[event.key]
                                    ? <Bell className="h-3.5 w-3.5 text-blue-500" />
                                    : <BellOff className="h-3.5 w-3.5 text-muted-foreground" />}
                                  <div>
                                    <p className="text-sm font-medium">{event.label}</p>
                                    <p className="text-xs text-muted-foreground">{event.description}</p>
                                  </div>
                                </div>
                                <Switch
                                  checked={pushSettings[event.key] ?? true}
                                  onCheckedChange={(v) => handleTogglePush(event.key, v)}
                                  className="data-[state=checked]:bg-blue-500"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex gap-2 pt-2 border-t">
                    <Button variant="outline" size="sm" onClick={() => {
                      const all: Record<string, boolean> = {};
                      Object.keys(DEFAULT_PUSH_SETTINGS).forEach(k => { all[k] = true; });
                      setPushSettings(all);
                    }}>全部啟用</Button>
                    <Button variant="outline" size="sm" onClick={() => {
                      const all: Record<string, boolean> = {};
                      Object.keys(DEFAULT_PUSH_SETTINGS).forEach(k => { all[k] = false; });
                      setPushSettings(all);
                    }}>全部停用</Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab 3: Scheduler ── */}
        <TabsContent value="scheduler" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-blue-500" />
                逾期付款提醒自動排程
              </CardTitle>
              <CardDescription>
                系統每天早上 09:00（台灣時間）自動檢查逾期未付款的集運單，並推播 LINE 提醒給已綁定 LINE 的客戶。
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex items-center justify-center py-8 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" /> 載入設定中...
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="flex items-center justify-between p-4 bg-muted/30 rounded-lg">
                    <div>
                      <p className="font-medium">啟用自動逾期提醒</p>
                      <p className="text-sm text-muted-foreground">每天 09:00 自動執行，推播給逾期未付款的客戶</p>
                    </div>
                    <Switch
                      checked={overdueAutoEnabled}
                      onCheckedChange={setOverdueAutoEnabled}
                      className="data-[state=checked]:bg-blue-500"
                    />
                  </div>

                  <div className={`space-y-2 ${!overdueAutoEnabled ? "opacity-50 pointer-events-none" : ""}`}>
                    <Label>逾期天數門檻</Label>
                    <p className="text-xs text-muted-foreground">集運單狀態為「待付款」超過幾天後才發送提醒</p>
                    <div className="flex items-center gap-3">
                      <Input
                        type="number"
                        min={1}
                        max={30}
                        value={overdueDays}
                        onChange={(e) => setOverdueDays(e.target.value)}
                        className="w-24"
                      />
                      <span className="text-sm text-muted-foreground">天</span>
                    </div>
                  </div>

                  <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-4 text-sm space-y-1">
                    <p className="font-medium text-blue-700 dark:text-blue-300">排程說明</p>
                    <p className="text-blue-600 dark:text-blue-400">• 每天台灣時間 09:00 自動執行一次</p>
                    <p className="text-blue-600 dark:text-blue-400">• 僅推播給已綁定 LINE 帳號的客戶</p>
                    <p className="text-blue-600 dark:text-blue-400">• 需同時啟用「推播開關」中的「逾期付款提醒」</p>
                    <p className="text-blue-600 dark:text-blue-400">• 推播記錄可在「推播記錄」Tab 查詢</p>
                  </div>

                  <div className="pt-2">
                    <Button onClick={handleSaveScheduler} disabled={savingScheduler}>
                      {savingScheduler ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
                      儲存排程設定
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab 4: Push Logs ── */}
        <TabsContent value="logs" className="mt-4">
          <Card><CardContent className="pt-4"><LineDiagnosticsPanel enabled={activeTab === 'logs'} /></CardContent></Card>
        </TabsContent>
        {/* ── Tab 5: Broadcast compatibility entry ── */}
        <TabsContent value="broadcast" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5 text-[#06C755]" />
                群發推播已集中管理
              </CardTitle>
              <CardDescription>
                為避免重複建立草稿或意外發送，LINE 群發的建立、審閱、發送與紀錄查詢僅在唯一入口處理。
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950/30">
                <div>
                  <p className="font-medium">此頁僅保留相容導向，不會在設定頁建立或發送群發。</p>
                  <p className="mt-1 text-muted-foreground">設定、事件開關、排程與推播診斷仍留在本頁。</p>
                </div>
                <a
                  href="/admin/line-broadcast"
                  className="inline-flex shrink-0 items-center rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground hover:bg-primary/90"
                >
                  前往 LINE 群發
                </a>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
