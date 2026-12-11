import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRequire } from "node:module";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";

// Existing isolated tools only. No dependency change, DB, provider, AST extraction,
// Select mock or direct callback injection: production ReactDOM + Radix Select.
const { JSDOM } = createRequire(import.meta.url)("/home/ubuntu/reports/pkg-fix-20261130/tools/users-qa/node_modules/jsdom");
const h = vi.hoisted(() => ({
  user: { id: 1130 } as any, scope: null as any, rows: [] as any[], total: 1,
  inputs: [] as any[], options: [] as any[], responses: new Map<string, any>(),
  detail: vi.fn(), mutation: vi.fn(), invalid: vi.fn(), error: vi.fn(), clipboard: vi.fn(),
}));
vi.mock("../client/src/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user, sessionScope: h.scope, loading: false }) }));
vi.mock("../client/src/lib/trpc", () => {
  const mutation = () => ({ isPending: false, mutate: h.mutation, mutateAsync: h.mutation });
  return { trpc: {
    useUtils: () => ({ packages: { list: { invalidate: h.invalid }, getById: { fetch: h.detail } },
      calculator: { config: { fetch: async () => ({ rates: { categories: { general: { name: "一般傢俱", pricingMode: "sea_furniture" } } } }) } } }),
    auth: { me: { useQuery: () => ({ data: h.user }) } },
    warehouses: { list: { useQuery: () => ({ data: [] }) } },
    public: { getDisclaimer: { useQuery: () => ({ data: { clauses: [] } }) } },
    packages: {
      list: { useQuery: (input: any, options: any) => {
        h.options.push(options);
        return useQuery({ ...options, queryKey: ["packages", input], queryFn: async () => {
          h.inputs.push({ ...input });
          return await (h.responses.get(`${input.quickFilter ?? input.status ?? "all"}:${input.page}`) ?? { data: h.rows, total: h.total });
        } });
      } },
      getById: { useQuery: (input: any, options: any) => useQuery({ ...options, queryKey: ["detail", input], queryFn: () => h.detail(input) }) },
      create: { useMutation: mutation }, delete: { useMutation: mutation },
      searchUnclaimed: { useQuery: () => ({ data: [], refetch: h.invalid }) }, claim: { useMutation: mutation },
    },
  } };
});
// Dialog is an unrelated portal seam; Select, checkbox, photos, tracking copy,
// ClaimProgress, recovery components and the complete PackagesContent stay real.
vi.mock("../client/src/components/ui/dialog", () => ({ useDialogComposition: () => ({ justEndedComposing: () => false, setComposing: () => undefined, markCompositionEnd: () => undefined }), Dialog: ({ open, children }: any) => open ? <section data-testid="dialog">{children}</section> : React.Children.toArray(children).filter((child: any) => child.type === "span"), DialogContent: "div", DialogHeader: "header", DialogTitle: "h2", DialogDescription: "p", DialogFooter: "footer", DialogClose: "span", DialogTrigger: "span" }));
vi.mock("../client/src/components/ui/alert-dialog", () => ({ AlertDialog: ({ open, children }: any) => open ? <div>{children}</div> : null, AlertDialogContent: "div", AlertDialogHeader: "header", AlertDialogTitle: "h2", AlertDialogDescription: "p", AlertDialogFooter: "footer", AlertDialogAction: "button" }));
vi.mock("../client/src/components/ImageUpload", () => ({ ImageUpload: () => null }));
vi.mock("../client/src/components/WarehousePicker", () => ({ WarehousePicker: () => null }));
vi.mock("../client/src/components/PrealertSteps", () => ({ PrealertSteps: () => null }));
vi.mock("../client/src/components/MeasurementGuide", () => ({ MeasurementGuide: () => null }));
vi.mock("../client/src/components/UserDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("../client/src/components/v402WP/SupplementDialog", () => ({ SupplementDialog: ({ packageId }: any) => <section>SUPPLEMENT:{packageId}</section> }));
vi.mock("../client/src/pages/dashboard/Shipments", () => ({ CreateShipmentWizard: ({ initialPackageIds }: any) => <section>WIZARD:{initialPackageIds.join(",")}</section> }));
vi.mock("../client/src/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (value: string) => value }) }));
vi.mock("../client/src/hooks/useBillingCategoryLabel", () => ({ useBillingCategoryLabel: () => (value: string) => value }));
vi.mock("wouter", () => ({ useSearch: () => "" }));
vi.mock("sonner", () => ({ toast: { error: h.error, info: vi.fn(), success: vi.fn() } }));

import { getWebSession, resetWebSession } from "../client/src/lib/v402W0/session";
import { CLIENT_PACKAGE_STATUS_MAP, clientPackageStatus, clientPackageBoxes, clientPackageBoxLabel, hasCompletePackageReceipt } from "../client/src/lib/packageClientDisplay";
import { PACKAGE_STATUS_MAP } from "../client/src/lib/statusMaps";
import { isPackageReadyToShip, applyPackageQuickFilter } from "../client/src/lib/packageQuickFilter";
let PackagesContent: any, dom: any, root: Root, host: HTMLDivElement, client: QueryClient;
let createRoot: typeof import("react-dom/client").createRoot;
const saved = new Map<string, PropertyDescriptor | undefined>();
const boxes = (count = 20) => Array.from({ length: count }, (_, index) => ({ boxNumber: index + 1, length: 10, width: 20, height: 30, weight: 5, cbm: 0.006, type: "general" }));
const row = (id = 1, patch: Record<string, unknown> = {}) => ({ id, userId: 1130, status: "RECEIVED", claimReviewStatus: null, shipmentId: null, warehouseId: 7, billingCategory: "general", sourceOrderId: null, sourceOrderItemId: null, claimInfoRevision: 4, trackingNumber: `SYNTHETIC-${id}`, productName: `合成商品${id}`, quantity: 4, arrivedBoxesJson: boxes(), productImages: ["https://synthetic.invalid/product.jpg"], warehouseImages: ["https://synthetic.invalid/warehouse.jpg"], createdAt: new Date("2026-12-11T00:00:00Z"), ...patch });
const deferred = () => { let resolve!: (value: any) => void; const promise = new Promise<any>(r => { resolve = r; }); return { promise, resolve }; };
async function settle() {
  await act(async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); await new Promise(r => setTimeout(r, 20)); });
}
async function render() { await act(async () => root.render(<QueryClientProvider client={client}><PackagesContent /></QueryClientProvider>)); await settle(); }
function button(label: string) {
  const node = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find(b => b.textContent?.trim() === label || b.getAttribute("aria-label") === label);
  expect(node, `Missing button ${label}; ${host.textContent}`).toBeTruthy(); return node!;
}
async function click(label: string) { await act(async () => button(label).click()); await settle(); }
const main = '[aria-label="全部包裹、待入庫、已入庫、待補件、可集運或已集運"]';
const status = '[aria-label="包裹狀態篩選"]';
async function choose(label: string, selector = main) {
  const trigger = host.querySelector<HTMLButtonElement>(selector)!;
  expect(trigger).toBeTruthy();
  await act(async () => { trigger.focus(); trigger.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); }); await settle();
  expect(document.querySelector('[role="listbox"]')).toBeTruthy();
  const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(n => n.textContent?.trim() === label);
  expect(option, `Missing actual Radix option ${label}`).toBeTruthy();
  await act(async () => option!.click()); await settle();
  expect(document.querySelector('[role="listbox"]')).toBeNull(); expect(trigger.textContent).toContain(label);
}
async function fill(selector: string, value: string) {
  const input = host.querySelector<HTMLInputElement>(selector)!; expect(input).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new dom.window.Event("input", { bubbles: true })); }); await settle();
}
function card(id = 1) { return Array.from(host.querySelectorAll('[data-slot="card"]')).find(n => n.textContent?.includes(`合成商品${id}`))!; }

beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/dashboard/packages", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "DocumentFragment", "HTMLElement", "HTMLInputElement", "HTMLButtonElement", "HTMLSelectElement", "HTMLTextAreaElement", "Element", "Node", "NodeFilter", "Event", "MouseEvent", "KeyboardEvent", "CustomEvent", "MutationObserver", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "sessionStorage", "IS_REACT_ACT_ENVIRONMENT"]) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : dom.window[key] });
  }
  dom.window.HTMLElement.prototype.hasPointerCapture = () => false;
  dom.window.HTMLElement.prototype.setPointerCapture = () => undefined;
  dom.window.HTMLElement.prototype.releasePointerCapture = () => undefined;
  dom.window.HTMLElement.prototype.scrollIntoView = () => undefined;
  saved.set("ResizeObserver", Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver"));
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, value: class { observe() {} unobserve() {} disconnect() {} } });
  Object.defineProperty(dom.window.navigator, "clipboard", { configurable: true, value: { writeText: h.clipboard } });
  ({ createRoot } = await import("react-dom/client"));
  ({ PackagesContent } = await import("../client/src/pages/dashboard/Packages"));
});
beforeEach(async () => {
  await resetWebSession(1130); h.scope = getWebSession(); h.user = { id: 1130 };
  h.rows = [row()]; h.total = 1; h.inputs = []; h.options = []; h.responses.clear();
  h.detail.mockReset().mockImplementation(async ({ id }) => h.rows.find(r => r.id === id));
  h.invalid.mockReset().mockResolvedValue(undefined); h.error.mockReset(); h.mutation.mockReset(); h.clipboard.mockReset().mockResolvedValue(undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  window.history.replaceState(null, "", "/dashboard/packages");
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("PKG_CLIENT_1211_NETWORK_FORBIDDEN"); }));
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove(); client.clear(); await settle();
  expect(fetch).not.toHaveBeenCalled(); expect(h.mutation).not.toHaveBeenCalled(); vi.unstubAllGlobals();
});
afterAll(() => { dom.window.close(); for (const [key, descriptor] of Array.from(saved)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key]; } });

