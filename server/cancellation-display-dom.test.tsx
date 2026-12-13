import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { Socket } from "node:net";
import { HostNode, HostElement, HostDocument } from "./cancellation-display-host";
import { getWebSession, resetWebSession } from "../client/src/lib/v402W0/session";
import { ShipmentPrimaryStatus, ShipmentCancellationSummary } from "../client/src/components/shipmentActions/ShipmentPrimaryStatus";
import { ShipmentCancellationContent } from "../client/src/components/shipmentActions/ShipmentCancellationPanel";
import { AdminCancellationWorkspaceContent } from "../client/src/components/shipmentActions/AdminCancellationWorkspace";
import type { CancellationAdminAPI, CancellationView } from "../client/src/components/shipmentActions/contracts";
import { projectShipmentCancellation } from "../shared/shipmentCancellationDisplay";
vi.mock("../client/src/lib/trpc", () => ({ trpc: {} }));
let root: Root, container: HostElement, api: CancellationAdminAPI;
const key = "original_server_request_000001";
const view = (patch: Partial<CancellationView> = {}): CancellationView => ({ shipmentId: 693, shipmentNo: "SYNTHETIC-693", revision: 8, state: "PENDING_REVIEW", requestKey: key, canCancelDirect: false, canRequestReview: false, paid: true, invoiceStatus: "ISSUED", refundStatus: "MANUAL_REVIEW", reason: "變更安排", customerReason: "變更安排", reviewReason: null, blockReason: null, ...patch });
const metadata = (state: string) => ({ shipmentCancellationV1: { version: 1, requestKey: key, state, paid: true } });
function nodes(n: HostNode = container): HostElement[] { return [...(n instanceof HostElement ? [n] : []), ...n.childNodes.flatMap(nodes)]; }
function props(e: HostElement): any { return Reflect.get(e, Object.keys(e).find(k => k.startsWith("__reactProps$"))!); }
function button(text: string) { const e = nodes().find(n => n.tagName === "BUTTON" && n.textContent.includes(text)); if (!e) throw Error("BUTTON_NOT_FOUND:" + text + ":" + container.textContent); return e; }
async function click(text: string) { const e = button(text); await act(async () => { if (e.disabled || props(e).disabled) throw Error("DISABLED"); props(e).onClick(); await Promise.resolve(); }); }
async function mount(element: React.ReactElement) { await act(async () => root.render(element)); }
const changed = vi.fn();
beforeEach(async () => {
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => { throw Error("NO_NETWORK"); });
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("NO_FETCH"); }));
  const document = new HostDocument(), stored = new Map<string, string>();
  const window = { document, Node: HostNode, Element: HostElement, HTMLElement: HostElement, HTMLIFrameElement: class extends HostElement {}, addEventListener() {}, removeEventListener() {}, localStorage: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v), removeItem: (k: string) => stored.delete(k) } };
  document.defaultView = window;
  vi.stubGlobal("window", window); vi.stubGlobal("document", document); vi.stubGlobal("HTMLElement", HostElement); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("crypto", webcrypto);
  await resetWebSession(1); container = document.createElement("div"); root = createRoot(container as unknown as Element);
  api = { status: vi.fn(async () => view()), request: vi.fn(), queue: vi.fn(async () => [view()]), review: vi.fn(async () => view({ state: "VOID_PENDING", revision: 9, invoiceStatus: "VOID_PENDING" })) }; changed.mockClear();
});
afterEach(async () => { await act(async () => root.unmount()); expect(fetch).not.toHaveBeenCalled(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe("actual primary cancellation status and original authorized inline review", () => {
  it.each([["PENDING_REVIEW", "申請取消中"], ["VOID_PENDING", "取消處理中（發票作廢確認中）"], ["PAYMENT_CHECK_REQUIRED", "取消處理中（原付款待核對）"]])("renders %s instead of raw shipping fallback", async (state, label) => {
    const row = { status: "PENDING", cancellation: projectShipmentCancellation("PENDING", metadata(state)) };
    await mount(<><ShipmentPrimaryStatus row={row} fallback="已審核待安排出貨"/><ShipmentCancellationSummary row={row}/></>);
    expect(container.textContent).toContain(label); expect(container.textContent).not.toContain("已審核待安排出貨"); expect(container.textContent).toContain("取消不代表已退款");
    const status = nodes().find(n => props(n)?.["aria-label"] === "集運單主要狀態")!;
    expect(props(status).className).toContain("whitespace-normal"); expect(props(status).className).toContain("overflow-wrap:anywhere");
    expect(props(status).className).not.toMatch(/truncate|overflow-hidden|text-\[\d/);
  });
  it("does not render false cancellation terminal from journal and does render real terminal", async () => {
    await mount(<ShipmentPrimaryStatus row={{ status: "PENDING", cancellation: projectShipmentCancellation("PENDING", metadata("CANCELLED")) }} fallback="已審核待安排"/>);
    expect(container.textContent).toBe("取消進度待核對");
    await mount(<ShipmentPrimaryStatus row={{ status: "CANCELLED" }} fallback="原狀態"/>); expect(container.textContent).toBe("已取消");
  });
  it("admin detail exposes exact matching review immediately and does not mutate on mount", async () => {
    await mount(<ShipmentCancellationContent shipmentId={693} shipmentNo="SYNTHETIC-693" admin scope={getWebSession()} api={api} reviewAPI={api} onChanged={changed}/>);
    expect(container.textContent).toContain("取消狀態與管理審核"); expect(container.textContent).toContain("核對並核准取消"); expect(container.textContent).not.toContain("代提出取消／原單狀態");
    expect(api.review).not.toHaveBeenCalled(); expect(api.request).not.toHaveBeenCalled();
    expect(props(button("核對並核准取消")).className).toContain("min-h-11");
    await click("核對並核准取消"); expect(api.review).not.toHaveBeenCalled();
    expect(button("確認核准此原單取消").disabled).toBe(true);
    const input = nodes().find(n => n.tagName === "TEXTAREA")!;
    await act(async () => props(input).onChange({ target: { value: "已核對原付款與原票" } }));
    vi.mocked(api.status).mockResolvedValue(view({ state: "VOID_PENDING", revision: 9, invoiceStatus: "VOID_PENDING" }));
    await click("確認核准此原單取消");
    expect(api.review).toHaveBeenCalledTimes(1); expect(api.review).toHaveBeenCalledWith(expect.objectContaining({ shipmentId: 693, requestKey: key, expectedRevision: 8, decision: "APPROVE", reason: "已核對原付款與原票" }));
    expect(container.textContent).toContain("取消處理中（發票作廢確認中）"); expect(container.textContent).not.toContain("本單已取消");
  });
  it("VOID_PENDING inline offers original lookup but not second approval", async () => {
    vi.mocked(api.status).mockResolvedValue(view({ state: "VOID_PENDING", invoiceStatus: "VOID_PENDING" }));
    await mount(<ShipmentCancellationContent shipmentId={693} shipmentNo="SYNTHETIC-693" admin scope={getWebSession()} api={api} reviewAPI={api}/>);
    expect(container.textContent).toContain("查核原付款／發票作廢結果"); expect(container.textContent).not.toContain("核對並核准取消"); expect(api.review).not.toHaveBeenCalled();
    await click("查核原付款／發票作廢結果"); expect(api.review).toHaveBeenCalledWith(expect.objectContaining({ shipmentId: 693, requestKey: key, decision: "CHECK" }));
  });
  it("workspace is open and loads pending requests without hidden first-fold toggle", async () => {
    await mount(<AdminCancellationWorkspaceContent scope={getWebSession()} api={api} onOpenShipment={vi.fn()}/>);
    expect(api.queue).toHaveBeenCalledTimes(1); expect(container.textContent).toContain("取消申請・收起"); expect(container.textContent).toContain("SYNTHETIC-693"); expect(container.textContent).toContain("核對並核准取消"); expect(api.review).not.toHaveBeenCalled();
  });
  it("confirmed refund is displayed independently, never hardcoded manual forever", async () => {
    await mount(<ShipmentCancellationContent shipmentId={693} shipmentNo="SYNTHETIC-693" scope={getWebSession()} api={api} refundLabel="原付款已全額退款（依原退款紀錄）；物流取消狀態另列"/>);
    expect(container.textContent).toContain("原付款已全額退款"); expect(container.textContent).toContain("申請取消中"); expect(container.textContent).not.toContain("待人工核對處理；尚未自動退款");
  });
  it("old session review handler never dispatches after account change", async () => {
    await mount(<ShipmentCancellationContent shipmentId={693} shipmentNo="SYNTHETIC-693" admin scope={getWebSession()} api={api} reviewAPI={api}/>);
    await act(async () => resetWebSession(2)); await click("核對並核准取消"); expect(api.review).not.toHaveBeenCalled();
  });
});
