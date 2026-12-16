import { UiText } from "@/components/UiText";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import WarehouseAccountDialog from "@/components/WarehouseAccountDialog";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  AdminActionBar,
  AdminRecordShell,
  AdminRuleHelp,
} from "@/components/admin/AdminWorkspaces";
import {
  UserRecordWorkspace,
  userDraftFromRecord,
  userDraftIsDirty,
  userUpdatePayload,
  type UserWork,
} from "@/components/admin/workspace-13-user-record";
import {
  broadcastWebSessionReset,
  resetWebSession,
} from "@/lib/v402W0/session";
import { useWASession } from "./v402WA/core";
import {
  Users,
  Loader2,
  Search,
  Edit,
  Crown,
  TrendingUp,
  UserCog,
  Wallet,
  Trash2,
  KeyRound,
  AlertTriangle,
  Download,
  RefreshCw,
  GitMerge,
} from "lucide-react";
import { useState } from "react";
import { RoleAssignmentPanel } from "./RoleAssignmentPanel";
import { toast } from "sonner";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDateShort } from "@/lib/format";

// Keep touch targets and scrolling local to this page (dialog content is portalled).
const usersDialogClassName =
  "w-[calc(100%-2rem)] max-h-[90dvh] overflow-y-auto p-4 sm:p-6 [&_input]:min-h-11 [&_textarea]:min-h-11 [&_[data-slot=button]]:min-h-11 [&_[data-slot=select-trigger]]:min-h-11 [&_[data-slot=select-trigger]]:w-full [&_[data-slot=tabs-trigger]]:min-h-11 [&_[data-slot=dialog-close]]:min-h-11 [&_[data-slot=dialog-close]]:min-w-11 [&_[data-slot=dialog-close]]:top-1 [&_[data-slot=dialog-close]]:right-1 [&_[data-slot=dialog-header]]:pr-10 [&_[data-slot=dialog-title]]:break-words";

export default function AdminUsers() {
  const scope = useWASession();
  return (
    <AdminDashboardLayout>
      <AdminUsersContent key={`${scope.accountId}:${scope.epoch}`} />
    </AdminDashboardLayout>
  );
}

