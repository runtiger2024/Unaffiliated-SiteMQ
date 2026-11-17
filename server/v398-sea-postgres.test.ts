import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, asc, eq, inArray } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { Pool, type PoolClient } from "pg";
import * as s from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
import type { FinalShipmentPackedUnit } from "./services/seaExpressSettlement";

type QaDb = NodePgDatabase<typeof s>;
type QaTx = Parameters<Parameters<QaDb["transaction"]>[0]>[0];
const io = vi.hoisted(() => {
  const forbidden = (..._args: unknown[]): never => { throw new Error("V398_QA_UNINJECTED_DB_OR_IO_FORBIDDEN"); };
  const names = ["getDb", "withTransaction", "getPackagesByIds", "getUserById", "getUserPermissions", "getSettingByKey", "getMemberLevelByCode", "createNotification", "reserveNextShipmentNumber", "createShipment", "getShipmentById", "listShipmentsByUser", "updateShipment", "getShipmentPackages", "updatePackage", "listRecipientsByUser", "getOrCreateWallet", "atomicDeductBalance", "atomicDeductPoints", "atomicAddBalance", "atomicAddPoints", "createTransaction", "createPayment", "getPaymentByShipmentId", "listServiceItems", "getAdminUsersWithLine", "createShipmentBoxes", "listShipmentBoxes", "listShipmentStatusEvents"] as const;
  const db = Object.fromEntries(names.map(name => [name, vi.fn(forbidden)])) as Record<typeof names[number], ReturnType<typeof vi.fn>>;
  const provider = vi.fn(forbidden);
  const facade = new Proxy(db, { get: (target, key) => key === "then" ? undefined : key in target ? Reflect.get(target, key) : forbidden });
  const remote = new Proxy({}, { get: (_target, key) => key === "then" ? undefined : provider });
  return { forbidden, db, facade, provider, remote };
});
// BOTH exact façade spellings resolve only to this injected local transaction.
vi.mock("./db", () => io.facade);
vi.mock("./db.ts", () => io.facade);
vi.mock("./db/core", () => { throw new Error("V398_QA_DEFAULT_DB_CORE_FORBIDDEN"); });
vi.mock("./db/core.ts", () => { throw new Error("V398_QA_DEFAULT_DB_CORE_FORBIDDEN"); });
vi.mock("./_core/env", () => ({ ENV: {} }));
vi.mock("./_core/env.ts", () => ({ ENV: {} }));
vi.mock("./_core/sdk", () => { throw new Error("V398_QA_SDK_FORBIDDEN"); });
vi.mock("./linePush", () => io.remote);
vi.mock("./linePush.ts", () => io.remote);
vi.mock("./_core/notification", () => io.remote);
vi.mock("./services/ecpay", () => io.remote);
vi.mock("./services/ecpay.ts", () => io.remote);
vi.mock("./services/newebpay", () => io.remote);
vi.mock("./services/newebpay.ts", () => io.remote);
vi.mock("./services/sinopac", () => io.remote);
vi.mock("./services/sinopac.ts", () => io.remote);
vi.mock("./services/amego", () => io.remote);
vi.mock("./services/amego.ts", () => io.remote);
vi.mock("./services/autoInvoice", () => io.remote);
vi.mock("./services/autoInvoice.ts", () => io.remote);
vi.mock("./services/clientFeatureFlags", () => ({ getClientPaymentFeatureFlags: async () => ({ walletEnabled: true, ecpayEnabled: true, newebpayEnabled: true, sinopacEnabled: true }) }));
import { shipmentsRouter } from "./routers/shipments";
import { confirmSeaExpressPacking } from "./services/confirmSeaExpressPacking";
import { lockSeaExpressFinancialContext, reserveSeaExpressPayment } from "./services/seaExpressFinancialGuard";
import { assertSeaSettlementReady, calculateConfirmedSeaSettlement, readSeaSettlementContext } from "./services/seaExpressSettlement";
import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from "./services/pricing";

