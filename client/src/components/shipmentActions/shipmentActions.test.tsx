import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// Only external RPC is mocked; React, ReactDOM, hooks and shared shadcn components are real.
const rpc = vi.hoisted(() => ({
  bank: {
    data: {
      value: {
        bankName: "合成銀行",
        holder: "合成戶名",
        account: "SYNTHETIC-123",
      },
    },
    isError: false,
    refetch: vi.fn(),
  },
}));
vi.mock("@/lib/trpc", () => ({
  trpc: { public: { setting: { useQuery: () => rpc.bank } } },
}));
import {
  ShipmentPaymentContent,
  ShipmentPaymentCTA,
  BankTransferDisplay,
} from "./ShipmentPaymentPanel";
import { ShipmentCancellationContent } from "./ShipmentCancellationPanel";
import { AdminCancellationWorkspaceContent } from "./AdminCancellationWorkspace";
import {
  actionStorageKey,
  safePaymentHandoff,
  type CheckoutOptions,
  type CheckoutResult,
  type CancellationView,
  type PaymentAPI,
  type CancellationAdminAPI,
} from "./contracts";
import { getWebSession, resetWebSession } from "@/lib/v402W0/session";

const originalKey = "original_payment_key_123456";
const operation = (
  state: CheckoutResult["state"] = "ready"
): CheckoutResult => ({
  shipmentId: 51,
  paymentId: 71,
  revision: 4,
  method: "newebpay",
  baseCents: "10000",
  feeCents: "300",
  totalCents: "10300",
  operationKey: originalKey,
  state,
  replayed: true,
});
const options = (extra: Partial<CheckoutOptions> = {}): CheckoutOptions => ({
  shipmentId: 51,
  revision: 4,
  baseCents: "10000",
  payable: true,
  reason: null,
  transferEnabled: true,
  walletEnabled: false,
  pointsEnabled: false,
  confirmationToken: "server_confirmation",
  options: [
    {
      id: "transfer",
      label: "銀行轉帳",
      baseCents: "10000",
      feeCents: "0",
      totalCents: "10000",
    },
    {
      id: "newebpay",
      label: "藍新信用卡",
      baseCents: "10000",
      feeCents: "300",
      totalCents: "10300",
    },
  ],
  ...extra,
});
const cancellation = (
  extra: Partial<CancellationView> = {}
): CancellationView => ({
  shipmentId: 51,
  shipmentNo: "SYNTHETIC51",
  revision: 4,
  state: "NONE",
  requestKey: null,
  canCancelDirect: true,
  canRequestReview: false,
  blockReason: null,
  reason: null,
  paid: false,
  invoiceStatus: "NONE",
  refundStatus: "NOT_REQUIRED",
  ...extra,
});
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>(r => {
    resolve = r;
  });
  return { promise, resolve };
};
let root: Root, container: HTMLDivElement;
let api: PaymentAPI & {
  options: ReturnType<typeof vi.fn>;
  receipt: ReturnType<typeof vi.fn>;
  checkout: ReturnType<typeof vi.fn>;
};
let adminAPI: CancellationAdminAPI & {
  status: ReturnType<typeof vi.fn>;
  request: ReturnType<typeof vi.fn>;
  queue: ReturnType<typeof vi.fn>;
  review: ReturnType<typeof vi.fn>;
};
let popup: {
  opener: unknown;
  closed: boolean;
  close: ReturnType<typeof vi.fn>;
  location: { replace: ReturnType<typeof vi.fn> };
};
const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });
};
const mount = async (element: React.ReactNode) => {
  await act(async () => root.render(element));
  await flush();
};
const text = () => container.textContent ?? "";
const button = (label: string) =>
  Array.from(container.querySelectorAll("button")).find(
    b => b.textContent === label
  );
