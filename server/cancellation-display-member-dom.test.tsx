import React, { act } from "react";
import { createRequire } from "node:module";
import { Socket } from "node:net";
import { beforeAll, beforeEach, afterEach, afterAll, describe, it, expect, vi } from "vitest";
import type { Root } from "react-dom/client";
import type { ShipmentDetail as Detail } from "../client/src/types/shipment";
const { JSDOM } = createRequire(import.meta.url)("/home/ubuntu/reports/pkg-fix-20261130/tools/users-qa/node_modules/jsdom");
const h = vi.hoisted(() => ({ features: { data: undefined, isLoading: true, isError: false } as {data: {walletEnabled: boolean; furnitureEnabled: boolean} | undefined; isLoading: boolean; isError: boolean}, location: "/dashboard/wallet", navigate: vi.fn(), canvas: vi.fn(), save: vi.fn(), error: vi.fn(), success: vi.fn(), open: vi.fn(), lock: vi.fn(), shipFeatures: false, fresh: {} as unknown }));
vi.mock("../client/src/_core/hooks/useAuth", () => ({ useAuth: () => ({ loading: false, user: { id: 7, name: "Synthetic" }, logout: vi.fn() }) }));
vi.mock("../client/src/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (s: string) => s }) }));
vi.mock("../client/src/components/LanguageSwitcher", () => ({ LanguageSwitcher: () => null, LanguageMenuItems: () => null }));
vi.mock("../client/src/hooks/useMobile", () => ({ useIsMobile: () => false }));
vi.mock("wouter", () => ({ useLocation: () => [h.location, h.navigate], useSearch: () => "" }));
vi.mock("../client/src/components/ui/sidebar", () => ({ SidebarProvider: "div", Sidebar: ({disableTransition: _d, collapsible: _c, ...p}: Record<string, unknown>) => <aside {...p} />, SidebarContent: "div", SidebarFooter: "footer", SidebarHeader: "header", SidebarInset: "div", SidebarMenu: "ul", SidebarMenuButton: ({isActive: _a, tooltip: _t, ...p}: Record<string, unknown>) => <button {...p} />, SidebarMenuItem: "li", SidebarTrigger: "button", useSidebar: () => ({ state: "expanded", toggleSidebar: vi.fn() }) }));
vi.mock("../client/src/components/ui/dropdown-menu", () => ({ DropdownMenu: "div", DropdownMenuContent: "div", DropdownMenuItem: "div", DropdownMenuSeparator: "hr", DropdownMenuTrigger: ({asChild: _a, ...p}: Record<string, unknown>) => <div {...p} /> }));
vi.mock("../client/src/components/ui/avatar", () => ({ Avatar: "span", AvatarFallback: "span" }));
vi.mock("../client/src/lib/trpc", () => ({ trpc: { useUtils: () => ({cashWallet: {invalidate: vi.fn()}, shipments: {paymentProgress: {invalidate: vi.fn()}, getById: {fetch: async () => h.fresh}}}), public: { clientFeatures: {useQuery: () => h.features} }, notifications: {badgeCounts: {useQuery: () => ({data: {}})}} } }));
vi.mock("../client/src/lib/v402WS/state", async () => {
  const s = await import("../client/src/lib/v402W0/session");
  return { useWSSession: () => s.getWebSession(), useWSRead: () => ({value: {walletEnabled: h.shipFeatures}}) };
});
vi.mock("../client/src/lib/v402WS/components", () => ({ FeeSummary: () => <p>Fee summary</p>, FeeDocumentMeta: () => null, LogisticsInfo: () => null, ShipmentProofPanel: () => null, feeSummaryForShipment: () => ({}), shipmentFeeDocument: () => ({}), wsFeeHtml: () => "<p>synthetic fee</p>" }));
vi.mock("../client/src/components/completionUI", () => ({ MemberShipmentCompletion: () => null }));
vi.mock("../client/src/components/SeaExpressShipmentPacking", () => ({ SeaExpressShipmentSummary: () => null, SeaExpressPendingCreate: () => null }));
vi.mock("../client/src/components/AdditionalServices", () => ({ AdditionalServices: () => null }));
vi.mock("../client/src/components/CashShipmentPayPanel1211", () => ({ CashShipmentPayPanel1211: ({onLock, onApplied}: {onLock: (v: boolean) => void; onApplied: (v: unknown) => void}) => <><button onClick={() => onLock(true)}>Synthetic lock</button><button onClick={() => onApplied({operationId: "original", paymentId: 71, feeCents: "20000", cashAppliedCents: "12345", remainingTransferCents: "7655", revision: 4})}>Synthetic original confirmed authority</button></> }));
vi.mock("html2canvas", () => ({ default: h.canvas }));
vi.mock("jspdf", () => ({ jsPDF: class { save = h.save; addPage() {} addImage() {} } }));
vi.mock("sonner", () => ({ toast: {error: h.error, success: h.success} }));
let dom: InstanceType<typeof JSDOM>, host: HTMLDivElement, root: Root;
let createRoot: typeof import("react-dom/client").createRoot;
let UserDashboardLayout: typeof import("../client/src/components/UserDashboardLayout").default;
let ShipmentCard: typeof import("../client/src/pages/dashboard/Shipments").ShipmentCard;
let ShipmentDetail: typeof import("../client/src/pages/dashboard/Shipments").ShipmentDetail;
const canvas = { width: 100, height: 100, toDataURL: () => "data:image/png;base64,synthetic" };
const detail = { id: 41, userId: 7, revision: 3, shipmentNo: "SYNTH-41", status: "PENDING_PAYMENT", recipientName: "Synthetic", phone: "0900000000", shippingAddress: "Synthetic address", createdAt: "2026-12-11T00:00:00Z", proofReview: {}, packages: [], cashFunding: { shipmentId: 41, userId: 7, revision: 3, kind: "NONE" } } as unknown as Detail;
const saved = new Map<string, PropertyDescriptor | undefined>();
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", {url: "http://localhost/dashboard/wallet", pretendToBeVisual: true});
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event", "MouseEvent", "MutationObserver", "localStorage", "IS_REACT_ACT_ENVIRONMENT"]) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : dom.window[key] });
  }
  ({createRoot} = await import("react-dom/client"));
  ({default: UserDashboardLayout} = await import("../client/src/components/UserDashboardLayout"));
  ({ShipmentDetail, ShipmentCard} = await import("../client/src/pages/dashboard/Shipments"));
});
beforeEach(async () => {
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => { throw Error("PARENT_GUARDS_NETWORK_FORBIDDEN"); });
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("PARENT_GUARDS_FETCH_FORBIDDEN"); }));
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { queueMicrotask(() => cb(0)); return 1; });
  const {resetWebSession} = await import("../client/src/lib/v402W0/session"); await resetWebSession(7);
  h.features = {data: undefined, isLoading: true, isError: false}; h.location = "/dashboard/wallet";
  h.shipFeatures = false; h.navigate.mockReset(); h.canvas.mockReset().mockResolvedValue(canvas); h.save.mockReset(); h.error.mockReset(); h.success.mockReset(); h.open.mockReset();
  vi.spyOn(window, "open").mockImplementation(h.open);
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); expect(fetch).not.toHaveBeenCalled(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
afterAll(() => { dom.window.close(); for (const [key, descriptor] of Array.from(saved)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); } });
async function layout() { await act(async () => root.render(<UserDashboardLayout><p>Wallet child</p></UserDashboardLayout>)); }
async function shipment(locked = false) { await act(async () => root.render(<ShipmentDetail detail={detail} cashLocked={locked} />)); }
function button(label: string) { const b = Array.from(host.querySelectorAll("button")).find(b => b.textContent === label); expect(b).toBeTruthy(); return b!; }
async function click(label: string, detail = 1) { await act(async () => { button(label).dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true, detail})); await Promise.resolve(); }); }

