import React, { type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { getTableName, type SQL, type Table } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";
import type { TrpcContext } from "./_core/context";

type Role = { id: number; name: string; description: string; permissions: string[]; isActive: boolean; isSystem?: boolean };
type ScopeOption = { id: number; code: string; name: string; isActive: boolean };
type Form = Omit<Role, "id"> & { id?: number };
const io = vi.hoisted(() => ({
  roles: [] as Role[], warehouses: [] as ScopeOption[], grants: [] as string[],
  reads: [] as string[], writes: [] as Form[], audits: [] as unknown[],
  dbAvailable: true, getDb: vi.fn(), permissions: vi.fn(),
  state: [null, false, null] as unknown[], stateCursor: 0,
  uiButtons: [] as { children: ReactNode; onClick?: () => void; disabled?: boolean }[],
  uiChecks: [] as { checked?: boolean; disabled?: boolean; onCheckedChange?: () => void }[],
  uiOptions: [] as { enabled?: boolean }[], uiMutate: vi.fn(),
  scopeError: null as Error | null, scopeLoading: false,
}));
const dialect = new PgDialect();
// Actual router's Drizzle warehouse SELECT is executed by this strict, SQL-aware adapter.
// Unknown tables, projections, operators and writes fail instead of falling back to a DB.
const memoryDb = {
  select(projection: Record<string, unknown>) {
    let condition: SQL | undefined;
    let selected = false;
    const allowed = ["id", "code", "name", "isActive"];
    if (!projection || Object.keys(projection).some(key => !allowed.includes(key))) throw new Error("UNKNOWN_DB_PROJECTION");
    const chain = {
      from(table: Table) {
        if (getTableName(table) !== "warehouses") throw new Error("UNKNOWN_DB_TABLE");
        selected = true; io.reads.push("warehouses"); return chain;
      },
      where(query: SQL) { condition = query; return chain; },
      orderBy(column: SQL) {
        if (dialect.sqlToQuery(column).sql !== '"warehouses"."code" asc') throw new Error("UNKNOWN_DB_SORT");
        return chain;
      },
      then(resolve: (rows: Record<string, unknown>[]) => unknown, reject: (error: unknown) => unknown) {
        return Promise.resolve().then(() => {
          if (!selected) throw new Error("UNKNOWN_DB_QUERY");
          let rows = io.warehouses;
          if (condition) {
            const query = dialect.sqlToQuery(condition);
            if (!/^"warehouses"\."id" in \(\$\d+(, \$\d+)*\)$/.test(query.sql)) throw new Error(`UNKNOWN_DB_SQL:${query.sql}`);
            rows = rows.filter(row => query.params.includes(row.id));
          }
          return [...rows].sort((a, b) => a.code.localeCompare(b.code)).map(row => Object.fromEntries(Object.keys(projection).map(key => [key, row[key as keyof ScopeOption]])));
        }).then(resolve, reject);
      },
    };
    return chain;
  },
};
vi.mock("./db", () => ({
  getDb: () => { io.getDb(); return Promise.resolve(io.dbAvailable ? memoryDb : null); },
  getUserPermissions: (id: number) => { io.permissions(id); return Promise.resolve(io.grants); },
  listAdminRoles: () => Promise.resolve(io.roles),
  getAdminRoleById: (id: number) => { io.reads.push("role"); return Promise.resolve(io.roles.find(role => role.id === id) ?? null); },
  upsertAdminRole: (input: Form) => {
    io.writes.push(structuredClone(input));
    const id = input.id ?? 100;
    const existing = io.roles.find(role => role.id === id);
    if (existing) Object.assign(existing, structuredClone(input));
    else io.roles.push({ ...structuredClone(input), id });
    return Promise.resolve(id);
  },
  createActivityLog: (input: unknown) => { io.audits.push(input); return Promise.resolve(); },
  deleteAdminRole: () => { throw new Error("UNKNOWN_DB_DELETE"); },
  assignAdminRole: () => { throw new Error("UNKNOWN_DB_ASSIGN"); },
  removeAdminRole: () => { throw new Error("UNKNOWN_DB_REMOVE"); },
  getUserAdminRoles: () => { throw new Error("UNKNOWN_DB_USER_ROLES"); },
  listAdminRoleAssignments: () => { throw new Error("UNKNOWN_DB_ASSIGNMENTS"); },
}));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: 99, role: "user" }, loading: false }) }));
vi.mock("@/pages/admin/v402WA/core", () => ({ useWACurrent: () => () => true, useWASession: () => ({ epoch: 1 }), safeOperationError: () => "請確認權限後重試" }));
vi.mock("@/pages/admin/v402WA/PermissionMatrixPanel", () => ({ PermissionMatrixPanel: () => null }));
vi.mock("pg", () => ({ Pool: class { constructor() { throw new Error("REAL_DB_FORBIDDEN"); } } }));
vi.mock("drizzle-orm/node-postgres", () => ({ drizzle: () => { throw new Error("REAL_DB_FORBIDDEN"); } }));
vi.mock("react", async importOriginal => {
  const original = await importOriginal<typeof import("react")>();
  return { ...original, useState: () => {
    const index = io.stateCursor++;
    return [io.state[index], (value: unknown) => { io.state[index] = value; }];
  } };
});
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ adminRoles: { list: { invalidate: vi.fn() } } }),
  adminRoles: {
    myPermissions: { useQuery: () => ({ data: io.grants, isLoading: false, isError: false }) },
    list: { useQuery: () => ({ data: io.roles, isLoading: false }) },
    warehouseScopeOptions: { useQuery: (_input: undefined, options: { enabled?: boolean }) => {
      io.uiOptions.push(options); return { data: io.warehouses, isLoading: io.scopeLoading, error: io.scopeError, refetch: vi.fn() };
    } },
    upsert: { useMutation: () => ({ mutate: io.uiMutate, isPending: false }) },
    delete: { useMutation: () => ({ mutate: () => { throw new Error("UNKNOWN_UI_DELETE"); }, isPending: false }) },
  },
  warehouse: { seedWarehouseRole: { useMutation: () => ({ mutate: () => { throw new Error("UNKNOWN_UI_SEED"); }, isPending: false }) } },
} }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/ui/button", () => ({ Button: ({ children, onClick, disabled }: { children: ReactNode; onClick?: () => void; disabled?: boolean }) => {
  io.uiButtons.push({ children, onClick, disabled }); return <button disabled={disabled}>{children}</button>;
} }));
vi.mock("@/components/ui/checkbox", () => ({ Checkbox: (props: { checked?: boolean; disabled?: boolean; onCheckedChange?: () => void }) => {
  io.uiChecks.push(props); return <input type="checkbox" checked={props.checked} disabled={props.disabled} readOnly />;
} }));
vi.mock("@/components/ui/dialog", () => {
  const box = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  return { Dialog: ({ open, children }: { open: boolean; children: ReactNode }) => open ? <div>{children}</div> : null,
    DialogContent: box, DialogHeader: box, DialogTitle: box, DialogFooter: box, DialogClose: box };
});
vi.mock("@/components/ui/input", () => ({ Input: (props: React.ComponentProps<"input">) => <input {...props} /> }));
vi.mock("@/components/ui/textarea", () => ({ Textarea: (props: React.ComponentProps<"textarea">) => <textarea {...props} /> }));
vi.mock("@/components/ui/switch", () => ({ Switch: () => <input type="checkbox" readOnly /> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { adminRolesRouter } from "./routers/adminRoles";
import { router } from "./_core/trpc";
import { ALL_PERMISSIONS, PERMISSION_GROUPS } from "../shared/permissions";
import AdminRoles from "../client/src/pages/admin/AdminRoles";
const app = router({ adminRoles: adminRolesRouter });
const user = { id: 99, role: "user", email: "qa@example.invalid" } as NonNullable<TrpcContext["user"]>;
function caller(authenticated = true, legacyAdmin = false) {
  return app.createCaller({ user: authenticated ? { ...user, role: legacyAdmin ? "admin" : "user" } : null, req: {}, res: {} } as TrpcContext).adminRoles;
}
function form(permissions: string[], id?: number): Form { return { id, name: "指定倉工作人員", description: "測試", permissions, isActive: true }; }
function draw() {
  io.stateCursor = 0; io.uiButtons = []; io.uiChecks = []; io.uiOptions = [];
  return renderToStaticMarkup(<AdminRoles />);
}
function button(label: string) {
  const result = io.uiButtons.find(item => renderToStaticMarkup(<>{item.children}</>).replace(/<[^>]*>/g, "") === label);
  if (!result) throw new Error(`BUTTON_NOT_FOUND:${label}`);
  return result;
}
beforeEach(() => {
  io.roles = [{ id: 4, name: "原有角色", description: "", permissions: ["mall_orders", "warehouse_scope:8"], isActive: true }];
  io.warehouses = [{ id: 7, code: "A", name: "指定倉", isActive: true }, { id: 8, code: "B", name: "歷史倉", isActive: false }, { id: 9, code: "C", name: "未授權停用倉", isActive: false }];
  io.grants = ["roles"]; io.reads = []; io.writes = []; io.audits = []; io.dbAvailable = true;
  io.getDb.mockClear(); io.permissions.mockClear(); io.uiMutate.mockClear();
  io.state = [null, false, null]; io.scopeError = null; io.scopeLoading = false;
  const forbidden = () => { throw new Error("ALL_NETWORK_FORBIDDEN"); };
  vi.spyOn(Socket.prototype, "connect").mockImplementation(forbidden);
  vi.spyOn(http, "request").mockImplementation(forbidden);
  vi.spyOn(http, "get").mockImplementation(forbidden);
  vi.spyOn(https, "request").mockImplementation(forbidden);
  vi.spyOn(https, "get").mockImplementation(forbidden);
  vi.stubGlobal("fetch", forbidden);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("V397 role warehouse scope router", () => {
  it("returns minimal warehouse choices to roles grant without warehouses grant", async () => {
    expect(await caller().warehouseScopeOptions()).toEqual(io.warehouses);
    expect(io.permissions).toHaveBeenCalledWith(99);
  });
  it("creates and updates canonical active scope through actual tRPC router and audits", async () => {
    const api = caller(); const created = await api.upsert(form(["mall_orders", "warehouse_scope:7"]));
    expect(created).toEqual({ id: 100 });
    await api.upsert(form(["mall_orders", "warehouse_scan", "warehouse_scope:7"], 100));
    expect(await api.getById({ id: 100 })).toMatchObject({ permissions: ["mall_orders", "warehouse_scan", "warehouse_scope:7"] });
    expect(io.audits).toHaveLength(2);
    expect(io.writes).toHaveLength(2);
    expect(io.writes.every(write => !write.permissions.includes("super_admin"))).toBe(true);
  });
  for (const permission of ["", "warehouse_scope:", "warehouse_scope:*", "warehouse_scope:all", "warehouse_scope:0", "warehouse_scope:-1", "warehouse_scope:01", "warehouse_scope:+7", "warehouse_scope:7.0", "warehouse_scope:7e0", "warehouse_scope: 7", "warehouse_scope:7 ", " warehouse_scope:7", "warehouse_scope:7\n", "warehouse_scope:2147483648", "warehouse_scope:9007199254740993", "warehouse_scope:７", "unknown"]) {
    it(`rejects malformed/wildcard permission ${JSON.stringify(permission)} before scope DB`, async () => {
      await expect(caller().upsert(form([permission]))).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(caller().upsert(form([permission], 4))).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(io.getDb).not.toHaveBeenCalled(); expect(io.reads).toEqual([]); expect(io.writes).toEqual([]);
    });
  }
  it("rejects nonexistent warehouse, including existing stale scope", async () => {
    await expect(caller().upsert(form(["warehouse_scope:777"]))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    io.roles[0].permissions.push("warehouse_scope:777");
    await expect(caller().upsert(form(["warehouse_scope:777"], 4))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(io.writes).toEqual([]);
  });
  it("rejects new inactive scope on create and update", async () => {
    await expect(caller().upsert(form(["warehouse_scope:8"]))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().upsert(form(["warehouse_scope:9"], 4))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(io.writes).toEqual([]);
  });
  it("keeps original inactive scope, allows removal, but refuses later regrant", async () => {
    await caller().upsert(form(["mall_orders", "warehouse_scope:8"], 4));
    await caller().upsert(form(["mall_orders"], 4));
    await expect(caller().upsert(form(["mall_orders", "warehouse_scope:8"], 4))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(io.writes).toHaveLength(2);
  });
  it("validates all scopes together and keeps exact grants without a wildcard", async () => {
    await caller().upsert(form(["mall_orders", "warehouse_scope:7", "warehouse_scope:8", "warehouse_scope:7"], 4));
    expect(io.writes[0].permissions).toEqual(["mall_orders", "warehouse_scope:7", "warehouse_scope:8", "warehouse_scope:7"]);
    await expect(caller().upsert(form(["warehouse_scope:7", "warehouse_scope:999"]))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(io.writes).toHaveLength(1);
  });
  it("does not use another role's old scope for new inactive grant", async () => {
    io.roles.push({ id: 5, name: "另一角色", description: "", permissions: [], isActive: true });
    await expect(caller().upsert(form(["warehouse_scope:8"], 5))).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("fails closed for unavailable DB or missing edited role", async () => {
    io.dbAvailable = false;
    await expect(caller().warehouseScopeOptions()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    await expect(caller().upsert(form(["warehouse_scope:7"]))).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    await expect(caller().upsert(form(["warehouse_scope:7"], 999))).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(io.writes).toEqual([]);
  });
  it("preserves every fixed permission, empty permission array and existing super_admin allowlist", async () => {
    await caller().upsert(form([...ALL_PERMISSIONS, "super_admin"]));
    await caller().upsert(form([]));
    expect(io.writes[0].permissions).toEqual([...ALL_PERMISSIONS, "super_admin"]);
    expect(io.getDb).not.toHaveBeenCalled();
  });
  it("preserves legacy adminProcedure admin access without manufacturing super grant", async () => {
    io.grants = [];
    await caller(true, true).upsert(form(["warehouse_scope:7"]));
    expect(io.permissions).not.toHaveBeenCalled();
    expect(io.writes[0].permissions).toEqual(["warehouse_scope:7"]);
  });
  for (const authenticated of [false, true]) it(`denies ${authenticated ? "no roles grant" : "anonymous"} before any role/warehouse DB access`, async () => {
    io.grants = ["mall_orders", "warehouse_scan", "warehouse_scope:7"];
    const api = caller(authenticated);
    await expect(api.warehouseScopeOptions()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(api.upsert(form(["warehouse_scope:7"]))).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(io.getDb).not.toHaveBeenCalled(); expect(io.reads).toEqual([]); expect(io.writes).toEqual([]);
    if (!authenticated) expect(io.permissions).not.toHaveBeenCalled();
  });
  it("unknown DB and network operations cannot silently succeed", () => {
    expect(() => memoryDb.select({ address: true })).toThrow("UNKNOWN_DB_PROJECTION");
    expect(() => http.get("http://127.0.0.1")).toThrow("ALL_NETWORK_FORBIDDEN");
    expect(process.env.DATABASE_URL).toBeUndefined();
  });
});

describe("V397 actual role UI scope choices", () => {
  it("new role picks only an active warehouse using real hook contract, no auto module grant", () => {
    draw(); expect(io.uiOptions[0]).toEqual({ enabled: false }); button("新增角色").onClick?.();
    const html = draw(); expect(io.uiOptions[0]).toEqual({ enabled: true });
    expect(html).toContain("指定倉庫作業範圍"); expect(html).toContain("停用倉庫不可新授權");
    const scopes = io.uiChecks.slice(-3);
    expect(scopes.map(scope => scope.disabled)).toEqual([false, true, true]);
    scopes[0].onCheckedChange?.(); draw(); button("建立").onClick?.();
    expect(io.uiMutate).toHaveBeenCalledWith(expect.objectContaining({ permissions: ["warehouse_scope:7"] }));
  });
  it("fixed permission all/clear preserves original inactive scope and super_admin", () => {
    io.state = [form(["super_admin", "warehouse_scope:8"], 4), true, null];
    draw(); expect(io.uiChecks.slice(-3)[1]).toMatchObject({ checked: true, disabled: false });
    button("全選").onClick?.(); draw();
    expect((io.state[0] as Form).permissions).toEqual(["super_admin", "warehouse_scope:8", ...PERMISSION_GROUPS.flatMap(group => group.modules)]);
    button("取消全選").onClick?.(); draw();
    expect((io.state[0] as Form).permissions).toEqual(["super_admin", "warehouse_scope:8"]);
    button("更新").onClick?.(); expect(io.uiMutate).toHaveBeenCalledWith(expect.objectContaining({ permissions: ["super_admin", "warehouse_scope:8"] }));
  });
  it("scope query failure/loading disables scoped save, supports empty state", () => {
    io.state = [form(["warehouse_scope:7"], 4), true, null]; io.scopeError = new Error("TEST_SCOPE_READ_FAILED");
    expect(draw()).toContain("倉庫範圍讀取失敗"); expect(button("更新").disabled).toBe(true);
    io.scopeError = null; io.scopeLoading = true;
    expect(draw()).toContain("正在讀取倉庫範圍"); expect(button("更新").disabled).toBe(true);
    io.scopeLoading = false; io.warehouses = []; io.state[0] = form([]);
    expect(draw()).toContain("目前沒有可設定的倉庫"); expect(button("建立").disabled).toBe(false);
  });
  it("stale scope cannot be silently preserved and can be explicitly removed", () => {
    io.state = [form(["warehouse_scope:777"], 4), true, null];
    expect(draw()).toContain("倉庫不存在或範圍無效"); expect(button("更新").disabled).toBe(true);
    io.uiChecks.at(-1)?.onCheckedChange?.(); draw(); expect(button("更新").disabled).toBe(false);
    expect((io.state[0] as Form).permissions).toEqual([]);
  });
});
