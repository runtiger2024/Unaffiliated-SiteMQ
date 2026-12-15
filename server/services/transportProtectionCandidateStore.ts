import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { ProtectionCandidateActor, ProtectionCandidateState } from "../../shared/transportProtectionCandidate";
import { ProtectionDraftError } from "./transportProtectionDraft";
export interface ProtectionCandidateTransaction {
  authenticate(actor: ProtectionCandidateActor): Promise<void>;
  readState(): Promise<ProtectionCandidateState>;
  saveState(state: ProtectionCandidateState): Promise<void>;
  assertNoPendingBankBatch?(selectionId: string, caseId?: string): Promise<void>;
}
export interface ProtectionCandidateStore { transaction<T>(work: (tx: ProtectionCandidateTransaction) => Promise<T>): Promise<T> }
/** Single candidate aggregate, global advisory transaction lock. Caller already holding financial
 * locks must acquire this AFTER existing payment/shipment locks, never reverse their order.
 * Schema/flags are never created or changed here. Can join caller's existing PG transaction. */
export async function protectionCandidateTransaction(dbtx: Pick<NodePgDatabase<any>, "execute">): Promise<ProtectionCandidateTransaction> {
  const query = async (q: ReturnType<typeof sql>) => (await dbtx.execute(q)).rows as Record<string, unknown>[];
  await query(sql`SELECT pg_advisory_xact_lock(181025, 107)`);
  const catalog = (await query(sql`SELECT to_regclass('transport_protection_candidate_state') AS state`))[0];
  if (!catalog?.state) throw new ProtectionDraftError("PERSISTENCE_UNAVAILABLE", "保障草案資料結構未配置。");
  let revision: number | null = null;
  return {
    async authenticate(actor) {
      const row = (await query(sql`SELECT id, role, "isActive" FROM users WHERE id = ${actor.id} FOR SHARE`))[0];
      if (!row || row.isActive !== true || (row.role === "admin" ? "ADMIN" : "CUSTOMER") !== actor.role)
        throw new ProtectionDraftError("FORBIDDEN", "保障草案帳號權限已變更。");
    },
    async assertNoPendingBankBatch(selectionId, caseId) {
      // Original parent locks, when required, are already held before this candidate aggregate.
      // Compatibility: no operations schema means no operational batches can have been created.
      const ready = (await query(sql`SELECT to_regclass('transport_protection_operations_state') AS state`))[0];
      if (!ready?.state) return;
      await query(sql`SELECT pg_advisory_xact_lock(181025,114)`);
      const row = (await query(sql`SELECT dto FROM transport_protection_operations_state WHERE id=1 FOR UPDATE`))[0];
      if (!row) throw new ProtectionDraftError("PERSISTENCE_UNAVAILABLE", "保障營運保留狀態未初始化。");
      const state = typeof row.dto === "string" ? JSON.parse(row.dto) : row.dto as any;
      if (!Array.isArray(state.batches)) throw new ProtectionDraftError("SNAPSHOT_INVALID", "人工批次保留歷程不完整。");
      if (state.batches.some((b: any) => b.selectionId === selectionId && (!caseId || b.caseId === caseId) && ["PREPARED","UNKNOWN","CONFIRMED"].includes(b.state)))
        throw new ProtectionDraftError("CONFLICT", "原人工銀行批次未結或已補償，不能取消／改審放開已付主運費保留。");
    },
    async readState() {
      const row = (await query(sql`SELECT revision, dto FROM transport_protection_candidate_state WHERE id = 1 FOR UPDATE`))[0];
      if (!row || !Number.isSafeInteger(Number(row.revision))) throw new ProtectionDraftError("PERSISTENCE_UNAVAILABLE", "保障草案資料未初始化。");
      revision = Number(row.revision);
      const state = (typeof row.dto === "string" ? JSON.parse(row.dto) : row.dto) as ProtectionCandidateState;
      if (state.version !== 1 || ![state.policies,state.approvals,state.selections,state.cases,state.financialEvents,state.receipts].every(Array.isArray))
        throw new ProtectionDraftError("SNAPSHOT_INVALID", "保障草案歷程不完整。");
      return structuredClone(state);
    },
    async saveState(state) {
      if (revision === null) throw new ProtectionDraftError("CONFLICT", "請先鎖定讀取保障草案資料。");
      const row = (await query(sql`UPDATE transport_protection_candidate_state SET revision = revision + 1, dto = ${JSON.stringify(state)}::jsonb WHERE id = 1 AND revision = ${revision} RETURNING revision`))[0];
      if (!row || Number(row.revision) !== revision + 1) throw new ProtectionDraftError("CONFLICT", "保障草案交易版本衝突。");
      revision++;
    },
  };
}
export function createPostgresProtectionCandidateStore(getDb: () => Promise<NodePgDatabase<any> | null>): ProtectionCandidateStore {
  return { async transaction(work) {
    try {
      const db = await getDb(); if (!db) throw new ProtectionDraftError("PERSISTENCE_UNAVAILABLE", "保障草案資料庫未配置。");
      return await db.transaction(async tx => work(await protectionCandidateTransaction(tx)));
    } catch (error) {
      if (error instanceof ProtectionDraftError) throw error;
      throw new ProtectionDraftError("PERSISTENCE_UNAVAILABLE", "保障草案保存結果待確認，請查原操作，不得換識別重送。");
    }
  } };
}
