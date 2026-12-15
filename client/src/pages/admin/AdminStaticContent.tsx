import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FileText, Save, Loader2, Info, Phone, MapPin, Building2 } from "lucide-react";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { ADMIN_STATIC_CONTENT_TABS, useAdminContentTab } from "@/lib/adminContentNavigation";
import { AdminContentWorkIndex } from "@/components/admin/AdminContentWorkIndex";

const CONTENT_PAGES = [
  { key: "about", label: "關於我們", icon: Building2, description: "公司介紹、服務理念、團隊資訊等" },
  { key: "contact", label: "聯絡資訊", icon: Phone, description: "聯絡電話、Email、營業時間等" },
  { key: "shipping_guide", label: "集運指南", icon: MapPin, description: "集運流程說明、注意事項等" },
  { key: "terms", label: "服務條款", icon: FileText, description: "使用者服務條款與隱私政策" },
];

export default function AdminStaticContent() {
  return <AdminDashboardLayout><StaticContentManager /></AdminDashboardLayout>;
}

function StaticContentManager() {
  const [activeTab, setActiveTab] = useAdminContentTab(ADMIN_STATIC_CONTENT_TABS, "about");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">靜態內容管理</h1>
        <p className="text-muted-foreground">管理網站的靜態頁面內容，如關於我們、聯絡資訊、集運指南等</p>
        <p className="mt-2 text-sm text-muted-foreground">倉庫收件資訊已集中至 <a href="/admin/settings#warehouse" className="font-semibold text-primary underline underline-offset-4">系統設定／倉庫收件資訊</a> 管理，修改後會同步會員首頁與 App，避免出現不同地址。</p>
      </div>

      <AdminContentWorkIndex />
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex-wrap h-auto gap-1">
          {CONTENT_PAGES.map(p => (
            <TabsTrigger key={p.key} value={p.key} className="gap-1.5">
              <p.icon className="h-3.5 w-3.5" />
              {p.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {CONTENT_PAGES.map(p => (
          <TabsContent key={p.key} value={p.key}>
            <ContentEditor pageKey={p.key} label={p.label} description={p.description} />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

function ContentEditor({ pageKey, label, description }: { pageKey: string; label: string; description: string }) {
  const { data, isLoading } = trpc.admin.staticContent.get.useQuery({ key: pageKey });
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  useEffect(() => {
    if (data) {
      setTitle((data).title ?? label);
      setContent((data).content ?? "");
    } else if (!isLoading) {
      setTitle(label);
      setContent("");
    }
  }, [data, isLoading]);

  const upsertMutation = trpc.admin.staticContent.upsert.useMutation({
    onSuccess: () => toast.success(`「${label}」內容已儲存`),
    onError: (e) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="h-5 w-5" />
          {label}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center justify-center py-8 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin mr-2" /> 載入中...
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <Label>頁面標題</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`${label}的標題`} />
            </div>
            <div>
              <Label>內容（支援 HTML）</Label>
              <Textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={`在此輸入${label}的內容...`}
                rows={12}
                className="font-mono text-sm"
              />
            </div>
            <div className="flex items-center gap-3">
              <Button
                onClick={() => upsertMutation.mutate({ key: pageKey, title, content })}
                disabled={!title || !content || upsertMutation.isPending}
              >
                {upsertMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                <Save className="h-4 w-4 mr-1" /> 儲存內容
              </Button>
              <span className="text-xs text-muted-foreground">
                <Info className="h-3 w-3 inline mr-1" />
                內容支援 HTML 格式，儲存後即時生效
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
