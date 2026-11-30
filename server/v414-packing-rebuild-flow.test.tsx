import React, { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";

const io = vi.hoisted(() => ({
  create: vi.fn(), preview: vi.fn(), result: vi.fn(), navigate: vi.fn(), close: vi.fn(),
  shipmentInvalidate: vi.fn(), packageInvalidate: vi.fn(),
  success: vi.fn(), error: vi.fn(), info: vi.fn(),
}));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({
    packages: { list: { fetch: async () => ({ data: [{ id: 11, userId: 7, status: "RECEIVED", claimReviewStatus: "approved", billingCategory: "general", shipmentId: null }] }), invalidate: io.packageInvalidate } },
    recipients: { list: { fetch: async () => [] } },
    shipments: { list: { invalidate: io.shipmentInvalidate } },
    operationResults: { get: { fetch: io.result } },
  }),
  auth: { emailVerifyStatus: { useQuery: () => ({ data: { emailVerified: true } }) } },
  public: { setting: { useQuery: () => ({ data: null }) } },
  warehouseOperations: { getConfig: { useQuery: () => ({ data: { inspectionEnabled: false } }) } },
  shipments: {
    listServiceItems: { useQuery: () => ({ data: [] }) },
    preview: { useMutation: () => ({ mutateAsync: io.preview, isPending: false }) },
    create: { useMutation: () => ({ mutateAsync: io.create, isPending: false }) },
  },
} }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: 7 } }) }));
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (value: string) => value }) }));
vi.mock("@/hooks/useBillingCategoryLabel", () => ({ useBillingCategoryLabel: () => () => "隔離品類" }));
vi.mock("wouter", () => ({ useSearch: () => "", useLocation: () => ["/dashboard/shipments", io.navigate] }));
vi.mock("sonner", () => ({ toast: { success: io.success, error: io.error, info: io.info } }));
vi.mock("html2canvas", () => ({ default: () => { throw new Error("CANVAS_FORBIDDEN"); } }));
vi.mock("jspdf", () => ({ jsPDF: class {} }));
vi.mock("@/components/UserDashboardLayout", () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/ui/input", () => ({ Input: (props: React.ComponentProps<"input">) => <input {...props} /> }));
vi.mock("@/components/ui/textarea", () => ({ Textarea: (props: React.ComponentProps<"textarea">) => <textarea {...props} /> }));
vi.mock("@/components/ui/label", () => ({ Label: (props: React.ComponentProps<"label">) => <label {...props} /> }));
vi.mock("@/components/ui/checkbox", () => ({ Checkbox: ({ onCheckedChange, ...props }: any) => <input type="checkbox" {...props} onChange={e => onCheckedChange?.(e.target.checked)} /> }));
vi.mock("@/components/ui/slider", () => ({ Slider: () => null }));
vi.mock("@/components/ui/dialog", () => {
  const Div = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return { Dialog: ({ open, children }: any) => open ? <div>{children}</div> : null, DialogContent: Div, DialogHeader: Div, DialogTitle: Div, DialogDescription: Div, DialogFooter: Div, DialogClose: Div, DialogTrigger: Div };
});
vi.mock("@/components/ui/alert-dialog", () => {
  const Div = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return { AlertDialog: ({ open, children }: any) => open ? <div>{children}</div> : null, AlertDialogContent: Div, AlertDialogHeader: Div, AlertDialogTitle: Div, AlertDialogDescription: Div, AlertDialogFooter: Div, AlertDialogAction: Div };
});
vi.mock("@/components/RecoverableSection", () => ({ RecoverableSection: ({ children }: any) => <div>{children}</div> }));
vi.mock("@/components/AddressInput", () => ({ AddressInput: ({ value, onAddressChange, onRemoteDetected }: any) => <div>
  <input aria-label="隔離地址" value={value} onChange={event => onAddressChange(event.target.value)} />
  <button type="button" onClick={() => onRemoteDetected({ fee: 0, label: "隔離一般區", configRevision: "a".repeat(64), remoteSelection: { source: "manual", address: value, optionId: "normal", expectedRevision: "a".repeat(64) } })}>隔離確認派送</button>
</div> }));
vi.mock("@/components/PackagePhoto", () => ({ PackagePhoto: () => null, PackagePhotoGroups: () => null }));
vi.mock("@/components/completionUI", () => ({ MemberShipmentCompletion: () => null }));
vi.mock("@/components/RemoteAreaBadge", () => ({ RemoteAreaBadge: () => null }));
vi.mock("@/lib/v402WS/components", () => ({ FeeSummary: () => null, FeeDocumentMeta: () => null, LogisticsInfo: () => null, ShipmentProofPanel: () => null, feeSummaryForShipment: () => null, wsFeeHtml: () => "", shipmentFeeDocument: () => null }));

// These are deliberately NOT mocked: React/hooks, actual Button,
// actual OperationFeedback/reconciliation, actual wizard callbacks,
// actual SeaExpressPendingCreate, operation controller/index and session guards.
import { OperationFeedback } from "../client/src/components/OperationFeedback";
import { CreateShipmentWizard } from "../client/src/pages/dashboard/Shipments";
import { getWebSession, resetWebSession } from "../client/src/lib/v402W0/session";
import { OPERATION_INDEX_KEY, saveOperationIndex, type SubmitState } from "../client/src/lib/operationFeedback";

// Inert memory host for the installed ReactDOM reconciler. This verifies actual
// callbacks/state/effects, NOT browser focus, pointer/keyboard layout or native UI.
class HostNode extends EventTarget {
  parentNode: HostNode | null = null; childNodes: HostNode[] = []; ownerDocument!: HostDocument;
  constructor(public nodeType: number, public nodeName: string, public nodeValue: string | null = null) { super(); }
  appendChild(node: HostNode) { node.parentNode?.removeChild(node); this.childNodes.push(node); node.parentNode = this; return node; }
  insertBefore(node: HostNode, before: HostNode | null) { if (!before) return this.appendChild(node); node.parentNode?.removeChild(node); this.childNodes.splice(this.childNodes.indexOf(before), 0, node); node.parentNode = this; return node; }
  removeChild(node: HostNode) { this.childNodes.splice(this.childNodes.indexOf(node), 1); node.parentNode = null; return node; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild(): HostNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): HostNode | null { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue ?? "" : this.childNodes.map(node => node.textContent).join(""); }
  set textContent(value: string) { this.childNodes = []; if (value) { const node = new HostNode(3, "#text", value); node.ownerDocument = this.ownerDocument; this.appendChild(node); } }
  contains(node: HostNode): boolean { return node === this || this.childNodes.some(child => child.contains(node)); }
}
class HostElement extends HostNode {
  attributes = new Map<string, string>(); style = { setProperty: (_key: string, _value: string) => {} };
  value = ""; checked = false; disabled = false; multiple = false; type = ""; namespaceURI = "http://www.w3.org/1999/xhtml";
  constructor(public tagName: string) { super(1, tagName.toUpperCase()); this.tagName = tagName.toUpperCase(); }
  setAttribute(key: string, value: string) { this.attributes.set(key, String(value)); if (key === "disabled") this.disabled = true; }
  getAttribute(key: string) { return this.attributes.get(key) ?? null; }
  removeAttribute(key: string) { this.attributes.delete(key); if (key === "disabled") this.disabled = false; }
  get options() { return this.childNodes.filter(node => node instanceof HostElement && node.tagName === "OPTION"); }
  focus() {}
}
class HostDocument extends HostNode {
  documentElement: HostElement; body: HostElement; activeElement: HostElement; defaultView: unknown; visibilityState = "visible";
  constructor() { super(9, "#document"); this.ownerDocument = this; this.documentElement = this.createElement("html"); this.body = this.createElement("body"); this.activeElement = this.body; }
  createElement(name: string) { const el = new HostElement(name); el.ownerDocument = this; return el; }
  createElementNS(_namespace: string, name: string) { return this.createElement(name); }
  createTextNode(value: string) { const node = new HostNode(3, "#text", value); node.ownerDocument = this; return node; }
}
let root: Root; let container: HostElement; let store: Map<string, string>;
function elements(node: HostNode = container): HostElement[] { return [...(node instanceof HostElement ? [node] : []), ...node.childNodes.flatMap(child => elements(child))]; }
function props(el: HostElement): any {
  const key = Object.keys(el).find(value => value.startsWith("__reactProps$"));
  if (!key) throw new Error("NO_ACTUAL_REACT_PROPS");
  return Reflect.get(el, key);
}
function findButton(label: string) { return elements().find(el => el.tagName === "BUTTON" && el.textContent.trim().includes(label)); }
function button(label: string) { const el = findButton(label); if (!el) throw new Error(`BUTTON_NOT_FOUND:${label}`); return el; }
async function invoke(el: HostElement, name: string, event: any = {}) {
  if (el.disabled || props(el).disabled) throw new Error("DISABLED_CONTROL");
  const callback = props(el)[name]; if (typeof callback !== "function") throw new Error(`NO_${name}`);
  await act(async () => { await callback(event); });
}
async function click(label: string) { await invoke(button(label), "onClick"); }
async function field(label: string, value: string) {
  const el = elements().find(el => el.getAttribute("aria-label") === label || (el.tagName === "INPUT" && el.getAttribute("placeholder") === label));
  if (!el) throw new Error(`FIELD_NOT_FOUND:${label}`); await invoke(el, "onChange", { target: { value } });
}
async function mount(node: ReactNode) { await act(async () => { root.render(node); }); }
const wizard = () => <CreateShipmentWizard initialPackageIds={[11]} disclaimerAgreedByUser onClose={io.close} />;
const original = { kind: "shipment_create" as const, key: "isolated_original_414" };
const validReceipt = { state: "confirmed", resourceType: "shipment", resourceIds: [414], confirmedAt: "2026-11-20T12:00:00Z" };
const revision = "a".repeat(64);
function deferred<T = any>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { resolve, promise }; }
function receiptEntries() { return JSON.parse(store.get(OPERATION_INDEX_KEY)!).entries; }
async function ready() {
  await mount(wizard());
  for (const [label, value] of [["集運收件人姓名", "隔離收件人"], ["集運收件人電話", "0900000000"], ["集運收件人身分證字號", "A123456789"], ["隔離地址", "隔離地址一號"]]) await field(label, value);
  await click("隔離確認派送");
}
function expectNoOperation() {
  expect(io.create).not.toHaveBeenCalled(); expect(io.result).not.toHaveBeenCalled(); expect(io.navigate).not.toHaveBeenCalled(); expect(io.close).not.toHaveBeenCalled(); expect(store.has(OPERATION_INDEX_KEY)).toBe(false); expect(findButton("查看紀錄")).toBeUndefined();
}

