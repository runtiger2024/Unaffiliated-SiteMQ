/** Order-wide sea-express minimum. Missing weight means a historical monetary-only rule. */
export type SeaExpressOrderMinimumRates = { ratePerKg: number; minimumCharge: number; minimumChargeableWeightKg?: number };
export function seaExpressOrderMinimum(rates: SeaExpressOrderMinimumRates): number {
  const weight = rates.minimumChargeableWeightKg;
  if (weight !== undefined) {
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0 || typeof rates.ratePerKg !== 'number' || !Number.isFinite(rates.ratePerKg) || rates.ratePerKg < 0) throw new Error('海快最低計費重量或每公斤單價無效');
    const amount = weight * rates.ratePerKg;
    if (!Number.isFinite(amount)) throw new Error('海快最低運費超出可計算範圍');
    return amount;
  }
  if (typeof rates.minimumCharge !== 'number' || !Number.isFinite(rates.minimumCharge) || rates.minimumCharge < 0) throw new Error('海快最低運費尚未確認');
  return rates.minimumCharge;
}
