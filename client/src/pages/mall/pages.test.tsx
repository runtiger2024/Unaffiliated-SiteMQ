import { describe, expect, it, vi, beforeEach } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type {
  MallConfigDTO,
  MallOrderDTO,
  MallPaymentDTO,
  MallPaymentInfoDTO,
  MallProductDTO,
  MallCartDTO,
  Paginated,
  MallOrderSummaryDTO,
} from "@shared/mall";

const state = vi.hoisted(() => ({
  authenticated: false,
  id: "1",
  path: "/mall",
  search: "",
  loading: false,
  error: false,
  config: {
    enabled: true,
    warehouses: [],
    paymentWindowHours: null,
    notices: [],
  } as MallConfigDTO,
  product: null as MallProductDTO | null,
  catalog: {
    items: [],
    total: 0,
    page: 1,
    limit: 12,
    hasMore: false,
  } as Paginated<MallProductDTO>,
  cart: { items: [], subtotal: "0.00", currency: "TWD" } as MallCartDTO,
  orders: {
    items: [],
    total: 0,
    page: 1,
    limit: 15,
    hasMore: false,
  } as Paginated<MallOrderSummaryDTO>,
  order: null as MallOrderDTO | null,
  payment: null as MallPaymentInfoDTO | null,
  calls: [] as string[],
}));
vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({
    user: state.authenticated ? { id: 99 } : null,
    loading: false,
    error: null,
    refresh: vi.fn(),
  }),
}));
vi.mock("wouter", () => ({
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: import("react").ReactNode;
  }) => createElement("a", { href, ...rest }, children),
  useSearch: () => state.search,
  useRoute: () => [true, { id: state.id }],
  useLocation: () => [state.path, vi.fn()],
}));
vi.mock("@/lib/trpc", () => {
  const query = (name: string, data: () => unknown) => ({
    useQuery: (_input?: unknown, opts?: { enabled?: boolean }) => {
      if (opts?.enabled !== false) state.calls.push(name);
      return {
        data: opts?.enabled === false ? undefined : data(),
        isLoading: state.loading,
        isFetching: false,
        error: state.error ? { data: { code: "INTERNAL_SERVER_ERROR" } } : null,
        refetch: vi.fn(),
      };
    },
  });
  const mutation = () => ({
    useMutation: () => ({
      isPending: false,
      mutate: vi.fn(),
      mutateAsync: vi.fn(),
    }),
  });
  const util = { invalidate: vi.fn(), setData: vi.fn() };
  return {
    trpc: {
      useUtils: () => ({ mall: { cart: util, orders: util } }),
      mall: {
        config: query("config", () => state.config),
        listProducts: query("listProducts", () => state.catalog),
        product: query("product", () => state.product),
        cart: query("cart", () => state.cart),
        orders: query("orders", () => state.orders),
        order: query("order", () => state.order),
        paymentInfo: query("paymentInfo", () => state.payment),
        addCart: mutation(),
        updateCart: mutation(),
        removeCart: mutation(),
        checkout: mutation(),
        submitPaymentProof: mutation(),
        acceptExtraCharge: mutation(),
        cancel: mutation(),
      },
    },
  };
});
// Effects cannot mount on SSR; isolate account authorization gating while testing all page render branches.
vi.mock("./components", async importOriginal => {
  const actual = await importOriginal<typeof import("./components")>();
  return {
    ...actual,
    MallAccountGate: ({ children }: { children: import("react").ReactNode }) =>
      state.authenticated
        ? children
        : createElement("p", null, "登入後即可查看購物車與訂單"),
  };
});
import Mall from "./Mall";
import Product from "./Product";
import Cart from "./Cart";
import Checkout from "./Checkout";
import Orders from "./Orders";
import { checkoutView } from "./helpers";
import OrderDetail, { assertCanCancelDirectly } from "./OrderDetail";

