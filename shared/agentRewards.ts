import { z } from "zod";
import {
  operationKeySchema,
  positiveIdSchema,
  type AgentPeriod,
} from "./agentSubscription";
export const rewardInt = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const iso = z.string().datetime();
export const rewardConfigSchema = z
  .object({
    revision: rewardInt,
    policyStartsAt: iso.nullable(),
    commissionBps: rewardInt.max(10000),
    observationMs: rewardInt.nullable(),
    minimumPointQty: rewardInt.min(1),
    pointValueMoneyCents: rewardInt.min(1),
    leaderboardEnabled: z.boolean(),
  })
  .strict();
export type RewardConfig = z.infer<typeof rewardConfigSchema>;
export const defaultRewardConfig = (): RewardConfig => ({
  revision: 0,
  policyStartsAt: null,
  commissionBps: 100,
  observationMs: null,
  minimumPointQty: 1000,
  pointValueMoneyCents: 100,
  leaderboardEnabled: false,
});
export interface RewardStage {
  enabled: boolean;
  financialApproved: boolean;
  schemaVersion: number;
}
export type RewardEligibility = "ELIGIBLE_COMMISSION" | "CONSUME_ONLY";
export interface RewardSource {
  id: string;
  ownerId: number;
  customerKey: string;
  customerMask: string;
  transactionMask: string;
  relationKey: string;
  orderKey: string;
  paymentEventId: string;
  earnedAt: string;
  eligiblePeriod: AgentPeriod | null;
  eligibility: RewardEligibility;
  /** New sources only. Historical sources are never backfilled or promoted. */
  referralBindingEvidence?: TrustedReferralBindingEvidence;
  policyRevision: number;
  commissionBps: number;
  pointValueMoneyCents: number;
  paidMainShippingMoneyCents: number;
  refundedMainShippingMoneyCents: number;
  issuedPointQty: number;
  netEarnedPointQty: number;
  reversedPointQty: number;
  recoveryDuePointQty: number;
  pendingPointQty: number;
  availablePointQty: number;
  reservedPointQty: number;
  consumedPointQty: number;
  paidPointQty: number;
  deliveryEventId: string | null;
  deliveredAt: string | null;
  releasedAt: string | null;
  observationMs: number | null;
}
export interface RewardLedgerEntry {
  id: string;
  sourceId: string;
  ownerId: number;
  kind:
    | "EARN"
    | "RELEASE"
    | "REFUND"
    | "RESERVE"
    | "RETURN"
    | "CONSUME"
    | "PAID";
  pointQty: number;
  eventRef: string;
  at: string;
}
/** Metadata only: private provider objects, never document bytes, public URL or local paths. */
export interface IdentityDocumentMetadata {
  documentId: string;
  ownerId: number;
  providerObjectKey: string;
  providerName: string;
  sha256: string;
  mimeType: "image/jpeg" | "image/png" | "application/pdf";
  byteLength: number;
  purpose: "IDENTITY" | "OWN_BANK";
  uploadedAt: string;
  retentionUntil: string;
  reviewRevision: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "DELETED";
}
export interface IdentityReviewSnapshot {
  reviewId: string;
  ownerId: number;
  verifiedSubjectKey: string;
  purchaserSubjectKey: string;
  applicantSubjectKey: string;
  documentIds: string[];
  revision: number;
  status: "APPROVED";
  reviewedBy: number;
  reviewedAt: string;
  expiresAt: string | null;
}
export interface OwnBankReviewSnapshot {
  reviewId: string;
  ownerId: number;
  verifiedSubjectKey: string;
  accountHolderSubjectKey: string;
  bankAccountToken: string;
  bankAccountMask: string;
  bankCode: string;
  revision: number;
  status: "APPROVED";
  reviewedBy: number;
  reviewedAt: string;
  expiresAt: string | null;
}
export interface TaxReviewSnapshot {
  reviewId: string;
  ownerId: number;
  classification: string;
  policyVersion: string;
  revision: number;
  reviewedBy: number;
  reviewedAt: string;
  grossMoneyCents: number;
  withholdingMoneyCents: number;
  otherDeductionMoneyCents: number;
  netMoneyCents: number;
  explicitRateBps: number | null;
  calculationArtifactId: string;
}
export interface WithdrawalSafetySnapshot {
  identity: IdentityReviewSnapshot;
  bank: OwnBankReviewSnapshot;
  tax: TaxReviewSnapshot;
}
export interface RewardSafetyProvider {
  /** Resolve authoritative latest reviews, calculate tax for exact gross; absent config must reject. */
  verifyForWithdrawal(
    ownerId: number,
    grossMoneyCents: number,
    at: string
  ): Promise<WithdrawalSafetySnapshot>;
  /** Recheck subject/account/review revocation before manual batch export/result acceptance. */
  assertStillValid(
    snapshot: WithdrawalSafetySnapshot,
    at: string
  ): Promise<void>;
}
export interface ManualBankArtifact {
  artifactId: string;
  sha256: string;
  reviewedBy: number;
  reviewedAt: string;
  caseId: string;
  bankAccountToken: string;
  bankReference: string;
  grossMoneyCents: number;
  withholdingMoneyCents: number;
  otherDeductionMoneyCents: number;
  netMoneyCents: number;
  outcome: "PAID" | "FAILED" | "UNKNOWN";
}
export interface ManualBankArtifactProvider {
  resolve(artifactId: string): Promise<ManualBankArtifact>;
}
/** Original server-attested NEW customer binding, not current identity/payment-time inference. */
export interface TrustedReferralBindingEvidence {
  ownerId: number;
  customerId: number;
  relationKey: string;
  referredAt: string;
  evidenceReference: string;
  newCustomer: true;
  eligiblePeriod: AgentPeriod;
}
/** Server-only trusted events; no user payload can set money, owner, relation or event time. */
export interface TrustedPaymentEvent {
  eventId: string;
  orderKey: string;
  occurredAt: string;
  kind: "MAIN_SHIPPING_CONFIRMED";
  paidMainShippingMoneyCents: number;
  directInvitation: {
    ownerId: number;
    customerId: number;
    customerKey: string;
    customerMask: string;
    transactionMask: string;
    relationKey: string;
    bindingEvidence?: TrustedReferralBindingEvidence;
  };
  subscriptionEvidenceReliable: boolean;
}
export interface TrustedDeliveryEvent {
  eventId: string;
  orderKey: string;
  occurredAt: string;
  kind: "DELIVERED";
}
export interface TrustedRefundEvent {
  eventId: string;
  orderKey: string;
  occurredAt: string;
  kind: "MAIN_SHIPPING_REFUNDED";
  cumulativeRefundedMainShippingMoneyCents: number;
}
export interface TrustedRewardEvents {
  payment(eventId: string): Promise<TrustedPaymentEvent>;
  delivery(eventId: string): Promise<TrustedDeliveryEvent>;
  refund(eventId: string): Promise<TrustedRefundEvent>;
  assertConsume(
    orderKey: string,
    ownerId: number,
    pointQty: number
  ): Promise<void>;
}
export type WithdrawalState =
  | "RESERVED"
  | "APPROVED"
  | "RETURNED"
  | "HOLD"
  | "UNKNOWN"
  | "PAID";
