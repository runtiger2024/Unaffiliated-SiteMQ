import { UiText } from "@/components/UiText";
import { useWACurrent } from "./v402WA/core";
import { WAPageScope } from "./v402WA/PageScope";
import { LineDiagnosticsPanel } from "./v402WA/LineDiagnosticsPanel";
import { useWASession } from "./v402WA/core";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { lineSettingsTabFromHash } from "@/lib/adminLineSettingsTab";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AdminActionBar, AdminRuleHelp, useAdminLeaveGuard } from "@/components/admin/AdminWorkspaces";
import { LineSettingsWork, LineNotificationWork, isLineReminderDays, canSendLineTest } from "@/components/admin/workspace-30-notifications";
import {
  MessageCircle, Save, Loader2, ExternalLink, Shield, Key, Hash, Bell,
  Clock, Send, Users,
} from "lucide-react";
import { createContentSettingSaveController } from '@/lib/contentSettingSave';
import { lineNotificationGroups, readLinePushSettings, toggleCurrentLineEvents } from '@shared/lineNotificationEvents';
import { useState, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";

const LINE_SETTINGS = [
  { key: "line_channel_id", label: "LINE Login Channel ID", icon: Hash, description: "LINE Login 的 Channel ID，用於用戶綁定 LINE 帳號", placeholder: "例：1234567890" },
  { key: "line_channel_secret", label: "LINE Login Channel Secret", icon: Key, description: "LINE Login 的 Channel Secret", placeholder: "例：abcdef1234567890abcdef1234567890", sensitive: true },
  { key: "line_channel_access_token", label: "LINE Messaging API Channel Access Token", icon: Shield, description: "LINE Messaging API 的 Channel Access Token，用於推播訊息", placeholder: "長效 Token", sensitive: true },
];

const PUSH_EVENT_GROUPS = lineNotificationGroups(false);
const ADMIN_PUSH_EVENT_GROUPS = lineNotificationGroups(true);
const DEFAULT_PUSH_SETTINGS = toggleCurrentLineEvents({}, true);

export default function AdminLineSettings() {
  return <AdminDashboardLayout><WAPageScope><LineSettingsContent /></WAPageScope></AdminDashboardLayout>;
}

export function LineSettingsContent() {
  const waCurrent = useWACurrent();
  const scope = useWASession();
  const saveController = useMemo(() => createContentSettingSaveController(), [scope.epoch]);
  const [, redraw] = useState(0);
  const [saveMessage, setSaveMessage] = useState('');
  const [validPushSettings, setValidPushSettings] = useState(false);
  useEffect(() => () => saveController.invalidate(), [saveController]);
  const [activeTab, setActiveTab] = useState<string>(() => lineSettingsTabFromHash(
    typeof window === "undefined" ? "" : window.location.hash
  ));
  const [values, setValues] = useState<Record<string, string>>({});
  const [pushSettings, setPushSettings] = useState<Record<string, boolean>>(DEFAULT_PUSH_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [savingPush, setSavingPush] = useState(false);
  // Overdue scheduler settings
  const [overdueAutoEnabled, setOverdueAutoEnabled] = useState(false);
  const [overdueDays, setOverdueDays] = useState("3");
  const [savingScheduler, setSavingScheduler] = useState(false);

  const [baseline, setBaseline] = useState<Record<string, unknown>>({});
  const dirtyConnection = !loading && LINE_SETTINGS.some(setting => values[setting.key] !== baseline[setting.key]);
  const dirtyPush = !loading && JSON.stringify(pushSettings) !== JSON.stringify(baseline.line_push_settings);
  const dirtyScheduler = !loading && (overdueAutoEnabled !== baseline.overdue_reminder_auto || overdueDays !== baseline.overdue_reminder_days);
  const dirtyRef = useRef({ connection: false, push: false, scheduler: false });
  dirtyRef.current = { connection: dirtyConnection, push: dirtyPush, scheduler: dirtyScheduler };
  const [testResult, setTestResult] = useState<'idle' | 'sending' | 'sent' | 'failed' | 'unknown'>('idle');
  const canLeave = useAdminLeaveGuard(dirtyConnection || dirtyPush || dirtyScheduler, saveController.state !== 'idle' || testResult === 'sending' || testResult === 'unknown');
  useEffect(() => {
    const onHashChange = () => setActiveTab(lineSettingsTabFromHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('popstate', onHashChange);
    return () => { window.removeEventListener('hashchange', onHashChange); window.removeEventListener('popstate', onHashChange); };
  }, []);
  const selectWork = (value: string) => {
    setActiveTab(value);
    window.history.pushState(null, '', window.location.pathname + window.location.search + '#' + value);
  };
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
    if (allLoaded && [...settingsQueries, pushSettingsQuery, overdueAutoQuery, overdueDaysQuery].every(q => !q.isError && !q.isFetching && q.data !== undefined)) {
      setValidPushSettings(false);
      const vals: Record<string, string> = {};
      LINE_SETTINGS.forEach((s, i) => { vals[s.key] = settingsQueries[i].data?.value ?? ""; });
      if (!dirtyRef.current.connection) setValues(vals);
      try {
        const loadedPush = readLinePushSettings(pushSettingsQuery.data?.value);
        if (!dirtyRef.current.push) setPushSettings(loadedPush);
        setBaseline(previous => ({ ...previous, line_push_settings: loadedPush }));
        setValidPushSettings(true);
      } catch { setValidPushSettings(false); }
      const auto = overdueAutoQuery.data?.value === true || overdueAutoQuery.data?.value === "true";
      const days = String(overdueDaysQuery.data?.value ?? "3");
      if (!dirtyRef.current.scheduler) { setOverdueAutoEnabled(auto); setOverdueDays(days); }
      setBaseline(previous => ({ ...previous, ...vals, overdue_reminder_auto: auto, overdue_reminder_days: days }));
      setLoading(false);
    }
  }, [
    settingsQueries.map(q => q.isLoading).join(","),
    settingsQueries.map(q => q.data?.value).join(","),
    pushSettingsQuery.isLoading, pushSettingsQuery.isError, pushSettingsQuery.isFetching, pushSettingsQuery.data?.value,
    overdueAutoQuery.isLoading, overdueAutoQuery.isError, overdueAutoQuery.isFetching, overdueAutoQuery.data?.value,
    overdueDaysQuery.isLoading, overdueDaysQuery.isError, overdueDaysQuery.isFetching, overdueDaysQuery.data?.value,
  ]);

  const settingsReady = !loading && validPushSettings && waCurrent() && [...settingsQueries, pushSettingsQuery, overdueAutoQuery, overdueDaysQuery].every(q => !q.isLoading && !q.isError && !q.isFetching && q.data !== undefined);
  const upsertMutation = trpc.admin.settings.upsert.useMutation({
    retry: false,
    onSuccess: () => { if (!waCurrent()) return; toast.success("設定已儲存"); },
    onError: (e) => { if (waCurrent()) toast.error(e.message); },
  });

  const expectedSave = useRef<Record<string, unknown> | null>(null);
  const saveValues = async (values: Record<string, unknown>, category = 'line') => {
    if (settingsReady && saveController.state === 'idle' && saveController.isCurrent()) expectedSave.current = structuredClone(values);
    const pending = saveController.save(settingsReady, values, (key, value) => upsertMutation.mutateAsync({ key, value, category }));
    redraw(n => n + 1);
    const result = await pending;
    if (!waCurrent() || result === 'ignored') return;
    if (result === 'saved') setBaseline(previous => ({ ...previous, ...values, ...(Object.hasOwn(values, 'overdue_reminder_auto') ? { overdue_reminder_auto: values.overdue_reminder_auto === 'true' } : {}) }));
    setSaveMessage(result === 'saved' ? '設定已儲存。' : '尚未確認保存結果，請核對目前設定，勿重送。'); redraw(n => n + 1);
  };
  const confirmSettings = async () => {
    const confirmed = await saveController.confirm(async key => (await utils.client.admin.settings.get.query({ key }))?.value);
    if (!waCurrent()) return;
    if (confirmed && expectedSave.current) {
      const saved = expectedSave.current;
      setBaseline(previous => ({ ...previous, ...saved, ...(Object.hasOwn(saved, 'overdue_reminder_auto') ? { overdue_reminder_auto: saved.overdue_reminder_auto === 'true' } : {}) }));
    }
    setSaveMessage(confirmed ? '已核對目前設定與原送出內容相同。' : '目前設定尚未確認，請聯繫管理員核對；不得重送。'); redraw(n => n + 1);
  };
  const handleSave = async (key: string) => saveValues({ [key]: values[key] || '' });
  const handleSaveAll = async () => saveValues(Object.fromEntries(LINE_SETTINGS.map(setting => [setting.key, values[setting.key] || ''])));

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
    try { await saveValues({ line_push_settings: pushSettings }); } finally { if (waCurrent()) setSavingPush(false); }
  };
  const handleSaveScheduler = async () => {
    if (!isLineReminderDays(overdueDays)) { setSaveMessage('逾期天數須為 1 至 30 天的整數。'); return; }
    setSavingScheduler(true);
    try { await saveValues({ overdue_reminder_auto: overdueAutoEnabled ? 'true' : 'false', overdue_reminder_days: overdueDays }); } finally { if (waCurrent()) setSavingScheduler(false); }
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
    retry: false,
    onSuccess: (data) => { if (!waCurrent()) return;
      if (data.success) {
        setTestResult('sent');
        toast.success("測試推播已送交 LINE，送達與已讀仍待確認。");
        setShowTestInput(false);
        setTestLineUserId("");
      } else {
        setTestResult('failed');
        toast.error("發送失敗，請檢查 Channel Access Token 設定。");
      }
    },
    onError: (e) => { if (waCurrent()) { setTestResult('unknown'); toast.error(e.message); } },
  });
  const sendTest = () => {
    if (!canSendLineTest({ ready: settingsReady, saveState: saveController.state, pending: sendTestMutation.isPending, result: testResult, userId: testLineUserId }) || !waCurrent()) return;
    setTestResult('sending');
    sendTestMutation.mutate({ lineUserId: testLineUserId.trim() });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">LINE 設定</h1>
        <p className="text-muted-foreground"><UiText id="copy.d4da2df52e926977fbbc" fallback={"設定 LINE Login 和 Messaging API 的金鑰，啟用 LINE 綁定和推播功能"} /></p>
      </div>

      <p role="status">{saveMessage}</p>
      {!loading && !settingsReady && <p role="alert"><UiText id="copy.8ad54769f2f17d1ef635" fallback={"目前設定讀取未確認，暫停保存；請重新讀取後核對。"} /></p>}
      {saveController.state === 'unknown' && <Button variant="outline" onClick={() => void confirmSettings()}>核對目前設定</Button>}
      <LineSettingsWork active={activeTab} onSelect={selectWork} settings={<>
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
                </a>{" "}<UiText id="copy.03e83924749141680267" fallback={"取得以下設定值。您需要建立一個 LINE Login Channel 和一個 Messaging API Channel。"} /></CardDescription>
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
                        <Label htmlFor={s.key} className="font-medium">{s.label}</Label>
                      </div>
                      <p className="text-xs text-muted-foreground">{s.description}</p>
                      <div className="flex flex-wrap gap-2">
                        <Input
                          id={s.key}
                          disabled={!settingsReady || saveController.state !== "idle"}
                          type={s.sensitive ? "password" : "text"}
                          value={values[s.key] ?? ""}
                          onChange={(e) => setValues(v => ({ ...v, [s.key]: e.target.value }))}
                          placeholder={s.placeholder}
                          className="font-mono text-sm"
                        />
                        <Button variant="outline" size="sm" onClick={() => handleSave(s.key)} disabled={!settingsReady || saveController.state !== "idle" || upsertMutation.isPending}>
                          <Save className="h-3.5 w-3.5" /> 儲存此項
                        </Button>
                      </div>
                    </div>
                  ))}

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
              <p className="text-sm text-muted-foreground"><UiText id="copy.203e58534f07e394a4db" fallback={"發送一則測試訊息給指定的 LINE 用戶，確認推播格式與品牌 Logo 是否正確顯示。"} /></p>
            </CardHeader>
            <CardContent>
              {testResult !== 'idle' && <p role={testResult === 'unknown' || testResult === 'failed' ? 'alert' : 'status'}>{testResult === 'sending' ? '測試訊息送出中，請勿重送。' : testResult === 'sent' ? '測試訊息已送交 LINE；送達與已讀仍待確認。' : testResult === 'failed' ? '測試訊息未發送成功，請核對連線設定。' : '測試訊息結果待確認，禁止重送；僅查詢原發送紀錄，查無不代表未送出。'}</p>}
              {testResult === 'unknown' && <Button variant="outline" onClick={() => selectWork('logs')}>查詢原發送紀錄</Button>}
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
                    <p className="text-xs text-muted-foreground"><UiText id="copy.6da12fc2037626df4e0c" fallback={"可在《會員管理》頁面查看會員的 LINE User ID，或輸入您自己的 LINE User ID。"} /></p>
                    <div className="flex flex-wrap gap-2">
                      <Input
                        id="test-line-user-id"
                        placeholder="U1234567890abcdef..."
                        value={testLineUserId}
                        onChange={(e) => setTestLineUserId(e.target.value)}
                        className="font-mono text-sm"
                      />
                      <Button
                        onClick={sendTest}
                        disabled={!canSendLineTest({ ready: settingsReady, saveState: saveController.state, pending: sendTestMutation.isPending, result: testResult, userId: testLineUserId })}
                        className="bg-[#06C755] hover:bg-[#06C755]/90 text-white"
                      >
                        {sendTestMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} 送出測試訊息
                      </Button>
                      <Button variant="ghost" disabled={testResult === "sending" || testResult === "unknown"} onClick={() => { setShowTestInput(false); setTestLineUserId(""); }}>
                        取消
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <AdminRuleHelp title="LINE 連線設定說明">
            <div className="text-sm text-muted-foreground space-y-3">
              <div>
                <p className="font-medium text-foreground mb-1">1. LINE Login Channel</p>
                <p><UiText id="copy.dd6086af0bdf276137f0" fallback={"用於會員綁定 LINE 帳號。在 LINE Developers Console 建立 LINE Login Channel，取得 Channel ID 和 Channel Secret。"} /></p>
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">2. Messaging API Channel</p>
                <p><UiText id="copy.2c6c8b793b9d23463f40" fallback={"用於推播訊息給已綁定 LINE 的會員。在 LINE Developers Console 建立 Messaging API Channel，取得 Channel Access Token（長效）。"} /></p>
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">3. 登入回呼網址（Callback URL）</p>
                <p><UiText id="copy.94319d1d3243a7d1a4bb" fallback={"在 LINE Login Channel 的設定中，將 Callback URL 設為："} /><code className="bg-muted px-1.5 py-0.5 rounded text-xs">{typeof window === "undefined" ? "" : window.location.origin}/dashboard/profile</code></p>
              </div>
            </div>
          </AdminRuleHelp>
                  <AdminActionBar status={<><p>{dirtyConnection ? "連線資料有未儲存變更；只儲存以上三項金鑰。" : "儲存範圍：以上三項 LINE 連線資料。"}</p><p>{saveMessage}</p></>}>
                    <Button onClick={handleSaveAll} disabled={!settingsReady || saveController.state !== "idle" || upsertMutation.isPending}>
                      {upsertMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                      <Save className="h-4 w-4 mr-1" /> 儲存全部連線資料
                    </Button>
                    {saveController.state === 'unknown' && <Button variant="outline" onClick={() => void confirmSettings()}>核對目前設定</Button>}
                  </AdminActionBar>
        </>} push={<>
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Bell className="h-5 w-5 text-amber-500" />
                    推播通知開關
                  </CardTitle>
                  <CardDescription className="mt-1"><UiText id="copy.1425e46878acd24a85cc" fallback={"控制哪些事件要推播 LINE 訊息。客戶通知已啟用 "} />{enabledCount}/{totalCount} 項；管理員通知已啟用 {adminEnabledCount}/{adminTotalCount} 項。
                  </CardDescription>
                </div>

              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex items-center justify-center py-8 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" /> 載入設定中...
                </div>
              ) : (
                <div className="space-y-6">
                  <LineNotificationWork settings={pushSettings} disabled={!settingsReady || saveController.state !== 'idle'} onToggle={handleTogglePush} onToggleGroup={handleToggleGroup} />
                  <div className="flex flex-wrap gap-2 pt-2 border-t"><p className="w-full text-sm text-muted-foreground">以下會變更全部客戶與管理員通知，仍需儲存才生效。</p>
                    <Button variant="outline" size="sm" disabled={!settingsReady || saveController.state !== "idle"} onClick={() => {
                      setPushSettings(previous => toggleCurrentLineEvents(previous, true));
                    }}>全部啟用</Button>
                    <Button variant="outline" size="sm" disabled={!settingsReady || saveController.state !== "idle"} onClick={() => {
                      setPushSettings(previous => toggleCurrentLineEvents(previous, false));
                    }}>全部停用</Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
          <AdminActionBar status={<><p>{dirtyPush ? '通知開關有未儲存變更；儲存範圍包含全部客戶與管理員通知。' : '儲存範圍：全部客戶與管理員通知開關，不包含連線、排程或訊息模板。'}</p><p>{saveMessage}</p></>}>
                <Button onClick={handleSavePushSettings} disabled={!settingsReady || saveController.state !== "idle" || savingPush || upsertMutation.isPending} size="sm">
                  {savingPush ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
                  儲存開關設定
                </Button>
                {saveController.state === 'unknown' && <Button variant="outline" onClick={() => void confirmSettings()}>核對目前設定</Button>}
          </AdminActionBar>
        </>} scheduler={<>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-blue-500" />
                逾期付款提醒自動排程
              </CardTitle>
              <CardDescription><UiText id="copy.65365ac285c192e4c5bb" fallback={"系統每天早上 09:00（台灣時間）自動檢查逾期未付款的集運單，並推播 LINE 提醒給已綁定 LINE 的客戶。"} /></CardDescription>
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
                      <p className="font-medium">啟用自動逾期提醒</p><p>{overdueAutoEnabled ? "已啟用" : "未啟用"}（儲存後生效）</p>
                      <p className="text-sm text-muted-foreground"><UiText id="copy.6fc9d6b82358b227d64a" fallback={"每天 09:00 自動執行，推播給逾期未付款的客戶"} /></p>
                    </div>
                    <Switch
                      aria-label="啟用自動逾期提醒"
                      disabled={!settingsReady || saveController.state !== "idle"}
                      checked={overdueAutoEnabled}
                      onCheckedChange={setOverdueAutoEnabled}
                      className="data-[state=checked]:bg-blue-500"
                    />
                  </div>

                  <div className={`space-y-2 ${!overdueAutoEnabled ? "opacity-50 pointer-events-none" : ""}`}>
                    <Label htmlFor="overdue-days">逾期天數門檻（1–30 天）</Label>
                    <p className="text-xs text-muted-foreground"><UiText id="copy.81c81a65ca1b156ed8b3" fallback={"集運單狀態為「待付款」超過幾天後才發送提醒"} /></p>
                    <div className="flex flex-wrap items-center gap-3">
                      <Input
                        id="overdue-days"
                        disabled={!settingsReady || saveController.state !== "idle" || !overdueAutoEnabled}
                        type="number"
                        min={1}
                        max={30}
                        value={overdueDays}
                        onChange={(e) => setOverdueDays(e.target.value)}
                        className="w-24"
                      />
                      <span className="text-sm text-muted-foreground">天</span>
                      {!isLineReminderDays(overdueDays) && <p role="alert">逾期天數須為 1 至 30 天的整數。</p>}
                    </div>
                  </div>

                  <AdminRuleHelp title="自動提醒規則">
                    <p className="font-medium text-blue-700 dark:text-blue-300">排程說明</p>
                    <p className="text-blue-600 dark:text-blue-400"><UiText id="copy.a74572a8838c5c64b205" fallback={"• 每天台灣時間 09:00 自動執行一次"} /></p>
                    <p className="text-blue-600 dark:text-blue-400"><UiText id="copy.87f0f174c48ec53d5e87" fallback={"• 僅推播給已綁定 LINE 帳號的客戶"} /></p>
                    <p className="text-blue-600 dark:text-blue-400"><UiText id="copy.445caf2f65aebc3e0660" fallback={"• 需同時啟用「推播開關」中的「逾期付款提醒」"} /></p>
                    <p className="text-blue-600 dark:text-blue-400"><UiText id="copy.2b2c115d5774cbe882bf" fallback={"• 推播記錄可在「推播記錄」Tab 查詢"} /></p>
                  </AdminRuleHelp>


                </div>
              )}
            </CardContent>
          </Card>
                  <AdminActionBar status={<><p>{dirtyScheduler ? "自動提醒有未儲存變更；只儲存啟停與逾期門檻。" : "儲存範圍：自動提醒啟停與逾期門檻（1–30 天），每天台灣時間 09:00 執行。"}</p><p>{saveMessage}</p></>}>
                    <Button onClick={handleSaveScheduler} disabled={!settingsReady || saveController.state !== "idle" || savingScheduler}>
                      {savingScheduler ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
                      儲存排程設定
                    </Button>
                    {saveController.state === 'unknown' && <Button variant="outline" onClick={() => void confirmSettings()}>核對目前設定</Button>}
                  </AdminActionBar>
        </>} logs={<>
          <Card><CardContent className="pt-4"><LineDiagnosticsPanel enabled={activeTab === 'logs'} /></CardContent></Card>
        </>} broadcast={<>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5 text-[#06C755]" />
                群發推播已集中管理
              </CardTitle>
              <CardDescription><UiText id="copy.03d0e4195aca12f24957" fallback={"為避免重複建立草稿或意外發送，LINE 群發的建立、審閱、發送與紀錄查詢僅在唯一入口處理。"} /></CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950/30">
                <div>
                  <p className="font-medium"><UiText id="copy.542cfd45c37f815f7d19" fallback={"此頁僅保留相容導向，不會在設定頁建立或發送群發。"} /></p>
                  <p className="mt-1 text-muted-foreground"><UiText id="copy.f702f92f2c11a6ef71fe" fallback={"設定、事件開關、排程與推播診斷仍留在本頁。"} /></p>
                </div>
                <a
                  href="/admin/line-broadcast"
                  onClick={event => { if (!canLeave()) event.preventDefault(); }}
                  className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground hover:bg-primary/90"
                >
                  前往 LINE 群發
                </a>
              </div>
            </CardContent>
          </Card>
        </>} />
    </div>
  );
}
