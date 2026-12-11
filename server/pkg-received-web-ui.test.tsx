import React, { act } from "react";
import { createRequire } from "node:module";
import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const { JSDOM } = createRequire(import.meta.url)("/home/ubuntu/reports/pkg-fix-20261130/tools/users-qa/node_modules/jsdom");
const h = vi.hoisted(() => ({ scope: null as any, rows: [] as any[], row: null as any, user: { id: 1130, role: "admin" }, review: vi.fn(), update: vi.fn(), list: vi.fn(), detail: vi.fn(), invalid: vi.fn(), error: vi.fn(), config: vi.fn() }));
vi.mock("../client/src/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user, sessionScope: h.scope, loading: false }) }));
vi.mock("../client/src/lib/trpc", () => {
  const mutate = () => ({ isPending: false, mutate: h.update, mutateAsync: h.update });
  const config = () => ({ data: { rates: { categories: { general: { name: "正式一般家具", pricingMode: "sea_furniture" } } } } });
  return { trpc: {
    useUtils: () => ({
      admin: { packages: { getById: { fetch: h.detail }, list: { fetch: h.list, invalidate: h.invalid }, claimHistory: { fetch: async () => ({ fullAudit: true, events: [], notifications: [] }) } } },
      adminRoles: { myPermissions: { fetch: async () => ["super_admin"] } },
      warehouse: { selectableWarehouses: { fetch: async () => [{ id: 7, name: "合成原倉", isActive: true }] } },
      calculator: { config: { fetch: h.config } },
      packages: { list: { invalidate: h.invalid }, getById: { fetch: h.detail } },
      client: { admin: { packages: { reviewClaim: { mutate: h.review }, assignUser: { mutate: h.update } } } },
    }),
    auth: { me: { useQuery: () => ({ data: h.user, isLoading: false, isError: false }) } },
    calculator: { config: { useQuery: config } },
    warehouse: { selectableWarehouses: { useQuery: () => ({ data: [{ id: 7, name: "合成原倉" }], isLoading: false }) } },
    warehouses: { list: { useQuery: () => ({ data: [] }) } },
    public: { getDisclaimer: { useQuery: () => ({ data: { clauses: [] } }) } },
    packages: {
      list: { useQuery: (input: any) => ({ data: { data: h.rows, total: h.rows.length }, isLoading: false, isError: false, isFetching: false, refetch: h.invalid }) },
      getById: { useQuery: () => ({ data: undefined, isLoading: false }) },
      create: { useMutation: mutate }, update: { useMutation: mutate }, submitClaimInfo: { useMutation: mutate }, delete: { useMutation: mutate },
      searchUnclaimed: { useQuery: () => ({ data: [], isLoading: false }) }, claim: { useMutation: mutate },
    },
    admin: { packages: { create: { useMutation: mutate }, update: { useMutation: mutate }, delete: { useMutation: mutate }, batchUpdateStatus: { useMutation: mutate }, batchDelete: { useMutation: mutate } } },
    impersonate: { start: { useMutation: mutate } },
    operationResults: { get: { useQuery: () => ({ data: undefined, isLoading: false }) } },
  } };
});
vi.mock("../client/src/components/ui/button", () => ({ Button: ({ busy, variant, size, asChild, ...props }: any) => <button {...props} disabled={!!props.disabled || !!busy} /> }));
vi.mock("../client/src/components/ui/input", () => ({ Input: "input" }));
vi.mock("../client/src/components/ui/textarea", () => ({ Textarea: "textarea" }));
vi.mock("../client/src/components/ui/label", () => ({ Label: "label" }));
vi.mock("../client/src/components/ui/card", () => ({ Card: "article", CardContent: "div" }));
vi.mock("../client/src/components/ui/badge", () => ({ Badge: ({ variant, ...props }: any) => <span {...props} /> }));
vi.mock("../client/src/components/ui/dialog", () => ({ Dialog: ({ open, children }: any) => open ? <section>{children}</section> : null, DialogContent: "div", DialogHeader: "header", DialogTitle: "h2", DialogDescription: "p", DialogFooter: "footer", DialogClose: "span", DialogTrigger: "span" }));
vi.mock("../client/src/components/ui/alert-dialog", () => ({ AlertDialog: ({ open, children }: any) => open ? <div>{children}</div> : null, AlertDialogContent: "div", AlertDialogHeader: "header", AlertDialogTitle: "h2", AlertDialogDescription: "p", AlertDialogFooter: "footer", AlertDialogAction: "button" }));
vi.mock("../client/src/components/ui/select", () => ({ Select: ({ value, onValueChange, disabled, children }: any) => <select value={value} disabled={disabled} onChange={e => onValueChange(e.target.value)}>{children}</select>, SelectContent: "optgroup", SelectItem: ({ value, children, disabled }: any) => <option value={value} disabled={disabled}>{children}</option>, SelectTrigger: () => null, SelectValue: () => null }));
vi.mock("../client/src/components/ui/checkbox", () => ({ Checkbox: ({ checked, onCheckedChange, ...props }: any) => <input type="checkbox" {...props} checked={checked === true} onChange={e => onCheckedChange(e.target.checked)} /> }));
vi.mock("../client/src/components/ui/tooltip", () => ({ TooltipProvider: ({ children }: any) => children, Tooltip: ({ children }: any) => children, TooltipTrigger: ({ children }: any) => children, TooltipContent: () => null }));
vi.mock("../client/src/components/PackagePhoto", () => ({ PackagePhoto: () => null, PackagePhotoGroups: () => null }));
vi.mock("../client/src/components/ImageUpload", () => ({ ImageUpload: () => null }));
vi.mock("../client/src/components/WarehouseExceptionPanel", () => ({ WarehouseExceptionPanel: () => null }));
vi.mock("../client/src/components/WarehousePicker", () => ({ WarehousePicker: () => null }));
vi.mock("../client/src/components/PrealertSteps", () => ({ PrealertSteps: () => null }));
vi.mock("../client/src/components/MeasurementGuide", () => ({ MeasurementGuide: () => null }));
vi.mock("../client/src/components/UserDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("../client/src/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("../client/src/pages/dashboard/Shipments", () => ({ CreateShipmentWizard: ({ initialPackageIds }: any) => <section>WIZARD:{initialPackageIds.join(",")}</section> }));
vi.mock("../client/src/components/StatusBadge", () => ({ StatusBadge: () => null, PaginationBar: () => null }));
vi.mock("../client/src/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (value: string) => value }) }));
vi.mock("../client/src/hooks/useBillingCategoryLabel", () => ({ useBillingCategoryLabel: () => (value: string) => value }));
vi.mock("wouter", () => ({ useSearch: () => "" }));
vi.mock("sonner", () => ({ toast: { error: h.error, info: vi.fn(), success: vi.fn() } }));
import { ClaimActionPanel } from "../client/src/pages/admin/v402WA/ClaimActionPanel";
import { PackagesContent } from "../client/src/pages/dashboard/Packages";
import { AdminPackagesContent } from "../client/src/pages/admin/AdminPackages";
import { getWebSession, resetWebSession } from "../client/src/lib/v402W0/session";
import { PACKAGE_STATUS_MAP, packageStatusDistribution } from "../client/src/lib/statusMaps";
import { isPackageReadyToShip, invalidShipmentSelection } from "../client/src/lib/packageQuickFilter";
import { warehouseStatusLabel } from "../client/src/lib/warehouseUi";
import { photoLookupBlock } from "../client/src/lib/warehousePhotoScan";
let root: any, box: HTMLElement, dom: any, createRoot: any;
const drain = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
const render = async (element: React.ReactElement) => { await act(async () => { root.render(element); await drain(); }); };
const button = (label: string) => { const node = Array.from(box.querySelectorAll("button")).find(n => n.textContent === label || n.getAttribute("aria-label") === label); if (!node) throw new Error("Missing button " + label); return node as HTMLButtonElement; };
const click = async (label: string) => { await act(async () => { button(label).click(); await drain(); }); };
const changeSelect = async (label: string, value: string) => { const node = box.querySelector(`[aria-label="${label}"]`) as HTMLSelectElement; await act(async () => { node.value = value; node.dispatchEvent(new dom.window.Event("change", { bubbles: true })); await drain(); }); };
const base = (id = 1, patch: Record<string, unknown> = {}) => ({ id, userId: 1130, status: "RECEIVED", claimReviewStatus: "approved", billingCategory: "general", warehouseId: 7, shipmentId: null, sourceOrderId: null, sourceOrderItemId: null, claimInfoRevision: 4, trackingNumber: `SYNTHETIC-${id}`, productName: `合成商品${id}`, quantity: 1, productImages: [], warehouseImages: [], createdAt: new Date("2026-11-30T00:00:00Z"), ...patch });
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/dashboard/packages" });
  for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "Event", "MouseEvent", "File", "FormData", "sessionStorage"]) vi.stubGlobal(key, dom.window[key]);
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; ({ createRoot } = await import("react-dom/client"));
});
beforeEach(async () => {
  await resetWebSession(1130); h.scope = getWebSession(); h.rows = [base()]; h.row = base();
  h.review.mockReset().mockResolvedValue({ success: true, packageId: 1, revision: 5, status: "RECEIVED" }); h.update.mockReset(); h.error.mockReset();
  h.detail.mockReset().mockImplementation(async () => h.row); h.list.mockReset().mockImplementation(async () => ({ data: h.rows, total: h.rows.length })); h.invalid.mockReset().mockResolvedValue(undefined);
  h.config.mockReset().mockResolvedValue({ rates: { categories: { general: { name: "正式一般家具", pricingMode: "sea_furniture" } } } });
  box = document.createElement("div"); document.body.append(box); root = createRoot(box);
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("PKG_RECEIVED_NETWORK_FORBIDDEN"); }));
});
afterEach(async () => { await act(async () => { root.unmount(); await drain(); }); box.remove(); });
describe("received package actual ReactDOM UI, synthetic offline boundary", () => {
  it("review approve has exact human copy, no status codes; preview is zero-write and double-confirm submits once", async () => {
    h.row = base(1, { status: "PENDING_REVIEW", claimReviewStatus: "pending_review" });
    await render(<ClaimActionPanel packageId={1} mode="review" />);
    const select = box.querySelector('[aria-label="審核動作"]') as HTMLSelectElement;
    expect(Array.from(select.options).map(o => [o.value, o.textContent])).toEqual([["approve", "完成計費審核並入庫"], ["reject", "要求重新補充資料"]]);
    expect(box.textContent).toContain("待審核不等於已核准，不可直接打包"); expect(box.textContent).not.toMatch(/ARRIVED|RECEIVED|PENDING_INFO/);
    await changeSelect("正式計費類別", "general"); await click("預覽認領操作");
    expect(h.review).not.toHaveBeenCalled(); expect(box.textContent).toContain("完成計費審核並入庫，類別：正式一般家具");
    h.row = base(1, { claimInfoRevision: 5 });
    await act(async () => { const final = button("最後確認認領操作"); final.click(); final.click(); await drain(); });
    expect(h.review).toHaveBeenCalledTimes(1); expect(h.review.mock.calls[0][0]).toMatchObject({ packageId: 1, action: "approve", billingCategory: "general", expectedRevision: 4 });
    expect(box.textContent).toContain("已完成計費審核並入庫"); expect(fetch).not.toHaveBeenCalled();
  });
  it("reject still needs member-visible reason and cannot reuse approve category to bypass validation", async () => {
    h.row = base(1, { status: "PENDING_REVIEW", claimReviewStatus: "pending_review" }); await render(<ClaimActionPanel packageId={1} mode="review" />);
    await changeSelect("審核動作", "reject"); await click("預覽認領操作"); expect(box.textContent).toContain("請填妥"); expect(h.review).not.toHaveBeenCalled(); expect(box.textContent).not.toContain("確認認領操作");
  });
  it("member list shows both raw statuses as received with one canonical filter; unapproved legacy and pending review have no selection", async () => {
    h.rows = [base(1, { status: "ARRIVED" }), base(2), base(3, { status: "ARRIVED", claimReviewStatus: null }), base(4, { status: "PENDING_REVIEW", claimReviewStatus: "pending_review" })];
    await render(<PackagesContent />);
    // One canonical received option per entry: main quickFilter and original status Select.
    const selects = Array.from(box.querySelectorAll("select")); expect(selects).toHaveLength(2);
    expect(selects.map(select => Array.from(select.options).filter(n => n.textContent === "已入庫").map(n => n.value))).toEqual([["received"], ["RECEIVED"]]);
    const options = Array.from(box.querySelectorAll("option")); expect(options.some(n => n.value === "ARRIVED")).toBe(false); expect(box.textContent).not.toContain("已到倉");
    for (const id of [1, 2]) expect(box.querySelector(`[aria-label="勾選包裹 SYNTHETIC-${id}"]`)).not.toBeNull();
    for (const id of [3, 4]) expect(box.querySelector(`[aria-label="勾選包裹 SYNTHETIC-${id}"]`)).toBeNull();
    await act(async () => { (box.querySelector('[aria-label="勾選或取消本頁可集運包裹"]') as HTMLInputElement).click(); await drain(); });
    expect(box.textContent).toContain("已選 2 筆包裹"); expect(h.update).not.toHaveBeenCalled();
  });
  it("fresh legacy review downgrade blocks selected package before disclaimer or wizard without clearing selection", async () => {
    h.rows = [base(1, { status: "ARRIVED" })]; await render(<PackagesContent />);
    await act(async () => { (box.querySelector('[aria-label="勾選包裹 SYNTHETIC-1"]') as HTMLInputElement).click(); await drain(); });
    h.row = base(1, { status: "ARRIVED", claimReviewStatus: "pending_review" }); await click("打包回台灣 (1)");
    expect(h.error).toHaveBeenCalledWith(expect.stringContaining("1 已不可集運")); expect(box.textContent).toContain("已選 1 筆包裹"); expect(box.textContent).not.toContain("WIZARD:"); expect(box.textContent).not.toContain("同意並繼續");
  });
  it("admin filter and edit/batch target lists offer received once; legacy note edit retains raw status until an explicit target changes", async () => {
    h.rows = [base(1, { status: "ARRIVED" }), base(2)]; h.row = h.rows[0]; await render(<AdminPackagesContent />);
    expect(Array.from(box.querySelectorAll("button")).filter(n => n.textContent === "已入庫")).toHaveLength(1); expect(box.textContent).not.toContain("已到倉");
    await click("已入庫"); expect(h.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: "RECEIVED", page: 1 }));
    await click("編輯包裹 SYNTHETIC-1"); const select = Array.from(box.querySelectorAll("select")).find(n => Array.from(n.options).some(o => o.value === "RECEIVED"))!;
    expect(select.value).toBe("RECEIVED"); expect(Array.from(select.options).filter(o => o.textContent === "已入庫")).toHaveLength(1); expect(Array.from(select.options).some(o => o.value === "ARRIVED")).toBe(false);
    await click("更新"); expect(h.update.mock.calls[0][0]).not.toHaveProperty("status");
  });
  it("admin batch target excludes legacy ARRIVED and active-claim bypass targets without dispatch", async () => {
    await render(<AdminPackagesContent />);
    await act(async () => { (box.querySelector('[aria-label="選取 SYNTHETIC-1"]') as HTMLInputElement).click(); await drain(); });
    const batch = Array.from(box.querySelectorAll("button")).find(n => n.textContent?.trim() === "批量更新狀態")!;
    await act(async () => { batch.click(); await drain(); });
    const select = Array.from(box.querySelectorAll("select")).find(n => Array.from(n.options).some(o => o.value === "RECEIVED"))!;
    const values = Array.from(select.options).map(o => o.value);
    expect(values.filter(v => v === "RECEIVED")).toHaveLength(1);
    for (const denied of ["ARRIVED", "UNCLAIMED", "PENDING_INFO", "PENDING_REVIEW"]) expect(values).not.toContain(denied);
    expect(h.update).not.toHaveBeenCalled();
  });
});
describe("received package UI helper contract, not display-authority conflation", () => {
  it("legacy aliases retain readable labels and identical badge color without changing raw DTO", () => { const row = base(1, { status: "ARRIVED" }); expect(PACKAGE_STATUS_MAP.ARRIVED).toEqual(PACKAGE_STATUS_MAP.RECEIVED); expect(warehouseStatusLabel(row.status)).toBe("已入庫"); expect(row.status).toBe("ARRIVED"); });
  it("chart sums both legacy and canonical buckets once while retaining other buckets", () => { expect(packageStatusDistribution([{ status: "ARRIVED", count: 3 }, { status: "RECEIVED", count: 5 }, { status: "PENDING_REVIEW", count: 2 }])).toEqual([{ name: "已入庫", value: 8 }, { name: "待審核計費", value: 2 }]); });
  it.each([null, undefined, "pending_info", "pending_review", "rejected", "unknown"])("ARRIVED review %s is never shippable despite received display", review => { expect(isPackageReadyToShip(base(1, { status: "ARRIVED", claimReviewStatus: review }))).toBe(false); });
  it.each([{ userId: 0 }, { userId: null }, { userId: 1.5 }, { billingCategory: null }, { billingCategory: " " }, { billingCategory: "pending_review" }, { shipmentId: 0 }, { shipmentId: 10 }, { claimReviewStatus: "pending_review" }])("canonical and legacy both preserve shared denial guard %j", patch => { for (const status of ["RECEIVED", "ARRIVED"]) expect(isPackageReadyToShip(base(1, { status, ...patch }))).toBe(false); });
  it("approved legacy is eligible but warehouse snapshot mismatch and wrong/missing detail remain blocked", () => { const row = base(1, { status: "ARRIVED" }); expect(isPackageReadyToShip(row)).toBe(true); expect(invalidShipmentSelection([1], [row], [{ id: 1, warehouseId: 8 }])).toEqual([1]); expect(invalidShipmentSelection([1], [null])).toEqual([1]); expect(invalidShipmentSelection([2], [row])).toEqual([2]); });
  it.each(["ARRIVED", "RECEIVED"])("%s still blocks duplicate warehouse intake with unified copy", status => { expect(photoLookupBlock({ trackingNo: "SYNTHETIC-1", pkg: base(1, { status }), ready: true, warehouseIds: [7], selectedWarehouseId: 7, attempted: false })).toBe("此包裹已入庫，禁止重複入庫。"); });
});
