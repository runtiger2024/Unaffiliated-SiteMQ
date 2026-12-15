import { useWACurrent } from "./v402WA/core";
import { PermissionMatrixPanel } from "./v402WA/PermissionMatrixPanel";
import { useWASession, safeOperationError } from "./v402WA/core";
import { useAuth } from "@/_core/hooks/useAuth";
import { warehouseAccountError } from "@/components/WarehouseAccountDialog";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ShieldCheck, Loader2, Plus, Edit, Trash2, Users, KeyRound, Warehouse } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PERMISSION_GROUPS, PERMISSION_LABELS, type PermissionModule } from "../../../../shared/permissions";

export default function AdminRoles() {
  return <AdminDashboardLayout><RolesSession /></AdminDashboardLayout>;
}

function RolesSession(){const scope=useWASession();return <AdminRolesContent key={scope.epoch}/>;}
interface RoleForm {
  id?: number;
  name: string;
  description: string;
  permissions: string[];
  isActive: boolean;
}

const emptyForm: RoleForm = {
  name: "", description: "", permissions: [], isActive: true,
};

function AdminRolesContent() {
  const waCurrent = useWACurrent();
  const { user, loading: authLoading } = useAuth();
  const grants = trpc.adminRoles.myPermissions.useQuery(undefined, { retry: false });
  const canSeed = !authLoading && !!user && (user.role === "admin" || !grants.isLoading && !grants.isError && !!grants.data?.includes("super_admin"));
  const [editItem, setEditItem] = useState<RoleForm | null>(null);
  const [showDialog, setShowDialog] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const [seedFeedback, setSeedFeedback] = useState("");
  const [seedError, setSeedError] = useState(false);

  const utils = trpc.useUtils();
  const { data: roles, isLoading, isError, error: rolesError, refetch: refetchRoles } = trpc.adminRoles.list.useQuery(undefined, { retry: false });

  const scopeOptions = trpc.adminRoles.warehouseScopeOptions.useQuery(undefined, { enabled: showDialog });
  const originalScopes = roles?.find(role => role.id === editItem?.id)?.permissions ?? [];
  const selectedScopes = editItem?.permissions.filter(p => p.startsWith("warehouse_scope:")) ?? [];
  const unavailableScopes = selectedScopes.filter(p => !scopeOptions.data?.some(w => p === `warehouse_scope:${w.id}`));

  const seedWarehouseRoleMutation = trpc.warehouse.seedWarehouseRole.useMutation({
    retry: false,
    onSuccess: (data) => { if (!waCurrent()) return;
      setSeedFeedback(data.message); setSeedError(false);
      toast.success(data.message);
      utils.adminRoles.list.invalidate();
    },
    onError: (e) => { if (!waCurrent()) return; const message = warehouseAccountError(e, "seed"); setSeedFeedback(message); setSeedError(true); toast.error(message); },
  });

  const upsertMutation = trpc.adminRoles.upsert.useMutation({
    onSuccess: () => { if (!waCurrent()) return;
      toast.success(editItem?.id ? "角色已更新" : "角色已建立");
      setShowDialog(false);
      setEditItem(null);
      utils.adminRoles.list.invalidate();
    },
    onError: (e) => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });

  const deleteMutation = trpc.adminRoles.delete.useMutation({
    onSuccess: () => { if (!waCurrent()) return;
      toast.success("角色已刪除");
      setDeleteConfirm(null);
      utils.adminRoles.list.invalidate();
    },
    onError: (e) => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });

  const openCreate = () => {
    setEditItem({ ...emptyForm });
    setShowDialog(true);
  };

  const openEdit = (role: any) => {
    setEditItem({
      id: role.id,
      name: role.name,
      description: role.description ?? "",
      permissions: role.permissions ?? [],
      isActive: role.isActive,
    });
    setShowDialog(true);
  };

  const togglePermission = (perm: string) => {
    if (!editItem) return;
    const perms = editItem.permissions.includes(perm)
      ? editItem.permissions.filter(p => p !== perm)
      : [...editItem.permissions, perm];
    setEditItem({ ...editItem, permissions: perms });
  };

  const toggleGroup = (modules: PermissionModule[]) => {
    if (!editItem) return;
    const allSelected = modules.every(m => editItem.permissions.includes(m));
    if (allSelected) {
      setEditItem({ ...editItem, permissions: editItem.permissions.filter(p => !(modules as string[]).includes(p)) });
    } else {
      const newPerms = Array.from(new Set([...editItem.permissions, ...(modules as string[])]));
      setEditItem({ ...editItem, permissions: newPerms });
    }
  };

  const selectAll = () => {
    if (!editItem) return;
    const allModules = PERMISSION_GROUPS.flatMap(g => g.modules);
    const allSelected = allModules.every(m => editItem.permissions.includes(m));
    const otherPermissions = editItem.permissions.filter(p => !allModules.some(module => module === p));
    setEditItem({ ...editItem, permissions: allSelected ? otherPermissions : [...otherPermissions, ...allModules] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">角色權限管理</h1>
          <p className="text-muted-foreground">建立管理員角色並分配功能模組存取權限</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => { if (!canSeed || seedWarehouseRoleMutation.isPending) return; setSeedFeedback(""); seedWarehouseRoleMutation.mutate(); }}
            disabled={!canSeed || seedWarehouseRoleMutation.isPending}
            title={!canSeed ? "僅完整系統管理員可建立倉庫員工模板" : undefined}
            className="gap-2 text-primary border-primary/30 hover:bg-primary/10"
          >
            {seedWarehouseRoleMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Warehouse className="h-4 w-4" />
            )}
            建立倉庫員工角色
          </Button>
          <Button onClick={openCreate}><Plus className="h-4 w-4 mr-1" />新增角色</Button>
        </div>
      </div>

      <p className="text-sm text-muted-foreground">倉庫員工模板僅完整系統管理員可建立。新模板只包含到貨入庫、倉庫查件，不含全站包裹管理；倉庫範圍需另行明確設定或透過新增員工指定。同名角色已存在時沿用原設定，不變更權限、倉庫範圍或啟停狀態。</p>
      {seedFeedback && <p role={seedError ? "alert" : "status"} className={seedError ? "text-sm text-destructive" : "text-sm text-primary"}>{seedFeedback}</p>}
      <PermissionMatrixPanel/>
      <section aria-label="人員角色指派" className="rounded-lg border p-4 space-y-2">
        <h2 className="text-base font-medium">指派人員</h2>
        <p className="text-sm text-muted-foreground">本頁維護角色能做的工作與指定倉庫；人員一律從用戶管理選取後，在「角色權限」分頁指派。此處不另設第二套指派表單。</p>
        <a className="text-sm text-primary underline" href="/admin/users">前往用戶管理指派角色</a>
      </section>
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : isError ? (
        <div role="alert" className="rounded-lg border p-4"><p>{safeOperationError(rolesError)}</p><Button variant="outline" onClick={() => refetchRoles()}>重新讀取角色</Button></div>
      ) : !roles || roles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-16">
            <ShieldCheck className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <p className="text-muted-foreground mb-4">尚未建立任何管理員角色</p>
            <Button onClick={openCreate}><Plus className="h-4 w-4 mr-1" />建立第一個角色</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {roles.map((role: any) => (
            <Card key={role.id} className={`${!role.isActive ? "opacity-60" : ""}`}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                      <KeyRound className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <CardTitle className="text-base">{role.name}</CardTitle>
                      <p className="text-xs text-muted-foreground">{role.permissions?.length ?? 0} 個權限</p>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(role)}>
                      <Edit className="h-4 w-4" />
                    </Button>
                    {!role.isSystem && (
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setDeleteConfirm(role.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {role.description && <p className="text-muted-foreground">{role.description}</p>}
                <div className="flex flex-wrap gap-1.5">
                  {(role.permissions ?? []).slice(0, 8).map((p: string) => (
                    <span key={p} className="text-xs bg-muted px-2 py-0.5 rounded">
                      {PERMISSION_LABELS[p as PermissionModule] || p}
                    </span>
                  ))}
                  {(role.permissions?.length ?? 0) > 8 && (
                    <span className="text-xs text-muted-foreground">+{role.permissions.length - 8} 更多</span>
                  )}
                </div>
                {role.isSystem && <span className="text-xs text-primary">系統內建角色</span>}
                {!role.isActive && <span className="text-xs text-destructive">已停用</span>}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create/Edit Dialog */}
      <Dialog open={showDialog} onOpenChange={(o) => { if (!o) { setShowDialog(false); setEditItem(null); } }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editItem?.id ? "編輯角色" : "新增角色"}</DialogTitle>
          </DialogHeader>
          {editItem && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>角色名稱 *</Label>
                  <Input value={editItem.name} onChange={(e) => setEditItem({ ...editItem, name: e.target.value })} placeholder="例：倉庫管理員" />
                </div>
                <div className="flex items-end gap-2">
                  <div className="flex items-center gap-2">
                    <Switch checked={editItem.isActive} onCheckedChange={(v) => setEditItem({ ...editItem, isActive: v })} />
                    <Label>啟用</Label>
                  </div>
                </div>
              </div>
              <div>
                <Label>角色描述</Label>
                <Textarea value={editItem.description} onChange={(e) => setEditItem({ ...editItem, description: e.target.value })} placeholder="描述此角色的職責範圍..." rows={2} />
              </div>

              <div className="border-t pt-4">
                <div className="flex items-center justify-between mb-4">
                  <h4 className="font-medium">功能權限</h4>
                  <Button variant="outline" size="sm" onClick={selectAll}>
                    {PERMISSION_GROUPS.flatMap(g => g.modules).every(m => editItem.permissions.includes(m)) ? "取消全選" : "全選"}
                  </Button>
                </div>
                <div className="space-y-4">
                  {PERMISSION_GROUPS.map((group) => {
                    const allSelected = group.modules.every(m => editItem.permissions.includes(m));
                    const someSelected = group.modules.some(m => editItem.permissions.includes(m));
                    return (
                      <div key={group.label} className="border rounded-lg p-3">
                        <div className="flex items-center gap-2 mb-2">
                          <Checkbox
                            checked={allSelected}
                            onCheckedChange={() => toggleGroup(group.modules)}
                            className={someSelected && !allSelected ? "opacity-50" : ""}
                          />
                          <span className="font-medium text-sm">{group.label}</span>
                          <span className="text-xs text-muted-foreground">
                            ({group.modules.filter(m => editItem.permissions.includes(m)).length}/{group.modules.length})
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 ml-6">
                          {group.modules.map((mod) => (
                            <label key={mod} className="flex items-center gap-2 cursor-pointer text-sm">
                              <Checkbox
                                checked={editItem.permissions.includes(mod)}
                                onCheckedChange={() => togglePermission(mod)}
                              />
                              <span>{PERMISSION_LABELS[mod]}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <section aria-label="指定倉庫作業範圍" className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-3">
                <h4 className="font-medium text-primary flex items-center gap-2"><Warehouse className="h-4 w-4" />指定倉庫作業範圍</h4>
                <p className="text-sm text-muted-foreground">逐倉授權，不提供所有倉庫或萬用範圍。功能權限全選不會選取或清除倉庫範圍。</p>
                <p className="text-xs text-muted-foreground">商城貨態需另選「商城訂單管理」；後續入庫／集運作業仍需「掃碼入庫」或「集運單管理」。範圍選擇不會自動增加功能權限。停用倉庫不可新授權，原有範圍可保留或移除。</p>
                {scopeOptions.isLoading ? <p role="status" className="text-sm text-muted-foreground">正在讀取倉庫範圍…</p> : scopeOptions.error ? (
                  <div role="alert" className="text-sm text-destructive">倉庫範圍讀取失敗。<Button variant="outline" size="sm" onClick={() => scopeOptions.refetch()}>重試</Button></div>
                ) : (
                  <div className="space-y-2">
                    {!scopeOptions.data?.length && <p className="text-sm text-muted-foreground">目前沒有可設定的倉庫。</p>}
                    {scopeOptions.data?.map(warehouse => {
                      const permission = `warehouse_scope:${warehouse.id}`;
                      const canRetain = originalScopes.includes(permission);
                      return <label key={warehouse.id} className="flex items-center gap-2 text-sm">
                        <Checkbox checked={editItem.permissions.includes(permission)} disabled={!warehouse.isActive && !canRetain} onCheckedChange={() => togglePermission(permission)} />
                        <span>{warehouse.name}（{warehouse.code}／#{warehouse.id}）{!warehouse.isActive && (canRetain ? " — 已停用，原授權可保留" : " — 已停用，不可新授權")}</span>
                      </label>;
                    })}
                    {unavailableScopes.map(permission => <label key={permission} className="flex items-center gap-2 text-sm text-destructive">
                      <Checkbox checked onCheckedChange={() => togglePermission(permission)} />
                      <span>{permission} — 倉庫不存在或範圍無效，請移除後儲存</span>
                    </label>)}
                  </div>
                )}
                {selectedScopes.length === 0 && <p className="text-xs text-muted-foreground">未授予任何指定倉庫作業範圍。</p>}
              </section>

              <DialogFooter>
                <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
                <Button onClick={() => upsertMutation.mutate(editItem)} disabled={upsertMutation.isPending || !editItem.name || (selectedScopes.length > 0 && (scopeOptions.isLoading || !!scopeOptions.error || unavailableScopes.length > 0))}>
                  {upsertMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                  {editItem.id ? "更新" : "建立"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirm */}
      <Dialog open={deleteConfirm !== null} onOpenChange={(o) => !o && setDeleteConfirm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>確認刪除</DialogTitle></DialogHeader>
          <p className="text-muted-foreground">確定要刪除此角色嗎？已指派此角色的管理員將失去對應權限。</p>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
            <Button variant="destructive" onClick={() => deleteConfirm && deleteMutation.mutate({ id: deleteConfirm })} disabled={deleteMutation.isPending}>
              {deleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}刪除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