function authorized(value: string | undefined): string {
  if (!value) throw new Error("V398_QA_DEDICATED_URL_REQUIRED");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("V398_QA_INVALID_URL"); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || url.hostname !== "127.0.0.1" || url.port !== "5432" || url.pathname !== "/v394_qa" || url.search || url.hash) throw new Error("V398_QA_UNAUTHORIZED_TARGET");
  return value;
}
function blockExternalIo() {
  const connect = Socket.prototype.connect;
  vi.spyOn(Socket.prototype, "connect").mockImplementation(function (this: Socket, ...args: unknown[]): Socket {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const options = first !== null && typeof first === "object" ? first as Record<string, unknown> : null;
    const host = options?.host ?? (typeof first === "number" ? args[1] : undefined);
    const port = options?.port ?? first;
    if (host !== "127.0.0.1" || String(port) !== "5432" || options?.path !== undefined) throw new Error("V398_QA_NONLOCAL_SOCKET_FORBIDDEN");
    return Reflect.apply(connect, this, args) as Socket;
  });
  vi.spyOn(http, "request").mockImplementation(io.provider);
  vi.spyOn(http, "get").mockImplementation(io.provider);
  vi.spyOn(https, "request").mockImplementation(io.provider);
  vi.spyOn(https, "get").mockImplementation(io.provider);
  vi.stubGlobal("fetch", io.provider);
}
const storage = new AsyncLocalStorage<QaDb | QaTx>();
function injected(): QaDb | QaTx { return storage.getStore() ?? io.forbidden(); }
const rates = normalizeRateConfig({ ...DEFAULT_RATE_CONFIG,
  categories: { ...DEFAULT_RATE_CONFIG.categories, express: { name: "QA明確海快", description: "Synthetic", pricingMode: "sea_express", weightRate: 52, volumeRate: 52 } },
  seaExpress: { ...DEFAULT_RATE_CONFIG.seaExpress, volumeDivisor: 9000, minWeightForFreeDelivery: 10, underweightDeliveryFee: 100, maxPackedWeight: 30, minimumCharge: 0 },
});
type Fixture = { prefix: string; owner: s.User; staff: s.User; warehouse: s.Warehouse; parcels: s.Package[]; shipmentId: number; shipmentNo: string };
const ownership = new Set<number>();
let nextNumber = 0;
let numberPrefix = "";
let fixtureRates = rates;
function installFacade() {
  io.db.getDb.mockImplementation(async () => injected());
  io.db.withTransaction.mockImplementation(async (run: (tx: QaTx) => Promise<unknown>) => injected().transaction(tx => storage.run(tx, () => run(tx))));
  io.db.getPackagesByIds.mockImplementation(async (ids: number[]) => injected().select().from(s.packages).where(inArray(s.packages.id, ids)).orderBy(asc(s.packages.id)));
  io.db.getUserById.mockImplementation(async (id: number) => { if (!ownership.has(id)) return io.forbidden(); return (await injected().select().from(s.users).where(eq(s.users.id, id)))[0] ?? null; });
  io.db.getUserPermissions.mockImplementation(async (id: number) => (await io.db.getUserById(id))?.permissions ?? []);
  io.db.getSettingByKey.mockImplementation(async (key: string) => { if (key !== "rates_config") return io.forbidden(); return { value: structuredClone(fixtureRates) }; });
  io.db.getMemberLevelByCode.mockImplementation(async (code: string) => { if (code !== "NORMAL") return io.forbidden(); return null; });
  io.db.createNotification.mockImplementation(async (values: typeof s.notifications.$inferInsert) => { if (!ownership.has(values.userId)) return io.forbidden(); const [row] = await injected().insert(s.notifications).values(values).returning({ id: s.notifications.id }); return row.id; });
  // Number allocation is outside this bounded test. Only a unique synthetic number
  // is injected; no current-day counter or existing system setting is modified.
  io.db.reserveNextShipmentNumber.mockImplementation(async () => ({ shipmentNo: `${numberPrefix}_S${++nextNumber}`, numberScheme: "V398_QA_ONLY", businessDate: null, dailySequence: null }));
}
function caller(owner: s.User) {
  return shipmentsRouter.createCaller({ user: owner, req: { headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] });
}
async function fixture(db: QaDb | QaTx, exactRules = false): Promise<Fixture> {
  fixtureRates = exactRules ? normalizeRateConfig({ ...rates, seaExpress: { ...rates.seaExpress, caiVolumeDivisor: 27000 } }) : rates;
  const prefix = `V398PG_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  numberPrefix = prefix;
  const [warehouse] = await db.insert(s.warehouses).values({ code: prefix, name: "QA local warehouse", recipient: "QA", phone: "QA_NOT_PHONE", address: "QA never deliver", isActive: true, isDefault: false }).returning();
  const [owner, staff] = await db.insert(s.users).values([
    { openId: `${prefix}_OWNER`, name: "QA member", email: "qa@example.invalid", permissions: [] },
    { openId: `${prefix}_STAFF`, name: "QA staff", email: "staff@example.invalid", role: "admin", permissions: ["shipments", "invoices"] },
  ]).returning();
  ownership.add(owner.id); ownership.add(staff.id);
  const parcels = await db.insert(s.packages).values([1, 2].map(n => ({ trackingNumber: `${prefix}_P${n}`, productName: "QA source-only 4kg", userId: owner.id, warehouseId: warehouse.id, status: "RECEIVED", billingCategory: "express", productUrl: "https://example.invalid/qa-never-fetch", arrivedBoxesJson: [{ boxNumber: 1, type: "express", weight: 4, length: 200, width: 200, height: 200 }] }))).returning();
  const draft = await caller(owner).create({ packageIds: parcels.map(p => p.id), warehouseId: warehouse.id, paymentMethod: "TRANSFER", disclaimerAgreed: true, recipientName: "QA", phone: "QA_NOT_PHONE", shippingAddress: "QA never deliver", idNumber: "QA_NOT_ID" });
  return { prefix, owner, staff, warehouse, parcels, shipmentId: draft.id, shipmentNo: draft.shipmentNo };
}
function unit(f: Fixture, weight = 8, dimensions = [60, 30, 60]): FinalShipmentPackedUnit {
  return { id: `${f.prefix}_FINAL`, packingUnit: "final_packed_unit", measurementStatus: "measured", length: dimensions[0], width: dimensions[1], height: dimensions[2], weight, sources: f.parcels.map(p => ({ packageId: p.id, sourceBoxNumber: 1 })) };
}
function confirm(f: Fixture, packed = unit(f), revision = 1) { return confirmSeaExpressPacking({ shipmentId: f.shipmentId, expectedRevision: revision, warehouseId: f.warehouse.id, packedUnits: [packed], note: "QA trustworthy warehouse measurement; never ship" }, { id: f.staff.id, email: f.staff.email }); }
async function state(db: QaDb | QaTx, f: Fixture) {
  const uid = [f.owner.id, f.staff.id];
  return {
    shipments: await db.select().from(s.shipments).where(eq(s.shipments.id, f.shipmentId)),
    packages: await db.select().from(s.packages).where(inArray(s.packages.id, f.parcels.map(p => p.id))).orderBy(asc(s.packages.id)),
    boxes: await db.select().from(s.shipmentBoxes).where(eq(s.shipmentBoxes.shipmentId, f.shipmentId)).orderBy(asc(s.shipmentBoxes.id)),
    payments: await db.select().from(s.payments).where(and(eq(s.payments.relatedType, "shipment"), eq(s.payments.relatedId, f.shipmentId))).orderBy(asc(s.payments.id)),
    invoices: await db.select().from(s.invoices).where(eq(s.invoices.shipmentId, f.shipmentId)).orderBy(asc(s.invoices.id)),
    transfers: await db.select().from(s.bankTransfers).where(inArray(s.bankTransfers.userId, uid)).orderBy(asc(s.bankTransfers.id)),
    events: await db.select().from(s.shipmentStatusEvents).where(eq(s.shipmentStatusEvents.shipmentId, f.shipmentId)).orderBy(asc(s.shipmentStatusEvents.id)),
    audits: await db.select().from(s.activityLogs).where(inArray(s.activityLogs.userId, uid)).orderBy(asc(s.activityLogs.id)),
    notifications: await db.select().from(s.notifications).where(inArray(s.notifications.userId, uid)).orderBy(asc(s.notifications.id)),
    outbox: await db.select().from(s.notificationOutbox).where(inArray(s.notificationOutbox.userId, uid)).orderBy(asc(s.notificationOutbox.id)),
  };
}
function noRemote() {
  expect(io.provider).not.toHaveBeenCalled();
  for (const name of ["createPayment", "atomicDeductBalance", "atomicDeductPoints", "createTransaction", "getOrCreateWallet"] as const) expect(io.db[name]).not.toHaveBeenCalled();
}
let pool: Pool;
let coordinator: PoolClient;
let db: QaDb;
let globalLocked = false;
let outerRollbacks = 0;
let cleanupRuns = 0;
async function rollbackCase(run: (tx: QaTx, f: Fixture) => Promise<void>, exactRules = false) {
  const marker = new Error("V398_QA_OUTER_ROLLBACK_ONLY");
  let f: Fixture | undefined;
  let failure: unknown;
  try {
    await db.transaction(tx => storage.run(tx, async () => { f = await fixture(tx, exactRules); await run(tx, f); noRemote(); throw marker; }));
  } catch (error) { if (error !== marker) failure = error; }
  if (!f) throw new Error("V398_QA_FIXTURE_REQUIRED");
  const rows = await state(db, f);
  expect(Object.values(rows).every(value => value.length === 0)).toBe(true);
  expect(await db.select().from(s.users).where(inArray(s.users.id, [f.owner.id, f.staff.id]))).toEqual([]);
  expect(await db.select().from(s.warehouses).where(eq(s.warehouses.id, f.warehouse.id))).toEqual([]);
  outerRollbacks++;
  console.log(`V398_POSTGRES_QA OUTER_ROLLBACK ${outerRollbacks} fixture=${f.prefix} residual=0 tables=12`);
  if (failure) throw failure;
}
function paymentInput(f: Fixture, amount: unknown = "724.00") { return { relatedType: "shipment" as const, relatedId: f.shipmentId, amount, merchantTradeNo: `TRANSFER-${f.shipmentNo}`, paymentMethod: "transfer" as const, gateway: "transfer" as const }; }
// Independent configurable lock-fixture only: explicit cai divisor=27000,
// CBM=.03 (display rounded), CAI=1. Never alter/round the original 724 snapshot.
function exactUnit(f: Fixture, weight = 8) { return unit(f, weight, [30, 30, 30]); }
function defer() { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; }
async function assertWaiting(observer: PoolClient, waiter: number, blocker: number) {
  for (let attempt = 0; attempt < 150; attempt++) {
    const result = await observer.query<{ blocked: boolean; waiting: boolean }>("SELECT $2::int = ANY(pg_blocking_pids($1::int)) AS blocked, wait_event_type = 'Lock' AS waiting FROM pg_stat_activity WHERE pid = $1", [waiter, blocker]);
    if (result.rows[0]?.blocked && result.rows[0]?.waiting) {
      console.log("V398_POSTGRES_QA REAL_PARENT_LOCK observed pg_blocking_pids + wait_event_type=Lock"); return;
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error("V398_QA_EXPECTED_REAL_POSTGRES_LOCK_WAIT");
}
// Discovery is restricted to rows owned by these two freshly-created users.
// Deletion uses only the exact IDs captured here, never broad prefix/user deletes.
async function cleanupCommitted(f: Fixture) {
  await db.transaction(async tx => {
    const owned = await state(tx, f);
    console.log(`V398_POSTGRES_QA CLEANUP_IDS ${JSON.stringify({ prefix: f.prefix, warehouse: f.warehouse.id, users: [f.owner.id, f.staff.id], shipments: [f.shipmentId], packages: f.parcels.map(p => p.id), boxes: owned.boxes.map(r => r.id), payments: owned.payments.map(r => r.id), invoices: owned.invoices.map(r => r.id), transfers: owned.transfers.map(r => r.id), events: owned.events.map(r => r.id), audits: owned.audits.map(r => r.id), notifications: owned.notifications.map(r => r.id), outbox: owned.outbox.map(r => r.id) })}`);
    const remove = async (table: Parameters<QaTx["delete"]>[0], ids: number[], column: AnyPgColumn) => {
      if (ids.length) await tx.delete(table).where(inArray(column, ids));
    };
    await remove(s.notificationOutbox, owned.outbox.map(r => r.id), s.notificationOutbox.id);
    await remove(s.notifications, owned.notifications.map(r => r.id), s.notifications.id);
    await remove(s.activityLogs, owned.audits.map(r => r.id), s.activityLogs.id);
    await remove(s.shipmentStatusEvents, owned.events.map(r => r.id), s.shipmentStatusEvents.id);
    await remove(s.bankTransfers, owned.transfers.map(r => r.id), s.bankTransfers.id);
    await remove(s.invoices, owned.invoices.map(r => r.id), s.invoices.id);
    await remove(s.payments, owned.payments.map(r => r.id), s.payments.id);
    await remove(s.shipmentBoxes, owned.boxes.map(r => r.id), s.shipmentBoxes.id);
    await remove(s.packages, f.parcels.map(r => r.id), s.packages.id);
    await remove(s.shipments, [f.shipmentId], s.shipments.id);
    await remove(s.users, [f.staff.id, f.owner.id], s.users.id);
    await remove(s.warehouses, [f.warehouse.id], s.warehouses.id);
  });
  const remaining = await state(db, f);
  expect(Object.values(remaining).every(value => value.length === 0)).toBe(true);
  expect(await db.select().from(s.users).where(inArray(s.users.id, [f.owner.id, f.staff.id]))).toEqual([]);
  expect(await db.select().from(s.warehouses).where(eq(s.warehouses.id, f.warehouse.id))).toEqual([]);
  cleanupRuns++;
  console.log(`V398_POSTGRES_QA EXACT_ID_CLEANUP ${cleanupRuns} fixture=${f.prefix} residual=0 tables=12`);
}

describe("V398 dedicated target validation (offline)", () => {
  it.each([undefined, "", "malformed", "mysql://127.0.0.1:5432/v394_qa", "postgres://localhost:5432/v394_qa", "postgres://192.0.2.1:5432/v394_qa", "postgres://127.0.0.1/v394_qa", "postgres://127.0.0.1:5433/v394_qa", "postgres://127.0.0.1:5432/other", "postgres://127.0.0.1:5432/v394_qa?host=192.0.2.1", "postgres://127.0.0.1:5432/v394_qa#x", "postgres://127.0.0.1:5432/v394_qa/"])("refuses unauthorized candidate %# before Pool creation", value => expect(() => authorized(value)).toThrow());
  it.each(["postgres", "postgresql"])("accepts only exact local %s syntax", protocol => expect(authorized(`${protocol}://127.0.0.1:5432/v394_qa`)).toBe(`${protocol}://127.0.0.1:5432/v394_qa`));
});

