import React, { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";

const member = vi.hoisted(() => ({ value: { id: 7, invoiceEmail: null as string | null, email: "identity@example.invalid" as string | null, effectiveInvoiceEmail: "identity@example.invalid" as string | null | undefined, emailVerified: false } }));
const io = vi.hoisted(() => ({
  create: vi.fn(), preview: vi.fn(), result: vi.fn(), navigate: vi.fn(), close: vi.fn(),
  shipmentInvalidate: vi.fn(), packageInvalidate: vi.fn(),
  packageList: vi.fn(),
  success: vi.fn(), error: vi.fn(), info: vi.fn(),
}));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({
    packages: { list: { fetch: io.packageList, invalidate: io.packageInvalidate } },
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
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: member.value }) }));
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
import { OPERATION_INDEX_KEY, saveOperationIndex, loadLegacyOperationIndex, removeOperationIndex, type SubmitState } from "../client/src/lib/operationFeedback";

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
  member.value = { id: 7, invoiceEmail: null, email: "identity@example.invalid", effectiveInvoiceEmail: "identity@example.invalid", emailVerified: false };
  io.create.mockImplementation(() => { throw new Error("UNMOCKED_CREATE_FAIL_CLOSED"); });
  io.result.mockImplementation(() => { throw new Error("UNMOCKED_RESULT_FAIL_CLOSED"); });
  io.preview.mockResolvedValue({ totalCost: null, availablePoints: 0, packageCount: 1, breakdown: { mode: "sea_express", settlementVersion: 398, measurementStatus: "packing_required", requiresFinalPackingMeasurement: true, finalTotal: null }, remoteDelivery: { configRevision: revision, requiresConfirmation: false } });
  io.shipmentInvalidate.mockResolvedValue(undefined); io.packageInvalidate.mockResolvedValue(undefined);
  io.packageList.mockResolvedValue({ data: [{ id: 11, userId: 7, status: "RECEIVED", claimReviewStatus: "approved", billingCategory: "general", shipmentId: null }] });
  const document = new HostDocument();
  const window = { document, Node: HostNode, Element: HostElement, HTMLElement: HostElement, HTMLIFrameElement: class extends HostElement {}, addEventListener() {}, removeEventListener() {}, location: { origin: "http://localhost", reload: () => { throw new Error("RELOAD_FORBIDDEN"); } }, getComputedStyle: () => ({}) };
  document.defaultView = window;
  vi.stubGlobal("window", window); vi.stubGlobal("document", document); vi.stubGlobal("HTMLElement", HostElement); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  store = new Map(); vi.stubGlobal("sessionStorage", { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value), removeItem: (key: string) => store.delete(key) });
  await resetWebSession(7); container = document.createElement("div"); root = createRoot(container as unknown as Element);
});
afterEach(async () => { await act(async () => { root.unmount(); }); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function row(lookup: any = original, accountId = 7, expiresAt = Date.now() + 60_000) { return { accountId, lookup, expiresAt }; }
function setRows(rows: any[]) { store.set(OPERATION_INDEX_KEY, JSON.stringify({ ...(rows.at(-1) ?? {}), entries: rows })); }
function expectNoWrites() { expect(io.create).not.toHaveBeenCalled(); expect(io.navigate).not.toHaveBeenCalled(); expect(io.close).not.toHaveBeenCalled(); }
async function assertReadOnly() {
  expect(elements().find(el => el.tagName === "FIELDSET")?.getAttribute("disabled")).not.toBeNull();
  expect(button("預覽費用").disabled).toBe(true);
  await act(async () => { await props(button("預覽費用")).onClick({ preventDefault: vi.fn(), stopPropagation: vi.fn() }); });
  expect(io.preview).not.toHaveBeenCalled(); expectNoWrites();
}

describe("V414 structured legacy kind-specific recovery", () => {
  it("newest other kind cannot shadow the original shipment_create in a fresh root", async () => {
    setRows([row(), row({ kind: "package_create", key: "isolated_newer_package" })]);
    io.result.mockResolvedValue({ state: "unconfirmed" }); const before = store.get(OPERATION_INDEX_KEY);
    expect(loadLegacyOperationIndex(7, "shipment_create")).toEqual({ state: "found", lookup: original });
    await mount(wizard()); await click("查看紀錄");
    expect(io.result.mock.calls).toEqual([[original, { staleTime: 0, retry: false }], [original, { staleTime: 0, retry: false }]]);
    expect(store.get(OPERATION_INDEX_KEY)).toBe(before); expectNoWrites(); await assertReadOnly();
  });
  it("old single-row envelope is readable without draft or POST reconstruction", async () => {
    store.set(OPERATION_INDEX_KEY, JSON.stringify({ ...row(), payload: { recipientName: "DO_NOT_RESTORE" } }));
    io.result.mockResolvedValue({ state: "unconfirmed" }); await mount(wizard());
    expect(io.result.mock.calls[0][0]).toEqual(original); expect(elements().find(el => el.getAttribute("aria-label") === "集運收件人姓名")?.value).toBe(""); expectNoWrites();
  });
  it("expiry remains unresolved with original identity/deadline and only original GET", async () => {
    setRows([row(original, 7, Date.now() - 1)]); const before = store.get(OPERATION_INDEX_KEY);
    expect(loadLegacyOperationIndex(7, "shipment_create")).toEqual({ state: "unresolved", reason: "expired", lookups: [original] });
    io.result.mockResolvedValue({ state: "unconfirmed" }); await mount(wizard());
    expect(container.textContent).toContain("仍無法確認是否已建立"); await click("查看紀錄");
    expect(io.result.mock.calls.every(args => JSON.stringify(args[0]) === JSON.stringify(original))).toBe(true);
    expect(store.get(OPERATION_INDEX_KEY)).toBe(before); expectNoWrites(); await assertReadOnly();
  });
  it.each(["{bad", "null", "[]", "{}", JSON.stringify({ entries: "bad" }), JSON.stringify({ entries: [row({ kind: "shipment_create", key: "bad" })] }), JSON.stringify({ entries: [row(original, 7, Date.now() + 2 * 86400000)] })])("malformed raw %s remains read-only with no guessed GET", async raw => {
    store.set(OPERATION_INDEX_KEY, raw); expect(loadLegacyOperationIndex(7, "shipment_create")).toMatchObject({ state: "unresolved", reason: "malformed" });
    await mount(wizard()); expect(container.textContent).toContain("目前先暫停再次建立"); expect(findButton("查看紀錄")).toBeUndefined(); expect(io.result).not.toHaveBeenCalled(); expect(store.get(OPERATION_INDEX_KEY)).toBe(raw); await assertReadOnly();
    expect(elements().find(el => el.tagName === "FIELDSET")?.getAttribute("disabled")).not.toBeNull();
  });
  it("unreadable storage remains unresolved with no rewrite or new identity", async () => {
    setRows([row()]); const before = store.get(OPERATION_INDEX_KEY), write = vi.fn();
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("UNREADABLE"); }, setItem: write, removeItem: () => { throw new Error("NO_DELETE"); } });
    expect(loadLegacyOperationIndex(7, "shipment_create")).toEqual({ state: "unresolved", reason: "unreadable" });
    await mount(wizard()); expect(container.textContent).toContain("目前先暫停再次建立"); expect(io.result).not.toHaveBeenCalled(); expect(write).not.toHaveBeenCalled(); expect(store.get(OPERATION_INDEX_KEY)).toBe(before); await assertReadOnly();
  });
  it("multiple keys preserve every identity rather than guessing newest", async () => {
    const other = { kind: "shipment_create", key: "isolated_second_create" }; setRows([row(), row(other)]); const before = store.get(OPERATION_INDEX_KEY);
    expect(loadLegacyOperationIndex(7, "shipment_create")).toEqual({ state: "unresolved", reason: "multiple", lookups: [original, other] });
    await mount(wizard()); expect(container.textContent).toContain("上次建立集運單的結果暫時無法確認"); expect(io.result).not.toHaveBeenCalled(); expect(findButton("查看紀錄")).toBeUndefined(); expect(store.get(OPERATION_INDEX_KEY)).toBe(before); await assertReadOnly();
  });
  it("identical duplicated identity is not a newest-key ambiguity and StrictMode reads once", async () => {
    setRows([row(), row()]); expect(loadLegacyOperationIndex(7, "shipment_create")).toEqual({ state: "found", lookup: original });
    io.result.mockResolvedValue({ state: "unconfirmed" }); await mount(<StrictMode>{wizard()}</StrictMode>); expect(io.result).toHaveBeenCalledTimes(1); expectNoWrites();
  });
  it("other account/kind gives a target-kind empty result, never its identity", async () => {
    setRows([row(original, 8), row({ kind: "package_create", key: "isolated_other_account" })]);
    expect(loadLegacyOperationIndex(7, "shipment_create")).toEqual({ state: "empty" }); await mount(wizard()); expect(io.result).not.toHaveBeenCalled(); expectNoWrites();
    expect(loadLegacyOperationIndex(8, "shipment_create")).toEqual({ state: "unresolved", reason: "unreadable" });
  });
  it("exact expired receipt confirms and cleans only original actor/kind/key", async () => {
    const others = [row({ kind: "shipment_proof", shipmentId: 20, action: "SUBMITTED", key: "isolated_old_proof" }, 7, Date.now() - 100), row(original, 8, Date.now() - 100)];
    setRows([row(original, 7, Date.now() - 100), ...others]); io.result.mockResolvedValue(validReceipt);
    await mount(wizard()); expect(receiptEntries()).toEqual(others); expect(container.textContent).toContain("集運單已建立"); await click("查看紀錄"); expect(io.navigate).toHaveBeenCalledWith("/dashboard/shipments?shipmentId=414"); expect(io.create).not.toHaveBeenCalled();
  });
  it("cold restoration retains the optional original subject, never projecting only a key", async () => {
    const subject = { ...original, packageId: 11 }; setRows([row(subject)]); io.result.mockResolvedValue({ state: "unconfirmed" });
    await mount(wizard()); expect(io.result.mock.calls[0][0]).toEqual(subject); expect(receiptEntries()[0].lookup).toEqual(subject); expectNoWrites();
  });
});

