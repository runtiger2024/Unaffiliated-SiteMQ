import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { MallOrderDTO, MallPaymentDTO, MallPaymentInfoDTO } from "@shared/mall";

const state = vi.hoisted(() => ({
  authenticated: true,
  order: null as MallOrderDTO | null,
  paymentInfo: null as MallPaymentInfoDTO | null,
  queryCalls: [] as string[],
}));
vi.mock("/home/ubuntu/piggy-code-review/client/src/_core/hooks/useAuth.ts", () => ({
  useAuth: () => ({ user: state.authenticated ? { id: 99 } : null, loading: false }),
}));
vi.mock("wouter", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => createElement("a", { href, ...rest }, children),
  useRoute: () => [true, { id: "1" }],
  useLocation: () => ["/mall/orders/1", vi.fn()],
}));
vi.mock("/home/ubuntu/piggy-code-review/client/src/lib/trpc.ts", () => {
  const query = (name: string, data: () => unknown) => ({ useQuery: () => {
    state.queryCalls.push(name);
    return { data: data(), isLoading: false, isFetching: false, error: null, refetch: vi.fn() };
  } });
  const unexpected = () => { throw new Error("EXTRA_UI_UNEXPECTED_API_CALL"); };
  const mutation = { useMutation: () => ({ isPending: false, mutateAsync: unexpected }) };
  const methods = {
    order: query("order", () => state.order),
    paymentInfo: query("paymentInfo", () => state.paymentInfo),
    submitPaymentProof: mutation, acceptExtraCharge: mutation, cancel: mutation, requestReturn: mutation,
  };
  return { trpc: {
    useUtils: () => ({ mall: { orders: { invalidate: vi.fn() } } }),
    mall: new Proxy(methods, { get: (target, key) => {
      if (!(key in target)) throw new Error("EXTRA_UI_UNMATCHED_RPC_MOCK");
      return target[key as keyof typeof target];
    } }),
  } };
});
// SSR does not mount cache-removal effects. Mock only this shell gate; render the real page/form/helper.
vi.mock("/home/ubuntu/piggy-code-review/client/src/pages/mall/components.tsx", async importOriginal => {
  const actual = await importOriginal<typeof import("../client/src/pages/mall/components")>();
  return { ...actual, MallAccountGate: ({ children }: { children: ReactNode }) => state.authenticated ? children : createElement("p", null, "登入後查看訂單") };
});
import OrderDetail from "../client/src/pages/mall/OrderDetail";
import { proofAllowed, proofExpiry } from "../client/src/pages/mall/helpers";

const before = "2026-11-01T00:00:00.000Z";
const expiry = "2026-11-02T00:00:00.000Z";
const now = new Date("2026-11-16T00:00:00.000Z");
function payment(purpose: MallPaymentDTO["purpose"], status: MallPaymentDTO["status"]): MallPaymentDTO {
  return {
    orderRevision: 1, proofEventId: null,
    id: purpose === "BASE" ? 1 : 2, orderId: 1, groupId: purpose === "EXTRA" ? 3 : null,
    quoteId: purpose === "EXTRA" ? 4 : null, purpose, status, amount: purpose === "BASE" ? "100.00" : "20.00", currency: "TWD",
    proofUrl: null, bankLastFive: null, note: null, submittedAt: null, reviewedAt: status === "APPROVED" ? before : null,
    reviewReason: status === "REJECTED" ? "測試退回說明" : null, createdAt: before, updatedAt: before,
    proofReview: {
      displayState: status === "APPROVED" ? "APPROVED" : status === "REVIEWING" ? "WAITING_REVIEW" : status === "REJECTED" ? "UNREADABLE" : "AWAITING_PROOF",
      proofEventId: null, reasonCode: status === "REJECTED" ? "UNREADABLE" : null,
      customerReason: status === "REJECTED" ? "測試退回說明" : null,
      canSubmitProof: status === "PENDING" || status === "REJECTED", nextAction: status === "PENDING" || status === "REJECTED" ? "UPLOAD_EXISTING_FLOW" : "WAIT",
      submittedAt: null, reviewedAt: status === "APPROVED" ? before : null, waitingSince: null,
      waitingAgeSeconds: null, lastUpdatedAt: before, asOf: now.toISOString(), history: [],
    },
  };
}
function order(payments: MallPaymentDTO[], status: MallOrderDTO["status"] = "OPEN", expiresAt: string | null = expiry): MallOrderDTO {
  return {
    id: 1, orderNo: "TEST_EXTRA_UI", status, paymentStatus: payments[0].status, amount: "100.00", currency: "TWD",
    expiresAt, createdAt: before, updatedAt: before, invoiceStatus: "NONE", invoiceNumber: null,
    recipientSnapshot: { name: "測試收件", phone: "TEST_PHONE", address: "測試地址" },
    invoiceSnapshot: { type: "PERSONAL", taxId: "", invoiceTitle: "", email: "" },
    customerNote: null, paymentWindowHours: expiresAt ? 24 : null, groups: [], items: [], payments, returns: [], events: [],
  };
}
function render(data: MallOrderDTO) {
  state.order = data;
  state.paymentInfo = {
    orderId: data.id, orderNo: data.orderNo, bankInfo: { bankName: "TEST_BANK", branchName: "TEST_BRANCH", accountNumber: "TEST_ACCOUNT", accountName: "TEST_HOLDER" },
    payments: data.payments, amount: data.amount, currency: "TWD", expiresAt: data.expiresAt,
  };
  return renderToStaticMarkup(createElement(OrderDetail));
}
const submitLabel = "送出憑證・等待核款";
beforeEach(() => { state.authenticated = true; state.queryCalls = []; vi.useFakeTimers(); vi.setSystemTime(now); });

