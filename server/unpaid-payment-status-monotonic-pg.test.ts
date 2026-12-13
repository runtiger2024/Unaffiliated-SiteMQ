import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { asc, eq, getTableColumns } from "drizzle-orm";
import { readFileSync } from "node:fs";

// Run with ../tools/payment-monotonic/vitest.config.mts. That loader replaces ONLY
// getDb's connection binding. updatePayment, its routing read, locks, SQL, refund
// guard, original APPROVED capture and cancelled late-payment writer are REAL.
// No vi.mock/spy/extraction/reimplementation of updatePayment or callback logic.
const io = vi.hoisted(() => ({ providerCalls: 0, rewardCaptures: 0 }));
vi.mock("./_core/env", () => ({ ENV: { isProduction: false } }));
vi.mock("./services/amego", () => ({
  getShipmentInvoiceMerchantIdentity: async () => { io.providerCalls++; throw Error("PROVIDER_FORBIDDEN"); },
  queryShipmentInvoiceExact: async () => { io.providerCalls++; throw Error("PROVIDER_FORBIDDEN"); },
  voidShipmentInvoiceExact: async () => { io.providerCalls++; throw Error("PROVIDER_FORBIDDEN"); },
  shipmentMerchantBan: (value: string) => {
    const match = /^AMEGO:(\d{8}):shipment-v1$/.exec(value);
    if (!match) throw Error("INVALID_SYNTHETIC_MERCHANT");
    return match[1];
  },
}));
// Out-of-round referral/protection effects only. Original provider proof capture,
// cancellation lifecycle, source locks, payment/refund guards and late events stay real.
vi.mock("./services/agentRewardBusinessBridge", async original => ({
  ...await original<any>(), returnShipmentAgentRewardSpend: async () => false,
}));
vi.mock("./services/ordinaryReferralRewardBusinessBridge", async original => ({
  ...await original<any>(),
  captureShipmentReferralRewardPayment: async () => { io.rewardCaptures++; return { state: "OFF" }; },
  expireShipmentOrdinaryReferralReward: async () => undefined,
}));
vi.mock("./services/transportProtectionOriginalBridge", async original => ({
  ...await original<any>(), captureOriginalProtectionCancellation: async () => ({ state: "OFF" }),
}));

import {
  users, warehouses, shipments, packages, payments, invoices, invoiceAllowances, wallets,
  shipmentStatusEvents, paymentProofEvents, systemSettings,
} from "../drizzle/schema";
import { updatePayment, getPaymentByMerchantTradeNo } from "./db";
import {
  submitShipmentCancellation, reviewShipmentCancellation,
  type ShipmentCancellationInvoiceAdapter, type ShipmentCancellationPaymentAdapter,
} from "./services/shipmentCancellationReview";
import { lockShipmentRow, hasFullOriginalShipmentPayment } from "./services/shipmentCompletion";
import { captureTrustedOriginalProviderPaidTx } from "./services/originalProviderPayment";
import { cashHash, cashShipmentFingerprint } from "./services/cashWalletMath";
import { unpaidHash } from "./services/shipmentUnpaidPayment";
import { encryptAES, buildTradeSha } from "./services/newebpay";

