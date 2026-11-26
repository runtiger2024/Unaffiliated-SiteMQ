/** Draft-only contracts. No checkout, payment, coverage or payout capability. */
export const TRANSPORT_PROTECTION_NAME = "運輸遺失保障" as const;
export const TRANSPORT_PROTECTION_COPY = {
  unavailable: "運輸遺失保障尚未開放，現在不會收費、承保或付款。",
  draft: "這是本機草案試算，不是可購買的報價，也不代表已生效或保證賠付。",
  scope: "此草案僅計算符合條款的主運費損失，不包含商品價值。",
  paidNature: "若日後合法開放，將另收費用以有償承擔約定運輸遺失的運費損失；不能只因改稱保障而略過法律確認。",
  existingLiability: "未選購不影響您依法律及原運送契約主張既有運送責任。",
  unknownSource: "主運費來源或核定拆分尚未確認，暫時無法試算；未確認不代表零元。",
  consentExpired: "報價或草案版本已變更，先前同意已失效，請重新閱讀及選擇。",
  application: "本機展示申請僅記錄提交及人工處理狀態，不代表受理實際理賠或保證付款。",
} as const;

/** Safe integer TWD cents on the wire; multiply/divide only through BigInt. */
export type ProtectionCents = number;
export interface ProtectionDraftConfig {
  readonly name: typeof TRANSPORT_PROTECTION_NAME;
  readonly enabled: false;
  readonly status: "DRAFT" | "REVIEW_REQUESTED";
  readonly revision: number;
  readonly rateVersion: string;
  readonly rateBps: number | null;
  readonly minimumFeeCents: ProtectionCents | null;
  readonly maximumFeeCents: ProtectionCents | null;
  readonly maximumLossCents: ProtectionCents | null;
  readonly rounding: "HALF_UP_CENT";
  readonly partialLossRule: "CONFIRMED_FINAL_UNIT_FREIGHT";
  readonly termsVersion: string;
  readonly termsStatus: "DRAFT" | "REVIEW_REQUESTED";
  readonly termsText: string;
  readonly scopeDisclosure: typeof TRANSPORT_PROTECTION_COPY.scope;
  readonly paidNatureDisclosure: typeof TRANSPORT_PROTECTION_COPY.paidNature;
  readonly existingLiabilityDisclosure: typeof TRANSPORT_PROTECTION_COPY.existingLiability;
}
export type ProtectionDraftEdit = Pick<ProtectionDraftConfig,
  "status" | "rateVersion" | "rateBps" | "minimumFeeCents" | "maximumFeeCents" |
  "maximumLossCents" | "termsVersion" | "termsStatus" | "termsText">;
export type ProtectionBlocker = "DRAFT_ONLY" | "DISABLED" | "STATUS_NOT_READY" |
  "TERMS_NOT_READY" | "WRITTEN_AUTHORIZATION_NOT_INTEGRATED" | "SCHEMA_NOT_DECLARED" |
  "SCHEMA_MISSING" | "PERSISTENCE_UNAVAILABLE" | "CONFIG_MISSING" | "CONFIG_INVALID";
export interface ProtectionDraftCapability {
  readonly canOffer: false;
  readonly canCharge: false;
  readonly canConfirmCoverage: false;
  readonly canPay: false;
  readonly blockers: readonly ProtectionBlocker[];
  readonly message: typeof TRANSPORT_PROTECTION_COPY.unavailable;
}
export interface ExcludedProtectionAmounts {
  readonly goodsValueCents: ProtectionCents;
  readonly taxesCents: ProtectionCents;
  readonly deliveryRemoteCents: ProtectionCents;
  readonly oversizeOverweightCents: ProtectionCents;
  readonly otherServiceCents: ProtectionCents;
  readonly paymentFeeCents: ProtectionCents;
}
/** Must be supplied by a future trusted server quote adapter, never totalCost.
 * Synthetic mode accepts only explicitly synthetic data, not operational quotes. */
export interface ConfirmedProtectionFreightSource {
  readonly source: "CONFIRMED_PRIMARY_FREIGHT_V1";
  readonly provenance: "SYNTHETIC_LOCAL";
  readonly status: "CONFIRMED";
  readonly quoteId: string;
  readonly shipmentId: string;
  readonly quoteRevision: number;
  readonly currency: "TWD";
  readonly splitConfirmed: true;
  readonly ratedMainFreightCents: ProtectionCents;
  readonly minimumTopUpCents: ProtectionCents;
  readonly memberMainDiscountCents: ProtectionCents;
  readonly pointsDiscountCents: ProtectionCents;
  readonly excluded: ExcludedProtectionAmounts;
  readonly finalUnits: readonly {
    readonly unitId: string;
    readonly ratedMainFreightCents: ProtectionCents;
  }[];
}
export interface ProtectionFreightUnit {
  readonly unitId: string;
  readonly ratedMainFreightCents: ProtectionCents;
  readonly minimumTopUpCents: ProtectionCents;
  readonly memberMainDiscountCents: ProtectionCents;
  readonly primaryFreightCents: ProtectionCents;
  readonly pointsDiscountCents: ProtectionCents;
  readonly cashFreightCents: ProtectionCents;
}
export interface ProtectionFreightBasis {
  readonly primaryFreightCents: ProtectionCents;
  readonly pointsDiscountCents: ProtectionCents;
  readonly cashFreightCents: ProtectionCents;
  readonly units: readonly ProtectionFreightUnit[];
}
export type ExistingProtectionState = "NONE" | "SELECTED" | "PENDING_PAYMENT" |
  "PENDING_CONFIRMATION" | "CONFIRMED" | "UNKNOWN";
