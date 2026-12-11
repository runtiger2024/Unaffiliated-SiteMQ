import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { Socket } from "node:net";
import {
  getWebSession,
  resetWebSession,
} from "../client/src/lib/v402W0/session";
import { CashWalletPanel1211 } from "../client/src/components/CashWalletPanel1211";
import type {
  CashWalletAPI1211,
  CashOperations1211,
  CashBalance1211,
} from "../client/src/components/cashWallet1211";
vi.mock("../client/src/lib/trpc", () => ({ trpc: {} }));
vi.mock("../client/src/_core/hooks/useAuth", () => ({
  useAuth: () => {
    throw Error("INJECT_EXACT_API");
  },
}));
// Existing project inert-host approach; actual ReactDOM. No browser/layout claim.
class HostNode extends EventTarget {
  parentNode: HostNode | null = null;
  childNodes: HostNode[] = [];
  ownerDocument!: HostDocument;
  constructor(
    public nodeType: number,
    public nodeName: string,
    public nodeValue: string | null = null
  ) {
    super();
  }
  appendChild(node: HostNode) {
    node.parentNode?.removeChild(node);
    this.childNodes.push(node);
    node.parentNode = this;
    return node;
  }
  insertBefore(node: HostNode, before: HostNode | null) {
    if (!before) return this.appendChild(node);
    node.parentNode?.removeChild(node);
    this.childNodes.splice(this.childNodes.indexOf(before), 0, node);
    node.parentNode = this;
    return node;
  }
  removeChild(node: HostNode) {
    this.childNodes.splice(this.childNodes.indexOf(node), 1);
    node.parentNode = null;
    return node;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): HostNode | null {
    return this.childNodes.at(-1) ?? null;
  }
  get nextSibling(): HostNode | null {
    return (
      this.parentNode?.childNodes[
        this.parentNode.childNodes.indexOf(this) + 1
      ] ?? null
    );
  }
  get textContent(): string {
    return this.nodeType === 3
      ? (this.nodeValue ?? "")
      : this.childNodes.map(node => node.textContent).join("");
  }
  set textContent(value: string) {
    this.childNodes = [];
    if (value) {
      const node = new HostNode(3, "#text", value);
      node.ownerDocument = this.ownerDocument;
      this.appendChild(node);
    }
  }
  contains(node: HostNode): boolean {
    return node === this || this.childNodes.some(child => child.contains(node));
  }
}
class HostElement extends HostNode {
  attributes = new Map<string, string>();
  style = { setProperty: (_key: string, _value: string) => {} };
  value = "";
  checked = false;
  disabled = false;
  multiple = false;
  type = "";
  namespaceURI = "http://www.w3.org/1999/xhtml";
  constructor(public tagName: string) {
    super(1, tagName.toUpperCase());
    this.tagName = tagName.toUpperCase();
  }
  setAttribute(key: string, value: string) {
    this.attributes.set(key, String(value));
    if (key === "disabled") this.disabled = true;
  }
  getAttribute(key: string) {
    return this.attributes.get(key) ?? null;
  }
  removeAttribute(key: string) {
    this.attributes.delete(key);
    if (key === "disabled") this.disabled = false;
  }
  focus() {}
}
class HostDocument extends HostNode {
  documentElement: HostElement;
  body: HostElement;
  activeElement: HostElement;
  defaultView: unknown;
  visibilityState = "visible";
  constructor() {
    super(9, "#document");
    this.ownerDocument = this;
    this.documentElement = this.createElement("html");
    this.body = this.createElement("body");
    this.activeElement = this.body;
  }
  createElement(name: string) {
    const el = new HostElement(name);
    el.ownerDocument = this;
    return el;
  }
  createElementNS(_namespace: string, name: string) {
    return this.createElement(name);
  }
  createTextNode(value: string) {
    const node = new HostNode(3, "#text", value);
    node.ownerDocument = this;
    return node;
  }
}

