import { z } from "zod";
import type { DeliveryMode } from "./mall";
export const mallItemProgressStates = ["ORDERED", "MAKING", "CHINA_IN_TRANSIT", "WAREHOUSE_ARRIVED", "DIRECT_TW_IN_TRANSIT", "DELIVERED_TW"] as const;
export type MallItemProgressStatus = typeof mallItemProgressStates[number];
export const mallItemProgressSchema = z.enum(mallItemProgressStates);
export interface MallItemProgressDTO {
  status: MallItemProgressStatus | null; revision: number | null; orderedAt: string | null; makingAt: string | null;
  chinaInTransitAt: string | null; warehouseArrivedAt: string | null; directTwInTransitAt: string | null; deliveredTwAt: string | null;
  warehouseScannedAt: string | null;
}
export interface MallProgressEvidence { reference: string; note?: string }
const requestKey = z.string().min(8).max(128).regex(/^[A-Za-z0-9_-]+$/);
const id = z.number().int().positive();
export const itemProgressInputSchema = z.object({ orderId: id, groupId: id, requestKey, expectedOrderRevision: id, expectedGroupRevision: id, items: z.array(z.object({ itemId: id, expectedRevision: id }).strict()).min(1).max(100).refine(v => new Set(v.map(i => i.itemId)).size === v.length, "品項不可重複"), target: mallItemProgressSchema, reason: z.string().trim().min(1).max(2000), evidence: z.object({ reference: z.string().trim().min(1).max(2048), note: z.string().trim().max(2000).optional() }).strict().optional() }).strict();
export interface MallItemProgressResultDTO { orderId: number; groupId: number; orderRevision: number; groupRevision: number; items: Array<{ itemId: number; progress: MallItemProgressDTO }>; replayed: boolean }
/** Null is unknown historical evidence, never manufacture ORDERED or dates from fulfilledAt. */
export function assertMallItemProgressTransition(input: { deliveryMode: DeliveryMode; from: MallItemProgressStatus | null; to: MallItemProgressStatus; baseApproved: boolean; fulfillmentEligible: boolean; evidencePresent: boolean }): void {
  const path: readonly MallItemProgressStatus[] = input.deliveryMode === "WAREHOUSE" ? ["ORDERED", "MAKING", "CHINA_IN_TRANSIT", "WAREHOUSE_ARRIVED"] : input.deliveryMode === "DIRECT_TW" ? ["ORDERED", "MAKING", "DIRECT_TW_IN_TRANSIT", "DELIVERED_TW"] : [];
  if (input.from === null || !path.length || path.indexOf(input.to) !== path.indexOf(input.from) + 1 || !path.includes(input.from)) throw new Error("ITEM_PROGRESS_TRANSITION_INVALID");
  if (!input.baseApproved) throw new Error("BASE_PAYMENT_REQUIRED");
  if (input.to !== "MAKING" && (!input.fulfillmentEligible || !input.evidencePresent)) throw new Error("FULFILLMENT_EVIDENCE_REQUIRED");
}
export function aggregateMallItemProgress(items: readonly Pick<MallItemProgressDTO, "status">[]): MallItemProgressStatus | "MIXED" | null {
  if (!items.length || items.some(i => i.status === null)) return null;
  return items.every(i => i.status === items[0].status) ? items[0].status : "MIXED";
}
export type ShipmentCompletionActorRole = "MEMBER" | "STAFF";
export interface ShipmentCompletionDTO { completedAt: string | null; completedBy: number | null; completedByRole: ShipmentCompletionActorRole | null; completionRequestKey?: string | null; revision?: number | null; deliveredAt?: string | null; canComplete?: boolean; ineligibleReason?: string | null }
export const shipmentCompletionInputSchema = z.object({ shipmentId: id, requestKey, expectedRevision: id }).strict();
export interface ShipmentCompletionResultDTO { shipmentId: number; status: "DELIVERED"; completion: ShipmentCompletionDTO; replayed: boolean }
export function assertShipmentCompletionEligible(input: { status: string; taiwanLastMile: boolean; deliveredAt: string | null; fullPaymentApproved: boolean; sourceConsistent: boolean; ownsShipment: boolean; staffAuthorized: boolean; completedAt: string | null; revision: number; expectedRevision: number }): void {
  if (!input.ownsShipment && !input.staffAuthorized) throw new Error("SHIPMENT_COMPLETION_FORBIDDEN");
  if (input.completedAt !== null) throw new Error("SHIPMENT_ALREADY_COMPLETED");
  if (input.revision !== input.expectedRevision || !Number.isSafeInteger(input.revision) || input.revision < 1) throw new Error("REVISION_CONFLICT");
  if (input.status !== "DELIVERED" || !input.taiwanLastMile || !input.deliveredAt || !/(Z|[+-]\d{2}:\d{2})$/.test(input.deliveredAt) || !Number.isFinite(new Date(input.deliveredAt).getTime()) || !input.fullPaymentApproved || !input.sourceConsistent) throw new Error("SHIPMENT_COMPLETION_INELIGIBLE");
}
