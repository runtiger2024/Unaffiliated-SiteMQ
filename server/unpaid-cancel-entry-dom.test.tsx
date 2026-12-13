import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { webcrypto } from "node:crypto";
import { Socket } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CancellationPaymentCheck } from "../shared/shipmentCancellation";
import {
  AdminCancellationWorkspaceContent,
  CancellationReviewCard,
} from "../client/src/components/shipmentActions/AdminCancellationWorkspace";
import {
  actionStorageKey,
  type CancellationAdminAPI,
  type CancellationView,
} from "../client/src/components/shipmentActions/contracts";
import {
  getWebSession,
  resetWebSession,
} from "../client/src/lib/v402W0/session";

// Real React, ReactDOM, shadcn Button/Textarea, DOM events, and localStorage.
// Only the external RPC boundary is mocked; no DB/provider modules are imported.
vi.mock("../client/src/lib/trpc", () => ({ trpc: {} }));
type View = CancellationView & {
  paymentCheck?: CancellationPaymentCheck;
  canCheckNewebpay?: boolean;
};
const requestKey = "original_unpaid_request_000693";
const storageKey = actionStorageKey(`review-${requestKey}`, 11, 693);
const entry = "查核藍新原付款並取消";
const confirm = "確認查核此原付款並依結果取消";
const lookup = "只查詢原單取消狀態";
const view = (patch: Partial<View> = {}): View => ({
  shipmentId: 693,
  shipmentNo: "SYNTHETIC-ORIGINAL-693",
  revision: 8,
  state: "PAYMENT_CHECK_REQUIRED",
  requestKey,
  canCancelDirect: false,
  canRequestReview: false,
  paid: false,
  invoiceStatus: "NONE",
  refundStatus: "NOT_REQUIRED",
  reason: "客戶要重新安排原包裹",
  customerReason: "客戶要重新安排原包裹",
  reviewReason: null,
  blockReason: null,
  ...patch,
});
const checked = (
  outcome: CancellationPaymentCheck["outcome"]
): CancellationPaymentCheck => ({
  outcome,
  message: `合成原付款結果：${outcome}`,
  checkedAt: "2026-12-13T10:00:00.000Z",
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => {
    resolve = r;
  });
  return { promise, resolve };
}
let root: Root;
let container: HTMLDivElement;
let api: CancellationAdminAPI;
const changed = vi.fn();
const openShipment = vi.fn();
const text = () => container.textContent ?? "";
const button = (label: string) =>
  Array.from(container.querySelectorAll("button")).find(
    b => b.textContent === label
  );
