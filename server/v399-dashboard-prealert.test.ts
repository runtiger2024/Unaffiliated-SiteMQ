import { webcrypto } from "node:crypto";
import { createRWFRequire, RWFSourceHooks } from "./RWF-test-helper";
import React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { z } from "zod";
import { describe, expect, it, vi } from "vitest";
import * as brand from "../shared/brandVisuals";
import type { PublicWarehouse } from "../shared/warehouse";

const root = resolve(__dirname, "..");
const warehouseA: PublicWarehouse = { id: 31, code: "QA_A", name: "測試收貨倉 A", recipient: "真收件人 A", phone: "QA電話 A", postalCode: "QA31", address: "真地址 A", isDefault: false };
const warehouseB: PublicWarehouse = { id: 62, code: "QA_B", name: "測試收貨倉 B", recipient: "真收件人 B", phone: "QA電話 B", postalCode: "QA62", address: "真地址 B", isDefault: true };
const photo = (row: number) => `https://offline.example.invalid/product-${row}.jpg`;
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; };

// Real React elements + actual component functions, with a deterministic hook driver.
// Every API, upload, clipboard and navigation boundary is mocked; no DOM/browser or DB.
function fixture(options: { warehouses?: PublicWarehouse[]; loading?: boolean; error?: boolean; corruptRows?: number } = {}) {
  const user = { id: 7, name: "離線會員", memberNo: "RP399QA", email: "qa@example.invalid" };
  const state = { data: options.warehouses ?? [warehouseA], isLoading: options.loading ?? false, isFetching: false, isError: options.error ?? false };
  const mutateAsync = vi.fn(async (_payload: any): Promise<{ id: number }> => ({ id: 100 + mutateAsync.mock.calls.length }));
  const invalidate = vi.fn(async () => undefined);
  const resultQuery = vi.fn(async (lookup: any, opts: any) => { if (opts?.staleTime !== 0) throw new Error("RESULT_CACHE_NOT_FRESH"); const call = mutateAsync.mock.calls.find(([payload]: any) => payload.operationKey === lookup.key); if (!call || lookup.kind !== "package_create") throw new Error("RESULT_WRONG_KEY"); return {state:"unconfirmed"}; });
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

describe("V399 Dashboard 同一真預報表單選倉", () => {
  it("單一有效倉自選真 id、真地址與原會員識別，單筆 create 圖片 payload 完整", async () => {
    const h = fixture(); await h.openSingle(); await h.fillSingle(); await h.change("請貼上商品網址 https://...", "https://offline.example.invalid/item"); await h.change("例：220V/500W", "220V");
    expect(h.text()).toContain("真地址 A"); expect(h.text()).toContain("小跑豬+RP399QA"); expect(h.text()).toContain("RP399QA"); expect(h.text()).toContain("真會員等級"); expect(h.text()).toContain("包裹預報，三步完成"); expect(h.text()).toContain("每個分箱，分別量測");
    await h.submit(false);
    expect(h.mutateAsync).toHaveBeenCalledTimes(1);
    expect(h.mutateAsync.mock.calls[0][0]).toEqual({ operationKey: expect.stringMatching(/^[A-Za-z0-9_-]{8,128}$/), trackingNumber: "", productName: "真商品名稱", quantity: 1, modelNumber: undefined, spec: "220V", productUrl: "https://offline.example.invalid/item", productImages: [photo(1), photo(2)], remark: undefined, warehouseId: 31 });
    expect(h.warehousesQuery).toHaveBeenCalledWith(undefined, { enabled: true }); expect(h.navigate).not.toHaveBeenCalled();
  });
  it("双倉即使 B 為 default 也不猜，明選 B 才顯 B 地址及送 id", async () => {
    const h = fixture({ warehouses: [warehouseA, warehouseB] }); await h.openSingle(); await h.fillSingle();
    expect(h.text()).not.toContain("真地址 A"); expect(h.text()).not.toContain("真地址 B"); expect(h.find("提交預報").props.disabled).toBe(true);
    await h.submit(false); expect(h.mutateAsync).not.toHaveBeenCalled();
    await h.select(62); expect(h.text()).toContain("真地址 B"); expect(h.text()).not.toContain("真地址 A"); await h.submit(false); expect(h.mutateAsync.mock.calls[0][0].warehouseId).toBe(62);
  });
  it.each(["loading", "error", "noactive"] as const)("%s 有短提醒和可操作恢復但不送出、不顯舊地址", async mode => {
    const h = fixture({ loading: mode === "loading", error: mode === "error", warehouses: mode === "noactive" ? [] : [warehouseA] }); await h.openSingle(); await h.fillSingle();
    expect(h.text()).not.toContain("真地址 A"); expect(h.find("提交預報").props.disabled).toBe(true); await h.submit(false); expect(h.mutateAsync).not.toHaveBeenCalled();
    if (mode === "loading") { expect(h.text()).toContain("請稍候"); expect(h.find("重新讀取倉庫").props.disabled).toBe(true); }
    else { expect(h.text()).toContain(mode === "error" ? "暫時無法讀取" : "請聯絡客服"); await h.press("重新讀取倉庫"); expect(h.refetch).toHaveBeenCalledOnce(); }
  });
  it("選中倉消失或停用不顯地址、不自動換成剩餘單倉", async () => {
    const h = fixture({ warehouses: [warehouseA, warehouseB] }); await h.openSingle(); await h.fillSingle(); await h.select(31);
    h.state.data = [warehouseB]; h.rerender(); expect(h.text()).not.toContain("真地址 A"); expect(h.text()).not.toContain("真地址 B"); await h.submit(false); expect(h.mutateAsync).not.toHaveBeenCalled();
    h.state.data = [{ ...warehouseA, isActive: false } as PublicWarehouse, warehouseB]; h.rerender(); expect(h.nodes().filter(node => node?.type === "option").map(node => node.props.value)).toEqual(["62"]);
  });
  it.each([false, true])("自選 A 被 B 單倉替換，batch=%s 不切倉且不提交，只有明選才恢復", async batchForm => {
    const h = fixture({ warehouses: [warehouseA] });
    if (batchForm) { await h.openBatch(); await h.fillBatch(); } else { await h.openSingle(); await h.fillSingle(); }
    expect(h.text()).toContain("真地址 A");
    h.state.data = [warehouseB]; h.rerender(); await h.flush();
    expect(h.text()).not.toContain("真地址 A"); expect(h.text()).not.toContain("真地址 B");
    await h.submit(batchForm); expect(h.mutateAsync).not.toHaveBeenCalled();
    await h.select(62); expect(h.text()).toContain("真地址 B"); await h.submit(batchForm);
    expect(h.mutateAsync).toHaveBeenCalledTimes(batchForm ? 3 : 1);
    for (const [payload] of h.mutateAsync.mock.calls) expect(payload.warehouseId).toBe(62);
  });
  it.each([false, true])("自選 A 暫時空清單後只剩 B，batch=%s 仍不自動切倉", async batchForm => {
    const h = fixture({ warehouses: [warehouseA] });
    if (batchForm) { await h.openBatch(); await h.fillBatch(); } else { await h.openSingle(); await h.fillSingle(); }
    h.state.data = []; h.rerender(); await h.flush();
    h.state.data = [warehouseB]; h.rerender(); await h.flush();
    expect(h.text()).not.toContain("真地址 B"); await h.submit(batchForm); expect(h.mutateAsync).not.toHaveBeenCalled();
    h.state.data = [warehouseA]; h.rerender(); await h.flush(); expect(h.text()).toContain("真地址 A");
  });
  it.each(["name", "photo", "url"] as const)("單筆 %s 必填/格式守門失敗零 IO 且草稿保留", async missing => {
    const h = fixture(); await h.openSingle(); if (missing !== "name") await h.change("例：佛山傢俱", "留存商品"); if (missing !== "photo") await h.images("商品照片（必填，供報關與計價確認）", [photo(1)]); if (missing === "url") await h.change("請貼上商品網址 https://...", "not-url");
    await h.submit(false); expect(h.mutateAsync).not.toHaveBeenCalled(); expect(h.toast.error).toHaveBeenCalled(); expect(h.form(false)).toBeTruthy();
  });
  it("單筆 create 結果未知保留名稱、照片及倉，只查原key；收起重開不清草稿", async () => {
    const h = fixture(); await h.openSingle(); await h.fillSingle(); h.mutateAsync.mockRejectedValueOnce(new Error("請確認商品資料後重試")); await h.submit(false); expect(h.nodes().find(node => node?.type === "ImageUpload").props.value).toEqual([photo(1), photo(2)]);
    await h.press("收起"); await h.openSingle(); expect(h.nodes().find(node => node?.props?.placeholder === "例：佛山傢俱").props.value).toBe("真商品名稱"); await h.submit(false); expect(h.mutateAsync).toHaveBeenCalledTimes(1); await h.flush(); expect(h.nodes().some(n=>n?.type==="button"&&n.props.children==="確認送出結果")).toBe(false); expect(h.resultQuery).toHaveBeenCalledOnce(); expect(h.resultQuery).toHaveBeenCalledWith({kind:"package_create",key:h.mutateAsync.mock.calls[0][0].operationKey},{staleTime:0,retry:false}); expect(h.mutateAsync.mock.calls[0][0].warehouseId).toBe(31);
  });
  it("單筆 busy 同一 stale handler 雙擊及收起重開仍只送一筆", async () => {
    const h = fixture(); await h.openSingle(); await h.fillSingle(); const pending = deferred<{ id: number }>(); h.mutateAsync.mockReturnValueOnce(pending.promise);
    const handler = h.form(false).props.onSubmit; const first = handler({ preventDefault: vi.fn() }); const second = handler({ preventDefault: vi.fn() }); await h.flush(); expect(h.mutateAsync).toHaveBeenCalledTimes(1);
    await h.press("預報包裹"); await h.press("預報包裹"); expect(h.find("提交預報").props.disabled).toBe(true); pending.resolve({ id: 9 }); await Promise.all([first, second]); await h.flush(); expect(h.mutateAsync).toHaveBeenCalledTimes(1);
  });
});

describe("V399 Dashboard 批量保全與 IO", () => {
  it("批量双倉明選一倉，每筆至少一張圖片及 warehouseId，成功列不可重送", async () => {
    const h = fixture({ warehouses: [warehouseA, warehouseB] }); await h.openBatch(); await h.fillBatch(); await h.submit(); expect(h.mutateAsync).not.toHaveBeenCalled(); await h.select(62); await h.submit();
    expect(h.mutateAsync).toHaveBeenCalledTimes(3); h.mutateAsync.mock.calls.forEach(([payload], i) => { expect(payload.warehouseId).toBe(62); expect(payload.productImages).toEqual([photo(i + 1)]); });
    expect(h.text()).toContain("已完成 3 筆，另 0 筆未完成"); expect(h.text()).toContain("已完成，不會重送"); await h.submit(); expect(h.mutateAsync).toHaveBeenCalledTimes(3); expect(h.find("提交未完成列").props.disabled).toBe(true);
    await h.press("另開新一批"); expect(h.text()).toContain("已完成 0 筆，另 3 筆未完成"); expect(h.find("新增一行").props.disabled).toBe(false);
  });
  it.each(["loading", "error", "noactive"] as const)("批量 %s 禁止 IO 及舊倉地址", async mode => {
    const h = fixture({ loading: mode === "loading", error: mode === "error", warehouses: mode === "noactive" ? [] : [warehouseA] }); await h.openBatch(); await h.fillBatch(); await h.submit(); expect(h.mutateAsync).not.toHaveBeenCalled(); expect(h.text()).not.toContain("真地址 A"); expect(h.find("提交 (3 個)").props.disabled).toBe(true);
  });
  it.each(["name", "photo", "url"] as const)("第3筆 %s 不合法在第一筆前完整驗證，零 IO", async missing => {
    const h = fixture(); await h.openBatch(); await h.fillBatch(); if (missing === "name") await h.change("第 3 筆商品名稱", "   "); if (missing === "photo") await h.images("第 3 筆商品照片（必填）", []); if (missing === "url") await h.change("第 3 筆商品連結", "invalid"); await h.submit(); expect(h.mutateAsync).not.toHaveBeenCalled(); expect(h.text()).toContain("未完成");
  });
  it("20 列上限新增 disabled，快速連按 stale 新增 handler 仍無21列，20合法全送", async () => {
    const h = fixture(); await h.openBatch(); const add = h.find("新增一行").props.onClick; for (let i = 0; i < 25; i++) add(); await h.flush();
    expect(h.nodes().filter(node => node?.props?.["data-row-id"]).length).toBe(20); expect(h.find("新增一行").props.disabled).toBe(true); expect(h.text()).toContain("20 筆上限"); await h.fillBatch(20); await h.submit(); expect(h.mutateAsync).toHaveBeenCalledTimes(20);
  });
  it("防衛性21列拒絕，無 create / invalidate IO", async () => {
    const h = fixture({ corruptRows: 21 }); await h.openBatch(); await h.submit(); expect(h.mutateAsync).not.toHaveBeenCalled(); expect(h.invalidate).not.toHaveBeenCalled(); expect(h.toast.error).toHaveBeenCalledWith("每次批量預報限 1 至 20 筆，請調整列數後再提交");
  });
  it.each(["unconfirmed", "confirmed"])("2success1fail %s episode 保留原 payload/warehouse，單列原key查詢不重送", async state => {
    const h = fixture(); await h.openBatch(); await h.fillBatch(); await h.change("第 2 筆物流編號", "QA-TRACK-2"); await h.change("第 2 筆商品連結", "https://offline.example.invalid/item-2"); await h.change("第 2 筆商品規格", "220V/500W"); await h.change("第 2 筆商品型號", "QA-V2"); await h.change("第 2 筆備註", "保留包裝"); await h.images("第 2 筆商品照片（必填）", [photo(2), photo(22)]);
    if(state === "confirmed") h.resultQuery.mockResolvedValue({state:"confirmed",resourceType:"package",resourceIds:[902]});
    h.mutateAsync.mockResolvedValueOnce({ id: 11 }).mockRejectedValueOnce(new Error("照片需再確認，請重試")).mockResolvedValueOnce({ id: 13 }); await h.submit();
    expect(h.resultQuery).toHaveBeenCalledOnce();
    if(state === "unconfirmed") {
    expect(h.text()).toContain("已完成 2 筆，另 1 筆未完成"); expect(h.text()).toContain("結果仍待確認；請查看本人包裹或重新整理，勿重複送出。"); expect(h.text()).not.toContain("照片需再確認，請重試"); expect(h.nodes().filter(node => node?.type === "fieldset" && node.props.disabled).length).toBe(3); expect(h.find("新增一行").props.disabled).toBe(true); expect(h.text()).not.toContain("另開新一批");
    }
    const failedPayload = h.mutateAsync.mock.calls[1][0]; expect(failedPayload).toMatchObject({ productName: "商品2", trackingNumber: "QA-TRACK-2", productUrl: "https://offline.example.invalid/item-2", modelNumber: "QA-V2", spec: "220V/500W", remark: "保留包裝", warehouseId: 31, productImages: [photo(2), photo(22)] });
    if(state === "unconfirmed") expect(h.nodes().find(node => node?.type === "ImageUpload" && node.props.label === "第 2 筆商品照片（必填）").props.value).toEqual(failedPayload.productImages);
    await h.press("關閉並保留"); await h.openBatch(); expect(h.text()).toContain(state === "unconfirmed" ? "已完成 2 筆，另 1 筆未完成" : "已完成 3 筆，另 0 筆未完成"); if(state === "unconfirmed") expect(h.nodes().find(node => node?.props?.["aria-label"] === "第 2 筆商品規格").props.value).toBe("220V/500W");
    await h.submit(); expect(h.mutateAsync).toHaveBeenCalledTimes(3); await h.flush(); expect(h.nodes().some(n=>n?.type==="button"&&n.props.children==="確認第 2 筆送出結果")).toBe(false); expect(h.resultQuery).toHaveBeenCalledWith({kind:"package_create",key:failedPayload.operationKey},{staleTime:0,retry:false}); expect(h.mutateAsync).toHaveBeenCalledTimes(3); expect(h.text()).toContain(state === "unconfirmed" ? "已完成 2 筆，另 1 筆未完成" : "已完成 3 筆，另 0 筆未完成"); expect(h.resultQuery).toHaveBeenCalledOnce(); await h.submit(); expect(h.mutateAsync).toHaveBeenCalledTimes(3);
  });
  it.each(["unconfirmed", "confirmed"])("提交未完成列不重送unknown；全失敗 %s episode 保留原key與安全文案", async state => {
    const h = fixture(); await h.openBatch(); await h.fillBatch(); if(state === "confirmed") h.resultQuery.mockResolvedValue({state:"confirmed",resourceType:"package",resourceIds:[902]}); h.mutateAsync.mockRejectedValueOnce(new Error("SQL server rawsecret")).mockRejectedValueOnce(new Error("請確認照片")).mockRejectedValueOnce(new Error("請確認商品")); await h.submit(); expect(h.text()).toContain(state === "unconfirmed" ? "已完成 0 筆，另 3 筆未完成" : "已完成 3 筆，另 0 筆未完成"); expect(h.text()).not.toContain("rawsecret"); expect(h.text()).not.toContain("SQL"); await h.submit(); expect(h.mutateAsync).toHaveBeenCalledTimes(3); await h.flush(); expect(h.nodes().some(n=>n?.type==="button"&&/^確認第 .*筆送出結果$/.test(String(n.props.children)))).toBe(false); expect(h.resultQuery).toHaveBeenCalledTimes(3); expect(h.resultQuery.mock.calls.map(([lookup])=>lookup.key)).toEqual(h.mutateAsync.mock.calls.map(([payload])=>payload.operationKey)); expect(h.mutateAsync).toHaveBeenCalledTimes(3); expect(h.text()).toContain(state === "unconfirmed" ? "已完成 0 筆，另 3 筆未完成" : "已完成 3 筆");
  });
  it("批量 busy 雙擊、關閉/escape/interact與欄位變更都不會重送或掉草稿", async () => {
    const h = fixture(); await h.openBatch(); await h.fillBatch(); const pending = deferred<{ id: number }>(); h.mutateAsync.mockReturnValueOnce(pending.promise);
    const handler = h.form().props.onSubmit; handler({ preventDefault: vi.fn() }); handler({ preventDefault: vi.fn() }); await h.flush(); expect(h.mutateAsync).toHaveBeenCalledTimes(1); expect(h.find("關閉並保留").props.disabled).toBe(true);
    const dialog = h.nodes().find(node => node?.type === "dialog"); dialog.props.onOpenChange(false); const preventDefault = vi.fn(); const content = h.nodes().find(node => node?.props?.onEscapeKeyDown); content.props.onEscapeKeyDown({ preventDefault }); content.props.onInteractOutside({ preventDefault }); expect(preventDefault).toHaveBeenCalledTimes(2);
    await h.change("第 2 筆商品名稱", "不能在提交中改掉"); expect(h.nodes().find(node => node?.props?.["aria-label"] === "第 2 筆商品名稱").props.value).toBe("商品2"); pending.resolve({ id: 1 }); await h.flush(); expect(h.mutateAsync).toHaveBeenCalledTimes(3); expect(h.form()).toBeTruthy();
  });
  it("未知本批倉消失不換另一倉，照片仍存，刷新有效後原key查詢", async () => {
    const h = fixture({ warehouses: [warehouseA, warehouseB] }); await h.openBatch(); await h.fillBatch(); await h.select(31); h.mutateAsync.mockResolvedValueOnce({ id: 1 }).mockRejectedValueOnce(new Error("請重試")).mockResolvedValueOnce({ id: 3 }); await h.submit();
    h.state.data = [warehouseB]; h.rerender(); await h.submit(); expect(h.mutateAsync).toHaveBeenCalledTimes(3); expect(h.text()).not.toContain("真地址 A"); expect(h.text()).not.toContain("真地址 B"); expect(h.text()).toContain("結果待確認，不會重送"); expect(h.nodes().some(node=>node?.type==="button"&&node.props.children==="重試第 2 筆")).toBe(false); await h.press("更新本批倉庫狀態"); expect(h.refetch).toHaveBeenCalled();
    h.state.data = [warehouseA, warehouseB]; h.rerender(); await h.flush(); expect(h.nodes().some(n=>n?.type==="button"&&n.props.children==="確認第 2 筆送出結果")).toBe(false); expect(h.resultQuery).toHaveBeenCalledOnce(); expect(h.resultQuery.mock.calls[0][0]).toEqual({kind:"package_create",key:h.mutateAsync.mock.calls[1][0].operationKey}); expect(h.mutateAsync).toHaveBeenCalledTimes(3); expect(h.mutateAsync.mock.calls[1][0].warehouseId).toBe(31);
  });
  it("cache invalidate 拒絕不把已 create 成功列改成失敗可重送", async () => {
    const h = fixture(); await h.openBatch(); await h.fillBatch(); h.invalidate.mockRejectedValueOnce(new Error("QA_REFRESH")); await h.submit(); expect(h.text()).toContain("已完成 3 筆"); await h.submit(); expect(h.mutateAsync).toHaveBeenCalledTimes(3); expect(h.toast.error).toHaveBeenCalledWith("預報結果已保留，包裹列表暫時未更新，請稍後重新查看。");
  });
  it("初始單倉本批開始後新增第二倉仍顯原真地址、查原key不切倉", async () => {
    const h = fixture(); await h.openBatch(); await h.fillBatch(); h.mutateAsync.mockResolvedValueOnce({ id: 1 }).mockRejectedValueOnce(new Error("請重試")).mockResolvedValueOnce({ id: 3 }); await h.submit();
    h.state.data = [warehouseA, warehouseB]; h.rerender(); expect(h.text()).toContain("真地址 A"); expect(h.text()).not.toContain("真地址 B"); await h.flush(); expect(h.nodes().some(n=>n?.type==="button"&&n.props.children==="確認第 2 筆送出結果")).toBe(false); expect(h.mutateAsync).toHaveBeenCalledTimes(3); expect(h.resultQuery).toHaveBeenCalledOnce(); expect(h.resultQuery.mock.calls[0][0]).toEqual({kind:"package_create",key:h.mutateAsync.mock.calls[1][0].operationKey}); expect(h.mutateAsync.mock.calls[1][0].warehouseId).toBe(31);
  });
  it("原 stale submit handler 在部分成功後不重送unknown，原key查明後再呼叫零額外 IO", async () => {
    const h = fixture(); await h.openBatch(); await h.fillBatch(); const handler = h.form().props.onSubmit;
    h.mutateAsync.mockResolvedValueOnce({ id: 1 }).mockRejectedValueOnce(new Error("請重試")).mockResolvedValueOnce({ id: 3 });
    handler({ preventDefault: vi.fn() }); await h.flush(); expect(h.mutateAsync).toHaveBeenCalledTimes(3);
    handler({ preventDefault: vi.fn() }); await h.flush(); expect(h.mutateAsync).toHaveBeenCalledTimes(3); expect(h.mutateAsync.mock.calls[1][0].productName).toBe("商品2"); await h.flush(); expect(h.nodes().some(n=>n?.type==="button"&&n.props.children==="確認第 2 筆送出結果")).toBe(false); expect(h.resultQuery).toHaveBeenCalledOnce(); expect(h.resultQuery.mock.calls[0][0]).toEqual({kind:"package_create",key:h.mutateAsync.mock.calls[1][0].operationKey});
    handler({ preventDefault: vi.fn() }); await h.flush(); expect(h.mutateAsync).toHaveBeenCalledTimes(3);
  });
  it("batch draft photo URL 及全部 create 長度邊界與 quantity 保持契約", () => {
    const h = fixture(); const draft = { trackingNumber: "a".repeat(128), productName: "a".repeat(256), quantity: 1, modelNumber: "a".repeat(128), spec: "a".repeat(256), productUrl: "", productImages: [photo(1)], note: "a".repeat(500) };
    expect(h.batch.prealertDraftError(draft)).toBeNull();
    for (const [field, value] of [["trackingNumber", "a".repeat(129)], ["productName", "a".repeat(257)], ["modelNumber", "a".repeat(129)], ["spec", "a".repeat(257)], ["note", "a".repeat(501)], ["quantity", 0], ["quantity", 1.5], ["productImages", ["bad"]], ["productImages", Array(6).fill(photo(1))]]) expect(h.batch.prealertDraftError({ ...draft, [field as string]: value })).toBeTruthy();
  });
  it("Dashboard 品牌/會員與原通路保留，只掛 existing F props，不加入假入口/API", () => {
    const source = readFileSync(`${root}/client/src/pages/dashboard/Dashboard.tsx`, "utf8");
    for (const token of ["BRAND_ASSETS.logo", "BRAND_PALETTE.blue", "DashboardLevelBadge", "user?.memberNo", "walletEnabled", "furnitureEnabled", "ClaimPackageDialog", "BatchPrealertForm open={showBatchForecast}", "MeasurementGuide kind=\"furniture\"", "prealertPayload(draft, selection.selected.id)"]) expect(source).toContain(token);
    expect(source).not.toContain("BatchForecastDialog"); expect(source).not.toContain("CN_MAIN"); expect(source).not.toContain("batchCreate");
  });
});
