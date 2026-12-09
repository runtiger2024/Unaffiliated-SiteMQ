import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

// Only the application's connection boundary is redirected. Every business helper,
// SQL query, transaction, lock, upload URL check, notification and outbox is real.
const active = vi.hoisted(() => ({ db: null as any, beforeCommit: null as null | ((tx: any) => Promise<void>) }));
vi.mock("./db", async importOriginal => ({
  ...await importOriginal<any>(),
  getDb: async () => active.db,
  withTransaction: async (fn: any) => active.db.transaction(async (tx: any) => {
    const result = await fn(tx);
    if (active.beforeCommit) await active.beforeCommit(tx);
    return result;
  }),
}));
import { adjustShipmentPriceLocked, assertPriceSurvivesReal } from "./services/v414ShipmentPriceAdjustment";
import { exactShipmentAmount, readProofFinancialRows, shipmentProofEligibility } from "./services/v414ProofEligibility";
import { lockShipmentRow } from "./services/shipmentCompletion";
import { readProofHistory } from "./services/paymentProofHistory";
import { shipmentProofReview, writeShipmentProof } from "./services/shipmentPaymentProof";
import { approveShipmentProof } from "./services/shipmentProofApproval";
import { bankTransfers, invoices, packages, paymentProofEvents, payments, shipments, shipmentStatusEvents, systemSettings, users } from "../drizzle/schema";

const REPORT = "/home/ubuntu/reports/v414/rebuild-20261120/proof-price";
const ROOT = "/home/ubuntu/piggy-code-review";
const SCHEMA = "v414_price_qa";
const EXACT_URL = "postgresql://v414_qa@127.0.0.1:55414/v414_rebuild";
const frozen = JSON.parse(readFileSync(`${REPORT}/PG17_SOURCE_FREEZE.json`, "utf8"));
const sha = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
const startHashes = Object.fromEntries(Object.keys(frozen.files).map(f => [f, sha(`${ROOT}/${f}`)]));
const tableNames = ["shipments", "payments", "invoices", "bank_transfers", "shipment_status_events", "payment_proof_events", "activity_logs", "notifications", "notification_outbox", "users", "system_settings", "packages", "qa_write_trace"];
let pool: Pool;
let db: ReturnType<typeof drizzle>;
let created = false;
const evidence: any = { syntheticOnly: true, schema: SCHEMA, startHashes, freezeHashes: frozen.files, locks: [], moneyRoundtrips: [], failuresInjected: [], guardCases: [], server: null, endHashes: null };
const at = new Date("2026-11-20T00:00:00Z");
const opts = { actorUserId: 5090, actorEmail: "staff@synthetic.invalid", expectedRevision: 1, expectedStatus: "PENDING_PAYMENT", source: "admin_fee_adjustment" };
const change = (patch: any = {}, options: any = {}) => db.transaction(tx => adjustShipmentPriceLocked(tx, 5001, { totalCost: 320.25, feeAdjustNote: "Synthetic PG17 manual fee correction", ...patch }, { ...opts, ...options }));
const submit = (revision = 1) => writeShipmentProof({ id: 5001, proofUrl: "https://res.cloudinary.com/v414_synthetic/image/upload/proof.jpg", submissionKey: "v414_pg17_synthetic_submit", expectedRevision: revision, expectedProofEventId: null }, { role: "MEMBER", id: 5002 }, "SUBMITTED");
const defer = () => { let resolve!: () => void; const promise = new Promise<void>(r => resolve = r); return { promise, resolve }; };
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
async function snapshot() {
  const result: Record<string, any[]> = {};
  for (const table of tableNames) result[table] = (await pool.query(`SELECT * FROM "${SCHEMA}"."${table}" ORDER BY id`)).rows;
  return result;
}
async function state() {
  const [s] = await db.select().from(shipments).where(eq(shipments.id, 5001));
  const p = await db.select().from(payments).orderBy(payments.id);
  return { s, p };
}
async function seeded() {
  await pool.query(`TRUNCATE ${tableNames.map(t => `"${SCHEMA}"."${t}"`).join(",")} RESTART IDENTITY CASCADE`);
  await db.insert(users).values([{ id: 5002, openId: "synthetic-price-member", lineUserId: "SYNTHETIC-LINE-NOT-A-RECIPIENT" }, { id: 5090, openId: "synthetic-price-staff", role: "admin" }]);
  await db.insert(systemSettings).values({ key: "cloudinary_cloud_name", value: "v414_synthetic" });
  await db.insert(shipments).values({ id: 5001, shipmentNo: "SYNTHETIC-V414-PG17", userId: 5002, recipientName: "Synthetic", phone: "0000000000", shippingAddress: "Synthetic private fixture", idNumber: "SYNTHETIC", status: "PENDING_PAYMENT", revision: 1, totalCost: 400, paymentMethod: "TRANSFER", breakdownJson: { quoteNo: "FROZEN-SYNTHETIC", finalTotal: 400 }, createdAt: at, updatedAt: at });
  await db.insert(payments).values({ id: 5003, merchantTradeNo: "TRANSFER-SYNTHETIC-V414-PG17", userId: 5002, relatedType: "shipment", relatedId: 5001, amount: "400.00", paymentMethod: "transfer", status: "pending", createdAt: at, updatedAt: at });
  await pool.query(`TRUNCATE "${SCHEMA}".qa_write_trace RESTART IDENTITY`);
}
async function blockedBy(pid: number, label: string) {
  for (let i = 0; i < 150; i++) {
    const result = await pool.query("SELECT pid, wait_event_type, wait_event, query, pg_blocking_pids(pid) AS blockers FROM pg_stat_activity WHERE datname=current_database() AND application_name=$1 AND $2=ANY(pg_blocking_pids(pid))", [SCHEMA, pid]);
    if (result.rows.length) {
      const row = result.rows.find(r => /from "shipments".*for update/i.test(r.query));
      if (row) { evidence.locks.push({ label, winnerPid: pid, ...row }); expect(row.wait_event_type).toBe("Lock"); return row; }
    }
    await pause(20);
  }
  throw new Error(`NO_REAL_SHIPMENT_FIRST_LOCK_EVIDENCE:${label}`);
}
async function trigger(table: string, mode: "raise" | "skip" | "alter") {
  if (!tableNames.includes(table)) throw new Error("NON_FIXTURE_TRIGGER_FORBIDDEN");
  const body = mode === "raise" ? `RAISE EXCEPTION 'V414_SYNTHETIC_LATE_${table}';` : mode === "skip" ? "RETURN NULL;" : `NEW."totalCost" := 320.5; RETURN NEW;`;
  await pool.query(`CREATE FUNCTION "${SCHEMA}".qa_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN ${body} END $$; CREATE TRIGGER qa_fail BEFORE ${table === "shipments" || table === "payments" ? "UPDATE" : "INSERT"} ON "${SCHEMA}"."${table}" FOR EACH ROW EXECUTE FUNCTION "${SCHEMA}".qa_fail()`);
}
async function removeTrigger(table: string) {
  await pool.query(`DROP TRIGGER IF EXISTS qa_fail ON "${SCHEMA}"."${table}"; DROP FUNCTION IF EXISTS "${SCHEMA}".qa_fail()`);
}
async function rejectUnchanged(label: string, fn: () => Promise<any> = () => change()) {
  const before = await snapshot();
  await expect(fn()).rejects.toThrow();
  expect(await snapshot()).toEqual(before);
  evidence.guardCases.push(label);
}