const warehouse = {
  id: 1,
  code: "TEST_W",
  name: "測試指定倉",
  recipient: "測試收件",
  phone: "TEST_PHONE",
  postalCode: "",
  address: "測試地址",
  isDefault: true,
};
const product: MallProductDTO = {
  id: 1,
  name: "測試商品",
  description: "<script>alert('test')</script>",
  imageUrls: ["https://example.test/photo.png"],
  warehouseId: 1,
  warehouse,
  isActive: true,
  sortOrder: 0,
  skus: [
    {
      id: 1,
      productId: 1,
      skuCode: "TEST_SKU",
      color: "藍",
      size: "小",
      style: "標準",
      imageUrl: null,
      warehousePrice: "123.45",
      directPrice: "234.56",
      saleMode: "PREORDER",
      availableQuantity: 2,
      leadTimeDays: 10,
      batchKey: "",
      isActive: true,
    },
  ],
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};
const payment: MallPaymentDTO = {
  id: 1,
  orderId: 1,
  groupId: null,
  quoteId: null,
  purpose: "BASE",
  amount: "123.45",
  currency: "TWD",
  status: "REVIEWING",
  proofUrl: "https://example.test/proof.png",
  bankLastFive: null,
  note: null,
  submittedAt: "2026-01-01T00:00:00Z",
  reviewedAt: null,
  reviewReason: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};
const order: MallOrderDTO = {
  id: 1,
  orderNo: "TEST_ORDER",
  status: "OPEN",
  paymentStatus: "REVIEWING",
  amount: "123.45",
  currency: "TWD",
  expiresAt: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  invoiceStatus: "NONE",
  recipientSnapshot: {
    name: "測試會員",
    phone: "TEST_PHONE",
    address: "測試地址",
  },
  invoiceSnapshot: { taxId: "", invoiceTitle: "", email: "", type: "PERSONAL" },
  customerNote: null,
  paymentWindowHours: null,
  groups: [],
  items: [],
  payments: [payment],
  returns: [],
  events: [],
  invoiceNumber: null,
};
function render(component: () => import("react").ReactNode): string {
  return renderToStaticMarkup(createElement(component));
}
beforeEach(() => {
  state.authenticated = false;
  state.calls = [];
  state.loading = false;
  state.error = false;
  state.id = "1";
  state.path = "/mall";
  state.search = "";
  state.config = {
    enabled: true,
    warehouses: [],
    paymentWindowHours: null,
    notices: [],
  };
  state.product = product;
  state.catalog = { items: [], total: 0, page: 1, limit: 12, hasMore: false };
  state.cart = { items: [], subtotal: "0.00", currency: "TWD" };
  state.orders = { items: [], total: 0, page: 1, limit: 15, hasMore: false };
  state.order = order;
  state.payment = {
    orderId: 1,
    orderNo: "TEST_ORDER",
    bankInfo: {
      bankName: "TEST_BANK",
      branchName: "TEST_BRANCH",
      accountNumber: "TEST_ACCOUNT",
      accountName: "TEST_HOLDER",
    },
    payments: [payment],
    amount: "123.45",
    currency: "TWD",
    expiresAt: null,
  };
});

