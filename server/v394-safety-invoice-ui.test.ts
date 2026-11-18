import { beforeEach, describe, expect, it, vi } from "vitest";
import React, { type ReactElement } from "react";
import type { MallAdminOrderDTO } from "../shared/mall";
type MutationCallbacks = { onSuccess: (result: { success: boolean; status?: string }) => unknown | Promise<unknown>; onError?: (error: { message: string }) => unknown };
type ElementProps = { children?: unknown; onClick?: () => void; onChange?: (event: { target: { value: string } }) => void; inputMode?: string; maxLength?: number; message?: string; retry?: () => void; disabled?: boolean };
const state = vi.hoisted(() => ({ values: [] as unknown[], cursor: 0, data: { orderId: 1, invoiceId: 9, revision: 1, invoiceStatus: "ISSUED", voidState: null as string | null, confirmedAllowanceAmount: "0.00" }, error: null as null | { message: string }, callbacks: {} as Record<string, MutationCallbacks>, mutations: { void: vi.fn(), allowance: vi.fn(), issue: vi.fn() }, refetch: vi.fn(), toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
// Preserve actual React elements and component logic; this historical suite models hooks, not DOM reconciliation.
vi.mock("react", async original => ({ ...await original<typeof import("react")>(), useState: (initial: unknown) => {
  const index = state.cursor++; if (index >= state.values.length) state.values.push(typeof initial === "function" ? initial() : initial);
  return [state.values[index], (value: unknown) => { state.values[index] = typeof value === "function" ? value(state.values[index]) : value; }];
}, useRef: (initial: unknown) => { const index = state.cursor++; if (index >= state.values.length) state.values.push({ current: initial }); return state.values[index]; } }));
vi.mock("sonner", () => ({ toast: state.toast }));
vi.mock("/home/ubuntu/piggy-code-review/client/src/lib/trpc.ts", () => ({ trpc: {
  adminRoles: { myPermissions: { useQuery: () => ({ data: ["invoices"], isLoading: false, error: null }) } },
  admin: { invoices: {
    mallState: { useQuery: () => ({ data: state.data, error: state.error, isLoading: false, refetch: state.refetch }) },
    void: { useMutation: (opts: MutationCallbacks) => { state.callbacks.void = opts; return { mutate: state.mutations.void, isPending: false }; } },
    allowance: { useMutation: (opts: MutationCallbacks) => { state.callbacks.allowance = opts; return { mutate: state.mutations.allowance, isPending: false }; } },
  } },
  mallAdmin: { issueInvoice: { useMutation: (opts: MutationCallbacks) => { state.callbacks.issue = opts; return { mutate: state.mutations.issue, isPending: false }; } } },
} }));
import { MallInvoiceFinance, OrderDetailView } from "../client/src/pages/admin/v394/OrderDetail";
function elements(value: unknown): ReactElement<ElementProps>[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!React.isValidElement<ElementProps>(value)) return [];
  return [value, ...elements(value.props.children)];
}
function text(value: unknown): string { return Array.isArray(value) ? value.map(text).join("") : React.isValidElement<ElementProps>(value) ? text(value.props.children) : value == null || typeof value === "boolean" ? "" : String(value); }
function click(tree: ReactElement, label: string) { const button = elements(tree).find(node => node.props.onClick && text(node.props.children) === label); if (!button?.props.onClick) throw new Error(`MISSING_CALLBACK:${label}`); button.props.onClick(); }
function input(tree: ReactElement, value: string, numeric = false) { const node = elements(tree).find(node => node.props.onChange && (numeric ? node.props.inputMode === "numeric" : node.props.maxLength === 1000)); if (!node?.props.onChange) throw new Error("MISSING_INPUT_CALLBACK"); node.props.onChange({ target: { value } }); }
const order = (): MallAdminOrderDTO => ({ id: 1, orderNo: "TEST", userId: null, revision: 1, status: "RETURN_REQUESTED", paymentStatus: "APPROVED", amount: "400.00", currency: "TWD", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", expiresAt: null, invoiceStatus: "ISSUED", invoiceNumber: "AB12345678", invoiceSnapshot: { type: "PERSONAL", taxId: "", invoiceTitle: "", email: "" }, recipientSnapshot: { name: "測試", phone: "測試", address: "測試" }, paymentWindowHours: null, customerNote: null, payments: [], items: [], groups: [], returns: [], events: [] });
const refresh = vi.fn();
function draw(view = () => MallInvoiceFinance({ order: order(), refresh })) { state.cursor = 0; return view(); }
beforeEach(() => { vi.clearAllMocks(); state.values = []; state.cursor = 0; state.error = null; state.data = { orderId: 1, invoiceId: 9, revision: 1, invoiceStatus: "ISSUED", voidState: null, confirmedAllowanceAmount: "0.00" }; refresh.mockResolvedValue(undefined); state.refetch.mockResolvedValue(undefined); vi.stubGlobal("React", React); });
describe("invoice safety actual React financial workflow callbacks", () => {
  it("confirmed void submits bound order+invoice+revision+reason and refreshes real status", async () => {
    click(draw(), "財務申請整張作廢"); input(draw(), "測試退款作廢"); click(draw(), "確認財務處理");
    expect(state.mutations.void).toHaveBeenCalledWith({ id: 9, orderId: 1, expectedRevision: 1, reason: "測試退款作廢" });
    await state.callbacks.void.onSuccess({ success: true, status: "VOIDED" }); expect(refresh).toHaveBeenCalledTimes(1); expect(state.refetch).toHaveBeenCalledTimes(1); expect(state.toast.success).toHaveBeenCalled();
  });
  it("unknown void renders query action and failed response never shows fake successful void", async () => {
    state.data.voidState = "UNKNOWN"; click(draw(), "查詢原作廢結果"); input(draw(), "測試退款作廢"); click(draw(), "確認財務處理");
    await state.callbacks.void.onSuccess({ success: false, status: "ISSUED" }); expect(state.toast.success).not.toHaveBeenCalled(); expect(state.toast.info).toHaveBeenCalled();
  });
  it("missing original sourceLineIndex contract cannot offer free-form allowance or refund", () => {
    const tree = draw();
    expect(text(tree)).toContain("逐项折讓需完整原品項來源及商城專用接口，不能自由填品名");
    expect(elements(tree).filter(node => node.props.onClick && text(node.props.children).includes("折讓／"))).toEqual([]);
    expect(state.mutations.allowance).not.toHaveBeenCalled();
  });
  it("stale financial revision stops request and permission/query error provides actual refetch callback", async () => {
    state.data.revision = 2; click(draw(), "財務申請整張作廢"); input(draw(), "測試"); click(draw(), "確認財務處理"); expect(state.mutations.void).not.toHaveBeenCalled(); expect(refresh).toHaveBeenCalled();
    state.error = { message: "FORBIDDEN" }; const failure = elements(draw()).find(node => node.props.message === "資料暫時無法取得，請只重新讀取。"); expect(failure).toBeDefined(); if (!failure?.props.retry) throw new Error("MISSING_ERROR_REFETCH_CALLBACK"); failure.props.retry(); expect(state.refetch).toHaveBeenCalled();
  });
  it("ISSUING invoice despite return guard exposes actual original-key query confirmation instead of dead issue button", () => {
    const view = () => OrderDetailView({ order: { ...order(), invoiceStatus: "ISSUING", invoiceNumber: null }, refresh });
    const label = "同步原發票處理狀態"; const tree = draw(view); const button = elements(tree).find(node => text(node.props.children) === label && node.props.onClick); expect(button?.props.disabled).toBe(false);
    click(tree, label); click(draw(view), "確認同步原意圖"); expect(state.mutations.issue).toHaveBeenCalledWith({ orderId: 1 });
  });
});