describe("1211 client production ReactDOM + real Radix Select, offline", () => {
  it.each([main, status])("%s: pending/received choices send exact quickFilter, clear raw status and page=1 while retaining search/date", async selector => {
    h.total = 41; await render();
    await fill('[aria-label="搜尋物流編號／商品名稱"]', " SYNTHETIC ");
    await fill('[aria-label="建立日期起日"]', "2026-12-01"); await click("搜尋本人包裹");
    await choose("異常", status); await click("›"); expect(h.inputs.at(-1).page).toBe(2);
    for (const [label, quickFilter] of [["待入庫", "pending_receipt"], ["已入庫", "received"]]) {
      await choose(label, selector);
      expect(h.inputs.at(-1)).toEqual({ page: 1, limit: 20, status: undefined, quickFilter, search: "SYNTHETIC", dateFrom: "2026-12-01", dateTo: undefined });
      expect(h.inputs.at(-1).quickFilter).not.toBe("ready_to_ship");
      expect(host.querySelector(main)!.textContent).toContain(label); expect(host.querySelector(status)!.textContent).toContain(label);
    }
  });
  it("keeps all, pending info, ready-to-ship and shipped choices with server totals in package records", async () => {
    h.total = 61; await render(); expect(host.textContent).toContain("共 61 筆包裹");
    await choose("待補件"); expect(h.inputs.at(-1)).toMatchObject({ quickFilter: "pending_info", page: 1, status: undefined });
    await choose("可集運"); expect(h.inputs.at(-1)).toMatchObject({ quickFilter: "ready_to_ship" });
    await choose("已集運"); expect(h.inputs.at(-1)).toMatchObject({ status: "SHIPPED", quickFilter: undefined });
    await choose("全部包裹"); expect(h.inputs.at(-1)).toMatchObject({ status: undefined, quickFilter: undefined, page: 1 });
  });
  it("raw PENDING card and detail say 待入庫, never received or selectable", async () => {
    h.rows = [row(1, { status: "PENDING", arrivedBoxesJson: null })]; await render();
    expect(card().textContent).toContain("待入庫"); expect(card().textContent).not.toContain("已入庫"); expect(host.querySelector('[role="checkbox"]')).toBeNull();
    expect(card().textContent).toContain("分箱：待確認"); await click("查看包裹詳情");
    expect(host.querySelector('[data-testid="dialog"]')!.textContent).toContain("待入庫");
  });
  it("754901504 evidence shape: 4 declared products, 20 actual boxes, one package, linked SHIPPED, no checkbox; photos and copy preserved", async () => {
    h.rows = [row(1507, { trackingNumber: "754901504", status: "SHIPPED", shipmentId: 684 })];
    await render(); const text = card(1507).textContent!;
    expect(text).toContain("分箱：20箱"); expect(text).toContain("商品數量（申報）：4件"); expect(text).toContain("已集運");
    expect(host.textContent).toContain("共 1 筆包裹"); expect(host.querySelector('[role="checkbox"]')).toBeNull();
    expect(text).not.toMatch(/80箱|4箱|共 4|共 20/);
    await click("複製物流編號"); expect(h.clipboard).toHaveBeenCalledWith("754901504");
    await click("查看包裹詳情");
    const detail = host.querySelector('[data-testid="dialog"]')!; expect(detail.textContent).toContain("分箱：20箱"); expect(detail.textContent).toContain("商品數量（申報）：4件");
    expect(detail.textContent).toContain("分箱明細（20 箱）"); expect(detail.textContent).toContain("第 20 箱");
    expect(Array.from(detail.querySelectorAll("span")).filter(n => /^第 \d+ 箱$/.test(n.textContent!.trim()))).toHaveLength(20);
    expect(detail.textContent).toContain("5 kg"); expect(detail.textContent).toContain("0.006 CBM"); expect(detail.textContent).not.toContain("20 kg");
    expect(detail.querySelector('[aria-label="商品照片"] img')).toBeTruthy(); expect(detail.querySelector('[aria-label="倉庫入庫照片"] img')).toBeTruthy();
  });
  it("selection counts a 4-product/20-box received package once, retaining hidden selection and rechecking review before packing", async () => {
    await render(); expect(host.textContent).toContain("本頁 1 筆包裹可集運");
    await click("勾選包裹 SYNTHETIC-1"); expect(host.textContent).toContain("已選 1 筆包裹");
    h.responses.set("pending_info:1", { data: [], total: 0 }); await choose("待補件"); expect(host.textContent).toContain("已選 1 筆包裹");
    h.detail.mockResolvedValue(row(1, { claimReviewStatus: "pending_review" })); await click("打包回台灣 (1)");
    expect(h.error).toHaveBeenCalledWith(expect.stringContaining("1 已不可集運")); expect(host.textContent).toContain("已選 1 筆包裹");
    expect(host.textContent).not.toContain("WIZARD:"); expect(host.textContent).not.toContain("同意並繼續");
  });
  it.each(["pending_info", "pending", "pending_review", "rejected", "unknown"])("raw RECEIVED review=%s has no complete receipt or checkbox in card and detail", async review => {
    h.rows = [row(1, { claimReviewStatus: review })]; await render();
    expect(card().textContent).not.toContain("已入庫"); expect(card().textContent).toContain("資訊尚未完成"); expect(card().textContent).not.toContain("已審核通過");
    expect(host.querySelector('[role="checkbox"]')).toBeNull(); await click("查看包裹詳情");
    expect(host.querySelector('[data-testid="dialog"]')!.textContent).not.toContain("已入庫"); expect(host.textContent).not.toContain("打包回台灣");
  });
  it("raw pending-info/review and unapproved ARRIVED cannot pack; approved legacy and canonical null-review remain eligible", async () => {
    h.rows = [row(1, { status: "PENDING_INFO", claimReviewStatus: "rejected" }), row(2, { status: "PENDING_REVIEW", claimReviewStatus: "pending_review" }), row(3, { status: "ARRIVED" }), row(4, { status: "ARRIVED", claimReviewStatus: "approved" }), row(5)];
    h.total = 5; await render();
    for (const id of [1, 2, 3]) expect(host.querySelector(`[aria-label="勾選包裹 SYNTHETIC-${id}"]`)).toBeNull();
    for (const id of [4, 5]) expect(host.querySelector(`[aria-label="勾選包裹 SYNTHETIC-${id}"]`)).toBeTruthy();
    expect(card(3).textContent).not.toContain("已入庫"); expect(card(4).textContent).toContain("已入庫"); expect(card(5).textContent).toContain("已入庫");
    await click("補充資訊"); expect(host.textContent).toContain("SUPPLEMENT:1");
  });
  it.each([null, undefined, "", "{bad", "{}", "[]", [], [null], ["box"], [{}], [{ boxNumber: 0 }], [{ boxNumber: 1 }, { boxNumber: 1 }], [{ boxNumber: 1, weight: "bad" }]].map(value => ({ value })))("bad/unknown box evidence $value shows pending confirmation, not 1 or 0 boxes; detail never crashes", async ({ value }) => {
    h.rows = [row(1, { arrivedBoxesJson: value })]; await render(); expect(card().textContent).toContain("分箱：待確認");
    expect(card().textContent).not.toMatch(/分箱：[01]箱/); await click("查看包裹詳情");
    expect(host.querySelector('[data-testid="dialog"]')!.textContent).toContain("分箱：待確認"); expect(host.textContent).not.toContain("分箱明細（");
  });
  it("valid legacy string boxes render 20 rows without using string length or multiplying product quantity", async () => {
    h.rows = [row(1, { arrivedBoxesJson: JSON.stringify(boxes()) })]; await render(); expect(card().textContent).toContain("分箱：20箱");
    await click("查看包裹詳情"); expect(host.textContent).toContain("第 20 箱"); expect(host.textContent).not.toContain("80箱");
  });
  it.each(["pending_receipt", "received", "pending_info", "ready_to_ship"])("quickFilter deep link %s stays compatible", async quickFilter => {
    window.history.replaceState(null, "", `/dashboard/packages?quickFilter=${quickFilter}`); await render();
    expect(h.inputs.at(-1)).toMatchObject({ page: 1, quickFilter, status: undefined }); expect(window.location.search).toBe("");
  });
  it("late previous-filter response cannot replace the received rows/total; session switch hides old-account rows", async () => {
    const slow = deferred(); h.responses.set("pending_receipt:1", slow.promise); h.responses.set("received:1", { data: [row(99)], total: 30 });
    await render(); await choose("待入庫"); await choose("已入庫"); expect(host.textContent).toContain("合成商品99");
    slow.resolve({ data: [row(777, { status: "PENDING" })], total: 777 }); await settle();
    expect(host.textContent).not.toContain("合成商品777"); expect(host.textContent).not.toContain("共 777"); expect(host.textContent).toContain("共 30 筆包裹");
    expect(h.options.every(options => options.placeholderData() === undefined && options.trpc.abortOnUnmount)).toBe(true);
    await act(async () => { await resetWebSession(22); h.scope = getWebSession(); h.user = { id: 22 }; }); await render(); expect(host.textContent).not.toContain("合成商品99");
  });
});