const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });
};
const mount = async (element: React.ReactNode) => {
  await act(async () => root.render(element));
  await flush();
};
const card = (value = view()) => (
  <CancellationReviewCard
    value={value}
    scope={getWebSession()}
    api={api}
    onOpenShipment={openShipment}
    onChanged={changed}
  />
);
const workspace = () => (
  <AdminCancellationWorkspaceContent
    scope={getWebSession()}
    api={api}
    onOpenShipment={openShipment}
    onChanged={changed}
  />
);
const click = async (label: string) => {
  const element = button(label);
  expect(element, label).toBeTruthy();
  expect(element!.disabled, label).toBe(false);
  await act(async () => element!.click());
  await flush();
};
const fill = async (value: string) => {
  const input = container.querySelector("textarea");
  expect(input).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      "value"
    )!.set!.call(input, value);
    input!.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  await flush();
};
const prepare = async () => {
  await click(entry);
  await fill("  已核對原交易，客戶要求取消  ");
};
beforeEach(async () => {
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => {
    throw Error("NO_NETWORK");
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw Error("NO_FETCH");
    })
  );
  vi.stubGlobal("crypto", webcrypto);
  expect(process.env.DATABASE_URL).toBeUndefined();
  expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined();
  await resetWebSession(11);
  window.localStorage.clear();
  document.body.innerHTML = "";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  api = {
    status: vi.fn(async () => view()),
    queue: vi.fn(async () => [view()]),
    request: vi.fn(),
    review: vi.fn(async () => view()),
  };
  changed.mockClear();
  openShipment.mockClear();
});
afterEach(async () => {
  await act(async () => root.unmount());
  expect(api.request).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  expect(Socket.prototype.connect).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("原付款待核對：真 DOM 確認與單次 CHECK", () => {
  it("mount, queue refresh, original lookup and opening/backing out confirmation perform zero mutations", async () => {
    await mount(workspace());
    expect(api.queue).toHaveBeenCalledWith({ limit: 50 });
    expect(button(entry)).toBeTruthy();
    expect(button("查核原付款／發票作廢結果")).toBeUndefined();
    expect(button("核對並核准取消")).toBeUndefined();
    await click("重新讀取取消申請");
    await click(lookup);
    await click("查看原集運單");
    expect(openShipment).toHaveBeenCalledWith(693);
    await click(entry);
    const group = container.querySelector(
      '[aria-label="藍新原付款查核與取消確認"]'
    )!;
    expect(group.textContent).toContain("SYNTHETIC-ORIGINAL-693（#693）");
    expect(group.textContent).toContain("客戶要重新安排原包裹");
    expect(group.textContent).toContain("只查核藍新原付款，不送退款");
    expect(group.textContent).toContain(
      "原付款已確定終止且未付款、無開票／實體出貨"
    );
    expect(group.textContent).toContain("結果不明時保留原單與包裹綁定");
    expect(group.textContent).toContain("若查到有付款，回已付款取消審核");
    expect(button(confirm)!.disabled).toBe(true);
    await fill("   ");
    expect(button(confirm)!.disabled).toBe(true);
    await click("返回，不送出查核");
    expect(container.querySelector("textarea")).toBeNull();
    expect(api.review).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(storageKey)).toBeNull();
  });

  it("mandatory reason, original revision/request and persisted single operation key survive a double click", async () => {
    const gate = deferred<View>();
    vi.mocked(api.review).mockImplementation(input => {
      expect(window.localStorage.getItem(storageKey)).toBe(input.operationKey);
      return gate.promise;
    });
    await mount(card());
    await prepare();
    expect(api.review).not.toHaveBeenCalled();
    const send = button(confirm)!;
    await act(async () => {
      send.click();
      send.click();
    });
    await flush();
    expect(api.review).toHaveBeenCalledTimes(1);
    expect(api.review).toHaveBeenCalledWith({
      shipmentId: 693,
      requestKey,
      expectedRevision: 8,
      operationKey: expect.stringMatching(/^web_[a-f0-9]{32}$/),
      decision: "CHECK",
      reason: "已核對原交易，客戶要求取消",
    });
    expect(button(confirm)).toBeUndefined();
    const result = view({
      revision: 9,
      state: "CANCELLED",
      paymentCheck: checked("UNPAID_TERMINAL"),
    });
    vi.mocked(api.status).mockResolvedValue(result);
    gate.resolve(result);
    await flush();
    expect(text()).toContain("本單已取消，包裹已恢復「已入庫」，可重新下單。");
    expect(text()).toContain("原付款已確定終止且未付款");
    expect(text()).toContain("取消不代表已退款");
    expect(text()).not.toContain("退款：已退款");
    expect(window.localStorage.getItem(storageKey)).toBeNull();
    expect(api.status).toHaveBeenCalledWith({ id: 693 });
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it.each(["PENDING", "NOT_FOUND", "UNKNOWN", "UNPAID_TERMINAL"] as const)(
    "%s successful CHECK keeps original binding but allows a new explicitly confirmed CHECK with a fresh key",
    async outcome => {
      const result = view({ revision: 9, paymentCheck: checked(outcome) });
      vi.mocked(api.review).mockResolvedValue(result);
      vi.mocked(api.status).mockResolvedValue(result);
      await mount(card());
      await prepare();
      await click(confirm);
      const operationKey = vi.mocked(api.review).mock.calls[0][0].operationKey;
      expect(window.localStorage.getItem(storageKey)).toBeNull();
      expect(text()).toContain(checked(outcome).message);
      expect(text()).toContain("2026-12-13T10:00:00.000Z");
      expect(text()).not.toContain("原審核待確認");
      expect(text()).toContain("保留原單與包裹綁定");
      expect(text()).not.toContain("本單已取消");
      expect(text()).not.toContain("可重新下單");
      expect(button(entry)!.disabled).toBe(false);
      await click(lookup);
      await click(lookup);
      await mount(null);
      await mount(card(result));
      await click(lookup);
      expect(button(entry)!.disabled).toBe(false);
      expect(container.querySelector("textarea")).toBeNull();
      expect(api.review).toHaveBeenCalledTimes(1);
      await click(entry);
      expect(button(confirm)!.disabled).toBe(true);
      expect(api.review).toHaveBeenCalledTimes(1);
      await fill("人工明確再次查核原付款，不重用前次查核");
      await click(confirm);
      expect(api.review).toHaveBeenCalledTimes(2);
      const next = vi.mocked(api.review).mock.calls[1][0];
      expect(next.operationKey).not.toBe(operationKey);
      expect(next.expectedRevision).toBe(9);
      expect(next.decision).toBe("CHECK");
      expect(window.localStorage.getItem(storageKey)).toBeNull();
    }
  );

  it("lost mutation response and failed status reads never resend CHECK", async () => {
    vi.mocked(api.review).mockRejectedValue(new Error("response lost"));
    vi.mocked(api.status)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(view({ paymentCheck: checked("UNKNOWN") }));
    await mount(card());
    await prepare();
    await click(confirm);
    const operationKey = vi.mocked(api.review).mock.calls[0][0].operationKey;
    expect(text()).toContain("審核結果待確認");
    await click(lookup);
    expect(text()).toContain("原單查核暫時失敗");
    await click(lookup);
    expect(api.review).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(storageKey)).toBe(operationKey);
    expect(button(entry)).toBeUndefined();
    expect(button(closureEntry)!.disabled).toBe(true);
  });

  it("a matching status receipt unlocks a timed-out CHECK without resending, even after remount", async () => {
    vi.mocked(api.review).mockRejectedValue(new Error("response lost"));
    await mount(card());
    await prepare();
    await click(confirm);
    const operationKey = vi.mocked(api.review).mock.calls[0][0].operationKey;
    await mount(null);
    await mount(card());
    expect(button(entry)).toBeUndefined();
    const result = view({
      revision: 9,
      paymentCheck: { ...checked("NOT_FOUND"), operationKey },
    });
    vi.mocked(api.status).mockResolvedValue(result);
    await click(lookup);
    expect(window.localStorage.getItem(storageKey)).toBeNull();
    expect(button(entry)!.disabled).toBe(false);
    expect(text()).not.toContain("原審核待確認");
    await click(lookup);
    expect(api.review).toHaveBeenCalledTimes(1);
    vi.mocked(api.review).mockResolvedValue(result);
    await prepare();
    expect(api.review).toHaveBeenCalledTimes(1);
    await click(confirm);
    expect(api.review).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.review).mock.calls[1][0].operationKey).not.toBe(
      operationKey
    );
  });

  it.each([undefined, "web_other_operation_000000000693"])(
    "a status receipt %s cannot unlock a timed-out CHECK or permit closure evidence",
    async receipt => {
      vi.mocked(api.review).mockRejectedValue(new Error("response lost"));
      await mount(card());
      await prepare();
      await click(confirm);
      const operationKey = vi.mocked(api.review).mock.calls[0][0].operationKey;
      const result = view({
        paymentCheck: { ...checked("UNKNOWN"), operationKey: receipt },
      });
      vi.mocked(api.status).mockResolvedValue(result);
      await click(lookup);
      await mount(null);
      await mount(card(result));
      await click(lookup);
      expect(button(entry)).toBeUndefined();
      expect(button(closureEntry)!.disabled).toBe(true);
      expect(window.localStorage.getItem(storageKey)).toBe(operationKey);
      expect(api.review).toHaveBeenCalledTimes(1);
    }
  );

  it.each([
    { shipmentId: 694 },
    { requestKey: "another_original_request_000693" },
  ])(
    "a matching receipt for a different original identity %j cannot unlock CHECK",
    async patch => {
      vi.mocked(api.review).mockRejectedValue(new Error("response lost"));
      await mount(card());
      await prepare();
      await click(confirm);
      const operationKey = vi.mocked(api.review).mock.calls[0][0].operationKey;
      vi.mocked(api.status).mockResolvedValue(
        view({
          ...patch,
          paymentCheck: { ...checked("UNKNOWN"), operationKey },
        })
      );
      await click(lookup);
      expect(text()).toContain("原申請身分已變更");
      expect(button(entry)).toBeUndefined();
      expect(window.localStorage.getItem(storageKey)).toBe(operationKey);
      expect(api.review).toHaveBeenCalledTimes(1);
    }
  );

  it("a failed follow-up GET cannot turn an acknowledged pending CHECK back into unknown", async () => {
    vi.mocked(api.review).mockResolvedValue(
      view({ paymentCheck: checked("PENDING") })
    );
    vi.mocked(api.status).mockRejectedValue(new Error("offline"));
    await mount(card());
    await prepare();
    await click(confirm);
    expect(window.localStorage.getItem(storageKey)).toBeNull();
    expect(button(entry)!.disabled).toBe(false);
    expect(text()).toContain("本次審核已收到回覆");
    expect(text()).not.toContain("原審核待確認");
    expect(api.review).toHaveBeenCalledTimes(1);
  });

  it("a definitive refusal does not cancel and requires fresh original status before a new explicit confirmation", async () => {
    vi.mocked(api.review).mockRejectedValue({
      data: { code: "PRECONDITION_FAILED", httpStatus: 412 },
    });
    await mount(card());
    await prepare();
    await click(confirm);
    expect(text()).toContain("本次審核未受理");
    expect(text()).not.toContain("本單已取消");
    expect(button(entry)!.disabled).toBe(true);
    expect(window.localStorage.getItem(storageKey)).toBeNull();
    await click(lookup);
    expect(button(entry)!.disabled).toBe(false);
    await click(entry);
    expect(button(confirm)!.disabled).toBe(true);
    expect(api.review).toHaveBeenCalledTimes(1);
  });

  it("PAID returns to existing paid review, does not auto-approve, cancel or refund", async () => {
    const paid = view({
      revision: 9,
      state: "PENDING_REVIEW",
      paid: true,
      invoiceStatus: "ISSUED",
      refundStatus: "MANUAL_REVIEW",
      paymentCheck: checked("PAID"),
    });
    vi.mocked(api.review).mockResolvedValue(paid);
    vi.mocked(api.status).mockResolvedValue(paid);
    await mount(card());
    await prepare();
    await click(confirm);
    expect(text()).toContain("原付款已付款，回已付款取消審核");
    expect(button("核對並核准取消")).toBeTruthy();
    expect(button("駁回申請")).toBeTruthy();
    expect(text()).not.toContain("本單已取消");
    expect(button(entry)).toBeUndefined();
    expect(window.localStorage.getItem(storageKey)).toBeNull();
    expect(api.review).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.review).mock.calls[0][0].decision).toBe("CHECK");
  });

  it.each(["PENDING_REVIEW", "CANCELLED", "REJECTED"] as const)(
    "an uncertain operation is cleared by authoritative original GET in %s",
    async state => {
      vi.mocked(api.review).mockRejectedValue(new Error("response lost"));
      await mount(card());
      await prepare();
      await click(confirm);
      vi.mocked(api.status).mockResolvedValue(
        view({
          state,
          paid: true,
          paymentCheck: checked("PAID"),
        })
      );
      await click(lookup);
      expect(window.localStorage.getItem(storageKey)).toBeNull();
      if (state === "PENDING_REVIEW")
        expect(button("核對並核准取消")!.disabled).toBe(false);
      expect(api.review).toHaveBeenCalledTimes(1);
    }
  );

  it("paid-review rejection still has its own reason and explicit confirmation", async () => {
    const paid = view({
      state: "PENDING_REVIEW",
      paid: true,
      invoiceStatus: "ISSUED",
    });
    const rejected = { ...paid, revision: 9, state: "REJECTED" as const };
    vi.mocked(api.review).mockResolvedValue(rejected);
    vi.mocked(api.status).mockResolvedValue(rejected);
    await mount(card(paid));
    await click("駁回申請");
    expect(api.review).not.toHaveBeenCalled();
    expect(button("確認駁回此原單申請")!.disabled).toBe(true);
    await fill("原單已安排實體出貨，不接受取消");
    await click("確認駁回此原單申請");
    expect(api.review).toHaveBeenCalledWith(
      expect.objectContaining({
        shipmentId: 693,
        requestKey,
        expectedRevision: 8,
        decision: "REJECT",
        reason: "原單已安排實體出貨，不接受取消",
      })
    );
    expect(text()).toContain("取消申請已駁回");
    expect(text()).not.toContain("包裹已恢復");
  });

  it("VOID_PENDING preserves original invoice lookup and never enters payment cancellation confirmation", async () => {
    const row = view({
      state: "VOID_PENDING",
      paid: true,
      invoiceStatus: "VOID_PENDING",
    });
    vi.mocked(api.review).mockResolvedValue(row);
    vi.mocked(api.status).mockResolvedValue(row);
    await mount(card(row));
    expect(button(entry)).toBeUndefined();
    expect(text()).toContain("此入口只查核原發票作廢結果");
    expect(button("查核原付款／發票作廢結果")!.getAttribute("aria-label")).toBe(
      "查核原發票作廢結果"
    );
    await click("查核原付款／發票作廢結果");
    expect(api.review).toHaveBeenCalledWith(
      expect.objectContaining({
        shipmentId: 693,
        requestKey,
        expectedRevision: 8,
        decision: "CHECK",
        reason: "只查核原發票作廢處理結果，不重複作廢、不送退款",
      })
    );
    expect(
      container.querySelector('[aria-label="藍新原付款查核與取消確認"]')
    ).toBeNull();
  });

  it("explicit canCheckNewebpay=false preserves generic invoice lookup without Newebpay or closure actions", async () => {
    const row = view({
      canCheckNewebpay: false,
      paymentCheck: checked("UNKNOWN"),
    });
    vi.mocked(api.review).mockResolvedValue(row);
    vi.mocked(api.status).mockResolvedValue(row);
    await mount(card(row));
    expect(button(entry)).toBeUndefined();
    expect(button(closureEntry)).toBeUndefined();
    await click("查核原付款／發票作廢結果");
    expect(api.review).toHaveBeenCalledWith(
      expect.objectContaining({
        decision: "CHECK",
        reason: "只查核原發票作廢處理結果，不重複作廢、不送退款",
      })
    );
    expect(vi.mocked(api.review).mock.calls[0][0]).not.toHaveProperty(
      "providerClosure"
    );
    expect(
      container.querySelector('[aria-label="藍新原付款查核與取消確認"]')
    ).toBeNull();
  });

  it("inaccessible operation storage blocks mutation before dispatch", async () => {
    await mount(card());
    await prepare();
    vi.spyOn(window.Storage.prototype, "setItem").mockImplementation(() => {
      throw Error("storage blocked");
    });
    await click(confirm);
    expect(text()).toContain("尚未送出：無法保存原審核查詢紀錄");
    expect(api.review).not.toHaveBeenCalled();
  });

  it.each([
    { shipmentId: 694 },
    { requestKey: "another_original_request_000693" },
  ])(
    "a mismatched result %j cannot cancel or unlock the original request",
    async patch => {
      vi.mocked(api.review).mockResolvedValue(
        view({ ...patch, state: "CANCELLED" })
      );
      await mount(card());
      await prepare();
      await click(confirm);
      expect(text()).toContain("審核結果與原申請不符");
      expect(text()).not.toContain("本單已取消");
      expect(window.localStorage.getItem(storageKey)).toBeTruthy();
      expect(api.status).not.toHaveBeenCalled();
      expect(changed).not.toHaveBeenCalled();
    }
  );
});

