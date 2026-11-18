import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as packing from "../shared/seaExpressPacking";
import * as express from "../shared/seaExpress";
import * as shipmentReader from "../../piggy-mobile-full/src/calculator/seaExpressShipment";
import * as shipmentDisplay from "../../piggy-mobile-full/src/lib/shipmentTimelineDisplay";
import * as shipmentStatus from "../../piggy-mobile-full/src/lib/shipmentStatus";
import * as photoDisplay from "../../piggy-mobile-full/src/shipping/packagePhotoDisplay";
import * as brandVisuals from "../../piggy-mobile-full/src/branding/brandVisuals";
import * as nativeTheme from "../../piggy-mobile-full/src/ui/piggy";
import { formatShipmentInstant } from "../../piggy-mobile-full/src/shared/shipmentFreshness";
import { savedMoney } from "../../piggy-mobile-full/src/calculator/customerFeeSummary";
import * as listReadSafety from "../../piggy-mobile-full/src/shipping/listReadSafety";
const noDb = vi.hoisted(() => ({ getDb: () => { throw new Error("NO_DB"); } })); vi.mock("./db", () => noDb); vi.mock("./db.ts", () => noDb);
type Props = { children?: unknown; onPress?: () => unknown; onChangeText?: (value: string) => void; accessibilityLabel?: string; label?: string; disabled?: boolean; [key: string]: unknown };
type Node = { type: unknown; props: Props };
function load(path: string, dependencies: Record<string, unknown>, suffix = "") {
  const module = { exports: {} as Record<string, unknown> };
  const output = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  runInNewContext(output + suffix, { Error, console, module, exports: module.exports, Date, setTimeout, clearTimeout, require: (name: string) => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    if (path === "/home/ubuntu/piggy-mobile-full/app/shipments.tsx" && name === "@/src/ui/PiggyAccordion") return load("/home/ubuntu/piggy-mobile-full/src/ui/PiggyAccordion.tsx", { react: dependencies.react, "react/jsx-runtime": dependencies["react/jsx-runtime"], "react-native": dependencies["react-native"], "@expo/vector-icons": dependencies["@expo/vector-icons"], "./piggy": nativeTheme });
    throw new Error(`UNMOCKED:${name}`);
  } });
  return module.exports;
}
const jsx = { jsx: (type: unknown, props: Props): Node => ({ type, props }), jsxs: (type: unknown, props: Props): Node => ({ type, props }) };
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== "object" || !("props" in value)) return [];
  const node = value as Node; return [node, ...nodes(node.props.children)];
}
function text(value: unknown): string { if (Array.isArray(value)) return value.map(text).join(""); if (value && typeof value === "object" && "props" in value) return text((value as Node).props.children); return typeof value === "string" || typeof value === "number" ? String(value) : ""; }
const pending = { mode: "sea_express", settlementVersion: 398, measurementStatus: "packing_required", requiresFinalPackingMeasurement: true, finalTotal: null, seaSettlementContext: { sources: [1, 2].map(packageId => ({ packageId, sourceBoxNumber: 1, category: "sea", weight: 4, productName: `來源${packageId}`, trackingNumber: "source" })) } };
async function adminHarness() {
  let values: unknown[] = []; let cursor = 0; let access = "LOCAL_FAKE_ACCESS";
  const alerts: Array<{ title: string; choices: Array<{ text: string; onPress?: () => Promise<void> }> }> = [];
  const api = vi.fn(async (_input: packing.ConfirmPackingInput) => ({ shipmentId: 398, revision: 2 })); const reload = vi.fn(async () => undefined);
  const react = { useState: (initial: unknown) => { const index = cursor++; if (!(index in values)) values[index] = initial; return [values[index], (next: unknown) => { values[index] = typeof next === "function" ? (next as (value: unknown) => unknown)(values[index]) : next; }]; }, useRef: (initial: unknown) => { const index = cursor++; if (!(index in values)) values[index] = { current: initial }; return values[index]; } };
  const mod = load("/home/ubuntu/piggy-admin-mobile/src/admin/SeaExpressPackingForm.tsx", { react, "react/jsx-runtime": jsx, "react-native": { View: "View", Text: "Text", TextInput: "TextInput", Pressable: "Pressable", Alert: { alert: (title: string, _message: string, choices: typeof alerts[number]["choices"]) => alerts.push({ title, choices }) } }, "../shared/seaExpressPacking": packing, "./adminApi": { adminApi: { confirmSeaExpressPacking: api } }, "./AdminShell": { adminStyles: {} }, "@/src/auth/tokenStore": { tokenStore: { access: async () => access } } });
  const Form = mod.SeaExpressPackingForm as (props: unknown) => unknown;
  const render = () => { cursor = 0; return Form({ shipmentId: 398, revision: 1, warehouseId: 3, breakdown: pending, onConfirmed: reload }); };
  const button = (label: string) => { const node = nodes(render()).find(node => node.type === "Pressable" && text(node).includes(label)); if (!node?.props.onPress) throw new Error(`BUTTON:${label}`); return node.props.onPress; };
  const fill = () => { for (const [key, value] of [["length", "30"], ["width", "30"], ["height", "30"], ["weight", "8"]]) { const node = nodes(render()).find(node => node.props.accessibilityLabel === `終包 1 ${key}`); node?.props.onChangeText?.(value); } for (const id of [1, 2]) button(`來源 #${id} 箱1`)(); const note = nodes(render()).filter(node => node.type === "TextInput" && !node.props.accessibilityLabel).at(-1); note?.props.onChangeText?.("本機倉庫實測"); };
  return { render, button, fill, alerts, api, reload, changeAccount: () => { access = "CHANGED"; } };
}
describe("V398 actual controlled native packing form, no providers", () => {
  it("empty terminal measurements fail before confirmation or API", async () => { const h = await adminHarness(); await h.button("核對並確認倉庫海快終包")(); await Promise.resolve(); expect(h.api).not.toHaveBeenCalled(); expect(h.alerts).toHaveLength(0); expect(text(h.render())).toContain("核對"); });
  it("4+4 final8 confirms once with actual sources and revision, no source dimension autofill", async () => { const h = await adminHarness(); h.fill(); h.button("核對並確認倉庫海快終包")(); await vi.waitFor(() => expect(h.alerts, text(h.render())).toHaveLength(1)); expect(h.api).not.toHaveBeenCalled(); await h.alerts[0].choices.find(choice => choice.text === "確認量測")?.onPress?.(); expect(h.api).toHaveBeenCalledOnce(); expect(h.api.mock.calls[0][0]).toMatchObject({ shipmentId: 398, expectedRevision: 1, warehouseId: 3, packedUnits: [{ length: 30, width: 30, height: 30, weight: 8, sources: [{ packageId: 1, sourceBoxNumber: 1 }, { packageId: 2, sourceBoxNumber: 1 }] }] }); expect(h.reload).toHaveBeenCalledOnce(); });
  it("account switch during confirmation blocks mutation", async () => { const h = await adminHarness(); h.fill(); h.button("核對並確認倉庫海快終包")(); await vi.waitFor(() => expect(h.alerts, text(h.render())).toHaveLength(1)); h.changeAccount(); await h.alerts[0].choices.find(choice => choice.text === "確認量測")?.onPress?.(); expect(h.api).not.toHaveBeenCalled(); expect(text(h.render())).toContain("帳號已變更"); });
});
function publicCard(breakdown: unknown, totalCost: number | null) {
  const native = { View: "View", Text: "Text", Image: "Image", Modal: "Modal", Pressable: "Pressable", ActivityIndicator: "ActivityIndicator", FlatList: "FlatList", ScrollView: "ScrollView", RefreshControl: "RefreshControl", StyleSheet: { create: (value: unknown) => value } };
  // This fixture exercises only ShipmentCard payment controls, not child photo actions.
  // No member auth is mounted here: preserve unauthenticated truth and host the lightbox.
  const notifications = { useNotifications: () => ({ scope: 0, authenticated: false, isCurrent: async () => false }) };
  const photos = load("/home/ubuntu/piggy-mobile-full/src/ui/PackagePhoto.tsx", {
    react: {}, "react/jsx-runtime": jsx, "react-native": native,
    "@/src/branding/brandVisuals": brandVisuals, "@/src/shipping/packagePhotoDisplay": photoDisplay,
    "@/src/notifications/NotificationProvider": notifications,
    "@/src/ui/PackageImageLightbox": { PackageImageLightbox: "PackageImageLightbox" },
  });
  // ShipmentsScreen owns these new list/auth dependencies; the real card and sea guard remain unchanged.
  const mod = load("/home/ubuntu/piggy-mobile-full/app/shipments.tsx", { react: {}, "react/jsx-runtime": jsx, "react-native": native, "expo-router": {}, "expo-clipboard": {}, "expo-image-picker": {}, "@/src/api/client": {}, "@/src/calculator/seaExpressShipment": shipmentReader, "@/src/lib/shipmentStatus": shipmentStatus, "@expo/vector-icons": { Ionicons: "Ionicons" }, "@/src/lib/shipmentTimelineDisplay": shipmentDisplay, "@/src/ui/PackagePhoto": photos, "@/src/notifications/NotificationProvider": notifications, "@/src/shipping/listReadSafety": listReadSafety, "@/src/shared/shipmentFreshness": { formatShipmentInstant }, "@/src/calculator/MLFeeSummary": load("/home/ubuntu/piggy-mobile-full/src/calculator/MLFeeSummary.tsx", { "react/jsx-runtime": jsx, "react-native": native, "../ui/PiggyScreen": { PiggyNotice: "PiggyNotice" }, "./customerFeeSummary": { savedMoney }, "../shared/shipmentFreshness": { formatShipmentInstant } }), "@/src/shipping/mlListHelpers": { validateMLPage: () => { throw new Error("UNMOUNTED_SCREEN_LIST"); } }, "@/src/shipping/mlListAnchor": { useMLListAnchor: () => { throw new Error("UNMOUNTED_SCREEN_ANCHOR"); }, mlPageClamp: () => { throw new Error("UNMOUNTED_SCREEN_PAGE"); } }, "@/src/api/m0Session": { m0SessionEpoch: () => 0, subscribeM0Session: () => { throw new Error("UNMOUNTED_SCREEN_SESSION"); } }, "@/src/shipping/MLPaymentProof": { MLPaymentProof: () => { throw new Error("UNMOUNTED_SCREEN_PROOF"); } }, "@/src/ui/PiggyScreen": Object.fromEntries(["PiggyBackLink", "PiggyBrandHeader", "PiggyButton", "PiggyCard", "PiggyNotice", "PiggyPageTitle", "PiggySafeArea"].map(key => [key, key])), "@/src/ui/piggy": { piggy: { color: {}, radius: {}, space: {} } } }, "\nmodule.exports.Card = ShipmentCard;");
  return (mod.Card as (props: unknown) => unknown)({ item: { id: 398, shipmentNo: "S398", status: "PENDING_PAYMENT", paymentMethod: "TRANSFER", totalCost, customerFeeSummary: { currency: "TWD", phase: totalCost === null ? "packing_required" : "recorded", total: totalCost, rows: [], notice: "保存費用", reconciliation: "incomplete" }, breakdownJson: breakdown }, bankInfo: { bankName: "OFFLINEBANK", account: "LOCALACCOUNT" }, copied: false, selectable: true });
}
describe("V398 actual native public shipment card", () => {
  it("pending final pack has neither bank nor proof nor fake zero; cancellation remains", () => { const card = publicCard(pending, null); expect(text(card)).toContain("尚無報價"); expect(text(card)).not.toContain("LOCALACCOUNT"); expect(text(card)).not.toContain("NT$ 0"); const labels = nodes(card).map(node => node.props.label); expect(labels).not.toContain("查看並確認付款憑證資格"); expect(labels).toContain("取消集運單"); });
  it("nonexpress legacy bank/proof untouched", () => { const card = publicCard({}, 888); expect(text(card)).toContain("LOCALACCOUNT"); expect(text(card)).toContain("NT$ 888"); expect(nodes(card).map(node => node.props.label)).toContain("查看並確認付款憑證資格"); });
  it("measured historical snapshot permits original payment without repricing", () => { const line = express.calculateSeaExpressPackedUnit({ packingUnit: "final_packed_unit", measurementStatus: "measured", weight: 8, length: 30, width: 30, height: 30 }, express.DEFAULT_SEA_EXPRESS_RULES, 52); const card = publicCard({ ...pending, measurementStatus: "measured", requiresFinalPackingMeasurement: false, finalTotal: 999, packages: [line] }, 999); expect(text(card)).toContain("NT$ 999"); expect(text(card)).toContain("LOCALACCOUNT"); });
});
