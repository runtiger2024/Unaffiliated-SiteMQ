import { beforeEach, describe, expect, it, vi } from "vitest";
import React, { type ReactElement } from "react";
import type { MallAdminOrderDTO, MallReturnDTO } from "../shared/mall";
const state = vi.hoisted(() => ({ values: [] as unknown[], cursor: 0, callbacks: {} as Record<string, any>, review: vi.fn(), refund: vi.fn(), toast: { success: vi.fn(), error: vi.fn() }, pending: false }));
vi.mock("react", async original => ({ ...await original<typeof import("react")>(), useState: (initial: unknown) => {
  const index = state.cursor++; if (index >= state.values.length) state.values.push(typeof initial === "function" ? initial() : initial);
  return [state.values[index], (value: unknown) => { state.values[index] = typeof value === "function" ? value(state.values[index]) : value; }];
} }));
vi.mock("sonner", () => ({ toast: state.toast }));
vi.mock("/home/ubuntu/piggy-code-review/client/src/lib/trpc.ts", () => ({ trpc: { mallAdmin: {
  reviewReturn: { useMutation: (opts: any) => { state.callbacks.review = opts; return { mutate: state.review, isPending: state.pending }; } },
  recordRefund: { useMutation: (opts: any) => { state.callbacks.refund = opts; return { mutate: state.refund, isPending: state.pending }; } },
} } }));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => { throw new Error("UI_DB_IMPORT_FORBIDDEN"); });
import { ReturnReview } from "../client/src/pages/admin/v394/ReturnReview";
import { returnReceiveBlock, returnRefundReceiptBlock } from "../client/src/pages/admin/v394/helpers";
type Element = ReactElement<any>;
function elements(value: any): Element[] { if (Array.isArray(value)) return value.flatMap(elements); if (!React.isValidElement(value)) return []; const node = value as Element; return [node, ...elements(node.props.children)]; }
function text(value: any): string { return Array.isArray(value) ? value.map(text).join("") : React.isValidElement(value) ? text((value as Element).props.children) : value == null || typeof value === "boolean" ? "" : String(value); }
function click(tree: Element, label: string) { const button = elements(tree).find(n => n.props.onClick && text(n.props.children) === label); if (!button || button.props.disabled) throw new Error(`MISSING_OR_DISABLED_CALLBACK:${label}`); button.props.onClick(); }
function field(tree: Element, label: string, value: string) { const node = elements(tree).find(n => n.props.label === label && n.props.onChange); if (!node) throw new Error(`MISSING_FIELD:${label}`); node.props.onChange(value); }
function choose(tree: Element, id: number) { const label = `測試商品${id} · TEST-${id} · 1 件已實收`; const node = elements(tree).find(n => n.props.label === label && n.props.onChange); if (!node) throw new Error(`MISSING_RECEIPT:${id}`); node.props.onChange(true); }
function submit(tree: Element) { const form = elements(tree).find(n => n.type === "form"); if (!form) throw new Error("MISSING_FORM"); form.props.onSubmit({ preventDefault: () => {} }); }
let order: MallAdminOrderDTO;
let request: MallReturnDTO;
const date = "2026-01-01T00:00:00Z";
const refresh = vi.fn();
function draw() { state.cursor = 0; return ReturnReview({ order, request, refresh }); }
function fieldsForRefund() { const tree = draw(); field(tree, "退款金額（TWD）", "400"); field(tree, "銀行交易參考", "TEST-BANK-REF"); field(tree, "實際退款時間（本地時間）", "2026-01-02T08:00"); }
beforeEach(() => {
  vi.clearAllMocks(); state.values = []; state.cursor = 0; state.pending = false; refresh.mockResolvedValue(undefined);
  request = { id: 1, orderId: 1, status: "APPROVED", reason: "測試退貨", reviewReason: "核准", refundedAmount: null, bankReference: null, refundedAt: null, requestedAt: date, reviewedAt: date, receivedAt: null };
  order = { id: 1, orderNo: "TEST", userId: 11, revision: 1, status: "RETURN_REQUESTED", paymentStatus: "APPROVED", amount: "400.00", currency: "TWD", createdAt: date, updatedAt: date, expiresAt: null, invoiceStatus: "NONE", invoiceNumber: null, invoiceSnapshot: { type: "PERSONAL", taxId: "", invoiceTitle: "", email: "" }, recipientSnapshot: { name: "測試", phone: "測試", address: "測試" }, paymentWindowHours: null, customerNote: null, payments: [{ id: 1, orderId: 1, groupId: null, quoteId: null, purpose: "BASE", amount: "400.00", currency: "TWD", status: "APPROVED", proofUrl: null, bankLastFive: null, note: null, submittedAt: date, reviewedAt: date, reviewReason: null, createdAt: date, updatedAt: date }], items: [1, 2].map(id => ({ id, orderId: 1, groupId: 1, productId: 1, skuId: 1, quantity: 1, deliveryMode: "WAREHOUSE", saleMode: "IN_STOCK", warehouseId: 7, leadTimeDays: null, batchKey: "", unitPrice: "200.00", lineTotal: "200.00", snapshot: { productName: `測試商品${id}`, skuCode: `TEST-${id}`, color: "", size: "", style: "", imageUrl: null, warehousePrice: "200.00", directPrice: "200.00", unitPrice: "200.00", currency: "TWD", warehouse: { id: 7, name: "測試倉", code: "TEST", isDefault: true, recipient: "測試", phone: "測試", postalCode: "測試", address: "測試" }, recipient: { name: "測試", phone: "測試", address: "測試" }, invoice: { type: "PERSONAL", taxId: "", invoiceTitle: "", email: "" } }, reservationReleasedAt: null, fulfilledAt: date, receivedBackAt: null, restockedAt: null, packageId: 100 + id })), groups: [], returns: [request], events: [] };
});
describe("returns safety actual React state/callback workflows (no DOM/browser)", () => {
  it("two real receive callbacks stay visible after partial refresh and final refund submits empty stock disposition", async () => {
    expect(text(draw())).toContain("0／2"); click(draw(), "登記實收退貨"); field(draw(), "審核／實收說明", "第一批實收"); choose(draw(), 1); submit(draw());
    expect(state.review).toHaveBeenLastCalledWith({ returnId: 1, approved: true, reason: "第一批實收", receivedItemIds: [1] });
    order.items[0].receivedBackAt = date; await state.callbacks.review.onSuccess(); expect(refresh).toHaveBeenCalledTimes(1);
    expect(text(draw())).toContain("1／2"); expect(text(draw())).toContain("繼續登記實收退貨");
    click(draw(), "繼續登記實收退貨"); field(draw(), "審核／實收說明", "第二批實收"); choose(draw(), 2); submit(draw());
    expect(state.review).toHaveBeenLastCalledWith({ returnId: 1, approved: true, reason: "第二批實收", receivedItemIds: [2] });
    order.items[1].receivedBackAt = date; request.status = "RECEIVED"; request.receivedAt = date; await state.callbacks.review.onSuccess();
    expect(text(draw())).toContain("已全部實收"); expect(text(draw())).not.toContain("繼續登記實收退貨");
    click(draw(), "登記人工銀行退款"); fieldsForRefund(); submit(draw());
    expect(state.refund).toHaveBeenCalledWith({ returnId: 1, amount: "400.00", bankReference: "TEST-BANK-REF", refundedAt: expect.any(String), note: undefined, restockItemIds: undefined });
    expect(text(draw())).toContain("不論是否勾選回庫"); request.status = "REFUNDED"; request.refundedAmount = "400.00"; request.bankReference = "TEST-BANK-REF"; order.status = "RETURNED";
    await state.callbacks.refund.onSuccess(); expect(refresh).toHaveBeenCalledTimes(3); expect(text(draw())).not.toContain("登記人工銀行退款");
  });
  it("legacy partial RECEIVED shows remaining receipt and blocks refund until actual remaining item arrives", () => {
    request.status = "RECEIVED"; request.receivedAt = date; order.items[0].receivedBackAt = date;
    expect(returnReceiveBlock("RECEIVED", 1)).toBeNull(); const tree = draw(); expect(text(tree)).toContain("繼續登記實收退貨");
    const button = elements(tree).find(n => n.props.onClick && text(n.props.children) === "登記人工銀行退款"); expect(button!.props.disabled).toBe(true);
    click(draw(), "繼續登記實收退貨"); field(draw(), "審核／實收說明", "補收"); choose(draw(), 2); submit(draw()); expect(state.review).toHaveBeenCalledTimes(1);
  });
  it("reloaded terminal RECEIVED hides receive action while legitimate refund remains", () => {
    request.status = "RECEIVED"; order.items.forEach(i => { i.receivedBackAt = date; }); expect(returnReceiveBlock("RECEIVED", 0)).not.toBeNull();
    expect(text(draw())).not.toContain("登記實收退貨"); expect(text(draw())).toContain("登記人工銀行退款");
  });
  it("stale selected receipt fails closed when refreshed item already received", () => {
    click(draw(), "登記實收退貨"); field(draw(), "審核／實收說明", "實收"); choose(draw(), 1); order.items[0].receivedBackAt = date; submit(draw());
    expect(state.review).not.toHaveBeenCalled(); expect(state.toast.error).toHaveBeenCalled();
  });
  it("stale return status and order status block receive callback, not only hidden button", () => {
    click(draw(), "登記實收退貨"); field(draw(), "審核／實收說明", "實收"); choose(draw(), 1); request.status = "REFUNDED"; submit(draw()); expect(state.review).not.toHaveBeenCalled();
    request.status = "APPROVED"; order.status = "RETURNED"; submit(draw()); expect(state.review).not.toHaveBeenCalled();
  });
  it("new REVIEWING payment blocks already open refund submit; unapproved and overrefund remain denied", () => {
    order.items.forEach(i => { i.receivedBackAt = date; }); click(draw(), "登記人工銀行退款"); fieldsForRefund(); order.payments.push({ ...order.payments[0], id: 2, purpose: "EXTRA", status: "REVIEWING" });
    submit(draw()); expect(state.refund).not.toHaveBeenCalled(); order.payments.pop(); field(draw(), "退款金額（TWD）", "400.01"); submit(draw()); expect(state.refund).not.toHaveBeenCalled();
    field(draw(), "退款金額（TWD）", "400"); request.status = "REQUESTED"; submit(draw()); expect(state.refund).not.toHaveBeenCalled();
  });
  it("malformed receipt flags render explicit block rather than allowing refund", () => {
    order.items.forEach(i => { i.receivedBackAt = date; }); order.items[0].fulfilledAt = null; expect(returnRefundReceiptBlock(order)).toContain("不一致");
    expect(text(draw())).toContain("不一致");
  });
  it("server error stays in edit mode and never claims successful receipt/refund", () => {
    click(draw(), "登記實收退貨"); state.callbacks.review.onError({ message: "交易已更新" });
    expect(state.toast.success).not.toHaveBeenCalled(); expect(state.toast.error).toHaveBeenCalledWith("交易已更新"); expect(elements(draw()).some(n => n.type === "form")).toBe(true); expect(refresh).not.toHaveBeenCalled();
  });
});
