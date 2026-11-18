import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type {
  MallAdminOrderDTO,
  MallAdminProductDTO,
  MallFulfillmentGroupDTO,
  MallPaymentDTO,
  MallSettingsDTO,
} from "../shared/mall";
import type { WarehouseDTO } from "../shared/warehouse";
import { mallAdminInputs } from "../shared/mall";
import {
  buildProduct,
  buildWarehouse,
  completeBlock,
  errorMessage,
  fulfillBlock,
  integer,
  invoiceBlock,
  money,
  newSku,
  paymentReviewBlock,
  productDraft,
  safeRestockIds,
  selectedItemIds,
  warehouseDraft,
} from "../client/src/pages/admin/v394/helpers";

const hooks = vi.hoisted(() => ({
  products: {
    data: undefined as unknown,
    isLoading: false,
    error: null as { message: string } | null,
    isFetching: false,
    refetch: vi.fn(),
  },
  orders: {
    data: undefined as unknown,
    isLoading: false,
    error: null as { message: string } | null,
    isFetching: false,
    refetch: vi.fn(),
  },
  warehouses: {
    data: undefined as unknown,
    isLoading: false,
    error: null as { message: string } | null,
    refetch: vi.fn(),
  },
  settings: {
    data: undefined as unknown,
    isLoading: false,
    error: null as { message: string } | null,
    refetch: vi.fn(),
  },
  count: {
    data: { count: 6 } as { count: number } | undefined,
    isLoading: false,
    error: null as { message: string } | null,
    refetch: vi.fn(),
  },
  order: {
    data: undefined as unknown,
    isLoading: false,
    error: null as { message: string } | null,
    refetch: vi.fn(),
  },
  member: {
    data: {
      name: "測試購買會員",
      memberNo: "TEST-MEMBER",
      phone: "測試會員電話",
      email: "member@example.test",
    } as unknown,
    isLoading: false,
    error: null as { message: string } | null,
    refetch: vi.fn(),
  },
  mutate: vi.fn(),
  invalidate: vi.fn(),
  countQuery: vi.fn(),
  memberQuery: vi.fn(),
  pending: false,
}));
vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/trpc", () => {
  const mutation = {
    useMutation: () => ({ mutate: hooks.mutate, isPending: hooks.pending }),
  };
  const invalidation = { invalidate: hooks.invalidate };
  return {
    trpc: {
      adminRoles: { myPermissions: { useQuery: () => ({ data: ["super_admin"], isLoading: false, error: null }) } },
      useUtils: () => ({
        mallAdmin: {
          products: invalidation,
          orders: invalidation,
          order: invalidation,
          pendingPaymentCount: invalidation,
          settings: invalidation,
        },
        mall: { invalidate: hooks.invalidate, config: invalidation },
        warehouses: invalidation,
      }),
      mallAdmin: {
        products: { useQuery: () => hooks.products },
        orders: { useQuery: () => hooks.orders },
        order: { useQuery: () => hooks.order },
        settings: { useQuery: () => hooks.settings },
        pendingPaymentCount: {
          useQuery: (...args: unknown[]) => {
            hooks.countQuery(...args);
            return hooks.count;
          },
        },
        saveProduct: mutation,
        cost: { useQuery: () => { throw new Error("UNCONFIGURED_PRIVATE_COST_QUERY"); } },
        saveCost: mutation, promotions: { useQuery: () => { throw new Error("UNCONFIGURED_PROMOTION_QUERY"); } },
        savePromotion: mutation, previewBulk: mutation, bulkUpdate: mutation,
        setProductActive: mutation,
        saveSettings: mutation,
        reviewPayment: mutation,
        quoteExtraCharge: mutation,
        fulfill: mutation,
        completeGroup: mutation,
        reviewReturn: mutation,
        recordRefund: mutation,
        issueInvoice: mutation,
      },
      warehouses: {
        adminList: { useQuery: () => hooks.warehouses },
        save: mutation,
        setActive: mutation,
        setDefault: mutation,
      },
      admin: {
        invoices: { mallState: { useQuery: () => ({ data: null, isLoading: false, error: null, refetch: hooks.order.refetch }) }, void: mutation },
        users: {
          getById: {
            useQuery: (...args: unknown[]) => {
              hooks.memberQuery(...args);
              return hooks.member;
            },
          },
        },
      },
    },
  };
});
import AdminMallProducts, {
  ProductCard,
} from "../client/src/pages/admin/AdminMallProducts";
import AdminMallOrders from "../client/src/pages/admin/AdminMallOrders";
import AdminWarehouses from "../client/src/pages/admin/AdminWarehouses";
import { ProductEditor } from "../client/src/pages/admin/v394/ProductEditor";
import { CommerceSettings } from "../client/src/pages/admin/v394/CommerceSettings";
import { FulfillmentGroup } from "../client/src/pages/admin/v394/FulfillmentGroup";
import { PaymentReview } from "../client/src/pages/admin/v394/PaymentReview";
import { ReturnReview } from "../client/src/pages/admin/v394/ReturnReview";
import { OrderDetailView } from "../client/src/pages/admin/v394/OrderDetail";