const click = async (label: string) => {
  const el = button(label);
  expect(el, label).toBeTruthy();
  expect(el!.disabled, label).toBe(false);
  await act(async () => el!.click());
  await flush();
};
const fillReason = async (value: string) => {
  const input = container.querySelector("textarea")!;
  expect(input).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      "value"
    )!.set!.call(input, value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
};
const payProps = () => ({
  shipmentId: 51,
  shipmentNo: "SYNTHETIC51",
  scope: getWebSession(),
  api,
});
const cancelProps = () => ({
  shipmentId: 51,
  shipmentNo: "SYNTHETIC51",
  scope: getWebSession(),
  api: adminAPI,
});
beforeEach(async () => {
  await resetWebSession(11);
  window.localStorage.clear();
  document.body.innerHTML = "";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  popup = {
    opener: {},
    closed: false,
    close: vi.fn(),
    location: { replace: vi.fn() },
  };
  vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  api = {
    options: vi.fn().mockResolvedValue(options()),
    receipt: vi.fn().mockResolvedValue({ state: "unconfirmed" }),
    checkout: vi.fn().mockResolvedValue(operation("unknown")),
  };
  adminAPI = {
    status: vi.fn().mockResolvedValue(cancellation()),
    request: vi
      .fn()
      .mockResolvedValue(
        cancellation({
          state: "CANCELLED",
          requestKey: "server_request_123",
          canCancelDirect: false,
        })
      ),
    queue: vi.fn().mockResolvedValue([]),
    review: vi.fn(),
  };
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
});

