export const mallInvoiceIntentStates = ["PREPARED", "SENDING", "UNKNOWN", "CONFIRMED", "REJECTED", "NOT_SENT", "FINANCE_REQUIRED"] as const;
export type MallInvoiceIntentState = typeof mallInvoiceIntentStates[number];
/** Private finance-only payload. Monetary values stay decimal strings until a verified provider adapter boundary. */
export interface MallInvoiceIntentPayload {
  version: 397; orderId: number; orderKey: string; merchantIdentity: string; buyerIdentifier: string; buyerName: string; buyerEmail: string | null;
  items: Array<{ sourceItemId: number | null; sourceGroupId: number | null; description: string; quantity: number; unitPrice: string; amount: string }>;
  salesAmount: string; taxAmount: string; totalAmount: string; currency: "TWD";
}
export interface MallInvoiceIntentDTO { id: number; orderId: number; invoiceId: number | null; orderKey: string; merchantIdentity: string; payload: MallInvoiceIntentPayload; payloadHash: string; state: MallInvoiceIntentState; revision: number; preparedAt: string; attemptedAt: string | null; confirmedAt: string | null }
