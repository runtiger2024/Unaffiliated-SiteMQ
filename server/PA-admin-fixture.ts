import { paAdminLoader as rbbAdminLoader, type PAAdminApiPort, type PAAdminApiModulePort } from "./PA-admin-loader";
import React, { type ReactNode, type ReactElement } from "react";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { MallOrderItemDTO, MallAdminOrderDTO as AdminMallOrder, MallAdminOutputs } from "../shared/mall";
import type { ShipmentCompletionResultDTO, ShipmentCompletionView as AdminShipmentCompletionView } from "../shared/shipmentCompletion";
import * as seaPacking from "../shared/seaExpressPacking";

type AdminAPI = PAAdminApiPort;
const root = "/home/ubuntu/piggy-admin-mobile";
const forbidden = () => { throw new Error("V397_ADMIN_IO_FORBIDDEN"); };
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

interface HostProps { children?: ReactNode; visible?: boolean; disabled?: boolean; accessibilityLabel?: string; value?: string; onPress?: () => void | Promise<void>; onChangeText?: (text: string) => void; data?: unknown[]; renderItem?: (input: { item: unknown }) => ReactNode; ListEmptyComponent?: ReactNode; ListHeaderComponent?: ReactNode; ListFooterComponent?: ReactNode }
type Slot = { value?: unknown; deps?: readonly unknown[]; cleanup?: () => void };
/** Execute actual TSX component functions with component/path-scoped hooks and actual React elements.
 * Native hosts are offline models; every imported module is explicitly allowlisted. */
export function harness(screen: "mall" | "shipments" | "shell", options: { grants?: string[]; guest?: boolean; denied?: boolean; listError?: boolean; detailError?: boolean; info?: AdminShipmentCompletionView; status?: string } = {}) {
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
  const native = { AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove() {} }) }, Linking: { openURL: forbidden }, Text: "Text", View: "View", Pressable: "Pressable", TextInput: "TextInput", Image: "Image", ScrollView: "ScrollView", Modal: "Modal", ActivityIndicator: "ActivityIndicator", FlatList: (props: HostProps) => React.createElement("FlatList", null, props.ListHeaderComponent, props.data?.length ? props.data.map(value => props.renderItem?.({ item: value })) : props.ListEmptyComponent, props.ListFooterComponent), Alert: { alert }, StyleSheet: { create: <T,>(value: T) => value } };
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
  const actualApi = loader.load<PAAdminApiModulePort>("src/admin/adminApi.ts");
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
  const find = (label: string) => { const node = nodes().findLast(n => n.type === "Pressable" && (n.props.accessibilityLabel === label || strings(n) === label)); if (!node) throw new Error(`V397_ADMIN_BUTTON_NOT_FOUND:${label}`); return node; };
  async function press(label: string) { const button = find(label); if (!button.props.disabled) await button.props.onPress?.(); await flush(); }
  function focus() { records.forEach(record => { for (const slot of record.slots) { slot.cleanup?.(); if (slot.cleanup) slot.deps = undefined; } }); render(); }
  render();
  return { api, actualApi, alert, router, logout, permissions, tokenStore, flush, press, find, nodes, text: strings, focus, setGrants: (next: string[]) => { grants = next; }, setAccess: (next: string | null) => { access = next; }, unmount: () => { unmounting = true; try { records.forEach(record => { for (const slot of record.slots) slot.cleanup?.(); }); } finally { unmounted = true; unmounting = false; } }, writes: () => writes };
}

export function apiHarness(grants: string[] = ["mall_orders", "shipments"], options: { guest?: boolean; denyPermissions?: boolean; expired?: boolean } = {}) {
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
  const subject = loader.load<PAAdminApiModulePort>("src/admin/adminApi.ts");
  return { subject, calls, responses, tokens, setAccess: (value: string | null) => { access = value; } };
}