describe("舊 session 遲回守衛與可達大字 wrap", () => {
  it("an old account's open confirmation cannot dispatch after session change", async () => {
    await mount(card());
    await prepare();
    await act(async () => resetWebSession(12));
    await click(confirm);
    expect(api.review).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(storageKey)).toBeNull();
  });

  it("late CHECK cannot adopt cancellation, clear the old key, refresh or notify the new session", async () => {
    const gate = deferred<View>();
    vi.mocked(api.review).mockReturnValue(gate.promise);
    await mount(card());
    await prepare();
    await click(confirm);
    const operationKey = window.localStorage.getItem(storageKey);
    await act(async () => resetWebSession(12));
    gate.resolve(
      view({ state: "CANCELLED", paymentCheck: checked("UNPAID_TERMINAL") })
    );
    await flush();
    expect(text()).not.toContain("本單已取消");
    expect(text()).not.toContain("包裹已恢復");
    expect(window.localStorage.getItem(storageKey)).toBe(operationKey);
    expect(api.status).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });

  it("late status cannot adopt cancellation or notify after session change", async () => {
    const gate = deferred<View>();
    vi.mocked(api.status).mockReturnValue(gate.promise);
    await mount(card());
    await click(lookup);
    await act(async () => resetWebSession(12));
    gate.resolve(view({ state: "CANCELLED" }));
    await flush();
    expect(text()).not.toContain("本單已取消");
    expect(changed).not.toHaveBeenCalled();
    expect(api.review).not.toHaveBeenCalled();
  });

  it("late queue cannot reveal an old account's orders in a new session", async () => {
    const gate = deferred<View[]>();
    vi.mocked(api.queue).mockReturnValue(gate.promise);
    await mount(workspace());
    await act(async () => resetWebSession(12));
    gate.resolve([view()]);
    await flush();
    expect(text()).not.toContain("SYNTHETIC-ORIGINAL-693");
    expect(api.review).not.toHaveBeenCalled();
  });

  it("native labels, required reason, live safe text and wrap classes remain usable at large font sizes", async () => {
    const message =
      '<script>alert("not markup")</script>' + "長原單內容".repeat(30);
    const row = view({
      shipmentNo: "SYNTHETIC-LONG-".repeat(20),
      paymentCheck: { ...checked("UNKNOWN"), message },
    });
    await mount(card(row));
    container.style.fontSize = "32px";
    const article = container.querySelector("article")!;
    expect(article.className).toContain("min-w-0");
    expect(article.className).toContain("overflow-wrap:anywhere");
    const result = container.querySelector(
      '[aria-label="藍新原付款查核結果"]'
    )!;
    expect(result.getAttribute("aria-live")).toBe("polite");
    expect(result.textContent).toContain(message);
    expect(container.querySelector("script")).toBeNull();
    await click(entry);
    const group = container.querySelector(
      '[aria-label="藍新原付款查核與取消確認"]'
    )!;
    expect(group.getAttribute("role")).toBe("group");
    expect(group.className).toContain("min-w-0");
    expect(group.className).toContain("overflow-wrap:anywhere");
    const input = container.querySelector("textarea")!;
    expect(input.required).toBe(true);
    expect(input.maxLength).toBe(500);
    expect(
      container.querySelector(`label[for="${input.id}"]`)!.textContent
    ).toBe("原付款核對原因（必填）");
    for (const control of [button(entry)!, button(confirm)!, button(lookup)!]) {
      expect(control.tagName).toBe("BUTTON");
      expect(control.className).toContain("min-h-11");
      expect(control.className).toContain("h-auto");
      expect(control.className).toContain("whitespace-normal");
      expect(control.className).toContain("max-w-full");
      expect(control.className).not.toMatch(
        /truncate|overflow-hidden|text-\[\d/
      );
      expect(control.parentElement!.className).toContain("flex-wrap");
    }
    expect(api.review).not.toHaveBeenCalled();
  });
});

