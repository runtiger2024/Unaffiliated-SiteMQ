import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { REMOTE_DELIVERY_DISCLAIMER, type RemoteDeliveryConfig, type RemoteDeliveryOption } from "../shared/remoteDeliveryConfig";
import { CUSTOMER_DELIVERY_RELOAD_MESSAGE, customerDeliveryArea, customerDeliveryConfirmation, customerDeliveryLabel } from "../shared/remoteDeliveryCustomerCopy";
import { createBoundRequestGuard, publicRemoteOptions, readPublicRemoteConfig, remoteSelectionForQuote, resolveDeliveryDecision, usableAddressCallback } from "../client/src/lib/remoteDeliveryUi";
import { RemoteAreaBadge } from "../client/src/components/RemoteAreaBadge";
import { RemoteDeliveryControls } from "../client/src/components/RemoteDeliveryControls";
import { AddressInput } from "../client/src/components/AddressInput";

const mocks = vi.hoisted(() => ({
  result: null as unknown,
  detecting: false,
  error: false,
  invalidate: vi.fn(),
  onValueChange: undefined as undefined | ((id: string) => void),
  recordHooks: false,
  effects: [] as Array<() => void>,
  changes: [] as unknown[],
}));
vi.mock("@/lib/trpc", () => ({ trpc: { calculator: {
  getCities: { useQuery: () => ({ data: ["新北市"] }) },
  getDistricts: { useQuery: () => ({ data: [{ district: "三芝區", zipCode: "252" }] }) },
} } }));
vi.mock("@/hooks/useRemoteDeliveryDetection", () => ({ useRemoteDeliveryDetection: () => ({ result: mocks.result, detecting: mocks.detecting, error: mocks.error, invalidate: mocks.invalidate }) }));
// Render the complete option list, not just Radix's closed trigger/portal in SSR.
vi.mock("@/components/ui/select", () => ({
  Select: ({ children, onValueChange }: { children: ReactNode; onValueChange?: (id: string) => void }) => { mocks.onValueChange = onValueChange; return createElement("div", null, children); },
  SelectContent: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  SelectItem: ({ children, value }: { children: ReactNode; value: string }) => createElement("div", { "data-option-id": value }, children),
  SelectTrigger: ({ children, ...props }: { children: ReactNode }) => createElement("button", props, children),
  SelectValue: ({ placeholder }: { placeholder: string }) => createElement("span", null, placeholder),
}));
vi.mock("react", async importOriginal => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual,
    useState: (value: unknown) => mocks.recordHooks ? [value, (next: unknown) => mocks.changes.push(next)] : actual.useState(value),
    useRef: (value: unknown) => mocks.recordHooks ? { current: value } : actual.useRef(value),
    useId: () => mocks.recordHooks ? "recorded-address" : actual.useId(),
    useEffect: (effect: () => void, deps: unknown[]) => mocks.recordHooks ? mocks.effects.push(effect) : actual.useEffect(effect, deps),
  };
});

