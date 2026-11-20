import { createRWFRequire, RWFSourceHooks } from "./RWFH-test-helper";
import React, { act, createElement } from "react";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
const require = createRequire(import.meta.url);
const { createRoot } = require("react-dom/client");
class HostNode {
  nodeType: number; nodeName: string; tagName: string; namespaceURI = "http://www.w3.org/1999/xhtml";
  ownerDocument: any; parentNode: HostNode | null = null; childNodes: HostNode[] = [];
  attributes: Record<string, string> = {}; style: any = { setProperty() {}, removeProperty() {} };
  nodeValue: string | null = null;
  constructor(name: string, type: number, document: any) { this.nodeType = type; this.nodeName = name.toUpperCase(); this.tagName = this.nodeName; this.ownerDocument = document; }
  focus() { this.ownerDocument.activeElement = this; }
  get options() { return this.childNodes.filter(node => node.nodeName === "OPTION"); }
  get value() { return this.getAttribute("value") ?? this.textContent; }
  set value(value: string) { this.setAttribute("value", value); }
  get firstChild(): HostNode | null { return this.childNodes[0] ?? null; }
  get lastChild(): HostNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): HostNode | null { const siblings = this.parentNode?.childNodes ?? []; return siblings[siblings.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue ?? "" : this.childNodes.map(child => child.textContent).join(""); }
  set textContent(value: string) { this.childNodes.forEach(child => { child.parentNode = null; }); this.childNodes = []; if (value) this.appendChild(this.ownerDocument.createTextNode(value)); }
  appendChild(child: HostNode) { child.parentNode?.removeChild(child); child.parentNode = this; this.childNodes.push(child); return child; }
  removeChild(child: HostNode) { this.childNodes.splice(this.childNodes.indexOf(child), 1); child.parentNode = null; return child; }
  insertBefore(child: HostNode, before: HostNode) { child.parentNode?.removeChild(child); child.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(before), 0, child); return child; }
  setAttribute(name: string, value: any) { this.attributes[name] = String(value); }
  removeAttribute(name: string) { delete this.attributes[name]; }
  getAttribute(name: string) { return this.attributes[name] ?? null; }
  addEventListener() {} removeEventListener() {}
  contains(node: HostNode): boolean { return node === this || this.childNodes.some(child => child.contains(node)); }
  getRootNode(): HostNode { return this.parentNode?.getRootNode() ?? this; }
}
const document: any = {
  nodeType: 9, addEventListener() {}, removeEventListener() {}, activeElement: null,
  createElement: (name: string) => new HostNode(name, 1, document),
  createElementNS: (_namespace: string, name: string) => new HostNode(name, 1, document),
  createTextNode: (value: string) => { const node = new HostNode("#text", 3, document); node.nodeValue = value; return node; },
};
document.documentElement = document.createElement("html");
document.body = document.createElement("body");
document.documentElement.appendChild(document.body);
const window: any = { document, HTMLIFrameElement: class {}, HTMLElement: HostNode, Node: HostNode, addEventListener() {}, removeEventListener() {} };
document.defaultView = window;
vi.stubGlobal("window", window); vi.stubGlobal("document", document); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);


