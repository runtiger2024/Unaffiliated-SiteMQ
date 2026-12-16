import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Newspaper, Plus, Loader2, Edit, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDateShort } from "@/lib/format";
import { AdminActionBar, AdminRecordShell, AdminRuleHelp, AdminWorkSections } from "@/components/admin/AdminWorkspaces";
import {
  createNewsPayload, filterNews, loadCompleteNews, newsDraft, newsDraftChanged,
  NewsPreview, updateNewsPayload, type NewsDraft, type NewsRecord, type NewsStatus,
} from "@/components/admin/workspace-25-news";

export const completeNewsKey = [["admin", "news", "workspace-25-complete"]] as const;

export default function AdminNews() {
  return <AdminDashboardLayout><AdminNewsContent /></AdminDashboardLayout>;
}

export function AdminNewsContent() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<NewsStatus>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [editItem, setEditItem] = useState<NewsRecord | null>(null);
  const [draft, setDraft] = useState<NewsDraft>(() => newsDraft());
  const [original, setOriginal] = useState<NewsDraft>(() => newsDraft());
  const [section, setSection] = useState("edit");
  const [formError, setFormError] = useState("");
  const [result, setResult] = useState("");

  const utils = trpc.useUtils();
  const queryClient = useQueryClient();
  const filtered = statusFilter !== "all" || Boolean(search.trim());
  const listQuery = trpc.admin.news.list.useQuery({ page, limit: 20 }, { enabled: !filtered });
  const completeQuery = useQuery({
    queryKey: completeNewsKey,
    queryFn: ({ signal }) => loadCompleteNews(input => utils.client.admin.news.list.query(input), signal),
    enabled: filtered,
    retry: false,
  });

  const refreshLists = () => {
    void utils.admin.news.list.invalidate();
    void queryClient.invalidateQueries({ queryKey: completeNewsKey });
  };
  const closeEditor = () => { setShowCreate(false); setEditItem(null); };
  const createMutation = trpc.admin.news.create.useMutation({
    onSuccess: () => { toast.success("新聞已建立"); setResult("新聞已建立並發布。"); closeEditor(); refreshLists(); },
    onError: (e) => { setFormError(e.message); toast.error(e.message); },
  });
  const updateMutation = trpc.admin.news.update.useMutation({
    onSuccess: () => { toast.success("新聞已更新"); setResult("新聞已更新。"); closeEditor(); refreshLists(); },
    onError: (e) => { setFormError(e.message); toast.error(e.message); },
  });
  const deleteMutation = trpc.admin.news.delete.useMutation({
    onSuccess: () => { toast.success("新聞已刪除"); setResult("新聞已刪除。"); refreshLists(); },
    onError: (e) => { setResult(`刪除未完成：${e.message}`); toast.error(e.message); },
  });
  const pending = createMutation.isPending || updateMutation.isPending || deleteMutation.isPending;
  const editorOpen = showCreate || Boolean(editItem);
  const dirty = editorOpen && newsDraftChanged(draft, original);

  const openEditor = (item?: NewsRecord) => {
    if (pending) return;
    const next = newsDraft(item);
    setDraft(next); setOriginal(next); setSection("edit"); setFormError("");
    setEditItem(item ?? null); setShowCreate(!item);
  };
  const patchDraft = (patch: Partial<NewsDraft>) => setDraft(current => ({ ...current, ...patch }));
  const validate = () => {
    if (!draft.title || !draft.content) {
      setFormError("請填寫標題與內容。"); setSection("edit"); return false;
    }
    setFormError(""); return true;
  };
  const handleCreate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending || !validate()) return;
    createMutation.mutate(createNewsPayload(draft));
  };
  const handleUpdate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending || !editItem || !validate()) return;
    updateMutation.mutate(updateNewsPayload(editItem.id, draft));
  };

  const activeQuery = filtered ? completeQuery : listQuery;
  const ready = !activeQuery.isLoading && !activeQuery.isFetching && !activeQuery.error;
  const matches = filtered ? filterNews(completeQuery.data ?? [], statusFilter, search) : [];
  const total = filtered ? matches.length : listQuery.data?.total ?? 0;
  const displayPage = filtered ? Math.min(page, Math.max(1, Math.ceil(total / 20))) : page;
  const items = filtered ? matches.slice((displayPage - 1) * 20, displayPage * 20) : listQuery.data?.data ?? [];

  return <div className="min-w-0 space-y-6">
    <div hidden={editorOpen} inert={editorOpen ? true : undefined} className="min-w-0 space-y-6" data-news-list>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div><h1 className="text-2xl font-bold tracking-tight">新聞管理</h1><p className="text-muted-foreground">管理公告與新聞，先找公告再編輯。</p></div>
        <Button type="button" className="min-h-11" disabled={pending} onClick={() => openEditor()}><Plus className="mr-1 h-4 w-4" />新增新聞</Button>
      </div>
      <div className="sticky top-0 z-10 space-y-3 rounded-lg border bg-background p-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1"><Label htmlFor="news-search">搜尋公告</Label><Input id="news-search" aria-label="搜尋公告" placeholder="搜尋標題或內容" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} className="min-h-11" /></div>
          <div><Label htmlFor="news-status">發布狀態</Label><select id="news-status" aria-label="發布狀態" className="h-11 w-full rounded-md border bg-background px-3 sm:w-40" value={statusFilter} onChange={e => { setStatusFilter(e.target.value as NewsStatus); setPage(1); }}><option value="all">全部公告</option><option value="published">已發布</option><option value="draft">草稿</option></select></div>
          <Button type="button" variant="outline" className="min-h-11" disabled={activeQuery.isFetching || pending} onClick={() => { void activeQuery.refetch(); }}>重新查詢</Button>
        </div>
        {filtered && <p className="text-sm text-muted-foreground">搜尋與狀態篩選以完整公告清單為準，每頁顯示 20 筆。</p>}
        {ready && total > 0 && <PaginationBar page={displayPage} total={total} limit={20} onPageChange={setPage} />}
      </div>
      {result && <p role="status" className="rounded-lg border p-3 text-sm">{result}</p>}
      {activeQuery.error ? <div role="alert" className="space-y-2 rounded-lg border border-destructive p-4"><p>公告清單讀取未完成，請重新查詢；目前不顯示不完整結果。</p><p className="text-sm">{activeQuery.error.message}</p></div> : !ready ? (
        <div role="status" className="flex items-center justify-center gap-2 py-20"><Loader2 className="h-6 w-6 animate-spin text-primary" />{filtered ? "正在讀取完整公告清單…" : "正在讀取公告清單…"}</div>
      ) : items.length > 0 ? <div className="overflow-x-auto">
        <table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="pb-2 font-medium text-muted-foreground">標題</th><th className="pb-2 font-medium text-muted-foreground">狀態</th><th className="pb-2 font-medium text-muted-foreground">重要標記</th><th className="pb-2 font-medium text-muted-foreground">時間</th><th className="pb-2 font-medium text-muted-foreground">操作</th></tr></thead>
          <tbody>{items.map(n => <tr key={n.id} className="border-b hover:bg-muted/50">
            <td className="min-w-40 break-words py-3 pr-3 font-medium">{n.title}</td>
            <td className="py-3 pr-3"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${n.isPublished !== false ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-700"}`}>{n.isPublished !== false ? "已發布" : "草稿"}</span></td>
            <td className="whitespace-nowrap py-3 pr-3">{n.isImportant ? <span className="font-medium text-primary">重要公告</span> : "一般公告"}</td>
            <td className="whitespace-nowrap py-3 pr-3 text-xs text-muted-foreground">{formatDateShort(n.createdAt)}</td>
            <td className="py-3"><div className="flex gap-1">
              <Button type="button" variant="ghost" className="min-h-11" disabled={pending} onClick={() => openEditor(n)}><Edit className="mr-1 h-4 w-4" />編輯</Button>
              <Button type="button" variant="ghost" className="min-h-11 text-destructive" disabled={pending} onClick={() => { if (!pending && confirm(`確定刪除「${n.title}」？`)) deleteMutation.mutate({ id: n.id }); }}><Trash2 className="mr-1 h-4 w-4" />刪除</Button>
            </div></td>
          </tr>)}</tbody>
        </table>
      </div> : <div className="py-20 text-center"><Newspaper className="mx-auto mb-4 h-12 w-12 text-muted-foreground/30" /><p className="text-muted-foreground">{filtered ? "沒有符合條件的公告" : "暫無新聞"}</p></div>}
    </div>

    {editorOpen && <AdminRecordShell title={showCreate ? "新增新聞" : "編輯新聞"} summary={<><span>{editItem ? `公告編號 ${editItem.id} · ` : "新增公告 · "}{draft.title || "尚未填寫標題"}</span><span className="block">{showCreate ? "建立後直接發布" : draft.isPublished ? "儲存後為已發布" : "儲存後為草稿"} · {draft.isImportant ? "重要公告" : "一般公告"}</span></>} onBack={closeEditor} dirty={dirty} blocked={pending}>
      <form onSubmit={showCreate ? handleCreate : handleUpdate} noValidate className="min-w-0 space-y-4">
        <AdminWorkSections active={section} onSelect={setSection} disabled={pending} label="公告編輯工作" sections={[
          { id: "edit", label: "編輯內容", content: <div className="space-y-4 rounded-lg border p-4">
            <div><Label htmlFor="news-title">標題 *</Label><Input id="news-title" name="title" required value={draft.title} disabled={pending} onChange={e => patchDraft({ title: e.target.value })} /></div>
            <div><Label htmlFor="news-content">內容 *</Label><Textarea id="news-content" name="content" required rows={16} value={draft.content} disabled={pending} onChange={e => patchDraft({ content: e.target.value })} /></div>
            <div className="flex flex-wrap gap-4">
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="isImportant" checked={draft.isImportant} disabled={pending} onChange={e => patchDraft({ isImportant: e.target.checked })} /><span>重要公告</span></label>
              {!showCreate && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="isPublished" checked={draft.isPublished} disabled={pending} onChange={e => patchDraft({ isPublished: e.target.checked })} /><span>已發布</span></label>}
            </div>
          </div> },
          { id: "preview", label: "預覽公告", content: <div className="space-y-3"><p className="text-sm text-muted-foreground">預覽目前輸入內容，尚未儲存；切換不會發布或更新公告。</p><NewsPreview draft={draft} /></div> },
        ]} />
        <AdminRuleHelp title="公告編輯與發布說明">新增新聞會直接發布；既有新聞可在編輯時取消「已發布」改為草稿。重要公告是內容標記，不會因預覽而儲存。內容預覽以純文字及原換行呈現，不執行網頁標記。</AdminRuleHelp>
        <AdminActionBar status={formError ? <span role="alert" className="text-destructive">{formError}</span> : pending ? "正在儲存，請稍候…" : dirty ? "尚有未儲存內容" : "內容尚未變更"}>
          <Button type="submit" className="min-h-11" disabled={pending}>{pending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{showCreate ? "建立並發布" : "儲存新聞"}</Button>
        </AdminActionBar>
      </form>
    </AdminRecordShell>}
  </div>;
}
