import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import {
  BookOpen, Plus, Loader2, Heart, Eye, MessageSquare,
  Search, ArrowLeft, Send, Share2, ImageIcon,
} from "lucide-react";
import { ImageUpload } from "@/components/ImageUpload";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import { Streamdown } from "streamdown";

const CATEGORIES = [
  { key: "all", label: "全部" },
  { key: "furniture", label: "家具代採" },
  { key: "unboxing", label: "好物開箱" },
  { key: "general", label: "集運心得" },
];

export default function Notes() {
  return <UserDashboardLayout><NotesContent /></UserDashboardLayout>;
}

function NotesContent() {
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [viewId, setViewId] = useState<number | null>(null);
  const [commentText, setCommentText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [coverImages, setCoverImages] = useState<string[]>([]);

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.notes.list.useQuery({ page, limit: 20 });
  const { data: detail, isLoading: detailLoading } = trpc.notes.getById.useQuery(
    { id: viewId! },
    { enabled: viewId !== null }
  );

  const createMutation = trpc.notes.create.useMutation({
    onSuccess: () => { toast.success("筆記已發布！"); setShowCreate(false); utils.notes.list.invalidate(); },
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
      coverImage: coverImages[0] || undefined,
    });
  };

  const allItems = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  // Client-side filtering
  const filteredItems = useMemo(() => {
    let items = allItems;
    if (activeCategory !== "all") {
      items = items.filter((n: any) => n.category === activeCategory);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      items = items.filter((n: any) =>
        n.title?.toLowerCase().includes(q) || n.content?.toLowerCase().includes(q)
      );
    }
    return items;
  }, [allItems, activeCategory, searchQuery]);

  const handleShare = () => {
    const url = window.location.href;
    if (navigator.share) {
      navigator.share({ title: "小跑豬心得分享", url }).catch(() => {});
    } else {
      navigator.clipboard.writeText(url);
      toast.success("連結已複製到剪貼簿！");
    }
  };

  // ─── Detail View ───
  if (viewId !== null) {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => setViewId(null)} className="gap-1.5">
            <ArrowLeft className="h-4 w-4" /> 返回列表
          </Button>
          <Button variant="ghost" size="sm" onClick={handleShare} className="gap-1.5 ml-auto">
            <Share2 className="h-4 w-4" /> 分享
          </Button>
        </div>
        {detailLoading ? (
          <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : detail ? (
          <>
            <div>
              <h1 className="text-2xl font-bold mb-2">{detail.title}</h1>
              <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <span className="font-medium">{(detail as any).authorName ?? "匿名"}</span>
                <span>{new Date(detail.createdAt).toLocaleDateString("zh-TW")}</span>
                {detail.category && (
                  <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs">
                    {CATEGORIES.find(c => c.key === detail.category)?.label ?? detail.category}
                  </span>
                )}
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
              <Button
                variant="outline"
                size="sm"
                onClick={() => likeMutation.mutate({ noteId: detail.id })}
                className="gap-1.5"
              >
                <Heart className="h-4 w-4" /> 讚 ({detail.likeCount})
              </Button>
            </div>

            {/* Comments */}
            <Card>
              <CardContent className="p-5 space-y-4">
                <h3 className="font-semibold flex items-center gap-2">
                  <MessageSquare className="h-4 w-4" />
                  留言 ({(detail as any).comments?.length ?? 0})
                </h3>
                <div className="space-y-3">
                  {(detail as any).comments?.map((c: any) => (
                    <div key={c.id} className="border-b last:border-0 pb-3">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-medium">{c.authorName ?? "匿名"}</span>
                        <span className="text-xs text-muted-foreground">{new Date(c.createdAt).toLocaleString("zh-TW")}</span>
                      </div>
                      <p className="text-sm">{c.content}</p>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 pt-2">
                  <Input
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="寫下留言..."
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && commentText.trim()) {
                        commentMutation.mutate({ content: commentText, noteId: detail.id });
                      }
                    }}
                  />
                  <Button
                    size="sm"
                    disabled={!commentText.trim() || commentMutation.isPending}
                    onClick={() => commentMutation.mutate({ content: commentText, noteId: detail.id })}
                    className="gap-1"
                  >
                    {commentMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>
    );
  }

  // ─── List View ───
  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-primary" /> 心得筆記
          </h1>
          <p className="text-muted-foreground text-sm mt-1">分享您的集運經驗與心得</p>
        </div>
        <Button onClick={() => setShowCreate(true)} className="gap-1.5 shrink-0">
          <Plus className="h-4 w-4" /> 發布筆記
        </Button>
      </div>

      {/* Search + Category Filter */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="搜尋筆記標題或內容..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.key}
              onClick={() => setActiveCategory(cat.key)}
              className={`px-3 py-1.5 rounded-full text-sm transition-colors ${
                activeCategory === cat.key
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Notes Grid (Masonry-like) */}
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : filteredItems.length > 0 ? (
        <>
          <div className="columns-1 sm:columns-2 lg:columns-3 gap-4 space-y-4">
            {filteredItems.map((note: any) => (
              <Card
                key={note.id}
                className="cursor-pointer hover:shadow-md transition-all break-inside-avoid"
                onClick={() => setViewId(note.id)}
              >
                {/* Cover image if available */}
                {note.coverImage && (
                  <div className="aspect-video overflow-hidden rounded-t-lg">
                    <img src={note.coverImage} alt="" className="w-full h-full object-cover" />
                  </div>
                )}
                <CardContent className="p-4">
                  {note.category && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-primary/10 text-primary mb-2 inline-block">
                      {CATEGORIES.find(c => c.key === note.category)?.label ?? note.category}
                    </span>
                  )}
                  <h3 className="font-semibold text-sm leading-snug mb-1.5">{note.title}</h3>
                  <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed">
                    {note.content?.slice(0, 200)}
                  </p>
                  <div className="flex items-center gap-3 mt-3 pt-2 border-t text-[11px] text-muted-foreground">
                    <span>{note.userName ?? "匿名"}</span>
                    <span className="flex items-center gap-0.5"><Eye className="h-3 w-3" />{note.viewCount}</span>
                    <span className="flex items-center gap-0.5"><Heart className="h-3 w-3" />{note.likeCount}</span>
                    <span className="flex items-center gap-0.5"><MessageSquare className="h-3 w-3" />{note.commentCount ?? 0}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          {total > 20 && (
            <div className="flex justify-center gap-2 pt-4">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
              <span className="text-sm text-muted-foreground self-center">第 {page} 頁</span>
              <Button variant="outline" size="sm" disabled={filteredItems.length < 20} onClick={() => setPage(p => p + 1)}>下一頁</Button>
            </div>
          )}
        </>
      ) : (
        <div className="text-center py-16">
          <BookOpen className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground mb-4">
            {searchQuery || activeCategory !== "all" ? "沒有符合條件的筆記" : "暫無筆記"}
          </p>
          {!searchQuery && activeCategory === "all" && (
            <Button onClick={() => setShowCreate(true)} className="gap-1.5">
              <Plus className="h-4 w-4" /> 發布第一篇筆記
            </Button>
          )}
        </div>
      )}

      {/* Create Dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>發布新筆記</DialogTitle></DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <Label>標題 <span className="text-destructive">*</span></Label>
              <Input name="title" required placeholder="給你的筆記取個標題" className="mt-1" />
            </div>
            <div>
              <Label>分類</Label>
              <select
                name="category"
                className="mt-1 w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">選擇分類</option>
                <option value="furniture">家具代採</option>
                <option value="unboxing">好物開箱</option>
                <option value="general">集運心得</option>
              </select>
            </div>
            <div>
              <Label>封面圖（選填）</Label>
              <ImageUpload value={coverImages} onChange={setCoverImages} maxFiles={1} label="上傳封面圖" />
            </div>
            <div>
              <Label>內容 <span className="text-destructive">*</span> (支援 Markdown)</Label>
              <Textarea name="content" required rows={10} placeholder="分享你的經驗和心得..." className="mt-1" />
            </div>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
              <Button type="submit" disabled={createMutation.isPending} className="gap-1.5">
                {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                發布
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
