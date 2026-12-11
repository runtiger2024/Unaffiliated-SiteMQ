import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRequire } from "node:module";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type {
  AdminCashOverpayment1211Props,
  AdminCashOverpaymentAPI,
} from "../client/src/components/AdminCashOverpayment1211";
import type {
  CashCreditOverpaymentInput,
  CashCreditResult,
  CashOperationReceipt,
  CashOverpaymentPreview,
  CashPreviewOverpaymentInput,
} from "../shared/cashWallet";
import type { WebSession } from "../client/src/lib/v402W0/session";

// Existing isolated JSDOM installation; no browser, dependency edits, DB or provider.
type Dom = { window: Window & typeof globalThis };
const { JSDOM } = createRequire(import.meta.url)(
  "/home/ubuntu/reports/pkg-fix-20261130/tools/users-qa/node_modules/jsdom"
) as {
  JSDOM: new (
    html: string,
    options: { url: string; pretendToBeVisual: boolean }
  ) => Dom;
};
const h = vi.hoisted(() => ({
  user: { id: 11, role: "admin", isActive: true },
  scope: { accountId: 11, epoch: 1 },
  preview: vi.fn<AdminCashOverpaymentAPI["previewOverpayment"]>(),
  credit: vi.fn<AdminCashOverpaymentAPI["creditOverpayment"]>(),
  receipt: vi.fn<AdminCashOverpaymentAPI["adminOperationReceipt"]>(),
  oldApprove: vi.fn(),
  oldReject: vi.fn(),
  oldAdjust: vi.fn(),
  invalid: vi.fn(),
}));
vi.mock("../client/src/_core/hooks/useAuth", () => ({
  useAuth: () => ({
    user: h.user,
    loading: false,
    sessionScope: h.scope,
    isCurrentSession: (scope: WebSession) =>
      scope.accountId === h.scope.accountId && scope.epoch === h.scope.epoch,
  }),
}));
vi.mock("../client/src/components/AdminDashboardLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const historical = (id: number, type: string, pointsChange = 0) => ({
  id,
  type,
  pointsChange,
  amount: 2,
  status: "PENDING",
  userName: "SYNTHETIC",
  memberNo: "SYN-001",
  note: "synthetic only",
  description: null,
  proofImage: null,
  createdAt: new Date("2026-12-11T00:00:00Z"),
});
vi.mock("../client/src/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      cashWallet: {
        previewOverpayment: { fetch: h.preview },
        adminOperationReceipt: { fetch: h.receipt },
      },
      admin: { transactions: { list: { invalidate: h.invalid } } },
    }),
    cashWallet: {
      creditOverpayment: {
        useMutation: () => ({ mutateAsync: h.credit, isPending: false }),
      },
    },
    admin: {
      transactions: {
        list: {
          useQuery: () => ({
            data: {
              data: [
                historical(1, "DEPOSIT"),
                historical(2, "WITHDRAWAL"),
                historical(3, "POINTS_REWARD", 4),
                historical(4, "ADMIN_ADJUST"),
              ],
              total: 4,
            },
            isLoading: false,
            isError: false,
            refetch: h.invalid,
          }),
        },
        approve: {
          useMutation: () => ({ mutate: h.oldApprove, isPending: false }),
        },
        reject: {
          useMutation: () => ({ mutate: h.oldReject, isPending: false }),
        },
      },
      users: { adjustWallet: { useMutation: h.oldAdjust } },
    },
  },
}));

let dom: Dom, root: Root, host: HTMLDivElement;
let Component: typeof import("../client/src/components/AdminCashOverpayment1211").AdminCashOverpayment1211;
let AdminWallet: typeof import("../client/src/pages/admin/AdminWallet").default;
let parseTwd: typeof import("../client/src/components/AdminCashOverpayment1211").parseOverpaymentTwd;
let formatCents: typeof import("../client/src/components/AdminCashOverpayment1211").formatOverpaymentCents;
let journalKey: string, props: AdminCashOverpayment1211Props;
let createRoot: typeof import("react-dom/client").createRoot;
const saved = new Map<string, PropertyDescriptor | undefined>();
const token = "a".repeat(64),
  readAt = "2026-12-11T00:00:00Z";