describe("本單續付：真 ReactDOM", () => {
  it("CTA only passes the exact original id and never POSTs", async () => {
    const open = vi.fn();
    await mount(<ShipmentPaymentCTA shipmentId={51} onOpen={open} />);
    await click("繼續付款");
    expect(open).toHaveBeenCalledWith(51);
    expect(api.checkout).not.toHaveBeenCalled();
  });
  it("READY metadata-only adopts server key after storage loss; click GETs receipt and gives handoff only to the preopened popup", async () => {
    api.options.mockResolvedValue(
      options({ payable: false, operation: operation() })
    );
    const receipt = deferred<CheckoutResult>();
    api.receipt.mockReturnValue(receipt.promise);
    await mount(<ShipmentPaymentContent {...payProps()} />);
    expect(text()).toContain("原付款已準備");
    expect(api.checkout).not.toHaveBeenCalled();
    expect(
      window.localStorage.getItem(actionStorageKey("payment", 11, 51))
    ).toBe(originalKey);
    await click("繼續原信用卡付款");
    expect(window.open).toHaveBeenCalledOnce();
    expect(popup.opener).toBe(null);
    expect(popup.location.replace).not.toHaveBeenCalled();
    expect(api.receipt).toHaveBeenCalledWith({ id: 51, key: originalKey });
    receipt.resolve({
      ...operation(),
      appPaymentHandoff: {
        gateway: "newebpay",
        url: "/api/app-payment-handoff/signed-original",
      },
    });
    await flush();
    expect(popup.location.replace).toHaveBeenCalledWith(
      "https://run-piggy.com/api/app-payment-handoff/signed-original"
    );
    expect(api.checkout).not.toHaveBeenCalled();
  });
  it("UNKNOWN allows throttled repeated original GETs, survives a failed GET, and performs zero POSTs", async () => {
    let now = 10_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    api.options.mockResolvedValue(
      options({ payable: false, operation: operation("unknown") })
    );
    api.receipt
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ state: "unconfirmed" });
    await mount(<ShipmentPaymentContent {...payProps()} />);
    await click("查詢原付款結果");
    expect(text()).toContain("查詢暫時失敗");
    now += 1600;
    await click("查詢原付款結果");
    now += 1600;
    await click("查詢原付款結果");
    expect(api.receipt).toHaveBeenCalledTimes(3);
    expect(
      api.receipt.mock.calls.every(
        ([input]) => input.id === 51 && input.key === originalKey
      )
    ).toBe(true);
    expect(api.checkout).not.toHaveBeenCalled();
    expect(button("繼續原信用卡付款")).toBeUndefined();
  });
  it("new payment requires a separate explicit confirmation, persists unknown key first, double click sends only once", async () => {
    const gate = deferred<CheckoutResult>();
    api.checkout.mockImplementation(input => {
      expect(
        window.localStorage.getItem(actionStorageKey("payment", 11, 51))
      ).toBe(input.operationKey);
      return gate.promise;
    });
    await mount(<ShipmentPaymentContent {...payProps()} />);
    const choose = Array.from(container.querySelectorAll("button")).find(b =>
      b.textContent?.startsWith("藍新信用卡")
    )!;
    await act(async () => choose.click());
    await flush();
    expect(api.checkout).not.toHaveBeenCalled();
    const send = button("確認並前往付款")!;
    await act(async () => {
      send.click();
      send.click();
    });
    await flush();
    expect(api.checkout).toHaveBeenCalledOnce();
    expect(api.checkout.mock.calls[0][0]).toMatchObject({
      id: 51,
      method: "newebpay",
      expectedRevision: 4,
      confirmationToken: "server_confirmation",
    });
    gate.resolve({
      ...operation("unknown"),
      operationKey: api.checkout.mock.calls[0][0].operationKey,
    });
    await flush();
    expect(text()).toContain("原付款結果待確認");
    expect(button("確認並前往付款")).toBeUndefined();
  });
  it("query failure remains recoverable and disabled payment methods are absent", async () => {
    api.options
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(
        options({
          options: [],
          payable: false,
          transferEnabled: false,
          reason: "付款方式尚未開放",
        })
      );
    await mount(<ShipmentPaymentContent {...payProps()} />);
    expect(text()).toContain("暫時無法讀取");
    await click("重新讀取本單付款資格");
    expect(text()).toContain("付款方式尚未開放");
    expect(text()).not.toContain("藍新信用卡");
    expect(text()).not.toContain("銀行轉帳資訊");
  });
  it("paid state remains visible although payable=false and never offers payment again", async () => {
    api.options.mockResolvedValue(
      options({ payable: false, operation: operation("paid") })
    );
    await mount(<ShipmentPaymentContent {...payProps()} />);
    expect(text()).toContain("已確認付款");
    expect(button("繼續原信用卡付款")).toBeUndefined();
    expect(api.checkout).not.toHaveBeenCalled();
  });
  it("late receipt from the previous session cannot navigate a popup or adopt paid state", async () => {
    api.options.mockResolvedValue(
      options({ payable: false, operation: operation() })
    );
    const gate = deferred<CheckoutResult>();
    api.receipt.mockReturnValue(gate.promise);
    await mount(<ShipmentPaymentContent {...payProps()} />);
    await click("繼續原信用卡付款");
    await act(async () => {
      await resetWebSession(12);
    });
    gate.resolve({
      ...operation(),
      appPaymentHandoff: {
        gateway: "newebpay",
        url: "/api/app-payment-handoff/original",
      },
    });
    await flush();
    expect(popup.location.replace).not.toHaveBeenCalled();
    expect(popup.close).toHaveBeenCalled();
  });
  it("late options from a previous session cannot be adopted", async () => {
    const gate = deferred<CheckoutOptions>();
    api.options.mockReturnValue(gate.promise);
    await mount(<ShipmentPaymentContent {...payProps()} />);
    await act(async () => {
      await resetWebSession(12);
    });
    gate.resolve(options({ operation: operation("paid") }));
    await flush();
    expect(text()).not.toContain("已確認付款");
    expect(
      window.localStorage.getItem(actionStorageKey("payment", 11, 51))
    ).toBe(null);
  });
  it("bank name, holder and account use existing settings with one-click copy and original proof anchor", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    await mount(
      <BankTransferDisplay
        shipmentId={51}
        bank={{
          bankName: "合成銀行",
          holder: "合成戶名",
          account: "SYNTHETIC-123",
        }}
      />
    );
    await click("一鍵複製全部銀行資訊");
    expect(writeText).toHaveBeenCalledWith(
      "銀行：合成銀行\n戶名：合成戶名\n帳號：SYNTHETIC-123"
    );
    expect(container.querySelector("a")?.getAttribute("href")).toBe(
      "#shipment-proof-51"
    );
  });
  it("only official exact handoff origins and path are accepted", () => {
    expect(safePaymentHandoff("/api/app-payment-handoff/signed")).toBe(
      "https://run-piggy.com/api/app-payment-handoff/signed"
    );
    expect(
      safePaymentHandoff(
        "https://runpiggy-api.onrender.com/api/app-payment-handoff/signed"
      )
    ).toBeTruthy();
    for (const bad of [
      "https://evil.invalid/api/app-payment-handoff/signed",
      "https://runpiggy-api.onrender.com.evil.invalid/api/app-payment-handoff/signed",
      "/api/payments/retry/51",
      "javascript:alert(1)",
      "//evil.invalid/api/app-payment-handoff/signed",
      "/api/app-payment-handoff/signed?redirect=evil",
    ])
      expect(safePaymentHandoff(bad), bad).toBe(null);
  });
});

