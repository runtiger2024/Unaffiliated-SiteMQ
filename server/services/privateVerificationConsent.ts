import { createHash } from 'node:crypto';
import { TRPCError } from '@trpc/server';
import {
  PRIVATE_VERIFICATION_POLICY_CANDIDATE, privateVerificationPolicySchema, privateVerificationPolicyParagraphs,
  privateDocumentConsentInput, type PrivateVerificationPolicy, type PrivateVerificationPolicyNotice, type PrivateDocumentConsentReceipt,
} from '../../shared/privateVerificationConsent';

const DAY = 86_400_000;
function unavailable(message: string): never { throw new TRPCError({ code: 'PRECONDITION_FAILED', message }); }
export function retentionTimestamp(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) return null;
  const n = Date.parse(value);
  // Sentinel dates and impossible calendar dates are not lawful finite retention evidence.
  if (!Number.isFinite(n) || new Date(n).toISOString().slice(0,19) !== value.slice(0,19) || n >= Date.parse('2100-01-01T00:00:00.000Z')) return null;
  return n;
}
export function privateVerificationPolicyTools(raw?: PrivateVerificationPolicy) {
  const policy = privateVerificationPolicySchema.parse(raw ?? PRIVATE_VERIFICATION_POLICY_CANDIDATE);
  const paragraphs = privateVerificationPolicyParagraphs(policy);
  const noticeDigest = createHash('sha256').update(JSON.stringify({ policy, paragraphs })).digest('hex');
  const notice: PrivateVerificationPolicyNotice = {
    state: policy.status, version: policy.version, noticeDigest, controllerName: policy.controllerName, contact: policy.contact,
    effectiveAt: policy.effectiveAt, draftHours: policy.draftHours, submittedDays: policy.submittedDays,
    reviewedDays: policy.reviewedDays, maximumReviewValidityDays: policy.maximumReviewValidityDays, paragraphs,
  };
  function assertApproved(at: string) {
    const n = retentionTimestamp(at), effective = retentionTimestamp(policy.effectiveAt);
    if (policy.status !== 'APPROVED' || !policy.approvalReference || policy.legalBasisReference === 'PENDING_LEGAL_REVIEW' || policy.controllerName.startsWith('待確認') || policy.contact.startsWith('待確認') || n === null || effective === null || effective > n) unavailable('身分文件告知與保存政策尚未確認，暫時無法收件');
  }
  function accept(rawConsent: unknown, ownerId: number, at: string): PrivateDocumentConsentReceipt {
    assertApproved(at);
    const c = privateDocumentConsentInput.parse(rawConsent);
    if (c.policyVersion !== policy.version || c.noticeDigest !== noticeDigest) unavailable('告知內容已更新，請重新閱讀並同意');
    return { ownerId, policyVersion: c.policyVersion, noticeDigest, acceptedAt: at, purpose: 'IDENTITY_AND_OWN_BANK_MANUAL_REVIEW' };
  }
  function assertReceipt(receipt: PrivateDocumentConsentReceipt | null | undefined, ownerId: number, at: string) {
    assertApproved(at);
    if (!receipt || receipt.ownerId !== ownerId || receipt.policyVersion !== policy.version || receipt.noticeDigest !== noticeDigest || receipt.purpose !== 'IDENTITY_AND_OWN_BANK_MANUAL_REVIEW' || retentionTimestamp(receipt.acceptedAt) === null || Date.parse(receipt.acceptedAt) > Date.parse(at)) unavailable('缺少本人當輪有效同意，請重新建立申請');
  }
  function deadline(at: string, milliseconds: number) {
    const n = retentionTimestamp(at); if (n === null) unavailable('保存期限起算時間無效');
    const result = new Date(n + milliseconds).toISOString(); if (retentionTimestamp(result) === null) unavailable('保存期限超出可核對範圍'); return result;
  }
  function reviewExpiry(at: string, requested?: string) {
    const maximum = deadline(at, policy.maximumReviewValidityDays * DAY), result = requested ?? maximum;
    const n = retentionTimestamp(result); if (n === null || n <= Date.parse(at) || n > Date.parse(maximum)) unavailable('審核有效期限須在告知政策允許範圍內'); return result;
  }
  return { policy, notice, accept, assertReceipt, assertApproved, deadline, reviewExpiry,
    draftDeadline: (at: string) => deadline(at, policy.draftHours * 3_600_000),
    submittedDeadline: (at: string) => deadline(at, policy.submittedDays * DAY),
    maximumRetention: (at: string) => deadline(at, (policy.submittedDays + policy.reviewedDays) * DAY),
    rejectedDeadline: (at: string, current: string, maximum?: string | null) => {
      const end = retentionTimestamp(current), cap = retentionTimestamp(maximum);
      if (end === null || cap === null) return at;
      return new Date(Math.min(end, cap, Date.parse(deadline(at, policy.reviewedDays * DAY)))).toISOString();
    },
    reviewedDeadline: (at: string, maximum: string) => {
      const n = retentionTimestamp(maximum); if (n === null) unavailable('缺少送出時已告知的最長保存期限');
      return new Date(Math.min(Date.parse(deadline(at, policy.reviewedDays * DAY)), n)).toISOString();
    },
  };
}
export function documentWithinRetention(document: { uploadedAt: string; retentionUntil: string; status: string }, at: string): boolean {
  const start = retentionTimestamp(document.uploadedAt), end = retentionTimestamp(document.retentionUntil), n = retentionTimestamp(at);
  return document.status !== 'DELETED' && start !== null && end !== null && n !== null && start <= n && end > n && end >= start && end - start <= 181 * DAY;
}
export function submittedBacklogState(application: { status: string; submittedAt?: string | null; submittedRetentionUntil?: string | null; retentionMaximum?: string | null }, at: string): 'NOT_SUBMITTED' | 'PENDING' | 'OVERDUE' | 'UNKNOWN_POLICY' {
  if (application.status !== 'SUBMITTED') return 'NOT_SUBMITTED';
  const start = retentionTimestamp(application.submittedAt), end = retentionTimestamp(application.submittedRetentionUntil), maximum = retentionTimestamp(application.retentionMaximum), n = retentionTimestamp(at);
  if (start === null || end === null || maximum === null || n === null || start > n || end < start || maximum < end || end - start > 90 * DAY || maximum - start > 180 * DAY) return 'UNKNOWN_POLICY';
  return end <= n ? 'OVERDUE' : 'PENDING';
}
