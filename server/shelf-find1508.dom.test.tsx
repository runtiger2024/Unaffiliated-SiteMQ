import React, { act } from "react";
import { createRequire } from "node:module";
import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it, vi } from "vitest";
const { JSDOM } = createRequire("/home/ubuntu/reports/warehouse-recipient-20261204-1027/tools/warehouse-ui/package.json")("jsdom");
const h = vi.hoisted(() => ({ accountId: 11, epoch: 1, warehouses: {} as any, search: vi.fn(), reset: vi.fn(), utils: null as any, shelfSearch: vi.fn(), shelfUtils: null as any }));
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
vi.mock("../client/src/lib/trpc", () => ({ trpc: { useUtils: () => h.shelfUtils } }));
vi.mock("../client/src/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock("../client/src/components/brand/FeatureArtwork", () => ({ FeatureHero: ({ title, description }: any) => <header>{title}{description}</header>, FeatureEmpty: ({ children }: any) => <aside>{children}</aside> }));
// Independently tested Overview child; retain the actual Find page and its scope logic.
vi.mock("../client/src/components/warehouseOverview/WarehouseOverview", () => ({
  WarehouseOverview: ({ controlledWarehouseId }: { controlledWarehouseId: number | null }) => {
    expect(controlledWarehouseId).not.toBeUndefined();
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
beforeEach(() => { h.search.mockReset(); h.shelfSearch.mockReset(); h.reset.mockReset(); h.accountId = 11; h.epoch = 1; h.warehouses = fresh([A]); h.search.mockResolvedValue(results("A區-03")); h.utils = { warehouseCompletion: { searchPackages: { fetch: h.search, reset: h.reset, cancel: h.reset }, warehouses: { reset: h.reset } } }; h.shelfSearch.mockResolvedValue({...results("A區-03"),shelfSuggestions:["A區-03","A區-99"]}); h.shelfUtils={warehouse:{shelfSearch:{fetch:h.shelfSearch,cancel:h.reset,reset:h.reset}}}; sessionStorage.clear(); host = document.createElement("div"); document.body.append(host); root = createRoot(host); vi.stubGlobal("fetch", vi.fn(() => { throw Error("REAL_NETWORK_FORBIDDEN"); })); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
afterAll(() => { dom.window.close(); for (const [key, descriptor] of Array.from(saved)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key]; } });
async function shelfInput(value: string) { const el=host.querySelector('[aria-label="貨架位置關鍵字"]') as HTMLInputElement;await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value")!.set!.call(el,value);el.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});await drain(); }
async function select(label:string,value:string){const el=host.querySelector(`[aria-label="${label}"]`) as HTMLSelectElement;await act(async()=>{el.value=value;el.dispatchEvent(new dom.window.Event("change",{bubbles:true}));});await drain();}
const pending=<T,>()=>{let resolve!:(v:T)=>void;return {promise:new Promise<T>(r=>resolve=r),resolve:(v:T)=>resolve(v)};};
describe("1508 actual warehouse finder shelf search DOM",()=>{
 it("new Overview uses only the parent's sole or explicitly selected actual warehouse",async()=>{
  await render();expect(host.querySelector('[data-testid="controlled-overview"]')?.getAttribute("data-warehouse-id")).toBe("41");
  h.warehouses=fresh([A,{id:42,name:"合成B倉",code:"B"}]);h.epoch++;await render();
  expect(host.querySelector('[data-testid="controlled-overview"]')?.getAttribute("data-warehouse-id")).toBe("none");
  await select("查件作業倉","42");expect(host.querySelector('[data-testid="controlled-overview"]')?.getAttribute("data-warehouse-id")).toBe("42");expect(h.search).not.toHaveBeenCalled();expect(h.shelfSearch).not.toHaveBeenCalled();
 });
 it("sole warehouse is automatic, independent shelf input queries whole server scope with original keyword AND",async()=>{
  await render();expect(host.querySelector('[aria-label="查件作業倉"]')).toBeNull();await input("RP900012");await shelfInput("　A區　");await click("查詢");expect(h.shelfSearch).toHaveBeenCalledWith({warehouseId:41,keyword:"RP900012",field:"all",page:1,limit:20,shelfKeyword:"A區",shelfFilter:"all"},{staleTime:0});expect(h.search).not.toHaveBeenCalled();expect(host.querySelector('[aria-label="本倉精確貨架位置建議"]')?.textContent).toContain("A區-99");
 });
 it.each(["filled","empty"])("%s alone triggers server filter, not client-page filtering",async filter=>{
  await render();await select("貨架篩選",filter);await click("查詢");expect(h.shelfSearch).toHaveBeenCalledWith(expect.objectContaining({warehouseId:41,keyword:"",shelfFilter:filter}),{staleTime:0});
 });
 it("exact suggestion is explicit and sent as exact position, not mixed into original keyword",async()=>{
  await render();await shelfInput("A區");await click("查詢");await click("A區-99");expect(host.textContent).toContain("精確位置：A區-99");expect(host.querySelector('[aria-label="包裹貨架位置"]')).toBeNull();await click("查詢");expect(h.shelfSearch.mock.calls.at(-1)![0]).toMatchObject({shelfExact:"A區-99",shelfKeyword:"A區",keyword:""});
 });
 it("pagination retains shelf and original criteria on server",async()=>{
  h.shelfSearch.mockResolvedValue({...results("A區-03"),total:23,hasMore:true,shelfSuggestions:["A區-99"]});await render();await input("RP900012");await shelfInput("A區");await select("貨架篩選","filled");await click("查詢");await click("下一頁");expect(h.shelfSearch.mock.calls.at(-1)![0]).toMatchObject({keyword:"RP900012",shelfKeyword:"A區",shelfFilter:"filled",page:2});
 });
 it("same query with warehouse change clears results/suggestions and refuses late warehouse ACK",async()=>{
  const late=pending<any>();h.warehouses=fresh([A,{id:42,name:"合成B倉",code:"B"}]);await render();expect(host.querySelector('[aria-label="查件作業倉"]')).toBeTruthy();await shelfInput("A區");await click("查詢");expect(h.shelfSearch).not.toHaveBeenCalled();await select("查件作業倉","41");await shelfInput("A區");h.shelfSearch.mockReturnValueOnce(late.promise);await click("查詢");await select("查件作業倉","42");await act(async()=>late.resolve({...results("舊倉位置"),shelfSuggestions:["舊倉位置"]}));await drain();expect(host.textContent).not.toContain("舊倉位置");expect((host.querySelector('[aria-label="貨架位置關鍵字"]') as HTMLInputElement).value).toBe("");
 });
 it("same query after account epoch remount cannot carry previous shelf or late suggestions",async()=>{
  const late=pending<any>();await render();await shelfInput("A區");h.shelfSearch.mockReturnValueOnce(late.promise);await click("查詢");h.accountId=22;h.epoch++;await render();await act(async()=>late.resolve({...results("舊帳位置"),shelfSuggestions:["舊帳位置"]}));await drain();expect(host.textContent).not.toContain("舊帳位置");expect((host.querySelector('[aria-label="貨架位置關鍵字"]') as HTMLInputElement).value).toBe("");
 });
 it("XSS-shaped position suggestion and selected shelf are literal DOM text",async()=>{
  const xss='<img src=x onerror=alert(1)>';h.shelfSearch.mockResolvedValue({...results(xss),shelfSuggestions:[xss]});await render();await shelfInput("img");await click("查詢");expect(host.querySelector('[aria-label="本倉精確貨架位置建議"]')?.textContent).toContain(xss);expect(host.querySelector('[aria-label="本倉精確貨架位置建議"] img')).toBeNull();await pick();expect(host.querySelector('[aria-label="包裹貨架位置"]')?.textContent).toBe(xss);expect(host.querySelector('[aria-label="包裹貨架位置"] img')).toBeNull();
 });
 it("cancel/clear invalidates delayed shelf search",async()=>{
  const late=pending<any>();await render();await shelfInput("A區");await input("RP900012");h.shelfSearch.mockReturnValueOnce(late.promise);await click("查詢");const clear=host.querySelector('[aria-label="清除物流單號"]') as HTMLButtonElement;await act(async()=>clear.click());await act(async()=>late.resolve({...results("遲回位置"),shelfSuggestions:["遲回位置"]}));await drain();expect(host.textContent).not.toContain("遲回位置");
 });
});