describe("V414 durable preparation before actual Wizard create", () => {
  it.each(["throw", "noop", "readback-throw", "readback-mismatch"])("%s persistence failure stays not_sent with inputs and zero POST/GET", async failure => {
    await ready(); await click("預覽費用"); const callback = props(button("送出海快待核對申請")).onClick; let wrote = false;
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => { if (wrote && failure === "readback-throw") throw new Error("READBACK_FAILED"); return wrote && failure === "readback-mismatch" ? "null" : store.get(key) ?? null; },
      setItem: (key: string, value: string) => { wrote = true; if (failure === "throw") throw new Error("WRITE_FAILED"); if (failure !== "noop") store.set(key, value); }, removeItem: () => { throw new Error("NO_DELETE"); },
    });
    await act(async () => { await callback(); });
    expect(container.textContent).toContain("尚未送出"); expect(container.textContent).toContain("本機無法保存查詢紀錄"); expect(button("送出海快待核對申請").disabled).toBe(false); expect(findButton("查看紀錄")).toBeUndefined(); expect(io.result).not.toHaveBeenCalled(); expectNoWrites();
    await click("上一步"); expect(elements().find(el => el.getAttribute("aria-label") === "集運收件人姓名")?.value).toBe("隔離收件人"); expect(io.success).not.toHaveBeenCalled();
  });
  it("manual local preparation retry retains the same key; readback precedes one POST", async () => {
    await ready(); await click("預覽費用"); const seen: string[] = [], order: string[] = []; let fail = true;
    vi.stubGlobal("sessionStorage", { getItem: (key: string) => { order.push("read"); return store.get(key) ?? null; }, setItem: (key: string, value: string) => { order.push("write"); seen.push(JSON.parse(value).entries.at(-1).lookup.key); if (!fail) store.set(key, value); }, removeItem: (key: string) => store.delete(key) });
    await click("送出海快待核對申請"); expectNoWrites(); fail = false;
    io.create.mockImplementation(async input => { order.push("POST"); expect(receiptEntries()[0].lookup).toEqual({ kind: "shipment_create", key: input.appRequestKey }); return null; }); io.result.mockResolvedValue({ state: "unconfirmed" });
    await click("送出海快待核對申請"); expect(seen).toHaveLength(2); expect(seen[0]).toBe(seen[1]); expect(io.create).toHaveBeenCalledTimes(1); expect(order.slice(order.indexOf("POST") - 2, order.indexOf("POST") + 1)).toEqual(["write", "read", "POST"]); expect(container.textContent).toContain("處理結果尚未確認");
  });
  it("save/cleanup preserves every expired financial/create identity, actor and deadline", () => {
    const entries = [row({ kind: "mall_checkout", key: "isolated_checkout_old" }, 7, 1), row({ kind: "mall_review", paymentId: 12, key: "isolated_review_old", action: "APPROVED" }, 7, 2), row({ kind: "shipment_proof", shipmentId: 13, key: "isolated_proof_old", action: "SUBMITTED" }, 7, 3), row({ kind: "shipment_create", key: "isolated_foreign_create" }, 8, 4)];
    setRows(entries); expect(saveOperationIndex(7, original)).toBe(true); expect(receiptEntries().filter((r: any) => r.lookup.kind !== "shipment_create" || r.accountId !== 7)).toEqual([entries[3], ...entries.slice(0, 3)]);
    expect(removeOperationIndex(7, original)).toBe(true); expect(receiptEntries()).toEqual([entries[3], ...entries.slice(0, 3)]);
  });
  it("save neither replaces nor extends expired shipment_create identity", () => {
    setRows([row(original, 7, 1)]); const before = store.get(OPERATION_INDEX_KEY);
    expect(saveOperationIndex(7, { kind: "shipment_create", key: "isolated_replacement_key" })).toBe(false); expect(store.get(OPERATION_INDEX_KEY)).toBe(before);
    expect(saveOperationIndex(7, original)).toBe(true); expect(receiptEntries()[0].expiresAt).toBe(1);
  });
  it("pending create appearing after preview blocks POST and preserves storage", async () => {
    await ready(); await click("預覽費用"); setRows([row()]); const before = store.get(OPERATION_INDEX_KEY); io.result.mockResolvedValue({ state: "unconfirmed" }); const keyGeneration = vi.spyOn(globalThis.crypto, "randomUUID");
    await click("送出海快待核對申請"); expectNoWrites(); expect(keyGeneration).not.toHaveBeenCalled(); expect(io.result.mock.calls).toEqual([[original, { staleTime: 0, retry: false }]]); expect(container.textContent).toContain("處理結果尚未確認"); expect(store.get(OPERATION_INDEX_KEY)).toBe(before);
  });
  it.each(["malformed", "unreadable", "multiple"])("%s index appearing after preview locks without making a key", async reason => {
    await ready(); await click("預覽費用"); const keyGeneration = vi.spyOn(globalThis.crypto, "randomUUID"); const write = vi.fn();
    if (reason === "malformed") store.set(OPERATION_INDEX_KEY, "{bad");
    else if (reason === "multiple") setRows([row(), row({ ...original, key: "isolated_other_create" })]);
    else vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("UNREADABLE"); }, setItem: write, removeItem: () => { throw new Error("NO_DELETE"); } });
    const before = store.get(OPERATION_INDEX_KEY); await click("送出海快待核對申請"); expectNoWrites(); expect(keyGeneration).not.toHaveBeenCalled(); expect(io.result).not.toHaveBeenCalled(); expect(write).not.toHaveBeenCalled(); expect(store.get(OPERATION_INDEX_KEY)).toBe(before); expect(container.textContent).toContain("目前先暫停再次建立"); expect(elements().find(el => el.tagName === "FIELDSET")?.getAttribute("disabled")).not.toBeNull();
  });
  it("local not-sent retry with unreadable saved index keeps drafts but conservatively locks instead of POST", async () => {
    await ready(); await click("預覽費用"); let wrote = false;
    vi.stubGlobal("sessionStorage", { getItem: (key: string) => { if (wrote) throw new Error("READBACK_FAILED"); return store.get(key) ?? null; }, setItem: (key: string, value: string) => { wrote = true; store.set(key, value); }, removeItem: () => { throw new Error("NO_DELETE"); } });
    await click("送出海快待核對申請"); expect(container.textContent).toContain("尚未送出"); const before = store.get(OPERATION_INDEX_KEY); const keyGeneration = vi.spyOn(globalThis.crypto, "randomUUID");
    await click("送出海快待核對申請"); expect(container.textContent).toContain("目前先暫停再次建立"); expectNoWrites(); expect(io.result).not.toHaveBeenCalled(); expect(keyGeneration).not.toHaveBeenCalled(); expect(store.get(OPERATION_INDEX_KEY)).toBe(before);
  });
  it("late A read cannot release B malformed cold lock or create success", async () => {
    const wait = deferred(); setRows([row()]); io.result.mockReturnValue(wait.promise); await mount(wizard());
    await act(async () => { await resetWebSession(8); }); store.set(OPERATION_INDEX_KEY, "{B-malformed"); await act(async () => { root.unmount(); }); root = createRoot(container as unknown as Element); await mount(wizard());
    await act(async () => { wait.resolve(validReceipt); await Promise.resolve(); }); expect(store.get(OPERATION_INDEX_KEY)).toBe("{B-malformed"); expect(container.textContent).toContain("目前先暫停再次建立"); expect(io.success).not.toHaveBeenCalled(); expectNoWrites();
  });
});

