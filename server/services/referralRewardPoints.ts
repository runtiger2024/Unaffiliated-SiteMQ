import { integerPoints, exactPointsBalance, pointsObject, assertPointsRealSafe } from "./shipmentPointsMath";

/** Missing/malformed configuration never enables new referral rewards. */
export function referralRewardConfig(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return {}; }
  }
  return pointsObject(value);
}

/** Exact decimal floor. Missing values mean no configured reward, not a default.
 * Number conversion is only the final integer wire value, never arithmetic. */
export function configuredRewardPoints(value: unknown): number {
  if (value === undefined) return 0;
  if (typeof value === "number" && (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER)) {
    throw new Error("REFERRAL_POINTS_INVALID");
  }
  if (exactPointsBalance(value).startsWith("-")) throw new Error("REFERRAL_POINTS_INVALID");
  return Number(integerPoints(value));
}

/** Historic zero means unlimited; positive fractional caps remain enabled even
 * if their floored integer cap is zero. Keep the route's original cap comparison. */
export function configuredMonthlyRewardCap(value: unknown): { enabled: boolean; points: number } {
  const points = configuredRewardPoints(value);
  return { enabled: value !== undefined && exactPointsBalance(value) !== "0.000000000000", points };
}

/** Public display fails safely to zero; zero and sub-one values stay zero. */
export function displayedRewardPoints(value: unknown): number {
  try { return configuredRewardPoints(value); } catch { return 0; }
}

/** Call before any financial write: the integer delta must survive PG real. */
export function newReferralRewardPoints(value: unknown): number {
  const points = configuredRewardPoints(value);
  assertPointsRealSafe(String(points));
  return points;
}