describe("公開商城正常訪客", () => {
  it("可瀏覽商品不跳會員側欄", () => {
    state.catalog.items = [product];
    state.catalog.total = 1;
    const html = render(Mall);
    expect(html).toContain("測試商品");
    expect(html).toContain("123.45");
    expect(html).toContain('href="/mall/product/1"');
    expect(state.calls).toContain("listProducts");
    expect(html).not.toContain("管理員");
  });
  it("關閉購物仍保留訂單入口並不取目錄", () => {
    state.config.enabled = false;
    const html = render(Mall);
    expect(html).toContain("暫未開放購物");
    expect(html).toContain('href="/mall/orders"');
    expect(state.calls).not.toContain("listProducts");
  });
  it("錯誤不顯示成零商品或假價格", () => {
    state.error = true;
    const html = render(Mall);
    expect(html).toContain("重新載入");
    expect(html).not.toContain("NT$ 0");
  });
  it("空目錄有真實空態", () => {
    expect(render(Mall)).toContain("目前尚無可選購商品");
  });
  it("商品規格兩价/限量預購均顯示，介紹純文字 escape", () => {
    const html = render(Product);
    expect(html).toContain("234.56");
    expect(html).toContain("123.45");
    expect(html).toContain("可售 2 件");
    expect(html).toContain("10 天");
    expect(html).toContain("顏色：藍");
    expect(html).toContain("請先選擇規格");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
  it("非法商品 id 不查商品", () => {
    state.id = "1x";
    expect(render(Product)).toContain("找不到此商品");
    expect(state.calls).not.toContain("product");
  });
});
describe("會員動作與正式訂單狀態", () => {
  it.each([Cart, Checkout, Orders, OrderDetail])("訪客不取受保護內容", page => {
    expect(render(page)).toContain("登入後");
    expect(state.calls).not.toContain("cart");
    expect(state.calls).not.toContain("orders");
    expect(state.calls).not.toContain("order");
    expect(state.calls).not.toContain("paymentInfo");
  });
  it("正式購物車明細與結帳顯示伺服器價格，不代算附加費零元", () => {
    state.authenticated = true;
    state.cart = {
      items: [
        {
          id: 1,
          productId: 1,
          skuId: 1,
          quantity: 2,
          deliveryMode: "DIRECT_TW",
          selected: true,
          product,
          sku: product.skus[0],
          warehouse,
          currentPrice: "234.56",
          lineTotal: "469.12",
          available: true,
          unavailableReason: null,
          updatedAt: "2026-01-01T00:00:00Z",
        },
      ],
      subtotal: "469.12",
      currency: "TWD",
    };
    const cartHtml = render(Cart);
    expect(cartHtml).toContain("469.12");
    expect(cartHtml).toContain("更新");
    expect(cartHtml).toContain("移除");
    const checkoutHtml = render(Checkout);
    expect(checkoutHtml).toContain("469.12");
    expect(checkoutHtml).toContain("企業發票");
    expect(checkoutHtml).toContain("發票 Email");
    expect(checkoutHtml).toContain("完整台灣收件地址");
    expect(checkoutHtml).toContain("不視為零元");
    expect(checkoutHtml).not.toContain("NT$ 0");
  });
  it("未付款可上傳憑證並提供末五碼", () => {
    state.authenticated = true;
    state.payment = {
      ...state.payment!,
      payments: [{ ...payment, status: "PENDING", proofUrl: null }],
    };
    const html = render(OrderDetail);
    expect(html).toContain("選擇照片");
    expect(html).toContain("轉出帳號末五碼");
    expect(html).toContain("送出憑證・等待核款");
  });
  it("未確認報價不視為零元，也不能無報價同意", () => {
    state.authenticated = true;
    state.order = {
      ...order,
      groups: [
        {
          id: 2,
          orderId: 1,
          deliveryMode: "DIRECT_TW",
          warehouseId: 1,
          saleMode: "IN_STOCK",
          batchKey: "",
          warehouseSnapshot: warehouse,
          recipientSnapshot: order.recipientSnapshot,
          status: "PENDING",
          extraChargeStatus: "UNCONFIRMED",
          quoteRevision: 0,
          trackingNumber: null,
          carrier: null,
          fulfilledAt: null,
          completedAt: null,
          items: [],
          quotes: [],
        },
      ],
    };
    const html = render(OrderDetail);
    expect(html).toContain("另計費用待客服確認");
    expect(html).not.toContain("查看並同意報價");
    expect(html).not.toContain("報價：NT$ 0");
  });
  it("客服零元報價仍須顧客明確同意", () => {
    state.authenticated = true;
    state.order = {
      ...order,
      groups: [
        {
          id: 2,
          orderId: 1,
          deliveryMode: "DIRECT_TW",
          warehouseId: 1,
          saleMode: "IN_STOCK",
          batchKey: "",
          warehouseSnapshot: warehouse,
          recipientSnapshot: order.recipientSnapshot,
          status: "PENDING",
          extraChargeStatus: "QUOTED",
          quoteRevision: 1,
          trackingNumber: null,
          carrier: null,
          fulfilledAt: null,
          completedAt: null,
          items: [],
          quotes: [
            {
              id: 2,
              orderId: 1,
              groupId: 2,
              revision: 1,
              amount: "0.00",
              description: "測試客服確認無額外費用",
              status: "QUOTED",
              acceptedAt: null,
              createdAt: "2026-01-01T00:00:00Z",
            },
          ],
        },
      ],
    };
    const html = render(OrderDetail);
    expect(html).toContain("報價：NT$ 0");
    expect(html).toContain("查看並同意報價");
    expect(html).toContain("測試客服確認無額外費用");
  });
  it("補款與基礎付款分開顯示完整款項", () => {
    state.authenticated = true;
    state.payment = {
      ...state.payment!,
      payments: [
        payment,
        {
          ...payment,
          id: 2,
          groupId: 2,
          quoteId: 2,
          purpose: "EXTRA",
          amount: "300.50",
          status: "PENDING",
          proofUrl: null,
        },
      ],
    };
    const html = render(OrderDetail);
    expect(html).toContain("客服另計費用補款");
    expect(html).toContain("300.50");
    expect(html).toContain("請全額補款，不分訂金／尾款");
  });
  it("空購物車不假補商品", () => {
    state.authenticated = true;
    expect(render(Cart)).toContain("還沒有商品");
  });
  it("結帳無勾選品項先返回購物車", () => {
    state.authenticated = true;
    expect(render(Checkout)).toContain("先勾選可結帳商品");
  });
  it("購物停用仍可讀會員訂單與銀行資訊", () => {
    state.authenticated = true;
    state.config.enabled = false;
    const html = render(OrderDetail);
    expect(html).toContain("TEST_ORDER");
    expect(html).toContain("TEST_BANK");
    expect(html).toContain("TEST_ACCOUNT");
    expect(state.calls).toContain("paymentInfo");
  });
  it("待核款不顯示成已付款且不提供重複上傳", () => {
    state.authenticated = true;
    const html = render(OrderDetail);
    expect(html).toContain("待核款");
    expect(html).not.toMatch(/>已核款<\/span>/);
    expect(html).not.toContain("選擇照片");
    expect(html).toContain("請勿重複上傳或重複轉帳");
  });
  it("訂單詳情 SSR 不顯示退貨退款 UI 並保留採購提醒", () => {
    state.authenticated = true;
    const html = render(OrderDetail);
    expect(html).toContain("完成核款後安排採購");
    expect(html).not.toContain("申請退貨");
    expect(html).not.toContain("退款");
  });
  it("未付款取消 callback guard 僅接受可直接取消的訂單", () => {
    expect(() => assertCanCancelDirectly(order)).toThrow();
    expect(() =>
      assertCanCancelDirectly({
        ...order,
        paymentStatus: "PENDING",
        payments: [{ ...payment, status: "PENDING", proofUrl: null }],
      })
    ).not.toThrow();
    expect(() =>
      assertCanCancelDirectly({
        ...order,
        payments: [{ ...payment, status: "APPROVED", proofUrl: "proof" }],
      })
    ).toThrow();
  });
  it("銀行讀取失敗不提供未確認帳號", () => {
    state.authenticated = true;
    state.payment = null;
    const html = render(OrderDetail);
    expect(html).not.toContain("TEST_ACCOUNT");
  });
  it("發票未開立不假顯示查看連結", () => {
    state.authenticated = true;
    expect(render(OrderDetail)).not.toContain('href="/dashboard/invoices"');
    state.order = {
      ...order,
      invoiceStatus: "ISSUED",
      invoiceNumber: "TEST_INVOICE",
    };
    expect(render(OrderDetail)).toContain('href="/dashboard/invoices"');
  });
  it("訂單列表輸出正式付款與訂單兩種狀態", () => {
    state.authenticated = true;
    state.orders.items = [order];
    const html = render(Orders);
    expect(html).toContain("處理中");
    expect(html).toContain("待核款");
    expect(html).toContain('href="/mall/orders/1"');
  });
});

describe("V395商城局部鵝黃與真購物動線", () => {
  it.each([Mall, Product, Cart, Checkout, Orders, OrderDetail])(
    "每頁使用商城專用shell，沒有巢狀anchor",
    page => {
      state.authenticated = true;
      const html = render(page);
      expect(html).toContain('class="mall-theme min-h-screen"');
      let anchors = 0;
      for (const tag of html.match(/<\/?a(?:\s[^>]*|)>/g) ?? []) {
        if (tag.startsWith("</")) anchors -= 1;
        else {
          expect(anchors).toBe(0);
          anchors += 1;
        }
      }
      expect(anchors).toBe(0);
    }
  );
  it("搜尋與供貨排序均有真UI，沒有報告hero或假促銷", () => {
    state.catalog.items = [product];
    const html = render(Mall);
    expect(html).toContain('role="search"');
    expect(html).toContain('aria-label="商品供貨篩選"');
    expect(html).toContain('value="WAREHOUSE_PRICE_ASC"');
    expect(html).toContain("送倉價：低到高");
    expect(html).toContain("mall-product-grid");
    expect(html).not.toContain("配送方式一次安排");
    for (const claim of ["銷量", "五星", "免運", "倒計時", "優惠券"])
      expect(html).not.toContain(claim);
  });
  it("商品提供規格彈窗觸發與底部操作，桌面未選規格仍disabled", () => {
    const html = render(Product);
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain("mall-product-mobile-buy");
    expect(html).toContain("立即購買");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>請先選擇規格<\/button>/);
    state.product = {
      ...product,
      skus: [{ ...product.skus[0], availableQuantity: 0 }],
    };
    expect(render(Product)).toContain("目前售完");
  });
  it("立即購買結帳只呈現目標規格，未知目標不結其他商品", () => {
    state.authenticated = true;
    state.cart = {
      items: [1, 2].map(id => ({
        id,
        productId: 1,
        skuId: id,
        quantity: 1,
        deliveryMode: "WAREHOUSE",
        selected: true,
        product: {
          ...product,
          name: id === 1 ? "目標規格商品" : "其他購物車商品",
        },
        sku: product.skus[0],
        warehouse,
        currentPrice: "123.45",
        lineTotal: "123.45",
        available: true,
        unavailableReason: null,
        updatedAt: "2026-01-01T00:00:00Z",
      })),
      subtotal: "246.90",
      currency: "TWD",
    };
    state.search = "item=1";
    const html = render(Checkout);
    expect(html).toContain("目標規格商品");
    expect(html).not.toContain("其他購物車商品</p>");
    expect(html).toContain("本次只結帳此規格");
    expect(html).not.toContain("246.90");
    expect(checkoutView(state.cart, state.search).subtotal).toBe("123.45");
    state.search = "item=999";
    expect(render(Checkout)).toContain("請先勾選可結帳商品");
  });
  it("訂單狀態切換明確僅篩選本頁，不稱全商城／全部會員訂單", () => {
    state.authenticated = true;
    state.orders.items = [order];
    const html = render(Orders);
    expect(html).toContain('aria-label="本頁訂單狀態篩選"');
    expect(html).toContain("狀態切換僅篩選本頁");
    expect(html).not.toContain("待收貨");
  });
});

describe("V395歷史狀態不重新宣傳已移除服務", () => {
  it("客戶訂單與列表以中性客服狀態呈現歷史資料", () => {
    state.authenticated = true;
    state.order = {
      ...order,
      status: "RETURNED",
      paymentStatus: "REFUNDED",
      payments: [{ ...payment, status: "REFUNDED" }],
    };
    state.orders.items = [state.order];
    state.payment = {
      ...state.payment!,
      payments: [{ ...payment, status: "REFUNDED" }],
    };
    for (const page of [Orders, OrderDetail]) {
      const html = render(page);
      expect(html).toContain("客服已處理");
      expect(html).not.toContain("退貨");
      expect(html).not.toContain("退款");
    }
  });
});

describe("V395最低送倉價回傳契約", () => {
  it("優先使用伺服器最低送倉價，混合供貨規格仍清楚提示", () => {
    state.catalog.items = [{ ...product, fromWarehousePrice: "100.00" }];
    const html = render(Mall);
    expect(html).toContain("NT$ 100");
    expect(html).toContain("起價為商品可售規格的最低價格");
    expect(html).not.toContain("伺服器分頁");
  });
  it("null代表無有效起價，不以舊SKU起價覆蓋", () => {
    state.catalog.items = [{ ...product, fromWarehousePrice: null }];
    expect(render(Mall)).toContain("暫無可售規格");
  });
});
