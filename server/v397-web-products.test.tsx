import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";
import type {
  MallAdminInputs,
  MallAdminProductDTO,
  MallAdminSkuDTO,
} from "../shared/mall";
import type {
  MallBulkInput,
  MallBulkPreviewDTO,
  MallBulkResult,
} from "../shared/mallV397Bulk";
import type { MallCostInputs, MallSkuCostDTO } from "../shared/mallV397Costs";
import type { MallPromotionDTO } from "../shared/mallV397Pricing";

const io = vi.hoisted(() => ({
  products: [] as MallAdminProductDTO[],
  costSuccess: vi.fn(),
  preview: vi.fn<(input: MallBulkInput) => Promise<MallBulkPreviewDTO>>(),
  bulk: vi.fn<(input: MallBulkInput) => Promise<MallBulkResult>>(),
  cost: vi.fn<
    (input: MallCostInputs["cost"]) => {
      data?: MallSkuCostDTO;
      isLoading: boolean;
      error: Error | null;
      refetch: () => Promise<void>;
    }
  >(),
  saveCost:
    vi.fn<(input: MallCostInputs["saveCost"]) => Promise<MallSkuCostDTO>>(),
  promotions: vi.fn<
    (input: MallAdminInputs["promotions"]) => {
      data?: MallPromotionDTO[];
      isLoading: boolean;
      error: Error | null;
      refetch: () => Promise<void>;
    }
  >(),
  savePromotion:
    vi.fn<
      (input: MallAdminInputs["savePromotion"]) => Promise<MallPromotionDTO>
    >(),
  permissions: ["mall_products"] as string[],
  permissionLoading: false,
  permissionError: false,
}));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      mallAdmin: { products: { invalidate: async () => {} } },
      mall: { invalidate: async () => {} },
    }),
    adminRoles: {
      myPermissions: {
        useQuery: () => ({
          data: io.permissions,
          isLoading: io.permissionLoading,
          isError: io.permissionError,
        }),
      },
    },
    warehouses: {
      adminList: {
        useQuery: () => ({ data: [], isLoading: false, error: null }),
      },
    },
    mallAdmin: {
      products: {
        useQuery: () => ({
          data: {
            items: io.products,
            total: io.products.length,
            hasMore: false,
          },
          isLoading: false,
          isFetching: false,
          error: null,
        }),
      },
      saveProduct: {
        useMutation: () => ({
          isPending: false,
          mutate: () => {
            throw new Error("UNMOCKED_SAVE_PRODUCT");
          },
        }),
      },
      setProductActive: {
        useMutation: () => ({
          isPending: false,
          mutate: () => {
            throw new Error("UNMOCKED_ACTIVE");
          },
        }),
      },
      previewBulk: {
        useMutation: () => ({ isPending: false, mutateAsync: io.preview }),
      },
      bulkUpdate: {
        useMutation: () => ({ isPending: false, mutateAsync: io.bulk }),
      },
      cost: { useQuery: io.cost },
      saveCost: {
        useMutation: () => ({ isPending: false, mutateAsync: io.saveCost }),
      },
      promotions: { useQuery: io.promotions },
      savePromotion: {
        useMutation: () => ({
          isPending: false,
          mutateAsync: io.savePromotion,
        }),
      },
    },
  },
}));
vi.mock("@/components/ui/button", () => ({
  Button: (props: React.ComponentProps<"button"> & { variant?: string }) => {
    const { variant: _variant, ...rest } = props;
    return <button {...rest} />;
  },
}));
vi.mock("@/components/ui/input", () => ({
  Input: (props: React.ComponentProps<"input">) => <input {...props} />,
}));
vi.mock("@/components/ui/textarea", () => ({
  Textarea: (props: React.ComponentProps<"textarea">) => (
    <textarea {...props} />
  ),
}));
vi.mock("@/components/ui/card", () => {
  const section = ({ children, ...props }: React.ComponentProps<"div">) => (
    <div {...props}>{children}</div>
  );
  return {
    Card: section,
    CardHeader: section,
    CardContent: section,
    CardTitle: section,
  };
});
vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/ImageUpload", () => ({
  ImageUpload: ({ label }: { label: string }) => <div>{label}</div>,
}));
vi.mock("../client/src/pages/admin/v394/CommerceSettings", () => ({
  CommerceSettings: () => null,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: io.costSuccess } }));
