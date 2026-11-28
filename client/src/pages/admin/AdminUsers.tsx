import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import WarehouseAccountDialog from "@/components/WarehouseAccountDialog";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Users, Loader2, Search, Edit, ShieldCheck, Crown, TrendingUp, UserCog, Wallet, Plus, Minus, Trash2, KeyRound, AlertTriangle, Download, RefreshCw, GitMerge } from "lucide-react";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";

// Keep touch targets and scrolling local to this page (dialog content is portalled).
const usersDialogClassName = "w-[calc(100%-2rem)] max-h-[90dvh] overflow-y-auto p-4 sm:p-6 [&_input]:min-h-11 [&_textarea]:min-h-11 [&_[data-slot=button]]:min-h-11 [&_[data-slot=select-trigger]]:min-h-11 [&_[data-slot=select-trigger]]:w-full [&_[data-slot=tabs-trigger]]:min-h-11 [&_[data-slot=dialog-close]]:min-h-11 [&_[data-slot=dialog-close]]:min-w-11 [&_[data-slot=dialog-close]]:top-1 [&_[data-slot=dialog-close]]:right-1 [&_[data-slot=dialog-header]]:pr-10 [&_[data-slot=dialog-title]]:break-words";

export default function AdminUsers() {
  return <AdminDashboardLayout><AdminUsersContent /></AdminDashboardLayout>;
}

