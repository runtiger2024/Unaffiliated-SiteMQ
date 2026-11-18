import { rbbAdminLoader } from "./RBB-admin-loader";
import React, { type ReactNode, type ReactElement } from "react";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type * as AdminApiModule from "../../piggy-admin-mobile/src/admin/adminApi";
import type { AdminMallOrder, AdminShipmentCompletionView } from "../../piggy-admin-mobile/src/admin/adminApi";
import type { MallOrderItemDTO, MallAdminOutputs } from "../shared/mall";
import type { ShipmentCompletionResultDTO } from "../shared/shipmentCompletion";
import * as seaPacking from "../shared/seaExpressPacking";

type AdminAPI = typeof AdminApiModule.adminApi;
const root = "/home/ubuntu/piggy-admin-mobile";
const forbidden = () => { throw new Error("V397_ADMIN_IO_FORBIDDEN"); };
beforeAll(() => {
  globalThis.fetch = forbidden;
  vi.spyOn(net.Socket.prototype, "connect").mockImplementation(forbidden);
  vi.spyOn(http, "request").mockImplementation(forbidden); vi.spyOn(http, "get").mockImplementation(forbidden);
  vi.spyOn(https, "request").mockImplementation(forbidden); vi.spyOn(https, "get").mockImplementation(forbidden);
});
function load<T>(file: string, imports: Record<string, unknown>, extra: Record<string, unknown> = {}): T {
  const module = { exports: {} as T };
  const code = ts.transpileModule(readFileSync(`${root}/${file}`, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  runInNewContext(code, {
    module, exports: module.exports, console, Error, Date, Math, URL, encodeURIComponent, process: { env: {} }, fetch: forbidden,
    require(id: string) { if (Object.hasOwn(imports, id)) return imports[id]; throw new Error(`V397_ADMIN_UNMOCKED_IMPORT:${id}`); },
    ...extra,
  });
  return module.exports;
}
// Automatic JSX uses third arg for key, not children.
const runtime = { jsx: (type: React.ElementType, props: object, key?: string) => React.createElement(type, { ...props, key }), jsxs: (type: React.ElementType, props: object, key?: string) => React.createElement(type, { ...props, key }), Fragment: React.Fragment };
const time = "2026-11-16T14:00:00.000Z";
const warehouse = { id: 8, code: "QA8", name: "QA指定倉", recipient: "QA收件", phone: "QA電話", postalCode: "QA郵編", address: "QA倉地址", isDefault: false, capturedAt: time };
const invoice = { type: "PERSONAL" as const, taxId: "", invoiceTitle: "", email: "qa@example.test", buyerName: "QA買方" };
function item(mode: "WAREHOUSE" | "DIRECT_TW" = "WAREHOUSE"): MallOrderItemDTO {
  return { id: 20, orderId: 10, groupId: 30, productId: 40, skuId: 50, quantity: 2, deliveryMode: mode, saleMode: "IN_STOCK", warehouseId: 8, leadTimeDays: null, batchKey: "", unitPrice: "80.25", lineTotal: "160.50", snapshot: { productName: "QA成立時商品名稱", skuCode: "QA成立時規格", color: "藍", size: "大", style: "圓", imageUrl: null, warehousePrice: "100.00", directPrice: "200.00", unitPrice: "80.25", currency: "TWD", warehouse, recipient: mode === "DIRECT_TW" ? { name: "QA直送", phone: "QA電話", address: "QA台灣地址" } : null, invoice }, reservationReleasedAt: null, fulfilledAt: null, receivedBackAt: null, restockedAt: null, packageId: null, progress: null, revision: 1 };
}
function order(): AdminMallOrder {
  return { id: 10, orderNo: "FS202611162200-0001", status: "OPEN", paymentStatus: "APPROVED", amount: "160.50", currency: "TWD", expiresAt: null, createdAt: time, updatedAt: time, invoiceStatus: "NONE", userId: 5, revision: 7, memberSnapshot: { userId: 5, memberNo: "RP-QA5", name: "QA會員", capturedAt: time }, recipientSnapshot: null, invoiceSnapshot: invoice, customerNote: `<script>QA_LITERAL_NOTE</script>\n${"備".repeat(1960)}`, paymentWindowHours: null, groups: [], items: [item()], payments: [], returns: [], events: [], invoiceNumber: null };
}
const eligible = (): AdminShipmentCompletionView => ({ completedAt: null, completedBy: null, completedByRole: null, deliveredAt: time, revision: 9, canComplete: true, ineligibleReason: null });
const result = (): ShipmentCompletionResultDTO => ({ shipmentId: 11, status: "DELIVERED", completion: { ...eligible(), canComplete: false, completedAt: "2026-11-16T15:00:00.000Z", completedBy: 99, completedByRole: "MEMBER", revision: 10 }, replayed: false });

interface HostProps { children?: ReactNode; visible?: boolean; disabled?: boolean; accessibilityLabel?: string; value?: string; onPress?: () => void | Promise<void>; onChangeText?: (text: string) => void; data?: unknown[]; renderItem?: (input: { item: unknown }) => ReactNode; ListEmptyComponent?: ReactNode }
type Slot = { value?: unknown; deps?: readonly unknown[]; cleanup?: () => void };
/** Execute actual TSX component functions with component/path-scoped hooks and actual React elements.
 * Native hosts are offline models; every imported module is explicitly allowlisted. */
function harness(screen: "mall" | "shipments" | "shell", options: { grants?: string[]; guest?: boolean; denied?: boolean; listError?: boolean; detailError?: boolean; info?: AdminShipmentCompletionView; status?: string } = {}) {
  let access: string | null = options.guest ? null : "QA_SESSION_A"; let grants = options.grants ?? [screen === "shipments" ? "shipments" : "mall_orders"];
  const tokenStore = { access: vi.fn(async () => access), clear: vi.fn(async () => { access = null; }), refresh: forbidden, save: forbidden };
  const permissions = vi.fn(async () => { if (options.denied) throw new Error("QA_PERMISSION_UNAVAILABLE"); return grants; });
  const api = {
    myAdminPermissions: permissions,
    mallOrders: vi.fn<AdminAPI["mallOrders"]>(async input => { if (options.listError) throw new Error("QA_LIST_ERROR"); return { items: [order()], total: 21, page: input?.page ?? 1, limit: 20, hasMore: (input?.page ?? 1) === 1 }; }),
    mallOrder: vi.fn<AdminAPI["mallOrder"]>(async () => { if (options.detailError) throw new Error("QA_DETAIL_ERROR"); return order(); }),
    shipments: vi.fn<AdminAPI["shipments"]>(async () => [{ id: 11, shipmentNo: "LH-QA11", status: options.status ?? "DELIVERED" }]),
    shipment: vi.fn(async () => ({ id: 11, shipmentNo: "LH-QA11", status: options.status ?? "DELIVERED", revision: 9, paymentMethod: "TRANSFER", totalCost: "100.00", packages: [] })),
    shipmentCompletionInfo: vi.fn<AdminAPI["shipmentCompletionInfo"]>(async () => options.info ?? eligible()),
    confirmShipmentComplete: vi.fn<AdminAPI["confirmShipmentComplete"]>(async () => result()),
  };
  const router = { replace: vi.fn(), push: vi.fn() }; const logout = vi.fn(async () => { access = null; });
  type AlertButton = { text: string; onPress?: () => void | Promise<void>; style?: string };
  const alert = vi.fn<(title: string, message?: string, buttons?: AlertButton[]) => void>();
  let current: { slots: Slot[]; cursor: number }; const records = new Map<string, { slots: Slot[]; cursor: number }>();
  let changed = false; let unmounted = false; let unmounting = false; let writes = 0; let tree: ReactNode = null; const effects: Array<() => void> = [];
  const depsEqual = (a: readonly unknown[] | undefined, b: readonly unknown[] | undefined) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const hooks = {
    ...React,
    useContext: (context: any) => context._currentValue,
    useMemo: <T,>(fn: () => T, deps: readonly unknown[]) => hooks.useCallback(fn as any, deps)(),
    useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
    useState<T>(initial: T | (() => T)): [T, (value: T | ((previous: T) => T)) => void] {
      const record = current; const i = record.cursor++; record.slots[i] ??= { value: typeof initial === "function" ? (initial as () => T)() : initial };
      return [record.slots[i].value as T, value => { if (unmounting) return; if (unmounted) { writes++; return; } const previous = record.slots[i].value as T; const next = typeof value === "function" ? (value as (previous: T) => T)(previous) : value; if (!Object.is(previous, next)) { record.slots[i].value = next; changed = true; } }];
    },
    useRef<T>(initial: T) { const i = current.cursor++; current.slots[i] ??= { value: { current: initial } }; return current.slots[i].value as { current: T }; },
    useCallback<T extends (...args: never[]) => unknown>(fn: T, deps: readonly unknown[]) { const i = current.cursor++; if (!current.slots[i] || !depsEqual(current.slots[i].deps, deps)) current.slots[i] = { deps, value: fn }; return current.slots[i].value as T; },
    useEffect(fn: () => void | (() => void), deps: readonly unknown[]) { const i = current.cursor++; const record = current; if (!record.slots[i] || !depsEqual(record.slots[i].deps, deps)) { const previous = record.slots[i]; const slot: Slot = { deps }; record.slots[i] = slot; effects.push(() => { previous?.cleanup?.(); const cleanup = fn(); if (cleanup) slot.cleanup = cleanup; }); } },
  };
  const native = { AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove() {} }) }, Linking: { openURL: forbidden }, Text: "Text", View: "View", Pressable: "Pressable", TextInput: "TextInput", Image: "Image", ScrollView: "ScrollView", Modal: "Modal", ActivityIndicator: "ActivityIndicator", FlatList: (props: HostProps) => React.createElement("FlatList", null, props.data?.length ? props.data.map(value => props.renderItem?.({ item: value })) : props.ListEmptyComponent), Alert: { alert }, StyleSheet: { create: <T,>(value: T) => value } };
  const tokens = load<{ piggy: unknown }>("src/ui/piggy.ts", {});
  const common = { react: hooks, "react/jsx-runtime": runtime, "react-native": native, "@/src/ui/piggy": tokens, "@/src/auth/tokenStore": { tokenStore }, "expo-router": { useRouter: () => router, usePathname: () => "/admin/mall-orders", useFocusEffect: (fn: () => void | (() => void)) => hooks.useEffect(fn, [fn]) } };
  const secure = new Map<string,string>();
  const loader = rbbAdminLoader({ ...common, "../auth/tokenStore": { tokenStore }, "@/src/auth/tokenStore": { tokenStore }, "./warehouseSelection": { activeWarehouseSelection: { reset: forbidden } },
    "expo-secure-store": { getItemAsync: async (key:string)=>secure.get(key)??null, setItemAsync: async(key:string,value:string)=>{secure.set(key,value);}, deleteItemAsync: async(key:string)=>{secure.delete(key);} },
    "expo-clipboard": { setStringAsync: forbidden },
    "expo-status-bar": { StatusBar: "StatusBar" }, "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" },
    "@/src/ui/PiggyBottomNav": { PIGGY_BOTTOM_NAV_HEIGHT: 0, PiggyBottomNav: () => React.createElement("BottomNav") },
    "@/src/ui/FloatingLineButton": { FloatingLineButton: () => React.createElement("LineButton") },
    "../shared/seaExpressPacking": seaPacking, "@/src/shared/seaExpressPacking": seaPacking,
    "expo-file-system/legacy": { writeAsStringAsync: forbidden }, "expo-print": { printToFileAsync: forbidden }, "expo-sharing": { isAvailableAsync: forbidden, shareAsync: forbidden },
  });
  const actualApi = loader.load<typeof AdminApiModule>("src/admin/adminApi.ts");
  const apiModule = { ...actualApi, adminApi: api, adminAuth: { logout } };
  loader.provide("src/admin/adminApi.ts", apiModule);
  const shell = loader.load<{ AdminShell: React.ComponentType<{ title: string; children: ReactNode }>; useAdminPermissions: unknown; adminStyles: unknown }>("src/admin/AdminShell.tsx");
  const fullForm = (props: HostProps) => props.visible ? React.createElement("Modal", { ...props }, props.children, React.createElement("Pressable", { onPress: (props as HostProps & { onClose: () => void }).onClose }, React.createElement("Text", null, "關閉"))) : null;
  loader.provide("src/admin/AdminFullScreenForm.tsx", { AdminFullScreenForm: fullForm });
  // FullScreenForm remains an offline native host; every business descendant is real source.
  const originalProvide = { AdminFullScreenForm: fullForm };
  loader.provide("@/src/admin/AdminFullScreenForm", originalProvide);
  let Screen: React.ComponentType;
  if (screen === "shell") Screen = () => React.createElement(shell.AdminShell, { title: "QA管理工作台", children: React.createElement("Text", null, "QA內容") });
  else Screen = loader.load<{default:React.ComponentType}>(screen === "mall" ? "app/admin/mall-orders.tsx" : "app/admin/shipments.tsx").default;
  function visit(node: ReactNode, path: string): ReactNode {
    if (node == null || typeof node === "boolean") return null;
    if (Array.isArray(node)) return node.map((child, i) => visit(child, `${path}.${i}`));
    if (!React.isValidElement<HostProps>(node)) return node;
    if (typeof node.type === "function") {
      if (node.type.prototype?.isReactComponent) {
        const instance = new (node.type as any)(node.props);
        return visit(instance.render(), `${path}.class`);
      }
      const record = records.get(path) ?? { slots: [], cursor: 0 }; records.set(path, record); record.cursor = 0;
      const previous = current; current = record; const out = (node.type as (props: HostProps) => ReactNode)(node.props); current = previous;
      return visit(out, `${path}.render`);
    }
    return React.cloneElement(node, {}, visit(node.props.children, `${path}.children`));
  }
  function render() { changed = false; tree = visit(React.createElement(Screen), "screen"); }
  async function flush() { for (let i = 0; i < 80; i++) { if (!unmounted && changed) render(); if (!unmounted) effects.splice(0).forEach(fn => fn()); await Promise.resolve(); } }
  function nodes(node: ReactNode = tree): Array<ReactElement<HostProps>> {
    if (Array.isArray(node)) return node.flatMap(child => nodes(child)); if (!React.isValidElement<HostProps>(node)) return []; return [node, ...nodes(node.props.children)];
  }
  function strings(node: ReactNode = tree): string { if (typeof node === "string" || typeof node === "number") return String(node); if (Array.isArray(node)) return node.map(strings).join(""); return React.isValidElement<HostProps>(node) ? strings(node.props.children) : ""; }
  const find = (label: string) => { const node = nodes().find(n => n.type === "Pressable" && (n.props.accessibilityLabel === label || strings(n) === label)); if (!node) throw new Error(`V397_ADMIN_BUTTON_NOT_FOUND:${label}`); return node; };
  async function press(label: string) { const button = find(label); if (!button.props.disabled) await button.props.onPress?.(); await flush(); }
  function focus() { for (const record of records.values()) for (const slot of record.slots) { slot.cleanup?.(); if (slot.cleanup) slot.deps = undefined; } render(); }
  render();
  // React ignores synchronous teardown setters (e.g. focus=false); post-cleanup async setters remain observable failures.
  return { api, actualApi, alert, router, logout, permissions, tokenStore, flush, press, find, nodes, text: strings, focus, setGrants: (next: string[]) => { grants = next; }, setAccess: (next: string | null) => { access = next; }, unmount: () => { unmounting = true; for (const record of records.values()) for (const slot of record.slots) slot.cleanup?.(); unmounted = true; unmounting = false; }, writes: () => writes };
}

