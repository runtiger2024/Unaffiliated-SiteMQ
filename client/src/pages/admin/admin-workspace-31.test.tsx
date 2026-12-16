import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { PERMISSION_GROUPS } from "../../../../shared/permissions";

const state = vi.hoisted(() => ({
  user: { role: "admin" }, authLoading: false, grants: [] as string[],
  roles: [{ id: 1, name: "內建管理", description: "系統角色", permissions: ["dashboard"], isActive: true, isSystem: true },
    { id: 2, name: "倉庫員工", description: "核對入庫", permissions: ["warehouse_scan", "warehouse_scope:3"], isActive: false, isSystem: false }],
  scopes: [{ id: 3, code: "TW", name: "台灣倉", isActive: true }],
  write: vi.fn(), invalidate: vi.fn(), refetch: vi.fn(),
  matrix: {
    roles: [{ id: 2, name: "倉庫員工", isActive: false, cells: { read: "未授予" } }],
    modules: [{ code: "warehouse_scan", label: "掃碼入庫" }],
    actions: [{ id: "read", label: "查閱包裹", extraConditions: "指定倉庫" }],
    currentUser: { permissions: ["warehouse_scan"], cells: { read: "可查閱" } },
  },
}));
vi.mock("@/components/UiText", () => ({ UiText: ({ fallback }: { fallback: string }) => fallback }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/WarehouseAccountDialog", () => ({ warehouseAccountError: () => "操作失敗" }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: state.user, loading: state.authLoading }) }));
vi.mock("./v402WA/core", () => ({
  useWASession: () => ({ accountId: 1, epoch: 1 }), useWACurrent: () => () => true, safeOperationError: () => "讀取失敗",
  useWARead: () => ({ value: state.matrix, hasConfirmedData: true, failureKind: null, pending: false, reload: state.refetch }),
}));
vi.mock("@/components/RecoverableSection", () => ({ RecoverableSection: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ adminRoles: { list: { invalidate: state.invalidate }, permissionMatrix: { fetch: state.refetch } } }),
  adminRoles: {
    myPermissions: { useQuery: () => ({ data: state.grants, isLoading: false, isError: false }) },
    list: { useQuery: () => ({ data: state.roles, isLoading: false, isError: false, refetch: state.refetch }) },
    warehouseScopeOptions: { useQuery: () => ({ data: state.scopes, isLoading: false, refetch: state.refetch }) },
    upsert: { useMutation: () => ({ mutate: state.write, isPending: false }) },
    delete: { useMutation: () => ({ mutate: state.write, isPending: false }) },
  }, warehouse: { seedWarehouseRole: { useMutation: () => ({ mutate: state.write, isPending: false }) } },
} }));

import AdminRoles from "./AdminRoles";
import { PermissionMatrixPanel } from "./v402WA/PermissionMatrixPanel";
import {
  RoleEditor, RoleChangeReview, roleChanges, roleSaveBlocked, toggleRoleModules, toggleRolePermission, rolePermissionLabel,
  type RoleForm, type RoleWarehouse,
} from "@/components/admin/workspace-31-role-editor";

const original: RoleForm = { id: 7, name: "倉庫員工", description: "入庫", permissions: ["warehouse_scan", "warehouse_scope:3", "super_admin"], isActive: true };
const warehouses: RoleWarehouse[] = [
  { id: 3, code: "TW", name: "台灣倉", isActive: false }, { id: 4, code: "HK", name: "香港倉", isActive: false }, { id: 5, code: "JP", name: "日本倉", isActive: true },
];
function editor(overrides: Partial<Parameters<typeof RoleEditor>[0]> = {}) {
  const onSave = vi.fn(), onBack = vi.fn(), onChange = vi.fn();
  const markup = renderToStaticMarkup(<RoleEditor form={original} original={original} originalScopes={original.permissions}
    warehouses={warehouses} scopeLoading={false} scopeError={false} onRetryScopes={vi.fn()}
    onChange={onChange} onBack={onBack} onSave={onSave} saving={false} saveError="" {...overrides} />);
  return { markup, onSave, onBack, onChange };
}

beforeEach(() => { vi.clearAllMocks(); state.user.role = "admin"; state.authLoading = false; state.grants = []; });

