import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const io = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn(), write: vi.fn(), invalidate: vi.fn(), success: vi.fn(), error: vi.fn(), message: vi.fn(), current: null as any }));
vi.mock("@/lib/trpc", () => {
  const utils = { admin: { shipments: { list: { fetch: io.list, invalidate: io.invalidate }, getById: { fetch: io.detail, invalidate: io.invalidate } }, badgeCounts: { invalidate: io.invalidate } } };
  const mutation = (opts?: any) => ({ isPending: false, mutate: async (input: any) => { try { const value = await io.write(input); await opts?.onSuccess?.(value); } catch (e) { opts?.onError?.(e); } }, mutateAsync: async (input: any) => io.write(input) });
  return { trpc: { useUtils: () => utils, admin: { shipments: { updateStatus: { useMutation: mutation }, sendOverdueReminders: { useMutation: () => ({}) }, export: { useMutation: () => ({}) }, getById: { useQuery: () => ({}) }, getByIds: { useQuery: () => ({}) } }, settings: { get: { useQuery: () => ({}) } }, badgeCounts: { useQuery: () => ({}) } } } };
});
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock("@/components/RecoverableSection", () => ({ RecoverableSection: ({ children }: any) => <section>{children}</section> }));
vi.mock("@/components/completionUI", () => ({ StaffShipmentCompletion: () => null }));
vi.mock("@/components/SeaExpressShipmentPacking", () => ({ SeaExpressPackingEditor: () => null }));
vi.mock("../client/src/pages/admin/v402WA/ShipmentDisplay", () => ({ ShipmentFreshness: () => null, PublicReasonSelect: () => null }));
vi.mock("../client/src/pages/admin/v402WA/ShipmentReasonDialog", () => ({ ShipmentReasonDialog: () => null }));
vi.mock("../client/src/pages/admin/v411ProofReviewDialog", async original => ({ ...await original<any>(), V411ProofReviewDialog: () => null }));
vi.mock("@/components/ui/button", () => ({ Button: ({ children, variant, size, asChild, ...props }: any) => <button {...props}>{children}</button> }));
vi.mock("@/components/ui/dialog", () => ({ Dialog: ({ open, children }: any) => open ? <div>{children}</div> : null, DialogContent: ({ children }: any) => <div>{children}</div>, DialogHeader: ({ children }: any) => <header>{children}</header>, DialogTitle: ({ children }: any) => <h2>{children}</h2>, DialogFooter: ({ children }: any) => <footer>{children}</footer>, DialogClose: ({ children }: any) => children }));
vi.mock("@/components/ui/select", () => ({ Select: ({ value, onValueChange, disabled, children }: any) => <select value={value} disabled={disabled} onChange={e => onValueChange(e.target.value)}>{children}</select>, SelectContent: ({ children }: any) => <optgroup>{children}</optgroup>, SelectItem: ({ value, children }: any) => <option value={value}>{children}</option>, SelectTrigger: () => null, SelectValue: () => null }));
vi.mock("@/components/ui/checkbox", () => ({ Checkbox: ({ checked, onCheckedChange }: any) => <input type="checkbox" checked={checked} onChange={() => onCheckedChange(!checked)} /> }));
vi.mock("@/components/ui/input", () => ({ Input: (props: any) => <input {...props} /> }));
vi.mock("@/components/ui/textarea", () => ({ Textarea: (props: any) => <textarea {...props} /> }));
vi.mock("@/components/ui/progress", () => ({ Progress: () => null }));
vi.mock("react-to-print", () => ({ useReactToPrint: () => () => {} }));
vi.mock("sonner", () => ({ toast: { success: io.success, error: io.error, message: io.message } }));
import AdminShipments from "../client/src/pages/admin/AdminShipments";
import { resetWebSession } from "../client/src/lib/v402W0/session";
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
  get options(): HostElement[] { const collect = (n: HostNode): HostElement[] => [...(n instanceof HostElement && n.tagName === "OPTION" ? [n] : []), ...n.childNodes.flatMap(collect)]; return this.childNodes.flatMap(collect); }
  setAttribute(k: string, v: string) { this.attributes.set(k, String(v)); } getAttribute(k: string) { return this.attributes.get(k) ?? null; } removeAttribute(k: string) { this.attributes.delete(k); } focus() {} click() {}
}
class HostDocument extends HostNode {
  documentElement: HostElement; body: HostElement; activeElement: HostElement; defaultView: any; visibilityState = "visible";
  constructor() { super(9, "#document"); this.ownerDocument = this; this.documentElement = this.createElement("html"); this.body = this.createElement("body"); this.activeElement = this.body; }
  createElement(name: string) { const e = new HostElement(name); e.ownerDocument = this; return e; } createElementNS(_n: string, name: string) { return this.createElement(name); } createTextNode(v: string) { const n = new HostNode(3, "#text", v); n.ownerDocument = this; return n; }
}

