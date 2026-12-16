import { useState } from "react";
import { UiText } from "@/components/UiText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, Warehouse } from "lucide-react";
import { AdminActionBar, AdminRecordShell, AdminRuleHelp, AdminWorkSections } from "./AdminWorkspaces";
import { PERMISSION_GROUPS, PERMISSION_LABELS, type PermissionModule } from "../../../../shared/permissions";

export interface RoleForm {
  id?: number;
  name: string;
  description: string;
  permissions: string[];
  isActive: boolean;
}
export interface RoleWarehouse { id: number; name: string; code: string; isActive: boolean }
export const ROLE_STEPS = [
  { id: "name", label: "名稱" }, { id: "work", label: "可做的工作" },
  { id: "warehouses", label: "可用倉庫" }, { id: "review", label: "確認" },
] as const;

export function toggleRolePermission(form: RoleForm, permission: string): RoleForm {
  return { ...form, permissions: form.permissions.includes(permission)
    ? form.permissions.filter(p => p !== permission) : [...form.permissions, permission] };
}
export function toggleRoleModules(form: RoleForm, modules: readonly PermissionModule[]): RoleForm {
  const allSelected = modules.every(module => form.permissions.includes(module));
  const others = form.permissions.filter(p => !modules.some(module => module === p));
  return { ...form, permissions: allSelected ? others : Array.from(new Set([...form.permissions, ...modules])) };
}
export function roleChanges(before: RoleForm, after: RoleForm) {
  const added = after.permissions.filter(p => !before.permissions.includes(p));
  const removed = before.permissions.filter(p => !after.permissions.includes(p));
  const isScope = (p: string) => p.startsWith("warehouse_scope:");
  return {
    addedWork: added.filter(p => !isScope(p)), removedWork: removed.filter(p => !isScope(p)),
    addedScopes: added.filter(isScope), removedScopes: removed.filter(isScope),
    dirty: before.name !== after.name || before.description !== after.description || before.isActive !== after.isActive || added.length > 0 || removed.length > 0,
  };
}
export function roleSaveBlocked(form: RoleForm, scopes: readonly RoleWarehouse[] | undefined, loading: boolean, error: boolean) {
  const selected = form.permissions.filter(p => p.startsWith("warehouse_scope:"));
  return !form.name || (selected.length > 0 && (loading || error || selected.some(p => !scopes?.some(w => p === `warehouse_scope:${w.id}`))));
}
export function rolePermissionLabel(permission: string, warehouses: readonly RoleWarehouse[] = []) {
  if (permission.startsWith("warehouse_scope:")) {
    const warehouse = warehouses.find(w => permission === `warehouse_scope:${w.id}`);
    return warehouse ? `${warehouse.name}（${warehouse.code}／#${warehouse.id}）${warehouse.isActive ? "" : " — 已停用"}` : permission;
  }
  return PERMISSION_LABELS[permission as PermissionModule] || permission;
}

export function RoleChangeReview({ before, after, warehouses }: { before: RoleForm; after: RoleForm; warehouses?: readonly RoleWarehouse[] }) {
  const changes = roleChanges(before, after);
  const changeList = (label: string, permissions: string[]) => <section className="space-y-2" aria-label={label}>
    <h4 className="font-medium">{label}</h4>
    {permissions.length ? <ul className="list-inside list-disc space-y-1 break-words">{permissions.map(p => <li key={p}>{rolePermissionLabel(p, warehouses)}</li>)}</ul> : <p className="text-sm text-muted-foreground">無</p>}
  </section>;
  return <section className="space-y-4 rounded-lg border p-4" aria-label="本次角色變更">
    <h3 className="font-semibold">確認本次角色變更</h3>
    <dl className="grid gap-2 text-sm">
      <div><dt className="font-medium">角色名稱</dt><dd className="break-words">{before.id ? `${before.name} → ` : "新增："}{after.name || "尚未填寫"}</dd></div>
      <div><dt className="font-medium">職責說明</dt><dd className="whitespace-pre-wrap break-words">{before.description !== after.description ? `${before.description || "未填寫"} → ` : ""}{after.description || "未填寫"}</dd></div>
      <div><dt className="font-medium">啟停狀態</dt><dd>{before.id && before.isActive !== after.isActive ? `${before.isActive ? "已啟用" : "未啟用"} → ` : ""}{after.isActive ? "已啟用" : "未啟用"}</dd></div>
    </dl>
    <div className="grid gap-4 sm:grid-cols-2">
      {changeList("新增功能權限", changes.addedWork)}{changeList("移除功能權限", changes.removedWork)}
      {changeList("新增倉庫範圍", changes.addedScopes)}{changeList("移除倉庫範圍", changes.removedScopes)}
    </div>
    <section className="space-y-2 border-t pt-3" aria-label="儲存後角色設定">
      <h4 className="font-medium">儲存後角色設定</h4>
      <p className="break-words text-sm">可做的工作：{after.permissions.filter(p => !p.startsWith("warehouse_scope:")).map(p => rolePermissionLabel(p)).join("、") || "未授予"}</p>
      <p className="break-words text-sm">可用倉庫：{after.permissions.filter(p => p.startsWith("warehouse_scope:")).map(p => rolePermissionLabel(p, warehouses)).join("、") || "未授予指定倉庫範圍"}</p>
    </section>
    <p className="text-sm text-muted-foreground">僅儲存此角色的名稱、職責說明、功能權限、倉庫範圍與啟停狀態，不指派人員、不執行其他業務操作。</p>
  </section>;
}

