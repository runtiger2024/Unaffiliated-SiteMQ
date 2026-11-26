import { describe, it, expect } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  createPostgresAgentRewardsStore,
  validateRewardSource,
} from "./services/agentRewardsStore";
import { createAgentRewardsService } from "./services/agentRewards";
import { defaultRewardConfig, type RewardSource } from "../shared/agentRewards";
const admin = { id: 99, role: "ADMIN" as const };
function fake(
  mode: "disabled" | "missing" | "ready",
  failCommit = false,
  emptyReturn = false
) {
  const dialect = new PgDialect(),
    statements: Array<{ sql: string; params: unknown[] }> = [];
  let settings = new Map<string, unknown>([
      [
        "feature_config",
        mode === "disabled"
          ? {}
          : {
              agentRewardsEnabled: true,
              agentRewardFinancialStageApproved: true,
              agentRewardsSchemaVersion: 1,
            },
      ],
    ]),
    sources = new Map<string, unknown>(),
    receipts = new Map<string, unknown>(),
    committed = false;
  const db = {
    transaction: async <T>(
      work: (tx: {
        execute: (
          q: Parameters<PgDialect["sqlToQuery"]>[0]
        ) => Promise<{ rows: Record<string, unknown>[] }>;
      }) => Promise<T>
    ) => {
      const draft = new Map(settings),
        ss = new Map(sources),
        rr = new Map(receipts);
      const result = await work({
        execute: async query => {
          const q = dialect.sqlToQuery(query);
          statements.push(q);
          const s = q.sql,
            p = q.params;
          if (s.includes("pg_advisory_xact_lock")) return { rows: [] };
          if (s.includes('SELECT id, role, "isActive"'))
            return { rows: [{ id: 99, role: "admin", isActive: true }] };
          if (s.includes("SELECT value FROM system_settings"))
            return {
              rows: draft.has(String(p[0]))
                ? [{ value: draft.get(String(p[0])) }]
                : [],
            };
          if (s.includes("to_regclass"))
            return {
              rows: [
                {
                  marker: mode === "ready" ? "marker" : null,
                  sources: mode === "ready" ? "sources" : null,
                },
              ],
            };
          if (s.includes("SELECT version FROM agent_rewards_schema"))
            return { rows: [{ version: 1 }] };
          if (s.includes("INSERT INTO system_settings")) {
            if (emptyReturn) return { rows: [] };
            const value = JSON.parse(String(p[1]));
            draft.set(String(p[0]), value);
            return { rows: [{ value }] };
          }
          if (s.includes("SELECT dto FROM agent_reward_sources WHERE id"))
            return {
              rows: ss.has(String(p[0])) ? [{ dto: ss.get(String(p[0])) }] : [],
            };
          if (s.includes("SELECT dto FROM agent_reward_sources"))
            return { rows: [...ss.values()].map(dto => ({ dto })) };
          if (s.includes("INSERT INTO agent_reward_sources")) {
            if (emptyReturn) return { rows: [] };
            const dto = JSON.parse(String(p[6]));
            ss.set(String(p[0]), dto);
            return { rows: [{ dto }] };
          }
          if (s.includes("UPDATE agent_reward_sources")) {
            if (emptyReturn) return { rows: [] };
            const dto = JSON.parse(String(p[0]));
            ss.set(String(p[1]), dto);
            return { rows: [{ dto }] };
          }
          if (
            s.includes("SELECT request_hash, result FROM agent_reward_receipts")
          )
            return {
              rows: rr.has(String(p))
                ? [rr.get(String(p)) as Record<string, unknown>]
                : [],
            };
          if (s.includes("INSERT INTO agent_reward_receipts")) {
            if (emptyReturn) return { rows: [] };
            const r = { request_hash: p[4], result: JSON.parse(String(p[5])) };
            rr.set(String(p.slice(0, 4)), r);
            return { rows: [r] };
          }
          throw new Error(`UNEXPECTED_SYNTHETIC_SQL:${s}`);
        },
      });
      if (failCommit) throw new Error("SYNTHETIC_COMMIT_FAIL");
      settings = draft;
      sources = ss;
      receipts = rr;
      committed = true;
      return result;
    },
  } as unknown as NodePgDatabase<any>;
  return {
    db,
    statements,
    settings: () => settings,
    sources: () => sources,
    committed: () => committed,
    seedHistorical: (s: RewardSource) => { sources.set(s.id, structuredClone(s)); },
  };
}
function source(): RewardSource {
  return {
    id: "synthetic-source",
    ownerId: 1,
    customerKey: "opaque",
    customerMask: "客戶***",
    transactionMask: "交易***",
    relationKey: "relation",
    orderKey: "SYNTHETIC_ORDER_VALUE_NOT_SQL_IDENTIFIER_01",
    paymentEventId: "payment",
    earnedAt: "2026-01-01T00:00:00.000Z",
    eligiblePeriod: null,
    eligibility: "CONSUME_ONLY",
    policyRevision: 0,
    commissionBps: 100,
    pointValueMoneyCents: 100,
    paidMainShippingMoneyCents: 10000000,
    refundedMainShippingMoneyCents: 0,
    issuedPointQty: 1000,
    netEarnedPointQty: 1000,
    reversedPointQty: 0,
    recoveryDuePointQty: 0,
    pendingPointQty: 1000,
    availablePointQty: 0,
    reservedPointQty: 0,
    consumedPointQty: 0,
    paidPointQty: 0,
    deliveryEventId: null,
    deliveredAt: null,
    releasedAt: null,
    observationMs: null,
  };
}
describe("reward PG adapter fake SQL, not real PG", () => {
  it.each([false, 'true', undefined])('low-level master %j plus all approvals cannot insert a genuinely qualified new source', async master => {
    const f = fake('ready'); f.settings().set('feature_config', { agentSubscriptionEnabled: master, agentSubscriptionsEnabled: true, agentSubscriptionFinancialStageApproved: true, agentSubscriptionSchemaVersion: 1, agentWithdrawalEnabled: true, agentLeaderboardEnabled: true, agentRewardsEnabled: true, agentRewardFinancialStageApproved: true, agentRewardsSchemaVersion: 1, agentRewardBusinessBridgeApproved: true });
    const store = createPostgresAgentRewardsStore(async () => f.db), old = source();
    const period = { purchaseId: 1, startAt: old.earnedAt, endAt: '2027-01-01T00:00:00.000Z' };
    const qualified: RewardSource = { ...old, eligibility: 'ELIGIBLE_COMMISSION', eligiblePeriod: period, referralBindingEvidence: { ownerId: 1, customerId: 8, relationKey: old.relationKey, referredAt: old.earnedAt, evidenceReference: 'original-receipt', newCustomer: true, eligiblePeriod: period } };
    await expect(store.transaction(tx => tx.saveSource(qualified))).rejects.toThrow();
    expect(f.sources().size).toBe(0); expect(f.statements.some(q => q.sql.includes('INSERT INTO agent_reward_sources'))).toBe(false);
    const stage = await store.transaction(tx => tx.stage()); expect(stage).toMatchObject({ enabled: true, financialApproved: true, schemaVersion: 1, masterEnabled: false, withdrawalEnabled: true, leaderboardEntryEnabled: true, subscriptionReady: true });
  });
  it('low-level new withdrawal cannot insert under master OFF; original historical source updates remain unchanged', async () => {
    const f=fake('ready');f.settings().set('feature_config',{agentSubscriptionEnabled:false,agentSubscriptionFinancialStageApproved:true,agentSubscriptionSchemaVersion:1,agentWithdrawalEnabled:true,agentRewardsEnabled:true,agentRewardFinancialStageApproved:true,agentRewardsSchemaVersion:1});
    const store=createPostgresAgentRewardsStore(async()=>f.db),original=source();f.seedHistorical(original);
    await store.transaction(tx=>tx.saveSource(original));expect(f.sources().get(original.id)).toEqual(original);
    const accepted={id:'new-case',ownerId:1,revision:0,status:'RESERVED',pointQty:1000,grossMoneyCents:100000,safety:{},allocations:[{sourceId:original.id,pointQty:1000}]} as unknown as import('../shared/agentRewards').WithdrawalCase;
    await expect(store.transaction(tx=>tx.saveCase(accepted,null))).rejects.toThrow();expect(f.statements.some(q=>q.sql.includes('INSERT INTO agent_reward_cases'))).toBe(false);
  });
  it("null DB fails instead of balance 0", async () => {
    const s = createAgentRewardsService(
      createPostgresAgentRewardsStore(async () => null)
    );
    await expect(s.getMyStatus(admin)).rejects.toThrow("commit");
  });
  it("disabled and missing catalogs avoid absent new tables", async () => {
    for (const mode of ["disabled", "missing"] as const) {
      const f = fake(mode),
        service = createAgentRewardsService(
          createPostgresAgentRewardsStore(async () => f.db)
        );
      expect((await service.getMyStatus(admin)).balances).toBeNull();
      expect(
        f.statements.some(q =>
          /FROM agent_reward_|INSERT INTO agent_reward_/.test(q.sql)
        )
      ).toBe(false);
    }
  });
  it("config/receipt persistent commit resolves receipt after recreation without feature writer", async () => {
    const f = fake("disabled"),
      store = createPostgresAgentRewardsStore(async () => f.db);
    const config = defaultRewardConfig();
    const { revision: _, ...values } = config;
    const input = {
      operationKey: "synthetic-operation-config",
      expectedRevision: 0,
      config: values,
    };
    const first = await createAgentRewardsService(store).adminSaveConfig(
      admin,
      input
    );
    expect(f.committed()).toBe(true);
    const restored = createAgentRewardsService(store);
    expect(await restored.adminSaveConfig(admin, input)).toEqual(first);
    expect(
      (
        await restored.getOperationReceipt(admin, {
          operationKey: input.operationKey,
          kind: "CONFIG",
        })
      ).state
    ).toBe("CONFIRMED");
    const writes = f.statements.filter(q =>
      q.sql.includes("INSERT INTO system_settings")
    );
    expect(writes).toHaveLength(2);
    expect(writes.every(q => q.params[0] !== "feature_config")).toBe(true);
    expect(writes.every(q => !q.sql.includes(input.operationKey))).toBe(true);
  });
  it("commit or RETURNING failure never confirms persisted config", async () => {
    for (const f of [fake("disabled", true), fake("disabled", false, true)]) {
      const service = createAgentRewardsService(
        createPostgresAgentRewardsStore(async () => f.db)
      );
      const { revision: _, ...config } = defaultRewardConfig();
      await expect(
        service.adminSaveConfig(admin, {
          operationKey: "synthetic-operation-fail",
          expectedRevision: 0,
          config,
        })
      ).rejects.toThrow("commit");
      expect(f.committed()).toBe(false);
      expect(f.settings().has("agent_rewards_draft")).toBe(false);
    }
  });
  it("source persists and restores with parameterized relation, immutable qualification cannot upgrade", async () => {
    const f = fake("ready"),
      store = createPostgresAgentRewardsStore(async () => f.db),
      s = source();
    f.seedHistorical(s);
    await store.transaction(tx => tx.saveSource(s));
    const restored = createPostgresAgentRewardsStore(async () => f.db);
    expect(await restored.transaction(tx => tx.sources(1))).toEqual([s]);
    await expect(
      restored.transaction(tx =>
        tx.saveSource({
          ...s,
          eligibility: "ELIGIBLE_COMMISSION",
          eligiblePeriod: {
            purchaseId: 1,
            startAt: s.earnedAt,
            endAt: "2026-02-01T00:00:00.000Z",
          },
        })
      )
    ).rejects.toThrow();
    expect(
      f.statements
        .filter(q => q.sql.includes("INSERT INTO agent_reward_sources"))
        .every(q => !q.sql.includes(s.orderKey))
    ).toBe(true);
  });
  it("low-level source insertion refuses new ordinary/missing-binding points; no INSERT", async () => {
    const f = fake("ready"), store = createPostgresAgentRewardsStore(async () => f.db);
    await expect(store.transaction(tx => tx.saveSource(source()))).rejects.toThrow();
    expect(f.statements.some(q => q.sql.includes("INSERT INTO agent_reward_sources"))).toBe(false);
  });
  it("source guard rejects noninteger, double use, unsnapshotted eligible and negative source", () => {
    const s = source();
    expect(validateRewardSource(s)).toEqual(s);
    expect(() =>
      validateRewardSource({ ...s, pendingPointQty: 999.5 })
    ).toThrow();
    expect(() =>
      validateRewardSource({ ...s, availablePointQty: 1 })
    ).toThrow();
    expect(() =>
      validateRewardSource({ ...s, eligibility: "ELIGIBLE_COMMISSION" })
    ).toThrow();
    expect(() =>
      validateRewardSource({ ...s, netEarnedPointQty: -1 })
    ).toThrow();
  });
});