describe("伺服器取消能力與原單申請", () => {
  it("unpaid uses server capability and a second confirmation, regardless of legacy invoice fields", async () => {
    await mount(<ShipmentCancellationContent {...cancelProps()} />);
    await click("取消本單");
    expect(adminAPI.request).not.toHaveBeenCalled();
    expect(text()).toContain("SYNTHETIC51");
    await click("確認取消本單");
    expect(adminAPI.request).toHaveBeenCalledOnce();
    expect(adminAPI.request.mock.calls[0][0]).toMatchObject({
      shipmentId: 51,
      expectedRevision: 4,
    });
    expect(text()).toContain("本單已取消");
  });
  it("paid order requests review with mandatory reason; never claims cancellation or refund", async () => {
    adminAPI.status.mockResolvedValue(
      cancellation({
        paid: true,
        canCancelDirect: false,
        canRequestReview: true,
        invoiceStatus: "ISSUED",
        refundStatus: "MANUAL_REVIEW",
      })
    );
    adminAPI.request.mockResolvedValue(
      cancellation({
        paid: true,
        canCancelDirect: false,
        state: "PENDING_REVIEW",
        requestKey: "request-original-123",
        invoiceStatus: "ISSUED",
        refundStatus: "MANUAL_REVIEW",
        reason: "收件安排變更",
      })
    );
    await mount(<ShipmentCancellationContent {...cancelProps()} />);
    await click("申請取消");
    expect(button("確認送出取消申請")?.disabled).toBe(true);
    await fillReason("收件安排變更");
    await click("確認送出取消申請");
    expect(adminAPI.request.mock.calls[0][0].reason).toBe("收件安排變更");
    expect(text()).toContain("取消申請待審核");
    expect(text()).toContain("待人工核對處理");
    expect(text()).not.toContain("本單已取消");
  });
  it("external payment pending retains cancellation intent and renders payment check separately", async () => {
    adminAPI.status.mockResolvedValue(
      cancellation({ canCancelDirect: false, canRequestReview: true })
    );
    adminAPI.request.mockResolvedValue(
      cancellation({
        state: "PAYMENT_CHECK_REQUIRED",
        requestKey: "request-uncertain-123",
        canCancelDirect: false,
        reason: "取消原單",
      })
    );
    await mount(<ShipmentCancellationContent {...cancelProps()} />);
    await click("申請取消");
    await fillReason("取消原單");
    await click("確認送出取消申請");
    expect(text()).toContain("原付款待核對");
    expect(text()).not.toContain("本單已取消");
  });
  it("400 rejection does not permanently lock cancellation; re-read can restore capability", async () => {
    adminAPI.request.mockRejectedValue({
      data: { code: "BAD_REQUEST", httpStatus: 400 },
    });
    await mount(<ShipmentCancellationContent {...cancelProps()} />);
    await click("取消本單");
    await click("確認取消本單");
    expect(text()).toContain("本次取消未受理");
    expect(text()).not.toContain("操作待確認");
    await click("重新查詢取消狀態");
    expect(button("取消本單")?.disabled).toBe(false);
  });
  it("unknown write only queries status repeatedly, never resubmits", async () => {
    adminAPI.request.mockRejectedValue(new Error("response lost"));
    await mount(<ShipmentCancellationContent {...cancelProps()} />);
    await click("取消本單");
    await click("確認取消本單");
    await click("重新查詢取消狀態");
    await click("重新查詢取消狀態");
    expect(adminAPI.request).toHaveBeenCalledOnce();
    expect(adminAPI.status).toHaveBeenCalledTimes(3);
    expect(button("取消本單")).toBeUndefined();
  });
  it("late cancellation response from previous account cannot appear as success", async () => {
    const gate = deferred<CancellationView>();
    adminAPI.request.mockReturnValue(gate.promise);
    await mount(<ShipmentCancellationContent {...cancelProps()} />);
    await click("取消本單");
    await click("確認取消本單");
    await act(async () => {
      await resetWebSession(12);
    });
    gate.resolve(cancellation({ state: "CANCELLED" }));
    await flush();
    expect(text()).not.toContain("本單已取消");
  });
});

