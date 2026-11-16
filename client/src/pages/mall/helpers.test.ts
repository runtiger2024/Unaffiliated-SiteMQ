import { webcrypto } from "node:crypto";
import { describe, expect, it } from "vitest";
import type {
  MallCartDTO,
  MallCartItemDTO,
  MallFulfillmentGroupDTO,
  MallInputs,
  MallOrderDTO,
  MallPaymentDTO,
  MallProductDTO,
  MallSkuDTO,
} from "@shared/mall";
import {
  canonicalCheckout,
  cartGroups,
  cartReviewSignature,
  checkoutPayload,
  checkoutRetryKey,
  chosenItems,
  clearRetryKey,
  currentQuote,
  definitiveCheckoutFailure,
  directCancel,
  errorMessage,
  imageUrl,
  minimumPrice,
  money,
  proofAllowed,
  quantityValue,
  routeId,
  saleText,
  skuText,
  type RetryStorage,
} from "./helpers";

const warehouse = {
  id: 1,
  code: "TEST_W",
  name: "測試倉",
  recipient: "測試收件",
  phone: "TEST_PHONE",
  postalCode: "",
  address: "測試地址",
  isDefault: true,
};
const recipient = {
  name: "測試會員",
  phone: "TEST_PHONE",
  address: "測試地址",
};
const invoice = {
  taxId: "",
  invoiceTitle: "",
  email: "",
  type: "PERSONAL" as const,
};
const sku: MallSkuDTO = {
  id: 1,
  productId: 1,
  skuCode: "TEST_SKU",
  color: "藍",
  size: "小",
  style: "標準",
  imageUrl: null,
  warehousePrice: "123.45",
  directPrice: "234.56",
  saleMode: "IN_STOCK",
  availableQuantity: 5,
  leadTimeDays: null,
  batchKey: "",
  isActive: true,
};
const product: MallProductDTO = {
  id: 1,
  name: "測試商品",
  description: "測試文字",
  imageUrls: [],
  warehouseId: 1,
  warehouse,
  isActive: true,
  sortOrder: 0,
  skus: [sku],
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};
function line(
  id: number,
  overrides: Partial<MallCartItemDTO> = {}
): MallCartItemDTO {
  return {
    id,
    productId: 1,
    skuId: 1,
    quantity: 1,
    deliveryMode: "WAREHOUSE",
    selected: true,
    product,
    sku,
    warehouse,
    currentPrice: "123.45",
    lineTotal: "123.45",
    available: true,
    unavailableReason: null,
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}
function cart(items: MallCartItemDTO[]): MallCartDTO {
  return { items, subtotal: "123.45", currency: "TWD" };
}
function payment(status: MallPaymentDTO["status"] = "PENDING"): MallPaymentDTO {
  return {
    id: 1,
    orderId: 1,
    groupId: null,
    quoteId: null,
    purpose: "BASE",
    amount: "123.45",
    currency: "TWD",
    status,
    proofUrl: null,
    bankLastFive: null,
    note: null,
    submittedAt: null,
    reviewedAt: null,
    reviewReason: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
}
function order(): MallOrderDTO {
  return {
    id: 1,
    orderNo: "TEST_ORDER",
    status: "OPEN",
    paymentStatus: "PENDING",
    amount: "123.45",
    currency: "TWD",
    expiresAt: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    invoiceStatus: "NONE",
    recipientSnapshot: recipient,
    invoiceSnapshot: invoice,
    customerNote: null,
    paymentWindowHours: null,
    groups: [],
    items: [],
    payments: [payment()],
    returns: [],
    events: [],
    invoiceNumber: null,
  };
}
const draft: Omit<MallInputs["checkout"], "idempotencyKey"> = {
  cartItemIds: [2, 1],
  recipient,
  invoice: {},
  customerNote: "test",
};
function memory(): RetryStorage & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value);
    },
    removeItem: key => {
      entries.delete(key);
    },
  };
}
const cryptoApi = webcrypto as unknown as Pick<Crypto, "subtle" | "randomUUID">;

