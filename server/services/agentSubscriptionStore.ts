import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { TRPCError } from "@trpc/server";
import type { AgentSubscriptionStore, AgentSubscriptionTransaction, AgentActor, AgentOperationKind, StoredAgentReceipt } from "./agentSubscription";
import type { AgentConfigVersion, AgentPurchase, AgentPeriod } from "../../shared/agentSubscription";
import { parseAgentConfig, parseAgentStage } from "./agentSubscriptionRules";
import { createHash } from "node:crypto";
import { createAnnualPointsSql } from "./annualPointsSql";
import { enqueueAgentSubscriptionManagerNotification, enqueueAgentSubscriptionApprovalNotification } from "./agentSubscriptionNotifications";
import { createDefaultScheduledLineNotificationDispatcher } from "./scheduledLineNotificationDispatcher";

type DatabaseFactory = () => Promise<NodePgDatabase<any> | null>;
type Row = Record<string, unknown>;
function persistenceFailure(): never { throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "訂閱資料目前無法可靠保存，沒有確認成功；請保留原操作識別並查詢結果" }); }
function requireReturned(rows: Row[]): Row { if (rows.length !== 1) persistenceFailure(); return rows[0]; }
function configReceiptKey(actor: AgentActor, key: string): string {
  return `agent_subscription_receipt_${actor.id}_${createHash("sha256").update(key).digest("hex")}`;
}
function json(value: unknown): string { return JSON.stringify(value); }
function readJSON<T>(value: unknown): T { return (typeof value === "string" ? JSON.parse(value) : value) as T; }

/** Does not import startup/provider code and never auto-creates tables. All raw SQL is
 * parameterized. One draft namespace lock serializes config, receipts and member grants;
 * this intentionally favors safe correctness over high-volume throughput. */
