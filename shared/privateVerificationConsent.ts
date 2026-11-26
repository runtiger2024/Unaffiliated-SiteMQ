import { z } from 'zod';
import { createVerificationInput, submitVerificationInput, privacyId } from './privateVerification';

/** Explicit server-approved policy only; this candidate is not authorization to collect documents. */
export const privateVerificationPolicySchema = z.object({
  version: privacyId,
  status: z.enum(['CANDIDATE', 'APPROVED']),
  approvalReference: privacyId.nullable(),
  legalBasisReference: privacyId,
  controllerName: z.string().trim().min(1).max(160),
  contact: z.string().trim().min(1).max(200),
  effectiveAt: z.string().datetime(),
  draftHours: z.number().int().min(1).max(24),
  submittedDays: z.number().int().min(1).max(90),
  reviewedDays: z.number().int().min(1).max(90),
  maximumReviewValidityDays: z.number().int().min(1).max(366),
}).strict().superRefine((v, ctx) => {
  if (v.status === 'APPROVED' && !v.approvalReference) ctx.addIssue({ code: 'custom', message: '已批准政策須有正式批准依據' });
});
export type PrivateVerificationPolicy = z.infer<typeof privateVerificationPolicySchema>;
export const PRIVATE_VERIFICATION_POLICY_CANDIDATE: PrivateVerificationPolicy = {
  version: 'private_documents_candidate_20261126', status: 'CANDIDATE', approvalReference: null,
  legalBasisReference: 'PENDING_LEGAL_REVIEW', controllerName: '待確認資料管理者', contact: '待確認個資聯絡窗口',
  effectiveAt: '2026-11-26T00:00:00.000Z', draftHours: 24, submittedDays: 30, reviewedDays: 90,
  maximumReviewValidityDays: 365,
};
export const privateDocumentConsentInput = z.object({
  accepted: z.literal(true), policyVersion: privacyId, noticeDigest: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
export const createConsentedVerificationInput = createVerificationInput.extend({ consent: privateDocumentConsentInput }).strict();
export const createStarBossVerificationInput = createConsentedVerificationInput.omit({claimReference:true,purchaseReference:true,termsVersion:true}).strict();
export const submitConsentedVerificationInput = submitVerificationInput.extend({ consent: privateDocumentConsentInput }).strict();
export interface PrivateDocumentConsentReceipt {
  ownerId: number; policyVersion: string; noticeDigest: string; acceptedAt: string;
  purpose: 'IDENTITY_AND_OWN_BANK_MANUAL_REVIEW';
}
export interface PrivateVerificationPolicyNotice {
  state: 'CANDIDATE' | 'APPROVED'; version: string; noticeDigest: string;
  controllerName: string; contact: string; effectiveAt: string;
  draftHours: number; submittedDays: number; reviewedDays: number; maximumReviewValidityDays: number;
  paragraphs: string[];
}
export function privateVerificationPolicyParagraphs(p: PrivateVerificationPolicy): string[] {
  return [
    `${p.controllerName}僅為核對申請人、購買人與本人銀行戶名一致，蒐集本輪身分文件及銀行證明，由獲授權人員人工審核；不是政府或銀行驗真，也不強迫使用第三方服務。`,
    `文件只存放在受保護的私有儲存空間。未送出的文件自上傳起最多保存${p.draftHours}小時；送出後待審最多${p.submittedDays}天；完成審核後最多保存${p.reviewedDays}天，且不超過送出時所定的最長保存期限。`,
    '保存期限到了就停止提供文件讀取並交由清理流程處理；實際刪除完成前不會宣稱已刪除。金融帳本、稅務及必要稽核紀錄另依適用規定處理，不因刪除文件而一併消失。',
    '您可以選擇不提供文件，但就無法完成需要本人身分與銀行核對的申請。更換銀行或補件必須重新送出完整三份文件及同意；新一輪建立後，舊輪核准不再作為目前有效依據。',
    `如要查詢、更正、停止利用或申請刪除，請聯絡${p.contact}；有法定保存義務時由獲授權人員確認，不會自動延長文件保存期限。`,
  ];
}
