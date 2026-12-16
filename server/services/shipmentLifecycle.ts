export const SHIPMENT_STATUS_ORDER = [
  "PENDING_PAYMENT",
  "AWAITING_REVIEW",
  "PENDING",
  "OCEAN_EXPRESS",
  "PROCESSING",
  "CUSTOMS_INSPECTION",
  "SHIPPED",
  "DELIVERED",
] as const;

export type ShipmentLifecycleStatus =
  | (typeof SHIPMENT_STATUS_ORDER)[number]
  | "CANCELLED"
  | "RETURNED";

export const SHIPMENT_STATUS_LABELS: Record<ShipmentLifecycleStatus, string> = {
  PENDING_PAYMENT: "待付款",
  AWAITING_REVIEW: "付款審核中",
  PENDING: "已審核，待安排",
  OCEAN_EXPRESS: "已轉海快，待裝櫃",
  PROCESSING: "已裝櫃，海運運輸中",
  CUSTOMS_INSPECTION: "海關查驗中",
  SHIPPED: "台灣派送中",
  DELIVERED: "已送達",
  CANCELLED: "已取消，包裹已退回入倉",
  RETURNED: "審核退回，包裹已退回入倉",
};

export const SHIPMENT_STATUS_MESSAGES: Record<ShipmentLifecycleStatus, string> =
  {
    PENDING_PAYMENT: "集運單已建立，請完成付款以繼續處理",
    AWAITING_REVIEW: "付款憑證已收到，正在審核中",
    PENDING: "集運單已審核通過，正在安排作業",
    OCEAN_EXPRESS: "集運單已轉入海快包裹作業，正在等待裝櫃安排",
    PROCESSING: "集運單已裝櫃，正在進行海運運輸",
    CUSTOMS_INSPECTION: "集運單正在進行海關查驗，如有需要我們會主動聯絡您",
    SHIPPED: "集運單已進入台灣派送流程",
    DELIVERED: "集運單已送達，請確認收貨",
    CANCELLED: "集運單已取消，相關包裹已退回您的已入倉包裹清單",
    RETURNED: "集運單已退回，相關包裹已退回您的已入倉包裹清單",
  };

const TRANSITIONS: Record<
  ShipmentLifecycleStatus,
  ReadonlySet<ShipmentLifecycleStatus>
> = {
  PENDING_PAYMENT: new Set<ShipmentLifecycleStatus>([
    "AWAITING_REVIEW",
    "CANCELLED",
    "RETURNED",
  ]),
  AWAITING_REVIEW: new Set<ShipmentLifecycleStatus>([
    "PENDING_PAYMENT",
    "PENDING",
    "CANCELLED",
    "RETURNED",
  ]),
  PENDING: new Set<ShipmentLifecycleStatus>([
    "OCEAN_EXPRESS",
    "PROCESSING",
    "CANCELLED",
    "RETURNED",
  ]),
  OCEAN_EXPRESS: new Set<ShipmentLifecycleStatus>([
    "PROCESSING",
    "CANCELLED",
    "RETURNED",
  ]),
  PROCESSING: new Set<ShipmentLifecycleStatus>([
    "CUSTOMS_INSPECTION",
    "SHIPPED",
  ]),
  CUSTOMS_INSPECTION: new Set<ShipmentLifecycleStatus>([
    "PROCESSING",
    "SHIPPED",
  ]),
  SHIPPED: new Set<ShipmentLifecycleStatus>(["DELIVERED"]),
  DELIVERED: new Set<ShipmentLifecycleStatus>(),
  CANCELLED: new Set<ShipmentLifecycleStatus>(),
  RETURNED: new Set<ShipmentLifecycleStatus>(),
};

export function isShipmentLifecycleStatus(
  value: string | null | undefined
): value is ShipmentLifecycleStatus {
  return typeof value === "string" && value in SHIPMENT_STATUS_LABELS;
}

export function canTransitionShipmentStatus(from: string, to: string) {
  if (!isShipmentLifecycleStatus(from) || !isShipmentLifecycleStatus(to))
    return false;
  return from === to || TRANSITIONS[from].has(to);
}

export type CancellationGuardInput = {
  status: string;
  invoiceNumber?: string | null;
  invoiceStatus?: string | null;
  containerDate?: Date | null;
  loadingDate?: Date | null;
  paymentProof?: string | null;
  paymentStatus?: string | null;
  paymentMethod?: string | null;
  completedAt?: Date | null;
  deliveredAt?: Date | null;
  invoiceDate?: Date | null;
  transactionId?: number | null;
  allowUnapprovedProof?: boolean;
};

/**
 * 客戶端「刪除」一律是取消並保留紀錄；只有尚未完成金流、開票或裝櫃的集運單可退回包裹。
 */