function load(path: string, imports: Record<string, unknown>) {
  const sourceRequire = createRWFRequire(imports, { window, document });
  const module = { exports: {} as any };
  const output = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
  runInNewContext(output, { module, exports: module.exports, React, Date, URL, console, window, document, Set, Map, process: { env: {} }, fetch: () => { throw new Error("V401_PACKAGE_NETWORK_FORBIDDEN"); }, require: (id: string) => { if (Object.hasOwn(imports, id)) return imports[id]; return sourceRequire(id); } });
  return module.exports;
}
const mounted: any[] = [];
afterEach(async () => { for (const root of mounted.splice(0)) await act(async () => root.unmount()); vi.useRealTimers(); });
async function mount(Component: any, initialProps = {}) {
  const container = document.createElement("div"); document.body.appendChild(container);
  const root = createRoot(container); mounted.push(root);
  const drain = async () => { for (let index = 0; index < 30; index++) await Promise.resolve(); };
  const render = async (props = initialProps) => act(async () => { root.render(createElement(Component, props)); await drain(); });
  await render();
  const nodes = (node: HostNode = container): HostNode[] => [node, ...node.childNodes.flatMap(child => nodes(child))];
  const props = (node: HostNode) => (node as any)[Object.keys(node).find(key => key.startsWith("__reactProps$"))!];
  const button = (label: string) => { const node = nodes().find(node => node.nodeName === "BUTTON" && (node.textContent === label || node.getAttribute("aria-label") === label)); if (!node) throw new Error(`V401_PACKAGE_BUTTON_MISSING:${label}`); return props(node); };
  const press = async (label: string) => act(async () => { await button(label).onClick(); await drain(); });
  const flush = async (fn?: () => void) => act(async () => { fn?.(); await drain(); });
  return { nodes, props, button, press, flush, render, text: () => container.textContent };
}
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import * as filter from "../client/src/lib/packageQuickFilter";
import { PACKAGE_STATUS_MAP } from "../client/src/lib/statusMaps";
const path = "/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Packages.tsx";
const makeRow = (id: number, status = "RECEIVED", shipmentId: number | null = null) => ({ id, userId: 11, status, shipmentId, trackingNumber: `PKG-${id}`, productName: `PACKAGE-${id}`, sourceOrderId: null, sourceOrderItemId: null, createdAt: new Date(), quantity: 1 });
function deferred<T>() { let resolve!: (value: T) => void, reject!: (error: Error) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }
const clients: QueryClient[] = [];
afterEach(() => { clients.splice(0).forEach(client => client.clear()); });
function fixture() {
  window.location = { href: "https://example.invalid/dashboard/packages" };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } }); clients.push(client);
  const requests: any[] = [], options: any[] = [];
  const results = new Map<string, any>();
  const details = new Map<number, any>();
  const errors = vi.fn();
  const key = (input: any) => `${input.quickFilter ?? input.status ?? "all"}:${input.page}`;
  const get = vi.fn(async ({ id }: any, opts: any) => { expect(opts).toEqual({ staleTime: 0 }); const value = details.get(id); if (value instanceof Error) throw value; return await value; });
  const noMutation = () => ({ mutate: () => { throw new Error("V401_MUTATION_FORBIDDEN"); }, isPending: false });
  const trpc = {
    // Exact offline read boundary; the real billing helper validates these legacy general rows.
    useUtils: () => ({ packages: { getById: { fetch: get }, list: { invalidate: vi.fn() } }, calculator: { config: { fetch: vi.fn(async (input: unknown, opts: unknown) => {
      expect(input).toBeUndefined(); expect(opts).toEqual({ staleTime: 0 });
      return { rates: { categories: { general: { pricingMode: "sea_furniture" } } } };
    }) } } }),
    packages: { list: { useQuery: (input: any, opts: any) => { options.push(opts); return useQuery({ ...opts, queryKey: ["packages", input], retry: false, queryFn: async () => { requests.push({ ...input }); const result = results.get(key(input)); if (result instanceof Error) throw result; return await (result ?? { data: [], total: 0 }); } }); } }, create: { useMutation: noMutation }, update: { useMutation: noMutation }, submitClaimInfo: { useMutation: noMutation }, delete: { useMutation: noMutation } },
    public: { getDisclaimer: { useQuery: () => ({ data: { clauses: [] } }) } },
    warehouses: { list: { useQuery: () => ({ data: [] }) } }, auth: { me: { useQuery: () => ({ data: { id: 11 } }) } },
  };
  Object.assign(trpc.packages, { searchUnclaimed: { useQuery: () => ({ data: [], refetch: () => { throw new Error("V401_CLAIM_SEARCH_FORBIDDEN"); } }) }, claim: { useMutation: noMutation } });
  const box = ({ children, ...props }: any) => createElement("div", props, children);
  const Button = ({ children, variant, size, asChild, ...props }: any) => createElement("button", props, children);
  const Checkbox = ({ checked, onCheckedChange, ...props }: any) => createElement("input", { ...props, type: "checkbox", "data-checked": checked, onCheckedChange });
  const Dialog = ({ open, children }: any) => open ? createElement("section", {}, children) : null;
  const Wizard = ({ initialPackageIds, onClose }: any) => createElement("section", { "data-wizard": true }, `WIZARD:${initialPackageIds.join(",")}`, createElement("button", { onClick: onClose }, "取消集運精靈"));
  const icon = () => null;
  const imports: Record<string, any> = {
    react: React, "@/contexts/LanguageContext": { useLanguage: () => ({ t: (s: string) => s }) }, "@/hooks/useBillingCategoryLabel": { useBillingCategoryLabel: () => (s: string) => s },
    "@/lib/packagePhotoDisplay": { packagePhotoCandidates: () => [], httpProductUrl: () => null }, "@/lib/packageQuickFilter": filter,
    "@/components/PackagePhoto": { PackagePhoto: () => createElement("figure", {}, "PHOTO"), PackagePhotoGroups: () => null },
    wouter: { useSearch: () => "" }, "@/components/UserDashboardLayout": { default: box }, "@/lib/trpc": { trpc },
    "@/components/WarehousePicker": { WarehousePicker: icon }, "@/components/ui/card": { Card: box, CardContent: box },
    "@/components/ui/button": { Button }, "@/components/ui/input": { Input: box }, "@/components/ui/label": { Label: box },
    "@/components/ui/dialog": { Dialog, DialogContent: box, DialogHeader: box, DialogTitle: box, DialogTrigger: box, DialogFooter: box, DialogClose: box, DialogDescription: box },
    "./Shipments": { CreateShipmentWizard: Wizard }, "lucide-react": new Proxy({}, { get: () => icon }),
    "@/components/ui/textarea": { Textarea: box }, "@/components/ui/checkbox": { Checkbox }, sonner: { toast: { error: errors, success: vi.fn() } },
    "@/components/PrealertSteps": { PrealertSteps: icon }, "@/components/MeasurementGuide": { MeasurementGuide: icon }, "@/components/ImageUpload": { ImageUpload: icon },
    "@/components/StatusBadge": { StatusBadge: icon, PaginationBar: ({ page, total, limit, onPageChange }: any) => createElement("nav", {}, `PAGE:${page}/${total}`, createElement("button", { onClick: () => onPageChange(page + 1), disabled: page * limit >= total }, "下一頁")) },
    "@/lib/statusMaps": { PACKAGE_STATUS_MAP }, "@/lib/format": { formatDate: () => "", formatDateShort: () => "", formatCurrency: () => "" },
    "@/components/ui/select": { Select: box, SelectContent: box, SelectItem: box, SelectTrigger: box, SelectValue: box },
  };
  const rwfRequire = createRWFRequire(imports, { window, document });
  const session = rwfRequire("@/lib/v402W0/session"); session.observeWebSessionAccount(11);
  imports["@/lib/v402W0/session"] = session;
  imports["@/_core/hooks/useAuth"] = { useAuth: () => ({ user: { id: 11 }, sessionScope: session.getWebSession() }) };
  (trpc.packages as any).getById = { useQuery: () => ({ data: undefined, isLoading: false }) };
  (trpc as any).operationResults = { get: { useQuery: () => ({ data: undefined, isLoading: false }) } };
  const Component = load(path, imports).default;
  const Wrapper = () => createElement(QueryClientProvider, { client }, createElement(Component));
  const settle = async (h: any) => { await h.flush(); await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); }); await h.flush(); };
  return { client, results, details, requests, options, get, errors, Wrapper, settle };
}
async function tickCheckbox(h: any, label: string, value = true) { const node = h.nodes().find((node: HostNode) => node.getAttribute("aria-label") === label || node.getAttribute("id") === label); expect(node).toBeDefined(); await h.flush(() => h.props(node).onCheckedChange(value)); }