export interface WithdrawalCase {
  id: string;
  ownerId: number;
  revision: number;
  pointQty: number;
  grossMoneyCents: number;
  safety: WithdrawalSafetySnapshot;
  allocations: Array<{ sourceId: string; pointQty: number }>;
  status: WithdrawalState;
  reason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  bankReference: string | null;
  artifactId: string | null;
  batchId: string | null;
}
/** Member-safe DTO deliberately omits bank tokens, subject keys and identity metadata. */
export interface WithdrawalCaseDTO {
  id: string;
  revision: number;
  pointQty: number;
  grossMoneyCents: number;
  withholdingMoneyCents: number;
  otherDeductionMoneyCents: number;
  netMoneyCents: number;
  bankAccountMask: string;
  status: WithdrawalState;
  reason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  bankReference: string | null;
  batchId: string | null;
}
export interface RewardBalances {
  pendingPointQty: number;
  availablePointQty: number;
  withdrawablePointQty: number;
  consumeOnlyPointQty: number;
  reservedPointQty: number;
  consumedPointQty: number;
  paidPointQty: number;
  reversedPointQty: number;
  recoveryDuePointQty: number;
}
export interface RewardStatusDTO {
  state: "READY" | "UNAVAILABLE";
  balances: RewardBalances | null;
  sourceGroups?: Array<{ source: "ELIGIBLE_COMMISSION" | "CONSUME_ONLY"; availablePoints: number; frozenPoints: number }> | null;
  activePeriod: AgentPeriod | null;
  canWithdraw: boolean;
  minimumPointQty: number;
  blockers: string[];
  checkedAt: string;
}
export interface RewardContributionDTO {
  sourceId: string;
  customerKey: string;
  customerMask: string;
  transactionMask: string;
  earnedAt: string;
  eligibility: RewardEligibility;
  consumeOnly: boolean;
  netEarnedPointQty: number;
  pendingPointQty: number;
  availablePointQty: number;
  reservedPointQty: number;
  consumedPointQty: number;
  paidPointQty: number;
  reversedPointQty: number;
  recoveryDuePointQty: number;
  releasedAt: string | null;
}
export interface ContributionPageDTO {
  state: "READY" | "UNAVAILABLE";
  rows: RewardContributionDTO[] | null;
  nextCursor: string | null;
  timeZone: "Asia/Taipei";
}
export type RankPeriod = "MONTHLY" | "QUARTERLY" | "YEARLY";
export interface LeaderboardDTO {
  state: "READY" | "DISABLED" | "UNAVAILABLE";
  period: RankPeriod;
  year: number;
  index: number;
  startAt: string;
  endAt: string;
  timeZone: "Asia/Taipei";
  rows: Array<{
    agentKey: string;
    nickname: string;
    rank: number;
    netEarnedPointQty: number;
  }>;
  myRank: { rank: number; netEarnedPointQty: number; optedIn: boolean } | null;
  nextCursor: string | null;
  includesLatestReversals: true;
}
const eventId = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_-]+$/);
export const rewardEventInput = z
  .object({ operationKey: operationKeySchema, eventId })
  .strict();
