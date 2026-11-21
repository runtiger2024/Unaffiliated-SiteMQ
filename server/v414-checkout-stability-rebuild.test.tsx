import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { webcrypto } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MallCartDTO, MallCartItemDTO, MallInputs } from "../shared/mall";

// Actual installed React 19.2.1 + ReactDOM reconciler: no hook slots, custom
// effect scheduler, copied Checkout logic, DB, network, or dependency changes.
// The DOM host contract follows the surviving v397-scoped-checkout suite.
const require = createRequire(import.meta.url);
const React = require("react") as typeof import("react");
const esbuild = require("esbuild") as typeof import("esbuild");
const ROOT = resolve(dirname(new URL(import.meta.url).pathname), "..");
const REPORT = "/home/ubuntu/reports/v414/rebuild-20261120/checkout-stability";
const LEGACY_FLAG = `${REPORT}/negative-control.flag`;
const FIXED_DATA = "  const data = useMemo(\n    () => cart.data ? checkoutView(cart.data, search) : undefined,\n    [cart.data, search]\n  );";
const OLD_DATA = "  const data = cart.data ? checkoutView(cart.data, search) : undefined;";

class HostStyle {
  [key: string]: unknown;
  setProperty(key: string, value: string) { this[key] = value; }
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
  value = "";
  checked = false;
  disabled = false;
  private content = "";
  constructor(name: string, type: number, doc: HostDocument) {
    this.nodeName = this.tagName = name.toUpperCase(); this.nodeType = type; this.ownerDocument = doc;
  }
  appendChild(node: HostNode) { node.parentNode?.removeChild(node); this.childNodes.push(node); node.parentNode = this; return node; }
  insertBefore(node: HostNode, before: HostNode) { node.parentNode?.removeChild(node); const i = this.childNodes.indexOf(before); this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, node); node.parentNode = this; return node; }
  removeChild(node: HostNode) { this.childNodes = this.childNodes.filter(n => n !== node); node.parentNode = null; return node; }
  setAttribute(key: string, value: unknown) { this.attributes[key] = String(value); }
  removeAttribute(key: string) { delete this.attributes[key]; }
  getAttribute(key: string) { return this.attributes[key] ?? null; }
  addEventListener() {}
  removeEventListener() {}
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild(): HostNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): HostNode | null { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get children() { return this.childNodes.filter(n => n.nodeType === 1); }
  get options() { return flatten(this).filter(n => n.tagName === "OPTION"); }
  get parentElement(): HostNode | null { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
  get isConnected(): boolean { return this === this.ownerDocument.body || !!this.parentNode?.isConnected; }
  set textContent(value: string) { this.childNodes.forEach(n => { n.parentNode = null; }); this.childNodes = []; this.content = String(value); }
  get textContent(): string { return this.content + this.childNodes.map(n => n.textContent).join(""); }
  set nodeValue(value: string) { this.content = String(value); }
  get nodeValue() { return this.content; }
  contains(node: HostNode | null): boolean { return node === this || this.childNodes.some(n => n.contains(node)); }
  focus() { this.ownerDocument.activeElement = this; }
  querySelectorAll() { return flatten(this).filter(n => n.tagName === "BUTTON" && !props(n).disabled); }
}
class HostDocument {
  nodeType = 9;
  nodeName = "#document";
  documentElement: HostNode;
  body: HostNode;
  activeElement: HostNode;
  defaultView: unknown;
  constructor() { this.documentElement = this.createElement("html"); this.body = this.createElement("body"); this.documentElement.appendChild(this.body); this.activeElement = this.body; }
  createElement(name: string) { return new HostNode(name, 1, this); }
  createElementNS(_ns: string, name: string) { return this.createElement(name); }
  createTextNode(value: string) { const node = new HostNode("#text", 3, this); node.nodeValue = value; return node; }
  addEventListener() {}
  removeEventListener() {}
}
function flatten(node: HostNode): HostNode[] { return [node, ...node.childNodes.flatMap(flatten)]; }
function props(node: HostNode): Record<string, any> { return Object.entries(node).find(([key]) => key.startsWith("__reactProps$"))?.[1] as Record<string, any> ?? {}; }
function memoryStorage(data: Map<string, string>): Storage {
  return { get length() { return data.size; }, key: i => Array.from(data.keys())[i] ?? null, getItem: key => data.get(String(key)) ?? null, setItem: (key, value) => { data.set(String(key), String(value)); }, removeItem: key => { data.delete(String(key)); }, clear: () => { data.clear(); } };
}
const doc = new HostDocument();
const events = new EventTarget();
const windowHost = {
  document: doc, navigator: { userAgent: "V414_OFFLINE_REACT19", onLine: true }, HTMLElement: HostNode, HTMLIFrameElement: class {},
  addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events),
};
doc.defaultView = windowHost;
vi.stubGlobal("document", doc);
vi.stubGlobal("window", windowHost);
vi.stubGlobal("HTMLElement", HostNode);
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
const { createRoot } = require("react-dom/client") as typeof import("react-dom/client");
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => { for (const clean of cleanups.splice(0)) await clean(); });