beforeAll(async () => {
  if (process.env.V414_LOCAL_PG_TEST !== "1" || process.env.V414_TEST_DATABASE_URL !== EXACT_URL || process.env.DATABASE_URL) throw new Error("V414_EXACT_LOCAL_TARGET_REQUIRED");
  expect(sha(`${REPORT}/PG17_FIXTURE.sql`)).toBe(frozen.fixtureDDLSHA256);
  expect(startHashes["server/services/v414ShipmentPriceAdjustment.ts"]).toBe(frozen.files["server/services/v414ShipmentPriceAdjustment.ts"]);
  pool = new Pool({ connectionString: EXACT_URL, ssl: false, max: 8, options: `-c search_path=${SCHEMA} -c application_name=${SCHEMA} -c statement_timeout=10000 -c lock_timeout=9000`, connectionTimeoutMillis: 2000 });
  const info = (await pool.query("SELECT version(), current_database() AS db, current_user AS usr, host(inet_server_addr()) AS host, inet_server_port() AS port, current_setting('server_version_num')::int AS version_num")).rows[0];
  evidence.server = info;
  expect(info).toMatchObject({ db: "v414_rebuild", usr: "v414_qa", host: "127.0.0.1", port: 55414, version_num: 170009 });
  // No DROP-if-exists: an unexpected existing schema is a safety failure.
  await pool.query(`CREATE SCHEMA "${SCHEMA}"`); created = true;
  expect((await pool.query("SELECT current_schema() AS schema, current_setting('search_path') AS path")).rows[0]).toEqual({ schema: SCHEMA, path: SCHEMA });
  await pool.query(readFileSync(`${REPORT}/PG17_FIXTURE.sql`, "utf8"));
  await pool.query('ALTER TABLE packages ADD COLUMN "shelfLocation" varchar(80)');
  await pool.query(`CREATE TABLE "${SCHEMA}".qa_write_trace (id serial PRIMARY KEY, table_name text NOT NULL, operation text NOT NULL, row_id int NOT NULL, txid bigint NOT NULL);
    CREATE FUNCTION "${SCHEMA}".qa_trace() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO "${SCHEMA}".qa_write_trace(table_name,operation,row_id,txid) VALUES(TG_TABLE_NAME,TG_OP,NEW.id,txid_current()); RETURN NEW; END $$;`);
  for (const table of tableNames.slice(0, 9)) await pool.query(`CREATE TRIGGER qa_trace AFTER INSERT OR UPDATE ON "${SCHEMA}"."${table}" FOR EACH ROW EXECUTE FUNCTION "${SCHEMA}".qa_trace()`);
  db = drizzle(pool); active.db = db;
});
beforeEach(async () => { active.beforeCommit = null; await seeded(); });
afterAll(async () => {
  active.beforeCommit = null;
  evidence.endHashes = Object.fromEntries(Object.keys(frozen.files).map(f => [f, sha(`${ROOT}/${f}`)]));
  evidence.sourceChangesDuringGate = Object.keys(startHashes).filter(f => startHashes[f] !== evidence.endHashes[f]);
  if (pool) {
    if (created) { await pool.query(`DROP SCHEMA "${SCHEMA}" CASCADE`); evidence.privateSchemaRemoved = true; }
    await pool.end();
  }
  writeFileSync(`${REPORT}/PG17_EVIDENCE.json`, JSON.stringify(evidence, null, 2) + "\n");
  expect(evidence.endHashes["server/services/v414ShipmentPriceAdjustment.ts"]).toBe(startHashes["server/services/v414ShipmentPriceAdjustment.ts"]);
});

