import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { Socket } from "node:net";
import { webcrypto } from "node:crypto";
import AdminPayments from "./AdminPayments";
import { getWebSession, resetWebSession } from "@/lib/v402W0/session";
import { AdminShipmentRefundContent, type AdminShipmentRefundAPI } from "@/components/shipmentActions/AdminShipmentRefundPanel";
import type { AdminShipmentRefundView } from "@shared/shipmentRefund";

const fixture = vi.hoisted(() => ({ client: {} as any }));
vi.mock("@/lib/trpc", () => ({ trpc: { useUtils: () => ({ client: fixture.client }) } }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/UiText", () => ({ UiText: ({ fallback }: { fallback: string }) => <>{fallback}</> }));
vi.mock("@/components/OperationFeedback", () => ({ ReadFreshness: () => <span>資料讀取時間</span> }));

// Inert host adapter for real ReactDOM commits, hooks and event handlers. No browser,
// simulated bank, production data, network or external DOM dependency is used.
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
  style = { setProperty() {} }; value = ""; checked = false; disabled = false; multiple = false; type = ""; selected = false;
  get options(): HostElement[] { return this.childNodes.flatMap(n => n instanceof HostElement ? n.tagName === "OPTION" ? [n] : n.options : []); }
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

let root: Root, container: HostElement, stored: Map<string, string>;
let api: AdminShipmentRefundAPI, listQuery: ReturnType<typeof vi.fn>, confirmLeave: ReturnType<typeof vi.fn>;
let rejectStorage = false;
const view = (patch: Partial<AdminShipmentRefundView> = {}): AdminShipmentRefundView => ({ shipmentId: 693, shipmentNo: "LH-SYNTHETIC-693", revision: 15, paymentId: 208, gateway: "newebpay", paidAmount: "2060.00", refundedAmount: "0.00", remainingAmount: "2060.00", state: "NOT_REQUESTED", canRefund: true, canCheck: false, blockReason: null, operationKey: null, methodLabel: "藍新信用卡", ...patch });
const payment = (patch: Record<string, unknown> = {}) => ({ id: 208, relatedId: 693, relatedType: "shipment", paymentMethod: "newebpay_credit", paymentGateway: "newebpay", status: "paid", userName: "合成會員", userMemberNo: "SYNTH-001", amount: "2060.00", refundAmount: "0.00", merchantTradeNo: "SYNTHETIC-PAY-208", createdAt: "2026-12-01T00:00:00.000Z", paymentDate: "2026-12-02T00:00:00.000Z", errorMessage: null, ...patch });
const keyName = "runpiggy:shipment-actions:v1:admin-refund:1:693";
function nodes(n: HostNode = container): HostElement[] { return [...(n instanceof HostElement ? [n] : []), ...n.childNodes.flatMap(nodes)]; }
function props(e: HostElement): any { return Reflect.get(e, Object.keys(e).find(k => k.startsWith("__reactProps$"))!); }
function visible(e: HostNode | null): boolean { return !e || (!(e instanceof HostElement) || (!props(e)?.hidden && !props(e)?.inert)) && visible(e.parentNode); }
function button(text: string, occurrence = 0) { const e = nodes().filter(n => n.tagName === "BUTTON" && n.textContent.includes(text) && visible(n))[occurrence]; if (!e) throw Error("BUTTON_NOT_FOUND:" + text + ":" + container.textContent); return e; }
async function invoke(e: HostElement, event: string, value: unknown = {}) { if (e.disabled || props(e).disabled) throw Error("DISABLED"); await act(async () => { props(e)[event](value); await Promise.resolve(); }); }
const click = (text: string, occurrence = 0) => invoke(button(text, occurrence), "onClick");
function field(label: string) { const e = nodes().find(n => ["INPUT", "SELECT"].includes(n.tagName) && props(n)["aria-label"] === label); if (!e) throw Error("INPUT_NOT_FOUND:" + label); return e; }
async function change(label: string, value: string) { await invoke(field(label), "onChange", { target: { value } }); }
async function consent() { const e = nodes().find(n => n.tagName === "INPUT" && props(n).type === "checkbox"); if (!e) throw Error("CHECKBOX_NOT_FOUND"); await invoke(e, "onChange", { target: { checked: true } }); return e; }
async function mountPage() { await act(async () => root.render(<AdminPayments />)); }
async function mountPanel() { await act(async () => root.render(<AdminShipmentRefundContent shipmentId={693} scope={getWebSession()} api={api} />)); }
async function open() { await mountPage(); await click("原單刷退／進度"); }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }

beforeEach(async () => {
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => { throw Error("NO_NETWORK"); });
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("NO_FETCH"); }));
  stored = new Map(); rejectStorage = false;
  const document = new HostDocument();
  confirmLeave = vi.fn(() => true);
  const window = { document, Node: HostNode, Element: HostElement, HTMLElement: HostElement, HTMLIFrameElement: class extends HostElement {}, addEventListener() {}, removeEventListener() {}, confirm: confirmLeave, localStorage: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => { if (rejectStorage) throw Error("STORAGE_FAILED"); stored.set(k, v); }, removeItem: (k: string) => stored.delete(k) } };
  document.defaultView = window;
  vi.stubGlobal("window", window); vi.stubGlobal("document", document); vi.stubGlobal("HTMLElement", HostElement); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("sessionStorage", { getItem: () => null, setItem() {}, removeItem() {} });
  await resetWebSession(1); container = document.createElement("div"); root = createRoot(container as unknown as Element);
  listQuery = vi.fn(async () => ({ data: [payment()], total: 80 }));
  api = { status: vi.fn(async () => view()), refund: vi.fn(async input => view({ state: "PROCESSING", canRefund: false, canCheck: true, operationKey: input.operationKey })), check: vi.fn(async input => view({ state: "UNKNOWN", canRefund: false, canCheck: true, operationKey: input.operationKey ?? null })) };
  fixture.client = { admin: { payments: { list: { query: listQuery }, shipmentRefundStatus: { query: api.status }, refundShipment: { mutate: api.refund }, checkShipmentRefund: { mutate: api.check } } } };
});
afterEach(async () => { await act(async () => root.unmount()); expect(fetch).not.toHaveBeenCalled(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("unit 17 payment record workspace with actual ReactDOM", () => {
  it("starts with the original payment list and unique proof-review link; no refund read or mutation", async () => {
    await mountPage();
    expect(nodes().some(n => n.attributes.has("data-admin-record"))).toBe(false);
    expect(api.status).not.toHaveBeenCalled(); expect(api.refund).not.toHaveBeenCalled(); expect(api.check).not.toHaveBeenCalled();
    expect(nodes().filter(n => n.tagName === "A" && props(n).href === "/admin/transfers")).toHaveLength(1);
    expect(nodes().some(n => n.tagName === "A" && props(n).href === "/admin/shipments?id=693")).toBe(true);
  });
  it("selects the exact payment, not all rows of the same shipment, and renders one separate whole-page refund panel", async () => {
    listQuery.mockResolvedValue({ data: [payment(), payment({ id: 209, merchantTradeNo: "SYNTHETIC-PAY-209" })], total: 80 });
    await mountPage(); await click("原單刷退／進度", 1);
    const record = nodes().find(n => n.attributes.has("data-admin-record"))!;
    expect(record.textContent).toContain("所選付款紀錄：209"); expect(record.textContent).toContain("SYNTHETIC-PAY-209");
    const panel = nodes().filter(n => props(n)?.["aria-label"] === "信用卡原路刷退"); expect(panel).toHaveLength(1); expect(record.contains(panel[0])).toBe(true);
    const list = nodes().find(n => props(n)?.["aria-label"] === "付款清單")!; expect(props(list).hidden).toBe(true); expect(props(list).inert).toBe(true); expect(list.contains(panel[0])).toBe(false);
    expect(api.status).toHaveBeenCalledTimes(1); expect(api.refund).not.toHaveBeenCalled(); expect(api.check).not.toHaveBeenCalled();
  });
  it("retains search draft, applied filters, dates and page on read-only return with no leave confirmation", async () => {
    await mountPage(); await change("搜尋付款紀錄", "SYNTH-001"); await click("搜尋");
    await change("付款狀態", "paid"); await change("付款類型", "shipment"); await change("開始日期", "2026-12-01"); await change("結束日期", "2026-12-16");
    await click("›"); await change("搜尋付款紀錄", "尚未送出的搜尋");
    const reads = listQuery.mock.calls.length; await click("原單刷退／進度"); await click("返回付款清單");
    expect(props(field("搜尋付款紀錄")).value).toBe("尚未送出的搜尋"); expect(props(field("付款狀態")).value).toBe("paid"); expect(props(field("付款類型")).value).toBe("shipment");
    expect(props(field("開始日期")).value).toBe("2026-12-01"); expect(props(field("結束日期")).value).toBe("2026-12-16");
    expect(container.textContent).toContain("第 2 / 4 頁"); expect(listQuery).toHaveBeenCalledTimes(reads);
    expect(listQuery.mock.calls.at(-1)?.[0]).toMatchObject({ page: 2, limit: 20, search: "SYNTH-001", status: "paid", relatedType: "shipment", startDate: "2026-12-01", endDate: "2026-12-16" });
    expect(confirmLeave).not.toHaveBeenCalled(); expect(api.refund).not.toHaveBeenCalled();
  });
  it("payment-data work selection keeps quote and consent mounted, hides/inerts the other work, and never submits", async () => {
    await open(); await click("辦理原路刷退"); const checkbox = await consent(); const reads = vi.mocked(api.status).mock.calls.length;
    await click("原付款資料");
    const refund = nodes().find(n => props(n)?.["data-admin-work-panel"] === "refund")!;
    expect(props(refund).hidden).toBe(true); expect(props(refund).inert).toBe(true);
    expect(button("返回付款清單").disabled).toBe(false);
    await click("原路刷退與結果"); expect(nodes().includes(checkbox)).toBe(true); expect(props(checkbox).checked).toBe(true);
    expect(button("確認刷退").disabled).toBe(false); expect(api.status).toHaveBeenCalledTimes(reads); expect(api.refund).not.toHaveBeenCalled(); expect(api.check).not.toHaveBeenCalled(); expect(stored.size).toBe(0);
  });
  it("warns only on preview leaving; rejected leave preserves quote, and preview cancel never sends", async () => {
    await open(); await click("辦理原路刷退"); confirmLeave.mockReturnValue(false); await click("返回付款清單");
    expect(confirmLeave).toHaveBeenCalledTimes(1); expect(button("確認刷退").disabled).toBe(true);
    await click("返回，不送出"); await click("返回付款清單"); expect(confirmLeave).toHaveBeenCalledTimes(1); expect(api.refund).not.toHaveBeenCalled(); expect(stored.size).toBe(0);
  });
  it("fixed confirmation sends original CAS and amount once; busy and unknown returns remain blocked across work switching", async () => {
    await open(); await click("辦理原路刷退"); await consent();
    const d = deferred<AdminShipmentRefundView>(); vi.mocked(api.refund).mockReturnValue(d.promise);
    const submit = button("確認刷退"); await act(async () => { props(submit).onClick({}); props(submit).onClick({}); });
    expect(api.refund).toHaveBeenCalledTimes(1); expect(button("返回付款清單").disabled).toBe(true);
    const input = vi.mocked(api.refund).mock.calls[0][0]; expect(input).toMatchObject({ shipmentId: 693, paymentId: 208, expectedRevision: 15, expectedRefundedAmount: "0.00", amount: "2060.00", confirmed: true }); expect(stored.get(keyName)).toBe(input.operationKey);
    await click("原付款資料"); await act(async () => d.resolve(view({ state: "UNKNOWN", canRefund: false, canCheck: true, operationKey: input.operationKey })));
    expect(button("返回付款清單").disabled).toBe(true); await click("原路刷退與結果");
    expect(nodes().some(n => n.tagName === "BUTTON" && visible(n) && n.textContent.includes("辦理原路刷退"))).toBe(false);
    await click("查詢原退款結果"); expect(api.check).toHaveBeenCalledWith({ shipmentId: 693, paymentId: 208, operationKey: input.operationKey }); expect(api.refund).toHaveBeenCalledTimes(1);
  });
  it("persisted unknown offers original-result lookup only, with unchanged key and no new request even if status says refundable", async () => {
    stored.set(keyName, "web_previous_original_refund_001"); await open();
    expect(button("返回付款清單").disabled).toBe(true);
    expect(nodes().filter(n => n.tagName === "BUTTON" && visible(n) && ["辦理原路刷退", "重新讀取退款進度"].includes(n.textContent))).toHaveLength(0);
    await click("查詢原退款結果"); expect(api.check).toHaveBeenCalledWith({ shipmentId: 693, paymentId: 208, operationKey: "web_previous_original_refund_001" }); expect(stored.get(keyName)).toBe("web_previous_original_refund_001"); expect(api.refund).not.toHaveBeenCalled();
  });
  it("mismatched original-result response cannot clear the preserved unknown key or unlock return", async () => {
    stored.set(keyName, "web_previous_original_refund_001"); await open();
    vi.mocked(api.check).mockResolvedValue(view({ state: "REFUNDED", canRefund: false, canCheck: false, operationKey: "web_different_original_refund_001" }));
    await click("查詢原退款結果"); expect(stored.get(keyName)).toBe("web_previous_original_refund_001"); expect(button("返回付款清單").disabled).toBe(true); expect(api.refund).not.toHaveBeenCalled();
    await click("查詢原退款結果"); expect(api.check).toHaveBeenLastCalledWith({ shipmentId: 693, paymentId: 208, operationKey: "web_previous_original_refund_001" });
  });
  it("initial status failure retries only the original read, and unresolved query failure cannot reapply", async () => {
    vi.mocked(api.status).mockRejectedValueOnce(Error("READ_FAILED")); await open();
    expect(container.textContent).toContain("暫時無法核對原付款"); expect(button("返回付款清單").disabled).toBe(false);
    await click("重新讀取退款進度"); await click("辦理原路刷退"); await consent(); vi.mocked(api.refund).mockRejectedValueOnce(Error("TIMEOUT")); await click("確認刷退");
    const input = vi.mocked(api.refund).mock.calls[0][0]; vi.mocked(api.check).mockRejectedValueOnce(Error("LOOKUP_FAILED")); await click("查詢原退款結果");
    expect(container.textContent).toContain("不會再次送出刷退"); expect(stored.get(keyName)).toBe(input.operationKey); expect(button("返回付款清單").disabled).toBe(true); expect(api.refund).toHaveBeenCalledTimes(1);
  });
  it("matching original result completes the preserved key, updates list and allows a read-only return", async () => {
    stored.set(keyName, "web_previous_original_refund_001"); await open();
    vi.mocked(api.check).mockResolvedValue(view({ state: "REFUNDED", canRefund: false, canCheck: false, operationKey: "web_previous_original_refund_001", refundedAmount: "2060.00", remainingAmount: "0.00" }));
    await click("查詢原退款結果"); expect(stored.size).toBe(0); expect(container.textContent).toContain("原路刷退已確認"); expect(button("返回付款清單").disabled).toBe(false);
    await click("返回付款清單"); expect(confirmLeave).not.toHaveBeenCalled(); expect(listQuery).toHaveBeenCalledTimes(2); expect(api.refund).not.toHaveBeenCalled();
  });
  it("retains cancellation/invoice prerequisite and failure recovery without starting a refund", async () => {
    vi.mocked(api.status).mockResolvedValue(view({ canRefund: false, state: "UNAVAILABLE", blockReason: "請先完成原票作廢" })); await open();
    expect(container.textContent).toContain("請先完成原票作廢"); expect(nodes().some(n => n.tagName === "BUTTON" && n.textContent.includes("辦理原路刷退"))).toBe(false); await click("返回付款清單"); expect(confirmLeave).not.toHaveBeenCalled(); expect(api.refund).not.toHaveBeenCalled();
  });
  it("storage failure and wrong-shipment status never dispatch; errors stay beside the action", async () => {
    await mountPanel(); await click("辦理原路刷退"); await consent(); rejectStorage = true; await click("確認刷退"); expect(api.refund).not.toHaveBeenCalled(); expect(container.textContent).toContain("尚未送出");
    await act(async () => root.unmount()); root = createRoot(container as unknown as Element); rejectStorage = false;
    vi.mocked(api.status).mockResolvedValue(view({ shipmentId: 694 })); await mountPanel(); expect(container.textContent).toContain("與原單不符"); expect(api.refund).not.toHaveBeenCalled();
  });
  it("session switch removes selected private payment, discards late old quote, and cannot send", async () => {
    await open(); const d = deferred<AdminShipmentRefundView>(); vi.mocked(api.status).mockReturnValue(d.promise); await click("辦理原路刷退");
    await act(async () => { await resetWebSession(2); d.resolve(view()); });
    expect(nodes().some(n => n.attributes.has("data-admin-record"))).toBe(false); expect(nodes().some(n => n.tagName === "INPUT" && props(n).type === "checkbox")).toBe(false); expect(api.refund).not.toHaveBeenCalled();
  });
  it("historic non-shipment and other gateways remain read-only on this payment page", async () => {
    listQuery.mockResolvedValue({ data: [payment({ paymentGateway: "ecpay" }), payment({ relatedType: "wallet_topup", relatedId: 44 }), payment({ relatedType: "furniture", relatedId: 55 })], total: 3 }); await mountPage();
    expect(nodes().some(n => n.tagName === "BUTTON" && n.textContent.includes("原單刷退／進度"))).toBe(false); expect(api.status).not.toHaveBeenCalled(); expect(api.refund).not.toHaveBeenCalled(); expect(api.check).not.toHaveBeenCalled();
  });
});