function AdminUsersContent() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [hasLine, setHasLine] = useState<string>("all"); // "all" | "yes" | "no"
  const [editItem, setEditItem] = useState<any>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    phone: "",
    role: "user",
    level: "",
    isActive: true,
  });
  const [work, setWork] = useState<UserWork>("basic");
  const [roleBlocked, setRoleBlocked] = useState(false);
  const [warehouseOpen, setWarehouseOpen] = useState(false);
  const [resultMessage, setResultMessage] = useState("");
  const [impersonateItem, setImpersonateItem] = useState<any>(null);

  const utils = trpc.useUtils();
  const hasLineFilter = hasLine === "all" ? undefined : hasLine === "yes";
  const {
    data,
    isLoading,
    isError,
    error: listError,
    refetch: refetchUsers,
  } = trpc.admin.users.list.useQuery({
    page,
    limit: 20,
    search: search || undefined,
    hasLine: hasLineFilter,
  });
  const { data: memberLevels } = trpc.memberLevels.adminList.useQuery();

  const updateMutation = trpc.admin.users.update.useMutation({
    onSuccess: () => {
      toast.success("用戶已更新");
      setResultMessage("會員資料已儲存。");
      setEditItem(null);
      utils.admin.users.list.invalidate();
    },
    onError: e => toast.error(e.message),
  });

  const setLevelMutation = trpc.memberLevels.setUserLevel.useMutation({
    onSuccess: (_result, variables) => {
      toast.success("等級已更新");
      setResultMessage("會員等級已更新。");
      setEditItem((item: any) =>
        item?.id === variables.userId
          ? { ...item, level: variables.levelCode }
          : item
      );
      utils.admin.users.list.invalidate();
    },
    onError: e => toast.error(e.message),
  });

  const evaluateMutation = trpc.memberLevels.evaluateUser.useMutation({
    onSuccess: (data, variables) => {
      toast.success(`等級已重新評估：${data.newLevel?.name || "未變更"}`);
      setResultMessage(`等級已重新評估：${data.newLevel?.name || "未變更"}`);
      if (data.newLevel) {
        const code = data.newLevel.code;
        setEditItem((item: any) =>
          item?.id === variables.userId ? { ...item, level: code } : item
        );
        setEditForm(form =>
          form.level === editItem?.level ? { ...form, level: code } : form
        );
      }
      utils.admin.users.list.invalidate();
    },
    onError: e => toast.error(e.message),
  });

  const impersonateMutation = trpc.impersonate.start.useMutation({
    onSuccess: async data => {
      toast.success(
        `已切換為用戶 ${data.targetUser.name || data.targetUser.email}`
      );
      // Invalidate scoped work before entering the selected customer session.
      utils.auth.me.setData(undefined, null);
      const clearing = resetWebSession();
      broadcastWebSessionReset();
      await utils.auth.me.cancel();
      await clearing;
      window.location.href = "/dashboard";
    },
    onError: e => toast.error(e.message),
  });

  // Delete user
  const [deleteItem, setDeleteItem] = useState<any>(null);
  const [exportedData, setExportedData] = useState<{
    shipmentsCsv: string;
    transactionsCsv: string;
    userName: string;
    userEmail: string;
  } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const utils2 = trpc.useUtils();

  const handleExportBeforeDelete = async () => {
    if (!deleteItem) return;
    setIsExporting(true);
    try {
      const data = await utils2.admin.users.exportData.fetch({
        id: deleteItem.id,
      });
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
      const blob = new Blob([bom + csvContent], {
        type: "text/csv;charset=utf-8;",
      });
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
      setResultMessage("帳號已刪除，原包裹與集運單仍依原規則保留。");
      setDeleteItem(null);
      setExportedData(null);
      utils.admin.users.list.invalidate();
    },
    onError: e => toast.error(e.message),
  });

  // Regenerate member number
  const regenerateMemberNoMutation =
    trpc.admin.users.regenerateMemberNo.useMutation({
      onSuccess: data => {
        toast.success(
          `會員編號已更新：${data.oldMemberNo || "(無)"} → ${data.newMemberNo}`
        );
        setResultMessage(
          `會員編號已更新：${data.oldMemberNo || "(無)"} → ${data.newMemberNo}`
        );
        utils.admin.users.list.invalidate();
      },
      onError: e => toast.error(e.message),
    });

  // Merge accounts
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSourceSearch, setMergeSourceSearch] = useState("");
  const [mergeTargetSearch, setMergeTargetSearch] = useState("");
  const [mergeSourceUser, setMergeSourceUser] = useState<any>(null);
  const [mergeTargetUser, setMergeTargetUser] = useState<any>(null);
  const { data: mergeSourceResults } =
    trpc.admin.users.searchByKeyword.useQuery(
      { keyword: mergeSourceSearch },
      { enabled: mergeSourceSearch.length >= 2 }
    );
  const { data: mergeTargetResults } =
    trpc.admin.users.searchByKeyword.useQuery(
      { keyword: mergeTargetSearch },
      { enabled: mergeTargetSearch.length >= 2 }
    );
  const mergeAccountsMutation = trpc.admin.users.mergeAccounts.useMutation({
    onSuccess: data => {
      toast.success(data.message);
      setResultMessage(data.message);
      setMergeOpen(false);
      setMergeSourceSearch("");
      setMergeTargetSearch("");
      setMergeSourceUser(null);
      setMergeTargetUser(null);
      utils.admin.users.list.invalidate();
    },
    onError: e => toast.error(e.message),
  });

  // Reset password
  const [resetPasswordItem, setResetPasswordItem] = useState<any>(null);
  const resetPasswordMutation = trpc.admin.users.resetPassword.useMutation({
    onSuccess: data => {
      toast.success(
        data.emailSent
          ? "隨機臨時密碼通知 Email 已發送"
          : "通知 Email 發送失敗，請確認信件設定後再次重設；系統不顯示臨時密碼"
      );
      setResultMessage(
        data.emailSent
          ? "隨機臨時密碼通知 Email 已發送。"
          : "通知 Email 發送失敗；系統不顯示臨時密碼，請核對原帳號與信件設定。"
      );
      setResetPasswordItem(null);
    },
    onError: e => toast.error(e.message),
  });

  const recordBlocked =
    roleBlocked ||
    updateMutation.isPending ||
    setLevelMutation.isPending ||
    evaluateMutation.isPending ||
    impersonateMutation.isPending;
  const recordError =
    updateMutation.error?.message ||
    setLevelMutation.error?.message ||
    evaluateMutation.error?.message;
  const items = data?.data ?? [];
  const total = data?.total ?? 0;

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
    setEditForm(userDraftFromRecord(u));
    setWork("basic");
    setRoleBlocked(false);
    setResultMessage("");
  };

  return (
    <div className="min-w-0 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">用戶管理</h1>
        <p className="text-muted-foreground">
          <UiText
            id="copy.f03dabc020358fa0c26c"
            fallback={"管理所有註冊用戶、會員等級和管理員角色"}
          />
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          新增倉庫員工不需會員編號；沿用會員必須核對 RP 編號成功。既有無編號的
          runpiggy 帳號不會自動補號、另建身份或提升權限。
        </p>
      </div>

      {resultMessage && (
        <p role="status" className="rounded-lg border bg-muted/30 p-3 text-sm">
          {resultMessage}
        </p>
      )}
      <div
        hidden={!!editItem || mergeOpen}
        inert={editItem || mergeOpen ? true : undefined}
      >
        <WarehouseAccountDialog onWorkspaceChange={setWarehouseOpen} />
      </div>
      <div
        hidden={!!editItem || warehouseOpen || mergeOpen}
        inert={editItem || warehouseOpen || mergeOpen ? true : undefined}
        className="space-y-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center [&_button]:min-h-11 [&_button]:shrink-0">
          <div className="relative w-full min-w-0 sm:flex-1 sm:min-w-[200px] sm:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              className="min-h-11 pl-9"
              aria-label="搜尋用戶"
              placeholder="搜尋用戶名、Email 或會員編號..."
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            value={hasLine}
            onValueChange={v => {
              setHasLine(v);
              setPage(1);
            }}
          >
            <SelectTrigger
              className="min-h-11 w-full sm:w-[160px]"
              aria-label="LINE 綁定狀態"
            >
              <SelectValue placeholder="LINE 綁定狀態" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部用戶</SelectItem>
              <SelectItem value="yes">已綁定 LINE</SelectItem>
              <SelectItem value="no">未綁定 LINE</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            className="w-full gap-2 border-violet-400 text-violet-700 hover:bg-violet-50 sm:w-auto"
            onClick={() => setMergeOpen(true)}
          >
            <GitMerge className="h-4 w-4" />
            帳號合併
          </Button>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : isError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-8 text-center">
            <p className="font-medium text-destructive">無法載入會員列表</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {listError?.message || "請確認網路連線後再試一次。"}
            </p>
            <Button
              variant="outline"
              className="mt-4 min-h-11"
              onClick={() => refetchUsers()}
            >
              重新載入
            </Button>
          </div>
        ) : items.length > 0 ? (
          <div className="min-w-0 space-y-4">
            <p className="text-xs text-muted-foreground sm:hidden">
              <UiText
                id="copy.948065882b6d6f65e090"
                fallback={"左右滑動表格查看完整資料與操作"}
              />
            </p>
            <div
              className="max-w-full overflow-x-auto rounded-lg border p-3"
              role="region"
              aria-label="會員列表（可左右捲動）"
              tabIndex={0}
            >
              <table className="w-full min-w-[1100px] text-sm [&_th]:whitespace-nowrap [&_th]:pr-4 [&_td]:pr-4">
                <thead>
                  <tr className="border-b text-left">
                    <th className="pb-2 font-medium text-muted-foreground">
                      會員編號
                    </th>
                    <th className="pb-2 font-medium text-muted-foreground">
                      姓名
                    </th>
                    <th className="pb-2 font-medium text-muted-foreground">
                      Email
                    </th>
                    <th className="pb-2 font-medium text-muted-foreground">
                      等級
                    </th>
                    <th className="pb-2 font-medium text-muted-foreground">
                      角色
                    </th>
                    <th className="pb-2 font-medium text-muted-foreground">
                      狀態
                    </th>
                    <th className="pb-2 font-medium text-muted-foreground">
                      註冊時間
                    </th>
                    <th className="pb-2 font-medium text-muted-foreground">
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((u: any) => {
                    const isWarehouseWorker =
                      u.loginMethod === "warehouse_password" ||
                      String(u.openId ?? "").startsWith("warehouse:") ||
                      u.permissions?.some(
                        (p: string) =>
                          p === "warehouse_scan" || p === "warehouse_find"
                      );
                    return (
                      <tr key={u.id} className="border-b hover:bg-muted/50">
                        <td className="py-3 font-mono text-primary font-semibold">
                          {u.memberNo || "-"}
                        </td>
                        <td className="py-3">{u.name || "-"}</td>
                        <td className="py-3 text-muted-foreground">
                          {u.email}
                        </td>
                        <td className="py-3">
                          <span
                            className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full"
                            style={{
                              backgroundColor: `${getLevelColor(u.level)}15`,
                              color: getLevelColor(u.level),
                            }}
                          >
                            {getLevelIcon(u.level)} {getLevelName(u.level)}
                          </span>
                        </td>
                        <td className="py-3">
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full ${u.role === "admin" ? "bg-red-100 text-red-700" : isWarehouseWorker ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-700"}`}
                          >
                            {u.role === "admin"
                              ? "管理員"
                              : isWarehouseWorker
                                ? "用戶／倉庫人員"
                                : "用戶"}
                          </span>
                        </td>
                        <td className="py-3">
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full ${u.isActive !== false ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-700"}`}
                          >
                            {u.isActive !== false ? "啟用" : "停用"}
                          </span>
                        </td>
                        <td className="py-3 text-muted-foreground text-xs">
                          {formatDateShort(u.createdAt)}
                        </td>
                        <td className="py-3">
                          <div className="flex flex-wrap gap-2 [&_button]:min-h-11">
                            <Button
                              variant="outline"
                              className="gap-2"
                              onClick={() => openEdit(u)}
                            >
                              <Edit className="h-4 w-4" />
                              查看／編輯會員
                            </Button>
                            <Button
                              variant="ghost"
                              asChild
                              className="gap-2 text-emerald-600"
                            >
                              <a href="/admin/wallet">
                                <Wallet className="h-4 w-4" />
                                溢繳來源核對
                              </a>
                            </Button>
                            <Button
                              variant="ghost"
                              className="gap-2 text-blue-600"
                              onClick={() => setImpersonateItem(u)}
                              disabled={impersonateMutation.isPending}
                            >
                              <UserCog className="h-4 w-4" />
                              模擬會員登入
                            </Button>
                            {(!u.memberNo || !u.memberNo.startsWith("RP")) && (
                              <Button
                                variant="ghost"
                                className="gap-2 text-purple-600"
                                onClick={() => {
                                  if (
                                    confirm(
                                      `確定要重新產生會員編號？\n目前編號：${u.memberNo || "(無)"}\n新編號將自動指派 RP 開頭的編號。`
                                    )
                                  )
                                    regenerateMemberNoMutation.mutate({
                                      id: u.id,
                                    });
                                }}
                                disabled={regenerateMemberNoMutation.isPending}
                              >
                                <RefreshCw className="h-4 w-4" />
                                重新產生會員編號
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              className="gap-2 text-amber-600"
                              onClick={() => setResetPasswordItem(u)}
                            >
                              <KeyRound className="h-4 w-4" />
                              重設隨機臨時密碼
                            </Button>
                            <Button
                              variant="ghost"
                              className="gap-2 text-red-600"
                              onClick={() => setDeleteItem(u)}
                            >
                              <Trash2 className="h-4 w-4" />
                              刪除帳號
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={page}
              total={total}
              limit={20}
              onPageChange={setPage}
              className="flex-wrap gap-3 [&>div]:flex-wrap [&_button]:min-h-11 [&_button]:min-w-11 [&_button]:shrink-0"
            />
          </div>
        ) : (
          <div className="text-center py-20">
            <Users className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
            <p className="text-muted-foreground">暫無用戶</p>
          </div>
        )}
      </div>
      {editItem && (
        <UserRecordWorkspace
          title={`會員管理 - ${editItem.memberNo || editItem.email || editItem.name}`}
          summary={
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <span>會員編號：{editItem.memberNo || "未提供"}</span>
              <span>姓名：{editItem.name || "未提供"}</span>
              <span>Email：{editItem.email || "未提供"}</span>
              <span>
                目前狀態：{editItem.isActive !== false ? "已啟用" : "未啟用"}
              </span>
              <span>會員等級：{getLevelName(editItem.level || "")}</span>
            </div>
          }
          active={work}
          onSelect={setWork}
          onBack={() => setEditItem(null)}
          dirty={userDraftIsDirty(editItem, editForm)}
          blocked={recordBlocked}
          basic={
            <fieldset
              disabled={recordBlocked}
              className="min-w-0 space-y-4 [&_input]:min-h-11 [&_[data-slot=select-trigger]]:min-h-11"
            >
              <div>
                <Label htmlFor="user-name">姓名</Label>
                <Input
                  id="user-name"
                  value={editForm.name}
                  onChange={e =>
                    setEditForm(f => ({ ...f, name: e.target.value }))
                  }
                />
              </div>
              <div>
                <Label htmlFor="user-phone">電話</Label>
                <Input
                  id="user-phone"
                  value={editForm.phone}
                  onChange={e =>
                    setEditForm(f => ({ ...f, phone: e.target.value }))
                  }
                />
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="user-active">帳號啟用</Label>
                <span className="text-sm">
                  {editForm.isActive ? "已啟用" : "未啟用"}
                  {editForm.isActive !== (editItem.isActive !== false)
                    ? "（未儲存）"
                    : ""}
                </span>
                <Switch
                  id="user-active"
                  checked={editForm.isActive}
                  onCheckedChange={v =>
                    setEditForm(f => ({ ...f, isActive: v }))
                  }
                />
              </div>
            </fieldset>
          }
          level={
            <fieldset
              disabled={recordBlocked}
              className="min-w-0 space-y-4 [&_[data-slot=select-trigger]]:min-h-11"
            >
              <div className="flex items-center gap-2 mb-2">
                <Crown className="h-5 w-5 text-amber-500" />
                <span className="font-medium">當前等級：</span>
                <span
                  className="inline-flex items-center gap-1 text-sm px-2.5 py-0.5 rounded-full font-medium"
                  style={{
                    backgroundColor: `${getLevelColor(editItem?.level || "")}15`,
                    color: getLevelColor(editItem?.level || ""),
                  }}
                >
                  {getLevelIcon(editItem?.level || "")}{" "}
                  {getLevelName(editItem?.level || "")}
                </span>
              </div>

              <div>
                <Label>手動設定等級</Label>
                <Select
                  value={editForm.level}
                  onValueChange={v => setEditForm(f => ({ ...f, level: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="選擇等級" />
                  </SelectTrigger>
                  <SelectContent>
                    {memberLevels
                      ?.filter((l: any) => l.isActive)
                      .map((l: any) => (
                        <SelectItem key={l.code} value={l.code}>
                          <span className="flex items-center gap-2">
                            <span>{l.icon}</span>
                            <span>{l.name}</span>
                            <span className="text-xs text-muted-foreground">
                              ({l.code})
                            </span>
                          </span>
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </fieldset>
          }
          roles={
            <div className="space-y-5">
              <fieldset disabled={recordBlocked} className="space-y-4">
                <div>
                  <Label>會員身份（與職務指派分開）</Label>
                  {editItem?.loginMethod === "warehouse_password" ||
                  String(editItem?.openId ?? "").startsWith("warehouse:") ? (
                    <>
                      <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
                        用戶／倉庫人員
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        <UiText
                          id="copy.2df6bf6514907566d403"
                          fallback={
                            "請指派工作所需職務與倉庫範圍，不需另外建立身份。"
                          }
                        />
                      </p>
                    </>
                  ) : (
                    <>
                      <Select
                        value={editForm.role}
                        onValueChange={v =>
                          setEditForm(f => ({ ...f, role: v }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="user">用戶</SelectItem>
                          <SelectItem value="admin">管理員</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground mt-1">
                        <UiText
                          id="copy.5b14861443369873c26e"
                          fallback={
                            "完整管理員具有全域存取；倉庫人員請保留「用戶」並指派職務及倉庫範圍"
                          }
                        />
                      </p>
                    </>
                  )}
                </div>
              </fieldset>
              <p className="text-xs text-muted-foreground">
                <UiText
                  id="copy.0f3a6c94e16bf60edd5d"
                  fallback={
                    "倉庫職務可指派給一般會員身份；僅勾選工作所需模組及倉庫範圍。"
                  }
                />
              </p>
              <RoleAssignmentPanel
                userId={editItem.id}
                onBlockedChange={setRoleBlocked}
              />
            </div>
          }
          actions={
            <AdminActionBar
              status={
                recordError ||
                (recordBlocked
                  ? "操作進行中或結果待確認，請先核對目前操作。"
                  : userDraftIsDirty(editItem, editForm)
                    ? "有未儲存變更；會員資料與會員身份沿原更新範圍儲存，等級與職務仍獨立處理。"
                    : resultMessage || "尚無未儲存變更。")
              }
            >
              {work === "level" ? (
                <>
                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    <Button
                      variant="outline"
                      onClick={() => {
                        if (editForm.level) {
                          setLevelMutation.mutate({
                            userId: editItem.id,
                            levelCode: editForm.level,
                          });
                        }
                      }}
                      disabled={recordBlocked || !editForm.level}
                    >
                      {setLevelMutation.isPending && (
                        <Loader2 className="h-4 w-4 animate-spin mr-1" />
                      )}
                      手動指派等級
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() =>
                        evaluateMutation.mutate({ userId: editItem.id })
                      }
                      disabled={recordBlocked}
                    >
                      {evaluateMutation.isPending && (
                        <Loader2 className="h-4 w-4 animate-spin mr-1" />
                      )}
                      <TrendingUp className="h-4 w-4 mr-1" />
                      自動評估升級
                    </Button>
                  </div>
                </>
              ) : (
                <Button
                  onClick={() => {
                    updateMutation.mutate(
                      userUpdatePayload(editItem, editForm)
                    );
                  }}
                  disabled={recordBlocked}
                >
                  {updateMutation.isPending && (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  )}
                  儲存會員資料與身份
                </Button>
              )}
            </AdminActionBar>
          }
        />
      )}

      <Dialog
        open={!!impersonateItem}
        onOpenChange={open => {
          if (!open && !impersonateMutation.isPending) setImpersonateItem(null);
        }}
      >
        <DialogContent className={`${usersDialogClassName} sm:max-w-md`}>
          <DialogHeader>
            <DialogTitle>確認切換為會員身份</DialogTitle>
          </DialogHeader>
          <p className="break-words">
            會員：{impersonateItem?.memberNo || "無會員編號"} ·{" "}
            {impersonateItem?.name || impersonateItem?.email}
          </p>
          {impersonateMutation.error && (
            <p role="alert" className="text-sm text-destructive">
              {impersonateMutation.error.message}
            </p>
          )}
          <p className="text-sm">
            模擬登入將切換目前工作階段，以這位會員的身份進入會員中心，不是只查看資料。請先完成其他管理作業；切換時會隔離原管理員的私有資料與作業狀態。
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={impersonateMutation.isPending}
              onClick={() => setImpersonateItem(null)}
            >
              保留管理員身份
            </Button>
            <Button
              disabled={impersonateMutation.isPending}
              onClick={() => {
                if (impersonateItem)
                  impersonateMutation.mutate({ userId: impersonateItem.id });
              }}
            >
              {impersonateMutation.isPending ? "切換中…" : "確認模擬會員登入"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete User Confirm Dialog */}
      <Dialog
        open={!!deleteItem}
        onOpenChange={o => {
          if (!o) {
            setDeleteItem(null);
            setExportedData(null);
          }
        }}
      >
        <DialogContent className={`${usersDialogClassName} sm:max-w-md`}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="h-5 w-5" />
              確認刪除帳號
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm">
              <p className="font-semibold text-red-700">
                {deleteItem?.name || deleteItem?.email}
              </p>
              <p className="text-red-600 text-xs mt-1">{deleteItem?.email}</p>
              <p className="font-mono text-xs text-red-500">
                {deleteItem?.memberNo}
              </p>
            </div>
            <div className="text-sm text-muted-foreground space-y-1">
              <p className="font-medium text-foreground">
                <UiText
                  id="copy.94f973416625017ecba9"
                  fallback={"此操作將永久刪除以下資料："}
                />
              </p>
              <ul className="list-disc list-inside space-y-0.5 text-xs">
                <li>帳號基本資料與登入憑證</li>
                <li>
                  <UiText
                    id="copy.8e785a9bd5aceeca81b7"
                    fallback={"通知、收件人、錢包與交易記錄"}
                  />
                </li>
                <li>推薦獎勵與管理角色</li>
                <li>
                  <UiText
                    id="copy.37ba791f13760061a8d4"
                    fallback={"包裹與集運單將保留但解除關聯"}
                  />
                </li>
              </ul>
              <p className="text-red-600 font-medium mt-2">⚠️ 此操作無法復原</p>
            </div>
            {/* Export data before delete */}
            <div
              className={`rounded-lg p-3 text-sm border ${exportedData ? "bg-green-50 border-green-200" : "bg-amber-50 border-amber-200"}`}
            >
              {exportedData ? (
                <div className="flex items-center gap-2 text-green-700">
                  <Download className="h-4 w-4 flex-shrink-0" />
                  <span className="font-medium">
                    <UiText
                      id="copy.d68d132fba77bef7a289"
                      fallback={"資料已匯出完成，可安全刪除"}
                    />
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-amber-700 font-medium">建議先備份資料</p>
                  <p className="text-amber-600 text-xs">
                    <UiText
                      id="copy.b79a5ea3bd9f71262b79"
                      fallback={"匯出集運單與交易記錄為 CSV，方便日後查帳"}
                    />
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full border-amber-400 text-amber-700 hover:bg-amber-100"
                    onClick={handleExportBeforeDelete}
                    disabled={isExporting}
                  >
                    {isExporting ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-1" />
                    ) : (
                      <Download className="h-4 w-4 mr-1" />
                    )}
                    {isExporting
                      ? "匯出中...請稍候"
                      : "匯出集運單與交易記錄 CSV"}
                  </Button>
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">取消</Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => deleteMutation.mutate({ id: deleteItem.id })}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              )}
              {exportedData ? "確認刪除" : "直接刪除"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Password Confirm Dialog */}
      <Dialog
        open={!!resetPasswordItem}
        onOpenChange={o => !o && setResetPasswordItem(null)}
      >
        <DialogContent className={`${usersDialogClassName} sm:max-w-md`}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600">
              <KeyRound className="h-5 w-5" />
              確認重設密碼
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm">
              <p className="font-semibold text-amber-700">
                {resetPasswordItem?.name || resetPasswordItem?.email}
              </p>
              <p className="text-amber-600 text-xs mt-1">
                {resetPasswordItem?.email}
              </p>
            </div>
            <div className="text-sm space-y-2">
              <p>
                <UiText
                  id="copy.92d583b99dc40e07dae6"
                  fallback={
                    "系統將產生不可預測的隨機臨時密碼，不使用固定預設密碼，也不在此顯示。"
                  }
                />
              </p>
              {resetPasswordItem?.email ? (
                <p className="text-xs text-muted-foreground">
                  <UiText
                    id="copy.89124658048e2fc4aca7"
                    fallback={
                      "系統將自動發送 Email 通知客戶，提醒其盡快修改密碼。"
                    }
                  />
                </p>
              ) : (
                <p className="text-xs text-red-600">
                  <UiText
                    id="copy.ef16737967f98748eb02"
                    fallback={
                      "此用戶沒有 Email，請由完整管理員使用「新增／沿用倉庫帳號」設定密碼。"
                    }
                  />
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">取消</Button>
            </DialogClose>
            <Button
              className="bg-amber-600 hover:bg-amber-700"
              onClick={() =>
                resetPasswordMutation.mutate({ id: resetPasswordItem.id })
              }
              disabled={resetPasswordMutation.isPending}
            >
              {resetPasswordMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              )}
              確認重設
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {mergeOpen && (
        <AdminRecordShell
          title="帳號合併"
          summary="先核對來源與目標帳號；合併仍需確認，來源帳號將永久刪除。"
          dirty={
            !!(
              mergeSourceSearch ||
              mergeTargetSearch ||
              mergeSourceUser ||
              mergeTargetUser
            )
          }
          blocked={mergeAccountsMutation.isPending}
          onBack={() => {
            setMergeOpen(false);
            setMergeSourceSearch("");
            setMergeTargetSearch("");
            setMergeSourceUser(null);
            setMergeTargetUser(null);
          }}
          backLabel="返回會員清單"
        >
          <div className="space-y-5">
            <AdminRuleHelp title="合併規則">
              <p className="text-xs">
                <UiText
                  id="copy.afe2693ee2dba61ab5b0"
                  fallback={
                    "將「來源帳號」的所有包裹、集運單、錢包餘額、收件人等資料，全部轉移到「目標帳號」，並刪除來源帳號。任一帳號有現金帳本或非零現金餘額時不可自動合併，請聯絡客服核對。"
                  }
                />
              </p>
            </AdminRuleHelp>

            {/* Source account */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">
                來源帳號（將被刪除）
              </Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="搜尋 Email、姓名或會員編號..."
                  value={mergeSourceSearch}
                  onChange={e => {
                    setMergeSourceSearch(e.target.value);
                    setMergeSourceUser(null);
                  }}
                />
              </div>
              {mergeSourceSearch.length >= 2 &&
                mergeSourceResults &&
                !mergeSourceUser && (
                  <div className="border rounded-lg divide-y max-h-40 overflow-y-auto">
                    {mergeSourceResults.length === 0 ? (
                      <p className="text-xs text-muted-foreground p-3">
                        找不到符合的帳號
                      </p>
                    ) : (
                      mergeSourceResults.map((u: any) => (
                        <button
                          key={u.id}
                          className="min-h-11 w-full break-words text-left px-3 py-2 hover:bg-muted/50 text-sm"
                          onClick={() => {
                            setMergeSourceUser(u);
                            setMergeSourceSearch(u.email || u.name || "");
                          }}
                        >
                          <span className="font-medium">
                            {u.name || "(無名稱)"}
                          </span>
                          <span className="text-muted-foreground ml-2 text-xs">
                            {u.email}
                          </span>
                          <span className="text-primary ml-2 text-xs font-mono">
                            {u.memberNo}
                          </span>
                          {u.lineUserId && (
                            <span className="ml-2 text-xs bg-green-100 text-green-700 px-1.5 rounded">
                              LINE
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              {mergeSourceUser && (
                <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg p-2.5 text-sm">
                  <div className="min-w-0 flex-1 break-words">
                    <span className="font-medium text-red-800">
                      {mergeSourceUser.name || "(無名稱)"}
                    </span>
                    <span className="text-red-600 ml-2 text-xs">
                      {mergeSourceUser.email}
                    </span>
                    <span className="text-red-500 ml-2 text-xs font-mono">
                      {mergeSourceUser.memberNo}
                    </span>
                    {mergeSourceUser.lineUserId && (
                      <span className="ml-2 text-xs bg-green-100 text-green-700 px-1.5 rounded">
                        LINE
                      </span>
                    )}
                  </div>
                  <button
                    aria-label="清除來源帳號"
                    className="min-h-11 min-w-11 shrink-0 text-red-400 hover:text-red-600 text-xs"
                    onClick={() => {
                      setMergeSourceUser(null);
                      setMergeSourceSearch("");
                    }}
                  >
                    清除
                  </button>
                </div>
              )}
            </div>

            {/* Target account */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">
                <UiText
                  id="copy.c696cb07cc0661225b0c"
                  fallback={"目標帳號（資料保留到此帳號）"}
                />
              </Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="搜尋 Email、姓名或會員編號..."
                  value={mergeTargetSearch}
                  onChange={e => {
                    setMergeTargetSearch(e.target.value);
                    setMergeTargetUser(null);
                  }}
                />
              </div>
              {mergeTargetSearch.length >= 2 &&
                mergeTargetResults &&
                !mergeTargetUser && (
                  <div className="border rounded-lg divide-y max-h-40 overflow-y-auto">
                    {mergeTargetResults.length === 0 ? (
                      <p className="text-xs text-muted-foreground p-3">
                        找不到符合的帳號
                      </p>
                    ) : (
                      mergeTargetResults.map((u: any) => (
                        <button
                          key={u.id}
                          className="min-h-11 w-full break-words text-left px-3 py-2 hover:bg-muted/50 text-sm"
                          onClick={() => {
                            setMergeTargetUser(u);
                            setMergeTargetSearch(u.email || u.name || "");
                          }}
                        >
                          <span className="font-medium">
                            {u.name || "(無名稱)"}
                          </span>
                          <span className="text-muted-foreground ml-2 text-xs">
                            {u.email}
                          </span>
                          <span className="text-primary ml-2 text-xs font-mono">
                            {u.memberNo}
                          </span>
                          {u.lineUserId && (
                            <span className="ml-2 text-xs bg-green-100 text-green-700 px-1.5 rounded">
                              LINE
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              {mergeTargetUser && (
                <div className="flex items-center gap-2 bg-green-50 border border-green-200 rounded-lg p-2.5 text-sm">
                  <div className="min-w-0 flex-1 break-words">
                    <span className="font-medium text-green-800">
                      {mergeTargetUser.name || "(無名稱)"}
                    </span>
                    <span className="text-green-600 ml-2 text-xs">
                      {mergeTargetUser.email}
                    </span>
                    <span className="text-green-500 ml-2 text-xs font-mono">
                      {mergeTargetUser.memberNo}
                    </span>
                    {mergeTargetUser.lineUserId && (
                      <span className="ml-2 text-xs bg-green-100 text-green-700 px-1.5 rounded">
                        LINE
                      </span>
                    )}
                  </div>
                  <button
                    aria-label="清除目標帳號"
                    className="min-h-11 min-w-11 shrink-0 text-green-400 hover:text-green-600 text-xs"
                    onClick={() => {
                      setMergeTargetUser(null);
                      setMergeTargetSearch("");
                    }}
                  >
                    清除
                  </button>
                </div>
              )}
            </div>

            {/* Merge preview */}
            {mergeSourceUser &&
              mergeTargetUser &&
              mergeSourceUser.id !== mergeTargetUser.id && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-800">
                  <p className="font-medium mb-1">合併確認</p>
                  <p className="text-xs">
                    將把{" "}
                    <strong>
                      {mergeSourceUser.name || mergeSourceUser.email}
                    </strong>{" "}
                    的所有資料轉移到{" "}
                    <strong>
                      {mergeTargetUser.name || mergeTargetUser.email}
                    </strong>
                    <UiText
                      id="copy.f447ab62b7f92d8e8750"
                      fallback={"，並永久刪除來源帳號。此操作無法復原。"}
                    />
                  </p>
                </div>
              )}
            {mergeSourceUser &&
              mergeTargetUser &&
              mergeSourceUser.id === mergeTargetUser.id && (
                <p className="text-sm text-red-600">
                  <UiText
                    id="copy.9e639e6021bfc5d79c97"
                    fallback={"⚠️ 來源帳號與目標帳號不能相同"}
                  />
                </p>
              )}
          </div>
          <AdminActionBar
            status={
              mergeAccountsMutation.error?.message ||
              (mergeAccountsMutation.isPending
                ? "正在確認合併結果，請勿重複送出。"
                : "確認前不會轉移資料或刪除來源帳號。")
            }
          >
            <Button
              className="bg-violet-600 hover:bg-violet-700"
              disabled={
                !mergeSourceUser ||
                !mergeTargetUser ||
                mergeSourceUser?.id === mergeTargetUser?.id ||
                mergeAccountsMutation.isPending
              }
              onClick={() => {
                if (!mergeSourceUser || !mergeTargetUser) return;
                if (
                  !confirm(
                    `確定要將「${mergeSourceUser.name || mergeSourceUser.email}」合併到「${mergeTargetUser.name || mergeTargetUser.email}」？\n\n此操作無法復原，來源帳號將被永久刪除。`
                  )
                )
                  return;
                mergeAccountsMutation.mutate({
                  sourceId: mergeSourceUser.id,
                  targetId: mergeTargetUser.id,
                });
              }}
            >
              {mergeAccountsMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              )}
              確認合併
            </Button>
          </AdminActionBar>
        </AdminRecordShell>
      )}
    </div>
  );
}