const dirty = "資料來源：依四張圖表／原圖／官方對照／中華郵政，營運確認，設定版本 revision V392 config_gap confirmed_only，未映射未查證";
function option(overrides: Partial<RemoteDeliveryOption> = {}): RemoteDeliveryOption {
  return { id: "rule:sanzhi", zoneId: "zone:2000", ruleId: "sanzhi", areaName: "新北市三芝區（依四張圖表）", label: dirty, note: dirty, fee: 2000, level: "remote_1", ...overrides };
}
function matched(overrides = {}) {
  return { isRemote: true, level: "remote_1" as const, fee: 2000, label: "每方NT$2,000起（依四張圖表）", reason: dirty, note: dirty, matchedCity: "新北市", matchedDistrict: "三芝區", confidence: "high" as const, matchMethod: "zipcode", resolutionStatus: "matched", requiresConfirmation: false, ...overrides };
}
const revision = "a".repeat(64);
const expectNoInternalCopy = (html: string) => {
  expect(html).not.toMatch(/四張|圖表|資料來源|官方對照|中華郵政|原圖|營運確認|設定版本|revision|V392|config_gap|confirmed_only|未映射|未查證|範圍說明/);
};
function controls(options: RemoteDeliveryOption[], manualId: string | null, automatic: unknown = matched()) {
  return renderToStaticMarkup(createElement(RemoteDeliveryControls, { id: "customer-region", options, manualId, onManualChange: vi.fn(), onRestoreAuto: vi.fn(), decision: resolveDeliveryDecision(options, manualId, automatic) }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("React", React);
  mocks.result = null; mocks.detecting = false; mocks.error = false;
  mocks.onValueChange = undefined; mocks.recordHooks = false; mocks.effects = []; mocks.changes = [];
});
afterEach(() => { mocks.recordHooks = false; vi.unstubAllGlobals(); });

describe("V393 客戶文案 helper 與展示決策", () => {
  it.each(["新北市三芝區", "新北市新店區安祥路", "陽明山（特定路段）", "花蓮全區", "一般地區（自行確認）"])("保留真實地名與客戶範圍：%s", area => {
    expect(customerDeliveryLabel(area)).toBe(area);
    expect(resolveDeliveryDecision([option({ areaName: area })], "rule:sanzhi", null)).toMatchObject({ status: "ready", fee: 2000, label: area, optionId: "rule:sanzhi" });
  });
  it("清除來源括號但保留地名，完全內部字串回退為派送地區", () => {
    expect(customerDeliveryLabel(option().areaName)).toBe("新北市三芝區");
    expect(customerDeliveryLabel(dirty)).toBe("派送地區");
    expect(customerDeliveryLabel(null)).toBe("派送地區");
    expect(customerDeliveryArea(matched())).toBe("新北市三芝區");
  });
  it("自動 ready 取真實地名而非原始費率 label，保留 status 與費率", () => {
    expect(resolveDeliveryDecision([option()], null, matched())).toEqual({ status: "ready", source: "automatic", fee: 2000, label: "新北市三芝區" });
  });
  it("自動地名 fallback 仍會過濾內部來源，保留 areaName 的道路範圍", () => {
    expect(resolveDeliveryDecision([option()], null, matched({ areaName: "新北市新店區安祥路（依原圖）" })).label).toBe("新北市新店區安祥路");
    expect(resolveDeliveryDecision([option()], null, matched({ matchedCity: null, matchedDistrict: null, label: dirty })).label).toBe("派送地區");
  });
  it("手選待客服確認不回顯 note，保留精確道路與確認義務", () => {
    const selected = option({ areaName: "新北市新店區安祥路（依原圖）", requiresConfirmation: true });
    const decision = resolveDeliveryDecision([selected], selected.id, matched({ fee: 0 }));
    expect(decision).toEqual({ status: "unknown", source: null, fee: null, label: customerDeliveryConfirmation("新北市新店區安祥路") });
    expectNoInternalCopy(decision.label);
    expect(remoteSelectionForQuote({ revision }, decision, "新北市新店區安祥路1號")).toBeUndefined();
  });
  it("失效手選維持 unknown 並請客戶重新確認，不能回退自動零價", () => {
    expect(resolveDeliveryDecision([option()], "removed", matched({ fee: 0 }))).toEqual({ status: "unknown", source: null, fee: null, label: CUSTOMER_DELIVERY_RELOAD_MESSAGE });
  });
  it.each([null, undefined, matched({ resolutionStatus: "unresolved", fee: 0 }), matched({ resolutionStatus: "ambiguous", fee: 0 }), matched({ resolutionStatus: "conflict", fee: 0 }), matched({ resolutionStatus: "config_gap", fee: 0 }), matched({ requiresConfirmation: true, fee: 0 }), matched({ fee: NaN }), matched({ fee: -1 }), matched({ resolutionStatus: undefined, confidence: "low", matchMethod: "none", fee: 0 })])("未知／無效自動資料不能變成可報價：%j", result => {
    const decision = resolveDeliveryDecision([option()], null, result);
    expect(decision).toEqual({ status: "unknown", source: null, fee: null, label: customerDeliveryConfirmation() });
    expect(remoteSelectionForQuote({ revision }, decision, "新北市三芝區1號")).toBeUndefined();
    expect(usableAddressCallback(result)).toBeNull();
  });
  it("缺設定時仍不可報价，即使自動匹配零費", () => {
    const decision = resolveDeliveryDecision([], null, matched({ fee: 0 }));
    expect(decision).toMatchObject({ status: "unknown", source: null, fee: null });
    expect(remoteSelectionForQuote({ revision }, decision, "新北市三芝區1號")).toBeUndefined();
  });
  it("純函式與 SSR 不修改原始 config、選項與偵測資料；callback 返回同一原物件", () => {
    const config: RemoteDeliveryConfig = { version: 2, warnings: [], zones: [{ id: "zone:2000", label: dirty, fee: 2000, level: "remote_1", zipCodes: ["252"], areas: ["新北市三芝區（依四張圖表）"] }] };
    const configBefore = structuredClone(config);
    const options = publicRemoteOptions(readPublicRemoteConfig({ remoteDeliveryConfig: config }));
    const originalOptions = structuredClone(options);
    const automatic = Object.freeze(matched());
    const originalAutomatic = structuredClone(automatic);
    const selected = options.find(item => item.fee === 2000)!;
    Object.freeze(selected);
    resolveDeliveryDecision(options, selected.id, automatic);
    resolveDeliveryDecision(options, null, automatic);
    controls(options, selected.id, automatic);
    renderToStaticMarkup(createElement(RemoteAreaBadge, automatic));
    expect(usableAddressCallback(automatic)).toBe(automatic);
    expect(automatic).toEqual(originalAutomatic);
    expect(options).toEqual(originalOptions);
    expect(config).toEqual(configBefore);
    expect(config.zones[0].label).toBe(dirty);
    expect(selected.label).toBe(originalOptions.find(item => item.id === selected.id)!.label);
  });
});

describe("V393 SSR 客戶派送費展示", () => {
  it("截圖原始費率 label 不 render；僅顯示一次每方起價與真實地區、全文免責", () => {
    const html = renderToStaticMarkup(createElement(RemoteAreaBadge, matched()));
    expect(html).toContain("偏遠地區派送費 NT$2,000／方起");
    expect(html.match(/NT\$2,000/g)).toHaveLength(1);
    expect(html).toContain("派送地區：新北市三芝區");
    expect(html).toContain(REMOTE_DELIVERY_DISCLAIMER);
    expect(html).not.toContain("/CBM");
    expect(html).not.toContain("每方NT$");
    expectNoInternalCopy(html);
  });
  it.each(["資料來源", "營運確認", "工程核對說明", "設定版本 revision V392", "郵碼涵蓋／未查證", "每方NT$2,000起（依四張圖表）"])("徽章完全不 render 原始 label／reason／note：%s", raw => {
    const html = renderToStaticMarkup(createElement(RemoteAreaBadge, matched({ label: raw, reason: raw, note: raw })));
    expect(html).not.toContain(raw);
    expect(html).toContain("NT$2,000／方起");
    expect(html).toContain("派送地區：新北市三芝區");
  });
  it("一般地區顯示無偏遠加收但仍保留全文免責", () => {
    const html = renderToStaticMarkup(createElement(RemoteAreaBadge, matched({ isRemote: false, level: "normal", fee: 0 })));
    expect(html).toContain("一般地區，無偏遠加收");
    expect(html).toContain(REMOTE_DELIVERY_DISCLAIMER);
    expect(html).not.toContain("NT$");
    expectNoInternalCopy(html);
  });
  it.each(["unresolved", "ambiguous", "conflict", "config_gap"])("徽章 %s 不顯示零費或原始原因，維持客服確認", resolutionStatus => {
    const html = renderToStaticMarkup(createElement(RemoteAreaBadge, { ...matched({ isRemote: false, level: "normal", fee: 0, resolutionStatus }), compact: true }));
    expect(html).toContain("派送費尚未確認");
    expect(html).toContain(customerDeliveryConfirmation());
    expect(html).toContain("派送地區：新北市三芝區");
    expect(html).toContain(REMOTE_DELIVERY_DISCLAIMER);
    expect(html).not.toContain("無偏遠加收");
    expect(html).not.toContain("NT$");
    expectNoInternalCopy(html);
  });
  it("手選列表與 ready 摘要均清理 areaName，不展示 selected.note 或 raw label", () => {
    const html = controls([option()], "rule:sanzhi");
    expect(html).toContain("新北市三芝區（NT$2,000/方起");
    expect(html).toContain("採用手動選擇：新北市三芝區");
    expect(html).toContain("參考派送費率 NT$2,000/方起");
    expect(html).toContain("手動選擇優先");
    expect(html).toContain("修改地址後仍保留");
    expect(html).toContain("恢復自動判別");
    expect(html).toContain(REMOTE_DELIVERY_DISCLAIMER);
    expectNoInternalCopy(html);
  });
  it("待確認細道路維持真實局部地名與客服義務，不顯示已採用費率", () => {
    const selected = option({ areaName: "新北市新店區安祥路（依原圖）", requiresConfirmation: true });
    const html = controls([selected], selected.id, matched({ fee: 0 }));
    expect(html).toContain("新北市新店區安祥路");
    expect(html).toContain("需客服確認");
    expect(html).toContain(customerDeliveryConfirmation("新北市新店區安祥路"));
    expect(html).not.toContain("採用手動選擇");
    expect(html).not.toContain("參考派送費率");
    expect(html).toContain(REMOTE_DELIVERY_DISCLAIMER);
    expectNoInternalCopy(html);
  });
  it("傳入 controls 的髒 ready label 亦不可繞過展示清理", () => {
    const html = renderToStaticMarkup(createElement(RemoteDeliveryControls, { id: "dirty-decision", options: [option()], manualId: "rule:sanzhi", onManualChange: vi.fn(), decision: { status: "ready", source: "manual", fee: 2000, optionId: "rule:sanzhi", label: dirty } }));
    expect(html).toContain("採用手動選擇：派送地區");
    expect(html).toContain("NT$2,000/方起");
    expectNoInternalCopy(html);
  });
  it.each([true, false])("AddressInput 判別失敗提示簡潔且保留全文免責（compact=%s）", compact => {
    mocks.error = true;
    const html = renderToStaticMarkup(createElement(AddressInput, { defaultAddress: "新北市三芝區1號", compact }));
    expect(html).toContain("暫時無法確認派送費，請重新輸入地址或聯絡客服。");
    expect(html).not.toContain("不是確認免收");
    expect(html).not.toContain("地址判別失敗");
    expect(html).toContain(REMOTE_DELIVERY_DISCLAIMER);
  });
  it("AddressInput 自動結果經徽章清理，但不重寫原始結果", () => {
    mocks.result = Object.freeze(matched());
    const html = renderToStaticMarkup(createElement(AddressInput, { defaultAddress: "新北市三芝區1號", compact: true }));
    expect(html).toContain("派送地區：新北市三芝區");
    expect(html).toContain("NT$2,000／方起");
    expectNoInternalCopy(html);
    expect((mocks.result as ReturnType<typeof matched>).label).toBe(matched().label);
  });
});

// Directly record production hook effects and exercise actual input handlers without a DOM.
function findElement(node: ReactNode, predicate: (element: React.ReactElement<any>) => boolean): React.ReactElement<any> | undefined {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<{ children?: ReactNode }>(child)) continue;
    if (predicate(child)) return child;
    const nested = findElement(child.props.children, predicate);
    if (nested) return nested;
  }
}
describe("V393 callback、手選 ID 與 revision 安全契約", () => {
  it("AddressInput callback 保留原物件與原始 label，不因文案修復改 DTO", () => {
    mocks.recordHooks = true;
    mocks.result = Object.freeze(matched());
    const callback = vi.fn();
    const addressChange = vi.fn();
    AddressInput({ defaultAddress: "新北市三芝區1號", compact: true, onRemoteDetected: callback, onAddressChange: addressChange });
    mocks.effects.forEach(effect => effect());
    expect(addressChange).toHaveBeenCalledWith("新北市三芝區1號");
    expect(callback).toHaveBeenCalledWith(mocks.result);
    expect(callback.mock.calls[0][0]).toBe(mocks.result);
    expect(callback.mock.calls[0][0].label).toBe("每方NT$2,000起（依四張圖表）");
  });
  it("AddressInput 編輯先同步 invalidate 與 callback(null)，再更新輸入", () => {
    mocks.recordHooks = true;
    mocks.result = Object.freeze(matched());
    const events: string[] = [];
    mocks.invalidate.mockImplementation(() => events.push("invalidate"));
    const callback = vi.fn((value: unknown) => events.push(value === null ? "null" : "result"));
    const tree = AddressInput({ defaultAddress: "新北市三芝區1號", compact: true, onRemoteDetected: callback });
    const input = findElement(tree, element => element.props.name === "address" && typeof element.props.onChange === "function")!;
    expect(input).toBeDefined();
    input.props.onChange({ target: { value: "新北市三芝區2號" } });
    expect(events).toEqual(["invalidate", "null"]);
    expect(callback).toHaveBeenCalledWith(null);
    expect(mocks.changes).toEqual(["新北市三芝區2號"]);
  });
  it("AddressInput 未知相容零費 callback 仍傳 null", () => {
    mocks.recordHooks = true;
    mocks.result = matched({ resolutionStatus: "config_gap", fee: 0 });
    const callback = vi.fn();
    AddressInput({ defaultAddress: "新北市三芝區1號", onRemoteDetected: callback });
    mocks.effects.forEach(effect => effect());
    expect(callback).toHaveBeenCalledWith(null);
  });
  it("清理後仍使用原 optionId、revision；Select callback 傳原 ID", () => {
    const selected = option();
    const callback = vi.fn();
    const decision = resolveDeliveryDecision([selected], selected.id, matched({ fee: 0 }));
    renderToStaticMarkup(createElement(RemoteDeliveryControls, { id: "contract", options: [selected], manualId: selected.id, onManualChange: callback, decision }));
    expect(mocks.onValueChange).toBe(callback);
    mocks.onValueChange!(selected.id);
    expect(callback).toHaveBeenCalledWith("rule:sanzhi");
    expect(remoteSelectionForQuote({ revision }, decision, "新北市三芝區1號")).toEqual({ source: "manual", optionId: selected.id, expectedRevision: revision });
  });
  it("明確一般手選0仍優先於自動付費，恢复后送完整地址与revision而非費率", () => {
    const normal = option({ id: "normal", zoneId: "normal", areaName: "一般地區（自行確認）", fee: 0, level: "normal" });
    const manual = resolveDeliveryDecision([normal], normal.id, matched());
    expect(manual).toMatchObject({ status: "ready", source: "manual", fee: 0, optionId: "normal" });
    expect(remoteSelectionForQuote({ revision }, manual)).toEqual({ source: "manual", optionId: "normal", expectedRevision: revision });
    const restored = resolveDeliveryDecision([normal], null, matched());
    expect(remoteSelectionForQuote({ revision }, restored, " 新北市三芝區1號 ")).toEqual({ source: "auto", address: "新北市三芝區1號", expectedRevision: revision });
  });
  it("無效 revision、缺 ID 或缺完整地址不能生成選擇請求", () => {
    const decision = resolveDeliveryDecision([option()], "rule:sanzhi", matched());
    expect(remoteSelectionForQuote(null, decision)).toBeUndefined();
    expect(remoteSelectionForQuote({ revision: "old" }, decision)).toBeUndefined();
    expect(remoteSelectionForQuote({ revision }, { status: "ready", source: "manual", fee: 2000, label: "三芝區" })).toBeUndefined();
    expect(remoteSelectionForQuote({ revision }, resolveDeliveryDecision([option()], null, matched()), " ")).toBeUndefined();
  });
  it("request guard 繼續拒絕 A→B→A 舊回應與失效 token", () => {
    const guard = createBoundRequestGuard("A");
    const old = guard.begin("A");
    guard.bind("B");
    const current = guard.begin("A");
    expect(guard.isCurrent(old)).toBe(false);
    expect(guard.isCurrent(current)).toBe(true);
    guard.invalidate();
    expect(guard.isCurrent(current)).toBe(false);
  });
});
