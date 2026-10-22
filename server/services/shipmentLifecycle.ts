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

export type ShipmentLifecycleStatus = (typeof SHIPMENT_STATUS_ORDER)[number] | "CANCELLED" | "RETURNED";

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

export const SHIPMENT_STATUS_MESSAGES: Record<ShipmentLifecycleStatus, string> = {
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

const TRANSITIONS: Record<ShipmentLifecycleStatus, ReadonlySet<ShipmentLifecycleStatus>> = {
  PENDING_PAYMENT: new Set<ShipmentLifecycleStatus>(["AWAITING_REVIEW", "CANCELLED", "RETURNED"]),
  AWAITING_REVIEW: new Set<ShipmentLifecycleStatus>(["PENDING_PAYMENT", "PENDING", "RETURNED"]),
  PENDING: new Set<ShipmentLifecycleStatus>(["OCEAN_EXPRESS", "PROCESSING", "CANCELLED", "RETURNED"]),
  OCEAN_EXPRESS: new Set<ShipmentLifecycleStatus>(["PROCESSING", "CANCELLED", "RETURNED"]),
  PROCESSING: new Set<ShipmentLifecycleStatus>(["CUSTOMS_INSPECTION", "SHIPPED"]),
  CUSTOMS_INSPECTION: new Set<ShipmentLifecycleStatus>(["PROCESSING", "SHIPPED"]),
  SHIPPED: new Set<ShipmentLifecycleStatus>(["DELIVERED"]),
  DELIVERED: new Set<ShipmentLifecycleStatus>(),
  CANCELLED: new Set<ShipmentLifecycleStatus>(),
  RETURNED: new Set<ShipmentLifecycleStatus>(),
};

export function isShipmentLifecycleStatus(value: string | null | undefined): value is ShipmentLifecycleStatus {
  return typeof value === "string" && value in SHIPMENT_STATUS_LABELS;
}

export function canTransitionShipmentStatus(from: string, to: string) {
  if (!isShipmentLifecycleStatus(from) || !isShipmentLifecycleStatus(to)) return false;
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
};

/**
 * 客戶端「刪除」一律是取消並保留紀錄；只有尚未完成金流、開票或裝櫃的集運單可退回包裹。
 */
export function cancellationBlockReason(input: CancellationGuardInput): string | null {
  if (["DELIVERED", "SHIPPED", "PROCESSING", "CUSTOMS_INSPECTION"].includes(input.status) || input.containerDate || input.loadingDate) {
    return "集運單已進入裝櫃或運送流程，無法直接取消，請聯絡客服協助處理";
  }
  if (input.invoiceNumber || ["issued", "allowance"].includes(String(input.invoiceStatus || "").toLowerCase())) {
    return "集運單已開立發票，無法直接取消，請聯絡客服處理作廢與後續退回";
  }
  if (input.paymentProof || ["paid", "reviewing", "approved"].includes(String(input.paymentStatus || "").toLowerCase())) {
    return "集運單付款已完成或正在核款，無法直接取消，請等待審核結果或聯絡客服";
  }
  if (!["PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING", "OCEAN_EXPRESS"].includes(input.status)) {
    return "此集運單狀態無法取消";
  }
  return null;
}

export function buildShipmentTimeline(status: string, createdAt?: Date | null, events: Array<{ previousStatus?: string | null; status: string; createdAt: Date; reason?: string | null }> = []) {
  const byStatus = new Map<string, { createdAt: Date; reason?: string | null }>();
  for (const event of events) {
    if (isShipmentLifecycleStatus(event.status)) byStatus.set(event.status, { createdAt: event.createdAt, reason: event.reason });
  }
  if (createdAt && !byStatus.has(status)) byStatus.set(status, { createdAt });
  return SHIPMENT_STATUS_ORDER.map((key) => {
    const event = byStatus.get(key);
    return {
      key,
      label: SHIPMENT_STATUS_LABELS[key],
      message: SHIPMENT_STATUS_MESSAGES[key],
      completed: Boolean(event) || SHIPMENT_STATUS_ORDER.indexOf(key) < SHIPMENT_STATUS_ORDER.indexOf(status as any),
      active: key === status,
      occurredAt: event?.createdAt ?? null,
      reason: event?.reason ?? null,
    };
  });
}