describe("V401 web quick filters actual React/query-key isolation, offline", () => {
  it("three prominent keyboard buttons query server enum and true total, not loaded length", async () => {
    const f = fixture(); f.results.set("all:1", { data: [makeRow(1)], total: 51 }); f.results.set("pending_info:1", { data: [makeRow(2, "PENDING_INFO")], total: 42 });
    const h = await mount(f.Wrapper); await f.settle(h); expect(h.text()).toContain("共 51 個包裹");
    expect(h.button("全部包裹")["aria-pressed"]).toBe(true); expect(h.button("待補件").className).toContain("min-h-12");
    await h.press("待補件"); await f.settle(h); expect(f.requests.at(-1)).toMatchObject({ quickFilter: "pending_info", page: 1, limit: 20 });
    expect(h.text()).toContain("共 42 個包裹"); expect(h.text()).not.toContain("PACKAGE-1"); expect(h.button("待補件")["aria-pressed"]).toBe(true);
  });
  it("switch from page 2/status atomically resets to 1 and clears only mutually exclusive status", async () => {
    const f = fixture(); f.results.set("all:1", { data: [makeRow(1)], total: 50 }); f.results.set("all:2", { data: [makeRow(2)], total: 50 });
    const h = await mount(f.Wrapper); await f.settle(h); await h.press("下一頁"); await f.settle(h); expect(f.requests.at(-1).page).toBe(2);
    await h.press(PACKAGE_STATUS_MAP.SHIPPED.label); await f.settle(h); expect(f.requests.at(-1)).toMatchObject({ status: "SHIPPED", page: 1 });
    await h.press("可集運"); await f.settle(h); expect(f.requests.at(-1)).toMatchObject({ quickFilter: "ready_to_ship", status: undefined, page: 1 });
    expect(f.requests.some(input => input.quickFilter && input.page === 2)).toBe(false);
  });
  it("slow previous-filter response cannot overwrite newer filter rows or total", async () => {
    const f = fixture(); const slow = deferred<any>(); f.results.set("pending_info:1", slow.promise); f.results.set("ready_to_ship:1", { data: [makeRow(99)], total: 30 });
    const h = await mount(f.Wrapper); await f.settle(h); await h.press("待補件"); await h.press("可集運"); await f.settle(h);
    expect(h.text()).toContain("PACKAGE-99"); slow.resolve({ data: [makeRow(777, "PENDING_INFO")], total: 777 }); await f.settle(h);
    expect(h.text()).not.toContain("PACKAGE-777"); expect(h.text()).not.toContain("共 777"); expect(h.text()).toContain("共 30 個包裹");
    expect(f.options.every(opts => opts.placeholderData() === undefined && opts.trpc.abortOnUnmount === true)).toBe(true);
  });
  it("errors keep filter controls, retry and empty-state all button remains reachable", async () => {
    const f = fixture(); f.results.set("pending_info:1", new Error("offline")); const h = await mount(f.Wrapper); await f.settle(h);
    await h.press("待補件"); await f.settle(h); expect(h.text()).toContain("暫時無法取得包裹資料"); expect(h.button("可集運")).toBeDefined();
    f.results.set("pending_info:1", { data: [], total: 0 }); await h.press("重新整理"); await f.settle(h); expect(h.text()).toContain("目前篩選沒有符合的包裹");
    await h.press("顯示全部包裹"); await f.settle(h); expect(h.button("全部包裹")["aria-pressed"]).toBe(true);
  });
  it("current page all-select toggles preserve off-page selection and indeterminate is page-local", async () => {
    const f = fixture(); f.results.set("all:1", { data: [makeRow(1), makeRow(2)], total: 22 }); f.results.set("all:2", { data: [makeRow(3), makeRow(4)], total: 22 });
    const h = await mount(f.Wrapper); await f.settle(h); await tickCheckbox(h, "勾選包裹 PKG-1");
    await h.press("下一頁"); await f.settle(h); await tickCheckbox(h, "勾選或取消本頁可集運包裹"); expect(h.text()).toContain("已選 3 個包裹");
    await tickCheckbox(h, "勾選或取消本頁可集運包裹", false); expect(h.text()).toContain("已選 1 個包裹");
    await tickCheckbox(h, "勾選包裹 PKG-3"); const all = h.nodes().find((n: HostNode) => n.getAttribute("aria-label") === "勾選或取消本頁可集運包裹"); expect(h.props(all!)["data-checked"]).toBe("indeterminate");
  });
  it("hidden selection survives empty pending filter and every ID is freshly checked twice before wizard; cancel retains it", async () => {
    const f = fixture(); f.results.set("all:1", { data: [makeRow(1), makeRow(2, "RETURNED")], total: 2 }); f.details.set(1, makeRow(1)); f.details.set(2, makeRow(2, "RETURNED"));
    const h = await mount(f.Wrapper); await f.settle(h); await tickCheckbox(h, "勾選或取消本頁可集運包裹"); await h.press("待補件"); await f.settle(h); expect(h.text()).toContain("已選 2 個包裹");
    await h.press("打包回台灣 (2)"); expect(f.get.mock.calls.map(call => call[0].id)).toEqual([1, 2]);
    await tickCheckbox(h, "pkg-disclaimer-agree"); await h.press("同意並繼續"); expect(f.get.mock.calls.map(call => call[0].id)).toEqual([1, 2, 1, 2]);
    expect(h.text()).toContain("WIZARD:1,2"); await h.press("取消集運精靈"); expect(h.text()).toContain("已選 2 個包裹");
  });
  it("hidden now-ineligible ID prevents progression, leaves every selection intact; detail error also fails closed", async () => {
    const f = fixture(); f.results.set("all:1", { data: [makeRow(1), makeRow(2)], total: 2 }); f.details.set(1, makeRow(1)); f.details.set(2, makeRow(2, "RECEIVED", 88));
    const h = await mount(f.Wrapper); await f.settle(h); await tickCheckbox(h, "勾選或取消本頁可集運包裹"); await h.press("待補件"); await f.settle(h); await h.press("打包回台灣 (2)");
    expect(h.text()).not.toContain("WIZARD"); expect(f.errors).toHaveBeenCalledWith(expect.stringContaining("2 已不可集運")); expect(h.text()).toContain("已選 2 個包裹");
    f.details.set(2, new Error("not found")); await h.press("打包回台灣 (2)"); expect(f.errors).toHaveBeenCalledWith(expect.stringContaining("尚未提交")); expect(h.text()).toContain("已選 2 個包裹");
  });
  it("state can change during disclaimer; second check blocks stale selected ID", async () => {
    const f = fixture(); f.results.set("all:1", { data: [makeRow(1)], total: 1 }); f.details.set(1, makeRow(1));
    const h = await mount(f.Wrapper); await f.settle(h); await tickCheckbox(h, "勾選包裹 PKG-1"); await h.press("打包回台灣 (1)"); f.details.set(1, makeRow(1, "SHIPPED", 88));
    await tickCheckbox(h, "pkg-disclaimer-agree"); await h.press("同意並繼續"); expect(h.text()).not.toContain("WIZARD"); expect(h.text()).toContain("同意並繼續"); expect(h.text()).toContain("已選 1 個包裹");
  });
  it("invalid hidden package can be individually unchecked without clearing remaining valid selection", async () => {
    const f = fixture(); f.results.set("all:1", { data: [makeRow(1), makeRow(2)], total: 2 }); f.details.set(1, makeRow(1)); f.details.set(2, makeRow(2, "SHIPPED", 8));
    const h = await mount(f.Wrapper); await f.settle(h); await tickCheckbox(h, "勾選或取消本頁可集運包裹"); await h.press("待補件"); await f.settle(h);
    await h.press("打包回台灣 (2)"); await h.press("取消勾選包裹 2"); expect(h.text()).toContain("已選 1 個包裹"); expect(h.button("取消勾選包裹 1")).toBeDefined();
    await h.press("打包回台灣 (1)"); expect(h.text()).toContain("免責聲明"); expect(f.get.mock.calls.at(-1)?.[0].id).toBe(1);
  });
  it("cancel during second detail recheck never resurrects wizard when the old response resolves", async () => {
    const f = fixture(); f.results.set("all:1", { data: [makeRow(1)], total: 1 }); f.details.set(1, makeRow(1));
    const h = await mount(f.Wrapper); await f.settle(h); await tickCheckbox(h, "勾選包裹 PKG-1"); await h.press("打包回台灣 (1)"); await tickCheckbox(h, "pkg-disclaimer-agree");
    const slow = deferred<any>(); f.details.set(1, slow.promise); let pending!: Promise<void>;
    await h.flush(() => { pending = h.button("同意並繼續").onClick(); });
    expect(h.text()).toContain("正在確認包裹"); await h.press("取消"); slow.resolve(makeRow(1)); await act(async () => { await pending; });
    expect(h.text()).not.toContain("WIZARD"); expect(h.text()).not.toContain("免責聲明"); expect(h.text()).toContain("已選 1 個包裹");
  });
});

