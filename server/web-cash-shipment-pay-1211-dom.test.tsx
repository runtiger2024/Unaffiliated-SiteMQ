import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { Socket } from "node:net";
import {
  getWebSession,
  resetWebSession,
} from "../client/src/lib/v402W0/session";
import {
  CashShipmentPayPanel1211,
  type CashShipmentPayCommonProps1211,
} from "../client/src/components/CashShipmentPayPanel1211";
import {
  createCashPayment1211,
  cashInputCents1211,
  cashMoney1211,
  type CashPreview1211,
  type CashResult1211,
  type CashReceipt1211,
  type CashShipmentAPI1211,
  type CashLookupIO1211,
} from "../client/src/components/cashWallet1211";
vi.mock("../client/src/lib/trpc", () => ({ trpc: {} }));
vi.mock("../client/src/_core/hooks/useAuth", () => ({
  useAuth: () => {
    throw Error("INJECT_EXACT_API");
  },
}));

// The existing project uses this inert host seam: real ReactDOM/hooks render
// real nodes. Invoke the reconciler-owned event props (not component callbacks).
// It is not browser/layout coverage and loads no dependency outside ROOT/web.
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
let root: Root, container: HostElement, raw: string | null;
let api: CashShipmentAPI1211, io: CashLookupIO1211;
const onApplied = vi.fn<(result: CashResult1211) => void>(),
  onLock = vi.fn<(locked: boolean) => void>(),
  onReceipt = vi.fn<(receipt: CashReceipt1211) => void>();
