import { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";

type Row = Record<string, unknown>;
interface MemoryBoundary {
  rows: Record<string, Row[]>;
  calls: string[];
  active: boolean;
  mutation(name: string, apply: () => Row[]): { returning(projection?: Row): Promise<Row[]> };
}
const dialect = new PgDialect();

/** Test-only raw-SQL boundary for the original referral junction. This is not
 * PostgreSQL. Exact known queries read/write the same rollback snapshot; no
 * blanket empty result, funding stub, reward stub or unknown-SQL fallback. */
export async function executeSeaFinancialMemoryQuery(memory: MemoryBoundary, query: SQL): Promise<{ rows: Row[] }> {
  if (!memory.active) throw new Error("MOCK_EXECUTE_OUTSIDE_TRANSACTION");
  const q = dialect.sqlToQuery(query);
  const text = q.sql.replace(/\s+/g, " ").trim();
  const read = (name: string, predicate: (row: Row) => boolean, projection?: (row: Row) => Row) => {
    if (!Object.hasOwn(memory.rows, name)) throw new Error(`UNSUPPORTED_TABLE:${name}`);
    memory.calls.push(`read:${name}`);
    const rows = memory.rows[name].filter(predicate);
    return { rows: structuredClone(projection ? rows.map(projection) : rows) };
  };
  if (text === "SELECT to_regclass('piggy_coin_policy') AS p,to_regclass('piggy_coin_bindings') AS b") {
    // This legacy memory fixture has no installed coin policy/binding tables.
    // Exact catalog query only; unknown SQL still throws. Not a PG connection.
    memory.calls.push("catalog:piggy_coin_policy:absent");
    return { rows: [{ p: null, b: null }] };
  }
  if (text === "SELECT pg_advisory_xact_lock(170725,1)") {
    memory.calls.push("lock:referral_reward:advisory");
    return { rows: [{ pg_advisory_xact_lock: null }] };
  }
  if (text === 'SELECT "referrerId" FROM users WHERE id=$1 FOR SHARE') {
    memory.calls.push("lock:users:share");
    return read("users", row => row.id === q.params[0], row => ({ referrerId: row.referrerId ?? null }));
  }
  if (text === 'SELECT "userId",metadata,action FROM shipment_status_events WHERE "shipmentId"=$1 AND "dedupeKey"=$2 FOR UPDATE') {
    memory.calls.push("lock:shipment_status_events:update");
    return read("shipment_status_events", row => row.shipmentId === q.params[0] && row.dedupeKey === q.params[1], row => ({ userId: row.userId, metadata: row.metadata, action: row.action }));
  }
  if (text === 'SELECT * FROM payments WHERE id=$1 AND "relatedId"=$2 AND "relatedType"=\'shipment\' FOR UPDATE') {
    memory.calls.push("lock:payments:update");
    return read("payments", row => row.id === q.params[0] && row.relatedId === q.params[1] && row.relatedType === "shipment");
  }
  if (text === 'SELECT * FROM payment_proof_events WHERE id=$1 AND "shipmentId"=$2 FOR SHARE') {
    memory.calls.push("lock:payment_proof_events:share");
    return read("payment_proof_events", row => row.id === q.params[0] && row.shipmentId === q.params[1]);
  }
  if (text === 'SELECT "settingKey" AS key,value FROM public.system_settings WHERE "settingKey" IN (\'member_config\',\'feature_config\',\'agent_rewards_draft\') ORDER BY id FOR SHARE') {
    memory.calls.push("lock:system_settings:share");
    return read("system_settings", row => ["member_config", "feature_config", "agent_rewards_draft"].includes(String(row.key)), row => ({ key: row.key, value: row.value }));
  }
  if (text === "SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.users') AND attname='ordinaryReferralBindingSnapshot' AND atttypid='jsonb'::regtype AND NOT attisdropped) AS ordinary_binding_column") {
    // The offline fixture has no separately installed/authorized optional column.
    memory.calls.push("catalog:ordinary_referral_binding:absent");
    return { rows: [{ ordinary_binding_column: false }] };
  }
  if (text === 'INSERT INTO shipment_status_events("shipmentId","userId","previousStatus",status,source,"actorUserId",action,"dedupeKey","shipmentRevision","createdAt",metadata) VALUES($1,$2,$3,$4,\'referral_reward\',$5,$6,$7,$8,$9,$10::json) RETURNING id,"shipmentId","userId",action,"dedupeKey",metadata') {
    const rows = await memory.mutation("shipment_status_events", () => {
      const id = Math.max(0, ...memory.rows.shipment_status_events.map(row => Number(row.id))) + 1;
      const row: Row = { id, shipmentId: q.params[0], userId: q.params[1], previousStatus: q.params[2], status: q.params[3], source: "referral_reward", actorUserId: q.params[4], action: q.params[5], dedupeKey: q.params[6], shipmentRevision: q.params[7], createdAt: q.params[8], metadata: JSON.parse(String(q.params[9])) };
      memory.rows.shipment_status_events.push(row);
      return [row];
    }).returning();
    return { rows };
  }
  throw new Error(`UNSUPPORTED_EXECUTE_SQL:${text}`);
}
