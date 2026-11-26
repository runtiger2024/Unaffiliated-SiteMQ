import { z } from 'zod';
export const privacyId = z.string().min(1).max(160).regex(/^[A-Za-z0-9_-]+$/);
export const privacyInt = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const privacyKey = z.string().min(16).max(120).regex(/^[A-Za-z0-9_-]+$/);
export const identityInput = z.object({ country: z.string().trim().min(2).max(3), identityNumber: z.string().trim().min(5).max(40), fullName: z.string().trim().min(1).max(100) }).strict();
export const bankInput = z.object({ bankCode: z.string().regex(/^[0-9]{3,8}$/), accountNumber: z.string().regex(/^[0-9]{5,30}$/), accountHolderName: z.string().trim().min(1).max(100) }).strict();
export const createVerificationInput = z.object({ operationKey: privacyKey, claimReference: privacyId, purchaseReference: privacyId, termsVersion: privacyId, identity: identityInput, bank: bankInput }).strict();
export const documentSlot = z.enum(['ID_FRONT','ID_BACK','BANK_PROOF']);
export type DocumentSlot = z.infer<typeof documentSlot>;
export const privateMime = z.enum(['image/jpeg','image/png','application/pdf']);
export const uploadTokenInput = z.object({ applicationId: privacyId, expectedRevision: privacyInt, slot: documentSlot, mimeType: privateMime, byteLength: privacyInt.min(1).max(5*1024*1024), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
export const privateUploadInput = z.object({ token: privacyKey, base64: z.string().min(1).max(6990508).regex(/^[A-Za-z0-9+/]*={0,2}$/) }).strict();
export const submitVerificationInput = z.object({ operationKey: privacyKey, applicationId: privacyId, expectedRevision: privacyInt }).strict();
export const reviewVerificationInput = submitVerificationInput.extend({ decision: z.enum(['APPROVE','REJECT']), reason: z.string().trim().min(1).max(500), verifiedIdentity: identityInput.optional(), verifiedBankHolderName: z.string().trim().min(1).max(100).optional(), evidenceReference: privacyId.optional(), expiresAt: z.string().datetime().optional() }).strict();
export const privacyListInput = z.object({ limit: privacyInt.min(1).max(100).default(30), cursor: privacyId.optional() }).strict();
export const privacyApplicationInput = z.object({ applicationId: privacyId }).strict();
export const documentReadInput = z.object({ documentId: privacyId, reason: z.string().trim().min(1).max(500) }).strict();
export const privacyReadTokenInput = z.object({ token: privacyKey }).strict();
export const privacyReceiptInput = z.object({ operationKey: privacyKey }).strict();
const exactMoney = { grossMoneyCents: privacyInt.min(1), withholdingMoneyCents: privacyInt, otherDeductionMoneyCents: privacyInt, netMoneyCents: privacyInt };
export const taxReviewInput = z.object({ operationKey: privacyKey, ownerId: privacyInt.min(1), classification: z.string().trim().min(1).max(100), policyVersion: privacyId, ...exactMoney, explicitRateBps: privacyInt.max(10000).nullable(), calculationArtifactId: privacyId }).strict().refine(v=>v.netMoneyCents===v.grossMoneyCents-v.withholdingMoneyCents-v.otherDeductionMoneyCents,'金額必須精確核對');
export const bankArtifactInput = z.object({ operationKey: privacyKey, artifactId: privacyId, caseId: privacyId, bankAccountToken: privacyId, bankReference: privacyId, ...exactMoney, outcome: z.enum(['PAID','FAILED','UNKNOWN']), evidenceSha256: z.string().regex(/^[a-f0-9]{64}$/), reason: z.string().trim().min(1).max(500) }).strict().refine(v=>v.netMoneyCents===v.grossMoneyCents-v.withholdingMoneyCents-v.otherDeductionMoneyCents,'金額必須精確核對');
export type PrivacyActor = { id: number; role: 'MEMBER'|'ADMIN' };
export type VerificationStatus = 'DRAFT'|'SUBMITTED'|'APPROVED'|'REJECTED';
export interface VerificationApplicationDTO { id: string; ownerId: number; revision: number; round: number; status: VerificationStatus; termsVersion: string; createdAt: string; reviewedAt: string|null; expiresAt: string|null; reason: string|null; bankAccountMask: string; documents: Array<{documentId:string; slot:DocumentSlot; status:'UPLOADED'|'APPROVED'|'REJECTED'|'DELETED'}>; }
export interface TrustedCampaignIdentityDTO { state:'READY'|'UNKNOWN'; ownerId:number; fingerprint:string|null; keyVersion:string|null; reviewId:string|null; reviewRevision:number|null; blockers:string[]; }
export interface StarBossOnboardingContextDTO {state:'READY'|'UNAVAILABLE';checkedAt:string;canCreate:boolean;externalIdentityVerified:false;blockers:string[];binding:null|{claimReference:string;purchaseReference:string;termsVersion:string;annualPurchaseId:number;approvalEventId:number;submittedEventId:number;period:{startAt:string;endAt:string}};documentPolicy:import('./privateVerificationConsent').PrivateVerificationPolicyNotice;}
