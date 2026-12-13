import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { asc, eq, getTableColumns } from "drizzle-orm";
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
// No provider IO is permitted, including accidental use of the default invoice adapter.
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
// Exactly the out-of-round referral/protection effects isolated by the original PG test.
// The tested review service, context, identity, cancellation, fence, lifecycle, original-paid
// validator, receipt writer, package source locks, audit and notification writers are REAL.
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
  users, warehouses, shipments, packages, payments, invoices, invoiceAllowances, wallets,
  shipmentStatusEvents, paymentProofEvents, activityLogs, systemSettings,
} from "../drizzle/schema";
import { cashWalletOperations } from "../drizzle/cashWalletSchema";
import {
  getShipmentCancellation, submitShipmentCancellation, reviewShipmentCancellation,
  type ShipmentCancellationInvoiceAdapter, type ShipmentCancellationPaymentAdapter,
} from "./services/shipmentCancellationReview";
import { cancelShipments } from "./services/shipmentCancellation";
import { updateShipmentLocked } from "./services/shipmentLifecycle";
import { lockShipmentRow, hasFullOriginalShipmentPayment } from "./services/shipmentCompletion";
import { captureWarehouseOriginalProviderPaidTx } from "./services/warehouseCompletion";
import { recordCancelledOriginalPaymentTx } from "./services/shipmentCancellationLatePayment";
import { originalUnpaidIdentityTx, unpaidHash } from "./services/shipmentUnpaidPayment";
import { cashHash, cashShipmentFingerprint } from "./services/cashWalletMath";
import { encryptAES, buildTradeSha } from "./services/newebpay";
import { cancellationJournal } from "./services/shipmentCancellationFence";
import type { NewebpayPaymentIdentity, NewebpayPaymentQueryResult } from "./services/newebpayPaymentQuery";
import type { CancellationView, ProviderClosureEvidence, ReviewShipmentCancellationInput } from "../shared/shipmentCancellation";

