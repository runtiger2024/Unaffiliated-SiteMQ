export interface AdminShipmentRefundView {
  shipmentId: number; shipmentNo: string; revision: number; paymentId: number|null;
  gateway: string|null; paidAmount: string; refundedAmount: string; remainingAmount: string;
  state: "UNAVAILABLE"|"NOT_REQUESTED"|"PROCESSING"|"UNKNOWN"|"REFUNDED"|"FAILED";
  canRefund: boolean; canCheck: boolean; blockReason: string|null; operationKey: string|null;
  methodLabel: string;
}
export interface RefundAdminShipmentPaymentInput {
  shipmentId: number; paymentId: number; expectedRevision: number; expectedRefundedAmount: string;
  amount: string; operationKey: string; confirmed: true;
}
export interface CheckAdminShipmentRefundInput { shipmentId: number; paymentId: number; operationKey?: string }