let root: Root, container: HostElement, api: CashWalletAPI1211;
const now = "2026-12-11T00:00:00.000Z";
const balance = (): CashBalance1211 => ({
  unit: "TWD_CASH",
  balanceCents: "12345",
  walletExists: true,
  dataReadAt: now,
});
const ledger = (): CashOperations1211 => ({
  unit: "TWD_CASH",
  data: [
    {
      id: "operation-credit",
      kind: "OVERPAYMENT_CREDIT",
      amountCents: "12345",
      direction: "CREDIT",
      balanceBeforeCents: "0",
      balanceAfterCents: "12345",
      shipmentId: 41,
      paymentId: 71,
      createdAt: now,
      description: "長來源描述".repeat(30),
      legacyTransactionId: null,
    },
    {
      id: "operation-apply",
      kind: "SHIPMENT_APPLY",
      amountCents: "1000",
      direction: "DEBIT",
      balanceBeforeCents: "12345",
      balanceAfterCents: "11345",
      shipmentId: 42,
      paymentId: 72,
      createdAt: now,
      description: "運費抵用",
      legacyTransactionId: null,
    },
    {
      id: "operation-missing",
      kind: "SHIPMENT_RELEASE",
      amountCents: "1000",
      direction: "CREDIT",
      balanceBeforeCents: "11345",
      balanceAfterCents: "12345",
      shipmentId: null,
      paymentId: null,
      createdAt: now,
      description: "資料未提供",
      legacyTransactionId: null,
    },
  ],
  nextCursor: null,
  dataReadAt: now,
});
function elements(node: HostNode = container): HostElement[] {
  return [
    ...(node instanceof HostElement ? [node] : []),
    ...node.childNodes.flatMap(child => elements(child)),
  ];
}
async function mount() {
  await act(async () =>
    root.render(<CashWalletPanel1211 api={api} scope={getWebSession()} />)
  );
}
async function refresh(label = "重新讀取現金資料") {
  const el = elements().find(
    el => el.tagName === "BUTTON" && el.textContent.includes(label)
  );
  if (!el || el.disabled) throw Error("MISSING_OR_DISABLED_REFRESH");
  const key = Object.keys(el).find(v => v.startsWith("__reactProps$"))!;
  const props: Record<string, unknown> = Reflect.get(el, key);
  const fn = props.onClick;
  if (typeof fn !== "function") throw Error("MISSING_HANDLER");
  await act(async () => {
    fn();
    await Promise.resolve();
  });
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => {
    resolve = r;
  });
  return { resolve, promise };
}
beforeEach(async () => {
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => {
    throw Error("CASH_NETWORK_FORBIDDEN");
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw Error("CASH_FETCH_FORBIDDEN");
    })
  );
  const document = new HostDocument();
  const window = {
    document,
    Node: HostNode,
    Element: HostElement,
    HTMLElement: HostElement,
    HTMLIFrameElement: class extends HostElement {},
    addEventListener() {},
    removeEventListener() {},
  };
  document.defaultView = window;
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("HTMLElement", HostElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await resetWebSession(7);
  container = document.createElement("div");
  root = createRoot(container as unknown as Element);
  api = {
    balance: vi.fn(async () => balance()),
    operations: vi.fn(async () => ledger()),
  };
});
afterEach(async () => {
  await act(async () => root.unmount());
  expect(fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
describe("cash wallet actual ReactDOM inert host / exact read API", () => {
  it("uses exact balance/new ledger, directions and true source links; does not guess missing source", async () => {
    await mount();
    expect(api.balance).toHaveBeenCalledWith({});
    expect(api.operations).toHaveBeenCalledWith({ limit: 20 });
    expect(container.textContent).toContain("NT$ 123.45");
    expect(container.textContent).toContain("+NT$ 123.45");
    expect(container.textContent).toContain("−NT$ 10.00");
    expect(container.textContent).toContain("來源集運單 #41");
    expect(container.textContent).toContain("抵用集運單 #42");
    expect(container.textContent).toContain("原集運單資料未提供");
    expect(
      elements()
        .filter(el => el.tagName === "A")
        .map(el => el.getAttribute("href"))
    ).toEqual([
      "/dashboard/shipments?shipmentId=41",
      "/dashboard/shipments?shipmentId=42",
    ]);
    expect(container.textContent).toContain("長來源描述".repeat(30));
  });
  it("missing wallet, actual zero and unavailable are distinct", async () => {
    api.balance = vi.fn(async () => ({
      ...balance(),
      balanceCents: null,
      walletExists: false,
    }));
    await mount();
    expect(container.textContent).toContain("尚無現金帳戶");
    expect(container.textContent).not.toContain("台幣可用餘額NT$ 0.00");
    api.balance = vi.fn(async () => ({ ...balance(), balanceCents: "0" }));
    await refresh();
    expect(container.textContent).toContain("台幣可用餘額NT$ 0.00");
    await act(async () => root.render(null));
    api.balance = vi.fn(async () => {
      throw Error("unavailable");
    });
    await mount();
    expect(container.textContent).toContain("尚未取得餘額");
    expect(container.textContent).not.toContain("NT$ 0.00");
  });
  it("same-owner refresh failure retains confirmed exact data and marks stale", async () => {
    await mount();
    api.balance = vi.fn(async () => {
      throw Error("offline");
    });
    await refresh();
    expect(container.textContent).toContain("NT$ 123.45");
    expect(container.textContent).toContain("最後確認資料未更新");
  });
  it("account/epoch switch immediately hides old private data; deferred reply cannot update", async () => {
    const pending = deferred<CashBalance1211>();
    api.balance = vi.fn(() => pending.promise);
    await mount();
    await act(async () => {
      await resetWebSession(8);
      pending.resolve(balance());
    });
    expect(container.textContent).not.toContain("NT$ 123.45");
    expect(container.textContent).toContain("登入身分已變更");
    api.balance = vi.fn(async () => ({ ...balance(), balanceCents: "800" }));
    api.operations = vi.fn(async () => ({ ...ledger(), data: [] }));
    await mount();
    expect(container.textContent).toContain("NT$ 8.00");
    expect(container.textContent).not.toContain("NT$ 123.45");
  });
  it("disposed late balance never shows another owner's data", async () => {
    const pending = deferred<CashBalance1211>();
    api.balance = vi.fn(() => pending.promise);
    await mount();
    await act(async () => root.render(null));
    await act(async () => pending.resolve(balance()));
    expect(container.textContent).toBe("");
  });
  it("pages read by exact cursor, append and deduplicate with no writer", async () => {
    const cursor = { createdAt: now, id: "operation-credit" };
    api.operations = vi.fn(async input =>
      input.cursor
        ? { ...ledger(), data: [ledger().data[0]], nextCursor: null }
        : { ...ledger(), nextCursor: cursor }
    );
    await mount();
    await refresh("載入更多");
    expect(api.operations).toHaveBeenLastCalledWith({ limit: 20, cursor });
    expect(elements().filter(el => el.tagName === "LI")).toHaveLength(3);
  });
  it("Wallet keeps original points APIs separate and mounts no legacy writer or points-dependent cash gate", () => {
    const source = readFileSync(
      new URL("../client/src/pages/dashboard/Wallet.tsx", import.meta.url),
      "utf8"
    );
    expect(source).toContain("<CashWalletPanel1211 />");
    expect(source).toContain("utils.client.wallet.points.query()");
    expect(source).toContain("utils.client.wallet.pointsLedger.query");
    expect(source).toContain("積分錢包");
    expect(source).not.toMatch(
      /wallet\.deposit|wallet\.withdraw|wallet\.my|wallet\.transactions|createEcpayOrder|payment=success|setLocation/
    );
  });
});