export function createPostgresAgentSubscriptionStore(getDatabase: DatabaseFactory, dispatchProduced: (notificationIds: number[]) => Promise<unknown> = async notificationIds => {
  return createDefaultScheduledLineNotificationDispatcher(getDatabase)(Math.min(25, notificationIds.length), { notificationIds });
}): AgentSubscriptionStore {
  return {
    async transaction<T>(work: (tx: AgentSubscriptionTransaction) => Promise<T>): Promise<T> {
      const db = await getDatabase(); if (!db) persistenceFailure();
      const producedIds: number[] = [];
      const produced = (ids: number[]) => producedIds.push(...ids);
      let result: T;
      try {
        result = await db.transaction(async dbtx => {
          async function query(statement: ReturnType<typeof sql>): Promise<Row[]> { const result = await dbtx.execute(statement); return result.rows as Row[]; }
          // A different namespace from the existing mall/payment/claim locks.
          await query(sql`SELECT pg_advisory_xact_lock(170725, 1)`);
          async function setting(key: string): Promise<unknown> {
            const rows = await query(sql`SELECT value FROM system_settings WHERE "settingKey" = ${key} FOR SHARE`);
            return rows[0]?.value;
          }
          async function putSetting(key: string, value: unknown): Promise<void> {
            const row = requireReturned(await query(sql`INSERT INTO system_settings ("settingKey", value, category, "settingType", "updatedAt")
              VALUES (${key}, ${json(value)}::json, 'agent_subscription_draft', 'json', now())
              ON CONFLICT ("settingKey") DO UPDATE SET value = excluded.value, "updatedAt" = now() RETURNING value`));
            if (json(readJSON(row.value)) !== json(value)) persistenceFailure();
          }
          // Settings are locked before authentication/wallet/source locks. Never mutate financial flags.
          await setting("feature_config"); await setting("member_config");
          const annualPoints = createAnnualPointsSql(query, setting);
          let schemaChecked: boolean | undefined;
          const tx: AgentSubscriptionTransaction = {
            enqueueManagerNotification: payload => enqueueAgentSubscriptionManagerNotification({ execute: async statement => ({ rows: await query(statement) }) }, payload, produced),
            enqueueApprovalNotification: payload => enqueueAgentSubscriptionApprovalNotification({ execute: async statement => ({ rows: await query(statement) }) }, payload, produced),
            annualPointsProjection: annualPoints.project,
            reserveAnnualPoints: annualPoints.reserve,
            settleAnnualPoints: annualPoints.settle,
            async hasPendingAnnualPurchase(userId, excludeId) {
              const row = requireReturned(await query(sql`SELECT EXISTS(SELECT 1 FROM agent_subscription_purchases WHERE user_id = ${userId} AND (${excludeId ?? null}::integer IS NULL OR id <> ${excludeId ?? null}) AND snapshot->>'planCode' = 'YEARLY' AND status IN ('AWAITING_PROOF','SUBMITTED')) AS pending`));
              return row.pending === true;
            },
            async hasApprovedPeriod(userId) {
              const row = requireReturned(await query(sql`SELECT EXISTS(SELECT 1 FROM agent_subscription_periods p JOIN agent_subscription_purchases a ON a.id = p.purchase_id AND a.user_id = p.user_id
                WHERE p.user_id = ${userId} AND a.status = 'APPROVED' AND a.dto->>'status' = 'APPROVED' AND (a.dto->'period'->>'purchaseId')::integer = p.purchase_id
                AND (a.dto->'period'->>'startAt')::timestamptz = p.start_at AND (a.dto->'period'->>'endAt')::timestamptz = p.end_at
                AND EXISTS(SELECT 1 FROM agent_subscription_events e WHERE e.purchase_id = a.id AND e.user_id = a.user_id AND e.event_kind = 'APPROVED' AND e.actor_role = 'ADMIN')) AS approved`));
              return row.approved === true;
            },
            async pendingCounts() {
              const row = requireReturned(await query(sql`SELECT COUNT(*) FILTER (WHERE status = 'AWAITING_PROOF') AS applications, COUNT(*) FILTER (WHERE status = 'SUBMITTED') AS proofs FROM agent_subscription_purchases`));
              const applications = Number(row.applications), proofs = Number(row.proofs);
              if (![applications, proofs, applications + proofs].every(n => Number.isSafeInteger(n) && n >= 0)) persistenceFailure();
              return { applications, proofs, total: applications + proofs };
            },
            async authenticate(actor) {
              const row = (await query(sql`SELECT id, role, "isActive" FROM users WHERE id = ${actor.id} FOR SHARE`))[0];
              // Delegated staff permissions are NOT inferred from agent capability.
              // Initial router is deliberately admin-role-only, fail closed for unknown roles.
              if (!row || row.isActive !== true || actor.role === "ADMIN" && row.role !== "admin")
                throw new TRPCError({ code: "FORBIDDEN", message: "帳號狀態或訂閱管理權限已變更，請重新登入" });
            },
            async readStage() { return parseAgentStage(await setting("feature_config")); },
            async readConfig() { return parseAgentConfig(await setting("agent_subscription_draft")); },
            async writeConfig(config: AgentConfigVersion) { await putSetting("agent_subscription_draft", config); },
            async schemaReady() {
              if (schemaChecked !== undefined) return schemaChecked;
              // Existing settings + PostgreSQL catalogs only, even when new tables are absent.
              const stage = parseAgentStage(await setting("feature_config"));
              if (stage.schemaDeclaredVersion !== 1) return schemaChecked = false;
              const tables = requireReturned(await query(sql`SELECT
                to_regclass('agent_subscription_schema') AS marker,
                to_regclass('agent_subscription_purchases') AS purchases,
                to_regclass('agent_subscription_events') AS events,
                to_regclass('agent_subscription_periods') AS periods,
                to_regclass('agent_subscription_receipts') AS receipts`));
              if (Object.values(tables).some(v => v === null || v === undefined)) return schemaChecked = false;
              const marker = (await query(sql`SELECT version FROM agent_subscription_schema WHERE id = 1`))[0];
              return schemaChecked = marker?.version === 1;
            },
            async readReceipt(actor, kind, key) {
              if (kind === "CONFIG") { const value = await setting(configReceiptKey(actor, key)); return value ? readJSON<StoredAgentReceipt>(value) : null; }
              const row = (await query(sql`SELECT request_hash, result FROM agent_subscription_receipts WHERE actor_id = ${actor.id} AND actor_role = ${actor.role} AND operation_kind = ${kind} AND operation_key = ${key}`))[0];
              return row ? { requestHash: String(row.request_hash), result: readJSON(row.result) } : null;
            },
            async saveReceipt(actor, kind, key, receipt) {
              if (kind === "CONFIG") { await putSetting(configReceiptKey(actor, key), receipt); return; }
              const row = requireReturned(await query(sql`INSERT INTO agent_subscription_receipts (actor_id, actor_role, operation_kind, operation_key, request_hash, result)
                VALUES (${actor.id}, ${actor.role}, ${kind}, ${key}, ${receipt.requestHash}, ${json(receipt.result)}::jsonb) RETURNING request_hash, result`));
              // JSONB key ordering is not preserved; compare structure and hash independently.
              if (row.request_hash !== receipt.requestHash || stableJSON(row.result) !== stableJSON(receipt.result)) persistenceFailure();
            },
            async listPeriods(userId) {
              const rows = await query(sql`SELECT purchase_id, start_at, end_at FROM agent_subscription_periods WHERE user_id = ${userId} ORDER BY start_at, purchase_id`);
              return rows.map(row => ({ purchaseId: Number(row.purchase_id), startAt: timestampISO(row.start_at), endAt: timestampISO(row.end_at) }));
            },
            async getPurchase(id) {
              const row = (await query(sql`SELECT dto FROM agent_subscription_purchases WHERE id = ${id} FOR UPDATE`))[0];
              return row ? hydratePurchase(row.dto) : null;
            },
            async listPurchases(userId, input) {
              const rows = await query(sql`SELECT dto FROM agent_subscription_purchases WHERE
                (${userId}::integer IS NULL OR user_id = ${userId}) AND
                (${input.beforeId ?? null}::integer IS NULL OR id < ${input.beforeId ?? null}) AND
                (${input.status ?? null}::text IS NULL OR status = ${input.status ?? null}) ORDER BY id DESC LIMIT ${input.limit}`);
              return rows.map(row => hydratePurchase(row.dto));
            },
            async insertPurchase(userId, snapshot, now) {
              const row = requireReturned(await query(sql`INSERT INTO agent_subscription_purchases (user_id, revision, status, snapshot, dto)
                VALUES (${userId}, 0, 'AWAITING_PROOF', ${json(snapshot)}::jsonb, '{}'::jsonb) RETURNING id`));
              const p: AgentPurchase = { id: Number(row.id), userId, revision: 0, status: "AWAITING_PROOF", snapshot,
                createdAt: now, submittedAt: null, reviewedAt: null, proofEventId: null, customerReason: null, period: null };
              const written = requireReturned(await query(sql`UPDATE agent_subscription_purchases SET dto = ${json(p)}::jsonb WHERE id = ${p.id} RETURNING dto`));
              if (stableJSON(written.dto) !== stableJSON(p)) persistenceFailure();
              return hydratePurchase(written.dto);
            },
            async savePurchase(p, revision) {
              const row = requireReturned(await query(sql`UPDATE agent_subscription_purchases SET revision = ${p.revision}, status = ${p.status}, dto = ${json(p)}::jsonb,
                updated_at = now() WHERE id = ${p.id} AND user_id = ${p.userId} AND revision = ${revision} RETURNING dto`));
              if (stableJSON(row.dto) !== stableJSON(p)) persistenceFailure();
              return hydratePurchase(row.dto);
            },
            async assertPaymentProof(urlValue) {
              const configured = await setting("cloudinary_cloud_name");
              const cloud = typeof configured === "string" ? configured : "";
              let url: URL; try { url = new URL(urlValue); } catch { throw new TRPCError({ code: "BAD_REQUEST", message: "請使用系統上傳的轉帳憑證圖片" }); }
              const parts = url.pathname.split("/");
              if (!cloud || url.protocol !== "https:" || url.hostname !== "res.cloudinary.com" || url.port || url.username || url.password || decodeURIComponent(parts[1] ?? "") !== cloud || parts[2] !== "image" || parts[3] !== "upload" || !parts.slice(4).join("/"))
                throw new TRPCError({ code: "BAD_REQUEST", message: "請使用系統上傳的轉帳憑證圖片；這不代表實名已通過" });
              // Existing proof URL validation only; no fetch/provider call, no KYC claims.
            },
            async getCurrentProof(p) {
              if (p.status !== "SUBMITTED" || p.proofEventId === null) return null;
              const row = (await query(sql`SELECT detail, created_at, purchase_revision FROM agent_subscription_events
                WHERE id = ${p.proofEventId} AND purchase_id = ${p.id} AND user_id = ${p.userId} AND actor_id = ${p.userId}
                AND event_kind = 'SUBMITTED' AND purchase_revision = ${p.revision - 1} FOR SHARE`))[0];
              if (!row || Number(row.purchase_revision) !== p.revision - 1) return null;
              const detail = readJSON<{ proofRef?: { kind?: string; url?: string } }>(row.detail);
              if (detail?.proofRef?.kind !== "PAYMENT_IMAGE" || typeof detail.proofRef.url !== "string") return null;
              await tx.assertPaymentProof(detail.proofRef.url);
              return { purchaseId: p.id, ownerId: p.userId, purchaseRevision: p.revision, proofEventId: p.proofEventId,
                submittedAt: timestampISO(row.created_at), proofRef: { kind: "PAYMENT_IMAGE", url: detail.proofRef.url } };
            },
            async appendEvent(p, actor, kind, key, detail, now) {
              const row = requireReturned(await query(sql`INSERT INTO agent_subscription_events
                (purchase_id, user_id, actor_id, actor_role, event_kind, operation_key, purchase_revision, detail, created_at)
                VALUES (${p.id}, ${p.userId}, ${actor.id}, ${actor.role}, ${kind}, ${key}, ${p.revision}, ${json(detail)}::jsonb, ${now}::timestamptz) RETURNING id`));
              return Number(row.id);
            },
            async insertPeriod(period, userId) {
              const row = requireReturned(await query(sql`INSERT INTO agent_subscription_periods (purchase_id, user_id, start_at, end_at)
                VALUES (${period.purchaseId}, ${userId}, ${period.startAt}::timestamptz, ${period.endAt}::timestamptz) RETURNING purchase_id`));
              if (Number(row.purchase_id) !== period.purchaseId) persistenceFailure();
            },
          };
          return work(tx);
        });
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        // Missing tables, constraint failures or connection/commit uncertainty never produce success.
        persistenceFailure();
      }
      // This boundary is after db.transaction resolves (COMMIT), never inside it.
      // Reads and receipt/producer replay produce no IDs. Do not drain history,
      // recover UNKNOWN, or turn a notification error into a repeat financial write.
      if (producedIds.length) {
        try { await dispatchProduced(Array.from(new Set(producedIds)).slice(0, 25)); }
        catch { console.warn('[AgentSubscription LINE] Post-commit notification outcome unavailable; business receipt remains confirmed; no auto resend.'); }
      }
      return result;
    },
  };
}
function timestampISO(raw: unknown): string {
  const d = raw instanceof Date ? raw : new Date(String(raw));
  if (!Number.isFinite(d.getTime())) persistenceFailure();
  return d.toISOString();
}
function stableJSON(raw: unknown): string {
  function sort(v: unknown): unknown {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sort(x)]));
    return v;
  }
  return JSON.stringify(sort(readJSON(raw)));
}
function hydratePurchase(raw: unknown): AgentPurchase {
  const p = readJSON<AgentPurchase>(raw);
  if (!p || !Number.isSafeInteger(p.id) || p.id < 1 || !Number.isSafeInteger(p.userId) || !Number.isSafeInteger(p.revision) || p.revision < 0 ||
      !["AWAITING_PROOF", "SUBMITTED", "APPROVED", "REJECTED"].includes(p.status) || !p.snapshot || !Number.isSafeInteger(p.snapshot.moneyCents) || p.snapshot.moneyCents <= 0 ||
      ![1, 3, 12].includes(p.snapshot.months) || (p.status === "APPROVED") !== Boolean(p.period)) persistenceFailure();
  return p;
}
