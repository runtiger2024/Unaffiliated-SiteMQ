import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { Socket } from "node:net";
import { webcrypto } from "node:crypto";
import { getWebSession, resetWebSession } from "../client/src/lib/v402W0/session";
import { AdminShipmentRefundContent, type AdminShipmentRefundAPI } from "../client/src/components/shipmentActions/AdminShipmentRefundPanel";
import type { AdminShipmentRefundView } from "../shared/shipmentRefund";
vi.mock("../client/src/lib/trpc", () => ({ trpc: {} }));

// Actual ReactDOM/hooks with the same inert host seam as the existing cash DOM
// suite. This checks events/state, not browser layout or an actual bank/card.
class HostNode extends EventTarget {
  parentNode: HostNode | null = null;
  childNodes: HostNode[] = [];
  ownerDocument!: HostDocument;
  constructor(public nodeType: number, public nodeName: string, public nodeValue: string | null = null) { super(); }
  appendChild(node: HostNode) { node.parentNode?.removeChild(node); this.childNodes.push(node); node.parentNode = this; return node; }
  insertBefore(node: HostNode, before: HostNode | null) { if (!before) return this.appendChild(node); node.parentNode?.removeChild(node); this.childNodes.splice(this.childNodes.indexOf(before), 0, node); node.parentNode = this; return node; }
  removeChild(node: HostNode) { this.childNodes.splice(this.childNodes.indexOf(node), 1); node.parentNode = null; return node; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild(): HostNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): HostNode | null { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? (this.nodeValue ?? "") : this.childNodes.map(n => n.textContent).join(""); }
  set textContent(value: string) { this.childNodes = []; if (value) { const n = new HostNode(3, "#text", value); n.ownerDocument = this.ownerDocument; this.appendChild(n); } }
  contains(node: HostNode): boolean { return node === this || this.childNodes.some(n => n.contains(node)); }
}
class HostElement extends HostNode {
  attributes = new Map<string, string>();
  style = { setProperty() {} }; value = ""; checked = false; disabled = false; multiple = false; type = "";
  namespaceURI = "http://www.w3.org/1999/xhtml";
  constructor(public tagName: string) { super(1, tagName.toUpperCase()); this.tagName = tagName.toUpperCase(); }
  setAttribute(key: string, value: string) { this.attributes.set(key, String(value)); if (key === "disabled") this.disabled = true; }
  getAttribute(key: string) { return this.attributes.get(key) ?? null; }
  removeAttribute(key: string) { this.attributes.delete(key); if (key === "disabled") this.disabled = false; }
  focus() {}
}
class HostDocument extends HostNode {
  documentElement: HostElement; body: HostElement; activeElement: HostElement; defaultView: unknown;
  constructor() { super(9, "#document"); this.ownerDocument = this; this.documentElement = this.createElement("html"); this.body = this.createElement("body"); this.activeElement = this.body; }
  createElement(name: string) { const e = new HostElement(name); e.ownerDocument = this; return e; }
  createElementNS(_namespace: string, name: string) { return this.createElement(name); }
  createTextNode(value: string) { const e = new HostNode(3, "#text", value); e.ownerDocument = this; return e; }
}
let root: Root, container: HostElement, api: AdminShipmentRefundAPI;
let stored: Map<string, string>, rejectStorage = false;
const changed = vi.fn();
const view = (patch: Partial<AdminShipmentRefundView> = {}): AdminShipmentRefundView => ({ shipmentId: 693, shipmentNo: "LH-SYNTHETIC-693", revision: 15, paymentId: 208, gateway: "newebpay", paidAmount: "2060.00", refundedAmount: "0.00", remainingAmount: "2060.00", state: "NOT_REQUESTED", canRefund: true, canCheck: false, blockReason: null, operationKey: null, methodLabel: "藍新信用卡", ...patch });
function nodes(n: HostNode = container): HostElement[] { return [...(n instanceof HostElement ? [n] : []), ...n.childNodes.flatMap(nodes)]; }
function props(e: HostElement): any { return Reflect.get(e, Object.keys(e).find(k => k.startsWith("__reactProps$"))!); }
function button(text: string) { const e = nodes().find(n => n.tagName === "BUTTON" && n.textContent.includes(text)); if (!e) throw Error("BUTTON_NOT_FOUND:" + text + ":" + container.textContent); return e; }
async function invoke(e: HostElement, event: string, value: unknown = {}) { if (e.disabled || props(e).disabled) throw Error("DISABLED"); await act(async () => { props(e)[event](value); await Promise.resolve(); }); }
const click = (text: string) => invoke(button(text), "onClick");
async function consent() { const e = nodes().find(n => n.tagName === "INPUT" && props(n).type === "checkbox"); if (!e) throw Error("CHECKBOX_NOT_FOUND"); await invoke(e, "onChange", { target: { checked: true } }); }
async function mount() { await act(async () => root.render(<AdminShipmentRefundContent shipmentId={693} scope={getWebSession()} api={api} onChanged={changed} />)); }
async function prepare() { await mount(); await click("辦理原路刷退"); await consent(); }
function deferred<T>() { let resolve!: (v: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }

beforeEach(async () => {
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => { throw Error("NO_NETWORK"); });
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("NO_FETCH"); }));
  const document = new HostDocument();
  stored = new Map(); rejectStorage = false;
  const window = { document, Node: HostNode, Element: HostElement, HTMLElement: HostElement, HTMLIFrameElement: class extends HostElement {}, addEventListener() {}, removeEventListener() {}, localStorage: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => { if (rejectStorage) throw Error("STORAGE_FAILED"); stored.set(k, v); }, removeItem: (k: string) => stored.delete(k) } };
  document.defaultView = window;
  vi.stubGlobal("window", window); vi.stubGlobal("document", document); vi.stubGlobal("HTMLElement", HostElement); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("crypto", webcrypto);
  await resetWebSession(1); container = document.createElement("div"); root = createRoot(container as unknown as Element);
  api = { status: vi.fn(async () => view()), refund: vi.fn(async input => view({ state: "PROCESSING", canRefund: false, canCheck: true, operationKey: input.operationKey })), check: vi.fn(async input => view({ state: "UNKNOWN", canRefund: false, canCheck: true, operationKey: input.operationKey ?? null })) };
  changed.mockClear();
});
afterEach(async () => { await act(async () => root.unmount()); expect(fetch).not.toHaveBeenCalled(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("original NewebPay refund explicit ReactDOM confirmation", () => {
  it("mount/read and opening quote do not refund, displays exact original amount", async () => { await mount(); expect(container.textContent).toContain("NT$ 2,060"); expect(container.textContent).toContain("尚未辦理刷退"); await click("辦理原路刷退"); expect(api.refund).not.toHaveBeenCalled(); expect(button("確認刷退").disabled).toBe(true); expect(api.status).toHaveBeenCalledTimes(2); });
  it("requires checkbox and sends original immutable quote once with persisted key", async () => { await prepare(); await click("確認刷退"); expect(api.refund).toHaveBeenCalledTimes(1); const input = vi.mocked(api.refund).mock.calls[0][0]; expect(input).toMatchObject({ shipmentId: 693, paymentId: 208, expectedRevision: 15, expectedRefundedAmount: "0.00", amount: "2060.00", confirmed: true }); expect(Array.from(stored.values())).toContain(input.operationKey); expect(container.textContent).toContain("刷退處理中"); expect(changed).toHaveBeenCalledTimes(1); });
  it("rejects double clicks while original dispatch pending", async () => { const d = deferred<AdminShipmentRefundView>(); vi.mocked(api.refund).mockReturnValue(d.promise); await prepare(); const e = button("確認刷退"); await act(async () => { props(e).onClick(); props(e).onClick(); }); expect(api.refund).toHaveBeenCalledTimes(1); await act(async () => d.resolve(view({ state: "PROCESSING", canRefund: false, canCheck: true }))); });
  it("return from preview does not send or persist a key", async () => { await mount(); await click("辦理原路刷退"); await click("返回，不送出"); expect(api.refund).not.toHaveBeenCalled(); expect(stored.size).toBe(0); });
  it("storage failure is zero dispatch", async () => { await prepare(); rejectStorage = true; await click("確認刷退"); expect(api.refund).not.toHaveBeenCalled(); expect(container.textContent).toContain("尚未送出"); });
  it("random id failure is zero dispatch and does not leave the form busy", async () => { await prepare(); vi.stubGlobal("crypto", { randomUUID() { throw Error("RANDOM_FAILED"); } }); await click("確認刷退"); expect(api.refund).not.toHaveBeenCalled(); expect(stored.size).toBe(0); expect(container.textContent).toContain("尚未送出"); expect(button("重新讀取退款進度").disabled).toBe(false); });
  it("ambiguous dispatch keeps same key and query uses it, never dispatches again", async () => { vi.mocked(api.refund).mockRejectedValue(Error("TIMEOUT")); await prepare(); await click("確認刷退"); const input = vi.mocked(api.refund).mock.calls[0][0]; expect(container.textContent).toContain("不要重新申請刷退"); await click("查詢原退款結果"); expect(api.check).toHaveBeenCalledWith({ shipmentId: 693, paymentId: 208, operationKey: input.operationKey }); expect(api.refund).toHaveBeenCalledTimes(1); expect(Array.from(stored.values())).toContain(input.operationKey); });
  it("refresh cannot unlock unresolved locally persisted request", async () => { vi.mocked(api.refund).mockRejectedValue(Error("TIMEOUT")); await prepare(); await click("確認刷退"); await click("重新讀取退款進度"); expect(button("辦理原路刷退").disabled).toBe(true); expect(api.refund).toHaveBeenCalledTimes(1); });
  it("matching completed original query clears key and shows confirmed refunded amount", async () => { await prepare(); await click("確認刷退"); const input = vi.mocked(api.refund).mock.calls[0][0]; vi.mocked(api.check).mockResolvedValue(view({ state: "REFUNDED", canRefund: false, canCheck: false, refundedAmount: "2060.00", remainingAmount: "0.00", operationKey: input.operationKey })); await click("查詢原退款結果"); expect(stored.size).toBe(0); expect(container.textContent).toContain("原路刷退已確認"); expect(api.refund).toHaveBeenCalledTimes(1); });
  it("wrong shipment response is refused before preview or mutation", async () => { vi.mocked(api.status).mockResolvedValue(view({ shipmentId: 694 })); await mount(); expect(container.textContent).toContain("與原單不符"); expect(api.refund).not.toHaveBeenCalled(); expect(nodes().some(n => n.tagName === "BUTTON" && n.textContent.includes("辦理原路刷退"))).toBe(false); });
  it("no refund button for unfinished invoice or unauthorized eligibility", async () => { vi.mocked(api.status).mockResolvedValue(view({ canRefund: false, state: "UNAVAILABLE", blockReason: "請先完成原票作廢" })); await mount(); expect(container.textContent).toContain("請先完成原票作廢"); expect(nodes().some(n => n.tagName === "BUTTON" && n.textContent.includes("辦理原路刷退"))).toBe(false); });
  it("session change during quote read discards late quote", async () => { await mount(); const d = deferred<AdminShipmentRefundView>(); vi.mocked(api.status).mockReturnValue(d.promise); await click("辦理原路刷退"); await act(async () => { await resetWebSession(2); d.resolve(view()); }); expect(nodes().some(n => n.tagName === "INPUT" && props(n).type === "checkbox")).toBe(false); expect(api.refund).not.toHaveBeenCalled(); });
  it("session changes after quote prevent its old confirmation from dispatching", async () => { await prepare(); await act(async () => resetWebSession(2)); await click("確認刷退"); expect(api.refund).not.toHaveBeenCalled(); });
  it("reloaded unresolved key offers original query only", async () => { stored.set("runpiggy:shipment-actions:v1:admin-refund:1:693", "web_previous_original_refund_001"); await mount(); expect(button("辦理原路刷退").disabled).toBe(true); await click("查詢原退款結果"); expect(api.check).toHaveBeenCalledWith({ shipmentId: 693, paymentId: 208, operationKey: "web_previous_original_refund_001" }); expect(api.refund).not.toHaveBeenCalled(); });
  it("failed status read remains retryable as read only", async () => { vi.mocked(api.status).mockRejectedValueOnce(Error("NETWORK")); await mount(); expect(container.textContent).toContain("暫時無法核對"); await click("重新讀取退款進度"); expect(container.textContent).toContain("尚未辦理刷退"); expect(api.refund).not.toHaveBeenCalled(); });
});
