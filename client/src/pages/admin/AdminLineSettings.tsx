import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MessageCircle, Save, Loader2, ExternalLink, Shield, Key, Hash } from "lucide-react";
import { useState, useEffect } from "react";
import { toast } from "sonner";

const LINE_SETTINGS = [
  { key: "line_channel_id", label: "LINE Login Channel ID", icon: Hash, description: "LINE Login 的 Channel ID，用於用戶綁定 LINE 帳號", placeholder: "例：1234567890" },
  { key: "line_channel_secret", label: "LINE Login Channel Secret", icon: Key, description: "LINE Login 的 Channel Secret", placeholder: "例：abcdef1234567890abcdef1234567890", sensitive: true },
  { key: "line_channel_access_token", label: "LINE Messaging API Channel Access Token", icon: Shield, description: "LINE Messaging API 的 Channel Access Token，用於推播訊息", placeholder: "長效 Token", sensitive: true },
];

export default function AdminLineSettings() {
  return <AdminDashboardLayout><LineSettingsContent /></AdminDashboardLayout>;
}

function LineSettingsContent() {
  const [values, setValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const utils = trpc.useUtils();

  // Load all LINE settings
  const settingsQueries = LINE_SETTINGS.map(s =>
    trpc.admin.settings.get.useQuery({ key: s.key })
  );

  useEffect(() => {
    const allLoaded = settingsQueries.every(q => !q.isLoading);
    if (allLoaded) {
      const vals: Record<string, string> = {};
      LINE_SETTINGS.forEach((s, i) => {
        vals[s.key] = settingsQueries[i].data?.value ?? "";
      });
      setValues(vals);
      setLoading(false);
    }
  }, [settingsQueries.map(q => q.isLoading).join(","), settingsQueries.map(q => q.data?.value).join(",")]);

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">LINE 設定</h1>
        <p className="text-muted-foreground">設定 LINE Login 和 Messaging API 的金鑰，啟用 LINE 綁定和推播功能</p>
      </div>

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
        </CardContent>
      </Card>
    </div>
  );
}