describe("商城金額與公開資料顯示", () => {
  it.each([
    ["0", "NT$ 0"],
    ["0.10", "NT$ 0.10"],
    ["1234.5", "NT$ 1,234.50"],
    ["999999999999.99", "NT$ 999,999,999,999.99"],
  ])("精確格式 %s", (amount, expected) => expect(money(amount)).toBe(expected));
  it.each(["-1", "NaN", "1e3", "1.234", "90071992547409.92"])(
    "拒絕非法金額 %s",
    amount => expect(() => money(amount)).toThrow()
  );
  it("最低價只用有效 SKU 不假補零", () => {
    expect(minimumPrice({ ...product, skus: [] }, "WAREHOUSE")).toBeNull();
    expect(
      minimumPrice(
        {
          ...product,
          skus: [
            sku,
            { ...sku, id: 2, warehousePrice: "1.00", isActive: false },
          ],
        },
        "WAREHOUSE"
      )
    ).toBe("123.45");
    expect(minimumPrice(product, "DIRECT_TW")).toBe("234.56");
  });
  it("商品介紹與標準規格／預購交期顯示", () => {
    expect(skuText(sku)).toBe("顏色：藍／尺寸：小／款式：標準");
    expect(skuText({ color: "", size: "", style: "" })).toBe("單一規格");
    expect(saleText({ saleMode: "PREORDER", leadTimeDays: 10 })).toContain(
      "10 天"
    );
    expect(saleText(sku)).toBe("現貨");
  });
  it.each([undefined, "", "0", "-1", "1.1", "1x", "9007199254740992"])(
    "拒絕非法路由 id %s",
    raw => expect(routeId(raw)).toBeNull()
  );
  it("接受有效 id", () => expect(routeId("123")).toBe(123));
  it.each(["https://example.test/photo.png", "https://cdn.example.test/image"])(
    "接受安全圖片 %s",
    url => expect(imageUrl(url)).toBe(url)
  );
  it.each([
    "javascript:alert(1)",
    "http://example.test/a",
    "https://127.0.0.1/a",
    "https://secret@example.test/a",
    "https://example.test:444/a",
  ])("拒絕危險 URL %s", url => expect(imageUrl(url)).toBeUndefined());
  it.each(["0", "-1", "2.5", "1e2", "6", "10001", "", "01"])(
    "拒絕超庫存／非整數 %s",
    raw => expect(quantityValue(raw, 5)).toBeNull()
  );
  it("預購上限零不視為無限", () => {
    expect(quantityValue("1", 0)).toBeNull();
    expect(quantityValue("5", 5)).toBe(5);
  });
});

describe("跨裝置購物車伺服器明細", () => {
  it("只結帳已勾選可用項目", () =>
    expect(
      chosenItems(
        cart([
          line(1),
          line(2, { selected: false }),
          line(3, { available: false }),
        ])
      ).map(i => i.id)
    ).toEqual([1]));
  it("不同倉、配送、現貨預購與交期批次不混組", () => {
    const items = [
      line(1),
      line(2),
      line(3, { deliveryMode: "DIRECT_TW" }),
      line(4, { warehouse: { ...warehouse, id: 2 } }),
      line(5, { sku: { ...sku, saleMode: "PREORDER", leadTimeDays: 10 } }),
      line(6, { sku: { ...sku, saleMode: "PREORDER", leadTimeDays: 20 } }),
      line(7, { sku: { ...sku, batchKey: "second" } }),
    ];
    const groups = cartGroups(items);
    expect(groups).toHaveLength(6);
    expect(groups[0].items.map(i => i.id)).toEqual([1, 2]);
  });
  it("排序不同不要求重複確認", () =>
    expect(cartReviewSignature(cart([line(1), line(2)]))).toBe(
      cartReviewSignature(cart([line(2), line(1)]))
    ));
  it.each([
    { quantity: 2 },
    { currentPrice: "124.00" },
    { lineTotal: "246.90" },
    { deliveryMode: "DIRECT_TW" as const },
    { available: false },
    { selected: false },
  ])("伺服器明細更動必須重新確認 %j", change =>
    expect(cartReviewSignature(cart([line(1)]))).not.toBe(
      cartReviewSignature(cart([line(1, change)]))
    )
  );
});