let container: HostElement, root: Root;
function nodes(n: HostNode = container): HostElement[] { return [...(n instanceof HostElement ? [n] : []), ...n.childNodes.flatMap(c => nodes(c))]; }
function props(e: HostElement): any { const key = Object.keys(e).find(k => k.startsWith("__reactProps$")); if (!key) throw new Error("NO_PROPS"); return (e as any)[key]; }
function find(tag: string, match: (p: any, e: HostElement) => boolean) { const e = nodes().find(n => n.tagName === tag && match(props(n), n)); if (!e) throw new Error(`NO_${tag}`); return e; }
function button(text: string) { return find("BUTTON", (_p, n) => n.textContent === text); }
async function click(e: HostElement) { await act(async () => { await props(e).onClick(); }); }
async function change(e: HostElement, value: string) { await act(async () => { props(e).onChange({ target: { value } }); }); }
async function mount() { await act(async () => root.render(<AdminShipments />)); }
const fixture = () => ({ id: 9667, shipmentNo: "SYNTHETIC-LOGISTICS-UI", recipientName: "Synthetic recipient", userId: 9100, status: "PROCESSING", revision: 4, totalCost: 38450, totalWeight: 1404, totalCbm: 5.98, containerDate: new Date("2026-11-24T00:00:00Z"), loadingDate: null, completedAt: null, packageCount: 5, adminNote: "original note", trackingNumberTW: null, paymentMethod: "TRANSFER", createdAt: new Date("2026-11-21T00:00:00Z"), packages: [], shipmentBoxes: [], statusEvents: [], breakdownJson: { reportTitle: "Synthetic original sea", finalTotal: 38450 } });
beforeEach(async () => {
  vi.clearAllMocks(); await resetWebSession(9090);
  const d = new HostDocument(); const w = { document: d, Node: HostNode, Element: HostElement, HTMLElement: HostElement, HTMLIFrameElement: class extends HostElement {}, addEventListener() {}, removeEventListener() {} }; d.defaultView = w;
  vi.stubGlobal("window", w); vi.stubGlobal("document", d); vi.stubGlobal("HTMLElement", HostElement); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("confirm", () => true);
  io.current = fixture(); io.list.mockImplementation(async () => ({ data: [{ ...io.current }], total: 1 })); io.detail.mockImplementation(async () => ({ ...io.current })); io.invalidate.mockResolvedValue(undefined);
  io.write.mockImplementation(async input => { io.current = { ...io.current, ...input, revision: io.current.revision + 1 }; return { success: true }; });
  container = d.createElement("div"); root = createRoot(container as any);
});
afterEach(async () => { await act(async () => root.unmount()); vi.unstubAllGlobals(); });
describe("actual AdminShipments ReactDOM with real useWARead (inert host, not browser)", () => {
  it("PROCESSING edit offers only current and legal target options", async () => { await mount(); await click(find("BUTTON", p => p.title === "編輯")); const select = find("SELECT", p => p.value === "PROCESSING"); const options = nodes(select).filter(n => n.tagName === "OPTION").map(n => props(n).value); expect(options).toEqual(["PROCESSING", "CUSTOMS_INSPECTION", "SHIPPED"]); });
  it("untouched save does not POST and retains original cost/container date", async () => { await mount(); await click(find("BUTTON", p => p.title === "編輯")); await click(button("更新")); expect(io.write).not.toHaveBeenCalled(); expect(io.message).toHaveBeenCalledWith("沒有實際更動，未送出更新。"); });
  it("single SHIPPED sends only actual change, truly reloads list and open detail", async () => { await mount(); await click(find("BUTTON", p => p.title === "查看詳情")); const before = [io.list.mock.calls.length, io.detail.mock.calls.length]; await click(find("BUTTON", p => p.title === "編輯")); await change(find("SELECT", p => p.value === "PROCESSING"), "SHIPPED"); await click(button("更新")); expect(io.write).toHaveBeenCalledWith({ id: 9667, expectedRevision: 4, status: "SHIPPED" }); expect(io.list.mock.calls.length).toBeGreaterThan(before[0]); expect(io.detail.mock.calls.length).toBeGreaterThan(before[1]); expect(io.current.totalCost).toBe(38450); expect(io.current.containerDate).toEqual(new Date("2026-11-24T00:00:00Z")); expect(container.textContent).toContain("台灣派送中"); });
  it("note-only save requires no fee reason and omits unchanged status/money/date", async () => { await mount(); await click(find("BUTTON", p => p.title === "編輯")); await change(find("TEXTAREA", p => p.value === "original note"), "new logistics note"); await click(button("更新")); expect(io.write).toHaveBeenCalledWith({ id: 9667, expectedRevision: 4, adminNote: "new logistics note" }); expect(io.error).not.toHaveBeenCalled(); });
  it("explicit container-date-only edit never manufactures cost or same status", async () => { await mount(); await click(find("BUTTON", p => p.title === "編輯")); await change(find("INPUT", p => p.type === "date" && p.value === "2026-11-24"), "2026-11-25"); await click(button("更新")); expect(io.write).toHaveBeenCalledWith({ id: 9667, expectedRevision: 4, containerDate: "2026-11-25" }); });
  it("PROCESSING has selectable batch checkbox and logistics only targets", async () => { await mount(); await click(button("批量操作")); const cb = find("INPUT", p => p.type === "checkbox"); await change(cb, ""); const select = find("SELECT", p => p.value === ""); expect(nodes(select).filter(n => n.tagName === "OPTION").map(n => props(n).value)).toEqual(["CUSTOMS_INSPECTION", "SHIPPED"]); await change(select, "SHIPPED"); const before = io.list.mock.calls.length; await click(button("確認 (1)")); expect(io.write).toHaveBeenCalledWith(expect.objectContaining({ id: 9667, expectedRevision: 4, status: "SHIPPED" })); expect(io.list.mock.calls.length).toBeGreaterThan(before); });
  it("batch known failure displays business reason not generic or SQL", async () => { io.write.mockRejectedValue({ data: { code: "CONFLICT" }, message: "SOURCE_EVIDENCE_REQUIRED" }); await mount(); await click(button("批量操作")); await change(find("INPUT", p => p.type === "checkbox"), ""); await change(find("SELECT", p => p.value === ""), "SHIPPED"); await click(button("確認 (1)")); expect(container.textContent).toContain("來源關聯未通過核驗"); expect(container.textContent).toContain("#9667"); });
});