describe("角色權限：工作與整頁呈現", () => {
  it("入口預設角色清單，權限對照保持掛載但 hidden/inert，渲染不寫入", () => {
    const html = renderToStaticMarkup(<AdminRoles />);
    expect(html).toMatch(/<section[^>]*data-admin-work-panel="roles"/);
    expect(html).toMatch(/<section[^>]*hidden=""[^>]*inert=""[^>]*data-admin-work-panel="matrix"/);
    expect(html).toContain("搜尋角色名稱或職責說明");
    expect(html).toContain('href="/admin/users"');
    expect(html).toContain("編輯角色");
    expect(html.match(/>刪除角色</g)).toHaveLength(1);
    expect(html).toContain("系統內建角色，不能刪除");
    expect(state.write).not.toHaveBeenCalled();
    expect(state.invalidate).not.toHaveBeenCalled();
  });
  it("倉庫模板仍最高管理權限限制，讀取中也不得顯示可執行", () => {
    state.user.role = "user";
    let html = renderToStaticMarkup(<AdminRoles />);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*?套用倉庫員工角色模板<\/button>/);
    state.grants = ["super_admin"];
    html = renderToStaticMarkup(<AdminRoles />);
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>.*?套用倉庫員工角色模板<\/button>/);
    state.authLoading = true;
    html = renderToStaticMarkup(<AdminRoles />);
    expect(html).toContain('title="僅完整系統管理員可建立倉庫員工模板"');
    expect(state.write).not.toHaveBeenCalled();
  });
  it("角色編輯是真整頁，四段皆掛載，草稿欄位保留且僅名稱段可操作", () => {
    const { markup, onSave, onBack, onChange } = editor({ form: { ...original, name: "未保存角色", description: "草稿職責" } });
    expect(markup).toContain("data-admin-record");
    expect(markup).not.toContain('role="dialog"');
    expect(markup).toContain('value="未保存角色"');
    expect(markup).toContain("草稿職責</textarea>");
    for (const id of ["work", "warehouses", "review"]) expect(markup).toMatch(new RegExp(`<section[^>]*hidden=""[^>]*inert=""[^>]*data-admin-work-panel="${id}"`));
    expect(markup).toContain("下一步：可做的工作");
    expect(markup).not.toContain("確認更新角色</button>");
    expect(onSave).not.toHaveBeenCalled(); expect(onBack).not.toHaveBeenCalled(); expect(onChange).not.toHaveBeenCalled();
  });
  it("保存中鎖住表單與離開，錯誤留在固定動作附近", () => {
    const { markup } = editor({ saving: true, saveError: "權限不足，請重新核對角色。" });
    expect(markup).toContain('<fieldset disabled=""');
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>返回角色清單<\/button>/);
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("權限不足，請重新核對角色。");
  });
  it("原停用倉庫可保留，非原停用倉不能新選，UiText 不改識別碼邏輯", () => {
    const { markup } = editor();
    const labels = markup.match(/<label\b[^>]*>[\s\S]*?<\/label>/g) ?? [];
    const retained = labels.find(label => label.includes("台灣倉（TW／#3） — 已停用，原授權可保留"));
    const unavailable = labels.find(label => label.includes("香港倉（HK／#4） — 已停用，不可新授權"));
    expect(retained).toContain('aria-checked="true"');
    expect(retained).not.toContain('disabled=""');
    expect(unavailable).toContain('disabled=""');
    expect(unavailable).toContain('aria-checked="false"');
    expect(markup).toContain("功能權限全選不會選取或清除倉庫範圍");
  });
  it("唯讀對照保留有效權限、停用角色與額外條件，不提供寫入", () => {
    const html = renderToStaticMarkup(<PermissionMatrixPanel />);
    expect(html).toContain("角色權限對照（僅供查閱）");
    expect(html).toContain("本人有效權限：掃碼入庫");
    expect(html).toContain("停用，不參與有效授權");
    expect(html).toContain("指定倉庫");
    expect(html).toContain('scope="row"');
    expect(html).toContain("全部角色");
    expect(state.write).not.toHaveBeenCalled();
  });
});

