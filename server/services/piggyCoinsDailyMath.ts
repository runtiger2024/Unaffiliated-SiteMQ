import { coinFail, coinHash, coinInt } from "./piggyCoinsFunding";

export const DAILY_REWARD_VERSION = "DAILY_3PCT_V2" as const;
export const DAILY_BUDGET_RULE = "ORIGINAL_QUALIFIED_MAIN_3PCT_A" as const;
export const ORDINARY_REFERRAL_CAPS = [200, 300, 500] as const;
export const HIGH_REFERRAL_CAPS = [400, 600, 1000] as const;
/** TWD cents * bps / 10000 / 10 cents per coin; always floor, never IEEE rounding. */
export function dailyCoins(paidMainCents: number, bps: number): number {
  coinInt(paidMainCents); coinInt(bps);
  if (bps > 10000) return coinFail("COIN_DAILY_RATE_INVALID");
  return Number(BigInt(paidMainCents) * BigInt(bps) / 100000n);
}
export function dailyRewards(input: { paidMainCents: number; budgetMainCents: number; businessSelf: boolean; businessReferrer: boolean; ambassador: boolean }) {
  const main = coinInt(input.paidMainCents), budgetMain = coinInt(input.budgetMainCents), high = input.businessReferrer || input.ambassador;
  if (main > budgetMain) return coinFail("COIN_DAILY_BUDGET_MAIN_BASIS_REQUIRED");
  const referralBps = high ? 100 : 50;
  const caps = high ? HIGH_REFERRAL_CAPS : ORDINARY_REFERRAL_CAPS;
  const referral = caps.map(cap => Math.min(cap, dailyCoins(main, referralBps)));
  return { version: DAILY_REWARD_VERSION, unit: "COIN_V1" as const, paidMainCents: main, rewardMainCents: main,
    budgetRule: DAILY_BUDGET_RULE, budgetMainCents: budgetMain,
    selfBps: input.businessSelf ? 50 : 0, selfCoins: input.businessSelf ? dailyCoins(main, 50) : 0,
    referralBps, referralCaps: [...caps], referralCoins: referral,
    budgetCapCents: Number(BigInt(budgetMain) * 300n / 10000n),
    // No leaderboard multiplier and no ambassador * membership multiplication.
    qualification: { businessSelf: input.businessSelf, businessReferrer: input.businessReferrer, ambassador: input.ambassador },
  };
}
const object = (v: any): Record<string, any> => v && typeof v === "object" && !Array.isArray(v) ? v : {};
export function exactDailyMoneyCents(value: unknown): number {
  const m = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!m) return coinFail("COIN_DAILY_EXACT_CENTS_REQUIRED");
  const n = BigInt(m[1]) * 100n + BigInt((m[2] ?? "").padEnd(2, "0") || "0");
  if (n > 9000000000000n) return coinFail("COIN_DAILY_AMOUNT_RANGE");
  return Number(n);
}
/** Only original server decomposition, never total minus guessed fees. Fixed budget uses
 * eligible main LESS old ordinary discount, BEFORE this new business concession/offsets.
 * Self/referral use actual qualified main AFTER ALL discounts and coupon/coin offsets.
 * Canonical caller independently verifies offsets against their original receipts.
 */
export function readDailyPaidMain(row: any) {
  let b = object(row.breakdownJson);
  if (row.totalCost === null && b.warehouseQuote?.state === "AWAITING_ACCEPTANCE" && b.dailyStagedPricing) {
    row = {...row, ...b.dailyStagedPricing}; b = object(row.breakdownJson);
  }
  const basis = object(b.checkoutBenefitBasis), split = object(b.agentRewardFinancialSplit);
  const m = object(b.businessMembershipPricing);
  const dailyDiscountCents = m.version === 1 && m.unit === "TWD_CENTS" ? coinInt(m.additionalDiscountCents ?? 0) : 0;
  let main: number, originalTotal: number, budgetMainCents: number | null = null;
  if (basis.version === 1 && basis.unit === "TWD_CENTS" && basis.origin === "ORIGINAL_SERVER_PRICING") {
    const gross = coinInt(basis.eligibleMainCents), discount = coinInt(basis.existingMainDiscountCents);
    if (discount > gross || dailyDiscountCents > discount) return coinFail("COIN_DAILY_MAIN_BASIS_REQUIRED");
    // makeCheckoutBenefitBasis stores EFFECTIVE discount (ordinary + additional).
    // Validate the original server membership decomposition before adding back only additional.
    if (dailyDiscountCents && (coinInt(m.eligibleMainCents) !== gross || coinInt(m.effectiveMainDiscountCents) !== discount || coinInt(m.ordinaryMainDiscountCents) + dailyDiscountCents !== discount)) return coinFail("COIN_DAILY_MAIN_BASIS_REQUIRED");
    main = gross - discount; originalTotal = coinInt(basis.totalCents);
    budgetMainCents = gross - (discount - dailyDiscountCents);
  } else if (split.version === 1 && split.origin === "ORIGINAL_SERVER_PRICING") {
    // Legacy read/replay only. Some old splits include minimum-charge top-ups;
    // without checkout eligibleMain we cannot establish a NEW fixed-budget cap.
    main = coinInt(split.mainShippingMoneyCents); originalTotal = coinInt(split.totalMoneyCents);
    if (main + coinInt(split.excludedMoneyCents) !== originalTotal) return coinFail("COIN_DAILY_MAIN_BASIS_REQUIRED");
  } else return coinFail("COIN_DAILY_MAIN_BASIS_REQUIRED");
  const offsets = exactDailyMoneyCents(row.pointsDiscount ?? "0");
  if (main > originalTotal || offsets > originalTotal || originalTotal - offsets !== exactDailyMoneyCents(row.totalCost)) return coinFail("COIN_DAILY_MAIN_RECONCILIATION_REQUIRED");
  const rewardMainCents = Math.max(0,main-offsets);
  const result = { paidMainCents: rewardMainCents, rewardMainCents, budgetMainCents, budgetRule: DAILY_BUDGET_RULE,
    originalMainCents: main, originalExcludedCents: originalTotal-main, dailyDiscountCents,
    excludedCents: originalTotal-offsets-rewardMainCents, originalTotalCents: originalTotal, offsetsCents: offsets };
  return { ...result, basisHash: coinHash(result) };
}
/** Old committed receipts retain their exact original hash/cap; never rewrite history. */
export function dailyBasisMatches(saved: any, current: ReturnType<typeof readDailyPaidMain>) {
  if (saved?.budgetRule !== undefined) return saved.basisHash === current.basisHash;
  const legacy = { paidMainCents: current.paidMainCents, dailyDiscountCents: current.dailyDiscountCents,
    excludedCents: current.excludedCents, originalTotalCents: current.originalTotalCents, offsetsCents: current.offsetsCents };
  return saved?.basisHash === coinHash(legacy);
}
