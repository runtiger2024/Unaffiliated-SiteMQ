import { useWACurrent, useWASession, safeOperationError } from "./v402WA/core";
import { PermissionMatrixPanel } from "./v402WA/PermissionMatrixPanel";
import { useAuth } from "@/_core/hooks/useAuth";
import { warehouseAccountError } from "@/components/WarehouseAccountDialog";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { AdminRuleHelp, AdminWorkSections } from "@/components/admin/AdminWorkspaces";
import { RoleEditor, roleSaveBlocked, rolePermissionLabel, type RoleForm } from "@/components/admin/workspace-31-role-editor";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ShieldCheck, Loader2, Plus, Edit, Trash2, KeyRound, Warehouse } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export default function AdminRoles() {
  return <AdminDashboardLayout><RolesSession /></AdminDashboardLayout>;
}
function RolesSession() { const scope = useWASession(); return <AdminRolesContent key={scope.epoch} />; }
const emptyForm: RoleForm = { name: "", description: "", permissions: [], isActive: true };

function AdminRolesContent() {
  const waCurrent = useWACurrent();
  const { user, loading: authLoading } = useAuth();
  const grants = trpc.adminRoles.myPermissions.useQuery(undefined, { retry: false });
  const canSeed = !authLoading && !!user && (user.role === "admin" || !grants.isLoading && !grants.isError && !!grants.data?.includes("super_admin"));
  const [editItem, setEditItem] = useState<RoleForm | null>(null);
  const [originalForm, setOriginalForm] = useState<RoleForm>(emptyForm);
  const [showDialog, setShowDialog] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const [seedFeedback, setSeedFeedback] = useState("");
  const [seedError, setSeedError] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveFeedback, setSaveFeedback] = useState("");
  const [query, setQuery] = useState("");
  const [work, setWork] = useState("roles");
  const utils = trpc.useUtils();
  const { data: roles, isLoading, isError, error: rolesError, refetch: refetchRoles } = trpc.adminRoles.list.useQuery(undefined, { retry: false });
  const scopeOptions = trpc.adminRoles.warehouseScopeOptions.useQuery(undefined, { enabled: showDialog });
  const originalScopes = roles?.find(role => role.id === editItem?.id)?.permissions ?? [];
  const needle = query.trim().toLocaleLowerCase();
  const filteredRoles = roles?.filter(role => !needle || `${role.name} ${role.description ?? ""}`.toLocaleLowerCase().includes(needle));

  const seedWarehouseRoleMutation = trpc.warehouse.seedWarehouseRole.useMutation({
    retry: false,
    onSuccess: data => { if (!waCurrent()) return;
      setSeedFeedback(data.message); setSeedError(false); toast.success(data.message); utils.adminRoles.list.invalidate();
    },
    onError: e => { if (!waCurrent()) return; const message = warehouseAccountError(e, "seed"); setSeedFeedback(message); setSeedError(true); toast.error(message); },
  });
  const upsertMutation = trpc.adminRoles.upsert.useMutation({
    onSuccess: () => { if (!waCurrent()) return;
      const message = editItem?.id ? "角色已更新" : "角色已建立";
      toast.success(message); setSaveFeedback(message); setShowDialog(false); setEditItem(null); utils.adminRoles.list.invalidate();
    },
    onError: e => { if (!waCurrent()) return; const message = safeOperationError(e); setSaveError(message); toast.error(message); },
  });
  const deleteMutation = trpc.adminRoles.delete.useMutation({
    onSuccess: () => { if (!waCurrent()) return;
      toast.success("角色已刪除"); setDeleteConfirm(null); utils.adminRoles.list.invalidate();
    },
    onError: e => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });
  const openCreate = () => {
    const form = { ...emptyForm, permissions: [] };
    setOriginalForm(form); setEditItem(form); setSaveError(""); setSaveFeedback(""); setShowDialog(true);
  };
  const openEdit = (role: NonNullable<typeof roles>[number]) => {
    const form = { id: role.id, name: role.name, description: role.description ?? "", permissions: [...(role.permissions ?? [])], isActive: role.isActive };
    setOriginalForm(form); setEditItem(form); setSaveError(""); setSaveFeedback(""); setShowDialog(true);
  };
  const closeEditor = () => { setShowDialog(false); setEditItem(null); setSaveError(""); };
  const saveRole = () => {
    if (!waCurrent() || !editItem || upsertMutation.isPending || roleSaveBlocked(editItem, scopeOptions.data, scopeOptions.isLoading, !!scopeOptions.error)) return;
    setSaveError(""); upsertMutation.mutate(editItem);
  };

  return <div className="min-w-0 space-y-6">
    <div hidden={showDialog} inert={showDialog ? true : undefined} className="min-w-0 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">角色權限管理</h1>
        <p className="text-muted-foreground">管理角色、功能權限與指定倉庫範圍</p>
      </div>
      <section aria-label="人員角色指派" className="space-y-2 rounded-lg border p-4">
        <h2 className="text-base font-medium">指派人員</h2>
        <p className="text-sm text-muted-foreground">本頁維護角色能做的工作與指定倉庫；人員一律從用戶管理選取後，在「角色權限」分頁指派。</p>
        <a className="inline-flex min-h-11 items-center text-sm text-primary underline" href="/admin/users">前往用戶管理指派角色</a>
      </section>
      <AdminWorkSections active={work} onSelect={setWork} label="角色權限工作" sections={[
        { id: "roles", label: "角色清單", content: <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Input aria-label="搜尋角色" placeholder="搜尋角色名稱或職責說明" value={query} onChange={e => setQuery(e.target.value)} className="min-h-11 sm:flex-1" />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => { if (!canSeed || seedWarehouseRoleMutation.isPending) return; setSeedFeedback(""); seedWarehouseRoleMutation.mutate(); }} disabled={!canSeed || seedWarehouseRoleMutation.isPending} title={!canSeed ? "僅完整系統管理員可建立倉庫員工模板" : undefined} className="min-h-11 gap-2 whitespace-normal border-primary/30 text-primary hover:bg-primary/10">
                {seedWarehouseRoleMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Warehouse className="h-4 w-4" />}套用倉庫員工角色模板
              </Button>
              <Button type="button" className="min-h-11" onClick={openCreate}><Plus className="mr-1 h-4 w-4" />新增角色</Button>
            </div>
          </div>
          {!canSeed && <p className="text-sm text-muted-foreground">僅完整系統管理員可套用倉庫員工角色模板。</p>}
          <AdminRuleHelp title="倉庫員工角色模板">新模板只包含到貨入庫、倉庫查件，不含全站包裹管理；倉庫範圍需另行明確設定或透過新增員工指定。同名角色已存在時沿用原設定，不變更權限、倉庫範圍或啟停狀態。</AdminRuleHelp>
          {seedFeedback && <p role={seedError ? "alert" : "status"} className={seedError ? "text-sm text-destructive" : "text-sm text-primary"}>{seedFeedback}</p>}
          {saveFeedback && <p role="status" className="text-sm text-primary">{saveFeedback}。可繼續查閱角色或前往用戶管理指派人員。</p>}
          {isLoading ? <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
            : isError ? <div role="alert" className="rounded-lg border p-4"><p>{safeOperationError(rolesError)}</p><Button type="button" variant="outline" onClick={() => refetchRoles()}>重新讀取角色</Button></div>
            : !roles || roles.length === 0 ? <Card><CardContent className="flex flex-col items-center py-16"><ShieldCheck className="mb-4 h-12 w-12 text-muted-foreground/30" /><p className="mb-4 text-muted-foreground">尚未建立任何管理員角色</p><Button type="button" onClick={openCreate}><Plus className="mr-1 h-4 w-4" />建立第一個角色</Button></CardContent></Card>
            : !filteredRoles?.length ? <p className="rounded-lg border p-4 text-sm text-muted-foreground">沒有符合搜尋條件的角色。</p>
            : <div className="grid min-w-0 gap-4 md:grid-cols-2 lg:grid-cols-3">{filteredRoles.map(role => <Card key={role.id} className={`min-w-0 ${!role.isActive ? "opacity-60" : ""}`}>
              <CardHeader className="space-y-3 pb-3">
                <div className="flex items-center gap-2"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10"><KeyRound className="h-5 w-5 text-primary" /></div><div className="min-w-0"><CardTitle className="break-words text-base">{role.name}</CardTitle><p className="text-xs text-muted-foreground">{(role.permissions ?? []).filter(p => !p.startsWith("warehouse_scope:")).length} 個功能權限 · {(role.permissions ?? []).filter(p => p.startsWith("warehouse_scope:")).length} 個指定倉庫範圍</p></div></div>
                <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" className="min-h-11" onClick={() => openEdit(role)}><Edit className="mr-1 h-4 w-4" />編輯角色</Button>{!role.isSystem && <Button type="button" variant="outline" className="min-h-11 text-destructive" onClick={() => setDeleteConfirm(role.id)}><Trash2 className="mr-1 h-4 w-4" />刪除角色</Button>}</div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {role.description && <p className="break-words text-muted-foreground">{role.description}</p>}
                <div className="flex flex-wrap gap-1.5">{(role.permissions ?? []).slice(0, 8).map(p => <span key={p} className="break-all rounded bg-muted px-2 py-0.5 text-xs">{rolePermissionLabel(p)}</span>)}{(role.permissions?.length ?? 0) > 8 && <span className="text-xs text-muted-foreground">+{role.permissions.length - 8} 更多</span>}</div>
                <div className="flex flex-wrap gap-2">{role.isSystem && <span className="text-xs text-primary">系統內建角色，不能刪除</span>}<span className={role.isActive ? "text-xs text-primary" : "text-xs text-destructive"}>{role.isActive ? "已啟用" : "已停用"}</span></div>
              </CardContent>
            </Card>)}</div>}
        </> },
        { id: "matrix", label: "權限對照", content: <PermissionMatrixPanel /> },
      ]} />
    </div>
    {showDialog && editItem && <RoleEditor form={editItem} original={originalForm} originalScopes={originalScopes} warehouses={scopeOptions.data} scopeLoading={scopeOptions.isLoading} scopeError={!!scopeOptions.error} onRetryScopes={() => scopeOptions.refetch()} onChange={setEditItem} onBack={closeEditor} onSave={saveRole} saving={upsertMutation.isPending} saveError={saveError} />}
    <Dialog open={deleteConfirm !== null} onOpenChange={o => !o && setDeleteConfirm(null)}>
      <DialogContent>
        <DialogHeader><DialogTitle>確認刪除角色</DialogTitle></DialogHeader>
        <p className="break-words font-medium">{roles?.find(role => role.id === deleteConfirm)?.name}</p>
        <p className="text-muted-foreground">確定要刪除此角色嗎？已指派此角色的管理員將失去對應權限。</p>
        <DialogFooter><DialogClose asChild><Button type="button" variant="outline">取消</Button></DialogClose><Button type="button" variant="destructive" onClick={() => { if (deleteConfirm && !roles?.find(role => role.id === deleteConfirm)?.isSystem) deleteMutation.mutate({ id: deleteConfirm }); }} disabled={deleteMutation.isPending}>{deleteMutation.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}確認刪除角色</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
