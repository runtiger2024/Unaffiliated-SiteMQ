import { beforeEach, describe, expect, it, vi } from "vitest";
import React, { type ReactElement, type ReactNode } from "react";
import type { MallAdminOrderDTO, MallPaymentDTO } from "../shared/mall";
import type { WarehouseDTO } from "../shared/warehouse";
const state = vi.hoisted(() => ({
  values: [] as unknown[],
  cursor: 0,
  mutations: {} as Record<string, ReturnType<typeof vi.fn>>,
  toastError: vi.fn(),
  count: 4,
  refs: [] as { current: unknown }[], refCursor: 0,
  receipt: vi.fn(() => { throw new Error("RBB_UNCONFIGURED_PROOF_RECEIPT"); }),
}));
vi.mock("react", async original => {
  const actual = await original<typeof import("react")>();
  return {
    ...actual,
    useRef: (initial: unknown) => { const i = state.refCursor++; return state.refs[i] ??= { current: initial }; },
    useEffect: () => {},
    useState: (initial: unknown) => {
      const index = state.cursor++;
      if (index >= state.values.length)
        state.values.push(typeof initial === "function" ? initial() : initial);
      return [
        state.values[index],
        (value: unknown) => {
          state.values[index] =
            typeof value === "function" ? value(state.values[index]) : value;
        },
      ];
    },
  };
});
vi.mock("sonner", () => ({
  toast: { error: state.toastError, success: vi.fn(), info: vi.fn() },
}));
vi.mock("@/lib/trpc", () => {
  const mutation = (name: string) => ({
    useMutation: () => ({
      mutate: (state.mutations[name] ??= vi.fn()),
      mutateAsync: (...args: unknown[]) => (state.mutations[name] ??= vi.fn())(...args),
      isPending: false,
    }),
  });
  return {
    trpc: {
      useUtils: () => ({ client: { mallAdmin: { reviewReceipt: { query: state.receipt } } } }),
      mallAdmin: {
        reviewPayment: mutation("reviewPayment"),
        quoteExtraCharge: mutation("quoteExtraCharge"),
        fulfill: mutation("fulfill"),
        completeGroup: mutation("completeGroup"),
        reviewReturn: mutation("reviewReturn"),
        recordRefund: mutation("recordRefund"),
      },
    },
  };
});
import { ProductEditor } from "../client/src/pages/admin/v394/ProductEditor";
import { PaymentReview } from "../client/src/pages/admin/v394/PaymentReview";
import { FulfillmentGroup } from "../client/src/pages/admin/v394/FulfillmentGroup";
import { ReturnReview } from "../client/src/pages/admin/v394/ReturnReview";
import { Field, Check } from "../client/src/pages/admin/v394/ui";
import { ImageUpload } from "../client/src/components/ImageUpload";
import { resetWebSession } from "../client/src/lib/v402W0/session";
import { createProofAttempt } from "../client/src/pages/mall/WMProof";