const closureEntry = "已取得藍新關閉確認";
const closureSend = "登錄關閉依據並查核取消";
const closureStorageKey = actionStorageKey(
  `review-closure-${requestKey}`,
  11,
  693
);
const evidence =
  "藍新客服書面確認此原商店訂單所有付款頁面、銀行三維驗證以及同訂單編號後續付款均已關閉，無法再次成功扣款。";
const fillField = async (id: string, value: string) => {
  const element = container.querySelector<
    HTMLInputElement | HTMLTextAreaElement
  >(`#${id}`)!;
  expect(element, id).toBeTruthy();
  const prototype =
    element.tagName === "TEXTAREA"
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(
      element,
      value
    );
    element.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  await flush();
};
const tickClosure = async () => {
  const element = container.querySelector<HTMLInputElement>(
    "#closure-attestation-693"
  )!;
  expect(element).toBeTruthy();
  await act(async () => element.click());
  await flush();
};
const fillClosure = async () => {
  await fillField("closure-reference-693", "  SYNTHETIC-NEWEBPAY-CASE-693  ");
  await fillField("closure-confirmed-at-693", "2026-12-13T17:30");
  await fillField("closure-evidence-693", `  ${evidence}  `);
  await fillField(
    "closure-reason-693",
    "  已向藍新取得完整關閉確認，請查核原單取消  "
  );
};

