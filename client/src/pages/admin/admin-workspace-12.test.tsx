import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import ts from "typescript";
import type { MallAdminOrderDTO, MallPaymentDTO } from "@shared/mall";

// In-memory DOM host: original ReactDOM reconciliation, state and effects, no browser or added dependency.
class HostNode {
  nodeType: number;
  nodeName: string;
  tagName: string;
  namespaceURI = "http://www.w3.org/1999/xhtml";
  parentNode: HostNode | null = null;
  childNodes: HostNode[] = [];
  attributes: Record<string, string> = {};
  ownerDocument: HostDocument;
  style = { setProperty() {} };
  value = "";
  checked = false;
  disabled = false;
  private content = "";
  constructor(name: string, type: number, doc: HostDocument) {
    this.nodeName = this.tagName = name.toUpperCase();
    this.nodeType = type;
    this.ownerDocument = doc;
  }
  appendChild(node: HostNode) {
    node.parentNode?.removeChild(node);
    this.childNodes.push(node);
    node.parentNode = this;
    return node;
  }
  insertBefore(node: HostNode, before: HostNode) {
    node.parentNode?.removeChild(node);
    const index = this.childNodes.indexOf(before);
    this.childNodes.splice(index < 0 ? this.childNodes.length : index, 0, node);
    node.parentNode = this;
    return node;
  }
  removeChild(node: HostNode) {
    this.childNodes = this.childNodes.filter(n => n !== node);
    node.parentNode = null;
    return node;
  }
  setAttribute(name: string, value: unknown) {
    this.attributes[name] = String(value);
  }
  removeAttribute(name: string) {
    delete this.attributes[name];
  }
  getAttribute(name: string) {
    return this.attributes[name] ?? null;
  }
  getAttributeNames() {
    return Object.keys(this.attributes);
  }
  addEventListener() {}
  removeEventListener() {}
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): HostNode | null {
    return this.childNodes.at(-1) ?? null;
  }
  get nextSibling(): HostNode | null {
    return (
      this.parentNode?.childNodes[
        (this.parentNode?.childNodes.indexOf(this) ?? -1) + 1
      ] ?? null
    );
  }
  get children() {
    return this.childNodes.filter(n => n.nodeType === 1);
  }
  get options() {
    return flatten(this).filter(n => n.tagName === "OPTION");
  }
  get parentElement(): HostNode | null {
    return this.parentNode?.nodeType === 1 ? this.parentNode : null;
  }
  set textContent(value: string) {
    this.childNodes = [];
    this.content = String(value);
  }
  get textContent(): string {
    return this.content + this.childNodes.map(n => n.textContent).join("");
  }
  set nodeValue(value: string) {
    this.content = String(value);
  }
  get nodeValue() {
    return this.content;
  }
  contains(node: HostNode | null): boolean {
    return node === this || this.childNodes.some(n => n.contains(node));
  }
  focus() {
    this.ownerDocument.activeElement = this;
  }
  querySelectorAll() {
    return flatten(this);
  }
}
class HostDocument {
  nodeType = 9;
  nodeName = "#document";
  documentElement: HostNode;
  body: HostNode;
  activeElement: HostNode;
  defaultView: unknown;
  constructor() {
    this.documentElement = this.createElement("html");
    this.body = this.createElement("body");
    this.documentElement.appendChild(this.body);
    this.activeElement = this.body;
  }
  createElement(name: string) {
    return new HostNode(name, 1, this);
  }
  createElementNS(_namespace: string, name: string) {
    return this.createElement(name);
  }
  createTextNode(text: string) {
    const n = new HostNode("#text", 3, this);
    n.nodeValue = text;
    return n;
  }
  addEventListener() {}
  removeEventListener() {}
}
function flatten(node: HostNode): HostNode[] {
  return [node, ...node.childNodes.flatMap(flatten)];
}
function props(node: HostNode): Record<string, any> {
  return (Object.entries(node).find(([key]) =>
    key.startsWith("__reactProps$")
  )?.[1] ?? {}) as Record<string, any>;
}
const doc = new HostDocument();
const confirm = vi.fn(() => true);
const windowHost = {
  document: doc,
  navigator: { userAgent: "ORDER_WORKSPACE_OFFLINE_TEST" },
  HTMLElement: HostNode,
  HTMLIFrameElement: class {},
  addEventListener() {},
  removeEventListener() {},
  confirm,
};
doc.defaultView = windowHost;
vi.stubGlobal("document", doc);
vi.stubGlobal("window", windowHost);
vi.stubGlobal("navigator", windowHost.navigator);
vi.stubGlobal("HTMLElement", HostNode);
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const state = vi.hoisted(() => ({
  accountId: 11,
  role: "admin",
  grants: ["mall_orders", "invoices", "users"],
  order: null as MallAdminOrderDTO | null,
  orderError: false,
  reviewUnknown: false,
  invoiceUnknown: false,
  mutate: vi.fn(),
  receipt: vi.fn(),
  originalDispatch: vi.fn(),
  listInputs: [] as any[],
  recovered: null as any,
}));
vi.mock("@/components/UiText", () => ({
  UiText: ({ fallback }: any) => fallback,
}));
vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: any) => <main>{children}</main>,
}));
vi.mock("@/lib/v402W0/session", () => ({
  getWebSession: () => ({ accountId: state.accountId, epoch: 1 }),
  isCurrentWebSession: (scope: any) => scope.accountId === state.accountId,
  subscribeWebSession: () => () => {},
  registerWebSessionCleaner: () => () => {},
}));
vi.mock("@/hooks/useAutomaticReconciliation", () => ({
  useAutomaticReconciliation: () => {},
}));
vi.mock("@/pages/mall/WMProof", () => ({
  recoverProofAttempt: () =>
    state.recovered ?? { blocked: false, attempt: null },
  proofConditions: () => {},
  createProofAttempt: (_payment: any, _scope: any, operationKey: string) => ({
    dispatch: async (send: any) => {
      await send(operationKey, { expectedOrderRevision: 1 });
      return null;
    },
    invalidate() {},
  }),
  PaymentProofHistory: () => <p>原付款憑證歷史</p>,
}));
vi.mock("@/pages/mall/components", () => ({
  Photo: () => <img alt="轉帳憑證" />,
}));
vi.mock("@/pages/mall/PurchaseDetail", () => ({
  PurchaseDetail: ({ orderId, management }: any) => (
    <p>
      原購買明細附件 {orderId} {management ? "管理端" : ""}
    </p>
  ),
}));
vi.mock("@/pages/mall/ZeroFulfillment", () => ({
  useMallZeroFulfillment: () => ({ data: null }),
  zeroPaymentCandidate: () => false,
  ZeroFulfillmentNotice: () => null,
}));
vi.mock("@/pages/admin/v394/MallCampaignEvidence", () => ({
  MallCampaignEvidence: () => <p>原海外出庫／異常證據</p>,
}));
vi.mock("@/pages/mall/useWMRead", () => ({
  useWMRead: () => ({
    data: null,
    pending: false,
    key: "original-invoice",
    reload: vi.fn(),
  }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/lib/trpc", () => {
  const query = (data: any, error = false) => ({
    data,
    isLoading: false,
    isFetching: false,
    error: error ? Error("offline read failed") : null,
    refetch: vi.fn(async () => ({ data, error: null })),
  });
  const mutation = (options?: any) => ({
    isPending: false,
    mutate: async (input: any) => {
      state.mutate(input);
      if (state.invoiceUnknown) await options?.onError?.();
    },
    mutateAsync: state.mutate,
  });
  const proxy = (path: string[] = []): any =>
    new Proxy(() => {}, {
      get: (_target, key: string) => {
        if (key === "useQuery")
          return (input: any, options?: any) => {
            const name = path.join(".");
            if (name === "mallAdmin.order")
              return query(state.order, state.orderError);
            if (name === "mallAdmin.orders") {
              state.listInputs.push(input);
              return query({ items: [state.order], total: 1, hasMore: true });
            }
            if (name === "mallAdmin.pendingPaymentCount")
              return query({ count: 1 });
            if (name === "adminRoles.myPermissions") return query(state.grants);
            if (name === "auth.me")
              return query({ id: 11, isActive: true, role: state.role });
            if (name === "admin.users.getById")
              return query({
                name: "合成會員",
                memberNo: "RPTEST",
                email: "test@example.invalid",
              });
            if (name === "mallAdmin.refundOriginalStatus")
              return query({
                orderId: input.orderId,
                paymentId: input.paymentId,
                refund: null,
                amountCents: "10000",
                gateway: "TEST",
                originalOperationKey: "original-payment",
                dispatchAllowed: false,
              });
            return query(null);
          };
        if (key === "useMutation") return mutation;
        if (key === "useUtils")
          return () => ({
            client: { mallAdmin: { reviewReceipt: { query: state.receipt } } },
            mallAdmin: {
              order: { invalidate: vi.fn() },
              orders: { invalidate: vi.fn() },
              pendingPaymentCount: { invalidate: vi.fn() },
            },
          });
        return proxy([...path, key]);
      },
    });
  return { trpc: proxy() };
});
import { OrderDetail, OrderDetailView } from "./v394/OrderDetail";
import { AdminMallOrdersContent } from "./AdminMallOrders";
import {
  ItemProgressActions,
  completionFactsBlock,
} from "./v394/FulfillmentGroup";
import { summarizeOrderWorkSafety } from "@/components/admin/workspace-12-order-safety";
const time = "2026-12-01T00:00:00.000Z";
function payment(
  status: MallPaymentDTO["status"] = "REVIEWING"
): MallPaymentDTO {
  return {
    id: 101,
    orderId: 12,
    groupId: null,
    quoteId: null,
    purpose: "BASE",
    amount: "100.00",
    currency: "TWD",
    status,
    proofUrl: "https://example.invalid/proof",
    bankLastFive: "12345",
    note: null,
    submittedAt: time,
    reviewedAt: status === "APPROVED" ? time : null,
    reviewReason: null,
    createdAt: time,
    updatedAt: time,
    orderRevision: 1,
  };
}
function order(): MallAdminOrderDTO {
  return {
    id: 12,
    userId: 11,
    revision: 1,
    orderNo: "SYNTHETIC-12",
    status: "OPEN",
    paymentStatus: "REVIEWING",
    amount: "100.00",
    currency: "TWD",
    expiresAt: null,
    createdAt: time,
    updatedAt: time,
    invoiceStatus: "NONE",
    invoiceNumber: null,
    recipientSnapshot: null,
    memberSnapshot: { userId: 11, name: "合成會員", memberNo: "RPTEST", capturedAt: time },
    invoiceSnapshot: {
      type: "PERSONAL",
      taxId: "",
      invoiceTitle: "",
      email: "",
    },
    customerNote: "原訂單備註",
    paymentWindowHours: null,
    items: [],
    groups: [],
    payments: [payment()],
    returns: [],
    events: [
      {
        id: 1,
        orderId: 12,
        type: "CREATED",
        message: "原成立紀錄",
        createdAt: time,
      },
    ],
  };
}
let root: ReturnType<typeof createRoot>;
let container: HostNode;
const back = vi.fn();
const refresh = vi.fn(async () => {});
const nodes = () => flatten(container);
const button = (label: string) => {
  const n = nodes().find(
    n => n.tagName === "BUTTON" && n.textContent === label
  );
  if (!n) throw Error(`找不到按鈕 ${label}`);
  return n;
};
async function invoke(
  node: HostNode,
  event = "onClick",
  value?: string | boolean
) {
  await act(async () =>
    props(node)[event]({
      preventDefault() {},
      target: { value, checked: value },
      currentTarget: node,
    })
  );
}
async function press(label: string) {
  const n = button(label);
  expect(props(n).disabled).not.toBe(true);
  await invoke(n);
}
async function mount(node: React.ReactNode) {
  await act(async () => root.render(node));
}
const panel = (id: string) =>
  nodes().find(n => props(n)["data-admin-work-panel"] === id)!;
const visiblePanels = () =>
  nodes().filter(n => props(n)["data-admin-work-panel"] && !props(n).hidden);
beforeEach(() => {
  vi.clearAllMocks();
  state.accountId = 11;
  state.role = "admin";
  state.grants = ["mall_orders", "invoices", "users"];
  state.order = order();
  state.orderError = false;
  state.invoiceUnknown = false;
  state.recovered = null;
  state.listInputs = [];
  state.mutate.mockResolvedValue({});
  confirm.mockReturnValue(true);
  container = doc.createElement("div");
  doc.body.appendChild(container);
  root = createRoot(container as any);
});
afterEach(async () => {
  await act(async () => root.unmount());
  doc.body.removeChild(container);
});

describe("商城訂單整頁工作", () => {
  it("七個明確工作只顯示選中內容；切頁不送核款、退款、發票或配送", async () => {
    await mount(
      <OrderDetailView
        order={state.order!}
        refresh={refresh}
        back={back}
        deliveryDetails={<p>逐件原物流單號</p>}
      />
    );
    expect(visiblePanels().map(n => props(n)["data-admin-work-panel"])).toEqual(
      ["payment"]
    );
    expect(container.textContent).toContain("SYNTHETIC-12");
    expect(container.textContent).toContain("RPTEST");
    for (const [label, id] of [
      ["配送", "delivery"],
      ["退貨", "returns"],
      ["退款", "refund"],
      ["發票", "invoice"],
      ["操作紀錄", "history"],
      ["訂單資料與購買明細", "data"],
    ]) {
      await press(label);
      expect(
        visiblePanels().map(n => props(n)["data-admin-work-panel"])
      ).toEqual([id]);
      for (const other of nodes().filter(
        n =>
          props(n)["data-admin-work-panel"] &&
          props(n)["data-admin-work-panel"] !== id
      )) {
        expect(props(other).hidden).toBe(true);
        expect(props(other).inert).toBe(true);
      }
    }
    expect(panel("delivery").textContent).toContain("逐件原物流單號");
    expect(panel("data").textContent).toContain("原購買明細附件 12 管理端");
    expect(panel("invoice").textContent).toContain("商品一批");
    expect(state.mutate).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });
  it("原核款表單與未保存文字跨工作保持同一DOM節點；離開才詢問", async () => {
    await mount(
      <OrderDetailView order={state.order!} refresh={refresh} back={back} />
    );
    await press("核准款項");
    const input = nodes().find(n => n.tagName === "TEXTAREA")!;
    await invoke(input, "onChange", "待核對銀行資料");
    await press("配送");
    await press("核款");
    expect(nodes()).toContain(input);
    expect(props(input).value).toBe("待核對銀行資料");
    expect(state.mutate).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockReturnValue(false);
    await press("返回訂單列表");
    expect(back).not.toHaveBeenCalled();
    expect(confirm).toHaveBeenCalledTimes(1);
  });
  it("原核款UNKNOWN鎖跨工作保留，不能返回清單或產生第二核款", async () => {
    state.recovered = { blocked: true, attempt: null };
    await mount(
      <OrderDetailView order={state.order!} refresh={refresh} back={back} />
    );
    expect(props(button("返回訂單列表")).disabled).toBe(true);
    const original = panel("payment");
    await press("操作紀錄");
    await press("核款");
    expect(panel("payment")).toBe(original);
    expect(panel("payment").textContent).toContain("結果仍待確認");
    expect(
      nodes().some(n => n.tagName === "BUTTON" && n.textContent === "核准款項")
    ).toBe(false);
    expect(state.mutate).not.toHaveBeenCalled();
  });
  it("純閱讀返回不加確認；核款職務不取得發票或會員讀取權限", async () => {
    state.role = "warehouse";
    state.grants = ["mall_orders"];
    await mount(
      <OrderDetailView order={state.order!} refresh={refresh} back={back} />
    );
    await press("發票");
    expect(panel("invoice").textContent).toContain("須獨立發票權限");
    expect(
      nodes().some(
        n =>
          n.tagName === "BUTTON" && n.textContent === "財務檢查並準備商城發票"
      )
    ).toBe(false);
    expect(panel("data").textContent).not.toContain("test@example.invalid");
    expect(panel("refund").textContent).toContain("目前有效的完整財務管理員");
    await press("返回訂單列表");
    expect(back).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  });
  it("重新讀取失敗不卸載原表單，原草稿仍在", async () => {
    await mount(<OrderDetail id={12} back={back} />);
    await press("核准款項");
    const input = nodes().find(n => n.tagName === "TEXTAREA")!;
    await invoke(input, "onChange", "未保存");
    state.orderError = true;
    await mount(<OrderDetail id={12} back={back} />);
    expect(nodes()).toContain(input);
    expect(props(input).value).toBe("未保存");
    expect(container.textContent).toContain("原工作內容仍保留");
  });
  it("清單搜尋、排序與頁次返回保留；單案不能用待核款快捷繞過離開守衛", async () => {
    await mount(<AdminMallOrdersContent />);
    const search = nodes().find(n => n.tagName === "INPUT")!;
    await invoke(search, "onChange", "SYNTHETIC");
    const form = nodes().find(n => n.tagName === "FORM")!;
    await invoke(form, "onSubmit");
    await press("下一頁");
    await press("查看訂單與處理");
    expect(props(button("待核款1")).disabled).toBe(true);
    await press("返回訂單列表");
    expect(state.listInputs.at(-1)).toMatchObject({
      page: 2,
      search: "SYNTHETIC",
      sort: "created_desc",
    });
    expect(state.mutate).not.toHaveBeenCalled();
  });
  it("金融送出結果不明仍只有原意圖；切工作不再送出", async () => {
    state.order!.paymentStatus = "APPROVED";
    state.order!.payments = [payment("APPROVED")];
    state.invoiceUnknown = true;
    await mount(
      <OrderDetailView order={state.order!} refresh={refresh} back={back} />
    );
    await press("發票");
    await press("財務檢查並準備商城發票");
    await press("確認同步原意圖");
    expect(state.mutate).toHaveBeenCalledTimes(1);
    expect(state.mutate).toHaveBeenCalledWith({ orderId: 12 });
    await press("配送");
    await press("發票");
    expect(state.mutate).toHaveBeenCalledTimes(1);
    expect(props(button("返回訂單列表")).disabled).toBe(true);
    expect(panel("invoice").textContent).toContain("勿重複申請");
  });
});

describe("商城訂單安全與程式解析", () => {
  it("逐品貨態送出保留完整品項、原版本與原key；UNKNOWN讀取不得再派送", async () => {
    const originalOrder = order();
    originalOrder.paymentStatus = "APPROVED";
    originalOrder.payments = [payment("APPROVED")];
    const item = {
      id: 71,
      orderId: 12,
      groupId: 3,
      revision: 1,
      quantity: 2,
      snapshot: { productName: "原商品", skuCode: "ORIGINAL-SKU" },
      reservationReleasedAt: null,
      progress: { status: "ORDERED", revision: 1, orderedAt: time },
    } as any;
    const group = {
      id: 3,
      orderId: 12,
      revision: 1,
      warehouseId: 5,
      deliveryMode: "WAREHOUSE",
      status: "PENDING",
      items: [item],
      quotes: [],
    } as any;
    const submit = vi.fn(
      async (
        _input: import("@shared/mall").MallAdminInputs["updateItemProgress"]
      ) => {
        throw Error("lost reply");
      }
    );
    const lookup = vi.fn(
      async (
        _input: import("@shared/mall").MallAdminInputs["updateItemProgress"]
      ) => ({
        state: "UNCONFIRMED",
        requestKey: "not-original",
      })
    );
    await mount(
      <ItemProgressActions
        order={originalOrder}
        group={group}
        grants={["super_admin"]}
        submit={submit}
        lookup={lookup}
        refresh={refresh}
      />
    );
    const check = nodes().find(
      n => n.tagName === "INPUT" && props(n).type === "checkbox"
    )!;
    await invoke(check, "onChange", true);
    const reason = nodes().find(n => n.tagName === "TEXTAREA")!;
    await invoke(reason, "onChange", "人工核對原品項");
    await press("預覽本批貨態登記");
    await press("確認登記本批");
    expect(submit).toHaveBeenCalledTimes(1);
    const payload = submit.mock.calls[0][0] as any;
    expect(payload).toMatchObject({
      orderId: 12,
      groupId: 3,
      expectedOrderRevision: 1,
      expectedGroupRevision: 1,
      target: "MAKING",
      items: [{ itemId: 71, expectedRevision: 1 }],
    });
    expect(payload.items[0]).not.toHaveProperty("quantity");
    expect(payload.requestKey).toBeTruthy();
    await mount(
      <ItemProgressActions
        order={{ ...originalOrder, revision: 2 }}
        group={{ ...group, revision: 2 }}
        grants={["super_admin"]}
        submit={submit}
        lookup={lookup}
        refresh={refresh}
      />
    );
    expect(nodes()).toContain(reason);
    expect(props(button("預覽本批貨態登記")).disabled).toBe(true);
    await press("重新載入本批貨態紀錄");
    expect(lookup).toHaveBeenCalledWith(payload);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("勿重複送出");
  });
  it("各工作dirty及blocked獨立彙整，純讀取不阻擋", () => {
    expect(summarizeOrderWorkSafety([])).toEqual({
      dirty: false,
      blocked: false,
    });
    expect(
      summarizeOrderWorkSafety([
        { dirty: true, blocked: false },
        { dirty: false, blocked: true },
      ])
    ).toEqual({ dirty: true, blocked: true });
  });
  it("完整品項及真實到倉證據未提供不能結案", () => {
    expect(
      completionFactsBlock({ deliveryMode: "WAREHOUSE", items: [] } as any)
    ).toContain("不可結案");
    expect(
      completionFactsBlock({
        deliveryMode: "DIRECT_TW",
        items: [{ fulfilledAt: time, progress: null }],
      } as any)
    ).toContain("歷史配送時間不等於送達");
  });
  it("所有授權改動TSX可解析，不留修訂版本remount key", () => {
    for (const name of [
      "AdminMallOrders.tsx",
      "v394/OrderDetail.tsx",
      "v394/PaymentReview.tsx",
      "v394/FulfillmentGroup.tsx",
      "v394/MallReturnWorkflow.tsx",
      "v394/MallOriginalRefundStatus.tsx",
      "v394/WMInvoiceReview.tsx",
    ]) {
      const source = readFileSync(new URL(name, import.meta.url), "utf8");
      const file = ts.createSourceFile(
        name,
        source,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX
      );
      expect((file as any).parseDiagnostics, name).toEqual([]);
      if (name === "v394/OrderDetail.tsx")
        expect(source).not.toContain(
          "key={`${group.id}-${group.revision}-${order.revision}`}"
        );
      if (name === "v394/MallReturnWorkflow.tsx")
        expect(source).not.toContain("key={`${r.id}:${r.status}`}");
    }
  });
});
