import { UiText } from "@/components/UiText";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { HelpCircle, Plus, Loader2, Edit, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { PaginationBar } from "@/components/StatusBadge";
import { useAdminLeaveGuard } from "@/components/admin/AdminWorkspaces";
import { AdminContentWorkIndex } from "@/components/admin/AdminContentWorkIndex";

export default function AdminFaq() {
  return <AdminDashboardLayout><AdminFaqContent /></AdminDashboardLayout>;
}

export function AdminFaqContent() {
  const [showCreate, setShowCreate] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [createDirty, setCreateDirty] = useState(false);
  const [editDirty, setEditDirty] = useState(false);

  const utils = trpc.useUtils();
  const { data, isLoading, isError, isFetching, refetch } = trpc.admin.faqs.list.useQuery(undefined, { retry: false });

  const upsertMutation = trpc.admin.faqs.upsert.useMutation({
    onSuccess: () => { toast.success("FAQ 已儲存"); setCreateDirty(false); setEditDirty(false); setShowCreate(false); setEditItem(null); utils.admin.faqs.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const deleteMutation = trpc.admin.faqs.delete.useMutation({
    onSuccess: () => { toast.success("FAQ 已刪除"); utils.admin.faqs.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const canLeave = useAdminLeaveGuard(createDirty || editDirty, upsertMutation.isPending);
  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!ready || upsertMutation.isPending || deleteMutation.isPending) return;
    const fd = new FormData(e.currentTarget);
    upsertMutation.mutate({
      question: fd.get("question") as string,
      answer: fd.get("answer") as string,
      order: parseInt(fd.get("order") as string) || 0,
      isActive: true,
    });
  };

  const handleUpdate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!ready || upsertMutation.isPending || deleteMutation.isPending) return;
    const fd = new FormData(e.currentTarget);
    upsertMutation.mutate({
      id: editItem.id,
      question: fd.get("question") as string,
      answer: fd.get("answer") as string,
      order: parseInt(fd.get("order") as string) || 0,
      isActive: fd.get("isActive") === "on",
    });
  };

  const ready = !isLoading && !isError && !isFetching && Array.isArray(data);
  const items = data ?? [];

  const filtered = items.filter((item: any) => `${item.question ?? ""} ${item.answer ?? ""}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const visible = filtered.slice((page - 1) * 20, page * 20);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">FAQ 管理</h1>
          <p className="text-muted-foreground">管理常見問題</p>
        </div>
        <Dialog open={showCreate} onOpenChange={open => { if (upsertMutation.isPending || (!open && !canLeave())) return; setShowCreate(open); if (!open) setCreateDirty(false); }}>
          <DialogTrigger asChild><Button disabled={!ready || upsertMutation.isPending || deleteMutation.isPending}><Plus className="h-4 w-4 mr-1" />新增 FAQ</Button></DialogTrigger>
          <DialogContent aria-describedby={undefined}><DialogHeader><DialogTitle>新增 FAQ</DialogTitle></DialogHeader>
            <FaqForm ready={ready} onDirty={() => setCreateDirty(true)} onSubmit={handleCreate} isPending={upsertMutation.isPending} submitLabel="建立" />
          </DialogContent>
        </Dialog>
      </div>

      <AdminContentWorkIndex />
      <div className="sticky top-0 z-10 rounded-lg bg-background py-2"><Input aria-label="搜尋常見問題" placeholder="搜尋問題或答案" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></div>

      {isError || (!isLoading && !Array.isArray(data)) ? (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6"><UiText id="copy.c2d7ee93e18660231e23" fallback={"FAQ 尚未確認，已暫停編輯；讀取失敗不視為沒有資料。"} /><Button variant="outline" className="ml-2" onClick={() => refetch()} disabled={isFetching}>重新讀取</Button></div>
      ) : isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : filtered.length > 0 ? (
        <div className="space-y-3">
          {visible.map((faq: any) => (
            <div key={faq.id} className="border rounded-lg p-4 flex items-start justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs text-muted-foreground">#{faq.order ?? 0}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded ${faq.isActive !== false ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-700"}`}>
                    {faq.isActive !== false ? "啟用" : "停用"}
                  </span>
                </div>
                <h3 className="font-medium">{faq.question}</h3>
                <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{faq.answer}</p>
              </div>
              <div className="flex flex-wrap gap-1">
                <Button variant="ghost" className="min-h-11 px-3" aria-label="編輯 FAQ" disabled={!ready || upsertMutation.isPending || deleteMutation.isPending} onClick={() => { if (ready) { setEditDirty(false); setEditItem(faq); } }}><Edit className="mr-1 h-4 w-4" />編輯</Button>
                <Button variant="ghost" className="min-h-11 px-3 text-destructive" aria-label="刪除 FAQ" disabled={!ready || upsertMutation.isPending || deleteMutation.isPending} onClick={() => {
                  if (!ready || upsertMutation.isPending || deleteMutation.isPending) return;
                  if (confirm("確定刪除？")) deleteMutation.mutate({ id: faq.id });
                }}><Trash2 className="mr-1 h-4 w-4" />刪除</Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-20">
          <HelpCircle className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">{search ? "沒有符合的常見問題" : "暫無 FAQ"}</p>
        </div>
      )}

      <PaginationBar page={page} total={filtered.length} limit={20} onPageChange={setPage} />
      <Dialog open={!!editItem} onOpenChange={open => { if (open || upsertMutation.isPending || !canLeave()) return; setEditItem(null); setEditDirty(false); }}>
        <DialogContent aria-describedby={undefined}><DialogHeader><DialogTitle>編輯 FAQ</DialogTitle></DialogHeader>
          {editItem && <FaqForm key={editItem.id} ready={ready} onDirty={() => setEditDirty(true)} onSubmit={handleUpdate} defaults={editItem} isPending={upsertMutation.isPending} submitLabel="更新" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FaqForm({ onSubmit, defaults, isPending, submitLabel, ready, onDirty }: any) {
  const [active, setActive] = useState(defaults?.isActive !== false);
  return (
    <form onSubmit={onSubmit} onInputCapture={onDirty} className="space-y-4">
      <fieldset disabled={!ready || isPending} className="space-y-4">
      <div><Label>問題 *</Label><Input name="question" required defaultValue={defaults?.question} /></div>
      <div><Label>答案 *</Label><Textarea name="answer" required rows={4} defaultValue={defaults?.answer} /></div>
      <div className="grid grid-cols-2 gap-4">
        <div><Label>排序</Label><Input name="order" type="number" defaultValue={defaults?.order ?? 0} /></div>
        {defaults && (
          <label className="flex items-center gap-2 self-end pb-2">
            <input type="hidden" name="isActive" value={active ? "on" : "off"} />
            <Switch aria-label="啟用常見問題" checked={active} onCheckedChange={value => { setActive(value); onDirty(); }} />
            <span className="text-sm">啟用</span>
          </label>
        )}
      </div>
      <DialogFooter>
        <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
        <Button type="submit" disabled={!ready || isPending}>{isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}{submitLabel}</Button>
      </DialogFooter>
      </fieldset>
    </form>
  );
}

