import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, getTableColumns } from "drizzle-orm";
import { readFileSync } from "node:fs";

// Only the explicitly admitted, owned loopback DB is injected. No application DB module/env.
const io = vi.hoisted(() => ({ db: null as any, providerCalls: 0 }));
vi.mock("./db", () => ({
  getDb: async () => io.db,
  withTransaction: (run: any) => io.db.transaction(run),
  getSettingByKey: async () => null,
  getUserPermissions: async () => [],
  getOrCreateWallet: async (userId: number, tx: any) => {
    const [wallet] = await tx.select().from(wallets).where(eq(wallets.userId, userId));
    if (!wallet) throw Error("SYNTHETIC_WALLET_REQUIRED");
    return wallet;
  },
}));
vi.mock("./_core/env", () => ({ ENV: { isProduction: false } }));
// No provider IO is permitted, including accidental use of the default adapter.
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
// Out-of-round referral/protection effects only. Cancellation, lifecycle, paid evidence,
// source locks, funding, cash balance/ledger/audit and notification persistence are REAL.
vi.mock("./services/agentRewardBusinessBridge", () => ({
  returnShipmentAgentRewardSpend: async () => false,
}));
vi.mock("./services/ordinaryReferralRewardBusinessBridge", () => ({
  expireShipmentOrdinaryReferralReward: async () => undefined,
}));
vi.mock("./services/transportProtectionOriginalBridge", () => ({
  captureOriginalProtectionCancellation: async () => ({ state: "OFF" }),
}));
import {
  users, warehouses, shipments, packages, payments, bankTransfers, invoices,
  invoiceAllowances, wallets, shipmentStatusEvents, paymentProofEvents,
} from "../drizzle/schema";
import { cashWalletOperations } from "../drizzle/cashWalletSchema";
import {
  getShipmentCancellation, submitShipmentCancellation, reviewShipmentCancellation,
  type ShipmentCancellationInvoiceAdapter,
} from "./services/shipmentCancellationReview";
import { cancelShipments } from "./services/shipmentCancellation";
import { updateShipmentLocked } from "./services/shipmentLifecycle";
import { lockShipmentRow, hasFullOriginalShipmentPayment } from "./services/shipmentCompletion";
import { captureWarehouseOriginalProviderPaidTx } from "./services/warehouseCompletion";
import { readShipmentCashFundingTx } from "./services/cashWalletFunding";
import { releaseShipmentCashTx } from "./services/cashWalletRelease";
import { cashHash, cashShipmentFingerprint } from "./services/cashWalletMath";

