import { createRWFRequire, RWFSourceHooks } from "./RWFH-test-helper";
import { z } from "zod";
import jsPDF from "jspdf";
import React from "react";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as seaRules from "../shared/seaExpress";
import * as brand from "../shared/brandVisuals";
import * as seaDisplay from "../client/src/lib/seaRateDisplay";

import * as refreshCore from "../shared/homeMetricsRefresh";
const root = "/home/ubuntu/piggy-code-review";
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; };
function fixture(options: { guest?: boolean; mall?: boolean; sea?: boolean } = {}) {
  const listeners = new Map<string, Set<() => void>>();
  const timers = new Map<number, { fn: () => void; delay: number }>(); let timerId = 0;
  const subscribe = (key: string, fn: () => void) => { if (!listeners.has(key)) listeners.set(key, new Set()); listeners.get(key)!.add(fn); };
  const unsubscribe = (key: string, fn: () => void) => listeners.get(key)?.delete(fn);
  const doc = { visibilityState: "visible", getElementById: () => ({ scrollIntoView: scroll }), addEventListener: subscribe, removeEventListener: unsubscribe };
  const net = { onLine: true };
  const win = { location: { origin: "https://example.test", search: "", href: "https://example.test/", pathname: "/" }, history: { replaceState: vi.fn() }, setTimeout: (fn: () => void, delay: number) => { timers.set(++timerId, { fn, delay }); return timerId; }, clearTimeout: (id: number) => timers.delete(id), addEventListener: subscribe, removeEventListener: unsubscribe };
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
  const sharedImports: Record<string, any> = { "@/components/UserDashboardLayout": { default: ({children}: any) => React.createElement("main", null, children) }, react: hooks, zod: { z }, jspdf: { default: jsPDF }, "@/lib/trpc": { trpc: trpcNode() }, "@/_core/hooks/useAuth": { useAuth: () => ({ ...auth, sessionScope: session.getWebSession() }) }, "@/components/ui/button": ui, "lucide-react": icons, wouter: { useLocation: () => ["/", navigate] } };
  const rwfRequire = createRWFRequire(sharedImports, { window: win, localStorage: {getItem:()=>null,setItem(){},removeItem(){}} });
  const session = rwfRequire("@/lib/v402W0/session"); session.observeWebSessionAccount(auth.user?.id);
  function load(path: string, imports: Record<string, unknown>) {
    Object.assign(sharedImports, imports);
    const module = { exports: {} as any };
    const code = ts.transpileModule(readFileSync(`${root}/${path}`, "utf8").replaceAll("import.meta.env", "({})"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
    runInNewContext(code, { module, exports: module.exports, React, console, URL, URLSearchParams, window: win, navigator: net, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, document: doc, fetch: () => { throw new Error("V399_HOME_NETWORK_FORBIDDEN"); }, require: (key: string) => { if (Object.hasOwn(imports, key)) return imports[key]; return rwfRequire(key); } });
    return module.exports;
  }
  const refreshAdapter = load("client/src/lib/homeMetricsRefresh.ts", { "@shared/homeMetricsRefresh": refreshCore });
  sharedImports["@shared/homeMemberMetrics"] = { loadHomeMemberMetrics: metrics };
  const hub = load("client/src/components/v399HomeHub.tsx", { react: hooks, "react-dom": { flushSync: (fn: () => void) => fn() }, "lucide-react": icons, "@shared/brandVisuals": brand, "@/lib/trpc": { trpc: trpcNode() }, "@/lib/homeMemberMetrics": { loadHomeMemberMetrics: metrics }, "@/lib/homeMetricsRefresh": refreshAdapter });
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
  return { timers, listeners, doc, net, event: (key: string) => listeners.get(key)?.forEach(fn => fn()), tick: () => { const [id, timer] = Array.from(timers)[0]; timers.delete(id); timer.fn(); }, unmount: () => { for (const r of Array.from(recordMap.values())) for (const slot of r.slots) slot?.cleanup?.(); recordMap.clear(); }, config, metrics, unread, packages, utils, navigate, calculate, scroll, info, text, nodes, find, press, flush, hub, result: (isQuoteCurrent = () => true) => { recordMap.clear(); element = React.createElement(home.ResultsDisplay, { result: { allItemsData: [], finalTotal: 100, initialSeaFreightCost: 100, finalSeaFreightCost: 100, totalCbm: 0, totalShipmentVolume: 0 }, rules: {}, isQuoteCurrent }); render(); }, rate: (props: any) => { recordMap.clear(); element = React.createElement(home.RateTable, props); render(); }, panel: (accountId: number | null) => { if (element.type !== hub.HomeMemberPanel) { for (const r of Array.from(recordMap.values())) for (const slot of r.slots) slot?.cleanup?.(); recordMap.clear(); } session.observeWebSessionAccount(accountId); auth = { isAuthenticated: accountId !== null, user: accountId === null ? null : { id: accountId, name: "QA會員", memberNo: "QA" } }; element = React.createElement(hub.HomeMemberPanel, { accountId, onNavigate: navigate }); render(); }, rerender: render };
}


describe("V400 website home background refresh actual TSX", () => {
 it("periodically updates all three counts without clearing values during a read", async () => {
  const h=fixture(); await h.flush(); expect(h.timers.size).toBe(1); const old=h.text(); const pending=deferred<any>(); h.metrics.mockReturnValueOnce(pending.promise); h.tick(); await h.flush(); expect(h.text()).toContain("37"); expect(h.text()).toContain("98"); expect(h.text()).toContain("正在更新數字"); pending.resolve({pendingInfo:{value:10,status:"ready"},readyToShip:{value:20,status:"ready"}}); await h.flush(); expect(h.text()).toContain("10"); expect(h.text()).toContain("20"); expect(h.unread).toHaveBeenCalledTimes(2); expect(h.timers.size).toBe(1); h.unmount();
 });
 it("failed periodic read keeps last successful numbers with clear stale notice then recovers", async () => {
  const h=fixture(); await h.flush(); h.metrics.mockRejectedValueOnce(new Error("fixture")); h.unread.mockRejectedValueOnce(new Error("fixture")); h.tick(); await h.flush(); for(const t of ["37","98","1,234","上次已確認數量"])expect(h.text()).toContain(t); h.metrics.mockResolvedValueOnce({pendingInfo:{value:0,status:"ready"},readyToShip:{value:5,status:"ready"}}); await h.press("更新待辦"); expect(h.text()).not.toContain("上次已確認數量"); expect(h.text()).toContain("0"); expect(h.timers.size).toBe(1); h.unmount();
 });
 it("pause hidden/offline, resume immediately, clean all listeners on unmount", async () => {
  const h=fixture(); await h.flush(); const before=h.metrics.mock.calls.length; h.doc.visibilityState="hidden"; h.event("visibilitychange"); expect(h.timers.size).toBe(0); h.event("focus"); await h.flush(); expect(h.metrics).toHaveBeenCalledTimes(before); h.doc.visibilityState="visible"; h.event("visibilitychange"); await h.flush(); expect(h.metrics).toHaveBeenCalledTimes(before+1); h.net.onLine=false; h.event("offline"); expect(h.timers.size).toBe(0); h.net.onLine=true; h.event("online"); await h.flush(); h.unmount(); expect(h.timers.size).toBe(0); expect(Array.from(h.listeners.values()).every(x=>x.size===0)).toBe(true);
 });
 it("account switch rejects old background completion and logout hides panel", async () => {
  const h=fixture(); await h.flush(); const old=deferred<any>(); h.metrics.mockReturnValueOnce(old.promise); h.tick(); await h.flush(); h.metrics.mockResolvedValueOnce({pendingInfo:{value:987,status:"ready"},readyToShip:{value:654,status:"ready"}}); h.panel(2); await h.flush(); old.resolve({pendingInfo:{value:111,status:"ready"},readyToShip:{value:222,status:"ready"}}); await h.flush(); expect(h.text()).toContain("987"); expect(h.text()).not.toContain("111"); h.panel(null); await h.flush(); expect(h.text()).toBe(""); expect(h.timers.size).toBe(0); h.unmount();
 });
 it("hover motion is transform-only, reduced-motion gated and routes remain unchanged", async () => {
  const h=fixture(); await h.flush(); for(const [label,route] of [["待補件","/dashboard/packages?quickFilter=pending_info"],["可集運","/dashboard/packages?quickFilter=ready_to_ship"],["未讀通知","/dashboard/notifications"]]){const button=h.find(label);expect(button.props.className).toContain("motion-safe:hover:-translate-y-0.5");expect(button.props.className).toContain("motion-safe:duration-150");expect(button.props.className).toContain("focus-visible:ring-2"); await h.press(label);expect(h.navigate).toHaveBeenLastCalledWith(route);} h.unmount();
 });
});

describe("V400 resume event coalescing",()=>{it("focus following a settled visible refresh within one second does not repeat queries",async()=>{const h=fixture();await h.flush();h.doc.visibilityState="hidden";h.event("visibilitychange");h.doc.visibilityState="visible";h.event("visibilitychange");await h.flush();const count=h.metrics.mock.calls.length;h.event("focus");await h.flush();expect(h.metrics).toHaveBeenCalledTimes(count);expect(h.timers.size).toBe(1);h.unmount();});});