describe("管理取消申請工作區", () => {
  it("VOID_PENDING has CHECK only, exact original request, status+queue refresh, zero second VOID", async () => {
    const row = cancellation({
      state: "VOID_PENDING",
      requestKey: "request_original_123",
      invoiceStatus: "VOID_PENDING",
      paid: true,
      canCancelDirect: false,
      reason: "客戶原因",
      refundStatus: "MANUAL_REVIEW",
    });
    adminAPI.queue.mockResolvedValue([row]);
    adminAPI.status.mockResolvedValue(row);
    adminAPI.review.mockResolvedValue(row);
    const changed = vi.fn(),
      open = vi.fn();
    await mount(
      <AdminCancellationWorkspaceContent
        scope={getWebSession()}
        api={adminAPI}
        onOpenShipment={open}
        onChanged={changed}
      />
    );
    expect(adminAPI.queue).toHaveBeenCalledOnce();
    expect(adminAPI.queue).toHaveBeenCalledWith({ limit: 50 });
    expect(button("取消申請・收起")).toBeDefined();
    expect(text()).toContain("原發票作廢結果待確認");
    expect(text()).toContain("客戶原因");
    expect(button("核對並核准取消")).toBeUndefined();
    await click("查看原集運單");
    expect(open).toHaveBeenCalledWith(51);
    await click("查核原付款／發票作廢結果");
    expect(adminAPI.review).toHaveBeenCalledOnce();
    expect(adminAPI.review.mock.calls[0][0]).toMatchObject({
      shipmentId: 51,
      requestKey: "request_original_123",
      expectedRevision: 4,
      decision: "CHECK",
    });
    expect(adminAPI.status).toHaveBeenCalledWith({ id: 51 });
    expect(adminAPI.queue).toHaveBeenCalledTimes(2);
    expect(changed).toHaveBeenCalledOnce();
  });
  it("approve first displays exact original order and customer reason, requires own review reason", async () => {
    const row = cancellation({
      state: "PENDING_REVIEW",
      requestKey: "request_original_123",
      invoiceStatus: "ISSUED",
      paid: true,
      canCancelDirect: false,
      reason: "客戶取消原因",
    });
    adminAPI.queue.mockResolvedValue([row]);
    adminAPI.status.mockResolvedValue({
      ...row,
      state: "CANCELLED",
      invoiceStatus: "VOIDED",
    });
    adminAPI.review.mockResolvedValue({
      ...row,
      state: "CANCELLED",
      invoiceStatus: "VOIDED",
    });
    await mount(
      <AdminCancellationWorkspaceContent
        scope={getWebSession()}
        api={adminAPI}
        onOpenShipment={vi.fn()}
      />
    );
    expect(adminAPI.queue).toHaveBeenCalledOnce();
    expect(button("取消申請・收起")).toBeDefined();
    await click("核對並核准取消");
    expect(adminAPI.review).not.toHaveBeenCalled();
    const group = container.querySelector('[aria-label="原單取消審核確認"]')!;
    expect(group.textContent).toContain("SYNTHETIC51");
    expect(group.textContent).toContain("客戶取消原因");
    expect(button("確認核准此原單取消")?.disabled).toBe(true);
    await fillReason("已核對原付款及原票");
    await click("確認核准此原單取消");
    expect(adminAPI.review.mock.calls[0][0]).toMatchObject({
      decision: "APPROVE",
      reason: "已核對原付款及原票",
      shipmentId: 51,
      requestKey: "request_original_123",
    });
  });
});
