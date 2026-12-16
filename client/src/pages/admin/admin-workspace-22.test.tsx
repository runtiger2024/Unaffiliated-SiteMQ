import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";

const io = vi.hoisted(() => ({
  role: "admin",
  grants: ["mall_orders", "shipments", "invoices", "mall_costs"] as string[],
  permissionError: null as Error | null,
  permissionLoading: false,
  list: vi.fn(), detail: vi.fn(), costs: vi.fn(), export: vi.fn(),
}));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ client: { admin: { reconciliation: {
    list: { query: io.list }, detail: { query: io.detail },
    costs: { query: io.costs }, export: { query: io.export },
  } } } }),
  adminRoles: { myPermissions: { useQuery: () => ({
    data: io.grants, isLoading: io.permissionLoading, error: io.permissionError, refetch: vi.fn(),
  }) } },
} }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: 22, role: io.role } }) }));
vi.mock("@/components/UiText", () => ({ UiText: ({ fallback }: { fallback: string }) => fallback }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
import ReconciliationPage, { ReconciliationContent } from "./v394/WMReconciliation";
import { resetWebSession } from "@/lib/v402W0/session";

// Minimal inert DOM host for the installed ReactDOM reconciler, not a browser.
// The page, shared sections, guarded read hook and React state are real; all API reads are synthetic.
class TestNode extends EventTarget {
  parentNode: TestNode | null = null;
  childNodes: TestNode[] = [];
  ownerDocument!: TestDocument;
  constructor(public nodeType: number, public nodeName: string, public nodeValue: string | null = null) { super(); }
  appendChild(node: TestNode) { node.parentNode?.removeChild(node); this.childNodes.push(node); node.parentNode = this; return node; }
  insertBefore(node: TestNode, before: TestNode | null) {
    if (!before) return this.appendChild(node);
    node.parentNode?.removeChild(node); this.childNodes.splice(this.childNodes.indexOf(before), 0, node); node.parentNode = this; return node;
  }
  removeChild(node: TestNode) { this.childNodes.splice(this.childNodes.indexOf(node), 1); node.parentNode = null; return node; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild(): TestNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): TestNode | null { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue ?? "" : this.childNodes.map(n => n.textContent).join(""); }
  set textContent(value: string) {
    this.childNodes = [];
    if (value) { const node = new TestNode(3, "#text", value); node.ownerDocument = this.ownerDocument; this.appendChild(node); }
  }
  contains(node: TestNode): boolean { return node === this || this.childNodes.some(n => n.contains(node)); }
}
class TestElement extends TestNode {
  attributes = new Map<string, string>();
  style = { setProperty() {} };
  value = ""; checked = false; disabled = false; multiple = false; type = "";
  selected = false;
  namespaceURI = "http://www.w3.org/1999/xhtml";
  click = vi.fn();
  constructor(public tagName: string) { super(1, tagName.toUpperCase()); this.tagName = tagName.toUpperCase(); }
  setAttribute(key: string, value: string) { this.attributes.set(key, String(value)); }
  getAttribute(key: string) { return this.attributes.get(key) ?? null; }
  removeAttribute(key: string) { this.attributes.delete(key); }
  get options() { return this.childNodes.filter(n => n instanceof TestElement && n.tagName === "OPTION"); }
  focus() {}
}
class TestDocument extends TestNode {
  documentElement: TestElement; body: TestElement; activeElement: TestElement; defaultView: unknown;
  constructor() { super(9, "#document"); this.ownerDocument = this; this.documentElement = this.createElement("html"); this.body = this.createElement("body"); this.activeElement = this.body; }
  createElement(name: string) { const el = new TestElement(name); el.ownerDocument = this; return el; }
  createElementNS(_namespace: string, name: string) { return this.createElement(name); }
  createTextNode(value: string) { const n = new TestNode(3, "#text", value); n.ownerDocument = this; return n; }
}
let root: Root;
let container: TestElement;
let confirm: ReturnType<typeof vi.fn>;
function nodes(parent: TestNode = container): TestElement[] {
  return parent.childNodes.flatMap(n => [...(n instanceof TestElement ? [n] : []), ...nodes(n)]);
}
function props(el: TestElement): Record<string, any> {
  const key = Object.keys(el).find(k => k.startsWith("__reactProps$"));
  if (!key) throw new Error("NOT_A_REACT_HOST");
  return (el as any)[key];
}
function isVisible(el: TestElement): boolean {
  return !el.attributes.has("hidden") && !el.attributes.has("inert") && (!(el.parentNode instanceof TestElement) || isVisible(el.parentNode));
}
function visibleText() { return nodes().filter(n => isVisible(n)).filter(n => n.childNodes.every(c => !(c instanceof TestElement))).map(n => n.textContent).join(" "); }
async function invoke(el: TestElement, handler: string, event: unknown = {}) {
  if (el.disabled || props(el).disabled) throw new Error("DISABLED_CONTROL");
  if (typeof props(el)[handler] !== "function") throw new Error(`MISSING_${handler}`);
  await act(async () => { await props(el)[handler](event); });
}
async function click(label: string) {
  const button = nodes().find(n => n.tagName === "BUTTON" && isVisible(n) && n.textContent === label);
  if (!button) throw new Error(`BUTTON_NOT_FOUND:${label}`);
  await invoke(button, "onClick");
}
async function field(label: string, value: string) {
  const el = nodes().find(n => n.getAttribute("aria-label") === label && ["INPUT", "SELECT"].includes(n.tagName));
  if (!el) throw new Error(`FIELD_NOT_FOUND:${label}`);
  await invoke(el, "onChange", { target: { value } });
}
async function submit() {
  const form = nodes().find(n => n.tagName === "FORM" && isVisible(n));
  if (!form) throw new Error("FORM_NOT_FOUND");
  await invoke(form, "onSubmit", { preventDefault() {} });
}
async function mount(page = false) { await act(async () => { root.render(page ? <ReconciliationPage /> : <ReconciliationContent />); }); }
const entity = (type = "MALL", id = 22) => ({
  entityType: type, entityId: id, number: type === "MALL" ? `MALL-QA-${id}` : `SHIP-QA-${id}`,
  createdAt: "2026-12-16T01:00:00Z", payableAmount: null, amountStatus: "UNKNOWN", paymentStatus: null, invoiceStatus: null,
  ...(type === "MALL" ? { relatedShipmentNumbers: ["SHIP-LINK-QA"] } : {}),
});

beforeEach(async () => {
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => { throw new Error("NETWORK_FORBIDDEN"); });
  vi.spyOn(http, "request").mockImplementation(() => { throw new Error("HTTP_FORBIDDEN"); });
  vi.spyOn(https, "request").mockImplementation(() => { throw new Error("HTTPS_FORBIDDEN"); });
  vi.stubGlobal("fetch", () => { throw new Error("FETCH_FORBIDDEN"); });
  io.role = "admin"; io.grants = ["mall_orders", "shipments", "invoices", "mall_costs"];
  io.permissionError = null; io.permissionLoading = false;
  for (const fn of [io.list, io.detail, io.costs, io.export]) fn.mockReset();
  io.list.mockImplementation(async (filter: any) => ({ items: [entity(filter.scope)], total: 41, page: filter.page, limit: 20, hasMore: filter.page < 3 }));
  io.detail.mockImplementation(async (selection: any) => ({ ...entity(selection.entityType, selection.entityId),
    items: selection.entityType === "MALL" ? [{ id: 221, productName: "合成成交商品", skuCode: "QA-SKU-22", quantity: 2, lineTotal: null }] : [],
    payments: [{ id: 222, amount: null, status: "UNKNOWN", purpose: "BASE" }],
  }));
  io.costs.mockResolvedValue([{ itemId: 221, productCostCny: null, chinaFreightCny: null, reinforcementCny: null,
    taiwanFreightTwd: null, exchangeRate: null, rateSource: "合成參考來源", rateAsOf: "2026-12-15T01:00:00Z", updatedAt: "2026-12-16T01:00:00Z" }]);
  io.export.mockResolvedValue({ base64: "", filename: "synthetic.csv", count: 5001 });
  await resetWebSession(22);
  const document = new TestDocument();
  confirm = vi.fn(() => true);
  const window = { document, Node: TestNode, Element: TestElement, HTMLElement: TestElement,
    HTMLIFrameElement: class extends TestElement {}, addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({}), confirm };
  document.defaultView = window;
  vi.stubGlobal("window", window); vi.stubGlobal("document", document); vi.stubGlobal("HTMLElement", TestElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div"); root = createRoot(container as unknown as Element);
});
afterEach(async () => { await act(async () => root.unmount()); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("單元 22：真 ReactDOM 商城與物流唯讀對帳", () => {
  it("常用條件在表面，其他條件可展開，原查詢 schema 驗證後才套用", async () => {
    await mount();
    const other = nodes().find(n => n.tagName === "DETAILS" && n.textContent.includes("其他查詢條件"))!;
    expect(other.getAttribute("open")).toBeNull();
    const order = nodes().find(n => n.getAttribute("aria-label") === "訂單／集運編號")!;
    expect(other.contains(order)).toBe(false);
    expect(other.contains(nodes().find(n => n.getAttribute("aria-label") === "付款識別 ID")!)).toBe(true);
    const before = io.list.mock.calls.length;
    await field("付款識別 ID", "222"); await submit();
    expect(io.list).toHaveBeenCalledTimes(before);
    expect(container.textContent).toContain("請確認付款種類、日期起迄與查詢欄位。");
    await field("付款業務種類", "MALL"); await field("訂單／集運編號", "  MALL-QA  "); await submit();
    expect(io.list).toHaveBeenLastCalledWith({ scope: "MALL", page: 1, limit: 20, orderNo: "MALL-QA", paymentBusiness: "MALL", paymentId: 222 });
  });

  it("點筆進整頁摘要，清單保持掛載且 hidden/inert，返回保留草稿、已套用條件與頁次且無閱讀確認", async () => {
    await mount();
    await field("訂單／集運編號", "MALL-QA"); await submit(); await click("下一頁");
    await field("成交品名", "尚未套用的搜尋草稿");
    const list = nodes().find(n => n.getAttribute("aria-label") === "對帳搜尋與清單")!;
    const input = nodes().find(n => n.getAttribute("aria-label") === "成交品名")!;
    const calls = io.list.mock.calls.length;
    await click("查看唯讀明細");
    expect(nodes().find(n => n.getAttribute("aria-label") === "對帳搜尋與清單")).toBe(list);
    expect(list.attributes.has("hidden")).toBe(true); expect(list.attributes.has("inert")).toBe(true);
    expect(nodes().some(n => n.attributes.has("data-admin-record"))).toBe(true);
    expect(io.detail).toHaveBeenLastCalledWith({ entityType: "MALL", entityId: 22 });
    expect(visibleText()).toContain("本單應付"); expect(visibleText()).not.toContain("合成成交商品");
    expect(io.costs).not.toHaveBeenCalled();
    await click("返回對帳清單");
    expect(isVisible(list)).toBe(true); expect(nodes().find(n => n.getAttribute("aria-label") === "成交品名")).toBe(input);
    expect(input.value).toBe("尚未套用的搜尋草稿"); expect(visibleText()).toContain("第 2 頁");
    expect(io.list).toHaveBeenCalledTimes(calls); expect(confirm).not.toHaveBeenCalled();
  });

  it("只顯示選中的對帳內容，切換不卸載其他明細，成本僅在有權限並選取後讀取", async () => {
    await mount(); await click("查看唯讀明細");
    const items = nodes().find(n => n.getAttribute("data-admin-work-panel") === "items")!;
    expect(items.attributes.has("hidden")).toBe(true); expect(items.attributes.has("inert")).toBe(true);
    await click("成交明細"); expect(isVisible(items)).toBe(true); expect(visibleText()).toContain("合成成交商品");
    expect(visibleText()).not.toContain("付款識別 MALL:222");
    await click("付款紀錄"); expect(items.attributes.has("hidden")).toBe(true);
    expect(visibleText()).toContain("付款識別 MALL:222"); expect(visibleText()).not.toContain("合成成交商品");
    expect(io.costs).not.toHaveBeenCalled();
    await click("商品規格參考成本"); expect(io.costs).toHaveBeenCalledOnce(); expect(io.costs).toHaveBeenCalledWith({ orderId: 22 });
    expect(visibleText()).toContain("非成交實際成本"); expect(visibleText()).toContain("合成參考來源");
    expect(visibleText()).toContain("匯率 未知"); expect(visibleText()).toContain("日期"); expect(visibleText()).toContain("資料更新");
    expect(visibleText()).not.toContain("CNY 0");
    await click("對帳摘要"); await click("商品規格參考成本");
    expect(io.costs).toHaveBeenCalledOnce(); expect(nodes().find(n => n.getAttribute("data-admin-work-panel") === "items")).toBe(items);
    const labels = nodes().filter(n => n.tagName === "BUTTON" && isVisible(n)).map(n => n.textContent);
    expect(labels).not.toContain("核款"); expect(labels).not.toContain("退款"); expect(labels).not.toContain("調價");
    expect(io.export).not.toHaveBeenCalled(); expect(confirm).not.toHaveBeenCalled();
  });

  it("切換物流清除原篩選與選件，使用原物流 query；物流不出現商城成本", async () => {
    await mount(); await field("訂單／集運編號", "OLD-MALL"); await submit(); await click("下一頁");
    await click("查看唯讀明細"); await click("商品規格參考成本"); await click("返回對帳清單");
    await click("物流");
    expect(io.list).toHaveBeenLastCalledWith({ scope: "SHIPMENT", page: 1, limit: 20 });
    expect(nodes().find(n => n.getAttribute("aria-label") === "訂單／集運編號")!.value).toBe("");
    expect(visibleText()).toContain("SHIP-QA-22"); expect(visibleText()).not.toContain("MALL-QA-22");
    await click("查看唯讀明細"); expect(io.detail).toHaveBeenLastCalledWith({ entityType: "SHIPMENT", entityId: 22 });
    expect(nodes().filter(n => n.tagName === "BUTTON" && isVisible(n)).map(n => n.textContent)).not.toContain("商品規格參考成本");
    expect(io.costs).toHaveBeenCalledOnce(); await click("成交明細"); expect(visibleText()).toContain("不推算商城分攤費用");
  });

  it("最高管理身份未持獨立成本 grant 仍不提供成本 UI 或成本 query", async () => {
    io.grants = ["mall_orders", "shipments"]; await mount(); await click("查看唯讀明細");
    expect(nodes().some(n => n.getAttribute("data-admin-work-panel") === "costs")).toBe(false);
    expect(io.costs).not.toHaveBeenCalled(); await click("返回對帳清單");
    expect(container.textContent).not.toContain("明確包含目前 SKU 參考成本");
  });

  it("權限載入或錯誤 fail closed，不讀清單與明細", async () => {
    io.permissionLoading = true; await mount(); expect(io.list).not.toHaveBeenCalled();
    io.permissionLoading = false; io.permissionError = new Error("forbidden"); await mount();
    expect(io.list).not.toHaveBeenCalled(); expect(io.detail).not.toHaveBeenCalled(); expect(io.costs).not.toHaveBeenCalled();
  });

  it("匯出沿已套用 filter 而非搜尋草稿、保留成本選擇與 5000 上限；選頁不觸發匯出", async () => {
    await mount(); await field("訂單／集運編號", "SAVED"); await submit(); await click("下一頁");
    await field("訂單／集運編號", "UNAPPLIED");
    const checkbox = nodes().find(n => n.tagName === "INPUT" && props(n).type === "checkbox")!;
    await invoke(checkbox, "onChange", { target: { checked: true } });
    await click("查看唯讀明細"); await click("付款紀錄"); await click("返回對帳清單"); expect(io.export).not.toHaveBeenCalled();
    await click("匯出完整篩選 CSV（最多5000筆）");
    expect(io.export).toHaveBeenLastCalledWith({ filter: { scope: "MALL", page: 2, limit: 20, orderNo: "SAVED" }, includeCosts: true });
    expect(container.textContent).toContain("最多5000筆"); expect(container.textContent).toContain("匯出未完成");
  });

  it("未完成匯出使用原鎖，連按不新增讀取", async () => {
    let finish!: (value: unknown) => void;
    io.export.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    await mount();
    const button = nodes().find(n => n.tagName === "BUTTON" && n.textContent === "匯出完整篩選 CSV（最多5000筆）")!;
    const handler = props(button).onClick;
    await act(async () => { handler(); handler(); }); expect(io.export).toHaveBeenCalledOnce(); expect(props(button).disabled).toBe(true);
    await act(async () => { finish({ base64: "", filename: "synthetic.csv", count: 5001 }); });
    expect(props(button).disabled).toBe(false);
  });

  it("session epoch 改變清除原選件與私有資料，不保留前帳號明細", async () => {
    await mount(true); await click("查看唯讀明細"); await click("成交明細"); expect(visibleText()).toContain("合成成交商品");
    io.list.mockResolvedValue({ items: [], total: 0, page: 1, limit: 20, hasMore: false });
    await act(async () => { await resetWebSession(23); });
    expect(nodes().some(n => n.attributes.has("data-admin-record"))).toBe(false);
    expect(container.textContent).not.toContain("合成成交商品"); expect(container.textContent).toContain("沒有符合篩選的資料。");
  });
});
