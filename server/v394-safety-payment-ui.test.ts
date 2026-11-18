import { beforeEach, describe, expect, it, vi } from "vitest";
import React, { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { MallAdminOrderDTO, MallAdminInputs } from "../shared/mall";
const state = vi.hoisted(() => {
  delete process.env.DATABASE_URL;
  delete process.env.V394_TEST_DATABASE_URL;
  for (const key of Object.keys(process.env)) if (/^PG/i.test(key) || /DATABASE_URL$/i.test(key)) delete process.env[key];
  globalThis.fetch = () => { throw new Error("PAYMENT_UI_HTTP_FORBIDDEN"); };
  return { values: [] as unknown[], cursor: 0, inputs: [] as MallAdminInputs["orders"][], list: null as unknown, count: 2 };
});
vi.mock("react", async original => {
  const actual = await original<typeof import("react")>();
  return { ...actual,
    useMemo: (fn: () => unknown) => fn(),
    useState: (initial: unknown) => {
      const index = state.cursor++;
      if (index >= state.values.length) state.values.push(typeof initial === "function" ? initial() : initial);
      return [state.values[index], (value: unknown) => {
        state.values[index] = typeof value === "function" ? value(state.values[index]) : value;
      }];
    },
  };
});
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => ({
  getDb: () => { throw new Error("PAYMENT_UI_DB_FORBIDDEN"); },
  withTransaction: () => { throw new Error("PAYMENT_UI_DB_FORBIDDEN"); },
}));
vi.mock("/home/ubuntu/piggy-code-review/client/src/lib/trpc.ts", () => ({ trpc: { mallAdmin: {
  orders: { useQuery: (input: MallAdminInputs["orders"]) => {
    state.inputs.push(input);
    return { data: state.list, isLoading: false, isFetching: false, error: null, refetch: vi.fn() };
  } },
  pendingPaymentCount: { useQuery: () => ({ data: { count: state.count }, isLoading: false, error: null, refetch: vi.fn() }) },
  order: { useQuery: () => ({ data: null }) },
} } }));
vi.mock("/home/ubuntu/piggy-code-review/client/src/components/AdminDashboardLayout.tsx", () => ({ default: () => null }));
vi.mock("/home/ubuntu/piggy-code-review/client/src/pages/admin/v394/OrderDetail.tsx", () => ({ OrderDetail: () => null }));
import { AdminMallOrdersContent, OrderCard, OrderItemTrackingDetails } from "/home/ubuntu/piggy-code-review/client/src/pages/admin/AdminMallOrders.tsx";
const iso = "2026-01-01T00:00:00.000Z";
const fixture: MallAdminOrderDTO = {
  id: 1, orderNo: "TEST-PAYMENT-1", userId: 10, revision: 1, status: "OPEN", paymentStatus: "APPROVED", amount: "400.00", currency: "TWD", expiresAt: null, createdAt: iso, updatedAt: iso, invoiceStatus: "NONE", invoiceNumber: null, recipientSnapshot: { name: "測試收件人", phone: "TEST_PHONE", address: "測試地址" }, invoiceSnapshot: { type: "PERSONAL", taxId: "", invoiceTitle: "", email: "" }, customerNote: null, paymentWindowHours: null, groups: [], items: [], returns: [], events: [], payments: [2, 3].map(id => ({
    id, orderId: 1, groupId: id, quoteId: id, purpose: "EXTRA", amount: "50.00", currency: "TWD", status: "REVIEWING", proofUrl: "https://assets.example.invalid/payment-proof.jpg", bankLastFive: null, note: null, submittedAt: iso, reviewedAt: null, reviewReason: null, createdAt: iso, updatedAt: iso,
  })),
};
type Props = { children?: ReactNode; label?: string; onClick?: () => void; onChange?: (value: string) => void; onSubmit?: (event: { preventDefault: () => void }) => void };
function nodes(root: ReactNode): ReactElement<Props>[] {
  const result: ReactElement<Props>[] = [];
  React.Children.forEach(root, node => {
    if (React.isValidElement<Props>(node)) { result.push(node); result.push(...nodes(node.props.children)); }
  });
  return result;
}
function text(root: ReactNode): string {
  if (typeof root === "string" || typeof root === "number") return String(root);
  if (React.isValidElement<Props>(root)) return text(root.props.children);
  if (Array.isArray(root)) return root.map(text).join("");
  return "";
}
function draw() { state.cursor = 0; return AdminMallOrdersContent(); }
function click(tree: ReactElement, label: string) {
  const node = nodes(tree).find(n => n.props.onClick && text(n.props.children).includes(label));
  if (!node?.props.onClick) throw new Error(`Missing real callback:${label}`);
  node.props.onClick();
}
function change(tree: ReactElement, label: string, value: string) {
  const node = nodes(tree).find(n => n.props.label === label);
  if (!node?.props.onChange) throw new Error(`Missing real input:${label}`);
  node.props.onChange(value);
}
beforeEach(() => {
  state.values = []; state.cursor = 0; state.inputs = []; state.count = 2;
  state.list = { items: [fixture], total: 1, page: 1, limit: 20, hasMore: false };
});
describe("V394 payment 管理列表 React workflow", () => {
  it("真正待核款 click 清除搜尋/訂單狀態/分頁，送 REVIEWING 任何款查詢且數字保持款筆數", () => {
    let tree = draw();
    change(tree, "搜尋訂單", "TEST-OLD");
    tree = draw();
    const form = nodes(tree).find(n => n.type === "form");
    form?.props.onSubmit?.({ preventDefault: vi.fn() });
    tree = draw();
    change(tree, "訂單狀態", "COMPLETED");
    tree = draw();
    expect(state.inputs.at(-1)).toMatchObject({ search: "TEST-OLD", status: "COMPLETED" });
    click(tree, "待核款");
    tree = draw();
    expect(state.inputs.at(-1)).toEqual({ page: 1, limit: 20, search: undefined, status: undefined, paymentStatus: "REVIEWING", sort: "waiting_oldest" });
    expect(text(tree)).toContain("共 1 筆訂單");
    expect(text(tree)).toContain("紅色數字為待核款筆數");
    const badge = nodes(tree).find(n => (n.props as Record<string, unknown>)["aria-label"] === "2 筆待核款");
    expect(badge).toBeDefined();
    const card = nodes(tree).filter(n => n.type === OrderCard);
    expect(card).toHaveLength(1);
    expect((card[0].props as unknown as { order: MallAdminOrderDTO }).order.paymentStatus).toBe("APPROVED");
    click(tree, "待核款"); draw();
    expect(state.count).toBe(2);
  });
  it("狀態選擇 REVIEWING 文案含附加費；其他狀態仍送 BASE 原欄位", () => {
    let tree = draw();
    expect(text(tree)).toContain("待核款（含附加費）");
    change(tree, "基本款狀態／待核款", "REVIEWING"); tree = draw();
    expect(state.inputs.at(-1)?.paymentStatus).toBe("REVIEWING");
    change(tree, "基本款狀態／待核款", "APPROVED"); tree = draw();
    expect(state.inputs.at(-1)?.paymentStatus).toBe("APPROVED");
    expect(text(tree)).not.toContain("紅色數字為待核款筆數");
  });
  it("真實 OrderCard SSR 保留 BASE APPROVED 徽章、兩筆 EXTRA 待核與每筆補款憑證", () => {
    const html = renderToStaticMarkup(createElement(OrderCard, { order: fixture, open: vi.fn() }));
    expect(html).toContain("已核款");
    expect(html).toContain("2 筆待核款");
    expect(html.match(/alt="附加費補款待核憑證"/g)).toHaveLength(2);
    expect(html).toContain("查看訂單與處理");
  });
  it("item tracking 保留 DTO 逐件 tracking/carrier，UI 不用 group 單號覆蓋", () => {
    const snapshot = { productName: "測試品項", skuCode: "TEST-SKU" };
    const group = { id: 1, trackingNumber: "GROUP-ONLY", carrier: "GROUP-CARRIER", items: [
      { id: 1, quantity: 1, snapshot, trackingNumber: "ITEM-001", carrier: "逐件承運商" },
      { id: 2, quantity: 1, snapshot, trackingNumber: null, carrier: null },
    ] };
    const html = renderToStaticMarkup(createElement(OrderItemTrackingDetails, { groups: [group] as never }));
    expect(html).toContain("ITEM-001"); expect(html).toContain("逐件承運商"); expect(html).toContain("未提供");
    expect(html).not.toContain("GROUP-ONLY"); expect(html).not.toContain("GROUP-CARRIER");
  });
});