describe("V414 actual Wizard delivery Email and identity separation", () => {
  it.each([false, true])("invoice delivery default is independent with emailVerified=%s", async verified => {
    member.value = { id: 7, invoiceEmail: "invoice@example.invalid", email: "identity@example.invalid", effectiveInvoiceEmail: "invoice@example.invalid", emailVerified: verified };
    await mount(wizard()); expect(container.textContent).toContain("新發票預設寄送至 invoice@example.invalid"); expect(container.textContent).not.toContain("新發票預設寄送至 identity@example.invalid"); expect(container.textContent).toContain("寄送地址確認不等於身份 Email 驗證"); expect(container.textContent).toContain("不代表本單已付款或已開票"); expect(container.textContent).not.toContain("電子發票將無法寄送"); expectNoWrites();
  });
  it("legacy null consumes published effective helper output without verified identity", async () => {
    await mount(wizard()); expect(container.textContent).toContain("新發票預設寄送至 identity@example.invalid"); expect(container.textContent).not.toContain("請先完成 Email 驗證"); expectNoWrites();
  });
  it("missing delivery asks for delivery data, not identity verification", async () => {
    member.value.invoiceEmail = null; member.value.email = null; member.value.effectiveInvoiceEmail = null; member.value.emailVerified = true;
    await mount(wizard()); expect(container.textContent).toContain("尚未設定發票寄送 Email"); expect(container.textContent).not.toContain("Email 尚未驗證"); expectNoWrites();
  });
  it("missing helper projection is unreadable guidance, never guessed fallback", async () => {
    member.value.effectiveInvoiceEmail = undefined; await mount(wizard()); expect(container.textContent).toContain("暫時無法確認發票寄送 Email"); expect(container.textContent).not.toContain("新發票預設寄送至 identity@example.invalid"); expectNoWrites();
  });
});

