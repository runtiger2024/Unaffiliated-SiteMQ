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
import { reliableInstant } from "../../shared/shipmentFreshness";
import { TRPCError } from "@trpc/server";
import { savedPointsSnapshot, pointsStable } from "./shipmentPointsMath";
import { and, asc, eq, isNull } from "drizzle-orm";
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
import {
  validateShipmentPublicReason,
  type ShipmentPublicReasonCode,
} from "../../shared/shipmentCustomerGuidance";
import {
  readShipmentCashFundingTx,
  assertFullCashPaidEvidence,
} from "./cashWalletFunding";
import { cashShipmentFingerprint } from "./cashWalletMath";
export interface ShipmentWriteOptions {
  expectedRevision?: number;
  expectedStatus?: string;
  actorUserId?: number;
  source?: string;
  reason?: string | null;
  publicReasonCode?: ShipmentPublicReasonCode;
  cashPaidOperationId?: string;
}
export function assertShipmentPatchAllowed(
  before: Shipment,
  data: Partial<InsertShipment>,
  options: ShipmentWriteOptions = {},
  verifiedFullCash = false
): void {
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
    verifiedFullCash &&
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
  assertShipmentPatchAllowed(before, data, options, verifiedFullCash);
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
    await persistShipmentNotification(
      tx,
      after,
      "集運單狀態更新",
      `${SHIPMENT_STATUS_MESSAGES[after.status as ShipmentLifecycleStatus] ?? after.status}（${after.shipmentNo ?? after.id}）`,
      `status_${after.status.toLowerCase()}`
    );
  }
  return { before, after, statusChanged };
}
