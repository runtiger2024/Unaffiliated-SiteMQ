import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
// Dedicated test-only helper; accepts the original pg Pool without a new dependency.
type Pool = { query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };

const DDL_SHA = "66179cfed976db454ec045e7166edc03f83a422d81b2cb5e726922eea251d2d2";
const parentNames = ["users", "wallets", "shipments", "payments", "transactions"];
export type CashNoneFixture05 = { parents: string[]; cash: boolean; rejectFunction: boolean };
export function cashNoneFixture05State(): CashNoneFixture05 { return { parents: [], cash: false, rejectFunction: false }; }
function exactTable(sql: string, table: string): string {
  const match = sql.match(new RegExp(`CREATE TABLE "${table}" \\([\\s\\S]*?\\n\\);`));
  if (!match) throw new Error(`CASH_FIXTURE_05_EXACT_PARENT_DDL_MISSING:${table}`);
  return match[0].replace(`CREATE TABLE "${table}"`, `CREATE TABLE public."${table}"`);
}
export async function installCashNoneFixture05(pool: Pool, schema: string, state: CashNoneFixture05) {
  // Called only AFTER the original hard-coded loopback/PG17 admission.
  const existing = await pool.query("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1::text[])", [[...parentNames, "cash_wallet_operations"]]);
  if (existing.rows.length) throw new Error("CASH_FIXTURE_05_PUBLIC_OBJECT_COLLISION:" + existing.rows.map(r => r.relname).join(","));
  const functions = await pool.query("SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND proname=ANY($1::text[])", [["cash_wallet_operations_immutable", "warehouse_status_cash_none_05_reject"]]);
  if (functions.rows.length) throw new Error("CASH_FIXTURE_05_PUBLIC_FUNCTION_COLLISION");
  const ddl = readFileSync(new URL("./cash-wallet-public-qualified-20261211.sql", import.meta.url), "utf8");
  if (createHash("sha256").update(ddl).digest("hex") !== DDL_SHA) throw new Error("CASH_FIXTURE_05_DDL_SHA_MISMATCH");
  const original = readFileSync(new URL("./warehouse-status-synthetic.sql", import.meta.url), "utf8");
  const generated = readFileSync(new URL("../../drizzle/0000_polite_captain_stacy.sql", import.meta.url), "utf8");
  // Full original parent definitions, NOT guessed id-only tables or FK-free DDL.
  for (const name of parentNames) {
    await pool.query(exactTable(["wallets", "transactions"].includes(name) ? generated : original, name));
    state.parents.push(name);
  }
  await pool.query('ALTER TABLE public.users ADD COLUMN "invoiceEmail" varchar(320)');
  await pool.query('ALTER TABLE public.shipments ADD CONSTRAINT price_qa_completed_by_fk FOREIGN KEY ("completedBy") REFERENCES public.users(id) ON DELETE RESTRICT');
  for (const line of generated.split("\n").filter(line => /^CREATE INDEX "transactions_/.test(line))) {
    await pool.query(line.replace('ON "transactions"', 'ON public."transactions"'));
  }
  await pool.query(ddl); state.cash = true;
  await pool.query("CREATE FUNCTION public.warehouse_status_cash_none_05_reject() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN RAISE EXCEPTION 'CASH_FIXTURE_NONE_WRITES_FORBIDDEN' USING ERRCODE='55000'; END $$");
  state.rejectFunction = true;
  await pool.query("CREATE TRIGGER warehouse_status_cash_none_05_no_insert BEFORE INSERT ON public.cash_wallet_operations FOR EACH ROW EXECUTE FUNCTION public.warehouse_status_cash_none_05_reject()");
  await pool.query(`SET search_path="${schema}",public`);
}
export async function cashNoneFixture05Rows(pool: Pool) {
  const result: Record<string, unknown[]> = {};
  for (const table of [...parentNames, "cash_wallet_operations"]) result[table] = (await pool.query(`SELECT * FROM public."${table}" ORDER BY id`)).rows;
  return result;
}
export async function removeCashNoneFixture05(pool: Pool, state: CashNoneFixture05) {
  if (state.cash) {
    await pool.query("DROP TABLE public.cash_wallet_operations");
    await pool.query("DROP FUNCTION public.cash_wallet_operations_immutable()");
  }
  if (state.rejectFunction) await pool.query("DROP FUNCTION public.warehouse_status_cash_none_05_reject()");
  // No CASCADE: fail rather than deleting an unexpected dependency.
  for (const table of [...state.parents].reverse()) await pool.query(`DROP TABLE public."${table}"`);
}