describe.skipIf(process.env.V394_MALL_POSTGRES_QA !== "1" || process.env.V398_SEA_POSTGRES_QA !== "1")("V398 actual local PostgreSQL sea acceptance", () => {
  beforeAll(async () => {
    blockExternalIo(); installFacade();
    pool = new Pool({ connectionString: authorized(process.env.V394_TEST_DATABASE_URL), ssl: false, max: 3, connectionTimeoutMillis: 5000, idleTimeoutMillis: 1000, options: "-c statement_timeout=15000 -c lock_timeout=8000 -c timezone=UTC" });
    coordinator = await pool.connect();
    const identity = await coordinator.query("SELECT current_database() AS db, host(inet_server_addr()) AS host, inet_server_port() AS port");
    expect(identity.rows).toEqual([{ db: "v394_qa", host: "127.0.0.1", port: 5432 }]);
    await coordinator.query("SELECT pg_advisory_lock(hashtext('v394:test-global'))"); globalLocked = true;
    db = drizzle(coordinator, { schema: s });
    console.log("V398_POSTGRES_QA IDENTITY host=127.0.0.1 port=5432 database=v394_qa; global advisory mutex acquired");
  }, 30000);
  afterAll(async () => {
    try { noRemote(); console.log(`V398_POSTGRES_QA SUMMARY outerRollbacks=${outerRollbacks} exactIdCleanups=${cleanupRuns} remoteCalls=${io.provider.mock.calls.length}`); }
    finally { try { if (coordinator && globalLocked) await coordinator.query("SELECT pg_advisory_unlock(hashtext('v394:test-global'))"); } finally { coordinator?.release(); await pool?.end(); vi.restoreAllMocks(); vi.unstubAllGlobals(); } }
  });
  it("actual create: source-only draft is payable-null; no payment/invoice/wallet debit and financial reservation rejects", async () => rollbackCase(async (tx, f) => {
    const before = await state(tx, f);
    expect(before.shipments[0]).toMatchObject({ totalCost: null, totalWeight: null, totalCbm: null, totalCai: null, status: "PENDING_PAYMENT", revision: 1, transactionId: null, pointsUsed: "0.00", pointsDiscount: "0.00", breakdownJson: { measurementStatus: "packing_required", finalTotal: null, requiresFinalPackingMeasurement: true } });
    expect(before.boxes).toHaveLength(2); expect(before.payments).toEqual([]); expect(before.invoices).toEqual([]);
    expect(before.packages.every(p => p.shipmentId === f.shipmentId && p.status === "SHIPPED")).toBe(true);
    await expect(reserveSeaExpressPayment(paymentInput(f), { role: "MEMBER", id: f.owner.id })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(await state(tx, f)).toEqual(before);
  }));
  it("actual final packing: 4+4=8kg, outer 60x30x60 /9000=12kg, 52/kg=624 + once100=724", async () => rollbackCase(async (tx, f) => {
    const result = await confirm(f);
    expect(result).toMatchObject({ totalCost: 724, totalActualWeight: 8, revision: 2, breakdown: { subtotal: 624, totalDeliveryFee: 100, finalTotal: 724 } });
    expect(result.breakdown.packages).toHaveLength(1);
    expect(result.breakdown.packages[0]).toMatchObject({ weight: 8, volumetricWeight: 12, chargeableWeight: 12, freight: 624, deliveryFee: 100, volumeCm3: 108000 });
    const persisted = await state(tx, f);
    expect(persisted.shipments[0]).toMatchObject({ totalCost: 724, revision: 2, breakdownJson: { packingVerification: { source: "warehouse_admin", actorUserId: f.staff.id, confirmedRevision: 2 } } });
    expect(persisted.payments).toHaveLength(1); expect(persisted.payments[0]).toMatchObject({ amount: "724.00", merchantTradeNo: `TRANSFER-${f.shipmentNo}`, status: "pending" });
    expect(persisted.events.filter(e => e.action === "SEA_PACKING_VERIFIED")).toHaveLength(1); expect(persisted.audits).toHaveLength(1);
  }));
  it("inclusive 10kg final actual weight has no small-package delivery charge", async () => rollbackCase(async (tx, f) => {
    const result = await confirm(f, unit(f, 10, [30, 30, 30]));
    expect(result.totalCost).toBe(520); expect(result.breakdown.totalDeliveryFee).toBe(0); expect(result.breakdown.surcharges).toEqual([]);
    expect((await state(tx, f)).payments[0].amount).toBe("520.00");
  }));
  it("31kg rejected by actual service transaction; draft, source bindings, payments, events and audit unchanged", async () => rollbackCase(async (tx, f) => {
    const before = await state(tx, f);
    await expect(confirm(f, unit(f, 31))).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("30kg") });
    expect(await state(tx, f)).toEqual(before);
  }));
  it("successful measured/payment/event/audit writes are undone by real PostgreSQL SAVEPOINT rollback", async () => rollbackCase(async (tx, f) => {
    const before = await state(tx, f), marker = new Error("V398_QA_INJECTED_AFTER_REAL_WRITES");
    await expect(tx.transaction(nested => storage.run(nested, async () => { await confirm(f); expect((await state(nested, f)).payments).toHaveLength(1); throw marker; }))).rejects.toBe(marker);
    expect(await state(tx, f)).toEqual(before);
  }));
  it("REGRESSION: actual 724 confirmed snapshot must remain financially ready after PostgreSQL real round-trip", async () => rollbackCase(async (tx, f) => {
    await confirm(f);
    const row = (await state(tx, f)).shipments[0];
    const context = readSeaSettlementContext(row.breakdownJson);
    if (!context) throw new Error("V398_QA_CONTEXT_REQUIRED");
    const replay = calculateConfirmedSeaSettlement(context, [unit(f)]);
    console.log(`V398_POSTGRES_QA REAL_ROUNDTRIP storedCbm=${row.totalCbm} canonicalCbm=${replay.totalCbm} storedCai=${row.totalCai} canonicalCai=${replay.totalVolumetricCai}`);
    // Intentionally remains red until product owner fixes persistence/readiness
    // mismatch. No changed safety expectation, skip, rounding or DB schema edit.
    expect(() => assertSeaSettlementReady(row)).not.toThrow();
  }));
  it("independent exact-representable fixture: guard rejects 1; adopts one warehouse payment and replays reservation", async () => rollbackCase(async (tx, f) => {
    await confirm(f, exactUnit(f)); const before = await state(tx, f);
    await expect(reserveSeaExpressPayment(paymentInput(f, "1.00"), { role: "MEMBER", id: f.owner.id })).rejects.toMatchObject({ code: "BAD_REQUEST", message: "SEA_CANONICAL_AMOUNT_MISMATCH" });
    expect(await state(tx, f)).toEqual(before);
    const reserved = await reserveSeaExpressPayment(paymentInput(f, "516.00"), { role: "MEMBER", id: f.owner.id });
    expect(reserved.handled).toBe(true); if (!reserved.handled) throw new Error("V398_QA_GUARD_NOT_HANDLED");
    expect(reserved.value.identity.amount).toBe("516.00"); expect(reserved.value.payment.id).toBe(before.payments[0].id); expect(reserved.value.mayDispatch).toBe(false);
    const stable = await state(tx, f);
    const replay = await reserveSeaExpressPayment({ ...paymentInput(f, "516.00"), existingPaymentId: reserved.value.payment.id }, { role: "MEMBER", id: f.owner.id });
    expect(replay).toEqual(reserved); expect(await state(tx, f)).toEqual(stable); expect(stable.payments).toHaveLength(1); expect(stable.transfers).toHaveLength(1);
  }, true));
  it("exact-representable independent fixture: two real connections protect empty-payment parent in BOTH orders; exact-ID cleanup", async () => {
    const a = await pool.connect(), b = await pool.connect();
    let f: Fixture | undefined;
    const da = drizzle(a, { schema: s }), dbb = drizzle(b, { schema: s });
    const aid = (await a.query("SELECT pg_backend_pid() AS pid")).rows[0].pid as number;
    const bid = (await b.query("SELECT pg_backend_pid() AS pid")).rows[0].pid as number;
    try {
      expect(aid).not.toBe(bid);
      for (const client of [a, b]) {
        const identity = await client.query("SELECT current_database() AS db, host(inet_server_addr()) AS host, inet_server_port() AS port");
        expect(identity.rows).toEqual([{ db: "v394_qa", host: "127.0.0.1", port: 5432 }]);
      }
      console.log("V398_POSTGRES_QA TWO_DISTINCT_BACKENDS SQL identity rechecked for both transaction connections");
      // Only uniquely-prefixed synthesized data is committed for cross-connection visibility.
      f = await da.transaction(tx => storage.run(tx, () => fixture(tx, true)));
      const target = f;
      await storage.run(da, () => confirm(target, exactUnit(target)));
      // Remove ONLY the confirmation-created synthetic payment so the mutex is
      // tested with zero child financial rows; measured trusted snapshot remains.
      await da.transaction(async tx => { const rows = await state(tx, target); expect(rows.payments).toHaveLength(1); await tx.delete(s.payments).where(eq(s.payments.id, rows.payments[0].id)); });
      const ready = defer(), release = defer();
      let firstError: unknown;
      const first = da.transaction(tx => storage.run(tx, async () => {
        const context = await lockSeaExpressFinancialContext(tx, target.shipmentId, { role: "MEMBER", id: target.owner.id });
        expect(context?.payments).toEqual([]); ready.resolve(); await release.promise;
        const result = await reserveSeaExpressPayment(paymentInput(target, "516.00"), { role: "MEMBER", id: target.owner.id });
        expect(result.handled).toBe(true); return result;
      })).catch(error => { firstError = error; ready.resolve(); throw error; });
      // Attach handlers immediately: no rejected background promise is left unobserved.
      const firstSettled = first.then(value => ({ ok: true as const, value }), error => ({ ok: false as const, error }));
      await ready.promise;
      let second: Promise<{ ok: true; value: Awaited<ReturnType<typeof confirm>> } | { ok: false; error: unknown }> | undefined;
      let waitError: unknown;
      try {
        if (firstError) throw firstError;
        second = storage.run(dbb, () => confirm(target, exactUnit(target, 10), 2)).then(value => ({ ok: true as const, value }), error => ({ ok: false as const, error }));
        await assertWaiting(coordinator, bid, aid);
      } catch (error) { waitError = error; } finally { release.resolve(); }
      const r1 = await firstSettled, r2 = await second;
      if (waitError) throw waitError;
      expect(r1.ok).toBe(true); expect(r2?.ok).toBe(false);
      if (r2 && !r2.ok) expect(r2.error).toMatchObject({ code: "CONFLICT", message: expect.stringContaining("終包量測僅限") });
      const reserved = await state(db, target);
      expect(reserved.shipments[0]).toMatchObject({ totalCost: 516, revision: 2 }); expect(reserved.payments).toHaveLength(1); expect(reserved.payments[0].amount).toBe("516.00"); expect(reserved.transfers).toHaveLength(1);
      console.log("V398_POSTGRES_QA INTERLEAVING exact-fixture reservation-first: remeasurement waited then rejected; payment=516.00 count=1");
      // Clean this committed fixture BEFORE creating the reverse-order fixture.
      await cleanupCommitted(target); f = undefined;
      f = await da.transaction(tx => storage.run(tx, () => fixture(tx, true)));
      const reverse = f, measured = defer(), commit = defer();
      let measureError: unknown;
      const measurement = da.transaction(tx => storage.run(tx, async () => { const result = await confirm(reverse, exactUnit(reverse)); measured.resolve(); await commit.promise; return result; }))
        .catch(error => { measureError = error; measured.resolve(); throw error; });
      const measurementSettled = measurement.then(value => ({ ok: true as const, value }), error => ({ ok: false as const, error }));
      await measured.promise;
      let reservation: Promise<{ ok: true; value: Awaited<ReturnType<typeof reserveSeaExpressPayment>> } | { ok: false; error: unknown }> | undefined;
      waitError = undefined;
      try {
        if (measureError) throw measureError;
        reservation = storage.run(dbb, () => reserveSeaExpressPayment(paymentInput(reverse, "516.00"), { role: "MEMBER", id: reverse.owner.id })).then(value => ({ ok: true as const, value }), error => ({ ok: false as const, error }));
        await assertWaiting(coordinator, bid, aid);
      } catch (error) { waitError = error; } finally { commit.resolve(); }
      const mr = await measurementSettled, pr = await reservation;
      if (waitError) throw waitError;
      expect(mr.ok).toBe(true); expect(pr?.ok).toBe(true);
      const result = await state(db, reverse);
      expect(result.payments).toHaveLength(1); expect(result.payments[0].amount).toBe("516.00"); expect(result.transfers).toHaveLength(1); expect(result.shipments[0].revision).toBe(2);
      console.log("V398_POSTGRES_QA INTERLEAVING exact-fixture measurement-first: payment waited then adopted committed exact warehouse row; count=1");
      noRemote();
    } finally { try { if (f) await cleanupCommitted(f); } finally { a.release(); b.release(); } }
  }, 60000);
});
