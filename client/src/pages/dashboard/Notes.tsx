import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { BookOpen, Plus, Loader2, Heart, Eye, MessageSquare } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Streamdown } from "streamdown";

export default function Notes() {
  return <UserDashboardLayout><NotesContent /></UserDashboardLayout>;
}

function NotesContent() {
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [viewId, setViewId] = useState<number | null>(null);
  const [commentText, setCommentText] = useState("");

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.notes.list.useQuery({ page, limit: 10 });
  const { data: detail, isLoading: detailLoading } = trpc.notes.getById.useQuery(
    { id: viewId! },
    { enabled: viewId !== null }
  );

  const createMutation = trpc.notes.create.useMutation({
    onSuccess: () => { toast.success("筆記已發布"); setShowCreate(false); utils.notes.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const likeMutation = trpc.notes.toggleLike.useMutation({
    onSuccess: () => { utils.notes.list.invalidate(); if (viewId) utils.notes.getById.invalidate({ id: viewId }); },
  });
  const commentMutation = trpc.notes.comments.create.useMutation({
    onSuccess: () => { toast.success("留言已發送"); setCommentText(""); if (viewId) utils.notes.getById.invalidate({ id: viewId }); },
    onError: (e) => toast.error(e.message),
  });

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    createMutation.mutate({
      title: fd.get("title") as string,
      content: fd.get("content") as string,
      category: (fd.get("category") as string) || undefined,
    });
  };

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  // Detail view
  if (viewId !== null) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" size="sm" onClick={() => setViewId(null)}>
          ← 返回列表
        </Button>
        {detailLoading ? (
          <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : detail ? (
          <>
            <div>
              <h1 className="text-2xl font-bold mb-2">{detail.title}</h1>
              <div className="flex items-center gap-4 text-sm text-muted-foreground">
                <span>{(detail as any).authorName ?? "匿名"}</span>
                <span>{new Date(detail.createdAt).toLocaleDateString("zh-TW")}</span>
                <span className="flex items-center gap-1"><Eye className="h-3.5 w-3.5" />{detail.viewCount}</span>
                <span className="flex items-center gap-1"><Heart className="h-3.5 w-3.5" />{detail.likeCount}</span>
              </div>
            </div>
            <Card>
              <CardContent className="p-6">
                <div className="prose prose-neutral dark:prose-invert max-w-none">
                  <Streamdown>{detail.content}</Streamdown>
                </div>
              </CardContent>
            </Card>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => likeMutation.mutate({ noteId: detail.id })}>
                <Heart className="h-4 w-4 mr-1" />讚
              </Button>
            </div>

            {/* Comments */}
            <Card>
              <CardContent className="p-4 space-y-4">
                <h3 className="font-semibold">留言 ({(detail as any).comments?.length ?? 0})</h3>
                {(detail as any).comments?.map((c: any) => (
                  <div key={c.id} className="border-b last:border-0 pb-3">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-medium">{c.authorName ?? "匿名"}</span>
                      <span className="text-xs text-muted-foreground">{new Date(c.createdAt).toLocaleString("zh-TW")}</span>
                    </div>
                    <p className="text-sm">{c.content}</p>
                  </div>
                ))}
                <div className="flex gap-2">
                  <Input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="寫下留言..." />
                  <Button size="sm" disabled={!commentText.trim() || commentMutation.isPending} onClick={() => {
                    commentMutation.mutate({ content: commentText, noteId: detail.id });
                  }}>
                    {commentMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "送出"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">社區筆記</h1>
          <p className="text-muted-foreground">分享您的集運經驗與心得</p>
        </div>
        <Dialog open={showCreate} onOpenChange={setShowCreate}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" />發布筆記</Button></DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>發布新筆記</DialogTitle></DialogHeader>
            <form onSubmit={handleCreate} className="space-y-4">
              <div><Label>標題 *</Label><Input name="title" required /></div>
              <div><Label>分類</Label><Input name="category" placeholder="如：集運心得、開箱分享" /></div>
              <div><Label>內容 * (支援 Markdown)</Label><Textarea name="content" required rows={8} /></div>
              <DialogFooter>
                <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}發布
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="space-y-3">
          {items.map((note: any) => (
            <Card key={note.id} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => setViewId(note.id)}>
              <CardContent className="p-4">
                <h3 className="font-semibold mb-1">{note.title}</h3>
                <p className="text-sm text-muted-foreground line-clamp-2">{note.content?.slice(0, 150)}</p>
                <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                  <span>{note.userName ?? "匿名"}</span>
                  <span>{new Date(note.createdAt).toLocaleDateString("zh-TW")}</span>
                  <span className="flex items-center gap-1"><Eye className="h-3 w-3" />{note.viewCount}</span>
                  <span className="flex items-center gap-1"><Heart className="h-3 w-3" />{note.likeCount}</span>
                </div>
              </CardContent>
            </Card>
          ))}
          {total > 10 && (
            <div className="flex justify-center gap-2 pt-4">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
              <span className="text-sm text-muted-foreground self-center">第 {page} 頁</span>
              <Button variant="outline" size="sm" disabled={items.length < 10} onClick={() => setPage(p => p + 1)}>下一頁</Button>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-20">
          <BookOpen className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground mb-4">暫無筆記</p>
          <Button onClick={() => setShowCreate(true)}><Plus className="h-4 w-4 mr-1" />發布第一篇筆記</Button>
        </div>
      )}
    </div>
  );
}
