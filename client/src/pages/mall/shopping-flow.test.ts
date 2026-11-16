import { describe, expect, it } from "vitest";
import type {
  MallCartDTO,
  MallCartItemDTO,
  MallOrderSummaryDTO,
} from "@shared/mall";
import { cartReviewSignature, checkoutView, chosenItems } from "./helpers";
import { matchesOrderTab } from "./Orders";

const item = (id: number, extra: Partial<MallCartItemDTO> = {}) =>
  ({
    id,
    quantity: 1,
    selected: true,
    available: true,
    currentPrice: "123.45",
    lineTotal: "123.45",
    deliveryMode: "WAREHOUSE",
    sku: { saleMode: "IN_STOCK", leadTimeDays: null, batchKey: "" },
    warehouse: { id: 1 },
    ...extra,
  }) as MallCartItemDTO;
const cart: MallCartDTO = {
  items: [item(1), item(2, { lineTotal: "234.56" })],
  subtotal: "358.01",
  currency: "TWD",
};
const order = {
  id: 1,
  status: "OPEN",
  paymentStatus: "PENDING",
} as MallOrderSummaryDTO;

describe("立即購買使用真購物車子集", () => {
  it("普通結帳保留伺服器完整購物車與合計", () =>
    expect(checkoutView(cart, "")).toBe(cart));
  it("只結帳目標規格且精確使用明細金額", () => {
    const view = checkoutView(cart, "?item=2");
    expect(view.items.map(item => item.id)).toEqual([2]);
    expect(view.subtotal).toBe("234.56");
    expect(chosenItems(view).map(item => item.id)).toEqual([2]);
    expect(cart.items.every(item => item.selected)).toBe(true);
  });
  it.each([
    "?item=",
    "?item=0",
    "?item=2x",
    "?item=-1",
    "?item=1&item=2",
    "?item=999",
  ])("%s不意外結帳其他商品", search => {
    const view = checkoutView(cart, search);
    expect(view.items).toEqual([]);
    expect(chosenItems(view)).toEqual([]);
    expect(view.subtotal).toBe("0.00");
  });
  it("未選取或不可售品項仍不能結帳", () => {
    for (const extra of [{ selected: false }, { available: false }]) {
      expect(
        chosenItems(
          checkoutView({ ...cart, items: [item(1, extra)] }, "item=1")
        )
      ).toEqual([]);
    }
  });
  it("目標價格變更必须重新核對；非本次規格不影響核對簽章", () => {
    const signature = cartReviewSignature(checkoutView(cart, "item=2"));
    expect(
      cartReviewSignature(
        checkoutView(
          { ...cart, items: [item(1, { lineTotal: "999.99" }), cart.items[1]] },
          "item=2"
        )
      )
    ).toBe(signature);
    expect(
      cartReviewSignature(
        checkoutView(
          { ...cart, items: [cart.items[0], item(2, { lineTotal: "235.56" })] },
          "item=2"
        )
      )
    ).not.toBe(signature);
  });
});
describe("本頁訂單狀態篩選不偽造配送狀態", () => {
  it("待轉帳含需重新提供憑證，不包含取消／逾期", () => {
    expect(matchesOrderTab(order, "PAYMENT")).toBe(true);
    expect(
      matchesOrderTab({ ...order, paymentStatus: "REJECTED" }, "PAYMENT")
    ).toBe(true);
    expect(matchesOrderTab({ ...order, status: "CANCELLED" }, "PAYMENT")).toBe(
      false
    );
    expect(matchesOrderTab({ ...order, status: "EXPIRED" }, "PAYMENT")).toBe(
      false
    );
  });
  it("核款中不視為已核款，處理中僅取OPEN與APPROVED", () => {
    expect(
      matchesOrderTab({ ...order, paymentStatus: "REVIEWING" }, "REVIEW")
    ).toBe(true);
    expect(
      matchesOrderTab({ ...order, paymentStatus: "REVIEWING" }, "PROCESSING")
    ).toBe(false);
    expect(
      matchesOrderTab({ ...order, paymentStatus: "APPROVED" }, "PROCESSING")
    ).toBe(true);
  });
  it("完成與全部以真訂單狀態判斷", () => {
    expect(
      matchesOrderTab({ ...order, status: "COMPLETED" }, "COMPLETED")
    ).toBe(true);
    expect(matchesOrderTab(order, "COMPLETED")).toBe(false);
    expect(matchesOrderTab({ ...order, status: "EXPIRED" }, "ALL")).toBe(true);
  });
});

describe("商城離線測試環境隔離", () => {
  it("不帶資料庫連線或dotenv預設", () => {
    expect(process.env.DATABASE_URL).toBeUndefined();
    expect(process.env.TEST_DATABASE_URL).toBeUndefined();
    expect(process.env.V394_ALLOW_DB_INTEGRATION).toBeUndefined();
  });
});
