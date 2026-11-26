import { describe, it, expect } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { bindRewardReferralProfile } from "./services/rewardReferralBinding";
import { defaultRewardConfig } from "../shared/agentRewards";
const at = "2026-01-10T01:23:45.678Z", start = "2026-01-01T00:00:00.000Z";
function fixture(opts: { missing?: boolean; old?: boolean; activity?: boolean; off?: boolean; bound?: number; fail?: string } = {}) {
  let state: any = { referrerId: opts.bound ?? null, snapshot: null, binding: null };
  const flags: Record<string, unknown> = { pointsEnabled: !opts.off, agentRewardsSchemaVersion: 1, agentRewardFinancialStageApproved: true, agentRewardBusinessBridgeApproved: true, agentSubscriptionEnabled: false };
  const queries: { sql: string; params: unknown[] }[] = [];
  const db: any = { transaction: async (work: (tx: any) => Promise<any>) => {
    const d = structuredClone(state), dialect = new PgDialect();
    const tx = { execute: async (raw: any) => {
      const q = dialect.sqlToQuery(raw), s = q.sql, p = q.params; queries.push(q);
      if (s.includes("pg_advisory")) return { rows: [] };
      if (s.includes('SELECT id,"referrerId"')) return { rows: [{ id: 8, referrerId: d.referrerId, createdAt: opts.old ? "2025-01-01T00:00:00Z" : "2026-01-10T00:00:00Z" }] };
      if (s.includes("SELECT id FROM users")) return { rows: [{ id: 1 }] };
      if (s.includes("FROM public.system_settings")) return { rows: [{ key: "feature_config", value: flags }, { key: "member_config", value: { enableReferral: true, pointsPerShipment: 10, maxMonthlyReferralPoints: 0 } }, { key: "agent_rewards_draft", value: { ...defaultRewardConfig(), policyStartsAt: start } }] };
      if (s.includes("pg_attribute")) return { rows: [{ ordinary_binding_column: !opts.missing }] };
      if (s.includes("to_regclass")) return { rows: [{ bindings: "bindings", periods: "periods", purchases: "purchases", events: "events", marker: "marker" }] };
      if (s.includes("SELECT version")) return { rows: [{ version: 1 }] };
      if (s.includes("clock_timestamp")) return { rows: [{ bound_at: at }] };
      if (s.includes("prior_activity")) return { rows: [{ prior_activity: opts.activity ?? false }] };
      if (s.includes("INSERT INTO agent_reward_referral_bindings")) { d.binding = { state: p[5], dto: JSON.parse(String(p[6])), referredAt: p[3] }; return { rows: [{ customer_id: 8 }] }; }
      if (s.includes('UPDATE users SET "ordinaryReferralBindingSnapshot"')) {
        if (opts.fail === "snapshot") return { rows: [] };
        d.snapshot = JSON.parse(String(p[0])); return { rows: [{ id: 8, snapshot: { ...d.snapshot } }] };
      }
      throw Error(`UNMODELED_FAKE_PG_SQL:${s}`);
    }, update: () => ({ set: (patch: any) => ({ where: async () => { d.referrerId = patch.referrerId; } }) }) };
    const result = await work(tx); if (opts.fail === "commit") throw Error("COMMIT_FAIL"); state = d; return result;
  } };
  return { db, flags, state: () => structuredClone(state), queries };
}
describe("ordinary snapshot original binding: fake PostgreSQL, no application DB", () => {
  it("uses one DB clock, original new account check; B INELIGIBLE remains JSON null and signup wallet/ledger untouched", async () => {
    const f = fixture(); await bindRewardReferralProfile(f.db, 8, { referrerId: 1 });
    expect(f.state()).toMatchObject({ referrerId: 1, binding: { state: "INELIGIBLE", dto: null, referredAt: at }, snapshot: { version: 1, ownerId: 1, customerId: 8, referredAt: at, newCustomer: true, originalOrdinaryEarningApproved: true } });
    expect(f.queries.filter(q => q.sql.includes("clock_timestamp"))).toHaveLength(1);
    expect(f.queries.some(q => /INSERT INTO (wallets|transactions|referral_rewards)/.test(q.sql))).toBe(false);
    const before = f.state(); f.flags.agentSubscriptionEnabled = true; await bindRewardReferralProfile(f.db, 8, { referrerId: 1 }); expect(f.state()).toEqual(before);
  });
  it.each([{ old: true }, { activity: true }, { off: true }])("%j first binding permanently declines ordinary earning even after ON", async opts => {
    const f = fixture(opts); await bindRewardReferralProfile(f.db, 8, { referrerId: 1 }); expect(f.state().snapshot.originalOrdinaryEarningApproved).toBe(false);
    const before = f.state(); f.flags.pointsEnabled = true; await bindRewardReferralProfile(f.db, 8, { referrerId: 1 }); expect(f.state()).toEqual(before);
  });
  it("missing candidate column keeps sharing and never issues SQL referencing missing column; replay no backfill", async () => {
    const f = fixture({ missing: true }); await bindRewardReferralProfile(f.db, 8, { referrerId: 1 }); await bindRewardReferralProfile(f.db, 8, { referrerId: 1 });
    expect(f.state().referrerId).toBe(1); expect(f.state().snapshot).toBeNull(); expect(f.queries.some(q => q.sql.includes('UPDATE users SET "ordinaryReferralBindingSnapshot"'))).toBe(false);
  });
  it.each(["snapshot", "commit"])("%s failure rolls snapshot, B binding, profile back", async fail => {
    const f = fixture({ fail }); await expect(bindRewardReferralProfile(f.db, 8, { referrerId: 1 })).rejects.toThrow(); expect(f.state()).toEqual({ referrerId: null, binding: null, snapshot: null });
  });
  it("old referrerId without evidence is never repaired; competing referrer rejected", async () => {
    const f = fixture({ bound: 1 }); await bindRewardReferralProfile(f.db, 8, { referrerId: 1 }); await expect(bindRewardReferralProfile(f.db, 8, { referrerId: 2 })).rejects.toThrow("改綁"); expect(f.state().snapshot).toBeNull();
  });
});
