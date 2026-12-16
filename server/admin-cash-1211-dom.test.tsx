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
  CashPreviewOverpaymentInput,
} from "../shared/cashWallet";
import type { CreditResolvedOverpaymentInput, PreviewResolvedOverpaymentInput, ResolvedOverpaymentPreview, ResolvedOverpaymentSource } from "../shared/cashWalletOverpayment";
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
  resolve: vi.fn<AdminCashOverpaymentAPI["resolveOverpayment"]>(),
  upload: vi.fn<AdminCashOverpaymentAPI["uploadOverpaymentAttachment"]>(),
  readAttachment: vi.fn<AdminCashOverpaymentAPI["readOverpaymentAttachment"]>(),
  preview: vi.fn<AdminCashOverpaymentAPI["previewResolvedOverpayment"]>(),
  credit: vi.fn<AdminCashOverpaymentAPI["creditResolvedOverpayment"]>(),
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
        resolveOverpayment: { fetch: h.resolve },
        previewResolvedOverpayment: { fetch: h.preview },
        readOverpaymentAttachment: { fetch: h.readAttachment },
        adminOperationReceipt: { fetch: h.receipt },
      },
      admin: { transactions: { list: { invalidate: h.invalid } } },
    }),
    cashWallet: {
      uploadOverpaymentAttachment: { useMutation: (options: unknown) => { expect(options).toEqual({ retry: false }); return { mutateAsync: h.upload }; } },
      creditResolvedOverpayment: {
        useMutation: (options: unknown) => { expect(options).toEqual({ retry: false }); return { mutateAsync: h.credit, isPending: false }; },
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
let journalKey: string, legacyKey: string, props: AdminCashOverpayment1211Props;
let createRoot: typeof import("react-dom/client").createRoot;
const saved = new Map<string, PropertyDescriptor | undefined>();
const token = "a".repeat(64),
  readAt = "2026-12-11T00:00:00Z";
const legacyInput = (): CashPreviewOverpaymentInput => ({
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
const source = (): ResolvedOverpaymentSource => ({
  sourceId: 601, sourceToken: token, sourceIdentity: "bank-transfer-record:601", userId: 901,
  memberNo: "RP00901", name: "合成測試會員", shipmentId: 801, shipmentNo: "SYN-801", paymentId: 701,
  bankTransferId: 601, revision: 7, status: "PENDING", orderReceivableCents: "100000", alreadyReturnedCents: "1234",
  invoiceAmountCents: "100000", invoiceNumber: "AB12345678", eligible: true, reason: null,
});
const input = (): PreviewResolvedOverpaymentInput => ({ sourceId: 601, sourceToken: token,
  receivedCents: "120345", reason: "synthetic overpayment only", attachmentToken: "private-attachment-" + "a".repeat(64), adminReconciled: true });
const previewResult = (value: PreviewResolvedOverpaymentInput = input()): ResolvedOverpaymentPreview => ({
  source: source(), receivedCents: value.receivedCents, orderReceivableCents: "100000", alreadyReturnedCents: "1234",
  amountCents: "19111", eligible: true, reason: null, confirmationToken: token, readAt,
});
const creditResult = (value: CreditResolvedOverpaymentInput | CashCreditOverpaymentInput): CashCreditResult => ({
  operationId: "11111111-1111-4111-8111-111111111111", operationKey: value.operationKey, kind: "OVERPAYMENT_CREDIT",
  userId: "userId" in value ? value.userId : 901, amountCents: "amountCents" in value ? value.amountCents : "19111",
  balanceBeforeCents: "123", balanceAfterCents: (BigInt("123") + BigInt("amountCents" in value ? value.amountCents : "19111")).toString(),
  sourceShipmentId: "source" in value ? value.source.shipmentId : 801,
  sourcePaymentId: "source" in value ? value.source.paymentId : 701, createdAt: readAt, replayed: false,
});
const journalRow = (value: CreditResolvedOverpaymentInput, state = "PENDING") => ({ version: 2, actorId: 11, input: value, source: source(), amountCents: "19111", state });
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
async function selectFile(file?: File) {
  const node = host.querySelector<HTMLInputElement>('[aria-label="轉帳憑證"]')!;
  expect(node).toBeTruthy();
  Object.defineProperty(node, "files", { configurable: true, value: file ? [file] : [] });
  await act(async () => node.dispatchEvent(new dom.window.Event("change", { bubbles: true })));
  for (let i = 0; i < 20; i++) {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 2)); });
    if (!host.querySelector('fieldset')?.hasAttribute('disabled')) break;
  }
  await drain();
}
const png = () => new dom.window.File([new Uint8Array([137,80,78,71,13,10,26,10])], "synthetic.png", { type: "image/png" });
async function chooseSource() {
  await fill("會員編號", "RP00901");
  await click("搜尋會員與原單");
  const node = host.querySelector<HTMLButtonElement>('button[aria-pressed="false"]');
  expect(node).toBeTruthy();
  await act(async () => node!.click()); await drain();
}
async function complete() {
  await chooseSource();
  await fill("銀行實收金額", "1203.45");
  await fill("溢繳原因", "synthetic overpayment only");
  await selectFile(png());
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
const finalLabel = "最後確認：一次結轉 NT$ 191元11分 入現金";
const receiptLabel = "只查原操作收據（不入帳）";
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
  legacyKey = component.ADMIN_CASH_JOURNAL_KEY;
  journalKey = component.ADMIN_CASH_JOURNAL_V2_KEY;
  ({ default: AdminWallet } = await import(
    "../client/src/pages/admin/AdminWallet"
  ));
});
beforeEach(() => {
  window.localStorage.clear();
  h.scope = { accountId: 11, epoch: 1 };
  h.user = { id: 11, role: "admin", isActive: true };
  h.resolve.mockReset().mockResolvedValue({ members: [{ userId: 901, memberNo: "RP00901", name: "合成測試會員", sources: [source()] }], readAt });
  h.upload.mockReset().mockResolvedValue({ attachmentToken: input().attachmentToken, fileName: "synthetic.png" });
  h.readAttachment.mockReset().mockResolvedValue({ fileName: "synthetic.png", mimeType: "image/png", base64: "iVBORw0KGgo=" });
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
      resolveOverpayment: h.resolve,
      uploadOverpaymentAttachment: h.upload,
      readOverpaymentAttachment: h.readAttachment,
      previewResolvedOverpayment: h.preview,
      creditResolvedOverpayment: h.credit,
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
    await chooseSource();
    await click("先核對預覽（不入帳）");
    expect(h.preview).toHaveBeenCalledTimes(1);
    expect(h.credit).toHaveBeenCalledTimes(1);
    expect((stored()[0] as {input: {operationKey: string}}).input.operationKey).toBe(sent.operationKey);
    expect(host.textContent).toContain("原結果待確認");
  });
  it("other-tab source journal inserted after preview prevents a new key/write", async () => {
    await render();
    await review();
    await ack();
    const original = {
      ...legacyInput(),
      operationKey: "synthetic_other_tab_key",
      confirmationToken: token,
    };
    window.localStorage.setItem(
      legacyKey,
      JSON.stringify([
        { version: 1, actorId: 22, input: original, state: "PENDING" },
      ])
    );
    await click(finalLabel);
    expect(h.credit).not.toHaveBeenCalled();
    expect(host.textContent).toContain("此原來源已被另一操作鎖住");
    expect(JSON.parse(window.localStorage.getItem(legacyKey)!)).toEqual([
      { version: 1, actorId: 22, input: original, state: "PENDING" },
    ]);
    expect(stored()).toEqual([]);
  });
  it("same session authority downgrade hides a late preview without enabling confirmation", async () => {
    const slow = deferred<ResolvedOverpaymentPreview>();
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
      "訂單應收",
      "NT$ 1,000",
      "NT$ 203元45分",
      "NT$ 12元34分",
      "NT$ 191元11分",
      "synthetic.png",
      "我已核對實收、原應收、已退款及歷史入帳",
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
      operationKey: expect.stringMatching(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/),
    });
    expect(stored()).toEqual([
      journalRow(sent, "CONFIRMED"),
    ]);
    expect(host.textContent).toContain("結轉前 NT$ 1元23分 → 結轉後 NT$ 192元34分");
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
    await fill("溢繳原因", "new synthetic reason");
    expect(host.textContent).not.toContain("原來源完整對照・尚未入帳");
    expect(
      host.querySelector('[aria-label="我已完整核對並同意一次結轉"]')
    ).toBeNull();
    await click("先核對預覽（不入帳）");
    expect(button(finalLabel).disabled).toBe(true);
    expect(h.credit).not.toHaveBeenCalled();
  });
  it.each(["會員編號", "溢繳原因", "銀行實收金額", "轉帳憑證"])("missing %s fails closed before query", async label => {
    await render(); await complete();
    if (label === "轉帳憑證") await selectFile(); else await fill(label, "");
    await click("先核對預覽（不入帳）");
    expect(h.preview).not.toHaveBeenCalled(); expect(h.credit).not.toHaveBeenCalled();
  });
  it.each(["1012.34", "0", "1e2", "NaN", "1203.451"])("zero difference or invalid cash %s does not query or write", async value => {
    await render(); await complete(); await fill("銀行實收金額", value); await click("先核對預覽（不入帳）");
    expect(h.preview).not.toHaveBeenCalled(); expect(h.credit).not.toHaveBeenCalled();
  });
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
      if (mismatch === "owner") response.source.userId = 902;
      if (mismatch === "payment") response.source.paymentId = 702;
      if (mismatch === "revision") response.source.revision = 8;
      if (mismatch === "due") response.source.orderReceivableCents = "100001";
      if (mismatch === "amount") response.amountCents = "19112";
      if (mismatch === "token") response.confirmationToken = null;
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
        journalRow(value),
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
    expect(host.querySelector('[aria-label="會員編號"]')).toBeNull();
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
    expect((stored()[0] as {input: {operationKey: string}}).input.operationKey).toBe(sent.operationKey);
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
      journalRow(sent),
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
      journalRow(sent),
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
    const changedOwner = { ...source(), userId: 902, memberNo: "RP00902", name: "另一合成會員" };
    h.resolve.mockResolvedValue({ members: [{ userId: 902, memberNo: "RP00902", name: "另一合成會員", sources: [changedOwner] }], readAt });
    await chooseSource();
    // Owner cannot be hand-edited; an alternate resolved owner for the same transfer is still locked.
    expect(host.querySelector('[aria-label="原資產所有人 userId"]')).toBeNull();
    await click("先核對預覽（不入帳）");
    expect(h.preview).toHaveBeenCalledTimes(1);
    expect(h.credit).toHaveBeenCalledTimes(1);
    expect((stored()[0] as {actorId: number}).actorId).toBe(11);
    await click(receiptLabel);
    expect(h.receipt).toHaveBeenLastCalledWith({
      actorId: 11,
      operationKey: original.operationKey,
    });
  });
  it("a distinct trusted transfer identifies a distinct bank source", async () => {
    await render(); await review(); await ack(); await click(finalLabel);
    await click("建立另一來源草稿（此來源仍防重）");
    const distinct = { ...source(), sourceId: 602, bankTransferId: 602, sourceIdentity: "bank-transfer-record:602" };
    h.resolve.mockResolvedValue({ members: [{ userId: 901, memberNo: "RP00901", name: "合成測試會員", sources: [distinct] }], readAt });
    h.preview.mockImplementation(async value => ({ ...previewResult(value), source: distinct }));
    await complete(); await click("先核對預覽（不入帳）");
    expect(h.preview).toHaveBeenCalledTimes(2); expect(h.credit).toHaveBeenCalledTimes(1);
    expect(h.preview.mock.calls[1][0].sourceId).toBe(602);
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
    const slow = deferred<ResolvedOverpaymentPreview>();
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
        '[aria-label="會員編號"]'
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
      journalRow(sent),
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
      journalRow(sent),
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
    expect(h.resolve).toHaveBeenCalledWith({ query: "RP00901" }, { staleTime: 0 });
    expect(h.upload).toHaveBeenCalledWith({ sourceId: 601, sourceToken: token, fileName: "synthetic.png", mimeType: "image/png", base64: "iVBORw0KGgo=" });
    expect(h.preview).toHaveBeenCalledTimes(1);
    expect(h.preview.mock.calls[0][0]).toEqual(input());
    expect(Reflect.get(h.preview.mock.calls[0], "1")).toEqual({ staleTime: 0 });
    await ack();
    await click(finalLabel);
    expect(h.credit).toHaveBeenCalledTimes(1);
    Object.defineProperty(dom.window.URL, "createObjectURL", { configurable: true, value: vi.fn().mockReturnValue("blob:private-page-test") });
    Object.defineProperty(dom.window.URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    await click("查看已保存轉帳憑證");
    expect(h.readAttachment).toHaveBeenCalledWith({ operationId: "11111111-1111-4111-8111-111111111111" }, { staleTime: 0 });
    expect(h.oldApprove).not.toHaveBeenCalled();
    expect(h.oldReject).not.toHaveBeenCalled();
  });
});