function apiHarness(grants: string[] = ["mall_orders", "shipments"], options: { guest?: boolean; denyPermissions?: boolean; expired?: boolean } = {}) {
  let access: string | null = options.guest ? null : "QA_API_SESSION";
  const tokens = { access: vi.fn(async () => access), refresh: vi.fn(async () => "QA_REFRESH"), save: vi.fn(async (next: string) => { access = next; }), clear: vi.fn(async () => { access = null; }) };
  const calls: Array<{ path: string; method: string; input: unknown; headers: HeadersInit | undefined }> = [];
  const responses: Array<{ path: string; status?: number; value?: unknown; error?: string }> = [];
  const fetchMock: typeof fetch = vi.fn(async (input, init) => {
    const url = new URL(String(input)); const path = url.pathname.replace("/api/trpc/", "");
    const json = init?.method === "POST" ? JSON.parse(String(init.body)) as { json: unknown } : JSON.parse(url.searchParams.get("input") ?? "{}") as { json: unknown };
    calls.push({ path, method: init?.method ?? "GET", input: json.json, headers: init?.headers });
    const queued = responses[0]; if (queued?.path === path) { responses.shift(); return new Response(JSON.stringify(queued.error ? { error: { json: { message: queued.error } } } : { result: { data: { json: queued.value } } }), { status: queued.status ?? 200 }); }
    if (path === "adminRoles.myPermissions") return new Response(JSON.stringify(options.denyPermissions ? { error: { json: { message: "QA_DENIED" } } } : { result: { data: { json: grants } } }), { status: options.denyPermissions ? 403 : 200 });
    if (path === "mallAdmin.orders") return new Response(JSON.stringify({ result: { data: { json: { items: [order()], page: 1, limit: 20, total: 1, hasMore: false } } } }));
    if (path === "mallAdmin.order") return new Response(JSON.stringify({ result: { data: { json: order() } } }));
    if (path === "admin.shipments.completionInfo") return new Response(JSON.stringify({ result: { data: { json: eligible() } } }));
    if (path === "admin.shipments.confirmComplete") return new Response(JSON.stringify({ result: { data: { json: result() } } }));
    if (path === "public.appToken.refresh") return new Response(JSON.stringify({ result: { data: { json: { accessToken: "QA_REFRESHED", refreshToken: "QA_ROTATED", expiresIn: 1, tokenType: "Bearer" } } } }));
    throw new Error(`V397_ADMIN_UNMOCKED_HTTP:${path}`);
  });
  const secure = new Map<string,string>();
  const loader = rbbAdminLoader({ react: { ...React, useSyncExternalStore: (_subscribe: unknown, snapshot:()=>unknown)=>snapshot() }, "@/src/auth/tokenStore": { tokenStore: tokens }, "../auth/tokenStore": { tokenStore: tokens }, "./warehouseSelection": { activeWarehouseSelection: { reset: forbidden } }, "expo-secure-store": { getItemAsync: async(key:string)=>secure.get(key)??null, setItemAsync: async(key:string,value:string)=>{secure.set(key,value);}, deleteItemAsync: async(key:string)=>{secure.delete(key);} } }, { fetch: fetchMock, Response });
  const subject = loader.load<typeof AdminApiModule>("src/admin/adminApi.ts");
  return { subject, calls, responses, tokens, setAccess: (value: string | null) => { access = value; } };
}

