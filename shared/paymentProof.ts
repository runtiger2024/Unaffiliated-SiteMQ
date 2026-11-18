import { z } from "zod";
export const proofKeySchema = z.string().min(8).max(128).regex(/^[A-Za-z0-9_-]+$/);
export const proofReasonSchema = z.enum(["UNREADABLE", "DETAIL_MISMATCH", "OTHER"]);
export const proofConditions = {
  expectedProofEventId: z.number().int().positive().nullable(),
  expectedRevision: z.number().int().positive(),
};
export const proofReviewSchema = z.object({
  operationKey: proofKeySchema, ...proofConditions,
  reasonCode: proofReasonSchema.optional(), customerReason: z.string().trim().min(1).max(500).optional(),
}).strict();
export type ProofScope = { kind: "SHIPMENT" | "MALL_PAYMENT" | "BANK_TRANSFER"; id: number };
export type ProofReason = z.infer<typeof proofReasonSchema>;
export interface PaymentOperation { outcome: "APPLIED" | "REPLAYED" | "ALREADY_SUBMITTED" | "ALREADY_REVIEWED" | "STATE_CHANGED"; applied: boolean; nextAction: "VIEW" | "REFRESH" | "RESUBMIT" | "NONE" }
export const paymentOperation = (outcome: PaymentOperation["outcome"]): PaymentOperation => ({ outcome, applied: outcome === "APPLIED", nextAction: outcome === "STATE_CHANGED" ? "REFRESH" : "VIEW" });
export interface PublicProofEvent { id: number; eventType: string; proofUrl: string | null; originalSubmittedAt: string | null; reasonCode: ProofReason | null; customerReason: string | null; createdAt: string | null }
export interface PaymentProofReview {
  displayState: "NOT_PAYABLE" | "AWAITING_PROOF" | "WAITING_REVIEW" | "REVIEWING" | "UNREADABLE" | "DETAIL_MISMATCH" | "REJECTED" | "APPROVED" | "UNKNOWN";
  proofEventId: number | null; reasonCode: ProofReason | null; customerReason: string | null;
  canSubmitProof: boolean; nextAction: "WAIT" | "UPLOAD_EXISTING_FLOW" | "CONTACT_SUPPORT" | "NONE";
  submittedAt: string | null; reviewedAt: string | null; waitingSince: string | null;
  waitingAgeSeconds: number | null; lastUpdatedAt: string | null; asOf: string;
  history: PublicProofEvent[];
}
export const expectedTransferSchema=z.object({status:z.enum(["pending","reviewing","approved","rejected"]),receiptImageUrl:z.string().url().nullable(),reviewedAt:z.string().datetime().nullable(),updatedAt:z.string().datetime()}).strict();
export const transferProofOperationSchema=z.object({id:z.number().int().positive(),operationKey:proofKeySchema,expectedProofEventId:proofConditions.expectedProofEventId,expectedRevision:proofConditions.expectedRevision.optional(),expectedTransfer:expectedTransferSchema,proofUrl:z.string().url().optional(),reasonCode:proofReasonSchema.optional(),customerReason:z.string().trim().min(1).max(500).optional()}).strict();
