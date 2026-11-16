import { z } from "zod";
import { shipmentCompletionInputSchema } from "./mallV397Lifecycle";
export { shipmentCompletionInputSchema } from "./mallV397Lifecycle";
export type { ShipmentCompletionActorRole, ShipmentCompletionDTO, ShipmentCompletionResultDTO } from "./mallV397Lifecycle";
export type ShipmentCompletionInput = z.infer<typeof shipmentCompletionInputSchema>;
export const shipmentCompletionReasons = {
  SHIPMENT_ALREADY_COMPLETED: "已確認收貨完成",
  REVISION_CONFLICT: "集運資料已更新，請重新載入",
  DELIVERY_EVIDENCE_REQUIRED: "尚未真正送達，或缺少送達時間證據",
  TAIWAN_LAST_MILE_REQUIRED: "僅台灣末端派送可確認收貨；自提不適用",
  PAYMENT_EVIDENCE_REQUIRED: "缺少全額銀行轉帳人工核款證據，暫時無法確認完成",
  SOURCE_EVIDENCE_REQUIRED: "缺少入倉／來源或同倉一致性證據，請聯絡客服",
} as const;
export type ShipmentCompletionReason = keyof typeof shipmentCompletionReasons;
/** Optional for old clients/records; the server must supply eligibility before enabling confirmation. */
export interface ShipmentCompletionView {
  completedAt: string | null;
  completedBy: number | null;
  completedByRole: "MEMBER" | "STAFF" | null;
  deliveredAt?: string | null;
  revision?: number | null;
  canComplete?: boolean;
  ineligibleReason?: ShipmentCompletionReason | null;
}
