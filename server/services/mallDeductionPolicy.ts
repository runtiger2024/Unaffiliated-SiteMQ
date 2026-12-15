import { eq, sql } from 'drizzle-orm';
import { TRPCError } from '@trpc/server';
import { systemSettings } from '../../drizzle/schema';
import { configureMallDeductionFunding, type MallDeductionGuards } from './mallDeductionFunding';
import { mallPiggyCoinFunding } from './mallDeductionCoins';
import { cashHash } from './cashWalletMath';
export const mallPersistedDeductionGuard: MallDeductionGuards = {
  async assertEnabledTx(tx, _ownerId, locked) {
    const q = tx.select().from(systemSettings).where(eq(systemSettings.key, 'mall_deductions_policy'));
    const row = (await (locked ? q.for('share') : q))[0];
    let value: unknown = row?.value;
    if (typeof value === 'string') { try { value = JSON.parse(value); } catch { value = null; } }
    const p = value as { version?: number; enabled?: boolean; maxCoinDiscountBps?: number } | null;
    const coin = (await tx.execute(sql`SELECT revision, enabled, effective_at FROM piggy_coin_policy WHERE id=1${locked ? sql` FOR SHARE` : sql``}`)).rows[0];
    const rawDate: unknown = coin?.effective_at;
    const effectiveAt = rawDate instanceof Date ? rawDate.getTime() : typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}(?::?\d{2})?)$/.test(rawDate) ? Date.parse(rawDate) : NaN;
    if (!p || p.version !== 1 || p.enabled !== true || !Number.isInteger(p.maxCoinDiscountBps) || p.maxCoinDiscountBps! < 0 || p.maxCoinDiscountBps! > 10000 || coin?.enabled !== true || !Number.isFinite(effectiveAt) || effectiveAt > Date.now()) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'MALL_DEDUCTION_POLICY_DISABLED_OR_UNCONFIRMED' });
    return { fingerprint: cashHash({ p, coin }), maxCoinDiscountBps: p.maxCoinDiscountBps! };
  },
};
/** Parent composition calls once. Does not write settings, enable policies, or contact any provider. */
export function installMallDeductionFunding() { configureMallDeductionFunding({ guards: mallPersistedDeductionGuard, coins: mallPiggyCoinFunding }); }