import { projectShipmentCancellation } from '../shared/shipmentCancellationDisplay';
vi.mock('../client/src/components/shipmentActions/ShipmentPaymentPanel', () => ({ ShipmentPaymentPanel: ({blocked}: {blocked: boolean}) => <div data-payment-blocked={blocked}>原付款查詢入口保留</div>, ShipmentPaymentCTA: () => <button>繼續付款</button> }));
vi.mock('../client/src/components/shipmentActions/ShipmentCancellationPanel', () => ({ ShipmentCancellationPanel: () => <p>本單取消詳情</p> }));
describe('actual member Web list/detail cancellation primary display', () => {
  it.each([['PENDING_REVIEW','申請取消中'],['VOID_PENDING','取消處理中（發票作廢確認中）'],['PAYMENT_CHECK_REQUIRED','取消處理中（原付款待核對）']])('actual list card %s no false shipment ready or continue payment', async (state, label) => {
    const row = { ...detail, status: 'PENDING_PAYMENT', cancellation: projectShipmentCancellation('PENDING_PAYMENT', { shipmentCancellationV1: { version: 1, requestKey: 'original_key_001', state, paid: true } }) };
    await act(async () => root.render(<ShipmentCard shipment={row} onView={vi.fn()} onPay={vi.fn()} onCancel={vi.fn()}/>));
    expect(host.textContent).toContain(label); expect(host.textContent).not.toContain('繼續付款'); expect(host.textContent).toContain('取消不代表已退款');
    expect(host.querySelector('[aria-label="集運單主要狀態"]')?.textContent).toBe(label);
  });
  it('actual detail primary status comes before logistics and fee details while raw status remains unchanged', async () => {
    const row = { ...detail, status: 'PENDING', cancellation: projectShipmentCancellation('PENDING', { shipmentCancellationV1: { version: 1, requestKey: 'original_key_001', state: 'VOID_PENDING', paid: true } }) } as Detail;
    await act(async () => root.render(<ShipmentDetail detail={row}/>));
    const content = host.textContent!;
    expect(content).toContain('取消處理中（發票作廢確認中）'); expect(host.querySelector('[aria-label="物流進度"]')).not.toBeNull(); expect(content.indexOf('取消處理中')).toBeLessThan(content.indexOf('物流歷程'));
    expect(content).not.toContain('目前狀態：已審核，待安排'); expect(content).toContain('原付款查詢入口保留');
    expect(host.querySelector('[data-payment-blocked="true"]')).not.toBeNull();
    expect(row.status).toBe('PENDING');
  });
  it('actual cancelled list retains original confirmed refund label separately', async () => {
    const row = { ...detail, status: 'CANCELLED', cancellation: { ...projectShipmentCancellation('CANCELLED'), refundState: 'REFUNDED', refundLabel: '原付款已全額退款（依原退款紀錄）；物流取消狀態另列' } };
    await act(async () => root.render(<ShipmentCard shipment={row} onView={vi.fn()} onPay={vi.fn()} onCancel={vi.fn()}/>));
    expect(host.querySelector('[aria-label="集運單主要狀態"]')?.textContent).toBe('已取消'); expect(host.textContent).toContain('原付款已全額退款'); expect(host.textContent).not.toContain('繼續付款');
  });
});
