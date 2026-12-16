import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  FileText,
  Save,
  Loader2,
  Info,
  Phone,
  MapPin,
  Building2,
} from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  ADMIN_STATIC_CONTENT_TABS,
  useAdminContentTab,
} from "@/lib/adminContentNavigation";
import { AdminContentWorkIndex } from "@/components/admin/AdminContentWorkIndex";
import { UiTextManager } from "@/components/admin/UiTextManager";
import { AdminContentPreview } from "@/components/admin/AdminContentPreview";
import { AdminActionBar, AdminWorkSections, useAdminLeaveGuard } from "@/components/admin/AdminWorkspaces";

const CONTENT_PAGES = [
  {
    key: "about",
    label: "關於我們",
    icon: Building2,
    description: "公司介紹、服務理念、團隊資訊等",
  },
  {
    key: "contact",
    label: "聯絡資訊",
    icon: Phone,
    description: "聯絡電話、Email、營業時間等",
  },
  {
    key: "shipping_guide",
    label: "集運指南",
    icon: MapPin,
    description: "集運流程說明、注意事項等",
  },
  {
    key: "terms",
    label: "服務條款",
    icon: FileText,
    description: "使用者服務條款與隱私政策",
  },
];

export default function AdminStaticContent() {
  return (
    <AdminDashboardLayout>
      <StaticContentManager />
    </AdminDashboardLayout>
  );
}