export interface ProtectionLocalPreview {
  readonly kind: "LOCAL_SYNTHETIC_PREVIEW";
  readonly draftOnly: true;
  readonly canOffer: false;
  readonly canCharge: false;
  readonly feeCents: ProtectionCents;
  readonly source: ConfirmedProtectionFreightSource;
  readonly basis: ProtectionFreightBasis;
  readonly config: ProtectionDraftConfig;
  readonly fingerprint: string;
  readonly message: typeof TRANSPORT_PROTECTION_COPY.draft;
}
export interface ProtectionLocalConsent {
  readonly kind: "LOCAL_SYNTHETIC_CONSENT";
  readonly selected: true;
  readonly fingerprint: string;
  readonly termsVersion: string;
  readonly draftRevision: number;
  readonly quoteRevision: number;
  readonly acknowledgedPaidNature: true;
  readonly acknowledgedFreightOnly: true;
  readonly acknowledgedExistingLiability: true;
}
/** Explicit known records for EVERY final unit. Missing/unknown is not zero.
 * Claimed means previously compensated, reserved means unresolved claim amounts.
 * Points are represented as their frozen freight-discount value, not cash payout. */
export interface ProtectionPriorSettlement {
  readonly unitId: string;
  readonly claimedCashCents: ProtectionCents;
  readonly refundedCashCents: ProtectionCents;
  readonly reservedCashCents: ProtectionCents;
  readonly claimedPointsValueCents: ProtectionCents;
  readonly refundedPointsValueCents: ProtectionCents;
  readonly reservedPointsValueCents: ProtectionCents;
}
export interface ProtectionLocalLossEstimate {
  readonly kind: "LOCAL_SYNTHETIC_LOSS_ESTIMATE";
  readonly partialLoss: boolean;
  readonly lostUnitIds: readonly string[];
  readonly affectedPrimaryFreightCents: ProtectionCents;
  readonly remainingCashLossCents: ProtectionCents;
  readonly remainingPointsValueCents: ProtectionCents;
  readonly maximumAdditionalLossCents: ProtectionCents;
  readonly cashReviewCeilingCents: ProtectionCents;
  readonly pointsValueReviewCeilingCents: ProtectionCents;
  readonly canPay: false;
  readonly requiresManualReview: true;
  readonly message: "僅供人工審核草案參考，不含商品價值；現金運費與折抵積分分開，並非核准賠付或還點。";
}
export type ProtectionApplicationStatus = "SUBMITTED" | "NEEDS_INFORMATION" |
  "PENDING_REVIEW" | "REJECTED" | "MANUAL_HANDLING";
export const PROTECTION_APPLICATION_STATUS_LABELS: Record<ProtectionApplicationStatus, string> = {
  SUBMITTED: "已提交", NEEDS_INFORMATION: "待補件", PENDING_REVIEW: "待審核",
  REJECTED: "已拒絕", MANUAL_HANDLING: "待人工處理",
};
export interface ProtectionLocalApplicationEvent {
  readonly operationKey: string;
  readonly actorId: string;
  readonly status: ProtectionApplicationStatus;
  readonly customerReason: string;
  readonly resultingRevision: number;
}
export interface ProtectionLocalApplication {
  readonly kind: "LOCAL_SYNTHETIC_APPLICATION";
  readonly applicationId: string;
  readonly ownerId: string;
  readonly revision: number;
  readonly status: ProtectionApplicationStatus;
  readonly snapshotFingerprint: string;
  readonly events: readonly ProtectionLocalApplicationEvent[];
  readonly canPay: false;
  readonly message: typeof TRANSPORT_PROTECTION_COPY.application;
}

// Persistence/API contracts. No API accepts customer-provided fees, owner or approval flags.
import { z } from "zod";
const draftToken = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const draftOperation = draftToken.min(16);
const draftInteger = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const draftReason = z.string().trim().min(2).max(2000).regex(/[\u3400-\u9fff]/);
export const protectionDraftEditInput = z.object({
  status: z.enum(["DRAFT", "REVIEW_REQUESTED"]), rateVersion: draftToken,
  rateBps: draftInteger.max(10000).nullable(), minimumFeeCents: draftInteger.nullable(),
  maximumFeeCents: draftInteger.nullable(), maximumLossCents: draftInteger.nullable(),
  termsVersion: draftToken, termsStatus: z.enum(["DRAFT", "REVIEW_REQUESTED"]), termsText: draftReason,
}).strict();
export const protectionSaveInput = z.object({ operationKey: draftOperation, expectedRevision: draftInteger, edit: protectionDraftEditInput }).strict();
export const protectionListInput = z.object({ limit: z.number().int().min(1).max(50).default(20), beforeId: draftToken.optional() }).strict();
export const protectionQuoteInput = z.object({ quoteReference: draftToken }).strict();
export const protectionSyntheticPreviewInput = z.object({ operationKey: draftOperation, source: z.unknown() }).strict();
export const protectionCaseInput = z.object({ operationKey: draftOperation, reportedShipmentReference: draftToken,
  customerReason: draftReason, documentIds: z.array(draftToken).max(10).default([]), previewId: draftToken.optional() }).strict();
