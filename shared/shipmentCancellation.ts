export type CancellationActor = { role: "MEMBER" | "STAFF"; id: number };
export type CancellationState =
  | "NONE"
  | "PENDING_REVIEW"
  | "PAYMENT_CHECK_REQUIRED"
  | "VOID_PENDING"
  | "CANCELLED"
  | "REJECTED";
export interface CancellationView {
  shipmentId: number;
  shipmentNo: string | null;
  revision: number;
  state: CancellationState;
  requestKey: string | null;
  canCancelDirect: boolean;
  canRequestReview: boolean;
  blockReason: string | null;
  reason: string | null;
  customerReason: string | null;
  reviewReason: string | null;
  paid: boolean;
  invoiceStatus: "NONE" | "ISSUED" | "VOID_PENDING" | "VOIDED" | "UNKNOWN";
  refundStatus: "NOT_REQUIRED" | "MANUAL_REVIEW";
}
export interface SubmitShipmentCancellationInput {
  shipmentId: number;
  expectedRevision: number;
  operationKey: string;
  reason: string;
}
export interface ReviewShipmentCancellationInput
  extends SubmitShipmentCancellationInput {
  requestKey: string;
  decision: "APPROVE" | "REJECT" | "CHECK";
}