describe("resolved eight-field overpayment safeguards", () => {
  it("has exactly eight product labels, trusted readonly cash/invoice values and no engineering fields", async () => {
    await render(); await complete();
    const labels = Array.from(host.querySelectorAll('[data-testid="overpayment-eight-fields"] label > span')).map(n => n.textContent);
    expect(labels).toEqual(["會員編號", "銀行實收金額", "訂單應收金額", "溢繳金額", "溢繳原因", "轉帳憑證", "發票開立金額", "發票號碼"]);
    for (const [label, value] of [["訂單應收金額", "NT$ 1,000"], ["溢繳金額", "NT$ 191元11分"], ["發票開立金額", "NT$ 1,000"], ["發票號碼", "AB12345678"]]) {
      const node = host.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
      expect(node.readOnly).toBe(true); expect(node.value).toBe(value);
    }
    expect(host.textContent).not.toMatch(/userId|shipmentId|paymentId|bankTransferId|revision|reference|canonical|scope|actor|key|客戶同意/);
    expect(h.upload).toHaveBeenCalledWith({ sourceId: 601, sourceToken: token, fileName: "synthetic.png", mimeType: "image/png", base64: "iVBORw0KGgo=" });
    expect(h.credit).not.toHaveBeenCalled();
  });
  it.each(["實收", "原因", "檔案", "來源"])("changing %s invalidates old preview and acknowledgement", async what => {
    await render(); await review(); await ack();
    if (what === "實收") await fill("銀行實收金額", "1203.46");
    if (what === "原因") await fill("溢繳原因", "重新核對差額");
    if (what === "檔案") await selectFile(png());
    if (what === "來源") {
      const selected = host.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')!;
      await act(async () => selected.click()); await drain();
    }
    expect(host.querySelector('[aria-label="原來源完整對照"]')).toBeNull();
    expect(host.querySelector('[type="checkbox"]')).toBeNull(); expect(h.credit).not.toHaveBeenCalled();
  });
  it.each(["image/gif", "application/octet-stream"])("rejects unsupported %s before upload", async mime => {
    await render(); await chooseSource();
    await selectFile(new dom.window.File(["synthetic"], "bad.bin", { type: mime }));
    expect(h.upload).not.toHaveBeenCalled(); expect(host.textContent).toContain("只接受 JPG、PNG、WebP 或 PDF");
    expect(h.credit).not.toHaveBeenCalled();
  });
  it("rejects empty and over-10MiB files before upload", async () => {
    await render(); await chooseSource();
    await selectFile(new dom.window.File([], "empty.png", {type: "image/png"}));
    expect(h.upload).not.toHaveBeenCalled();
    const large = png(); Object.defineProperty(large, "size", {value: 10 * 1024 * 1024 + 1});
    await selectFile(large); expect(h.upload).not.toHaveBeenCalled(); expect(host.textContent).toContain("不超過 10 MiB");
  });
  it("failed upload removes old token and prevents preview, with Chinese recovery", async () => {
    await render(); await complete();
    h.upload.mockRejectedValue(Error("synthetic transport error")); await selectFile(png());
    await click("先核對預覽（不入帳）");
    expect(h.preview).not.toHaveBeenCalled(); expect(host.textContent).toContain("成功上傳轉帳憑證");
    expect(host.textContent).not.toContain("synthetic transport error");
  });
  it("empty search and member without sources show actionable Chinese states", async () => {
    h.resolve.mockResolvedValueOnce({members: [], readAt}); await render(); await fill("會員編號", "找不到"); await click("搜尋會員與原單");
    expect(host.textContent).toContain("找不到會員");
    h.resolve.mockResolvedValue({members: [{userId: 901, memberNo: "RP00901", name: "合成測試會員", sources: []}], readAt});
    await click("搜尋會員與原單"); expect(host.textContent).toContain("沒有可核對的銀行轉帳原單");
    expect(h.credit).not.toHaveBeenCalled();
  });
  it("cancelled trusted zero due and unissued invoice remain readonly and can preview exact difference", async () => {
    const cancelled = {...source(), status: "CANCELLED", orderReceivableCents: "0", invoiceAmountCents: null, invoiceNumber: null};
    h.resolve.mockResolvedValue({members: [{userId: 901, memberNo: "RP00901", name: "合成測試會員", sources: [cancelled]}], readAt});
    h.preview.mockImplementation(async value => ({...previewResult(value), source: cancelled, orderReceivableCents: "0", amountCents: "119111"}));
    await render(); await review();
    expect(host.querySelector<HTMLInputElement>('[aria-label="訂單應收金額"]')!.value).toBe("NT$ 0");
    expect(host.querySelector<HTMLInputElement>('[aria-label="發票開立金額"]')!.value).toBe("尚未開立");
    expect(host.querySelector<HTMLInputElement>('[aria-label="發票號碼"]')!.value).toBe("尚未開立");
    expect(host.querySelector('[type="checkbox"]')).toBeTruthy(); expect(h.credit).not.toHaveBeenCalled();
  });
  it.each(["PENDING", "UNKNOWN"])("legacy V1 %s restores original actor/key receipt without mutation or schema loss", async state => {
    const original = {...legacyInput(), operationKey: "old_unchanged_key_001", confirmationToken: token};
    const rows = [{version: 1, actorId: 11, input: original, state}];
    window.localStorage.setItem(legacyKey, JSON.stringify(rows)); await render();
    expect(host.querySelector('[aria-label="會員編號"]')).toBeNull();
    await click(receiptLabel); await click(receiptLabel);
    expect(h.receipt).toHaveBeenLastCalledWith({actorId: 11, operationKey: original.operationKey});
    expect(JSON.parse(window.localStorage.getItem(legacyKey)!)).toEqual(rows); expect(stored()).toEqual([]);
    expect(h.resolve).not.toHaveBeenCalled(); expect(h.upload).not.toHaveBeenCalled(); expect(h.credit).not.toHaveBeenCalled();
    h.receipt.mockResolvedValue(receiptResult(creditResult(original))); await click(receiptLabel);
    expect(host.textContent).toContain("原溢繳結轉收據已確認");
    expect(JSON.parse(window.localStorage.getItem(legacyKey)!)[0].state).toBe("CONFIRMED");
    expect(h.credit).not.toHaveBeenCalled();
  });
  it("legacy pending under another actor locks resolved source before upload or preview", async () => {
    const original = {...legacyInput(), operationKey: "legacy_other_actor_001", confirmationToken: token};
    const rows = [{version: 1, actorId: 22, input: original, state: "PENDING"}];
    window.localStorage.setItem(legacyKey, JSON.stringify(rows)); await render(); await chooseSource();
    await selectFile(png());
    expect(h.upload).not.toHaveBeenCalled(); expect(h.preview).not.toHaveBeenCalled(); expect(h.credit).not.toHaveBeenCalled();
    await click(receiptLabel); expect(h.receipt).toHaveBeenCalledWith({actorId: 22, operationKey: original.operationKey});
    expect(JSON.parse(window.localStorage.getItem(legacyKey)!)).toEqual(rows);
  });
  it("malformed legacy journal locks new V2 form instead of being forgotten", async () => {
    window.localStorage.setItem(legacyKey, "{broken-v1"); await render();
    expect(button("先核對預覽（不入帳）").disabled).toBe(true);
    expect(window.localStorage.getItem(legacyKey)).toBe("{broken-v1"); expect(stored()).toEqual([]);
  });
  it.each(["shipment", "payment", "amount", "balance", "operation", "key"])("mismatched result %s never confirms or unlocks journal", async what => {
    h.credit.mockImplementation(async value => {
      const r = creditResult(value);
      if (what === "shipment") r.sourceShipmentId++;
      if (what === "payment") r.sourcePaymentId++;
      if (what === "amount") r.amountCents = "19112";
      if (what === "balance") r.balanceAfterCents = "19235";
      if (what === "operation") r.operationId = "bad";
      if (what === "key") r.operationKey = "another-key";
      return r;
    });
    await render(); await review(); await ack(); await click(finalLabel);
    expect(host.textContent).toContain("維持鎖定"); expect(host.textContent).not.toContain("原溢繳結轉收據已確認");
    expect((stored()[0] as {state: string}).state).toBe("PENDING"); expect(h.credit).toHaveBeenCalledTimes(1);
  });
  it("request sequence discards delayed preview after other-tab journal notification", async () => {
    const slow = deferred<ResolvedOverpaymentPreview>(); h.preview.mockReturnValue(slow.promise);
    await render(); await complete(); await click("先核對預覽（不入帳）");
    await act(async () => window.dispatchEvent(new dom.window.StorageEvent("storage", { key: legacyKey })));
    slow.resolve(previewResult()); await drain();
    expect(host.querySelector('[aria-label="原來源完整對照"]')).toBeNull(); expect(h.credit).not.toHaveBeenCalled();
  });
  it("late old-session source search cannot populate new session", async () => {
    const slow = deferred<Awaited<ReturnType<AdminCashOverpaymentAPI["resolveOverpayment"]>>>(); h.resolve.mockReturnValue(slow.promise);
    await render(); await fill("會員編號", "RP00901"); await click("搜尋會員與原單");
    h.scope = {accountId: 22, epoch: 2}; await render({actor: {id: 22, role: "admin", isActive: true}, sessionScope: h.scope});
    slow.resolve({members: [{userId: 901, memberNo: "RP00901", name: "合成測試會員", sources: [source()]}], readAt}); await drain();
    expect(host.textContent).not.toContain("合成測試會員"); expect(h.credit).not.toHaveBeenCalled();
  });
  it("same actor epoch change discards late upload token", async () => {
    const slow = deferred<Awaited<ReturnType<AdminCashOverpaymentAPI["uploadOverpaymentAttachment"]>>>(); h.upload.mockReturnValue(slow.promise);
    await render(); await chooseSource(); await selectFile(png());
    expect(h.upload).toHaveBeenCalledTimes(1); h.scope = {accountId: 11, epoch: 2}; await render({sessionScope: h.scope});
    slow.resolve({attachmentToken: input().attachmentToken, fileName: "synthetic.png"}); await drain();
    expect(host.textContent).not.toContain("已上傳："); expect(h.preview).not.toHaveBeenCalled(); expect(h.credit).not.toHaveBeenCalled();
  });
  it("saved attachment read uses only original operationId and revokes private local blob on close/unmount", async () => {
    const create = vi.fn().mockReturnValueOnce("blob:synthetic-private-1").mockReturnValueOnce("blob:synthetic-private-2");
    const revoke = vi.fn();
    Object.defineProperty(dom.window.URL, "createObjectURL", { configurable: true, value: create });
    Object.defineProperty(dom.window.URL, "revokeObjectURL", { configurable: true, value: revoke });
    await render(); await review(); await ack(); await click(finalLabel); await click("查看已保存轉帳憑證");
    expect(h.readAttachment).toHaveBeenCalledWith({operationId: "11111111-1111-4111-8111-111111111111"});
    expect(host.querySelector<HTMLAnchorElement>('[download="synthetic.png"]')!.href).toBe("blob:synthetic-private-1");
    expect(host.innerHTML).not.toContain("cloudinary");
    await click("關閉憑證"); expect(revoke).toHaveBeenCalledWith("blob:synthetic-private-1");
    await click("查看已保存轉帳憑證"); await remount(); expect(revoke).toHaveBeenCalledWith("blob:synthetic-private-2");
  });
});

describe("1211 admin exact TWD local helper", () => {
  it("max decimal and fractional values use exact BigInt cents", () => {
    expect(parseTwd("9999999999.99")).toBe("999999999999");
    expect(parseTwd("0.01")).toBe("1");
    expect(parseTwd("123.45")).toBe("12345");
    expect(formatCents("999999999999")).toBe("NT$ 9,999,999,999元99分");
    expect(formatCents(null)).toContain("不是零");
    expect(formatCents("-1")).toBe("−NT$ 0元1分");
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
