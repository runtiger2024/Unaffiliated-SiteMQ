import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Users, Loader2, Search, Edit } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export default function AdminUsers() {
  return <AdminDashboardLayout><AdminUsersContent /></AdminDashboardLayout>;
}

function AdminUsersContent() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [editItem, setEditItem] = useState<any>(null);
  const [editForm, setEditForm] = useState({ name: "", phone: "", role: "user", level: "", isActive: true });

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.admin.users.list.useQuery({ page, limit: 20, search: search || undefined });

  const updateMutation = trpc.admin.users.update.useMutation({
    onSuccess: () => { toast.success("用戶已更新"); setEditItem(null); utils.admin.users.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">用戶管理</h1>
        <p className="text-muted-foreground">管理所有註冊用戶</p>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input className="pl-9" placeholder="搜尋用戶名或 Email..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="pb-2 font-medium text-muted-foreground">會員編號</th>
                <th className="pb-2 font-medium text-muted-foreground">姓名</th>
                <th className="pb-2 font-medium text-muted-foreground">Email</th>
                <th className="pb-2 font-medium text-muted-foreground">角色</th>
                <th className="pb-2 font-medium text-muted-foreground">狀態</th>
                <th className="pb-2 font-medium text-muted-foreground">註冊時間</th>
                <th className="pb-2 font-medium text-muted-foreground">操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((u: any) => (
                <tr key={u.id} className="border-b hover:bg-muted/50">
                  <td className="py-3 font-mono text-primary font-semibold">{u.memberNo || "-"}</td>
                  <td className="py-3">{u.name || "-"}</td>
                  <td className="py-3 text-muted-foreground">{u.email}</td>
                  <td className="py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${u.role === "admin" ? "bg-red-100 text-red-700" : "bg-blue-100 text-blue-700"}`}>
                      {u.role === "admin" ? "管理員" : "用戶"}
                    </span>
                  </td>
                  <td className="py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${u.isActive !== false ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-700"}`}>
                      {u.isActive !== false ? "啟用" : "停用"}
                    </span>
                  </td>
                  <td className="py-3 text-muted-foreground text-xs">{new Date(u.createdAt).toLocaleDateString("zh-TW")}</td>
                  <td className="py-3">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => {
                      setEditItem(u);
                      setEditForm({ name: u.name ?? "", phone: u.phone ?? "", role: u.role ?? "user", level: u.level ?? "", isActive: u.isActive !== false });
                    }}><Edit className="h-4 w-4" /></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {total > 20 && (
            <div className="flex justify-center gap-2 pt-4">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
              <span className="text-sm text-muted-foreground self-center">第 {page} / {Math.ceil(total / 20)} 頁</span>
              <Button variant="outline" size="sm" disabled={items.length < 20} onClick={() => setPage(p => p + 1)}>下一頁</Button>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-20">
          <Users className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無用戶</p>
        </div>
      )}

      <Dialog open={!!editItem} onOpenChange={(o) => !o && setEditItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>編輯用戶 - {editItem?.memberNo || editItem?.email}</DialogTitle></DialogHeader>
          {editItem?.memberNo && <p className="text-sm text-muted-foreground">會員編號：<span className="font-mono font-semibold text-primary">{editItem.memberNo}</span></p>}
          <div className="space-y-4">
            <div><Label>姓名</Label><Input value={editForm.name} onChange={(e) => setEditForm(f => ({ ...f, name: e.target.value }))} /></div>
            <div><Label>電話</Label><Input value={editForm.phone} onChange={(e) => setEditForm(f => ({ ...f, phone: e.target.value }))} /></div>
            <div>
              <Label>角色</Label>
              <Select value={editForm.role} onValueChange={(v) => setEditForm(f => ({ ...f, role: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="user">用戶</SelectItem>
                  <SelectItem value="admin">管理員</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>會員等級</Label><Input value={editForm.level} onChange={(e) => setEditForm(f => ({ ...f, level: e.target.value }))} /></div>
            <div className="flex items-center justify-between">
              <Label>帳號啟用</Label>
              <Switch checked={editForm.isActive} onCheckedChange={(v) => setEditForm(f => ({ ...f, isActive: v }))} />
            </div>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
              <Button onClick={() => {
                updateMutation.mutate({
                  id: editItem.id,
                  name: editForm.name || undefined,
                  phone: editForm.phone || undefined,
                  role: editForm.role as "user" | "admin",
                  level: editForm.level || undefined,
                  isActive: editForm.isActive,
                });
              }} disabled={updateMutation.isPending}>
                {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}更新
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