// Exact source registry: unknown imports fail closed; no broad path resolver,
// dependency module traversal, filesystem globals, process env, or DB module.
const actualFiles = [
  "client/src/pages/mall/Checkout.tsx", "client/src/pages/mall/helpers.ts", "client/src/pages/mall/useCartChanges.ts",
  "client/src/lib/v402W0/session.ts", "client/src/lib/v402W0/receiptLookup.ts", "client/src/lib/operationFeedback.ts",
  "client/src/hooks/useAutomaticReconciliation.ts", "client/src/components/OperationFeedback.tsx",
  "shared/mall.ts", "shared/paymentProof.ts", "shared/mallV397Pricing.ts", "shared/mallV397Bulk.ts",
  "shared/mallV397Media.ts", "shared/mallV397Lifecycle.ts", "shared/mallSkuVisuals.ts", "shared/v414OperationRejection.ts",
];
const allowed = new Set(actualFiles.map(file => resolve(ROOT, file)));
const forbiddenIO = () => { throw new Error("V414_CHECKOUT_IO_FORBIDDEN"); };

function harness(legacy = false) {
  const storage = new Map<string, string>();
  const local = new Map<string, string>();
  const sessionStorage = memoryStorage(storage);
  const localStorage = memoryStorage(local);
  const state = {
    search: "?item=1", accountId: 99, renders: 0, errors: [] as unknown[], calls: [] as { name: string; input?: unknown }[],
    cart: cartFixture([1]), fresh: undefined as MallCartDTO | undefined,
    profile: { id: 99, invoiceEmail: "default@example.test", effectiveInvoiceEmail: "default@example.test" } as { id: number; invoiceEmail: string | null; effectiveInvoiceEmail: string | null },
    post: vi.fn(async (_input: MallInputs["checkout"]) => ({ orderId: 7, orderNo: "V414_OFFLINE_7", amount: "80.04", currency: "TWD" as const })),
    receipt: vi.fn(async (_input: unknown) => ({ state: "unconfirmed" as const })),
    navigate: vi.fn(),
    refetch: vi.fn(async () => ({ data: state.fresh ?? state.cart, error: null })),
    configRefetch: vi.fn(async () => ({ data: { enabled: true }, error: null })),
    changeViews: [] as any[],
  };
  const hostWindow = { ...windowHost, sessionStorage, localStorage, crypto: webcrypto,
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms), clearTimeout: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
    location: { reload: forbiddenIO },
  };
  const host = (tag: string) => ({ children, ...rest }: any) => React.createElement(tag, rest, children);
  const Button = ({ asChild, variant: _variant, children, ...rest }: any) => asChild && React.isValidElement(children) ? React.cloneElement(children as any, rest) : React.createElement("button", rest, children);
  const shells = ({ children }: any) => React.createElement("section", null, children);
  const seams: Record<string, any> = {
    react: React, zod: require("zod"),
    "@/_core/hooks/useAuth": { useAuth: () => {
      // Bound the real renderer, not effects: the old reference loop aborts
      // before resource saturation and is propagated as a failed stability case.
      if (++state.renders > 80) throw new Error("V414_RENDER_BUDGET_EXCEEDED:80");
      return { user: { id: state.accountId, name: "隔離會員", memberNo: "RP000099" } };
    } },
    wouter: { Link: ({ href, children, ...rest }: any) => React.createElement("a", { href, ...rest }, children), useSearch: () => state.search, useLocation: () => ["/mall/checkout", state.navigate] },
    sonner: { toast: { success: vi.fn(), error: vi.fn() } },
    "@/components/ui/button": { Button }, "@/components/ui/input": { Input: host("input") },
    "@/components/ui/label": { Label: host("label") }, "@/components/ui/textarea": { Textarea: host("textarea") },
    "@/pages/mall/components": { panelClass: "panel", MallShell: shells, MallAccountGate: shells, Notice: shells, FeeNotice: () => null, Loading: () => React.createElement("p", null, "loading"), Empty: ({ title }: any) => React.createElement("p", null, title), ErrorState: () => React.createElement("p", null, "error"), ShopUnavailable: () => React.createElement("p", null, "disabled") },
    "@/pages/mall/v397": { Price: ({ amount }: any) => React.createElement("span", null, `NT$ ${amount}`), skuPricing: (sku: any, mode: string) => mode === "WAREHOUSE" ? sku.warehousePricing : sku.directPricing },
    "@/pages/mall/WMFeatures": { CartChangeSummary: ({ changes }: any) => { state.changeViews.push(changes); return React.createElement("div", { "data-changes": true }, changes.map((c: any) => `${c.label}:${c.before}->${c.after}`).join(";")); }, UnavailableItems: () => null },
    "@/lib/trpc": { trpc: {
      useUtils: () => ({ mall: { cart: { invalidate: async () => undefined }, orders: { invalidate: async () => undefined } }, client: { operationResults: { get: { query: (input: unknown) => { state.calls.push({ name: "GET:operationResults.get", input }); return state.receipt(input); } } } } }),
      auth: { invoiceEmailProfile: { useQuery: () => ({ data: state.profile, error: null }) } },
      mall: {
        config: { useQuery: () => ({ data: { enabled: true }, isLoading: false, error: null, refetch: state.configRefetch }) },
        cart: { useQuery: (input: unknown, opts: any) => { state.calls.push({ name: "query:cart", input }); return { data: opts?.enabled === false ? undefined : state.cart, isLoading: false, isFetching: false, error: null, refetch: state.refetch }; } },
        checkout: { useMutation: () => ({ mutateAsync: (input: MallInputs["checkout"]) => { state.calls.push({ name: "POST:checkout", input }); return state.post(input); } }) },
      },
    } },
  };
  const cache = new Map<string, any>();
  const canonical = (file: string) => file.startsWith(`${ROOT}/client/src/`) ? `@/${file.slice(`${ROOT}/client/src/`.length).replace(/\.tsx?$/, "")}` : `@shared/${file.slice(`${ROOT}/shared/`.length).replace(/\.tsx?$/, "")}`;
  const load = (id: string, parent?: string): any => {
    if (Object.hasOwn(seams, id)) return seams[id];
    const base = id.startsWith("@/") ? resolve(ROOT, "client/src", id.slice(2)) : id.startsWith("@shared/") ? resolve(ROOT, "shared", id.slice(8)) : id.startsWith(".") && parent ? resolve(dirname(parent), id) : "";
    if (!base) throw new Error(`V414_UNREGISTERED_IMPORT:${id}`);
    const candidates = [base, `${base}.ts`, `${base}.tsx`];
    const seam = candidates.map(canonical).find(key => Object.hasOwn(seams, key));
    if (seam) return seams[seam];
    const file = candidates.find(p => allowed.has(p));
    if (!file) throw new Error(`V414_UNREGISTERED_SOURCE:${id}`);
    if (cache.has(file)) return cache.get(file);
    const module = { exports: {} as any }; cache.set(file, module.exports);
    let source = readFileSync(file, "utf8");
    if (legacy && file.endsWith("/Checkout.tsx")) {
      if (!source.includes(FIXED_DATA)) throw new Error("V414_NEGATIVE_CONTROL_SOURCE_MISMATCH");
      source = source.replace(FIXED_DATA, OLD_DATA);
    }
    const code = esbuild.transformSync(source, { loader: file.endsWith(".tsx") ? "tsx" : "ts", sourcefile: file, format: "cjs", target: "es2022", jsx: "transform" }).code;
    runInNewContext(code, { React, console, Date, URL, URLSearchParams, TextEncoder, Map, Set, AbortController, crypto: webcrypto,
      navigator: hostWindow.navigator, window: hostWindow, sessionStorage, localStorage, setTimeout, clearTimeout, fetch: forbiddenIO,
      process: { env: {} }, module, exports: module.exports, require: (child: string) => load(child, file),
    }, { filename: file });
    cache.set(file, module.exports); return module.exports;
  };
  const { CheckoutContent } = load("@/pages/mall/Checkout");
  const session = load("@/lib/v402W0/session");
  const operation = load("@/lib/operationFeedback");
  const helpers = load("@/pages/mall/helpers");
  async function mount(prepare?: () => void) {
    await session.resetWebSession(state.accountId);
    prepare?.();
    const container = doc.createElement("div"); doc.body.appendChild(container);
    const root = createRoot(container as unknown as Element, { onUncaughtError: error => state.errors.push(error) });
    const healthy = () => { if (state.errors.length) throw state.errors[0]; expect(state.renders).toBeLessThanOrEqual(80); };
    cleanups.push(async () => { await React.act(async () => root.unmount()); doc.body.removeChild(container); });
    await React.act(async () => root.render(React.createElement(CheckoutContent)));
    healthy();
    const nodes = () => flatten(container);
    const find = (predicate: (n: HostNode) => boolean) => { const n = nodes().find(predicate); if (!n) throw new Error("V414_EXPECTED_HOST_NOT_FOUND"); return n; };
    const input = (id: string) => find(n => props(n).id === id);
    const checkbox = () => find(n => n.tagName === "INPUT" && props(n).type === "checkbox");
    const submitButton = () => find(n => n.tagName === "BUTTON" && props(n).type === "submit");
    const drainPending = async () => {
      // Form's production handler intentionally returns void. Yield real macro
      // turns for WebCrypto and the original receipt microtask, not fake effects.
      for (let i = 0; i < 40; i++) {
        await React.act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); }); healthy();
        if (!nodes().some(n => props(n)["aria-busy"] === true || n.tagName === "BUTTON" && n.textContent === "確認訂單中…")) return;
      }
      throw new Error("V414_ASYNC_SETTLE_BUDGET_EXCEEDED:40");
    };
    const invoke = async (n: HostNode, event: string, value?: string | boolean) => {
      const fn = props(n)[event]; if (typeof fn !== "function") throw new Error(`V414_MISSING_EVENT:${event}`);
      await React.act(async () => { await fn({ preventDefault() {}, currentTarget: n, target: { value, checked: value } }); }); healthy();
      if (event === "onSubmit") await drainPending();
    };
    const rerender = async () => { await React.act(async () => root.render(React.createElement(CheckoutContent))); healthy(); };
    const settle = async () => { await drainPending(); const before = state.renders; await React.act(async () => { await Promise.resolve(); }); healthy(); expect(state.renders).toBe(before); };
    return { nodes, find, input, checkbox, submitButton, invoke, rerender, settle, text: () => container.textContent,
      review: (checked = true) => invoke(checkbox(), "onChange", checked), submit: () => invoke(find(n => n.tagName === "FORM"), "onSubmit"),
      changeAccount: async (id: number) => { state.accountId = id; state.profile = { ...state.profile, id }; await React.act(async () => { await session.resetWebSession(id); }); healthy(); },
    };
  }
  return { state, storage, local, session, operation, helpers, mount };
}