export function RoleEditor({ form, original, originalScopes, warehouses, scopeLoading, scopeError, onRetryScopes, onChange, onBack, onSave, saving, saveError }: {
  form: RoleForm; original: RoleForm; originalScopes: readonly string[]; warehouses?: readonly RoleWarehouse[];
  scopeLoading: boolean; scopeError: boolean; onRetryScopes: () => void;
  onChange: (form: RoleForm) => void; onBack: () => void; onSave: () => void; saving: boolean; saveError: string;
}) {
  const [step, setStep] = useState<string>("name");
  const selectedScopes = form.permissions.filter(p => p.startsWith("warehouse_scope:"));
  const unavailableScopes = selectedScopes.filter(p => !warehouses?.some(w => p === `warehouse_scope:${w.id}`));
  const saveBlocked = roleSaveBlocked(form, warehouses, scopeLoading, scopeError);
  const stepIndex = ROLE_STEPS.findIndex(s => s.id === step);
  return <AdminRecordShell title={form.id ? `編輯角色：${form.name || "尚未命名"}` : "新增角色"}
    summary={<span>{form.id ? `角色編號 #${form.id} · ` : "新角色 · "}{form.isActive ? "已啟用" : "未啟用"} · {form.permissions.filter(p => !p.startsWith("warehouse_scope:")).length} 個功能權限 · {selectedScopes.length} 個指定倉庫範圍</span>}
    onBack={onBack} dirty={roleChanges(original, form).dirty} blocked={saving} backLabel="返回角色清單">
    <fieldset disabled={saving} className="min-w-0 space-y-4">
      <AdminWorkSections active={step} onSelect={setStep} disabled={saving} label="角色編輯步驟" sections={[
        { id: "name", label: "名稱", content: <section className="space-y-4 rounded-lg border p-4">
          <h3 className="font-semibold">角色名稱與職責</h3>
          <div><Label htmlFor="role-name">角色名稱 *</Label><Input id="role-name" value={form.name} onChange={e => onChange({ ...form, name: e.target.value })} placeholder="例：倉庫管理員" /></div>
          <div><Label htmlFor="role-description">職責說明</Label><Textarea id="role-description" value={form.description} onChange={e => onChange({ ...form, description: e.target.value })} placeholder="描述此角色的職責範圍…" rows={3} /></div>
          <div className="flex items-center gap-3"><Switch id="role-active" checked={form.isActive} onCheckedChange={isActive => onChange({ ...form, isActive })} /><Label htmlFor="role-active">{form.isActive ? "已啟用" : "未啟用"}</Label></div>
          <p className="text-sm text-muted-foreground">尚未儲存的啟停與權限變更不會生效。</p>
        </section> },
        { id: "work", label: "可做的工作", content: <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">可用功能與操作權限</h3><Button type="button" variant="outline" onClick={() => onChange(toggleRoleModules(form, PERMISSION_GROUPS.flatMap(g => g.modules)))}>{PERMISSION_GROUPS.flatMap(g => g.modules).every(m => form.permissions.includes(m)) ? "取消全選功能" : "全選功能"}</Button></div>
          <AdminRuleHelp title="功能權限與倉庫範圍">功能權限全選與群組全選不會選取或清除倉庫範圍。功能入口不代表可立即核款或放行，仍依原後端條件核驗。</AdminRuleHelp>
          {PERMISSION_GROUPS.map(group => {
            const allSelected = group.modules.every(m => form.permissions.includes(m));
            const someSelected = group.modules.some(m => form.permissions.includes(m));
            return <section key={group.label} className="space-y-3 rounded-lg border p-4">
              <label className="flex min-h-11 items-center gap-2 font-medium"><Checkbox checked={allSelected ? true : someSelected ? "indeterminate" : false} onCheckedChange={() => onChange(toggleRoleModules(form, group.modules))} /><span>{group.label}（{group.modules.filter(m => form.permissions.includes(m)).length}/{group.modules.length}）</span></label>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{group.modules.map(mod => <label key={mod} className="flex min-h-11 items-center gap-2 text-sm"><Checkbox checked={form.permissions.includes(mod)} onCheckedChange={() => onChange(toggleRolePermission(form, mod))} /><span>{PERMISSION_LABELS[mod]}</span></label>)}</div>
            </section>;
          })}
        </section> },
        { id: "warehouses", label: "可用倉庫", content: <section aria-label="指定倉庫作業範圍" className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
          <h3 className="flex items-center gap-2 font-semibold text-primary"><Warehouse className="h-4 w-4" />指定倉庫作業範圍</h3>
          <p className="text-sm text-muted-foreground">逐倉授權，不提供所有倉庫或萬用範圍。功能權限全選不會選取或清除倉庫範圍。</p>
          <AdminRuleHelp title="倉庫授權規則">商城貨態需另選「商城訂單管理」；後續入庫／集運作業仍需「掃碼入庫」或「集運單管理」。範圍選擇不會自動增加功能權限。停用倉庫不可新授權，原有範圍可保留或移除。</AdminRuleHelp>
          {scopeLoading ? <p role="status">正在讀取倉庫範圍…</p> : scopeError ? <div role="alert" className="text-sm text-destructive">倉庫範圍讀取失敗。<Button type="button" variant="outline" onClick={onRetryScopes}>重新讀取倉庫範圍</Button></div> : <div className="space-y-2">
            {!warehouses?.length && <p className="text-sm text-muted-foreground">目前沒有可設定的倉庫。</p>}
            {warehouses?.map(warehouse => {
              const permission = `warehouse_scope:${warehouse.id}`;
              const canRetain = originalScopes.includes(permission);
              return <label key={warehouse.id} className="flex min-h-11 items-center gap-2 text-sm"><Checkbox checked={form.permissions.includes(permission)} disabled={!warehouse.isActive && !canRetain} onCheckedChange={() => onChange(toggleRolePermission(form, permission))} /><span>{warehouse.name}（{warehouse.code}／#{warehouse.id}）{!warehouse.isActive && (canRetain ? " — 已停用，原授權可保留" : " — 已停用，不可新授權")}</span></label>;
            })}
            {unavailableScopes.map(permission => <label key={permission} className="flex min-h-11 items-center gap-2 text-sm text-destructive"><Checkbox checked onCheckedChange={() => onChange(toggleRolePermission(form, permission))} /><span>{permission}<UiText id="copy.759f8c4914abd8c6e239" fallback="— 倉庫不存在或範圍無效，請移除後儲存" /></span></label>)}
          </div>}
          {selectedScopes.length === 0 && <p className="text-sm text-muted-foreground"><UiText id="copy.25ea515ba57d5495fb0c" fallback="未授予任何指定倉庫作業範圍。" /></p>}
        </section> },
        { id: "review", label: "確認", content: <RoleChangeReview before={original} after={form} warehouses={warehouses} /> },
      ]} />
    </fieldset>
    <AdminActionBar status={saveError ? <span role="alert" className="text-destructive">{saveError}</span> : saving ? "正在儲存角色，請勿離開或重複送出。" : roleChanges(original, form).dirty ? "有未儲存變更；僅儲存目前角色。" : "目前無未儲存變更。"}>
      {stepIndex > 0 && <Button type="button" variant="outline" disabled={saving} onClick={() => setStep(ROLE_STEPS[stepIndex - 1].id)}>上一步</Button>}
      {step !== "review" ? <Button type="button" disabled={saving} onClick={() => setStep(ROLE_STEPS[stepIndex + 1].id)}>下一步：{ROLE_STEPS[stepIndex + 1].label}</Button> : <Button type="button" onClick={onSave} disabled={saving || saveBlocked}>{saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{form.id ? "確認更新角色" : "確認建立角色"}</Button>}
      {step === "review" && saveBlocked && <p role="alert" className="w-full text-sm text-destructive">{!form.name ? "請先填寫角色名稱。" : "請先核對倉庫範圍：讀取完成後移除不存在或無效的範圍，再儲存。"}</p>}
    </AdminActionBar>
  </AdminRecordShell>;
}