const iso = "2026-11-01T01:00:00.000Z";
const warehouse: WarehouseDTO = {
  id: 5,
  code: "TEST",
  name: "測試倉",
  recipient: "測試收件人",
  phone: "測試電話",
  postalCode: "",
  address: "測試地址",
  isDefault: true,
  isActive: true,
  revision: 3,
  createdAt: iso,
  updatedAt: iso,
};
const payment: MallPaymentDTO = { orderRevision: 1, proofEventId: null,
  id: 12,
  orderId: 10,
  groupId: null,
  quoteId: null,
  purpose: "BASE",
  amount: "10.25",
  currency: "TWD",
  status: "REVIEWING",
  proofUrl: "https://assets.example.test/proof.png",
  bankLastFive: null,
  note: null,
  submittedAt: iso,
  reviewedAt: null,
  reviewReason: null,
  createdAt: iso,
  updatedAt: iso,
};
function order(): MallAdminOrderDTO {
  const recipient = {
    name: "測試收件人",
    phone: "測試電話",
    address: "測試地址",
  };
  const invoice = {
    type: "PERSONAL" as const,
    taxId: "",
    invoiceTitle: "",
    email: "",
  };
  const item = {
    id: 13,
    orderId: 10,
    groupId: 14,
    productId: 7,
    skuId: 8,
    quantity: 1,
    deliveryMode: "WAREHOUSE" as const,
    saleMode: "IN_STOCK" as const,
    warehouseId: 5,
    leadTimeDays: null,
    batchKey: "",
    unitPrice: "10.25",
    lineTotal: "10.25",
    snapshot: {
      productName: "測試商品",
      skuCode: "TEST",
      color: "藍",
      size: "M",
      style: "",
      imageUrl: null,
      warehousePrice: "10.25",
      directPrice: "20.50",
      unitPrice: "10.25",
      currency: "TWD" as const,
      warehouse,
      recipient,
      invoice,
    },
    reservationReleasedAt: null,
    fulfilledAt: null,
    receivedBackAt: null,
    restockedAt: null,
    packageId: null,
  };
  return {
    id: 10,
    orderNo: "TEST",
    userId: 20,
    revision: 1,
    status: "OPEN",
    paymentStatus: "APPROVED",
    amount: "10.25",
    currency: "TWD",
    expiresAt: null,
    createdAt: iso,
    updatedAt: iso,
    invoiceStatus: "NONE",
    recipientSnapshot: recipient,
    invoiceSnapshot: invoice,
    customerNote: null,
    paymentWindowHours: null,
    groups: [
      {
        id: 14,
        orderId: 10,
        deliveryMode: "WAREHOUSE",
        warehouseId: 5,
        saleMode: "IN_STOCK",
        batchKey: "",
        warehouseSnapshot: warehouse,
        recipientSnapshot: recipient,
        status: "PENDING",
        extraChargeStatus: "NOT_REQUIRED",
        quoteRevision: 0,
        trackingNumber: null,
        carrier: null,
        fulfilledAt: null,
        completedAt: null,
        items: [item],
        quotes: [],
      },
    ],
    items: [item],
    payments: [{ ...payment, status: "APPROVED" }],
    returns: [],
    events: [],
    invoiceNumber: null,
  };
}
type Props = {
  children?: ReactNode;
  label?: string;
  onChange?: (value: string | boolean | string[]) => void;
  onClick?: () => void;
  onSubmit?: (event: { preventDefault: () => void }) => void;
};
function elements(root: ReactNode): ReactElement<Props>[] {
  const result: ReactElement<Props>[] = [];
  React.Children.forEach(root, node => {
    if (React.isValidElement<Props>(node)) {
      result.push(node);
      result.push(...elements(node.props.children));
    }
  });
  return result;
}
function text(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (React.isValidElement<Props>(node)) return text(node.props.children);
  if (Array.isArray(node)) return node.map(text).join("");
  return "";
}
function draw(fn: () => ReactElement): ReactElement {
  state.cursor = 0;
  state.refCursor = 0;
  return fn();
}
function field(tree: ReactElement, label: string, value: string | boolean) {
  const node = elements(tree).find(
    n =>
      (n.type === Field || n.type === Check) && n.props.label?.startsWith(label)
  );
  if (!node?.props.onChange) throw new Error(`Missing field ${label}`);
  node.props.onChange(value);
}
function click(tree: ReactElement, label: string) {
  const node = elements(tree).find(
    n => n.props.onClick && text(n.props.children).includes(label)
  );
  if (!node?.props.onClick) throw new Error(`Missing button ${label}`);
  node.props.onClick();
}
function submit(tree: ReactElement) {
  const form = elements(tree).find(n => n.type === "form");
  if (!form?.props.onSubmit) throw new Error("Missing form");
  form.props.onSubmit({ preventDefault: vi.fn() });
}
beforeEach(async () => {
  state.values = [];
  state.cursor = 0;
  state.refs = []; state.refCursor = 0;
  state.mutations = {};
  vi.clearAllMocks();
  vi.stubGlobal("React", React);
  const storage = new Map<string, string>();
  vi.stubGlobal("sessionStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) });
  await resetWebSession(99);
  state.mutations.reviewPayment = vi.fn(async (input: any) => ({ ...payment, status: input.approved ? "APPROVED" : "REJECTED", orderRevision: 2, operation: { outcome: "APPLIED", applied: true, nextAction: "VIEW" } }));
});

describe("V394 管理端實際表單提交與 guard", () => {
  it("商品表單更新真實輸入後提交完整 DTO，而非前端假資料", () => {
    const onSave = vi.fn();
    const view = () =>
      ProductEditor({
        warehouses: [warehouse],
        busy: false,
        onSave,
        onCancel: vi.fn(),
      });
    let tree = draw(view);
    field(tree, "商品名稱", "測試輸入商品");
    tree = draw(view);
    const choice = elements(tree).find(n => n.props.label === "指定出貨倉庫");
    choice?.props.onChange?.("5");
    field(tree, "SKU 編號", "TEST-INPUT");
    tree = draw(view);
    field(tree, "送倉價", "10.25");
    tree = draw(view);
    field(tree, "直送台灣價", "20.50");
    tree = draw(view);
    field(tree, "實體庫存", "3");
    tree = draw(view);
    const image = elements(tree).find(
      n => n.type === ImageUpload && n.props.label === "商品圖片"
    );
    image?.props.onChange?.(["https://assets.example.test/product.png"]);
    tree = draw(view);
    field(tree, "上架商品", true);
    tree = draw(view);
    submit(tree);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "測試輸入商品",
        warehouseId: 5,
        isActive: true,
        skus: [
          expect.objectContaining({
            skuCode: "TEST-INPUT",
            warehousePrice: "10.25",
            directPrice: "20.50",
            stockOnHand: 3,
          }),
        ],
      })
    );
  });
  it("空商品表單不得觸發 save", () => {
    const onSave = vi.fn();
    submit(
      draw(() =>
        ProductEditor({
          warehouses: [warehouse],
          busy: false,
          onSave,
          onCancel: vi.fn(),
        })
      )
    );
    expect(onSave).not.toHaveBeenCalled();
    expect(state.toastError).toHaveBeenCalled();
  });
  it("拒絕核款必須有理由，提交只帶 paymentId/決定/公開理由與真revision/key", async () => {
    const view = () =>
      PaymentReview({ payment, refresh: vi.fn(async () => {}) });
    let tree = draw(view);
    click(tree, "拒絕／退回憑證");
    tree = draw(view);
    submit(tree);
    expect(state.mutations.reviewPayment).not.toHaveBeenCalled();
    field(tree, "公開拒絕說明", "測試理由");
    tree = draw(view);
    submit(tree);
    await Promise.resolve(); await Promise.resolve();
    expect(state.mutations.reviewPayment).toHaveBeenCalledWith({
      paymentId: 12,
      approved: false,
      reason: "測試理由",
      customerReason: "測試理由", reasonCode: "UNREADABLE",
      expectedOrderRevision: 1, expectedProofEventId: null,
      operationKey: expect.stringMatching(/^[A-Za-z0-9_-]{8,128}$/),
    });
  });
  it("核准付款經確認才提交，不在開頁核准", async () => {
    const view = () =>
      PaymentReview({ payment, refresh: vi.fn(async () => {}) });
    let tree = draw(view);
    expect(state.mutations.reviewPayment).not.toHaveBeenCalled();
    click(tree, "核准款項");
    tree = draw(view);
    submit(tree);
    await Promise.resolve(); await Promise.resolve();
    expect(state.mutations.reviewPayment).toHaveBeenCalledWith({
      paymentId: 12,
      approved: true,
      reason: undefined,
      expectedOrderRevision: 1, expectedProofEventId: null,
      operationKey: expect.stringMatching(/^[A-Za-z0-9_-]{8,128}$/),
    });
  });
  it("零元附加費必須手動明確輸入說明才提出報價", () => {
    const o = order();
    o.groups[0].deliveryMode = "DIRECT_TW";
    o.groups[0].extraChargeStatus = "UNCONFIRMED";
    const view = () =>
      FulfillmentGroup({
        order: o,
        group: o.groups[0],
        refresh: vi.fn(async () => {}),
      });
    let tree = draw(view);
    click(tree, "提出／更新附加費報價");
    tree = draw(view);
    submit(tree);
    expect(state.mutations.quoteExtraCharge).not.toHaveBeenCalled();
    field(tree, "附加費", "0");
    tree = draw(view);
    field(tree, "費用說明", "確認無額外服務費");
    tree = draw(view);
    submit(tree);
    expect(state.mutations.quoteExtraCharge).toHaveBeenCalledWith({
      groupId: 14,
      amount: "0.00",
      description: "確認無額外服務費",
    });
  });
  it("分批配送不選品項或未填單號不可送出，選擇只帶同組 ids", () => {
    const o = order();
    const view = () =>
      FulfillmentGroup({
        order: o,
        group: o.groups[0],
        refresh: vi.fn(async () => {}),
      });
    let tree = draw(view);
    click(tree, "登記配送／分批出貨");
    tree = draw(view);
    submit(tree);
    expect(state.mutations.fulfill).not.toHaveBeenCalled();
    field(tree, "測試商品", true);
    tree = draw(view);
    field(tree, "物流單號", "TEST-TRACK");
    tree = draw(view);
    field(tree, "承運商", "測試承運商");
    tree = draw(view);
    submit(tree);
    expect(state.mutations.fulfill).toHaveBeenCalledWith({
      groupId: 14,
      trackingNumber: "TEST-TRACK",
      carrier: "測試承運商",
      itemIds: [13],
    });
  });
  it("退貨審核輸入理由後才提交，不自動登記退款", () => {
    const o = order();
    const request = {
      id: 99,
      orderId: 10,
      status: "REQUESTED" as const,
      reason: "測試請求",
      reviewReason: null,
      refundedAmount: null,
      bankReference: null,
      refundedAt: null,
      requestedAt: iso,
      reviewedAt: null,
      receivedAt: null,
    };
    const view = () =>
      ReturnReview({ order: o, request, refresh: vi.fn(async () => {}) });
    let tree = draw(view);
    click(tree, "核准申請");
    tree = draw(view);
    submit(tree);
    expect(state.mutations.reviewReturn).not.toHaveBeenCalled();
    field(tree, "審核／實收說明", "核准測試請求");
    tree = draw(view);
    submit(tree);
    expect(state.mutations.reviewReturn).toHaveBeenCalledWith({
      returnId: 99,
      approved: true,
      reason: "核准測試請求",
      receivedItemIds: undefined,
    });
    expect(state.mutations.recordRefund).not.toHaveBeenCalled();
  });
  it("真proof attempt未知結果保留原key且只讀回執，不盲重送", async () => {
    const attempt = createProofAttempt(payment, undefined, "RBB_PROOF_UNKNOWN_1", "APPROVED");
    const write = vi.fn(async () => { throw new Error("QA_RAW_REVIEW_ERROR"); });
    expect(await attempt.dispatch(write)).toBeNull(); expect(attempt.state).toBe("unknown");
    expect(await attempt.dispatch(write)).toBeNull(); expect(write).toHaveBeenCalledOnce();
    const read = vi.fn(async () => ({ state: "confirmed" as const, proofEventId: 77, eventType: "APPROVED", confirmedAt: iso }));
    await attempt.confirm(read);
    expect(read).toHaveBeenCalledWith({ paymentId: 12, key: "RBB_PROOF_UNKNOWN_1" });
    expect(attempt.state).toBe("succeeded");
  });
  it("人工退款超額拒絕，正確金額與時間保存並選擇安全回庫", () => {
    const o = order();
    o.status = "RETURN_REQUESTED";
    o.items[0].fulfilledAt = iso;
    o.items[0].receivedBackAt = iso;
    const request = {
      id: 99,
      orderId: 10,
      status: "RECEIVED" as const,
      reason: "測試請求",
      reviewReason: "已核准",
      refundedAmount: null,
      bankReference: null,
      refundedAt: null,
      requestedAt: iso,
      reviewedAt: iso,
      receivedAt: iso,
      receivedItemIds: [13],
    };
    const view = () =>
      ReturnReview({ order: o, request, refresh: vi.fn(async () => {}) });
    let tree = draw(view);
    click(tree, "登記人工銀行退款");
    tree = draw(view);
    field(tree, "退款金額", "999");
    tree = draw(view);
    field(tree, "銀行交易參考", "TEST-REFUND");
    tree = draw(view);
    field(tree, "實際退款時間", "2026-11-01T10:00");
    tree = draw(view);
    submit(tree);
    expect(state.mutations.recordRefund).not.toHaveBeenCalled();
    field(tree, "退款金額", "10.25");
    tree = draw(view);
    field(tree, "測試商品", true);
    tree = draw(view);
    submit(tree);
    expect(state.mutations.recordRefund).toHaveBeenCalledWith(
      expect.objectContaining({
        returnId: 99,
        amount: "10.25",
        bankReference: "TEST-REFUND",
        restockItemIds: [13],
        refundedAt: new Date("2026-11-01T10:00").toISOString(),
      })
    );
  });
});