const input = (): CashPreviewOverpaymentInput => ({
  userId: 901,
  source: {
    kind: "BANK_RECEIPT",
    bankAccountScope: "SYNTHETIC-COLLECTION-A",
    receiptReference: "SYNTHETIC-BANK-UNIQUE-001",
    shipmentId: 801,
    paymentId: 701,
    bankTransferId: 601,
    receivedCents: "120345",
    allocatedToOriginalCents: "100000",
    alreadyReturnedCents: "1234",
    evidenceReference: "SYNTHETIC-EVIDENCE",
  },
  amountCents: "19111",
  reason: "synthetic overpayment only",
  customerConsentReference: "SYNTHETIC-CONSENT",
  legacyCreditReviewReference: "SYNTHETIC-LEGACY-CHECK-NOT-CREDITED",
  expectedShipmentRevision: 7,
});
const previewResult = (
  value: CashPreviewOverpaymentInput = input()
): CashOverpaymentPreview => ({
  expectedAmountCents: value.amountCents,
  sourceShipment: {
    id: value.source.shipmentId,
    userId: value.userId,
    revision: value.expectedShipmentRevision,
    status: "PENDING",
  },
  sourcePayment: {
    id: value.source.paymentId,
    amountCents: value.source.allocatedToOriginalCents,
    status: "paid",
  },
  receivedCents: value.source.receivedCents,
  allocatedToOriginalCents: value.source.allocatedToOriginalCents,
  alreadyReturnedCents: value.source.alreadyReturnedCents,
  eligible: true,
  reason: null,
  token,
  readAt,
});
const creditResult = (value: CashCreditOverpaymentInput): CashCreditResult => ({
  operationId: "11111111-1111-4111-8111-111111111111",
  operationKey: value.operationKey,
  kind: "OVERPAYMENT_CREDIT",
  userId: value.userId,
  amountCents: value.amountCents,
  balanceBeforeCents: "123",
  balanceAfterCents: (BigInt("123") + BigInt(value.amountCents)).toString(),
  sourceShipmentId: value.source.shipmentId,
  sourcePaymentId: value.source.paymentId,
  createdAt: readAt,
  replayed: false,
});
const receiptResult = (
  result: CashCreditResult | null
): CashOperationReceipt => ({
  state: result ? "CONFIRMED" : "UNKNOWN",
  retryAllowed: false,
  result,
  authoritative: { balanceCents: result?.balanceAfterCents ?? null },
  dataReadAt: readAt,
});
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((r, j) => {
    resolve = r;
    reject = j;
  });
  return { promise, resolve, reject };
};
async function drain() {
  await act(async () => {
    for (let i = 0; i < 15; i++) await Promise.resolve();
  });
}
async function render(patch: Partial<AdminCashOverpayment1211Props> = {}) {
  props = { ...props, ...patch };
  await act(async () =>
    root.render(
      <Component
        key={`${props.actor.id}:${props.sessionScope.epoch}`}
        {...props}
      />
    )
  );
  await drain();
}
function button(label: string): HTMLButtonElement {
  const node = Array.from(
    host.querySelectorAll<HTMLButtonElement>("button")
  ).find(
    b =>
      b.textContent?.trim() === label || b.getAttribute("aria-label") === label
  );
  expect(node, `Missing button ${label}: ${host.textContent}`).toBeTruthy();
  return node!;
}
async function click(label: string) {
  await act(async () => button(label).click());
  await drain();
}
async function fill(label: string, value: string) {
  const node = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    `[aria-label="${label}"]`
  );
  expect(node, label).toBeTruthy();
  await act(async () => {
    const prototype =
      node instanceof dom.window.HTMLTextAreaElement
        ? dom.window.HTMLTextAreaElement.prototype
        : dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(node, value);
    node!.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  await drain();
}
const values = [
  ["原資產所有人 userId", "901"],
  ["原來源 shipmentId", "801"],
  ["原來源 paymentId", "701"],
  ["原來源 bankTransferId", "601"],
  ["原集運單 revision", "7"],
  ["管理方收款帳戶穩定 scope", "SYNTHETIC-COLLECTION-A"],
  ["銀行唯一交易序號（非末五碼／截圖）", "SYNTHETIC-BANK-UNIQUE-001"],
  ["銀行實收 NT$", "1203.45"],
  ["原應收 D NT$（既有 points 後）", "1000"],
  ["已退回 NT$（未退明填 0）", "12.34"],
  ["本次全部結轉 NT$", "191.11"],
  ["原可查對帳證據 reference", "SYNTHETIC-EVIDENCE"],
  ["客戶同意留存 reference", "SYNTHETIC-CONSENT"],
  ["舊入帳已核對且未重複 reference", "SYNTHETIC-LEGACY-CHECK-NOT-CREDITED"],
  ["溢繳結轉原因", "synthetic overpayment only"],
];
async function complete() {
  for (const [label, value] of values) await fill(label, value);
}
async function review() {
  await complete();
  await click("先核對預覽（不入帳）");
}
async function ack() {
  const checkbox = host.querySelector<HTMLInputElement>(
    '[aria-label="我已完整核對並同意一次結轉"]'
  )!;
  expect(checkbox).toBeTruthy();
  await act(async () => checkbox.click());
  await drain();
}
const finalLabel = "最後確認：一次結轉 NT$ 191.11 入現金";
const receiptLabel = "只查原 actor／key 收據（不入帳）";
function stored(): unknown[] {
  return JSON.parse(
    window.localStorage.getItem(journalKey) ?? "[]"
  ) as unknown[];
}
async function remount() {
  await act(async () => root.unmount());
  root = createRoot(host);
  await render();
}

beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/admin/wallet",
    pretendToBeVisual: true,
  });
  for (const key of [
    "window",
    "document",
    "navigator",
    "DocumentFragment",
    "HTMLElement",
    "HTMLInputElement",
    "HTMLButtonElement",
    "HTMLTextAreaElement",
    "Element",
    "Node",
    "Event",
    "MouseEvent",
    "CustomEvent",
    "MutationObserver",
    "getComputedStyle",
    "localStorage",
    "IS_REACT_ACT_ENVIRONMENT",
  ]) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value:
        key === "IS_REACT_ACT_ENVIRONMENT"
          ? true
          : Reflect.get(dom.window, key),
    });
  }
  ({ createRoot } = await import("react-dom/client"));
  const component = await import(
    "../client/src/components/AdminCashOverpayment1211"
  );
  Component = component.AdminCashOverpayment1211;
  parseTwd = component.parseOverpaymentTwd;
  formatCents = component.formatOverpaymentCents;
  journalKey = component.ADMIN_CASH_JOURNAL_KEY;
  ({ default: AdminWallet } = await import(
    "../client/src/pages/admin/AdminWallet"
  ));
});
beforeEach(() => {
  window.localStorage.clear();
  h.scope = { accountId: 11, epoch: 1 };
  h.user = { id: 11, role: "admin", isActive: true };
  h.preview.mockReset().mockImplementation(async value => previewResult(value));
  h.credit.mockReset().mockImplementation(async value => creditResult(value));
  h.receipt.mockReset().mockResolvedValue(receiptResult(null));
  for (const fn of [h.oldApprove, h.oldReject, h.oldAdjust, h.invalid])
    fn.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  props = {
    actor: h.user,
    sessionScope: h.scope,
    isCurrentSession: scope =>
      scope.accountId === h.scope.accountId && scope.epoch === h.scope.epoch,
    api: {
      previewOverpayment: h.preview,
      creditOverpayment: h.credit,
      adminOperationReceipt: h.receipt,
    },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw Error("ADMIN_CASH_SYNTHETIC_NETWORK_FORBIDDEN");
    })
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  expect(fetch).not.toHaveBeenCalled();
  expect(h.oldAdjust).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
afterAll(() => {
  dom.window.close();
  for (const [key, descriptor] of Array.from(saved)) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

describe("1211 admin cash production ReactDOM, synthetic/offline", () => {
  it("storage write throwing refuses any mutation and preserves read-only review", async () => {
    await render();
    await review();
    await ack();
    vi.spyOn(dom.window.Storage.prototype, "setItem").mockImplementation(() => {
      throw Error("synthetic disk full");
    });
    await click(finalLabel);
    expect(h.credit).not.toHaveBeenCalled();
    expect(host.textContent).toContain("未送出入帳");
  });
  it("same actor cannot generate another key for a confirmed source", async () => {
    await render();
    await review();
    await ack();
    await click(finalLabel);
    const sent = h.credit.mock.calls[0][0];
    await click("建立另一來源草稿（此來源仍防重）");
    await complete();
    await click("先核對預覽（不入帳）");
    expect(h.preview).toHaveBeenCalledTimes(1);
    expect(h.credit).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain(sent.operationKey);
    expect(host.textContent).toContain("原結果待確認");
  });
  it("other-tab source journal inserted after preview prevents a new key/write", async () => {
    await render();
    await review();
    await ack();
    const original = {
      ...input(),
      operationKey: "synthetic_other_tab_key",
      confirmationToken: token,
    };
    window.localStorage.setItem(
      journalKey,
      JSON.stringify([
        { version: 1, actorId: 22, input: original, state: "PENDING" },
      ])
    );
    await click(finalLabel);
    expect(h.credit).not.toHaveBeenCalled();
    expect(host.textContent).toContain("此原來源已被另一操作鎖住");
    expect(stored()).toEqual([
      { version: 1, actorId: 22, input: original, state: "PENDING" },
    ]);
  });
  it("same session authority downgrade hides a late preview without enabling confirmation", async () => {
    const slow = deferred<CashOverpaymentPreview>();
    h.preview.mockReturnValue(slow.promise);
    await render();
    await complete();
    await click("先核對預覽（不入帳）");
    await render({ actor: { id: 11, role: "staff", isActive: true } });
    slow.resolve(previewResult());
    await drain();
    expect(host.textContent).toContain("僅限目前有效的完整管理員");
    expect(host.textContent).not.toContain("原來源完整對照・尚未入帳");
    expect(h.credit).not.toHaveBeenCalled();
  });
  it("exact cents, full canonical comparison and read-only preview; mutation only after explicit final confirmation", async () => {
    await render();
    await review();
    expect(h.preview).toHaveBeenCalledTimes(1);
    expect(h.preview).toHaveBeenCalledWith(input());
    expect(h.credit).not.toHaveBeenCalled();
    for (const text of [
      "原應收 D（伺服器 canonical）",
      "NT$ 1,000.00",
      "NT$ 203.45",
      "NT$ 12.34",
      "NT$ 191.11",
      "SYNTHETIC-EVIDENCE",
      "SYNTHETIC-CONSENT",
      "SYNTHETIC-LEGACY-CHECK-NOT-CREDITED",
      readAt,
    ])
      expect(host.textContent).toContain(text);
    expect(button(finalLabel).disabled).toBe(true);
    await click(finalLabel);
    expect(h.credit).not.toHaveBeenCalled();
    await ack();
    await click(finalLabel);
    expect(h.credit).toHaveBeenCalledTimes(1);
    const sent = h.credit.mock.calls[0][0];
    expect(sent).toEqual({
      ...input(),
      confirmationToken: token,
      operationKey: expect.stringMatching(/^[A-Za-z0-9_-]{8,128}$/),
    });
    expect(stored()).toEqual([
      { version: 1, actorId: 11, input: sent, state: "CONFIRMED" },
    ]);
    expect(host.textContent).toContain("結轉前 NT$ 1.23 → 結轉後 NT$ 192.34");
    expect(
      host
        .querySelector('section[aria-label="溢繳結轉現金"]')
        ?.getAttribute("style")
    ).toContain("overflow-wrap: anywhere");
    expect(
      Array.from(host.querySelectorAll("button")).every(node =>
        node.className.includes("min-h-11")
      )
    ).toBe(true);
  });
  it("preview changes invalidate old token and explicit acknowledgement", async () => {
    await render();
    await review();
    await ack();
    await fill("溢繳結轉原因", "new synthetic reason");
    expect(host.textContent).not.toContain("原來源完整對照・尚未入帳");
    expect(
      host.querySelector('[aria-label="我已完整核對並同意一次結轉"]')
    ).toBeNull();
    await click("先核對預覽（不入帳）");
    expect(button(finalLabel).disabled).toBe(true);
    expect(h.credit).not.toHaveBeenCalled();
  });
  it.each([
    "原可查對帳證據 reference",
    "客戶同意留存 reference",
    "舊入帳已核對且未重複 reference",
    "溢繳結轉原因",
    "已退回 NT$（未退明填 0）",
  ])("missing %s fails closed before query", async label => {
    await render();
    await complete();
    await fill(label, "");
    await click("先核對預覽（不入帳）");
    expect(h.preview).not.toHaveBeenCalled();
    expect(h.credit).not.toHaveBeenCalled();
  });
  it.each(["191.10", "0", "1e2", "NaN", "191.111"])(
    "wrong/partial or invalid cash %s does not query or write",
    async value => {
      await render();
      await complete();
      await fill("本次全部結轉 NT$", value);
      await click("先核對預覽（不入帳）");
      expect(h.preview).not.toHaveBeenCalled();
      expect(h.credit).not.toHaveBeenCalled();
    }
  );
  it.each([
    "owner",
    "payment",
    "revision",
    "due",
    "amount",
    "token",
    "ineligible",
  ])(
    "server preview mismatch %s never enables confirmation",
    async mismatch => {
      const response = previewResult();
      if (mismatch === "owner") response.sourceShipment.userId = 902;
      if (mismatch === "payment") response.sourcePayment!.id = 702;
      if (mismatch === "revision") response.sourceShipment.revision = 8;
      if (mismatch === "due") response.sourcePayment!.amountCents = "100001";
      if (mismatch === "amount") response.expectedAmountCents = "19112";
      if (mismatch === "token") response.token = null;
      if (mismatch === "ineligible") {
        response.eligible = false;
        response.reason = "CASH_SOURCE_ALREADY_CREDITED";
      }
      h.preview.mockResolvedValue(response);
      await render();
      await review();
      expect(host.textContent).toContain("原來源完整對照");
      expect(
        host.querySelector('[aria-label="我已完整核對並同意一次結轉"]')
      ).toBeNull();
      expect(h.credit).not.toHaveBeenCalled();
    }
  );
  it("persists original actor/key/source BEFORE mutation and double-click sends once", async () => {
    const slow = deferred<CashCreditResult>();
    h.credit.mockImplementation(value => {
      expect(stored()).toEqual([
        { version: 1, actorId: 11, input: value, state: "PENDING" },
      ]);
      return slow.promise;
    });
    await render();
    await review();
    await ack();
    await act(async () => {
      button(finalLabel).click();
      button(finalLabel).click();
    });
    await drain();
    expect(h.credit).toHaveBeenCalledTimes(1);
    const sent = h.credit.mock.calls[0][0];
    expect(host.querySelector('[aria-label="原來源 shipmentId"]')).toBeNull();
    slow.resolve(creditResult(sent));
    await drain();
    expect(host.textContent).toContain("原溢繳結轉收據已確認");
  });
  it("storage set failure or readback mismatch refuses mutation", async () => {
    await render();
    await review();
    await ack();
    vi.spyOn(dom.window.Storage.prototype, "setItem").mockImplementation(
      () => undefined
    );
    await click(finalLabel);
    expect(h.credit).not.toHaveBeenCalled();
    expect(host.textContent).toContain("未送出入帳");
    expect(button("先核對預覽（不入帳）").disabled).toBe(true);
  });
  it("malformed persistent pending locks all writes instead of clearing", async () => {
    window.localStorage.setItem(journalKey, "{bad");
    await render();
    expect(button("先核對預覽（不入帳）").disabled).toBe(true);
    expect(window.localStorage.getItem(journalKey)).toBe("{bad");
    expect(h.preview).not.toHaveBeenCalled();
  });
  it("timeout survives reload; UNKNOWN and DB errors keep same actor/key/source locked", async () => {
    h.credit.mockRejectedValue(Error("synthetic timeout"));
    await render();
    await review();
    await ack();
    await click(finalLabel);
    const sent = h.credit.mock.calls[0][0];
    await remount();
    expect(host.textContent).toContain(sent.operationKey);
    await click(receiptLabel);
    expect(h.receipt).toHaveBeenCalledTimes(1);
    expect(h.receipt).toHaveBeenCalledWith({
      actorId: 11,
      operationKey: sent.operationKey,
    });
    expect(host.textContent).toContain("不代表未入帳");
    h.receipt.mockRejectedValue(Error("synthetic DB unavailable"));
    await click(receiptLabel);
    expect(host.textContent).toContain("維持原來源鎖");
    expect(stored()).toEqual([
      { version: 1, actorId: 11, input: sent, state: "PENDING" },
    ]);
    expect(h.credit).toHaveBeenCalledTimes(1);
    h.receipt.mockResolvedValue(receiptResult(creditResult(sent)));
    await click(receiptLabel);
    expect(host.textContent).toContain("原溢繳結轉收據已確認");
    expect(h.credit).toHaveBeenCalledTimes(1);
  });
  it("mismatched mutation/receipt cannot unlock original operation", async () => {
    h.credit.mockImplementation(async value => ({
      ...creditResult(value),
      userId: 902,
    }));
    await render();
    await review();
    await ack();
    await click(finalLabel);
    const sent = h.credit.mock.calls[0][0];
    expect(host.textContent).toContain("維持鎖定");
    h.receipt.mockResolvedValue(
      receiptResult({
        ...creditResult(sent),
        operationKey: "other_synthetic_key",
      })
    );
    await click(receiptLabel);
    expect(host.textContent).toContain("原結果待確認");
    expect(stored()).toEqual([
      { version: 1, actorId: 11, input: sent, state: "PENDING" },
    ]);
  });
  it("same source cannot switch owner/actor/key even after confirmed receipt", async () => {
    await render();
    await review();
    await ack();
    await click(finalLabel);
    const original = h.credit.mock.calls[0][0];
    h.scope = { accountId: 22, epoch: 2 };
    await render({
      actor: { id: 22, role: "admin", isActive: true },
      sessionScope: h.scope,
    });
    await complete();
    await fill("原資產所有人 userId", "902");
    await click("先核對預覽（不入帳）");
    expect(h.preview).toHaveBeenCalledTimes(1);
    expect(h.credit).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("原 actor #11");
    await click(receiptLabel);
    expect(h.receipt).toHaveBeenLastCalledWith({
      actorId: 11,
      operationKey: original.operationKey,
    });
  });
  it("changing collecting account scope identifies a distinct bank source", async () => {
    await render();
    await review();
    await ack();
    await click(finalLabel);
    await click("建立另一來源草稿（此來源仍防重）");
    await complete();
    await fill("管理方收款帳戶穩定 scope", "SYNTHETIC-COLLECTION-B");
    await click("先核對預覽（不入帳）");
    expect(h.preview).toHaveBeenCalledTimes(2);
    expect(h.credit).toHaveBeenCalledTimes(1);
  });
  it.each([
    { role: "member", isActive: true },
    { role: "staff", isActive: true },
    { role: "admin", isActive: false },
  ])("full admin only, $role / active=$isActive", async actor => {
    await render({ actor: { id: 11, ...actor } });
    expect(host.textContent).toContain("僅限目前有效的完整管理員");
    expect(host.querySelector("input")).toBeNull();
    expect(h.preview).not.toHaveBeenCalled();
    expect(h.credit).not.toHaveBeenCalled();
  });
  it("late old-account preview cannot show old owner, token or confirmation", async () => {
    const slow = deferred<CashOverpaymentPreview>();
    h.preview.mockReturnValue(slow.promise);
    await render();
    await complete();
    await click("先核對預覽（不入帳）");
    h.scope = { accountId: 22, epoch: 2 };
    await render({
      actor: { id: 22, role: "admin", isActive: true },
      sessionScope: h.scope,
    });
    slow.resolve(previewResult());
    await drain();
    expect(host.textContent).not.toContain("原來源完整對照・尚未入帳");
    expect(
      host.querySelector<HTMLInputElement>(
        '[aria-label="原資產所有人 userId"]'
      )!.value
    ).toBe("");
    expect(h.credit).not.toHaveBeenCalled();
  });
  it("late mutation after account switch leaves original durable pending, not a new-account success", async () => {
    const slow = deferred<CashCreditResult>();
    h.credit.mockReturnValue(slow.promise);
    await render();
    await review();
    await ack();
    await click(finalLabel);
    const sent = h.credit.mock.calls[0][0];
    h.scope = { accountId: 22, epoch: 2 };
    await render({
      actor: { id: 22, role: "admin", isActive: true },
      sessionScope: h.scope,
    });
    slow.resolve(creditResult(sent));
    await drain();
    expect(host.textContent).not.toContain("原溢繳結轉收據已確認");
    expect(stored()).toEqual([
      { version: 1, actorId: 11, input: sent, state: "PENDING" },
    ]);
  });
  it("late old-actor receipt cannot overwrite current account", async () => {
    h.credit.mockRejectedValue(Error("synthetic timeout"));
    await render();
    await review();
    await ack();
    await click(finalLabel);
    const sent = h.credit.mock.calls[0][0];
    const slow = deferred<CashOperationReceipt>();
    h.receipt.mockReturnValue(slow.promise);
    await click(receiptLabel);
    h.scope = { accountId: 22, epoch: 2 };
    await render({
      actor: { id: 22, role: "admin", isActive: true },
      sessionScope: h.scope,
    });
    slow.resolve(receiptResult(creditResult(sent)));
    await drain();
    expect(host.textContent).not.toContain("原溢繳結轉收據已確認");
    expect(stored()).toEqual([
      { version: 1, actorId: 11, input: sent, state: "PENDING" },
    ]);
  });
  it("page connects exact cashWallet APIs, removes old cash/deposit writers while retaining points history", async () => {
    await act(async () => root.render(<AdminWallet />));
    await drain();
    expect(host.textContent).toContain("溢繳結轉現金");
    expect(host.textContent).not.toContain("手動調整餘額");
    expect(host.textContent).toContain("POINTS_REWARD");
    const deposits = Array.from(host.querySelectorAll("tr")).filter(row =>
      row.textContent?.includes("儲值")
    );
    expect(deposits).toHaveLength(1);
    expect(deposits[0].querySelector("button")).toBeNull();
    expect(host.querySelector('[aria-label="核准提款"]')).toBeTruthy();
    await review();
    expect(h.preview).toHaveBeenCalledTimes(1);
    expect(h.preview.mock.calls[0][0]).toEqual(input());
    expect(Reflect.get(h.preview.mock.calls[0], "1")).toEqual({ staleTime: 0 });
    await ack();
    await click(finalLabel);
    expect(h.credit).toHaveBeenCalledTimes(1);
    expect(h.oldApprove).not.toHaveBeenCalled();
    expect(h.oldReject).not.toHaveBeenCalled();
  });
});

describe("1211 admin exact TWD local helper", () => {
  it("max decimal and fractional values use exact BigInt cents", () => {
    expect(parseTwd("9999999999.99")).toBe("999999999999");
    expect(parseTwd("0.01")).toBe("1");
    expect(parseTwd("123.45")).toBe("12345");
    expect(formatCents("999999999999")).toBe("NT$ 9,999,999,999.99");
    expect(formatCents(null)).toContain("不是零");
    expect(formatCents("-1")).toBe("−NT$ 0.01");
  });
  it.each([
    "",
    " ",
    "1e2",
    "1,000",
    "-1",
    "1.001",
    "10000000000",
    "NaN",
    "Infinity",
    "01",
  ])("rejects noncanonical/overflow input %j", value => {
    expect(() => parseTwd(value)).toThrow();
  });
});