describe("角色權限：既有範圍及確認安全", () => {
  it("功能全選與取消全選保留倉scope、super_admin及未知既有碼", () => {
    const before = { ...original, permissions: [...original.permissions, "legacy_permission"] };
    const modules = PERMISSION_GROUPS.flatMap(g => g.modules);
    const all = toggleRoleModules(before, modules);
    expect(modules.every(m => all.permissions.includes(m))).toBe(true);
    expect(all.permissions.filter(p => p.startsWith("warehouse_scope:"))).toEqual(["warehouse_scope:3"]);
    const cleared = toggleRoleModules(all, modules);
    expect(cleared.permissions).toEqual(["warehouse_scope:3", "super_admin", "legacy_permission"]);
    expect(before.permissions).toEqual([...original.permissions, "legacy_permission"]);
  });
  it("八組群組全選逐組只變更該組，絕不擴大倉庫範圍", () => {
    expect(PERMISSION_GROUPS).toHaveLength(8);
    for (const group of PERMISSION_GROUPS) {
      const added = toggleRoleModules(original, group.modules);
      expect(added.permissions).toContain("warehouse_scope:3");
      expect(added.permissions.filter(p => p.startsWith("warehouse_scope:"))).toEqual(["warehouse_scope:3"]);
      expect(added.permissions).toContain("super_admin");
      expect(group.modules.every(m => added.permissions.includes(m))).toBe(true);
    }
  });
  it("逐倉選取不會補功能權限，移除失效範圍不動其他權限", () => {
    const next = toggleRolePermission(original, "warehouse_scope:5");
    expect(next.permissions.filter(p => !p.startsWith("warehouse_scope:"))).toEqual(["warehouse_scan", "super_admin"]);
    const removed = toggleRolePermission({ ...original, permissions: [...original.permissions, "warehouse_scope:99"] }, "warehouse_scope:99");
    expect(removed.permissions).toEqual(original.permissions);
  });
  it("確認正確分新增與移除功能及倉範圍；排序不誤判dirty", () => {
    const after = { ...original, permissions: ["warehouse_find", "warehouse_scope:5", "super_admin"], isActive: false };
    expect(roleChanges(original, after)).toEqual({ addedWork: ["warehouse_find"], removedWork: ["warehouse_scan"], addedScopes: ["warehouse_scope:5"], removedScopes: ["warehouse_scope:3"], dirty: true });
    expect(roleChanges(original, { ...original, permissions: [...original.permissions].reverse() }).dirty).toBe(false);
    expect(roleChanges(original, { ...original, name: "新名稱" }).dirty).toBe(true);
    const html = renderToStaticMarkup(<RoleChangeReview before={original} after={after} warehouses={warehouses} />);
    for (const text of ["新增功能權限", "移除功能權限", "新增倉庫範圍", "移除倉庫範圍", "日本倉（JP／#5）", "台灣倉（TW／#3） — 已停用", "已啟用 → 未啟用", "儲存後角色設定"]) expect(html).toContain(text);
  });
  it("空名稱及載入／讀取失敗／不存在倉scope保留原阻擋；無倉scope不新增限制", () => {
    expect(roleSaveBlocked({ ...original, name: "" }, warehouses, false, false)).toBe(true);
    expect(roleSaveBlocked(original, undefined, true, false)).toBe(true);
    expect(roleSaveBlocked(original, warehouses, false, true)).toBe(true);
    expect(roleSaveBlocked({ ...original, permissions: ["warehouse_scope:99"] }, warehouses, false, false)).toBe(true);
    expect(roleSaveBlocked(original, warehouses, false, false)).toBe(false);
    expect(roleSaveBlocked({ ...original, permissions: ["warehouse_scan"] }, undefined, true, true)).toBe(false);
    expect(rolePermissionLabel("warehouse_scope:99", warehouses)).toBe("warehouse_scope:99");
    expect(rolePermissionLabel("legacy_permission")).toBe("legacy_permission");
  });
  it("失效倉scope顯示原移除提醒，未假設所有倉或默默移除", () => {
    const form = { ...original, permissions: [...original.permissions, "warehouse_scope:99"] };
    const { markup } = editor({ form });
    expect(markup).toContain("warehouse_scope:99");
    expect(markup).toContain("倉庫不存在或範圍無效，請移除後儲存");
    expect(form.permissions).toContain("warehouse_scope:99");
  });
});