const iso = "2026-11-01T01:00:00.000Z";
const image = "https://assets.example.test/product.png";
const warehouse: WarehouseDTO = {
  id: 5,
  code: "TEST",
  name: "測試倉",
  recipient: "測試倉收件人",
  phone: "測試倉電話",
  postalCode: "TEST",
  address: "測試倉地址",
  isDefault: true,
  isActive: true,
  revision: 9,
  createdAt: iso,
  updatedAt: iso,
};
const settings: MallSettingsDTO = {
  enabled: false,
  paymentWindowHours: null,
  notices: [],
  revision: 1,
};
const product: MallAdminProductDTO = {
  id: 7,
  name: "測試商品",
  description: "<script>not executable</script>",
  imageUrls: [image],
  warehouseId: 5,
  warehouse,
  isActive: true,
  sortOrder: 0,
  revision: 11,
  createdAt: iso,
  updatedAt: iso,
  skus: [
    {
      id: 8,
      productId: 7,
      skuCode: "TEST-SKU",
      color: "藍",
      size: "M",
      style: "標準",
      imageUrl: image,
      warehousePrice: "1200.25",
      directPrice: "2400.75",
      saleMode: "IN_STOCK",
      availableQuantity: 8,
      leadTimeDays: null,
      batchKey: "",
      isActive: true,
      stockOnHand: 10,
      stockReserved: 2,
      preorderLimit: null,
      preorderReserved: 0,
      revision: 3,
    },
  ],
};
function payment(overrides: Partial<MallPaymentDTO> = {}): MallPaymentDTO {
  return { orderRevision: 1, proofEventId: null,
    id: 12,
    orderId: 10,
    groupId: null,
    quoteId: null,
    purpose: "BASE",
    amount: "1200.25",
    currency: "TWD",
    status: "APPROVED",
    proofUrl: "https://assets.example.test/proof.png",
    bankLastFive: "12345",
    note: null,
    submittedAt: iso,
    reviewedAt: iso,
    reviewReason: null,
    createdAt: iso,
    updatedAt: iso,
    ...overrides,
  };
}
function order(): MallAdminOrderDTO {
  const recipient = {
    name: "測試訂單收件人",
    phone: "測試收件電話",
    address: "測試收件地址",
  };
  const invoice = {
    taxId: "",
    invoiceTitle: "",
    email: "invoice@example.test",
    type: "PERSONAL" as const,
  };
  const item = {
    id: 13,
    orderId: 10,
    groupId: 14,
    productId: 7,
    skuId: 8,
    quantity: 1,
    deliveryMode: "WAREHOUSE" as const,
    saleMode: "IN_STOCK" as const,
    warehouseId: 5,
    leadTimeDays: null,
    batchKey: "",
    unitPrice: "1200.25",
    lineTotal: "1200.25",
    snapshot: {
      productName: "測試商品",
      skuCode: "TEST-SKU",
      color: "藍",
      size: "M",
      style: "標準",
      imageUrl: image,
      warehousePrice: "1200.25",
      directPrice: "2400.75",
      unitPrice: "1200.25",
      currency: "TWD" as const,
      warehouse,
      recipient,
      invoice,
    },
    reservationReleasedAt: null,
    fulfilledAt: null,
    receivedBackAt: null,
    restockedAt: null,
    packageId: null,
  };
  const group: MallFulfillmentGroupDTO = {
    id: 14,
    orderId: 10,
    deliveryMode: "WAREHOUSE",
    warehouseId: 5,
    saleMode: "IN_STOCK",
    batchKey: "",
    warehouseSnapshot: warehouse,
    recipientSnapshot: recipient,
    status: "PENDING",
    extraChargeStatus: "NOT_REQUIRED",
    quoteRevision: 0,
    trackingNumber: null,
    carrier: null,
    fulfilledAt: null,
    completedAt: null,
    items: [item],
    quotes: [],
  };
  return {
    id: 10,
    orderNo: "TEST-ORDER",
    userId: 20,
    revision: 1,
    status: "OPEN",
    paymentStatus: "APPROVED",
    amount: "1200.25",
    currency: "TWD",
    expiresAt: null,
    createdAt: iso,
    updatedAt: iso,
    invoiceStatus: "NONE",
    recipientSnapshot: recipient,
    invoiceSnapshot: invoice,
    customerNote: null,
    paymentWindowHours: null,
    groups: [group],
    items: [item],
    payments: [payment()],
    returns: [],
    events: [
      {
        id: 18,
        orderId: 10,
        type: "CREATED",
        message: "測試建立紀錄",
        createdAt: iso,
      },
    ],
    invoiceNumber: null,
  };
}
const render = (element: React.ReactElement) => renderToStaticMarkup(element);
const buttons = (html: string) =>
  html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