const SCHEMA = "payment_monotonic_synthetic_1213";
const SHIPMENT_NO = "LH20261213MONOTONIC001";
const MERCHANT = "MS12345678", ORIGINAL_NO = `RPAPP${(101).toString(36).toUpperCase()}`;
const TRADE_NO = "202612131801001234", KEY = "k".repeat(32), IV = "v".repeat(16);
const member = { role: "MEMBER" as const, id: 11 }, staff = { role: "STAFF" as const, id: 13 };
const tables = [
  "users", "warehouses", "shipments", "packages", "payments", "bank_transfers",
  "invoices", "invoice_allowances", "wallets", "transactions", "activity_logs",
  "shipment_status_events", "payment_proof_events", "cash_wallet_operations",
  "notifications", "notification_outbox", "admin_roles", "admin_role_assignments", "system_settings",
];
let pool: Pool | undefined, db: ReturnType<typeof drizzle>, created = false;
const identity = { gateway: "newebpay" as const, merchantTradeNo: ORIGINAL_NO, providerTradeNo: TRADE_NO, amount: "206.00" };
const success = { Status: "SUCCESS", Result: { MerchantOrderNo: ORIGINAL_NO, TradeNo: TRADE_NO, Amt: 206 } };
const forbiddenInvoiceAdapter: ShipmentCancellationInvoiceAdapter = {
  merchantIdentity: async () => { io.providerCalls++; throw Error("NO_INVOICE_PROVIDER_EXPECTED"); },
  lookup: async () => { io.providerCalls++; throw Error("NO_INVOICE_PROVIDER_EXPECTED"); },
  void: async () => { io.providerCalls++; throw Error("NO_INVOICE_PROVIDER_EXPECTED"); },
};
function intentIdentityHash(i: Record<string, any>): string {
  return cashHash([
    i.version, i.actorId, i.shipmentId, i.paymentId, i.merchantTradeNo, i.method,
    i.expectedRevision, i.revision, i.baseCents, i.feeCents, i.totalCents,
    i.operationKey, i.requestHash, i.sourceHash,
    ...(i.sourceIdentity ? [i.originalMerchantTradeNo, i.savedPaymentNo, i.sourceIdentity] : []),
  ]);
}
async function saved() { return (await db.select().from(payments).where(eq(payments.id, 101)))[0]; }
async function snapshot() {
  const out: Record<string, unknown[]> = {};
  for (const table of tables) out[table] = (await pool!.query(
    `SELECT * FROM "${SCHEMA}"."${table}" t ORDER BY to_jsonb(t)::text`
  )).rows;
  return out;
}
async function assertNoFinancialSideEffects() {
  expect(io.providerCalls).toBe(0);
  expect((await db.select().from(wallets))[0].balance).toBe("876.55");
  for (const table of ["transactions", "cash_wallet_operations", "invoices", "invoice_allowances"])
    expect((await pool!.query(`SELECT * FROM "${SCHEMA}"."${table}"`)).rows).toEqual([]);
}
async function captureSuccess() {
  await updatePayment(101, { status: "paid", paymentDate: new Date(), newebpayTradeNo: TRADE_NO,
    newebpayResponse: success, paymentGateway: "newebpay" }, identity);
  const p = await saved(), proofs = await db.select().from(paymentProofEvents);
  expect(p.status).toBe("paid");
  expect(proofs).toHaveLength(1);
  expect(proofs[0]).toMatchObject({ shipmentId: 1, eventType: "APPROVED", actorUserId: null,
    operationKey: "service:provider_paid:101", createdAt: p.paymentDate });
  expect(hasFullOriginalShipmentPayment((await db.select().from(shipments))[0], [p], proofs)).toBe(true);
}
function boundary(outcome: "PAID" | "CANCELLED") {
  return { query: vi.fn(async identity => ({ ...identity, tradeNo: TRADE_NO,
    tradeStatus: outcome === "PAID" ? "1" : "3", closeStatus: "0", backStatus: "0", outcome,
    responseHash: unpaidHash(["SYNTHETIC_QUERY", outcome]), checkedAt: new Date().toISOString(),
  })) } satisfies ShipmentCancellationPaymentAdapter;
}
async function pendingReview() {
  const view = await submitShipmentCancellation({ shipmentId: 1, expectedRevision: 3,
    operationKey: "monotonic_submit_1213", reason: "Synthetic unpaid cancellation" }, member);
  expect(view.state).toBe("PAYMENT_CHECK_REQUIRED");
  return view;
}
async function review(view: Awaited<ReturnType<typeof pendingReview>>, outcome: "PAID" | "CANCELLED") {
  const adapter = boundary(outcome);
  const result = await reviewShipmentCancellation({ shipmentId: 1, expectedRevision: view.revision,
    operationKey: `monotonic_check_${outcome.toLowerCase()}_1213`, reason: "Synthetic original query check",
    requestKey: view.requestKey!, decision: "CHECK" }, staff, forbiddenInvoiceAdapter, adapter);
  expect(adapter.query).toHaveBeenCalledTimes(1);
  return result;
}
function staleWrite(status: "pending" | "failed" | "expired") {
  return { status, paymentDate: null, newebpayTradeNo: "STALE_FAILURE_TRADE",
    newebpayResponse: { Status: "STALE_NON_PAID" }, ecpayResponse: { stale: true },
    bankCode: "STALE", vAccount: "STALE", errorMessage: "Synthetic stale callback" };
}

