import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { membershipConfigSchema, stableMembershipJson, type MembershipApplication } from '../../shared/businessMembership';
export type MembershipBenefitTx = Pick<NodePgDatabase<any>, 'execute'>;
export type MembershipBenefitSnapshot = { membershipId: string; configRevision: string; startsAt: string; endsAt: string; discountBps: number; referralMultiplierBps: number; minimumEligibleMainCents?: number; evidenceReference: string; snapshotHash: string };
/** Read-only, no inverse financial lock and no global config override. Caller persists returned
 * snapshot with its original quote/reward source; repeat settlement must reuse THAT snapshot.
 * Missing migration safely means no benefit. This NEVER grants ambassador/withdrawal eligibility. */
export async function resolveMembershipBenefits(tx: MembershipBenefitTx, input: { ownerId: number; at: Date }): Promise<MembershipBenefitSnapshot | null> {
  if (!Number.isSafeInteger(input.ownerId) || input.ownerId<=0 || !Number.isFinite(input.at.getTime())) throw new Error('MEMBERSHIP_BENEFIT_CONTEXT_INVALID');
  const ready=(await tx.execute(sql`SELECT to_regclass('business_membership_applications') AS ready`)).rows[0];if(!ready?.ready)return null;
  const at=input.at.toISOString();
  const rows=(await tx.execute(sql`SELECT a.dto FROM business_membership_applications a JOIN users u ON u.id=a.owner_id AND u."isActive"=true WHERE a.owner_id=${input.ownerId} AND a.status='APPROVED' AND a.dto->>'status'='APPROVED' AND a.dto->>'startsAt'<=${at} AND a.dto->>'endsAt'>${at} AND EXISTS(SELECT 1 FROM business_membership_bank_claims c WHERE c.application_id=a.id AND c.admin_id=(a.dto#>>'{review,adminId}')::integer AND c.amount_cents=(a.dto#>>'{snapshot,annualFeeCents}')::bigint)`)).rows;
  // Ambiguous overlapping entitlement fails closed, never silently choose a paid plan.
  if(rows.length!==1)return null;
  const a=(typeof rows[0].dto==='string'?JSON.parse(rows[0].dto):rows[0].dto) as MembershipApplication;
  const c=membershipConfigSchema.safeParse(a.snapshot);
  if(!c.success||!c.data.enabled||!c.data.revision||!a.review||a.accountId!==input.ownerId||!a.startsAt||!a.endsAt||!(Date.parse(a.startsAt)<=input.at.getTime()&&input.at.getTime()<Date.parse(a.endsAt)))return null;
  const result={membershipId:a.id,configRevision:c.data.revision,startsAt:a.startsAt,endsAt:a.endsAt,discountBps:c.data.discountBps!,referralMultiplierBps:c.data.referralMultiplierBps!,...(c.data.spendingBasis==='SINGLE_BASIC_FREIGHT_V2'?{minimumEligibleMainCents:c.data.spendingThresholdCents!}:{}),evidenceReference:`business_membership_applications:${a.id}:v${a.version}`};
  return {...result,snapshotHash:createHash('sha256').update(stableMembershipJson(result)).digest('hex')};
}
function integer(n:number,min=0,max=Number.MAX_SAFE_INTEGER){if(!Number.isSafeInteger(n)||n<min||n>max)throw new Error('MEMBERSHIP_EXACT_INTEGER_REQUIRED');return n;}
/** Best rate, no stacking. Only caller-authorized eligible MAIN freight cents, not surcharges. */
export async function quoteMembershipShipping(tx:MembershipBenefitTx,input:{ownerId:number;at:Date;eligibleMainShippingCents:number;ordinaryDiscountBps:number}) {
  integer(input.eligibleMainShippingCents);integer(input.ordinaryDiscountBps,0,10000);
  const benefit=await resolveMembershipBenefits(tx,input);
  const qualified=benefit && (benefit.minimumEligibleMainCents===undefined || input.eligibleMainShippingCents>=benefit.minimumEligibleMainCents);
  const discountBps=Math.max(input.ordinaryDiscountBps,qualified?benefit.discountBps:0);
  const ordinary=Number((BigInt(input.eligibleMainShippingCents)*BigInt(input.ordinaryDiscountBps)+5000n)/10000n);
  const whole=Number(BigInt(input.eligibleMainShippingCents)*BigInt(discountBps)/1000000n)*100;
  const discountCents=benefit?.minimumEligibleMainCents===undefined?Number((BigInt(input.eligibleMainShippingCents)*BigInt(discountBps)+5000n)/10000n):ordinary+Math.max(0,Math.floor((whole-ordinary)/100)*100);
  return {unit:'TWD_CENTS' as const,eligibleMainShippingCents:input.eligibleMainShippingCents,discountBps,discountCents,payableMainShippingCents:input.eligibleMainShippingCents-discountCents,benefit};
}
/** Only COIN_V1 counts; 10 coins=NT$1 (1 coin=10 cents), NOT historical POINTS.
 * This returns a projection only. Source event idempotency/caps/credit stay in piggyCoins. */
export async function quoteMembershipReferral(tx:MembershipBenefitTx,input:{ownerId:number;at:Date;unit:'COIN_V1';baseCoins:number;ordinaryMultiplierBps:number}) {
  if(input.unit!=='COIN_V1')throw new Error('MEMBERSHIP_LEGACY_POINTS_NOT_REVALUED');integer(input.baseCoins);integer(input.ordinaryMultiplierBps,10000,1000000);
  const benefit=await resolveMembershipBenefits(tx,input),multiplierBps=Math.max(input.ordinaryMultiplierBps,benefit?.referralMultiplierBps??10000);
  const amount=BigInt(input.baseCoins)*BigInt(multiplierBps)/10000n;if(amount>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('MEMBERSHIP_COIN_OVERFLOW');
  return {unit:'COIN_V1' as const,coins:Number(amount),multiplierBps,benefit};
}
