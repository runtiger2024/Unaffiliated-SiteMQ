import { createRequire } from "node:module";
import { createHash, createHmac, webcrypto } from "node:crypto";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type {
  MallAPI,
  MallCartDTO,
  MallConfigDTO,
  MallOrderDTO,
  MallOrderItemDTO,
  MallProductDTO,
  MallOutputs,
  MallInputs,
  Paginated,
  MallOrderSummaryDTO,
} from "@shared/mall";
import { mintPriceConfirmation, assertPriceConfirmation } from "../../../../server/services/mallPricing";
import { resolveMallPrice } from "@shared/mallV397Pricing";
import "../../../../server/testIsolation";
import { resetWebSession } from "@/lib/v402W0/session";

// Actual React 19 / ReactDOM reconciliation, hooks and effects. Only the DOM host
// and explicit authenticated API seams are in memory; unknown IO fails closed.
const require = createRequire(import.meta.url);
const React = require("react") as typeof import("react");
class HostStyle {
  [name: string]: unknown;
  overflow = "";
  setProperty(name: string, value: string) {
    this[name] = value;
  }
}
class HostNode {
  [key: string]: unknown;
  nodeType: number;
  nodeName: string;
  tagName: string;
  namespaceURI = "http://www.w3.org/1999/xhtml";
  parentNode: HostNode | null = null;
  childNodes: HostNode[] = [];
  attributes: Record<string, string> = {};
  style = new HostStyle();
  ownerDocument: HostDocument;
  inert = false;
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
    this.childNodes = this.childNodes.filter(c => c !== node);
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
  get options(): HostNode[] {
    return flatten(this).filter(n => n.tagName === "OPTION");
  }
  get parentElement(): HostNode | null {
    return this.parentNode?.nodeType === 1 ? this.parentNode : null;
  }
  get isConnected(): boolean {
    return this === this.ownerDocument.body || !!this.parentNode?.isConnected;
  }
  set textContent(value: string) {
    this.childNodes.forEach(n => {
      n.parentNode = null;
    });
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
  querySelectorAll<T extends HostNode = HostNode>(_selector: string): T[] {
    return flatten(this).filter(
      n => n.tagName === "BUTTON" && !props(n).disabled
    ) as T[];
  }
}
class HostDocument {
  nodeType = 9;
  nodeName = "#document";
  documentElement: HostNode;
  body: HostNode;
  activeElement: HostNode;
  defaultView: unknown;
  listeners = new Map<string, Set<(event: KeyboardEvent) => void>>();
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
  createTextNode(value: string) {
    const node = new HostNode("#text", 3, this);
    node.nodeValue = value;
    return node;
  }
  addEventListener(name: string, fn: (event: KeyboardEvent) => void) {
    const set = this.listeners.get(name) ?? new Set();
    set.add(fn);
    this.listeners.set(name, set);
  }
  removeEventListener(name: string, fn: (event: KeyboardEvent) => void) {
    this.listeners.get(name)?.delete(fn);
  }
}
function flatten(node: HostNode): HostNode[] {
  return [node, ...node.childNodes.flatMap(flatten)];
}
function props(node: HostNode): Record<string, unknown> {
  const entry = Object.entries(node).find(([key]) =>
    key.startsWith("__reactProps$")
  );
  return (entry?.[1] ?? {}) as Record<string, unknown>;
}
const doc = new HostDocument();
const storage = new Map<string, string>();
const localStorageData = new Map<string, string>();
function memoryStorage(data: Map<string, string>): Storage {
  return {
    get length() { return data.size; },
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    getItem: (key: string) => data.get(String(key)) ?? null,
    setItem: (key: string, value: string) => { data.set(String(key), String(value)); },
    removeItem: (key: string) => { data.delete(String(key)); },
    clear: () => { data.clear(); },
  };
}
const windowEvents = new EventTarget();
const windowHost = {
  document: doc,
  navigator: { userAgent: "V397_OFFLINE_TEST" },
  HTMLElement: HostNode,
  HTMLIFrameElement: class {},
  addEventListener: windowEvents.addEventListener.bind(windowEvents),
  removeEventListener: windowEvents.removeEventListener.bind(windowEvents),
  dispatchEvent: windowEvents.dispatchEvent.bind(windowEvents),
  setTimeout: (fn: () => void, ms: number) => globalThis.setTimeout(fn, ms),
  clearTimeout: (timer: ReturnType<typeof setTimeout>) =>
    globalThis.clearTimeout(timer),
  crypto: webcrypto,
  sessionStorage: memoryStorage(storage),
  localStorage: memoryStorage(localStorageData),
};
doc.defaultView = windowHost;
vi.stubGlobal("document", doc);
vi.stubGlobal("window", windowHost);
vi.stubGlobal("sessionStorage", windowHost.sessionStorage);
vi.stubGlobal("localStorage", windowHost.localStorage);
vi.stubGlobal("HTMLElement", HostNode);
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
const { createRoot } = require("react-dom/client") as {
  createRoot: (container: unknown) => {
    render: (node: import("react").ReactNode) => void;
    unmount: () => void;
  };
};

const state = vi.hoisted(() => ({
  auth: true,
  name: "隔離會員",
  memberNo: "RP000099",
  path: "/mall",
  search: "",
  route: "1",
  config: {
    enabled: true,
    notices: [],
    paymentWindowHours: null,
    warehouses: [],
  } as MallConfigDTO,
  cart: null as MallCartDTO | null,
  product: null as MallProductDTO | null,
  order: null as MallOrderDTO | null,
  catalog: {
    items: [],
    total: 0,
    page: 1,
    limit: 12,
    hasMore: false,
  } as Paginated<MallProductDTO>,
  orders: {
    items: [],
    total: 0,
    page: 1,
    limit: 15,
    hasMore: false,
  } as Paginated<MallOrderSummaryDTO>,
  calls: [] as { name: string; input: unknown }[],
  submit: vi.fn<MallAPI["checkout"]>(),
  refetch: vi.fn<() => Promise<{ data: MallCartDTO; error: null }>>(),
  navigate: vi.fn<(path: string) => void>(),
}));
vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({
    user: state.auth
      ? { id: 99, name: state.name, memberNo: state.memberNo }
      : null,
    loading: false,
    error: null,
    refresh: async () => undefined,
  }),
}));
vi.mock("@tanstack/react-query", () => {
  const client = {
    cancelQueries: async () => undefined,
    removeQueries: () => undefined,
  };
  return { useQueryClient: () => client };
});
vi.mock("@/const", () => ({
  getLoginUrl: (path: string) => `/login?redirect=${encodeURIComponent(path)}`,
}));
vi.mock("wouter", () => ({
  Link: ({
    href,
    children,
    ...rest
  }: import("react").AnchorHTMLAttributes<HTMLAnchorElement>) =>
    React.createElement("a", { href, ...rest }, children),
  useLocation: () => [state.path, state.navigate],
  useSearch: () => state.search,
  useRoute: () => [true, { id: state.route }],
}));
vi.mock("sonner", () => ({
  toast: {
    success: vi.fn<(message: string) => void>(),
    error: vi.fn<(message: string) => void>(),
  },
}));
vi.mock("@/lib/trpc", () => {
  function query<T>(
    name: string,
    data: () => T,
    refetch?: () => Promise<{ data: T; error: null }>
  ) {
    return {
      useQuery: (input?: unknown, opts?: { enabled?: boolean }) => {
        if (opts?.enabled !== false) state.calls.push({ name, input });
        return {
          data: opts?.enabled === false ? undefined : data(),
          isLoading: false,
          isFetching: false,
          error: null,
          refetch: refetch ?? (async () => ({ data: data(), error: null })),
        };
      },
    };
  }
  function mutation<K extends keyof MallAPI>(name: K) {
    return {
      useMutation: () => ({
        isPending: false,
        mutateAsync: (input: MallInputs[K]): Promise<MallOutputs[K]> => {
          state.calls.push({ name, input });
          if (name === "checkout")
            return state.submit(input as MallInputs["checkout"]) as Promise<
              MallOutputs[K]
            >;
          return Promise.reject(new Error(`UNCONFIGURED_MUTATION:${name}`));
        },
      }),
    };
  }
  const util = { setData: () => undefined, invalidate: async () => undefined };
  return {
    trpc: {
      useUtils: () => ({ mall: { cart: util, orders: util } }),
      auth: {
        invoiceEmailProfile: query("invoiceEmailProfile", () => ({
          id: 99,
          invoiceEmail: null,
          effectiveInvoiceEmail: null,
        })),
      },
      mall: {
        config: query("config", () => state.config),
        cart: query(
          "cart",
          () => {
            if (!state.cart) throw new Error("UNCONFIGURED_CART");
            return state.cart;
          },
          () => state.refetch()
        ),
        product: query("product", () => state.product),
        listProducts: query("listProducts", () => state.catalog),
        order: query("order", () => state.order),
        orders: query("orders", () => state.orders),
        paymentInfo: query("paymentInfo", (): MallOutputs["paymentInfo"] => ({
          orderId: 1,
          orderNo: state.order?.orderNo ?? "FS202611162244-0001",
          bankInfo: {
            bankName: "隔離測試銀行",
            branchName: "測試分行",
            accountNumber: "測試帳號",
            accountName: "隔離測試",
          },
          payments: [],
          amount: "80.04",
          currency: "TWD",
          expiresAt: null,
        })),
        checkout: mutation("checkout"),
        addCart: mutation("addCart"),
        updateCart: mutation("updateCart"),
        removeCart: mutation("removeCart"),
        submitPaymentProof: mutation("submitPaymentProof"),
        acceptExtraCharge: mutation("acceptExtraCharge"),
        cancel: mutation("cancel"),
      },
    },
  };
});
// Primitive visual hosts keep refs / real React state, not copied page logic.
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    asChild,
    variant: _variant,
    ...rest
  }: import("react").ComponentPropsWithRef<"button"> & {
    asChild?: boolean;
    variant?: string;
  }) =>
    asChild && React.isValidElement<Record<string, unknown>>(children)
      ? React.cloneElement(children, rest)
      : React.createElement("button", rest, children),
}));
vi.mock("@/components/ui/input", () => ({
  Input: (p: import("react").ComponentPropsWithRef<"input">) =>
    React.createElement("input", p),
}));
vi.mock("@/components/ui/label", () => ({
  Label: (p: import("react").ComponentPropsWithRef<"label">) =>
    React.createElement("label", p),
}));
vi.mock("@/components/ui/textarea", () => ({
  Textarea: (p: import("react").ComponentPropsWithRef<"textarea">) =>
    React.createElement("textarea", p),
}));
vi.mock("@/components/ui/badge", () => ({
  Badge: ({
    variant: _variant,
    ...p
  }: import("react").HTMLAttributes<HTMLSpanElement> & { variant?: string }) =>
    React.createElement("span", p),
}));
vi.mock("@/components/ui/card", () => ({
  Card: (p: import("react").HTMLAttributes<HTMLDivElement>) =>
    React.createElement("div", p),
  CardContent: (p: import("react").HTMLAttributes<HTMLDivElement>) =>
    React.createElement("div", p),
}));
vi.mock("@/components/ui/dialog", () => {
  const host = (p: import("react").HTMLAttributes<HTMLDivElement>) =>
    React.createElement("div", p);
  return {
    Dialog: ({
      open,
      children,
    }: {
      open: boolean;
      children: import("react").ReactNode;
    }) => (open ? React.createElement("div", null, children) : null),
    DialogContent: ({
      onCloseAutoFocus: _focus,
      ...p
    }: import("react").HTMLAttributes<HTMLDivElement> & {
      onCloseAutoFocus?: unknown;
    }) => React.createElement("div", p),
    DialogDescription: host,
    DialogHeader: host,
    DialogTitle: host,
    DialogFooter: host,
  };
});
vi.mock("@/components/ImageUpload", () => ({
  ImageUpload: () => React.createElement("p", null, "隔離圖片上傳，不允許 IO"),
}));
vi.mock("../../../../server/db", () => ({
  getDb: () => {
    throw new Error("DB_FORBIDDEN");
  },
}));

