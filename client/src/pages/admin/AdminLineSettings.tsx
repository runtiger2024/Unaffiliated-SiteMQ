import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import {
  MessageCircle, Save, Loader2, ExternalLink, Shield, Key, Hash, Bell, BellOff,
  Clock, CheckCircle2, XCircle, MinusCircle, History, Settings2, RefreshCw, Send,
  Plus, Trash2, Users, Eye, AlertTriangle, FileText, Edit3, RotateCcw,
} from "lucide-react";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { PaginationBar } from "@/components/StatusBadge";
import { BROADCAST_STATUS_MAP } from "@/lib/statusMaps";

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
      { key: "claim_request_admin", label: "無主包裹認領申請", description: "客戶認領無主包裹時通知管理員審核" },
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
  new_shipment_admin: true,
  topup_request_admin: true,
  payment_proof_admin: true,
  claim_request_admin: true,
};

const LOG_STATUS_CONFIG: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  sent: { label: "發送成功", icon: CheckCircle2, color: "text-green-600" },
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
  claim_request_admin: "無主包裹認領（管理員）",
};

export default function AdminLineSettings() {
  return <AdminDashboardLayout><LineSettingsContent /></AdminDashboardLayout>;
}

function LineSettingsContent() {
  const [activeTab, setActiveTab] = useState("settings");
  const [values, setValues] = useState<Record<string, string>>({});
  const [pushSettings, setPushSettings] = useState<Record<string, boolean>>(DEFAULT_PUSH_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [savingPush, setSavingPush] = useState(false);
  // Overdue scheduler settings
  const [overdueAutoEnabled, setOverdueAutoEnabled] = useState(false);
  const [overdueDays, setOverdueDays] = useState("3");
  const [savingScheduler, setSavingScheduler] = useState(false);
  // Push logs
  const [logPage, setLogPage] = useState(1);
  const [logStatusFilter, setLogStatusFilter] = useState<string | undefined>(undefined);
  const [logEventFilter, setLogEventFilter] = useState<string | undefined>(undefined);

  const utils = trpc.useUtils();

  const settingsQueries = LINE_SETTINGS.map(s =>
    trpc.admin.settings.get.useQuery({ key: s.key })
  );
  const pushSettingsQuery = trpc.admin.settings.get.useQuery({ key: "line_push_settings" });
  const overdueAutoQuery = trpc.admin.settings.get.useQuery({ key: "overdue_reminder_auto" });
  const overdueDaysQuery = trpc.admin.settings.get.useQuery({ key: "overdue_reminder_days" });

  const { data: logsData, isLoading: logsLoading, refetch: refetchLogs } = trpc.admin.linePushLogs.list.useQuery(
    { page: logPage, limit: 50, status: logStatusFilter, event: logEventFilter },
    { enabled: activeTab === "logs" }
  );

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
      setOverdueAutoEnabled(overdueAutoQuery.data?.value === "true" || overdueAutoQuery.data?.value === true);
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
    onSuccess: () => { toast.success("設定已儲存"); },
    onError: (e) => toast.error(e.message),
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
    onSuccess: (data) => {
      if (data.success) {
        toast.success("測試推播已發送！請檢查您的 LINE 訊息。");
        setShowTestInput(false);
        setTestLineUserId("");
      } else {
        toast.error("發送失敗，請檢查 Channel Access Token 設定。");
      }
    },
    onError: (e) => toast.error(e.message),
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
          <TabsTrigger value="templates" className="gap-1.5"><FileText className="h-4 w-4" />推播內容</TabsTrigger>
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
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <History className="h-5 w-5 text-purple-500" />
                    推播記錄
                  </CardTitle>
                  <CardDescription>顯示最近的 LINE 推播發送記錄，包含成功、失敗和被開關停用的記錄。</CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={() => refetchLogs()} disabled={logsLoading}>
                  <RefreshCw className={`h-4 w-4 mr-1 ${logsLoading ? "animate-spin" : ""}`} /> 重新整理
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {/* Filters */}
              <div className="flex gap-3 mb-4">
                <div className="flex gap-1.5">
                  {[undefined, "sent", "failed", "disabled"].map((s) => (
                    <Button
                      key={s ?? "all"}
                      variant={logStatusFilter === s ? "default" : "outline"}
                      size="sm"
                      onClick={() => { setLogStatusFilter(s); setLogPage(1); }}
                    >
                      {s === undefined ? "全部" : s === "sent" ? "成功" : s === "failed" ? "失敗" : "已停用"}
                    </Button>
                  ))}
                </div>
                <select
                  className="text-sm border rounded-md px-2 py-1 bg-background"
                  value={logEventFilter ?? ""}
                  onChange={(e) => { setLogEventFilter(e.target.value || undefined); setLogPage(1); }}
                >
                  <option value="">全部事件</option>
                  {Object.entries(EVENT_LABEL_MAP).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>

              {logsLoading ? (
                <div className="flex items-center justify-center py-8 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" /> 載入記錄中...
                </div>
              ) : !logsData?.data?.length ? (
                <div className="text-center py-8 text-muted-foreground">
                  {logStatusFilter || logEventFilter ? "沒有符合條件的記錄" : "尚無推播記錄"}
                </div>
              ) : (
                <div className="space-y-2">
                  {logsData.data.map((log: any) => {
                    const statusCfg = LOG_STATUS_CONFIG[log.status] ?? LOG_STATUS_CONFIG.failed;
                    const StatusIcon = statusCfg.icon;
                    return (
                      <div key={log.id} className="flex items-start gap-3 p-3 border rounded-lg hover:bg-muted/20 transition-colors">
                        <StatusIcon className={`h-4 w-4 mt-0.5 flex-shrink-0 ${statusCfg.color}`} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="outline" className="text-xs">
                              {EVENT_LABEL_MAP[log.event] ?? log.event}
                            </Badge>
                            <span className={`text-xs font-medium ${statusCfg.color}`}>{statusCfg.label}</span>
                            <span className="text-xs text-muted-foreground ml-auto">
                              {new Date(log.createdAt).toLocaleString("zh-TW")}
                            </span>
                          </div>
                          {log.message && (
                            <p className="text-xs text-muted-foreground mt-1 truncate">{log.message}</p>
                          )}
                          {log.errorMessage && (
                            <p className="text-xs text-red-500 mt-1 truncate">{log.errorMessage}</p>
                          )}
                          {log.lineUserId && (
                            <p className="text-xs text-muted-foreground mt-0.5">LINE ID: {log.lineUserId.slice(0, 12)}...</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {/* Pagination */}
                  <div className="pt-4 border-t">
                    <PaginationBar page={logPage} total={logsData.total} limit={50} onPageChange={setLogPage} />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        {/* ── Tab 5: Broadcast ── */}
        <TabsContent value="broadcast" className="mt-4">
          <BroadcastTabContent />
        </TabsContent>
        {/* ── Tab 6: Push Templates ── */}
        <TabsContent value="templates" className="mt-4">
          <PushTemplatesTabContent />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function BroadcastTabContent() {
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [showDetail, setShowDetail] = useState<number | null>(null);
  const [confirmSend, setConfirmSend] = useState<{ id: number; title: string; message: string; targetType: string; targetFilter?: any } | null>(null);
  const utils = trpc.useUtils();

  const { data, isLoading } = trpc.admin.lineBroadcast.list.useQuery({ page, limit: 20 });
  const linkedUsers = trpc.admin.lineBroadcast.linkedUsers.useQuery();

  const deleteMutation = trpc.admin.lineBroadcast.delete.useMutation({
    onSuccess: () => { toast.success("已刪除"); utils.admin.lineBroadcast.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const sendMutation = trpc.admin.lineBroadcast.send.useMutation({
    onSuccess: (r) => {
      toast.success(`推播完成：成功 ${r.sentCount}，失敗 ${r.failedCount}`);
      utils.admin.lineBroadcast.list.invalidate();
      setConfirmSend(null);
    },
    onError: (e) => { toast.error(e.message); setConfirmSend(null); },
  });

  const estimatedRecipients = (() => {
    if (!confirmSend || !linkedUsers.data) return 0;
    if (confirmSend.targetType === "all") return linkedUsers.data.length;
    if (confirmSend.targetType === "level" && confirmSend.targetFilter?.level) {
      return linkedUsers.data.filter((u: any) => u.level === confirmSend.targetFilter.level).length;
    }
    return 0;
  })();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-muted-foreground">向已綁定 LINE 的會員群發推播訊息</p>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="outline" className="gap-1">
            <Users className="h-3.5 w-3.5" />
            已綁定 LINE：{linkedUsers.data?.length ?? 0} 人
          </Badge>
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4 mr-1" /> 新增推播
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-[#06C755]" />
            推播紀錄
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mr-2" /> 載入中...
            </div>
          ) : !data?.data?.length ? (
            <div className="text-center py-8 text-muted-foreground">
              尚無推播紀錄，點擊「新增推播」建立第一則推播訊息。
            </div>
          ) : (
            <div className="space-y-3">
              {data.data.map((b: any) => {
                const status = BROADCAST_STATUS_MAP[b.status] ?? BROADCAST_STATUS_MAP.draft;
                return (
                  <div key={b.id} className="flex items-center gap-4 p-4 border rounded-lg hover:bg-muted/30 transition-colors">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium truncate">{b.title}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${status.color}`}>{status.label}</span>
                      </div>
                      <p className="text-sm text-muted-foreground truncate">{b.message}</p>
                      <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                        <span>目標：{b.targetType === "all" ? "全部會員" : b.targetType === "level" ? `等級 ${b.targetFilter?.level}` : "指定會員"}</span>
                        {b.sentAt && <span>發送時間：{new Date(b.sentAt).toLocaleString("zh-TW")}</span>}
                        {b.sentCount > 0 && <span>成功 {b.sentCount} / 失敗 {b.failedCount}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <Button variant="ghost" size="icon" onClick={() => setShowDetail(b.id)} title="查看">
                        <Eye className="h-4 w-4" />
                      </Button>
                      {b.status === "draft" && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setConfirmSend({ id: b.id, title: b.title, message: b.message, targetType: b.targetType, targetFilter: b.targetFilter })}
                            disabled={sendMutation.isPending}
                            className="gap-1"
                          >
                            <Send className="h-3.5 w-3.5" /> 發送
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => { if (confirm("確定刪除此推播？")) deleteMutation.mutate({ id: b.id }); }}
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              <PaginationBar page={page} total={data.total} limit={20} onPageChange={setPage} />
            </div>
          )}
        </CardContent>
      </Card>

      {showCreate && (
        <BroadcastCreateDialog
          onClose={() => setShowCreate(false)}
          onCreated={() => { setShowCreate(false); utils.admin.lineBroadcast.list.invalidate(); }}
        />
      )}

      {showDetail && (
        <BroadcastDetailDialog id={showDetail} onClose={() => setShowDetail(null)} />
      )}

      {confirmSend && (
        <Dialog open onOpenChange={() => setConfirmSend(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-500" />
                確認發送推播
              </DialogTitle>
              <DialogDescription>此操作無法撤銷，請確認以下資訊後再發送。</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-lg p-4 space-y-3">
                <div>
                  <p className="text-xs text-muted-foreground mb-1">推播標題</p>
                  <p className="font-medium">{confirmSend.title}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">訊息內容</p>
                  <p className="text-sm whitespace-pre-wrap line-clamp-4">{confirmSend.message}</p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t">
                  <div>
                    <p className="text-xs text-muted-foreground">發送對象</p>
                    <p className="text-sm font-medium">
                      {confirmSend.targetType === "all" ? "全部已綁定 LINE 會員" :
                       confirmSend.targetType === "level" ? `等級 ${confirmSend.targetFilter?.level} 會員` : "指定會員"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-muted-foreground">預計發送人數</p>
                    <p className="text-2xl font-bold text-[#06C755]">{estimatedRecipients}</p>
                  </div>
                </div>
              </div>
              {estimatedRecipients === 0 && (
                <div className="flex items-center gap-2 text-amber-600 text-sm bg-amber-50 rounded-lg p-3">
                  <AlertTriangle className="h-4 w-4 flex-shrink-0" />
                  <span>目前沒有符合條件的已綁定 LINE 會員，發送後不會有人收到訊息。</span>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirmSend(null)}>取消</Button>
              <Button
                onClick={() => sendMutation.mutate({ id: confirmSend.id })}
                disabled={sendMutation.isPending}
                className="bg-[#06C755] hover:bg-[#05b34a] text-white"
              >
                {sendMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Send className="h-4 w-4 mr-1" />}
                確認發送 ({estimatedRecipients} 人)
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function BroadcastCreateDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({
    title: "",
    message: "",
    imageUrl: "",
    targetType: "all" as "all" | "specific" | "level",
    targetFilter: {} as any,
  });

  const createMutation = trpc.admin.lineBroadcast.create.useMutation({
    onSuccess: () => { toast.success("推播已建立（草稿）"); onCreated(); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>新增 LINE 推播</DialogTitle>
          <DialogDescription>建立後為草稿狀態，確認內容後再手動發送。</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>標題</Label>
            <Input value={form.title} onChange={(e) => setForm(f => ({ ...f, title: e.target.value }))} placeholder="推播標題" />
          </div>
          <div>
            <Label>訊息內容</Label>
            <Textarea value={form.message} onChange={(e) => setForm(f => ({ ...f, message: e.target.value }))} placeholder="推播訊息內容..." rows={4} />
          </div>
          <div>
            <Label>圖片 URL（選填）</Label>
            <Input value={form.imageUrl} onChange={(e) => setForm(f => ({ ...f, imageUrl: e.target.value }))} placeholder="https://..." />
          </div>
          <div>
            <Label>發送對象</Label>
            <Select value={form.targetType} onValueChange={(v: any) => setForm(f => ({ ...f, targetType: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部已綁定 LINE 會員</SelectItem>
                <SelectItem value="level">依會員等級</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {form.targetType === "level" && (
            <div>
              <Label>會員等級</Label>
              <Select value={form.targetFilter?.level ?? ""} onValueChange={(v) => setForm(f => ({ ...f, targetFilter: { level: v } }))}>
                <SelectTrigger><SelectValue placeholder="選擇等級" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="NORMAL">一般會員</SelectItem>
                  <SelectItem value="VIP">VIP</SelectItem>
                  <SelectItem value="SVIP">SVIP</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>取消</Button>
          <Button
            onClick={() => createMutation.mutate({
              ...form,
              imageUrl: form.imageUrl || undefined,
              targetFilter: form.targetType !== "all" ? form.targetFilter : undefined,
            })}
            disabled={!form.title || !form.message || createMutation.isPending}
          >
            {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
            建立草稿
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BroadcastDetailDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { data, isLoading } = trpc.admin.lineBroadcast.getById.useQuery({ id });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>推播詳情</DialogTitle>
        </DialogHeader>
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : data ? (
          <div className="space-y-4">
            <div>
              <Label className="text-muted-foreground text-xs">標題</Label>
              <p className="font-medium">{data.title}</p>
            </div>
            <div>
              <Label className="text-muted-foreground text-xs">訊息內容</Label>
              <p className="text-sm whitespace-pre-wrap bg-muted/50 rounded-lg p-3">{data.message}</p>
            </div>
            {data.imageUrl && (
              <div>
                <Label className="text-muted-foreground text-xs">圖片</Label>
                <img src={data.imageUrl} alt="" className="max-w-full h-auto rounded-lg mt-1" />
              </div>
            )}
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <Label className="text-muted-foreground text-xs">狀態</Label>
                <p>{BROADCAST_STATUS_MAP[data.status]?.label ?? data.status}</p>
              </div>
              <div>
                <Label className="text-muted-foreground text-xs">發送對象</Label>
                <p>{data.targetType === "all" ? "全部會員" : data.targetType === "level" ? `等級 ${data.targetFilter?.level}` : "指定會員"}</p>
              </div>
              {data.sentAt && (
                <div>
                  <Label className="text-muted-foreground text-xs">發送時間</Label>
                  <p>{new Date(data.sentAt).toLocaleString("zh-TW")}</p>
                </div>
              )}
              {data.sentCount > 0 && (
                <div>
                  <Label className="text-muted-foreground text-xs">發送結果</Label>
                  <p>成功 {data.sentCount} / 失敗 {data.failedCount}</p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <p className="text-muted-foreground">找不到推播資料</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>關閉</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── All push events with their default templates ───
const ALL_PUSH_EVENTS: { event: string; label: string; defaultTitle: string; defaultBody: string; isAdminTarget: boolean }[] = [
  // Customer events
  { event: "status_pending", label: "集運單已審核", defaultTitle: "【小跑豬家具專線】集運單審核通過", defaultBody: "您的集運單 {shipmentNo} 已審核通過，請登入系統查看詳情。", isAdminTarget: false },
  { event: "status_processing", label: "集運單已裝櫃", defaultTitle: "【小跑豬家具專線】集運單已裝櫃", defaultBody: "您的集運單 {shipmentNo} 已裝櫃，正在運輸中，請耐心等候。", isAdminTarget: false },
  { event: "status_shipped", label: "集運單派送中", defaultTitle: "【小跑豬家具專線】集運單派送中", defaultBody: "您的集運單 {shipmentNo} 已出貨，正在派送，請準備收貨。", isAdminTarget: false },
  { event: "status_delivered", label: "集運單已送達", defaultTitle: "【小跑豬家具專線】集運單已送達", defaultBody: "您的集運單 {shipmentNo} 已送達，請確認收貨並登入系統確認。", isAdminTarget: false },
  { event: "status_cancelled", label: "集運單已取消", defaultTitle: "【小跑豬家具專線】集運單已取消", defaultBody: "您的集運單 {shipmentNo} 已取消，如有疑問請聯繫客服。", isAdminTarget: false },
  { event: "status_returned", label: "集運單已退回", defaultTitle: "【小跑豬家具專線】集運單審核不通過", defaultBody: "您的集運單 {shipmentNo} 審核不通過已退回，請登入系統查看原因。", isAdminTarget: false },
  { event: "status_pending_payment", label: "集運單待付款", defaultTitle: "【小跑豬家具專線】集運單待付款", defaultBody: "您的集運單 {shipmentNo} 已建立，費用 NT${fee}，請登入系統完成付款。", isAdminTarget: false },
  { event: "status_awaiting_review", label: "付款審核中", defaultTitle: "【小跑豬家具專線】付款審核中", defaultBody: "您的集運單 {shipmentNo} 付款憑證已收到，正在審核，請耐心等候。", isAdminTarget: false },
  { event: "fee_adjusted", label: "費用調整通知", defaultTitle: "【小跑豬家具專線】集運單費用調整通知", defaultBody: "您的集運單 {shipmentNo} 費用已調整，原始費用 NT${oldFee}，調整後費用 NT${newFee}，請登入系統查看詳情。", isAdminTarget: false },
  { event: "deposit_approved", label: "儲值審核通過", defaultTitle: "【小跑豬家具專線】儲值審核通過", defaultBody: "您的儲值申請 NT${amount} 已審核通過，款項已入帳，請登入系統查看。", isAdminTarget: false },
  { event: "deposit_rejected", label: "儲值審核拒絕", defaultTitle: "【小跑豬家具專線】儲值審核拒絕", defaultBody: "您的儲值申請 NT${amount} 審核未通過，原因：{reason}，請聯繫客服。", isAdminTarget: false },
  { event: "overdue_reminder", label: "逾期付款提醒", defaultTitle: "【小跑豬家具專線】逾期付款提醒", defaultBody: "您有集運單 {shipmentNo} 已逾期 {days} 天未付款，請儘速完成付款，以免影響您的集運服務。", isAdminTarget: false },
  // Admin events
  { event: "new_shipment_admin", label: "新集運單（管理員）", defaultTitle: "【管理通知】新集運單建立", defaultBody: "客戶 {customerName} 建立了新集運單 {shipmentNo}，費用 NT${fee}，請登入後台審核。", isAdminTarget: true },
  { event: "topup_request_admin", label: "新儲值申請（管理員）", defaultTitle: "【管理通知】新儲值申請", defaultBody: "客戶 {customerName} 提交了儲值申請 NT${amount}，請登入後台審核。", isAdminTarget: true },
  { event: "payment_proof_admin", label: "新付款憑證（管理員）", defaultTitle: "【管理通知】新付款憑證上傳", defaultBody: "客戶 {customerName} 上傳了集運單 {shipmentNo} 的付款憑證，請登入後台審核。", isAdminTarget: true },
  { event: "claim_request_admin", label: "無主包裹認領（管理員）", defaultTitle: "【管理通知】無主包裹認領申請", defaultBody: "客戶 {customerName} 認領了無主包裹 {trackingNo}，請登入後台審核計費類型。", isAdminTarget: true },
];

function PushTemplatesTabContent() {
  const utils = trpc.useUtils();
  const { data: templates, isLoading } = trpc.admin.pushTemplates.list.useQuery();
  const [editingEvent, setEditingEvent] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{ title: string; body: string }>({ title: "", body: "" });

  const upsertMutation = trpc.admin.pushTemplates.upsert.useMutation({
    onSuccess: () => {
      toast.success("推播模板已儲存");
      utils.admin.pushTemplates.list.invalidate();
      setEditingEvent(null);
    },
    onError: (e) => toast.error(e.message),
  });

  const getTemplate = (event: string) => {
    return (templates as any[] | undefined)?.find((t: any) => t.event === event);
  };

  const startEdit = (eventDef: typeof ALL_PUSH_EVENTS[0]) => {
    const existing = getTemplate(eventDef.event);
    setEditForm({
      title: existing?.title ?? eventDef.defaultTitle,
      body: existing?.body ?? eventDef.defaultBody,
    });
    setEditingEvent(eventDef.event);
  };

  const handleSave = (eventDef: typeof ALL_PUSH_EVENTS[0]) => {
    upsertMutation.mutate({
      event: eventDef.event,
      title: editForm.title,
      body: editForm.body,
      isAdminTarget: eventDef.isAdminTarget,
      isEnabled: true,
    });
  };

  const handleReset = (eventDef: typeof ALL_PUSH_EVENTS[0]) => {
    setEditForm({ title: eventDef.defaultTitle, body: eventDef.defaultBody });
  };

  const customerEvents = ALL_PUSH_EVENTS.filter(e => !e.isAdminTarget);
  const adminEvents = ALL_PUSH_EVENTS.filter(e => e.isAdminTarget);

  const renderEventGroup = (title: string, description: string, events: typeof ALL_PUSH_EVENTS, accentColor: string) => (
    <Card className={`border-${accentColor}/20`}>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {events.map((eventDef) => {
          const existing = getTemplate(eventDef.event);
          const isCustomized = !!existing;
          const isEditing = editingEvent === eventDef.event;
          return (
            <div key={eventDef.event} className="border rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm">{eventDef.label}</span>
                  {isCustomized ? (
                    <Badge variant="secondary" className="text-xs">已自訂</Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs text-muted-foreground">使用預設</Badge>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => isEditing ? setEditingEvent(null) : startEdit(eventDef)}
                  className="h-7 px-2 text-xs"
                >
                  {isEditing ? "收起" : <><Edit3 className="w-3 h-3 mr-1" />編輯</>}
                </Button>
              </div>
              {!isEditing && (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium">標題：</span>{existing?.title ?? eventDef.defaultTitle}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium">內容：</span>{existing?.body ?? eventDef.defaultBody}
                  </p>
                </div>
              )}
              {isEditing && (
                <div className="space-y-3 pt-2 border-t">
                  <div className="space-y-1">
                    <Label className="text-xs">推播標題</Label>
                    <Input
                      value={editForm.title}
                      onChange={(e) => setEditForm(f => ({ ...f, title: e.target.value }))}
                      placeholder="推播標題"
                      className="text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">推播內容</Label>
                    <Textarea
                      value={editForm.body}
                      onChange={(e) => setEditForm(f => ({ ...f, body: e.target.value }))}
                      placeholder="推播內容（可使用 {shipmentNo}、{customerName} 等變數）"
                      rows={3}
                      className="text-sm"
                    />
                    <p className="text-xs text-muted-foreground">
                      可用變數：{'{shipmentNo}'} 集運單號、{'{customerName}'} 客戶姓名、{'{fee}'} 費用、{'{amount}'} 金額、{'{reason}'} 原因、{'{days}'} 天數
                    </p>
                  </div>
                  <div className="flex justify-between items-center">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleReset(eventDef)}
                      className="text-xs text-muted-foreground"
                    >
                      <RotateCcw className="w-3 h-3 mr-1" />還原預設
                    </Button>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => setEditingEvent(null)} className="text-xs">取消</Button>
                      <Button
                        size="sm"
                        onClick={() => handleSave(eventDef)}
                        disabled={!editForm.title.trim() || !editForm.body.trim() || upsertMutation.isPending}
                        className="text-xs"
                      >
                        {upsertMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Save className="w-3 h-3 mr-1" />}
                        儲存
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="border-blue-200 bg-blue-50/30">
        <CardContent className="pt-4 pb-3">
          <div className="flex items-start gap-2">
            <FileText className="w-4 h-4 text-blue-600 mt-0.5 flex-shrink-0" />
            <div className="text-sm text-blue-800">
              <p className="font-medium">推播內容管理</p>
              <p className="text-xs mt-0.5 text-blue-700">在此自訂每個推播事件的標題和訊息內容。未自訂的事件將使用系統預設模板。儲存後，下次觸發該事件時即套用新內容。</p>
            </div>
          </div>
        </CardContent>
      </Card>
      {renderEventGroup(
        "客戶通知模板",
        "推播給已綁定 LINE 客戶的訊息模板",
        customerEvents,
        "green-500"
      )}
      {renderEventGroup(
        "管理員通知模板",
        "推播給已綁定 LINE 管理員的訊息模板",
        adminEvents,
        "blue-500"
      )}
    </div>
  );
}
