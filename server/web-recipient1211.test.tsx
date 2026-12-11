import React, { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";

const io = vi.hoisted(() => ({
  list: vi.fn(), save: vi.fn(), preview: vi.fn(), create: vi.fn(), pay: vi.fn(), result: vi.fn(),
  detect: vi.fn(), options: vi.fn(), navigate: vi.fn(), close: vi.fn(),
  shipmentInvalidate: vi.fn(), packageInvalidate: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(),
  mutationOptions: [] as any[],
}));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({
    packages: { list: { fetch: async () => ({ data: [{ id: 11, userId: 7, status: "RECEIVED", claimReviewStatus: "approved", shipmentId: null }] }), invalidate: io.packageInvalidate } },
    recipients: { list: { fetch: io.list } },
    shipments: { list: { invalidate: io.shipmentInvalidate } },
    operationResults: { get: { fetch: io.result } },
  }),
  recipients: { create: { useMutation: (options: any) => { io.mutationOptions.push(options); return { mutateAsync: io.save, isPending: false }; } } },
  calculator: { detectRemoteArea: { useMutation: () => ({ mutateAsync: io.detect }) } },
  public: { setting: { useQuery: () => ({ data: null }) } },
  warehouseOperations: { getConfig: { useQuery: () => ({ data: { inspectionEnabled: false } }) } },
  shipments: {
    deliveryOptions: { useQuery: () => ({ data: { configRevision: "a".repeat(64), manualOptions: [{ id: "manual", areaName: "手動偏遠", level: "remote_2", fee: 7000, requiresConfirmation: false }] }, refetch: io.options }) },
    listServiceItems: { useQuery: () => ({ data: [] }) },
    preview: { useMutation: () => ({ mutateAsync: io.preview, isPending: false }) },
    create: { useMutation: () => ({ mutateAsync: io.create, isPending: false }) },
  },
  payments: { create: { useMutation: () => ({ mutateAsync: io.pay }) } },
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
vi.mock("@/components/RemoteDeliveryControls", () => ({ RemoteDeliveryNotice: () => <p>派送待判別</p> }));
vi.mock("@/components/PackagePhoto", () => ({ PackagePhoto: () => null, PackagePhotoGroups: () => null }));
vi.mock("@/components/completionUI", () => ({ MemberShipmentCompletion: () => null }));
vi.mock("@/components/RemoteAreaBadge", () => ({ RemoteAreaBadge: ({ fee }: any) => <p>自動派送：{fee}</p> }));
vi.mock("@/lib/v402WS/components", () => ({ FeeSummary: () => null, FeeDocumentMeta: () => null, LogisticsInfo: () => null, ShipmentProofPanel: () => null, feeSummaryForShipment: () => null, wsFeeHtml: () => "", shipmentFeeDocument: () => null }));

// Actual React/hooks, installed ReactDOM reconciler, Button, AddressInput,
// remote detection hook, wizard, session/read/operation/reconciliation guards.
// Inert DOM is not a browser and does not claim pixel/layout coverage.
import { CreateShipmentWizard } from "../client/src/pages/dashboard/Shipments";
import { getWebSession, resetWebSession } from "../client/src/lib/v402W0/session";
import { useWSSession } from "../client/src/lib/v402WS/state";
import { OPERATION_INDEX_KEY } from "../client/src/lib/operationFeedback";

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
const revision = "a".repeat(64);
const corporate = { id: 21, userId: 7, name: "合成公司收件人", phone: "0912345678", address: "台北市中正區合成路1號", idNumber: "A123456789", taxId: "12345678", invoiceTitle: "合成公司", isDefault: true };
const personal = { id: 22, userId: 7, name: "合成個人", phone: "87654321", address: "台東市合成街2號", idNumber: "B123456789", taxId: null, invoiceTitle: null, isDefault: false };
const fullPayload = { name: corporate.name, phone: corporate.phone, address: corporate.address, idNumber: corporate.idNumber, taxId: corporate.taxId, invoiceTitle: corporate.invoiceTitle, isDefault: false };
function deferred<T = any>() { let resolve!: (value: T) => void, reject!: (reason: any) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { resolve, reject, promise }; }
const wizard = () => <CreateShipmentWizard initialPackageIds={[11]} disclaimerAgreedByUser onClose={io.close} />;
function AccountWizard() { const session = useWSSession(); return <CreateShipmentWizard key={`${session.accountId}:${session.epoch}`} initialPackageIds={[11]} disclaimerAgreedByUser onClose={io.close} />; }
function value(label: string) { return elements().find(el => el.getAttribute("aria-label") === label)?.value; }
function addressField() { return elements().find(el => el.tagName === "TEXTAREA" && el.getAttribute("name") === "address")!; }
async function select(label: string, value: string) {
  const el = elements().find(el => el.tagName === "SELECT" && el.getAttribute("aria-label") === label);
  if (!el) throw new Error(`SELECT_NOT_FOUND:${label}`); await invoke(el, "onChange", { target: { value } });
}
async function flushDetection() { await act(async () => { await vi.advanceTimersByTimeAsync(610); }); }
async function fillCompany() {
  for (const [label, text] of [["集運收件人姓名", corporate.name], ["集運收件人電話", corporate.phone], ["集運收件人身分證字號", corporate.idNumber], ["公司統一編號", corporate.taxId], ["公司發票抬頭", corporate.invoiceTitle]]) await field(label, text);
  await invoke(addressField(), "onChange", { target: { value: corporate.address } });
}
function expectNoShipment() {
  for (const fn of [io.preview, io.create, io.pay, io.result, io.navigate, io.close, io.shipmentInvalidate, io.packageInvalidate]) expect(fn).not.toHaveBeenCalled();
  expect(store.has(OPERATION_INDEX_KEY)).toBe(false);
}
beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => { throw new Error("NETWORK_FORBIDDEN"); });
  vi.spyOn(http, "request").mockImplementation(() => { throw new Error("HTTP_FORBIDDEN"); });
  vi.spyOn(https, "request").mockImplementation(() => { throw new Error("HTTPS_FORBIDDEN"); });
  vi.stubGlobal("fetch", () => { throw new Error("FETCH_FORBIDDEN"); });
  Object.values(io).forEach(fn => { if (typeof fn === "function") fn.mockReset(); }); io.mutationOptions.length = 0;
  for (const fn of [io.preview, io.create, io.pay, io.result]) fn.mockImplementation(() => { throw new Error("UNEXPECTED_SHIPMENT_OR_PAYMENT"); });
  io.list.mockResolvedValue([]); io.save.mockResolvedValue({ id: 100 });
  io.detect.mockResolvedValue({ isRemote: false, level: "normal", fee: 0, label: "自動一般區", resolutionStatus: "matched", requiresConfirmation: false, configRevision: revision });
  const document = new HostDocument();
  const window = { document, Node: HostNode, Element: HostElement, HTMLElement: HostElement, HTMLIFrameElement: class extends HostElement {}, addEventListener() {}, removeEventListener() {}, location: { origin: "http://localhost", reload: () => { throw new Error("RELOAD_FORBIDDEN"); } }, getComputedStyle: () => ({}) };
  document.defaultView = window;
  vi.stubGlobal("window", window); vi.stubGlobal("document", document); vi.stubGlobal("HTMLElement", HostElement); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  store = new Map(); vi.stubGlobal("sessionStorage", { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value), removeItem: (key: string) => store.delete(key) });
  await resetWebSession(7); container = document.createElement("div"); root = createRoot(container as unknown as Element);
});
afterEach(async () => { expectNoShipment(); await act(async () => { root.unmount(); }); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("recipient1211 actual ReactDOM Step2", () => {
  it("corporate apply brings every field, personal clears invoice and never guesses 8-digit phone", async () => {
    io.list.mockResolvedValue([corporate, personal]); await mount(wizard()); await select("快速填入常用收件人", "21");
    expect(value("集運收件人姓名")).toBe(corporate.name); expect(value("集運收件人電話")).toBe(corporate.phone);
    expect(value("集運收件人身分證字號")).toBe(corporate.idNumber); expect(value("公司統一編號")).toBe(corporate.taxId); expect(value("公司發票抬頭")).toBe(corporate.invoiceTitle); expect(addressField().value).toBe(corporate.address);
    await select("快速填入常用收件人", "22");
    expect(value("集運收件人姓名")).toBe(personal.name); expect(value("集運收件人電話")).toBe("87654321"); expect(value("集運收件人身分證字號")).toBe(personal.idNumber);
    expect(value("公司統一編號")).toBe(""); expect(value("公司發票抬頭")).toBe(""); expect(addressField().value).toBe(personal.address); expect(io.save).not.toHaveBeenCalled();
  });
  it("same-address apply invalidates old manual delivery and automatically resolves anew", async () => {
    io.list.mockResolvedValue([corporate]); await mount(wizard()); await select("快速填入常用收件人", "21"); await flushDetection();
    await select("手動選擇派送地區", "manual"); expect(container.textContent).toContain("已手動確認");
    await select("快速填入常用收件人", "21"); expect(container.textContent).not.toContain("已手動確認"); expect(button("預覽費用").disabled).toBe(true);
    await flushDetection(); expect(io.detect).toHaveBeenCalledTimes(2); expect(io.detect).toHaveBeenLastCalledWith({ address: corporate.address }); expect(button("預覽費用").disabled).toBe(false); expect(io.save).not.toHaveBeenCalled();
  });
  it("personal empty fields clear previous address and delivery eligibility", async () => {
    io.list.mockResolvedValue([corporate, { ...personal, address: null, idNumber: null }]); await mount(wizard()); await select("快速填入常用收件人", "21"); await flushDetection();
    await select("快速填入常用收件人", "22"); for (const key of ["集運收件人身分證字號", "公司統一編號", "公司發票抬頭"]) expect(value(key)).toBe("");
    expect(addressField().value).toBe(""); expect(button("預覽費用").disabled).toBe(true);
  });
  it("saves complete trimmed payload without preview or default changes", async () => {
    await mount(wizard()); await fillCompany(); await field("集運收件人姓名", ` ${corporate.name} `); await click("設定為常用收件人");
    expect(io.save).toHaveBeenCalledTimes(1); expect(io.save).toHaveBeenCalledWith(fullPayload);
    expect(io.list.mock.calls.some(args => args.length === 2 && args[1].staleTime === 0 && args[1].retry === false)).toBe(true);
    expect(io.mutationOptions.every(options => options.retry === false)).toBe(true); expect(button("設定為常用收件人").disabled).toBe(true); expect(container.textContent).toContain("已保存為常用收件人");
  });
  it("personal saves explicit empty invoice fields, no inferred company number", async () => {
    io.list.mockResolvedValueOnce([personal]).mockResolvedValue([]); await mount(wizard()); await select("快速填入常用收件人", "22"); await click("設定為常用收件人");
    expect(io.save).toHaveBeenCalledWith({ name: personal.name, phone: personal.phone, address: personal.address, idNumber: personal.idNumber, taxId: "", invoiceTitle: "", isDefault: false });
  });
  it.each(["集運收件人姓名", "集運收件人電話", "集運收件人身分證字號", "address"])("missing %s rejects before GET or POST", async label => {
    await mount(wizard()); await fillCompany(); if (label === "address") await invoke(addressField(), "onChange", { target: { value: "   " } }); else await field(label, "   ");
    const reads = io.list.mock.calls.length; await click("設定為常用收件人"); expect(io.list).toHaveBeenCalledTimes(reads); expect(io.save).not.toHaveBeenCalled(); expect(io.error).toHaveBeenCalledWith("請填寫完整收件人資訊");
  });
  it.each([["1234", "合成公司"], ["1234567a", "合成公司"], ["12345678", ""], ["", "合成公司"]])("company %s/%s rejects before GET and POST", async (tax, title) => {
    await mount(wizard()); await fillCompany(); await field("公司統一編號", tax); await field("公司發票抬頭", title);
    const reads = io.list.mock.calls.length; await click("設定為常用收件人"); expect(io.list).toHaveBeenCalledTimes(reads); expect(io.save).not.toHaveBeenCalled(); expect(io.error).toHaveBeenCalled();
  });
  it("exact fresh duplicate is saved without POST even if initial list was empty", async () => {
    await mount(wizard()); await fillCompany(); io.list.mockResolvedValue([corporate]); await click("設定為常用收件人"); expect(io.save).not.toHaveBeenCalled(); expect(button("設定為常用收件人").disabled).toBe(true); expect(io.success).toHaveBeenCalledTimes(1); expect(corporate.isDefault).toBe(true);
  });
  it.each(["name", "phone", "address", "idNumber", "taxId", "invoiceTitle", "userId"])("not a duplicate if full record differs at %s", async key => {
    await mount(wizard()); await fillCompany(); io.list.mockResolvedValue([{ ...corporate, [key]: key === "userId" ? 8 : "different" }]); await click("設定為常用收件人"); expect(io.save).toHaveBeenCalledTimes(1);
  });
  it("same-tick double save singleflight through preflight and pending POST; stale callback cannot repeat", async () => {
    await mount(wizard()); await fillCompany(); const list = deferred(), save = deferred(); io.list.mockReturnValue(list.promise); io.save.mockReturnValue(save.promise);
    const callback = props(button("設定為常用收件人")).onClick, reads = io.list.mock.calls.length;
    await act(async () => { callback({}); callback({}); }); expect(io.list).toHaveBeenCalledTimes(reads + 1); expect(io.save).not.toHaveBeenCalled();
    await act(async () => { list.resolve([]); await Promise.resolve(); }); expect(io.save).toHaveBeenCalledTimes(1);
    await act(async () => { callback({}); }); expect(io.save).toHaveBeenCalledTimes(1);
    await act(async () => { save.resolve({ id: 100 }); await Promise.resolve(); }); await act(async () => { callback({}); }); expect(io.save).toHaveBeenCalledTimes(1);
  });
  it("preflight failure is proven unsent and permits a later manual attempt", async () => {
    await mount(wizard()); await fillCompany(); io.list.mockRejectedValueOnce(new Error("offline")); await click("設定為常用收件人"); expect(io.save).not.toHaveBeenCalled(); expect(button("設定為常用收件人").disabled).toBe(false); expect(io.error).toHaveBeenCalledWith(expect.stringContaining("未送出保存")); await click("設定為常用收件人"); expect(io.save).toHaveBeenCalledTimes(1);
  });
  it.each(["timeout", "400", "invalid-result"])("%s stays unknown across edits and rerender, GET misses/errors; only original exact payload resolves", async mode => {
    await mount(wizard()); await fillCompany(); if (mode === "invalid-result") io.save.mockResolvedValue(null); else io.save.mockRejectedValue({ status: mode === "400" ? 400 : undefined });
    await click("設定為常用收件人"); expect(io.save).toHaveBeenCalledTimes(1); expect(button("設定為常用收件人").disabled).toBe(true); expect(container.textContent).toContain("保存結果尚未確認");
    const callback = props(button("設定為常用收件人")).onClick; await field("集運收件人姓名", "編輯後其他人"); await mount(wizard()); await act(async () => { callback({ preventDefault() {}, stopPropagation() {} }); }); expect(io.save).toHaveBeenCalledTimes(1);
    for (const rows of [[{ ...corporate, invoiceTitle: "不同抬頭" }], [{ ...corporate, userId: 8 }], []]) { io.list.mockResolvedValue(rows); await click("重新確認保存結果"); expect(container.textContent).toContain("保存結果尚未確認"); expect(button("設定為常用收件人").disabled).toBe(true); }
    io.list.mockRejectedValueOnce(new Error("offline GET")); await click("重新確認保存結果"); expect(button("設定為常用收件人").disabled).toBe(true);
    io.list.mockResolvedValue([corporate]); await click("重新確認保存結果"); expect(container.textContent).not.toContain("保存結果尚未確認"); expect(value("集運收件人姓名")).toBe("編輯後其他人"); expect(io.save).toHaveBeenCalledTimes(1); expect(io.success).toHaveBeenCalledTimes(1);
    await fillCompany(); expect(button("設定為常用收件人").disabled).toBe(true);
  });
  it("unknown confirmation GET is singleflight and never writes", async () => {
    await mount(wizard()); await fillCompany(); io.save.mockRejectedValue(new Error("timeout")); await click("設定為常用收件人"); const wait = deferred(); io.list.mockReturnValue(wait.promise);
    const callback = props(button("重新確認保存結果")).onClick, reads = io.list.mock.calls.length;
    await act(async () => { callback({}); callback({}); }); expect(io.list).toHaveBeenCalledTimes(reads + 1); expect(button("確認中…").disabled).toBe(true);
    await act(async () => { wait.resolve([]); await Promise.resolve(); }); expect(io.save).toHaveBeenCalledTimes(1); expect(button("設定為常用收件人").disabled).toBe(true);
  });
  it("editing during preflight cancels obsolete unsent payload", async () => {
    await mount(wizard()); await fillCompany(); const wait = deferred(); io.list.mockReturnValue(wait.promise); await act(async () => { props(button("設定為常用收件人")).onClick({}); }); await field("集運收件人姓名", "改後姓名"); await act(async () => { wait.resolve([]); await Promise.resolve(); }); expect(io.save).not.toHaveBeenCalled(); expect(button("設定為常用收件人").disabled).toBe(false);
  });
  it("old-account late fresh list cannot POST, toast, fill or write in new account", async () => {
    await mount(<AccountWizard />); await fillCompany(); const wait = deferred(); io.list.mockReturnValueOnce(wait.promise); const callback = props(button("設定為常用收件人")).onClick;
    await act(async () => { callback({}); }); await act(async () => { await resetWebSession(8); }); await act(async () => { wait.resolve([corporate]); await Promise.resolve(); callback({}); });
    expect(getWebSession().accountId).toBe(8); expect(io.save).not.toHaveBeenCalled(); expect(io.success).not.toHaveBeenCalled(); expect(io.error).not.toHaveBeenCalled(); expect(value("集運收件人姓名")).toBe("");
  });
  it.each(["success", "failure"])("old-account late POST %s cannot toast or fill new account", async mode => {
    await mount(<AccountWizard />); await fillCompany(); const wait = deferred(); io.save.mockReturnValue(wait.promise); await act(async () => { props(button("設定為常用收件人")).onClick({}); await Promise.resolve(); }); expect(io.save).toHaveBeenCalledTimes(1);
    await act(async () => { await resetWebSession(8); }); await act(async () => { if (mode === "success") wait.resolve({ id: 100 }); else wait.reject(new Error("late failure")); await Promise.resolve(); });
    expect(io.success).not.toHaveBeenCalled(); expect(io.error).not.toHaveBeenCalled(); expect(io.save).toHaveBeenCalledTimes(1); expect(value("集運收件人姓名")).toBe(""); expect(container.textContent).not.toContain("保存結果尚未確認");
  });
  it("old-account late unknown GET cannot mark success or leak original form", async () => {
    await mount(<AccountWizard />); await fillCompany(); io.save.mockRejectedValue(new Error("timeout")); await click("設定為常用收件人"); const wait = deferred(); io.list.mockReturnValueOnce(wait.promise); await act(async () => { props(button("重新確認保存結果")).onClick({}); });
    await act(async () => { await resetWebSession(8); }); await act(async () => { wait.resolve([corporate]); await Promise.resolve(); }); expect(io.success).not.toHaveBeenCalled(); expect(io.save).toHaveBeenCalledTimes(1); expect(value("集運收件人姓名")).toBe("");
  });
  it("captured old-account apply callback cannot fill new account", async () => {
    io.list.mockResolvedValueOnce([corporate]); await mount(<AccountWizard />); const callback = props(elements().find(el => el.getAttribute("aria-label") === "快速填入常用收件人")!).onChange;
    await act(async () => { await resetWebSession(8); callback({ target: { value: "21" } }); }); expect(value("集運收件人姓名")).toBe(""); expect(io.save).not.toHaveBeenCalled(); expect(io.success).not.toHaveBeenCalled();
  });
  it("same-root account reset cannot authorize old form save without keyed remount", async () => {
    await mount(wizard()); await fillCompany(); await act(async () => { await resetWebSession(8); }); expect(button("設定為常用收件人").disabled).toBe(true); await act(async () => { props(button("設定為常用收件人")).onClick({ preventDefault() {}, stopPropagation() {} }); }); expect(io.save).not.toHaveBeenCalled();
  });
  it("closing and reopening unknown draft retains original payload lock and permits only exact GET confirmation", async () => {
    await mount(wizard()); await fillCompany(); io.save.mockRejectedValue(new Error("lost response")); await click("設定為常用收件人");
    await act(async () => { root.unmount(); }); root = createRoot(container as unknown as Element); await mount(wizard());
    expect(value("集運收件人姓名")).toBe(""); expect(container.textContent).toContain("保存結果尚未確認"); expect(button("設定為常用收件人").disabled).toBe(true);
    io.list.mockResolvedValue([]); await click("重新確認保存結果"); expect(button("設定為常用收件人").disabled).toBe(true);
    io.list.mockResolvedValue([corporate]); await click("重新確認保存結果"); expect(container.textContent).not.toContain("保存結果尚未確認");
    expect(container.textContent).toContain("先前送出的收件資料已保存；目前表單內容不同，尚未保存。");
    await fillCompany(); expect(button("設定為常用收件人").disabled).toBe(true); expect(io.save).toHaveBeenCalledTimes(1);
    expect(store.size).toBe(0);
  });
  it.each(["success", "unknown"])("pending POST survives dialog close and reopen: %s never repeats or toasts from dead form", async mode => {
    await mount(wizard()); await fillCompany(); const wait = deferred(); io.save.mockReturnValue(wait.promise);
    await act(async () => { props(button("設定為常用收件人")).onClick({}); await Promise.resolve(); }); expect(io.save).toHaveBeenCalledTimes(1);
    await act(async () => { root.unmount(); }); root = createRoot(container as unknown as Element); await mount(wizard()); expect(button("設定為常用收件人").disabled).toBe(true);
    await act(async () => { if (mode === "success") wait.resolve({ id: 100 }); else wait.reject(new Error("late timeout")); await Promise.resolve(); });
    expect(io.success).not.toHaveBeenCalled(); expect(io.error).not.toHaveBeenCalled(); expect(io.save).toHaveBeenCalledTimes(1); expect(value("集運收件人姓名")).toBe("");
    if (mode === "unknown") expect(container.textContent).toContain("保存結果尚未確認");
    await fillCompany(); expect(button("設定為常用收件人").disabled).toBe(true);
  });
  it("late old-account initial GET cannot populate new-account list or apply fields", async () => {
    const wait = deferred(); io.list.mockReturnValueOnce(wait.promise); await mount(<AccountWizard />);
    await act(async () => { await resetWebSession(8); }); await act(async () => { wait.resolve([corporate]); await Promise.resolve(); });
    expect(elements().find(el => el.getAttribute("aria-label") === "快速填入常用收件人")).toBeUndefined();
    expect(value("集運收件人姓名")).toBe(""); expect(io.save).not.toHaveBeenCalled(); expect(io.success).not.toHaveBeenCalled();
  });
  it("visibility refresh only reads list, never resumes unknown POST or automatically confirms", async () => {
    await mount(wizard()); await fillCompany(); io.save.mockRejectedValue(new Error("timeout")); await click("設定為常用收件人");
    const reads = io.list.mock.calls.length;
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); await Promise.resolve(); });
    expect(io.list.mock.calls.length).toBeGreaterThan(reads); expect(io.save).toHaveBeenCalledTimes(1); expect(button("設定為常用收件人").disabled).toBe(true); expect(io.success).not.toHaveBeenCalled();
  });
  it("StrictMode never auto-saves; empty list has no stray 0; controls retain wrapping 44px styles", async () => {
    await mount(<StrictMode>{wizard()}</StrictMode>); expect(io.save).not.toHaveBeenCalled(); expect(container.textContent).not.toContain("收件人資訊0"); const cls = button("設定為常用收件人").getAttribute("class")!;
    for (const token of ["min-h-[44px]", "min-w-[44px]", "max-w-full", "whitespace-normal", "h-auto", "rounded-lg"]) expect(cls).toContain(token); expect(cls).not.toContain("overflow-hidden"); expect(cls).not.toContain("whitespace-nowrap");
  });
});