describe("V414 PG17 actual price helper, real money and atomic persistence", () => {
  it("keeps the real application's generic getDb test guard intact", async () => {
    const actual = await vi.importActual<any>("./db");
    await expect(actual.getDb()).rejects.toThrow("TEST_DATABASE_CONNECTION_FORBIDDEN");
  });
  it("verifies real/numeric types directly in the private database", async () => {
    const rows = (await pool.query("SELECT table_name,column_name,data_type,numeric_precision,numeric_scale FROM information_schema.columns WHERE table_schema=$1 AND (table_name='shipments' AND column_name IN ('totalCost','originalFee') OR table_name IN ('payments','bank_transfers') AND column_name='amount') ORDER BY table_name,column_name", [SCHEMA])).rows;
    evidence.columnTypes = rows;
    expect(rows).toHaveLength(4);
    expect(rows.filter(r => r.table_name === "shipments").every(r => r.data_type === "real" && r.numeric_precision === 24)).toBe(true);
    expect(rows.filter(r => r.table_name !== "shipments").every(r => r.data_type === "numeric" && r.numeric_precision === 12 && r.numeric_scale === 2)).toBe(true);
  });
  it("syncs the exact existing payment and records quote/note/revision/event/audit/site/LINE in one tx, then requires screenshot", async () => {
    const original = await state();
    const result = await change();
    const next = await state();
    expect(result.after).toMatchObject({ totalCost: 320.25, originalFee: 400, revision: 2, status: "PENDING_PAYMENT", feeAdjustNote: "Synthetic PG17 manual fee correction" });
    expect(next.s.breakdownJson).toEqual(original.s.breakdownJson);
    const { amount: _old, updatedAt: _updated, ...unchanged } = original.p[0];
    const { amount, updatedAt: updated, ...actualUnchanged } = next.p[0];
    expect(actualUnchanged).toEqual(unchanged); expect(amount).toBe("320.25"); expect(updated).toBeInstanceOf(Date);
    const snap = await snapshot();
    expect(snap.shipment_status_events).toHaveLength(1);
    expect(snap.shipment_status_events[0]).toMatchObject({ action: "FEE_ADJUSTED", previousStatus: "PENDING_PAYMENT", status: "PENDING_PAYMENT", shipmentRevision: 2, dedupeKey: "fee_revision_2", actorUserId: 5090 });
    expect(snap.shipment_status_events[0].metadata).toMatchObject({ oldFee: "400.00", newFee: "320.25", paymentId: 5003, originalFee: 400 });
    expect(snap.activity_logs).toHaveLength(1); expect(snap.activity_logs[0].action).toBe("ADJUST_SHIPMENT_FEE");
    expect(snap.notifications).toHaveLength(1); expect(snap.notification_outbox).toHaveLength(1);
    expect(snap.notification_outbox[0]).toMatchObject({ notificationId: snap.notifications[0].id, event: "fee_adjusted", status: "PENDING", attempts: 0, sentAt: null });
    expect(snap.payment_proof_events).toEqual([]); expect(snap.invoices).toEqual([]);
    expect(new Set(snap.qa_write_trace.map(r => r.txid)).size).toBe(1);
    expect(snap.qa_write_trace.map(r => r.table_name).sort()).toEqual(["shipments", "payments", "shipment_status_events", "activity_logs", "notifications", "notification_outbox"].sort());
    evidence.sameTransactionWrites = snap.qa_write_trace;
    expect((await shipmentProofReview(5001, 5002)).canSubmitProof).toBe(true);
    await expect(writeShipmentProof({ id: 5001, submissionKey: "v414_missing_screenshot", expectedRevision: 2, expectedProofEventId: null }, { role: "MEMBER", id: 5002 }, "SUBMITTED")).rejects.toThrow("請提供憑證圖片");
    await submit(2);
    const proof = await snapshot();
    expect(proof.payment_proof_events.map(r => r.eventType)).toEqual(["SUBMITTED"]);
    expect(proof.shipments[0]).toMatchObject({ status: "AWAITING_REVIEW", totalCost: 320.25, revision: 3 });
    expect(proof.payments[0]).toMatchObject({ id: 5003, status: "pending", amount: "320.25", paymentDate: null });
    expect(proof.invoices).toEqual([]);
    expect((await shipmentProofReview(5001, 5002)).displayState).toBe("WAITING_REVIEW");
  });
  it.each([320, 320.25, 320.5, 320.75, 16777216])("persists exact binary32 representable amount %s through pg+Drizzle", async totalCost => {
    await change({ totalCost });
    const next = await state();
    expect(next.s.totalCost).toBe(totalCost); expect(next.p[0].amount).toBe(totalCost.toFixed(2));
    evidence.moneyRoundtrips.push({ input: totalCost, real: next.s.totalCost, numeric: next.p[0].amount, accepted: true });
  });
  it.each([320.01, 16777217, NaN, Infinity, -1, 0, null, undefined, "", "1e3", "320.001", "10000000000.00", "9999999999.99"])("rejects nonexact/invalid/overflow amount %s without mutation", async totalCost => { await rejectUnchanged(`amount:${String(totalCost)}`, () => change({ totalCost })); });
  it("observes real binary32 loss and numeric maximum without epsilon or driver parser changes", async () => {
    const rows = (await pool.query("SELECT $1::real AS real_value, encode(float4send($1::real),'hex') AS real_bits, $1::numeric(12,2) AS numeric_value", ["320.01"])).rows[0];
    evidence.moneyRoundtrips.push({ input: "320.01", ...rows, accepted: false });
    const bytes = Buffer.from(rows.real_bits, "hex");
    expect(bytes.readFloatBE(0)).not.toBe(Number(rows.numeric_value));
    expect(rows.numeric_value).toBe("320.01"); expect(() => assertPriceSurvivesReal("320.01")).toThrow();
    const max = (await pool.query("SELECT $1::numeric(12,2) AS amount", ["9999999999.99"])).rows[0].amount;
    expect(max).toBe("9999999999.99"); expect(exactShipmentAmount(max)).toBe(max);
    await expect(pool.query("SELECT $1::numeric(12,2)", ["10000000000.00"])).rejects.toThrow();
    evidence.numericMax = max;
  });
  it("large exactly binary32-representable input fails closed if PG shortest-real text differs", async () => {
    const value = 9999998976;
    expect(assertPriceSurvivesReal(value)).toBe("9999998976.00");
    const row = (await pool.query("SELECT $1::real AS real_value, $1::real::text AS real_text, encode(float4send($1::real),'hex') AS real_bits", [String(value)])).rows[0];
    evidence.moneyRoundtrips.push({ input: value, ...row });
    if (row.real_value === value) {
      await change({ totalCost: value }); expect((await state()).s.totalCost).toBe(value);
    } else {
      await rejectUnchanged("shortest-real-returning-mismatch", () => change({ totalCost: value }));
    }
  });
  it.each(["399.99", "400.01"])("never repairs a true old payment mismatch of %s", async amount => {
    await db.update(payments).set({ amount }).where(eq(payments.id, 5003));
    expect((await shipmentProofReview(5001, 5002)).canSubmitProof).toBe(false);
    await rejectUnchanged(`old mismatch:${amount}`); await rejectUnchanged(`proof mismatch:${amount}`, () => submit());
  });
  it("preserves originalFee zero, rejected proof history and frozen quote across later changes", async () => {
    await db.update(shipments).set({ originalFee: 0 }).where(eq(shipments.id, 5001));
    await db.insert(paymentProofEvents).values({ shipmentId: 5001, eventType: "REJECTED", reasonCode: "UNREADABLE", customerReason: "Synthetic rejected screenshot", operationKey: "synthetic_rejected_history", requestHash: "a".repeat(64), actorUserId: 5090 });
    const history = await readProofHistory(db, { kind: "SHIPMENT", id: 5001 });
    await change(); await change({ totalCost: 300 }, { expectedRevision: 2 });
    expect((await state()).s).toMatchObject({ originalFee: 0, totalCost: 300, breakdownJson: { quoteNo: "FROZEN-SYNTHETIC", finalTotal: 400 } });
    expect(await readProofHistory(db, { kind: "SHIPMENT", id: 5001 })).toEqual(history);
    expect((await state()).p.map(p => p.id)).toEqual([5003]);
  });
  it("empty payment does not manufacture a row or touch an unrelated payment", async () => {
    await db.update(payments).set({ relatedType: "furniture", relatedId: 9999 }).where(eq(payments.id, 5003));
    const unrelated = (await state()).p;
    await change(); expect((await state()).p).toEqual(unrelated);
    expect((await shipmentProofReview(5001, 5002)).canSubmitProof).toBe(true);
  });
  it.each(["shipments", "payments", "shipment_status_events", "activity_logs", "notifications", "notification_outbox"])("late real %s trigger failure rolls back all persisted tables", async table => {
    const before = await snapshot(); await trigger(table, "raise");
    try { await expect(change()).rejects.toThrow(); expect(await snapshot()).toEqual(before); evidence.failuresInjected.push({ table, mode: "raise", rolledBack: true }); }
    finally { await removeTrigger(table); }
  });
  it.each(["shipments", "payments", "shipment_status_events", "activity_logs", "notifications"])("missing %s RETURNING row rolls back the real transaction", async table => {
    const before = await snapshot(); await trigger(table, "skip");
    try { await expect(change()).rejects.toThrow(); expect(await snapshot()).toEqual(before); evidence.failuresInjected.push({ table, mode: "skip", rolledBack: true }); }
    finally { await removeTrigger(table); }
  });
  it("missing LINE outbox insertion must fail and roll back all fee/audit/site writes", async () => {
    const before = await snapshot(); await trigger("notification_outbox", "skip");
    try {
      let caught: unknown = null;
      try { await change(); } catch (error) { caught = error; }
      const after = await snapshot();
      evidence.outboxMissingRowRegression = { threw: caught !== null, rowsUnchanged: JSON.stringify(after) === JSON.stringify(before), before, after };
      expect(caught, "LINE outbox silent zero-row insertion must not acknowledge committed price adjustment").not.toBeNull();
      expect(after).toEqual(before);
    } finally { await removeTrigger("notification_outbox"); }
  });
  it("returning totalCost mismatch rolls back both fees and all side tables", async () => {
    const before = await snapshot(); await trigger("shipments", "alter");
    try { await expect(change()).rejects.toThrow("費用保存結果無法精確確認"); expect(await snapshot()).toEqual(before); }
    finally { await removeTrigger("shipments"); }
  });
});

