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
import { resolveMallPrice } from "@shared/mallV397Pricing";
import "../../../../server/testIsolation";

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
function storageHost(data: Map<string, string>) {
  return {
    get length() { return data.size; },
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    getItem: (key: string) => data.get(String(key)) ?? null,
    setItem: (key: string, value: string) => { data.set(String(key), String(value)); },
    removeItem: (key: string) => { data.delete(String(key)); },
    clear: () => data.clear(),
  };
}
const windowListeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
const windowHost = {
  document: doc,
  navigator: { userAgent: "V397_OFFLINE_TEST" },
  HTMLElement: HostNode,
  HTMLIFrameElement: class {},
  addEventListener(name: string, listener: EventListenerOrEventListenerObject) {
    const listeners = windowListeners.get(name) ?? new Set();
    listeners.add(listener);
    windowListeners.set(name, listeners);
  },
  removeEventListener(name: string, listener: EventListenerOrEventListenerObject) {
    windowListeners.get(name)?.delete(listener);
  },
  dispatchEvent(event: Event) {
    for (const listener of Array.from(windowListeners.get(event.type) ?? [])) {
      if (typeof listener === "function") listener.call(windowHost, event);
      else listener.handleEvent(event);
    }
    return !event.defaultPrevented;
  },
  setTimeout: (fn: () => void, ms: number) => globalThis.setTimeout(fn, ms),
  clearTimeout: (timer: ReturnType<typeof setTimeout>) =>
    globalThis.clearTimeout(timer),
  crypto: webcrypto,
  sessionStorage: storageHost(storage),
  localStorage: storageHost(localStorageData),
};
doc.defaultView = windowHost;
vi.stubGlobal("document", doc);
vi.stubGlobal("window", windowHost);
vi.stubGlobal("sessionStorage", windowHost.sessionStorage);
vi.stubGlobal("localStorage", windowHost.localStorage);
vi.stubGlobal("navigator", windowHost.navigator);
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
      ? { id: 99, name: state.name, memberNo: state.memberNo, invoiceEmail: null, effectiveInvoiceEmail: null }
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
      useUtils: () => ({
        mall: { cart: util, orders: util },
        client: {
          mall: {
            cart: { query: async (input?: unknown) => {
              state.calls.push({ name: "cart", input });
              if (!state.cart) throw new Error("UNCONFIGURED_CART");
              return state.cart;
            } },
            wishlistEntry: { query: async (input: unknown) => {
              state.calls.push({ name: "wishlistEntry", input });
              return null;
            } },
          },
          operationResults: { get: { query: async (input: unknown) => {
            state.calls.push({ name: "operationResults.get", input });
            throw new Error("UNCONFIGURED_QUERY:operationResults.get");
          } } },
        },
      }),
      auth: {
        invoiceEmailProfile: query("invoiceEmailProfile", () => ({
          id: 99, invoiceEmail: null, effectiveInvoiceEmail: null,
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
        saveWishlist: mutation("saveWishlist"),
        updateWishlist: mutation("updateWishlist"),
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
import { resetWebSession } from "@/lib/v402W0/session";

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
  const payload = Buffer.from(
    JSON.stringify({
      v: 397,
      u: 99,
      e: Date.now() + 600000,
      h: createHash("sha256").update(JSON.stringify(items)).digest("hex"),
      p: null,
    })
  ).toString("base64url");
  const token = `${payload}.${createHmac("sha256", "v397-offline-only-secret-never-a-provider").update(payload).digest("base64url")}`;
  return {
    items,
    subtotal:
      modes.length === 2
        ? "280.04"
        : modes[0] === "WAREHOUSE"
          ? "80.04"
          : "200.00",
    currency: "TWD",
    priceConfirmationToken: token,
    priceConfirmationExpiresAt: new Date(Date.now() + 600000).toISOString(),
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
beforeEach(() => {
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
  doc.body.style.overflow = "";
});
afterEach(async () => {
  for (const fn of cleanups.splice(0)) await fn();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
async function mount(node: import("react").ReactNode) {
  // Auth is an explicit seam; the actual production session store owns actor/epoch.
  await resetWebSession(state.auth ? 99 : null);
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

describe("V397 customer actual React storefront", () => {
  it("shows authoritative original/effective prices and sends direct price sorting without client reorder", async () => {
    const h = await mount(<Mall />);
    expect(
      h
        .nodes()
        .filter(n => n.tagName === "DEL")
        .map(n => n.textContent)
    ).toContain("NT$ 100.05");
    expect(h.text()).toContain("NT$ 80.04");
    expect(h.text()).toContain("NT$ 200");
    const sort = h.find(n => props(n)["aria-label"] === "全商城商品排序");
    await h.invoke(sort, "onChange", "DIRECT_PRICE_DESC");
    expect(
      state.calls.filter(c => c.name === "listProducts").at(-1)?.input
    ).toMatchObject({ sort: "DIRECT_PRICE_DESC", page: 1 });
    await h.invoke(sort, "onChange", "DIRECT_PRICE_ASC");
    expect(
      state.calls.filter(c => c.name === "listProducts").at(-1)?.input
    ).toMatchObject({ sort: "DIRECT_PRICE_ASC" });
    expect(h.text()).not.toMatch(/銷量|五星|退款|批發/);
  });
  it("does not manufacture a discount on non-promotion direct price or override server null starting price", async () => {
    state.product = {
      ...state.product!,
      fromWarehousePrice: null,
      skus: state.product!.skus.map(s => ({ ...s, warehousePricing: null })),
    };
    state.catalog.items = [state.product];
    const h = await mount(<Mall />);
    expect(h.text()).toContain("暫無可售規格");
    expect(h.nodes().some(n => n.tagName === "DEL")).toBe(false);
  });
  it("renders actual cart current price alongside server original price", async () => {
    const h = await mount(<Cart />);
    expect(h.text()).toContain("NT$ 80.04");
    expect(h.nodes().find(n => n.tagName === "DEL")?.textContent).toBe(
      "NT$ 100.05"
    );
  });
  it("pure warehouse has no Taiwan recipient and uses independent member invoice/name", async () => {
    const h = await mount(<Checkout />);
    expect(h.nodes().some(n => props(n).id === "recipient-address")).toBe(
      false
    );
    expect(h.text()).toContain("送倉配送，無台灣收件資料");
    expect(h.text()).toContain("RP000099");
    expect(h.text()).toContain("個人發票買方姓名");
    expect(h.text()).not.toContain("會員姓名快照");
    const token = state.cart!.priceConfirmationToken;
    state.submit.mockResolvedValue({
      orderId: 1,
      orderNo: "FS202611162244-0001",
      amount: "80.04",
      currency: "TWD",
    });
    await h.review();
    await h.submit();
    expect(state.submit.mock.calls[0][0]).toMatchObject({
      recipient: null,
      cartItemIds: [1],
      priceConfirmation: { token, confirmed: true },
    });
    expect(state.submit.mock.calls[0][0].invoice).not.toHaveProperty("taxId");
    expect(state.submit.mock.calls[0][0].invoice).not.toHaveProperty(
      "invoiceTitle"
    );
    expect(state.navigate).toHaveBeenCalledWith("/mall/orders/1");
  });
  it("requires a missing personal buyer name without bringing back warehouse delivery address", async () => {
    state.name = "";
    const h = await mount(<Checkout />);
    await h.review();
    await h.submit();
    expect(h.input("invoice-buyer-name")).toBeTruthy();
    expect(h.text()).toContain("請填寫發票買方姓名");
    expect(state.submit).not.toHaveBeenCalled();
    await h.invoke(h.input("invoice-buyer-name"), "onChange", "發票專用姓名");
    state.submit.mockResolvedValue({
      orderId: 1,
      orderNo: "FS202611162244-0001",
      amount: "80.04",
      currency: "TWD",
    });
    await h.submit();
    expect(state.submit.mock.calls[0][0].invoice.buyerName).toBe(
      "發票專用姓名"
    );
    expect(state.submit.mock.calls[0][0].recipient).toBeNull();
  });
  it("mixed delivery submits one recipient only with actual direct item ids and no client identity", async () => {
    state.cart = cartFixture(state.product!, ["WAREHOUSE", "DIRECT_TW"]);
    const h = await mount(<Checkout />);
    await h.invoke(h.input("recipient-name"), "onChange", "直送姓名");
    await h.invoke(h.input("recipient-phone"), "onChange", "0912345678");
    await h.invoke(
      h.input("recipient-address"),
      "onChange",
      "隔離直送台灣地址"
    );
    state.submit.mockResolvedValue({
      orderId: 1,
      orderNo: "FS202611162244-0001",
      amount: "280.04",
      currency: "TWD",
    });
    await h.review();
    await h.submit();
    expect(state.submit.mock.calls[0][0]).toMatchObject({
      cartItemIds: [1, 2],
      recipient: {
        name: "直送姓名",
        phone: "0912345678",
        address: "隔離直送台灣地址",
      },
    });
    expect(state.submit.mock.calls[0][0]).not.toHaveProperty("memberSnapshot");
    expect(state.submit.mock.calls[0][0]).not.toHaveProperty("warehouseId");
  });
  it("company blur/submission field alerts are critical, switching personal omits company fields", async () => {
    const h = await mount(<Checkout />);
    const company = h.find(
      n =>
        n.tagName === "INPUT" && props(n).type === "radio" && !props(n).checked
    );
    await h.invoke(company, "onChange");
    await h.invoke(h.input("tax-id"), "onChange", "123");
    await h.invoke(h.input("tax-id"), "onBlur");
    await h.invoke(h.input("invoice-title"), "onBlur");
    expect(h.text()).toContain("統編須為 8 碼數字");
    expect(h.text()).toContain("請填寫公司發票抬頭");
    expect(props(h.input("tax-id"))["aria-invalid"]).toBe(true);
    expect(
      h.find(n => props(n).id === "taxId-error").attributes.class
    ).toContain("mall-critical");
    expect(
      h.find(n => props(n)["aria-label"] === "配送費用包含範圍").attributes
        .class
    ).not.toContain("critical");
    await h.review();
    await h.submit();
    expect(state.submit).not.toHaveBeenCalled();
    const personal = h.find(
      n =>
        n.tagName === "INPUT" && props(n).type === "radio" && !props(n).checked
    );
    await h.invoke(personal, "onChange");
    state.submit.mockResolvedValue({
      orderId: 1,
      orderNo: "FS202611162244-0001",
      amount: "80.04",
      currency: "TWD",
    });
    await h.submit();
    expect(state.submit.mock.calls[0][0].invoice).not.toHaveProperty("taxId");
    expect(h.nodes().some(n => props(n).id === "tax-id")).toBe(false);
  });
  it.each([
    "PRICE_CHANGED",
    "PROMOTION_EXPIRED",
    "PRICE_CONFIRMATION_REQUIRED",
  ])(
    "clears frozen attempt/storage and requires explicit new review on %s",
    async reason => {
      const h = await mount(<Checkout />);
      state.submit.mockRejectedValue({
        message: reason,
        data: { code: "CONFLICT" },
      });
      await h.review();
      await h.submit();
      expect(state.submit).toHaveBeenCalledOnce();
      expect(storage.size).toBe(0);
      expect(h.text()).toContain("再次明確確認");
      expect(h.text()).not.toContain("重試同一筆訂單");
      expect(props(h.button("確認訂單・銀行轉帳")).disabled).toBe(true);
      expect(state.refetch.mock.calls.length).toBeGreaterThanOrEqual(2);
      await h.submit();
      expect(state.submit).toHaveBeenCalledOnce();
      state.submit.mockResolvedValue({
        orderId: 1,
        orderNo: "FS202611162244-0002",
        amount: "80.04",
        currency: "TWD",
      });
      await h.review();
      await h.submit();
      expect(state.submit).toHaveBeenCalledTimes(2);
    }
  );
  it("ambiguous network result retains byte-identical payload and same key for retry", async () => {
    const h = await mount(<Checkout />);
    state.submit.mockRejectedValueOnce(new Error("OFFLINE_AMBIGUOUS"));
    await h.review();
    await h.submit();
    await React.act(async () => {
      await vi.waitFor(() => expect(h.text()).toContain("重試同一筆訂單"));
    });
    const first = state.submit.mock.calls[0][0];
    expect(storage.size).toBe(1);
    state.cart = { ...state.cart!, items: [], subtotal: "0.00" };
    state.submit.mockResolvedValue({
      orderId: 1,
      orderNo: "FS202611162244-0001",
      amount: "80.04",
      currency: "TWD",
    });
    await h.submit();
    expect(state.submit.mock.calls[1][0]).toEqual(first);
    expect(storage.size).toBe(0);
  });
  it("does not silently replace explicitly reviewed token when refetch mints another", async () => {
    const h = await mount(<Checkout />);
    const reviewed = state.cart!.priceConfirmationToken;
    await h.review();
    state.cart = { ...state.cart!, ...cartFixture(state.product!) };
    state.submit.mockResolvedValue({
      orderId: 1,
      orderNo: "FS202611162244-0001",
      amount: "80.04",
      currency: "TWD",
    });
    await h.submit();
    expect(state.submit.mock.calls[0][0].priceConfirmation?.token).toBe(
      reviewed
    );
  });
  it("same amount with changed activity revision invalidates explicit review", async () => {
    const h = await mount(<Checkout />);
    await h.review();
    const sku = state.cart!.items[0].sku;
    state.cart = {
      ...state.cart!,
      items: [
        {
          ...state.cart!.items[0],
          sku: {
            ...sku,
            warehousePricing: {
              ...sku.warehousePricing!,
              promotion: { ...sku.warehousePricing!.promotion!, revision: 99 },
            },
          },
        },
      ],
    };
    await h.submit();
    expect(state.submit).not.toHaveBeenCalled();
    expect(h.text()).toContain("活动版本");
    expect(props(h.button("確認訂單・銀行轉帳")).disabled).toBe(true);
  });
  it("expired token cannot be explicitly reviewed or sent", async () => {
    state.cart = {
      ...state.cart!,
      priceConfirmationExpiresAt: new Date(Date.now() - 1000).toISOString(),
    };
    const h = await mount(<Checkout />);
    await h.review();
    await h.submit();
    expect(state.submit).not.toHaveBeenCalled();
    expect(props(h.button("確認訂單・銀行轉帳")).disabled).toBe(true);
  });
  it("review expiration actively unchecks and refreshes, without sending checkout", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    state.cart = {
      ...state.cart!,
      priceConfirmationExpiresAt: new Date(Date.now() + 1000).toISOString(),
    };
    const h = await mount(<Checkout />);
    await h.review();
    expect(props(h.button("確認訂單・銀行轉帳")).disabled).toBe(false);
    await React.act(async () => {
      await vi.advanceTimersByTimeAsync(1001);
    });
    expect(props(h.button("確認訂單・銀行轉帳")).disabled).toBe(true);
    expect(h.text()).toContain("價格確認已到期");
    expect(state.refetch).toHaveBeenCalled();
    expect(state.submit).not.toHaveBeenCalled();
  });
  it("promotion without a server token cannot be treated as consent", async () => {
    state.cart = {
      ...state.cart!,
      priceConfirmationToken: null,
      priceConfirmationExpiresAt: null,
    };
    const h = await mount(<Checkout />);
    await h.review();
    await h.submit();
    expect(state.submit).not.toHaveBeenCalled();
    expect(props(h.button("確認訂單・銀行轉帳")).disabled).toBe(true);
  });
  it("legacy no-promotion cart may confirm without fabricating a token", async () => {
    const product = {
      ...state.product!,
      skus: state.product!.skus.map(s => ({
        ...s,
        warehousePricing: null,
        directPricing: null,
      })),
    };
    state.cart = {
      ...cartFixture(product, ["DIRECT_TW"]),
      priceConfirmationToken: null,
      priceConfirmationExpiresAt: null,
    };
    const h = await mount(<Checkout />);
    for (const [id, value] of [
      ["recipient-name", "直送會員"],
      ["recipient-phone", "0912345678"],
      ["recipient-address", "隔離地址"],
    ])
      await h.invoke(h.input(id), "onChange", value);
    state.submit.mockResolvedValue({
      orderId: 1,
      orderNo: "FS202611162244-0001",
      amount: "200.00",
      currency: "TWD",
    });
    await h.review();
    await h.submit();
    expect(state.submit.mock.calls[0][0]).not.toHaveProperty(
      "priceConfirmation"
    );
  });
  it("buy-now subset refuses a token minted for all selected lines", async () => {
    state.cart = cartFixture(state.product!, ["WAREHOUSE", "DIRECT_TW"]);
    state.search = "item=1";
    const h = await mount(<Checkout />);
    await h.review();
    expect(h.text()).toContain("價格確認範圍與購物車勾選不同");
    expect(state.submit).not.toHaveBeenCalled();
    expect(props(h.button("確認訂單・銀行轉帳")).disabled).toBe(true);
  });
  it("product lightbox has 1–4 zoom, reset, image reset, Escape and focus/background restoration", async () => {
    const h = await mount(<Product />);
    await h.press("放大查看商品圖片");
    expect(doc.body.style.overflow).toBe("hidden");
    for (let i = 0; i < 3; i++) await h.press("放大圖片");
    expect(h.text()).toContain("400%");
    expect(props(h.button("放大圖片")).disabled).toBe(true);
    await h.press("下一張圖片");
    expect(h.text()).toContain("100%");
    expect(props(h.button("縮小圖片")).disabled).toBe(true);
    await h.press("放大圖片");
    await h.press("回復圖片100%");
    expect(h.text()).toContain("100%");
    const close = h.button("關閉圖片檢視器");
    close.focus();
    const preventDefault = vi.fn();
    await React.act(async () => {
      for (const fn of Array.from(doc.listeners.get("keydown") ?? []))
        fn({ key: "Escape", preventDefault } as unknown as KeyboardEvent);
    });
    expect(
      h.nodes().some(n => props(n).role === "dialog" && props(n)["aria-modal"])
    ).toBe(false);
    expect(doc.body.style.overflow).toBe("");
    expect(doc.activeElement).toBe(h.button("放大查看商品圖片"));
    expect(preventDefault).toHaveBeenCalled();
  });
  it("lightbox traps Tab and restores existing inert/overflow without guessing browser pinch", async () => {
    const sibling = doc.createElement("button");
    sibling.inert = true;
    doc.body.appendChild(sibling);
    doc.body.style.overflow = "scroll";
    sibling.focus();
    const onClose = vi.fn();
    const h = await mount(
      <ImageLightbox
        images={state.product!.imageUrls}
        index={0}
        alt="隔離圖"
        onIndex={() => undefined}
        onClose={onClose}
      />
    );
    const close = h.button("關閉圖片檢視器");
    close.focus();
    const preventDefault = vi.fn();
    await React.act(async () => {
      for (const fn of Array.from(doc.listeners.get("keydown") ?? []))
        fn({
          key: "Tab",
          shiftKey: true,
          preventDefault,
        } as unknown as KeyboardEvent);
    });
    expect(doc.activeElement).toBe(h.button("下一張圖片"));
    expect(preventDefault).toHaveBeenCalled();
    await h.rerender(null);
    expect(sibling.inert).toBe(true);
    expect(doc.body.style.overflow).toBe("scroll");
    expect(doc.activeElement).toBe(sibling);
    doc.body.removeChild(sibling);
  });
  it("YouTube is canonical external only and malformed/redirect/other host gets no link", async () => {
    const h = await mount(<Product />);
    const link = h.find(
      n => n.tagName === "A" && n.textContent.includes("YouTube")
    );
    expect(props(link).href).toBe(
      "https://www.youtube.com/watch?v=Abcdef123_-"
    );
    expect(props(link).rel).toBe("noopener noreferrer");
    for (const url of [
      "https://youtube.com/watch?v=Abcdef123_-&next=https://evil.test",
      "https://youtube.com:443/watch?v=Abcdef123_-",
      "https://evil.test/watch?v=Abcdef123_-",
      "http://youtu.be/Abcdef123_-",
    ]) {
      state.product = { ...state.product!, youtubeUrl: url };
      await h.rerender(<Product />);
      expect(
        h
          .nodes()
          .some(n => n.tagName === "A" && n.textContent.includes("YouTube"))
      ).toBe(false);
    }
    expect(h.nodes().some(n => n.tagName === "IFRAME")).toBe(false);
  });
  it("order uses FS, immutable product snapshot/note/name/null recipient and independent scan fact", async () => {
    const h = await mount(<OrderDetail />);
    expect(h.text()).toContain("FS202611162244-0001");
    expect(h.text()).toContain("成交商品快照 <&>");
    expect(h.text()).toContain("成立備註 <script>不可執行</script>");
    expect(h.nodes().some(n => n.tagName === "SCRIPT")).toBe(false);
    expect(h.text()).toContain("RP000099");
    expect(h.text()).toContain("尚無物流倉掃碼入庫紀錄");
    expect(h.text()).not.toContain("退款");
    const item = state.order!.items[0];
    state.order = {
      ...state.order!,
      groups: [
        {
          ...state.order!.groups[0],
          items: [
            {
              ...item,
              progress: {
                ...item.progress!,
                warehouseScannedAt: new Date().toISOString(),
              },
            },
          ],
        },
      ],
    };
    await h.rerender(<OrderDetail />);
    expect(h.text()).toContain("物流倉已掃碼入庫：");
  });
  it("direct item authority displays Taiwan branch without warehouse scan/package and historical null stays unknown", async () => {
    const item = itemFixture("DIRECT_TW");
    const h = await mount(<ItemProgress item={item} />);
    expect(h.text()).toContain("直送台灣派送中");
    expect(h.text()).toContain("台灣已送達");
    expect(h.text()).not.toMatch(/中國|掃碼/);
    await h.rerender(<ItemProgress item={{ ...item, progress: null }} />);
    expect(h.text()).toContain("歷史貨態未提供");
    expect(h.text()).not.toContain("目前：已下單");
  });
  it("orders show original server number and load snapshot product names only via real order query", async () => {
    const h = await mount(<Orders />);
    expect(h.text()).toContain("FS202611162244-0001");
    expect(h.text()).not.toContain("成交商品快照 <&>");
    expect(state.calls.some(c => c.name === "order")).toBe(false);
    await h.press("查看商品明細");
    expect(h.text()).toContain("成交商品快照 <&>");
    expect(state.calls.find(c => c.name === "order")?.input).toEqual({ id: 1 });
    await h.press("收起商品明細");
    expect(h.text()).not.toContain("成交商品快照 <&>");
  });
  it("SKU switch resets gallery and closes zoom, image failure shows actual fallback", async () => {
    state.product = {
      ...state.product!,
      skus: [
        ...state.product!.skus,
        {
          ...state.product!.skus[0],
          id: 2,
          color: "白",
          imageUrl: "https://example.test/sku.png",
        },
      ],
    };
    const h = await mount(<Product />);
    await h.press("放大查看商品圖片");
    await h.press("放大圖片");
    const sku = h.find(
      n =>
        n.tagName === "BUTTON" &&
        n.textContent.includes("顏色：白") &&
        props(n)["aria-pressed"] !== undefined
    );
    await h.invoke(sku, "onClick");
    expect(
      h.nodes().some(n => props(n).role === "dialog" && props(n)["aria-modal"])
    ).toBe(false);
    await h.press("放大查看商品圖片");
    expect(h.text()).toContain("100%");
    expect(h.text()).toContain("1/3");
    const photo = h.find(
      n =>
        n.tagName === "IMG" && props(n).src === "https://example.test/sku.png"
    );
    await h.invoke(photo, "onError");
    expect(
      h
        .nodes()
        .some(
          n =>
            props(n).role === "img" &&
            String(props(n)["aria-label"]).includes("暫無圖片")
        )
    ).toBe(true);
  });
  it.each([Cart, Checkout, Orders, OrderDetail])(
    "logged-out customer never mounts private queries",
    async Page => {
      state.auth = false;
      const h = await mount(<Page />);
      expect(h.text()).toContain("登入後");
      expect(
        state.calls.some(c =>
          ["cart", "orders", "order", "paymentInfo"].includes(c.name)
        )
      ).toBe(false);
    }
  );
  it("signature includes both price revisions but excludes repricedAt/token renewal, errors have exact allowlist", () => {
    const cart = state.cart!;
    const renewal = {
      ...cart,
      priceConfirmationToken: cartFixture(state.product!).priceConfirmationToken,
      items: cart.items.map(i => ({
        ...i,
        sku: {
          ...i.sku,
          warehousePricing: {
            ...i.sku.warehousePricing!,
            pricedAt: new Date().toISOString(),
          },
        },
      })),
    };
    expect(cartReviewSignature(renewal)).toBe(cartReviewSignature(cart));
    expect(
      priceChangeReason({ message: "PRICE_CHANGED debug SQL" })
    ).toBeNull();
    expect(priceChangeReason({ message: "PRICE_CHANGED" })).toBe(
      "PRICE_CHANGED"
    );
    expect(() => fetch("https://example.test")).toThrow("FETCH_FORBIDDEN");
  });
});