export function cancellationBlockReason(
  input: CancellationGuardInput
): string | null {
  if (
    ["DELIVERED", "SHIPPED", "PROCESSING", "CUSTOMS_INSPECTION"].includes(
      input.status
    ) ||
    input.containerDate ||
    input.loadingDate ||
    input.completedAt ||
    input.deliveredAt
  ) {
    return "集運單已進入裝櫃或運送流程，無法直接取消，請聯絡客服協助處理";
  }
  if (
    input.invoiceNumber ||
    input.invoiceDate ||
    ["issued", "allowance", "issuing", "voided"].includes(
      String(input.invoiceStatus || "").toLowerCase()
    )
  ) {
    return "集運單已開立發票，無法直接取消，請聯絡客服處理作廢與後續退回";
  }
  const uploadedUnapproved =
    input.allowUnapprovedProof === true &&
    input.paymentMethod === "TRANSFER" &&
    ["PENDING_PAYMENT", "AWAITING_REVIEW"].includes(input.status) &&
    /^https:\/\//i.test(input.paymentProof ?? "");
  if (
    input.transactionId != null ||
    (input.paymentProof && !uploadedUnapproved) ||
    ["paid", "reviewing", "approved", "refunded"].includes(
      String(input.paymentStatus || "").toLowerCase()
    )
  ) {
    return "集運單付款已完成或正在核款，無法直接取消，請等待審核結果或聯絡客服";
  }
  if (
    ![
      "PENDING_PAYMENT",
      "AWAITING_REVIEW",
      "PENDING",
      "OCEAN_EXPRESS",
    ].includes(input.status)
  ) {
    return "此集運單狀態無法取消";
  }
  return null;
}

type TimelineEvent = {
  id?: number;
  previousStatus?: string | null;
  status: string;
  createdAt: Date | string | null;
  reason?: string | null;
  action?: string | null;
};
type TimelineRow = {
  key: string;
  label: string;
  message: string;
  completed: boolean;
  active: boolean;
  occurredAt: Date | null;
  reason: string | null;
  action: "STATUS_CHANGE" | "CONFIRM_COMPLETE";
};
export function buildShipmentTimeline(
  status: string,
  createdAt?: Date | null,
  events: TimelineEvent[] = []
): TimelineRow[] {
  const byStatus = new Map<
    string,
    { createdAt: Date; reason?: string | null }
  >();
  const instant = (value: unknown) => {
    const iso = reliableInstant(value);
    return iso ? new Date(iso) : null;
  };
  const ordered = events
    .map((event, index) => ({ event, index, at: instant(event.createdAt) }))
    .sort((a, b) => {
      if (a.at && b.at)
        return a.at.getTime() - b.at.getTime() || a.index - b.index;
      return a.at ? -1 : b.at ? 1 : a.index - b.index;
    });
  for (const { event, at } of ordered) {
    // Legacy action-less service callers remain compatible; the customer projection below is strict.
    if ((event.action != null && event.action !== "STATUS_CHANGE") || !at)
      continue;
    if (event.status === "DELIVERED" && byStatus.has("DELIVERED")) continue;
    if (isShipmentLifecycleStatus(event.status))
      byStatus.set(event.status, { createdAt: at, reason: event.reason });
  }
  const initialAt = instant(createdAt);
  if (initialAt && status === "PENDING_PAYMENT" && !byStatus.has(status))
    byStatus.set(status, { createdAt: initialAt });
  const rows: TimelineRow[] = SHIPMENT_STATUS_ORDER.map(key => {
    const event = byStatus.get(key);
    return {
      key,
      label: SHIPMENT_STATUS_LABELS[key],
      message: SHIPMENT_STATUS_MESSAGES[key],
      completed: Boolean(event),
      active: key === status,
      occurredAt: event?.createdAt ?? null,
      reason: event?.reason ?? null,
      action: "STATUS_CHANGE",
    };
  });
  for (const { event, at, index } of ordered) {
    if (event.action === "CONFIRM_COMPLETE" && event.status === "DELIVERED")
      rows.push({
        key: `CONFIRM_COMPLETE_${event.id ?? index}`,
        label: "已確認收貨",
        message: "收貨確認紀錄；不代表物流送達紀錄。",
        completed: Boolean(at),
        active: false,
        occurredAt: at,
        reason: null,
        action: "CONFIRM_COMPLETE",
      });
  }
  return rows;
}
/** Read-only customer projection. Neither financial actions nor confirmation can mark delivery as recorded. */
export function buildCustomerShipmentTimeline(
  status: string,
  safeEvents: Array<
    TimelineEvent & {
      publicReasonCode?: ShipmentPublicReasonCode | null;
      publicReason?: string | null;
    }
  > = []
) {
  const events = safeEvents.filter(
    event =>
      event.action === "STATUS_CHANGE" ||
      (event.action === "CONFIRM_COMPLETE" && event.status === "DELIVERED")
  );
  const rows = [
    ...buildShipmentTimeline(status, null, events),
    ...(["CANCELLED", "RETURNED"] as const).flatMap(key => {
      const event = events
        .filter(
          event => event.action === "STATUS_CHANGE" && event.status === key
        )
        .map(event => ({ event, at: reliableInstant(event.createdAt) }))
        .filter(row => row.at)
        .sort((a, b) => a.at!.localeCompare(b.at!))
        .at(-1);
      return event
        ? [
            {
              key,
              label: SHIPMENT_STATUS_LABELS[key],
              message: SHIPMENT_STATUS_MESSAGES[key],
              completed: true,
              active: status === key,
              occurredAt: new Date(event.at!),
              reason: null,
              action: "STATUS_CHANGE" as const,
            },
          ]
        : [];
    }),
  ];
  return rows
    .map(row => {
      const event =
        row.action === "STATUS_CHANGE"
          ? events.findLast(
              event =>
                event.action === "STATUS_CHANGE" &&
                event.status === row.key &&
                reliableInstant(event.createdAt) ===
                  row.occurredAt?.toISOString()
            )
          : undefined;
      return {
        ...row,
        reason: null,
        publicReasonCode: event?.publicReasonCode ?? null,
        publicReason: event?.publicReason ?? null,
      };
    })
    .sort((a, b) =>
      a.occurredAt && b.occurredAt
        ? a.occurredAt.getTime() - b.occurredAt.getTime()
        : a.occurredAt
          ? -1
          : b.occurredAt
            ? 1
            : 0
    );
}

