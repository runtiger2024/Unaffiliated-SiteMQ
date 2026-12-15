import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import { readFileSync } from "node:fs";
import express from "express";
import { TRPCError } from "@trpc/server";
import type { Server } from "node:http";
const io = vi.hoisted(() => ({
  db: null as any,
  calls: 0,
  mode: "ok",
  hook: null as null | (() => Promise<void>),
  inputs: [] as any[],
}));
vi.mock("./db", () => ({
  getDb: async () => io.db,
  withTransaction: async (fn: any) => io.db.transaction(fn),
  getSettingByKey: async (key: string) =>
    (
      await io.db
        .select()
        .from(systemSettings)
        .where(eq(systemSettings.key, key))
    )[0] ?? null,
}));
vi.mock("./_core/env", () => ({
  ENV: {
    cookieSecret: "synthetic-local-cashier-signing-secret",
    isProduction: false,
  },
}));
vi.mock("./services/ecpay", async () => ({
  ...(await vi.importActual<any>("./services/ecpay")),
  createPaymentOrder: async (input: any) => {
    io.calls++;
    io.inputs.push(input);
    if (io.hook) await io.hook();
    if (io.mode === "throw") throw new Error("SYNTHETIC_TIMEOUT");
    return {
      actionUrl:
        io.mode === "invalid"
          ? "https://attacker.invalid/checkout"
          : "https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5",
      params: {
        MerchantTradeNo: input.merchantTradeNo,
        TotalAmount: String(
          input.totalAmount + (io.mode === "wrongAmount" ? 1 : 0)
        ),
        CheckMacValue: "SYNTHETIC_SIGNATURE",
      },
      formHtml: "unused",
    };
  },
}));
vi.mock("./services/newebpay", async () => ({
  ...(await vi.importActual<any>("./services/newebpay")),
  createNewebpayFormHtml: async (input: any) => {
    io.calls++;
    io.inputs.push(input);
    if (io.hook) await io.hook();
    if (io.mode === "throw") throw new Error("SYNTHETIC_TIMEOUT");
    return {
      gatewayUrl:
        io.mode === "invalid"
          ? "https://attacker.invalid/checkout"
          : "https://core.newebpay.com/MPG/mpg_gateway",
      merchantOrderNo:
        io.mode === "wrongNumber" ? "OTHERORDER" : input.merchantOrderNo,
      params: {
        MerchantID: "SYNTHETIC",
        TradeInfo: "SYNTHETIC_ENCRYPTED",
        TradeSha: "SYNTHETIC_SIGNATURE",
        Version: "2.0",
      },
      formHtml: "unused",
    };
  },
}));
import {
  shipments,
  packages,
  payments,
  bankTransfers,
  shipmentStatusEvents,
  systemSettings,
  users,
  warehouses,
  paymentProofEvents,
} from "../drizzle/schema";
import {
  shipmentCheckout,
  shipmentCheckoutOptions,
  shipmentCheckoutReceipt,
  assertNativeTransferEnabled,
  type CheckoutInput,
} from "./services/shipmentCashier";
import { registerShipmentCashierAppRoutes } from "./routers/shipmentCashierApp";
import {
  createAppPaymentHandoff,
  verifyAppPaymentHandoff,
  appPaymentHandoffTtlMs,
} from "./services/appPaymentHandoff";
import { appPaymentHandoffRouter } from "./appPaymentHandoffRoute";
import { cashHash, cashShipmentFingerprint } from "./services/cashWalletMath";
import { cashWalletOperations } from "../drizzle/cashWalletSchema";
import { wallets } from "../drizzle/schema";
import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from "./services/pricing";
import {
  createSeaSettlementContext,
  calculateConfirmedSeaSettlement,
  assertSeaSettlementReady,
} from "./services/seaExpressSettlement";
import { lockShipmentRow } from "./services/shipmentCompletion";
import { captureWarehouseOriginalProviderPaidTx } from "./services/warehouseCompletion";
import { CANCELLATION_ACTION } from "./services/shipmentCancellationFence";
import { encryptAES, buildTradeSha } from "./services/newebpay";
const SCHEMA = "app_cashier_synthetic_1213";
const SHIPMENT_NO = "LH202612130001";
const ORIGINAL_NO = `TRANSFER-${SHIPMENT_NO}`;
const PROVIDER_NO = "RPAPP2T"; // original globally unique payment.id 101 in base36
const KEY = "synthetic_cashier_original_0001";
const tables = [
  "users",
  "wallets",
  "warehouses",
  "shipments",
  "packages",
  "payments",
  "bank_transfers",
  "invoices",
  "payment_proof_events",
  "shipment_status_events",
  "system_settings",
  "cash_wallet_operations",
];
let pool: Pool,
  db: ReturnType<typeof drizzle>,
  server: Server,
  origin: string,
  created = false;
