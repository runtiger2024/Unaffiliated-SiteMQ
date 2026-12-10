import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { WarehouseDTO } from "../shared/warehouse";
const state = vi.hoisted(() => ({
  manual: false, values: [] as unknown[], cursor: 0,
  rows: [] as unknown[], packages: [] as any[], lookup: null as any,
  mutations: {} as Record<string, ReturnType<typeof vi.fn>>,
  options: {} as Record<string, any>, fail: false,
  fetch: vi.fn(), invalidate: vi.fn(), refresh: vi.fn(), toastError: vi.fn(),
  effects: [] as (() => void)[], forecast: null as any,
  total: null as number | null,
}));
vi.mock("react", async original => {
  const actual = await original<typeof import("react")>();
  return { ...actual,
    useState: (initial: unknown) => {
      if (!state.manual) return actual.useState(initial);
      const index = state.cursor++;
      if (index >= state.values.length) state.values.push(typeof initial === "function" ? initial() : initial);
      return [state.values[index], (value: any) => { state.values[index] = typeof value === "function" ? value(state.values[index]) : value; }];
    },
    useSyncExternalStore: (...args: any[]) => state.manual ? args[1]() : (actual.useSyncExternalStore as any)(...args),
    useEffect: (fn: any, deps: any[]) => {
      if (!state.manual) return actual.useEffect(fn, deps);
      const i = state.cursor++, prior = state.values[i] as any;
      if (!prior || !deps || !prior.deps || deps.some((v, j) => !Object.is(v, prior.deps[j]))) {
        const slot = { deps, cleanup: undefined as any }; state.values[i] = slot;
        state.effects.push(() => { prior?.cleanup?.(); slot.cleanup = fn(); });
      }
    },
    useMemo: (fn: any, deps: any) => state.manual ? fn() : actual.useMemo(fn, deps),
    useCallback: (fn: any, deps: any) => state.manual ? fn : actual.useCallback(fn, deps),
    useRef: (initial: any) => { if (!state.manual) return actual.useRef(initial); const i = state.cursor++; return state.values[i] ??= { current: initial }; },
  };
});
vi.mock("sonner", () => ({ toast: { error: state.toastError, success: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/lib/trpc", () => {
  const endpoint = (path: string): any => new Proxy({}, { get: (_, key: string) => {
    if (key === "useQuery") return () => ({ data: path === "calculator.config" ? { rates: { categories: { general: { name: "一般傢俱" }, special_a: { name: "特殊傢俱" } } } } : path.endsWith("selectableWarehouses") || path.endsWith("adminList") ? state.rows : path === "admin.packages.list" ? { data: state.packages, total: state.packages.length } : path.endsWith("scanLookup") ? state.lookup : undefined, isLoading: false, isFetching: false, isError: false, isPending: false, error: state.fail && path.endsWith("selectableWarehouses") ? { message: "讀取失敗" } : null, refetch: state.refresh });
    if (key === "useMutation") return (options: any) => { state.options[path] = options; const mutate = state.mutations[path] ??= vi.fn(); return { mutate, mutateAsync: mutate, isPending: false }; };
    if (key === "fetch") return (input: any) => {
      if (path === ".admin.packages.list") return Promise.resolve({ data: state.packages, total: state.total ?? state.packages.length, page: input.page, limit: 20 });
      if (path === ".admin.users.searchByKeyword") return Promise.resolve([{ id: 7, name: "測試會員", memberNo: "TEST" }]);
      if (path === ".admin.packages.lookupForecasted") return Promise.resolve(state.forecast);
      if (path === ".admin.packages.getById") return state.fetch(input);
      throw new Error(`RBB_WAREHOUSE_UNSCRIPTED_FETCH:${path}`);
    };
    if (key === "invalidate") return state.invalidate;
    return endpoint(`${path}.${key}`);
  }});
  return { trpc: new Proxy({}, { get: (_, key: string) => key === "useUtils" ? () => endpoint("") : endpoint(key) }) };
});
import { PackageWarehouseInfo, WarehouseOperationPicker, warehouseOperationFields, warehouseOperationPayload, operationWarehouseId, legacyAssignmentPayload } from "../client/src/components/WarehouseOperationPicker";
import { LegacyWarehouseAssignment } from "../client/src/components/LegacyWarehouseAssignment";
import { WarehouseScanContent } from "../client/src/pages/admin/WarehouseScan";
import { AdminPackagesContent } from "../client/src/pages/admin/AdminPackages";
import { AdminWarehousesContent } from "../client/src/pages/admin/AdminWarehouses";
import { resetWebSession } from "../client/src/lib/v402W0/session";
const warehouse: WarehouseDTO = { id: 19, code: "W-A", name: "實物 A 倉", recipient: "測試收件人", phone: "測試電話", postalCode: "", address: "實物 A 地址", isActive: true, isDefault: true, revision: 6, createdAt: "2026-11-01", updatedAt: "2026-11-01" };
const second = { ...warehouse, id: 43, code: "W-B", name: "實物 B 倉", address: "實物 B 地址", isDefault: false };
const pkg = { id: 82, trackingNumber: "TEST82", warehouseId: 43, productName: "測試包裹", quantity: 1, status: "PENDING", userName: "測試會員", userId: 7, userMemberNo: "TEST", warehouseRemark: "", createdAt: "2026-11-01" };
function nodes(node: ReactNode): ReactElement<any>[] { if (Array.isArray(node)) return node.flatMap(nodes); if (!React.isValidElement(node)) return []; return [node, ...nodes((node.props as any).children)]; }
function text(node: ReactNode): string { if (Array.isArray(node)) return node.map(text).join(""); if (React.isValidElement(node)) return text((node.props as any).children); return typeof node === "string" || typeof node === "number" ? String(node) : ""; }
function tree(fn: () => ReactElement) { state.manual = true; state.cursor = 0; const value = fn(); state.effects.splice(0).forEach(effect => effect()); return value; }
async function settle(fn: () => ReactElement) { let root = tree(fn); for (let i = 0; i < 10; i++) { await Promise.resolve(); root = tree(fn); } return root; }
function input(root: ReactNode, placeholder: string, value: string) { const node = nodes(root).find(n => n.props.placeholder === placeholder); expect(node, placeholder).toBeTruthy(); node!.props.onChange({ target: { value } }); }
function button(root: ReactNode, title: string) { const found = nodes(root).find(n => n.props.onClick && text(n.props.children) === title); expect(found, title).toBeTruthy(); return found!; }
function component(root: ReactNode, name: string) { return nodes(root).find(n => typeof n.type === "function" && n.type.name === name)!; }
vi.stubGlobal("React", React);
beforeEach(async () => { state.manual = false; state.values = []; state.effects = []; state.cursor = 0; state.total = null; state.rows = [warehouse, second]; state.packages = [pkg]; state.lookup = { found: true, pkg, message: "已找到" }; state.forecast = null; state.mutations = {}; state.options = {}; state.fail = false; vi.clearAllMocks(); vi.useFakeTimers(); state.fetch.mockImplementation(async ({ id }) => ({ ...pkg, id })); await resetWebSession(99); });
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

describe("V394 web warehouse operation helpers", () => {
  it("sole warehouse auto-selection; multiple warehouses never infer default", () => { expect(operationWarehouseId([warehouse], null)).toBe(19); expect(operationWarehouseId([warehouse, second], null)).toBeNull(); expect(operationWarehouseId([warehouse], 43)).toBeNull(); });
  it("new/quick-create includes valid explicit selection without altering photo or owner payload", () => { const original = { trackingNumber: "TEST", photoUrl: "existing-photo", userId: 7, billingCategory: "unchanged" }; expect(warehouseOperationPayload(original, [warehouse, second], 43)).toEqual({ ...original, warehouseId: 43 }); expect(original).not.toHaveProperty("warehouseId"); expect(warehouseOperationFields([warehouse], null)).toEqual({ warehouseId: 19 }); });
  it("legacy remains omitted/null compatible in a sole active warehouse", () => { expect(warehouseOperationFields([warehouse], 19, [{ warehouseId: null }])).toEqual({}); expect(warehouseOperationFields([warehouse], null, [{ warehouseId: null }])).toEqual({}); });
  it("guards legacy multi-active, mixed binding, mismatch, unavailable and unknown data", () => {
    expect(() => warehouseOperationFields([warehouse, second], 43, [{ warehouseId: null }])).toThrow("管理員");
    expect(() => warehouseOperationFields([warehouse], 19, [{ warehouseId: null }, { warehouseId: 19 }])).toThrow("同倉");
    expect(() => warehouseOperationFields([warehouse, second], 19, [pkg])).toThrow("不同");
    expect(() => warehouseOperationFields([warehouse, second], null, [pkg])).toThrow("必須");
    expect(() => warehouseOperationFields([warehouse], 43)).toThrow("停用");
    expect(() => warehouseOperationFields([], null)).toThrow("沒有可用");
    expect(() => warehouseOperationFields([warehouse], null, [{ warehouseId: undefined }])).toThrow("尚未確認");
    expect(() => warehouseOperationFields([warehouse], null, undefined, false)).toThrow("尚未確認");
  });
  it("legacy assignment uses target currentRevision and trimmed reason, rejects invalid inputs", () => { expect(legacyAssignmentPayload("82", second, " 已核實位置 ")).toEqual({ packageId: 82, warehouseId: 43, expectedRevision: 6, reason: "已核實位置" }); for (const id of ["", "1.2", "1e2", "-1", "0"]) expect(() => legacyAssignmentPayload(id, second, "理由")).toThrow(); expect(() => legacyAssignmentPayload("82", { ...second, isActive: false }, "理由")).toThrow("啟用"); expect(() => legacyAssignmentPayload("82", second, " ")).toThrow(); });
});

describe("actual web callbacks send safe payloads", () => {
  it("scan confirm and quick create carry selected warehouse; no selection is blocked", () => {
    let root = tree(WarehouseScanContent);
    component(root, "ConfirmDialog").props.onConfirm("既有備註");
    expect(state.mutations["warehouse.scanIn"]).not.toHaveBeenCalled();
    component(root, "WarehouseOperationPicker").props.onChange(43);
    root = tree(WarehouseScanContent);
    component(root, "ConfirmDialog").props.onConfirm("既有備註");
    expect(state.mutations["warehouse.scanIn"]).toHaveBeenCalledWith(expect.objectContaining({ packageId: 82, warehouseId: 43, warehouseRemark: "既有備註" }));
    // Use the real manual lookup controls rather than a hook-position injection.
    button(root, "手動輸入").props.onClick(); root = tree(WarehouseScanContent);
    input(root, "輸入物流單號後按 Enter 或點擊查詢", "TESTNEW"); root = tree(WarehouseScanContent);
    button(root, "查詢").props.onClick();
    root = tree(WarehouseScanContent);
    component(root, "UnregisteredDialog").props.onConfirm({ productName: "新包裹", quantity: 1, remark: "" });
    expect(state.mutations["warehouse.createAndScanIn"]).toHaveBeenCalledWith(expect.objectContaining({ warehouseId: 43 }));
  });
  it("single-warehouse legacy scan keeps warehouseId absent; multi-warehouse refuses", () => {
    state.rows = [warehouse]; state.lookup.pkg = { ...pkg, warehouseId: null };
    let root = tree(WarehouseScanContent); component(root, "ConfirmDialog").props.onConfirm("");
    expect(state.mutations["warehouse.scanIn"].mock.calls[0][0]).not.toHaveProperty("warehouseId");
    state.rows = [warehouse, second]; root = tree(WarehouseScanContent); component(root, "ConfirmDialog").props.onConfirm("");
    expect(state.mutations["warehouse.scanIn"]).toHaveBeenCalledTimes(1);
  });
  it("ordinary editing a RECEIVED package does not send warehouseId or receive status", async () => {
    state.packages = [{ ...pkg, status: "RECEIVED" }];
    state.fetch.mockResolvedValue({ ...pkg, status: "RECEIVED" });
    let root = await settle(AdminPackagesContent); await nodes(root).find(n => n.props.title === "編輯")!.props.onClick(); root = await settle(AdminPackagesContent);
    button(root, "更新").props.onClick();
    expect(state.mutations["admin.packages.update"]).toHaveBeenCalledWith({ id: 82 });
  });
  it("admin create receive carries selected warehouse; matching sole-warehouse legacy keeps it absent", async () => {
    state.mutations["admin.packages.create"] = vi.fn().mockResolvedValueOnce({ success: true, id: 183 }).mockResolvedValueOnce({ success: true, id: 82 });
    let root = await settle(AdminPackagesContent);
    nodes(root).find(n => n.props.onClick && text(n.props.children).trim() === "新增包裹")!.props.onClick(); root = tree(AdminPackagesContent);
    input(root, "輸入會員編號或姓名搜尋", "TEST"); await vi.advanceTimersByTimeAsync(400); root = await settle(AdminPackagesContent);
    input(root, "輸入物流編號", "TESTNEW"); input(root, "輸入商品名稱", "新包裹"); await vi.advanceTimersByTimeAsync(500); root = await settle(AdminPackagesContent);
    component(root, "WarehouseOperationPicker").props.onChange(43); root = tree(AdminPackagesContent); await button(root, "入庫").props.onClick();
    expect(state.mutations["admin.packages.create"]).toHaveBeenCalledWith(expect.objectContaining({ warehouseId: 43, status: "RECEIVED" }));
    state.rows = [second]; state.forecast = { ...pkg, warehouseId: null, userEmail: null, memberNo: "TEST", note: null, updatedAt: "2026-11-01T00:00:00.000Z" };
    root = await settle(AdminPackagesContent);
    nodes(root).find(n => n.props.onClick && text(n.props.children).trim() === "新增包裹")!.props.onClick(); root = tree(AdminPackagesContent);
    input(root, "輸入物流編號", "TEST82"); await vi.advanceTimersByTimeAsync(500); root = await settle(AdminPackagesContent);
    button(root, "使用此預報入庫").props.onClick(); root = tree(AdminPackagesContent); await button(root, "入庫").props.onClick();
    const legacy = state.mutations["admin.packages.create"].mock.calls[1][0]; expect(legacy.matchForecastedId).toBe(82); expect(legacy).not.toHaveProperty("warehouseId");
  });
  it("single status receive validates and sends selected warehouse", async () => {
    let root = await settle(AdminPackagesContent); await nodes(root).find(n => n.props.title === "編輯")!.props.onClick(); root = await settle(AdminPackagesContent);
    nodes(root).find(n => n.props.value === "PENDING" && n.props.onValueChange)!.props.onValueChange("RECEIVED"); root = tree(AdminPackagesContent);
    component(root, "WarehouseOperationPicker").props.onChange(43); root = tree(AdminPackagesContent); button(root, "更新").props.onClick();
    expect(state.mutations["admin.packages.update"]).toHaveBeenCalledWith({ id: 82, status: "RECEIVED", warehouseId: 43 });
  });
  it("batch receive refetches bindings including hidden-page IDs and rejects cross warehouse", async () => {
    state.total = 21;
    let root = await settle(AdminPackagesContent); nodes(root).find(n => n.props["aria-label"] === "選取 TEST82")!.props.onCheckedChange(); root = tree(AdminPackagesContent);
    component(root, "WarehouseOperationPicker").props.onChange(43); root = tree(AdminPackagesContent);
    // Reach a second page via the real page control; preserve selection while the first row is hidden.
    state.packages = [{ ...pkg, id: 999, trackingNumber: "TEST999" }];
    const pagination = component(root, "PaginationBar"); expect(pagination.props.total).toBe(21);
    pagination.props.onPageChange(2); root = await settle(AdminPackagesContent);
    expect(text(root)).not.toContain("TEST82");
    nodes(root).find(n => n.props["aria-label"] === "選取 TEST999")!.props.onCheckedChange(); root = tree(AdminPackagesContent);
    await button(root, "確認更新").props.onClick();
    expect(state.fetch).toHaveBeenCalledWith({ id: 82 }); expect(state.fetch).toHaveBeenCalledWith({ id: 999 }); expect(state.mutations["admin.packages.batchUpdateStatus"]).toHaveBeenCalledWith({ ids: [82, 999], status: "RECEIVED", warehouseId: 43 });
    state.fetch.mockResolvedValue({ ...pkg, warehouseId: 19 }); root = tree(AdminPackagesContent); await button(root, "確認更新").props.onClick(); expect(state.mutations["admin.packages.batchUpdateStatus"]).toHaveBeenCalledTimes(1);
  });
  it("legacy form has two steps and CONFLICT refreshes then requires new confirmation", async () => {
    const render = () => LegacyWarehouseAssignment({ warehouses: [warehouse, second], initialPackageId: "82", ready: true, onRefresh: state.refresh });
    let root = tree(render); component(root, "WarehouseOperationPicker").props.onChange(43); nodes(root).find(n => n.type === "textarea")!.props.onChange({ target: { value: "已核實實物位於 B 倉" } }); nodes(root).find(n => n.type === "input" && n.props.type === "checkbox")!.props.onChange({ target: { checked: true } }); root = tree(render);
    nodes(root).find(n => n.type === "form")!.props.onSubmit({ preventDefault() {} }); expect(state.mutations["warehouses.assignLegacyPackage"]).not.toHaveBeenCalled(); root = tree(render); button(root, "確認舊包裹倉庫").props.onClick();
    expect(state.mutations["warehouses.assignLegacyPackage"]).toHaveBeenCalledWith({ packageId: 82, warehouseId: 43, expectedRevision: 6, reason: "已核實實物位於 B 倉" });
    await state.options["warehouses.assignLegacyPackage"].onError({ data: { code: "CONFLICT" }, message: "版本更新" }); root = tree(render); expect(text(root)).toContain("不會自動重試"); expect(state.refresh).toHaveBeenCalled(); expect(nodes(root).some(n => text(n.props.children) === "確認舊包裹倉庫")).toBe(false);
  });
});

describe("SSR entrypoints and mobile-safe controls", () => {
  it("warehouse picker displays location and uses responsive native controls without default guessing", () => { const html = renderToStaticMarkup(React.createElement(WarehouseOperationPicker, { warehouses: [warehouse, second], value: null, onChange() {} })); expect(html).toContain("實際作業倉庫（入庫必填）"); expect(html).toContain("多倉不會自動"); expect(html).toContain("min-h-11 w-full min-w-0"); expect(html).not.toContain("作業地點："); });
  it("legacy/historical read info is truthful with package-specific assignment URL", () => { const html = renderToStaticMarkup(React.createElement(PackageWarehouseInfo, { pkg: { id: 82, warehouseId: null } })); expect(html).toContain("尚未確認倉庫"); expect(html).toContain("舊件不會自動綁定新倉"); expect(html).toContain("legacyPackageId=82"); const history = renderToStaticMarkup(React.createElement(PackageWarehouseInfo, { pkg: { id: 82, warehouseId: 99 } })); expect(history).toContain("倉庫資料暫無法取得，請重新確認"); expect(history).not.toContain("實物 A 倉"); });
  it("all three actual website pages SSR with fixtures and no database/API", () => { for (const page of [WarehouseScanContent, AdminPackagesContent, AdminWarehousesContent]) { const html = renderToStaticMarkup(React.createElement(page)); expect(html).toContain(page === AdminWarehousesContent ? "確認舊包裹所屬倉庫" : page === WarehouseScanContent ? "實際作業倉庫" : "包裹管理" ); if (page === AdminPackagesContent) expect(html).not.toContain("TEST82"); } });
  it("assignment SSR shows packageId, reason, currentRevision and confirmation but not automatic mutation", () => { const html = renderToStaticMarkup(React.createElement(LegacyWarehouseAssignment, { warehouses: [warehouse, second], initialPackageId: "82", ready: true, onRefresh: state.refresh })); for (const content of ["包裹編號", "指派理由（必填）", "我已核對", "檢視指派確認"]) expect(html).toContain(content); expect(state.mutations["warehouses.assignLegacyPackage"]).not.toHaveBeenCalled(); });
});