import Mall from "./Mall";
import Product from "./Product";
import Cart from "./Cart";
import Checkout from "./Checkout";
import Orders from "./Orders";
import OrderDetail from "./OrderDetail";
import { ItemProgress, ImageLightbox } from "./v397";
import { cartReviewSignature, priceChangeReason } from "./helpers";

const warehouse: MallProductDTO["warehouse"] = {
  id: 1,
  code: "QA_W1",
  name: "隔離指定倉",
  recipient: "測試收件",
  phone: "測試電話",
  postalCode: "",
  address: "隔離測試地址",
  isDefault: true,
};
function productFixture(): MallProductDTO {
  const now = new Date();
  const start = new Date(now.getTime() - 60000).toISOString();
  const end = new Date(now.getTime() + 3600000).toISOString();
  const base = {
    id: 1,
    productId: 1,
    skuCode: "QA-SKU-01",
    color: "奶油黃",
    size: "標準",
    style: "圓角",
    imageUrl: null,
    warehousePrice: "100.05",
    directPrice: "200.00",
    saleMode: "IN_STOCK" as const,
    availableQuantity: 10,
    leadTimeDays: null,
    batchKey: "",
    isActive: true,
  };
  const warehousePricing = resolveMallPrice(
    base.warehousePrice,
    3,
    [
      {
        id: 1,
        skuId: 1,
        deliveryMode: "WAREHOUSE",
        type: "PERCENT_OFF",
        value: "20.0000",
        startsAt: start,
        endsAt: end,
        revision: 2,
        isEnabled: true,
      },
    ],
    1,
    "WAREHOUSE",
    now
  );
  const directPricing = resolveMallPrice(
    base.directPrice,
    3,
    [],
    1,
    "DIRECT_TW",
    now
  );
  return {
    id: 1,
    name: "隔離商品 <&>",
    description: "真實契約的隔離 fixture",
    warehouseId: 1,
    warehouse,
    imageUrls: ["https://example.test/one.png", "https://example.test/two.png"],
    youtubeUrl: "https://youtu.be/Abcdef123_-",
    isActive: true,
    sortOrder: 0,
    fromWarehousePrice: "80.04",
    fromDirectPrice: "200.00",
    skus: [{ ...base, warehousePricing, directPricing }],
    createdAt: start,
    updatedAt: start,
  };
}
function cartFixture(
  product: MallProductDTO,
  modes: Array<"WAREHOUSE" | "DIRECT_TW"> = ["WAREHOUSE"]
): MallCartDTO {
  const items = modes.map((deliveryMode, i) => ({
    id: i + 1,
    productId: 1,
    skuId: 1,
    quantity: 1,
    deliveryMode,
    selected: true,
    product,
    sku: product.skus[0],
    warehouse,
    currentPrice: deliveryMode === "WAREHOUSE" ? "80.04" : "200.00",
    lineTotal: deliveryMode === "WAREHOUSE" ? "80.04" : "200.00",
    available: true,
    unavailableReason: null,
    updatedAt: new Date().toISOString(),
  }));
  const signed = mintPriceConfirmation(99, items.map(item => ({ cartItemId: item.id, skuId: item.skuId, quantity: item.quantity, deliveryMode: item.deliveryMode, warehousePricing: item.sku.warehousePricing!, directPricing: item.sku.directPricing! })), new Date());
  return {
    items,
    subtotal:
      modes.length === 2
        ? "280.04"
        : modes[0] === "WAREHOUSE"
          ? "80.04"
          : "200.00",
    currency: "TWD",
    ...signed,
  };
}
function itemFixture(
  mode: "WAREHOUSE" | "DIRECT_TW" = "WAREHOUSE"
): MallOrderItemDTO {
  const p = state.product!;
  const at = new Date().toISOString();
  return {
    id: 1,
    orderId: 1,
    groupId: 1,
    productId: 1,
    skuId: 1,
    quantity: 1,
    deliveryMode: mode,
    saleMode: "IN_STOCK",
    warehouseId: 1,
    leadTimeDays: null,
    batchKey: "",
    unitPrice: "80.04",
    lineTotal: "80.04",
    snapshot: {
      productName: "成交商品快照 <&>",
      skuCode: "QA-SKU-01",
      color: "奶油黃",
      size: "標準",
      style: "圓角",
      imageUrl: p.imageUrls[0],
      warehousePrice: "100.05",
      directPrice: "200.00",
      unitPrice: "80.04",
      currency: "TWD",
      warehouse,
      recipient: null,
      pricing: p.skus[0].warehousePricing,
      invoice: {
        type: "PERSONAL",
        taxId: "",
        invoiceTitle: "",
        email: "",
        buyerName: "隔離會員",
      },
    },
    reservationReleasedAt: at,
    fulfilledAt: at,
    receivedBackAt: null,
    restockedAt: null,
    packageId: mode === "WAREHOUSE" ? 88 : null,
    progress: {
      status: mode === "WAREHOUSE" ? "WAREHOUSE_ARRIVED" : "DELIVERED_TW",
      revision: 4,
      orderedAt: at,
      makingAt: at,
      chinaInTransitAt: mode === "WAREHOUSE" ? at : null,
      warehouseArrivedAt: mode === "WAREHOUSE" ? at : null,
      directTwInTransitAt: mode === "DIRECT_TW" ? at : null,
      deliveredTwAt: mode === "DIRECT_TW" ? at : null,
      warehouseScannedAt: null,
    },
    revision: 4,
  };
}
function orderFixture(): MallOrderDTO {
  const item = itemFixture();
  const at = new Date().toISOString();
  return {
    id: 1,
    orderNo: "FS202611162244-0001",
    status: "OPEN",
    paymentStatus: "APPROVED",
    amount: "80.04",
    currency: "TWD",
    expiresAt: null,
    createdAt: at,
    updatedAt: at,
    invoiceStatus: "NONE",
    memberSnapshot: {
      userId: 99,
      memberNo: "RP000099",
      name: "隔離會員",
      capturedAt: at,
    },
    recipientSnapshot: null,
    invoiceSnapshot: item.snapshot.invoice,
    customerNote: "成立備註 <script>不可執行</script>",
    paymentWindowHours: null,
    items: [item],
    groups: [
      {
        id: 1,
        orderId: 1,
        deliveryMode: "WAREHOUSE",
        warehouseId: 1,
        saleMode: "IN_STOCK",
        batchKey: "",
        warehouseSnapshot: warehouse,
        recipientSnapshot: null,
        status: "FULFILLED",
        extraChargeStatus: "NOT_REQUIRED",
        quoteRevision: 0,
        trackingNumber: null,
        carrier: null,
        fulfilledAt: at,
        completedAt: null,
        items: [item],
        quotes: [],
        progress: "WAREHOUSE_ARRIVED",
        revision: 4,
      },
    ],
    payments: [],
    returns: [],
    events: [],
    invoiceNumber: null,
  };
}
const cleanups: Array<() => Promise<void>> = [];
beforeEach(async () => {
  vi.stubEnv("JWT_SECRET", "v397-isolated-real-ui-signing-only-32-bytes");
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => {
    throw new Error("SOCKET_FORBIDDEN");
  });
  vi.spyOn(http, "request").mockImplementation(() => {
    throw new Error("HTTP_FORBIDDEN");
  });
  vi.spyOn(https, "request").mockImplementation(() => {
    throw new Error("HTTPS_FORBIDDEN");
  });
  vi.stubGlobal("fetch", () => {
    throw new Error("FETCH_FORBIDDEN");
  });
  state.auth = true;
  state.name = "隔離會員";
  state.memberNo = "RP000099";
  state.search = "";
  state.route = "1";
  state.path = "/mall";
  state.calls = [];
  state.config = {
    enabled: true,
    notices: [],
    paymentWindowHours: null,
    warehouses: [warehouse],
  };
  state.product = productFixture();
  state.cart = cartFixture(state.product);
  state.order = orderFixture();
  state.catalog = {
    items: [state.product],
    total: 1,
    page: 1,
    limit: 12,
    hasMore: false,
  };
  state.orders = {
    items: [state.order],
    total: 1,
    page: 1,
    limit: 15,
    hasMore: false,
  };
  state.submit.mockReset().mockImplementation(async () => {
    throw new Error("UNCONFIGURED_CHECKOUT");
  });
  state.refetch.mockReset().mockImplementation(async () => {
    if (!state.cart) throw new Error("UNCONFIGURED_CART_REFETCH");
    return { data: state.cart, error: null };
  });
  state.navigate.mockReset();
  storage.clear();
  localStorageData.clear();
  await resetWebSession(99);
  doc.body.style.overflow = "";
});
afterEach(async () => {
  for (const fn of cleanups.splice(0)) await fn();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
async function mount(node: import("react").ReactNode) {
  const container = doc.createElement("div");
  doc.body.appendChild(container);
  const root = createRoot(container);
  await React.act(async () => {
    root.render(node);
  });
  cleanups.push(async () => {
    await React.act(async () => {
      root.unmount();
    });
    doc.body.removeChild(container);
  });
  const nodes = () => flatten(container);
  const find = (predicate: (n: HostNode) => boolean) => {
    const n = nodes().find(predicate);
    if (!n) throw new Error("EXPECTED_HOST_NOT_FOUND");
    return n;
  };
  const button = (label: string) =>
    find(
      n =>
        n.tagName === "BUTTON" &&
        (n.textContent === label || props(n)["aria-label"] === label)
    );
  const input = (id: string) => find(n => props(n).id === id);
  const invoke = async (
    n: HostNode,
    event: string,
    value?: string | boolean
  ) => {
    const fn = props(n)[event];
    if (typeof fn !== "function") throw new Error(`MISSING_EVENT:${event}`);
    await React.act(async () => {
      await (fn as (event: unknown) => unknown)({
        preventDefault() {},
        currentTarget: n,
        target: { value, checked: value },
      });
    });
  };
  const press = async (label: string) => {
    const n = button(label);
    expect(props(n).disabled).not.toBe(true);
    n.focus();
    await invoke(n, "onClick");
  };
  const review = async () => {
    const n = find(n => n.tagName === "INPUT" && props(n).type === "checkbox");
    await invoke(n, "onChange", true);
  };
  const submit = async () => {
    const n = find(n => n.tagName === "FORM");
    await invoke(n, "onSubmit");
  };
  const rerender = async (element: import("react").ReactNode) => {
    await React.act(async () => {
      root.render(element);
    });
  };
  return {
    container,
    nodes,
    find,
    button,
    input,
    invoke,
    press,
    review,
    submit,
    rerender,
    text: () => container.textContent,
  };
}

describe("V397 scoped checkout installed ReactDOM/hooks", () => {
  it("requests exact buy-now scope and sends untouched scoped token after explicit confirmation", async () => {
    state.search = "?item=1"; const h = await mount(<Checkout />); const token = state.cart!.priceConfirmationToken;
    expect(state.calls.filter(call => call.name === "cart").at(-1)?.input).toEqual({ cartItemIds: [1] });
    expect(props(h.button("確認訂單・銀行轉帳")).disabled).toBe(true);
    state.submit.mockResolvedValue({ orderId: 7, orderNo: "FS202611162244-0001", amount: "80.04", currency: "TWD" });
    await h.review(); expect(props(h.button("確認訂單・銀行轉帳")).disabled).toBe(false); await h.submit();
    expect(state.submit).toHaveBeenCalledTimes(1);
    expect(assertPriceConfirmation(99, state.cart!.items.map(item => ({ cartItemId: item.id, skuId: item.skuId, quantity: item.quantity, deliveryMode: item.deliveryMode, warehousePricing: item.sku.warehousePricing!, directPricing: item.sku.directPricing! })), state.submit.mock.calls[0][0].priceConfirmation?.token, new Date())).toMatch(/^[a-f0-9]{64}$/);
    expect(state.submit.mock.calls[0][0]).toMatchObject({ cartItemIds: [1], recipient: null, invoice: {}, priceConfirmation: { token, confirmed: true } });
  });
  it("rejects an old all-selected quote without defaulting confirmation", async () => {
    state.search = "?item=1"; state.cart = cartFixture(state.product!, ["WAREHOUSE", "DIRECT_TW"]);
    const h = await mount(<Checkout />); await h.review(); await h.submit();
    expect(state.submit).not.toHaveBeenCalled(); expect(props(h.button("確認訂單・銀行轉帳")).disabled).toBe(true);
  });
  it.each(["item=invalid", "item=1&item=2"])("invalid query %s never broadens to normal cart", async search => {
    state.search = `?${search}`; const h = await mount(<Checkout />);
    expect(h.text()).toContain("立即購買項目無效"); expect(state.calls.some(call => call.name === "cart")).toBe(false); expect(state.submit).not.toHaveBeenCalled();
  });
  it("visibly resets changed review and requires explicit reconfirmation", async () => {
    state.search = "?item=1"; const h = await mount(<Checkout />); await h.review();
    state.cart = { ...state.cart!, items: state.cart!.items.map(item => ({ ...item, quantity: 2, lineTotal: "160.08" })), subtotal: "160.08" };
    await h.rerender(<Checkout />);
    expect(props(h.find(node => node.tagName === "INPUT" && props(node).type === "checkbox")).checked).toBe(false);
    expect(h.text()).toContain("重新核對並明確確認"); await h.submit(); expect(state.submit).not.toHaveBeenCalled();
    await h.review(); expect(props(h.button("確認訂單・銀行轉帳")).disabled).toBe(false);
  });
  it("expiry resets and reloads without implicit consent", async () => {
    vi.useFakeTimers(); state.cart = { ...state.cart!, priceConfirmationExpiresAt: new Date(Date.now() + 1000).toISOString() };
    state.search = "?item=1"; const h = await mount(<Checkout />); await h.review();
    await React.act(async () => { await vi.advanceTimersByTimeAsync(1000); }); expect(state.refetch).toHaveBeenCalled();
    expect(props(h.find(node => node.tagName === "INPUT" && props(node).type === "checkbox")).checked).toBe(false);
    expect(h.text()).toContain("價格確認已到期"); await h.submit(); expect(state.submit).not.toHaveBeenCalled();
  });
  it("unknown outcome retries identical scoped payload after expiry", async () => {
    state.search = "?item=1"; const h = await mount(<Checkout />); await h.review(); state.submit.mockRejectedValueOnce(new Error("ISOLATED_NETWORK_TIMEOUT")); await h.submit();
    const payload = state.submit.mock.calls[0][0]; state.cart = { ...state.cart!, priceConfirmationToken: null, priceConfirmationExpiresAt: new Date(0).toISOString() }; await h.rerender(<Checkout />);
    state.submit.mockResolvedValueOnce({ orderId: 7, orderNo: "FS202611162244-0001", amount: "80.04", currency: "TWD" }); await h.submit(); expect(state.submit.mock.calls[1][0]).toEqual(payload);
  });
  it("normal cart requests no input", async () => {
    const h = await mount(<Checkout />); expect(state.calls.filter(call => call.name === "cart").at(-1)?.input).toBeUndefined(); await h.submit(); expect(state.submit).not.toHaveBeenCalled();
  });
});