const SCHEMA = "unpaid_cancel_synthetic_1213";
const SHIPMENT_NO = "LH20261213UNPAID001";
const MERCHANT = "MS12345678"; // Regex-valid synthetic merchant, never an underscored placeholder.
const ORIGINAL_NO = `RPAPP${(101).toString(36).toUpperCase()}`;
const TRADE_NO = "202612131801001234";
const KEY = "k".repeat(32), IV = "v".repeat(16);
const member = { role: "MEMBER" as const, id: 11 };
const staff = { role: "STAFF" as const, id: 13 };
const tables = [
  "users", "warehouses", "shipments", "packages", "payments", "bank_transfers",
  "invoices", "invoice_allowances", "wallets", "transactions", "activity_logs",
  "shipment_status_events", "payment_proof_events", "cash_wallet_operations",
  "notifications", "notification_outbox", "admin_roles", "admin_role_assignments", "system_settings",
];
let pool: Pool | undefined;
let db: ReturnType<typeof drizzle>;
let created = false;
const forbiddenInvoiceAdapter: ShipmentCancellationInvoiceAdapter = {
  merchantIdentity: async () => { io.providerCalls++; throw Error("NO_INVOICE_PROVIDER_EXPECTED"); },
  lookup: async () => { io.providerCalls++; throw Error("NO_INVOICE_PROVIDER_EXPECTED"); },
  void: async () => { io.providerCalls++; throw Error("NO_INVOICE_PROVIDER_EXPECTED"); },
};
function request(operationKey: string, expectedRevision = 3) {
  return { shipmentId: 1, expectedRevision, operationKey, reason: "Synthetic original unpaid cancellation" };
}
function checkInput(view: CancellationView, key: string, closure?: ProviderClosureEvidence): ReviewShipmentCancellationInput {
  return { ...request(key, view.revision), requestKey: view.requestKey!, decision: "CHECK",
    ...(closure ? { providerClosure: closure } : {}) };
}
async function pending(key = "unpaid_submit_1213") {
  const result = await submitShipmentCancellation(request(key), member);
  expect(result).toMatchObject({ state: "PAYMENT_CHECK_REQUIRED", paid: false, revision: 4, invoiceStatus: "NONE" });
  await assertParcel(false);
  return result;
}
function closure(confirmedAt = new Date().toISOString()): ProviderClosureEvidence {
  return { reference: "SYNTHETIC-NP-1213", confirmedAt, scope: "ALL_PAYMENT_SESSIONS", confirmed: true,
    evidence: "Synthetic written confirmation: all original checkout pages, bank 3D sessions and payment authorizations are closed." };
}
function paymentBoundary(
  outcome: NewebpayPaymentQueryResult["outcome"],
  overrides: Partial<NewebpayPaymentQueryResult> = {},
  duringQuery?: () => Promise<void>,
) {
  // The ONLY payment fake: an already-authenticated, normalized QueryTradeInfo boundary.
  // It returns the frozen original identity and a fresh result; no Cancel/Close/refund method.
  const query = vi.fn(async (identity: NewebpayPaymentIdentity): Promise<NewebpayPaymentQueryResult> => {
    expect(identity).toMatchObject({ merchantId: MERCHANT, mode: "test", merchantTradeNo: ORIGINAL_NO,
      amountMoneyCents: 20600, paymentId: 101, intentId: 500, formHash: expect.stringMatching(/^[a-f0-9]{64}$/) });
    if (duringQuery) await duringQuery();
    const tradeStatus = { UNPAID: "0", PAID: "1", FAILED: "2", CANCELLED: "3", REFUNDED: "6" }[outcome as "UNPAID"];
    return { merchantId: identity.merchantId, mode: identity.mode, merchantTradeNo: identity.merchantTradeNo,
      amountMoneyCents: identity.amountMoneyCents,
      ...(!["UNKNOWN", "NOT_FOUND"].includes(outcome) ? { tradeNo: TRADE_NO, tradeStatus, closeStatus: "0", backStatus: "0" } : {}),
      outcome, responseHash: unpaidHash(["SYNTHETIC_QUERY", outcome]), checkedAt: new Date().toISOString(), ...overrides };
  });
  return { query } satisfies ShipmentCancellationPaymentAdapter;
}
async function check(view: CancellationView, key: string, adapter: ShipmentCancellationPaymentAdapter, evidence?: ProviderClosureEvidence) {
  return reviewShipmentCancellation(checkInput(view, key, evidence), staff, forbiddenInvoiceAdapter, adapter);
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
async function assertParcel(released: boolean) {
  expect((await db.select().from(packages).where(eq(packages.id, 1)))[0]).toMatchObject({
    id: 1, userId: 11, warehouseId: 1, shipmentId: released ? null : 1, status: released ? "RECEIVED" : "SHIPPED",
  });
}
async function assertNoFinancialSideEffects() {
  const [payment] = await db.select().from(payments).where(eq(payments.id, 101));
  expect(payment).toMatchObject({ id: 101, amount: "206.00", merchantTradeNo: ORIGINAL_NO,
    paymentGateway: "newebpay", refundAmount: null });
  expect((await db.select().from(wallets))[0].balance).toBe("876.55");
  expect(await db.select().from(cashWalletOperations)).toEqual([]);
  expect((await pool!.query(`SELECT * FROM "${SCHEMA}".transactions`)).rows).toEqual([]);
  expect(await db.select().from(invoices)).toEqual([]);
  expect(io.providerCalls).toBe(0);
}
async function checkAudits() {
  return db.select().from(activityLogs).where(eq(activityLogs.action, "CHECK_ORIGINAL_NEWEBPAY_CANCELLATION")).orderBy(asc(activityLogs.id));
}
async function reviewReceipts() {
  return (await db.select().from(shipmentStatusEvents).orderBy(asc(shipmentStatusEvents.id))).filter(e =>
    e.action === "SHIPMENT_CANCEL_V1" && cancellationJournal(e)?.paymentCheck);
}
async function assertRetained(view: CancellationView, outcome: "PENDING" | "UNKNOWN" | "NOT_FOUND" = "PENDING") {
  expect(view).toMatchObject({ state: "PAYMENT_CHECK_REQUIRED", paid: false, paymentCheck: { outcome } });
  expect((await db.select().from(shipments))[0].status).toBe("PENDING_PAYMENT");
  expect((await db.select().from(payments))[0]).toMatchObject({ status: "pending", amount: "206.00", paymentDate: null });
  await assertParcel(false);
  expect(await db.select().from(paymentProofEvents)).toEqual([]);
  expect((await pool!.query(`SELECT * FROM "${SCHEMA}".notifications`)).rows).toEqual([]);
}
async function originalIdentity() {
  return db.transaction(async tx => {
    const row = await lockShipmentRow(tx, 1);
    return originalUnpaidIdentityTx(tx, row, await tx.select().from(payments).for("update"),
      await tx.select().from(shipmentStatusEvents));
  });
}
async function setIntent(patch: Record<string, unknown>, source?: string) {
  const [e] = await db.select().from(shipmentStatusEvents).where(eq(shipmentStatusEvents.id, 500));
  await db.update(shipmentStatusEvents).set({ metadata: { ...(e.metadata as object), ...patch },
    ...(source ? { source } : {}) }).where(eq(shipmentStatusEvents.id, 500));
}
// Independent fixture implementation of the immutable array in shipmentCashier.ts.
// Do not call the validator to manufacture its own expected hash, and do not use
// unpaidHash (plain JSON serialization is not invariant under PG jsonb key order).
function intentIdentityHash(i: Record<string, any>): string {
  return cashHash([
    i.version, i.actorId, i.shipmentId, i.paymentId, i.merchantTradeNo, i.method,
    i.expectedRevision, i.revision, i.baseCents, i.feeCents, i.totalCents,
    i.operationKey, i.requestHash, i.sourceHash,
    ...(i.sourceIdentity ? [i.originalMerchantTradeNo, i.savedPaymentNo, i.sourceIdentity] : []),
  ]);
}

// The owned-PG admission is deliberately identical to shipment-cancellation-pg-1213.test.ts.
// The parent runner starts PG; this file never starts, discovers or installs a server.
describe("unpaid original NewebPay cancellation: actual Drizzle transactions, owned isolated PostgreSQL 17.9", () => {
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
    console.info("UNPAID_CANCEL_SYNTHETIC_PG17_ADMITTED", JSON.stringify(info));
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
    io.db = db;
    expect((await pool.query("SHOW search_path")).rows[0].search_path).toBe(SCHEMA);
    vi.stubGlobal("fetch", async () => { io.providerCalls++; throw Error("ALL_NETWORK_PROVIDER_IO_FORBIDDEN"); });
  }, 30000);
  beforeEach(async () => {
    io.providerCalls = 0;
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
      paymentMethod: "credit_card", paymentGateway: "newebpay", status: "pending" });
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
    io.db = null;
    vi.unstubAllGlobals();
    if (pool) try { if (created) await pool.query(`DROP SCHEMA "${SCHEMA}" CASCADE`); }
    finally { await pool.end(); }
  });

  it("real AES/SHA original identity; UNPAID 0/0/0 records one CHECK and TradeNo, never releases, same-operation replay never queries", async () => {
    const beforeIdentity = await snapshot();
    expect(await originalIdentity()).toMatchObject({ merchantId: MERCHANT, mode: "test", merchantTradeNo: ORIGINAL_NO,
      amountMoneyCents: 20600, paymentId: 101, intentId: 500, formHash: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect(await snapshot()).toEqual(beforeIdentity);
    const view = await pending();
    // Actual fence cannot be bypassed by calling another writer or fabricating proof text.
    await noWrite(() => cancelShipments({ ids: [1], single: true, expectedRevision: view.revision,
      source: "customer_cancel" }, member));
    await noWrite(() => db.transaction(tx => updateShipmentLocked(tx, 1,
      { status: "PENDING", paymentProof: `NEWEBPAY:${TRADE_NO}` }, { source: "sea_financial_guard" })), "SHIPMENT_CANCELLATION_PENDING");
    const adapter = paymentBoundary("UNPAID"), input = checkInput(view, "check_unpaid_1213");
    const result = await reviewShipmentCancellation(input, staff, forbiddenInvoiceAdapter, adapter);
    await assertRetained(result);
    expect((await db.select().from(payments))[0].newebpayTradeNo).toBe(TRADE_NO);
    expect(adapter.query).toHaveBeenCalledTimes(1);
    expect(await checkAudits()).toHaveLength(1);
    expect(await reviewReceipts()).toHaveLength(1);
    expect(JSON.parse((await checkAudits())[0].details!)).toMatchObject({ paymentId: 101, outcome: "PENDING",
      responseHash: unpaidHash(["SYNTHETIC_QUERY", "UNPAID"]), providerClosureReference: null });
    const committed = await snapshot();
    expect(await reviewShipmentCancellation(input, staff, forbiddenInvoiceAdapter, adapter)).toEqual(result);
    expect(await snapshot()).toEqual(committed);
    expect(adapter.query).toHaveBeenCalledTimes(1);
    const beforeGet = await snapshot();
    expect(await getShipmentCancellation(1, member, forbiddenInvoiceAdapter)).toMatchObject({ state: "PAYMENT_CHECK_REQUIRED" });
    expect(await snapshot()).toEqual(beforeGet);
    await noWrite(() => reviewShipmentCancellation({ ...input, reason: "Different payload" }, staff, forbiddenInvoiceAdapter, adapter), "IDEMPOTENCY_KEY_REUSED");
    await assertNoFinancialSideEffects();
  });

  it("CANCELLED 3/0/0 expires original payment and releases original package exactly once, with one audited receipt and notification", async () => {
    const view = await pending(), adapter = paymentBoundary("CANCELLED");
    const input = checkInput(view, "check_terminal_1213");
    // Observe the real unlink writer, not just final state: one statement cannot be hidden by replay.
    await pool!.query(`CREATE TABLE "${SCHEMA}".synthetic_unlinks (package_id integer NOT NULL);
      CREATE FUNCTION "${SCHEMA}".count_unpaid_unlink() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF OLD."shipmentId" IS NOT NULL AND NEW."shipmentId" IS NULL THEN INSERT INTO "${SCHEMA}".synthetic_unlinks VALUES (NEW.id); END IF;
      RETURN NEW; END $$;
      CREATE TRIGGER count_unpaid_unlink AFTER UPDATE ON "${SCHEMA}".packages FOR EACH ROW EXECUTE FUNCTION "${SCHEMA}".count_unpaid_unlink()`);
    try {
      const result = await reviewShipmentCancellation(input, staff, forbiddenInvoiceAdapter, adapter);
      expect(result).toMatchObject({ state: "CANCELLED", paid: false, refundStatus: "NOT_REQUIRED",
        paymentCheck: { outcome: "UNPAID_TERMINAL" } });
      await assertParcel(true);
      expect((await db.select().from(shipments))[0]).toMatchObject({ status: "CANCELLED", totalCost: 200, paymentSurcharge: "6.00" });
      expect((await db.select().from(payments))[0]).toMatchObject({ status: "expired", amount: "206.00", newebpayTradeNo: TRADE_NO, paymentDate: null });
      expect(await checkAudits()).toHaveLength(1);
      const receipts = await reviewReceipts();
      expect(receipts).toHaveLength(1);
      expect(cancellationJournal(receipts[0])).toMatchObject({ state: "CANCELLED", decision: "APPROVE", actorId: 13,
        unpaidPayment: { paymentId: 101, requestKey: view.requestKey, query: { outcome: "CANCELLED", amountMoneyCents: 20600 } } });
      expect((await pool!.query(`SELECT * FROM "${SCHEMA}".notifications`)).rows).toHaveLength(1);
      expect((await pool!.query(`SELECT * FROM "${SCHEMA}".synthetic_unlinks`)).rows).toEqual([{ package_id: 1 }]);
      const committed = await snapshot();
      expect(await reviewShipmentCancellation(input, staff, forbiddenInvoiceAdapter, adapter)).toEqual(result);
      expect(await snapshot()).toEqual(committed);
      expect(adapter.query).toHaveBeenCalledTimes(1);
      expect((await pool!.query(`SELECT * FROM "${SCHEMA}".synthetic_unlinks`)).rows).toEqual([{ package_id: 1 }]);
      await assertNoFinancialSideEffects();
    } finally {
      await pool!.query(`DROP TRIGGER count_unpaid_unlink ON "${SCHEMA}".packages; DROP FUNCTION "${SCHEMA}".count_unpaid_unlink(); DROP TABLE "${SCHEMA}".synthetic_unlinks`);
    }
  });

  it.each([
    ["FAILED", "PENDING"], ["UNKNOWN", "UNKNOWN"], ["NOT_FOUND", "NOT_FOUND"], ["REFUNDED", "PENDING"],
  ] as const)("%s is not closure authority: no release, no false paid proof or automatic refund", async (outcome, receiptOutcome) => {
    const view = await pending(), adapter = paymentBoundary(outcome);
    const result = await check(view, `check_${outcome.toLowerCase()}_1213`, adapter);
    await assertRetained(result, receiptOutcome);
    expect(adapter.query).toHaveBeenCalledTimes(1);
    expect(await checkAudits()).toHaveLength(1);
    expect(await reviewReceipts()).toHaveLength(1);
    await assertNoFinancialSideEffects();
  });

  it("PAID 1/0/0 stores exact original funds and real APPROVED proof; PENDING_REVIEW, no release/refund/invoice; replay is one receipt", async () => {
    const view = await pending(), adapter = paymentBoundary("PAID"), input = checkInput(view, "check_paid_1213");
    const result = await reviewShipmentCancellation(input, staff, forbiddenInvoiceAdapter, adapter);
    expect(result).toMatchObject({ state: "PENDING_REVIEW", paid: true, refundStatus: "MANUAL_REVIEW", paymentCheck: { outcome: "PAID" } });
    await assertParcel(false);
    const [payment] = await db.select().from(payments), proofs = await db.select().from(paymentProofEvents);
    expect(payment).toMatchObject({ status: "paid", amount: "206.00", newebpayTradeNo: TRADE_NO });
    expect(payment.paymentDate).toBeInstanceOf(Date);
    expect(proofs).toHaveLength(1);
    expect(proofs[0]).toMatchObject({ shipmentId: 1, eventType: "APPROVED", actorUserId: null,
      operationKey: "service:provider_paid:101", requestHash: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect(hasFullOriginalShipmentPayment((await db.select().from(shipments))[0], [payment], proofs)).toBe(true);
    expect(await checkAudits()).toHaveLength(1);
    expect(await reviewReceipts()).toHaveLength(1);
    const committed = await snapshot();
    expect(await reviewShipmentCancellation(input, staff, forbiddenInvoiceAdapter, adapter)).toEqual(result);
    expect(await snapshot()).toEqual(committed);
    expect(adapter.query).toHaveBeenCalledTimes(1);
    await assertNoFinancialSideEffects();
  });

  it("full admin manual all-session closure can finish UNPAID; confirmedAt binds earliest SAME-request cancellation, not a later CHECK receipt", async () => {
    const view = await pending();
    const [first] = (await db.select().from(shipmentStatusEvents)).filter(e => e.action === "SHIPMENT_CANCEL_V1");
    const confirmedAt = new Date(first.createdAt.getTime() + 1).toISOString();
    // First check is intentionally later than the provider confirmation. A subsequent receipt
    // must not move the cancellation-request temporal anchor forward.
    await new Promise(resolve => setTimeout(resolve, 20));
    const next = await check(view, "check_before_manual_1213", paymentBoundary("UNPAID"));
    const evidence = closure(confirmedAt), adapter = paymentBoundary("UNPAID");
    const result = await check(next, "check_manual_finish_1213", adapter, evidence);
    expect(result).toMatchObject({ state: "CANCELLED", paymentCheck: { outcome: "UNPAID_TERMINAL" } });
    await assertParcel(true);
    expect((await db.select().from(payments))[0].status).toBe("expired");
    const receipt = (await reviewReceipts()).at(-1)!;
    expect(cancellationJournal(receipt)?.unpaidPayment?.providerClosure).toEqual(evidence);
    expect(JSON.parse((await checkAudits()).at(-1)!.details!)).toMatchObject({ providerClosureReference: evidence.reference });
    expect(adapter.query).toHaveBeenCalledTimes(1);
    await assertNoFinancialSideEffects();
  });

  it("closure before the original cancellation request is refused atomically even when the provider is unpaid", async () => {
    const view = await pending(), adapter = paymentBoundary("UNPAID");
    const [first] = (await db.select().from(shipmentStatusEvents)).filter(e => e.action === "SHIPMENT_CANCEL_V1");
    await noWrite(() => check(view, "check_old_closure_1213", adapter,
      closure(new Date(first.createdAt.getTime() - 1).toISOString())));
    await assertParcel(false);
    await assertNoFinancialSideEffects();
  });

  it.each(["member", "not_full_admin", "wrong_warehouse", "disabled"] as const)("manual closure refuses %s with no query and zero writes", async kind => {
    const view = await pending(), adapter = paymentBoundary("UNPAID");
    let actor: typeof member | typeof staff = staff;
    if (kind === "member") actor = member;
    if (kind === "not_full_admin" || kind === "wrong_warehouse") await db.update(users).set({ role: "user",
      permissions: ["shipments", kind === "wrong_warehouse" ? "warehouse_scope:2" : "warehouse_scope:1"] }).where(eq(users.id, 13));
    if (kind === "disabled") await db.update(users).set({ isActive: false }).where(eq(users.id, 13));
    await noWrite(() => reviewShipmentCancellation(checkInput(view, `check_auth_${kind}_1213`, closure()), actor,
      forbiddenInvoiceAdapter, adapter));
    expect(adapter.query).not.toHaveBeenCalled();
    await assertParcel(false);
    await assertNoFinancialSideEffects();
  });

  it("future time, partial scope, short reference and evidence outside 30..1000 never authorize a manual close", async () => {
    const view = await pending(), adapter = paymentBoundary("UNPAID"), valid = closure();
    const bad: ProviderClosureEvidence[] = [
      { ...valid, confirmed: undefined } as unknown as ProviderClosureEvidence,
      { ...valid, confirmed: false } as unknown as ProviderClosureEvidence,
      { ...valid, confirmedAt: new Date(Date.now() + 86400000).toISOString() },
      { ...valid, scope: "THIS_BROWSER_ONLY" as ProviderClosureEvidence["scope"] },
      { ...valid, reference: "abc" },
      { ...valid, evidence: "x".repeat(29) },
      { ...valid, evidence: "x".repeat(1001) },
    ];
    for (const [i, evidence] of bad.entries()) {
      await noWrite(() => check(view, `check_bad_closure_${i}_1213`, adapter, evidence));
    }
    expect(adapter.query).not.toHaveBeenCalled();
    await assertParcel(false);
  });

  it("tampered original amount/number/source/actor/READY form SHA/config never reaches provider or permits release", async () => {
    let view = await pending();
    const [original] = await db.select().from(shipmentStatusEvents).where(eq(shipmentStatusEvents.id, 500));
    const metadata = structuredClone(original.metadata) as any;
    const cases: Array<() => Promise<unknown>> = [
      () => db.update(payments).set({ amount: "205.00" }).where(eq(payments.id, 101)),
      () => db.update(payments).set({ merchantTradeNo: "NOT_THE_ORIGINAL" }).where(eq(payments.id, 101)),
      () => setIntent({}, "app_cashier"),
      () => setIntent({ actorId: 12 }),
      () => setIntent({ state: "NOT_SENT" }),
      () => setIntent({ form: { ...metadata.form, fields: { ...metadata.form.fields, TradeSha: "0".repeat(64) } } }),
      () => db.update(systemSettings).set({ value: "MS_OTHER_SYNTHETIC" }).where(eq(systemSettings.key, "newebpay_merchant_id")),
    ];
    for (const [i, mutate] of cases.entries()) {
      await mutate();
      const adapter = paymentBoundary("CANCELLED");
      const result = await check(view, `check_bad_original_${i}_1213`, adapter);
      expect(result).toMatchObject({ state: "PAYMENT_CHECK_REQUIRED", paymentCheck: { outcome: "UNKNOWN" } });
      expect(adapter.query).not.toHaveBeenCalled();
      await assertParcel(false);
      expect((await db.select().from(payments))[0].status).toBe("pending");
      await db.update(payments).set({ amount: "206.00", merchantTradeNo: ORIGINAL_NO }).where(eq(payments.id, 101));
      await db.update(shipmentStatusEvents).set({ metadata, source: "app_cashier_v1" }).where(eq(shipmentStatusEvents.id, 500));
      await db.update(systemSettings).set({ value: MERCHANT }).where(eq(systemSettings.key, "newebpay_merchant_id"));
      view = result;
    }
    expect(await db.select().from(paymentProofEvents)).toEqual([]);
    expect((await db.select().from(payments))[0].newebpayTradeNo).toBeNull();
    await assertNoFinancialSideEffects();
  });

  it.each([
    "missing_identity_hash", "wrong_identity_hash", "changed_request_hash", "malformed_request_hash",
    "changed_source_hash", "malformed_source_hash", "invalid_operation_key", "event_revision",
    "expected_revision", "missing_source_identity", "malformed_source_identity", "source_shipment_id",
    "source_shipment_no", "source_payment_id", "source_actor_id", "source_original_number",
    "source_current_number", "saved_payment_number", "source_original_amount", "source_payment_method",
    "source_payment_gateway", "source_shipment_method", "source_surcharge_cents", "source_surcharge_value",
    "source_original_revision", "source_original_hash", "illegal_rename", "rehashed_source_hash",
    "parcel_source_drift", "shipment_source_drift",
  ] as const)("invalid immutable original intent %s is UNKNOWN: zero provider query, no cancel/payment/unlink", async kind => {
    const view = await pending();
    const [event] = await db.select().from(shipmentStatusEvents).where(eq(shipmentStatusEvents.id, 500));
    const metadata = structuredClone(event.metadata) as Record<string, any>;
    const source = metadata.sourceIdentity;
    // Rehash semantic corruptions deliberately: those must fail their own identity
    // relation/fingerprint check, not merely the outer checksum mismatch.
    let rehash = true;
    switch (kind) {
      case "missing_identity_hash": delete metadata.identityHash; rehash = false; break;
      case "wrong_identity_hash": metadata.identityHash = "0".repeat(64); rehash = false; break;
      case "changed_request_hash": metadata.requestHash = "a".repeat(64); rehash = false; break;
      case "malformed_request_hash": metadata.requestHash = "not-a-hash"; break;
      case "changed_source_hash": metadata.sourceHash = "a".repeat(64); rehash = false; break;
      case "malformed_source_hash": metadata.sourceHash = "not-a-hash"; break;
      case "invalid_operation_key": metadata.operationKey = "short"; break;
      case "event_revision":
        await db.update(shipmentStatusEvents).set({ shipmentRevision: 2 }).where(eq(shipmentStatusEvents.id, 500)); break;
      case "expected_revision": metadata.expectedRevision = 1; source.originalRevision = 1; break;
      case "missing_source_identity": delete metadata.sourceIdentity; break;
      case "malformed_source_identity": metadata.sourceIdentity = "TAMPERED"; break;
      case "source_shipment_id": source.shipmentId = 2; break;
      case "source_shipment_no": source.shipmentNo = "LH_NOT_ORIGINAL"; break;
      case "source_payment_id": source.paymentId = 102; break;
      case "source_actor_id": source.actorId = 12; break;
      case "source_original_number": source.originalMerchantTradeNo = "OTHER_ORIGINAL"; break;
      case "source_current_number": source.currentProviderMerchantTradeNo = "OTHER_CURRENT"; break;
      case "saved_payment_number": metadata.savedPaymentNo = "OTHER_SAVED"; break;
      case "source_original_amount": source.originalAmountCents = "20600"; break;
      case "source_payment_method": source.originalPaymentMethod = "credit_card"; break;
      case "source_payment_gateway": source.originalPaymentGateway = "newebpay"; break;
      case "source_shipment_method": source.originalShipmentPaymentMethod = "NEWEBPAY_CREDIT"; break;
      case "source_surcharge_cents": source.originalPaymentSurchargeCents = "600"; break;
      case "source_surcharge_value": source.originalPaymentSurchargeValue = "6.00"; break;
      case "source_original_revision": source.originalRevision = 1; break;
      case "source_original_hash": source.originalSourceHash = "a".repeat(64); break;
      case "illegal_rename": metadata.originalMerchantTradeNo = source.originalMerchantTradeNo = "TRANSFER-OTHER_SHIPMENT"; break;
      case "rehashed_source_hash": metadata.sourceHash = "a".repeat(64); break;
      case "parcel_source_drift":
        await db.update(packages).set({ productName: "CHANGED_SOURCE" }).where(eq(packages.id, 1)); break;
      case "shipment_source_drift":
        await db.update(shipments).set({ breakdownJson: { synthetic: "CHANGED_SOURCE" } }).where(eq(shipments.id, 1)); break;
    }
    if (rehash) metadata.identityHash = intentIdentityHash(metadata);
    await db.update(shipmentStatusEvents).set({ metadata }).where(eq(shipmentStatusEvents.id, 500));
    const paymentBefore = await db.select().from(payments);
    const adapter = paymentBoundary("CANCELLED");
    const result = await check(view, `check_bad_identity_${kind}_1213`, adapter);
    await assertRetained(result, "UNKNOWN");
    expect(adapter.query).not.toHaveBeenCalled();
    expect(await db.select().from(payments)).toEqual(paymentBefore);
    expect(await checkAudits()).toHaveLength(1);
    expect(await reviewReceipts()).toHaveLength(1);
    await assertNoFinancialSideEffects();
  });

  it("a legal saved provider number needs no rename; intact intent survives cancellation revision bumps and finalizes", async () => {
    const [event] = await db.select().from(shipmentStatusEvents).where(eq(shipmentStatusEvents.id, 500));
    const metadata = structuredClone(event.metadata) as Record<string, any>;
    metadata.originalMerchantTradeNo = metadata.sourceIdentity.originalMerchantTradeNo = ORIGINAL_NO;
    metadata.identityHash = intentIdentityHash(metadata);
    await db.update(shipmentStatusEvents).set({ metadata }).where(eq(shipmentStatusEvents.id, 500));
    const view = await pending();
    expect(view.revision).toBeGreaterThan(metadata.revision);
    expect(await originalIdentity()).toMatchObject({ paymentId: 101, merchantTradeNo: ORIGINAL_NO });
    const adapter = paymentBoundary("CANCELLED");
    const result = await check(view, "check_unrenamed_original_1213", adapter);
    expect(result).toMatchObject({ state: "CANCELLED", paymentCheck: { outcome: "UNPAID_TERMINAL" } });
    expect(adapter.query).toHaveBeenCalledTimes(1);
    await assertParcel(true);
    await assertNoFinancialSideEffects();
  });

  it("original intent identity tampering during query is stale: no finalization, payment mutation, receipt or unlink", async () => {
    const view = await pending();
    let changed: Awaited<ReturnType<typeof snapshot>> | undefined;
    const adapter = paymentBoundary("CANCELLED", {}, async () => {
      await setIntent({ identityHash: "0".repeat(64) });
      changed = await snapshot();
    });
    await expect(check(view, "check_identity_io_race_1213", adapter)).rejects.toThrow("原付款或取消申請已變動");
    expect(adapter.query).toHaveBeenCalledTimes(1);
    expect(changed).toBeDefined();
    expect(await snapshot()).toEqual(changed);
    expect(await checkAudits()).toEqual([]);
    expect(await reviewReceipts()).toEqual([]);
    await assertParcel(false);
    await assertNoFinancialSideEffects();
  });

  it("mismatched provider merchant/order/amount, stale or malformed receipt and changed frozen TradeNo are UNKNOWN, no release", async () => {
    let view = await pending();
    await db.update(payments).set({ newebpayTradeNo: TRADE_NO }).where(eq(payments.id, 101));
    const cases: Partial<NewebpayPaymentQueryResult>[] = [
      { merchantId: "MS99999999" }, { merchantTradeNo: "NOT_THE_ORIGINAL" }, { amountMoneyCents: 20000 },
      { checkedAt: new Date(Date.now() - 120000).toISOString() }, { responseHash: "not-a-response-hash" },
      { tradeNo: "202612131801999999" },
    ];
    for (const [i, override] of cases.entries()) {
      const adapter = paymentBoundary("CANCELLED", override);
      view = await check(view, `check_bad_result_${i}_1213`, adapter);
      await assertRetained(view, "UNKNOWN");
      expect((await db.select().from(payments))[0].newebpayTradeNo).toBe(TRADE_NO);
      expect(adapter.query).toHaveBeenCalledTimes(1);
    }
    await assertNoFinancialSideEffects();
  });

  it("revision and requestKey conflicts are zero-write before querying the provider", async () => {
    const view = await pending(), adapter = paymentBoundary("CANCELLED");
    await noWrite(() => reviewShipmentCancellation({ ...checkInput(view, "check_revision_1213"), expectedRevision: 3 }, staff,
      forbiddenInvoiceAdapter, adapter), "REVISION_CONFLICT");
    await noWrite(() => reviewShipmentCancellation({ ...checkInput(view, "check_request_1213"), requestKey: "not-the-request" }, staff,
      forbiddenInvoiceAdapter, adapter));
    expect(adapter.query).not.toHaveBeenCalled();
    await assertParcel(false);
  });

  it("physical loading blocks unpaid review before external query; label SHIPPED alone was not physical proof", async () => {
    const view = await pending(), adapter = paymentBoundary("CANCELLED");
    await db.update(shipments).set({ loadingDate: new Date() }).where(eq(shipments.id, 1));
    await noWrite(() => check(view, "check_physical_1213", adapter));
    expect(adapter.query).not.toHaveBeenCalled();
    await assertParcel(false);
  });

  it("an actual original issued invoice prevents unpaid release without any invoice query/VOID", async () => {
    const view = await pending(), adapter = paymentBoundary("CANCELLED"), at = new Date("2026-12-13T00:00:00Z");
    await db.insert(invoices).values({ id: 1, shipmentId: 1, userId: 11, orderId: `SH-${SHIPMENT_NO}`,
      status: "issued", invoiceNumber: "AB12345678", invoiceDate: at, salesAmount: "196.19", taxAmount: "9.81", totalAmount: "206.00" });
    await db.update(shipments).set({ invoiceNumber: "AB12345678", invoiceDate: at, invoiceStatus: "issued" }).where(eq(shipments.id, 1));
    const invoiceBefore = await db.select().from(invoices);
    const result = await check(view, "check_invoice_block_1213", adapter);
    expect(result).toMatchObject({ state: "PAYMENT_CHECK_REQUIRED", invoiceStatus: "ISSUED", paymentCheck: { outcome: "PENDING" } });
    expect((await db.select().from(payments))[0].status).toBe("pending");
    expect(await db.select().from(invoices)).toEqual(invoiceBefore);
    await assertParcel(false);
    expect(await db.select().from(paymentProofEvents)).toEqual([]);
    expect(io.providerCalls).toBe(0);
  });

  it("a committed revision change during external IO makes the provider response stale; no receipt/payment/unlink from stale check", async () => {
    const view = await pending();
    let changed: Awaited<ReturnType<typeof snapshot>> | undefined;
    const adapter = paymentBoundary("CANCELLED", {}, async () => {
      await db.update(shipments).set({ revision: view.revision + 1 }).where(eq(shipments.id, 1));
      changed = await snapshot();
    });
    await expect(check(view, "check_race_1213", adapter)).rejects.toThrow("原付款或取消申請已變動");
    expect(changed).toBeDefined();
    expect(await snapshot()).toEqual(changed);
    expect(await checkAudits()).toEqual([]);
    await assertParcel(false);
    await assertNoFinancialSideEffects();
  });

  it("nonzero BackStatus or CloseStatus never authorizes release even when TradeStatus is CANCELLED", async () => {
    let view = await pending();
    for (const [i, override] of [{ backStatus: "1" }, { closeStatus: "1" }].entries()) {
      const adapter = paymentBoundary("CANCELLED", override);
      view = await check(view, `check_nonzero_state_${i}_1213`, adapter);
      await assertRetained(view);
      expect(adapter.query).toHaveBeenCalledTimes(1);
    }
    expect(await checkAudits()).toHaveLength(2);
    await assertNoFinancialSideEffects();
  });

  it("late PG audit failure after actual CANCELLED/package unlink rolls back payment, revision, receipt, notification and audit atomically", async () => {
    const view = await pending(), adapter = paymentBoundary("CANCELLED");
    await pool!.query(`CREATE FUNCTION "${SCHEMA}".reject_unpaid_final_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.action='BATCH_CANCEL_SHIPMENTS' THEN
        IF NOT EXISTS (SELECT 1 FROM "${SCHEMA}".packages WHERE id=1 AND "shipmentId" IS NULL AND status='RECEIVED')
          OR NOT EXISTS (SELECT 1 FROM "${SCHEMA}".shipments WHERE id=1 AND status='CANCELLED') THEN
          RAISE EXCEPTION 'SYNTHETIC_FAILURE_WAS_NOT_LATE';
        END IF;
        RAISE EXCEPTION 'SYNTHETIC_UNPAID_LATE_AUDIT_FAILURE';
      END IF; RETURN NEW; END $$;
      CREATE TRIGGER reject_unpaid_final_audit BEFORE INSERT ON "${SCHEMA}".activity_logs FOR EACH ROW EXECUTE FUNCTION "${SCHEMA}".reject_unpaid_final_audit()`);
    const before = await snapshot();
    let failure: any;
    try { await check(view, "check_rollback_1213", adapter); }
    catch (error) { failure = error; }
    finally {
      await pool!.query(`DROP TRIGGER reject_unpaid_final_audit ON "${SCHEMA}".activity_logs; DROP FUNCTION "${SCHEMA}".reject_unpaid_final_audit()`);
    }
    expect(failure).toBeDefined();
    const causes: string[] = [];
    for (let error = failure; error; error = error.cause) causes.push(String(error.message));
    expect(causes.join("\n")).toContain("SYNTHETIC_UNPAID_LATE_AUDIT_FAILURE");
    expect(causes.join("\n")).not.toContain("SYNTHETIC_FAILURE_WAS_NOT_LATE");
    expect(await snapshot()).toEqual(before);
    expect((await db.select().from(payments))[0]).toMatchObject({ status: "pending", newebpayTradeNo: null });
    expect(await checkAudits()).toEqual([]);
    expect(await reviewReceipts()).toEqual([]);
    await assertParcel(false);
    // A rolled-back operation has no receipt; same operation can safely finish after SQL recovery.
    const result = await check(view, "check_rollback_1213", adapter);
    expect(result.state).toBe("CANCELLED");
    expect(adapter.query).toHaveBeenCalledTimes(2);
    expect(await checkAudits()).toHaveLength(1);
    await assertParcel(true);
    await assertNoFinancialSideEffects();
  });

  it("cancelled original late PAID persists exact money and real APPROVED receipt plus one finance event; no package rebind or lifecycle revival", async () => {
    const view = await pending();
    await check(view, "check_cancel_before_paid_1213", paymentBoundary("CANCELLED"));
    const shipmentBefore = (await db.select().from(shipments))[0];
    const notificationsBefore = (await pool!.query(`SELECT * FROM "${SCHEMA}".notifications ORDER BY id`)).rows;
    const persistLate = () => db.transaction(async tx => {
      const row = await lockShipmentRow(tx, 1);
      const [original] = await tx.select().from(payments).where(eq(payments.id, 101)).for("update");
      const [paid] = original.status === "paid" ? [original] : await tx.update(payments).set({
        status: "paid", paymentDate: new Date(), newebpayTradeNo: TRADE_NO,
      }).where(eq(payments.id, 101)).returning();
      const identity = { gateway: "newebpay" as const, merchantTradeNo: ORIGINAL_NO, providerTradeNo: TRADE_NO, amount: "206.00" };
      const captured = await captureWarehouseOriginalProviderPaidTx(tx, row, paid, identity);
      await recordCancelledOriginalPaymentTx(tx, row, paid, identity);
      expect(hasFullOriginalShipmentPayment(row, [paid], await tx.select().from(paymentProofEvents))).toBe(true);
      return captured;
    });
    expect(await persistLate()).toMatchObject({ created: true, originalApproval: true });
    await assertParcel(true);
    expect((await db.select().from(payments))[0]).toMatchObject({ status: "paid", amount: "206.00", refundAmount: null });
    expect(await db.select().from(shipments)).toEqual([shipmentBefore]);
    expect((await db.select().from(paymentProofEvents))).toHaveLength(1);
    const late = (await db.select().from(shipmentStatusEvents)).filter(e => e.action === "CANCELLATION_LATE_PAYMENT");
    expect(late).toHaveLength(1);
    expect(late[0]).toMatchObject({ status: "CANCELLED", previousStatus: "CANCELLED", source: "original_provider_late_payment",
      metadata: { version: 1, paymentId: 101, gateway: "newebpay", amount: "206.00", state: "FINANCE_REVIEW_REQUIRED" } });
    expect(JSON.stringify(late)).not.toContain(TRADE_NO);
    const committed = await snapshot();
    expect(await persistLate()).toMatchObject({ created: false, originalApproval: false });
    expect(await snapshot()).toEqual(committed);
    await noWrite(() => db.transaction(tx => updateShipmentLocked(tx, 1,
      { status: "PENDING", paymentProof: `NEWEBPAY:${TRADE_NO}` }, { source: "sea_financial_guard" })), "SHIPMENT_CANCELLATION_PENDING");
    expect((await pool!.query(`SELECT * FROM "${SCHEMA}".notifications ORDER BY id`)).rows).toEqual(notificationsBefore);
    await assertNoFinancialSideEffects();
  });

  it("provider query exception is an actionable UNKNOWN receipt, never proof of closure", async () => {
    const view = await pending();
    const query = vi.fn(async (_identity: NewebpayPaymentIdentity): Promise<NewebpayPaymentQueryResult> => {
      throw Error("SYNTHETIC_NETWORK_TIMEOUT_NO_PROVIDER_IO");
    });
    const result = await check(view, "check_network_unknown_1213", { query });
    await assertRetained(result, "UNKNOWN");
    expect(query).toHaveBeenCalledTimes(1);
    expect(await checkAudits()).toHaveLength(1);
    expect(await reviewReceipts()).toHaveLength(1);
    await assertNoFinancialSideEffects();
  });
});