describe("1211 local display helper boundaries, not permission rewrites", () => {
  it("PENDING changes only client display, not global status map or raw DTO", () => {
    const before = { ...PACKAGE_STATUS_MAP.PENDING }; const pkg = row(1, { status: "PENDING" });
    expect(CLIENT_PACKAGE_STATUS_MAP.PENDING.label).toBe("待入庫"); expect(clientPackageStatus(pkg).label).toBe("待入庫"); expect(pkg.status).toBe("PENDING"); expect(PACKAGE_STATUS_MAP.PENDING).toEqual(before);
  });
  it("received completeness does not add evidence/category requirements or make RETURNED received; linked packages remain shipped", () => {
    expect(hasCompletePackageReceipt(row(1, { billingCategory: null, productName: null, productImages: [] }))).toBe(true);
    expect(isPackageReadyToShip(row(1, { billingCategory: null, arrivedBoxesJson: null }))).toBe(false);
    expect(hasCompletePackageReceipt(row(1, { status: "RETURNED" }))).toBe(false);
    expect(clientPackageStatus(row(1, { shipmentId: 0 })).label).toBe("已集運"); expect(isPackageReadyToShip(row(1, { shipmentId: 0 }))).toBe(false);
  });
  it("both new enums retain unrelated input and reset page/status; actual boxes count excludes declared qty", () => {
    for (const quickFilter of ["pending_receipt", "received"] as const)
      expect(applyPackageQuickFilter({ page: 4, status: "SHIPPED", search: "desk", limit: 20 }, quickFilter)).toEqual({ page: 1, status: undefined, quickFilter, search: "desk", limit: 20 });
    expect(clientPackageBoxLabel(clientPackageBoxes(boxes()))).toBe("分箱：20箱");
    expect(clientPackageBoxLabel(clientPackageBoxes({ quantity: 4, length: 20 }))).toBe("分箱：待確認");
  });
});