const SCHEMA = "cancellation_synthetic_1213";
const SHIPMENT_NO = "LH20261213CANCEL001";
const APPLY_ID = "00000000-0000-4000-8000-000000001213";
const member = { role: "MEMBER" as const, id: 11 };
const staff = { role: "STAFF" as const, id: 13 };
const tables = [
  "users", "warehouses", "shipments", "packages", "payments", "bank_transfers",
  "invoices", "invoice_allowances", "wallets", "transactions", "activity_logs",
  "shipment_status_events", "payment_proof_events", "cash_wallet_operations",
  "notifications", "notification_outbox", "admin_roles", "admin_role_assignments",
];
let pool: Pool | undefined;
let db: ReturnType<typeof drizzle>;
let created = false;
const forbiddenAdapter: ShipmentCancellationInvoiceAdapter = {
  merchantIdentity: async () => { io.providerCalls++; throw Error("NO_INVOICE_PROVIDER_EXPECTED"); },
  lookup: async () => { io.providerCalls++; throw Error("NO_INVOICE_PROVIDER_EXPECTED"); },
  void: async () => { io.providerCalls++; throw Error("NO_INVOICE_PROVIDER_EXPECTED"); },
};
function request(operationKey: string, expectedRevision = 3) {
  return { shipmentId: 1, expectedRevision, operationKey, reason: "Synthetic owner cancellation" };
}
async function snapshot() {
  const out: Record<string, unknown[]> = {};
  for (const table of tables) out[table] = (await pool!.query(
    `SELECT * FROM "${SCHEMA}"."${table}" t ORDER BY to_jsonb(t)::text`
  )).rows;
  return out;
}
async function noWrite(run: () => Promise<unknown>, message?: string) {
  const before = await snapshot();
  if (message) await expect(run()).rejects.toThrow(message);
  else await expect(run()).rejects.toThrow();
  expect(await snapshot()).toEqual(before);
}
async function placeholder() {
  await db.insert(invoices).values({
    id: 1, shipmentId: 1, userId: 11, orderId: `SH-${SHIPMENT_NO}`, status: "issued",
    invoiceNumber: null, invoiceDate: null, amegoResponse: null,
  });
  await db.update(shipments).set({ invoiceStatus: "issued" }).where(eq(shipments.id, 1));
}
async function assertParcel(released: boolean) {
  const [parcel] = await db.select().from(packages).where(eq(packages.id, 1));
  expect(parcel).toMatchObject({ id: 1, userId: 11, warehouseId: 1,
    shipmentId: released ? null : 1, status: released ? "RECEIVED" : "SHIPPED" });
}
async function assertNoRefund() {
  const [payment] = await db.select().from(payments).where(eq(payments.id, 101));
  expect(payment.status).toBe("paid");
  expect(payment.refundAmount).toBeNull();
  expect((await db.select().from(wallets))[0].balance).toBe("876.55");
  expect(await db.select().from(cashWalletOperations)).toEqual([]);
  expect((await pool!.query(`SELECT * FROM "${SCHEMA}".transactions`)).rows).toEqual([]);
  expect(io.providerCalls).toBe(0);
}
async function onlinePayment() {
  await db.update(payments).set({ paymentMethod: "newebpay_credit", paymentGateway: "newebpay" })
    .where(eq(payments.id, 101));
}
// Synthetic authenticated provider result is adapted at the boundary; actual receipt writer,
// original-paid validator and shipment lifecycle/fence run unmodified in one PG transaction.
async function originalPaidReceipt(advanceLifecycle: boolean) {
  return db.transaction(async tx => {
    const shipment = await lockShipmentRow(tx, 1);
    const [original] = await tx.select().from(payments).where(eq(payments.id, 101)).for("update");
    const at = new Date();
    const [paid] = await tx.update(payments).set({ status: "paid", paymentDate: at,
      newebpayTradeNo: "SYNTHETIC-ORIGINAL-PAID" }).where(eq(payments.id, original.id)).returning();
    const receipt = await captureWarehouseOriginalProviderPaidTx(tx, shipment, paid, {
      gateway: "newebpay", merchantTradeNo: original.merchantTradeNo,
      providerTradeNo: "SYNTHETIC-ORIGINAL-PAID", amount: original.amount,
    });
    expect(receipt.created).toBe(true);
    const proofs = await tx.select().from(paymentProofEvents);
    expect(hasFullOriginalShipmentPayment(shipment, [paid], proofs)).toBe(true);
    if (advanceLifecycle) await updateShipmentLocked(tx, 1, {
      status: "PENDING", paymentProof: "NEWEBPAY:SYNTHETIC-ORIGINAL-PAID",
    }, { source: "sea_financial_guard", expectedRevision: shipment.revision });
  });
}
async function approve(view: Awaited<ReturnType<typeof getShipmentCancellation>>, key: string) {
  return reviewShipmentCancellation({ ...request(key, view.revision), requestKey: view.requestKey!,
    decision: "APPROVE", reason: "Synthetic staff reviewed original funds; no refund" }, staff, forbiddenAdapter);
}
async function seedMixed() {
  const [row] = await db.select().from(shipments).where(eq(shipments.id, 1));
  const at = new Date(), key = "synthetic_cash_apply_1213", hash = cashHash({ syntheticCashApply: 1213 });
  const evidence = {
    version: 1, operationId: APPLY_ID, requestHash: hash, shipmentId: 1, userId: 11,
    actorId: 11, walletId: 1, paymentId: 101, feeCents: "20000", cashCents: "12345",
    transferCents: "7655", mode: "MIXED", balanceBeforeCents: "100000",
    balanceAfterCents: "87655", shipmentFingerprint: cashShipmentFingerprint(row),
    appliedRevision: 3, paidAt: null, appliedAt: at.toISOString(),
  };
  const result = {
    operationId: APPLY_ID, operationKey: key, shipmentId: 1, paymentId: 101, revision: 3,
    feeCents: "20000", cashAppliedCents: "12345", remainingTransferCents: "7655",
    balanceAfterCents: "87655", mode: "MIXED", paymentState: "PENDING_TRANSFER",
    shipmentStatus: "PENDING_PAYMENT", paidAt: null, eventId: 500, replayed: false,
  };
  await db.insert(shipmentStatusEvents).values({ id: 500, shipmentId: 1, userId: 11,
    actorUserId: 11, status: "PENDING_PAYMENT", source: "cash_wallet", action: "CASH_APPLIED",
    shipmentRevision: 3, dedupeKey: `cash_apply_${APPLY_ID}`, metadata: evidence, createdAt: at });
  await db.insert(cashWalletOperations).values({ id: APPLY_ID, kind: "SHIPMENT_APPLY",
    userId: 11, walletId: 1, actorId: 11, operationKey: key, requestHash: hash,
    amountCents: BigInt(12345), balanceBeforeCents: BigInt(100000), balanceAfterCents: BigInt(87655),
    shipmentId: 1, paymentId: 101, evidence, result: result as any, createdAt: at });
  await db.insert(bankTransfers).values({ userId: 11, paymentId: 101, amount: "76.55", status: "pending" });
  const funding = await db.transaction(async tx => readShipmentCashFundingTx(tx, row,
    await tx.select().from(payments)));
  // Full original payment, not the remaining transfer amount, stays authoritative.
  expect((await db.select().from(payments))[0].amount).toBe("200.00");
  expect(funding).toMatchObject({ kind: "MIXED", cashCents: "12345", transferCents: "7655",
    releaseOperationId: null, paymentId: 101 });
}

