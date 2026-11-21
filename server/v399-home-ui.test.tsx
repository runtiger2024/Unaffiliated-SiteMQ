import jsPDF from "jspdf";
import { createRWFRequire, RWFSourceHooks } from "./RWFH-test-helper";
import React from "react";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as seaRules from "../shared/seaExpress";
import * as brand from "../shared/brandVisuals";
import * as seaDisplay from "../client/src/lib/seaRateDisplay";
import * as quoteDocument from "../client/src/lib/v402WH/quoteDocument";
import * as quoteTemplate from "../client/src/lib/quoteTemplate";
import * as categoryDisplay from "../shared/billingCategoryDisplay";

const root = "/home/ubuntu/piggy-code-review";
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; };
function fixture(options: { guest?: boolean; mall?: boolean; sea?: boolean } = {}) {
  let auth = { isAuthenticated: !options.guest, user: options.guest ? null : { id: 1, name: "QA會員", memberNo: "QA001" } };
  const config = { rates: { categories: { general: { name: "QA家具", weightRate: 20, volumeRate: 130 }, sea: { name: "QA海快", pricingMode: "sea_express", weightRate: 55, volumeRate: 999, description: "不要重貼的營運長段", seaExpress: { volumeDivisor: 8500, caiVolumeDivisor: 9000, minWeightForFreeDelivery: 12, underweightDeliveryFee: 80, maxPackedWeight: 25, transferBoardThresholdCai: 9 } } }, categoryOrder: ["sea", "general"], constants: { VOLUME_DIVISOR: 27000, CBM_TO_CAI_FACTOR: 36, MINIMUM_CHARGE: 1200 }, seaExpress: { enabled: options.sea !== false, ratePerKg: 55, minimumCharge: 375, ...seaRules.DEFAULT_SEA_EXPRESS_RULES } }, announcement: { enabled: false }, warehouseInfo: { address: "QA倉庫" } };
  const metrics = vi.fn(async (): Promise<{ pendingInfo: { value: number | null; status: string }; readyToShip: { value: number | null; status: string } }> => ({ pendingInfo: { value: 37, status: "ready" }, readyToShip: { value: 98, status: "ready" } }));
  const unread = vi.fn(async () => ({ unreadCount: 1234 }));
  const packages = vi.fn(async () => ({ packages: [], total: 0 }));
  const utils = { packages: { list: { fetch: packages } }, client: { onboarding: {get:{query:async()=>({status:"not_started",revision:0})}},warehouses:{list:{query:async()=>[]}},auth:{me:{query:async()=>auth.user}}, packages: { list: { query: packages } }, notifications: { unreadCount: { query: unread } } } };
  const navigate = vi.fn(); const calculate = vi.fn(); const scroll = vi.fn(); const info = vi.fn();
  const recordMap = new Map<string, { slots: any[]; cursor: number }>();
  let record: { slots: any[]; cursor: number }; let changed = false; let tree: any; const effects: Array<() => void> = [];
  const same = (a: unknown[] | undefined, b: unknown[] | undefined) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const hooks = { ...React, useState(initial: any) { const r = record; const index = r.cursor++; r.slots[index] ??= { value: typeof initial === "function" ? initial() : initial }; return [r.slots[index].value, (value: any) => { const next = typeof value === "function" ? value(r.slots[index].value) : value; if (!Object.is(next, r.slots[index].value)) { r.slots[index].value = next; changed = true; } }]; }, useRef(initial: any) { const index = record.cursor++; record.slots[index] ??= { current: initial }; return record.slots[index]; }, useMemo(fn: any) { return fn(); }, useCallback(fn: any) { return fn; }, useEffect(fn: any, deps: unknown[]) { const r = record; const index = r.cursor++; const prior = r.slots[index]; if (!prior || !same(prior.deps, deps)) { r.slots[index] = { deps }; effects.push(() => { prior?.cleanup?.(); r.slots[index].cleanup = fn(); }); } } };
  const query = (path: string) => ({ data: path === "calculator.config" ? config : path === "mall.config" ? { enabled: options.mall === true } : path === "auth.me" ? auth.user : path === "public.lineLoginUrl" ? { configured: false } : path === "public.setting" ? { value: {} } : undefined, isLoading: false, refetch: vi.fn(async () => ({ data: auth.user })) });
  const trpcNode = (path = ""): any => new Proxy({}, { get: (_, key) => key === "useQuery" ? () => query(path) : key === "useMutation" ? () => ({ mutateAsync: calculate, isPending: false }) : key === "useUtils" ? () => utils : trpcNode(path ? `${path}.${String(key)}` : String(key)) });
  const ui = { Button: "button", Card: "section", CardContent: "div", CardHeader: "header", CardTitle: "h2", Input: "input", Label: "label", Select: "div", SelectContent: "div", SelectItem: "option", SelectTrigger: "div", SelectValue: "span" };
  const icons = Object.fromEntries(["Warehouse", "Copy", "Tags", "Calculator", "Plus", "Trash2", "MapPin", "ArrowRight", "Loader2", "ChevronDown", "ChevronUp", "Info", "Download", "AlertTriangle", "CheckCircle2", "Package", "Sofa", "Menu", "X", "Send", "Share2", "ClipboardCopy", "ExternalLink", "Search", "Mail", "ClipboardPlus", "Truck", "ShoppingBag", "MessageCircle"].map(key => [key, "i"]));
  Object.assign(hooks, RWFSourceHooks(hooks));
  const sharedImports: Record<string, any> = { "@/components/UserDashboardLayout": { default: ({children}: any) => React.createElement("main", null, children) }, jspdf: { default: jsPDF }, react: hooks, "@/lib/trpc": { trpc: trpcNode() }, "@/_core/hooks/useAuth": { useAuth: () => ({ ...auth, sessionScope: session.getWebSession() }) }, "@/components/ui/button": ui, "lucide-react": icons, wouter: { useLocation: () => ["/", navigate] } };
  Object.assign(sharedImports, { "@/lib/v402WH/quoteDocument": quoteDocument, "@/lib/quoteTemplate": quoteTemplate, "@shared/billingCategoryDisplay": categoryDisplay });
  const rwfRequire = createRWFRequire(sharedImports, { window: { addEventListener() {}, removeEventListener() {} }, localStorage: {getItem:()=>null,setItem(){},removeItem(){}} });
  const session = rwfRequire("@/lib/v402W0/session"); session.observeWebSessionAccount(auth.user?.id);
  function load(path: string, imports: Record<string, unknown>) {
    Object.assign(sharedImports, imports);
    const module = { exports: {} as any };
    const code = ts.transpileModule(readFileSync(`${root}/${path}`, "utf8").replaceAll("import.meta.env", "({})"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
    runInNewContext(code, { module, exports: module.exports, React, console, URL, URLSearchParams, window: { location: { origin: "https://example.test", search: "", href: "https://example.test/", pathname: "/" }, history: { replaceState: vi.fn() } }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, document: { getElementById: () => ({ scrollIntoView: scroll }) }, fetch: () => { throw new Error("V399_HOME_NETWORK_FORBIDDEN"); }, require: (key: string) => { if (Object.hasOwn(imports, key)) return imports[key]; return rwfRequire(key); } });
    return module.exports;
  }
  sharedImports["@shared/homeMemberMetrics"] = { loadHomeMemberMetrics: metrics };
  const hub = load("client/src/components/v399HomeHub.tsx", { react: hooks, "react-dom": { flushSync: (fn: () => void) => fn() }, "lucide-react": icons, "@shared/brandVisuals": brand, "@/lib/trpc": { trpc: trpcNode() }, "@/lib/homeMemberMetrics": { loadHomeMemberMetrics: metrics }, "@/lib/homeMetricsRefresh": { startWebHomeMetricsRefresh: (refresh: any) => { void refresh("initial"); return { refresh: () => refresh("manual"), stop: () => undefined }; } } });
  const home = load("client/src/pages/Home.tsx", {
    react: hooks, "react-dom": { flushSync: (fn: () => void) => fn() }, "@/_core/hooks/useAuth": { useAuth: () => ({ ...auth, sessionScope: session.getWebSession() }) }, "@/lib/trpc": { trpc: trpcNode() }, "@/components/SEOHead": { default: () => null },
    "@/components/ui/button": ui, "@/components/ui/card": ui, "@/components/ui/input": ui, "@/components/ui/label": ui, "@/components/ui/select": ui,
    "@/const": { getLoginUrl: () => "/?showLogin=1" }, wouter: { useLocation: () => ["/", navigate] }, sonner: { toast: { info, error: vi.fn() } }, "lucide-react": icons,
    "@/components/RemoteAreaBadge": { RemoteAreaBadge: "div" }, "@/components/LanguageSwitcher": { LanguageSwitcher: "div" }, "@/contexts/LanguageContext": { useLanguage: () => ({ t: (value: string) => value }) },
    "@/lib/warehouseRecipient": { getWarehouseRecipient: () => "小跑豬＋QA001" }, "@/components/ui/dialog": { Dialog: ({ open, children }: any) => open ? React.createElement("dialog", null, children) : null, DialogContent: "div", DialogHeader: "header", DialogTitle: "h2", DialogDescription: "p", DialogFooter: "footer" },
    "@shared/remoteDeliveryConfig": { REMOTE_DELIVERY_DISCLAIMER: "QA偏遠提醒" }, "@/components/RemoteDeliveryControls": { RemoteDeliveryControls: "div", RemoteDeliveryNotice: "div" },
    "@/lib/remoteDeliveryUi": { readPublicRemoteConfig: () => ({}), publicRemoteOptions: () => [], remoteConfigKey: () => "QA", resolveDeliveryDecision: () => ({ status: "loading" }), remoteSelectionForQuote: () => ({}) },
    "@/hooks/useRemoteDeliveryDetection": { useRemoteDeliveryDetection: () => ({ result: null, detecting: false }) }, "@/hooks/useQuoteSnapshot": { useQuoteSnapshot: () => ({ result: null, pending: false, invalidate: vi.fn(), isResultCurrent: () => true }) },
    "@shared/seaExpress": seaRules, "@/components/SeaExpressPackingFields": { SeaExpressPackingFields: "div" }, "@/components/SeaExpressQuoteResults": { SeaExpressQuoteResults: "div" },
    "@/lib/seaExpressQuoteUi": { emptyPackedUnit: () => ({}), formatQuoteTotal: () => "待重新試算", isFinalPackedSeaExpressResult: () => false, seaExpressRuleLines: (r: any, rate: any) => [`海快運費＝max(長×寬×高÷${r.volumeDivisor}, 整包總實重)×NT$${rate}/kg；cm／kg。`, "計價單位是每一個最後出貨包", `整包實重 < ${r.minWeightForFreeDelivery}kg 加NT$${r.underweightDeliveryFee}，等於 ${r.minWeightForFreeDelivery}kg 不加收`, `每包≤${r.maxPackedWeight}kg`, `材數除數${r.caiVolumeDivisor}；超${r.transferBoardThresholdCai} 材，轉板費如有實報實銷，非必收`, "打包後核對及偏遠提醒"] },
    "@shared/brandVisuals": brand, "@/components/v399HomeHub": hub, "@/components/HomeAnnouncement": { HomeAnnouncement: ({ value }: any) => React.createElement("aside", { "data-announcement": true }, value?.enabled ? "QA公告" : null) }, "@/components/MeasurementGuide": { MeasurementGuide: "figure" }, "@/lib/seaRateDisplay": seaDisplay,
  });
  let element: React.ReactElement = React.createElement(home.default);
  function visit(node: any, path: string): any { if (node == null || typeof node === "boolean") return null; if (Array.isArray(node)) return node.map((child, i) => visit(child, `${path}.${child?.key ?? i}`)); if (!React.isValidElement(node)) return node; const value = node as any; if (typeof value.type === "function") { const own = recordMap.get(path) ?? { slots: [], cursor: 0 }; recordMap.set(path, own); own.cursor = 0; const prior = record; record = own; const result = value.type(value.props); record = prior; return visit(result, `${path}.render`); } return React.cloneElement(value, {}, visit(value.props.children, `${path}.children`)); }
  const render = () => { changed = false; tree = visit(element, "home"); };
  const flush = async () => { for (let i = 0; i < 60; i++) { if (changed) render(); effects.splice(0).forEach(fn => fn()); await Promise.resolve(); } };
  const nodes = (node: any = tree): any[] => node == null ? [] : Array.isArray(node) ? node.flatMap(value => nodes(value)) : React.isValidElement(node) ? [node, ...nodes((node as any).props.children)] : [node];
  const text = () => nodes().filter(value => typeof value === "string" || typeof value === "number").join("");
  const find = (label: string) => { const value = nodes().find(value => value?.type === "button" && value.props["aria-label"] === label) ?? nodes().find(value => value?.type === "button" && nodes(value.props.children).includes(label)); if (!value) throw new Error(`V399_HOME_BUTTON:${label}`); return value; };
  const press = async (label: string) => { find(label).props.onClick(); await flush(); };
  render();
  return { config, metrics, unread, packages, utils, navigate, calculate, scroll, info, text, nodes, find, press, flush, hub, result: (isQuoteCurrent = () => true) => { recordMap.clear(); element = React.createElement(home.ResultsDisplay, { result: { allItemsData: [], finalTotal: 100, initialSeaFreightCost: 100, finalSeaFreightCost: 100, totalCbm: 0, totalShipmentVolume: 0 }, rules: {}, isQuoteCurrent }); render(); }, rate: (props: any) => { recordMap.clear(); element = React.createElement(home.RateTable, props); render(); }, panel: (accountId: number | null) => { if (element.type !== hub.HomeMemberPanel) recordMap.clear(); session.observeWebSessionAccount(accountId); auth = { isAuthenticated: accountId !== null, user: accountId === null ? null : { id: accountId, name: "QA會員", memberNo: "QA" } }; element = React.createElement(hub.HomeMemberPanel, { accountId, onNavigate: navigate }); render(); }, rerender: render };
}

describe("V399 H 網站首頁真TSX離線互動", () => {
  it("六真入口、預報query、試算內嵌定位與真客服連結", async () => {
    const h = fixture({ mall: true }); await h.flush();
    for (const [label, route] of [["包裹預報", "/dashboard/packages?prealert=1"], ["我的包裹", "/dashboard/packages"], ["我的集運", "/dashboard/shipments"], ["採購商城", "/mall"]]) { await h.press(label); expect(h.navigate).toHaveBeenLastCalledWith(route); }
    await h.press("運費試算"); expect(h.scroll).toHaveBeenCalled(); expect(h.calculate).not.toHaveBeenCalled();
    expect(h.nodes().find(value => value?.type === "a" && value.props["aria-label"] === "聯絡客服").props.href).toBe("https://lin.ee/Z7Tv87f"); expect(h.nodes().some(value => value?.props?.id === "home-calculator")).toBe(true);
  });
  it("登出預報包裹集運不導受保護頁，開既有真LoginDialog且不讀metrics", async () => {
    const h = fixture({ guest: true }); await h.flush(); await h.press("包裹預報"); expect(h.navigate).not.toHaveBeenCalled(); expect(h.nodes().some(value => value?.type === "dialog")).toBe(true); expect(h.text()).toContain("登入帳號"); expect(h.metrics).not.toHaveBeenCalled(); expect(h.unread).not.toHaveBeenCalled();
  });
  it("mall.config未開隱藏商城快捷；原開關與價格不可變", async () => {
    const h = fixture(); await h.flush(); expect(h.nodes().some(value => value?.type === "button" && value.props["aria-label"] === "採購商城")).toBe(false); expect(h.navigate).not.toHaveBeenCalled(); expect(h.info).not.toHaveBeenCalled();
  });
  it("只消費父adapter與全量未讀，錯誤待更新，確認0不造假", async () => {
    const h = fixture(); h.metrics.mockResolvedValueOnce({ pendingInfo: { value: null, status: "stale" }, readyToShip: { value: 0, status: "ready" } }); h.unread.mockRejectedValueOnce(new Error("QA_UNREAD")); await h.flush(); expect(h.text()).toContain("待更新"); expect(h.text()).toContain("0"); expect(h.text()).not.toContain("1234");
    h.metrics.mockResolvedValueOnce({ pendingInfo: { value: 10, status: "ready" }, readyToShip: { value: 20, status: "ready" } }); await h.press("更新待辦"); expect(h.text()).toContain("1,234");
  });
  it("會員panel帳號scope丟棄舊非同步數字，新帳號不露舊值", async () => {
    const h = fixture({ guest: true }); const old = deferred<any>(); h.metrics.mockReturnValueOnce(old.promise); h.panel(1); await h.flush(); h.metrics.mockResolvedValueOnce({ pendingInfo: { value: 987, status: "ready" }, readyToShip: { value: 654, status: "ready" } }); h.panel(2); await h.flush(); expect(h.text()).toContain("987"); old.resolve({ pendingInfo: { value: 111, status: "ready" }, readyToShip: { value: 222, status: "ready" } }); await h.flush(); expect(h.text()).toContain("987"); expect(h.text()).not.toContain("111"); h.panel(null); await h.flush(); expect(h.text()).toBe("");
  });
  it("海快三短摘要＋完整規則，分類override／低消375／家具單價不變", async () => {
    const h = fixture({ guest: true }); h.rate({ categories: h.config.rates.categories, categoryOrder: ["sea", "general"], seaRules: h.config.rates.seaExpress, minimumCharge: 375, constants: h.config.rates.constants }); expect(h.text()).not.toContain("QA海快"); await h.press("查看分類費率");
    for (const value of ["NT$ 55/kg", "8,500", "25 kg", "NT$ 80", "NT$ 375", "查看完整規則", "NT$130/材", "等於 12kg 不加收", "9000", "實報實銷", "非必收"]) expect(h.text()).toContain(value);
    expect(h.text()).toMatch(/實重低於 12 {1,2}kg 加 NT\$ 80；海快整筆低消 NT\$ 375。/);
    // 2026-11-21 14:48: returned description is visible again for every category.
    expect(h.text()).toContain(`可運內容：${h.config.rates.categories.sea.description}`); expect(h.text()).toContain('材積欄位NT$999/材'); expect(h.text()).toContain('海快以材積重／實重 kg 計費'); expect(h.text()).not.toContain("0.5"); expect(h.nodes().filter(value => value?.type === "details").length).toBeGreaterThan(0);
  });
  it("enabled false 海快分類無可用價格，0值正常顯示且不硬寫家具公式", async () => {
    const h = fixture({ guest: true, sea: false }); h.config.rates.categories.general.weightRate = 0; h.config.rates.categories.general.volumeRate = 0; h.rate({ categories: h.config.rates.categories, categoryOrder: [], seaRules: h.config.rates.seaExpress, minimumCharge: 0, constants: h.config.rates.constants }); await h.press("查看分類費率"); expect(h.text()).toContain("海快方案暫未開放"); expect(h.text()).not.toContain("NT$ 55/kg"); expect(h.text()).toContain("NT$0/材"); expect(h.text()).toContain("27,000"); expect(h.text()).not.toContain("28,317");
  });
  it("小品牌圖失敗不擋功能，六入口至少48px触控與390/1440收斂class", async () => {
    const h = fixture({ guest: true }); const hero = h.nodes().find(value => value?.type === "img" && value.props.src === brand.BRAND_ASSETS.homeHero); expect(hero.props.className).toContain("h-24"); const style = { display: "" }; hero.props.onError({ currentTarget: { style } }); expect(style.display).toBe("none"); expect(h.find("包裹預報").props.className).toContain("min-h-24"); expect(h.nodes().some(value => value?.props?.className?.includes("grid-cols-3") && value.props.className.includes("sm:grid-cols-6"))).toBe(true);
  });
  it("首頁仍保留原海快/家具結果與PDF guarded入口及公告單一掛載", () => {
    const source = readFileSync(`${root}/client/src/pages/Home.tsx`, "utf8"); for (const token of ["SeaExpressQuoteResults", "ResultsDisplay", "isQuoteCurrent={quote.isResultCurrent}", "exportWHQuotePdf", "HomeAnnouncement value={config?.announcement}", "MeasurementGuide kind={usesFinalPacking", "RemoteDeliveryControls", "packedUnits: finalPackedUnits", "download-ios-app", "服務說明與條文"]) expect(source).toContain(token); expect((source.match(/HomeAnnouncement value=/g) ?? []).length).toBe(1); expect(source).not.toContain("ANNOUNCEMENT_COLORS");
  });
  it("數字格式拒絕未知/錯誤值，只確認ready0顯零", () => {
    const h = fixture({ guest: true }); expect(h.hub.homeMetricText({ status: "ready", value: 0 })).toBe("0"); for (const value of [null, -1, NaN, Infinity, 1.2]) expect(h.hub.homeMetricText({ status: "ready", value })).toBe("待更新"); expect(h.hub.homeMetricText({ status: "stale", value: 2 })).toBe("待更新");
  });
});

describe("V399 H 家具結果預報安全入口", () => {
  it("缺照片/倉庫時不送batch寫入，前往P既有Dialog；PDF按鈕仍在", async () => {
    const h = fixture(); h.result(); await h.press("前往包裹預報"); expect(h.navigate).toHaveBeenLastCalledWith("/dashboard/packages?prealert=1"); expect(h.calculate).not.toHaveBeenCalled(); expect(h.text()).toContain("選擇倉庫並補上商品照片後再送出"); expect(h.find("PDF")).toBeTruthy();
    const source = readFileSync(`${root}/client/src/pages/Home.tsx`, "utf8"); expect(source).not.toContain("batchCreateMutation"); expect(source).not.toContain("usageCount");
  });
  it("過期結果不預報，保留現有quote request隔離", async () => { const h = fixture(); h.result(() => false); await h.press("前往包裹預報"); expect(h.navigate).not.toHaveBeenCalled(); expect(h.calculate).not.toHaveBeenCalled(); });
});
