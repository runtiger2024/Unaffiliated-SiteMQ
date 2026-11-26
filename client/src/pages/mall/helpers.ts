import {
  assertCanSubmitProof,
  canCancelWithoutReview,
  fulfillmentGroupKey,
  isTrustedHttpsUrl,
  mallInputs,
  twdToCents,
  centsToTwd,
  sumTwd,
  type DeliveryMode,
  type MallCartDTO,
  type MallCartItemDTO,
  type MallFulfillmentGroupDTO,
  type MallInputs,
  type MallOrderDTO,
  type MallPaymentDTO,
  type MallProductDTO,
  type MallSkuDTO,
} from "@shared/mall";

export const deliveryLabel: Record<DeliveryMode, string> = {
  WAREHOUSE: "送至指定倉庫",
  DIRECT_TW: "直送台灣",
};
export const paymentLabel = {
  PENDING: "待轉帳",
  REVIEWING: "憑證已送出・待核款",
  APPROVED: "已核款",
  REJECTED: "請重新提供憑證",
  REFUNDED: "款項已由客服處理",
} as const;
export const orderLabel = {
  OPEN: "處理中",
  CANCELLED: "已取消",
  EXPIRED: "付款已到期",
  COMPLETED: "已完成",
  RETURN_REQUESTED: "客服處理中",
  RETURNED: "客服已處理",
} as const;
export const fulfillmentLabel = {
  PENDING: "準備中",
  READY: "待出貨",
  PARTIALLY_FULFILLED: "部分已出貨",
  FULFILLED: "已出貨",
  COMPLETED: "配送完成",
  CANCELLED: "已取消",
} as const;
export const extraLabel = {
  UNCONFIRMED: "另計費用待客服確認",
  QUOTED: "請確認客服報價",
  ACCEPTED: "已同意報價・待補款核准",
  PAID: "補款已核准",
  NOT_REQUIRED: "無須另付費用",
} as const;
export const invoiceLabel = {
  NONE: "尚未開立",
  ISSUING: "開立處理中",
  ISSUED: "已開立",
  ERROR: "開立處理中，請洽客服",
  VOIDED: "已作廢",
} as const;

