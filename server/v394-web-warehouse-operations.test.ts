import { beforeEach, describe, expect, it, vi } from "vitest";
import React, { type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { WarehouseDTO } from "../shared/warehouse";
const state = vi.hoisted(() => ({
  manual: false, values: [] as unknown[], cursor: 0,
  rows: [] as unknown[], packages: [] as any[], lookup: null as any,
  mutations: {} as Record<string, ReturnType<typeof vi.fn>>,
  options: {} as Record<string, any>, fail: false,
  fetch: vi.fn(), invalidate: vi.fn(), refresh: vi.fn(), toastError: vi.fn(),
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
    useEffect: (...args: any[]) => { if (!state.manual) return (actual.useEffect as any)(...args); },
    useMemo: (fn: any, deps: any) => state.manual ? fn() : actual.useMemo(fn, deps),
    useCallback: (fn: any, deps: any) => state.manual ? fn : actual.useCallback(fn, deps),
    useRef: (initial: any) => state.manual ? { current: initial } : actual.useRef(initial),
  };
});
vi.mock("sonner", () => ({ toast: { error: state.toastError, success: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/lib/trpc", () => {
  const endpoint = (path: string): any => new Proxy({}, { get: (_, key: string) => {
    if (key === "useQuery") return () => ({ data: path.endsWith("selectableWarehouses") || path.endsWith("adminList") ? state.rows : path === "admin.packages.list" ? { data: state.packages, total: state.packages.length } : path.endsWith("scanLookup") ? state.lookup : undefined, isLoading: false, isPending: false, error: state.fail && path.endsWith("selectableWarehouses") ? { message: "讀取失敗" } : null, refetch: state.refresh });
    if (key === "useMutation") return (options: any) => { state.options[path] = options; return { mutate: state.mutations[path] ??= vi.fn(), isPending: false }; };
    if (key === "fetch") return state.fetch;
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
const warehouse: WarehouseDTO = { id: 19, code: "W-A", name: "實物 A 倉", recipient: "測試收件人", phone: "測試電話", postalCode: "", address: "實物 A 地址", isActive: true, isDefault: true, revision: 6, createdAt: "2026-11-01", updatedAt: "2026-11-01" };
const second = { ...warehouse, id: 43, code: "W-B", name: "實物 B 倉", address: "實物 B 地址", isDefault: false };
const pkg = { id: 82, trackingNumber: "TEST82", warehouseId: 43, productName: "測試包裹", quantity: 1, status: "PENDING", userName: "測試會員", userId: 7, userMemberNo: "TEST", warehouseRemark: "", createdAt: "2026-11-01" };
function nodes(node: ReactNode): ReactElement<any>[] { if (Array.isArray(node)) return node.flatMap(nodes); if (!React.isValidElement(node)) return []; return [node, ...nodes((node.props as any).children)]; }
function text(node: ReactNode): string { if (Array.isArray(node)) return node.map(text).join(""); if (React.isValidElement(node)) return text((node.props as any).children); return typeof node === "string" || typeof node === "number" ? String(node) : ""; }
function tree(fn: () => ReactElement) { state.manual = true; state.cursor = 0; return fn(); }
function button(root: ReactNode, title: string) { const found = nodes(root).find(n => n.props.onClick && text(n.props.children) === title); expect(found, title).toBeTruthy(); return found!; }
function component(root: ReactNode, name: string) { return nodes(root).find(n => typeof n.type === "function" && n.type.name === name)!; }
vi.stubGlobal("React", React);
beforeEach(() => { state.manual = false; state.values = []; state.cursor = 0; state.rows = [warehouse, second]; state.packages = [pkg]; state.lookup = { found: true, pkg, message: "已找到" }; state.mutations = {}; state.options = {}; state.fail = false; vi.clearAllMocks(); state.fetch.mockImplementation(async ({ id }) => ({ ...pkg, id })); });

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
    // Create dialog callback requires an active lookup tracking value.
    state.values[9] = "TESTNEW";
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
  it("ordinary editing a RECEIVED package does not send warehouseId or receive status", () => {
    state.packages = [{ ...pkg, status: "RECEIVED" }];
    let root = tree(AdminPackagesContent); nodes(root).find(n => n.props.title === "編輯")!.props.onClick(); root = tree(AdminPackagesContent);
    button(root, "更新").props.onClick();
    expect(state.mutations["admin.packages.update"]).toHaveBeenCalledWith({ id: 82 });
  });
  it("admin create receive carries selected warehouse; matching sole-warehouse legacy keeps it absent", () => {
    let root = tree(AdminPackagesContent);
    state.values[12] = { id: 7, name: "測試會員", memberNo: "TEST" };
    state.values[21] = { ...(state.values[21] as object), userId: "7", trackingNumber: "TESTNEW", productName: "新包裹" };
    component(root, "WarehouseOperationPicker").props.onChange(43); root = tree(AdminPackagesContent); button(root, "入庫").props.onClick();
    expect(state.mutations["admin.packages.create"]).toHaveBeenCalledWith(expect.objectContaining({ warehouseId: 43, status: "RECEIVED" }));
    state.rows = [second]; state.values[17] = { ...pkg, warehouseId: null }; state.values[19] = 82;
    root = tree(AdminPackagesContent); button(root, "入庫").props.onClick();
    const legacy = state.mutations["admin.packages.create"].mock.calls[1][0]; expect(legacy.matchForecastedId).toBe(82); expect(legacy).not.toHaveProperty("warehouseId");
  });
  it("single status receive validates and sends selected warehouse", () => {
    let root = tree(AdminPackagesContent); nodes(root).find(n => n.props.title === "編輯")!.props.onClick(); root = tree(AdminPackagesContent);
    nodes(root).find(n => n.props.value === "PENDING" && n.props.onValueChange)!.props.onValueChange("RECEIVED"); root = tree(AdminPackagesContent);
    component(root, "WarehouseOperationPicker").props.onChange(43); root = tree(AdminPackagesContent); button(root, "更新").props.onClick();
    expect(state.mutations["admin.packages.update"]).toHaveBeenCalledWith({ id: 82, status: "RECEIVED", warehouseId: 43 });
  });
  it("batch receive refetches bindings including hidden-page IDs and rejects cross warehouse", async () => {
    let root = tree(AdminPackagesContent); nodes(root).find(n => n.props["aria-label"] === "選取 TEST82")!.props.onCheckedChange(); root = tree(AdminPackagesContent);
    component(root, "WarehouseOperationPicker").props.onChange(43); root = tree(AdminPackagesContent);
    state.values[3] = new Set([82, 999]); root = tree(AdminPackagesContent);
    await button(root, "確認更新").props.onClick();
    expect(state.fetch).toHaveBeenCalledWith({ id: 82 }); expect(state.fetch).toHaveBeenCalledWith({ id: 999 }); expect(state.mutations["admin.packages.batchUpdateStatus"]).toHaveBeenCalledWith({ ids: [82, 999], status: "RECEIVED", warehouseId: 43 });
    state.fetch.mockResolvedValue({ ...pkg, warehouseId: 19 }); root = tree(AdminPackagesContent); await button(root, "確認更新").props.onClick(); expect(state.mutations["admin.packages.batchUpdateStatus"]).toHaveBeenCalledTimes(1);
  });
  it("legacy form has two steps and CONFLICT refreshes then requires new confirmation", async () => {
    const render = () => LegacyWarehouseAssignment({ warehouses: [warehouse, second], initialPackageId: "82", ready: true, onRefresh: state.refresh });
    let root = tree(render); component(root, "WarehouseOperationPicker").props.onChange(43); nodes(root).find(n => n.type === "textarea")!.props.onChange({ target: { value: "已核實實物位於 B 倉" } }); nodes(root).find(n => n.type === "input" && n.props.type === "checkbox")!.props.onChange({ target: { checked: true } }); root = tree(render);
    nodes(root).find(n => n.type === "form")!.props.onSubmit({ preventDefault() {} }); expect(state.mutations["warehouses.assignLegacyPackage"]).not.toHaveBeenCalled(); root = tree(render); button(root, "確認指派 legacy 倉庫").props.onClick();
    expect(state.mutations["warehouses.assignLegacyPackage"]).toHaveBeenCalledWith({ packageId: 82, warehouseId: 43, expectedRevision: 6, reason: "已核實實物位於 B 倉" });
    await state.options["warehouses.assignLegacyPackage"].onError({ data: { code: "CONFLICT" }, message: "版本更新" }); root = tree(render); expect(text(root)).toContain("不會自動重試"); expect(state.refresh).toHaveBeenCalled(); expect(nodes(root).some(n => text(n.props.children) === "確認指派 legacy 倉庫")).toBe(false);
  });
});

describe("SSR entrypoints and mobile-safe controls", () => {
  it("warehouse picker displays location and uses responsive native controls without default guessing", () => { const html = renderToStaticMarkup(React.createElement(WarehouseOperationPicker, { warehouses: [warehouse, second], value: null, onChange() {} })); expect(html).toContain("實際作業倉庫（入庫必填）"); expect(html).toContain("多倉不會自動"); expect(html).toContain("min-h-11 w-full min-w-0"); expect(html).not.toContain("作業地點："); });
  it("legacy/historical read info is truthful with package-specific assignment URL", () => { const html = renderToStaticMarkup(React.createElement(PackageWarehouseInfo, { pkg: { id: 82, warehouseId: null } })); expect(html).toContain("legacy（尚未確認倉庫）"); expect(html).toContain("legacyPackageId=82"); const history = renderToStaticMarkup(React.createElement(PackageWarehouseInfo, { pkg: { id: 82, warehouseId: 99 } })); expect(history).toContain("歷史倉庫"); expect(history).not.toContain("實物 A 倉"); });
  it("all three actual website pages SSR with fixtures and no database/API", () => { for (const page of [WarehouseScanContent, AdminPackagesContent, AdminWarehousesContent]) { const html = renderToStaticMarkup(React.createElement(page)); expect(html).toContain(page === AdminWarehousesContent ? "管理員確認並指派 legacy 倉庫" : page === WarehouseScanContent ? "實際作業倉庫" : "實物 B 倉" ); } });
  it("assignment SSR shows packageId, reason, currentRevision and confirmation but not automatic mutation", () => { const html = renderToStaticMarkup(React.createElement(LegacyWarehouseAssignment, { warehouses: [warehouse, second], initialPackageId: "82", ready: true, onRefresh: state.refresh })); for (const content of ["packageId", "指派理由（必填）", "currentRevision", "我已核對", "檢視指派確認"]) expect(html).toContain(content); expect(state.mutations["warehouses.assignLegacyPackage"]).not.toHaveBeenCalled(); });
});
