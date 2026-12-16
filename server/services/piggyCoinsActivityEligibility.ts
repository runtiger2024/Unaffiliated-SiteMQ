import { sql } from "drizzle-orm";
import { isPlaceholderCoinActivity } from "../../shared/coinPromotionActivities";
import { type PiggyCoinTx } from "./piggyCoinsFunding";
import { dailyPolicyTx } from "./piggyCoinsDailyBudget";
import { readPiggyCoinRulesTx } from "./piggyCoinsRules";

export const COIN_ACTIVITY_QUALIFICATION_REQUIRED = "尚未取得本活動申請資格，請聯繫客服核實。";
const validKey = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_:./-]{8,60}$/.test(value);
/** Mirrors submit's policy/reservation branch only. URL/content and receipt guards still run at submission.
 * Existing reservations have no expiry field or expiry rule; do not invent one from today's settings. */
export function coinActivitySubmissionEligibility(
  activity: any,
  rules: { enabled: boolean; effectiveAt: string | null; dailyRewards: unknown },
  dailyActive: boolean,
  userId: number,
  allocations: readonly any[],
  now = Date.now(),
) {
  const result = { ...activity, requiresAdminVerification: true, issuance: "MANUAL_VERIFICATION", automaticSocialMonitoring: false,
    canSubmit: false, disabledReason: null as string | null, submissionRequestId: null as string | null };
  if (isPlaceholderCoinActivity(activity.id)) return { ...result, disabledReason: "活動尚未開放，暫不可提交。" };
  const allocated = allocations.find(row => {
    const r = row.result, s = r?.snapshot;
    const frozen = s?.activitySnapshot;
    const effective = frozen?.id === activity.id ? frozen : activity;
    return row.actor_id === userId && validKey(s?.commitmentKey) && row.request_id === `daily:reserve:activity:${s.commitmentKey}` &&
      s?.userId === userId && s.activityId === activity.id && effective.enabled === true && !!effective.verifiedEvent &&
      Number.isSafeInteger(effective.coins) && effective.coins > 0 && Number.isSafeInteger(effective.periods) && effective.periods > 0 &&
      s.coins === effective.coins && s.periods === effective.periods && r.costCents === effective.coins * effective.periods * 10 &&
      // submit skips the master only when it has a frozen snapshot or independently active daily policy.
      (frozen || dailyActive || rules.enabled && !!rules.effectiveAt && Number.isFinite(Date.parse(rules.effectiveAt)) && Date.parse(rules.effectiveAt) <= now);
  });
  if (allocated) {
    const frozen = allocated.result.snapshot.activitySnapshot;
    return { ...result, ...(frozen?.id === activity.id ? {
      coins: frozen.coins, periods: frozen.periods, platform: frozen.platform,
      title: frozen.title, verifiedEvent: frozen.verifiedEvent,
    } : {}),
      canSubmit: true, disabledReason: null, submissionRequestId: allocated.result.snapshot.commitmentKey };
  }
  // A configured daily policy that is OFF/future must not fall back to the legacy master branch.
  if (rules.dailyRewards && !dailyActive) return { ...result, disabledReason: "活動申請尚未開放，暫不可提交。" };
  if (!activity.enabled || !activity.verifiedEvent) return { ...result, disabledReason: "活動尚未開放，暫不可提交。" };
  if (dailyActive) return { ...result, disabledReason: COIN_ACTIVITY_QUALIFICATION_REQUIRED };
  if (!rules.enabled || !rules.effectiveAt || !Number.isFinite(Date.parse(rules.effectiveAt)) || Date.parse(rules.effectiveAt) > now)
    return { ...result, disabledReason: "活動申請尚未開放，暫不可提交。" };
  return { ...result, canSubmit: true };
}

export async function readCoinActivityEligibilityTx(tx: PiggyCoinTx, actorId: number) {
  const rules = await readPiggyCoinRulesTx(tx);
  const daily = await dailyPolicyTx(tx);
  // Owner-only and unused reservations. Never expose other users, original financial basis or admin evidence.
  const allocations = (await tx.execute(sql`SELECT r.id,r.actor_id,r.request_id,r.result FROM piggy_coin_receipts r WHERE r.actor_id=${actorId} AND r.operation='daily.reserve' AND r.result->>'purpose'='SOCIAL_ACTIVITY' AND NOT EXISTS(SELECT 1 FROM piggy_coin_submissions s WHERE s.details->>'dailyReservationId'=r.id::text) ORDER BY r.created_at,r.id`)).rows;
  const activities = [...rules.activities];
  for (const row of allocations) {
    const frozen = row.result?.snapshot?.activitySnapshot;
    if (frozen?.id && frozen.id !== "ambassador_launch" && !activities.some((a: any) => a.id === frozen.id)) {
      // Live configuration is absent/closed; eligibility still comes from the exact owned frozen receipt.
      const a = { ...frozen, enabled: false };
      if (coinActivitySubmissionEligibility(a, rules, !!daily, actorId, [row]).canSubmit) activities.push(a);
    }
  }
  return activities.map((a: any) => coinActivitySubmissionEligibility(a, rules, !!daily, actorId, allocations));
}
