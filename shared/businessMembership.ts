import { z } from 'zod';
/** This notice records informed acknowledgement, never a waiver of statutory rights. */
export const membershipNotice = Object.freeze({
  version: 'BUSINESS_MEMBERSHIP_NOTICE_20261214_V1',
  text: '商業會員為按年提供優惠之付費服務。經核款開通後，原則上不接受任意取消或按剩餘期間退費；依法得解除、終止、退款或因我司未依約提供服務者，不在此限。七日解除權是否適用，依相關法令及實際服務性質認定。',
});
export const membershipAcknowledgementText = '我已閱讀並同意本版服務條款，並知悉必讀告知；此確認不表示放棄任何法定權利。';
const integer = (min = 0, max = Number.MAX_SAFE_INTEGER) => z.number().int().min(min).max(max);
export const membershipConfigSchema = z.object({
  schemaVersion: z.literal(1), revision: z.string().trim().min(1).max(80).nullable(), enabled: z.boolean(),
  effectiveAt: z.string().datetime({ offset: true }).nullable().optional(),
  annualFeeCents: integer().nullable(), spendingThresholdCents: integer().nullable(),
  discountBps: integer(0, 10000).nullable(), referralMultiplierBps: integer(10000, 1000000).nullable(),
  validityDays: integer(1, 3660).nullable(), termsText: z.string().trim().min(1).max(20000).nullable(),
  spendingLookbackDays: integer(1, 3660).nullable(),
  spendingBasis: z.enum(['DELIVERED_SHIPMENT_PAID_TOTAL_V1', 'SINGLE_BASIC_FREIGHT_V2']).nullable(),
}).strict().superRefine((v, ctx) => {
  if (v.enabled) for (const [key, value] of Object.entries(v)) if (key !== 'effectiveAt' && !(key === 'spendingLookbackDays' && v.spendingBasis === 'SINGLE_BASIC_FREIGHT_V2') && value === null) ctx.addIssue({ code: 'custom', path: [key], message: '啟用前必須完成設定' });
});
export type MembershipConfig = z.infer<typeof membershipConfigSchema>;
export const emptyMembershipConfig: MembershipConfig = { schemaVersion: 1, revision: null, enabled: false,
  annualFeeCents: null, spendingThresholdCents: null, discountBps: null, referralMultiplierBps: null,
  validityDays: null, termsText: null, spendingLookbackDays: null, spendingBasis: null };
export const operationKey = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
export const applyMembershipSchema = z.object({ operationKey, configRevision: z.string().min(1).max(80), acceptedTerms: z.literal(true),
  acknowledgedNotice: z.literal(true), noticeVersion: z.string().min(1).max(80) }).strict();
export const saveMembershipSchema = z.object({ operationKey, expectedVersion: integer(), config: membershipConfigSchema }).strict();
export const proofMembershipSchema = z.object({ operationKey, applicationId: z.string().uuid(), expectedVersion: integer(1),
  amountCents: integer(), accountLast5: z.string().regex(/^\d{5}$/), transferredAt: z.string().datetime({ offset: true }),
  imageBase64: z.string().min(4).max(7000000), mime: z.enum(['image/jpeg', 'image/png']), }).strict();
export const approveMembershipSchema = z.object({ operationKey, applicationId: z.string().uuid(), expectedVersion: integer(1),
  decision: z.enum(['APPROVE', 'REJECT']), bankReference: z.string().trim().max(128),
  confirmedAmountCents: integer(), note: z.string().trim().min(1).max(1000) }).strict().superRefine((v, ctx) => {
  if (v.decision === 'APPROVE' && v.bankReference.length < 8) ctx.addIssue({ code: 'custom', path: ['bankReference'], message: '核款須提供銀行唯一入款流水' });
});
export type BankInstructions = { bankName: string; account: string; holder: string; branch?: string };
export type MembershipConsent = { acceptedTerms: true; acknowledgedNotice: true; acceptedAt: string;
  configRevision: string; configVersion: number; termsVersion: string;
  noticeVersion: string; noticeText: string; acknowledgementText: string };
export type MembershipApplication = { id: string; accountId: number; version: number;
  status: 'AWAITING_PROOF' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'DISABLED'; snapshot: MembershipConfig;
  /** Absent on legacy DTOs: never synthesize consent from today's catalog. */
  consent?: MembershipConsent | null;
  createdAt: string; startsAt: string | null; endsAt: string | null; bank: BankInstructions | null;
  spending: { amountCents: number; fromAt: string; throughAt: string; evidenceReference: string };
  proof: null | { state: 'DISPATCHING' | 'UNKNOWN' | 'READY'; operationKey: string; amountCents: number; accountLast5: string; transferredAt: string; imageHash: string; url: string | null };
  review: null | { adminId: number; at: string; bankReference: string; confirmedAmountCents: number; note: string };
};
export type MembershipReceipt = { state: 'CONFIRMED' | 'UNKNOWN'; kind: 'CONFIG' | 'APPLY' | 'PROOF' | 'REVIEW'; operationKey: string; result?: { application?: MembershipApplication; version?: number; config?: MembershipConfig }; canRetry: false };
export type MembershipCatalog = { version: number; config: MembershipConfig; bank: BankInstructions | null; notice: {version: string; text: string}; acknowledgementText: string };
export type MembershipMine = { accountId: number; application: MembershipApplication | null; active: boolean;
  spending: MembershipApplication['spending'] | null; serverNow: string };
/** Stable request hash input: JSONB serialization does not preserve key order. */
export function stableMembershipJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stableMembershipJson).join(',') + ']';
  if (value !== null && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stableMembershipJson((value as Record<string, unknown>)[k])).join(',') + '}';
  return JSON.stringify(value);
}