/** Format decimal strings without floating-point money arithmetic. */
export function money(amount: string): string {
  const exact = centsToTwd(twdToCents(amount));
  const [whole, fraction] = exact.split(".");
  return `NT$ ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${fraction === "00" ? "" : `.${fraction}`}`;
}
export function dateText(value: string | null): string {
  if (!value) return "尚未安排";
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false })
    : "日期待確認";
}
export function routeId(raw: string | undefined): number | null {
  if (!raw || !/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}
export function skuText(
  sku: Pick<MallSkuDTO, "color" | "size" | "style">
): string {
  return (
    [
      sku.color && `顏色：${sku.color}`,
      sku.size && `尺寸：${sku.size}`,
      sku.style && `款式：${sku.style}`,
    ]
      .filter(Boolean)
      .join("／") || "單一規格"
  );
}
export function saleText(
  sku: Pick<MallSkuDTO, "saleMode" | "leadTimeDays">
): string {
  return sku.saleMode === "PREORDER"
    ? `預購・預計備貨 ${sku.leadTimeDays ?? "待確認"} 天`
    : "現貨";
}
export function imageUrl(value: string | null | undefined): string | undefined {
  return value && isTrustedHttpsUrl(value) ? value : undefined;
}
export function minimumPrice(
  product: MallProductDTO,
  mode: DeliveryMode
): string | null {
  const prices = product.skus
    .filter(s => s.isActive)
    .map(s =>
      mode === "WAREHOUSE"
        ? (s.warehousePricing?.effectivePrice ?? s.warehousePrice)
        : (s.directPricing?.effectivePrice ?? s.directPrice)
    );
  return prices.length
    ? prices.reduce((a, b) => (twdToCents(a) <= twdToCents(b) ? a : b))
    : null;
}
export function quantityValue(
  raw: string,
  availableQuantity: number
): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const quantity = Number(raw);
  return Number.isSafeInteger(quantity) &&
    quantity <= Math.min(10000, availableQuantity)
    ? quantity
    : null;
}
export function chosenItems(cart: MallCartDTO): MallCartItemDTO[] {
  return cart.items.filter(item => item.selected && item.available);
}
/** A buy-now URL scopes checkout without deselecting the rest of the cart. */
export function checkoutView(cart: MallCartDTO, search: string): MallCartDTO {
  const params = new URLSearchParams(search);
  if (!params.has("item")) return cart;
  const values = params.getAll("item");
  const id = values.length === 1 ? routeId(values[0]) : null;
  const items = id === null ? [] : cart.items.filter(item => item.id === id);
  return {
    ...cart,
    items,
    subtotal: sumTwd(
      items
        .filter(item => item.selected && item.available)
        .map(item => item.lineTotal)
    ),
  };
}
export function cartGroups(
  items: readonly MallCartItemDTO[]
): { key: string; items: MallCartItemDTO[] }[] {
  const groups = new Map<string, MallCartItemDTO[]>();
  for (const item of items) {
    const key = fulfillmentGroupKey({
      deliveryMode: item.deliveryMode,
      warehouseId: item.warehouse.id,
      saleMode: item.sku.saleMode,
      batchKey: item.sku.batchKey,
      leadTimeDays: item.sku.leadTimeDays,
    });
    const lines = groups.get(key) ?? [];
    lines.push(item);
    groups.set(key, lines);
  }
  return Array.from(groups, ([key, lines]) => ({ key, items: lines }));
}
/** A changed price, quantity, mode or selection must be reviewed again. */
export function cartReviewSignature(cart: MallCartDTO): string {
  return JSON.stringify(
    cart.items
      .filter(i => i.selected)
      .map(i => [
        i.id,
        i.productId,
        i.skuId,
        i.sku.availableQuantity,
        i.quantity,
        i.deliveryMode,
        i.currentPrice,
        i.lineTotal,
        i.available,
        i.sku.saleMode,
        i.sku.leadTimeDays,
        i.sku.batchKey,
        i.warehouse.id,
        priceIdentity(i.sku.warehousePricing),
        priceIdentity(i.sku.directPricing),
        ...(i.campaign||i.shoppingCreditMoneyCents?[i.campaign??null,i.shoppingCreditMoneyCents??0]:[]),
      ])
      .sort((a, b) => Number(a[0]) - Number(b[0]))
  );
}
function priceIdentity(price: MallSkuDTO["warehousePricing"]) {
  if (!price) return null;
  return [
    price.originalPrice,
    price.effectivePrice,
    price.skuRevision,
    price.promotion,
  ];
}
export function priceConfirmationIsCurrent(
  cart: MallCartDTO,
  now = Date.now()
): boolean {
  const token = cart.priceConfirmationToken;
  const expiry = cart.priceConfirmationExpiresAt
    ? new Date(cart.priceConfirmationExpiresAt).getTime()
    : NaN;
  return (
    !!token &&
    Number.isFinite(expiry) &&
    now < expiry &&
    !chosenItems(cart).some(item =>
      [item.sku.warehousePricing, item.sku.directPricing].some(
        p => p?.promotion && now >= new Date(p.promotion.endsAt).getTime()
      )
    )
  );
}
/** Exact allowlist only; never display arbitrary server/SQL error messages. */
export function priceChangeReason(
  error: unknown
):
  | "PRICE_CHANGED"
  | "PROMOTION_EXPIRED"
  | "PRICE_CONFIRMATION_REQUIRED"
  | null {
  if (!error || typeof error !== "object" || !("message" in error)) return null;
  const message = error.message;
  return message === "PRICE_CHANGED" ||
    message === "PROMOTION_EXPIRED" ||
    message === "PRICE_CONFIRMATION_REQUIRED"
    ? message
    : null;
}
export function checkoutPayload(
  input: Omit<MallInputs["checkout"], "idempotencyKey">,
  key: string
): MallInputs["checkout"] {
  return mallInputs.checkout.parse({
    ...input,
    cartItemIds: [...input.cartItemIds].sort((a, b) => a - b),
    idempotencyKey: key,
  });
}
export function canonicalCheckout(
  input: Omit<MallInputs["checkout"], "idempotencyKey">
): string {
  const validated = checkoutPayload(input, "validate_only");
  return JSON.stringify({
    cartItemIds: validated.cartItemIds,
    recipient: validated.recipient,
    invoice: validated.invoice,
    customerNote: validated.customerNote ?? "",
    priceConfirmation: validated.priceConfirmation ?? null,
  });
}
export interface RetryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
/** Store only a SHA-256 request fingerprint and random key; never persist recipient/invoice fields. */
export async function checkoutRetryKey(
  ownerId: number,
  payload: Omit<MallInputs["checkout"], "idempotencyKey">,
  storage: RetryStorage | null,
  cryptoApi: Pick<Crypto, "subtle" | "randomUUID">
): Promise<{ key: string; storageKey: string }> {
  const digest = await cryptoApi.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonicalCheckout(payload))
  );
  const fingerprint = Array.from(new Uint8Array(digest), n =>
    n.toString(16).padStart(2, "0")
  ).join("");
  const storageKey = `mall-checkout-${ownerId}-${fingerprint}`;
  let previous: string | null = null;
  try {
    previous = storage?.getItem(storageKey) ?? null;
  } catch {
    /* Memory-only retry remains available. */
  }
  const key =
    previous && /^[A-Za-z0-9_-]{8,128}$/.test(previous)
      ? previous
      : cryptoApi.randomUUID();
  try {
    storage?.setItem(storageKey, key);
  } catch {
    /* Browsers may block storage. */
  }
  return { key, storageKey };
}
export function clearRetryKey(
  storage: RetryStorage | null,
  storageKey: string
): void {
  try {
    storage?.removeItem(storageKey);
  } catch {
    /* Does not change server idempotency. */
  }
}
/** Only BASE uses the checkout deadline; omitted purpose remains BASE for legacy callers. */
export function proofExpiry(
  order: Pick<MallOrderDTO, "expiresAt">,
  payment: Partial<Pick<MallPaymentDTO, "purpose">>
): string | null {
  return payment.purpose === "EXTRA" ? null : order.expiresAt;
}
export function proofAllowed(
  order: Pick<MallOrderDTO, "status" | "expiresAt">,
  payment: Pick<MallPaymentDTO, "status"> &
    Partial<Pick<MallPaymentDTO, "purpose">>,
  now = new Date()
): boolean {
  try {
    assertCanSubmitProof(
      { ...order, expiresAt: proofExpiry(order, payment) },
      payment,
      now
    );
    return true;
  } catch {
    return false;
  }
}
export function directCancel(order: MallOrderDTO): boolean {
  return canCancelWithoutReview({
    ...order,
    hasFulfilledItems: order.items.some(i => !!i.fulfilledAt),
  });
}
export function currentQuote(group: MallFulfillmentGroupDTO) {
  return (
    group.quotes.find(
      q => q.revision === group.quoteRevision && q.status !== "SUPERSEDED"
    ) ?? null
  );
}
export function errorMessage(error: unknown, fallback: string): string {
  // Avoid surfacing raw server/SQL/debug messages to customers.
  const code =
    error &&
    typeof error === "object" &&
    "data" in error &&
    error.data &&
    typeof error.data === "object" &&
    "code" in error.data
      ? error.data.code
      : null;
  if (code === "UNAUTHORIZED") return "請重新登入後再試。";
  if (code === "NOT_FOUND") return "找不到這筆資料，請返回列表重新查看。";
  if (code === "CONFLICT") return "資料已更新，請重新查看最新內容後再試。";
  if (code === "BAD_REQUEST" || code === "PRECONDITION_FAILED")
    return "目前無法完成此操作，請確認資料、商品數量及訂單狀態。";
  if (code === "FORBIDDEN")
    return "目前無法操作這筆資料，請確認帳號或聯絡客服。";
  return fallback;
}
export function definitiveCheckoutFailure(error: unknown): boolean {
  if (priceChangeReason(error)) return true;
  const code =
    error &&
    typeof error === "object" &&
    "data" in error &&
    error.data &&
    typeof error.data === "object" &&
    "code" in error.data
      ? error.data.code
      : null;
  // A generic dispatched HTTP/tRPC error does not prove no commit.
  return false;
}