import {
  ProductTable,
  ProductBulkPreview,
} from "../client/src/pages/admin/v397/productTable";
import {
  ProductCostForm,
  ProductCostPanel,
  ProductPromotionForm,
  ProductPromotionPanel,
} from "../client/src/pages/admin/v397/productSpecialForms";
import { ProductEditor } from "../client/src/pages/admin/v394/ProductEditor";
import { AdminMallProductsContent } from "../client/src/pages/admin/AdminMallProducts";
import {
  productDraft,
  buildProduct,
} from "../client/src/pages/admin/v394/helpers";
import {
  buildCost,
  buildPromotion,
  costDraft,
  promotionDraft,
  skuInlineDraft,
  skuBulkPatch,
  taipeiInput,
  taipeiUtc,
} from "../client/src/pages/admin/v397/productHelpers";

// Minimal inert DOM host for the installed real ReactDOM reconciler. No browser/network implementation.
class TestNode extends EventTarget {
  parentNode: TestNode | null = null;
  childNodes: TestNode[] = [];
  ownerDocument!: TestDocument;
  constructor(
    public nodeType: number,
    public nodeName: string,
    public nodeValue: string | null = null
  ) {
    super();
  }
  appendChild(node: TestNode) {
    node.parentNode?.removeChild(node);
    this.childNodes.push(node);
    node.parentNode = this;
    return node;
  }
  insertBefore(node: TestNode, before: TestNode | null) {
    if (!before) return this.appendChild(node);
    node.parentNode?.removeChild(node);
    this.childNodes.splice(this.childNodes.indexOf(before), 0, node);
    node.parentNode = this;
    return node;
  }
  removeChild(node: TestNode) {
    this.childNodes.splice(this.childNodes.indexOf(node), 1);
    node.parentNode = null;
    return node;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): TestNode | null {
    return this.childNodes.at(-1) ?? null;
  }
  get nextSibling(): TestNode | null {
    if (!this.parentNode) return null;
    return (
      this.parentNode.childNodes[
        this.parentNode.childNodes.indexOf(this) + 1
      ] ?? null
    );
  }
  get textContent(): string {
    return this.nodeType === 3
      ? (this.nodeValue ?? "")
      : this.childNodes.map(n => n.textContent).join("");
  }
  set textContent(value: string) {
    this.childNodes = [];
    if (value) {
      const node = new TestNode(3, "#text", value);
      node.ownerDocument = this.ownerDocument;
      this.appendChild(node);
    }
  }
  contains(node: TestNode): boolean {
    return node === this || this.childNodes.some(n => n.contains(node));
  }
}
class TestElement extends TestNode {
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
  }
  getAttribute(key: string) {
    return this.attributes.get(key) ?? null;
  }
  removeAttribute(key: string) {
    this.attributes.delete(key);
  }
  get options() {
    return this.childNodes.filter(
      n => n instanceof TestElement && n.tagName === "OPTION"
    );
  }
  focus() {}
}
class TestDocument extends TestNode {
  documentElement: TestElement;
  body: TestElement;
  activeElement: TestElement;
  defaultView: unknown;
  constructor() {
    super(9, "#document");
    this.ownerDocument = this;
    this.documentElement = this.createElement("html");
    this.body = this.createElement("body");
    this.activeElement = this.body;
  }
  createElement(name: string) {
    const el = new TestElement(name);
    el.ownerDocument = this;
    return el;
  }
  createElementNS(_namespace: string, name: string) {
    return this.createElement(name);
  }
  createTextNode(value: string) {
    const n = new TestNode(3, "#text", value);
    n.ownerDocument = this;
    return n;
  }
}
const sku: MallAdminSkuDTO = {
  id: 11,
  productId: 1,
  skuCode: "QA-SKU-11",
  color: "黃",
  size: "M",
  style: "",
  imageUrl: null,
  warehousePrice: "100.00",
  directPrice: "150.00",
  saleMode: "IN_STOCK",
  availableQuantity: 7,
  leadTimeDays: null,
  batchKey: "",
  isActive: true,
  stockOnHand: 10,
  stockReserved: 3,
  preorderLimit: null,
  preorderReserved: 0,
  revision: 4,
};
const product: MallAdminProductDTO = {
  id: 1,
  name: "隔離測試商品",
  description: "真實React fixture",
  imageUrls: [],
  warehouseId: 2,
  warehouse: {
    id: 2,
    code: "QA",
    name: "隔離倉",
    recipient: "測試",
    phone: "000000",
    postalCode: "000",
    address: "測試地址",
    isDefault: false,
  },
  isActive: false,
  sortOrder: 2,
  skus: [sku],
  revision: 6,
  createdAt: "2026-11-16T00:00:00Z",
  updatedAt: "2026-11-16T00:00:00Z",
};
const emptyCost: MallSkuCostDTO = {
  skuId: 11,
  revision: 0,
  productCostCny: null,
  chinaFreightCny: null,
  reinforcementCny: null,
  taiwanFreightTwd: null,
  exchangeRate: null,
  rateSource: null,
  rateAsOf: null,
  updatedAt: null,
  estimate: {
    complete: false,
    total: null,
    perUnitTotal: null,
    missingFields: [
      "productCostCny",
      "chinaFreightCny",
      "reinforcementCny",
      "taiwanFreightTwd",
      "exchangeRate",
    ],
    quantity: 1,
    currency: "TWD",
  },
};
let container: TestElement;
let root: Root;
function elements(node: TestNode = container): TestElement[] {
  return [
    ...(node instanceof TestElement ? [node] : []),
    ...node.childNodes.flatMap(n => elements(n)),
  ];
}
function prop(el: TestElement): Record<string, unknown> {
  const key = Object.keys(el).find(k => k.startsWith("__reactProps$"));
  if (!key) throw new Error("NO_REACT_PROPS");
  return (el as unknown as Record<string, unknown>)[key] as Record<
    string,
    unknown
  >;
}
async function invoke(el: TestElement, name: string, event: unknown = {}) {
  if (el.disabled || prop(el).disabled) throw new Error("DISABLED_CONTROL");
  const callback = prop(el)[name];
  if (typeof callback !== "function") throw new Error(`NO_${name}`);
  await act(async () => {
    await (callback as (e: unknown) => unknown)(event);
  });
}
async function click(text: string) {
  const el = elements().find(
    e => e.tagName === "BUTTON" && e.textContent === text
  );
  if (!el) throw new Error(`BUTTON_NOT_FOUND:${text}`);
  await invoke(el, "onClick");
}
async function field(label: string, value: string) {
  const node = elements().find(
    e => e.tagName === "LABEL" && e.textContent.startsWith(label)
  );
  if (!node) throw new Error(`LABEL_NOT_FOUND:${label}`);
  const id = node.getAttribute("for");
  const el = id
    ? elements().find(e => e.getAttribute("id") === id)
    : node.childNodes.find(
        n => n instanceof TestElement && n.tagName === "INPUT"
      );
  if (!(el instanceof TestElement)) throw new Error(`FIELD_NOT_FOUND:${label}`);
  await invoke(el, "onChange", { target: { value } });
}
async function check(label: string, checked: boolean) {
  const node = elements().find(
    e => e.tagName === "LABEL" && e.textContent === label
  );
  const el = node?.childNodes.find(
    n => n instanceof TestElement && n.tagName === "INPUT"
  );
  if (!(el instanceof TestElement)) throw new Error(`CHECK_NOT_FOUND:${label}`);
  await invoke(el, "onChange", { target: { checked } });
}
async function submit(label?: string) {
  const el = elements().find(
    e => e.tagName === "FORM" && (!label || prop(e)["aria-label"] === label)
  );
  if (!el) throw new Error("FORM_NOT_FOUND");
  await invoke(el, "onSubmit", { preventDefault() {} });
}
async function mount(node: ReactNode) {
  await act(async () => {
    root.render(node);
  });
}
const changed = vi.fn<() => Promise<void>>();
const table = (canCosts = false, products = [product]) => (
  <ProductTable
    products={products}
    busy={false}
    canCosts={canCosts}
    edit={() => {}}
    onChanged={changed}
  />
);
function previewOf(input: MallBulkInput): MallBulkPreviewDTO {
  return {
    atomic: true,
    canApply: true,
    errors: [],
    products: [],
    skus: input.skus.map(p => ({
      skuId: p.skuId,
      productId: p.productId,
      before: { ...sku, productRevision: 6 },
      after: {
        ...sku,
        productRevision: 7,
        stockOnHand: sku.stockOnHand + (p.stockDelta ?? 0),
        warehousePrice: p.warehousePrice ?? sku.warehousePrice,
        directPrice: p.directPrice ?? sku.directPrice,
        revision: 5,
      },
    })),
  };
}
beforeEach(() => {
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => {
    throw new Error("NETWORK_FORBIDDEN");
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
  for (const fn of [
    io.preview,
    io.bulk,
    io.cost,
    io.saveCost,
    io.promotions,
    io.savePromotion,
  ]) {
    fn.mockReset();
    fn.mockImplementation(() => {
      throw new Error("UNMOCKED_API_FAIL_CLOSED");
    });
  }
  changed.mockReset();
  changed.mockResolvedValue();
  io.products = [product];
  io.permissions = ["mall_products"];
  io.permissionLoading = false;
  io.permissionError = false;
  const document = new TestDocument();
  const window = {
    document,
    Node: TestNode,
    Element: TestElement,
    HTMLElement: TestElement,
    HTMLIFrameElement: class extends TestElement {},
    addEventListener() {},
    removeEventListener() {},
    getComputedStyle: () => ({}),
  };
  document.defaultView = window;
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("HTMLElement", TestElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  root = createRoot(container as unknown as Element);
});
afterEach(async () => {
  if (root)
    await act(async () => {
      root.unmount();
    });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("V397 actual web product React interactions", () => {
  it.each(["mall_products", "admin", "warehouse_scan"])(
    "actual page hides private costs for %s without independent grant",
    async grant => {
      io.permissions = [grant];
      await mount(<AdminMallProductsContent />);
      expect(container.textContent).not.toContain("QA-SKU-11 私有成本");
      expect(io.cost).not.toHaveBeenCalled();
    }
  );
  it.each(["mall_costs", "super_admin"])(
    "actual page grants private UI only with %s",
    async grant => {
      io.permissions = ["mall_products", grant];
      await mount(<AdminMallProductsContent />);
      expect(container.textContent).toContain("QA-SKU-11 私有成本");
      expect(io.cost).not.toHaveBeenCalled();
    }
  );
  it("permission loading/error hides private UI even when cached costs grant exists", async () => {
    io.permissions = ["super_admin"];
    io.permissionLoading = true;
    await mount(<AdminMallProductsContent />);
    expect(container.textContent).not.toContain("QA-SKU-11 私有成本");
    io.permissionLoading = false;
    io.permissionError = true;
    await mount(<AdminMallProductsContent />);
    expect(container.textContent).not.toContain("QA-SKU-11 私有成本");
  });
  it("renders hybrid table/card semantics and reserved values without private costs", async () => {
    await mount(table());
    expect(container.textContent).toContain("已預留 3");
    expect(container.textContent).toContain("預購已預留 0");
    expect(container.textContent).not.toContain("私有成本");
    const html = renderToStaticMarkup(table());
    expect(html).toContain("lg:table");
    expect(html).toContain("min-h-11");
    expect(io.cost).not.toHaveBeenCalled();
  });
  it("only independent authorized view exposes costs; no request until opened", async () => {
    await mount(table(true));
    expect(container.textContent).toContain("QA-SKU-11 私有成本");
    expect(io.cost).not.toHaveBeenCalled();
  });
  it("inline SKU starts with stock delta zero and cancellation makes no write", async () => {
    await mount(table());
    await check("選取 QA-SKU-11", true);
    const delta = elements().find(
      e => e.tagName === "INPUT" && prop(e).value === "0"
    );
    expect(delta).toBeDefined();
    await click("取消SKU列");
    expect(container.textContent).toContain("已選 0 SKU");
    expect(io.bulk).not.toHaveBeenCalled();
  });
  it("requires a reason, fails closed rather than sending malformed bulk", async () => {
    await mount(table());
    await check("選取 QA-SKU-11", true);
    await click("預覽全批 1 筆修改");
    expect(io.preview).not.toHaveBeenCalled();
    expect(container.textContent).toContain("全批未提交");
  });
  it("previews delta original→new and sends frozen dual revisions before atomic confirmation", async () => {
    io.preview.mockImplementation(async input => previewOf(input));
    io.bulk.mockImplementation(async input => ({
      success: true,
      atomic: true,
      requestKey: input.requestKey,
      products: [product],
    }));
    await mount(table());
    await check("選取 QA-SKU-11", true);
    await field("QA-SKU-11 庫存差額", "-2");
    await field("本次變更原因", "盤點差額");
    await click("預覽全批 1 筆修改");
    expect(io.bulk).not.toHaveBeenCalled();
    expect(container.textContent).toContain("實體庫存 10 → 8");
    expect(io.preview.mock.calls[0][0].skus[0]).toMatchObject({
      stockDelta: -2,
      expectedRevision: 4,
      expectedProductRevision: 6,
    });
    await click("二次確認：全批原子儲存");
    expect(io.bulk.mock.calls[0][0]).toEqual(io.preview.mock.calls[0][0]);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("全批已原子儲存");
  });
  it("background snapshot never upgrades selected revision or old stock", async () => {
    io.preview.mockImplementation(async input => previewOf(input));
    await mount(table());
    await check("選取 QA-SKU-11", true);
    await mount(
      table(false, [
        {
          ...product,
          revision: 99,
          skus: [{ ...sku, revision: 88, stockOnHand: 100 }],
        },
      ])
    );
    await field("本次變更原因", "舊版號測試");
    await click("預覽全批 1 筆修改");
    expect(io.preview.mock.calls[0][0].skus[0]).toMatchObject({
      expectedRevision: 4,
      expectedProductRevision: 6,
    });
  });
  it("server preview errors block confirmation and all writes", async () => {
    io.preview.mockImplementation(async input => ({
      ...previewOf(input),
      canApply: false,
      errors: [
        {
          entity: "SKU",
          id: 11,
          field: "stockDelta",
          code: "RESERVED_FLOOR",
          message: "低於預留",
        },
      ],
    }));
    await mount(table());
    await check("選取 QA-SKU-11", true);
    await field("本次變更原因", "盤點");
    await click("預覽全批 1 筆修改");
    expect(container.textContent).toContain("全批拒絕");
    expect(container.textContent).toContain("RESERVED_FLOOR");
    await expect(click("二次確認：全批原子儲存")).rejects.toThrow(
      "DISABLED_CONTROL"
    );
    expect(io.bulk).not.toHaveBeenCalled();
  });
  it("late atomic server rejection is not partial success", async () => {
    io.preview.mockImplementation(async input => previewOf(input));
    io.bulk.mockImplementation(async input => ({
      success: false,
      atomic: true,
      requestKey: input.requestKey,
      errors: [
        {
          entity: "SKU",
          id: 11,
          field: "revision",
          code: "REVISION_CONFLICT",
          message: "新版號",
        },
      ],
    }));
    await mount(table());
    await check("選取 QA-SKU-11", true);
    await field("本次變更原因", "調整");
    await click("預覽全批 1 筆修改");
    await click("二次確認：全批原子儲存");
    expect(container.textContent).toContain("全批拒絕，沒有部分成功");
    expect(changed).not.toHaveBeenCalled();
    expect(container.textContent).toContain("已選 1 SKU");
  });
  it("ambiguous transport failure preserves same-key stock delta retry", async () => {
    io.preview.mockImplementation(async input => previewOf(input));
    io.bulk.mockRejectedValueOnce(new Error("連線中斷"));
    io.bulk.mockImplementation(async input => ({
      success: true,
      atomic: true,
      requestKey: input.requestKey,
      products: [product],
    }));
    await mount(table());
    await check("選取 QA-SKU-11", true);
    await field("本次變更原因", "差額");
    await click("預覽全批 1 筆修改");
    await click("二次確認：全批原子儲存");
    expect(container.textContent).toContain("保留相同requestKey");
    await expect(click("返回修改，不提交")).rejects.toThrow("DISABLED_CONTROL");
    await expect(field("QA-SKU-11 庫存差額", "9")).rejects.toThrow(
      "DISABLED_CONTROL"
    );
    await click("二次確認：全批原子儲存");
    expect(io.bulk.mock.calls[1][0]).toEqual(io.bulk.mock.calls[0][0]);
  });
  it("changing a draft invalidates prior preview and does not write stale input", async () => {
    io.preview.mockImplementation(async input => previewOf(input));
    await mount(table());
    await check("選取 QA-SKU-11", true);
    await field("本次變更原因", "調整");
    await click("預覽全批 1 筆修改");
    await field("QA-SKU-11 庫存差額", "2");
    expect(container.textContent).not.toContain("二次確認：全批原子儲存");
    expect(io.bulk).not.toHaveBeenCalled();
  });
  it("product inline sort/active cancellation leaves SKU edits separate", async () => {
    await mount(table());
    await click("編輯排序／上架");
    await field("隔離測試商品 排序", "7");
    await click("取消商品列");
    expect(container.textContent).toContain("排序 2");
    expect(io.bulk).not.toHaveBeenCalled();
  });
  it("batch controls apply only to selected SKU drafts and show no fake saved state", async () => {
    await mount(table());
    await check("選取 QA-SKU-11", true);
    await field("批量庫存差額", "3");
    await click("套用到已選SKU草稿（未儲存）");
    expect(
      elements().some(e => e.tagName === "INPUT" && prop(e).value === "3")
    ).toBe(true);
    expect(io.preview).not.toHaveBeenCalled();
    expect(io.bulk).not.toHaveBeenCalled();
  });
  it("all NULL costs remain incomplete, explicit zero is distinct, API stores exact independent fields", async () => {
    const save = vi
      .fn<(input: MallCostInputs["saveCost"]) => Promise<void>>()
      .mockResolvedValue();
    await mount(
      <ProductCostForm
        sku={sku}
        original={emptyCost}
        busy={false}
        onSave={save}
      />
    );
    expect(container.textContent).toContain("估算不完整（NULL）");
    await field("商品成本", "0");
    await field("成本變更原因", "部分資料");
    await submit();
    expect(save.mock.calls[0][0]).toMatchObject({
      productCostCny: "0.0000",
      chinaFreightCny: null,
      exchangeRate: null,
      expectedRevision: 0,
      expectedSkuRevision: 4,
    });
    expect(container.textContent).toContain("私有成本已儲存");
  });
  it("complete costs use four/eight precision and exact quantity final rounding", async () => {
    await mount(
      <ProductCostForm
        sku={sku}
        original={emptyCost}
        busy={false}
        onSave={async () => {}}
      />
    );
    await field("商品成本", "1.2345");
    await field("大陸境內運費", "0");
    await field("加固包裝", "0");
    await field("赴台運費", "0.0001");
    await field("匯率（", "4.12345678");
    await field("估算數量", "3");
    expect(container.textContent).toContain("每件估算 NT$ 5.09");
    expect(container.textContent).toContain("3 件總估算 NT$ 15.27");
  });
  it("invalid cost precision does not write and cancellation restores NULL", async () => {
    const save = vi.fn<(input: MallCostInputs["saveCost"]) => Promise<void>>();
    await mount(
      <ProductCostForm
        sku={sku}
        original={emptyCost}
        busy={false}
        onSave={save}
      />
    );
    await field("商品成本", "1.23456");
    await field("成本變更原因", "精度測試");
    await submit();
    expect(save).not.toHaveBeenCalled();
    expect(container.textContent).toContain("成本精度或格式無效");
    await click("取消成本修改");
    expect(container.textContent).toContain("估算不完整（NULL）");
  });
  it("cost save rejection reports no success rather than silently swallowing", async () => {
    await mount(
      <ProductCostForm
        sku={sku}
        original={emptyCost}
        busy={false}
        onSave={async () => {
          throw new Error("REVISION_CONFLICT");
        }}
      />
    );
    await field("成本變更原因", "成本調整");
    await submit();
    expect(container.textContent).toContain("REVISION_CONFLICT");
    expect(container.textContent).not.toContain("私有成本已儲存");
  });
  it("actual cost panel fail-closed load errors never supply fabricated zero", async () => {
    io.cost.mockReturnValue({
      isLoading: false,
      error: new Error("FORBIDDEN"),
      refetch: async () => {},
    });
    await mount(<ProductCostPanel sku={sku} onChanged={changed} />);
    expect(container.textContent).toContain("FORBIDDEN");
    expect(container.textContent).not.toContain("每件估算 NT$ 0");
    expect(io.saveCost).not.toHaveBeenCalled();
  });
  it("actual cost panel sends independent typed API mutation and refreshes", async () => {
    const refetch = vi.fn<() => Promise<void>>().mockResolvedValue();
    io.cost.mockReturnValue({
      data: emptyCost,
      isLoading: false,
      error: null,
      refetch,
    });
    io.saveCost.mockResolvedValue({ ...emptyCost, revision: 1 });
    await mount(<ProductCostPanel sku={sku} onChanged={changed} />);
    await field("商品成本", "1.2345");
    await field("成本變更原因", "實際成本API");
    await submit();
    expect(io.saveCost.mock.calls[0][0]).toMatchObject({
      skuId: 11,
      expectedRevision: 0,
      expectedSkuRevision: 4,
      productCostCny: "1.2345",
      exchangeRate: null,
    });
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(io.costSuccess).toHaveBeenCalledWith("私有成本已儲存。");
  });
  it.each(["DIRECT_PRICE", "AMOUNT_OFF", "PERCENT_OFF"] as const)(
    "actual promotion %s preview and save keeps UTC, mode and revision",
    async type => {
      const save = vi
        .fn<(input: MallAdminInputs["savePromotion"]) => Promise<void>>()
        .mockResolvedValue();
      await mount(
        <ProductPromotionForm
          sku={sku}
          rows={[]}
          deliveryMode="DIRECT_TW"
          busy={false}
          onSave={save}
          onCancel={() => {}}
        />
      );
      await field("活動類型", type);
      await field(
        type === "DIRECT_PRICE"
          ? "指定活動價"
          : type === "AMOUNT_OFF"
            ? "減固定金額"
            : "降低百分比",
        "20"
      );
      await field("活動開始", "2026-11-16T08:00");
      await field("活動結束", "2026-11-17T08:00");
      await field("活動變更原因", "活動測試");
      expect(container.textContent).toContain(
        type === "DIRECT_PRICE"
          ? "期間活動價 NT$ 20"
          : type === "AMOUNT_OFF"
            ? "期間活動價 NT$ 130"
            : "期間活動價 NT$ 120"
      );
      await submit();
      expect(save.mock.calls[0][0]).toMatchObject({
        deliveryMode: "DIRECT_TW",
        type,
        startsAt: "2026-11-16T00:00:00.000Z",
        endsAt: "2026-11-17T00:00:00.000Z",
        expectedSkuRevision: 4,
      });
    }
  );
  it("promotion overlap is explicit and prevents actual mutation", async () => {
    const existing: MallPromotionDTO = {
      id: 1,
      skuId: 11,
      deliveryMode: "WAREHOUSE",
      type: "DIRECT_PRICE",
      value: "20",
      startsAt: "2026-11-16T00:00:00Z",
      endsAt: "2026-11-17T00:00:00Z",
      isEnabled: true,
      revision: 2,
    };
    const save =
      vi.fn<(input: MallAdminInputs["savePromotion"]) => Promise<void>>();
    await mount(
      <ProductPromotionForm
        sku={sku}
        rows={[existing]}
        deliveryMode="WAREHOUSE"
        busy={false}
        onSave={save}
        onCancel={() => {}}
      />
    );
    await field("指定活動價", "20");
    await field("活動開始", "2026-11-16T08:00");
    await field("活動結束", "2026-11-17T08:00");
    await field("活動變更原因", "重疊");
    await submit();
    expect(container.textContent).toContain("PROMOTION_OVERLAP");
    expect(save).not.toHaveBeenCalled();
  });
  it("editing promotion disable preserves ID/revision and does not overwrite base price", async () => {
    const existing: MallPromotionDTO = {
      id: 9,
      skuId: 11,
      deliveryMode: "WAREHOUSE",
      type: "PERCENT_OFF",
      value: "20",
      startsAt: "2026-11-16T00:00:00Z",
      endsAt: "2026-11-17T00:00:00Z",
      isEnabled: true,
      revision: 3,
    };
    const save = vi
      .fn<(input: MallAdminInputs["savePromotion"]) => Promise<void>>()
      .mockResolvedValue();
    await mount(
      <ProductPromotionForm
        sku={sku}
        rows={[existing]}
        original={existing}
        deliveryMode="WAREHOUSE"
        busy={false}
        onSave={save}
        onCancel={() => {}}
      />
    );
    await check("啟用此活動", false);
    await field("活動變更原因", "停用");
    await submit();
    expect(save.mock.calls[0][0]).toMatchObject({
      id: 9,
      expectedRevision: 3,
      expectedSkuRevision: 4,
      isEnabled: false,
    });
    expect(sku.warehousePrice).toBe("100.00");
  });
  it("promotion panel actual query failure offers retry, never an invented activity", async () => {
    io.promotions.mockReturnValue({
      isLoading: false,
      error: new Error("API尚未掛載"),
      refetch: async () => {},
    });
    await mount(<ProductPromotionPanel sku={sku} onChanged={changed} />);
    expect(io.promotions).toHaveBeenCalledWith({ skuId: 11 });
    expect(container.textContent).toContain("API尚未掛載");
    expect(container.textContent).not.toContain("新增送倉活動");
  });
  it("actual promotion panel submits server SKU ID/revision and refreshes after success", async () => {
    const refetch = vi.fn<() => Promise<void>>().mockResolvedValue();
    io.promotions.mockReturnValue({
      data: [],
      isLoading: false,
      error: null,
      refetch,
    });
    io.savePromotion.mockImplementation(async input => ({
      ...input,
      id: 19,
      revision: 1,
    }));
    await mount(<ProductPromotionPanel sku={sku} onChanged={changed} />);
    await click("新增送倉活動");
    await field("指定活動價", "80");
    await field("活動開始", "2026-11-16T08:00");
    await field("活動結束", "2026-11-17T08:00");
    await field("活動變更原因", "實際活動API");
    await submit("活動專用編輯");
    expect(io.savePromotion.mock.calls[0][0]).toMatchObject({
      skuId: 11,
      expectedSkuRevision: 4,
      deliveryMode: "WAREHOUSE",
      value: "80.0000",
    });
    expect(changed).toHaveBeenCalledTimes(1);
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toContain("取消活動編輯");
  });
  it("actual promotion panel rejection keeps editor and reports failure", async () => {
    io.promotions.mockReturnValue({
      data: [],
      isLoading: false,
      error: null,
      refetch: async () => {},
    });
    io.savePromotion.mockRejectedValue(
      new Error("PROMOTION_REVISION_CONFLICT")
    );
    await mount(<ProductPromotionPanel sku={sku} onChanged={changed} />);
    await click("新增直送台灣活動");
    await field("指定活動價", "100");
    await field("活動開始", "2026-11-16T08:00");
    await field("活動結束", "2026-11-17T08:00");
    await field("活動變更原因", "活動更新");
    await submit("活動專用編輯");
    expect(container.textContent).toContain("PROMOTION_REVISION_CONFLICT");
    expect(container.textContent).toContain("取消活動編輯");
    expect(changed).not.toHaveBeenCalled();
  });
  it("actual complete editor submit sends canonical URL without mixing costs/activity", async () => {
    const warehouse = {
      ...product.warehouse,
      revision: 1,
      isActive: true,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
    const save = vi.fn<(data: MallAdminInputs["saveProduct"]) => void>();
    await mount(
      <ProductEditor
        product={product}
        warehouses={[warehouse]}
        busy={false}
        onSave={save}
        onCancel={() => {}}
      />
    );
    await field("YouTube影片canonical", "https://youtu.be/Abc_123-xyz");
    await submit();
    expect(save.mock.calls[0][0].youtubeUrl).toBe(
      "https://www.youtube.com/watch?v=Abc_123-xyz"
    );
    expect(save.mock.calls[0][0]).toMatchObject({
      expectedRevision: 6,
      skus: [{ id: 11, expectedRevision: 4 }],
    });
    expect(Object.keys(save.mock.calls[0][0])).not.toContain("productCostCny");
    expect(io.saveCost).not.toHaveBeenCalled();
    expect(io.savePromotion).not.toHaveBeenCalled();
  });
  it("new product editor clearly requires initial save before SKU-specific cost/activity", async () => {
    await mount(
      <ProductEditor
        warehouses={[]}
        busy={false}
        onSave={() => {}}
        onCancel={() => {}}
      />
    );
    expect(container.textContent).toContain("請先儲存商品及新規格");
    expect(container.textContent).toContain("取得伺服器SKU ID與revision");
    expect(container.textContent).toContain("YouTube影片canonical URL");
    expect(io.cost).not.toHaveBeenCalled();
    expect(io.promotions).not.toHaveBeenCalled();
  });
});

describe("V397 actual product shared helper contracts", () => {
  it("Taiwan time converts UTC independent of host timezone and rejects invalid dates", () => {
    expect(taipeiUtc("2026-11-16T08:00")).toBe("2026-11-16T00:00:00.000Z");
    expect(taipeiInput("2026-11-16T00:00:00Z")).toBe("2026-11-16T08:00:00");
    expect(() => taipeiUtc("2026-02-30T08:00")).toThrow();
  });
  it("new/existing product draft preserves canonical URL and blocks malicious URL", () => {
    const warehouse = {
      ...product.warehouse,
      revision: 1,
      isActive: true,
      createdAt: "2026-11-16T00:00:00Z",
      updatedAt: "2026-11-16T00:00:00Z",
    };
    const draft = productDraft(product);
    draft.youtubeUrl = "https://youtu.be/Abc_123-xyz";
    expect(buildProduct(draft, [warehouse], product).youtubeUrl).toBe(
      "https://www.youtube.com/watch?v=Abc_123-xyz"
    );
    draft.youtubeUrl = "https://www.youtube.com:443/watch?v=Abc_123-xyz";
    expect(() => buildProduct(draft, [warehouse], product)).toThrow();
  });
  it("cost inputs leave NULL and precision intact, no public product leakage", () => {
    const draft = costDraft(emptyCost);
    draft.reason = "成本";
    expect(buildCost(sku, emptyCost, draft).productCostCny).toBeNull();
    expect(Object.keys(productDraft(product))).not.toContain("productCostCny");
    expect(
      Object.keys(skuBulkPatch(product, sku, skuInlineDraft(sku)))
    ).not.toContain("exchangeRate");
  });
  it("promotion inputs keep source SKU revision and never change original dual prices", () => {
    const d = promotionDraft();
    Object.assign(d, {
      value: "20",
      type: "PERCENT_OFF",
      startsAt: "2026-11-16T08:00",
      endsAt: "2026-11-17T08:00",
      reason: "活動",
    });
    expect(buildPromotion(sku, d).expectedSkuRevision).toBe(4);
    expect(sku.warehousePrice).toBe("100.00");
  });
  it("real React bulk preview has atomic errors and NULL preorder, not partial success", () => {
    const html = renderToStaticMarkup(
      <ProductBulkPreview
        preview={{
          ...previewOf({
            skus: [skuBulkPatch(product, sku, skuInlineDraft(sku))],
            products: [],
            requestKey: "test-key-397",
            reason: "測試",
          }),
          canApply: false,
          errors: [
            {
              entity: "PRODUCT",
              id: 1,
              field: null,
              code: "WAREHOUSE_UNAVAILABLE",
              message: "倉停用",
            },
          ],
        }}
      />
    );
    expect(html).toContain("NULL");
    expect(html).toContain("全批拒絕");
    expect(html).toContain("WAREHOUSE_UNAVAILABLE");
  });
});