// Parent starts PG; no startup/discovery/install and no generic DB/provider IO here.
describe("real updatePayment monotonic original success, owned isolated PostgreSQL 17.9", () => {
  beforeAll(async () => {
    const value = process.env.CASHIER1213_TEST_DATABASE_URL;
    if (process.env.CASHIER_LOCAL_PG_QA !== "1" || process.env.DATABASE_URL || !value)
      throw Error("EXPLICIT_OWNED_LOOPBACK_PG17_REQUIRED");
    const target = new URL(value);
    if (!["postgres:", "postgresql:"].includes(target.protocol) || target.hostname !== "127.0.0.1" ||
      target.username !== "ubuntu" || target.password || target.pathname !== "/cashier_identity_synthetic" ||
      !/^\d{4,5}$/.test(target.port) || Number(target.port) <= 5432 || Number(target.port) > 65535 ||
      target.search || target.hash) throw Error("EXPLICIT_OWNED_LOOPBACK_PG17_REQUIRED");
    pool = new Pool({ connectionString: value, ssl: false, max: 6, connectionTimeoutMillis: 5000, application_name: SCHEMA,
      options: `-c search_path=${SCHEMA} -c timezone=UTC -c statement_timeout=10000 -c lock_timeout=3000` });
    const info = (await pool.query("SELECT current_database() AS db,current_user AS usr,host(inet_server_addr()) AS host,inet_server_port() AS port,current_setting('server_version_num')::int AS version")).rows[0];
    expect(info).toEqual({ db: "cashier_identity_synthetic", usr: "ubuntu", host: "127.0.0.1",
      port: Number(target.port), version: 170009 });
    console.info("PAYMENT_MONOTONIC_SYNTHETIC_PG17_ADMITTED", JSON.stringify(info));
    await pool.query(`CREATE SCHEMA "${SCHEMA}"`);
    created = true;
    await pool.query(readFileSync(new URL("./fixtures/shipment-dispatch-synthetic.sql", import.meta.url), "utf8"));
    const cashDDL = readFileSync(new URL("./fixtures/cash-wallet-public-qualified-20261211.sql", import.meta.url), "utf8");
    const matches = [...cashDDL.matchAll(/CREATE TABLE public\.cash_wallet_operations \([\s\S]*?\n\);/g)];
    expect(matches).toHaveLength(1);
    await pool.query(matches[0][0].replaceAll("public.", `"${SCHEMA}".`));
    const columns = Object.values(getTableColumns(invoiceAllowances));
    for (const column of columns) {
      if (column.enumValues?.length) await pool.query(`CREATE TYPE "${column.getSQLType()}" AS ENUM (${column.enumValues.map(v => `'${v}'`).join(",")})`);
    }
    await pool.query(`CREATE TABLE invoice_allowances (${columns.map(column =>
      `"${column.name}" ${column.getSQLType()}${column.notNull ? " NOT NULL" : ""}${column.primary ? " PRIMARY KEY" : ""}`
    ).join(",")})`);
    // Original full synthetic fixture includes system_settings. Check EVERY Drizzle column,
    // including settingGroup/settingType/description/updatedAt, rather than a partial test DDL.
    const settingColumns = (await pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name='system_settings'", [SCHEMA])).rows.map(r => r.column_name).sort();
    expect(settingColumns).toEqual(Object.values(getTableColumns(systemSettings)).map(c => c.name).sort());
    db = drizzle(pool);
    (globalThis as any)[Symbol.for("cashier1213.ownedPg.paymentMonotonic")] = db;
    expect((await pool.query("SHOW search_path")).rows[0].search_path).toBe(SCHEMA);
    vi.stubGlobal("fetch", async () => { io.providerCalls++; throw Error("ALL_NETWORK_PROVIDER_IO_FORBIDDEN"); });
  }, 30000);
  beforeEach(async () => {
    io.providerCalls = 0;
    io.rewardCaptures = 0;
    await pool!.query(`TRUNCATE ${tables.map(t => `"${SCHEMA}"."${t}"`).join(",")} RESTART IDENTITY CASCADE`);
    await db.insert(users).values([
      { id: 11, openId: "SYNTHETIC-UNPAID-OWNER", isActive: true },
      { id: 12, openId: "SYNTHETIC-UNPAID-OTHER", isActive: true },
      { id: 13, openId: "SYNTHETIC-UNPAID-STAFF", isActive: true, role: "admin" },
    ]);
    await db.insert(warehouses).values({ id: 1, code: "SYNTHETIC-UNPAID", name: "Synthetic",
      recipient: "Synthetic", phone: "0", address: "Synthetic", isActive: true });
    await db.insert(shipments).values({ id: 1, shipmentNo: SHIPMENT_NO, userId: 11, warehouseId: 1,
      recipientName: "Synthetic", phone: "0", shippingAddress: "Synthetic", idNumber: "SYNTHETIC",
      status: "PENDING_PAYMENT", revision: 3, totalCost: 200, paymentMethod: "NEWEBPAY_CREDIT",
      paymentSurcharge: "6.00", packageCount: 1, breakdownJson: { synthetic: true } });
    await db.insert(packages).values({ id: 1, trackingNumber: "SYNTHETIC-UNPAID-PARCEL",
      productName: "Synthetic", userId: 11, warehouseId: 1, shipmentId: 1, status: "SHIPPED" });
    await db.insert(payments).values({ id: 101, merchantTradeNo: ORIGINAL_NO,
      userId: 11, relatedType: "shipment", relatedId: 1, amount: "206.00",
      paymentMethod: "newebpay_credit", paymentGateway: "newebpay", status: "pending" });
    await db.insert(wallets).values({ id: 1, userId: 11, balance: "876.55" });
    await db.insert(systemSettings).values([
      { key: "newebpay_merchant_id", value: MERCHANT },
      { key: "newebpay_hash_key", value: KEY },
      { key: "newebpay_hash_iv", value: IV },
      { key: "newebpay_mode", value: "test" },
    ]);
    const plain = new URLSearchParams({ MerchantID: MERCHANT, MerchantOrderNo: ORIGINAL_NO, Amt: "206",
      CREDIT: "1", RespondType: "JSON", Version: "2.0", TimeStamp: "1797156060", ItemDesc: "SYNTHETIC ORIGINAL SHIPMENT" }).toString();
    const TradeInfo = encryptAES(plain, KEY, IV);
    const [saved] = await db.select().from(shipments).where(eq(shipments.id, 1));
    const parcels = await db.select().from(packages).orderBy(asc(packages.id));
    const operationKey = "synthetic_unpaid_intent_1213";
    const metadata = {
      version: 1, state: "READY", method: "newebpay", revision: 3, expectedRevision: 2,
      shipmentId: 1, actorId: 11, paymentId: 101, merchantTradeNo: ORIGINAL_NO,
      totalCents: "20600", baseCents: "20000", feeCents: "600", operationKey,
      requestHash: cashHash({ method: "newebpay", expectedRevision: 2, confirmationToken: "c".repeat(64), operationKey }),
      sourceHash: cashHash([cashShipmentFingerprint(saved), parcels]),
      originalMerchantTradeNo: `TRANSFER-${SHIPMENT_NO}`, savedPaymentNo: ORIGINAL_NO,
      sourceIdentity: {
        version: 1, shipmentId: 1, shipmentNo: SHIPMENT_NO, paymentId: 101, actorId: 11,
        originalMerchantTradeNo: `TRANSFER-${SHIPMENT_NO}`, currentProviderMerchantTradeNo: ORIGINAL_NO,
        originalAmountCents: "20000", originalPaymentMethod: "transfer", originalPaymentGateway: "ecpay",
        originalShipmentPaymentMethod: "TRANSFER", originalPaymentSurchargeCents: "0", originalPaymentSurchargeValue: "0.00",
        originalRevision: 2, originalSourceHash: cashHash([
          cashShipmentFingerprint({ ...saved, paymentMethod: "TRANSFER", paymentSurcharge: "0.00" }), parcels,
        ]),
      },
      form: { version: 1, actionUrl: "https://ccore.newebpay.com/MPG/mpg_gateway", fields: {
        MerchantID: MERCHANT, Version: "2.0", TradeInfo, TradeSha: buildTradeSha(TradeInfo, KEY, IV),
      } },
    };
    await db.insert(shipmentStatusEvents).values({ id: 500, shipmentId: 1, userId: 11, actorUserId: 11,
      status: "PENDING_PAYMENT", source: "app_cashier_v1", action: "APP_CASHIER_INTENT", shipmentRevision: 3,
      dedupeKey: "app_cashier_v1_original_payment", metadata: { ...metadata, identityHash: intentIdentityHash(metadata) },
      createdAt: new Date(Date.now() - 10000) });
    // Explicit ids must not make later journal ids sort before the original intent.
    await pool!.query(`SELECT setval('"${SCHEMA}".shipment_status_events_id_seq', 500, true)`);
  });
  afterAll(async () => {
    delete (globalThis as any)[Symbol.for("cashier1213.ownedPg.paymentMonotonic")];
    vi.unstubAllGlobals();
    if (pool) try { if (created) await pool.query(`DROP SCHEMA "${SCHEMA}" CASCADE`); }
    finally { await pool.end(); }
  });

  it.each(["failed", "pending", "expired"] as const)(
    "stale %s read before actual admin PAID query commit cannot overwrite original money/proof/response",
    async status => {
      const view = await pendingReview();
      // Exact callback interleaving: the failure/information writer made its unlocked
      // read while pending; admin's real query/capture transaction commits first.
      const stale = await getPaymentByMerchantTradeNo(ORIGINAL_NO);
      expect(stale?.status).toBe("pending");
      const result = await review(view, "PAID");
      expect(result).toMatchObject({ state: "PENDING_REVIEW", paid: true });
      const p = await saved(), proofs = await db.select().from(paymentProofEvents);
      expect(p.paymentDate).toBeInstanceOf(Date);
      expect(proofs).toHaveLength(1);
      expect(proofs[0]).toMatchObject({ eventType: "APPROVED", operationKey: "service:provider_paid:101" });
      const before = await snapshot();
      await updatePayment(stale!.id, staleWrite(status));
      expect(await snapshot()).toEqual(before); // Includes every evidence field and updatedAt.
      expect(hasFullOriginalShipmentPayment((await db.select().from(shipments))[0], [await saved()], proofs)).toBe(true);
      expect((await db.select().from(packages))[0]).toMatchObject({ shipmentId: 1, status: "SHIPPED" });
      await assertNoFinancialSideEffects();
    }
  );

  it("a real updater waiting on the original parent lock re-reads committed success, not its stale routing row", async () => {
    const connection = await pool!.connect();
    let writer: Promise<void> | undefined;
    try {
      await connection.query("BEGIN");
      await connection.query('SELECT id FROM shipments WHERE id=1 FOR UPDATE');
      writer = updatePayment(101, staleWrite("failed"));
      // Observe actual PostgreSQL lock waiting instead of hoping a timer made a race.
      await vi.waitFor(async () => {
        const waiting = await pool!.query("SELECT count(*)::int n FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock' AND query ILIKE '%shipments%for update%'", [SCHEMA]);
        expect(waiting.rows[0].n).toBeGreaterThan(0);
      }, { timeout: 2000, interval: 10 });
      const tx = drizzle(connection);
      const s = await lockShipmentRow(tx, 1);
      const [p] = await tx.update(payments).set({ status: "paid", paymentDate: new Date(),
        newebpayTradeNo: TRADE_NO, newebpayResponse: success }).where(eq(payments.id, 101)).returning();
      await captureTrustedOriginalProviderPaidTx(tx as unknown as Parameters<typeof captureTrustedOriginalProviderPaidTx>[0], s, p, identity, { newPendingToPaid: true });
      await connection.query("COMMIT");
      const committed = await snapshot();
      await writer;
      expect(await snapshot()).toEqual(committed);
      expect((await saved()).newebpayResponse).toEqual(success);
      expect(await db.select().from(paymentProofEvents)).toHaveLength(1);
      await assertNoFinancialSideEffects();
    } finally {
      await connection.query("ROLLBACK");
      connection.release();
      if (writer) await writer.catch(() => undefined);
    }
  });

  it.each(["failed", "pending", "expired"] as const)("paid status alone blocks %s and preserves all evidence", async status => {
    await db.update(payments).set({ status: "paid", newebpayResponse: success }).where(eq(payments.id, 101));
    const before = await snapshot();
    await updatePayment(101, staleWrite(status));
    expect(await snapshot()).toEqual(before);
  });

  it.each(["failed", "pending", "expired"] as const)("paymentDate alone blocks %s even on inconsistent pending status", async status => {
    await db.update(payments).set({ paymentDate: new Date("2026-12-01T00:00:00Z"),
      newebpayTradeNo: TRADE_NO, newebpayResponse: success }).where(eq(payments.id, 101));
    const before = await snapshot();
    await updatePayment(101, staleWrite(status));
    expect(await snapshot()).toEqual(before);
  });

  it.each(["failed", "pending", "expired"] as const)("original APPROVED proof alone blocks %s after legacy row inconsistency", async status => {
    // First capture a REAL original proof, then simulate an existing inconsistent
    // payment row. The guard preserves evidence; it does not manufacture paid/date.
    await captureSuccess();
    await db.update(payments).set({ status: "pending", paymentDate: null }).where(eq(payments.id, 101));
    const before = await snapshot();
    await updatePayment(101, staleWrite(status));
    expect(await snapshot()).toEqual(before);
    expect((await saved()).status).toBe("pending");
  });

  it("genuinely pending payment still accepts failure and its response, with no fabricated proof", async () => {
    await updatePayment(101, { status: "failed", newebpayResponse: { Status: "FAILED" }, errorMessage: "Synthetic failure" });
    expect(await saved()).toMatchObject({ status: "failed", paymentDate: null,
      newebpayResponse: { Status: "FAILED" }, errorMessage: "Synthetic failure" });
    expect(await db.select().from(paymentProofEvents)).toEqual([]);
    await assertNoFinancialSideEffects();
  });

  it("another payment's APPROVED proof is not this original payment's authority", async () => {
    await db.insert(paymentProofEvents).values({ shipmentId: 1, eventType: "APPROVED", actorUserId: null,
      operationKey: "service:provider_paid:202", requestHash: "a".repeat(64), createdAt: new Date() });
    await updatePayment(101, { status: "failed", newebpayResponse: { Status: "FAILED" } });
    expect((await saved()).status).toBe("failed");
  });

  it("ordinary verified success uses real updater and APPROVED capture; repeat preserves original date and one proof", async () => {
    const shipmentBefore = await db.select().from(shipments), parcelsBefore = await db.select().from(packages);
    await captureSuccess();
    const p = await saved(), proof = await db.select().from(paymentProofEvents);
    expect(p.newebpayResponse).toEqual(success);
    expect(io.rewardCaptures).toBe(1);
    await captureSuccess();
    expect((await saved()).paymentDate).toEqual(p.paymentDate);
    expect(await db.select().from(paymentProofEvents)).toEqual(proof);
    expect(io.rewardCaptures).toBe(1);
    expect(await db.select().from(shipments)).toEqual(shipmentBefore);
    expect(await db.select().from(packages)).toEqual(parcelsBefore);
    expect((await db.select().from(shipmentStatusEvents)).filter(e => e.action === "CANCELLATION_LATE_PAYMENT")).toEqual([]);
    await assertNoFinancialSideEffects();
  });

  it("real cancelled late success keeps one finance event; later failure/pending never revives logistics or loses success", async () => {
    const view = await pendingReview();
    expect(await review(view, "CANCELLED")).toMatchObject({ state: "CANCELLED", paid: false });
    const shipmentBefore = await db.select().from(shipments), parcelsBefore = await db.select().from(packages);
    expect(shipmentBefore[0].status).toBe("CANCELLED");
    expect(parcelsBefore[0]).toMatchObject({ shipmentId: null, status: "RECEIVED" });
    await captureSuccess();
    const paid = await saved(), proofs = await db.select().from(paymentProofEvents);
    const late = (await db.select().from(shipmentStatusEvents)).filter(e => e.action === "CANCELLATION_LATE_PAYMENT");
    expect(late).toHaveLength(1);
    expect(late[0]).toMatchObject({ status: "CANCELLED", source: "original_provider_late_payment",
      metadata: { paymentId: 101, state: "FINANCE_REVIEW_REQUIRED", amount: "206.00" } });
    const before = await snapshot();
    for (const status of ["failed", "pending", "expired"] as const) await updatePayment(101, staleWrite(status));
    expect(await snapshot()).toEqual(before);
    await captureSuccess();
    expect((await saved()).paymentDate).toEqual(paid.paymentDate);
    expect(await db.select().from(paymentProofEvents)).toEqual(proofs);
    expect((await db.select().from(shipmentStatusEvents)).filter(e => e.action === "CANCELLATION_LATE_PAYMENT")).toEqual(late);
    expect(await db.select().from(shipments)).toEqual(shipmentBefore);
    expect(await db.select().from(packages)).toEqual(parcelsBefore);
    expect(io.rewardCaptures).toBe(0);
    await assertNoFinancialSideEffects();
  });
});