describe("新鮮結帳及可安全重试", () => {
  it("送出排序 ids 且不包含前端總價", () => {
    const input = checkoutPayload(draft, "test_order_key");
    expect(input.cartItemIds).toEqual([1, 2]);
    expect(input).not.toHaveProperty("amount");
    expect(() =>
      checkoutPayload(
        { ...draft, recipient: { ...recipient, name: "" } },
        "test_order_key"
      )
    ).toThrow();
  });
  it("統编抬頭配對／個人資料驗證", () => {
    expect(() =>
      checkoutPayload(
        { ...draft, invoice: { taxId: "12345678" } },
        "test_order_key"
      )
    ).toThrow();
    expect(() =>
      checkoutPayload({ ...draft, invoice: { email: "bad" } }, "test_order_key")
    ).toThrow();
    expect(
      checkoutPayload(
        {
          ...draft,
          invoice: { taxId: "12345678", invoiceTitle: " 測試抬頭 " },
        },
        "test_order_key"
      ).invoice.invoiceTitle
    ).toBe("測試抬頭");
  });
  it("ids 順序變動保持相同 fingerprint", () =>
    expect(canonicalCheckout(draft)).toBe(
      canonicalCheckout({ ...draft, cartItemIds: [1, 2] })
    ));
  it("同一會員相同 payload 重新載入仍使用同一 key", async () => {
    const storage = memory();
    const first = await checkoutRetryKey(1, draft, storage, cryptoApi);
    const second = await checkoutRetryKey(
      1,
      { ...draft, cartItemIds: [1, 2] },
      storage,
      cryptoApi
    );
    expect(second).toEqual(first);
    expect(first.key).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
  });
  it("換帳或收件、發票、備註不同不共用 key", async () => {
    const storage = memory();
    const first = await checkoutRetryKey(1, draft, storage, cryptoApi);
    for (const payload of [
      { ...draft, recipient: { ...recipient, address: "不同測試地址" } },
      { ...draft, invoice: { email: "test@example.test" } },
      { ...draft, customerNote: "changed" },
    ])
      expect(
        (await checkoutRetryKey(1, payload, storage, cryptoApi)).key
      ).not.toBe(first.key);
    expect((await checkoutRetryKey(2, draft, storage, cryptoApi)).key).not.toBe(
      first.key
    );
  });
  it("sessionStorage 不保存個資，只存 hash/key", async () => {
    const storage = memory();
    await checkoutRetryKey(1, draft, storage, cryptoApi);
    const saved = JSON.stringify(Array.from(storage.entries));
    expect(saved).not.toContain(recipient.name);
    expect(saved).not.toContain(recipient.address);
    expect(saved).not.toContain("cartItemIds");
  });
  it("儲存被封鎖仍可產生合法 key", async () => {
    const blocked: RetryStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(
      (await checkoutRetryKey(1, draft, blocked, cryptoApi)).key
    ).toHaveLength(36);
    expect(() => clearRetryKey(blocked, "a")).not.toThrow();
  });
  it("確認成功才清除 key", async () => {
    const storage = memory();
    const first = await checkoutRetryKey(1, draft, storage, cryptoApi);
    clearRetryKey(storage, first.storageKey);
    expect(storage.entries.size).toBe(0);
    expect((await checkoutRetryKey(1, draft, storage, cryptoApi)).key).not.toBe(
      first.key
    );
  });
  it("網路中斷/內部錯誤保留 payload，明確業務拒絕可重新確認", () => {
    expect(definitiveCheckoutFailure(new Error("network"))).toBe(false);
    expect(
      definitiveCheckoutFailure({ data: { code: "INTERNAL_SERVER_ERROR" } })
    ).toBe(false);
    expect(definitiveCheckoutFailure({ data: { code: "CONFLICT" } })).toBe(
      true
    );
  });
});

describe("付款核款／取消／客服報價狀態", () => {
  it.each(["PENDING", "REJECTED"] as const)("只有可處理款項可提交 %s", status =>
    expect(proofAllowed(order(), payment(status))).toBe(true)
  );
  it.each(["REVIEWING", "APPROVED", "REFUNDED"] as const)(
    "不可覆寫核款流程 %s",
    status => expect(proofAllowed(order(), payment(status))).toBe(false)
  );
  it("未設定期限不任意到期，真正到期禁止提交", () => {
    expect(proofAllowed(order(), payment(), new Date("2030-01-01Z"))).toBe(
      true
    );
    expect(
      proofAllowed(
        { ...order(), expiresAt: "2026-01-01T00:00:00Z" },
        payment(),
        new Date("2026-01-02T00:00:00Z")
      )
    ).toBe(false);
    expect(proofAllowed({ ...order(), status: "CANCELLED" }, payment())).toBe(
      false
    );
  });
  it("只有未付款未憑證未開票可直接取消", () => {
    expect(directCancel(order())).toBe(true);
    expect(
      directCancel({
        ...order(),
        payments: [{ ...payment(), proofUrl: "https://example.test/proof" }],
      })
    ).toBe(false);
    expect(directCancel({ ...order(), payments: [payment("REVIEWING")] })).toBe(
      false
    );
    expect(directCancel({ ...order(), invoiceStatus: "ISSUED" })).toBe(false);
  });
  it("報價只選當前 revision，0元仍是明確報價", () => {
    const quote = {
      id: 1,
      orderId: 1,
      groupId: 1,
      revision: 2,
      amount: "0.00",
      description: "測試確認無另計費用",
      status: "QUOTED" as const,
      acceptedAt: null,
      createdAt: "2026-01-01T00:00:00Z",
    };
    const group: MallFulfillmentGroupDTO = {
      id: 1,
      orderId: 1,
      deliveryMode: "DIRECT_TW",
      warehouseId: 1,
      saleMode: "IN_STOCK",
      batchKey: "",
      warehouseSnapshot: warehouse,
      recipientSnapshot: recipient,
      status: "PENDING",
      extraChargeStatus: "QUOTED",
      quoteRevision: 2,
      trackingNumber: null,
      carrier: null,
      fulfilledAt: null,
      completedAt: null,
      items: [],
      quotes: [{ ...quote, revision: 1, status: "SUPERSEDED" }, quote],
    };
    expect(currentQuote(group)).toEqual(quote);
    expect(currentQuote({ ...group, quoteRevision: 3 })).toBeNull();
  });
  it("不把 SQL 或內部訊息洩漏至客戶", () => {
    expect(
      errorMessage(new Error("SELECT password FROM secret"), "請稍後再試")
    ).toBe("請稍後再試");
    expect(
      errorMessage(
        { message: "secret", data: { code: "UNAUTHORIZED" } },
        "fail"
      )
    ).toContain("重新登入");
  });
});
