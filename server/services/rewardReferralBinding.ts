import { sql, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { TRPCError } from "@trpc/server";
import { randomUUID } from "node:crypto";
import { users, type InsertUser } from "../../drizzle/schema";
import { rewardConfigSchema, type TrustedReferralBindingEvidence } from "../../shared/agentRewards";
import type { AgentPeriod } from "../../shared/agentSubscription";
import { qualifiedReferralPayment } from "./rewardReferralEligibility";
import { readOrdinaryReferralPolicy, ordinaryReferralBindingColumnExists, type OrdinaryReferralBindingSnapshot } from "./ordinaryReferralPolicy";
import { pointsHash } from "./shipmentPointsMath";
import { tryBindPiggyCoinRegistrationTx } from "./piggyCoinsRegistration";
type DB = NodePgDatabase<any>;
export type ReferralBindingTx = Parameters<Parameters<DB["transaction"]>[0]>[0];
const parse = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
const fail = (message: string): never => { throw new TRPCError({ code: "PRECONDITION_FAILED", message }); };
const iso = (v: unknown) => { const d = v instanceof Date ? v : new Date(String(v)); if (!Number.isFinite(d.getTime())) fail("推薦原事件時間無效"); return d.toISOString(); };
async function settings(tx: ReferralBindingTx) {
  const rows = (await tx.execute(sql`SELECT "settingKey" AS key,value FROM public.system_settings WHERE "settingKey" IN ('feature_config','agent_rewards_draft') ORDER BY id FOR SHARE`)).rows;
  const first = (key: string) => rows.find(r => r.key === key)?.value;
  return { flags: parse<Record<string, unknown>>(first("feature_config")) ?? {}, config: rewardConfigSchema.safeParse(parse(first("agent_rewards_draft"))) };
}
export async function approvedReferralPeriods(tx: ReferralBindingTx, ownerId: number): Promise<AgentPeriod[]> {
  return (await tx.execute(sql`SELECT p.purchase_id,p.start_at,p.end_at FROM agent_subscription_periods p
    JOIN agent_subscription_purchases a ON a.id=p.purchase_id AND a.user_id=p.user_id
    WHERE p.user_id=${ownerId} AND a.status='APPROVED' AND a.dto->>'status'='APPROVED'
    AND (a.dto->'period'->>'purchaseId')::integer=p.purchase_id
    AND (a.dto->'period'->>'startAt')::timestamptz=p.start_at AND (a.dto->'period'->>'endAt')::timestamptz=p.end_at
    AND EXISTS(SELECT 1 FROM agent_subscription_events e WHERE e.purchase_id=a.id AND e.user_id=a.user_id AND e.event_kind='APPROVED' AND e.actor_role='ADMIN')
    ORDER BY p.start_at,p.purchase_id FOR SHARE OF p,a`)).rows.map(r => ({ purchaseId: Number(r.purchase_id), startAt: iso(r.start_at), endAt: iso(r.end_at) }));
}
/** All original profile facades route a positive referrerId here. The FIRST legal binding and
 * its evidence are one TX. DB clock is the actual event time, never users.createdAt or paidAt.
 * Historical/ordinary binding cannot be backfilled or promoted by a later subscription. */
export async function bindRewardReferralProfile(db: DB, customerId: number, data: Partial<InsertUser>): Promise<void> {
  const rawOwnerId = data.referrerId;
  if (typeof rawOwnerId !== "number" || !Number.isSafeInteger(rawOwnerId) || rawOwnerId < 1 || rawOwnerId === customerId) fail("推薦人識別無效");
  const ownerId = rawOwnerId as number;
  await db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(170725,1)`);
    const customer = (await tx.execute(sql`SELECT id,"referrerId","createdAt" FROM users WHERE id=${customerId} FOR UPDATE`)).rows[0];
    if (!customer) fail("推薦會員不存在");
    if (customer.referrerId) {
      if (Number(customer.referrerId) === ownerId) return; // replay never creates missing evidence
      fail("已有原推薦人，不可改綁或補造回饋資格");
    }
    const owner = (await tx.execute(sql`SELECT id FROM users WHERE id=${ownerId} FOR SHARE`)).rows[0];
    if (!owner) fail("推薦人不存在");
    // New COIN_V1 signup relationships are exclusive: do not create legacy B/ordinary
    // evidence for the same relationship. Keep any other original profile fields in
    // this very transaction; returning before that update would silently drop them.
    if (await tryBindPiggyCoinRegistrationTx(tx, customerId, ownerId)) {
      await tx.update(users).set({ ...data, updatedAt: new Date() }).where(eq(users.id, customerId));
      return;
    }
    const { flags, config } = await settings(tx);
    const declared = flags.agentRewardsSchemaVersion === 1;
    const catalogs = declared ? (await tx.execute(sql`SELECT to_regclass('agent_reward_referral_bindings') AS bindings,to_regclass('agent_subscription_periods') AS periods,to_regclass('agent_subscription_purchases') AS purchases,to_regclass('agent_subscription_events') AS events`)).rows[0] : null;
    const at = iso((await tx.execute(sql`SELECT clock_timestamp() AS bound_at`)).rows[0]?.bound_at);
    if (catalogs && Object.values(catalogs).every(Boolean)) {
      const policyStartsAt = config.success ? config.data.policyStartsAt : null;
      const activity = (await tx.execute(sql`SELECT EXISTS(SELECT 1 FROM shipments WHERE "userId"=${customerId}) OR EXISTS(SELECT 1 FROM payments WHERE "userId"=${customerId}) AS prior_activity`)).rows[0];
      // createdAt is only original account-age evidence, NEVER the binding timestamp.
      const isNew = Boolean(policyStartsAt && iso(customer.createdAt) >= policyStartsAt && activity?.prior_activity === false);
      // The UI master is the sole NEW-operation switch. OFF snapshots are permanent INELIGIBLE;
      // readiness approvals alone cannot earn, and a later ON cannot upgrade an original binding.
      const newRewardsReady = flags.agentSubscriptionEnabled === true &&
        flags.agentSubscriptionFinancialStageApproved === true && flags.agentSubscriptionSchemaVersion === 1 &&
        flags.agentRewardsEnabled === true && flags.agentRewardFinancialStageApproved === true &&
        flags.agentRewardBusinessBridgeApproved === true;
      const periods = newRewardsReady ? await approvedReferralPeriods(tx, ownerId) : [];
      const period = periods.find(p => p.startAt <= at && at < p.endAt) ?? null;
      const qualified = Boolean(isNew && period && policyStartsAt && at >= policyStartsAt);
      const relationKey = randomUUID(), evidenceReference = `ORIGINAL_REFERRAL_BINDING:${relationKey}`;
      const binding: TrustedReferralBindingEvidence | null = qualified ? { ownerId, customerId, relationKey, referredAt: at, evidenceReference, newCustomer: true, eligiblePeriod: period! } : null;
      const result = await tx.execute(sql`INSERT INTO agent_reward_referral_bindings(customer_id,owner_id,relation_key,referred_at,evidence_reference,state,dto) VALUES(${customerId},${ownerId},${relationKey},${at}::timestamptz,${evidenceReference},${qualified ? "QUALIFIED" : "INELIGIBLE"},${JSON.stringify(binding)}::jsonb) RETURNING customer_id`);
      if (result.rows.length !== 1 || Number(result.rows[0].customer_id) !== customerId) fail("原推薦證據未確認保存");
    }
    // With schema/feature OFF, original sharing still works, but lacks trusted evidence forever.
    if (await ordinaryReferralBindingColumnExists(tx)) {
      const policy = await readOrdinaryReferralPolicy(tx);
      const activity = (await tx.execute(sql`SELECT EXISTS(SELECT 1 FROM shipments WHERE "userId"=${customerId}) OR EXISTS(SELECT 1 FROM payments WHERE "userId"=${customerId}) AS prior_activity`)).rows[0];
      const newCustomer = Boolean(policy.policyStartsAt && iso(customer.createdAt) >= policy.policyStartsAt && activity?.prior_activity === false);
      const relationKey = randomUUID();
      const snapshot: OrdinaryReferralBindingSnapshot = { version: 1, ownerId, customerId, relationKey, referredAt: at,
        evidenceReference: `ORIGINAL_ORDINARY_REFERRAL_BINDING:${relationKey}`, newCustomer, policyStartsAt: policy.policyStartsAt,
        policyRevision: policy.revision, originalOrdinaryEarningApproved: Boolean(policy.ready && newCustomer && policy.policyStartsAt && at >= policy.policyStartsAt) };
      const saved = (await tx.execute(sql`UPDATE users SET "ordinaryReferralBindingSnapshot"=${JSON.stringify(snapshot)}::jsonb WHERE id=${customerId} AND "referrerId" IS NULL AND "ordinaryReferralBindingSnapshot" IS NULL RETURNING id,"ordinaryReferralBindingSnapshot" AS snapshot`)).rows;
      if (saved.length !== 1 || Number(saved[0].id) !== customerId || pointsHash(parse(saved[0].snapshot)) !== pointsHash(snapshot)) fail("普通原推薦證據未確認保存");
    }
    await tx.update(users).set({ ...data, updatedAt: new Date(at) }).where(eq(users.id, customerId));
  });
}
/** Read original immutable new binding; current users.referrerId alone never qualifies. */
export async function readQualifiedRewardReferralBinding(tx: ReferralBindingTx, customerId: number, ownerId: number, occurredAt: string, policyStartsAt: string | null): Promise<TrustedReferralBindingEvidence | null> {
  const catalog = (await tx.execute(sql`SELECT to_regclass('agent_reward_referral_bindings') AS bindings`)).rows[0];
  if (!catalog?.bindings) return null;
  const row = (await tx.execute(sql`SELECT owner_id,customer_id,relation_key,referred_at,evidence_reference,state,dto FROM agent_reward_referral_bindings WHERE customer_id=${customerId} FOR SHARE`)).rows[0];
  if (!row || row.state !== "QUALIFIED" || Number(row.owner_id) !== ownerId || Number(row.customer_id) !== customerId) return null;
  const b = parse<TrustedReferralBindingEvidence>(row.dto);
  if (!b || b.ownerId !== ownerId || b.customerId !== customerId || b.relationKey !== row.relation_key || b.referredAt !== iso(row.referred_at) || b.evidenceReference !== row.evidence_reference) return null;
  const periods = await approvedReferralPeriods(tx, ownerId);
  return qualifiedReferralPayment({ eventId: "binding-check", orderKey: "binding-check", kind: "MAIN_SHIPPING_CONFIRMED", occurredAt, paidMainShippingMoneyCents: 0, subscriptionEvidenceReliable: true,
    directInvitation: { ownerId, customerId, relationKey: b.relationKey, customerKey: "internal", customerMask: "internal", transactionMask: "internal", bindingEvidence: b } }, periods, policyStartsAt) ? b : null;
}
