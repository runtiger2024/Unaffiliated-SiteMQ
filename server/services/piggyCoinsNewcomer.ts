import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { coinFail, coinReceiptTx, lockPiggyCoins, type PiggyCoinTx } from "./piggyCoinsFunding";

/** Separate activation from ambassador rewards; reads never activate or backfill vouchers. */
export async function newcomerVoucherPolicyTx(tx: PiggyCoinTx) {
  const has = (await tx.execute(sql`SELECT to_regclass('piggy_coin_policy') AS policy`)).rows[0]?.policy;
  if (!has) return null;
  const row = (await tx.execute(sql`SELECT config->'newcomerVouchers' AS policy FROM piggy_coin_policy WHERE id=1`)).rows[0];
  const p = row?.policy;
  if (!p) return null;
  if (p.version !== 1 || p.voucherCount !== 5 || p.moneyCents !== 10000 || p.enabled !== undefined && typeof p.enabled !== "boolean" || !(p.effectiveAt === null && p.enabled === false || typeof p.effectiveAt === "string" && Number.isFinite(Date.parse(p.effectiveAt)))) return coinFail("COIN_NEWCOMER_POLICY_INVALID");
  return p as { version: 1; voucherCount: 5; moneyCents: 10000; enabled?: boolean; effectiveAt: string | null };
}
/** The registration cohort never falls back to historical ambassador cards when switched off. */
export function isRegistrationVoucherCohort(createdAt: Date | string, policy: Awaited<ReturnType<typeof newcomerVoucherPolicyTx>>) {
  return !!policy?.effectiveAt && Date.parse(policy.effectiveAt) <= Date.now() && new Date(createdAt).getTime() >= Date.parse(policy.effectiveAt);
}
export function isNewVoucherAccount(createdAt: Date | string, policy: Awaited<ReturnType<typeof newcomerVoucherPolicyTx>>) {
  return policy?.enabled !== false && isRegistrationVoucherCohort(createdAt, policy);
}
/** SERVER ONLY: invoked on a confirmed INSERT, inside that exact account transaction.
 * Not a login sweep, claim endpoint or referral reward. Stable receipt + original voucher keys
 * protect hook replays/concurrency; any failure rolls the account and all five vouchers back. */
export async function grantNewcomerVouchersTx(tx: PiggyCoinTx, userId: number) {
  await lockPiggyCoins(tx);
  const policy = await newcomerVoucherPolicyTx(tx);
  if (!policy) return null;
  const user = (await tx.execute(sql`SELECT "createdAt" FROM users WHERE id=${userId} FOR UPDATE`)).rows[0];
  if (!user || !isRegistrationVoucherCohort(user.createdAt, policy)) return null;
  if (policy.enabled === false) {
    const prior = (await tx.execute(sql`SELECT id FROM piggy_coin_receipts WHERE actor_id=${userId} AND request_id=${`newcomer-registration:${userId}`} FOR UPDATE`)).rows[0];
    if (!prior) return null;
  }
  return coinReceiptTx(tx, userId, `newcomer-registration:${userId}`, "newcomer.registration", { policyVersion: 1, effectiveAt: policy.effectiveAt }, async () => {
    // Never clone pre-existing promised vouchers or silently repair a partial historic grant.
    const prior = (await tx.execute(sql`SELECT id FROM piggy_coin_inventory WHERE user_id=${userId} AND business_key LIKE ${`newcomer:${userId}:voucher:%`}`)).rows;
    if (prior.length) return coinFail("COIN_NEWCOMER_EXISTING_GRANT_REQUIRES_RECONCILIATION", "CONFLICT");
    const inventoryIds: string[] = [];
    for (let i = 1; i <= 5; i++) {
      const id = randomUUID(); inventoryIds.push(id);
      // Absent scope is the existing cross-kind checkout contract: shipment/mall ONLY.
      const benefit = { moneyCents: 10000, version: 2, campaign: "newcomer-registration", maxPerOrder: 1 };
      await tx.execute(sql`INSERT INTO piggy_coin_inventory(id,user_id,title,kind,benefit,business_key) VALUES(${id}::uuid,${userId},'新客100元消費抵用券','VOUCHER',${JSON.stringify(benefit)}::jsonb,${`newcomer:${userId}:voucher:${i}`})`);
    }
    return { inventoryIds, voucherCount: 5, moneyCents: 10000, marketingCost: "ONE_TIME_ACQUISITION", cashWithdrawalEnabled: false };
  });
}
