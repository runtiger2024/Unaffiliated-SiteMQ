import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const io = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn(), progress: vi.fn(), latest: vi.fn(), invalidate: vi.fn(), upload: vi.fn() }));
vi.mock("@/lib/trpc", () => ({ trpc: { useUtils: () => ({ shipments: { paymentProgress: { fetch: io.progress }, getById: { fetch: io.latest, invalidate: io.invalidate }, proofReceipt: { fetch: io.read }, list: { invalidate: io.invalidate } } }), shipments: { submitProof: { useMutation: () => ({ mutateAsync: io.write }) } } } }));
vi.mock("@/components/ui/button", () => ({ Button: ({ children, busy, variant, ...props }: any) => <button {...props}>{children}</button> }));
vi.mock("@/components/PackagePhoto", () => ({ PackagePhoto: () => null }));
vi.mock("@/components/RecoverableSection", () => ({ RecoverableSection: ({ children }: any) => <section>{children}</section> }));
import { ScopedProofPanel } from "../client/src/lib/v402WS/components";
import { getWebSession, resetWebSession } from "../client/src/lib/v402W0/session";
import { loadPendingShipmentProof } from "../client/src/lib/v402WS/state";
import { OPERATION_INDEX_KEY } from "../client/src/lib/operationFeedback";
// Actual ReactDOM reconciler with inert host; NOT full DOM/browser focus/native UI.
class HostNode extends EventTarget {
  parentNode: HostNode | null = null; childNodes: HostNode[] = []; ownerDocument!: HostDocument;
  constructor(public nodeType: number, public nodeName: string, public nodeValue: string | null = null) { super(); }
  appendChild(n: HostNode) { n.parentNode?.removeChild(n); this.childNodes.push(n); n.parentNode = this; return n; }
  insertBefore(n: HostNode, b: HostNode | null) { if (!b) return this.appendChild(n); n.parentNode?.removeChild(n); this.childNodes.splice(this.childNodes.indexOf(b), 0, n); n.parentNode = this; return n; }
  removeChild(n: HostNode) { this.childNodes.splice(this.childNodes.indexOf(n), 1); n.parentNode = null; return n; }
  get firstChild(): HostNode | null { return this.childNodes[0] ?? null; } get lastChild(): HostNode | null { return this.childNodes.at(-1) ?? null; } get nextSibling(): HostNode | null { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue ?? "" : this.childNodes.map(n => n.textContent).join(""); }
  set textContent(v: string) { this.childNodes = []; if (v) { const n = new HostNode(3, "#text", v); n.ownerDocument = this.ownerDocument; this.appendChild(n); } }
  contains(n: HostNode): boolean { return n === this || this.childNodes.some(c => c.contains(n)); }
}
class HostElement extends HostNode {
  attributes = new Map<string, string>(); style = { setProperty() {} }; value = ""; checked = false; disabled = false; multiple = false; type = ""; namespaceURI = "http://www.w3.org/1999/xhtml";
  constructor(public tagName: string) { super(1, tagName.toUpperCase()); this.tagName = tagName.toUpperCase(); }
  setAttribute(k: string, v: string) { this.attributes.set(k, String(v)); } getAttribute(k: string) { return this.attributes.get(k) ?? null; } removeAttribute(k: string) { this.attributes.delete(k); } focus() {} click() {}
}
class HostDocument extends HostNode {
  documentElement: HostElement; body: HostElement; activeElement: HostElement; defaultView: any; visibilityState = "visible";
  constructor() { super(9, "#document"); this.ownerDocument = this; this.documentElement = this.createElement("html"); this.body = this.createElement("body"); this.activeElement = this.body; }
  createElement(name: string) { const e = new HostElement(name); e.ownerDocument = this; return e; } createElementNS(_n: string, name: string) { return this.createElement(name); } createTextNode(v: string) { const n = new HostNode(3, "#text", v); n.ownerDocument = this; return n; }
}
class Store { rows = new Map<string, string>(); fail = false; getItem(k: string) { if (this.fail) throw new Error("STORAGE_FAILURE"); return this.rows.get(k) ?? null; } setItem(k: string, v: string) { if (this.fail) throw new Error("STORAGE_FAILURE"); this.rows.set(k, v); } removeItem(k: string) { this.rows.delete(k); } }
let store: Store, container: HostElement, root: Root;
const review = { displayState: "AWAITING_PROOF", canSubmitProof: true, proofEventId: null, history: [], asOf: "2026-11-20T00:00:00Z" };
function nodes(n: HostNode = container): HostElement[] { return [...(n instanceof HostElement ? [n] : []), ...n.childNodes.flatMap(c => nodes(c))]; }
function props(e: HostElement): any { const key = Object.keys(e).find(k => k.startsWith("__reactProps$")); if (!key) throw new Error("NO_PROPS"); return (e as any)[key]; }
function button(text: string) { const e = nodes().find(n => n.tagName === "BUTTON" && n.textContent === text); if (!e) throw new Error(`NO_BUTTON:${text}`); return e; }
async function mount() { await act(async () => root.render(<ScopedProofPanel id={5001} revision={2} packingPending={false} paymentMethod="TRANSFER" />)); }
async function choose() { const e = nodes().find(n => n.tagName === "INPUT")!; await act(async () => props(e).onChange({ target: { files: [{ name: "synthetic.png", type: "image/png", size: 3 }], value: "synthetic.png" } })); }
async function clickSubmit() { const e = button("送出憑證"); await act(async () => props(e).onClick()); }
async function cold() { await act(async () => root.unmount()); container = container.ownerDocument.createElement("div"); root = createRoot(container as any); await mount(); }
beforeEach(async () => {
  vi.clearAllMocks(); store = new Store(); vi.stubGlobal("sessionStorage", store); await resetWebSession(5002);
  const d = new HostDocument(); const w = { document: d, Node: HostNode, Element: HostElement, HTMLElement: HostElement, HTMLIFrameElement: class extends HostElement {}, addEventListener() {}, removeEventListener() {} }; d.defaultView = w;
  vi.stubGlobal("window", w); vi.stubGlobal("document", d); vi.stubGlobal("HTMLElement", HostElement); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", io.upload); io.upload.mockResolvedValue({ ok: true, json: async () => ({ url: "https://synthetic.invalid/proof.png" }) });
  io.progress.mockResolvedValue(review); io.latest.mockResolvedValue({ revision: 2, proofReview: review, dataReadAt: review.asOf }); io.read.mockResolvedValue({ state: "unconfirmed" }); io.write.mockRejectedValue(new Error("SYNTHETIC_TIMEOUT")); io.invalidate.mockResolvedValue(undefined);
  container = d.createElement("div"); root = createRoot(container as any);
});
afterEach(async () => { await act(async () => root.unmount()); vi.unstubAllGlobals(); });
describe("V414 actual proof panel ReactDOM inert host", () => {
  it("selecting screenshot alone never uploads or submits; mandatory image blocks no-file forced submit", async () => { await mount(); await clickSubmit(); expect(io.upload).not.toHaveBeenCalled(); expect(io.write).not.toHaveBeenCalled(); await choose(); expect(io.upload).not.toHaveBeenCalled(); expect(io.write).not.toHaveBeenCalled(); expect(container.textContent).toContain("已選擇：synthetic.png"); });
  it("durable storage failure prevents both upload and business POST", async () => { await mount(); await choose(); store.fail = true; await clickSubmit(); expect(io.upload).not.toHaveBeenCalled(); expect(io.write).not.toHaveBeenCalled(); expect(container.textContent).toContain("照片與憑證尚未送出"); });
  it("lost POST then true cold new root restores exact GET once, no image/form or new POST", async () => { await mount(); await choose(); await clickSubmit(); expect(io.write).toHaveBeenCalledTimes(1); const pointer = loadPendingShipmentProof(getWebSession(), 5001)!; io.read.mockClear(); await cold(); expect(io.read).toHaveBeenCalledTimes(1); expect(io.read.mock.calls[0][0]).toEqual({ id: 5001, key: pointer.key }); expect(io.upload).toHaveBeenCalledTimes(1); expect(io.write).toHaveBeenCalledTimes(1); expect(container.textContent).not.toContain("已選擇"); expect(props(button("送出憑證")).disabled).toBe(true); await clickSubmit(); expect(io.write).toHaveBeenCalledTimes(1); expect(loadPendingShipmentProof(getWebSession(), 5001)).toEqual(pointer); });
  it("cold exact SUBMITTED means sent awaiting manual review, never approved", async () => { await mount(); await choose(); await clickSubmit(); io.read.mockResolvedValue({ state: "confirmed", eventType: "SUBMITTED", proofEventId: 5010, confirmedAt: review.asOf }); await cold(); expect(container.textContent).toContain("憑證已送出，仍須人工核款"); expect(loadPendingShipmentProof(getWebSession(), 5001)).toBeNull(); expect(io.write).toHaveBeenCalledTimes(1); });
  it("opaque upload failure preserves original unknown and cannot reupload", async () => { await mount(); await choose(); io.upload.mockRejectedValue(new Error("UPLOAD_TIMEOUT")); await clickSubmit(); const pointer = loadPendingShipmentProof(getWebSession(), 5001); expect(pointer).not.toBeNull(); await clickSubmit(); expect(io.upload).toHaveBeenCalledTimes(1); expect(io.write).not.toHaveBeenCalled(); io.read.mockClear(); await cold(); expect(io.read).toHaveBeenCalledTimes(1); expect(loadPendingShipmentProof(getWebSession(), 5001)).toEqual(pointer); });
  it("GET denied picker not exposed and forced submit cannot dispatch", async () => { io.progress.mockResolvedValue({ ...review, canSubmitProof: false }); io.latest.mockResolvedValue({ revision: 2, proofReview: { ...review, canSubmitProof: false }, dataReadAt: review.asOf }); await mount(); expect(nodes().some(n => n.tagName === "INPUT")).toBe(false); expect(io.upload).not.toHaveBeenCalled(); expect(io.write).not.toHaveBeenCalled(); });
  it("malformed saved lookup retains blocking unknown without writes", async () => { store.setItem(OPERATION_INDEX_KEY, "malformed"); await mount(); expect(container.textContent).toContain("勿重新送出"); expect(io.upload).not.toHaveBeenCalled(); expect(io.write).not.toHaveBeenCalled(); expect(props(button("送出憑證")).disabled).toBe(true); });
});
