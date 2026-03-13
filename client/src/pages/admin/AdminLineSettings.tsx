import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { MessageCircle, Save, Loader2, ExternalLink, Shield, Key, Hash, Bell, BellOff } from "lucide-react";
import { useState, useEffect } from "react";
import { toast } from "sonner";

const LINE_SETTINGS = [
  { key: "line_channel_id", label: "LINE Login Channel ID", icon: Hash, description: "LINE Login 的 Channel ID，用於用戶綁定 LINE 帳號", placeholder: "例：1234567890" },
  { key: "line_channel_secret", label: "LINE Login Channel Secret", icon: Key, description: "LINE Login 的 Channel Secret", placeholder: "例：abcdef1234567890abcdef1234567890", sensitive: true },
  { key: "line_channel_access_token", label: "LINE Messaging API Channel Access Token", icon: Shield, description: "LINE Messaging API 的 Channel Access Token，用於推播訊息", placeholder: "長效 Token", sensitive: true },
];

// Push event definitions with grouping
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
    group: "費用與儲值",
    description: "費用調整及儲值相關通知",
    events: [
      { key: "fee_adjusted", label: "集運單費用調整", description: "管理員調整集運單費用時通知客戶" },
      { key: "deposit_approved", label: "儲值審核通過", description: "儲值申請審核通過時通知客戶" },
      { key: "deposit_rejected", label: "儲值審核拒絕", description: "儲值申請審核拒絕時通知客戶" },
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
};

export default function AdminLineSettings() {
  return <AdminDashboardLayout><LineSettingsContent /></AdminDashboardLayout>;
}

function LineSettingsContent() {
  const [values, setValues] = useState<Record<string, string>>({});
  const [pushSettings, setPushSettings] = useState<Record<string, boolean>>(DEFAULT_PUSH_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [savingPush, setSavingPush] = useState(false);
  const utils = trpc.useUtils();

  // Load all LINE settings
  const settingsQueries = LINE_SETTINGS.map(s =>
    trpc.admin.settings.get.useQuery({ key: s.key })
  );
  const pushSettingsQuery = trpc.admin.settings.get.useQuery({ key: "line_push_settings" });

  useEffect(() => {
    const allLoaded = settingsQueries.every(q => !q.isLoading) && !pushSettingsQuery.isLoading;
    if (allLoaded) {
      const vals: Record<string, string> = {};
      LINE_SETTINGS.forEach((s, i) => {
        vals[s.key] = settingsQueries[i].data?.value ?? "";
      });
      setValues(vals);

      // Parse push settings
      if (pushSettingsQuery.data?.value) {
        try {
          const stored = typeof pushSettingsQuery.data.value === "string"
            ? JSON.parse(pushSettingsQuery.data.value)
            : pushSettingsQuery.data.value;
          setPushSettings({ ...DEFAULT_PUSH_SETTINGS, ...stored });
        } catch {
          setPushSettings(DEFAULT_PUSH_SETTINGS);
        }
      }

      setLoading(false);
    }
  }, [
    settingsQueries.map(q => q.isLoading).join(","),
    settingsQueries.map(q => q.data?.value).join(","),
    pushSettingsQuery.isLoading,
    pushSettingsQuery.data?.value,
  ]);

  const upsertMutation = trpc.admin.settings.upsert.useMutation({
    onSuccess: () => { toast.success("設定已儲存"); },
    onError: (e) => toast.error(e.message),
  });

  const handleSave = async (key: string) => {
    await upsertMutation.mutateAsync({
      key,
      value: values[key] || "",
      category: "line",
      group: "LINE 整合",
      type: "string",
      description: LINE_SETTINGS.find(s => s.key === key)?.description,
    });
  };

  const handleSaveAll = async () => {
    for (const s of LINE_SETTINGS) {
      await upsertMutation.mutateAsync({
        key: s.key,
        value: values[s.key] || "",
        category: "line",
        group: "LINE 整合",
        type: "string",
        description: s.description,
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
        key: "line_push_settings",
        value: JSON.stringify(pushSettings),
        category: "line",
        group: "LINE 推播設定",
        type: "json",
        description: "LINE 推播事件開關設定",
      });
      toast.success("推播設定已儲存");
    } finally {
      setSavingPush(false);
    }
  };

  const enabledCount = Object.values(pushSettings).filter(Boolean).length;
  const totalCount = Object.keys(DEFAULT_PUSH_SETTINGS).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">LINE 設定</h1>
        <p className="text-muted-foreground">設定 LINE Login 和 Messaging API 的金鑰，啟用 LINE 綁定和推播功能</p>
      </div>

      {/* API Keys Card */}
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
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleSave(s.key)}
                      disabled={upsertMutation.isPending}
                    >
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

      {/* Push Notification Toggles Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-5 w-5 text-amber-500" />
                推播通知開關
              </CardTitle>
              <CardDescription className="mt-1">
                控制哪些事件要推播 LINE 訊息給已綁定 LINE 的客戶。目前已啟用 {enabledCount}/{totalCount} 項。
              </CardDescription>
            </div>
            <Button
              onClick={handleSavePushSettings}
              disabled={savingPush || upsertMutation.isPending}
              size="sm"
            >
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
              {PUSH_EVENT_GROUPS.map((group, gi) => {
                const groupEnabled = group.events.every(e => pushSettings[e.key]);
                const groupPartial = group.events.some(e => pushSettings[e.key]) && !groupEnabled;
                return (
                  <div key={gi}>
                    {/* Group header */}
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

                    {/* Individual events */}
                    <div className="space-y-2 pl-4 border-l-2 border-border">
                      {group.events.map((event) => (
                        <div key={event.key} className="flex items-center justify-between py-2">
                          <div className="flex items-center gap-2">
                            {pushSettings[event.key]
                              ? <Bell className="h-3.5 w-3.5 text-[#06C755]" />
                              : <BellOff className="h-3.5 w-3.5 text-muted-foreground" />
                            }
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

              {/* Quick actions */}
              <div className="flex gap-2 pt-2 border-t">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const all: Record<string, boolean> = {};
                    Object.keys(DEFAULT_PUSH_SETTINGS).forEach(k => { all[k] = true; });
                    setPushSettings(all);
                  }}
                >
                  全部啟用
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const all: Record<string, boolean> = {};
                    Object.keys(DEFAULT_PUSH_SETTINGS).forEach(k => { all[k] = false; });
                    setPushSettings(all);
                  }}
                >
                  全部停用
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Setup Guide Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">設定說明</CardTitle>
        </CardHeader>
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
          <div>
            <p className="font-medium text-foreground mb-1">4. 推播通知說明</p>
            <p>推播通知僅會發送給已在個人資料頁面綁定 LINE 帳號的會員。廣播推播不受此開關影響，可在「LINE 廣播推播」頁面管理。</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