function AdminUsersContent() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [hasLine, setHasLine] = useState<string>("all"); // "all" | "yes" | "no"
  const [editItem, setEditItem] = useState<any>(null);
  const [editForm, setEditForm] = useState({ name: "", phone: "", role: "user", level: "", isActive: true });

  // Wallet adjust dialog state
  const [walletItem, setWalletItem] = useState<any>(null);
  const [walletForm, setWalletForm] = useState({ amount: "", note: "", type: "add" });

  const utils = trpc.useUtils();
  const hasLineFilter = hasLine === "all" ? undefined : hasLine === "yes";
  const { data, isLoading, isError, error: listError, refetch: refetchUsers } = trpc.admin.users.list.useQuery({ page, limit: 20, search: search || undefined, hasLine: hasLineFilter });
  const { data: memberLevels } = trpc.memberLevels.adminList.useQuery();

  const updateMutation = trpc.admin.users.update.useMutation({
    onSuccess: () => { toast.success("用戶已更新"); setEditItem(null); utils.admin.users.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const adjustWalletMutation = trpc.admin.users.adjustWallet.useMutation({
    onSuccess: (data) => {
      toast.success(`錢包餘額已調整，新餘額：NT$ ${Number(data.newBalance).toLocaleString()}`);
      setWalletItem(null);
      setWalletForm({ amount: "", note: "", type: "add" });
    },
    onError: (e) => toast.error(e.message),
  });

  const setLevelMutation = trpc.memberLevels.setUserLevel.useMutation({
    onSuccess: () => { toast.success("等級已更新"); utils.admin.users.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const evaluateMutation = trpc.memberLevels.evaluateUser.useMutation({
    onSuccess: (data) => {
      toast.success(`等級已重新評估：${data.newLevel?.name || "未變更"}`);
      utils.admin.users.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const impersonateMutation = trpc.impersonate.start.useMutation({
    onSuccess: (data) => {
      toast.success(`已切換為用戶 ${data.targetUser.name || data.targetUser.email}`);
      window.location.href = "/dashboard";
    },
    onError: (e) => toast.error(e.message),
  });

  // Delete user
  const [deleteItem, setDeleteItem] = useState<any>(null);
  const [exportedData, setExportedData] = useState<{ shipmentsCsv: string; transactionsCsv: string; userName: string; userEmail: string } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const utils2 = trpc.useUtils();

  const handleExportBeforeDelete = async () => {
    if (!deleteItem) return;
    setIsExporting(true);
    try {
      const data = await utils2.admin.users.exportData.fetch({ id: deleteItem.id });
      setExportedData(data);
      // Trigger CSV download
      const bom = "\uFEFF";
      const csvContent = [
        `=== 用戶資訊 ===`,
        `姓名: ${data.userName}`,
        `Email: ${data.userEmail}`,
        `匯出時間: ${new Date().toLocaleString("zh-TW")}`,
        ``,
        `=== 集運單記錄 ===`,
        data.shipmentsCsv || "無集運單記錄",
        ``,
        `=== 交易記錄 ===`,
        data.transactionsCsv || "無交易記錄",
      ].join("\n");
      const blob = new Blob([bom + csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `用戶資料_${data.userName || deleteItem.memberNo || deleteItem.id}_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("資料已匯出，請確認已保存後再進行刪除");
    } catch (e: any) {
      toast.error("匯出失敗：" + e.message);
    } finally {
      setIsExporting(false);
    }
  };

  const deleteMutation = trpc.admin.users.delete.useMutation({
    onSuccess: () => {
      toast.success("用戶已刪除");
      setDeleteItem(null);
      setExportedData(null);
      utils.admin.users.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  // Regenerate member number
  const regenerateMemberNoMutation = trpc.admin.users.regenerateMemberNo.useMutation({
    onSuccess: (data) => {
      toast.success(`會員編號已更新：${data.oldMemberNo || '(無)'} → ${data.newMemberNo}`);
      utils.admin.users.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  // Merge accounts
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSourceSearch, setMergeSourceSearch] = useState("");
  const [mergeTargetSearch, setMergeTargetSearch] = useState("");
  const [mergeSourceUser, setMergeSourceUser] = useState<any>(null);
  const [mergeTargetUser, setMergeTargetUser] = useState<any>(null);
  const { data: mergeSourceResults } = trpc.admin.users.searchByKeyword.useQuery(
    { keyword: mergeSourceSearch },
    { enabled: mergeSourceSearch.length >= 2 }
  );
  const { data: mergeTargetResults } = trpc.admin.users.searchByKeyword.useQuery(
    { keyword: mergeTargetSearch },
    { enabled: mergeTargetSearch.length >= 2 }
  );
  const mergeAccountsMutation = trpc.admin.users.mergeAccounts.useMutation({
    onSuccess: (data) => {
      toast.success(data.message);
      setMergeOpen(false);
      setMergeSourceSearch("");
      setMergeTargetSearch("");
      setMergeSourceUser(null);
      setMergeTargetUser(null);
      utils.admin.users.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  // Reset password
  const [resetPasswordItem, setResetPasswordItem] = useState<any>(null);
  const resetPasswordMutation = trpc.admin.users.resetPassword.useMutation({
    onSuccess: (data) => {
      toast.success(data.emailSent ? "隨機臨時密碼通知 Email 已發送" : "通知 Email 發送失敗，請確認信件設定後再次重設；系統不顯示臨時密碼");
      setResetPasswordItem(null);
    },
    onError: (e) => toast.error(e.message),
  });

  const items = (data)?.data ?? [];
  const total = (data)?.total ?? 0;

  const getLevelName = (code: string) => {
    const level = memberLevels?.find((l: any) => l.code === code);
    return level ? level.name : code;
  };

  const getLevelColor = (code: string) => {
    const level = memberLevels?.find((l: any) => l.code === code);
    return level?.color || "#6B7280";
  };

  const getLevelIcon = (code: string) => {
    const level = memberLevels?.find((l: any) => l.code === code);
    return level?.icon || "";
  };

  const openEdit = (u: any) => {
    setEditItem(u);
    setEditForm({
      name: u.name ?? "",
      phone: u.phone ?? "",
      role: u.role ?? "user",
      level: u.level ?? "",
      isActive: u.isActive !== false,
    });
  };

  const openWalletAdjust = (u: any) => {
    setWalletItem(u);
    setWalletForm({ amount: "", note: "", type: "add" });
  };

  const handleWalletSubmit = () => {
    const amt = parseFloat(walletForm.amount);
    if (!walletForm.amount || isNaN(amt) || amt <= 0) {
      toast.error("請輸入有效的調整金額（大於 0）");
      return;
    }
    if (!walletForm.note.trim()) {
      toast.error("請填寫調整原因");
      return;
    }
    const finalAmount = walletForm.type === "add" ? amt : -amt;
    adjustWalletMutation.mutate({
      userId: walletItem.id,
      amount: finalAmount,
      note: walletForm.note.trim(),
    });
  };

  return (
    <div className="min-w-0 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">用戶管理</h1>
        <p className="text-muted-foreground">管理所有註冊用戶、會員等級和管理員角色</p>
        <p className="mt-1 text-xs text-muted-foreground">新增倉庫員工不需會員編號；沿用會員必須核對 RP 編號成功。既有無編號的 runpiggy 帳號不會自動補號、另建身份或提升權限。</p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center [&_button]:min-h-11 [&_button]:shrink-0">
        <WarehouseAccountDialog />
        <div className="relative w-full min-w-0 sm:flex-1 sm:min-w-[200px] sm:max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="min-h-11 pl-9" aria-label="搜尋用戶" placeholder="搜尋用戶名、Email 或會員編號..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <Select value={hasLine} onValueChange={(v) => { setHasLine(v); setPage(1); }}>
          <SelectTrigger className="min-h-11 w-full sm:w-[160px]" aria-label="LINE 綁定狀態">
            <SelectValue placeholder="LINE 綁定狀態" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部用戶</SelectItem>
            <SelectItem value="yes">已綁定 LINE</SelectItem>
            <SelectItem value="no">未綁定 LINE</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" className="w-full gap-2 border-violet-400 text-violet-700 hover:bg-violet-50 sm:w-auto" onClick={() => setMergeOpen(true)}>
          <GitMerge className="h-4 w-4" />
          帳號合併
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : isError ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-8 text-center">
          <p className="font-medium text-destructive">無法載入會員列表</p>
          <p className="mt-1 text-sm text-muted-foreground">{listError?.message || "請確認網路連線後再試一次。"}</p>
          <Button variant="outline" className="mt-4 min-h-11" onClick={() => refetchUsers()}>重新載入</Button>
        </div>
      ) : items.length > 0 ? (
        <div className="min-w-0 space-y-4">
          <p className="text-xs text-muted-foreground sm:hidden">左右滑動表格查看完整資料與操作</p>
          <div className="max-w-full overflow-x-auto rounded-lg border p-3" role="region" aria-label="會員列表（可左右捲動）" tabIndex={0}>
          <table className="w-full min-w-[1100px] text-sm [&_th]:whitespace-nowrap [&_th]:pr-4 [&_td]:pr-4">
            <thead>
              <tr className="border-b text-left">
                <th className="pb-2 font-medium text-muted-foreground">會員編號</th>
                <th className="pb-2 font-medium text-muted-foreground">姓名</th>
                <th className="pb-2 font-medium text-muted-foreground">Email</th>
                <th className="pb-2 font-medium text-muted-foreground">等級</th>
                <th className="pb-2 font-medium text-muted-foreground">角色</th>
                <th className="pb-2 font-medium text-muted-foreground">狀態</th>
                <th className="pb-2 font-medium text-muted-foreground">註冊時間</th>
                <th className="pb-2 font-medium text-muted-foreground">操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((u: any) => {
                const isWarehouseWorker = u.loginMethod === "warehouse_password" || String(u.openId ?? "").startsWith("warehouse:") || u.permissions?.some((p: string) => p === "warehouse_scan" || p === "warehouse_find");
                return <tr key={u.id} className="border-b hover:bg-muted/50">
                  <td className="py-3 font-mono text-primary font-semibold">{u.memberNo || "-"}</td>
                  <td className="py-3">{u.name || "-"}</td>
                  <td className="py-3 text-muted-foreground">{u.email}</td>
                  <td className="py-3">
                    <span
                      className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: `${getLevelColor(u.level)}15`, color: getLevelColor(u.level) }}
                    >
                      {getLevelIcon(u.level)} {getLevelName(u.level)}
                    </span>
                  </td>
                  <td className="py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${u.role === "admin" ? "bg-red-100 text-red-700" : isWarehouseWorker ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-700"}`}>
                      {u.role === "admin" ? "管理員" : isWarehouseWorker ? "用戶／倉庫人員" : "用戶"}
                    </span>
                  </td>
                  <td className="py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${u.isActive !== false ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-700"}`}>
                      {u.isActive !== false ? "啟用" : "停用"}
                    </span>
                  </td>
                  <td className="py-3 text-muted-foreground text-xs">{formatDateShort(u.createdAt)}</td>
                  <td className="py-3">
                    <div className="flex flex-nowrap gap-1 [&_button]:h-11 [&_button]:w-11 [&_button]:shrink-0">
                      <Button variant="ghost" size="icon" className="h-11 w-11" title="編輯用戶" aria-label="編輯用戶" onClick={() => openEdit(u)}>
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 text-emerald-600"
                        title="調整錢包餘額"
                        aria-label="調整錢包餘額"
                        onClick={() => openWalletAdjust(u)}
                      >
                        <Wallet className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 text-blue-600"
                        title="模擬此用戶登入"
                        aria-label="模擬此用戶登入"
                        onClick={() => impersonateMutation.mutate({ userId: u.id })}
                        disabled={impersonateMutation.isPending}
                      >
                        <UserCog className="h-4 w-4" />
                      </Button>
                      {/* Regenerate member number - show for users without valid RP-prefixed memberNo */}
                      {(!u.memberNo || !u.memberNo.startsWith('RP')) && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-11 w-11 text-purple-600"
                          aria-label="重新產生會員編號"
                          title={`重新產生會員編號${u.memberNo ? ` (目前: ${u.memberNo})` : ' (無編號)'}`}
                          onClick={() => {
                            if (confirm(`確定要重新產生會員編號？\n目前編號：${u.memberNo || '(無)'}\n新編號將自動指派 RP 開頭的編號。`)) {
                              regenerateMemberNoMutation.mutate({ id: u.id });
                            }
                          }}
                          disabled={regenerateMemberNoMutation.isPending}
                        >
                          <RefreshCw className="h-4 w-4" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 text-amber-600"
                        title="重設隨機臨時密碼"
                        aria-label="重設隨機臨時密碼"
                        onClick={() => setResetPasswordItem(u)}
                      >
                        <KeyRound className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 text-red-600"
                        title="刪除帳號"
                        aria-label="刪除帳號"
                        onClick={() => setDeleteItem(u)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
          </div>
          <PaginationBar page={page} total={total} limit={20} onPageChange={setPage} className="flex-wrap gap-3 [&>div]:flex-wrap [&_button]:min-h-11 [&_button]:min-w-11 [&_button]:shrink-0" />
        </div>
      ) : (
        <div className="text-center py-20">
          <Users className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無用戶</p>
        </div>
      )}

      {/* Edit User Dialog */}
      <Dialog open={!!editItem} onOpenChange={(o) => !o && setEditItem(null)}>
        <DialogContent className={`${usersDialogClassName} sm:max-w-lg`}>
          <DialogHeader><DialogTitle>編輯用戶 - {editItem?.memberNo || editItem?.email}</DialogTitle></DialogHeader>
          {editItem?.memberNo && <p className="text-sm text-muted-foreground">會員編號：<span className="font-mono font-semibold text-primary">{editItem.memberNo}</span></p>}

          <Tabs defaultValue="basic" className="space-y-4">
            <TabsList className="grid h-auto w-full grid-cols-3 gap-1">
              <TabsTrigger className="min-h-11 min-w-0 whitespace-normal break-words py-2" value="basic">基本資料</TabsTrigger>
              <TabsTrigger className="min-h-11 min-w-0 whitespace-normal break-words py-2" value="level">會員等級</TabsTrigger>
              <TabsTrigger className="min-h-11 min-w-0 whitespace-normal break-words py-2" value="roles">管理角色</TabsTrigger>
            </TabsList>

            {/* Basic Info Tab */}
            <TabsContent value="basic" className="space-y-4">
              <div><Label>姓名</Label><Input value={editForm.name} onChange={(e) => setEditForm(f => ({ ...f, name: e.target.value }))} /></div>
              <div><Label>電話</Label><Input value={editForm.phone} onChange={(e) => setEditForm(f => ({ ...f, phone: e.target.value }))} /></div>
              <div>
                <Label>系統角色</Label>
                {editItem?.loginMethod === "warehouse_password" || String(editItem?.openId ?? "").startsWith("warehouse:") ? <><div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">用戶／倉庫人員</div><p className="text-xs text-muted-foreground mt-1">請指派工作所需職務與倉庫範圍，不需另外建立身份。</p></> : <><Select value={editForm.role} onValueChange={(v) => setEditForm(f => ({ ...f, role: v }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="user">用戶</SelectItem><SelectItem value="admin">管理員</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground mt-1">完整管理員具有全域存取；倉庫人員請保留「用戶」並指派職務及倉庫範圍</p></>}
              </div>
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
                    role: editForm.role !== editItem.role ? editForm.role as "user" | "admin" : undefined,
                    level: editForm.level || undefined,
                    isActive: editForm.isActive,
                  });
                }} disabled={updateMutation.isPending}>
                  {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}更新
                </Button>
              </DialogFooter>
            </TabsContent>

            {/* Member Level Tab */}
            <TabsContent value="level" className="space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <Crown className="h-5 w-5 text-amber-500" />
                <span className="font-medium">當前等級：</span>
                <span
                  className="inline-flex items-center gap-1 text-sm px-2.5 py-0.5 rounded-full font-medium"
                  style={{ backgroundColor: `${getLevelColor(editItem?.level || "")}15`, color: getLevelColor(editItem?.level || "") }}
                >
                  {getLevelIcon(editItem?.level || "")} {getLevelName(editItem?.level || "")}
                </span>
              </div>

              <div>
                <Label>手動設定等級</Label>
                <Select
                  value={editForm.level}
                  onValueChange={(v) => setEditForm(f => ({ ...f, level: v }))}
                >
                  <SelectTrigger><SelectValue placeholder="選擇等級" /></SelectTrigger>
                  <SelectContent>
                    {memberLevels?.filter((l: any) => l.isActive).map((l: any) => (
                      <SelectItem key={l.code} value={l.code}>
                        <span className="flex items-center gap-2">
                          <span>{l.icon}</span>
                          <span>{l.name}</span>
                          <span className="text-xs text-muted-foreground">({l.code})</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <Button
                  variant="outline"
                  onClick={() => {
                    if (editForm.level) {
                      setLevelMutation.mutate({ userId: editItem.id, levelCode: editForm.level });
                    }
                  }}
                  disabled={setLevelMutation.isPending || !editForm.level}
                >
                  {setLevelMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                  手動指派等級
                </Button>
                <Button
                  variant="outline"
                  onClick={() => evaluateMutation.mutate({ userId: editItem.id })}
                  disabled={evaluateMutation.isPending}
                >
                  {evaluateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                  <TrendingUp className="h-4 w-4 mr-1" />
                  自動評估升級
                </Button>
              </div>
            </TabsContent>

            {/* Admin Roles Tab */}
            <TabsContent value="roles" className="space-y-4">
              <p className="text-xs text-muted-foreground">倉庫職務可指派給一般會員身份；僅勾選工作所需模組及倉庫範圍。</p>
              {editItem && <UserRoleAssignment userId={editItem.id} />}
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* Delete User Confirm Dialog */}
      <Dialog open={!!deleteItem} onOpenChange={(o) => { if (!o) { setDeleteItem(null); setExportedData(null); } }}>
        <DialogContent className={`${usersDialogClassName} sm:max-w-md`}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="h-5 w-5" />
              確認刪除帳號
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm">
              <p className="font-semibold text-red-700">{deleteItem?.name || deleteItem?.email}</p>
              <p className="text-red-600 text-xs mt-1">{deleteItem?.email}</p>
              <p className="font-mono text-xs text-red-500">{deleteItem?.memberNo}</p>
            </div>
            <div className="text-sm text-muted-foreground space-y-1">
              <p className="font-medium text-foreground">此操作將永久刪除以下資料：</p>
              <ul className="list-disc list-inside space-y-0.5 text-xs">
                <li>帳號基本資料與登入憑證</li>
                <li>通知、收件人、錢包與交易記錄</li>
                <li>推薦獎勵與管理角色</li>
                <li>包裹與集運單將保留但解除關聯</li>
              </ul>
              <p className="text-red-600 font-medium mt-2">⚠️ 此操作無法復原</p>
            </div>
            {/* Export data before delete */}
            <div className={`rounded-lg p-3 text-sm border ${exportedData ? "bg-green-50 border-green-200" : "bg-amber-50 border-amber-200"}`}>
              {exportedData ? (
                <div className="flex items-center gap-2 text-green-700">
                  <Download className="h-4 w-4 flex-shrink-0" />
                  <span className="font-medium">資料已匯出完成，可安全刪除</span>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-amber-700 font-medium">建議先備份資料</p>
                  <p className="text-amber-600 text-xs">匹出集運單與交易記錄為 CSV，方便日後查帳</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full border-amber-400 text-amber-700 hover:bg-amber-100"
                    onClick={handleExportBeforeDelete}
                    disabled={isExporting}
                  >
                    {isExporting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Download className="h-4 w-4 mr-1" />}
                    {isExporting ? "匯出中...請稍候" : "匯出集運單與交易記錄 CSV"}
                  </Button>
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
            <Button
              variant="destructive"
              onClick={() => deleteMutation.mutate({ id: deleteItem.id })}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              {exportedData ? "確認刪除" : "直接刪除"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Password Confirm Dialog */}
      <Dialog open={!!resetPasswordItem} onOpenChange={(o) => !o && setResetPasswordItem(null)}>
        <DialogContent className={`${usersDialogClassName} sm:max-w-md`}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600">
              <KeyRound className="h-5 w-5" />
              確認重設密碼
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm">
              <p className="font-semibold text-amber-700">{resetPasswordItem?.name || resetPasswordItem?.email}</p>
              <p className="text-amber-600 text-xs mt-1">{resetPasswordItem?.email}</p>
            </div>
            <div className="text-sm space-y-2">
              <p>系統將產生不可預測的隨機臨時密碼，不使用固定預設密碼，也不在此顯示。</p>
              {resetPasswordItem?.email ? (
                <p className="text-xs text-muted-foreground">系統將自動發送 Email 通知客戶，提醒其盡快修改密碼。</p>
              ) : (
                <p className="text-xs text-red-600">此用戶沒有 Email，請由完整管理員使用「新增／沿用倉庫帳號」設定密碼。</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
            <Button
              className="bg-amber-600 hover:bg-amber-700"
              onClick={() => resetPasswordMutation.mutate({ id: resetPasswordItem.id })}
              disabled={resetPasswordMutation.isPending}
            >
              {resetPasswordMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              確認重設
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Wallet Adjust Dialog */}
      <Dialog open={!!walletItem} onOpenChange={(o) => { if (!o) { setWalletItem(null); setWalletForm({ amount: "", note: "", type: "add" }); } }}>
        <DialogContent className={`${usersDialogClassName} sm:max-w-md`}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-emerald-600" />
              調整錢包餘額
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="bg-muted/50 rounded-lg p-3 text-sm">
              <p className="text-muted-foreground">用戶</p>
              <p className="font-semibold">{walletItem?.name || walletItem?.email}</p>
              <p className="font-mono text-xs text-primary">{walletItem?.memberNo}</p>
            </div>

            <div>
              <Label className="mb-2 block">調整方向</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setWalletForm(f => ({ ...f, type: "add" }))}
                  className={`min-h-11 flex items-center justify-center gap-2 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
                    walletForm.type === "add"
                      ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                      : "border-border hover:bg-muted/50"
                  }`}
                >
                  <Plus className="h-4 w-4" />
                  增加餘額
                </button>
                <button
                  type="button"
                  onClick={() => setWalletForm(f => ({ ...f, type: "deduct" }))}
                  className={`min-h-11 flex items-center justify-center gap-2 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
                    walletForm.type === "deduct"
                      ? "border-red-500 bg-red-50 text-red-700"
                      : "border-border hover:bg-muted/50"
                  }`}
                >
                  <Minus className="h-4 w-4" />
                  扣減餘額
                </button>
              </div>
            </div>

            <div>
              <Label>調整金額 (NT$)</Label>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                placeholder="請輸入金額"
                value={walletForm.amount}
                onChange={(e) => setWalletForm(f => ({ ...f, amount: e.target.value }))}
                className="mt-1"
              />
            </div>

            <div>
              <Label>調整原因 <span className="text-destructive">*</span></Label>
              <Textarea
                placeholder="請說明調整原因（此說明會顯示在客戶的交易記錄中）"
                value={walletForm.note}
                onChange={(e) => setWalletForm(f => ({ ...f, note: e.target.value }))}
                rows={3}
                className="mt-1"
              />
            </div>

            {walletForm.amount && parseFloat(walletForm.amount) > 0 && (
              <div className={`rounded-lg p-3 text-sm ${walletForm.type === "add" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
                <p className="font-medium">
                  {walletForm.type === "add" ? "＋" : "－"} NT$ {parseFloat(walletForm.amount || "0").toLocaleString()}
                </p>
                <p className="text-xs mt-0.5 opacity-80">
                  {walletForm.type === "add" ? "將增加客戶錢包餘額" : "將扣減客戶錢包餘額"}
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
            <Button
              onClick={handleWalletSubmit}
              disabled={adjustWalletMutation.isPending}
              className={walletForm.type === "add" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-red-600 hover:bg-red-700"}
            >
              {adjustWalletMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              確認調整
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Merge Accounts Dialog */}
      <Dialog open={mergeOpen} onOpenChange={(o) => { if (!o) { setMergeOpen(false); setMergeSourceSearch(""); setMergeTargetSearch(""); setMergeSourceUser(null); setMergeTargetUser(null); } }}>
        <DialogContent className={`${usersDialogClassName} sm:max-w-lg`}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-violet-700">
              <GitMerge className="h-5 w-5" />
              帳號合併工具
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-5">
            <div className="bg-violet-50 border border-violet-200 rounded-lg p-3 text-sm text-violet-800">
              <p className="font-medium mb-1">使用說明</p>
              <p className="text-xs">將「來源帳號」的所有包裹、集運單、錢包餘額、收件人等資料，全部轉移到「目標帳號」，並刪除來源帳號。適用於舊 Email 帳號與新 LINE 帳號的合併。</p>
            </div>

            {/* Source account */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">來源帳號（將被刪除）</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="搜尋 Email、姓名或會員編號..."
                  value={mergeSourceSearch}
                  onChange={(e) => { setMergeSourceSearch(e.target.value); setMergeSourceUser(null); }}
                />
              </div>
              {mergeSourceSearch.length >= 2 && mergeSourceResults && !mergeSourceUser && (
                <div className="border rounded-lg divide-y max-h-40 overflow-y-auto">
                  {(mergeSourceResults).length === 0 ? (
                    <p className="text-xs text-muted-foreground p-3">找不到符合的帳號</p>
                  ) : (mergeSourceResults).map((u: any) => (
                    <button key={u.id} className="min-h-11 w-full break-words text-left px-3 py-2 hover:bg-muted/50 text-sm" onClick={() => { setMergeSourceUser(u); setMergeSourceSearch(u.email || u.name || ""); }}>
                      <span className="font-medium">{u.name || "(無名稱)"}</span>
                      <span className="text-muted-foreground ml-2 text-xs">{u.email}</span>
                      <span className="text-primary ml-2 text-xs font-mono">{u.memberNo}</span>
                      {u.lineUserId && <span className="ml-2 text-xs bg-green-100 text-green-700 px-1.5 rounded">LINE</span>}
                    </button>
                  ))}
                </div>
              )}
              {mergeSourceUser && (
                <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg p-2.5 text-sm">
                  <div className="min-w-0 flex-1 break-words">
                    <span className="font-medium text-red-800">{mergeSourceUser.name || "(無名稱)"}</span>
                    <span className="text-red-600 ml-2 text-xs">{mergeSourceUser.email}</span>
                    <span className="text-red-500 ml-2 text-xs font-mono">{mergeSourceUser.memberNo}</span>
                    {mergeSourceUser.lineUserId && <span className="ml-2 text-xs bg-green-100 text-green-700 px-1.5 rounded">LINE</span>}
                  </div>
                  <button aria-label="清除來源帳號" className="min-h-11 min-w-11 shrink-0 text-red-400 hover:text-red-600 text-xs" onClick={() => { setMergeSourceUser(null); setMergeSourceSearch(""); }}>✕</button>
                </div>
              )}
            </div>

            {/* Target account */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">目標帳號（資料保留到此帳號）</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="搜尋 Email、姓名或會員編號..."
                  value={mergeTargetSearch}
                  onChange={(e) => { setMergeTargetSearch(e.target.value); setMergeTargetUser(null); }}
                />
              </div>
              {mergeTargetSearch.length >= 2 && mergeTargetResults && !mergeTargetUser && (
                <div className="border rounded-lg divide-y max-h-40 overflow-y-auto">
                  {(mergeTargetResults).length === 0 ? (
                    <p className="text-xs text-muted-foreground p-3">找不到符合的帳號</p>
                  ) : (mergeTargetResults).map((u: any) => (
                    <button key={u.id} className="min-h-11 w-full break-words text-left px-3 py-2 hover:bg-muted/50 text-sm" onClick={() => { setMergeTargetUser(u); setMergeTargetSearch(u.email || u.name || ""); }}>
                      <span className="font-medium">{u.name || "(無名稱)"}</span>
                      <span className="text-muted-foreground ml-2 text-xs">{u.email}</span>
                      <span className="text-primary ml-2 text-xs font-mono">{u.memberNo}</span>
                      {u.lineUserId && <span className="ml-2 text-xs bg-green-100 text-green-700 px-1.5 rounded">LINE</span>}
                    </button>
                  ))}
                </div>
              )}
              {mergeTargetUser && (
                <div className="flex items-center gap-2 bg-green-50 border border-green-200 rounded-lg p-2.5 text-sm">
                  <div className="min-w-0 flex-1 break-words">
                    <span className="font-medium text-green-800">{mergeTargetUser.name || "(無名稱)"}</span>
                    <span className="text-green-600 ml-2 text-xs">{mergeTargetUser.email}</span>
                    <span className="text-green-500 ml-2 text-xs font-mono">{mergeTargetUser.memberNo}</span>
                    {mergeTargetUser.lineUserId && <span className="ml-2 text-xs bg-green-100 text-green-700 px-1.5 rounded">LINE</span>}
                  </div>
                  <button aria-label="清除目標帳號" className="min-h-11 min-w-11 shrink-0 text-green-400 hover:text-green-600 text-xs" onClick={() => { setMergeTargetUser(null); setMergeTargetSearch(""); }}>✕</button>
                </div>
              )}
            </div>

            {/* Merge preview */}
            {mergeSourceUser && mergeTargetUser && mergeSourceUser.id !== mergeTargetUser.id && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-800">
                <p className="font-medium mb-1">合併確認</p>
                <p className="text-xs">將把 <strong>{mergeSourceUser.name || mergeSourceUser.email}</strong> 的所有資料轉移到 <strong>{mergeTargetUser.name || mergeTargetUser.email}</strong>，並永久刪除來源帳號。此操作無法復原。</p>
              </div>
            )}
            {mergeSourceUser && mergeTargetUser && mergeSourceUser.id === mergeTargetUser.id && (
              <p className="text-sm text-red-600">⚠️ 來源帳號與目標帳號不能相同</p>
            )}
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
            <Button
              className="bg-violet-600 hover:bg-violet-700"
              disabled={!mergeSourceUser || !mergeTargetUser || mergeSourceUser?.id === mergeTargetUser?.id || mergeAccountsMutation.isPending}
              onClick={() => {
                if (!mergeSourceUser || !mergeTargetUser) return;
                if (!confirm(`確定要將「${mergeSourceUser.name || mergeSourceUser.email}」合併到「${mergeTargetUser.name || mergeTargetUser.email}」？\n\n此操作無法復原，來源帳號將被永久刪除。`)) return;
                mergeAccountsMutation.mutate({ sourceId: mergeSourceUser.id, targetId: mergeTargetUser.id });
              }}
            >
              {mergeAccountsMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              確認合併
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── User Role Assignment Component ───
function UserRoleAssignment({ userId }: { userId: number }) {
  const utils = trpc.useUtils();
  const { data: allRoles } = trpc.adminRoles.list.useQuery();
  const { data: userRoles, isLoading } = trpc.adminRoles.getUserRoles.useQuery({ userId });
  const { data: userPerms } = trpc.adminRoles.getUserPermissions.useQuery({ userId });

  const assignMutation = trpc.adminRoles.assign.useMutation({
    onSuccess: () => {
      toast.success("角色已指派");
      utils.adminRoles.getUserRoles.invalidate({ userId });
      utils.adminRoles.getUserPermissions.invalidate({ userId });
    },
    onError: (e) => toast.error(e.message),
  });

  const removeMutation = trpc.adminRoles.remove.useMutation({
    onSuccess: () => {
      toast.success("角色已移除");
      utils.adminRoles.getUserRoles.invalidate({ userId });
      utils.adminRoles.getUserPermissions.invalidate({ userId });
    },
    onError: (e) => toast.error(e.message),
  });

  const userRoleIds = useMemo(() => (userRoles || []).map((r: any) => r.id), [userRoles]);

  const toggleRole = (roleId: number) => {
    if (userRoleIds.includes(roleId)) {
      removeMutation.mutate({ userId, roleId });
    } else {
      assignMutation.mutate({ userId, roleId });
    }
  };

  if (isLoading) return <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      <div>
        <h4 className="font-medium mb-2">指派管理角色</h4>
        <p className="text-xs text-muted-foreground mb-3">勾選要指派給此管理員的角色，角色決定可存取的功能模組</p>
      </div>

      {!allRoles || allRoles.length === 0 ? (
        <p className="text-sm text-muted-foreground">尚未建立任何角色。請先至「角色權限」頁面建立角色。</p>
      ) : (
        <div className="space-y-2">
          {allRoles.filter((r: any) => r.isActive).map((role: any) => (
            <label
              key={role.id}
              className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                userRoleIds.includes(role.id) ? "border-primary bg-primary/5" : "hover:bg-muted/50"
              }`}
            >
              <Checkbox
                checked={userRoleIds.includes(role.id)}
                onCheckedChange={() => toggleRole(role.id)}
                disabled={assignMutation.isPending || removeMutation.isPending}
              />
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm">{role.name}</div>
                {role.description && <p className="text-xs text-muted-foreground">{role.description}</p>}
                <div className="flex flex-wrap gap-1 mt-1">
                  {(role.permissions || []).slice(0, 5).map((p: string) => (
                    <span key={p} className="text-[10px] bg-muted px-1.5 py-0.5 rounded">{p}</span>
                  ))}
                  {(role.permissions?.length || 0) > 5 && (
                    <span className="text-[10px] text-muted-foreground">+{role.permissions.length - 5}</span>
                  )}
                </div>
              </div>
            </label>
          ))}
        </div>
      )}

      {userPerms && userPerms.length > 0 && (
        <div className="border-t pt-3">
          <h4 className="text-sm font-medium mb-2">有效權限</h4>
          <div className="flex flex-wrap gap-1.5">
            {userPerms.includes("super_admin") ? (
              <Badge variant="destructive">超級管理員（全部權限）</Badge>
            ) : (
              userPerms.map((p: string) => (
                <Badge key={p} variant="secondary" className="text-xs">{p}</Badge>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
