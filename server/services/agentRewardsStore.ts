import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { TRPCError } from "@trpc/server";
import { createHash } from "node:crypto";
import * as D from "../../shared/agentRewards";
import { qualifiedReferralPayment } from "./rewardReferralEligibility";
import type {
  AgentRewardsStore,
  AgentRewardsTransaction,
  RewardPreference,
  RewardStoredReceipt,
} from "./agentRewards";
type Row = Record<string, unknown>;
function fail(): never {
  throw new TRPCError({
    code: "SERVICE_UNAVAILABLE",
    message: "金融資料未確認可靠commit；保留原識別查收據，不重送、不重付",
  });
}
const parse = <T>(v: unknown): T =>
  (typeof v === "string" ? JSON.parse(v) : v) as T;
const json = (v: unknown) => JSON.stringify(v);
function canonical(v: unknown): string {
  const c = (x: unknown): unknown =>
    Array.isArray(x)
      ? x.map(c)
      : x && typeof x === "object"
        ? Object.fromEntries(
            Object.entries(x)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, v]) => [k, c(v)])
          )
        : x;
  return json(c(parse(v)));
}
function one(rows: Row[]): Row {
  if (rows.length !== 1) fail();
  return rows[0];
}
export function validateRewardSource(raw: unknown): D.RewardSource {
  const s = parse<D.RewardSource>(raw);
  if (
    !s ||
    !s.id ||
    !s.orderKey ||
    !s.paymentEventId ||
    !s.relationKey ||
    !s.customerKey ||
    !Number.isSafeInteger(s.ownerId) ||
    s.ownerId < 1 ||
    !["ELIGIBLE_COMMISSION", "CONSUME_ONLY"].includes(s.eligibility) ||
    (s.eligibility === "ELIGIBLE_COMMISSION") !== Boolean(s.eligiblePeriod)
  )
    fail();
  const numeric = [
    s.paidMainShippingMoneyCents,
    s.refundedMainShippingMoneyCents,
    s.issuedPointQty,
    s.netEarnedPointQty,
    s.reversedPointQty,
    s.recoveryDuePointQty,
    s.pendingPointQty,
    s.availablePointQty,
    s.reservedPointQty,
    s.consumedPointQty,
    s.paidPointQty,
    s.policyRevision,
    s.commissionBps,
    s.pointValueMoneyCents,
  ];
  if (
    numeric.some(n => !Number.isSafeInteger(n) || n < 0) ||
    !s.pointValueMoneyCents ||
    s.commissionBps > 10000 ||
    s.refundedMainShippingMoneyCents > s.paidMainShippingMoneyCents ||
    s.issuedPointQty !== s.netEarnedPointQty + s.reversedPointQty ||
    s.pendingPointQty +
      s.availablePointQty +
      s.reservedPointQty +
      s.consumedPointQty +
      s.paidPointQty !==
      s.netEarnedPointQty + s.recoveryDuePointQty
  )
    fail();
  if (
    ![
      s.earnedAt,
      ...(s.deliveredAt ? [s.deliveredAt] : []),
      ...(s.releasedAt ? [s.releasedAt] : []),
    ].every(v => Number.isFinite(Date.parse(v)))
  )
    fail();
  if (s.referralBindingEvidence) {
    const b = s.referralBindingEvidence;
    if (s.eligibility !== "ELIGIBLE_COMMISSION" || !s.eligiblePeriod || !qualifiedReferralPayment({
      eventId: s.paymentEventId, orderKey: s.orderKey, kind: "MAIN_SHIPPING_CONFIRMED",
      occurredAt: s.earnedAt, paidMainShippingMoneyCents: s.paidMainShippingMoneyCents,
      subscriptionEvidenceReliable: true,
      directInvitation: { ownerId: s.ownerId, customerId: b.customerId, customerKey: s.customerKey,
        customerMask: s.customerMask, transactionMask: s.transactionMask, relationKey: s.relationKey, bindingEvidence: b },
    }, [b.eligiblePeriod, s.eligiblePeriod], b.referredAt)) fail();
  }
  return s;
}
function immutable(s: D.RewardSource) {
  return {
    id: s.id,
    ownerId: s.ownerId,
    customerKey: s.customerKey,
    customerMask: s.customerMask,
    transactionMask: s.transactionMask,
    relationKey: s.relationKey,
    orderKey: s.orderKey,
    paymentEventId: s.paymentEventId,
    earnedAt: s.earnedAt,
    eligiblePeriod: s.eligiblePeriod,
    eligibility: s.eligibility,
    ...(s.referralBindingEvidence === undefined ? {} : { referralBindingEvidence: s.referralBindingEvidence }),
    policyRevision: s.policyRevision,
    commissionBps: s.commissionBps,
    pointValueMoneyCents: s.pointValueMoneyCents,
    paidMainShippingMoneyCents: s.paidMainShippingMoneyCents,
    issuedPointQty: s.issuedPointQty,
    observationMs: s.observationMs,
  };
}
function caseValue(raw: unknown): D.WithdrawalCase {
  const c = parse<D.WithdrawalCase>(raw);
  if (
    !c ||
    !c.id ||
    !Number.isSafeInteger(c.ownerId) ||
    c.ownerId < 1 ||
    !Number.isSafeInteger(c.revision) ||
    c.revision < 0 ||
    !Number.isSafeInteger(c.pointQty) ||
    c.pointQty < 1 ||
    !Number.isSafeInteger(c.grossMoneyCents) ||
    !c.safety ||
    !["RESERVED", "APPROVED", "RETURNED", "HOLD", "UNKNOWN", "PAID"].includes(
      c.status
    ) ||
    c.allocations.reduce((n, a) => n + a.pointQty, 0) !== c.pointQty
  )
    fail();
  return c;
}
/** Reuses the subscription namespace lock so backfilled authoritative event-time eligibility
 * cannot race a period grant. Tables never auto-created; all operations parameterized. */
