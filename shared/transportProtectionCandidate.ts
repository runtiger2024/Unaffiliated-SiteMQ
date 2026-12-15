import { z } from "zod";
/** Candidate only: no insurance/carrier assertion and no payment/payout implementation. */
const token = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const operation = token.min(16);
const integer = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const explanation = z.string().trim().min(2).max(6000).regex(/[\u3400-\u9fff]/);
export const protectionPolicyEditInput = z.object({ rateVersion: token, rateBps: integer.max(10000),
  minimumFeeCents: integer, maximumFeeCents: integer, maximumLossCents: integer,
  termsVersion: token, termsText: explanation }).strict();
export const protectionPolicySaveInput = z.object({ operationKey: operation, expectedRevision: integer, edit: protectionPolicyEditInput }).strict();
export const protectionPolicyApprovalInput = z.object({ operationKey: operation, expectedRevision: integer, authorizationReference: token }).strict();
export const protectionCandidateQuoteInput = z.object({ shipmentId: token }).strict();
export const protectionCandidateSelectInput = z.object({ operationKey: operation, shipmentId: token, fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  selected: z.boolean(), acceptedTermsVersion: token, acknowledgedPaidNature: z.literal(true),
  acknowledgedFreightOnly: z.literal(true), acknowledgedExistingLiability: z.literal(true) }).strict();
export const protectionCandidateCaseInput = z.object({ operationKey: operation, selectionId: token,
  lostUnitIds: z.array(token).min(1).max(200), documentIds: z.array(token).min(1).max(10), customerReason: explanation }).strict();
export const protectionCandidateReviewInput = z.object({ operationKey: operation, caseId: token, expectedRevision: integer,
  action: z.enum(["REQUEST_INFORMATION", "REJECT", "CONFIRM_LOSS"]), customerReason: explanation }).strict();
export const protectionCandidateSupplementInput = z.object({ operationKey: operation, caseId: token, expectedRevision: integer,
  documentIds: z.array(token).min(1).max(10), customerReason: explanation }).strict();