const warehouse = { id: 1, code: "QA_W1", name: "隔離指定倉", recipient: "測試", phone: "測試", postalCode: "", address: "隔離地址", isDefault: true };
function cartFixture(ids: number[], price = "80.04", token = "v414_offline_price_confirmation_00000001"): MallCartDTO {
  const sku = { id: 1, productId: 1, skuCode: "QA-SKU", color: "黃", size: "標準", style: "圓角", imageUrl: null, warehousePrice: price, directPrice: "200.00", saleMode: "IN_STOCK", availableQuantity: 10, leadTimeDays: null, batchKey: "", isActive: true, warehousePricing: null, directPricing: null };
  const product = { id: 1, name: "隔離商品", description: "offline", warehouseId: 1, warehouse, imageUrls: [], youtubeUrl: null, isActive: true, sortOrder: 0, fromWarehousePrice: price, fromDirectPrice: "200.00", skus: [sku], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  const items = ids.map(id => ({ id, productId: 1, skuId: 1, quantity: 1, deliveryMode: "WAREHOUSE", selected: true, product: { ...product, name: `隔離商品${id}` }, sku, warehouse, currentPrice: price, lineTotal: price, available: true, unavailableReason: null, updatedAt: new Date().toISOString() })) as MallCartItemDTO[];
  // All fixtures are synthetic and owned by this new test, never external fixtures.
  const cents = ids.reduce(n => n + Math.round(Number(price) * 100), 0);
  return { items, subtotal: (cents / 100).toFixed(2), currency: "TWD", priceConfirmationToken: token, priceConfirmationExpiresAt: new Date(Date.now() + 600000).toISOString() };
}

function latestScope(h: ReturnType<typeof harness>) { return h.state.calls.filter(c => c.name === "query:cart").at(-1)?.input; }

describe("V414 Checkout stability rebuild / actual React19 effects", () => {
  it("subset settles through repeated fields, blur, review and parent rerenders", async () => {
    // Negative-control runner creates only this report flag; every assertion is
    // identical, and only compiled owned Checkout source reverts the old const.
    const h = harness(existsSync(LEGACY_FLAG)); const ui = await h.mount();
    expect(React.version).toBe("19.2.1");
    expect(latestScope(h)).toEqual({ cartItemIds: [1] });
    expect(props(ui.input("invoice-email")).value).toBe("default@example.test");
    expect(props(ui.checkbox()).checked).toBe(false);
    for (let i = 0; i < 6; i++) {
      await ui.invoke(ui.input("invoice-email"), "onChange", `manual${i}@example.test`);
      await ui.invoke(ui.input("invoice-email"), "onBlur");
      await ui.invoke(ui.input("customer-note"), "onChange", `note${i}`);
      await ui.review(i % 2 === 0); await ui.rerender(); await ui.settle();
      expect(props(ui.input("invoice-email")).value).toBe(`manual${i}@example.test`);
      expect(props(ui.input("customer-note")).value).toBe(`note${i}`);
      expect(props(ui.checkbox()).checked).toBe(i % 2 === 0);
    }
    await ui.review(); await ui.settle();
    expect(props(ui.submitButton()).disabled).toBe(false);
    expect(h.state.post).not.toHaveBeenCalled(); expect(h.state.renders).toBeLessThan(50);
  });

  it("search alone recomputes different item view with exact quote scope and fresh review", async () => {
    const h = harness(); h.state.cart = { ...cartFixture([1, 2]), priceConfirmationToken: null, priceConfirmationExpiresAt: null };
    const originalRef = h.state.cart; const ui = await h.mount();
    expect(ui.text()).toContain("隔離商品1"); expect(ui.text()).not.toContain("隔離商品2");
    h.state.search = "?item=2"; await ui.rerender(); await ui.settle();
    expect(h.state.cart).toBe(originalRef); expect(latestScope(h)).toEqual({ cartItemIds: [2] });
    expect(ui.text()).toContain("隔離商品2"); expect(ui.text()).not.toContain("隔離商品1");
    expect(props(ui.checkbox()).checked).toBe(false);
    h.state.cart = cartFixture([2], "80.04", "v414_offline_scoped_item2_token_000000"); await ui.rerender(); await ui.review();
    expect(props(ui.checkbox()).checked).toBe(true); await ui.submit();
    expect(h.state.refetch).toHaveBeenCalledTimes(1); expect(h.state.configRefetch).toHaveBeenCalledTimes(1);
    expect(h.state.post).toHaveBeenCalledTimes(1); expect(h.state.post.mock.calls[0][0]).toMatchObject({ cartItemIds: [2], priceConfirmation: { token: h.state.cart.priceConfirmationToken, confirmed: true } });
  });

  it("search switch with scoped cart references cannot retain old explicit review", async () => {
    const h = harness(); const ui = await h.mount(); await ui.review();
    expect(props(ui.checkbox()).checked).toBe(true);
    h.state.search = "?item=2"; h.state.cart = cartFixture([2], "90.00", "v414_item2_price_confirmation_00000001");
    await ui.rerender(); await ui.settle();
    expect(latestScope(h)).toEqual({ cartItemIds: [2] }); expect(ui.text()).toContain("隔離商品2");
    expect(props(ui.checkbox()).checked).toBe(false); expect(props(ui.submitButton()).disabled).toBe(true);
    await ui.submit(); expect(h.state.post).not.toHaveBeenCalled();
    await ui.review(); expect(props(ui.submitButton()).disabled).toBe(false);
  });

  it("new cart reference updates price and actual cart-change effect invalidates review", async () => {
    const h = harness(); const ui = await h.mount(); await ui.review();
    h.state.cart = cartFixture([1], "90.00", "v414_new_price_confirmation_00000001"); await ui.rerender(); await ui.settle();
    expect(ui.text()).toContain("NT$ 90"); expect(ui.text()).toContain("採用單價:80.04->90.00");
    expect(ui.text()).toContain("重新核對並明確確認"); expect(props(ui.checkbox()).checked).toBe(false);
    expect(props(ui.submitButton()).disabled).toBe(true); await ui.submit(); expect(h.state.post).not.toHaveBeenCalled();
    await ui.review(); await ui.settle(); expect(props(ui.checkbox()).checked).toBe(true);
  });

  it("submit fresh refetch rejects changed price even without a query rerender", async () => {
    const h = harness(); const ui = await h.mount(); await ui.review(); h.state.fresh = cartFixture([1], "99.00");
    await ui.submit(); expect(h.state.refetch).toHaveBeenCalledTimes(1); expect(h.state.post).not.toHaveBeenCalled();
    expect(props(ui.checkbox()).checked).toBe(false); expect(ui.text()).toContain("配送安排已更新");
  });

  it("whole cart remains normal and posts all selected lines only after fresh refetch", async () => {
    const h = harness(); h.state.search = ""; h.state.cart = cartFixture([1, 2]); const ui = await h.mount();
    expect(latestScope(h)).toBeUndefined(); expect(ui.text()).toContain("NT$ 160.08");
    expect(ui.text()).toContain("隔離商品1"); expect(ui.text()).toContain("隔離商品2");
    await ui.invoke(ui.input("customer-note"), "onChange", "whole cart"); await ui.rerender(); await ui.review(); await ui.settle(); await ui.submit();
    expect(h.state.refetch).toHaveBeenCalledTimes(1); expect(h.state.configRefetch).toHaveBeenCalledTimes(1);
    expect(h.state.post).toHaveBeenCalledTimes(1); expect(h.state.post.mock.calls[0][0]).toMatchObject({ cartItemIds: [1, 2], recipient: null, customerNote: "whole cart", invoice: { email: "default@example.test" } });
    expect(h.state.navigate).toHaveBeenCalledWith("/mall/orders/7");
  });

  it.each([100, 99])("account/epoch switch %s cannot carry previous draft or review", async id => {
    const h = harness(); const ui = await h.mount(); await ui.invoke(ui.input("customer-note"), "onChange", "private old draft"); await ui.review();
    const old = h.session.getWebSession(); await ui.changeAccount(id); await ui.settle();
    expect(h.session.getWebSession().epoch).toBeGreaterThan(old.epoch); expect(h.session.getWebSession().accountId).toBe(id);
    expect(props(ui.checkbox()).checked).toBe(false); expect(props(ui.input("customer-note")).value).toBe("");
    expect(props(ui.submitButton()).disabled).toBe(true); await ui.submit(); expect(h.state.post).not.toHaveBeenCalled();
    await ui.review(); expect(props(ui.submitButton()).disabled).toBe(false);
  });

  it("unknown receipt keeps original pointer, GET only, and zero extra POST across rerenders", async () => {
    const h = harness(); h.state.post.mockRejectedValue(new Error("OFFLINE_AMBIGUOUS")); const ui = await h.mount();
    await ui.review(); await ui.submit(); await ui.settle();
    expect(h.state.post).toHaveBeenCalledTimes(1);
    const payload = h.state.post.mock.calls[0][0]; const original = { kind: "mall_checkout", key: payload.idempotencyKey };
    expect(h.state.receipt).toHaveBeenCalledTimes(1); expect(h.state.receipt.mock.calls[0][0]).toEqual(original);
    expect(h.operation.loadOperationIndex(99)).toEqual(original);
    const indexBefore = h.storage.get(h.operation.OPERATION_INDEX_KEY); expect(indexBefore).toBeTruthy();
    expect(Array.from(h.storage.keys()).some(k => k.startsWith("mall-checkout-99-"))).toBe(true);
    const originalForm = ui.find(n => n.tagName === "FORM");
    h.state.cart = { ...cartFixture([1], "99.00"), priceConfirmationToken: null, priceConfirmationExpiresAt: new Date(0).toISOString() };
    for (let i = 0; i < 4; i++) { await ui.rerender(); await ui.invoke(originalForm, "onSubmit"); await ui.settle(); }
    expect(h.state.post).toHaveBeenCalledTimes(1); expect(h.state.receipt).toHaveBeenCalledTimes(1);
    expect(h.state.calls.filter(c => c.name.startsWith("POST:"))).toHaveLength(1);
    expect(h.state.calls.filter(c => c.name === "GET:operationResults.get").map(c => c.input)).toEqual([original]);
    expect(h.storage.get(h.operation.OPERATION_INDEX_KEY)).toBe(indexBefore); expect(h.operation.loadOperationIndex(99)).toEqual(original);
    expect(ui.text()).toContain("查無不代表未成立"); expect(h.state.navigate).not.toHaveBeenCalled();
  });

  it("cold unknown checkout recovery performs only original GET and does not post", async () => {
    const h = harness();
    const original = { kind: "mall_checkout", key: "v414_original_unknown_checkout_00000001" };
    // Seed only a synthetic lookup after the actual actor reset and before the
    // first render; production load/save/reconciliation are not mocked.
    const ui = await h.mount(() => { expect(h.operation.saveOperationIndex(99, original)).toBe(true); }); await ui.settle();
    expect(ui.text()).toContain("確認先前訂單"); expect(ui.nodes().some(n => n.tagName === "FORM")).toBe(false);
    expect(h.state.receipt).toHaveBeenCalledTimes(1); expect(h.state.receipt.mock.calls[0][0]).toEqual(original);
    for (let i = 0; i < 4; i++) { await ui.rerender(); await ui.settle(); }
    expect(h.state.receipt).toHaveBeenCalledTimes(1); expect(h.state.post).not.toHaveBeenCalled();
    expect(h.operation.loadOperationIndex(99)).toEqual(original); expect(ui.text()).toContain("查不到紀錄也不代表訂單未成立");
  });

  it("subset stale price confirmation remains blocked and never bypasses the fresh guard", async () => {
    const h = harness(); h.state.cart = { ...h.state.cart, priceConfirmationExpiresAt: new Date(0).toISOString() }; const ui = await h.mount();
    await ui.review(); expect(ui.text()).toContain("尚未取得"); await ui.submit(); await ui.settle();
    expect(props(ui.checkbox()).checked).toBe(false); expect(props(ui.submitButton()).disabled).toBe(true);
    expect(h.state.refetch).toHaveBeenCalledTimes(1); expect(h.state.post).not.toHaveBeenCalled();
    expect(ui.text()).toContain("請明確勾選確認最新商品明細");
  });
});