describe("shipment cancellation actual Drizzle transactions, owned isolated PostgreSQL 17.9", () => {
  beforeAll(async () => {
    const value = process.env.CASHIER1213_TEST_DATABASE_URL;
    if (process.env.CASHIER_LOCAL_PG_QA !== "1" || process.env.DATABASE_URL || !value)
      throw Error("EXPLICIT_OWNED_LOOPBACK_PG17_REQUIRED");
    const target = new URL(value);
    if (!["postgres:", "postgresql:"].includes(target.protocol) || target.hostname !== "127.0.0.1" ||
      target.username !== "ubuntu" || target.password || target.pathname !== "/cashier_identity_synthetic" ||
      !/^\d{4,5}$/.test(target.port) || Number(target.port) <= 5432 || Number(target.port) > 65535 ||
      target.search || target.hash) throw Error("EXPLICIT_OWNED_LOOPBACK_PG17_REQUIRED");
    pool = new Pool({ connectionString: value, ssl: false, max: 4, connectionTimeoutMillis: 5000,
      options: `-c search_path=${SCHEMA} -c timezone=UTC -c statement_timeout=10000 -c lock_timeout=3000` });
    const info = (await pool.query("SELECT current_database() AS db,current_user AS usr,host(inet_server_addr()) AS host,inet_server_port() AS port,current_setting('server_version_num')::int AS version")).rows[0];
    expect(info).toEqual({ db: "cashier_identity_synthetic", usr: "ubuntu", host: "127.0.0.1",
      port: Number(target.port), version: 170009 });
    console.info("CANCELLATION_SYNTHETIC_PG17_ADMITTED", JSON.stringify(info));
    await pool.query(`CREATE SCHEMA "${SCHEMA}"`);
    created = true;
    await pool.query(readFileSync(new URL("./fixtures/shipment-dispatch-synthetic.sql", import.meta.url), "utf8"));
    const cashDDL = readFileSync(new URL("./fixtures/cash-wallet-public-qualified-20261211.sql", import.meta.url), "utf8");
    const matches = [...cashDDL.matchAll(/CREATE TABLE public\.cash_wallet_operations \([\s\S]*?\n\);/g)];
    expect(matches).toHaveLength(1);
    await pool.query(matches[0][0].replaceAll("public.", `"${SCHEMA}".`));
    // Missing fixture table: generate every column/type from the real Drizzle schema.
    const columns = Object.values(getTableColumns(invoiceAllowances));
    for (const column of columns) {
      if (column.enumValues?.length) await pool.query(`CREATE TYPE "${column.getSQLType()}" AS ENUM (${column.enumValues.map(v => `'${v}'`).join(",")})`);
    }
    await pool.query(`CREATE TABLE invoice_allowances (${columns.map(column =>
      `"${column.name}" ${column.getSQLType()}${column.notNull ? " NOT NULL" : ""}${column.primary ? " PRIMARY KEY" : ""}`
    ).join(",")})`);
    db = drizzle(pool);
    io.db = db;
    expect((await pool.query("SHOW search_path")).rows[0].search_path).toBe(SCHEMA);
  }, 30000);
  beforeEach(async () => {
    io.providerCalls = 0;
    await pool!.query(`TRUNCATE ${tables.map(t => `"${SCHEMA}"."${t}"`).join(",")} RESTART IDENTITY CASCADE`);
    await db.insert(users).values([
      { id: 11, openId: "SYNTHETIC-CANCEL-OWNER", isActive: true },
      { id: 12, openId: "SYNTHETIC-CANCEL-OTHER", isActive: true },
      { id: 13, openId: "SYNTHETIC-CANCEL-STAFF", isActive: true, role: "admin" },
    ]);
    await db.insert(warehouses).values({ id: 1, code: "SYNTHETIC-CANCEL", name: "Synthetic",
      recipient: "Synthetic", phone: "0", address: "Synthetic", isActive: true });
    await db.insert(shipments).values({ id: 1, shipmentNo: SHIPMENT_NO, userId: 11, warehouseId: 1,
      recipientName: "Synthetic", phone: "0", shippingAddress: "Synthetic", idNumber: "SYNTHETIC",
      status: "PENDING_PAYMENT", revision: 3, totalCost: 200, paymentMethod: "TRANSFER",
      packageCount: 1, breakdownJson: { synthetic: true } });
    await db.insert(packages).values({ id: 1, trackingNumber: "SYNTHETIC-CANCEL-PARCEL",
      productName: "Synthetic", userId: 11, warehouseId: 1, shipmentId: 1, status: "SHIPPED" });
    await db.insert(payments).values({ id: 101, merchantTradeNo: `TRANSFER-${SHIPMENT_NO}`,
      userId: 11, relatedType: "shipment", relatedId: 1, amount: "200.00",
      paymentMethod: "transfer", paymentGateway: "transfer", status: "pending" });
    await db.insert(wallets).values({ id: 1, userId: 11, balance: "876.55" });
  });
  afterAll(async () => {
    io.db = null;
    if (pool) try { if (created) await pool.query(`DROP SCHEMA "${SCHEMA}" CASCADE`); }
    finally { await pool.end(); }
  });

  it("owner cancels unpaid empty issued placeholder; original parcel returns once; replay/revision/foreign owner are zero-write", async () => {
    await placeholder();
    const input = request("cancel_direct_1213");
    await noWrite(() => submitShipmentCancellation(input, { role: "MEMBER", id: 12 }));
    await noWrite(() => submitShipmentCancellation(request("cancel_stale_1213", 2), member), "REVISION_CONFLICT");
    const beforeGet = await snapshot();
    expect(await getShipmentCancellation(1, member)).toMatchObject({ canCancelDirect: true, invoiceStatus: "NONE", paid: false });
    expect(await snapshot()).toEqual(beforeGet);
    const result = await submitShipmentCancellation(input, member);
    expect(result).toMatchObject({ state: "CANCELLED", paid: false, refundStatus: "NOT_REQUIRED", revision: 4 });
    await assertParcel(true);
    const committed = await snapshot();
    expect(await submitShipmentCancellation(input, member)).toEqual(result);
    expect(await snapshot()).toEqual(committed);
    await noWrite(() => submitShipmentCancellation(request("cancel_again_1213"), member), "REVISION_CONFLICT");
    await noWrite(() => submitShipmentCancellation(input, { role: "MEMBER", id: 12 }));
    expect((await db.select().from(shipments))[0].status).toBe("CANCELLED");
    expect((await db.select().from(invoices))[0].invoiceNumber).toBeNull();
    expect((await db.select().from(payments))[0].status).toBe("pending");
    expect((await pool!.query(`SELECT * FROM "${SCHEMA}".notifications`)).rows).toHaveLength(1);
    expect(io.providerCalls).toBe(0);
  });

  it("READY app intent retains original parcel; exact late APPROVED receipt persists paid and enables reviewed cancellation without refund", async () => {
    await onlinePayment();
    await db.insert(shipmentStatusEvents).values({ shipmentId: 1, userId: 11, status: "PENDING_PAYMENT",
      source: "app_cashier", action: "APP_CASHIER_INTENT", shipmentRevision: 3,
      dedupeKey: "synthetic_app_ready_1213", metadata: { state: "READY", paymentId: 101 } });
    const pending = await submitShipmentCancellation(request("cancel_ready_1213"), member);
    expect(pending).toMatchObject({ state: "PAYMENT_CHECK_REQUIRED", paid: false, revision: 4 });
    await assertParcel(false);
    await noWrite(() => db.transaction(tx => updateShipmentLocked(tx, 1,
      { status: "PENDING", paymentProof: "NEWEBPAY:FORGED" }, { source: "sea_financial_guard" })), "SHIPMENT_CANCELLATION_PENDING");
    await originalPaidReceipt(true);
    const ready = await getShipmentCancellation(1, member);
    expect(ready).toMatchObject({ state: "PENDING_REVIEW", paid: true, refundStatus: "MANUAL_REVIEW", revision: 5 });
    expect((await db.select().from(paymentProofEvents))).toHaveLength(1);
    await assertParcel(false);
    const cancelled = await approve(ready, "approve_late_1213");
    expect(cancelled).toMatchObject({ state: "CANCELLED", paid: true, refundStatus: "MANUAL_REVIEW" });
    await assertParcel(true);
    await assertNoRefund();
    const committed = await snapshot();
    expect(await approve(ready, "approve_late_1213")).toEqual(cancelled);
    expect(await snapshot()).toEqual(committed);
  });

  it("already paid without invoice requires persisted admin approval; keeps original money and never credits wallet", async () => {
    await onlinePayment();
    await originalPaidReceipt(false);
    const pending = await submitShipmentCancellation(request("cancel_paid_1213"), member);
    expect(pending).toMatchObject({ state: "PENDING_REVIEW", paid: true, invoiceStatus: "NONE" });
    await assertParcel(false);
    await noWrite(() => reviewShipmentCancellation({ ...request("member_approve_1213", pending.revision),
      requestKey: pending.requestKey!, decision: "APPROVE" }, member, forbiddenAdapter));
    const cancelled = await approve(pending, "admin_approve_1213");
    expect(cancelled).toMatchObject({ state: "CANCELLED", paid: true, refundStatus: "MANUAL_REVIEW" });
    await assertParcel(true);
    await assertNoRefund();
    expect((await db.select().from(paymentProofEvents))[0]).toMatchObject({ eventType: "APPROVED", actorUserId: null,
      operationKey: "service:provider_paid:101" });
  });

  it("unpaid MIXED 123.45/200 empty placeholder releases exactly once; DISPATCHING/UNKNOWN refuse; release failure rolls everything back", async () => {
    await placeholder();
    await seedMixed();
    for (const state of ["DISPATCHING", "UNKNOWN"]) {
      await db.update(invoices).set({ status: "error", amegoResponse: { piggyOriginalIssueV1: { state } } }).where(eq(invoices.id, 1));
      const before = await snapshot();
      expect(await getShipmentCancellation(1, member)).toMatchObject({ invoiceStatus: "UNKNOWN", canCancelDirect: false });
      expect(await snapshot()).toEqual(before);
      await noWrite(() => cancelShipments({ ids: [1], single: true, expectedRevision: 3,
        source: "customer_cancel" }, member));
      await assertParcel(false);
      expect((await db.select().from(wallets))[0].balance).toBe("876.55");
    }
    await db.update(invoices).set({ status: "issued", amegoResponse: null }).where(eq(invoices.id, 1));
    // Real PG-trigger failure after package/CAS/wallet writes proves transaction rollback,
    // not merely a prevalidation refusal or a simulated in-memory undo.
    await pool!.query(`CREATE FUNCTION "${SCHEMA}".reject_synthetic_release() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.kind='SHIPMENT_RELEASE' THEN RAISE EXCEPTION 'SYNTHETIC_RELEASE_WRITE_FAILURE'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER reject_synthetic_release BEFORE INSERT ON "${SCHEMA}".cash_wallet_operations FOR EACH ROW EXECUTE FUNCTION "${SCHEMA}".reject_synthetic_release()`);
    const input = request("cancel_mixed_1213");
    try { await noWrite(() => submitShipmentCancellation(input, member)); }
    finally { await pool!.query(`DROP TRIGGER reject_synthetic_release ON "${SCHEMA}".cash_wallet_operations; DROP FUNCTION "${SCHEMA}".reject_synthetic_release()`); }
    const cancelled = await submitShipmentCancellation(input, member);
    expect(cancelled).toMatchObject({ state: "CANCELLED", paid: false, refundStatus: "NOT_REQUIRED" });
    await assertParcel(true);
    expect((await db.select().from(wallets))[0].balance).toBe("1000.00");
    const operations = await db.select().from(cashWalletOperations);
    expect(operations).toHaveLength(2);
    const release = operations.find(o => o.kind === "SHIPMENT_RELEASE")!;
    expect(release).toMatchObject({ reversesOperationId: APPLY_ID, amountCents: BigInt(12345),
      balanceBeforeCents: BigInt(87655), balanceAfterCents: BigInt(100000), shipmentId: 1, paymentId: 101 });
    expect((await db.select().from(shipments))[0].totalCost).toBe(200);
    expect((await db.select().from(payments))[0]).toMatchObject({ amount: "200.00", status: "pending", refundAmount: null });
    const committed = await snapshot();
    expect(await submitShipmentCancellation(input, member)).toEqual(cancelled);
    const replay = await db.transaction(async tx => {
      const shipment = await lockShipmentRow(tx, 1), ps = await tx.select().from(payments);
      const funding = await readShipmentCashFundingTx(tx, shipment, ps);
      expect(funding).toMatchObject({ kind: "MIXED", releaseOperationId: release.id });
      return releaseShipmentCashTx({ tx, shipment, payments: ps, funding, actor: member,
        cancellation: { expectedRevision: 3, finalStatus: "CANCELLED", evidenceReference: "CONFIRMED:synthetic-replay" } });
    });
    expect(replay).toMatchObject({ released: false, operationId: release.id, amountCents: "12345" });
    expect(await snapshot()).toEqual(committed);
    expect(io.providerCalls).toBe(0);
  }, 30000);
});
