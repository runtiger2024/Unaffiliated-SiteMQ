import { sql } from "drizzle-orm";
import { rewardConfigSchema } from "../../shared/agentRewards";
import { referralRewardConfig, configuredMonthlyRewardCap, configuredRewardPoints, newReferralRewardPoints } from "./referralRewardPoints";
import type { ReferralBindingTx } from "./rewardReferralBinding";

export interface OrdinaryReferralBindingSnapshot {
  version: 1; ownerId: number; customerId: number; relationKey: string; referredAt: string;
  evidenceReference: string; newCustomer: boolean; policyStartsAt: string | null;
  policyRevision: number | null; originalOrdinaryEarningApproved: boolean;
}
/** Separate catalog probe: never SELECT a candidate column until separately authorized DDL exists. */
export async function ordinaryReferralBindingColumnExists(tx: Pick<ReferralBindingTx, "execute">): Promise<boolean> {
  const row = (await tx.execute(sql`SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.users') AND attname='ordinaryReferralBindingSnapshot' AND atttypid='jsonb'::regtype AND NOT attisdropped) AS ordinary_binding_column`)).rows[0];
  return row?.ordinary_binding_column === true;
}
/** Public ordinary config: absence/error is unknown, never a manufactured zero/default. */
export function ordinaryConfiguredPoints(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  try { return configuredRewardPoints(value); } catch { return null; }
}
export function ordinaryReferralPolicy(memberValue: unknown, flagsValue: unknown, draftValue: unknown, columnExists: boolean) {
  const member = referralRewardConfig(memberValue), flags = referralRewardConfig(flagsValue);
  const config = rewardConfigSchema.safeParse(referralRewardConfig(draftValue));
  let valid = config.success && !!config.data.policyStartsAt;
  let points = 0, cap = { enabled: false, points: 0 };
  try { points = newReferralRewardPoints(member.pointsPerShipment); cap = configuredMonthlyRewardCap(member.maxMonthlyReferralPoints); } catch { valid = false; }
  return { valid, ready: valid && columnExists && member.enableReferral === true && flags.pointsEnabled === true &&
    flags.agentRewardFinancialStageApproved === true && flags.agentRewardsSchemaVersion === 1 && flags.agentRewardBusinessBridgeApproved === true,
    points, cap, policyStartsAt: config.success ? config.data.policyStartsAt : null, revision: config.success ? config.data.revision : null,
    configuredPoints: ordinaryConfiguredPoints(member.pointsPerShipment), configuredCap: ordinaryConfiguredPoints(member.maxMonthlyReferralPoints) };
}
export async function readOrdinaryReferralPolicy(tx: Pick<ReferralBindingTx, "execute">) {
  const rows = (await tx.execute(sql`SELECT "settingKey" AS key,value FROM public.system_settings WHERE "settingKey" IN ('member_config','feature_config','agent_rewards_draft') ORDER BY id FOR SHARE`)).rows;
  const value = (key: string) => rows.find(r => r.key === key)?.value;
  const policy = ordinaryReferralPolicy(value("member_config"), value("feature_config"), value("agent_rewards_draft"), await ordinaryReferralBindingColumnExists(tx));
  if (policy.ready) {
    const schema = (await tx.execute(sql`SELECT to_regclass('agent_rewards_schema') AS marker`)).rows[0];
    const marker = schema?.marker ? (await tx.execute(sql`SELECT version FROM agent_rewards_schema WHERE id=1`)).rows[0] : null;
    policy.ready = marker?.version === 1;
  }
  return policy;
}
export function qualifiedOrdinaryBinding(raw: unknown, ownerId: number, customerId: number, occurredAt: string, policyStartsAt: string | null): OrdinaryReferralBindingSnapshot | null {
  const b = referralRewardConfig(raw) as unknown as OrdinaryReferralBindingSnapshot;
  if (b.version !== 1 || b.ownerId !== ownerId || b.customerId !== customerId || ownerId === customerId || !b.relationKey ||
    b.evidenceReference !== `ORIGINAL_ORDINARY_REFERRAL_BINDING:${b.relationKey}` || b.newCustomer !== true || b.originalOrdinaryEarningApproved !== true ||
    !b.policyStartsAt || !policyStartsAt || !Number.isFinite(Date.parse(b.referredAt)) || !Number.isFinite(Date.parse(occurredAt)) ||
    b.referredAt < b.policyStartsAt || b.referredAt > occurredAt || occurredAt < policyStartsAt || !Number.isSafeInteger(b.policyRevision)) return null;
  return b;
}
export function taipeiReferralMonth(at: Date) {
  if (!Number.isFinite(at.getTime())) throw new Error("ORDINARY_REFERRAL_MONTH_INVALID");
  const local = new Date(at.getTime() + 8 * 60 * 60 * 1000);
  return { start: new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - 8 * 60 * 60 * 1000),
    end: new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) - 8 * 60 * 60 * 1000) };
}
export function reserveOrdinaryPoints(points: number, cap: { enabled: boolean; points: number }, used: number) {
  if (![points, cap.points, used].every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error("ORDINARY_REFERRAL_EXACT_CAP_REQUIRED");
  return cap.enabled ? Math.min(points, Math.max(0, cap.points - used)) : points;
}
