import { formatMoneyCents } from "@/lib/money";
import { normalizeWarehouseRecipientTemplate, WAREHOUSE_RECIPIENT_TEMPLATE } from "@/lib/warehouseRecipient";
import {
  assertCanCompleteGroup,
  assertCanFulfill,
  assertCanIssueMallInvoice,
  assertCanRestock,
  assertCanReviewReturn,
  assertPaymentReviewable,
  centsToTwd,
  mallAdminInputs,
  twdToCents,
  type MallAdminInputs,
  type MallAdminOrderDTO,
  type MallAdminProductDTO,
  type MallFulfillmentGroupDTO,
  type MallPaymentDTO,
  type MallReturnStatus,
} from "@shared/mall";
import {
  warehouseSaveSchema,
  type WarehouseDTO,
  type WarehouseSaveInput,
} from "@shared/warehouse";

export const paymentLabels = {
  PENDING: "待轉帳",
  REVIEWING: "待核款",
  APPROVED: "已核款",
  REJECTED: "已退回",
  REFUNDED: "已退款",
} as const;
export const orderLabels = {
  OPEN: "處理中",
  CANCELLED: "已取消",
  EXPIRED: "已逾期",
  COMPLETED: "已完成",
  RETURN_REQUESTED: "取消／退貨申請",
  RETURNED: "已退貨",
} as const;
export const groupLabels = {
  PENDING: "待安排",
  READY: "可配送",
  PARTIALLY_FULFILLED: "部分已配送",
  FULFILLED: "全部已配送",
  COMPLETED: "已結案",
  CANCELLED: "已取消",
} as const;
export const extraLabels = {
  UNCONFIRMED: "附加費待確認",
  QUOTED: "待客戶同意",
  ACCEPTED: "客戶已同意",
  PAID: "補款已核准",
  NOT_REQUIRED: "已確認無附加費",
} as const;
export const returnLabels = {
  REQUESTED: "待審核",
  APPROVED: "已核准",
  REJECTED: "已拒絕",
  RECEIVED: "已實收退貨",
  REFUNDED: "已登記退款",
} as const;
export const invoiceLabels = {
  NONE: "未開立",
  ISSUING: "開立處理中",
  ISSUED: "已開立",
  ERROR: "開立失敗",
  VOIDED: "已作廢",
} as const;
export function money(amount: string): string {
  const n = BigInt(twdToCents(amount));
  return `NT$ ${formatMoneyCents(n)}`;
}
export function dateTime(value: string | null): string {
  if (!value) return "未設定";
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false })
    : "日期無法顯示";
}
export function integer(
  value: string,
  label: string,
  nullable = false
): number | null {
  if (!value.trim()) {
    if (nullable) return null;
    throw new Error(`請填寫${label}`);
  }
  if (!/^-?\d+$/.test(value.trim()) || !Number.isSafeInteger(Number(value)))
    throw new Error(`${label}須為整數`);
  return Number(value);
}
export interface SkuDraft {
  id?: number;
  expectedRevision?: number;
  skuCode: string;
  color: string;
  size: string;
  style: string;
  imageUrl: string | null;
  swatchHex?: string | null;
  appearanceSummary?: string | null;
  warehousePrice: string;
  directPrice: string;
  saleMode: "IN_STOCK" | "PREORDER";
  stockOnHand: string;
  preorderLimit: string;
  leadTimeDays: string;
  batchKey: string;
  isActive: boolean;
}
export interface ProductDraft {
  id?: number;
  expectedRevision?: number;
  name: string;
  description: string;
  imageUrls: string[];
  youtubeUrl: string;
  warehouseId: string;
  isActive: boolean;
  sortOrder: string;
  skus: SkuDraft[];
}
export function newSku(): SkuDraft {
  return {
    skuCode: "",
    color: "",
    size: "",
    style: "",
    imageUrl: null,
    warehousePrice: "",
    directPrice: "",
    saleMode: "IN_STOCK",
    stockOnHand: "",
    preorderLimit: "",
    leadTimeDays: "",
    batchKey: "",
    isActive: true,
  };
}
export function productDraft(product?: MallAdminProductDTO): ProductDraft {
  if (!product)
    return {
      name: "",
      description: "",
      imageUrls: [],
      youtubeUrl: "",
      warehouseId: "",
      isActive: false,
      sortOrder: "0",
      skus: [newSku()],
    };
  return {
    id: product.id,
    expectedRevision: product.revision,
    name: product.name,
    description: product.description,
    imageUrls: [...product.imageUrls],
    youtubeUrl: product.youtubeUrl ?? "",
    warehouseId: String(product.warehouseId),
    isActive: product.isActive,
    sortOrder: String(product.sortOrder),
    skus: product.skus.map(sku => ({
      id: sku.id,
      expectedRevision: sku.revision,
      skuCode: sku.skuCode,
      color: sku.color,
      size: sku.size,
      style: sku.style,
      imageUrl: sku.imageUrl,
      swatchHex: sku.swatchHex,
      appearanceSummary: sku.appearanceSummary,
      warehousePrice: sku.warehousePrice,
      directPrice: sku.directPrice,
      saleMode: sku.saleMode,
      stockOnHand: String(sku.stockOnHand),
      preorderLimit:
        sku.preorderLimit === null ? "" : String(sku.preorderLimit),
      leadTimeDays: sku.leadTimeDays === null ? "" : String(sku.leadTimeDays),
      batchKey: sku.batchKey,
      isActive: sku.isActive,
    })),
  };
}
export function buildProduct(
  draft: ProductDraft,
  warehouses: readonly WarehouseDTO[],
  original?: MallAdminProductDTO
): MallAdminInputs["saveProduct"] {
  const warehouseId = integer(draft.warehouseId, "指定倉庫");
  if (!warehouses.some(w => w.id === warehouseId && w.isActive))
    throw new Error("請指定啟用中的倉庫");
  const data = mallAdminInputs.saveProduct.parse({
    ...draft,
    warehouseId,
    youtubeUrl: draft.youtubeUrl.trim() || null,
    sortOrder: integer(draft.sortOrder, "排序"),
    skus: draft.skus.map(sku => ({
      ...sku,
      ...(sku.swatchHex !== undefined ? {swatchHex: sku.swatchHex?.trim() || null} : {}),
      ...(sku.appearanceSummary !== undefined ? {appearanceSummary: sku.appearanceSummary?.trim() || null} : {}),
      stockOnHand: integer(sku.stockOnHand, "實體庫存"),
      preorderLimit: integer(sku.preorderLimit, "預購上限", true),
      leadTimeDays: integer(sku.leadTimeDays, "交期", true),
    })),
  });
  if (original) {
    for (const existing of original.skus) {
      const sku = data.skus.find(s => s.id === existing.id);
      if (!sku) throw new Error("既有規格請改為停用，不可移除");
      if (
        sku.stockOnHand < existing.stockReserved ||
        (sku.preorderLimit ?? 0) < existing.preorderReserved ||
        (sku.saleMode !== existing.saleMode &&
          (existing.stockReserved > 0 || existing.preorderReserved > 0))
      )
        throw new Error("庫存／預購上限不可低於已預留數量");
    }
  }
  return data;
}
export function warehouseDraft(row?: WarehouseDTO): WarehouseSaveInput {
  return row
    ? {
        id: row.id,
        expectedRevision: row.revision,
        ...(row.iconUrl !== undefined ? { iconUrl: row.iconUrl } : {}),
        code: row.code,
        name: row.name,
        recipient: normalizeWarehouseRecipientTemplate(row.recipient),
        phone: row.phone,
        postalCode: row.postalCode,
        address: row.address,
        isActive: row.isActive,
      }
    : {
        code: "",
        name: "",
        recipient: WAREHOUSE_RECIPIENT_TEMPLATE,
        phone: "",
        postalCode: "",
        address: "",
        isActive: true,
      };
}
export function buildWarehouse(draft: WarehouseSaveInput): WarehouseSaveInput {
  return warehouseSaveSchema.parse({ ...draft, recipient: normalizeWarehouseRecipientTemplate(draft.recipient) });
}
export function guardMessage(action: () => void): string | null {
  try {
    action();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "目前無法操作";
  }
}
export function paymentReviewBlock(payment: MallPaymentDTO): string | null {
  return guardMessage(() => assertPaymentReviewable(payment));
}
export function fulfillBlock(
  order: MallAdminOrderDTO,
  group: MallFulfillmentGroupDTO
): string | null {
  const quote =
    group.quotes.find(
      q => q.revision === group.quoteRevision && q.status !== "SUPERSEDED"
    ) ?? null;
  const extra = quote
    ? order.payments.find(p => p.purpose === "EXTRA" && p.quoteId === quote.id)
    : undefined;
  const base = order.payments.find(p => p.purpose === "BASE");
  return guardMessage(() =>
    assertCanFulfill({
      orderStatus: order.status,
      basePaymentStatus: base?.status ?? "PENDING",
      groupStatus: group.status,
      deliveryMode: group.deliveryMode,
      extraChargeStatus: group.extraChargeStatus,
      quote,
      quoteRevision: group.quoteRevision,
      extraPaymentStatus: extra?.status ?? null,
    })
  );
}
export function completeBlock(
  order: MallAdminOrderDTO,
  group: MallFulfillmentGroupDTO
): string | null {
  return guardMessage(() =>
    assertCanCompleteGroup({
      orderStatus: order.status,
      groupStatus: group.status,
      itemCount: group.items.length,
      fulfilledItemCount: group.items.filter(i => i.fulfilledAt).length,
    })
  );
}
export function invoiceBlock(order: MallAdminOrderDTO): string | null {
  return guardMessage(() =>
    assertCanIssueMallInvoice({
      orderStatus: order.status,
      basePaymentStatus:
        order.payments.find(p => p.purpose === "BASE")?.status ?? "PENDING",
      invoiceStatus: order.invoiceStatus,
      hasOpenReturn: order.returns.some(r => r.status !== "REJECTED"),
    })
  );
}
export function safeRestockIds(order: MallAdminOrderDTO): number[] {
  return order.items
    .filter(i => !guardMessage(() => assertCanRestock(i)))
    .map(i => i.id);
}
export function returnReceiveBlock(status: MallReturnStatus, count: number): string | null {
  if (!["APPROVED", "RECEIVED"].includes(status)) return "退貨申請須先核准";
  return guardMessage(() => assertCanReviewReturn(status, count));
}
export function returnRefundReceiptBlock(order: MallAdminOrderDTO): string | null {
  if (order.status !== "RETURN_REQUESTED") return "此訂單目前不能登記取消退款";
  if (order.payments.some(p => p.status === "REVIEWING")) return "尚有待核款憑證，請先完成核款審核";
  if (order.items.some(i => i.receivedBackAt && !i.fulfilledAt)) return "退貨實收紀錄與品項不一致，請先由客服確認。";
  if (order.items.some(i => i.fulfilledAt && !i.receivedBackAt)) return "已出貨商品須全部實際退回後才能完成取消退款；請先核對並登記實收品項。";
  return null;
}
export function selectedItemIds(
  ids: readonly number[],
  allowedIds: readonly number[]
): number[] {
  if (
    !ids.length ||
    new Set(ids).size !== ids.length ||
    ids.some(id => !allowedIds.includes(id))
  )
    throw new Error("請選擇符合此操作的品項");
  return [...ids];
}
export function errorMessage(error: unknown): string {
  if (
    error &&
    typeof error === "object" &&
    "issues" in error &&
    Array.isArray(error.issues)
  ) {
    const issue: unknown = error.issues[0];
    if (
      issue &&
      typeof issue === "object" &&
      "message" in issue &&
      typeof issue.message === "string"
    )
      return issue.message;
  }
  return error instanceof Error ? error.message : "操作失敗，請稍後重試";
}
