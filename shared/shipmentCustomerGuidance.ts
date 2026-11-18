export const shipmentPublicReasonCodes = ["CUSTOMS_RANDOM_INSPECTION", "LOGISTICS_REARRANGEMENT", "CUSTOMER_REQUEST_CANCEL", "REVIEW_RETURNED"] as const;
export type ShipmentPublicReasonCode = typeof shipmentPublicReasonCodes[number];
const reasonStates: Record<ShipmentPublicReasonCode, readonly string[]> = { CUSTOMS_RANDOM_INSPECTION: ["CUSTOMS_INSPECTION"], LOGISTICS_REARRANGEMENT: ["PROCESSING", "OCEAN_EXPRESS"], CUSTOMER_REQUEST_CANCEL: ["CANCELLED"], REVIEW_RETURNED: ["RETURNED"] };
export const shipmentPublicReasonCopy: Record<ShipmentPublicReasonCode, string> = {
  CUSTOMS_RANDOM_INSPECTION: "本單遇海關抽查，正在配合查驗。",
  LOGISTICS_REARRANGEMENT: "本單物流作業安排已調整，請依目前進度查看後續更新。",
  CUSTOMER_REQUEST_CANCEL: "已依取消申請停止本次集運流程。",
  REVIEW_RETURNED: "本次集運審核已退回，請查看包裹清單或聯繫客服確認後續安排。",
};
/** Caller must persist this explicit selection ONLY in the original successful STATUS_CHANGE transaction. */
export function validateShipmentPublicReason(code: unknown, nextStatus: string): ShipmentPublicReasonCode | null {
  if (code === undefined || code === null) return null;
  if (typeof code !== "string" || !shipmentPublicReasonCodes.includes(code as ShipmentPublicReasonCode) || !reasonStates[code as ShipmentPublicReasonCode].includes(nextStatus)) throw new Error("客戶可見原因不適用於本次物流更新");
  return code as ShipmentPublicReasonCode;
}
export function customerShipmentEvent<T extends Date | string>(event: { id: number; status: string; previousStatus?: string | null; action: string | null; createdAt: T; metadata?: unknown }) {
  let publicReasonCode: ShipmentPublicReasonCode | null = null;
  if (event.action === "STATUS_CHANGE" && typeof event.metadata === "object" && event.metadata !== null && !Array.isArray(event.metadata)) {
    try { publicReasonCode = validateShipmentPublicReason((event.metadata as Record<string, unknown>).publicReasonCode, event.status); } catch { /* Unknown stored codes remain private. */ }
  }
  return { id: event.id, status: event.status, previousStatus: event.previousStatus ?? null, action: event.action, createdAt: event.createdAt,
    publicReasonCode, publicReason: publicReasonCode ? shipmentPublicReasonCopy[publicReasonCode] : null };
}
export interface ShipmentCustomerGuidance { currentWork: string; memberInstruction: string; action: "NONE" | "VIEW_PAYMENT" | "VIEW_TRACKING" | "VIEW_RECEIPT" | "VIEW_PACKAGES" | "CONTACT_SUPPORT" | "RELOAD" }
/** Navigation information only; never a payment, shipment or receipt permission. */
export function shipmentCustomerGuidance(input: { status: string; packingRequired?: boolean; proofSubmitted?: boolean; trackingNumber?: string | null; completedAt?: Date | string | null; canConfirmReceipt?: boolean }): ShipmentCustomerGuidance {
  if (input.packingRequired) return { currentWork: "最後出貨包待倉庫核對", memberInstruction: "尚無已確認應付金額，請勿轉帳或付款。", action: "NONE" };
  const guide = (currentWork: string, memberInstruction: string, action: ShipmentCustomerGuidance["action"] = "NONE") => ({ currentWork, memberInstruction, action });
  switch (input.status) {
    case "PENDING_PAYMENT": return guide("本單尚待付款／憑證處理", "請查看本單付款資料；是否可補傳以本單目前資格為準。", "VIEW_PAYMENT");
    case "AWAITING_REVIEW": return guide("本單等待審核", input.proofSubmitted ? "憑證已送出，待人工核款。" : "暫不需操作，可查看後續更新。");
    case "PENDING": return guide("已審核，等待作業安排", "暫不需操作，可查看後續更新。");
    case "OCEAN_EXPRESS": return guide("已轉海快，等待裝櫃安排", "暫不需操作，可查看後續更新。");
    case "PROCESSING": return guide("已裝櫃，海運運輸中", "暫不需操作，可查看後續更新。");
    case "CUSTOMS_INSPECTION": return guide("海關查驗中", "尚無已確認的補件要求，暫不需操作。");
    case "SHIPPED": return guide("台灣派送中", input.trackingNumber?.trim() ? "可查看已提供的台灣物流資訊。" : "物流資訊尚未提供，可查看後續更新。", input.trackingNumber?.trim() ? "VIEW_TRACKING" : "NONE");
    case "DELIVERED": return guide(input.completedAt ? "已確認收貨" : "已送達", input.completedAt ? "本單已確認收貨，無需再次確認。" : "請查看本單收貨資格。", input.completedAt ? "NONE" : "VIEW_RECEIPT");
    case "CANCELLED": case "RETURNED": return guide("本次集運流程已取消／退回", "請查看本人包裹或聯繫客服確認後續安排。", "VIEW_PACKAGES");
    default: return guide("狀態待確認", "請重新載入或聯繫客服。", "RELOAD");
  }
}
