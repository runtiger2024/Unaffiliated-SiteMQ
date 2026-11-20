import { webcrypto } from "node:crypto";
import { createRWFRequire, RWFSourceHooks } from "./RWF-test-helper";
import React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { z } from "zod";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as brand from "../shared/brandVisuals";
import type { PublicWarehouse } from "../shared/warehouse";

const root = "/home/ubuntu/piggy-code-review";
const warehouseA: PublicWarehouse = { id: 31, code: "QA_A", name: "測試收貨倉 A", recipient: "真收件人 A", phone: "QA電話 A", postalCode: "QA31", address: "真地址 A", isDefault: false };
const warehouseB: PublicWarehouse = { id: 62, code: "QA_B", name: "測試收貨倉 B", recipient: "真收件人 B", phone: "QA電話 B", postalCode: "QA62", address: "真地址 B", isDefault: true };
const photo = (row: number) => `https://offline.example.invalid/product-${row}.jpg`;
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; };

// Real React elements + actual component functions, with a deterministic hook driver.
// Every API, upload, clipboard and navigation boundary is mocked; no DOM/browser or DB.
function fixture(options: { warehouses?: PublicWarehouse[]; loading?: boolean; error?: boolean; corruptRows?: number } = {}) {
  const user = { id: 7, name: "離線會員", memberNo: "RP399QA", email: "qa@example.invalid" };
  const state = { data: options.warehouses ?? [warehouseA], isLoading: options.loading ?? false, isFetching: false, isError: options.error ?? false };
  const mutateAsync = vi.fn(async (_payload: any): Promise<{ id: number }> => await caller.create(_payload));
  const invalidate = vi.fn(async () => undefined);
  const resultQuery = vi.fn(async (lookup: any, opts: any) => { if (opts?.staleTime !== 0) throw new Error("RESULT_CACHE_NOT_FRESH"); const call = mutateAsync.mock.calls.find(([payload]: any) => payload.operationKey === lookup.key); if (!call || lookup.kind !== "package_create") throw new Error("RESULT_WRONG_KEY"); return {state:"confirmed", resourceType:"package", resourceIds:[902]}; });
  const refetch = vi.fn(async () => ({ data: state.data }));
  const warehousesQuery = vi.fn((_input: any, _opts: any) => ({ ...state, refetch }));
  const toast = { success: vi.fn(), error: vi.fn() };
  const navigate = vi.fn();
  const frames = new Map<string, { slots: any[]; cursor: number }>();
  let record: { slots: any[]; cursor: number };
  let tree: any;
  let changed = false;
  const same = (a: any[], b: any[]) => !!a && !!b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const effects: (() => void)[] = [];
  const hooks = {
    ...React,
    useState(initial: any) {
      const own = record; const index = own.cursor++;
      if (!(index in own.slots)) {
        let value = typeof initial === "function" ? initial() : initial;
        // Fault injection tests submit-time 21-row defensive guard, not normal UI creation.
        if (options.corruptRows && Array.isArray(value) && value[0]?.status === "draft" && "productImages" in value[0]) value = Array.from({ length: options.corruptRows }, (_, i) => ({ ...value[0], id: String(i + 1), productName: `QA${i + 1}`, productImages: [photo(i + 1)] }));
        own.slots[index] = { value };
      }
      return [own.slots[index].value, (next: any) => { const value = typeof next === "function" ? next(own.slots[index].value) : next; if (!Object.is(value, own.slots[index].value)) { own.slots[index].value = value; changed = true; } }];
    },
    useRef(initial: any) { const index = record.cursor++; record.slots[index] ??= { current: initial }; return record.slots[index]; },
    useEffect(fn: any, deps: any[]) { const own = record; const index = own.cursor++; const prior = own.slots[index]; if (!prior || !same(prior.deps, deps)) { own.slots[index] = { deps }; effects.push(() => { prior?.cleanup?.(); own.slots[index].cleanup = fn(); }); } },
  };
  const trpc = {
    warehouses: { list: { useQuery: warehousesQuery } },
    public: { setting: { useQuery: () => ({ data: { value: { walletEnabled: false, furnitureEnabled: false } } }) } },
    wallet: { my: { useQuery: () => ({ data: null }) } },
    packages: { list: { useQuery: () => ({ data: { total: 0, data: [] } }) }, create: { useMutation: () => ({ mutateAsync, isPending: false }) }, searchUnclaimed: { useQuery: () => ({ data: [], refetch: vi.fn() }) }, claim: { useMutation: () => ({}) } },
    shipments: { list: { useQuery: () => ({ data: { total: 0, data: [] } }) } },
    notifications: { list: { useQuery: () => ({ data: { unread: 0 } }) } },
    memberSummary: { current: { useQuery: () => ({ data: { levelState: "assigned", levelName: "真會員等級" } }) } },
    useUtils: () => ({ packages: { list: { invalidate } }, operationResults: {get:{fetch:resultQuery}} }),
  };
  const ui = { Button: "button", Input: "input", Label: "label", Card: "article", CardHeader: "header", CardContent: "div", CardTitle: "h2", Dialog: ({ open, children, ...props }: any) => open ? React.createElement("dialog", props, children) : null, DialogContent: "div", DialogHeader: "header", DialogTitle: "h2", DialogFooter: "footer", DialogClose: "div", Select: "Select", SelectContent: "div", SelectTrigger: "SelectTrigger", SelectValue: "SelectValue", SelectItem: "option" };
  const common: Record<string, any> = {
    react: hooks, "react/jsx-runtime": jsxRuntime, zod: { z }, "lucide-react": new Proxy({}, { get: () => "i" }), "@shared/brandVisuals": brand,
    "@/lib/trpc": { trpc }, "@/_core/hooks/useAuth": { useAuth: () => ({ user }) }, sonner: { toast },
    "@/components/ImageUpload": { ImageUpload: (props: any) => React.createElement("ImageUpload", props) },
    "@/contexts/LanguageContext": { useLanguage: () => ({ t: (text: string) => text }) },
    "@/components/UserDashboardLayout": { default: ({ children }: any) => React.createElement("main", null, children) },
    wouter: { useLocation: () => ["/dashboard", navigate] },
    "@/lib/format": { formatDate: () => "QA", formatDateShort: () => "QA", formatCurrency: () => "QA" },
  };
  for (const name of ["button", "input", "label", "card", "dialog", "select"]) common[`@/components/ui/${name}`] = ui;
  const rwfRequire = createRWFRequire(common, { crypto: webcrypto, navigator: { clipboard: { writeText: vi.fn() } } });
  const session = rwfRequire("@/lib/v402W0/session"); session.observeWebSessionAccount(user.id);
  common["@/_core/hooks/useAuth"] = { useAuth: () => ({ user, sessionScope: session.getWebSession() }) };
  Object.assign(hooks, RWFSourceHooks(hooks));
  function load(file: string) {
    const module = { exports: {} as any };
    const code = ts.transpileModule(readFileSync(`${root}/${file}`, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    runInNewContext(code, { module, exports: module.exports, require: (id: string) => { if (Object.hasOwn(common, id)) return common[id]; return rwfRequire(id); }, console, URL, URLSearchParams, navigator: { clipboard: { writeText: vi.fn() } }, fetch: () => { throw new Error("V399_DASHBOARD_NETWORK_FORBIDDEN"); } });
    return module.exports;
  }
  common["@/components/WarehousePicker"] = load("client/src/components/WarehousePicker.tsx");
  common["@/components/PrealertSteps"] = load("client/src/components/PrealertSteps.tsx");
  common["@/components/MeasurementGuide"] = load("client/src/components/MeasurementGuide.tsx");
  const batch = load("client/src/components/BatchPrealertForm.tsx");
  common["@/components/BatchPrealertForm"] = batch;
  const dashboard = load("client/src/pages/dashboard/Dashboard.tsx");
  const element = React.createElement(dashboard.default);
  function visit(node: any, path: string): any {
    if (node == null || typeof node === "boolean") return null;
    if (Array.isArray(node)) return node.map((child, i) => visit(child, `${path}.${child?.key ?? i}`));
    if (!React.isValidElement(node)) return node;
    const current = node as any;
    if (typeof current.type === "function") {
      const own = frames.get(path) ?? { slots: [], cursor: 0 }; frames.set(path, own); own.cursor = 0;
      const previous = record; record = own; const result = current.type(current.props); record = previous;
      return visit(result, `${path}.render`);
    }
    return React.cloneElement(current, {}, visit(current.props.children, `${path}.children`));
  }
  const render = () => { changed = false; tree = visit(element, "dashboard"); };
  const flush = async () => { for (let i = 0; i < 50; i++) { if (changed) render(); effects.splice(0).forEach(fn => fn()); await Promise.resolve(); } };
  const nodes = (node: any = tree): any[] => node == null ? [] : Array.isArray(node) ? node.flatMap(child => nodes(child)) : React.isValidElement(node) ? [node, ...nodes((node as any).props.children)] : [node];
  const textOf = (node: any) => nodes(node).filter(value => typeof value === "string" || typeof value === "number").join("");
  const text = () => textOf(tree);
  const find = (label: string) => { const value = nodes().find(node => node?.type === "button" && (node.props["aria-label"] === label || textOf(node).trim() === label)); if (!value) throw new Error(`V399_DASHBOARD_BUTTON:${label}`); return value; };
  const press = async (label: string) => { const button = find(label); if (button.props.disabled) throw new Error(`V399_DASHBOARD_DISABLED:${label}`); button.props.onClick?.(); await flush(); };
  const change = async (label: string, value: any) => { const input = nodes().find(node => node?.type === "input" && (node.props["aria-label"] === label || node.props.placeholder === label)); if (!input) throw new Error(`V399_DASHBOARD_INPUT:${label}`); input.props.onChange({ target: { value } }); await flush(); };
  const images = async (label: string, urls: string[]) => { const upload = nodes().find(node => node?.type === "ImageUpload" && node.props.label === label); if (!upload) throw new Error(`V399_DASHBOARD_UPLOAD:${label}`); upload.props.onChange(urls); await flush(); };
  const form = (batchForm = true) => nodes().find(node => node?.type === "form" && node.props["aria-label"] === (batchForm ? "批量預報表單" : "單筆預報表單"));
  const submit = async (batchForm = true) => { const promise = form(batchForm).props.onSubmit({ preventDefault: vi.fn() }); await flush(); if (promise) await promise; await flush(); };
  const select = async (id: number) => { nodes().find(node => node?.type === "Select").props.onValueChange(String(id)); await flush(); };
  const openSingle = async () => { await press("預報包裹"); };
  const openBatch = async () => { await openSingle(); await press("批量預報"); };
  const fillBatch = async (count = 3) => { for (let i = 1; i <= count; i++) { await change(`第 ${i} 筆商品名稱`, `商品${i}`); await press(`第 ${i} 筆展開`); await images(`第 ${i} 筆商品照片（必填）`, [photo(i)]); } };
  const fillSingle = async () => { await change("例：佛山傢俱", "真商品名稱"); await images("商品照片（必填，供報關與計價確認）", [photo(1), photo(2)]); };
  render();
  return { state, user, batch, mutateAsync, resultQuery, invalidate, refetch, warehousesQuery, toast, navigate, nodes, text, find, press, change, images, form, submit, select, openSingle, openBatch, fillBatch, fillSingle, flush, rerender: render };
}


vi.mock("./db", () => ({ getPackageById: vi.fn(), listPackagesByUser: vi.fn(), searchUnclaimedPackages: vi.fn(), claimPackage: vi.fn(), getAdminUsersWithLine: async () => [] }));
vi.mock("./_core/env", () => ({ ENV: {} }));
vi.mock("./linePush", () => ({ sendLinePush: vi.fn(), getSiteUrl: vi.fn() }));
vi.mock("./services/warehouses", () => ({ createPackagesWithWarehouse: vi.fn(async () => [408]) }));
vi.mock("./services/packageSourceSafety", () => ({ deletePackageSourceSafe: vi.fn(), hasPackageSource: vi.fn(), updateMemberClaimInfoSourceSafe: vi.fn(), updateMemberPackageSourceSafe: vi.fn() }));
vi.mock("./services/memberOnboarding", () => ({ recordFirstPrealert: vi.fn() }));
vi.mock("./services/claimQueue", () => ({ requestMemberClaim: vi.fn(), submitMemberClaim: vi.fn() }));
import { packagesRouter } from "./routers/packages";
import { createPackagesWithWarehouse } from "./services/warehouses";
const caller = packagesRouter.createCaller({ user: { id: 7, name: "離線會員" }, req: {}, res: {} } as any);
beforeEach(() => vi.mocked(createPackagesWithWarehouse).mockClear());

describe("V408 quick prealert actual UI to real router contract", () => {
  it("quick prealert forwards operation key and every existing field to actual router", async () => {
    const h = fixture(); await h.openSingle(); await h.fillSingle();
    await h.change("如有物流編號請填寫", "QA408-TRACK");
    await h.change("例：V10 / BPL01DM", "QA408-MODEL");
    await h.change("例：220V/500W", "220V");
    await h.change("請貼上商品網址 https://...", "https://offline.example.invalid/item");
    await h.change("如有特殊包裝需求請在此備註", "保留證據與包裝");
    await h.submit(false);
    expect(h.toast.success).toHaveBeenCalledWith("包裹預報成功！");
    expect(h.mutateAsync.mock.calls[0][0].operationKey).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
    expect(createPackagesWithWarehouse).toHaveBeenCalledWith([expect.objectContaining({ userId: 7, warehouseId: 31, productName: "真商品名稱", trackingNumber: "QA408-TRACK", quantity: 1, modelNumber: "QA408-MODEL", spec: "220V", productUrl: "https://offline.example.invalid/item", productImages: [photo(1),photo(2)], note: "保留證據與包裝" })], expect.objectContaining({kind: "package_create", actorId: 7}));
  });
  it("unknown result preserves draft and same operation lookup without a second write", async () => {
    const h = fixture(); await h.openSingle(); await h.fillSingle();
    h.mutateAsync.mockRejectedValueOnce(new Error("offline response lost"));
    await h.submit(false); const payload = h.mutateAsync.mock.calls[0][0];
    await h.press("收起"); await h.openSingle(); await h.submit(false);
    expect(h.mutateAsync).toHaveBeenCalledTimes(1);
    expect(h.nodes().find(n=>n?.type === "ImageUpload").props.value).toEqual([photo(1), photo(2)]);
    await h.flush(); expect(h.nodes().some(n=>n?.type==="button"&&n.props.children==="確認送出結果")).toBe(false);
    expect(h.resultQuery).toHaveBeenCalledOnce();
    expect(h.resultQuery).toHaveBeenCalledWith({kind:"package_create",key:payload.operationKey},{staleTime:0,retry:false});
    expect(h.mutateAsync).toHaveBeenCalledTimes(1);
  });
  it("quick and batch keep all prealert content mapped identically", () => {
    const h = fixture();
    const row = {productName:"家具",trackingNumber:"QA408",quantity:2,modelNumber:"型號",spec:"規格",productUrl:"https://offline.example.invalid/item",productImages:[photo(1)],note:"備註"};
    expect(h.batch.prealertPayload(row,31)).toEqual({productName:row.productName,trackingNumber:row.trackingNumber,quantity:2,modelNumber:row.modelNumber,spec:row.spec,productUrl:row.productUrl,productImages:row.productImages,remark:row.note,warehouseId:31});
  });
  it("actual router keeps five photo and twenty batch limits and rejects unauthenticated writes", async () => {
    await expect(caller.create({operationKey:"v408_offline_key",productName:"QA",productImages:Array(6).fill(photo(1)),warehouseId:31})).rejects.toMatchObject({code:"BAD_REQUEST"});
    await expect(caller.batchCreate({operationKey:"v408_offline_batch",packages:Array(21).fill({productName:"QA",productImages:[photo(1)],warehouseId:31})})).rejects.toMatchObject({code:"BAD_REQUEST"});
    const guest=packagesRouter.createCaller({user:null,req:{},res:{}} as any);
    await expect(guest.create({operationKey:"v408_offline_key",productName:"QA",productImages:[photo(1)],warehouseId:31})).rejects.toMatchObject({code:"UNAUTHORIZED"});
    expect(createPackagesWithWarehouse).not.toHaveBeenCalled();
  });
  it("actual router still rejects absent operation key and missing photos", async () => {
    await expect(caller.create({productName:"QA",productImages:[photo(1)],warehouseId:31})).rejects.toMatchObject({code:"PRECONDITION_REQUIRED"});
    await expect(caller.create({operationKey:"v408_offline_key",productName:"QA",productImages:[],warehouseId:31})).rejects.toMatchObject({code:"BAD_REQUEST"});
    expect(createPackagesWithWarehouse).not.toHaveBeenCalled();
  });
});