// 1130 status requirement changed: read alias is not shipment authority.
// Existing recovery/idempotency assertions above are unchanged; only fixtures now supply
// real owner/category/review fields and the existing optional inspection config boundary.
describe("1130 actual Wizard package candidates use shared received/legacy review policy", () => {
  it("canonical received and approved legacy are shown; unknown/pending legacy, placeholder category, foreign and bound rows are not selectable", async () => {
    const base = { userId: 7, status: "RECEIVED", claimReviewStatus: "approved", billingCategory: "general", shipmentId: null };
    io.packageList.mockResolvedValue({ data: [
      { ...base, id: 11, productName: "新入庫合成件" },
      { ...base, id: 12, productName: "歷史核准合成件", status: "ARRIVED" },
      { ...base, id: 13, productName: "歷史未知不得選", status: "ARRIVED", claimReviewStatus: null },
      { ...base, id: 14, productName: "待審不得選", status: "PENDING_REVIEW", claimReviewStatus: "pending_review" },
      { ...base, id: 15, productName: "暫定類別不得選", billingCategory: "pending_review" },
      { ...base, id: 16, productName: "非本人不得選", userId: 8 },
      { ...base, id: 17, productName: "已綁定不得選", shipmentId: 0 },
    ] });
    await mount(<CreateShipmentWizard initialPackageIds={[]} disclaimerAgreedByUser onClose={io.close} />);
    expect(container.textContent).toContain("新入庫合成件"); expect(container.textContent).toContain("歷史核准合成件");
    for (const denied of ["歷史未知不得選", "待審不得選", "暫定類別不得選", "非本人不得選", "已綁定不得選"]) expect(container.textContent).not.toContain(denied);
    const checkboxes = elements().filter(el => el.tagName === "INPUT" && props(el).type === "checkbox"); expect(checkboxes).toHaveLength(2);
    await invoke(checkboxes[1], "onChange", { target: { checked: true } }); expect(container.textContent).toContain("1 已選");
    expect(io.packageList).toHaveBeenCalledWith({ page: 1, limit: 100, status: "RECEIVED", noShipment: true }); expectNoWrites(); expect(io.preview).not.toHaveBeenCalled();
  });
});