beforeEach(async () => {
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => { throw new Error("NETWORK_FORBIDDEN"); });
  vi.spyOn(http, "request").mockImplementation(() => { throw new Error("HTTP_FORBIDDEN"); });
  vi.spyOn(https, "request").mockImplementation(() => { throw new Error("HTTPS_FORBIDDEN"); });
  vi.stubGlobal("fetch", () => { throw new Error("FETCH_FORBIDDEN"); });
  Object.values(io).forEach(fn => fn.mockReset());
  io.create.mockImplementation(() => { throw new Error("UNMOCKED_CREATE_FAIL_CLOSED"); });
  io.result.mockImplementation(() => { throw new Error("UNMOCKED_RESULT_FAIL_CLOSED"); });
  io.preview.mockResolvedValue({ totalCost: null, availablePoints: 0, packageCount: 1, breakdown: { mode: "sea_express", settlementVersion: 398, measurementStatus: "packing_required", requiresFinalPackingMeasurement: true, finalTotal: null }, remoteDelivery: { configRevision: revision, requiresConfirmation: false } });
  io.shipmentInvalidate.mockResolvedValue(undefined); io.packageInvalidate.mockResolvedValue(undefined);
  const document = new HostDocument();
  const window = { document, Node: HostNode, Element: HostElement, HTMLElement: HostElement, HTMLIFrameElement: class extends HostElement {}, addEventListener() {}, removeEventListener() {}, location: { origin: "http://localhost", reload: () => { throw new Error("RELOAD_FORBIDDEN"); } }, getComputedStyle: () => ({}) };
  document.defaultView = window;
  vi.stubGlobal("window", window); vi.stubGlobal("document", document); vi.stubGlobal("HTMLElement", HostElement); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  store = new Map(); vi.stubGlobal("sessionStorage", { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value), removeItem: (key: string) => store.delete(key) });
  await resetWebSession(7); container = document.createElement("div"); root = createRoot(container as unknown as Element);
});
afterEach(async () => { await act(async () => { root.unmount(); }); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("V414 actual website OperationFeedback threshold", () => {
  it.each(["not_sent", "rejected", "submitting", "checking", "unknown", "succeeded"] as SubmitState[])("state %s preserves the existing threshold even with a view callback", async state => {
    const view = vi.fn(); await mount(<OperationFeedback state={state} onViewRecord={view} />);
    if (["unknown", "succeeded"].includes(state)) { await click("查看紀錄"); expect(view).toHaveBeenCalledTimes(1); }
    else { expect(findButton("查看紀錄")).toBeUndefined(); expect(view).not.toHaveBeenCalled(); }
    expect(io.create).not.toHaveBeenCalled(); expect(io.navigate).not.toHaveBeenCalled();
  });
  it.each(["unknown", "succeeded"] as SubmitState[])("pending %s keeps actual view disabled", async state => {
    const view = vi.fn(); await mount(<OperationFeedback state={state} pending onViewRecord={view} />);
    await expect(click("查看紀錄")).rejects.toThrow("DISABLED_CONTROL"); expect(view).not.toHaveBeenCalled();
  });
});

describe("V414 actual packing wizard predispatch", () => {
  it("missing delivery resolution keeps inputs and dispatches no preview/create/result or navigation", async () => {
    await mount(wizard()); await field("集運收件人姓名", "保留姓名");
    // The actual Button owns a disabled event guard; retain that negative control.
    expect(button("預覽費用").disabled).toBe(true);
    await act(async () => { await props(button("預覽費用")).onClick({ preventDefault: vi.fn(), stopPropagation: vi.fn() }); });
    expect(io.preview).not.toHaveBeenCalled(); expectNoOperation();
    expect(elements().find(el => el.getAttribute("aria-label") === "集運收件人姓名")?.value).toBe("保留姓名");
  });
  it.each([["12345678", ""], ["", "隔離公司"], ["1234", "隔離公司"]])("incomplete enterprise invoice %s/%s is rejected before preview and operation dispatch", async (taxId, title) => {
    await ready(); await field("8 碼（選填）", taxId); await field("企業選填", title); await click("預覽費用");
    expect(io.preview).not.toHaveBeenCalled(); expectNoOperation();
    expect(elements().find(el => el.getAttribute("placeholder") === "8 碼（選填）")?.value).toBe(taxId);
  });
  it("preview failure keeps recipient step and has no operation CTA or write", async () => {
    io.preview.mockRejectedValue({ data: { code: "BAD_REQUEST" }, message: "部分包裹無法集運，請重新選擇" });
    await ready(); await click("預覽費用"); expect(io.preview).toHaveBeenCalledTimes(1); expectNoOperation();
    expect(container.textContent).toContain("費用預覽尚未完成");
    expect(elements().find(el => el.getAttribute("aria-label") === "集運收件人姓名")?.value).toBe("隔離收件人");
  });
  it("edited data prevents a captured original create callback from dispatching", async () => {
    await ready(); await click("預覽費用"); const createCallback = props(button("送出海快待核對申請")).onClick;
    await click("上一步"); await field("集運收件人姓名", "修改後姓名"); await act(async () => { await createCallback(); }); expectNoOperation();
  });
});

describe("V414 actual packing original result view callback", () => {
  it("unknown 查看 reads the original shipment_create key, not the list, and a miss remains locked", async () => {
    io.result.mockResolvedValue({ state: "unconfirmed" }); expect(saveOperationIndex(7, original)).toBe(true); await mount(wizard());
    expect(io.result).toHaveBeenCalledTimes(1); expect(io.shipmentInvalidate).not.toHaveBeenCalled();
    await click("查看紀錄"); expect(io.result).toHaveBeenCalledTimes(2);
    for (const args of io.result.mock.calls) expect(args).toEqual([original, { staleTime: 0, retry: false }]);
    expect(receiptEntries()[0]).toMatchObject({ accountId: 7, lookup: original });
    expect(container.textContent).toContain("處理結果尚未確認"); expect(io.navigate).not.toHaveBeenCalled(); expect(io.create).not.toHaveBeenCalled();
  });
  it.each([
    { ...validReceipt, resourceType: "package" }, { ...validReceipt, resourceType: "mall_order" },
    { ...validReceipt, resourceIds: [414, 415] }, { ...validReceipt, resourceIds: [] },
    { ...validReceipt, resourceIds: [0] }, { ...validReceipt, resourceIds: [-1] },
    { ...validReceipt, resourceIds: ["414"] }, { ...validReceipt, resourceIds: [1.5] },
    { ...validReceipt, resourceIds: [Number.MAX_SAFE_INTEGER + 1] }, { state: "confirmed", detail: { id: 414 } },
    null,
  ])("malformed/foreign lookup %j remains unknown with original index and no guessed navigation", async result => {
    io.result.mockResolvedValue(result); expect(saveOperationIndex(7, original)).toBe(true); await mount(wizard()); await click("查看紀錄");
    expect(container.textContent).toContain("處理結果尚未確認"); expect(io.success).not.toHaveBeenCalled(); expect(io.navigate).not.toHaveBeenCalled(); expect(io.create).not.toHaveBeenCalled(); expect(io.shipmentInvalidate).not.toHaveBeenCalled(); expect(receiptEntries()[0].lookup).toEqual(original);
  });
  it.each([404, 409])("generic HTTP %s never releases unknown or changes the key", async status => {
    io.result.mockRejectedValue({ status }); expect(saveOperationIndex(7, original)).toBe(true); await mount(wizard()); await click("查看紀錄");
    expect(container.textContent).toContain("處理結果尚未確認"); expect(receiptEntries()[0].lookup).toEqual(original); expect(io.navigate).not.toHaveBeenCalled(); expect(io.create).not.toHaveBeenCalled();
  });
  it("confirmed exact single shipment enables only that detail, without empty shipments fallback", async () => {
    io.result.mockResolvedValueOnce({ state: "unconfirmed" }).mockResolvedValue(validReceipt);
    expect(saveOperationIndex(7, original)).toBe(true); const other = { kind: "package_create" as const, key: "isolated_other_key_414" };
    // Preserve another index, but keep original latest for the existing legacy loader.
    expect(saveOperationIndex(7, other)).toBe(true); expect(saveOperationIndex(7, original)).toBe(true);
    await mount(wizard()); await click("查看紀錄"); expect(io.navigate).not.toHaveBeenCalled();
    expect(container.textContent).toContain("集運單已建立"); expect(receiptEntries().map((row: any) => row.lookup)).toEqual([other]);
    await click("查看紀錄"); expect(io.navigate).toHaveBeenCalledWith("/dashboard/shipments?shipmentId=414"); expect(io.close).toHaveBeenCalledTimes(1); expect(io.result).toHaveBeenCalledTimes(2); expect(io.create).not.toHaveBeenCalled();
  });
  it("manual same-tick double view is a single-flight original GET", async () => {
    io.result.mockResolvedValueOnce({ state: "unconfirmed" }); expect(saveOperationIndex(7, original)).toBe(true); await mount(wizard());
    const wait = deferred(); io.result.mockReturnValue(wait.promise); const callback = props(button("查看紀錄")).onClick;
    let first!: Promise<void>; await act(async () => { first = callback(); void callback(); await Promise.resolve(); });
    expect(io.result).toHaveBeenCalledTimes(2); expect(findButton("查看紀錄")).toBeUndefined();
    await act(async () => { wait.resolve({ state: "unconfirmed" }); await first; }); expect(container.textContent).toContain("處理結果尚未確認"); expect(io.create).not.toHaveBeenCalled();
  });
  it("StrictMode cold restore and callback rebuild perform only one automatic original read", async () => {
    io.result.mockResolvedValue({ state: "unconfirmed" }); expect(saveOperationIndex(7, original)).toBe(true);
    await mount(<StrictMode>{wizard()}</StrictMode>); await mount(<StrictMode>{wizard()}</StrictMode>);
    expect(io.result).toHaveBeenCalledTimes(1); await click("查看紀錄"); expect(io.result).toHaveBeenCalledTimes(2); expect(receiptEntries()[0].lookup).toEqual(original);
  });
  it("cold new-root remount restores original lookup only, never form or POST", async () => {
    io.result.mockResolvedValue({ state: "unconfirmed" }); expect(saveOperationIndex(7, original)).toBe(true); await mount(wizard());
    await act(async () => { root.unmount(); }); root = createRoot(container as unknown as Element); await mount(wizard());
    expect(io.result).toHaveBeenCalledTimes(2); expect(io.result.mock.calls.map(args => args[0])).toEqual([original, original]); expect(io.create).not.toHaveBeenCalled();
    expect(elements().find(el => el.getAttribute("aria-label") === "集運收件人姓名")?.value).toBe("");
  });
  it("late actor A receipt cannot navigate or clear actor B pending index", async () => {
    const wait = deferred(); io.result.mockReturnValue(wait.promise); expect(saveOperationIndex(7, original)).toBe(true); await mount(wizard());
    await act(async () => { await resetWebSession(8); }); const other = { kind: "shipment_create" as const, key: "isolated_actor_b_414" }; expect(saveOperationIndex(8, other)).toBe(true);
    await act(async () => { wait.resolve(validReceipt); await Promise.resolve(); });
    expect(getWebSession().accountId).toBe(8); expect(receiptEntries()[0]).toMatchObject({ accountId: 8, lookup: other }); expect(io.navigate).not.toHaveBeenCalled(); expect(io.success).not.toHaveBeenCalled(); expect(io.shipmentInvalidate).not.toHaveBeenCalled(); expect(io.result).toHaveBeenCalledTimes(1);
  });
});

describe("V414 actual pending packing submit feedback", () => {
  it("pending packing direct success retains actual exact-detail CTA, no payment/bank/photo branch", async () => {
    io.create.mockResolvedValue({ id: 414, shipmentNo: "LH-ISOLATED-414" }); await ready(); await click("預覽費用");
    expect(container.textContent).toContain("目前不需匯款"); expect(container.textContent).not.toContain("請轉帳至以下帳戶");
    await click("送出海快待核對申請"); expect(io.create).toHaveBeenCalledTimes(1); expect(io.close).not.toHaveBeenCalled(); expect(io.navigate).not.toHaveBeenCalled();
    expect(findButton("查看紀錄")).toBeDefined(); expect(io.result).not.toHaveBeenCalled();
    expect(elements().some(el => el.tagName === "INPUT" && el.getAttribute("type") === "file")).toBe(false);
    await click("查看紀錄"); expect(io.navigate).toHaveBeenCalledWith("/dashboard/shipments?shipmentId=414");
  });
  it.each([null, { id: 0, shipmentNo: "LH-INVALID" }, { id: 414, shipmentNo: "" }])("bad direct result %j becomes unknown, never closes/navigates or resubmits", async result => {
    io.create.mockResolvedValue(result); io.result.mockResolvedValue({ state: "unconfirmed" }); await ready(); await click("預覽費用"); await click("送出海快待核對申請");
    expect(io.create).toHaveBeenCalledTimes(1); expect(io.result).toHaveBeenCalledTimes(1); expect(io.navigate).not.toHaveBeenCalled(); expect(io.close).not.toHaveBeenCalled(); expect(container.textContent).toContain("處理結果尚未確認"); expect(button("建立中…").disabled).toBe(true);
    expect(io.result.mock.calls[0][0]).toEqual({ kind: "shipment_create", key: io.create.mock.calls[0][0].appRequestKey });
  });
  it("submit same-tick double callback dispatches one POST; lost response remains original-key unknown", async () => {
    const wait = deferred(); io.create.mockReturnValue(wait.promise); io.result.mockResolvedValue({ state: "unconfirmed" }); await ready(); await click("預覽費用");
    const callback = props(button("送出海快待核對申請")).onClick; let first!: Promise<void>;
    await act(async () => { first = callback(); void callback(); }); expect(io.create).toHaveBeenCalledTimes(1); expect(findButton("查看紀錄")).toBeUndefined();
    await act(async () => { wait.resolve(null); await first; }); const key = io.create.mock.calls[0][0].appRequestKey;
    expect(receiptEntries()[0].lookup).toEqual({ kind: "shipment_create", key }); await click("查看紀錄"); expect(io.create).toHaveBeenCalledTimes(1); expect(io.result.mock.calls.every(args => args[0].key === key)).toBe(true); expect(io.navigate).not.toHaveBeenCalled();
  });
  it.each(["unknown", "succeeded"])("a captured stale create callback cannot replay the %s operation after unlock", async state => {
    io.create.mockResolvedValue(state === "succeeded" ? { id: 414, shipmentNo: "LH-ISOLATED-414" } : null);
    io.result.mockResolvedValue({ state: "unconfirmed" }); await ready(); await click("預覽費用");
    const callback = props(button("送出海快待核對申請")).onClick;
    await act(async () => { await callback(); }); const key = io.create.mock.calls[0][0].appRequestKey;
    await act(async () => { await callback(); }); expect(io.create).toHaveBeenCalledTimes(1);
    if (state === "unknown") expect(receiptEntries()[0].lookup).toEqual({ kind: "shipment_create", key });
    expect(io.navigate).not.toHaveBeenCalled();
  });
  it("exact cleanup failure retains confirmed CTA and does not erase another original lookup", async () => {
    io.result.mockResolvedValue(validReceipt); expect(saveOperationIndex(7, original)).toBe(true);
    const before = store.get(OPERATION_INDEX_KEY); vi.stubGlobal("sessionStorage", { getItem: (key: string) => store.get(key) ?? null, setItem: () => { throw new Error("ISOLATED_STORAGE_FAILURE"); }, removeItem: () => { throw new Error("NO_GLOBAL_CLEAR"); } });
    await mount(wizard()); expect(container.textContent).toContain("查詢紀錄暫時無法更新"); expect(store.get(OPERATION_INDEX_KEY)).toBe(before);
    await click("查看紀錄"); expect(io.navigate).toHaveBeenCalledWith("/dashboard/shipments?shipmentId=414"); expect(io.create).not.toHaveBeenCalled();
  });
  it("navigation failure after confirmation does not demote success or authorize a second create", async () => {
    io.create.mockResolvedValue({ id: 414, shipmentNo: "LH-ISOLATED-414" }); io.navigate.mockImplementation(() => { throw new Error("ISOLATED_NAV_FAILURE"); });
    await ready(); await click("預覽費用"); const callback = props(button("送出海快待核對申請")).onClick;
    await act(async () => { await callback(); }); await click("查看紀錄");
    expect(io.info).toHaveBeenCalledWith("集運單已建立，暫時無法開啟本單，請稍後再查看，勿重複建立。");
    expect(container.textContent).toContain("集運單已建立"); await act(async () => { await callback(); }); expect(io.create).toHaveBeenCalledTimes(1); expect(io.close).not.toHaveBeenCalled();
  });
});