const paymentPatches: Array<[string, any]> = [
  ["paid", { status: "paid", paymentDate: at }], ["refunded", { status: "refunded", refundAmount: "1.00" }], ["date", { paymentDate: at }], ["present zero refund", { refundAmount: "0.00" }], ["owner", { userId: 5090 }], ["method", { paymentMethod: "credit_card" }],
  ...["ecpayTradeNo", "newebpayTradeNo", "sinopacPayToken", "bankCode", "vAccount", "paymentNo", "barcode1", "barcode2", "barcode3"].map(k => [k, { [k]: "SYNTHETIC" }] as [string, any]),
  ...["ecpayResponse", "newebpayResponse", "sinopacResponse"].map(k => [k, { [k]: {} }] as [string, any]), ["expiry", { expireDate: at }],
];
describe("V414 PG17 strict financial/proof/logistics guard matrix", () => {
  it.each(paymentPatches)("payment %s is immutable and proof GET false", async (label, patch) => {
    await db.update(payments).set(patch).where(eq(payments.id, 5003));
    expect((await shipmentProofReview(5001, 5002)).canSubmitProof).toBe(false);
    await rejectUnchanged(`payment:${label}`); await rejectUnchanged(`proof:${label}`, () => submit());
  });
  it.each(["AWAITING_REVIEW", "PENDING", "OCEAN_EXPRESS", "PROCESSING", "CUSTOMS_INSPECTION", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED"])("state %s rejects price", async status => {
    await db.update(shipments).set({ status }).where(eq(shipments.id, 5001));
    await rejectUnchanged(`status:${status}`, () => change({}, { expectedStatus: status }));
  });
  it.each(["deliveredAt", "invoiceDate", "loadingDate", "containerDate", "paymentProofUploadedAt"])("timestamp %s rejects price", async key => { await db.update(shipments).set({ [key]: at }).where(eq(shipments.id, 5001)); await rejectUnchanged(`timestamp:${key}`); });
  it("valid completed terminal record rejects price without disturbing the completion", async () => {
    await db.update(shipments).set({ status: "DELIVERED", deliveredAt: at, completedAt: at, completedBy: 5090, completedByRole: "STAFF", completionRequestKey: "synthetic_completion_key" }).where(eq(shipments.id, 5001));
    await rejectUnchanged("completed", () => change({}, { expectedStatus: "DELIVERED" }));
  });
  it.each(["invoiceNumber", "invoiceStatus", "paymentProof"])("shipment %s evidence rejects", async key => { await db.update(shipments).set({ [key]: "SYNTHETIC" }).where(eq(shipments.id, 5001)); await rejectUnchanged(`shipment:${key}`); });
  it.each(["paymentSurcharge", "pointsUsed", "pointsDiscount"])("nonzero %s rejects price", async key => { await db.update(shipments).set({ [key]: "1.00" }).where(eq(shipments.id, 5001)); await rejectUnchanged(`surcharge:${key}`); });
  it("wallet transaction evidence rejects", async () => { await db.update(shipments).set({ transactionId: 9001 }).where(eq(shipments.id, 5001)); await rejectUnchanged("wallet"); });
  it.each(["issued", "voided", "allowance", "error"] as const)("any invoice row including %s rejects", async status => { await db.insert(invoices).values({ orderId: `SYNTHETIC-${status}`, shipmentId: 5001, userId: 5002, status }); await rejectUnchanged(`invoice:${status}`); });
  it.each(["pending", "reviewing", "approved", "rejected"] as const)("existing bank transfer %s blocks manual adjustment", async status => { await db.insert(bankTransfers).values({ paymentId: 5003, userId: 5002, amount: "400.00", status }); await rejectUnchanged(`transfer:${status}`); });
  it("duplicate linked payment rejects", async () => { await db.insert(payments).values({ id: 5004, merchantTradeNo: "SYNTHETIC-DUPLICATE", userId: 5002, relatedType: "shipment", relatedId: 5001, amount: "400.00", paymentMethod: "transfer" }); await rejectUnchanged("duplicate payments"); });
  it("APPROVED history rejects without erasing proof facts", async () => { await db.insert(paymentProofEvents).values({ shipmentId: 5001, eventType: "APPROVED", operationKey: "synthetic_approved_history", requestHash: "b".repeat(64), actorUserId: 5090 }); await rejectUnchanged("approved proof"); });
  it.each(["UNKNOWN", "DISPATCHING", "RESERVED", "READY", "NOT_SENT", "PAID", "ISSUED", "malformed"])("provider intent %s rejects", async state => {
    await db.insert(shipmentStatusEvents).values({ shipmentId: 5001, userId: 5002, previousStatus: "PENDING_PAYMENT", status: "PENDING_PAYMENT", source: "synthetic_intent", action: "SEA_FINANCIAL_INTENT", dedupeKey: "sea_fin_payment_5003", shipmentRevision: 1, metadata: state === "malformed" ? null : { state } }); await rejectUnchanged(`intent:${state}`);
  });
  it("sea_fin dedupe alone blocks malformed nonstandard action", async () => { await db.insert(shipmentStatusEvents).values({ shipmentId: 5001, userId: 5002, status: "PENDING_PAYMENT", source: "synthetic_intent", action: "OTHER", dedupeKey: "sea_fin_unknown", metadata: {} }); await rejectUnchanged("dedupe-only intent"); });
  it("V398 frozen snapshot cannot be manually overridden", async () => { await db.update(shipments).set({ breakdownJson: { mode: "sea_express", settlementVersion: 398 } }).where(eq(shipments.id, 5001)); await rejectUnchanged("V398 frozen"); });
  it("stale revision/actor, mixed status, missing note and quote rewrite reject", async () => {
    await rejectUnchanged("revision", () => change({}, { expectedRevision: 0 })); await rejectUnchanged("actor", () => change({}, { actorUserId: 0 }));
    await rejectUnchanged("mixed approval", () => change({ status: "PENDING" })); await rejectUnchanged("missing note", () => change({ feeAdjustNote: " " }));
    await rejectUnchanged("quote mutation", () => change({ breakdownJson: { finalTotal: 320.25 } }));
  });
});