const now = "2026-12-11T00:00:00.000Z";
function preview(cents = "12345"): CashPreview1211 {
  return {
    shipmentId: 41,
    paymentId: 71,
    revision: 3,
    feeCents: "20000",
    availableCashCents: "30000",
    requestedCashCents: cents,
    remainingTransferCents: (BigInt(20000) - BigInt(cents)).toString(),
    mode: cents === "20000" ? "CASH_FULL" : "MIXED",
    eligible: true,
    ineligibleReason: null,
    confirmationToken: "a".repeat(64),
    dataReadAt: now,
  };
}
function result(key: string, cents = "12345"): CashResult1211 {
  return {
    operationId: "d8c72c44-b100-4e00-8000-000000000001",
    operationKey: key,
    shipmentId: 41,
    paymentId: 71,
    revision: 4,
    feeCents: "20000",
    cashAppliedCents: cents,
    remainingTransferCents: (BigInt(20000) - BigInt(cents)).toString(),
    balanceAfterCents: (BigInt(30000) - BigInt(cents)).toString(),
    mode: cents === "20000" ? "CASH_FULL" : "MIXED",
    paymentState: cents === "20000" ? "PAID" : "PENDING_TRANSFER",
    shipmentStatus: cents === "20000" ? "PENDING" : "PENDING_PAYMENT",
    paidAt: cents === "20000" ? now : null,
    eventId: 91,
    replayed: false,
  };
}
function receipt(r: CashResult1211 | null): CashReceipt1211 {
  return {
    state: r ? "CONFIRMED" : "UNKNOWN",
    retryAllowed: false,
    result: r,
    authoritative: {
      balanceCents: r?.balanceAfterCents ?? "30000",
      shipment: {
        id: 41,
        revision: 4,
        status: "PENDING_PAYMENT",
        paymentStatus: "pending",
        releaseOperationId: null,
      },
    },
    dataReadAt: now,
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => {
    resolve = r;
  });
  return { resolve, promise };
}
function elements(node: HostNode = container): HostElement[] {
  return [
    ...(node instanceof HostElement ? [node] : []),
    ...node.childNodes.flatMap(child => elements(child)),
  ];
}
function props(el: HostElement): Record<string, unknown> {
  const key = Object.keys(el).find(value => value.startsWith("__reactProps$"));
  if (!key) throw Error("NO_REACT_PROPS");
  return Reflect.get(el, key);
}
function button(label: string) {
  const node = elements().find(
    el => el.tagName === "BUTTON" && el.textContent.includes(label)
  );
  if (!node) throw Error(`MISSING_BUTTON:${label}:${container.textContent}`);
  return node;
}
async function invoke(el: HostElement, name: string, event: unknown = {}) {
  if (el.disabled || props(el).disabled) throw Error("DISABLED");
  const callback = props(el)[name];
  if (typeof callback !== "function") throw Error("MISSING_HANDLER");
  await act(async () => {
    callback(event);
    await Promise.resolve();
  });
}
async function click(label: string) {
  await invoke(button(label), "onClick");
}
async function fill(value: string) {
  const node =
    elements().find(
      el => el.tagName === "INPUT" && el.getAttribute("inputMode") === "decimal"
    ) ??
    elements().find(
      el => el.tagName === "INPUT" && el.getAttribute("id")?.includes("amount")
    );
  if (!node) throw Error("MISSING_AMOUNT");
  await invoke(node, "onChange", { target: { value } });
}
async function approve() {
  const node = elements().find(
    el => el.tagName === "INPUT" && props(el).type === "checkbox"
  );
  if (!node) throw Error("MISSING_CHECKBOX");
  await invoke(node, "onChange", { target: { checked: true } });
}
const common: CashShipmentPayCommonProps1211 = {
  shipmentId: 41,
  revision: 3,
  shipmentStatus: "PENDING_PAYMENT",
  packingPending: false,
  writeEnabled: true,
};
async function mount(patch: Partial<CashShipmentPayCommonProps1211> = {}) {
  await act(async () =>
    root.render(
      <CashShipmentPayPanel1211
        {...common}
        {...patch}
        api={api}
        scope={getWebSession()}
        lookupIO={io}
        onLock={onLock}
        onApplied={onApplied}
        onReceipt={onReceipt}
      />
    )
  );
}
async function setupPreview(value = "123.45") {
  await mount();
  await fill(value);
  await click("重新讀取並預覽");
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
  raw = null;
  io = {
    read: () => raw,
    save: value => {
      raw = value;
    },
  };
  api = {
    previewShipment: vi.fn(async input => preview(input.cashCents)),
    applyShipment: vi.fn(async input =>
      result(input.operationKey, input.cashCents)
    ),
    operationReceipt: vi.fn(async () => receipt(null)),
  };
  onApplied.mockClear();
  onLock.mockClear();
  onReceipt.mockClear();
});
afterEach(async () => {
  await act(async () => root.unmount());
  expect(fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("cash shipment actual ReactDOM inert host + exact API, no network", () => {
  it("preview does not write; requires explicit final confirmation and preserves D=C+T", async () => {
    await setupPreview();
    expect(api.applyShipment).not.toHaveBeenCalled();
    expect(raw).toBeNull();
    expect(container.textContent).toContain("尚未扣款");
    expect(container.textContent).toContain("NT$ 200.00");
    expect(container.textContent).toContain("NT$ 123.45");
    expect(container.textContent).toContain("NT$ 76.55");
    expect(button("最後確認").disabled).toBe(true);
    await approve();
    await click("最後確認");
    expect(api.applyShipment).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("仍須轉帳餘款");
    const saved: unknown = JSON.parse(raw!);
    expect(saved).toEqual({
      version: 1,
      ownerId: 7,
      shipmentId: 41,
      operationKey: expect.any(String),
    });
    expect(onLock).toHaveBeenCalledWith(true);
    expect(onApplied).toHaveBeenCalledTimes(1);
    expect(
      elements().some(
        el => el.tagName === "BUTTON" && el.textContent.includes("最後確認")
      )
    ).toBe(false);
  });
  it("full cash only displays paid from true server result, never creates proof", async () => {
    await setupPreview("200");
    expect(container.textContent).not.toContain("已以現金全額付款");
    await approve();
    await click("最後確認");
    expect(container.textContent).toContain("已以現金全額付款");
    expect(container.textContent).toContain("並非銀行轉帳");
    expect(container.textContent).toContain("不需建立轉帳憑證");
    expect(
      elements().some(el => el.tagName === "INPUT" && props(el).type === "file")
    ).toBe(false);
  });
  it("synchronous double confirmation is single-flight and lookup is durable before transport", async () => {
    const pending = deferred<CashResult1211>();
    api.applyShipment = vi.fn(input => {
      expect(raw).toContain(input.operationKey);
      return pending.promise;
    });
    await setupPreview();
    await approve();
    const confirm = button("最後確認");
    const callback = props(confirm).onClick;
    if (typeof callback !== "function") throw Error("NO_CONFIRM");
    await act(async () => {
      callback();
      callback();
    });
    expect(api.applyShipment).toHaveBeenCalledTimes(1);
    const key = JSON.parse(raw!).operationKey as string;
    await act(async () => pending.resolve(result(key)));
    expect(onApplied).toHaveBeenCalledTimes(1);
  });
  it("unknown preserves original key; repeated reads and remount never retry mutation", async () => {
    api.applyShipment = vi.fn(async () => {
      throw Error("timeout");
    });
    await setupPreview();
    await approve();
    await click("最後確認");
    const key = JSON.parse(raw!).operationKey as string;
    expect(container.textContent).toContain("請勿再次抵用或重複轉帳");
    await click("查看原付款結果");
    await click("查看原付款結果");
    expect(api.operationReceipt).toHaveBeenCalledWith({ operationKey: key });
    await act(async () => root.render(null));
    await mount();
    expect(api.applyShipment).toHaveBeenCalledTimes(1);
    expect(JSON.parse(raw!).operationKey).toBe(key);
    expect(container.textContent).not.toContain("最後確認並扣除");
    api.operationReceipt = vi.fn(async () => receipt(result(key)));
    await click("查看原付款結果");
    expect(container.textContent).toContain("抵用已確認");
    expect(api.applyShipment).toHaveBeenCalledTimes(1);
  });
  it("storage denial/corrupt lookup fail closed before write", async () => {
    io.save = () => {
      throw Error("denied");
    };
    await setupPreview();
    await approve();
    await click("最後確認");
    expect(api.applyShipment).not.toHaveBeenCalled();
    expect(container.textContent).toContain("未送出抵用");
    await act(async () => root.render(null));
    raw = "corrupt";
    await mount();
    expect(container.textContent).toContain("原現金操作保存無法讀取");
    expect(api.applyShipment).not.toHaveBeenCalled();
  });
  it.each([
    { packingPending: true },
    { shipmentStatus: "PENDING" },
    { shipmentStatus: "CANCELLED" },
    { writeEnabled: false },
  ])("non-final/unpaid/gate state %j has no write controls", async patch => {
    await mount(patch);
    expect(
      elements().some(
        el => el.tagName === "BUTTON" && el.textContent.includes("預覽")
      )
    ).toBe(false);
    expect(api.previewShipment).not.toHaveBeenCalled();
    expect(api.applyShipment).not.toHaveBeenCalled();
  });
  it("ineligible API preview retains reason with nullable T, never uses 0", async () => {
    api.previewShipment = vi.fn(async () => ({
      ...preview(),
      eligible: false,
      ineligibleReason: "本單尚未完成可信核價",
      paymentId: null,
      remainingTransferCents: null,
      confirmationToken: null,
    }));
    await setupPreview();
    expect(container.textContent).toContain("本單尚未完成可信核價");
    expect(container.textContent).toContain("尚未取得金額");
    expect(
      elements().some(
        el => el.tagName === "BUTTON" && el.textContent.includes("最後確認")
      )
    ).toBe(false);
  });
  it("amount, pricing/points/proof identity and revision changes invalidate confirmation", async () => {
    await setupPreview();
    await approve();
    await fill("100");
    expect(container.textContent).not.toContain("最後確認並扣除現金");
    await click("重新讀取並預覽");
    await approve();
    await mount({ invalidationKey: "points-proof-changed" });
    expect(container.textContent).not.toContain("最後確認並扣除現金");
    await mount({ revision: 4 });
    expect(api.applyShipment).not.toHaveBeenCalled();
  });
  it("deferred preview after input/session change cannot publish or write", async () => {
    const pending = deferred<CashPreview1211>();
    api.previewShipment = vi.fn(() => pending.promise);
    await mount();
    await fill("123.45");
    await click("重新讀取並預覽");
    await fill("100");
    await act(async () => pending.resolve(preview()));
    expect(container.textContent).not.toContain("最後確認並扣除現金");
    await act(async () => {
      await resetWebSession(8);
    });
    expect(container.textContent).not.toContain("NT$ 200.00");
    expect(api.applyShipment).not.toHaveBeenCalled();
  });
  it("deferred mutation and receipt after account change do not callback or reveal old data", async () => {
    const pending = deferred<CashResult1211>();
    api.applyShipment = vi.fn(() => pending.promise);
    await setupPreview();
    await approve();
    await click("最後確認");
    const key = JSON.parse(raw!).operationKey as string;
    await act(async () => {
      await resetWebSession(8);
      pending.resolve(result(key));
    });
    expect(onApplied).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain("NT$ 123.45");
    await act(async () => root.render(null));
    await act(async () => {
      await resetWebSession(7);
    });
    const waiting = deferred<CashReceipt1211>();
    api.operationReceipt = vi.fn(() => waiting.promise);
    await mount();
    await act(async () => {
      await resetWebSession(8);
      waiting.resolve(receipt(result(key)));
    });
    expect(onApplied).not.toHaveBeenCalled();
    expect(onReceipt).not.toHaveBeenCalled();
  });
  it("disposed controller rejects late mutation; different receipt kind cannot confirm shipment cash", async () => {
    const pending = deferred<CashResult1211>();
    api.applyShipment = vi.fn(() => pending.promise);
    const controller = createCashPayment1211({
      scope: getWebSession(),
      shipmentId: 41,
      revision: 3,
      api,
      io,
      makeKey: () => "cash_fixed_key",
      onApplied,
    });
    await controller.preview("12345");
    const flight = controller.apply();
    controller.dispose();
    pending.resolve(result("cash_fixed_key"));
    await flight;
    expect(onApplied).not.toHaveBeenCalled();
    api.operationReceipt = vi.fn(
      async (): Promise<CashReceipt1211> => ({
        ...receipt(null),
        state: "CONFIRMED",
        result: {
          operationId: "x",
          operationKey: "cash_fixed_key",
          kind: "OVERPAYMENT_CREDIT",
          userId: 7,
          amountCents: "12345",
          balanceBeforeCents: "0",
          balanceAfterCents: "12345",
          sourceShipmentId: 41,
          sourcePaymentId: 71,
          createdAt: now,
          replayed: false,
        },
      })
    );
    const restored = createCashPayment1211({
      scope: getWebSession(),
      shipmentId: 41,
      revision: 3,
      api,
      io,
      onApplied,
    });
    await restored.receipt();
    expect(restored.getSnapshot().phase).toBe("unknown");
    expect(onApplied).not.toHaveBeenCalled();
    restored.dispose();
  });
  it("confirmed receipt preserves historical allocation while showing current release authority", async () => {
    raw = JSON.stringify({
      version: 1,
      ownerId: 7,
      shipmentId: 41,
      operationKey: "cash_original_key",
    });
    api.operationReceipt = vi.fn(
      async (): Promise<CashReceipt1211> => ({
        ...receipt(result("cash_original_key")),
        authoritative: {
          balanceCents: "30000",
          shipment: {
            id: 41,
            revision: 5,
            status: "CANCELLED",
            paymentStatus: "pending",
            releaseOperationId: "release-id",
          },
        },
      })
    );
    await mount();
    expect(container.textContent).toContain("原現金抵用收據（已退還）");
    expect(container.textContent).toContain("CANCELLED");
    expect(container.textContent).toContain("原收據為歷史提交結果");
    expect(api.applyShipment).not.toHaveBeenCalled();
  });
  it("mutation response with changed D or fake paid state is unknown, not success", async () => {
    api.applyShipment = vi.fn(
      async (input): Promise<CashResult1211> => ({
        ...result(input.operationKey),
        feeCents: "1",
        paymentState: "PAID",
      })
    );
    await setupPreview();
    await approve();
    await click("最後確認");
    expect(container.textContent).toContain("請勿再次抵用或重複轉帳");
    expect(onApplied).not.toHaveBeenCalled();
  });
  it("deferred receipt after unmount cannot callback", async () => {
    raw = JSON.stringify({
      version: 1,
      ownerId: 7,
      shipmentId: 41,
      operationKey: "cash_original_key",
    });
    const pending = deferred<CashReceipt1211>();
    api.operationReceipt = vi.fn(() => pending.promise);
    await mount();
    await act(async () => root.render(null));
    await act(async () =>
      pending.resolve(receipt(result("cash_original_key")))
    );
    expect(onApplied).not.toHaveBeenCalled();
    expect(onReceipt).not.toHaveBeenCalled();
  });
  it("exact cents reject rounding and CSS preserves 44px, 320px natural wrap / large text", () => {
    expect(cashInputCents1211("123.45")).toBe("12345");
    expect(cashInputCents1211("1.005")).toBeNull();
    expect(cashInputCents1211("1e3")).toBeNull();
    expect(cashMoney1211("999999999999")).toBe("NT$ 9,999,999,999.99");
    expect(cashMoney1211(null)).not.toContain("0.00");
    const css = readFileSync(
      new URL("../client/src/components/cashWallet1211.css", import.meta.url),
      "utf8"
    );
    expect(css).toContain("min-height: 44px");
    expect(css).toContain("overflow-wrap: anywhere");
    expect(css).toContain('"PingFang TC"');
    expect(css).toContain('"Microsoft JhengHei"');
    expect(css).not.toMatch(/nowrap|overflow:\s*hidden|font-size:\s*\d+px/);
  });
});
