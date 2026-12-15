import { cashObject } from './cashWalletMath';

/** Only stamped NEW server pricing opts in. Never infer a rule from createdAt,
 * today's feature flags, an amount's shape, or a historical receipt. */
export const INTEGER_CHECKOUT_RULE = Object.freeze({
  version: 1 as const,
  policy: 'TWD_INTEGER_CHECKOUT_20261215' as const,
  discountRounding: 'FLOOR_WHOLE_TWD' as const,
  coinsPerTwd: 10 as const,
  coinStep: 10 as const,
});
export type IntegerCheckoutRule = typeof INTEGER_CHECKOUT_RULE;
export function readIntegerCheckoutRule(value: unknown): IntegerCheckoutRule | null {
  if (value === undefined) return null;
  const v = cashObject(value);
  if (Object.keys(v).length !== 5 || Object.entries(INTEGER_CHECKOUT_RULE).some(([k, expected]) => v[k] !== expected)) throw new Error('INTEGER_CHECKOUT_RULE_INVALID');
  return INTEGER_CHECKOUT_RULE;
}
export function shipmentIntegerCheckoutRule(breakdown: unknown): IntegerCheckoutRule | null {
  const b = cashObject(breakdown);
  return readIntegerCheckoutRule(b.integerCheckoutRule);
}
export function floorWholeTwdDiscountCents(eligibleCents: number, bps: number): number {
  if (!Number.isSafeInteger(eligibleCents) || eligibleCents < 0 || !Number.isSafeInteger(bps) || bps < 0 || bps > 10000) throw new Error('INTEGER_CHECKOUT_DISCOUNT_INVALID');
  return Number(BigInt(eligibleCents) * BigInt(bps) / BigInt(1000000) * BigInt(100));
}
export function assertNewCheckoutCoins(coins: number, rule: IntegerCheckoutRule | null, allowZero = false): void {
  if (!Number.isSafeInteger(coins) || coins < (allowZero ? 0 : 1) || coins > 9_000_000_000_000) throw new Error('CHECKOUT_COINS_INVALID');
  if (rule && coins % rule.coinStep !== 0) throw new Error('新單小豬幣須以10幣為一組（NT$1）抵用');
}
export function assertNewCheckoutWholeCents(cents: bigint, rule: IntegerCheckoutRule | null): void {
  if (rule && cents % BigInt(100) !== BigInt(0)) throw new Error('INTEGER_CHECKOUT_ORIGINAL_NON_WHOLE_AMOUNT');
}