export function createPostgresAgentRewardsStore(
  getDatabase: () => Promise<NodePgDatabase<any> | null>
): AgentRewardsStore {
  return {
    async transaction<T>(
      work: (tx: AgentRewardsTransaction) => Promise<T>
    ): Promise<T> {
      const db = await getDatabase();
      if (!db) fail();
      try {
        return await db.transaction(async dbtx => {
          const q = async (statement: ReturnType<typeof sql>): Promise<Row[]> =>
            (await dbtx.execute(statement)).rows as Row[];
          await q(sql`SELECT pg_advisory_xact_lock(170725, 1)`);
          const setting = async (key: string): Promise<unknown> =>
            (
              await q(
                sql`SELECT value FROM system_settings WHERE "settingKey" = ${key} FOR SHARE`
              )
            )[0]?.value;
          const put = async (key: string, value: unknown) => {
            const r = one(
              await q(
                sql`INSERT INTO system_settings ("settingKey", value, category, "settingType", "updatedAt") VALUES (${key}, ${json(value)}::json, 'agent_rewards_draft', 'json', now()) ON CONFLICT ("settingKey") DO UPDATE SET value = excluded.value, "updatedAt" = now() RETURNING value`
              )
            );
            if (canonical(r.value) !== canonical(value)) fail();
          };
          const configReceipt = (a: D.RewardActor, k: string) =>
            `agent_rewards_receipt_${a.id}_${createHash("sha256").update(k).digest("hex")}`;
          let checked: boolean | undefined;
          const tx: AgentRewardsTransaction = {
            async authenticate(a) {
              const r = (
                await q(
                  sql`SELECT id, role, "isActive" FROM users WHERE id = ${a.id} FOR SHARE`
                )
              )[0];
              if (
                !r ||
                r.isActive !== true ||
                (a.role === "ADMIN" && r.role !== "admin")
              )
                throw new TRPCError({
                  code: "FORBIDDEN",
                  message: "帳號狀態或管理權限已改變",
                });
            },
            async stage() {
              const v =
                parse<Record<string, unknown>>(
                  await setting("feature_config")
                ) ?? {};
              return {
                enabled: v.agentRewardsEnabled === true,
                financialApproved: v.agentRewardFinancialStageApproved === true,
                schemaVersion: v.agentRewardsSchemaVersion === 1 ? 1 : 0,
                masterEnabled: v.agentSubscriptionEnabled === true,
                withdrawalEnabled: v.agentWithdrawalEnabled === true,
                leaderboardEntryEnabled: v.agentLeaderboardEnabled === true,
                subscriptionReady: v.agentSubscriptionFinancialStageApproved === true && v.agentSubscriptionSchemaVersion === 1,
              };
            },
            async schemaReady() {
              if (checked !== undefined) return checked;
              if ((await tx.stage()).schemaVersion !== 1)
                return (checked = false);
              const r = one(
                await q(
                  sql`SELECT to_regclass('agent_rewards_schema') AS marker, to_regclass('agent_reward_sources') AS sources, to_regclass('agent_reward_ledger') AS ledger, to_regclass('agent_reward_cases') AS cases, to_regclass('agent_reward_receipts') AS receipts, to_regclass('agent_reward_preferences') AS preferences, to_regclass('agent_reward_bank_references') AS bankrefs, to_regclass('agent_reward_batches') AS batches, to_regclass('agent_subscription_periods') AS periods, to_regclass('agent_reward_consumptions') AS consumptions`
                )
              );
              if (Object.values(r).some(v => v === null || v === undefined))
                return (checked = false);
              const marker = (
                await q(
                  sql`SELECT version FROM agent_rewards_schema WHERE id = 1`
                )
              )[0];
              return (checked = marker?.version === 1);
            },
            async config() {
              const raw = await setting("agent_rewards_draft");
              if (raw === undefined || raw === null)
                return D.defaultRewardConfig();
              const p = D.rewardConfigSchema.safeParse(parse(raw));
              if (!p.success)
                throw new TRPCError({
                  code: "PRECONDITION_FAILED",
                  message: "金融草稿配置不完整",
                });
              return p.data;
            },
            async saveConfig(c) {
              await put("agent_rewards_draft", D.rewardConfigSchema.parse(c));
            },
            async periods(owner) {
              return (
                await q(
                  sql`SELECT purchase_id, start_at, end_at FROM agent_subscription_periods WHERE user_id = ${owner} ORDER BY start_at, purchase_id`
                )
              ).map(r => ({
                purchaseId: Number(r.purchase_id),
                startAt: new Date(r.start_at as string).toISOString(),
                endAt: new Date(r.end_at as string).toISOString(),
              }));
            },
            async sources(owner) {
              return (
                await q(
                  sql`SELECT dto FROM agent_reward_sources WHERE (${owner}::integer IS NULL OR owner_id = ${owner}) ORDER BY id FOR UPDATE`
                )
              ).map(r => validateRewardSource(r.dto));
            },
            async saveSource(source) {
              const s = validateRewardSource(source);
              const existing = (
                await q(
                  sql`SELECT dto FROM agent_reward_sources WHERE id = ${s.id} FOR UPDATE`
                )
              )[0];
              if (existing) {
                const prior = validateRewardSource(existing.dto);
                if (
                  canonical(immutable(prior)) !== canonical(immutable(s)) ||
                  s.refundedMainShippingMoneyCents <
                    prior.refundedMainShippingMoneyCents ||
                  s.reversedPointQty < prior.reversedPointQty ||
                  s.netEarnedPointQty > prior.netEarnedPointQty ||
                  (prior.releasedAt && s.releasedAt !== prior.releasedAt)
                )
                  fail();
                const r = one(
                  await q(
                    sql`UPDATE agent_reward_sources SET dto = ${json(s)}::jsonb WHERE id = ${s.id} AND owner_id = ${s.ownerId} RETURNING dto`
                  )
                );
                if (canonical(r.dto) !== canonical(s)) fail();
              } else {
                if (s.eligibility !== "ELIGIBLE_COMMISSION" || !s.referralBindingEvidence) fail();
                const stage = await tx.stage();
                if (!stage.masterEnabled || !stage.subscriptionReady || !stage.enabled || !stage.financialApproved || !(await tx.schemaReady())) fail();
                const r = one(
                  await q(
                    sql`INSERT INTO agent_reward_sources (id, owner_id, order_key, payment_event_id, eligibility, earned_at, dto) VALUES (${s.id}, ${s.ownerId}, ${s.orderKey}, ${s.paymentEventId}, ${s.eligibility}, ${s.earnedAt}::timestamptz, ${json(s)}::jsonb) RETURNING dto`
                  )
                );
                if (canonical(r.dto) !== canonical(s)) fail();
              }
            },
            async appendLedger(e) {
              const r = one(
                await q(
                  sql`INSERT INTO agent_reward_ledger (id, source_id, owner_id, kind, point_qty, event_ref, occurred_at) VALUES (${e.id}, ${e.sourceId}, ${e.ownerId}, ${e.kind}, ${e.pointQty}, ${e.eventRef}, ${e.at}::timestamptz) RETURNING id`
                )
              );
              if (r.id !== e.id) fail();
            },
            async cases(owner) {
              return (
                await q(
                  sql`SELECT dto FROM agent_reward_cases WHERE (${owner}::integer IS NULL OR owner_id = ${owner}) ORDER BY id FOR UPDATE`
                )
              ).map(r => caseValue(r.dto));
            },
            async saveCase(c, rev) {
              caseValue(c);
              if (rev === null) {
                const stage = await tx.stage();
                if (!stage.masterEnabled || !stage.subscriptionReady || !stage.withdrawalEnabled || !stage.enabled || !stage.financialApproved || !(await tx.schemaReady())) fail();
                const r = one(
                  await q(
                    sql`INSERT INTO agent_reward_cases (id, owner_id, revision, status, dto) VALUES (${c.id}, ${c.ownerId}, ${c.revision}, ${c.status}, ${json(c)}::jsonb) RETURNING dto`
                  )
                );
                if (canonical(r.dto) !== canonical(c)) fail();
              } else {
                if (c.revision !== rev + 1) fail();
                const r = one(
                  await q(
                    sql`UPDATE agent_reward_cases SET revision = ${c.revision}, status = ${c.status}, dto = ${json(c)}::jsonb WHERE id = ${c.id} AND owner_id = ${c.ownerId} AND revision = ${rev} RETURNING dto`
                  )
                );
                if (canonical(r.dto) !== canonical(c)) fail();
              }
            },
            async preferences() {
              return (
                await q(
                  sql`SELECT dto FROM agent_reward_preferences ORDER BY owner_id`
                )
              ).map(r => parse<RewardPreference>(r.dto));
            },
            async savePreference(p) {
              const r = one(
                await q(
                  sql`INSERT INTO agent_reward_preferences (owner_id, agent_key, dto) VALUES (${p.ownerId}, ${p.agentKey}, ${json(p)}::jsonb) ON CONFLICT (owner_id) DO UPDATE SET dto = excluded.dto WHERE agent_reward_preferences.agent_key = excluded.agent_key RETURNING dto`
                )
              );
              if (canonical(r.dto) !== canonical(p)) fail();
            },
            async receipt(a, kind, key) {
              if (kind === "CONFIG") {
                const raw = await setting(configReceipt(a, key));
                return raw ? parse<RewardStoredReceipt>(raw) : null;
              }
              const r = (
                await q(
                  sql`SELECT request_hash, result FROM agent_reward_receipts WHERE actor_id = ${a.id} AND actor_role = ${a.role} AND operation_kind = ${kind} AND operation_key = ${key}`
                )
              )[0];
              return r
                ? { hash: String(r.request_hash), result: parse(r.result) }
                : null;
            },
            async saveReceipt(a, kind, key, value) {
              if (kind === "CONFIG") {
                await put(configReceipt(a, key), value);
                return;
              }
              const r = one(
                await q(
                  sql`INSERT INTO agent_reward_receipts (actor_id, actor_role, operation_kind, operation_key, request_hash, result) VALUES (${a.id}, ${a.role}, ${kind}, ${key}, ${value.hash}, ${json(value.result)}::jsonb) RETURNING request_hash, result`
                )
              );
              if (
                r.request_hash !== value.hash ||
                canonical(r.result) !== canonical(value.result)
              )
                fail();
            },
            async reserveBankReference(reference, caseId, artifactId) {
              const r = one(
                await q(
                  sql`INSERT INTO agent_reward_bank_references (bank_reference, case_id, artifact_id) VALUES (${reference}, ${caseId}, ${artifactId}) ON CONFLICT (bank_reference) DO UPDATE SET artifact_id = excluded.artifact_id WHERE agent_reward_bank_references.case_id = excluded.case_id RETURNING case_id`
                )
              );
              if (r.case_id !== caseId) fail();
            },
            async reserveShippingConsumption(orderKey, ownerId, pointQty) {
              const r = one(await q(sql`INSERT INTO agent_reward_consumptions(order_key, owner_id, point_qty) VALUES (${orderKey}, ${ownerId}, ${pointQty}) RETURNING order_key`)); if (r.order_key !== orderKey) fail();
            },
            async saveBatch(b, actorId, at) {
              const r = one(
                await q(
                  sql`INSERT INTO agent_reward_batches (id, actor_id, dto, created_at) VALUES (${b.batchId}, ${actorId}, ${json(b)}::jsonb, ${at}::timestamptz) RETURNING dto`
                )
              );
              if (canonical(r.dto) !== canonical(b)) fail();
            },
          };
          return work(tx);
        });
      } catch (e) {
        if (e instanceof TRPCError) throw e;
        fail();
      }
    },
  };
}