describe("V401 display-only helpers", () => {
  it("quick change keeps unrelated search/warehouse/noShipment preferences", () => { expect(filter.applyPackageQuickFilter({ page: 3, status: "SHIPPED", search: "desk", warehouseId: 7, noShipment: true, limit: 20 }, "pending_info")).toEqual({ page: 1, status: undefined, quickFilter: "pending_info", search: "desk", warehouseId: 7, noShipment: true, limit: 20 }); });
  it("all filter also resets status without replacing remaining settings", () => { expect(filter.applyPackageQuickFilter({ page: 4, status: "RETURNED", quickFilter: "ready_to_ship" as const, warehouseId: 7 }, undefined)).toEqual({ page: 1, status: undefined, quickFilter: undefined, warehouseId: 7 }); });
  it("selection eligibility strictly requires null shipment, not falsy shipment 0", () => { expect(filter.isPackageReadyToShip(makeRow(1))).toBe(true); expect(filter.isPackageReadyToShip(makeRow(2, "RETURNED"))).toBe(true); expect(filter.isPackageReadyToShip(makeRow(3, "RECEIVED", 0))).toBe(false); expect(filter.isPackageReadyToShip(null)).toBe(false); });
  it("missing/wrong detail never validates an ID merely absent from visible list", () => { expect(filter.invalidShipmentSelection([1, 2], [makeRow(1), makeRow(3)])).toEqual([2]); expect(filter.invalidShipmentSelection([1, 2], [makeRow(1), null])).toEqual([2]); });
  it("none visible is not a select-all match; offscreen IDs not cleared", () => { const selected = new Set([7]); expect(filter.visiblePackageSelection(selected, [])).toEqual({ count: 0, checked: false }); expect(Array.from(filter.toggleVisiblePackageSelection(selected, []))).toEqual([7]); });
});
