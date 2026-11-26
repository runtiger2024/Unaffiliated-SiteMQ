import type { TrustedPaymentEvent, TrustedReferralBindingEvidence } from "../../shared/agentRewards";
import type { AgentPeriod } from "../../shared/agentSubscription";

const utc = (value: unknown): number | null => {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT.*Z$/.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value ? time : null;
};
const validPeriod = (p: AgentPeriod): boolean => Number.isSafeInteger(p.purchaseId) && p.purchaseId > 0 && utc(p.startAt) !== null && utc(p.endAt) !== null && utc(p.startAt)! < utc(p.endAt)!;
const samePeriod = (a: AgentPeriod, b: AgentPeriod): boolean => a.purchaseId === b.purchaseId && a.startAt === b.startAt && a.endAt === b.endAt;
const contains = (p: AgentPeriod, at: number): boolean => utc(p.startAt)! <= at && at < utc(p.endAt)!;

/** A role/current active subscription is not referral evidence. Original binding must already
 * attest a NEW customer's referral and the approved period at that instant. No retroactive
 * qualification, guessing from users.createdAt/updatedAt, or CONSUME_ONLY fallback. */
export function qualifiedReferralPayment(event: TrustedPaymentEvent, periods: AgentPeriod[], policyStartsAt: string | null): { period: AgentPeriod; binding: TrustedReferralBindingEvidence } | null {
  const invitation = event.directInvitation;
  const binding = invitation?.bindingEvidence;
  const paidAt = utc(event.occurredAt), startsAt = utc(policyStartsAt), referredAt = utc(binding?.referredAt);
  if (!event.subscriptionEvidenceReliable || !binding || binding.newCustomer !== true || !binding.evidenceReference?.trim() || paidAt === null || startsAt === null || referredAt === null || referredAt < startsAt || referredAt > paidAt || paidAt < startsAt || binding.ownerId !== invitation.ownerId || binding.customerId !== invitation.customerId || binding.relationKey !== invitation.relationKey || !binding.eligiblePeriod || !validPeriod(binding.eligiblePeriod)) return null;
  const originalPeriod = periods.find(p => validPeriod(p) && samePeriod(p, binding.eligiblePeriod) && contains(p, referredAt));
  const earningPeriod = periods.find(p => validPeriod(p) && contains(p, paidAt));
  return originalPeriod && earningPeriod ? { period: earningPeriod, binding } : null;
}