export const protectionTransitionInput = z.object({ operationKey: draftOperation, caseId: draftToken, expectedRevision: draftInteger,
  nextStatus: z.enum(["NEEDS_INFORMATION", "PENDING_REVIEW", "REJECTED", "MANUAL_HANDLING"]), customerReason: draftReason,
  documentIds: z.array(draftToken).max(10).default([]) }).strict();
export const protectionCaseIdInput = z.object({ caseId: draftToken }).strict();
export const protectionReceiptInput = z.object({ operationKey: draftOperation, kind: z.enum(["CONFIG", "PREVIEW", "CASE", "TRANSITION", "ASSESSMENT"]) }).strict();
const priorSettlementInput = z.object({ unitId: draftToken, claimedCashCents: draftInteger, refundedCashCents: draftInteger,
  reservedCashCents: draftInteger, claimedPointsValueCents: draftInteger, refundedPointsValueCents: draftInteger,
  reservedPointsValueCents: draftInteger }).strict();
export const protectionAssessmentInput = z.object({ operationKey: draftOperation, caseId: draftToken, expectedRevision: draftInteger,
  customerReason: draftReason, scope: z.enum(["COMPLETE_FINAL_UNITS", "PARTIAL_CONTENT_UNKNOWN"]),
  lostUnitIds: z.array(draftToken).max(200), prior: z.array(priorSettlementInput).max(200).nullable() }).strict();
export type ProtectionActor = { id: number; role: "CUSTOMER" | "ADMIN" };
export type ProtectionOperationKind = z.infer<typeof protectionReceiptInput>["kind"];
export interface ProtectionDocumentMetadata {
  documentId: string; ownerId: number; purpose: "TRANSPORT_CASE_DRAFT";
  mime: "image/jpeg" | "image/png" | "application/pdf"; byteLength: number;
  sha256: string; receivedAt: string; privateObjectReference: string;
}
export type ProtectionPublicDocument = Omit<ProtectionDocumentMetadata, "privateObjectReference">;
export interface ProtectionSavedPreview { id: string; ownerId: number; createdAt: string; preview: ProtectionLocalPreview }
export interface ProtectionDraftCaseEvent {
  id: string; caseId: string; revision: number; actorId: number; actorRole: ProtectionActor["role"];
  operationKey: string; occurredAt: string; kind: "SUBMITTED" | "TRANSITION" | "ASSESSMENT";
  status: ProtectionApplicationStatus; customerReason: string; documentMetadata: readonly ProtectionPublicDocument[];
  assessment: ProtectionDraftAssessment | null;
}
export interface ProtectionDraftAssessment {
  scope: "COMPLETE_FINAL_UNITS" | "PARTIAL_CONTENT_UNKNOWN";
  state: "SYNTHETIC_ESTIMATE" | "UNKNOWN" | "UNSUPPORTED_PARTIAL_CONTENT";
  prior: readonly ProtectionPriorSettlement[] | null;
  estimate: ProtectionLocalLossEstimate | null;
  productScopeApproved: false;
}
export interface ProtectionDraftCase {
  kind: "PERSISTED_CASE_DRAFT"; id: string; ownerId: number; revision: number;
  status: ProtectionApplicationStatus; reportedShipmentReference: string; shipmentVerified: false;
  termsVersion: string; termsText: string; configRevision: number; previewId: string | null;
  feeCents: number | null; coverageState: "NOT_OFFERED"; payoutState: "NOT_REQUESTED";
  canPay: false; assessment: ProtectionDraftAssessment | null; events: readonly ProtectionDraftCaseEvent[];
  createdAt: string;
}
export interface ProtectionDraftView {
  state: "READY" | "UNAVAILABLE"; config: ProtectionDraftConfig | null;
  capability: ProtectionDraftCapability; writtenAuthorization: "NOT_INTEGRATED";
  providerVerification: "NOT_INTEGRATED"; partialContentSupport: "UNDEFINED";
}
export type ProtectionMutationReceipt<T = unknown> = { state: "CONFIRMED"; kind: ProtectionOperationKind; operationKey: string;
  committedAt: string; draftOnly: true; result: T };
export type ProtectionUnknownReceipt = { state: "UNKNOWN"; kind: ProtectionOperationKind; operationKey: string; retryAllowed: false; draftOnly: true };
export interface ProtectionQuotePreviewDTO {
  state: "UNKNOWN" | "SYNTHETIC_PREVIEW"; feeCents: number | null; preview: ProtectionLocalPreview | null;
  canOffer: false; canCharge: false; message: string;
}
