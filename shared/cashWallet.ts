import { z } from "zod";

/** Cash is a payment asset, never points, a discount, or an annual-fee asset. */
export const CASH_UNIT = "TWD_CASH" as const;
export const MAX_CASH_CENTS = "999999999999";
export const centsStringSchema = z.string().regex(/^(0|[1-9][0-9]{0,11})$/);
export const positiveCentsStringSchema = centsStringSchema.refine(
  v => v !== "0",
  "CASH_AMOUNT_MUST_BE_POSITIVE"
);
export const operationKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);
export const cashHashSchema = z.string().regex(/^[a-f0-9]{64}$/);
const id = z.number().int().positive().max(2147483647);
const reference = z.string().trim().min(1).max(256);
export const cashBalanceInputSchema = z.object({}).strict();
export const cashOperationsInputSchema = z
  .object({
    limit: z.number().int().min(1).max(50).default(20),
    cursor: z
      .object({ createdAt: z.string().datetime(), id: z.string().uuid() })
      .strict()
      .optional(),
  })
  .strict();
export const cashPreviewShipmentInputSchema = z
  .object({ shipmentId: id, cashCents: centsStringSchema })
  .strict();
export const cashApplyShipmentInputSchema = cashPreviewShipmentInputSchema
  .extend({
    cashCents: positiveCentsStringSchema,
    expectedRevision: id,
    operationKey: operationKeySchema,
    confirmationToken: cashHashSchema,
  })
  .strict();
export const cashOperationReceiptInputSchema = z
  .object({ operationKey: operationKeySchema })
  .strict();
export const cashCreditSourceSchema = z
  .object({
    kind: z.literal("BANK_RECEIPT"),
    bankAccountScope: z.string().trim().min(1).max(64),
    receiptReference: z.string().trim().min(1).max(128),
    shipmentId: id,
    paymentId: id,
    bankTransferId: id,
    receivedCents: positiveCentsStringSchema,
    allocatedToOriginalCents: positiveCentsStringSchema,
    alreadyReturnedCents: centsStringSchema,
    evidenceReference: reference,
  })
  .strict();
export const cashPreviewOverpaymentInputSchema = z
  .object({
    userId: id,
    source: cashCreditSourceSchema,
    amountCents: positiveCentsStringSchema,
    reason: z.string().trim().min(1).max(500),
    customerConsentReference: reference,
    legacyCreditReviewReference: reference,
    expectedShipmentRevision: id,
  })
  .strict();
export const cashCreditOverpaymentInputSchema =
  cashPreviewOverpaymentInputSchema
    .extend({
      operationKey: operationKeySchema,
      confirmationToken: cashHashSchema,
    })
    .strict();
export const cashAdminOperationReceiptInputSchema = z
  .object({ actorId: id, operationKey: operationKeySchema })
  .strict();
export type CentsString = string;
export type OperationKey = string;
export type CashOperationKind =
  | "OVERPAYMENT_CREDIT"
  | "SHIPMENT_APPLY"
  | "SHIPMENT_RELEASE";
export type CashApplyShipmentInput = z.infer<
  typeof cashApplyShipmentInputSchema
>;
export type CashCreditOverpaymentInput = z.infer<
  typeof cashCreditOverpaymentInputSchema
>;
export type CashPreviewOverpaymentInput = z.infer<
  typeof cashPreviewOverpaymentInputSchema
>;
export type CashOperationsInput = z.infer<typeof cashOperationsInputSchema>;
export interface CashBalanceResult {
  unit: typeof CASH_UNIT;
  balanceCents: string | null;
  walletExists: boolean;
  dataReadAt: string;
}
export interface CashOperationView {
  id: string;
  kind: CashOperationKind;
  amountCents: string;
  direction: "CREDIT" | "DEBIT";
  balanceBeforeCents: string;
  balanceAfterCents: string;
  shipmentId: number | null;
  paymentId: number | null;
  createdAt: string;
  description: string;
  legacyTransactionId: number | null;
}
export interface CashOperationsResult {
  unit: typeof CASH_UNIT;
  data: CashOperationView[];
  nextCursor: { createdAt: string; id: string } | null;
  dataReadAt: string;
}
export interface CashShipmentPreview {
  shipmentId: number;
  paymentId: number | null;
  revision: number;
  feeCents: string | null;
  availableCashCents: string | null;
  requestedCashCents: string;
  remainingTransferCents: string | null;
  mode: "TRANSFER_ONLY" | "MIXED" | "CASH_FULL";
  eligible: boolean;
  ineligibleReason: string | null;
  confirmationToken: string | null;
  dataReadAt: string;
}
export interface CashApplyResult {
  operationId: string;
  operationKey: string;
  shipmentId: number;
  paymentId: number;
  revision: number;
  feeCents: string;
  cashAppliedCents: string;
  remainingTransferCents: string;
  balanceAfterCents: string;
  mode: "MIXED" | "CASH_FULL";
  paymentState: "PENDING_TRANSFER" | "PAID";
  shipmentStatus: "PENDING_PAYMENT" | "PENDING";
  paidAt: string | null;
  eventId: number;
  replayed: boolean;
}
export interface CashCreditResult {
  operationId: string;
  operationKey: string;
  kind: "OVERPAYMENT_CREDIT";
  userId: number;
  amountCents: string;
  balanceBeforeCents: string;
  balanceAfterCents: string;
  sourceShipmentId: number;
  sourcePaymentId: number;
  createdAt: string;
  replayed: boolean;
}
export interface CashReleaseResult {
  operationId: string;
  operationKey: string;
  kind: "SHIPMENT_RELEASE";
  shipmentId: number;
  paymentId: number;
  reversesOperationId: string;
  amountCents: string;
  balanceAfterCents: string;
  createdAt: string;
  eventId: number;
  replayed: boolean;
}
export type CashOperationResult =
  | CashApplyResult
  | CashCreditResult
  | CashReleaseResult;
export interface CashOperationReceipt {
  state: "CONFIRMED" | "UNKNOWN";
  retryAllowed: false;
  result: CashOperationResult | null;
  authoritative: {
    balanceCents: string | null;
    shipment?: {
      id: number;
      revision: number;
      status: string;
      paymentStatus: string | null;
      releaseOperationId: string | null;
    };
  };
  dataReadAt: string;
}
export interface CashOverpaymentPreview {
  expectedAmountCents: string | null;
  sourceShipment: {
    id: number;
    userId: number;
    revision: number;
    status: string;
  };
  sourcePayment: { id: number; amountCents: string; status: string } | null;
  receivedCents: string;
  allocatedToOriginalCents: string;
  alreadyReturnedCents: string;
  eligible: boolean;
  reason: string | null;
  token: string | null;
  readAt: string;
}
// Stable aliases for consumers using short contract names.
export const cashBalanceSchema = cashBalanceInputSchema;
export const cashOperationsSchema = cashOperationsInputSchema;
export const cashPreviewShipmentSchema = cashPreviewShipmentInputSchema;
export const cashApplyShipmentSchema = cashApplyShipmentInputSchema;
export const cashOperationReceiptSchema = cashOperationReceiptInputSchema;
export const cashPreviewOverpaymentSchema = cashPreviewOverpaymentInputSchema;
export const cashCreditOverpaymentSchema = cashCreditOverpaymentInputSchema;
export const cashAdminOperationReceiptSchema =
  cashAdminOperationReceiptInputSchema;