export const protectionCandidateReceiptInput = z.object({ operationKey: operation, kind: z.enum(["POLICY", "APPROVAL", "SELECTION", "CASE", "REVIEW", "SUPPLEMENT"]) }).strict();
export type ProtectionCandidateOperation = z.infer<typeof protectionCandidateReceiptInput>["kind"];
export type ProtectionPolicyEdit = z.infer<typeof protectionPolicyEditInput>;
export type ProtectionCandidateActor = { id: number; role: "CUSTOMER" | "ADMIN" };
export type ProtectionPolicy = ProtectionPolicyEdit & { revision: number; digest: string; createdAt: string };
export interface ProtectionWrittenAuthorization {
  reference: string; policyDigest: string; scope: "PAID_FREIGHT_ONLY"; approvedAdminId: number;
  validFrom: string; validUntil: string; evidenceSha256: string;
}
export interface ProtectionPolicyApproval { policyDigest: string; policyRevision: number; adminId: number; approvedAt: string; authorization: ProtectionWrittenAuthorization }
/** ONLY returned by an injected backend adapter; never accepted as a public API input. */
export interface ProtectionTrustedFreight {
  shipmentId: string; ownerId: number; quoteRevision: number; sourceEventId: string;
  currency: "TWD"; status: "CONFIRMED";
  units: { unitId: string; primaryFreightCents: number; pointsDiscountCents: number; cashFreightCents: number }[];
}
export interface ProtectionCandidateQuote {
  shipmentId: string; fingerprint: string | null; policy: ProtectionPolicy | null;
  freight: ProtectionTrustedFreight | null; feeCents: number | null; canSelect: boolean;
  canCharge: false; canPay: false; blockers: string[];
}
export interface ProtectionSelection {
  id: string; ownerId: number; shipmentId: string; fingerprint: string; policy: ProtectionPolicy;
  approval: ProtectionPolicyApproval; freight: ProtectionTrustedFreight; feeCents: number;
  acceptedAt: string; operationKey: string; acknowledgedPaidNature: true;
  acknowledgedFreightOnly: true; acknowledgedExistingLiability: true;
  state: "SELECTED_PENDING_PAYMENT" | "SERVICE_PAYMENT_CONFIRMED" | "CANCELLED";
  servicePaymentEventId: string | null; serviceFeePaidCents: number; canPay: false;
}
export interface ProtectionCaseDocument { documentId: string; ownerId: number; sha256: string; receivedAt: string; mime: "image/jpeg" | "image/png" | "application/pdf"; byteLength: number }
export interface ProtectionTrustedLossEvidence {
  sourceEventId: string; shipmentId: string; unitIds: string[]; conclusion: "CONFIRMED_LOST";
  confirmedAt: string; evidenceSha256: string;
}
export type ProtectionCandidateCaseStatus = "SUBMITTED" | "NEEDS_INFORMATION" | "PENDING_REVIEW" | "REJECTED" | "COMPENSATION_PENDING_MANUAL_CONFIRMATION";
export interface ProtectionCandidateCaseEvent {
  operationKey: string; actorId: number; occurredAt: string; revision: number;
  status: ProtectionCandidateCaseStatus; reason: string; documents: ProtectionCaseDocument[];
  evidence: ProtectionTrustedLossEvidence | null; reviewCeilingCents: number | null;
}
export interface ProtectionCandidateCase {
  id: string; selectionId: string; ownerId: number; revision: number; lostUnitIds: string[];
  status: ProtectionCandidateCaseStatus; reviewCeilingCents: number | null;
  reserved: { unitId: string; cashCents: number }[]; events: ProtectionCandidateCaseEvent[]; canPay: false;
}
/** Trusted causal integration only. Never put this in a router or deserialize it from request body.
 * Payment/refund adapter must provide allocations frozen from original trusted payment intent.
 * Refunding an unknown provider result stays REFUND_RESERVED, never RELEASED on timeout. */
export interface ProtectionFinancialEvent {
  sourceEventId: string; selectionId: string; occurredAt: string;
  kind: "FREIGHT_PAYMENT" | "SERVICE_PAYMENT" | "REFUND_RESERVED" | "REFUND_CONFIRMED" | "REFUND_RELEASED" | "CANCELLED" | "COMPENSATION_CONFIRMED";
  causeId: string; paymentEventId: string | null; units: { unitId: string; cashCents: number }[];
  serviceFeeCents: number; caseId: string | null;
}
export interface ProtectionCandidateReceipt<T = unknown> { state: "CONFIRMED"; kind: ProtectionCandidateOperation; operationKey: string; committedAt: string; result: T; canCharge: false; canPay: false }
export interface ProtectionCandidateState {
  version: 1; policies: ProtectionPolicy[]; approvals: ProtectionPolicyApproval[];
  selections: ProtectionSelection[]; cases: ProtectionCandidateCase[];
  financialEvents: ProtectionFinancialEvent[];
  receipts: { actorId: number; kind: ProtectionCandidateOperation; operationKey: string; requestHash: string; receipt: ProtectionCandidateReceipt }[];
}
export const emptyProtectionCandidateState = (): ProtectionCandidateState => ({ version: 1, policies: [], approvals: [], selections: [], cases: [], financialEvents: [], receipts: [] });
export const PROTECTION_CANDIDATE_COPY = {
  title: "運輸遺失保障・草案設定", off: "預設關閉。未經書面商品批准、正式設定及驗收，不收費、不實際補償。",
  scope: "僅限該單已付主運費，不包含商品價值；積分折抵不當現金補償。",
  voluntary: "逐單自願選用，不預選；未選用仍保有法律及原運送契約的既有責任。",
  manual: "遺失證據、退款及取消須對帳，補償待人工確認，不會自動付款。",
} as const;