const button = (html: string, label: string) =>
  buttons(html).find(b => b.includes(label)) ?? "";
const refresh = vi.fn(async () => {});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("React", React);
  hooks.pending = false;
  Object.assign(hooks.products, {
    data: { items: [product], total: 1, page: 1, limit: 20, hasMore: false },
    error: null,
    isLoading: false,
  });
  Object.assign(hooks.orders, {
    data: { items: [order()], total: 1, page: 1, limit: 20, hasMore: false },
    error: null,
    isLoading: false,
  });
  Object.assign(hooks.warehouses, {
    data: [warehouse],
    error: null,
    isLoading: false,
  });
  Object.assign(hooks.settings, {
    data: settings,
    error: null,
    isLoading: false,
  });
  Object.assign(hooks.count, {
    data: { count: 6 },
    error: null,
    isLoading: false,
  });
  Object.assign(hooks.member, {
    data: {
      name: "測試購買會員",
      memberNo: "TEST-MEMBER",
      phone: "測試會員電話",
      email: "member@example.test",
    },
    error: null,
    isLoading: false,
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("V394 web-admin 精確資料與 guard", () => {
  it.each([
    ["1200.25", "NT$ 1,200.25"],
    ["0", "NT$ 0"],
    ["999999999999.99", "NT$ 999,999,999,999.99"],
  ])("精確顯示 %s", (input, expected) => expect(money(input)).toBe(expected));
  it.each(["1e3", "-1", "1.999", "NaN"])("拒絕無效金額 %s", value =>
    expect(() => money(value)).toThrow()
  );
  it("新商品不預填假價格、SKU 或庫存", () => {
    expect(newSku()).toMatchObject({
      skuCode: "",
      warehousePrice: "",
      directPrice: "",
      stockOnHand: "",
    });
    expect(() => buildProduct(productDraft(), [warehouse])).toThrow();
  });
  it("保存商品完整規格與原 revision，且不污染 cache", () => {
    const draft = productDraft(product);
    draft.imageUrls.push("https://assets.example.test/second.png");
    const saved = buildProduct(draft, [warehouse], product);
    expect(saved.expectedRevision).toBe(11);
    expect(saved.skus[0]).toMatchObject({
      id: 8,
      warehousePrice: "1200.25",
      directPrice: "2400.75",
      stockOnHand: 10,
    });
    expect(product.imageUrls).toHaveLength(1);
  });
  it("只允許啟用倉庫", () =>
    expect(() =>
      buildProduct(
        productDraft(product),
        [{ ...warehouse, isActive: false }],
        product
      )
    ).toThrow("啟用"));
  it("不允許實體庫存降至預留以下", () => {
    const draft = productDraft(product);
    draft.skus[0].stockOnHand = "1";
    expect(() => buildProduct(draft, [warehouse], product)).toThrow("預留");
  });
  it("不得刪除既有規格，停用仍可保存", () => {
    const draft = productDraft(product);
    draft.skus = [
      {
        ...newSku(),
        skuCode: "NEW",
        color: "白",
        warehousePrice: "2",
        directPrice: "3",
        stockOnHand: "4",
      },
    ];
    expect(() => buildProduct(draft, [warehouse], product)).toThrow("停用");
    const valid = productDraft(product);
    valid.skus[0].isActive = false;
    valid.isActive = false;
    expect(buildProduct(valid, [warehouse], product).skus[0].isActive).toBe(
      false
    );
  });
  it("預購必填上限與交期，並不得低於预留", () => {
    const unreserved = { ...product, skus: [{ ...product.skus[0], stockReserved: 0, preorderReserved: 0 }] };
    const draft = productDraft(unreserved);
    draft.skus[0].saleMode = "PREORDER";
    expect(() => buildProduct(draft, [warehouse], unreserved)).toThrow("預購");
    draft.skus[0].preorderLimit = "5";
    draft.skus[0].leadTimeDays = "30";
    expect(buildProduct(draft, [warehouse], unreserved).skus[0]).toMatchObject({
      preorderLimit: 5,
      leadTimeDays: 30,
    });
    expect(() => buildProduct(draft, [warehouse], product)).toThrow("預留");
    const original = {
      ...product,
      skus: [{ ...product.skus[0], preorderReserved: 6, preorderLimit: 8 }],
    };
    expect(() => buildProduct(draft, [warehouse], original)).toThrow("預留");
  });
  it("拒絕重複組合與非 HTTPS 圖片", () => {
    const draft = productDraft(product);
    draft.skus.push({ ...draft.skus[0], id: undefined, skuCode: "OTHER" });
    expect(() => buildProduct(draft, [warehouse], product)).toThrow();
    const invalid = productDraft(product);
    invalid.imageUrls = ["http://localhost/a.png"];
    expect(() => buildProduct(invalid, [warehouse], product)).toThrow();
  });
  it("倉庫維持 revision、代碼大寫且新增沒有猜測地址", () => {
    expect(
      buildWarehouse({ ...warehouseDraft(warehouse), code: "test-new" })
    ).toMatchObject({ expectedRevision: 9, code: "TEST-NEW" });
    expect(warehouseDraft().address).toBe("");
    expect(() =>
      buildWarehouse({
        ...warehouseDraft(warehouse),
        expectedRevision: undefined,
      })
    ).toThrow();
  });
  it("留白期限為 null 而非任意啟用", () => {
    expect(integer("", "期限", true)).toBeNull();
    expect(
      mallAdminInputs.saveSettings.parse({
        enabled: true,
        paymentWindowHours: null,
        notices: [],
        expectedRevision: 1,
      }).paymentWindowHours
    ).toBeNull();
    expect(() => integer("1.5", "庫存")).toThrow();
  });
  it("核款只允許待審且有憑證", () => {
    expect(paymentReviewBlock(payment({ status: "REVIEWING" }))).toBeNull();
    expect(paymentReviewBlock(payment())).not.toBeNull();
    expect(
      paymentReviewBlock(payment({ status: "REVIEWING", proofUrl: null }))
    ).not.toBeNull();
  });
  it("核款未核准不可出貨", () => {
    const o = order();
    o.payments[0].status = "REVIEWING";
    expect(fulfillBlock(o, o.groups[0])).not.toBeNull();
    o.payments[0].status = "APPROVED";
    expect(fulfillBlock(o, o.groups[0])).toBeNull();
  });
  it("直送未知附加費、零元未同意、過期報價皆阻擋出貨", () => {
    const o = order();
    const g = o.groups[0];
    g.deliveryMode = "DIRECT_TW";
    g.extraChargeStatus = "UNCONFIRMED";
    expect(fulfillBlock(o, g)).not.toBeNull();
    g.quoteRevision = 1;
    g.quotes = [
      {
        id: 30,
        orderId: 10,
        groupId: 14,
        revision: 1,
        amount: "0.00",
        description: "測試無附加費",
        status: "QUOTED",
        acceptedAt: null,
        createdAt: iso,
      },
    ];
    expect(fulfillBlock(o, g)).not.toBeNull();
    g.quotes[0].status = "ACCEPTED";
    g.quotes[0].acceptedAt = iso;
    g.extraChargeStatus = "NOT_REQUIRED";
    expect(fulfillBlock(o, g)).toBeNull();
    g.quoteRevision = 2;
    expect(fulfillBlock(o, g)).not.toBeNull();
  });
  it("非零附加費必須對應補款核准", () => {
    const o = order();
    const g = o.groups[0];
    g.deliveryMode = "DIRECT_TW";
    g.extraChargeStatus = "PAID";
    g.quoteRevision = 1;
    g.quotes = [
      {
        id: 30,
        orderId: 10,
        groupId: 14,
        revision: 1,
        amount: "100.25",
        description: "測試附加費",
        status: "ACCEPTED",
        acceptedAt: iso,
        createdAt: iso,
      },
    ];
    expect(fulfillBlock(o, g)).not.toBeNull();
    o.payments.push(
      payment({
        id: 31,
        groupId: 14,
        quoteId: 30,
        purpose: "EXTRA",
        amount: "100.25",
        status: "REVIEWING",
      })
    );
    expect(fulfillBlock(o, g)).not.toBeNull();
    o.payments[1].status = "APPROVED";
    expect(fulfillBlock(o, g)).toBeNull();
  });
  it("不能部分配送就結案／未核款或待退貨開票", () => {
    const o = order();
    expect(completeBlock(o, o.groups[0])).not.toBeNull();
    o.groups[0].status = "FULFILLED";
    o.items[0].fulfilledAt = iso;
    expect(completeBlock(o, o.groups[0])).toBeNull();
    expect(invoiceBlock(o)).toBeNull();
    o.payments[0].status = "PENDING";
    expect(invoiceBlock(o)).not.toBeNull();
  });
  it("已出貨未實收、已回庫與已釋放不可重複回庫", () => {
    const o = order();
    expect(safeRestockIds(o)).toEqual([13]);
    o.items[0].fulfilledAt = iso;
    expect(safeRestockIds(o)).toEqual([]);
    o.items[0].receivedBackAt = iso;
    expect(safeRestockIds(o)).toEqual([13]);
    o.items[0].restockedAt = iso;
    expect(safeRestockIds(o)).toEqual([]);
  });
  it("品項不可空白／混入別組／重複", () => {
    expect(selectedItemIds([13], [13, 14])).toEqual([13]);
    expect(() => selectedItemIds([], [13])).toThrow();
    expect(() => selectedItemIds([13, 13], [13])).toThrow();
    expect(() => selectedItemIds([99], [13])).toThrow();
  });
  it("表單顯示首個驗證訊息", () =>
    expect(errorMessage({ issues: [{ message: "請填寫地址" }] })).toBe(
      "請填寫地址"
    ));
});

describe("V394 web-admin SSR 完整頁面與安全狀態", () => {
  it("商品頁實際兩價、SKU、倉庫與營業設定，桌機表格窄屏hybrid", () => {
    const html = render(createElement(AdminMallProducts));
    expect(html).toContain("NT$ 1,200.25");
    expect(html).toContain("NT$ 2,400.75");
    expect(html).toContain("TEST-SKU");
    expect(html).toContain("商城營業與付款期限設定");
    expect(html).toContain("<table");
    expect(hooks.mutate).not.toHaveBeenCalled();
  });
  it("商品編輯包含圖片、三種組合、兩價、庫存與已預留", () => {
    const html = render(
      createElement(ProductEditor, {
        product,
        warehouses: [warehouse],
        busy: false,
        onSave: vi.fn(),
        onCancel: vi.fn(),
      })
    );
    for (const text of [
      "商品詳細說明",
      "商品圖片",
      "SKU 編號",
      "顏色",
      "尺寸",
      "款式",
      "送倉價",
      "直送台灣價",
      "實體庫存",
      "已預留 2",
      "啟用此規格",
    ])
      expect(html).toContain(text);
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>not executable");
  });
  it("預購編輯顯示上限、交期、分批與既有規格停用", () => {
    const p = {
      ...product,
      skus: [
        {
          ...product.skus[0],
          saleMode: "PREORDER" as const,
          preorderLimit: 5,
          leadTimeDays: 30,
        },
      ],
    };
    const html = render(
      createElement(ProductEditor, {
        product: p,
        warehouses: [warehouse],
        busy: false,
        onSave: vi.fn(),
        onCancel: vi.fn(),
      })
    );
    expect(html).toContain("預購可售上限");
    expect(html).toContain("預購交期");
    expect(html).not.toContain("移除此新規格");
  });
  it("settings null 期限欄位留白，沒有第二套銀行表單", () => {
    const html = render(createElement(CommerceSettings));
    expect(html).toContain('type="number"');
    expect(html).toContain('value=""');
    expect(html).toContain("不啟用自動到期");
    expect(html).not.toMatch(/value="(24|48)"/);
    expect(html).not.toContain("accountNumber");
  });
  it("讀取失敗顯示重試、沒有假商品或假價", () => {
    Object.assign(hooks.products, {
      data: undefined,
      error: { message: "商品讀取失敗" },
    });
    const html = render(createElement(AdminMallProducts));
    expect(html).toContain("商品讀取失敗");
    expect(html).toContain("重新載入");
    expect(html).not.toContain("NT$");
  });
  it("沒有啟用倉庫阻止新增商品", () => {
    hooks.warehouses.data = [];
    const html = render(createElement(AdminMallProducts));
    expect(button(html, "新增商品")).toContain("disabled");
    expect(html).toContain("請先在倉庫管理建立");
  });
  it("待核款數反覆開頁不清零、不呼叫 mutation", () => {
    for (let i = 0; i < 2; i++) {
      const html = render(createElement(AdminMallOrders));
      expect(html).toContain("6 筆待核款");
    }
    expect(hooks.countQuery).toHaveBeenCalledTimes(2);
    expect(hooks.count.data?.count).toBe(6);
    expect(hooks.mutate).not.toHaveBeenCalled();
  });
  it("計數失敗不顯示假的零", () => {
    Object.assign(hooks.count, {
      data: undefined,
      error: { message: "計數失敗" },
    });
    const html = render(createElement(AdminMallOrders));
    expect(html).toContain("重試待核款計數");
    expect(html).not.toContain("0 筆待核款");
  });
  it("付款憑證縮圖與核准拒絕只出現在真實待核款", () => {
    const html = render(
      createElement(PaymentReview, {
        payment: payment({ status: "REVIEWING" }),
        refresh,
      })
    );
    expect(html).toContain("查看原始憑證");
    expect(html).toContain("核准款項");
    expect(html).toContain("拒絕／退回憑證");
    const approved = render(
      createElement(PaymentReview, { payment: payment(), refresh })
    );
    expect(approved).not.toContain("核准款項");
  });
  it("直送待确认费展示提醒且配送按鈕阻擋", () => {
    const o = order();
    const g = o.groups[0];
    g.deliveryMode = "DIRECT_TW";
    g.extraChargeStatus = "UNCONFIRMED";
    const html = render(
      createElement(FulfillmentGroup, { order: o, group: g, refresh })
    );
    expect(html).toContain("未知費用不視為零");
    expect(html).toContain("提出／更新附加費報價");
    expect(button(html, "登記配送／分批出貨")).toContain("disabled");
  });
  it("倉庫沒有刪除、預設倉不可停用", () => {
    const html = render(createElement(AdminWarehouses));
    expect(html).toContain("測試倉地址");
    expect(html).not.toMatch(/>刪除<|>永久刪除</);
    expect(button(html, "停用")).toContain("disabled");
    expect(html).not.toContain("<table");
  });
  it("倉庫錯誤與空狀態可重試且不 seed", () => {
    Object.assign(hooks.warehouses, {
      data: undefined,
      error: { message: "倉庫讀取失敗" },
    });
    const html = render(createElement(AdminWarehouses));
    expect(html).toContain("重新載入");
    expect(hooks.mutate).not.toHaveBeenCalled();
  });
  it("詳情購買會員與收件人分開且完整快照", () => {
    const html = render(
      createElement(OrderDetailView, { order: order(), refresh })
    );
    expect(html).toContain("測試購買會員");
    expect(html).toContain("測試訂單收件人");
    expect(html).toContain("此訂單收件人（與購買會員分開）");
    expect(html).toContain("未啟用自動到期");
    expect(html).toContain("商城發票");
    expect(html).toContain("訂單操作紀錄");
  });
  it("刪帳訂單不查詢另一位會員", () => {
    const o = order();
    o.userId = null;
    const html = render(createElement(OrderDetailView, { order: o, refresh }));
    expect(html).toContain("帳戶已移除");
    expect(hooks.memberQuery).toHaveBeenCalledWith(
      { id: 1 },
      { enabled: false, retry: false }
    );
    expect(html).not.toContain("測試購買會員");
  });
  it("退款只提供人工紀錄並不宣稱自動退回", () => {
    const o = order();
    const request = {
      id: 99,
      orderId: 10,
      status: "APPROVED" as const,
      reason: "測試取消申請",
      reviewReason: "測試核准",
      refundedAmount: null,
      bankReference: null,
      refundedAt: null,
      requestedAt: iso,
      reviewedAt: iso,
      receivedAt: null,
    };
    const html = render(
      createElement(ReturnReview, { order: o, request, refresh })
    );
    expect(html).toContain("登記人工銀行退款");
    expect(html).not.toContain("自動退款成功");
  });
  it("商品卡無 placeholder 價格或原始 HTML 執行", () => {
    const html = render(
      createElement(ProductCard, {
        product,
        busy: false,
        edit: vi.fn(),
        toggle: vi.fn(),
      })
    );
    expect(html).not.toContain("示意");
    expect(html).not.toContain("來源");
    expect(html).not.toContain("工程");
  });
});
