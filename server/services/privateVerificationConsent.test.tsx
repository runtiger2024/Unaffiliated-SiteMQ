import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PRIVATE_VERIFICATION_POLICY_CANDIDATE, privateVerificationPolicySchema, createConsentedVerificationInput, submitConsentedVerificationInput, type PrivateVerificationPolicy } from '../../shared/privateVerificationConsent';
import { privateVerificationPolicyTools, documentWithinRetention, retentionTimestamp, submittedBacklogState } from './privateVerificationConsent';
import { PrivateConsentNotice, consentForPolicy } from '../../client/src/components/agentSubscription/PrivateConsentNotice';
const at = '2026-11-26T02:00:00.000Z';
const approved: PrivateVerificationPolicy = { ...PRIVATE_VERIFICATION_POLICY_CANDIDATE, status: 'APPROVED', approvalReference: 'SYNTHETIC_ONLY', legalBasisReference: 'synthetic_legal_basis', controllerName: '合成資料管理者', contact: 'synthetic@example.invalid' };
const tools = privateVerificationPolicyTools(approved);
const consent = { accepted: true as const, policyVersion: tools.notice.version, noticeDigest: tools.notice.noticeDigest };
describe('03 policy and retention, synthetic only (no legal approval or object provider)', () => {
  it('candidate default never permits collection even with matching checked consent', () => {
    const p = privateVerificationPolicyTools();
    expect(p.notice.state).toBe('CANDIDATE');
    expect(() => p.accept({ accepted: true, policyVersion: p.notice.version, noticeDigest: p.notice.noticeDigest }, 1, at)).toThrow('尚未確認');
  });
  it('approved policy requires exact approval, legal basis, controller and contact, future effective fails', () => {
    expect(privateVerificationPolicySchema.safeParse({ ...approved, approvalReference: null }).success).toBe(false);
    for (const delta of [{ legalBasisReference: 'PENDING_LEGAL_REVIEW' }, { controllerName: '待確認資料管理者' }, { contact: '待確認窗口' }, { effectiveAt: '2026-12-01T00:00:00.000Z' }]) {
      expect(() => privateVerificationPolicyTools({ ...approved, ...delta }).assertApproved(at)).toThrow();
    }
  });
  it('bounded duration schema rejects zero, negative, fractional and unlimited retention', () => {
    for (const draftHours of [0, -1, 1.5, 25, Infinity]) expect(privateVerificationPolicySchema.safeParse({ ...approved, draftHours }).success).toBe(false);
    for (const submittedDays of [0, 91, 9999]) expect(privateVerificationPolicySchema.safeParse({ ...approved, submittedDays }).success).toBe(false);
    for (const reviewedDays of [0, 91]) expect(privateVerificationPolicySchema.safeParse({ ...approved, reviewedDays }).success).toBe(false);
    expect(privateVerificationPolicySchema.safeParse({ ...approved, maximumReviewValidityDays: 367 }).success).toBe(false);
  });
  it('notice digest binds all policy content, duration and formal reference', () => {
    for (const delta of [{ submittedDays: 29 }, { contact: 'different@example.invalid' }, { approvalReference: 'SYNTHETIC_CHANGED' }, { version: 'changed_policy' }]) {
      expect(privateVerificationPolicyTools({ ...approved, ...delta }).notice.noticeDigest).not.toBe(tools.notice.noticeDigest);
    }
  });
  it('consent false, missing, stale version, modified digest and forged timestamp never accepted', () => {
    for (const c of [null, { ...consent, accepted: false }, { ...consent, policyVersion: 'stale' }, { ...consent, noticeDigest: '0'.repeat(64) }, { ...consent, acceptedAt: at }, { ...consent, ownerId: 99 }]) {
      expect(() => tools.accept(c, 1, at)).toThrow();
    }
  });
  it('receipt owner and timestamp come only from server and current purpose checked', () => {
    const receipt = tools.accept(consent, 1, at);
    expect(receipt).toMatchObject({ ownerId: 1, acceptedAt: at, purpose: 'IDENTITY_AND_OWN_BANK_MANUAL_REVIEW' });
    expect(() => tools.assertReceipt(receipt, 1, at)).not.toThrow();
    expect(() => tools.assertReceipt(receipt, 2, at)).toThrow();
    expect(() => tools.assertReceipt({ ...receipt, acceptedAt: '2026-12-01T00:00:00.000Z' }, 1, at)).toThrow();
    expect(() => tools.assertReceipt(null, 1, at)).toThrow();
  });
  it('invalid calendar, unknown format, sentinel and far future are not lawful timestamps', () => {
    for (const date of ['not-a-date', '2026-02-30T00:00:00.000Z', '9999-12-31T00:00:00.000Z', '2100-01-01T00:00:00.000Z', '2026-11-26', null, 1]) expect(retentionTimestamp(date)).toBeNull();
    expect(retentionTimestamp(at)).toBe(Date.parse(at));
  });
  it('draft, submitted, review and maximum deadlines are finite and capped by submitted maximum', () => {
    expect(tools.draftDeadline(at)).toBe('2026-11-27T02:00:00.000Z');
    expect(tools.submittedDeadline(at)).toBe('2026-12-26T02:00:00.000Z');
    const max = tools.maximumRetention(at);
    const lateReview = '2026-12-25T02:00:00.000Z';
    expect(Date.parse(tools.reviewedDeadline(lateReview, max))).toBeLessThanOrEqual(Date.parse(max));
    expect(tools.reviewedDeadline('2027-03-25T02:00:00.000Z', max)).toBe(max);
    expect(() => tools.reviewedDeadline(at, '9999-12-31T00:00:00.000Z')).toThrow();
  });
  it('review validity is required and bounded; expired and far future rejects', () => {
    const maximum = tools.reviewExpiry(at);
    expect(Date.parse(maximum) - Date.parse(at)).toBe(365 * 86_400_000);
    for (const value of [at, '2026-11-25T00:00:00.000Z', '2028-01-01T00:00:00.000Z', '9999-12-31T00:00:00.000Z']) expect(() => tools.reviewExpiry(at, value)).toThrow();
  });
  it('document expiry is exact, status DELETED cannot resurrect and invalid times fail closed', () => {
    const doc = { uploadedAt: at, retentionUntil: tools.draftDeadline(at), status: 'UPLOADED' };
    expect(documentWithinRetention(doc, at)).toBe(true);
    expect(documentWithinRetention(doc, doc.retentionUntil)).toBe(false);
    expect(documentWithinRetention({ ...doc, status: 'DELETED' }, at)).toBe(false);
    for (const date of ['not-a-date', '9999-12-31T00:00:00.000Z']) expect(documentWithinRetention({ ...doc, retentionUntil: date }, at)).toBe(false);
  });
  it('SUBMITTED backlog clearly distinguishes valid pending, overdue and legacy unknown without imaginary extension', () => {
    const application = { status: 'SUBMITTED', submittedAt: at, submittedRetentionUntil: tools.submittedDeadline(at), retentionMaximum: tools.maximumRetention(at) };
    expect(submittedBacklogState(application, at)).toBe('PENDING');
    expect(submittedBacklogState(application, application.submittedRetentionUntil)).toBe('OVERDUE');
    expect(submittedBacklogState({ status: 'SUBMITTED' }, at)).toBe('UNKNOWN_POLICY');
    expect(submittedBacklogState({ ...application, submittedRetentionUntil: '9999-12-31T00:00:00.000Z' }, at)).toBe('UNKNOWN_POLICY');
    expect(submittedBacklogState({ ...application, status: 'APPROVED' }, at)).toBe('NOT_SUBMITTED');
  });
  it('strict create and submit schemas require explicit consent, reject client owner and policy override', () => {
    const base = { operationKey: 'synthetic_operation_0001', applicationId: 'synthetic_case', expectedRevision: 3 };
    expect(submitConsentedVerificationInput.safeParse(base).success).toBe(false);
    expect(submitConsentedVerificationInput.safeParse({ ...base, consent }).success).toBe(true);
    expect(submitConsentedVerificationInput.safeParse({ ...base, consent, ownerId: 99 }).success).toBe(false);
    expect(createConsentedVerificationInput.shape.consent.safeParse({ ...consent, retentionDays: 9999 }).success).toBe(false);
  });
  it('policy UI checkbox starts unchecked with visible human-language purpose and rights', () => {
    const html = renderToStaticMarkup(<PrivateConsentNotice id="test-consent" policy={tools.notice} checked={false} onChange={() => {}} />);
    expect(html).toContain('type="checkbox"');
    expect(html).not.toContain('checked=""');
    expect(html).toContain('for="test-consent-checkbox"');
    expect(html).toContain('保存期限');
    expect(html).toContain('不是政府或銀行驗真');
    expect(html).toContain('停止利用');
    expect(html).not.toContain('SYNTHETIC_ONLY');
  });
  it('candidate or absent policy UI stays disabled and client cannot create consent', () => {
    for (const policy of [null, privateVerificationPolicyTools().notice]) {
      const html = renderToStaticMarkup(<PrivateConsentNotice id="candidate" policy={policy} checked={false} onChange={() => {}} />);
      expect(html).toContain('disabled=""');
      expect(() => consentForPolicy(policy, true)).toThrow();
    }
    expect(() => consentForPolicy(tools.notice, false)).toThrow();
    expect(consentForPolicy(tools.notice, true)).toEqual(consent);
  });
});