describe("人工藍新關閉確認依據：真 DOM 獨立營運收尾", () => {
  it.each(["PENDING", "NOT_FOUND", "UNKNOWN"] as const)(
    "shows evidence entry only after %s server result and opens without mutation",
    async outcome => {
      await mount(card(view({ paymentCheck: checked(outcome) })));
      await click(closureEntry);
      const group = container.querySelector(
        '[aria-label="登錄藍新人工關閉確認依據"]'
      )!;
      expect(group.textContent).toContain("SYNTHETIC-ORIGINAL-693（#693）");
      expect(group.textContent).toContain("客戶要重新安排原包裹");
      expect(group.textContent).toContain("不是 API 自動關閉付款");
      expect(group.textContent).toContain("僅完整管理員可登錄");
      expect(group.textContent).toContain("伺服器仍會再查官方原交易");
      expect(group.textContent).toContain(
        "藍新已確認原商店訂單所有舊付款頁、銀行3D驗證及同單號付款均已關閉，不會再成功扣款；不是僅查無交易或顧客口頭未付款"
      );
      expect(button(closureSend)!.disabled).toBe(true);
      expect(
        container.querySelector<HTMLInputElement>("#closure-attestation-693")!
          .checked
      ).toBe(false);
      await click("返回，不登錄關閉依據");
      expect(api.review).not.toHaveBeenCalled();
    }
  );

  it("does not offer closure before first check, on terminal unpaid evidence, paid review, invoice or cancellation states", async () => {
    for (const row of [
      view(),
      view({ paymentCheck: checked("UNPAID_TERMINAL") }),
      view({
        state: "PENDING_REVIEW",
        paid: true,
        paymentCheck: checked("PAID"),
      }),
      view({ state: "VOID_PENDING", paymentCheck: checked("UNKNOWN") }),
      view({ state: "CANCELLED", paymentCheck: checked("UNKNOWN") }),
    ]) {
      await mount(card(row));
      expect(button(closureEntry)).toBeUndefined();
    }
    expect(api.review).not.toHaveBeenCalled();
  });

  it("requires case reference, date, 30–1000 characters, review reason and exact attestation before sending", async () => {
    await mount(card(view({ paymentCheck: checked("UNKNOWN") })));
    await click(closureEntry);
    await fillClosure();
    expect(button(closureSend)!.disabled).toBe(true);
    await tickClosure();
    expect(button(closureSend)!.disabled).toBe(false);
    await fillField("closure-reference-693", "  ");
    expect(button(closureSend)!.disabled).toBe(true);
    await fillField("closure-reference-693", "  abc  ");
    expect(button(closureSend)!.disabled).toBe(true);
    await fillField("closure-reference-693", "  abcd  ");
    expect(button(closureSend)!.disabled).toBe(false);
    await fillField("closure-reference-693", "SYNTHETIC-CASE-693");
    await fillField("closure-confirmed-at-693", "");
    expect(button(closureSend)!.disabled).toBe(true);
    await fillField("closure-confirmed-at-693", "2026-12-13T17:30");
    await fillField("closure-evidence-693", "只有查無交易，沒有關閉確認");
    expect(button(closureSend)!.disabled).toBe(true);
    await fillField("closure-evidence-693", "證".repeat(1001));
    expect(button(closureSend)!.disabled).toBe(true);
    await fillField("closure-evidence-693", evidence);
    await fillField("closure-reason-693", "  ");
    expect(button(closureSend)!.disabled).toBe(true);
    await fillField("closure-reason-693", "已核對原單與完整關閉依據");
    expect(button(closureSend)!.disabled).toBe(false);
    await tickClosure();
    expect(button(closureSend)!.disabled).toBe(true);
    expect(api.review).not.toHaveBeenCalled();
    for (const id of [
      "closure-reference-693",
      "closure-confirmed-at-693",
      "closure-evidence-693",
      "closure-reason-693",
      "closure-attestation-693",
    ]) {
      const field = container.querySelector<HTMLInputElement>(`#${id}`)!;
      expect(field.required).toBe(true);
      expect(container.querySelector(`label[for="${id}"]`)).toBeTruthy();
    }
    expect(
      container.querySelector<HTMLTextAreaElement>("#closure-evidence-693")!
        .minLength
    ).toBe(30);
    expect(
      container.querySelector<HTMLTextAreaElement>("#closure-evidence-693")!
        .maxLength
    ).toBe(1000);
    expect(
      container.querySelector<HTMLInputElement>("#closure-reference-693")!
        .minLength
    ).toBe(4);
  });

  it("new evidence can close a previously checked unresolved operation using a new single key and exact ISO payload", async () => {
    const pending = view({ revision: 9, paymentCheck: checked("PENDING") });
    vi.mocked(api.review).mockResolvedValueOnce(pending);
    vi.mocked(api.status).mockResolvedValue(pending);
    await mount(card());
    await prepare();
    await click(confirm);
    const originalOperation = vi.mocked(api.review).mock.calls[0][0];
    expect(originalOperation).not.toHaveProperty("providerClosure");
    expect(window.localStorage.getItem(storageKey)).toBeNull();
    await click(closureEntry);
    await fillClosure();
    await tickClosure();
    const gate = deferred<View>();
    vi.mocked(api.review).mockImplementation(input => {
      expect(window.localStorage.getItem(closureStorageKey)).toBe(
        input.operationKey
      );
      return gate.promise;
    });
    const send = button(closureSend)!;
    await act(async () => {
      send.click();
      send.click();
    });
    await flush();
    expect(api.review).toHaveBeenCalledTimes(2);
    const input = vi.mocked(api.review).mock.calls[1][0];
    expect(input).toEqual({
      shipmentId: 693,
      requestKey,
      expectedRevision: 9,
      operationKey: expect.stringMatching(/^web_[a-f0-9]{32}$/),
      decision: "CHECK",
      reason: "已向藍新取得完整關閉確認，請查核原單取消",
      providerClosure: {
        reference: "SYNTHETIC-NEWEBPAY-CASE-693",
        confirmedAt: new Date("2026-12-13T17:30").toISOString(),
        evidence,
        scope: "ALL_PAYMENT_SESSIONS",
        confirmed: true,
      },
    });
    expect(input.operationKey).not.toBe(originalOperation.operationKey);
    const result = view({
      state: "CANCELLED",
      revision: 10,
      paymentCheck: checked("UNPAID_TERMINAL"),
    });
    vi.mocked(api.status).mockResolvedValue(result);
    gate.resolve(result);
    await flush();
    expect(text()).toContain("包裹已恢復「已入庫」，可重新下單");
    expect(window.localStorage.getItem(storageKey)).toBeNull();
    expect(window.localStorage.getItem(closureStorageKey)).toBeNull();
  });

  it.each(["UNKNOWN", "PENDING", "NOT_FOUND"] as const)(
    "acknowledged unresolved closure %s permits fresh human confirmation, never automatic CHECK",
    async outcome => {
      const row = view({ paymentCheck: checked(outcome) });
      vi.mocked(api.review).mockResolvedValue(row);
      vi.mocked(api.status).mockResolvedValue(row);
      await mount(card(row));
      await click(closureEntry);
      await fillClosure();
      await tickClosure();
      await click(closureSend);
      const operationKey = vi.mocked(api.review).mock.calls[0][0].operationKey;
      expect(window.localStorage.getItem(closureStorageKey)).toBeNull();
      expect(text()).not.toContain("本單已取消");
      expect(text()).toContain("保留原單與包裹綁定");
      expect(text()).not.toContain("原審核待確認");
      expect(button(closureEntry)!.disabled).toBe(false);
      expect(button(entry)!.disabled).toBe(false);
      await click(lookup);
      await click(lookup);
      await mount(null);
      await mount(card(row));
      expect(button(closureEntry)!.disabled).toBe(false);
      await click(lookup);
      expect(api.review).toHaveBeenCalledTimes(1);
      await click(closureEntry);
      expect(button(closureSend)!.disabled).toBe(true);
      expect(
        container.querySelector<HTMLInputElement>("#closure-attestation-693")!
          .checked
      ).toBe(false);
      await fillClosure();
      await tickClosure();
      expect(api.review).toHaveBeenCalledTimes(1);
      await click(closureSend);
      expect(api.review).toHaveBeenCalledTimes(2);
      expect(vi.mocked(api.review).mock.calls[1][0].operationKey).not.toBe(
        operationKey
      );
      expect(window.localStorage.getItem(closureStorageKey)).toBeNull();
    }
  );

  it("lost closure response is not a new opportunity to attest or submit again", async () => {
    const row = view({ paymentCheck: checked("UNKNOWN") });
    vi.mocked(api.review).mockRejectedValue(new Error("response lost"));
    vi.mocked(api.status).mockResolvedValue(row);
    await mount(card(row));
    await click(closureEntry);
    await fillClosure();
    await tickClosure();
    await click(closureSend);
    expect(text()).toContain("審核結果待確認");
    expect(button(closureEntry)!.disabled).toBe(true);
    await click(lookup);
    expect(api.review).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(closureStorageKey)).toBeTruthy();
  });

  it.each(["matching", "different", "absent"] as const)(
    "lost closure response can be unlocked only by a %s receipt, never by retry",
    async kind => {
      const row = view({ paymentCheck: checked("UNKNOWN") });
      vi.mocked(api.review).mockRejectedValue(new Error("response lost"));
      await mount(card(row));
      await click(closureEntry);
      await fillClosure();
      await tickClosure();
      await click(closureSend);
      const operationKey = vi.mocked(api.review).mock.calls[0][0].operationKey;
      const receipt =
        kind === "matching"
          ? operationKey
          : kind === "different"
            ? "web_other_operation_000000000693"
            : undefined;
      const result = view({
        revision: 9,
        paymentCheck: { ...checked("PENDING"), operationKey: receipt },
      });
      vi.mocked(api.status).mockResolvedValue(result);
      await mount(null);
      await mount(card(row));
      await click(lookup);
      await click(lookup);
      expect(api.review).toHaveBeenCalledTimes(1);
      expect(button(closureEntry)!.disabled).toBe(kind !== "matching");
      if (kind === "matching") {
        expect(window.localStorage.getItem(closureStorageKey)).toBeNull();
        expect(button(entry)!.disabled).toBe(false);
        await click(closureEntry);
        expect(button(closureSend)!.disabled).toBe(true);
        expect(api.review).toHaveBeenCalledTimes(1);
      } else {
        expect(window.localStorage.getItem(closureStorageKey)).toBe(
          operationKey
        );
        expect(button(entry)).toBeUndefined();
      }
    }
  );

  it.each(["normal", "closure"] as const)(
    "a %s receipt clears only its matching pending key, not an unrelated operation",
    async kind => {
      const normalKey = "web_normal_operation_000000000693";
      const closureKey = "web_closure_operation_000000000693";
      window.localStorage.setItem(storageKey, normalKey);
      window.localStorage.setItem(closureStorageKey, closureKey);
      vi.mocked(api.status).mockResolvedValue(
        view({
          paymentCheck: {
            ...checked("UNKNOWN"),
            operationKey: kind === "normal" ? normalKey : closureKey,
          },
        })
      );
      await mount(card(view({ paymentCheck: checked("UNKNOWN") })));
      await click(lookup);
      expect(window.localStorage.getItem(storageKey)).toBe(
        kind === "normal" ? null : normalKey
      );
      expect(window.localStorage.getItem(closureStorageKey)).toBe(
        kind === "closure" ? null : closureKey
      );
      expect(button(entry)).toBeUndefined();
      expect(button(closureEntry)!.disabled).toBe(true);
      expect(api.review).not.toHaveBeenCalled();
    }
  );

  it("backing out closure does not attach evidence to a later ordinary CHECK", async () => {
    const row = view({ paymentCheck: checked("UNKNOWN") });
    await mount(card(row));
    await click(closureEntry);
    await fillClosure();
    await tickClosure();
    await click("返回，不登錄關閉依據");
    await prepare();
    await click(confirm);
    expect(api.review).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.review).mock.calls[0][0]).not.toHaveProperty(
      "providerClosure"
    );
    expect(window.localStorage.getItem(closureStorageKey)).toBeNull();
  });

  it("late manual closure response cannot cancel, clear its key or notify across sessions", async () => {
    const gate = deferred<View>();
    vi.mocked(api.review).mockReturnValue(gate.promise);
    await mount(card(view({ paymentCheck: checked("UNKNOWN") })));
    await click(closureEntry);
    await fillClosure();
    await tickClosure();
    await click(closureSend);
    const operationKey = window.localStorage.getItem(closureStorageKey);
    await act(async () => resetWebSession(12));
    gate.resolve(view({ state: "CANCELLED" }));
    await flush();
    expect(text()).not.toContain("本單已取消");
    expect(window.localStorage.getItem(closureStorageKey)).toBe(operationKey);
    expect(changed).not.toHaveBeenCalled();
    expect(api.status).not.toHaveBeenCalled();
  });
});