const flags = {
  onlinePaymentsEnabled: true,
  ecpayEnabled: true,
  newebpayEnabled: true,
  transferEnabled: true,
  walletEnabled: true,
  pointsEnabled: true,
  ecpayFeeRate: 0.03,
  newebpayFeeRate: 0.03,
};
async function setting(key: string, value: unknown) {
  await db
    .update(systemSettings)
    .set({ value })
    .where(eq(systemSettings.key, key));
}
async function snapshot() {
  const result: Record<string, any[]> = {};
  for (const t of tables)
    result[t] = (
      await pool.query(
        `SELECT * FROM "${SCHEMA}"."${t}" t ORDER BY to_jsonb(t)::text`
      )
    ).rows;
  return result;
}
async function input(
  method: "ecpay" | "newebpay" = "newebpay"
): Promise<CheckoutInput> {
  const q = await shipmentCheckoutOptions(1, 11);
  return {
    method,
    expectedRevision: q.revision,
    confirmationToken: q.confirmationToken!,
    operationKey: KEY,
  };
}
async function zeroWrite(fn: () => Promise<any>) {
  const before = await snapshot();
  await expect(fn()).rejects.toThrow();
  expect(await snapshot()).toEqual(before);
  expect(io.calls).toBe(0);
}
async function paidCallback() {
  await db.transaction(async tx => {
    const s = await lockShipmentRow(tx, 1);
    const dispatchedNo =
      io.inputs[0].merchantOrderNo ?? io.inputs[0].merchantTradeNo;
    const [p] = await tx
      .select()
      .from(payments)
      .where(eq(payments.merchantTradeNo, dispatchedNo))
      .for("update");
    expect(p).toMatchObject({
      id: 101,
      relatedId: 1,
      merchantTradeNo: dispatchedNo,
    });
    const at = new Date();
    const [paid] = await tx
      .update(payments)
      .set({
        status: "paid",
        paymentDate: at,
        ...(p.paymentGateway === "newebpay"
          ? { newebpayTradeNo: "SYNTHETIC_PROVIDER_PAID" }
          : { ecpayTradeNo: "SYNTHETIC_PROVIDER_PAID" }),
      })
      .where(eq(payments.id, 101))
      .returning();
    await captureWarehouseOriginalProviderPaidTx(tx, s, paid, {
      gateway: p.paymentGateway as "newebpay",
      merchantTradeNo: p.merchantTradeNo,
      providerTradeNo: "SYNTHETIC_PROVIDER_PAID",
      amount: p.amount,
    });
  });
}
describe("App cashier actual service + REST + existing money/funding/source/paid helpers, isolated PG17.9", () => {
  beforeAll(async () => {
    const pgUrl = process.env.CASHIER1213_TEST_DATABASE_URL;
    if (
      process.env.CASHIER_LOCAL_PG_QA !== "1" ||
      process.env.DATABASE_URL ||
      !pgUrl
    )
      throw new Error("EXPLICIT_OWNED_LOOPBACK_PG17_REQUIRED");
    const target = new URL(pgUrl);
    if (
      !["postgres:", "postgresql:"].includes(target.protocol) ||
      target.hostname !== "127.0.0.1" ||
      target.username !== "ubuntu" ||
      target.password ||
      target.pathname !== "/cashier_identity_synthetic" ||
      !/^\d{4,5}$/.test(target.port) ||
      target.port === "5432" ||
      target.search ||
      target.hash
    )
      throw new Error("EXPLICIT_OWNED_LOOPBACK_PG17_REQUIRED");
    pool = new Pool({
      connectionString: pgUrl,
      ssl: false,
      max: 4,
      options: `-c search_path=${SCHEMA} -c timezone=UTC -c statement_timeout=10000 -c lock_timeout=3000`,
    });
    const info = (
      await pool.query(
        "SELECT current_database() AS db,current_user AS usr,host(inet_server_addr()) AS host,inet_server_port() AS port,current_setting('server_version_num')::int AS version"
      )
    ).rows[0];
    expect(info).toEqual({
      db: "cashier_identity_synthetic",
      usr: "ubuntu",
      host: "127.0.0.1",
      port: Number(target.port),
      version: expect.any(Number),
    });
    expect([170009,170012]).toContain(info.version);
    console.info("CASHIER_SYNTHETIC_PG17_ADMITTED", JSON.stringify(info));
    await pool.query(`CREATE SCHEMA "${SCHEMA}"`);
    created = true;
    await pool.query(
      readFileSync(
        new URL("./fixtures/shipment-dispatch-synthetic.sql", import.meta.url),
        "utf8"
      )
    );
    await pool.query(readFileSync(new URL("../../drafts/coin-precision-numeric.sql", import.meta.url), "utf8"));
    // Exact existing cash table definition only, relocated to this private synthetic schema; no migration/public objects.
    const cashDDL = readFileSync(
      new URL(
        "./fixtures/cash-wallet-public-qualified-20261211.sql",
        import.meta.url
      ),
      "utf8"
    );
    const cashTable = cashDDL
      .match(/CREATE TABLE public\.cash_wallet_operations \([\s\S]*?\n\);/)![0]
      .replaceAll("public.", `"${SCHEMA}".`);
    await pool.query(cashTable);
    db = drizzle(pool);
    io.db = db;
    const app = express();
    app.use(express.json());
    app.use("/api/v1", (req, res, next) => {
      if (req.headers.authorization !== "Bearer SYNTHETIC")
        return res
          .status(401)
          .json({ data: null, error: { code: "UNAUTHORIZED" }, meta: {} });
      (req as any).appUser = { id: 11, isActive: true };
      next();
    });
    registerShipmentCashierAppRoutes(app, {
      ok: (res, data) => res.json({ data, error: null, meta: {} }),
      callerError: (res, e) => {
        const error = e as TRPCError;
        const status =
          error.code === "FORBIDDEN"
            ? 403
            : error.code === "CONFLICT"
              ? 409
              : error.code === "PRECONDITION_FAILED"
                ? 412
                : 500;
        return res.status(status).json({
          data: null,
          error: { code: error.code, message: error.message },
          meta: {},
        });
      },
    });
    app.use(appPaymentHandoffRouter);
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    origin = `http://127.0.0.1:${(server.address() as any).port}`;
  });
  beforeEach(async () => {
    io.calls = 0;
    io.mode = "ok";
    io.hook = null;
    io.inputs = [];
    await pool.query(
      `TRUNCATE ${tables.map(t => `"${SCHEMA}"."${t}"`).join(",")} RESTART IDENTITY CASCADE`
    );
    await db.insert(users).values([
      { id: 11, openId: "SYNTHETIC-OWNER", isActive: true },
      { id: 12, openId: "SYNTHETIC-OTHER", isActive: true },
    ]);
    await db.insert(warehouses).values({
      id: 1,
      code: "SYNTHETIC",
      name: "Synthetic",
      recipient: "Synthetic",
      phone: "0",
      address: "Synthetic",
      isActive: true,
    });
    await db.insert(shipments).values({
      id: 1,
      shipmentNo: SHIPMENT_NO,
      userId: 11,
      warehouseId: 1,
      recipientName: "Synthetic",
      phone: "0",
      shippingAddress: "Synthetic",
      idNumber: "SYNTHETIC",
      status: "PENDING_PAYMENT",
      revision: 3,
      totalCost: 1000,
      paymentMethod: "TRANSFER",
      packageCount: 1,
      breakdownJson: { synthetic: true },
    });
    await db.insert(packages).values({
      id: 1,
      trackingNumber: "SYNTHETIC",
      productName: "Synthetic",
      userId: 11,
      warehouseId: 1,
      shipmentId: 1,
      status: "SHIPPED",
    });
    await db.insert(payments).values({
      id: 101,
      merchantTradeNo: ORIGINAL_NO,
      userId: 11,
      relatedType: "shipment",
      relatedId: 1,
      amount: "1000.00",
      paymentMethod: "transfer",
      status: "pending",
    });
    await db.insert(systemSettings).values([
      { key: "feature_config", value: flags },
      ...["ecpay", "newebpay"].flatMap(g => [
        { key: `${g}_mode`, value: "production" },
        { key: `${g}_merchant_id`, value: "SYNTHETIC" },
        { key: `${g}_hash_key`, value: "SYNTHETICabcdefghijklmnopqrstuvw" },
        { key: `${g}_hash_iv`, value: "SYNTHETICabcdefg" },
      ]),
    ]);
  });
  afterAll(async () => {
    io.db = null;
    if (server)
      await new Promise<void>(resolve => server.close(() => resolve()));
    if (pool) {
      try {
        if (created) await pool.query(`DROP SCHEMA "${SCHEMA}" CASCADE`);
      } finally {
        await pool.end();
      }
    }
  });
  it("GET is zero-write, server fees and DTO have no config/form secrets", async () => {
    const before = await snapshot(),
      q = await shipmentCheckoutOptions(1, 11);
    expect(q).toMatchObject({
      revision: 3,
      baseCents: "100000",
      payable: true,
      transferEnabled: true,
      walletEnabled: true,
      pointsEnabled: true,
    });
    expect(q.options.map(o => [o.id, o.feeCents, o.totalCents])).toEqual([
      ["transfer", "0", "100000"],
      ["ecpay", "3000", "103000"],
      ["newebpay", "3000", "103000"],
    ]);
    expect(q.confirmationToken).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(q)).not.toMatch(
      /merchant|TradeInfo|123456789|hash_key/i
    );
    expect(await snapshot()).toEqual(before);
  });
  it.each([
    { onlinePaymentsEnabled: false },
    { onlinePaymentsEnabled: "true" },
  ])("master off leaves transfer independent %j", async patch => {
    await setting("feature_config", { ...flags, ...patch });
    expect(
      (await shipmentCheckoutOptions(1, 11)).options.map(o => o.id)
    ).toEqual(["transfer"]);
  });
  it.each(["ecpay", "newebpay"] as const)(
    "provider subgate off only removes %s",
    async gateway => {
      await setting("feature_config", {
        ...flags,
        [`${gateway}Enabled`]: false,
      });
      expect(
        (await shipmentCheckoutOptions(1, 11)).options.map(o => o.id)
      ).not.toContain(gateway);
    }
  );
  it("transfer off independently removes transfer/wallet/points and proof gate rejects without writes", async () => {
    await setting("feature_config", { ...flags, transferEnabled: false });
    expect(await shipmentCheckoutOptions(1, 11)).toMatchObject({
      transferEnabled: false,
      walletEnabled: false,
      pointsEnabled: false,
    });
    expect(
      (await shipmentCheckoutOptions(1, 11)).options.map(o => o.id)
    ).toEqual(["ecpay", "newebpay"]);
    await zeroWrite(assertNativeTransferEnabled);
  });
  it("wallet off cannot enable wallet apply while transfer remains", async () => {
    await setting("feature_config", { ...flags, walletEnabled: false });
    expect(await shipmentCheckoutOptions(1, 11)).toMatchObject({
      walletEnabled: false,
      transferEnabled: true,
    });
  });
  it.each(["test", "", null])(
    "merchant mode %s suppresses actual pay option",
    async mode => {
      await setting("newebpay_mode", mode);
      expect(
        (await shipmentCheckoutOptions(1, 11)).options.map(o => o.id)
      ).not.toContain("newebpay");
    }
  );
  it.each(["newebpay_merchant_id", "newebpay_hash_key", "ecpay_hash_iv"])(
    "missing merchant field %s fails closed",
    async key => {
      await setting(key, "");
      expect(
        (await shipmentCheckoutOptions(1, 11)).options.map(o => o.id)
      ).not.toContain(key.startsWith("ecpay") ? "ecpay" : "newebpay");
    }
  );
  it.each([undefined, "0.03", -1, 2, null])(
    "malformed rate %s has no provider fallback",
    async rate => {
      await setting("feature_config", { ...flags, newebpayFeeRate: rate });
      expect(
        (await shipmentCheckoutOptions(1, 11)).options.map(o => o.id)
      ).not.toContain("newebpay");
    }
  );
  it("unpriced null never becomes zero/payable", async () => {
    await db
      .update(shipments)
      .set({ totalCost: null })
      .where(eq(shipments.id, 1));
    expect(await shipmentCheckoutOptions(1, 11)).toMatchObject({
      baseCents: null,
      payable: false,
      options: [],
    });
  });
  it("integer TWD restriction never rounds original price", async () => {
    await db
      .update(shipments)
      .set({ totalCost: 1000.5 })
      .where(eq(shipments.id, 1));
    await db
      .update(payments)
      .set({ amount: "1000.50" })
      .where(eq(payments.id, 101));
    expect(
      (await shipmentCheckoutOptions(1, 11)).options.map(o => o.id)
    ).toEqual(["transfer"]);
  });
  it("owner and active owner reject zero-write", async () => {
    await zeroWrite(() => shipmentCheckoutOptions(1, 12));
    await db.update(users).set({ isActive: false }).where(eq(users.id, 11));
    await zeroWrite(() => shipmentCheckoutOptions(1, 11));
  });
  it("CAS stale revision rejects before provider", async () => {
    const i = await input();
    await zeroWrite(() =>
      shipmentCheckout(1, 11, { ...i, expectedRevision: 2 })
    );
  });
  it.each(["fee", "gate", "source"])(
    "fresh confirmation detects changed %s before reserve",
    async what => {
      const i = await input();
      if (what === "fee")
        await setting("feature_config", { ...flags, newebpayFeeRate: 0.04 });
      else if (what === "gate")
        await setting("feature_config", {
          ...flags,
          onlinePaymentsEnabled: false,
        });
      else
        await db
          .update(packages)
          .set({ productName: "changed" })
          .where(eq(packages.id, 1));
      await zeroWrite(() => shipmentCheckout(1, 11, i));
    }
  );
  it.each(["ecpay", "newebpay"] as const)(
    "%s reserves original id/merchant with saved fee, amount and method; replay/receipt zero IO",
    async method => {
      await db
        .update(payments)
        .set({ merchantTradeNo: "SYNTHETIC1" })
        .where(eq(payments.id, 101));
      const i = await input(method),
        r = await shipmentCheckout(1, 11, i);
      expect(r).toMatchObject({
        shipmentId: 1,
        paymentId: 101,
        revision: 4,
        method,
        baseCents: "100000",
        feeCents: "3000",
        totalCents: "103000",
        state: "ready",
        replayed: false,
      });
      expect(io.calls).toBe(1);
      expect(await db.select().from(payments)).toHaveLength(1);
      expect((await db.select().from(payments))[0]).toMatchObject({
        id: 101,
        merchantTradeNo: "SYNTHETIC1",
        amount: "1030.00",
        paymentGateway: method,
        paymentMethod: "credit_card",
      });
      expect((await db.select().from(shipments))[0]).toMatchObject({
        paymentSurcharge: "30.00",
        totalCost: 1000,
        revision: 4,
      });
      const before = await snapshot();
      const { appPaymentHandoff: _shortLivedUrl, ...stableOriginal } = r;
      expect(await shipmentCheckout(1, 11, i)).toMatchObject({
        ...stableOriginal,
        replayed: true,
      });
      expect(await shipmentCheckoutReceipt(1, 11, KEY)).toMatchObject({
        state: "ready",
        paymentId: 101,
        totalCents: "103000",
      });
      expect(await snapshot()).toEqual(before);
      expect(io.calls).toBe(1);
      expect(io.inputs[0].notifyUrl ?? io.inputs[0].returnUrl).toMatch(
        /^https:\/\/runpiggy-api.onrender.com\/api\//
      );
    }
  );
  it("durable DISPATCHING before adapter, simultaneous same-key double click only one IO", async () => {
    const i = await input();
    let release!: () => void;
    const hold = new Promise<void>(r => (release = r));
    let entered!: () => void;
    const seen = new Promise<void>(r => (entered = r));
    io.hook = async () => {
      const e = (await db.select().from(shipmentStatusEvents))[0];
      expect(e.metadata).toMatchObject({
        state: "DISPATCHING",
        paymentId: 101,
      });
      entered();
      await hold;
    };
    const first = shipmentCheckout(1, 11, i);
    await Promise.race([
      seen,
      first.then(() => {
        throw new Error("ADAPTER_NOT_ENTERED");
      }),
    ]);
    const second = await shipmentCheckout(1, 11, i);
    expect(second).toMatchObject({ state: "unknown", replayed: true });
    release();
    expect(await first).toMatchObject({ state: "ready" });
    expect(io.calls).toBe(1);
  });
  it.each(["ecpay", "newebpay"] as const)(
    "%s explicit TRANSFER-LH confirmation converts only original payment with exact saved identity/audit/source hashes",
    async method => {
      const originalShipment = (await db.select().from(shipments))[0];
      const originalParcels = await db.select().from(packages);
      const beforeGet = await snapshot();
      const i = await input(method);
      expect(await snapshot()).toEqual(beforeGet);
      const r = await shipmentCheckout(1, 11, i);
      expect(r).toMatchObject({
        paymentId: 101,
        shipmentId: 1,
        revision: 4,
        state: "ready",
        totalCents: "103000",
      });
      const ps = await db.select().from(payments);
      expect(ps).toHaveLength(1);
      expect(ps[0]).toMatchObject({
        id: 101,
        relatedId: 1,
        merchantTradeNo: PROVIDER_NO,
        paymentGateway: method,
        paymentMethod: "credit_card",
        amount: "1030.00",
      });
      expect(ps[0].merchantTradeNo).toMatch(/^[A-Za-z0-9]{1,20}$/);
      const ss = await db.select().from(shipments);
      expect(ss).toHaveLength(1);
      expect(ss[0]).toMatchObject({
        id: 1,
        shipmentNo: SHIPMENT_NO,
        totalCost: 1000,
        paymentSurcharge: "30.00",
        revision: 4,
      });
      const events = await db.select().from(shipmentStatusEvents);
      expect(events).toHaveLength(1);
      expect(events[0].metadata).toMatchObject({
        originalMerchantTradeNo: ORIGINAL_NO,
        savedPaymentNo: PROVIDER_NO,
        merchantTradeNo: PROVIDER_NO,
        sourceHash: cashHash([cashShipmentFingerprint(ss[0]), originalParcels]),
        sourceIdentity: {
          version: 1,
          shipmentId: 1,
          shipmentNo: SHIPMENT_NO,
          paymentId: 101,
          actorId: 11,
          originalMerchantTradeNo: ORIGINAL_NO,
          currentProviderMerchantTradeNo: PROVIDER_NO,
          originalAmountCents: "100000",
          originalRevision: 3,
          originalPaymentMethod: "transfer",
          originalShipmentPaymentMethod: "TRANSFER",
          originalPaymentSurchargeCents: "0",
          originalSourceHash: cashHash([
            cashShipmentFingerprint(originalShipment),
            originalParcels,
          ]),
        },
      });
      expect(cashShipmentFingerprint(ss[0])).not.toBe(
        cashShipmentFingerprint(originalShipment)
      );
      expect(io.inputs[0].merchantOrderNo ?? io.inputs[0].merchantTradeNo).toBe(
        PROVIDER_NO
      );
      expect(io.inputs[0].amt ?? io.inputs[0].totalAmount).toBe(1030);
      const beforeReplay = await snapshot();
      expect(await shipmentCheckout(1, 11, i)).toMatchObject({
        state: "ready",
        replayed: true,
      });
      expect(await shipmentCheckoutReceipt(1, 11, KEY)).toMatchObject({
        state: "ready",
        paymentId: 101,
      });
      await expect(
        shipmentCheckout(1, 11, {
          ...i,
          operationKey: "synthetic_cashier_other_0002",
        })
      ).rejects.toThrow();
      expect(await snapshot()).toEqual(beforeReplay);
      expect(io.calls).toBe(1);
    }
  );
  it("new provider code collision with any product payment suppresses online and stale confirmed POST is zero-write", async () => {
    const i = await input();
    await db.insert(payments).values({
      id: 202,
      merchantTradeNo: PROVIDER_NO,
      userId: 12,
      relatedType: "wallet_topup",
      amount: "1.00",
      paymentMethod: "credit_card",
      status: "pending",
    });
    const before = await snapshot();
    expect(
      (await shipmentCheckoutOptions(1, 11)).options.map(o => o.id)
    ).toEqual(["transfer"]);
    expect(await snapshot()).toEqual(before);
    await zeroWrite(() => shipmentCheckout(1, 11, i));
  });
  it.each(["number", "gateway", "amount", "evidence"])(
    "confirmation binds original current payment %s before rename",
    async kind => {
      const i = await input();
      const patch =
        kind === "number"
          ? { merchantTradeNo: "LEGALUPDATED1" }
          : kind === "gateway"
            ? { paymentGateway: "transfer" }
            : kind === "amount"
              ? { amount: "1001.00" }
              : { ecpayTradeNo: "SYNTHETIC_EXTERNAL" };
      await db.update(payments).set(patch).where(eq(payments.id, 101));
      await zeroWrite(() => shipmentCheckout(1, 11, i));
    }
  );
  it.each([
    "ecpayTradeNo",
    "newebpayResponse",
    "sinopacPayToken",
    "paymentNo",
  ] as const)(
    "original external %s evidence cannot rename even exact TRANSFER-LH",
    async field => {
      await db
        .update(payments)
        .set({
          [field]:
            field === "newebpayResponse" ? { synthetic: true } : "SYNTHETIC",
        })
        .where(eq(payments.id, 101));
      const before = await snapshot();
      expect(
        (await shipmentCheckoutOptions(1, 11)).options.some(
          o => o.id !== "transfer"
        )
      ).toBe(false);
      expect(await snapshot()).toEqual(before);
      expect(io.calls).toBe(0);
    }
  );
  it.each(["savedPaymentNo", "originalMerchantTradeNo", "sourceIdentity"])(
    "tampered dispatched audit %s locks receipt and same key without redispatch",
    async field => {
      const i = await input();
      await shipmentCheckout(1, 11, i);
      const e = (await db.select().from(shipmentStatusEvents))[0];
      await db
        .update(shipmentStatusEvents)
        .set({ metadata: { ...(e.metadata as any), [field]: "TAMPERED" } })
        .where(eq(shipmentStatusEvents.id, e.id));
      const before = await snapshot();
      await expect(shipmentCheckoutReceipt(1, 11, KEY)).rejects.toThrow();
      await expect(shipmentCheckout(1, 11, i)).rejects.toThrow();
      expect(await snapshot()).toEqual(before);
      expect(io.calls).toBe(1);
    }
  );
  it.each(["merchantTradeNo", "amount"])(
    "saved payment %s change after dispatch locks identity without rename or new key",
    async field => {
      const i = await input();
      await shipmentCheckout(1, 11, i);
      await db
        .update(payments)
        .set(
          field === "amount"
            ? { amount: "1031.00" }
            : { merchantTradeNo: ORIGINAL_NO }
        )
        .where(eq(payments.id, 101));
      const before = await snapshot();
      await expect(shipmentCheckoutReceipt(1, 11, KEY)).rejects.toThrow();
      await expect(shipmentCheckout(1, 11, i)).rejects.toThrow();
      expect(await snapshot()).toEqual(before);
      expect(io.calls).toBe(1);
    }
  );
  it("revision change after dispatch is UNKNOWN receipt-only, never new provider IO", async () => {
    const i = await input();
    await shipmentCheckout(1, 11, i);
    await db.update(shipments).set({ revision: 5 }).where(eq(shipments.id, 1));
    const before = await snapshot();
    expect(await shipmentCheckoutReceipt(1, 11, KEY)).toMatchObject({
      state: "unknown",
    });
    expect(await shipmentCheckout(1, 11, i)).toMatchObject({
      state: "unknown",
    });
    expect(await snapshot()).toEqual(before);
    expect(io.calls).toBe(1);
  });
  it.each(["ecpay", "newebpay"] as const)(
    "%s provider response identity/amount mismatch is durable UNKNOWN, never a new attempt",
    async method => {
      io.mode = method === "ecpay" ? "wrongAmount" : "wrongNumber";
      const i = await input(method);
      expect(await shipmentCheckout(1, 11, i)).toMatchObject({
        state: "unknown",
      });
      const before = await snapshot();
      expect(await shipmentCheckout(1, 11, i)).toMatchObject({
        state: "unknown",
        replayed: true,
      });
      expect(await snapshot()).toEqual(before);
      expect(io.calls).toBe(1);
    }
  );
  it("other key conflicts and original is retained", async () => {
    const i = await input();
    await shipmentCheckout(1, 11, i);
    const before = await snapshot();
    await expect(
      shipmentCheckout(1, 11, {
        ...i,
        operationKey: "synthetic_cashier_other_0002",
      })
    ).rejects.toThrow();
    expect(await snapshot()).toEqual(before);
    expect(io.calls).toBe(1);
  });
  it.each(["throw", "invalid"])(
    "%s provider result UNKNOWN and same/other keys never redispatch",
    async mode => {
      io.mode = mode;
      const i = await input();
      expect(await shipmentCheckout(1, 11, i)).toMatchObject({
        state: "unknown",
      });
      expect(await shipmentCheckout(1, 11, i)).toMatchObject({
        state: "unknown",
        replayed: true,
      });
      expect(await shipmentCheckoutReceipt(1, 11, KEY)).toMatchObject({
        state: "unknown",
      });
      await expect(
        shipmentCheckout(1, 11, {
          ...i,
          operationKey: "synthetic_cashier_other_0002",
        })
      ).rejects.toThrow();
      expect(io.calls).toBe(1);
      expect(
        (await db.select().from(shipmentStatusEvents))[0].metadata
      ).toMatchObject({ state: "UNKNOWN" });
    }
  );
  it("reserve late SQL rollback changes no money or attempt, no adapter IO", async () => {
    const i = await input();
    await pool.query(
      `CREATE FUNCTION "${SCHEMA}".cashier_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_RESERVE_ROLLBACK'; END $$; CREATE TRIGGER cashier_fail BEFORE INSERT ON shipment_status_events FOR EACH ROW EXECUTE FUNCTION "${SCHEMA}".cashier_fail()`
    );
    try {
      await zeroWrite(() => shipmentCheckout(1, 11, i));
    } finally {
      await pool.query(
        `DROP TRIGGER cashier_fail ON shipment_status_events; DROP FUNCTION "${SCHEMA}".cashier_fail()`
      );
    }
  });
  it.each(["ecpay", "newebpay"] as const)(
    "%s callback-before-finish valid original helper returns paid read-only, no form/attempt overwrite",
    async method => {
      const i = await input(method);
      io.hook = paidCallback;
      expect(await shipmentCheckout(1, 11, i)).toMatchObject({ state: "paid" });
      expect(
        (await db.select().from(shipmentStatusEvents))[0].metadata
      ).toMatchObject({ state: "DISPATCHING" });
      const before = await snapshot();
      expect(await shipmentCheckoutReceipt(1, 11, KEY)).toMatchObject({
        state: "paid",
      });
      expect(await snapshot()).toEqual(before);
      expect(io.calls).toBe(1);
    }
  );
  it("bare paid without original proof is unknown, return success cannot forge paid", async () => {
    const i = await input();
    await shipmentCheckout(1, 11, i);
    await db
      .update(payments)
      .set({ status: "paid", paymentDate: new Date() })
      .where(eq(payments.id, 101));
    expect(await shipmentCheckoutReceipt(1, 11, KEY)).toMatchObject({
      state: "unknown",
    });
  });
  it("V398 nonzero provider fee never advertises online or writes surcharge", async () => {
    await db
      .update(shipments)
      .set({ breakdownJson: { mode: "sea_express", settlementVersion: 398 } })
      .where(eq(shipments.id, 1));
    const q = await shipmentCheckoutOptions(1, 11);
    expect(q.options.some(o => o.id !== "transfer")).toBe(false);
    expect(q.reason).toBe("此海快單目前請使用轉帳；線上付款費用待確認");
    expect(q.reason).not.toContain("V398");
    expect((await db.select().from(shipments))[0].paymentSurcharge).toBe(
      "0.00"
    );
  });
  it.each([
    "transaction",
    "cash-event",
    "proof",
    "transfer",
    "second-payment",
    "source-owner",
    "points",
  ])("%s original conflict blocks online with zero mutation", async kind => {
    if (kind === "transaction")
      await db
        .update(shipments)
        .set({ transactionId: 9 })
        .where(eq(shipments.id, 1));
    if (kind === "cash-event")
      await db.insert(shipmentStatusEvents).values({
        shipmentId: 1,
        userId: 11,
        status: "PENDING_PAYMENT",
        source: "synthetic",
        action: "CASH_APPLIED",
        metadata: {},
      });
    if (kind === "proof")
      await db
        .update(shipments)
        .set({ paymentProof: "https://synthetic.invalid/proof" })
        .where(eq(shipments.id, 1));
    if (kind === "transfer")
      await db.insert(bankTransfers).values({
        userId: 11,
        paymentId: 101,
        amount: "1000.00",
        receiptImageUrl: "https://synthetic.invalid/proof",
      });
    if (kind === "second-payment")
      await db.insert(payments).values({
        merchantTradeNo: "SYNTHETIC_SECOND",
        userId: 11,
        relatedType: "shipment",
        relatedId: 1,
        amount: "1000.00",
        paymentMethod: "transfer",
      });
    if (kind === "source-owner")
      await db.update(packages).set({ userId: 12 }).where(eq(packages.id, 1));
    if (kind === "points")
      await db
        .update(shipments)
        .set({ pointsUsed: "1.00" })
        .where(eq(shipments.id, 1));
    const before = await snapshot();
    const q = await shipmentCheckoutOptions(1, 11).catch(() => null);
    if (q) expect(q.options.some(o => o.id !== "transfer")).toBe(false);
    expect(await snapshot()).toEqual(before);
    expect(io.calls).toBe(0);
  });
  it("arbitrary illegal original merchant number fails closed without rename or reserve", async () => {
    await db
      .update(payments)
      .set({ merchantTradeNo: "TRANSFER-OTHER-SHIPMENT" })
      .where(eq(payments.id, 101));
    const before = await snapshot(),
      q = await shipmentCheckoutOptions(1, 11);
    expect(q.options.map(o => o.id)).toEqual(["transfer"]);
    expect(q.reason).toBe("原付款編號暫不支援線上付款，請使用轉帳");
    expect(await snapshot()).toEqual(before);
    expect(io.calls).toBe(0);
  });
  it("transfer-only payable always has fresh confirmation token", async () => {
    await setting("feature_config", { ...flags, onlinePaymentsEnabled: false });
    const before = await snapshot(),
      q = await shipmentCheckoutOptions(1, 11);
    expect(q).toMatchObject({
      payable: true,
      options: [
        {
          id: "transfer",
          baseCents: "100000",
          feeCents: "0",
          totalCents: "100000",
        },
      ],
    });
    expect(q.confirmationToken).toMatch(/^[a-f0-9]{64}$/);
    expect(await snapshot()).toEqual(before);
    expect(io.calls).toBe(0);
  });
  it("valid original MIXED funding shows only remaining additive transfer option and preserves full original payment", async () => {
    await db
      .update(shipments)
      .set({ totalCost: 200 })
      .where(eq(shipments.id, 1));
    await db
      .update(payments)
      .set({
        merchantTradeNo: ORIGINAL_NO,
        amount: "200.00",
        paymentGateway: "transfer",
      })
      .where(eq(payments.id, 101));
    await db.insert(wallets).values({ id: 1, userId: 11, balance: "876.55" });
    const row = (await db.select().from(shipments))[0],
      op = "00000000-0000-4000-8000-000000000001",
      key = "synthetic_cash_apply_0001",
      at = new Date(),
      hash = cashHash({ syntheticCashApply: 1 });
    const evidence = {
      version: 1,
      operationId: op,
      requestHash: hash,
      shipmentId: 1,
      userId: 11,
      actorId: 11,
      walletId: 1,
      paymentId: 101,
      feeCents: "20000",
      cashCents: "12345",
      transferCents: "7655",
      mode: "MIXED",
      balanceBeforeCents: "100000",
      balanceAfterCents: "87655",
      shipmentFingerprint: cashShipmentFingerprint(row),
      appliedRevision: 3,
      paidAt: null,
      appliedAt: at.toISOString(),
    };
    const result = {
      operationId: op,
      operationKey: key,
      shipmentId: 1,
      paymentId: 101,
      revision: 3,
      feeCents: "20000",
      cashAppliedCents: "12345",
      remainingTransferCents: "7655",
      balanceAfterCents: "87655",
      mode: "MIXED",
      paymentState: "PENDING_TRANSFER",
      shipmentStatus: "PENDING_PAYMENT",
      paidAt: null,
      eventId: 500,
      replayed: false,
    };
    await db.insert(shipmentStatusEvents).values({
      id: 500,
      shipmentId: 1,
      userId: 11,
      actorUserId: 11,
      status: "PENDING_PAYMENT",
      source: "cash_wallet",
      action: "CASH_APPLIED",
      shipmentRevision: 3,
      dedupeKey: `cash_apply_${op}`,
      metadata: evidence,
      createdAt: at,
    });
    await db.insert(cashWalletOperations).values({
      id: op,
      kind: "SHIPMENT_APPLY",
      userId: 11,
      walletId: 1,
      actorId: 11,
      operationKey: key,
      requestHash: hash,
      amountCents: BigInt(12345),
      balanceBeforeCents: BigInt(100000),
      balanceAfterCents: BigInt(87655),
      shipmentId: 1,
      paymentId: 101,
      evidence,
      result: result as any,
      createdAt: at,
    });
    await db.insert(bankTransfers).values({
      userId: 11,
      paymentId: 101,
      amount: "76.55",
      status: "pending",
    });
    const before = await snapshot(),
      q = await shipmentCheckoutOptions(1, 11);
    expect(q).toMatchObject({
      baseCents: "20000",
      payable: true,
      options: [
        {
          id: "transfer",
          baseCents: "7655",
          feeCents: "0",
          totalCents: "7655",
        },
      ],
    });
    expect(q.options).toHaveLength(1);
    expect(q.confirmationToken).toMatch(/^[a-f0-9]{64}$/);
    expect(await snapshot()).toEqual(before);
    expect(io.calls).toBe(0);
  });
  it("canonical verified V398 sea transferOnly remains truly payable with token, zero surcharge and no online option", async () => {
    await db
      .update(packages)
      .set({
        billingCategory: "express",
        productName: "Synthetic",
        arrivedBoxesJson: [{ boxNumber: 1, type: "express", weight: 1 }],
      })
      .where(eq(packages.id, 1));
    const rates = normalizeRateConfig({
      ...DEFAULT_RATE_CONFIG,
      categories: {
        ...DEFAULT_RATE_CONFIG.categories,
        express: {
          name: "海快",
          description: "",
          pricingMode: "sea_express",
          weightRate: 52,
          volumeRate: 52,
        },
      },
      seaExpress: { ...DEFAULT_RATE_CONFIG.seaExpress, minimumCharge: 0 },
    });
    const parcels = await db.select().from(packages),
      ctx = createSeaSettlementContext(parcels, rates, 0, 1)!;
    const calc = calculateConfirmedSeaSettlement(ctx, [
      {
        id: "A",
        packingUnit: "final_packed_unit",
        measurementStatus: "measured",
        length: 30,
        width: 30,
        height: 30,
        weight: 8,
        sources: [{ packageId: 1, sourceBoxNumber: 1 }],
      },
    ]);
    const warehouse = (await db.select().from(warehouses))[0];
    await db
      .update(shipments)
      .set({
        totalCost: calc.totalCost,
        totalWeight: calc.totalActualWeight,
        totalCbm: calc.totalCbm,
        totalCai: calc.totalVolumetricCai,
        breakdownJson: {
          ...calc.breakdown,
          warehouseSnapshot: warehouse,
          packingVerification: {
            source: "warehouse_admin",
            actorUserId: 11,
            warehouseId: 1,
            measuredAt: new Date().toISOString(),
            note: "合成倉庫核定",
            confirmedRevision: 3,
          },
        },
      })
      .where(eq(shipments.id, 1));
    await db
      .update(payments)
      .set({
        merchantTradeNo: ORIGINAL_NO,
        amount: `${calc.totalCost}.00`,
      })
      .where(eq(payments.id, 101));
    expect(
      assertSeaSettlementReady((await db.select().from(shipments))[0])
    ).not.toBeNull();
    const before = await snapshot(),
      q = await shipmentCheckoutOptions(1, 11);
    expect(q.payable).toBe(true);
    expect(q.options.map(o => o.id)).toEqual(["transfer"]);
    expect(q.confirmationToken).toMatch(/^[a-f0-9]{64}$/);
    expect(q.options[0].baseCents).toBe(q.options[0].totalCents);
    expect(q.reason).toBe("此海快單目前請使用轉帳；線上付款費用待確認");
    expect(await snapshot()).toEqual(before);
    expect(io.calls).toBe(0);
  });
  it("missing receipt is exact unconfirmed and never rebuilds/dispatches", async () => {
    const before = await snapshot();
    expect(await shipmentCheckoutReceipt(1, 11, KEY)).toEqual({
      state: "unconfirmed",
    });
    expect(await snapshot()).toEqual(before);
    expect(io.calls).toBe(0);
  });
  it("actual REST auth/strict DTO/options/checkout/receipt contract", async () => {
    const path = `${origin}/api/v1/shipments/1`,
      headers = {
        Authorization: "Bearer SYNTHETIC",
        "Content-Type": "application/json",
        "Idempotency-Key": KEY,
      };
    expect((await fetch(`${path}/checkout-options`)).status).toBe(401);
    const q = await (
      await fetch(`${path}/checkout-options`, { headers })
    ).json();
    expect(q.error).toBeNull();
    const body = {
      method: "newebpay",
      expectedRevision: q.data.revision,
      confirmationToken: q.data.confirmationToken,
    };
    expect(
      (
        await fetch(`${path}/checkout`, {
          method: "POST",
          headers,
          body: JSON.stringify({ ...body, amount: 1 }),
        })
      ).status
    ).toBe(400);
    expect(
      (
        await fetch(`${path}/checkout`, {
          method: "POST",
          headers: { ...headers, "Idempotency-Key": "short" },
          body: JSON.stringify(body),
        })
      ).status
    ).toBe(400);
    const response = await fetch(`${path}/checkout`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      data: { paymentId: 101, state: "ready" },
      error: null,
    });
    expect(
      await (
        await fetch(`${path}/checkout-receipt?key=${KEY}`, { headers })
      ).json()
    ).toMatchObject({ data: { paymentId: 101, state: "ready" }, error: null });
    expect(io.calls).toBe(1);
  });
  it("handoff rendering escape/CSP/expiry/reopen are pure render with no new payment", async () => {
    await db.update(payments).set({ paymentGateway: "ecpay", paymentMethod: "credit_card" }).where(eq(payments.id, 101));
    const signed = createAppPaymentHandoff({
      userId: 11,
      gateway: "ecpay",
      actionUrl: "https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5",
      fields: { MerchantTradeNo: ORIGINAL_NO, TotalAmount: "1000", ItemName: '<script>"&' },
    });
    const before = await snapshot();
    for (let n = 0; n < 2; n++) {
      const r = await fetch(`${origin}/api/app-payment-handoff/${signed}`);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-security-policy")).toContain(
        "form-action https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5;"
      );
      expect(await r.text()).toContain("&lt;script&gt;&quot;&amp;");
    }
    expect(() =>
      verifyAppPaymentHandoff(
        signed,
        "synthetic-local-cashier-signing-secret",
        Date.now() + appPaymentHandoffTtlMs + 1
      )
    ).toThrow();
    expect(await snapshot()).toEqual(before);
    expect(io.calls).toBe(0);
  });
  it.each(["owner", "amount", "number", "provider", "paid", "cancelled", "physical"])("signed legacy handoff rejects mismatched or unavailable original %s, zero writes", async kind => {
    await db.update(payments).set({ paymentGateway: "ecpay", paymentMethod: "credit_card", ...(kind === "paid" ? { status: "paid", paymentDate: new Date() } : {}), ...(kind === "provider" ? { paymentGateway: "newebpay" } : {}) }).where(eq(payments.id, 101));
    if (kind === "cancelled") await db.update(shipments).set({ status: "CANCELLED" }).where(eq(shipments.id, 1));
    if (kind === "physical") await db.update(shipments).set({ loadingDate: new Date() }).where(eq(shipments.id, 1));
    const signed = createAppPaymentHandoff({ userId: kind === "owner" ? 12 : 11, gateway: "ecpay", actionUrl: "https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5", fields: { MerchantTradeNo: kind === "number" ? "NOT_THE_ORIGINAL" : ORIGINAL_NO, TotalAmount: kind === "amount" ? "999" : "1000" } });
    const before = await snapshot();
    const response = await fetch(`${origin}/api/app-payment-handoff/${signed}`);
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain('id="payment-form"');
    expect(await snapshot()).toEqual(before);
    expect(io.calls).toBe(0);
  });
  it("real signed NewebPay original is verified against the persisted payment before JIT; tampered SHA is refused", async () => {
    await db.update(payments).set({ paymentGateway: "newebpay", paymentMethod: "credit_card", merchantTradeNo: "RPSYNTHETIC01" }).where(eq(payments.id, 101));
    const key = "SYNTHETICabcdefghijklmnopqrstuvw", iv = "SYNTHETICabcdefg";
    const plain = "MerchantID=SYNTHETIC&RespondType=JSON&TimeStamp=1&Version=2.0&MerchantOrderNo=RPSYNTHETIC01&Amt=1000&ItemDesc=SYNTHETIC&ReturnURL=https%3A%2F%2Frun-piggy.com%2Fapi%2Fnewebpay%2Freturn&NotifyURL=https%3A%2F%2Frun-piggy.com%2Fapi%2Fnewebpay%2Fnotify&CREDIT=1";
    const TradeInfo = encryptAES(plain, key, iv), fields = { MerchantID: "SYNTHETIC", Version: "2.0", TradeInfo, TradeSha: buildTradeSha(TradeInfo, key, iv) };
    const before = await snapshot();
    for (const tamper of [false, true]) {
      const signed = createAppPaymentHandoff({ userId: 11, gateway: "newebpay", actionUrl: "https://core.newebpay.com/MPG/mpg_gateway", fields: { ...fields, ...(tamper ? { TradeSha: "0".repeat(64) } : {}) } });
      expect((await fetch(`${origin}/api/app-payment-handoff/${signed}`)).status).toBe(tamper ? 400 : 200);
    }
    expect(await snapshot()).toEqual(before);
    expect(io.calls).toBe(0);
  });
  it("READY original reopens once without provider IO; modified original form and active cancellation never hand off, but original receipt remains queryable", async () => {
    const result = await shipmentCheckout(1, 11, await input("ecpay"));
    expect(result.state).toBe("ready");
    const path = result.appPaymentHandoff!.url;
    expect((await fetch(origin + path)).status).toBe(200);
    const original = verifyAppPaymentHandoff(decodeURIComponent(path.split("/").at(-1)!));
    const altered = createAppPaymentHandoff({ userId: 11, ...original, fields: { ...original.fields, CheckMacValue: "OTHER_SIGNATURE" } });
    expect((await fetch(`${origin}/api/app-payment-handoff/${altered}`)).status).toBe(400);
    await db.insert(shipmentStatusEvents).values({ shipmentId: 1, userId: 11, status: "PENDING_PAYMENT", source: "shipment_cancel_review", action: CANCELLATION_ACTION, shipmentRevision: 3, dedupeKey: "synthetic_cancel_fence_original", metadata: { shipmentCancellationV1: { version: 1, requestKey: "synthetic-original-request", state: "PAYMENT_CHECK_REQUIRED", customerReason: "合成取消", paid: false, operationHash: "synthetic", actorId: 11, actorRole: "MEMBER" } } });
    const before = await snapshot();
    expect((await fetch(origin + path)).status).toBe(400);
    const receipt = await shipmentCheckoutReceipt(1, 11, KEY);
    expect(receipt).toMatchObject({ paymentId: 101, operationKey: KEY, state: "unknown" });
    expect(receipt.appPaymentHandoff).toBeUndefined();
    const options = await shipmentCheckoutOptions(1, 11);
    expect(options).toMatchObject({ payable: false, operation: { paymentId: 101, operationKey: KEY, state: "unknown" } });
    expect(await snapshot()).toEqual(before);
    expect(io.calls).toBe(1);
  });
  it.each([
    "https://attacker.invalid/MPG/mpg_gateway",
    "https://core.newebpay.com/other",
    "https://core.newebpay.com/MPG/mpg_gateway?redirect=x",
    "https://user@core.newebpay.com/MPG/mpg_gateway",
  ])("handoff rejects unsafe host/path %s", async actionUrl => {
    expect(() =>
      createAppPaymentHandoff({
        userId: 11,
        gateway: "newebpay",
        actionUrl,
        fields: { TradeInfo: "SYNTHETIC" },
      })
    ).toThrow();
  });
});