describe("V414 PG17 measured shipment-first mutex races, no provider IO", () => {
  it("two real price transactions serialize; stale revision produces no second side effects", async () => {
    const held = defer(), release = defer(); let pid = 0;
    const winner = db.transaction(async tx => {
      pid = Number((await tx.execute(sql`SELECT pg_backend_pid() AS pid`)).rows[0].pid);
      const result = await adjustShipmentPriceLocked(tx, 5001, { totalCost: 320.25, feeAdjustNote: "Synthetic winning revision" }, opts);
      held.resolve(); await release.promise; return result;
    });
    await held.promise;
    const loser = change({ totalCost: 300 }).then(value => ({ value }), error => ({ error }));
    try { await blockedBy(pid, "price-price"); } finally { release.resolve(); }
    await winner; expect((await loser) as any).toHaveProperty("error");
    const snap = await snapshot(); expect(snap.shipments[0]).toMatchObject({ revision: 2, totalCost: 320.25 });
    expect(snap.payments[0].amount).toBe("320.25");
    for (const table of ["shipment_status_events", "activity_logs", "notifications", "notification_outbox"]) expect(snap[table]).toHaveLength(1);
  });
  it("price wins: stale actual screenshot writer waits on shipment, writes zero proof facts", async () => {
    const held = defer(), release = defer(); let pid = 0;
    const winner = db.transaction(async tx => {
      pid = Number((await tx.execute(sql`SELECT pg_backend_pid() AS pid`)).rows[0].pid);
      const result = await adjustShipmentPriceLocked(tx, 5001, { totalCost: 320.25, feeAdjustNote: "Synthetic price-before-proof" }, opts);
      held.resolve(); await release.promise; return result;
    });
    await held.promise;
    const loser = submit(1).then(value => ({ value }), error => ({ error }));
    try { await blockedBy(pid, "price-proof"); } finally { release.resolve(); }
    await winner; expect((await loser) as any).toHaveProperty("error");
    const snap = await snapshot(); expect(snap.payment_proof_events).toEqual([]); expect(snap.shipments[0].revision).toBe(2); expect(snap.payments[0].amount).toBe("320.25");
  });
  it("proof wins: actual SUBMITTED transaction blocks price and keeps pending old payment", async () => {
    const held = defer(), release = defer(); let pid = 0;
    active.beforeCommit = async tx => { pid = Number((await tx.execute(sql`SELECT pg_backend_pid() AS pid`)).rows[0].pid); held.resolve(); await release.promise; };
    const winner = submit(1); await held.promise;
    const loser = change().then(value => ({ value }), error => ({ error }));
    try { await blockedBy(pid, "proof-price"); } finally { active.beforeCommit = null; release.resolve(); }
    await winner; expect((await loser) as any).toHaveProperty("error");
    const snap = await snapshot(); expect(snap.payment_proof_events.map(r => r.eventType)).toEqual(["SUBMITTED"]); expect(snap.shipments[0]).toMatchObject({ status: "AWAITING_REVIEW", totalCost: 400, revision: 2 }); expect(snap.payments[0]).toMatchObject({ amount: "400.00", status: "pending" }); expect(snap.activity_logs).toEqual([]);
  });
  it("shipment-first synthetic UNKNOWN reservation wins; waiting real price rejects", async () => {
    // Synthetic external evidence writer, not a claim of a gateway/provider adapter test.
    const held = defer(), release = defer(); let pid = 0;
    const winner = db.transaction(async tx => {
      pid = Number((await tx.execute(sql`SELECT pg_backend_pid() AS pid`)).rows[0].pid);
      const row = await lockShipmentRow(tx, 5001);
      await tx.insert(shipmentStatusEvents).values({ shipmentId: row.id, userId: row.userId, previousStatus: row.status, status: row.status, source: "synthetic_reservation", action: "SEA_FINANCIAL_INTENT", dedupeKey: "sea_fin_synthetic_unknown", metadata: { state: "UNKNOWN", amount: "400.00" } });
      held.resolve(); await release.promise;
    });
    await held.promise; const loser = change().then(value => ({ value }), error => ({ error }));
    try { await blockedBy(pid, "intent-price-synthetic-evidence"); } finally { release.resolve(); }
    await winner; expect((await loser) as any).toHaveProperty("error");
    const snap = await snapshot(); expect(snap.shipments[0]).toMatchObject({ revision: 1, totalCost: 400 }); expect(snap.payments[0].amount).toBe("400.00"); expect(snap.activity_logs).toEqual([]);
  });
  it("locked financial reader sees only committed parent-compatible amount after price wins", async () => {
    const held = defer(), release = defer(); let pid = 0;
    const winner = db.transaction(async tx => { pid = Number((await tx.execute(sql`SELECT pg_backend_pid() AS pid`)).rows[0].pid); await adjustShipmentPriceLocked(tx, 5001, { totalCost: 320.25, feeAdjustNote: "Synthetic price-first evidence" }, opts); held.resolve(); await release.promise; });
    await held.promise;
    const observer = db.transaction(async tx => { const row = await lockShipmentRow(tx, 5001); const rows = await readProofFinancialRows(tx, row, true); const history = await readProofHistory(tx, { kind: "SHIPMENT", id: 5001 }); return { row, rows, eligibility: shipmentProofEligibility(row, rows, history), stale400Matches: exactShipmentAmount(row.totalCost) === "400.00" }; });
    try { await blockedBy(pid, "price-financial-reader"); } finally { release.resolve(); }
    await winner; const observed = await observer;
    expect(observed.row.revision).toBe(2); expect(observed.rows.payments[0].amount).toBe("320.25"); expect(observed.eligibility.allowed).toBe(true); expect(observed.stale400Matches).toBe(false);
  });
  it("actual approval wins on eligible screenshot fixture; waiting price cannot overwrite paid money", async () => {
    await db.insert(packages).values({ id: 5100, trackingNumber: "SYNTHETIC-APPROVAL-SOURCE", productName: "Synthetic source", userId: 5002, shipmentId: 5001, status: "IN_SHIPMENT" });
    await db.update(shipments).set({ packageCount: 1 }).where(eq(shipments.id, 5001));
    await submit(1);
    const proofEventId = (await readProofHistory(db, { kind: "SHIPMENT", id: 5001 }))[0].id;
    const held = defer(), release = defer(); let pid = 0;
    active.beforeCommit = async tx => {
      const [p] = await tx.select().from(payments).where(eq(payments.id, 5003));
      // approveShipmentProof first performs a non-sea routing probe: do not pause it.
      if (p.status !== "paid") return;
      pid = Number((await tx.execute(sql`SELECT pg_backend_pid() AS pid`)).rows[0].pid);
      held.resolve(); await release.promise;
    };
    const winner = approveShipmentProof({ id: 5001, operationKey: "synthetic_pg17_approve", expectedRevision: 2, expectedProofEventId: proofEventId }, { role: "STAFF", id: 5090, userId: 5002 });
    await held.promise;
    const loser = change({}, { expectedRevision: 2, expectedStatus: "AWAITING_REVIEW" }).then(value => ({ value }), error => ({ error }));
    try { await blockedBy(pid, "approval-price"); } finally { active.beforeCommit = null; release.resolve(); }
    await winner; expect((await loser) as any).toHaveProperty("error");
    const snap = await snapshot();
    expect(snap.shipments[0]).toMatchObject({ status: "PENDING", totalCost: 400, revision: 3 });
    expect(snap.payments[0]).toMatchObject({ status: "paid", amount: "400.00" });
    expect(snap.payment_proof_events.map(r => r.eventType)).toEqual(["SUBMITTED", "APPROVED"]); expect(snap.activity_logs).toEqual([]);
  });
  it("price wins: stale actual approval request blocks and cannot pay the old amount", async () => {
    const held = defer(), release = defer(); let pid = 0;
    const winner = db.transaction(async tx => {
      pid = Number((await tx.execute(sql`SELECT pg_backend_pid() AS pid`)).rows[0].pid);
      await adjustShipmentPriceLocked(tx, 5001, { totalCost: 320.25, feeAdjustNote: "Synthetic price-before-approval" }, opts);
      held.resolve(); await release.promise;
    });
    await held.promise;
    const loser = approveShipmentProof({ id: 5001, operationKey: "synthetic_stale_approval", expectedRevision: 1, expectedProofEventId: null }, { role: "STAFF", id: 5090, userId: 5002 }).then(value => ({ value }), error => ({ error }));
    try { await blockedBy(pid, "price-approval"); } finally { release.resolve(); }
    await winner; expect((await loser) as any).toHaveProperty("error");
    const snap = await snapshot(); expect(snap.payments[0]).toMatchObject({ status: "pending", amount: "320.25", paymentDate: null }); expect(snap.payment_proof_events).toEqual([]);
  });
});