const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; };
describe("V397 管理App真實API，fail-closed typed IO mocks", () => {
  it("GET使用真正mallAdmin契約及Bearer，不走furniture或REST假路由", async () => { const h = apiHarness(); const page = await h.subject.adminApi.mallOrders({ search: "FS2026", page: 2 }); expect(page.items[0].orderNo).toBe(order().orderNo); expect(h.calls.map(c => c.path)).toEqual(["adminRoles.myPermissions", "mallAdmin.orders"]); expect(h.calls[1]).toMatchObject({ method: "GET", input: { search: "FS2026", page: 2, limit: 20 }, headers: { Authorization: "Bearer QA_API_SESSION" } }); await h.subject.adminApi.mallOrder(10); expect(h.calls.at(-1)?.input).toEqual({ id: 10 }); });
  for (const grants of [[], ["mall_products"], ["mall_costs"], ["invoices"], ["warehouse_scan"], ["furniture_orders"]]) it(`沒有mall_orders不可呼叫商城：${JSON.stringify(grants)}`, async () => { const h = apiHarness(grants); await expect(h.subject.adminApi.mallOrders()).rejects.toMatchObject({ status: 403 }); expect(h.calls.map(c => c.path)).toEqual(["adminRoles.myPermissions"]); });
  it("匿名不呼叫任何protected或permission API", async () => { const h = apiHarness([], { guest: true }); await expect(h.subject.adminApi.mallOrders()).rejects.toMatchObject({ status: 401 }); expect(h.calls).toHaveLength(0); });
  it("權限服務錯誤不fallback到全權限", async () => { const h = apiHarness([], { denyPermissions: true }); await expect(h.subject.adminApi.mallOrder(10)).rejects.toMatchObject({ status: 403 }); expect(h.calls).toHaveLength(1); });
  it("mall_orders不授集運確認，確認和資格皆不呼叫", async () => { const h = apiHarness(["mall_orders"]); await expect(h.subject.adminApi.shipmentCompletionInfo(11)).rejects.toMatchObject({ status: 403 }); await expect(h.subject.adminApi.confirmShipmentComplete({ shipmentId: 11, requestKey: "QA_KEY_1234", expectedRevision: 9 })).rejects.toMatchObject({ status: 403 }); expect(h.calls.every(c => c.path === "adminRoles.myPermissions")).toBe(true); });
  it("super_admin合法授權真完成POST；只帶id/revision/key無actor/status/time", async () => { const h = apiHarness(["super_admin"]); await h.subject.adminApi.shipmentCompletionInfo(11); expect(h.calls.at(-1)?.input).toEqual({ shipmentId: 11 }); await h.subject.adminApi.confirmShipmentComplete({ shipmentId: 11, requestKey: "QA_KEY_1234", expectedRevision: 9 }); expect(h.calls.at(-1)).toMatchObject({ path: "admin.shipments.confirmComplete", method: "POST", input: { shipmentId: 11, requestKey: "QA_KEY_1234", expectedRevision: 9 } }); });
  it("缺JSON結果立即reject，不假成功", async () => { const h = apiHarness(); h.responses.push({ path: "mallAdmin.order" }); await expect(h.subject.adminApi.mallOrder(10)).rejects.toThrow("暫時無法確認回覆，請重新讀取"); });
  it("401保持既有refresh流程，不儲存raw回應備註", async () => { const h = apiHarness(); h.responses.push({ path: "mallAdmin.order", status: 401, error: "QA_EXPIRED" }); await expect(h.subject.adminApi.mallOrder(10)).resolves.toMatchObject({ orderNo: order().orderNo }); expect(h.tokens.save).toHaveBeenCalledWith("QA_REFRESHED", "QA_ROTATED"); expect(h.calls.map(c => c.path)).toEqual(["adminRoles.myPermissions", "mallAdmin.order", "public.appToken.refresh", "mallAdmin.order"]); });
  it("未mock import/network一律禁止，不連DB/provider", () => { expect(() => load("src/admin/adminApi.ts", {})).toThrow("V397_ADMIN_UNMOCKED_IMPORT"); expect(() => forbidden()).toThrow("V397_ADMIN_IO_FORBIDDEN"); });
  it("畸形grant回應不把字串super_admin當權限", async () => { const h = apiHarness(); h.responses.push({ path: "adminRoles.myPermissions", value: "super_admin" }); await expect(h.subject.adminApi.mallOrder(10)).rejects.toMatchObject({ status: 403 }); expect(h.calls).toHaveLength(1); });
});
describe("V397 管理App實際React清單/詳情/shell互動", () => {
  for (const grants of [[], ["warehouse_scan"], ["shipments"], ["mall_products"]]) it(`未授商城不發清單API且無假按鈕 ${JSON.stringify(grants)}`, async () => { const h = harness("mall", { grants }); await h.flush(); expect(h.api.mallOrders).not.toHaveBeenCalled(); expect(h.text()).toContain("沒有商城訂單讀取權限"); expect(h.nodes().some(n => n.props.accessibilityLabel === "商城訂單")).toBe(false); });
  it("permission failed/guest保持登入登出與零商城呼叫", async () => { for (const option of [{ denied: true }, { guest: true }]) { const h = harness("mall", option); await h.flush(); expect(h.api.mallOrders).not.toHaveBeenCalled(); await h.press("登出管理端"); expect(h.logout).toHaveBeenCalledOnce(); expect(h.router.replace).toHaveBeenCalledWith("/admin/login"); } });
  it("清單顯示真FS及商品snapshot，不放customerNote全文；detail完整純文字2000內不截斷", async () => { const h = harness("mall"); await h.flush(); expect(h.text()).toContain(order().orderNo); expect(h.text()).toContain("QA成立時商品名稱"); expect(h.text()).not.toContain("QA_LITERAL_NOTE"); await h.press(`查看商城訂單 ${order().orderNo}`); expect(h.api.mallOrder).toHaveBeenCalledWith(10); expect(h.text()).toContain(order().customerNote!); expect(h.text()).toContain("RP-QA5"); expect(h.text()).toContain("送倉配送，無台灣收件資料"); expect(h.text()).toContain("歷史貨態未提供"); expect(h.nodes().some(n => n.type === "script")).toBe(false); expect(h.nodes().some(n => n.type === "TextInput" && n.props.value === order().customerNote)).toBe(false); await h.press("關閉"); expect(h.text()).not.toContain("QA_LITERAL_NOTE"); });
  it("detail直送收件與成立成交價非現價", async () => { const h = harness("mall"); const dto = order(); dto.items = [item("DIRECT_TW")]; h.api.mallOrder.mockResolvedValueOnce(dto); await h.flush(); await h.press(`查看商城訂單 ${order().orderNo}`); expect(h.text()).toContain("QA台灣地址"); expect(h.text()).toContain("80.25"); expect(h.text()).not.toContain("200.00"); expect(h.text()).not.toContain("物流倉掃碼入庫"); });
  it("新貨態顯示掃碼獨立事實，歷史出貨不猜送達時間", async () => { const h = harness("mall"); const dto = order(); dto.items[0].fulfilledAt = time; h.api.mallOrder.mockResolvedValueOnce(dto); await h.flush(); await h.press(`查看商城訂單 ${order().orderNo}`); expect(h.text()).toContain("不代表送達或入庫"); expect(h.text()).toContain("尚無掃碼事實"); });
  it("清單及detail錯誤真retry，不殘留舊備註", async () => { const h = harness("mall", { listError: true }); await h.flush(); expect(h.text()).toContain("暫時無法載入資料，請重試。"); expect(h.text()).not.toContain("QA_LIST_ERROR"); h.api.mallOrders.mockResolvedValueOnce({ items: [order()], total: 1, limit: 20, page: 1, hasMore: false }); await h.press("重新讀取"); expect(h.api.mallOrders).toHaveBeenCalledTimes(2); h.api.mallOrder.mockRejectedValueOnce(new Error("QA_DETAIL_ERROR")); await h.press(`查看商城訂單 ${order().orderNo}`); expect(h.text()).toContain("暫時無法載入資料，請重試。"); expect(h.text()).not.toContain("QA_DETAIL_ERROR"); expect(h.text()).not.toContain("QA_LITERAL_NOTE"); await h.press("重新讀取"); expect(h.api.mallOrder).toHaveBeenCalledTimes(2); expect(h.text()).toContain("QA_LITERAL_NOTE"); });
  it("空清單與分頁使用server hasMore，不client排序/造數量", async () => { const h = harness("mall"); await h.flush(); await h.press("下一頁"); expect(h.api.mallOrders).toHaveBeenLastCalledWith({ page: 2, limit: 20 }); expect(h.find("下一頁").props.disabled).toBe(true); h.api.mallOrders.mockResolvedValueOnce({ items: [], total: 0, limit: 20, page: 1, hasMore: false }); await h.press("上一頁"); expect(h.text()).toContain("目前沒有商城訂單"); });
  it("搜尋只送訂單號，備註不入URL/input或log", async () => { const h = harness("mall"); await h.flush(); const input = h.nodes().find(n => n.type === "TextInput"); input?.props.onChangeText?.(" FS2026 "); await h.flush(); await h.press("搜尋商城訂單"); expect(h.api.mallOrders).toHaveBeenLastCalledWith({ page: 1, limit: 20, search: "FS2026" }); });
  it("舊detail pending切換/關閉被丟棄，不覆蓋新單", async () => { const h = harness("mall"); const old = deferred<AdminMallOrder>(); h.api.mallOrder.mockReturnValueOnce(old.promise); await h.flush(); const button = h.find(`查看商城訂單 ${order().orderNo}`); void button.props.onPress?.(); await h.flush(); await h.press("關閉"); old.resolve(order()); await h.flush(); expect(h.text()).not.toContain("QA_LITERAL_NOTE"); });
  it("unmount丟棄pending React更新", async () => { const h = harness("mall"); const old = deferred<MallAdminOutputs["orders"]>(); h.api.mallOrders.mockReturnValueOnce(old.promise); await h.flush(); h.unmount(); old.resolve({ items: [order()], total: 1, page: 1, limit: 20, hasMore: false }); await h.flush(); expect(h.writes()).toBe(0); });
  it("切換session清單pending不洩漏，focus重新取grants", async () => { const h = harness("mall"); const old = deferred<MallAdminOutputs["orders"]>(); h.api.mallOrders.mockReturnValueOnce(old.promise); await h.flush(); h.setAccess("QA_SESSION_B"); h.setGrants([]); h.focus(); await h.flush(); old.resolve({ items: [order()], total: 1, page: 1, limit: 20, hasMore: false }); await h.flush(); expect(h.text()).not.toContain(order().orderNo); expect(h.text()).toContain("沒有商城訂單讀取權限"); });
  it("shell只顯示grant工作台，倉庫保留、財務不擴權，導向真頁", async () => { const h = harness("shell", { grants: ["warehouse_scan", "mall_orders"] }); await h.flush(); expect(h.text()).toContain("倉庫"); expect(h.text()).toContain("商城訂單"); expect(h.text()).not.toContain("財務"); await h.press("商城訂單"); expect(h.router.replace).toHaveBeenCalledWith("/admin/mall-orders"); });
});
describe("V397 管理App實際React集運確認及第一結果", () => {
  it("無shipments不發list/detail/info/complete API", async () => { const h = harness("shipments", { grants: ["mall_orders"] }); await h.flush(); expect(h.text()).toContain("沒有集運作業權限"); expect(h.api.shipments).not.toHaveBeenCalled(); expect(h.api.shipment).not.toHaveBeenCalled(); expect(h.api.shipmentCompletionInfo).not.toHaveBeenCalled(); expect(h.api.confirmShipmentComplete).not.toHaveBeenCalled(); });
  for (const info of [{ ...eligible(), canComplete: false, ineligibleReason: "PAYMENT_EVIDENCE_REQUIRED" as const }, { ...eligible(), revision: undefined }, { ...eligible(), deliveredAt: null }, { ...eligible(), canComplete: undefined }]) it(`資料缺少即不顯確認 ${JSON.stringify(info)}`, async () => { const h = harness("shipments", { info }); await h.flush(); const row = h.nodes().find(n => n.type === "Pressable" && n.props.children && h.text(n).includes("LH-QA11")); await row?.props.onPress?.(); await h.flush(); expect(h.nodes().some(n => n.props.accessibilityLabel === "確認集運收貨完成")).toBe(false); expect(h.api.confirmShipmentComplete).not.toHaveBeenCalled(); });
  it("status SHIPPED即使info true也不跳完成", async () => { const h = harness("shipments", { status: "SHIPPED" }); await h.flush(); const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11")); await row?.props.onPress?.(); await h.flush(); expect(h.nodes().some(n => n.props.accessibilityLabel === "確認集運收貨完成")).toBe(false); });
  it("資格真API後二次確認；取消不送mutation、提交revision/key，第一actor/time顯示且不改LH", async () => { const h = harness("shipments"); await h.flush(); const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11")); await row?.props.onPress?.(); await h.flush(); expect(h.api.shipmentCompletionInfo).toHaveBeenCalledWith(11); await h.press("確認集運收貨完成"); expect(h.api.confirmShipmentComplete).not.toHaveBeenCalled(); await h.alert.mock.calls.at(-1)?.[2]?.find(b => b.text === "返回")?.onPress?.(); expect(h.api.confirmShipmentComplete).not.toHaveBeenCalled(); await h.alert.mock.calls.at(-1)?.[2]?.find(b => b.text === "確認完成")?.onPress?.(); await h.flush(); expect(h.api.confirmShipmentComplete.mock.calls[0][0]).toMatchObject({ shipmentId: 11, expectedRevision: 9, requestKey: expect.stringMatching(/^[A-Za-z0-9_-]{8,128}$/) }); expect(Object.keys(h.api.confirmShipmentComplete.mock.calls[0][0]).sort()).toEqual(["expectedRevision", "requestKey", "shipmentId"]); expect(h.text()).toContain("會員 #99"); expect(h.text()).toContain("首次確認時間"); expect(h.text()).toContain("LH-QA11"); });
  it("未知網路結果保留原key/revision不盲重送，唯讀核對第一結果不新造actor/time", async () => { const h = harness("shipments"); h.api.confirmShipmentComplete.mockRejectedValueOnce(new Error("QA_UNKNOWN_RESULT")); await h.flush(); const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11")); await row?.props.onPress?.(); await h.flush(); await h.press("確認集運收貨完成"); const callback = h.alert.mock.calls.at(-1)?.[2]?.find(b => b.text === "確認完成")?.onPress; await callback?.(); await h.flush(); const first = { ...h.api.confirmShipmentComplete.mock.calls[0][0] }; expect(h.text()).toContain("原寫入結果待確認"); expect(h.text()).not.toContain("QA_UNKNOWN_RESULT"); expect(h.find("確認集運收貨完成").props.disabled).toBe(true); await h.press("確認集運收貨完成"); await callback?.(); await h.flush(); expect(h.api.confirmShipmentComplete).toHaveBeenCalledOnce(); h.api.shipmentCompletionInfo.mockResolvedValueOnce({ ...result().completion, canComplete: false }); await h.press("重新載入收貨資格"); expect(h.api.confirmShipmentComplete).toHaveBeenCalledOnce(); expect(h.api.confirmShipmentComplete.mock.calls[0][0]).toEqual(first); expect(h.text()).toContain("會員 #99"); expect(h.text()).toContain("首次確認時間"); });
  it("revision conflict重讀eligibility並清舊attempt；不以舊revision再寫", async () => { const h = harness("shipments"); h.api.confirmShipmentComplete.mockRejectedValueOnce(new h.actualApi.AdminApiError(409, "REVISION_CONFLICT", "CONFLICT", true)); await h.flush(); const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11")); await row?.props.onPress?.(); await h.flush(); h.api.shipmentCompletionInfo.mockResolvedValueOnce({ ...eligible(), revision: 12 }); await h.press("確認集運收貨完成"); await h.alert.mock.calls.at(-1)?.[2]?.find(b => b.text === "確認完成")?.onPress?.(); await h.flush(); expect(h.text()).toContain("資料已更新，請重新查看。"); expect(h.text()).not.toContain("REVISION_CONFLICT"); expect(h.api.confirmShipmentComplete).toHaveBeenCalledOnce(); await h.press("重新載入收貨資格"); await h.press("確認集運收貨完成"); await h.alert.mock.calls.at(-1)?.[2]?.find(b => b.text === "確認完成")?.onPress?.(); await h.flush(); expect(h.api.confirmShipmentComplete.mock.calls[1][0].expectedRevision).toBe(12); expect(h.api.confirmShipmentComplete.mock.calls[1][0].requestKey).not.toBe(h.api.confirmShipmentComplete.mock.calls[0][0].requestKey); });
  it("已完成info只顯第一actor/time，絕不呼叫complete", async () => { const r = result().completion; const h = harness("shipments", { info: { completedAt: r.completedAt, completedBy: r.completedBy, completedByRole: r.completedByRole, deliveredAt: r.deliveredAt, revision: r.revision, canComplete: false } }); await h.flush(); const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11")); await row?.props.onPress?.(); await h.flush(); expect(h.text()).toContain("會員 #99"); expect(h.nodes().some(n => n.props.accessibilityLabel === "確認集運收貨完成")).toBe(false); expect(h.api.confirmShipmentComplete).not.toHaveBeenCalled(); });
  for (const deliveredAt of ["2099-01-01T00:00:00Z", "2026-11-16T14:00:00", "invalid-date"]) it(`送達時間不可靠拒絕按鈕 ${deliveredAt}`, async () => { const h = harness("shipments", { info: { ...eligible(), deliveredAt } }); await h.flush(); const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11")); await row?.props.onPress?.(); await h.flush(); expect(h.nodes().some(n => n.props.accessibilityLabel === "確認集運收貨完成")).toBe(false); });
  it("確認Alert後切換帳號禁止送mutation，不使用另一帳號staff完成", async () => { const h = harness("shipments"); await h.flush(); const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11")); await row?.props.onPress?.(); await h.flush(); await h.press("確認集運收貨完成"); h.setAccess("QA_SESSION_B"); await h.alert.mock.calls.at(-1)?.[2]?.find(b => b.text === "確認完成")?.onPress?.(); await h.flush(); expect(h.api.confirmShipmentComplete).not.toHaveBeenCalled(); expect(h.text()).toContain("登入狀態已變更"); });
  it("double-submit第一請求未回覆時只送一次；unmount後無React更新", async () => { const h = harness("shipments"); const pending = deferred<ShipmentCompletionResultDTO>(); h.api.confirmShipmentComplete.mockReturnValueOnce(pending.promise); await h.flush(); const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11")); await row?.props.onPress?.(); await h.flush(); await h.press("確認集運收貨完成"); const submit = h.alert.mock.calls.at(-1)?.[2]?.find(b => b.text === "確認完成")?.onPress; const first = submit?.(); await h.flush(); await submit?.(); expect(h.api.confirmShipmentComplete).toHaveBeenCalledOnce(); h.unmount(); pending.resolve(result()); await first; await h.flush(); expect(h.writes()).toBe(0); });
  it("資格API失敗保持fail-closed，實際retry再啟用", async () => { const h = harness("shipments"); h.api.shipmentCompletionInfo.mockRejectedValueOnce(new Error("QA_INFO_ERROR")); await h.flush(); const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11")); await row?.props.onPress?.(); await h.flush(); expect(h.text()).toContain("暫時無法完成操作，請稍後重試。"); expect(h.text()).not.toContain("QA_INFO_ERROR"); expect(h.nodes().some(n => n.props.accessibilityLabel === "確認集運收貨完成")).toBe(false); await h.press("重新載入收貨資格"); expect(h.api.shipmentCompletionInfo).toHaveBeenCalledTimes(2); expect(h.find("確認集運收貨完成")).toBeTruthy(); });
  it("二次確認dialog後關閉詳情使舊callback失效", async () => { const h = harness("shipments"); await h.flush(); const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11")); await row?.props.onPress?.(); await h.flush(); await h.press("確認集運收貨完成"); const submit = h.alert.mock.calls.at(-1)?.[2]?.find(b => b.text === "確認完成")?.onPress; await h.press("關閉"); await submit?.(); await h.flush(); expect(h.api.confirmShipmentComplete).not.toHaveBeenCalled(); });

  it("PAD：dispatch busy 禁重查，unknown 開放唯讀但資格回 true 仍不解寫鎖，第一 actor/time 僅取查詢", async () => {
    const h = harness("shipments");
    const pending = deferred<ShipmentCompletionResultDTO>();
    h.api.confirmShipmentComplete.mockImplementationOnce(async () => { await pending.promise; throw new Error("QA_PAD_UNKNOWN"); });
    await h.flush();
    const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11"));
    expect(row).toBeTruthy(); await row!.props.onPress?.(); await h.flush();
    await h.press("確認集運收貨完成");
    const submit = h.alert.mock.calls.at(-1)?.[2]?.find(b => b.text === "確認完成")?.onPress;
    expect(submit).toBeTypeOf("function"); const firstSend = submit!(); await h.flush();
    expect(h.find("重新載入收貨資格").props.disabled).toBe(true);
    await h.press("重新載入收貨資格");
    expect(h.api.shipmentCompletionInfo).toHaveBeenCalledOnce();
    expect(h.api.confirmShipmentComplete).toHaveBeenCalledOnce();
    const frozenAttempt = { ...h.api.confirmShipmentComplete.mock.calls[0][0] };
    expect(Object.keys(frozenAttempt).sort()).toEqual(["expectedRevision", "requestKey", "shipmentId"]);
    expect(frozenAttempt).toMatchObject({ shipmentId: 11, expectedRevision: 9 });
    pending.resolve(result()); await firstSend; await h.flush();
    expect(h.text()).toContain("原寫入結果待確認"); expect(h.text()).not.toContain("QA_PAD_UNKNOWN");
    expect(h.find("重新載入收貨資格").props.disabled).toBe(false);
    expect(h.find("確認集運收貨完成").props.disabled).toBe(true);
    expect(h.text()).not.toContain("會員 #99"); expect(h.text()).not.toContain("首次確認時間：");
    h.api.shipmentCompletionInfo.mockResolvedValueOnce({ ...eligible(), revision: 12 });
    await h.press("重新載入收貨資格");
    expect(h.api.shipmentCompletionInfo).toHaveBeenCalledTimes(2);
    expect(h.find("確認集運收貨完成").props.disabled).toBe(true);
    await h.press("確認集運收貨完成"); await submit!(); await h.flush();
    expect(h.api.confirmShipmentComplete).toHaveBeenCalledOnce();
    expect(h.api.confirmShipmentComplete.mock.calls[0][0]).toEqual(frozenAttempt);
    const receipt = result().completion;
    h.api.shipmentCompletionInfo.mockResolvedValueOnce({ ...receipt, canComplete: false });
    await h.press("重新載入收貨資格");
    expect(h.api.shipmentCompletionInfo).toHaveBeenCalledTimes(3);
    expect(h.text()).toContain("首次確認者：會員 #99");
    expect(h.text()).toContain(`首次確認時間：${new Date(receipt.completedAt!).toLocaleString("zh-TW")}`);
    expect(h.text()).toContain(`原送達時間：${new Date(receipt.deliveredAt!).toLocaleString("zh-TW")}`);
    expect(h.text()).toContain("原寫入結果待確認");
    expect(h.nodes().some(n => n.props.accessibilityLabel === "確認集運收貨完成")).toBe(false);
    await submit!(); await h.flush();
    expect(h.api.confirmShipmentComplete).toHaveBeenCalledOnce();
    expect(h.api.confirmShipmentComplete.mock.calls[0][0]).toEqual(frozenAttempt);
  });

  for (const stale of ["account", "unmount"] as const) it(`PAD：unknown 唯讀重查 ${stale} 晚回不顯第一結果也不重送`, async () => {
    const h = harness("shipments");
    h.api.confirmShipmentComplete.mockRejectedValueOnce(new Error("QA_PAD_UNKNOWN"));
    await h.flush();
    const row = h.nodes().find(n => n.type === "Pressable" && h.text(n).includes("LH-QA11"));
    expect(row).toBeTruthy(); await row!.props.onPress?.(); await h.flush();
    await h.press("確認集運收貨完成");
    const submit = h.alert.mock.calls.at(-1)?.[2]?.find(b => b.text === "確認完成")?.onPress;
    expect(submit).toBeTypeOf("function"); await submit!(); await h.flush();
    const frozenAttempt = { ...h.api.confirmShipmentComplete.mock.calls[0][0] };
    const pending = deferred<AdminShipmentCompletionView>();
    h.api.shipmentCompletionInfo.mockReturnValueOnce(pending.promise);
    expect(h.find("重新載入收貨資格").props.disabled).toBe(false);
    await h.press("重新載入收貨資格");
    expect(h.api.shipmentCompletionInfo).toHaveBeenCalledTimes(2);
    expect(h.find("重新載入收貨資格").props.disabled).toBe(true);
    if (stale === "account") h.setAccess("QA_SESSION_B"); else h.unmount();
    pending.resolve({ ...result().completion, canComplete: false }); await h.flush();
    expect(h.text()).not.toContain("會員 #99"); expect(h.text()).not.toContain("首次確認時間：");
    await submit!(); await h.flush();
    expect(h.api.confirmShipmentComplete).toHaveBeenCalledOnce();
    expect(h.api.confirmShipmentComplete.mock.calls[0][0]).toEqual(frozenAttempt);
    expect(h.writes()).toBe(0);
  });
});
