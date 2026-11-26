import { describe, it, expect } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { createPostgresAgentSubscriptionStore } from "./services/agentSubscriptionStore";
import { createAgentSubscriptionService } from "./services/agentSubscription";
import { defaultAgentConfig } from "../shared/agentSubscription";

/** Compile SQL but never connect. Injected fake verifies parameterized store paths. */
function fakeDB(mode: "disabled" | "missing" | "ready" = "disabled", noReturn = false) {
  const dialect = new PgDialect(); const statements: Array<{ sql: string; params: unknown[] }> = [];
  const settings = new Map<string, unknown>(); let committed = false;
  settings.set("feature_config", mode === "disabled" ? {} : { agentSubscriptionEnabled: true, agentSubscriptionFinancialStageApproved: true, agentSubscriptionSchemaVersion: 1 });
  const config = defaultAgentConfig(); config.config.enabled = mode !== "disabled"; config.config.plans.YEARLY.enabled = mode !== "disabled"; settings.set("agent_subscription_draft", config);
  const db = { transaction: async <T>(fn: (tx: { execute: (q: Parameters<PgDialect["sqlToQuery"]>[0]) => Promise<{ rows: Record<string, unknown>[] }> }) => Promise<T>): Promise<T> => {
    const pending = new Map(settings);
    const value = await fn({ execute: async q => {
      const query = dialect.sqlToQuery(q); statements.push(query); const s = query.sql;
      if (s.includes("pg_advisory_xact_lock")) return { rows: [] };
      if (s.includes('SELECT id, role, "isActive"')) return { rows: [{ id: 99, role: "admin", isActive: true }] };
      if (s.includes('SELECT value FROM system_settings')) return { rows: pending.has(String(query.params[0])) ? [{ value: pending.get(String(query.params[0])) }] : [] };
      if (s.includes("to_regclass")) return { rows: [{ marker: mode === "ready" ? "agent_subscription_schema" : null, purchases: mode === "ready" ? "agent_subscription_purchases" : null, events: mode === "ready" ? "agent_subscription_events" : null, periods: mode === "ready" ? "agent_subscription_periods" : null, receipts: mode === "ready" ? "agent_subscription_receipts" : null }] };
      if (s.includes('SELECT id, "isActive" FROM users')) return { rows: [{ id: query.params[0], isActive: true }] };
      if (s.includes('FROM wallets')) return { rows: [] };
      if (s.includes('FROM transactions')) return { rows: [] };
      if (s.includes(' AS pending')) return { rows: [{ pending: false }] };
      if (s.includes(' AS approved')) return { rows: [{ approved: false }] };
      if (s.includes("SELECT version FROM agent_subscription_schema")) return { rows: [{ version: 1 }] };
      if (s.includes("SELECT purchase_id, start_at, end_at FROM agent_subscription_periods")) return { rows: [{ purchase_id: 17, start_at: new Date("2026-01-31T04:00:00.123Z"), end_at: new Date("2026-02-28T04:00:00.123Z") }] };
      if (s.includes('ON CONFLICT ("settingKey") DO NOTHING')) { const v=JSON.parse(String(query.params[1]));pending.set(String(query.params[0]),v); return { rows:[{settingKey:query.params[0]}] }; }
      if (s.includes("INSERT INTO system_settings")) {
        if (noReturn) return { rows: [] };
        const v = JSON.parse(String(query.params[1])); pending.set(String(query.params[0]), v); return { rows: [{ value: v }] };
      }
      if (s.includes("SELECT request_hash, result FROM agent_subscription_receipts")) return { rows: [] };
      if (s.includes("INSERT INTO agent_subscription_purchases")) return { rows: noReturn ? [] : [{ id: 17 }] };
      if (s.includes("UPDATE agent_subscription_purchases SET revision")) return { rows: [{ dto: JSON.parse(String(query.params[2])) }] };
      // Minimal genuine disabled notification persistence, not a fake successful hook.
      if (s.includes('ON CONFLICT ("settingKey") DO NOTHING')) { const v=JSON.parse(String(query.params[1]));pending.set(String(query.params[0]),v); return { rows:[{settingKey:query.params[0]}] }; }
      if (s.includes('FROM line_push_templates')) return { rows:[] };
      if (s.includes('SELECT "memberNo"')) return { rows:[{memberNo:'SYNTHETIC'}] };
      if (s.includes('FROM users u WHERE')) return { rows:[] };
      if (s.includes('INSERT INTO line_push_logs')) return { rows:[{id:1}] };
      if (s.includes('UPDATE system_settings SET value')) { const v=JSON.parse(String(query.params[0]));pending.set(String(query.params[1]),v);return { rows:[{value:v}] }; }
      if (s.includes("UPDATE agent_subscription_purchases SET dto")) return { rows: [{ dto: JSON.parse(String(query.params[0])) }] };
      if (s.includes("INSERT INTO agent_subscription_receipts")) return { rows: [{ request_hash: query.params[4], result: JSON.parse(String(query.params[5])) }] };
      throw new Error(`UNEXPECTED_SYNTHETIC_SQL: ${s}`);
    } });
    settings.clear(); pending.forEach((v, k) => settings.set(k, v)); committed = true; return value;
  } } as unknown as NodePgDatabase<any>;
  return { db, statements, settings, committed: () => committed };
}
const admin = { id: 99, role: "ADMIN" as const };
describe("Postgres subscription adapter parameterized fake only", () => {
  it.each([false, 'true', undefined])('sole master %j blocks new subscription and proof intake with all prep gates true; periods remain readable', async master => {
    const f=fakeDB('ready');f.settings.set('feature_config',{agentSubscriptionEnabled:master,agentSubscriptionsEnabled:true,agentSubscriptionFinancialStageApproved:true,agentSubscriptionSchemaVersion:1,agentRewardsEnabled:true,agentRewardFinancialStageApproved:true,agentRewardsSchemaVersion:1,agentRewardBusinessBridgeApproved:true});
    const store=createPostgresAgentSubscriptionStore(async()=>f.db),service=createAgentSubscriptionService(store);
    await expect(service.createPurchase(admin,{operationKey:'synthetic-master-off-purchase',expectedRevision:0,expectedMoneyCents:360000,planCode:'YEARLY',acceptedTermsVersion:'draft-b-1'})).rejects.toThrow('尚未開放');
    await expect(service.submitProof(admin,{operationKey:'synthetic-master-off-proof',purchaseId:17,expectedRevision:0,proofRef:{kind:'PAYMENT_IMAGE',url:'https://synthetic.invalid/proof.png'}})).rejects.toThrow('尚未開放');
    expect(f.statements.some(q=>/INSERT INTO agent_subscription_|UPDATE agent_subscription_/.test(q.sql))).toBe(false);
    expect((await store.transaction(tx=>tx.listPeriods(99)))[0].purchaseId).toBe(17);
  });
  it("null database cannot fake success", async () => {
    const service = createAgentSubscriptionService(createPostgresAgentSubscriptionStore(async () => null));
    await expect(service.adminGetConfig(admin)).rejects.toThrow("無法可靠保存");
  });
  it("disabled reads use existing settings only and no new-table query", async () => {
    const f = fakeDB(), service = createAgentSubscriptionService(createPostgresAgentSubscriptionStore(async () => f.db));
    expect((await service.getPlans(admin)).plans).toEqual([]);
    expect((await service.getMyStatus(admin)).periods).toBeNull();
    expect(f.statements.some(q => /FROM agent_subscription_|INSERT INTO agent_subscription_/.test(q.sql))).toBe(false);
    expect(f.statements.some(q => q.sql.includes("to_regclass"))).toBe(false);
  });
  it("declared but absent schema catalogs fail closed without selecting absent table", async () => {
    const f = fakeDB("missing"), service = createAgentSubscriptionService(createPostgresAgentSubscriptionStore(async () => f.db));
    expect((await service.getPlans(admin)).capabilities.blockers).toContain("SCHEMA_NOT_APPLIED");
    await expect(service.createPurchase(admin, { operationKey: "synthetic-create-01", expectedRevision: 0, expectedMoneyCents: 360000, planCode: "YEARLY", acceptedTermsVersion: "draft-b-1" })).rejects.toThrow();
    expect(f.statements.some(q => /FROM agent_subscription_|INSERT INTO agent_subscription_/.test(q.sql))).toBe(false);
  });
  it("draft writer uses real returned settings and receipt in same transaction, not feature writer", async () => {
    const f = fakeDB(), service = createAgentSubscriptionService(createPostgresAgentSubscriptionStore(async () => f.db));
    const c = defaultAgentConfig().config; c.termsVersion = "v2";
    const input = { operationKey: "synthetic-config-01", expectedRevision: 0, config: c };
    const saved = await service.adminSaveConfig(admin, input); expect(saved.result.revision).toBe(1); expect(f.committed()).toBe(true);
    expect(await service.adminSaveConfig(admin, input)).toEqual(saved);
    const writes = f.statements.filter(q => q.sql.includes("INSERT INTO system_settings"));
    expect(writes).toHaveLength(2); expect(writes.every(q => q.params[0] !== "feature_config")).toBe(true);
    expect(writes.every(q => !q.sql.includes("synthetic-config-01"))).toBe(true);
  });
  it("empty RETURNING fails instead of pretending a saved draft", async () => {
    const f = fakeDB("disabled", true), service = createAgentSubscriptionService(createPostgresAgentSubscriptionStore(async () => f.db));
    await expect(service.adminSaveConfig(admin, { operationKey: "synthetic-config-01", expectedRevision: 0, config: defaultAgentConfig().config })).rejects.toThrow("無法可靠保存");
    expect(f.committed()).toBe(false);
  });
  it("purchase SQL writes parameterized price snapshot and receipt before commit", async () => {
    const f = fakeDB("ready"), service = createAgentSubscriptionService(createPostgresAgentSubscriptionStore(async () => f.db), () => new Date("2026-01-31T04:00:00.000Z"));
    const receipt = await service.createPurchase(admin, { operationKey: "synthetic-create-01", expectedRevision: 0, expectedMoneyCents: 360000, planCode: "YEARLY", acceptedTermsVersion: "draft-b-1" });
    expect(receipt.result.id).toBe(17); expect(receipt.result.status).toBe("AWAITING_PROOF"); expect(receipt.result.period).toBeNull();
    expect(f.committed()).toBe(true); expect(f.statements.some(q => q.sql.includes("INSERT INTO agent_subscription_receipts"))).toBe(true);
    expect(f.statements.every(q => !q.sql.includes("synthetic-create-01"))).toBe(true);
  });
  it("node-postgres Date values retain millisecond period boundaries", async () => {
    const f = fakeDB("ready"), store = createPostgresAgentSubscriptionStore(async () => f.db);
    const periods = await store.transaction(tx => tx.listPeriods(99));
    expect(periods[0]).toEqual({ purchaseId: 17, startAt: "2026-01-31T04:00:00.123Z", endAt: "2026-02-28T04:00:00.123Z" });
  });
  it("failed actual purchase persistence never confirms an order", async () => {
    const f = fakeDB("ready", true), service = createAgentSubscriptionService(createPostgresAgentSubscriptionStore(async () => f.db));
    await expect(service.createPurchase(admin, { operationKey: "synthetic-create-01", expectedRevision: 0, expectedMoneyCents: 360000, planCode: "YEARLY", acceptedTermsVersion: "draft-b-1" })).rejects.toThrow("無法可靠保存");
    expect(f.committed()).toBe(false); expect(f.statements.some(q => q.sql.includes("INSERT INTO agent_subscription_receipts"))).toBe(false);
  });
});