export const rewardReleaseInput = z
  .object({
    operationKey: operationKeySchema,
    sourceId: eventId,
    deliveryEventId: eventId,
  })
  .strict();
export const rewardConsumeInput = z
  .object({
    operationKey: operationKeySchema,
    orderKey: eventId,
    pointQty: rewardInt.min(1),
  })
  .strict();
export const withdrawalApplyInput = z
  .object({ operationKey: operationKeySchema, pointQty: rewardInt.min(1) })
  .strict();
export const withdrawalReviewInput = z
  .object({
    operationKey: operationKeySchema,
    caseId: eventId,
    expectedRevision: rewardInt,
    decision: z.enum(["APPROVE", "RETURN"]),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .refine(v => v.decision !== "RETURN" || !!v.reason, {
    message: "退回須填原因",
  });
export const withdrawalResultInput = z
  .object({
    operationKey: operationKeySchema,
    caseId: eventId,
    expectedRevision: rewardInt,
    artifactId: eventId,
  })
  .strict();
export const rewardListInput = z
  .object({
    limit: rewardInt.min(1).max(100).default(30),
    cursor: eventId.optional(),
  })
  .strict();
export const contributionInput = rewardListInput
  .extend({
    customerKey: eventId.optional(),
    year: rewardInt.min(2000).max(9997).optional(),
    month: rewardInt.min(1).max(12).optional(),
  })
  .strict()
  .refine(v => (v.year === undefined) === (v.month === undefined), {
    message: "月份查詢須有年及月",
  });
export const leaderboardInput = z
  .object({
    period: z.enum(["MONTHLY", "QUARTERLY", "YEARLY"]),
    year: rewardInt.min(2000).max(9997),
    index: rewardInt.min(1).max(12),
    limit: rewardInt.min(1).max(100).default(30),
    cursor: eventId.optional(),
  })
  .strict()
  .refine(
    v =>
      v.index <=
      (v.period === "MONTHLY" ? 12 : v.period === "QUARTERLY" ? 4 : 1),
    { message: "期別無效" }
  );
export const leaderboardPreferenceInput = z
  .object({
    operationKey: operationKeySchema,
    optedIn: z.boolean(),
    nickname: z
      .string()
      .trim()
      .max(24)
      .regex(new RegExp("^[\\p{L}\\p{N}_ -]*$", "u"))
      .refine(v => !/[0-9]{4,}/.test(v), "不可填電話或證號")
      .optional(),
  })
  .strict();
export const rewardConfigInput = z
  .object({
    operationKey: operationKeySchema,
    expectedRevision: rewardInt,
    config: rewardConfigSchema.omit({ revision: true }),
  })
  .strict();
export const withdrawalBatchInput = z
  .object({
    operationKey: operationKeySchema,
    caseIds: z.array(eventId).min(1).max(100),
  })
  .strict();
export const rewardReceiptInput = z
  .object({
    operationKey: operationKeySchema,
    kind: z.enum([
      "PAYMENT",
      "RELEASE",
      "REFUND",
      "CONSUME",
      "WITHDRAW",
      "REVIEW",
      "BANK_RESULT",
      "BATCH",
      "PREFERENCE",
      "CONFIG",
    ]),
  })
  .strict();
export type RewardOperationKind = z.infer<typeof rewardReceiptInput>["kind"];
export interface RewardWriteReceipt<T> {
  state: "CONFIRMED";
  operationKey: string;
  result: T;
}
export type RewardReceiptDTO =
  | { state: "CONFIRMED"; operationKey: string; result: unknown }
  | {
      state: "UNKNOWN";
      operationKey: string;
      retryAllowed: false;
      message: string;
    };
export interface ManualBatchDTO {
  batchId: string;
  caseIds: string[];
  format: "RECONCILIATION_CSV_ONLY";
  csv: string;
  executableBankFile: false;
  message: string;
}
export type RewardActor = { id: number; role: "MEMBER" | "ADMIN" };
export const rewardOwnerInput = z
  .object({ ownerId: positiveIdSchema })
  .strict();