function StaticContentManager() {
  const [activeTab, setActiveTab] = useAdminContentTab(
    ADMIN_STATIC_CONTENT_TABS,
    "about"
  );
  const [uiTextDirty, setUiTextDirty] = useState(false);
  const [pageStates, setPageStates] = useState<Record<string, { dirty: boolean; blocked: boolean }>>({});
  useAdminLeaveGuard(uiTextDirty || Object.values(pageStates).some(state => state.dirty), Object.values(pageStates).some(state => state.blocked));
  const selectTab = (next: string) => {
    if (next === activeTab) return;
    const current = pageStates[activeTab];
    if (current?.blocked) { toast.error("儲存結果待確認，請先核對內容。"); return; }
    if (current?.dirty && !window.confirm("尚有未儲存內容，確定切換？")) return;
    if (
      activeTab === "ui_text" &&
      uiTextDirty &&
      !window.confirm("文字尚未儲存或正在處理，確定要離開並放棄草稿嗎？")
    )
      return;
    setActiveTab(next);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">網頁內容管理</h1>
        <p className="text-muted-foreground">
          管理網站的靜態頁面內容，如關於我們、聯絡資訊、集運指南等
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          倉庫收件資訊已集中至{" "}
          <a
            href="/admin/settings#warehouse"
            className="font-semibold text-primary underline underline-offset-4"
          >
            系統設定／倉庫收件資訊
          </a>{" "}
          管理，修改後會同步會員首頁與 App，避免出現不同地址。
        </p>
      </div>

      <AdminContentWorkIndex />
      <Tabs value={activeTab} onValueChange={selectTab}>
        <TabsList className="sticky top-0 z-10 flex-wrap h-auto gap-1">
          {CONTENT_PAGES.map(p => (
            <TabsTrigger key={p.key} value={p.key} className="gap-1.5">
              <p.icon className="h-3.5 w-3.5" />
              {p.label}
            </TabsTrigger>
          ))}
          <TabsTrigger value="ui_text" className="gap-1.5">
            <FileText className="h-3.5 w-3.5" />
            文字與規則管理
          </TabsTrigger>
        </TabsList>

        {CONTENT_PAGES.map(p => (
          <TabsContent key={p.key} value={p.key} forceMount hidden={activeTab !== p.key}>
            <ContentEditor
              pageKey={p.key}
              label={p.label}
              description={p.description}
              onStateChange={(state) => setPageStates(previous => { const old = previous[p.key]; return old?.dirty === state.dirty && old?.blocked === state.blocked ? previous : { ...previous, [p.key]: state }; })}
            />
          </TabsContent>
        ))}
        <TabsContent value="ui_text">
          <UiTextManager onDirtyChange={setUiTextDirty} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export function ContentEditor({ pageKey, label, description, onStateChange }: {
  pageKey: string;
  label: string;
  description: string;
  onStateChange?: (state: { dirty: boolean; blocked: boolean }) => void;
}) {
  const query = trpc.admin.staticContent.get.useQuery({ key: pageKey }, { retry: false });
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saved, setSaved] = useState({ title: "", content: "" });
  const [unknown, setUnknown] = useState(false);
  const [notice, setNotice] = useState("");
  const flight = useRef(false);
  const dirty = title !== saved.title || content !== saved.content;
  const keepDraft = useRef(false);
  keepDraft.current = dirty || unknown || flight.current;
  const upsertMutation = trpc.admin.staticContent.upsert.useMutation({ retry: false });
  const blocked = upsertMutation.isPending || unknown;
  useAdminLeaveGuard(dirty, blocked);
  useEffect(() => { onStateChange?.({ dirty, blocked }); }, [dirty, blocked, onStateChange]);
  useEffect(() => {
    if (query.isLoading || query.isError || keepDraft.current) return;
    const next = { title: query.data?.title ?? label, content: query.data?.content ?? "" };
    setTitle(next.title); setContent(next.content); setSaved(next);
  }, [query.data, query.isLoading, query.isError, label]);
  const save = async () => {
    if (flight.current || blocked || query.isError || query.isLoading || !title || !content) return;
    flight.current = true;
    const submitted = { key: pageKey, title, content };
    try {
      await upsertMutation.mutateAsync(submitted);
      setSaved({ title: submitted.title, content: submitted.content });
      setNotice(`「${label}」內容已儲存`); toast.success(`「${label}」內容已儲存`);
    } catch (error: any) {
      setUnknown(true); setNotice(error.message || "儲存結果待確認，請核對已儲存內容。");
    } finally { flight.current = false; }
  };
  const checkSaved = async () => {
    const result = await query.refetch();
    if (result.isError) { setNotice("目前無法核對已儲存內容，請稍後再試。"); return; }
    if (result.data?.title === title && result.data?.content === content) {
      setSaved({ title, content }); setUnknown(false); setNotice("已確認內容儲存完成。");
    } else setNotice("已儲存內容與草稿不同，儲存結果仍待確認。");
  };
  return <Card>
    <CardHeader><CardTitle className="flex items-center gap-2"><FileText className="h-5 w-5" />{label}</CardTitle><CardDescription>{description}</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      {query.isLoading ? <p role="status">載入中...</p> : query.isError ? <p role="alert">內容讀取失敗，暫停儲存。</p> : <>
        <AdminWorkSections sections={[
          { id: "edit", label: "編輯內容", content: <fieldset disabled={blocked} className="space-y-4">
            <div><Label htmlFor={`${pageKey}-title`}>頁面標題</Label><Input id={`${pageKey}-title`} value={title} onChange={event => setTitle(event.target.value)} placeholder={`${label}的標題`} /></div>
            <div><Label htmlFor={`${pageKey}-body`}>內容（支援 HTML）</Label><Textarea id={`${pageKey}-body`} value={content} onChange={event => setContent(event.target.value)} rows={12} className="font-mono text-sm" /></div>
          </fieldset> },
          { id: "preview", label: "預覽內容", content: <AdminContentPreview title={title} content={content} /> },
        ]} />
        <AdminActionBar status={notice || (dirty ? "尚有未儲存內容" : "內容支援 HTML，儲存後即時生效")}>
          <Button type="button" onClick={() => void save()} disabled={blocked || !title || !content}><Save className="h-4 w-4 mr-1" />{upsertMutation.isPending ? "儲存中..." : "儲存內容"}</Button>
          {unknown ? <Button type="button" variant="outline" onClick={() => void checkSaved()} disabled={query.isFetching}>核對已儲存內容</Button> : null}
        </AdminActionBar>
      </>}
    </CardContent>
  </Card>;
}
