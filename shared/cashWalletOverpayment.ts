import { z } from "zod";
import { cashHashSchema, positiveCentsStringSchema } from "./cashWallet";

const sourceId = z.number().int().positive().max(2147483647);
export const resolveOverpaymentInputSchema = z
  .object({ query: z.string().trim().min(2).max(80) })
  .strict();
export const overpaymentSourceInputSchema = z
  .object({ sourceId, sourceToken: cashHashSchema })
  .strict();
export const uploadOverpaymentAttachmentInputSchema =
  overpaymentSourceInputSchema
    .extend({
      fileName: z.string().trim().min(1).max(160),
      mimeType: z.enum([
        "image/jpeg",
        "image/png",
        "image/webp",
        "application/pdf",
      ]),
      base64: z.string().min(4).max(13981016),
    })
    .strict();
export const previewResolvedOverpaymentInputSchema =
  overpaymentSourceInputSchema
    .extend({
      receivedCents: positiveCentsStringSchema,
      reason: z.string().trim().min(1).max(500),
      attachmentToken: z.string().min(40).max(4096),
      adminReconciled: z.literal(true),
    })
    .strict();
export const creditResolvedOverpaymentInputSchema =
  previewResolvedOverpaymentInputSchema
    .extend({
      operationKey: z.string().uuid(),
      confirmationToken: cashHashSchema,
    })
    .strict();
export const readOverpaymentAttachmentInputSchema = z
  .object({ operationId: z.string().uuid() })
  .strict();
export type PreviewResolvedOverpaymentInput = z.infer<
  typeof previewResolvedOverpaymentInputSchema
>;
export type CreditResolvedOverpaymentInput = z.infer<
  typeof creditResolvedOverpaymentInputSchema
>;
export type UploadOverpaymentAttachmentInput = z.infer<
  typeof uploadOverpaymentAttachmentInputSchema
>;
export interface ResolvedOverpaymentSource {
  sourceId: number;
  sourceToken: string;
  sourceIdentity: string;
  userId: number;
  memberNo: string | null;
  name: string | null;
  shipmentId: number;
  shipmentNo: string | null;
  paymentId: number;
  bankTransferId: number;
  revision: number;
  status: string;
  orderReceivableCents: string | null;
  alreadyReturnedCents: string;
  invoiceAmountCents: string | null;
  invoiceNumber: string | null;
  eligible: boolean;
  reason: string | null;
}
export interface ResolveOverpaymentResult {
  members: Array<{
    userId: number;
    memberNo: string | null;
    name: string | null;
    sources: ResolvedOverpaymentSource[];
  }>;
  readAt: string;
}
export interface ResolvedOverpaymentPreview {
  source: ResolvedOverpaymentSource;
  receivedCents: string;
  orderReceivableCents: string | null;
  alreadyReturnedCents: string;
  amountCents: string | null;
  eligible: boolean;
  reason: string | null;
  confirmationToken: string | null;
  readAt: string;
}
export interface OverpaymentAttachmentResult {
  attachmentToken: string;
  fileName: string;
}
export interface OverpaymentAttachmentReadResult {
  fileName: string;
  mimeType: string;
  base64: string;
}
