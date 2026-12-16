import { UiText } from "@/components/UiText";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StickyNote, Loader2, Eye, Trash2, Search, BookOpen } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Streamdown } from "streamdown";
import { formatDate } from "@/lib/format";
import { PaginationBar, ConfirmDialog } from "@/components/StatusBadge";

export default function AdminNotes() {
  return <AdminDashboardLayout><AdminNotesContent /></AdminDashboardLayout>;
}

function AdminNotesContent() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [viewItem, setViewItem] = useState<any>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const utils = trpc.useUtils();

  const { data, isLoading } = trpc.admin.notes.list.useQuery({ page, limit: 20, search: search || undefined });
  const items = data?.data ?? [];
  const total = data?.total ?? 0;

  const togglePublishMutation = trpc.admin.notes.togglePublish.useMutation({
    onSuccess: () => { utils.admin.notes.list.invalidate(); toast.success("已更新發布狀態"); },
    onError: (e) => toast.error(e.message),
  });
  const toggleFeaturedMutation = trpc.admin.notes.toggleFeatured.useMutation({
    onSuccess: () => { utils.admin.notes.list.invalidate(); toast.success("已更新精選狀態"); },
    onError: (e) => toast.error(e.message),
  });
  const deleteMutation = trpc.admin.notes.delete.useMutation({
    onSuccess: () => { utils.admin.notes.list.invalidate(); setDeleteId(null); toast.success("筆記已刪除"); },
    onError: (e) => toast.error(e.message),
  });

  const handleSearch = () => { setSearch(searchInput); setPage(1); };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">筆記管理</h1>
          <p className="text-muted-foreground">管理用戶發布的社區筆記</p>
        </div>
        <Badge variant="outline" className="text-sm">{total} 篇筆記</Badge>
      </div>

      <div className="flex gap-2">
        <Input
          placeholder="搜尋標題..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSearch()}
          className="max-w-xs"
        />
        <Button variant="outline" size="icon" onClick={handleSearch}>
          <Search className="h-4 w-4" />
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50 text-left">
                  <th className="px-4 py-3 font-medium text-muted-foreground">ID</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">標題</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">作者</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">分類</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground text-center">發布</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground text-center">精選</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">時間</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((note: any) => (
                  <tr key={note.id} className="border-b hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3 text-muted-foreground text-xs">{note.id}</td>
                    <td className="px-4 py-3 max-w-[200px]">
                      <p className="font-medium truncate">{note.title}</p>
                      <p className="text-xs text-muted-foreground">{note.viewCount} 次瀏覽 · {note.likeCount} 個讚</p>
                    </td>
                    <td className="px-4 py-3 text-sm">{note.userName}</td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className="text-xs">{note.category || "general"}</Badge>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Switch
                        checked={note.isPublished}
                        onCheckedChange={(v) => togglePublishMutation.mutate({ id: note.id, isPublished: v })}
                        disabled={togglePublishMutation.isPending}
                      />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Switch
                        checked={note.isFeatured}
                        onCheckedChange={(v) => toggleFeaturedMutation.mutate({ id: note.id, isFeatured: v })}
                        disabled={toggleFeaturedMutation.isPending}
                      />
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(note.createdAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setViewItem(note)}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => setDeleteId(note.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar page={page} total={total} limit={20} onPageChange={setPage} />
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-4">
            <StickyNote className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium">暫無筆記</p>
          <p className="text-xs text-muted-foreground mt-1"><UiText id="copy.e442559aaa48ede612b9" fallback={"用戶發布的筆記將顯示在這裡"} /></p>
        </div>
      )}

      <Dialog open={!!viewItem} onOpenChange={(o) => !o && setViewItem(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5" />
              {viewItem?.title}
            </DialogTitle>
          </DialogHeader>
          {viewItem && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                <span>作者：{viewItem.userName}</span>
                <span>分類：{viewItem.category || "general"}</span>
                <span>瀏覽：{viewItem.viewCount}</span>
                <span>讚：{viewItem.likeCount}</span>
              </div>
              <div className="prose prose-sm max-w-none">
                <Streamdown>{viewItem.content}</Streamdown>
              </div>
              {viewItem.images?.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {viewItem.images.map((img: string, i: number) => (
                    <img key={i} src={img} alt="" className="rounded-lg object-cover aspect-square" />
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteId !== null}
        onOpenChange={(o) => !o && setDeleteId(null)}
        title="刪除筆記"
        description={<UiText id="copy.08d2ac192345aba10399" fallback={"確定要刪除這篇筆記嗎？此操作無法復原。"} />}
        confirmLabel="刪除"
        onConfirm={() => deleteId !== null && deleteMutation.mutate({ id: deleteId })}
      />
    </div>
  );
}
