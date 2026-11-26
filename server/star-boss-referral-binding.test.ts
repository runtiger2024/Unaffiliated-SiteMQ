import { describe, it, expect } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { bindRewardReferralProfile, readQualifiedRewardReferralBinding } from "./services/rewardReferralBinding";
import { createAgentRewardsService } from "./services/agentRewards";
import { createMemoryAgentRewardsStore } from "./services/agentRewardsMemory";
import { defaultRewardConfig, type TrustedPaymentEvent, type TrustedReferralBindingEvidence } from "../shared/agentRewards";
const at = "2026-01-10T01:23:45.678Z", policy = "2026-01-01T00:00:00.000Z";
const period = { purchaseId: 1, startAt: policy, endAt: "2027-01-01T00:00:00.000Z" };
function fixture(options: { ordinary?: boolean; oldAccount?: boolean; priorActivity?: boolean; missingSchema?: boolean; commitFail?: boolean; returnFail?: boolean; bound?: number; flags?: Record<string, unknown> } = {}) {
  const dialect = new PgDialect(), queries: Array<{ sql: string; params: unknown[] }> = [];
  let state: { referrerId: number | null; binding: Record<string, unknown> | null } = { referrerId: options.bound ?? null, binding: null };
  let ordinary = options.ordinary ?? false;
  const flags = { agentRewardsSchemaVersion: 1, agentSubscriptionEnabled: true, agentRewardsEnabled: true, agentRewardFinancialStageApproved: true, agentRewardBusinessBridgeApproved: true, agentSubscriptionFinancialStageApproved: true, agentSubscriptionSchemaVersion: 1, ...options.flags };
  let txCount = 0;
  const transaction = async <T>(work: (tx: any) => Promise<T>) => {
    txCount++; const draft = structuredClone(state);
    const tx = { execute: async (raw: Parameters<PgDialect["sqlToQuery"]>[0]) => {
      const q = dialect.sqlToQuery(raw); queries.push(q); const s = q.sql, p = q.params;
      if (s.includes("pg_advisory_xact_lock")) return { rows: [] };
      if (s.includes('SELECT id,"referrerId"')) return { rows: [{ id: 8, referrerId: draft.referrerId, createdAt: options.oldAccount ? "2025-01-01T00:00:00.000Z" : "2026-01-10T00:00:00.000Z" }] };
      if (s.includes("SELECT id FROM users")) return { rows: [{ id: 1 }] };
      if (s.includes("FROM public.system_settings")) return { rows: [{ key: "feature_config", value: flags }, { key: "agent_rewards_draft", value: { ...defaultRewardConfig(), policyStartsAt: policy } }] };
      if (s.includes("to_regclass")) return { rows: [{ bindings: options.missingSchema ? null : "bindings", periods: "periods", purchases: "purchases", events: "events" }] };
      if (s.includes("clock_timestamp")) return { rows: [{ bound_at: at }] };
      if (s.includes("prior_activity")) return { rows: [{ prior_activity: options.priorActivity ?? false }] };
      if (s.includes("FROM agent_subscription_periods p")) return { rows: ordinary ? [] : [{ purchase_id: period.purchaseId, start_at: period.startAt, end_at: period.endAt }] };
      if (s.includes("INSERT INTO agent_reward_referral_bindings")) {
        if (options.returnFail) return { rows: [] };
        draft.binding = { customer_id: p[0], owner_id: p[1], relation_key: p[2], referred_at: p[3], evidence_reference: p[4], state: p[5], dto: JSON.parse(String(p[6])) };
        return { rows: [{ customer_id: 8 }] };
      }
      if (s.includes("FROM agent_reward_referral_bindings")) return { rows: draft.binding ? [draft.binding] : [] };
      throw Error(`UNMODELED_SYNTHETIC_SQL:${s}`);
    }, update: () => ({ set: (patch: any) => ({ where: async () => { draft.referrerId = patch.referrerId; queries.push({ sql: "SYNTHETIC_PROFILE_UPDATE_SAME_TX", params: [patch] }); } }) }) };
    const result = await work(tx); if (options.commitFail) throw Error("SYNTHETIC_COMMIT_FAIL"); state = draft; return result;
  };
  const db = { transaction } as unknown as NodePgDatabase<any>;
  return { db, queries, state: () => structuredClone(state), txCount: () => txCount, activate: () => { ordinary = false; flags.agentSubscriptionEnabled = true; }, read: () => transaction(tx => readQualifiedRewardReferralBinding(tx, 8, 1, "2026-01-15T00:00:00.000Z", policy)) };
}
describe("original first referral binding: fakeSQL same TX only, not real PG", () => {
  it.each([false, 'true', undefined])("master %j with all approvals true persists sharing INELIGIBLE; later ON never upgrades", async master => {
    const f = fixture({ flags: { agentSubscriptionEnabled: master, agentSubscriptionsEnabled: true } });
    await bindRewardReferralProfile(f.db, 8, { referrerId: 1 });
    expect(f.state()).toMatchObject({ referrerId: 1, binding: { state: 'INELIGIBLE', dto: null } });
    expect(f.queries.some(q => q.sql.includes('FROM agent_subscription_periods p'))).toBe(false);
    f.activate(); await bindRewardReferralProfile(f.db, 8, { referrerId: 1 });
    expect(await f.read()).toBeNull();
    expect(f.queries.filter(q => q.sql.includes('INSERT INTO agent_reward_referral_bindings'))).toHaveLength(1);
    expect(f.queries.find(q => q.sql.includes('FROM public.system_settings'))?.sql).toContain('"settingKey" AS key');
  });
  it.each(['agentSubscriptionFinancialStageApproved', 'agentRewardFinancialStageApproved', 'agentRewardsEnabled', 'agentRewardBusinessBridgeApproved'])('master ON cannot replace independent %s', async flag => {
    const f = fixture({ flags: { [flag]: false } }); await bindRewardReferralProfile(f.db, 8, { referrerId: 1 });
    expect(f.state().binding?.state).toBe('INELIGIBLE'); expect(await f.read()).toBeNull();
  });
  it("new first binding persists true DB event time and approved original period atomically; new reward succeeds", async () => {
    const f = fixture(); await bindRewardReferralProfile(f.db, 8, { referrerId: 1 });
    expect(f.txCount()).toBe(1); expect(f.state()).toMatchObject({ referrerId: 1, binding: { state: "QUALIFIED", referred_at: at } });
    const binding = await f.read(); expect(binding).toMatchObject({ referredAt: at, newCustomer: true, eligiblePeriod: period });
    expect(f.queries.find(q => q.sql.includes("FROM agent_subscription_periods p"))?.sql).toContain("e.actor_role='ADMIN'");
    const memory = createMemoryAgentRewardsStore(); memory.configure(s => { s.ready=true; s.stage={enabled:true,financialApproved:true,schemaVersion:1}; Object.assign(s.stage,{masterEnabled:true,withdrawalEnabled:true,leaderboardEntryEnabled:true,subscriptionReady:true}); s.config={...defaultRewardConfig(),policyStartsAt:policy}; s.periods=[{...period,ownerId:1}]; });
    const payment: TrustedPaymentEvent = {eventId:"synthetic-paid",orderKey:"synthetic-order",kind:"MAIN_SHIPPING_CONFIRMED",occurredAt:"2026-01-15T00:00:00.000Z",paidMainShippingMoneyCents:10000000,subscriptionEvidenceReliable:true,directInvitation:{ownerId:1,customerId:8,relationKey:binding!.relationKey,customerKey:"opaque",customerMask:"客戶***",transactionMask:"交易***",bindingEvidence:binding!}};
    const service=createAgentRewardsService(memory.store,{clock:()=>new Date("2026-01-16T00:00:00.000Z"),events:{payment:async()=>payment,delivery:async()=>{throw Error("unused");},refund:async()=>{throw Error("unused");},assertConsume:async()=>{}}});
    expect((await service.adminRecordPayment({id:99,role:"ADMIN"},{operationKey:"synthetic-binding-payment",eventId:payment.eventId})).result).toMatchObject({eligibility:"ELIGIBLE_COMMISSION",issuedPointQty:1000,referralBindingEvidence:binding});
  });
  it.each([{ordinary:true},{oldAccount:true},{priorActivity:true}])("ineligible original binding %j never upgrades after subscribing", async options => {
    const f=fixture(options); await bindRewardReferralProfile(f.db,8,{referrerId:1}); expect(f.state().binding?.state).toBe("INELIGIBLE"); f.activate();
    await bindRewardReferralProfile(f.db,8,{referrerId:1}); expect(await f.read()).toBeNull(); expect(f.queries.filter(q=>q.sql.includes("INSERT INTO agent_reward_referral_bindings"))).toHaveLength(1);
  });
  it("missing new schema preserves sharing without creating trusted evidence; replay cannot backfill", async () => {
    const f=fixture({missingSchema:true}); await bindRewardReferralProfile(f.db,8,{referrerId:1}); expect(f.state()).toEqual({referrerId:1,binding:null});
    await bindRewardReferralProfile(f.db,8,{referrerId:1}); expect(f.state().binding).toBeNull();
  });
  it.each([{commitFail:true},{returnFail:true}])("%j rolls back original profile binding and snapshot together", async options => {
    const f=fixture(options); await expect(bindRewardReferralProfile(f.db,8,{referrerId:1})).rejects.toThrow(); expect(f.state()).toEqual({referrerId:null,binding:null});
  });
  it("existing original binding refuses different referrer and same referrer never creates missing history", async () => {
    const f=fixture({bound:1}); await bindRewardReferralProfile(f.db,8,{referrerId:1}); expect(f.state().binding).toBeNull(); await expect(bindRewardReferralProfile(f.db,8,{referrerId:2})).rejects.toThrow("改綁");
    expect(f.queries.some(q=>q.sql.includes("INSERT INTO"))).toBe(false);
  });
  it("reader rejects tampered binding owner, relation and original timestamp", async () => {
    const binding: TrustedReferralBindingEvidence={ownerId:1,customerId:8,relationKey:"original",referredAt:at,evidenceReference:"original-ref",newCustomer:true,eligiblePeriod:period};
    for(const patch of [{ownerId:9},{relationKey:"tampered"},{referredAt:"2026-01-11T00:00:00.000Z"}]) {
      const dialect=new PgDialect(); const tx={execute:async(raw:Parameters<PgDialect["sqlToQuery"]>[0])=>{const s=dialect.sqlToQuery(raw).sql;return {rows:s.includes("to_regclass")?[{bindings:"bindings"}]:[{owner_id:1,customer_id:8,relation_key:"original",referred_at:at,evidence_reference:"original-ref",state:"QUALIFIED",dto:{...binding,...patch}}]};}};
      expect(await readQualifiedRewardReferralBinding(tx as never,8,1,"2026-01-15T00:00:00.000Z",policy)).toBeNull();
    }
  });
});