describe("2026-11-27 shipment rejection and partial-success regression", () => {
  const preconditions = [
    "尚未取得原核款證據，請回集運單核款流程確認",
    "原箱或包裹資料不完整，請先核對，不會自動補箱",
  ];
  it.each(preconditions)("single update retains exact approved rejection: %s", async message => {
    const original = { ...fixture(), status: "PENDING", containerDate: null };
    io.current = original;
    io.write.mockRejectedValue({ data: { code: "PRECONDITION_FAILED" }, message });
    await mount();
    await click(find("BUTTON", p => p.title === "編輯"));
    await change(find("SELECT", p => p.value === "PENDING"), "PROCESSING");
    await click(button("更新"));
    expect(io.write).toHaveBeenCalledWith({ id: original.id, expectedRevision: 4, status: "PROCESSING" });
    expect(io.error).toHaveBeenCalledWith(message);
    expect(io.current).toEqual(original);
    expect(io.success).not.toHaveBeenCalled();
    expect(container.textContent).toContain("更新集運單 - SYNTHETIC-LOGISTICS-UI");
  });
  it("mixed batch preserves failed selections, reports each safe reason, and never retries successful rows", async () => {
    const rows = [0, 1, 2, 3].map(offset => ({ ...fixture(), id: 9667 + offset, shipmentNo: `SYNTHETIC-BATCH-${offset}`, status: "PENDING", containerDate: null }));
    const originalFailures = rows.slice(1).map(row => ({ ...row }));
    io.list.mockImplementation(async () => ({ data: rows.map(row => ({ ...row })), total: rows.length }));
    io.write.mockImplementation(async input => {
      if (input.id === 9668 || input.id === 9669) throw { data: { code: "PRECONDITION_FAILED" }, message: preconditions[input.id - 9668] };
      if (input.id === 9670) throw { data: { code: "INTERNAL_SERVER_ERROR" }, message: "select * from shipments password=secret postgresql://user:password@host/db" };
      const row = rows.find(row => row.id === input.id)!;
      Object.assign(row, { status: input.status, revision: row.revision + 1 });
      return { success: true };
    });
    await mount();
    await click(button("批量操作"));
    await click(button("全選可作業"));
    await change(find("SELECT", p => p.value === ""), "PROCESSING");
    await click(button("確認 (4)"));
    expect(io.write.mock.calls.map(([input]) => input.id)).toEqual([9667, 9668, 9669, 9670]);
    expect(rows[0]).toMatchObject({ status: "PROCESSING", revision: 5 });
    expect(rows.slice(1)).toEqual(originalFailures);
    expect(container.textContent).toContain("成功 1 筆／失敗 3 筆");
    for (const message of preconditions) expect(container.textContent).toContain(message);
    for (const id of [9668, 9669, 9670]) expect(container.textContent).toContain(`#${id}`);
    expect(container.textContent).toContain("暫時無法取得資料，請稍後再試。");
    expect(container.textContent).not.toMatch(/select \*|password=|postgresql:\/\//);
    expect(io.error.mock.calls.flat().join(" ")).not.toMatch(/select \*|password=|postgresql:\/\//);
    const checkboxes = nodes().filter(node => node.tagName === "INPUT" && props(node).type === "checkbox");
    expect(checkboxes.map(node => props(node).checked)).toEqual([false, true, true, true]);
    await click(button("確認 (3)"));
    expect(io.write.mock.calls.map(([input]) => input.id)).toEqual([9667, 9668, 9669, 9670, 9668, 9669, 9670]);
  });
});