describe("人工證據不取代伺服器原交易與權限判斷", () => {
  it("a paid response after closure evidence returns to paid review, never frees packages or requests refunds", async () => {
    const paid = view({
      state: "PENDING_REVIEW",
      paid: true,
      invoiceStatus: "ISSUED",
      paymentCheck: checked("PAID"),
    });
    vi.mocked(api.review).mockResolvedValue(paid);
    vi.mocked(api.status).mockResolvedValue(paid);
    await mount(card(view({ paymentCheck: checked("UNKNOWN") })));
    await click(closureEntry);
    await fillClosure();
    await tickClosure();
    await click(closureSend);
    expect(text()).toContain("原付款已付款，回已付款取消審核");
    expect(button("核對並核准取消")).toBeTruthy();
    expect(text()).not.toContain("包裹已恢復");
    expect(button(closureEntry)).toBeUndefined();
    expect(window.localStorage.getItem(closureStorageKey)).toBeNull();
    expect(api.review).toHaveBeenCalledTimes(1);
  });

  it("full-admin refusal keeps packages bound and requires status refresh rather than silently retrying", async () => {
    vi.mocked(api.review).mockRejectedValue({
      data: { code: "FORBIDDEN", httpStatus: 403 },
    });
    const row = view({ paymentCheck: checked("UNKNOWN") });
    vi.mocked(api.status).mockResolvedValue(row);
    await mount(card(row));
    await click(closureEntry);
    await fillClosure();
    await tickClosure();
    await click(closureSend);
    expect(text()).toContain("本次審核未受理");
    expect(text()).not.toContain("包裹已恢復");
    expect(button(closureEntry)!.disabled).toBe(true);
    expect(window.localStorage.getItem(closureStorageKey)).toBeNull();
    await click(lookup);
    await click(closureEntry);
    expect(button(closureSend)!.disabled).toBe(true);
    expect(
      container.querySelector<HTMLInputElement>("#closure-attestation-693")!
        .checked
    ).toBe(false);
    expect(api.review).toHaveBeenCalledTimes(1);
  });

  it("manual evidence controls have native accessible labels and no fixed height or clipped text", async () => {
    await mount(card(view({ paymentCheck: checked("NOT_FOUND") })));
    await click(closureEntry);
    container.style.fontSize = "32px";
    const group = container.querySelector(
      '[aria-label="登錄藍新人工關閉確認依據"]'
    )!;
    expect(group.className).toContain("min-w-0");
    expect(group.className).toContain("overflow-wrap:anywhere");
    const label = container.querySelector(
      'label[for="closure-attestation-693"]'
    )!;
    expect(label.className).toContain("whitespace-normal");
    expect(label.className).toContain("min-h-11");
    for (const control of [
      button(closureEntry)!,
      button(closureSend)!,
      button("返回，不登錄關閉依據")!,
    ]) {
      expect(control.className).toContain("min-h-11");
      expect(control.className).toContain("h-auto");
      expect(control.className).toContain("whitespace-normal");
      expect(control.className).not.toMatch(/truncate|overflow-hidden/);
    }
    expect(api.review).not.toHaveBeenCalled();
  });
});
