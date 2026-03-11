import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  MessageCircle, Plus, Send, Trash2, Loader2, Users, Edit, Eye,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  draft: { label: "草稿", color: "bg-gray-100 text-gray-700" },
  sending: { label: "發送中", color: "bg-blue-100 text-blue-700" },
  sent: { label: "已發送", color: "bg-green-100 text-green-700" },
  failed: { label: "失敗", color: "bg-red-100 text-red-700" },
};

export default function AdminLineBroadcast() {
  return <AdminDashboardLayout><LineBroadcastContent /></AdminDashboardLayout>;
}

function LineBroadcastContent() {
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [showDetail, setShowDetail] = useState<number | null>(null);
  const utils = trpc.useUtils();

  const { data, isLoading } = trpc.admin.lineBroadcast.list.useQuery({ page, limit: 20 });
  const linkedUsers = trpc.admin.lineBroadcast.linkedUsers.useQuery();

  const deleteMutation = trpc.admin.lineBroadcast.delete.useMutation({
    onSuccess: () => { toast.success("已刪除"); utils.admin.lineBroadcast.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const sendMutation = trpc.admin.lineBroadcast.send.useMutation({
    onSuccess: (r) => { toast.success(`推播完成：成功 ${r.sentCount}，失敗 ${r.failedCount}`); utils.admin.lineBroadcast.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">LINE 推播管理</h1>
          <p className="text-muted-foreground">管理 LINE 推播訊息，向綁定 LINE 的會員發送通知</p>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="outline" className="gap-1">
            <Users className="h-3.5 w-3.5" />
            已綁定 LINE：{linkedUsers.data?.length ?? 0} 人
          </Badge>
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4 mr-1" /> 新增推播
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-[#06C755]" />
            推播紀錄
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mr-2" /> 載入中...
            </div>
          ) : !data?.data?.length ? (
            <div className="text-center py-8 text-muted-foreground">
              尚無推播紀錄，點擊「新增推播」建立第一則推播訊息。
            </div>
          ) : (
            <div className="space-y-3">
              {data.data.map((b: any) => {
                const status = STATUS_MAP[b.status] ?? STATUS_MAP.draft;
                return (
                  <div key={b.id} className="flex items-center gap-4 p-4 border rounded-lg hover:bg-muted/30 transition-colors">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium truncate">{b.title}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${status.color}`}>{status.label}</span>
                      </div>
                      <p className="text-sm text-muted-foreground truncate">{b.message}</p>
                      <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                        <span>目標：{b.targetType === "all" ? "全部會員" : b.targetType === "level" ? `等級 ${b.targetFilter?.level}` : "指定會員"}</span>
                        {b.sentAt && <span>發送時間：{new Date(b.sentAt).toLocaleString("zh-TW")}</span>}
                        {b.sentCount > 0 && <span>成功 {b.sentCount} / 失敗 {b.failedCount}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <Button variant="ghost" size="icon" onClick={() => setShowDetail(b.id)} title="查看">
                        <Eye className="h-4 w-4" />
                      </Button>
                      {b.status === "draft" && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              if (confirm(`確定要發送推播「${b.title}」嗎？`)) {
                                sendMutation.mutate({ id: b.id });
                              }
                            }}
                            disabled={sendMutation.isPending}
                            className="gap-1"
                          >
                            <Send className="h-3.5 w-3.5" /> 發送
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              if (confirm("確定刪除此推播？")) deleteMutation.mutate({ id: b.id });
                            }}
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {data.total > 20 && (
                <div className="flex justify-center gap-2 pt-4">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
                  <span className="text-sm text-muted-foreground py-2">第 {page} 頁</span>
                  <Button variant="outline" size="sm" disabled={page * 20 >= data.total} onClick={() => setPage(p => p + 1)}>下一頁</Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {showCreate && (
        <CreateBroadcastDialog
          onClose={() => setShowCreate(false)}
          onCreated={() => { setShowCreate(false); utils.admin.lineBroadcast.list.invalidate(); }}
        />
      )}

      {showDetail && (
        <BroadcastDetailDialog
          id={showDetail}
          onClose={() => setShowDetail(null)}
        />
      )}
    </div>
  );
}

function CreateBroadcastDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({
    title: "",
    message: "",
    imageUrl: "",
    targetType: "all" as "all" | "specific" | "level",
    targetFilter: {} as any,
  });

  const createMutation = trpc.admin.lineBroadcast.create.useMutation({
    onSuccess: () => { toast.success("推播已建立（草稿）"); onCreated(); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>新增 LINE 推播</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>標題</Label>
            <Input value={form.title} onChange={(e) => setForm(f => ({ ...f, title: e.target.value }))} placeholder="推播標題" />
          </div>
          <div>
            <Label>訊息內容</Label>
            <Textarea value={form.message} onChange={(e) => setForm(f => ({ ...f, message: e.target.value }))} placeholder="推播訊息內容..." rows={4} />
          </div>
          <div>
            <Label>圖片 URL（選填）</Label>
            <Input value={form.imageUrl} onChange={(e) => setForm(f => ({ ...f, imageUrl: e.target.value }))} placeholder="https://..." />
          </div>
          <div>
            <Label>發送對象</Label>
            <Select value={form.targetType} onValueChange={(v: any) => setForm(f => ({ ...f, targetType: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部已綁定 LINE 會員</SelectItem>
                <SelectItem value="level">依會員等級</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {form.targetType === "level" && (
            <div>
              <Label>會員等級</Label>
              <Select value={form.targetFilter?.level ?? ""} onValueChange={(v) => setForm(f => ({ ...f, targetFilter: { level: v } }))}>
                <SelectTrigger><SelectValue placeholder="選擇等級" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="NORMAL">一般會員</SelectItem>
                  <SelectItem value="VIP">VIP</SelectItem>
                  <SelectItem value="SVIP">SVIP</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>取消</Button>
          <Button
            onClick={() => createMutation.mutate({
              ...form,
              imageUrl: form.imageUrl || undefined,
              targetFilter: form.targetType !== "all" ? form.targetFilter : undefined,
            })}
            disabled={!form.title || !form.message || createMutation.isPending}
          >
            {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
            建立草稿
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BroadcastDetailDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { data, isLoading } = trpc.admin.lineBroadcast.getById.useQuery({ id });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>推播詳情</DialogTitle>
        </DialogHeader>
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : data ? (
          <div className="space-y-4">
            <div>
              <Label className="text-muted-foreground text-xs">標題</Label>
              <p className="font-medium">{data.title}</p>
            </div>
            <div>
              <Label className="text-muted-foreground text-xs">訊息內容</Label>
              <p className="text-sm whitespace-pre-wrap bg-muted/50 rounded-lg p-3">{data.message}</p>
            </div>
            {data.imageUrl && (
              <div>
                <Label className="text-muted-foreground text-xs">圖片</Label>
                <img src={data.imageUrl} alt="" className="max-w-full h-auto rounded-lg mt-1" />
              </div>
            )}
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <Label className="text-muted-foreground text-xs">狀態</Label>
                <p>{STATUS_MAP[data.status]?.label ?? data.status}</p>
              </div>
              <div>
                <Label className="text-muted-foreground text-xs">發送對象</Label>
                <p>{data.targetType === "all" ? "全部會員" : data.targetType === "level" ? `等級 ${data.targetFilter?.level}` : "指定會員"}</p>
              </div>
              {data.sentAt && (
                <div>
                  <Label className="text-muted-foreground text-xs">發送時間</Label>
                  <p>{new Date(data.sentAt).toLocaleString("zh-TW")}</p>
                </div>
              )}
              {data.sentCount > 0 && (
                <div>
                  <Label className="text-muted-foreground text-xs">發送結果</Label>
                  <p>成功 {data.sentCount} / 失敗 {data.failedCount}</p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <p className="text-muted-foreground">找不到推播資料</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>關閉</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
