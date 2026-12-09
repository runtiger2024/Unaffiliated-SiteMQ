import React, { act } from "react";
import { createRequire } from "node:module";
import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it, vi } from "vitest";
const { JSDOM } = createRequire(import.meta.url)("../../tools/warehouse-ui/node_modules/jsdom");
const h = vi.hoisted(() => ({ accountId: 11, epoch: 1, warehouses: {} as any, search: vi.fn(), reset: vi.fn(), utils: null as any }));
vi.mock("../client/src/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: h.accountId ? { id: h.accountId } : null, sessionScope: { epoch: h.epoch } }) }));
vi.mock("../client/src/components/warehouseOperations/completionTrpc", () => ({
  warehouseCompletionTrpc: {
    useUtils: () => h.utils,
    warehouseCompletion: {
      warehouses: { useQuery: () => h.warehouses },
      searchPackages: {
        useQuery: (input: any) => ({ refetch: async () => ({ data: await h.search(input, { staleTime: 0 }) }) }),
      },
    },
  },
}));
vi.mock("../client/src/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock("../client/src/components/brand/FeatureArtwork", () => ({ FeatureHero: ({ title, description }: any) => <header>{title}{description}</header>, FeatureEmpty: ({ children }: any) => <aside>{children}</aside> }));
vi.mock("../client/src/lib/trpc", () => {
  const utils = { warehouse: { shelfSearch: { cancel: async () => h.reset(), reset: async () => h.reset(), fetch: () => { throw Error("UNSCRIPTED_SHELF_SEARCH"); } } } };
  return { trpc: { useUtils: () => utils } };
});
vi.mock("../client/src/components/warehouseOverview/WarehouseOverview", () => ({
  WarehouseOverview: ({ controlledWarehouseId }: { controlledWarehouseId: number | null }) => {
    expect([null, ...(h.warehouses.data ?? []).map((row: any) => row.id)]).toContain(controlledWarehouseId);
    return <aside data-testid="controlled-overview" data-warehouse-id={controlledWarehouseId ?? "none"} />;
  },
}));
const A = { id: 41, name: "合成A倉", code: "A", isDefault: false };
const fresh = (data: any) => ({ data, error: null, isError: false, isLoading: false, isPending: false, isFetching: false, isPlaceholderData: false, isFetchedAfterMount: true });
const results = (shelfLocation: string | null) => ({ warehouse: { id: 41 }, total: 1, page: 1, hasMore: false, data: [{ id: 1, trackingNumber: "SYN-SHELF-1209", userId: 12, userMemberNo: "RP900012", userName: "合成會員", userEmail: null, userPhone: null, productName: "合成貨架包裹", quantity: 1, status: "RECEIVED", shelfLocation, billingCategory: null, modelNumber: null, spec: null, warehouseRemark: "原備註保留", note: null, productUrl: null, shipmentId: null, boxes: [], warehouseImages: [], productImages: [], createdAt: new Date("2026-12-09T00:00:00Z"), updatedAt: new Date("2026-12-09T00:00:00Z") }] });
let dom: any, root: any, host: HTMLDivElement, createRoot: any, Find: any;
const saved = new Map<string, PropertyDescriptor | undefined>();
async function drain() { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); }
async function render() { await act(async () => root.render(<Find />)); await drain(); }
async function input(value: string) { const el = host.querySelector('[aria-label="會員編號、姓名或物流單號"]') as HTMLInputElement; await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(el, value); el.dispatchEvent(new dom.window.Event("input", { bubbles: true })); }); await drain(); }
async function click(text: string) { const b = Array.from(host.querySelectorAll("button")).find(b => b.textContent?.trim() === text); expect(b).toBeDefined(); await act(async () => b!.click()); await drain(); }
async function pick() { const b = Array.from(host.querySelectorAll("button")).find(b => b.textContent?.includes("SYN-SHELF-1209")); expect(b).toBeDefined(); await act(async () => b!.click()); await drain(); }
beforeAll(async () => {
 dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:4312/", pretendToBeVisual: true });
 for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "DocumentFragment", "Event", "MouseEvent", "MutationObserver", "getComputedStyle", "sessionStorage", "IS_REACT_ACT_ENVIRONMENT"]) { saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : dom.window[key] }); }
 ({ createRoot } = await import("react-dom/client")); ({ default: Find } = await import("../client/src/pages/admin/WarehouseFind"));
});
beforeEach(() => { h.search.mockReset(); h.reset.mockReset(); h.accountId = 11; h.epoch = 1; h.warehouses = fresh([A]); h.search.mockResolvedValue(results("A區-03")); h.utils = { warehouseCompletion: { searchPackages: { fetch: h.search, reset: h.reset, cancel: h.reset }, warehouses: { reset: h.reset } } }; sessionStorage.clear(); host = document.createElement("div"); document.body.append(host); root = createRoot(host); vi.stubGlobal("fetch", vi.fn(() => { throw Error("REAL_NETWORK_FORBIDDEN"); })); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
afterAll(() => { dom.window.close(); for (const [key, descriptor] of Array.from(saved)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key]; } });
describe("1209 shelf location real warehouse lookup view", () => {
 it("only selected original package displays independent shelf and preserves remark", async () => { await render(); await input("RP900012"); await click("查詢"); expect(host.querySelector('[aria-label="包裹貨架位置"]')).toBeNull(); await pick(); expect(host.querySelector('[aria-label="包裹貨架位置"]')?.textContent).toBe("A區-03"); expect(host.textContent).toContain("原備註保留"); expect(h.search).toHaveBeenCalledWith({ warehouseId: 41, keyword: "RP900012", field: "all", page: 1, limit: 20 }, { staleTime: 0 }); });
 it("legacy null shelf shows not filled without inventing a location", async () => { h.search.mockResolvedValue(results(null)); await render(); await input("SYN-SHELF-1209"); await click("查詢"); await pick(); expect(host.querySelector('[aria-label="包裹貨架位置"]')?.textContent).toBe("尚未填寫"); });
 it("account remount clears selected shelf instead of showing previous member data", async () => { await render(); await input("RP900012"); await click("查詢"); await pick(); expect(host.textContent).toContain("A區-03"); h.accountId = 22; h.epoch++; await render(); expect(host.querySelector('[aria-label="包裹貨架位置"]')).toBeNull(); expect(host.textContent).not.toContain("A區-03"); });
});