// All legacy shipment writers converge here; updatedAt is never a version.
import { shipmentIntegerCheckoutRule, readIntegerCheckoutRule, assertNewCheckoutCoins, assertNewCheckoutWholeCents } from "./integerCheckoutPricing";
import { reliableInstant } from "../../shared/shipmentFreshness";
import { TRPCError } from "@trpc/server";
import { savedPointsSnapshot, pointsStable } from "./shipmentPointsMath";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import {
  payments,
  shipments,
  shipmentStatusEvents,
  type InsertShipment,
  type Shipment,
} from "../../drizzle/schema";
import type { ShipmentTx } from "./shipmentCompletion";
import {
  validateShipmentStatusSources,
  persistShipmentNotification,
} from "./shipmentCompletion";
import { proofReasonSchema } from "../../shared/paymentProof";
import type { ProofEvent } from "./paymentProofHistory";
import {
  validateShipmentPublicReason,
  type ShipmentPublicReasonCode,
} from "../../shared/shipmentCustomerGuidance";
import {
  readShipmentCashFundingTx,
  assertFullCashPaidEvidence,
} from "./cashWalletFunding";
import { cashShipmentFingerprint, cashObject, decimalToCashCents } from "./cashWalletMath";
const checkoutSlots = ["piggyCoinRedemption", "piggyCoinItemRedemption"] as const;
const checkoutConflict = (): never => { throw new TRPCError({ code: "CONFLICT", message: "COIN_FINANCIAL_SNAPSHOT_IMMUTABLE" }); };
const hasCheckoutSlot = (row: Shipment) => checkoutSlots.some(key => Object.prototype.hasOwnProperty.call(cashObject(row.breakdownJson), key));
/** Validate frozen arithmetic/identity only. No current membership/rate lookup. */
function checkoutSnapshotAmounts(row: Shipment) {
  const breakdown = cashObject(row.breakdownJson);
  const read = (slot: typeof checkoutSlots[number], unit: string) => {
    if (!Object.prototype.hasOwnProperty.call(breakdown, slot)) return null;
    const value = cashObject(breakdown[slot]), r = cashObject(value.result);
    if (value.version !== 1 || value.userId !== row.userId || typeof value.requestHash !== "string" || !/^[a-f0-9]{64}$/.test(value.requestHash) || r.unit !== unit || r.shipmentId !== row.id || !Number.isSafeInteger(r.revision) || Number(r.revision) < 2 || Number(r.revision) > row.revision || !Number.isSafeInteger(r.paymentId) || Number(r.paymentId) < 1 || typeof r.operationKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(r.operationKey) || r.replayed !== false || ![r.grossCents, r.netCents].every(v => typeof v === "string" && /^(0|[1-9]\d*)$/.test(v))) return checkoutConflict();
    return r;
  };
  const coin = read("piggyCoinRedemption", "COIN_V1"), item = read("piggyCoinItemRedemption", "TWD_CENTS");
  if (!coin && !item) return { coin, item };
  let itemDiscount = 0n, coinDiscount = 0n;
  if (item) {
    if (![item.inventoryId, item.useId].every(v => typeof v === "string" && /^[a-f0-9-]{36}$/.test(v)) || ![item.eligibleMainCents, item.existingMainDiscountCents, item.totalDiscountCents, item.incrementalDiscountCents].every(v => typeof v === "number" && Number.isSafeInteger(v) && v >= 0) || Number(item.incrementalDiscountCents) <= 0 || Number(item.totalDiscountCents) > Number(item.eligibleMainCents) || Number(item.totalDiscountCents) - Number(item.existingMainDiscountCents) !== item.incrementalDiscountCents) return checkoutConflict();
    itemDiscount = BigInt(Number(item.incrementalDiscountCents));
    if (BigInt(String(item.grossCents)) - itemDiscount !== BigInt(String(item.netCents))) return checkoutConflict();
    const basis = cashObject(breakdown.checkoutBenefitBasis), membership = cashObject(breakdown.businessMembershipPricing);
    const trusted = basis.version === 1 && basis.unit === "TWD_CENTS" && basis.origin === "ORIGINAL_SERVER_PRICING";
    if ((trusted ? basis.eligibleMainCents : membership.eligibleMainCents) !== item.eligibleMainCents || (trusted ? basis.existingMainDiscountCents : membership.effectiveMainDiscountCents) !== item.existingMainDiscountCents || (!trusted && (membership.version !== 1 || membership.unit !== "TWD_CENTS")) || (trusted && String(basis.totalCents) !== item.grossCents)) return checkoutConflict();
  }
  if (coin) {
    if (!Number.isSafeInteger(coin.coins) || Number(coin.coins) <= 0 || typeof coin.discountCents !== "string" || !/^[1-9]\d*$/.test(coin.discountCents) || ![coin.debitLedgerId, coin.receiptId].every(v => typeof v === "string" && /^[a-f0-9-]{36}$/.test(v))) return checkoutConflict();
    const rule=readIntegerCheckoutRule(coin.integerCheckoutRule);if(rule){if(pointsStable(rule)!==pointsStable(shipmentIntegerCheckoutRule(breakdown)))return checkoutConflict();assertNewCheckoutCoins(Number(coin.coins),rule);assertNewCheckoutWholeCents(BigInt(String(coin.grossCents)),rule);assertNewCheckoutWholeCents(BigInt(String(coin.netCents)),rule);}
    coinDiscount = BigInt(Number(coin.coins)) * 10n;
    if (coinDiscount !== BigInt(coin.discountCents) || BigInt(String(coin.grossCents)) - coinDiscount !== BigInt(String(coin.netCents)) || (item && (coin.grossCents !== item.netCents || coin.paymentId !== item.paymentId || Number(coin.revision) <= Number(item.revision)))) return checkoutConflict();
  }
  const gross = BigInt(String(item?.grossCents ?? coin!.grossCents)), net = BigInt(String(coin?.netCents ?? item!.netCents));
  if (net < 0n || net===0n&&!(gross>0n&&((!!item&&!coin&&itemDiscount===gross)||(!!coin&&!item&&coinDiscount===gross&&!!shipmentIntegerCheckoutRule(breakdown)&&!!readIntegerCheckoutRule(coin.integerCheckoutRule)))) || decimalToCashCents(breakdown.finalTotal) !== gross || decimalToCashCents(row.totalCost) !== net || decimalToCashCents(row.pointsUsed ?? "0") !== 0n || decimalToCashCents(row.pointsDiscount ?? "0") !== itemDiscount + coinDiscount) return checkoutConflict();
  return { coin, item };
}
/** The only exception is adding a NEW cashier snapshot with same-TX ledger/use
 * proof. A source string/status patch by itself is never financial authority. */
