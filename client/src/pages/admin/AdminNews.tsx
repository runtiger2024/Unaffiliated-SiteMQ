import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Newspaper, Plus, Loader2, Edit, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export default function AdminNews() {
  return <AdminDashboardLayout><AdminNewsContent /></AdminDashboardLayout>;
}

function AdminNewsContent() {
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.admin.news.list.useQuery({ page, limit: 20 });

  const createMutation = trpc.admin.news.create.useMutation({
    onSuccess: () => { toast.success("新聞已建立"); setShowCreate(false); utils.admin.news.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const updateMutation = trpc.admin.news.update.useMutation({
    onSuccess: () => { toast.success("新聞已更新"); setEditItem(null); utils.admin.news.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const deleteMutation = trpc.admin.news.delete.useMutation({
    onSuccess: () => { toast.success("新聞已刪除"); utils.admin.news.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    createMutation.mutate({
      title: fd.get("title") as string,
      content: fd.get("content") as string,
      isImportant: fd.get("isImportant") === "on",
      isPublished: true,
    });
  };

  const handleUpdate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    updateMutation.mutate({
      id: editItem.id,
      title: fd.get("title") as string,
      content: fd.get("content") as string,
      isImportant: fd.get("isImportant") === "on",
      isPublished: fd.get("isPublished") === "on",
    });
  };

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  const NewsForm = ({ onSubmit, defaults, isPending, submitLabel }: any) => (
    <form onSubmit={onSubmit} className="space-y-4">
      <div><Label>標題 *</Label><Input name="title" required defaultValue={defaults?.title} /></div>
      <div><Label>內容 *</Label><Textarea name="content" required rows={6} defaultValue={defaults?.content} /></div>
      <div className="flex items-center gap-6">
        <label className="flex items-center gap-2"><input type="checkbox" name="isImportant" defaultChecked={defaults?.isImportant} className="rounded" /><span className="text-sm">重要公告</span></label>
        {defaults && <label className="flex items-center gap-2"><input type="checkbox" name="isPublished" defaultChecked={defaults?.isPublished !== false} className="rounded" /><span className="text-sm">已發布</span></label>}
      </div>
      <DialogFooter>
        <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
        <Button type="submit" disabled={isPending}>{isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}{submitLabel}</Button>
      </DialogFooter>
    </form>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">新聞管理</h1>
          <p className="text-muted-foreground">管理公告與新聞</p>
        </div>
        <Dialog open={showCreate} onOpenChange={setShowCreate}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" />新增新聞</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>新增新聞</DialogTitle></DialogHeader>
            <NewsForm onSubmit={handleCreate} isPending={createMutation.isPending} submitLabel="建立" />
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="pb-2 font-medium text-muted-foreground">標題</th>
                <th className="pb-2 font-medium text-muted-foreground">狀態</th>
                <th className="pb-2 font-medium text-muted-foreground">重要</th>
                <th className="pb-2 font-medium text-muted-foreground">時間</th>
                <th className="pb-2 font-medium text-muted-foreground">操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((n: any) => (
                <tr key={n.id} className="border-b hover:bg-muted/50">
                  <td className="py-3 font-medium">{n.title}</td>
                  <td className="py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${n.isPublished !== false ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-700"}`}>
                      {n.isPublished !== false ? "已發布" : "草稿"}
                    </span>
                  </td>
                  <td className="py-3">{n.isImportant ? "⭐" : "-"}</td>
                  <td className="py-3 text-muted-foreground text-xs">{new Date(n.createdAt).toLocaleDateString("zh-TW")}</td>
                  <td className="py-3 flex gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditItem(n)}><Edit className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => {
                      if (confirm("確定刪除？")) deleteMutation.mutate({ id: n.id });
                    }}><Trash2 className="h-4 w-4" /></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {total > 20 && (
            <div className="flex justify-center gap-2 pt-4">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
              <Button variant="outline" size="sm" disabled={items.length < 20} onClick={() => setPage(p => p + 1)}>下一頁</Button>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-20">
          <Newspaper className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無新聞</p>
        </div>
      )}

      <Dialog open={!!editItem} onOpenChange={(o) => !o && setEditItem(null)}>
        <DialogContent><DialogHeader><DialogTitle>編輯新聞</DialogTitle></DialogHeader>
          {editItem && <NewsForm onSubmit={handleUpdate} defaults={editItem} isPending={updateMutation.isPending} submitLabel="更新" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
