import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, inArray } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { getTableConfig } from "drizzle-orm/pg-core";
import type { TrpcContext } from "./_core/context";
import { cashNoneFixture05State, installCashNoneFixture05, cashNoneFixture05Rows, removeCashNoneFixture05 } from "./fixtures/cashNoneFixture1211";
const io = vi.hoisted(() => ({ db: null as any, forbidden: (..._: any[]): never => { throw new Error("PROVIDER_OR_UNCONFIGURED_DB_FORBIDDEN"); } }));
// Actual business router and SQL services. Only public DB connection/read helpers
// are redirected to this new disposable loopback database. No generic DB URL.
vi.mock("./db", () => new Proxy({
  getDb: async () => { if (!io.db) return io.forbidden(); return io.db; },
  withTransaction: async (fn: any) => { if (!io.db) return io.forbidden(); return io.db.transaction(fn); },
  getShipmentById: async (id: number) => (await io.db.select().from(shipments).where(eq(shipments.id, id)))[0] ?? null,
  getShipmentsByIds: async (ids: number[]) => io.db.select().from(shipments).where(inArray(shipments.id, ids)),
  createActivityLog: async (data: any) => io.db.insert(activityLogs).values(data),
  getUserPermissions: async () => ["shipments"],
}, { get(t, key) { if (key in t) return Reflect.get(t, key); if (key === "then") return undefined; return io.forbidden; } }));
vi.mock("./_core/env", () => ({ ENV: {} }));
vi.mock("./linePush", () => ({ sendLinePush: io.forbidden, getSiteUrl: io.forbidden, writePushLog: io.forbidden }));
vi.mock("./services/autoInvoice", () => ({ autoIssueShipmentInvoice: io.forbidden }));
vi.mock("./db/shipments", () => ({ getShipmentPackagesByShipmentIds: io.forbidden }));
import { shipmentsRouter } from "./routers/admin/shipments";
import { router } from "./_core/trpc";
import { shipments, packages, payments, warehouses, users, activityLogs } from "../drizzle/schema";
// No arbitrary URL override: only this helper's new, exclusively owned test cluster.
const ISOLATED_CASH_FIXTURE_05 = process.env.STATUS_CASH_FIXTURE_05_ISOLATED === "1";
const EXACT_URL = ISOLATED_CASH_FIXTURE_05 ? "postgresql://ubuntu@127.0.0.1:55705/status_fixture_05" : "postgresql://ubuntu@127.0.0.1:55627/status_synthetic";
const SCHEMA = "status_router_synthetic";
let pool: Pool, db: ReturnType<typeof drizzle>;
let created = false;
const cashNone05 = cashNoneFixture05State();
const tables = ["shipments", "packages", "payments", "warehouses", "users", "shipment_status_events", "notifications", "notification_outbox", "activity_logs", "invoices", "bank_transfers", "payment_proof_events"];
const at = new Date("2026-11-24T00:00:00Z");
const frozen = { reportTitle: "SYNTHETIC original sea", packages: [], subtotal: 38450, minChargeDiff: 0, surcharges: [], finalTotal: 38450, levelInfo: {}, warehouseSnapshot: { id: 1 } };
const ctx = { user: { id: 9090, role: "admin", email: "synthetic@invalid.test" }, req: { headers: {} }, res: {} } as TrpcContext;
const routes = router({ admin: router({ shipments: shipmentsRouter }) });
const call = (patch: any = {}) => routes.createCaller(ctx).admin.shipments.updateStatus({ id: 9667, expectedRevision: 4, ...patch });
async function snapshot() { const out: Record<string, any> = {}; for (const table of tables) out[table] = (await pool.query(`SELECT * FROM "${SCHEMA}"."${table}" ORDER BY id`)).rows; return out; }
async function unchanged(fn: () => Promise<any>, message?: string) { const before = await snapshot(); if (message) await expect(fn()).rejects.toThrow(message); else await expect(fn()).rejects.toThrow(); expect(await snapshot()).toEqual(before); }
describe("PG17 actual admin router / Drizzle / lifecycle isolated synthetic schema", () => {
  beforeAll(async () => {
    if (process.env.STATUS_LOCAL_PG_QA !== "1") throw new Error("STATUS_LOCAL_PG_QA=1_REQUIRED_WITH_OWNED_PG17_AT_127.0.0.1:55627/status_synthetic");
    if (process.env.DATABASE_URL) throw new Error("ONLY_EXPLICIT_DISPOSABLE_LOCAL_PG_ALLOWED");
    pool = new Pool({ connectionString: EXACT_URL, ssl: false, max: 4, options: `-c search_path=${SCHEMA},public -c statement_timeout=10000 -c lock_timeout=3000`, connectionTimeoutMillis: 2000 });
    const info = (await pool.query("SELECT current_database() AS db,current_user AS usr,host(inet_server_addr()) AS host,inet_server_port() AS port,current_setting('server_version_num')::int AS version")).rows[0];
    if (ISOLATED_CASH_FIXTURE_05) {
      expect(info).toEqual({ db: "status_fixture_05", usr: "ubuntu", host: "127.0.0.1", port: 55705, version: 170009 });
    } else {
    expect(info).toEqual({ db: "status_synthetic", usr: "ubuntu", host: "127.0.0.1", port: 55627, version: 170009 });
    }
    await pool.query(`CREATE SCHEMA "${SCHEMA}"`); created = true;
    await pool.query(readFileSync(new URL("./fixtures/warehouse-status-synthetic.sql", import.meta.url), "utf8"));
    // Current warehouse columns from the actual schema; no guessed application columns.
    const config = getTableConfig(warehouses);
    await pool.query(`CREATE TABLE warehouses (${config.columns.map(c => `"${c.name}" ${c.getSQLType()}${c.name === "id" ? " PRIMARY KEY" : ""}`).join(",")})`);
    await installCashNoneFixture05(pool, SCHEMA, cashNone05);
    db = drizzle(pool); io.db = db;
  });
  beforeEach(async () => {
    await pool.query(`TRUNCATE ${tables.map(t => `"${SCHEMA}"."${t}"`).join(",")} RESTART IDENTITY CASCADE`);
    await db.insert(users).values([{ id: 9100, openId: "SYNTHETIC-MEMBER" }, { id: 9090, openId: "SYNTHETIC-ADMIN", role: "admin" }]);
    await db.insert(warehouses).values({ id: 1, code: "SYNTHETIC", name: "Synthetic warehouse", recipient: "Synthetic", phone: "0", address: "Synthetic local fixture", isActive: true, isDefault: true, revision: 1, createdAt: at, updatedAt: at });
    await db.insert(shipments).values({ id: 9667, shipmentNo: "SYNTHETIC-STATUS-PG17", userId: 9100, warehouseId: 1, recipientName: "Synthetic", phone: "0", shippingAddress: "Synthetic local only", idNumber: "SYNTHETIC", status: "PROCESSING", revision: 4, totalCost: 38450, totalWeight: 1404, totalCbm: 5.98, totalCai: 211, packageCount: 5, containerDate: at, paymentMethod: "TRANSFER", breakdownJson: frozen, feeAdjustNote: "original fee note" });
    await db.insert(packages).values(Array.from({ length: 5 }, (_, i) => ({ id: 91454 + i, trackingNumber: `SYNTHETIC-PG-PARCEL-${i}`, productName: "Synthetic", userId: 9100, warehouseId: 1, shipmentId: 9667, status: "SHIPPED" })));
    await db.insert(payments).values({ id: 9182, merchantTradeNo: "SYNTHETIC-PAID-STATUS", userId: 9100, relatedType: "shipment", relatedId: 9667, amount: "38450.00", paymentMethod: "transfer", status: "paid", paymentDate: at });
  });
  afterEach(async () => { if (cashNone05.cash) expect(Object.values(await cashNoneFixture05Rows(pool)).every(rows => rows.length === 0)).toBe(true); });
  afterAll(async () => { io.db = null; if (pool) { try { await removeCashNoneFixture05(pool, cashNone05); if (created) await pool.query(`DROP SCHEMA "${SCHEMA}" CASCADE`); } finally { await pool.end(); } } });
  it("exact public cash DDL keeps all seven FKs, checks and immutability; NONE fixture forbids cash writes", async () => {
    const before = await cashNoneFixture05Rows(pool);
    expect(Object.values(before).every(rows => rows.length === 0)).toBe(true);
    const fks = (await pool.query("SELECT n.nspname||'.'||c.relname AS parent,k.confdeltype FROM pg_constraint k JOIN pg_class c ON c.oid=k.confrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE k.conrelid='public.cash_wallet_operations'::regclass AND k.contype='f' ORDER BY k.conname")).rows;
    expect(fks).toHaveLength(7);
    expect(fks.every(fk => fk.confdeltype === "r")).toBe(true);
    expect(fks.map(fk => fk.parent).sort()).toEqual(["public.users", "public.users", "public.wallets", "public.shipments", "public.payments", "public.transactions", "public.cash_wallet_operations"].sort());
    const checks = (await pool.query("SELECT conname FROM pg_constraint WHERE conrelid='public.cash_wallet_operations'::regclass AND contype='c' ORDER BY conname")).rows;
    expect(checks.map(row => row.conname)).toEqual(["cash_ops_amount_balance_check", "cash_ops_credit_transfer_check", "cash_ops_json_check", "cash_ops_key_hash_check", "cash_ops_kind_fields_check", "cash_ops_positive_ids_check"]);
    await expect(pool.query("INSERT INTO public.cash_wallet_operations(id) VALUES ('11111111-1111-4111-8111-111111111111')")).rejects.toThrow("CASH_FIXTURE_NONE_WRITES_FORBIDDEN");
    await expect(pool.query("TRUNCATE public.cash_wallet_operations")).rejects.toThrow("CASH_OPERATION_IMMUTABLE");
    await call({ status: "SHIPPED" });
    expect(await cashNoneFixture05Rows(pool)).toEqual(before);
  });
  it.each(["CUSTOMS_INSPECTION", "SHIPPED"])("legal %s persists exact one status event and notification, no money/date/source mutation", async status => { const before = await snapshot(); await call({ status }); const after = await snapshot(); expect(after.shipments[0]).toMatchObject({ status, revision: 5, totalCost: 38450, loadingDate: null, containerDate: at, originalFee: null, feeAdjustNote: "original fee note", breakdownJson: frozen }); expect(after.payments).toEqual(before.payments); expect(after.packages).toEqual(before.packages); expect(after.shipment_status_events).toHaveLength(1); expect(after.notifications).toHaveLength(1); });
  it.each(["DELIVERED", "PENDING", "PENDING_PAYMENT", "AWAITING_REVIEW", "OCEAN_EXPRESS", "CANCELLED", "RETURNED", "BOGUS"])("illegal %s changes zero rows", async status => unchanged(() => call({ status }), "SHIPMENT_STATUS_TRANSITION_INVALID"));
  it("same PROCESSING no-op never overwrites containerDate or increments revision", async () => { const before = await snapshot(); await call({ status: "PROCESSING" }); const after = await snapshot(); expect(after.shipments).toEqual(before.shipments); expect(after.payments).toEqual(before.payments); expect(after.shipment_status_events).toEqual([]); });
  it("same status note-only with legacy unchanged cost safely updates note only", async () => { const before = await snapshot(); const current = (await db.select().from(shipments))[0]; await call({ status: "PROCESSING", adminNote: "synthetic note", totalCost: current.totalCost, totalWeight: current.totalWeight, totalCbm: current.totalCbm, containerDate: "2026-11-24", feeAdjustNote: "" }); const after = await snapshot(); expect(after.shipments[0]).toMatchObject({ status: "PROCESSING", revision: 5, adminNote: "synthetic note", containerDate: at, totalCost: 38450, feeAdjustNote: "original fee note", originalFee: null }); expect(after.payments).toEqual(before.payments); expect(after.shipment_status_events).toEqual([]); });
  it("minimal explicit date-only update works without cost, note or status", async () => { await call({ containerDate: "2026-11-25" }); const after = await snapshot(); expect(after.shipments[0]).toMatchObject({ status: "PROCESSING", revision: 5, containerDate: new Date("2026-11-25T00:00:00Z"), totalCost: 38450, originalFee: null }); expect(after.shipment_status_events).toEqual([]); });
  it("legal SHIPPED still requires source ownership", async () => { await db.update(packages).set({ userId: 9199 }).where(eq(packages.id, 91454)); await unchanged(() => call({ status: "SHIPPED" }), "SOURCE_EVIDENCE_REQUIRED"); });
  it("stale expectedRevision remains a zero-write conflict", async () => unchanged(() => call({ status: "SHIPPED", expectedRevision: 3 }), "REVISION_CONFLICT"));
  it("real price change on this paid shipment remains forbidden", async () => unchanged(() => call({ totalCost: 38400, feeAdjustNote: "synthetic true price" })));
  it("mixed financial/logistics stays forbidden", async () => unchanged(() => call({ totalCost: 38400, status: "SHIPPED", feeAdjustNote: "synthetic mixed" }), "分開"));
  it.each(["UNKNOWN", "DISPATCHING"])("refund %s remains locked for minimal shipping and explicit date", async state => {
    await db.update(payments).set({ ecpayResponse: { piggyRefundV1: { version: 1, intents: [{ state, operationKey: "synthetic_refund_001", requestHash: "a".repeat(64), paymentId: 9182, ownerId: 9100, merchantTradeNo: "SYNTHETIC", providerTradeNo: "SYNTHETIC_PROVIDER", reservedAt: at.toISOString(), paidMoneyCents: 3845000, amountMoneyCents: 10000, priorRefundedMoneyCents: 0, priorMainMoneyCents: 0, mainMoneyCents: null, decisionReference: "synthetic" }] } } }).where(eq(payments.id, 9182));
    await unchanged(() => call({ status: "SHIPPED" }), "REFUND_RECONCILIATION_REQUIRED"); await unchanged(() => call({ containerDate: "2026-11-25" }), "REFUND_RECONCILIATION_REQUIRED");
  });
  it("late actual SQL notification failure rolls shipment/event/payment all back", async () => {
    await pool.query(`CREATE FUNCTION "${SCHEMA}".synthetic_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_LATE_NOTIFICATION'; END $$; CREATE TRIGGER synthetic_failure BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION "${SCHEMA}".synthetic_failure()`);
    try { await unchanged(() => call({ status: "SHIPPED" })); } finally { await pool.query(`DROP TRIGGER synthetic_failure ON notifications; DROP FUNCTION "${SCHEMA}".synthetic_failure()`); }
  });
});