async function verifyCheckoutAdditionTx(tx: ShipmentTx, before: Shipment, data: Partial<InsertShipment>, options: ShipmentWriteOptions): Promise<boolean> {
  if (data.breakdownJson === undefined) return false;
  const original = cashObject(before.breakdownJson), next = cashObject(data.breakdownJson);
  const added = checkoutSlots.filter(key => !Object.prototype.hasOwnProperty.call(original, key) && Object.prototype.hasOwnProperty.call(next, key));
  if (!added.length) return false;
  if (added.length !== 1 || original.piggyCoinRedemption !== undefined || (added[0] === "piggyCoinItemRedemption" && original.piggyCoinItemRedemption !== undefined) || before.status !== "PENDING_PAYMENT" || (data.status !== undefined && data.status !== before.status) || options.actorUserId !== before.userId || options.expectedRevision !== before.revision || options.expectedStatus !== before.status || options.source !== (added[0] === "piggyCoinRedemption" ? "shipment_coin_save" : "shipment_coin_item_save")) return checkoutConflict();
  const stripped = { ...next }; delete stripped[added[0]];
  if (pointsStable(stripped) !== pointsStable(original) || original.pointsRedemption !== undefined || original.agentRewardSpend !== undefined) return checkoutConflict();
  if (hasCheckoutSlot(before)) checkoutSnapshotAmounts(before);
  const after = { ...before, ...data, revision: before.revision + 1 } as Shipment;
  const { coin, item } = checkoutSnapshotAmounts(after), r = added[0] === "piggyCoinRedemption" ? coin! : item!;
  if (r.revision !== after.revision || decimalToCashCents(before.totalCost).toString() !== r.grossCents || cashShipmentFingerprint({ ...after, totalCost: before.totalCost, pointsDiscount: before.pointsDiscount, breakdownJson: before.breakdownJson }) !== cashShipmentFingerprint(before)) return checkoutConflict();
  const [payment] = await tx.select().from(payments).where(eq(payments.id, Number(r.paymentId))).for("update");
  if (!payment || payment.userId !== before.userId || payment.relatedType !== "shipment" || payment.relatedId !== before.id || payment.status !== "pending" || payment.paymentMethod !== "transfer" || payment.merchantTradeNo !== `TRANSFER-${before.shipmentNo}` || decimalToCashCents(payment.amount).toString() !== r.grossCents) return checkoutConflict();
  if (added[0] === "piggyCoinRedemption") {
    const ledger = (await tx.execute(sql`SELECT l.*, r.actor_id, r.request_id, r.operation, r.result AS receipt_result FROM piggy_coin_ledger l JOIN piggy_coin_receipts r ON r.id=l.receipt_id WHERE l.id=${String(r.debitLedgerId)}::uuid`)).rows[0];
    const receipt = cashObject(ledger?.receipt_result), metadata = cashObject(ledger?.metadata);
    if (!ledger || Number(ledger.user_id) !== before.userId || Number(ledger.delta_coins) !== -Number(r.coins) || ledger.unit !== "COIN_V1" || ledger.kind !== "CHECKOUT" || ledger.business_key !== `fund:shipment:${before.id}` || ledger.receipt_id !== r.receiptId || ledger.reverses_id || metadata.orderKind !== "shipment" || metadata.orderId !== before.id || Number(ledger.actor_id) !== before.userId || ledger.request_id !== r.operationKey || ledger.operation !== "funding.debit" || receipt.state !== "CONFIRMED" || receipt.ledgerId !== r.debitLedgerId || receipt.receiptId !== r.receiptId || receipt.coins !== r.coins) return checkoutConflict();
  } else {
    const use = (await tx.execute(sql`SELECT u.*, i.status AS inventory_status, i.user_id AS inventory_owner, i.used_order_kind, i.used_order_id FROM piggy_coin_item_uses u JOIN piggy_coin_inventory i ON i.id=u.inventory_id WHERE u.id=${String(r.useId)}::uuid`)).rows[0];
    if (!use || use.inventory_id !== r.inventoryId || Number(use.user_id) !== before.userId || use.order_kind !== "shipment" || Number(use.order_id) !== before.id || use.state !== "CONSUMED" || Number(use.benefit_money_cents) !== r.totalDiscountCents || use.business_key !== `shipping:item:${before.id}` || use.inventory_status !== "USED" || Number(use.inventory_owner) !== before.userId || use.used_order_kind !== "shipment" || Number(use.used_order_id) !== before.id) return checkoutConflict();
  }
  return true;
}
export interface ShipmentWriteOptions {
  expectedRevision?: number;
  expectedStatus?: string;
  actorUserId?: number;
  source?: string;
  reason?: string | null;
  paymentProofRejection?: ProofEvent;
  publicReasonCode?: ShipmentPublicReasonCode;
  cashPaidOperationId?: string;
  couponPaidOperationKey?: string;
  coinPaidOperationKey?: string;
}
export function assertShipmentPatchAllowed(
  before: Shipment,
  data: Partial<InsertShipment>,
  options: ShipmentWriteOptions = {},
  verifiedFullCash = false,
  verifiedCheckoutAddition = false,
  verifiedZeroCoupon = false
): void {
  if (hasCheckoutSlot(before)) {
    checkoutSnapshotAmounts(before);
    if (!verifiedCheckoutAddition && cashShipmentFingerprint({ ...before, ...data } as Shipment) !== cashShipmentFingerprint(before)) checkoutConflict();
  }
  if (!verifiedCheckoutAddition && data.breakdownJson !== undefined) {
    const old = cashObject(before.breakdownJson), next = cashObject(data.breakdownJson);
    if (checkoutSlots.some(key => pointsStable(old[key]) !== pointsStable(next[key]) || Object.prototype.hasOwnProperty.call(old, key) !== Object.prototype.hasOwnProperty.call(next, key))) checkoutConflict();
  }
  const points = savedPointsSnapshot(before);
  if (
    points &&
    ((data.totalCost !== undefined && data.totalCost !== before.totalCost) ||
      (data.pointsUsed !== undefined &&
        data.pointsUsed !== before.pointsUsed) ||
      (data.pointsDiscount !== undefined &&
        data.pointsDiscount !== before.pointsDiscount) ||
      (data.breakdownJson !== undefined &&
        pointsStable(data.breakdownJson) !==
          pointsStable(before.breakdownJson)) ||
      (data.userId !== undefined && data.userId !== before.userId) ||
      (data.paymentMethod !== undefined &&
        data.paymentMethod !== before.paymentMethod))
  )
    throw new TRPCError({
      code: "CONFLICT",
      message: "POINTS_FINANCIAL_SNAPSHOT_IMMUTABLE",
    });
  if (
    (options.expectedRevision !== undefined &&
      before.revision !== options.expectedRevision) ||
    (options.expectedStatus !== undefined &&
      before.status !== options.expectedStatus)
  )
    throw new TRPCError({ code: "CONFLICT", message: "REVISION_CONFLICT" });
  const protectedKeys = [
    "revision",
    "deliveredAt",
    "completedAt",
    "completedBy",
    "completedByRole",
    "completionRequestKey",
  ] as const;
  if (protectedKeys.some(k => data[k] !== undefined))
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "SHIPMENT_COMPLETION_FIELDS_IMMUTABLE",
    });
  if (
    before.completedAt &&
    Object.keys(data).some(k =>
      [
        "status",
        "totalCost",
        "paymentProof",
        "paymentMethod",
        "paymentSurcharge",
        "warehouseId",
        "sourceOrderId",
        "sourceOrderItemId",
        "userId",
        "trackingNumberTW",
        "containerDate",
        "loadingDate",
      ].includes(k)
    )
  )
    throw new TRPCError({
      code: "CONFLICT",
      message: "SHIPMENT_ALREADY_COMPLETED",
    });
  const verifiedPaymentFlow =
    before.status === "PENDING_PAYMENT" &&
    data.status === "PENDING" &&
    typeof data.paymentProof === "string" &&
    /^(MANUAL:|ECPAY:|NEWEBPAY:|SINOPAC:)/.test(data.paymentProof);
  const cashPaymentFlow =
    (verifiedFullCash || verifiedZeroCoupon) &&
    before.status === "PENDING_PAYMENT" &&
    data.status === "PENDING" &&
    data.paymentProof === undefined;
  if (
    data.status !== undefined &&
    !canTransitionShipmentStatus(before.status, data.status) &&
    !verifiedPaymentFlow &&
    !cashPaymentFlow
  )
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "SHIPMENT_STATUS_TRANSITION_INVALID",
    });
}
export async function updateShipmentLocked(
  tx: ShipmentTx,
  id: number,
  data: Partial<InsertShipment>,
  options: ShipmentWriteOptions = {}
): Promise<{ before: Shipment; after: Shipment; statusChanged: boolean }> {
  const [before] = await tx
    .select()
    .from(shipments)
    .where(eq(shipments.id, id))
    .for("update");
  if (!before)
    throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
  if(cashObject(before.breakdownJson).seaFunding!==undefined) await (await import("./seaExpressFunding")).assertSeaFundingMutationTx(tx,before,data as Partial<Shipment>);
  if(data.breakdownJson!==undefined && cashObject(before.breakdownJson).seaFunding===undefined && cashObject(data.breakdownJson).seaFunding!==undefined) throw new TRPCError({code:"CONFLICT",message:"SEA_FUNDING_CANONICAL_WRITER_REQUIRED"});
  const { assertShipmentCancellationPatchTx } = await import(
    "./shipmentCancellationFence"
  );
  await assertShipmentCancellationPatchTx(tx, id, data, options.source);
  if (
    Object.keys(data).some(k =>
      [
        "status",
        "totalCost",
        "breakdownJson",
        "pointsDiscount",
        "pointsUsed",
        "paymentProof",
        "invoiceNumber",
        "invoiceDate",
        "invoiceStatus",
        "paymentSurcharge",
      ].includes(k)
    )
  ) {
    const { assertNoUnresolvedPaymentRefund } = await import("./paymentRefund");
    const lockedPayments = await tx
      .select()
      .from(payments)
      .where(
        and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, id))
      )
      .orderBy(asc(payments.id))
      .for("update");
    lockedPayments.forEach(assertNoUnresolvedPaymentRefund);
  }
  const cashPayments = await tx
    .select()
    .from(payments)
    .where(
      and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, id))
    )
    .orderBy(asc(payments.id))
    .for("update");
  const prospective = options.cashPaidOperationId
    ? { ...before, status: "PENDING", revision: before.revision + 1 }
    : before;
  const cashFunding = await readShipmentCashFundingTx(
    tx,
    prospective,
    cashPayments
  );
  let verifiedFullCash = false;
  if (cashFunding.kind !== "NONE") {
    if (
      cashShipmentFingerprint({ ...before, ...data } as Shipment) !==
      cashShipmentFingerprint(before)
    )
      throw new TRPCError({
        code: "CONFLICT",
        message: "CASH_FINANCIAL_SNAPSHOT_IMMUTABLE",
      });
    if (options.cashPaidOperationId) {
      if (
        data.status !== "PENDING" ||
        before.status !== "PENDING_PAYMENT" ||
        options.source !== "cash_wallet" ||
        cashFunding.kind !== "CASH_FULL" ||
        cashFunding.operationId !== options.cashPaidOperationId ||
        cashFunding.appliedRevision !== before.revision + 1 ||
        cashPayments.length !== 1
      )
        throw new TRPCError({
          code: "CONFLICT",
          message: "CASH_FULL_TRANSITION_AUTHORITY_REQUIRED",
        });
      const cashEvents = await tx
        .select()
        .from(shipmentStatusEvents)
        .where(eq(shipmentStatusEvents.shipmentId, id));
      assertFullCashPaidEvidence({
        shipment: prospective,
        payment: cashPayments[0],
        funding: cashFunding,
        events: cashEvents,
      });
      verifiedFullCash = true;
    }
    if (cashFunding.kind === "CASH_FULL" && data.paymentProof !== undefined)
      throw new TRPCError({
        code: "CONFLICT",
        message: "CASH_FULL_TRANSFER_PROOF_FORBIDDEN",
      });
  } else if (options.cashPaidOperationId)
    throw new TRPCError({
      code: "CONFLICT",
      message: "CASH_FULL_TRANSITION_AUTHORITY_REQUIRED",
    });
  const verifiedCheckoutAddition = await verifyCheckoutAdditionTx(tx, before, data, options);
  const seaCoinZero=cashObject(cashObject(before.breakdownJson).seaFunding).netCents==="0"&&Number(cashObject(cashObject(before.breakdownJson).seaFunding).coins)>0;
  const coinZero=decimalToCashCents(before.totalCost??"0")===0n&&(cashObject(before.breakdownJson).piggyCoinRedemption!==undefined||seaCoinZero);
  let verifiedZeroCoin=false;
  if(coinZero||options.coinPaidOperationKey){
    const receipt=await (await import("./shipmentCoinZeroFunding")).readShipmentZeroCoinPaidTx(tx,before,cashPayments);
    if(options.coinPaidOperationKey){
      if(!receipt||receipt.operationKey!==options.coinPaidOperationKey||options.source!=="shipment_coin_funding"||options.actorUserId!==before.userId||options.expectedRevision!==before.revision||options.expectedStatus!=="PENDING_PAYMENT"||before.status!=="PENDING_PAYMENT"||data.status!=="PENDING"||Object.keys(data).some(k=>k!=="status"))return checkoutConflict();
      verifiedZeroCoin=true;
    }
  }
  let verifiedZeroCoupon=false;
  const zeroClaim=decimalToCashCents(before.totalCost??"0")===0n&&(cashObject(before.breakdownJson).piggyCoinItemRedemption!==undefined||cashObject(before.breakdownJson).seaFunding!==undefined);
  if(zeroClaim&&!seaCoinZero||options.couponPaidOperationKey){
    const receipt=await (await import("./shipmentCouponFunding")).readShipmentZeroCouponPaidTx(tx,before,cashPayments);
    if(options.couponPaidOperationKey){
      if(!receipt||receipt.operationKey!==options.couponPaidOperationKey||options.source!=="shipment_coupon_funding"||options.actorUserId!==before.userId||options.expectedRevision!==before.revision||options.expectedStatus!=="PENDING_PAYMENT"||before.status!=="PENDING_PAYMENT"||data.status!=="PENDING"||Object.keys(data).some(k=>k!=="status"))return checkoutConflict();
      verifiedZeroCoupon=true;
    }
  }
  assertShipmentPatchAllowed(before, data, options, verifiedFullCash, verifiedCheckoutAddition,verifiedZeroCoupon||verifiedZeroCoin);
  if (!Number.isSafeInteger(before.revision) || before.revision < 1)
    throw new TRPCError({ code: "CONFLICT", message: "REVISION_CONFLICT" });
  const statusChanged =
    data.status !== undefined && data.status !== before.status;
  let publicReasonCode: ShipmentPublicReasonCode | null = null;
  if (options.publicReasonCode !== undefined) {
    try {
      publicReasonCode = validateShipmentPublicReason(
        options.publicReasonCode,
        data.status ?? before.status
      );
    } catch {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "客戶可見原因不適用於本次物流更新",
      });
    }
    if (!statusChanged || !options.actorUserId)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "客戶可見原因須由有權人員於實際狀態更新明確選取",
      });
  }
  const entries = Object.entries(data).filter(([, v]) => v !== undefined);
  if (
    !entries.length ||
    entries.every(([k, v]) => v === before[k as keyof Shipment])
  )
    return { before, after: before, statusChanged: false };
  if (
    statusChanged &&
    [
      "PENDING",
      "OCEAN_EXPRESS",
      "PROCESSING",
      "CUSTOMS_INSPECTION",
      "SHIPPED",
      "DELIVERED",
    ].includes(data.status!)
  )
    await validateShipmentStatusSources(tx, before);
  const firstWarehouseDeparture =
    ["PENDING", "OCEAN_EXPRESS"].includes(before.status) &&
    (data.status === "PROCESSING" ||
      data.loadingDate != null ||
      data.containerDate != null);
  if (firstWarehouseDeparture) {
    const { assertWarehouseShipmentDepartureTx } = await import(
      "./warehouseCompletion"
    );
    await assertWarehouseShipmentDepartureTx(
      tx,
      before,
      options.actorUserId ?? 0
    );
  }
  const now = new Date();
  // Only a real SHIPPED→DELIVERED transition records now. No historical backfill and no timestamp overwrite.
  const deliveredAt =
    statusChanged && data.status === "DELIVERED" && before.deliveredAt === null
      ? now
      : before.deliveredAt;
  const [after] = await tx
    .update(shipments)
    .set({
      ...data,
      revision: before.revision + 1,
      deliveredAt,
      updatedAt: now,
    })
    .where(
      and(
        eq(shipments.id, id),
        eq(shipments.revision, before.revision),
        ...(before.completedAt === null ? [isNull(shipments.completedAt)] : [])
      )
    )
    .returning();
  if (!after)
    throw new TRPCError({ code: "CONFLICT", message: "REVISION_CONFLICT" });
  if (statusChanged) {
    const [originalEvent] = await tx
      .insert(shipmentStatusEvents)
      .values({
        shipmentId: id,
        userId: before.userId,
        previousStatus: before.status,
        status: after.status,
        source: options.source ?? "legacy_status_writer",
        actorUserId: options.actorUserId ?? null,
        reason: options.reason ?? null,
        action: "STATUS_CHANGE",
        shipmentRevision: after.revision,
        dedupeKey: `status_revision_${after.revision}`,
        createdAt: now,
        metadata: publicReasonCode ? { publicReasonCode } : null,
      })
      .returning();
    if (after.status === "CANCELLED") {
      const { captureOriginalProtectionCancellation } = await import(
        "./transportProtectionOriginalBridge"
      );
      await captureOriginalProtectionCancellation(
        tx as Parameters<typeof captureOriginalProtectionCancellation>[0],
        after,
        originalEvent.id
      );
    }
    // Only the canonical same-transaction rejection carries customer-facing text.
    // Generic status reasons/admin notes must never become public proof reasons.
    const rejection = options.paymentProofRejection;
    const proofRejected =
      options.source === "payment_proof" &&
      before.status === "AWAITING_REVIEW" &&
      after.status === "PENDING_PAYMENT" &&
      rejection?.eventType === "REJECTED" &&
      rejection.shipmentId === after.id &&
      rejection.actorUserId === options.actorUserId &&
      Number.isSafeInteger(rejection.id) && rejection.id > 0 &&
      proofReasonSchema.safeParse(rejection.reasonCode).success &&
      Boolean(rejection.customerReason?.trim());
    await persistShipmentNotification(
      tx,
      after,
      proofRejected ? "付款憑證已退回" : "集運單狀態更新",
      proofRejected
        ? `集運單 ${after.shipmentNo ?? after.id} 的付款憑證已退回。退回原因：${rejection!.customerReason!.trim()}。請開啟本通知回到原集運單，重新上傳付款憑證，請勿重複轉帳。`
        : `${SHIPMENT_STATUS_MESSAGES[after.status as ShipmentLifecycleStatus] ?? after.status}（${after.shipmentNo ?? after.id}）`,
      `status_${after.status.toLowerCase()}`
    );
  }
  return { before, after, statusChanged };
}
