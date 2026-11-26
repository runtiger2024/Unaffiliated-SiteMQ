import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { ProtectionActor, ProtectionDraftConfig, ProtectionDraftCase, ProtectionDraftCaseEvent, ProtectionSavedPreview, ProtectionMutationReceipt, ProtectionOperationKind } from "../../shared/transportProtectionDraft";
import { ProtectionDraftError, validateProtectionDraft, validateProtectionPreview } from "./transportProtectionDraft";
export interface ProtectionStoredReceipt { requestHash: string; result: ProtectionMutationReceipt }
export interface ProtectionDraftTransaction {
  authenticate(actor: ProtectionActor): Promise<void>; schemaReady(): Promise<boolean>;
  readConfig(): Promise<ProtectionDraftConfig | null>; writeConfig(config: ProtectionDraftConfig): Promise<void>;
  getCase(id: string): Promise<ProtectionDraftCase | null>; listCases(ownerId: number | null, limit: number, beforeId?: string): Promise<ProtectionDraftCase[]>;
  insertCase(value: ProtectionDraftCase): Promise<void>; saveCase(value: ProtectionDraftCase, expectedRevision: number): Promise<void>;
  appendEvent(event: ProtectionDraftCaseEvent): Promise<void>;
  getPreview(id: string): Promise<ProtectionSavedPreview | null>; insertPreview(value: ProtectionSavedPreview): Promise<void>;
  readReceipt(actor: ProtectionActor, kind: ProtectionOperationKind, key: string): Promise<ProtectionStoredReceipt | null>;
  saveReceipt(actor: ProtectionActor, kind: ProtectionOperationKind, key: string, value: ProtectionStoredReceipt): Promise<void>;
}
export interface ProtectionDraftStore { transaction<T>(work: (tx: ProtectionDraftTransaction) => Promise<T>): Promise<T> }
function unavailable(): never { throw new ProtectionDraftError("PERSISTENCE_UNAVAILABLE", "草案保存結果無法確認，請保留原操作識別並查詢收據，勿重新送出。"); }
function read<T>(value: unknown): T { return (typeof value === "string" ? JSON.parse(value) : value) as T; }
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.entries(v).sort(([a],[b]) => a.localeCompare(b)).map(([k,x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(",")}}`;
  return JSON.stringify(v);
}
/** Lazy injected DB only. No startup, schema apply, feature writes, provider calls or checkout imports. */
export function createPostgresProtectionDraftStore(getDb: () => Promise<NodePgDatabase<any> | null>): ProtectionDraftStore {
  return { async transaction(work) {
    try {
      const db = await getDb(); if (!db) unavailable();
      return await db.transaction(async dbtx => {
        async function query(q: ReturnType<typeof sql>) { return (await dbtx.execute(q)).rows as Record<string, unknown>[]; }
        async function written(q: ReturnType<typeof sql>, dto: unknown) {
          const rows = await query(q); if (rows.length !== 1 || canonical(read(rows[0].dto)) !== canonical(dto)) unavailable();
        }
        await query(sql`SELECT pg_advisory_xact_lock(181025, 7)`);
        const tx: ProtectionDraftTransaction = {
          async authenticate(actor) {
            const row = (await query(sql`SELECT id, role, "isActive" FROM users WHERE id = ${actor.id} FOR SHARE`))[0];
            if (!row || row.isActive !== true || (row.role === 'admin' ? 'ADMIN' : 'CUSTOMER') !== actor.role)
              throw new ProtectionDraftError("FORBIDDEN", "帳號狀態或草案管理權限已變更。");
          },
          async schemaReady() {
            const setting = (await query(sql`SELECT value FROM system_settings WHERE "settingKey" = 'feature_config' FOR SHARE`))[0];
            const flags = setting ? read<Record<string, unknown>>(setting.value) : null;
            if (!flags || flags.transportProtectionDraftSchemaVersion !== 1) return false;
            const catalog = (await query(sql`SELECT to_regclass('transport_protection_draft_schema') AS marker,
              to_regclass('transport_protection_draft_configs') AS configs, to_regclass('transport_protection_draft_terms') AS terms,
              to_regclass('transport_protection_draft_rates') AS rates, to_regclass('transport_protection_draft_previews') AS previews,
              to_regclass('transport_protection_draft_cases') AS cases, to_regclass('transport_protection_draft_events') AS events,
              to_regclass('transport_protection_draft_receipts') AS receipts`))[0];
            if (!catalog || Object.values(catalog).some(x => x == null)) return false;
            return (await query(sql`SELECT version FROM transport_protection_draft_schema WHERE id = 1`))[0]?.version === 1;
          },
          async readConfig() {
            const row = (await query(sql`SELECT dto FROM transport_protection_draft_configs ORDER BY revision DESC LIMIT 1`))[0];
            return row ? validateProtectionDraft(read(row.dto)) : null;
          },
          async writeConfig(config) {
            const terms = { termsVersion: config.termsVersion, termsText: config.termsText };
            const rate = { rateVersion: config.rateVersion, rateBps: config.rateBps, minimumFeeCents: config.minimumFeeCents,
              maximumFeeCents: config.maximumFeeCents, maximumLossCents: config.maximumLossCents };
            await query(sql`INSERT INTO transport_protection_draft_terms (version, dto) VALUES (${config.termsVersion}, ${JSON.stringify(terms)}::jsonb) ON CONFLICT DO NOTHING`);
            await query(sql`INSERT INTO transport_protection_draft_rates (version, dto) VALUES (${config.rateVersion}, ${JSON.stringify(rate)}::jsonb) ON CONFLICT DO NOTHING`);
            const t = (await query(sql`SELECT dto FROM transport_protection_draft_terms WHERE version = ${config.termsVersion}`))[0];
            const r = (await query(sql`SELECT dto FROM transport_protection_draft_rates WHERE version = ${config.rateVersion}`))[0];
            if (!t || !r || canonical(read(t.dto)) !== canonical(terms) || canonical(read(r.dto)) !== canonical(rate))
              throw new ProtectionDraftError("CONFLICT", "歷史費率或條款版本不可重用為不同內容。");
            await written(sql`INSERT INTO transport_protection_draft_configs (revision, dto) VALUES (${config.revision}, ${JSON.stringify(config)}::jsonb) RETURNING dto`, config);
          },
          async getCase(id) { const row = (await query(sql`SELECT dto FROM transport_protection_draft_cases WHERE id = ${id} FOR UPDATE`))[0]; return row ? read<ProtectionDraftCase>(row.dto) : null; },
          async listCases(ownerId, limit, beforeId) {
            return (await query(sql`SELECT dto FROM transport_protection_draft_cases WHERE (${ownerId}::integer IS NULL OR owner_id = ${ownerId})
              AND (${beforeId ?? null}::text IS NULL OR id < ${beforeId ?? null}) ORDER BY id DESC LIMIT ${limit}`)).map(r => read<ProtectionDraftCase>(r.dto));
          },
          async insertCase(c) { await written(sql`INSERT INTO transport_protection_draft_cases (id, owner_id, revision, dto)
            VALUES (${c.id}, ${c.ownerId}, ${c.revision}, ${JSON.stringify(c)}::jsonb) RETURNING dto`, c); },
          async saveCase(c, revision) { await written(sql`UPDATE transport_protection_draft_cases SET revision = ${c.revision}, dto = ${JSON.stringify(c)}::jsonb
            WHERE id = ${c.id} AND owner_id = ${c.ownerId} AND revision = ${revision} RETURNING dto`, c); },
          async appendEvent(e) { await written(sql`INSERT INTO transport_protection_draft_events (id, case_id, revision, dto)
            VALUES (${e.id}, ${e.caseId}, ${e.revision}, ${JSON.stringify(e)}::jsonb) RETURNING dto`, e); },
          async getPreview(id) { const row = (await query(sql`SELECT dto FROM transport_protection_draft_previews WHERE id = ${id}`))[0];
            if (!row) return null; const p = read<ProtectionSavedPreview>(row.dto); validateProtectionPreview(p.preview); return p; },
          async insertPreview(p) { await written(sql`INSERT INTO transport_protection_draft_previews (id, owner_id, dto)
            VALUES (${p.id}, ${p.ownerId}, ${JSON.stringify(p)}::jsonb) RETURNING dto`, p); },
          async readReceipt(actor, kind, key) { const row = (await query(sql`SELECT request_hash, dto FROM transport_protection_draft_receipts
            WHERE actor_id = ${actor.id} AND actor_role = ${actor.role} AND kind = ${kind} AND operation_key = ${key}`))[0];
            return row ? { requestHash: String(row.request_hash), result: read(row.dto) } : null; },
          async saveReceipt(actor, kind, key, receipt) { await written(sql`INSERT INTO transport_protection_draft_receipts
            (actor_id, actor_role, kind, operation_key, request_hash, dto) VALUES (${actor.id}, ${actor.role}, ${kind}, ${key}, ${receipt.requestHash}, ${JSON.stringify(receipt.result)}::jsonb) RETURNING dto`, receipt.result); },
        };
        return work(tx);
      }); // CONFIRMED is returned only after this transaction's commit resolves.
    } catch (error) { if (error instanceof ProtectionDraftError) throw error; unavailable(); }
  } };
}