// These are positive fixed-data regressions against the repaired production React page.
describe("V394 safety extra-ui 網站實際訂單頁 SSR", () => {
  it("BASE 已核准且期限已過，EXTRA 新建→核款中→退回→核准的表單隨狀態切換", () => {
    const base = payment("BASE", "APPROVED");
    for (const status of ["PENDING", "REVIEWING", "REJECTED", "APPROVED"] as const) {
      const extra = payment("EXTRA", status);
      const data = order([base, extra]);
      const html = render(data);
      const allowed = status === "PENDING" || status === "REJECTED";
      expect(proofAllowed(data, extra, now)).toBe(allowed);
      expect(html.includes(submitLabel)).toBe(allowed);
      expect(html.includes("選擇照片")).toBe(allowed);
      expect(html).toContain("客服另計費用補款");
      expect(html).toContain("商品款付款期限（不適用客服補款）");
      expect(html).toContain("補款不適用商品款付款期限");
      expect(data.paymentStatus).toBe("APPROVED");
      if (status === "REVIEWING") expect(html).toContain("請勿重複上傳或重複轉帳");
      if (status === "REJECTED") expect(html).toContain("測試退回說明");
    }
  });
  it.each(["PENDING", "REJECTED"] as const)("已過期 BASE %s 保留期限 guard 並不顯示上傳", status => {
    const base = payment("BASE", status), data = order([base]);
    expect(proofAllowed(data, base, now)).toBe(false);
    const html = render(data);
    expect(html).not.toContain(submitLabel);
    expect(html).toContain("目前無法提交付款憑證");
    expect(html).toContain("商品款付款期限（不適用客服補款）");
  });
  it.each(["EXPIRED", "CANCELLED", "COMPLETED", "RETURN_REQUESTED", "RETURNED"] as const)("%s 訂單即使 EXTRA 無期限仍禁止提交", status => {
    const extra = payment("EXTRA", "PENDING"), data = order([payment("BASE", "APPROVED"), extra], status);
    expect(proofExpiry(data, extra)).toBeNull();
    expect(proofAllowed(data, extra, now)).toBe(false);
    expect(render(data)).not.toContain(submitLabel);
  });
  it("null BASE 保留可提交，沒有擅自啟用到期", () => {
    const base = payment("BASE", "PENDING"), data = order([base], "OPEN", null);
    expect(proofAllowed(data, base, now)).toBe(true);
    const html = render(data);
    expect(html).toContain(submitLabel);
    expect(html).not.toContain("商品款付款期限（不適用客服補款）");
  });
  it("BASE 截止點拒絕、截止前允許；遺漏 purpose 不得變成無期限", () => {
    const data = order([payment("BASE", "PENDING")]);
    expect(proofAllowed(data, payment("BASE", "PENDING"), new Date("2026-11-01T23:59:59.999Z"))).toBe(true);
    expect(proofAllowed(data, payment("BASE", "PENDING"), new Date(expiry))).toBe(false);
    expect(proofAllowed(data, { status: "PENDING" }, now)).toBe(false);
  });
  it.each(["REVIEWING", "APPROVED", "REFUNDED"] as const)("EXTRA %s 保留不能重送的款項守衛", status => {
    const extra = payment("EXTRA", status), data = order([payment("BASE", "APPROVED"), extra]);
    expect(proofAllowed(data, extra, now)).toBe(false);
    expect(render(data)).not.toContain(submitLabel);
  });
  it("未登入不掛受保護訂單 query，也不顯示補款上傳", () => {
    state.authenticated = false;
    const html = render(order([payment("BASE", "APPROVED"), payment("EXTRA", "PENDING")]));
    expect(html).toContain("登入後查看訂單");
    expect(html).not.toContain(submitLabel);
    expect(state.queryCalls).toEqual([]);
  });
});
