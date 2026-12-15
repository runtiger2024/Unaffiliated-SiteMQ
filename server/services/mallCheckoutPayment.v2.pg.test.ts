import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import { eq } from "drizzle-orm";
import { createHTTPServer } from "@trpc/server/adapters/standalone";
import express from "express";
import { router } from "../_core/trpc";
import { createTransport } from "../../../app/src/api/transport";
import {
  createMallPaymentApi,
  createMallPaymentController,
} from "../../../app/src/lib/mall/paymentController";
import { createSessionManager } from "../../../app/src/auth/session";
import * as s from "../../drizzle/schema";
const seams = vi.hoisted(() => ({
  getDb: vi.fn(),
  withTransaction: vi.fn(),
  getSettingByKey: vi.fn(),
  getUserPermissions: vi.fn(async () => ["invoices", "super_admin"]),
  queryTrade: vi.fn(),
  queryNeweb: vi.fn(),
  queryNewebCredit: vi.fn(),
  refundNeweb: vi.fn(),
  queryEcpayCredit: vi.fn(),
  refundEcpay: vi.fn(),
  issue: vi.fn(async () => ({
    code: 0,
    invoice_number: "AB12345678",
    invoice_date: "20261214",
  })),
  lookup: vi.fn(async () => ({ code: 71 })),
}));
vi.mock("../db", () => seams);
vi.mock("./ecpay", async importOriginal => ({
  ...(await importOriginal<any>()),
  queryTrade: seams.queryTrade,
  creditCardRefund: seams.refundEcpay,
}));
vi.mock("./newebpay", async importOriginal => ({
  ...(await importOriginal<any>()),
  queryOriginalNewebpayPayment: seams.queryNeweb,
  queryOriginalNewebpayCredit: seams.queryNewebCredit,
  refundOriginalNewebpayCredit: seams.refundNeweb,
}));
vi.mock("./ecpayRefundQuery", async importOriginal => ({
  ...(await importOriginal<any>()),
  queryOriginalCredit: seams.queryEcpayCredit,
}));
vi.mock("./amego", async importOriginal => ({
  ...(await importOriginal<any>()),
  issueMallInvoiceExact: seams.issue,
  queryMallInvoiceExact: seams.lookup,
}));
import {
  createMallCheckoutPaymentService,
  mallCheckoutPayments,
  readMallCheckoutIntentTx,
  type MallCheckoutIntent,
  type MallPaymentAdapter,
} from "./mallCheckoutPayment";
import { mallRefundInputs, type MallRefundIntent } from "./mallCheckoutRefund";
import { createAppPaymentHandoff } from "./appPaymentHandoff";
import { decimalToCashCents, centsToCashDecimal } from "./cashWalletMath";
import { mallRouter } from "../routers/mall";
import { mallAdminRouter } from "../routers/mallAdmin";
import { mallPaymentHttpRouter } from "../routers/mallPaymentHttp";
import { generateCheckMacValue } from "./ecpay";
import { encryptAES, buildTradeSha } from "./newebpay";
import { installMallDeductionFunding } from "./mallDeductionPolicy";
import { createMallDeductionService } from "./mallDeductions";
import {
  cancel,
  recordRefund,
  reviewReturn,
  expireMallOrders,
} from "./mallReturns";
import { reviewPayment } from "./mallPayments";
import { postPiggyCoinLedgerTx } from "./piggyCoinsFunding";
const root = new URL("../../../", import.meta.url).pathname,
  dir = `${root}tests/mall-v22/pgdata`;
if (
  process.env.MALL_V2_OWNED_PG !== "1" ||
  process.env.MALL_V2_PG_PORT !== "56521" ||
  process.env.MALL_V2_PG_DIR !== dir ||
  (process.env.DATABASE_URL ?? "") !== ""
)
  throw Error("V22_OWNED_PG_56521_REQUIRED");
const pool = new Pool({
    connectionString: "postgresql://ubuntu@127.0.0.1:56521/postgres",
    max: 8,
    options: "-c statement_timeout=15000 -c lock_timeout=8000",
  }),
  db = drizzle(pool);
const tableNames = [
  "adminRoles",
  "adminRoleAssignments",
  "users",
  "wallets",
  "transactions",
  "mallOrders",
  "mallPayments",
  "mallOrderItems",
  "mallFulfillmentGroups",
  "mallExtraChargeQuotes",
  "mallReturns",
  "mallOrderEvents",
  "mallSkus",
  "mallProducts",
  "notifications",
  "notificationOutbox",
  "systemSettings",
  "invoices",
  "shipments",
  "payments",
  "packages",
  "mallInvoiceIntents",
  "activityLogs",
  "paymentProofEvents",
];
function fixtureDDL() {
  const dialect = new PgDialect(),
    names = new Map<string, string[]>();
  let text = "";
  for (const name of tableNames)
    for (const c of getTableConfig((s as any)[name]).columns) {
      const e = (c as any).enum;
      if (e) names.set(e.enumName, e.enumValues);
    }
  for (const [name, values] of names)
    text += `CREATE TYPE "${name}" AS ENUM (${values.map(v => `'${v}'`).join(",")});\n`;
  for (const name of tableNames) {
    const cfg = getTableConfig((s as any)[name]);
    text += `CREATE TABLE "${cfg.name}" (${cfg.columns
      .map(c => {
        let def = "";
        if (c.default !== undefined) {
          const d = c.default;
          def =
            " DEFAULT " +
            (d && typeof d === "object" && "queryChunks" in d
              ? dialect.sqlToQuery(d as any).sql
              : typeof d === "string"
                ? `'${d.replaceAll("'", "''")}'`
                : typeof d === "object"
                  ? `'${JSON.stringify(d)}'`
                  : JSON.stringify(d));
        }
        return `"${c.name}" ${c.getSQLType()}${c.primary ? " PRIMARY KEY" : ""}${c.notNull ? " NOT NULL" : ""}${def}`;
      })
      .join(",")});\n`;
  }
  return text;
}
let sequence = 0;
async function fixture(amount = "200.00") {
  const [o] = await db
    .insert(s.mallOrders)
    .values({
      userId: 1,
      orderNo: `MALL-V2-SYNTHETIC-${++sequence}`,
      idempotencyKey: `synthetic_v2_${sequence}`,
      requestHash: "a".repeat(64),
      amount,
      invoiceSnapshot: { type: "PERSONAL", buyerName: "Synthetic" } as any,
    })
    .returning();
  const [p] = await db
    .insert(s.mallPayments)
    .values({ orderId: o.id, userId: 1, purpose: "BASE", amount })
    .returning();
  const [g] = await db
    .insert(s.mallFulfillmentGroups)
    .values({
      orderId: o.id,
      warehouseId: 1,
      deliveryMode: "WAREHOUSE",
      saleMode: "IN_STOCK",
      warehouseSnapshot: {} as any,
      extraChargeStatus: "NOT_REQUIRED",
    })
    .returning();
  const [item] = await db
    .insert(s.mallOrderItems)
    .values({
      orderId: o.id,
      groupId: g.id,
      productId: 1,
      skuId: 1,
      quantity: 1,
      warehouseId: 1,
      deliveryMode: "WAREHOUSE",
      saleMode: "IN_STOCK",
      unitPrice: amount,
      lineTotal: amount,
      snapshot: { productName: "Original 商品", unitPrice: amount } as any,
    })
    .returning();
  return { o, p, g, item };
}
async function setting(key: string, value: unknown) {
  const [old] = await db
    .select()
    .from(s.systemSettings)
    .where(eq(s.systemSettings.key, key));
  if (old)
    await db
      .update(s.systemSettings)
      .set({ value: value as any })
      .where(eq(s.systemSettings.id, old.id));
  else await db.insert(s.systemSettings).values({ key, value: value as any });
}
const features = {
  onlinePaymentsEnabled: true,
  ecpayEnabled: true,
  newebpayEnabled: true,
  ecpayFeeRate: "0.030000",
  newebpayFeeRate: "0.025000",
  // Isolated provider fixtures only. Production never receives this setting.
  mallEcpayCompletionVerified: true,
};
const caller = (id = 1) =>
  mallRouter.createCaller({
    user: { id, isActive: true },
    req: {},
    res: {},
  } as any);
async function input(
  f: Awaited<ReturnType<typeof fixture>>,
  gateway: "newebpay" = "newebpay"
) {
  const q = await caller().checkoutPaymentQuote({
    orderId: f.o.id,
    paymentId: f.p.id,
    gateway,
  });
  expect(q.enabled, q.reason ?? "disabled").toBe(true);
  return {
    orderId: f.o.id,
    paymentId: f.p.id,
    gateway,
    expectedRevision: q.revision,
    quoteHash: q.quoteHash!,
    operationKey: `mall_v2_original_${f.o.id}`,
  };
}
async function original(f: Awaited<ReturnType<typeof fixture>>) {
  return db.transaction(async tx =>
    readMallCheckoutIntentTx(
      tx as any,
      (
        await db.select().from(s.mallOrders).where(eq(s.mallOrders.id, f.o.id))
      )[0],
      (
        await db
          .select()
          .from(s.mallPayments)
          .where(eq(s.mallPayments.id, f.p.id))
      )[0]
    )
  );
}
async function funded(f: Awaited<ReturnType<typeof fixture>>) {
  const service = createMallDeductionService(db as any),
    q = await service.quote(1, {
      orderId: f.o.id,
      cashCents: "1000",
      coins: "100",
    });
  expect(q.eligible).toBe(true);
  return service.confirm(1, {
    orderId: f.o.id,
    cashCents: "1000",
    coins: "100",
    expectedRevision: q.revision,
    confirmationToken: q.confirmationToken!,
    operationKey: `mall_v2_funding_${f.o.id}`,
  });
}
const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
function sealHistorical<T extends { receiptHash: string }>(
  body: Omit<T, "receiptHash">
): T {
  return { ...body, receiptHash: digest(body) } as T;
}
// Synthetic pre-archive records only. Never call the new ECPay create path.
async function historicalEcpayPayment(
  f: Awaited<ReturnType<typeof fixture>>,
  funding?: Awaited<ReturnType<typeof funded>>,
  handoff = false
) {
  const base = funding
      ? BigInt(funding.bankDueCents)
      : decimalToCashCents(f.o.amount),
    fee = ((base * 30000n + 50000000n) / 100000000n) * 100n,
    total = base + fee,
    [order] = await db
      .select()
      .from(s.mallOrders)
      .where(eq(s.mallOrders.id, f.o.id)),
    merchantTradeNo = `RPM${f.p.id.toString(36).toUpperCase()}`,
    fields: Record<string, string> = {
      MerchantID: "SYNTHETIC",
      MerchantTradeNo: merchantTradeNo,
      TotalAmount: (total / 100n).toString(),
    };
  fields.CheckMacValue = generateCheckMacValue(
    fields,
    "SYNTHETIC_ECPAY_KEY",
    "SYNTHETIC_ECPAY_IV"
  );
  const form = handoff
      ? {
          actionUrl: "https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5",
          fields,
        }
      : null,
    data = {
      orderId: f.o.id,
      paymentId: f.p.id,
      gateway: "ecpay" as const,
      expectedRevision: order.revision,
      quoteHash: digest({ historical: f.o.id, base: base.toString() }),
      operationKey: `historical_ecpay_${f.o.id}`,
    },
    intent = sealHistorical<MallCheckoutIntent>({
      version: 2,
      orderId: f.o.id,
      ownerId: 1,
      paymentId: f.p.id,
      gateway: "ecpay",
      operationKey: data.operationKey,
      requestHash: digest(data),
      quoteHash: data.quoteHash,
      revision: order.revision + 1,
      baseNetCents: base.toString(),
      handlingFeeCents: fee.toString(),
      totalPaidCents: total.toString(),
      rate: "0.030000",
      configHash: digest({
        gateway: "ecpay",
        config: features,
        merchantId: "SYNTHETIC",
        mode: "test",
      }),
      merchantId: "SYNTHETIC",
      mode: "test",
      merchantTradeNo,
      fundingOperationId: funding?.operationId ?? null,
      state: handoff ? "READY" : "UNKNOWN",
      tradeNo: null,
      handedOffAt: null,
      form,
      handoffToken: form
        ? createAppPaymentHandoff({ gateway: "ecpay", userId: 1, ...form })
        : null,
    });
  await db.transaction(async tx => {
    // metadata uses json, not jsonb: preserve the sealed body's key order.
    await tx.insert(s.mallOrderEvents).values({
      orderId: f.o.id,
      userId: 1,
      actorUserId: 1,
      type: "MALL_CHECKOUT_INTENT_V2",
      dedupeKey: `mall_checkout_v2_${f.p.id}`,
      message: "Synthetic pre-archive ECPay original payment",
      metadata: intent as unknown as Record<string, unknown>,
    });
    await tx
      .update(s.mallPayments)
      .set({
        amount: centsToCashDecimal(total),
        note: "MALL_ORIGINAL_ONLINE_PAYMENT",
      })
      .where(eq(s.mallPayments.id, f.p.id));
    await tx
      .update(s.mallOrders)
      .set({ revision: intent.revision })
      .where(eq(s.mallOrders.id, f.o.id));
  });
  expect(await original(f)).toEqual(intent);
  return data;
}
beforeAll(async () => {
  expect(process.env.MALL_V2_OWNED_PG).toBe("1");
  expect(process.env.DATABASE_URL ?? "").toBe("");
  expect((await pool.query("SHOW data_directory")).rows[0].data_directory).toBe(
    dir
  );
  expect(
    (await pool.query("SHOW server_version_num")).rows[0].server_version_num
  ).toBe("170012");
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  await pool.query(fixtureDDL());
  await pool.query(
    'CREATE UNIQUE INDEX mall_v2_event_unique ON mall_order_events("orderId","dedupeKey")'
  );
  await pool.query(readFileSync(`${root}drafts/mall-deductions.sql`, "utf8"));
  await pool.query(readFileSync(`${root}drafts/piggy-coins.sql`, "utf8"));
  await db.insert(s.users).values([
    { id: 1, openId: "SYNTHETIC_MALL_V2", isActive: true },
    { id: 2, openId: "OTHER_SYNTHETIC_MALL_V2", isActive: true },
    { id: 3, openId: "SYNTHETIC_FINANCE", role: "admin", isActive: true },
    {
      id: 4,
      openId: "SYNTHETIC_INACTIVE_FINANCE",
      role: "admin",
      isActive: false,
    },
    { id: 5, openId: "SYNTHETIC_WAREHOUSE", role: "user", isActive: true },
  ]);
  await db
    .insert(s.wallets)
    .values({ userId: 1, balance: "1000.00", points: "123.45" });
  await db.insert(s.mallSkus).values({
    id: 1,
    productId: 1,
    skuCode: "synthetic",
    combinationKey: "synthetic",
    warehousePrice: "200.00",
    directPrice: "200.00",
    saleMode: "IN_STOCK",
    stockOnHand: 100,
    stockReserved: 100,
    warehouseId: 1,
  } as any);
  await db.transaction(tx =>
    postPiggyCoinLedgerTx(tx as any, {
      userId: 1,
      deltaCoins: 10000,
      kind: "SYNTHETIC_TEST",
      businessKey: "synthetic:mall:v2:grant",
    })
  );
  await setting("feature_config", features);
  await setting("bank_info", {
    bankName: "Synthetic",
    branchName: "Synthetic",
    accountNumber: "SYNTHETIC",
    accountName: "Synthetic",
  });
  await setting("amego_company_ban", "12345678");
  await setting("mall_deductions_policy", {
    version: 1,
    enabled: true,
    maxCoinDiscountBps: 10000,
  });
  await pool.query(
    "UPDATE piggy_coin_policy SET enabled=true,effective_at=now()-interval '1 minute' WHERE id=1"
  );
  for (const [key, value] of Object.entries({
    ecpay_merchant_id: "SYNTHETIC",
    ecpay_hash_key: "SYNTHETIC_ECPAY_KEY",
    ecpay_hash_iv: "SYNTHETIC_ECPAY_IV",
    ecpay_mode: "test",
    newebpay_merchant_id: "MS12345678",
    newebpay_hash_key: "KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK",
    newebpay_hash_iv: "IIIIIIIIIIIIIIII",
    newebpay_mode: "test",
  }))
    await setting(key, value);
  seams.getDb.mockResolvedValue(db);
  seams.withTransaction.mockImplementation((fn: any) => db.transaction(fn));
  seams.getSettingByKey.mockImplementation(
    async (key: string) =>
      (
        await db
          .select()
          .from(s.systemSettings)
          .where(eq(s.systemSettings.key, key))
      )[0]
  );
  installMallDeductionFunding();
});
afterAll(async () => {
  await pool.end();
});
it("銀行与已啟用線上選項使用真DB費率，缺總開關／費率disabled", async () => {
  const f = await fixture();
  const r = await caller().checkoutPaymentOptions({
    orderId: f.o.id,
    paymentId: f.p.id,
  });
  expect(
    r.options.map(q => [q.gateway, q.handlingFeeCents, q.totalPaidCents])
  ).toEqual([
    ["transfer", "0", "20000"],
    ["newebpay", "500", "20500"],
  ]);
  expect(r.options.some(q => q.gateway === "ecpay")).toBe(false);
  await setting("feature_config", {
    ...features,
    onlinePaymentsEnabled: false,
  });
  expect(
    (
      await caller().checkoutPaymentQuote({
        orderId: f.o.id,
        paymentId: f.p.id,
        gateway: "newebpay",
      })
    ).enabled
  ).toBe(false);
  await setting("feature_config", { ...features, newebpayFeeRate: undefined });
  expect(
    (
      await caller().checkoutPaymentQuote({
        orderId: f.o.id,
        paymentId: f.p.id,
        gateway: "newebpay",
      })
    ).enabled
  ).toBe(false);
  await setting("feature_config", features);
});
it("原小數實付不round，不送金流；銀行仍原金額", async () => {
  const f = await fixture("200.25");
  const q = await caller().checkoutPaymentQuote({
    orderId: f.o.id,
    paymentId: f.p.id,
    gateway: "newebpay",
  });
  expect(q.enabled).toBe(false);
  expect(q.reason).toContain("金流僅支援整元實付");
  expect(q.baseNetCents).toBe("20025");
  expect(
    (
      await caller().checkoutPaymentQuote({
        orderId: f.o.id,
        paymentId: f.p.id,
        gateway: "transfer",
      })
    ).totalPaidCents
  ).toBe("20025");
});
it("真router拒跨帳、匿名、客戶費率與錯版本；零意圖", async () => {
  const f = await fixture(),
    i = await input(f);
  await expect(caller(2).checkoutPaymentCreate(i)).rejects.toThrow();
  await expect(
    mallRouter.createCaller({ user: null } as any).checkoutPaymentCreate(i)
  ).rejects.toThrow();
  await expect(
    caller().checkoutPaymentCreate({ ...i, fee: 0 } as any)
  ).rejects.toThrow();
  await expect(
    caller().checkoutPaymentCreate({
      ...i,
      expectedRevision: i.expectedRevision + 1,
    })
  ).rejects.toThrow();
  expect(await original(f)).toBeNull();
});
it("併發同key只建立一原付款；改key與改渠道不重扣", async () => {
  const f = await fixture(),
    i = await input(f);
  const r = await Promise.all([
    caller().checkoutPaymentCreate(i),
    caller().checkoutPaymentCreate(i),
  ]);
  expect(r.every(v => ["DISPATCHING", "READY"].includes(v.state))).toBe(true);
  expect((await original(f))?.totalPaidCents).toBe("20500");
  await expect(
    caller().checkoutPaymentCreate({ ...i, operationKey: "other_original_key" })
  ).rejects.toThrow("禁止換key");
  await expect(
    caller().checkoutPaymentCreate({ ...i, gateway: "transfer" })
  ).rejects.toThrow("禁止換key");
  expect(
    (
      await db
        .select()
        .from(s.mallPayments)
        .where(eq(s.mallPayments.id, f.p.id))
    )[0].amount
  ).toBe("205.00");
});
it("外部建立逾時耐久UNKNOWN只查原，取消不能退原debit", async () => {
  const f = await fixture();
  await funded(f);
  const adapter: MallPaymentAdapter = {
      config: vi.fn(async () => ({
        merchantId: "MS12345678",
        mode: "test" as const,
        ready: true,
      })),
      form: vi.fn(async () => {
        throw Error("timeout");
      }),
      query: vi.fn(async (i: MallCheckoutIntent) => ({
        outcome: "UNKNOWN" as const,
        merchantId: i.merchantId,
        mode: i.mode,
        key: i.merchantTradeNo,
        amountCents: i.totalPaidCents,
      })),
    },
    service = createMallCheckoutPaymentService(adapter),
    q = await service.quote(1, {
      orderId: f.o.id,
      paymentId: f.p.id,
      gateway: "newebpay",
    }),
    i = {
      orderId: f.o.id,
      paymentId: f.p.id,
      gateway: "newebpay" as const,
      expectedRevision: q.revision,
      quoteHash: q.quoteHash!,
      operationKey: `timeout_original_${f.o.id}`,
    };
  expect(q.enabled, q.reason ?? "disabled").toBe(true);
  const r = await service.create(1, i);
  expect(r.state).toBe("UNKNOWN");
  await service.create(1, i);
  await service.receipt(1, {
    orderId: i.orderId,
    paymentId: i.paymentId,
    operationKey: i.operationKey,
  });
  expect(adapter.form).toHaveBeenCalledTimes(1);
  expect(adapter.query).toHaveBeenCalledTimes(1);
  await expect(
    cancel(1, { orderId: f.o.id, reason: "Synthetic" })
  ).rejects.toThrow("不能釋放原扣抵");
  expect(
    (
      await pool.query(
        "SELECT * FROM mall_deduction_operations WHERE \"orderId\"=$1 AND kind='RELEASE'",
        [f.o.id]
      )
    ).rows
  ).toHaveLength(0);
});
it("錯商家／實付不能核款，真原查核核准185含費且商品一批一次開票", async () => {
  const f = await fixture();
  await funded(f);
  const i = await input(f),
    r = await caller().checkoutPaymentCreate(i),
    intent = (await original(f))!;
  expect(r.totalPaidCents).toBe("18500");
  const receipt = {
    outcome: "PAID" as const,
    merchantId: intent.merchantId,
    mode: intent.mode,
    key: intent.merchantTradeNo,
    amountCents: intent.totalPaidCents,
    tradeNo: "12345678901",
  };
  await expect(
    mallCheckoutPayments.confirm(intent, { ...receipt, amountCents: "18000" })
  ).rejects.toThrow("實收不一致");
  await expect(
    mallCheckoutPayments.confirm(intent, { ...receipt, merchantId: "WRONG" })
  ).rejects.toThrow("身份");
  seams.queryNeweb.mockResolvedValueOnce({
    outcome: "PAID",
    merchantId: intent.merchantId,
    mode: intent.mode,
    merchantTradeNo: intent.merchantTradeNo,
    amountMoneyCents: 18500,
    tradeNo: receipt.tradeNo,
  });
  expect(
    (
      await caller().checkoutPaymentReceipt({
        orderId: i.orderId,
        paymentId: i.paymentId,
        operationKey: i.operationKey,
      })
    )?.state
  ).toBe("PAID");
  const [inv] = await db
    .select()
    .from(s.mallInvoiceIntents)
    .where(eq(s.mallInvoiceIntents.orderId, f.o.id));
  expect(inv.state).toBe("CONFIRMED");
  expect(inv.payload.totalAmount).toBe("185.00");
  expect(inv.payload.items).toMatchObject([
    { description: "商品一批", quantity: 1, amount: "185.00" },
  ]);
  const frozen = structuredClone(inv);
  expect(
    (
      await caller().checkoutPaymentReceipt({
        orderId: i.orderId,
        paymentId: i.paymentId,
        operationKey: i.operationKey,
      })
    )?.state
  ).toBe("PAID");
  expect(
    (
      await db
        .select()
        .from(s.mallInvoiceIntents)
        .where(eq(s.mallInvoiceIntents.id, inv.id))
    )[0]
  ).toEqual(frozen);
});
it("銀行核款與既有原debit整筆退款仍單次、歷史invoiceBasis v2保留", async () => {
  const f = await fixture(),
    funding = await funded(f);
  await db
    .update(s.mallOrders)
    .set({ status: "RETURN_REQUESTED", paymentStatus: "APPROVED" })
    .where(eq(s.mallOrders.id, f.o.id));
  await db
    .update(s.mallPayments)
    .set({ status: "APPROVED", reviewedAt: new Date(), reviewedBy: 2 })
    .where(eq(s.mallPayments.id, f.p.id));
  const [ret] = await db
    .insert(s.mallReturns)
    .values({
      orderId: f.o.id,
      userId: 1,
      reason: "Synthetic",
      status: "APPROVED",
    })
    .returning();
  const refund = {
    returnId: ret.id,
    amount: "180.00",
    bankReference: "SYNTHETIC_ORIGINAL_BANK",
    refundedAt: new Date().toISOString(),
  };
  await expect(
    recordRefund(2, { ...refund, amount: "179.00" })
  ).rejects.toThrow();
  await recordRefund(2, refund);
  await recordRefund(2, refund);
  const releases = (
    await pool.query(
      'SELECT result FROM mall_deduction_operations WHERE "reversesId"=$1',
      [funding.operationId]
    )
  ).rows;
  expect(releases).toHaveLength(1);
  expect(releases[0].result).toMatchObject({
    cashCents: "1000",
    coins: "100",
    invoiceBasisVersion: 2,
  });
});
it("線上原付款不許再銀行核款與假銀行退款", async () => {
  const f = await fixture(),
    i = await input(f);
  await caller().checkoutPaymentCreate(i);
  await expect(
    reviewPayment(2, {
      paymentId: f.p.id,
      approved: true,
      operationKey: `bank_review_${f.o.id}`,
      expectedOrderRevision: i.expectedRevision + 1,
      expectedProofEventId: null,
    })
  ).rejects.toThrow("不可由銀行憑證");
});
it("App控制器經真loopback HTTP/router建原付款，重啟僅原key查核", async () => {
  const f = await fixture(),
    rpc = router({ mall: mallRouter }),
    server = createHTTPServer({
      router: rpc,
      basePath: "/api/trpc/",
      createContext: ({ req, res }) =>
        ({
          req,
          res,
          user:
            req.headers.authorization === "Bearer mall-v2-synthetic"
              ? { id: 1, isActive: true }
              : null,
        }) as any,
    });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  try {
    const a = server.address();
    if (!a || typeof a === "string") throw Error("HTTP required");
    const owner = createSessionManager();
    owner.observeAccount(1, owner.current());
    const scope = owner.current(),
      api = createMallPaymentApi(
        createTransport({
          baseUrl: `http://127.0.0.1:${a.port}`,
          session: owner,
          tokens: { access: async () => "mall-v2-synthetic" } as any,
        })
      );
    const values = new Map<string, string>(),
      storage = {
        getItemAsync: async (k: string) => values.get(k) ?? null,
        setItemAsync: async (k: string, v: string) => {
          values.set(k, v);
        },
        deleteItemAsync: async (k: string) => {
          values.delete(k);
        },
      };
    const c = createMallPaymentController({
        api,
        storage,
        owner,
        scope,
        orderId: f.o.id,
        paymentId: f.p.id,
        nonce: () => `http_original_${f.o.id}`,
      }),
      q = await api.quote(f.o.id, f.p.id, "newebpay", { scope });
    const r = await c.create(q);
    expect(r.state).toBe("READY");
    expect(r.totalPaidCents).toBe("20500");
    const restored = createMallPaymentController({
      api,
      storage,
      owner,
      scope,
      orderId: f.o.id,
      paymentId: f.p.id,
      nonce: () => {
        throw Error("new key forbidden");
      },
    });
    await restored.resume();
    await restored.check();
    await expect(restored.create(q)).rejects.toThrow("原付款已送出");
  } finally {
    await new Promise<void>((r, j) => server.close(e => (e ? j(e) : r())));
  }
});
it.each(["ecpay", "newebpay"] as const)(
  "真HTTP %s簽章callback核原實付（綠界僅歷史seed）；無簽章／重複／一次handoff",
  async gateway => {
    const f = await fixture(),
      i = gateway === "ecpay"
        ? await historicalEcpayPayment(f, undefined, true)
        : await input(f, gateway),
      r = gateway === "ecpay"
        ? (await mallCheckoutPayments.receipt(1, {
            orderId: i.orderId,
            paymentId: i.paymentId,
            operationKey: i.operationKey,
          }, false))!
        : await caller().checkoutPaymentCreate({ ...i, gateway: "newebpay" }),
      intent = (await original(f))!;
    const app = express();
    app.use(mallPaymentHttpRouter);
    const server = await new Promise<any>(resolve => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      const handoff = new URL(r.handoffUrl!).pathname;
      expect((await fetch(base + handoff)).status).toBe(200);
      expect((await fetch(base + handoff)).status).toBe(400);
      const path = `/api/mall-payments/${gateway}/callback`;
      expect(
        (
          await fetch(base + path, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: "Status=SUCCESS",
          })
        ).status
      ).toBe(400);
      let body: Record<string, string>;
      if (gateway === "ecpay") {
        body = {
          MerchantID: "SYNTHETIC",
          MerchantTradeNo: intent.merchantTradeNo,
          TradeAmt: "206",
          RtnCode: "1",
          TradeNo: "12345678901",
          SimulatePaid: "0",
        };
        body.CheckMacValue = generateCheckMacValue(
          body,
          "SYNTHETIC_ECPAY_KEY",
          "SYNTHETIC_ECPAY_IV"
        );
      } else {
        const plain = JSON.stringify({
            Status: "SUCCESS",
            Result: {
              MerchantID: "MS12345678",
              MerchantOrderNo: intent.merchantTradeNo,
              Amt: 205,
              TradeNo: "12345678901",
              PaymentType: "CREDIT",
            },
          }),
          TradeInfo = encryptAES(
            plain,
            "KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK",
            "IIIIIIIIIIIIIIII"
          );
        body = {
          Status: "SUCCESS",
          MerchantID: "MS12345678",
          TradeInfo,
          TradeSha: buildTradeSha(
            TradeInfo,
            "KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK",
            "IIIIIIIIIIIIIIII"
          ),
        };
      }
      for (let n = 0; n < 2; n++)
        expect(
          (
            await fetch(base + path, {
              method: "POST",
              headers: { "content-type": "application/x-www-form-urlencoded" },
              body: new URLSearchParams(body),
            })
          ).status
        ).toBe(200);
      expect((await original(f))?.state).toBe("PAID");
      expect(
        (
          await db
            .select()
            .from(s.mallInvoiceIntents)
            .where(eq(s.mallInvoiceIntents.orderId, f.o.id))
        )[0].payload.items[0].description
      ).toBe("商品一批");
    } finally {
      await new Promise<void>((r, j) =>
        server.close((e: any) => (e ? j(e) : r()))
      );
    }
  }
);

it("缺銀行配置仍能讀商城付款資訊與已啟用線上；銀行disabled", async () => {
  const f = await fixture();
  await setting("bank_info", null);
  try {
    const info = await caller().checkoutPaymentInfo({ orderId: f.o.id });
    expect(info.bankInfo).toBeNull();
    expect(info.bankUnavailable).toBe(true);
    const options = await caller().checkoutPaymentOptions({
      orderId: f.o.id,
      paymentId: f.p.id,
    });
    expect(options.options.find(q => q.gateway === "transfer")?.enabled).toBe(
      false
    );
    expect(options.options.find(q => q.gateway === "newebpay")?.enabled).toBe(
      true
    );
    expect(options.options.some(q => q.gateway === "ecpay")).toBe(false);
  } finally {
    await setting("bank_info", {
      bankName: "Synthetic",
      branchName: "Synthetic",
      accountNumber: "SYNTHETIC",
      accountName: "Synthetic",
    });
  }
});
it("線上UNKNOWN付款查無只查原key，銀行proof不能再提交", async () => {
  const f = await fixture(),
    i = await input(f);
  await caller().checkoutPaymentCreate(i);
  const intent = (await original(f))!;
  const queryCalls = seams.queryNeweb.mock.calls.length;
  seams.queryNeweb.mockResolvedValueOnce({
    outcome: "UNKNOWN",
    merchantId: intent.merchantId,
    mode: intent.mode,
    merchantTradeNo: intent.merchantTradeNo,
    amountMoneyCents: Number(intent.totalPaidCents),
  });
  const r = await caller().checkoutPaymentReceipt({
    orderId: i.orderId,
    paymentId: i.paymentId,
    operationKey: i.operationKey,
  });
  expect(r?.state).not.toBe("PAID");
  expect(seams.queryNeweb).toHaveBeenCalledTimes(queryCalls + 1);
  expect(seams.queryNeweb.mock.lastCall?.[0]).toEqual({
    merchantId: intent.merchantId,
    mode: intent.mode,
    merchantTradeNo: intent.merchantTradeNo,
    amountMoneyCents: Number(intent.totalPaidCents),
  });
  await expect(
    caller().submitPaymentProof({
      orderId: f.o.id,
      paymentId: f.p.id,
      proofUrl: "https://res.cloudinary.com/synthetic/image/upload/proof.png",
      submissionKey: `online_proof_${f.o.id}`,
      expectedOrderRevision: i.expectedRevision + 1,
      expectedProofEventId: null,
    })
  ).rejects.toThrow("只");
  expect((await original(f))?.merchantTradeNo).toBe(
    `RPM${f.p.id.toString(36).toUpperCase()}`
  );
});
it("發票外部逾時不撤回已核款，後續只查原發票；商品一批凍結", async () => {
  const f = await fixture(),
    i = await input(f);
  await caller().checkoutPaymentCreate(i);
  const intent = (await original(f))!;
  seams.issue.mockRejectedValueOnce(Error("synthetic invoice timeout"));
  expect(
    (
      await mallCheckoutPayments.confirm(intent, {
        outcome: "PAID",
        merchantId: intent.merchantId,
        mode: intent.mode,
        key: intent.merchantTradeNo,
        amountCents: intent.totalPaidCents,
        tradeNo: "12345678901",
      })
    ).state
  ).toBe("PAID");
  const [invoice] = await db
    .select()
    .from(s.mallInvoiceIntents)
    .where(eq(s.mallInvoiceIntents.orderId, f.o.id));
  expect(invoice.state).toBe("UNKNOWN");
  const { dispatchPreparedMallInvoice } = await import("./mallInvoice");
  await dispatchPreparedMallInvoice(1, {
    orderId: f.o.id,
    intentId: invoice.id,
    invoiceId: invoice.invoiceId!,
    state: invoice.state,
  });
  expect((await original(f))?.state).toBe("PAID");
  expect(
    (
      await db
        .select()
        .from(s.mallInvoiceIntents)
        .where(eq(s.mallInvoiceIntents.id, invoice.id))
    )[0].payload
  ).toEqual(invoice.payload);
});
it("新銀行發票商品一批，原已開發票不改商品名或金額", async () => {
  const f = await fixture();
  await db
    .update(s.mallPayments)
    .set({
      status: "REVIEWING",
      submittedAt: new Date(),
      proofUrl: "https://fixture.invalid/bank.png",
    })
    .where(eq(s.mallPayments.id, f.p.id));
  await reviewPayment(2, {
    paymentId: f.p.id,
    approved: true,
    operationKey: `bank_paid_${f.o.id}`,
    expectedOrderRevision: f.o.revision,
    expectedProofEventId: null,
  });
  const [intent] = await db
    .select()
    .from(s.mallInvoiceIntents)
    .where(eq(s.mallInvoiceIntents.orderId, f.o.id));
  expect(intent.payload.items).toMatchObject([
    { description: "商品一批", quantity: 1, amount: "200.00" },
  ]);
  const [legacy] = await db
    .insert(s.invoices)
    .values({
      orderId: "MALL-HISTORICAL-SYNTHETIC",
      userId: 1,
      buyerName: "Synthetic",
      buyerIdentifier: "0000000000",
      totalAmount: "123.00",
      salesAmount: "123.00",
      taxAmount: "0.00",
      items: [
        {
          description: "歷史商品品項",
          quantity: 3,
          unitPrice: 41,
          amount: 123,
        },
      ],
      invoiceNumber: "ZZ12345678",
      status: "issued",
    })
    .returning();
  const { buildMallPaidInvoiceTx } = await import("./mallDeductionInvoice");
  await db.transaction(async tx =>
    buildMallPaidInvoiceTx(
      tx as any,
      (
        await db.select().from(s.mallOrders).where(eq(s.mallOrders.id, f.o.id))
      )[0],
      [f.item],
      [
        {
          ...f.p,
          status: "APPROVED",
          reviewedAt: new Date(),
          reviewedBy: 2,
        } as any,
      ],
      [f.g],
      [],
      "AMEGO:12345678:f0401-v397"
    )
  );
  expect(
    (await db.select().from(s.invoices).where(eq(s.invoices.id, legacy.id)))[0]
  ).toEqual(legacy);
});
it("歷史invoiceBasis v1不重釋為v2，cash計入原票但小豬幣不計", async () => {
  const f = await fixture(),
    r = await funded(f);
  await pool.query(
    `UPDATE mall_deduction_operations SET evidence=jsonb_set(evidence,'{version}','1'),result=jsonb_set(jsonb_set(result,'{invoiceBasisVersion}','1'),'{invoiceBasisCents}','"19000"') WHERE id=$1`,
    [r.operationId]
  );
  await db
    .update(s.mallPayments)
    .set({ status: "APPROVED", reviewedAt: new Date(), reviewedBy: 2 })
    .where(eq(s.mallPayments.id, f.p.id));
  const { buildMallPaidInvoiceTx } = await import("./mallDeductionInvoice");
  const p = await db.transaction(tx =>
    buildMallPaidInvoiceTx(
      tx as any,
      f.o,
      [f.item],
      [
        {
          ...f.p,
          amount: "180.00",
          status: "APPROVED",
          reviewedAt: new Date(),
          reviewedBy: 2,
        } as any,
      ],
      [f.g],
      [],
      "AMEGO:12345678:f0401-v397"
    )
  );
  expect(p.totalAmount).toBe("190.00");
  expect(p.items[0].description).toBe("商品一批");
});
it("原商家切換後UNKNOWN不能查新商家或放行付款", async () => {
  const f = await fixture(),
    i = await input(f);
  await caller().checkoutPaymentCreate(i);
  const before = seams.queryNeweb.mock.calls.length;
  await setting("newebpay_merchant_id", "CHANGED123");
  try {
    const r = await caller().checkoutPaymentReceipt({
      orderId: i.orderId,
      paymentId: i.paymentId,
      operationKey: i.operationKey,
    });
    expect(r?.state).not.toBe("PAID");
    expect(seams.queryNeweb.mock.calls).toHaveLength(before);
  } finally {
    await setting("newebpay_merchant_id", "MS12345678");
  }
});
it("原發票準備DB故障仍保原付款核款，不假零或重扣", async () => {
  const f = await fixture(),
    i = await input(f);
  await caller().checkoutPaymentCreate(i);
  const intent = (await original(f))!;
  await pool.query(
    `CREATE FUNCTION mall_v2_invoice_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_INVOICE_PREPARE_FAILURE'; END $$; CREATE TRIGGER mall_v2_invoice_fail BEFORE INSERT ON invoices FOR EACH ROW EXECUTE FUNCTION mall_v2_invoice_fail()`
  );
  try {
    expect(
      (
        await mallCheckoutPayments.confirm(intent, {
          outcome: "PAID",
          merchantId: intent.merchantId,
          mode: intent.mode,
          key: intent.merchantTradeNo,
          amountCents: intent.totalPaidCents,
          tradeNo: "12345678901",
        })
      ).state
    ).toBe("PAID");
    expect(
      (
        await db
          .select()
          .from(s.mallPayments)
          .where(eq(s.mallPayments.id, f.p.id))
      )[0].status
    ).toBe("APPROVED");
    expect(
      await db
        .select()
        .from(s.mallInvoiceIntents)
        .where(eq(s.mallInvoiceIntents.orderId, f.o.id))
    ).toHaveLength(0);
  } finally {
    await pool.query(
      "DROP TRIGGER mall_v2_invoice_fail ON invoices; DROP FUNCTION mall_v2_invoice_fail()"
    );
  }
});
// Product acceptance red test: require a real original-provider refund entry; never relax bank-proof guards.
it("需求8完整線上原金流退款與原debit單次退還尚未安全接通（保留FAIL）", async () => {
  const f = await fixture();
  await funded(f);
  const i = await input(f, "newebpay");
  await caller().checkoutPaymentCreate(i);
  const intent = (await original(f))!;
  await setting("amego_company_ban", null);
  await mallCheckoutPayments.confirm(intent, {
    outcome: "PAID",
    merchantId: intent.merchantId,
    mode: intent.mode,
    key: intent.merchantTradeNo,
    amountCents: intent.totalPaidCents,
    tradeNo: "12345678901",
  });
  await setting("amego_company_ban", "12345678");
  await db
    .update(s.mallOrders)
    .set({ status: "RETURN_REQUESTED" })
    .where(eq(s.mallOrders.id, f.o.id));
  const [ret] = await db
    .insert(s.mallReturns)
    .values({
      orderId: f.o.id,
      userId: 1,
      reason: "Synthetic original provider refund",
      status: "APPROVED",
    })
    .returning();
  await expect(
    recordRefund(2, {
      returnId: ret.id,
      amount: "185.00",
      bankReference: "SYNTHETIC_NOT_PROVIDER_SETTLEMENT",
      refundedAt: new Date().toISOString(),
    })
  ).rejects.toThrow("原金流退款與結算確認");
  // No fallback to bank reference. A production implementation must reserve the original refund and verify provider settlement before internal RELEASE.
  expect(
    (mallCheckoutPayments as unknown as Record<string, unknown>).refundOriginal,
    "BLOCKED: 缺商城原金流耐久退款／原結算查核入口"
  ).toBeTypeOf("function");
});

// Original acceptance assertions remain; general online fixtures now use NewebPay.
const financeCaller = (id = 3, role = "admin") =>
  mallAdminRouter.createCaller({
    user: { id, role, isActive: true },
    req: {},
    res: {},
  } as any);
const refundReceiptInput = (f: {
  data: {
    orderId: number;
    paymentId: number;
    returnId: number;
    operationKey: string;
  };
}) => ({
  orderId: f.data.orderId,
  paymentId: f.data.paymentId,
  returnId: f.data.returnId,
  operationKey: f.data.operationKey,
});
async function refundable(
  gateway: "ecpay" | "newebpay" = "newebpay",
  invoice = false
) {
  const f = await fixture();
  const funding = await funded(f);
  if (gateway === "ecpay") await historicalEcpayPayment(f, funding);
  else await caller().checkoutPaymentCreate(await input(f, gateway));
  const intent = (await original(f))!;
  if (!invoice) await setting("amego_company_ban", null);
  try {
    await mallCheckoutPayments.confirm(intent, {
      outcome: "PAID",
      merchantId: intent.merchantId,
      mode: intent.mode,
      key: intent.merchantTradeNo,
      amountCents: intent.totalPaidCents,
      tradeNo: "12345678901",
    });
  } finally {
    await setting("amego_company_ban", "12345678");
  }
  await db
    .update(s.mallOrders)
    .set({ status: "RETURN_REQUESTED" })
    .where(eq(s.mallOrders.id, f.o.id));
  const [ret] = await db
    .insert(s.mallReturns)
    .values({
      orderId: f.o.id,
      userId: 1,
      reason: "Synthetic original provider return",
      status: "APPROVED",
      reviewedBy: 3,
      reviewedAt: new Date(),
    })
    .returning();
  const [o] = await db
    .select()
    .from(s.mallOrders)
    .where(eq(s.mallOrders.id, f.o.id));
  const data = {
    orderId: f.o.id,
    paymentId: f.p.id,
    returnId: ret.id,
    expectedRevision: o.revision,
    operationKey: `original_refund_${f.o.id}`,
    reason: "Synthetic full original refund",
  };
  return { ...f, funding, ret, data, intent: (await original(f))! };
}
function newebSnapshot(
  i: NonNullable<Awaited<ReturnType<typeof original>>>,
  cancel = false,
  complete = false
) {
  return {
    merchantId: i.merchantId,
    mode: i.mode,
    merchantTradeNo: i.merchantTradeNo,
    tradeNo: i.tradeNo!,
    paidMoneyCents: Number(i.totalPaidCents),
    paymentType: "CREDIT" as const,
    paymentMethod: "CREDIT",
    installment: 0,
    tradeStatus: complete ? (cancel ? "3" : "6") : "1",
    closeStatus: cancel ? "0" : "3",
    closeMoneyCents: cancel ? 0 : Number(i.totalPaidCents),
    backStatus: complete && !cancel ? "3" : "0",
    backBalanceMoneyCents: complete && !cancel ? 0 : Number(i.totalPaidCents),
    responseHash: (complete ? "b" : "a").repeat(64),
  };
}
function ecpaySnapshot(
  i: NonNullable<Awaited<ReturnType<typeof original>>>,
  observed = false
) {
  return {
    merchantId: i.merchantId,
    merchantTradeNo: i.merchantTradeNo,
    tradeNo: i.tradeNo!,
    paidMoneyCents: Number(i.totalPaidCents),
    authorizationId: "123",
    paymentType: "Credit_CreditCard" as const,
    stage: 0,
    bonusPoints: 0,
    bonusMoney: 0,
    status: "已關帳",
    closeData: [
      {
        status: "已關帳",
        amount: Number(i.totalPaidCents) / 100,
        sno: "ORIGINAL_CAPTURE",
        datetime: "2026-12-14 01:00:00",
      },
      ...(observed
        ? [
            {
              status: "已關帳",
              amount: -Number(i.totalPaidCents) / 100,
              sno: "NEW_REFUND_SERIAL",
              datetime: "2026-12-14 01:10:00",
            },
          ]
        : []),
    ],
    responseHash: (observed ? "b" : "a").repeat(64),
  };
}
async function historicalEcpayRefund(
  f: Awaited<ReturnType<typeof refundable>>
) {
  const refund = sealHistorical<MallRefundIntent>({
    version: 2,
    orderId: f.o.id,
    ownerId: 1,
    paymentId: f.p.id,
    returnId: f.ret.id,
    actorId: 3,
    operationKey: f.data.operationKey,
    requestHash: digest({ actor: 3, data: mallRefundInputs.create.parse(f.data) }),
    originalOperationKey: f.intent.operationKey,
    gateway: "ecpay",
    merchantId: f.intent.merchantId,
    mode: f.intent.mode,
    merchantTradeNo: f.intent.merchantTradeNo,
    tradeNo: f.intent.tradeNo!,
    amountCents: f.intent.totalPaidCents,
    fundingOperationId: f.funding.operationId,
    reason: f.data.reason,
    reservedAt: "2026-12-14T01:09:00.000Z",
    state: "UNKNOWN",
    before: { gateway: "ecpay", value: ecpaySnapshot(f.intent) },
    newebpayRefund: null,
    latest: null,
    dispatchHash: "c".repeat(64),
    settlementHash: null,
    settledAt: null,
    completedAt: null,
    lastError: null,
  });
  await db.insert(s.mallOrderEvents).values({
    orderId: f.o.id,
    userId: 1,
    actorUserId: 3,
    type: "MALL_ORIGINAL_REFUND_V2",
    dedupeKey: `mall_refund_v2_${f.p.id}`,
    message: "Synthetic retained pre-archive UNKNOWN refund",
    metadata: refund as unknown as Record<string, unknown>,
  });
  expect(await refundJournal(f)).toEqual(refund);
  return refund;
}
async function refundJournal(f: Awaited<ReturnType<typeof refundable>>) {
  return (
    await pool.query(
      'SELECT metadata FROM mall_order_events WHERE "orderId"=$1 AND "dedupeKey"=$2',
      [f.o.id, `mall_refund_v2_${f.p.id}`]
    )
  ).rows[0]?.metadata;
}
async function releaseRows(f: Awaited<ReturnType<typeof refundable>>) {
  return (
    await pool.query(
      'SELECT result FROM mall_deduction_operations WHERE "reversesId"=$1',
      [f.funding.operationId]
    )
  ).rows;
}
function pendingNeweb(
  f: Awaited<ReturnType<typeof refundable>>,
  cancel = false
) {
  seams.queryNewebCredit
    .mockReset()
    .mockResolvedValue(newebSnapshot(f.intent, cancel));
  seams.refundNeweb
    .mockReset()
    .mockResolvedValue({ outcome: "SUCCESS", responseHash: "c".repeat(64) });
}
it("退款真tRPC拒匿名、客戶、倉庫、inactive及偽造ctx.role；DB財務授權先於任何IO", async () => {
  const f = await refundable();
  pendingNeweb(f);
  for (const id of [1, 2, 4, 5])
    await expect(financeCaller(id).refundOriginal(f.data)).rejects.toThrow(
      "FINANCE_REQUIRED"
    );
  await expect(
    mallAdminRouter.createCaller({ user: null } as any).refundOriginal(f.data)
  ).rejects.toThrow();
  expect(seams.queryNewebCredit).not.toHaveBeenCalled();
  expect(seams.refundNeweb).not.toHaveBeenCalled();
  expect(await refundJournal(f)).toBeUndefined();
});
it("退款真tRPC拒客戶指定金額、商家、原key及錯版本；金額只取185含費原實付", async () => {
  const f = await refundable();
  pendingNeweb(f);
  for (const extra of [
    { amount: 0 },
    { merchantId: "OTHER" },
    { tradeNo: "OTHER" },
    { gateway: "transfer" },
  ])
    await expect(
      financeCaller().refundOriginal({ ...f.data, ...extra } as any)
    ).rejects.toThrow();
  await expect(
    financeCaller().refundOriginal({
      ...f.data,
      expectedRevision: f.data.expectedRevision + 1,
    })
  ).rejects.toThrow("REVISION");
  expect(seams.queryNewebCredit).not.toHaveBeenCalled();
  expect(await releaseRows(f)).toHaveLength(0);
});
it("原退款前必須已核准且原已出貨商品全部實收；不改物流規則", async () => {
  const f = await refundable();
  pendingNeweb(f);
  await db
    .update(s.mallReturns)
    .set({ status: "REQUESTED" })
    .where(eq(s.mallReturns.id, f.ret.id));
  await expect(financeCaller().refundOriginal(f.data)).rejects.toThrow(
    "APPROVED_RETURN"
  );
  await db
    .update(s.mallReturns)
    .set({ status: "APPROVED" })
    .where(eq(s.mallReturns.id, f.ret.id));
  await db
    .update(s.mallOrderItems)
    .set({ fulfilledAt: new Date() })
    .where(eq(s.mallOrderItems.id, f.item.id));
  await expect(financeCaller().refundOriginal(f.data)).rejects.toThrow(
    "全部實際退回"
  );
  expect(seams.refundNeweb).not.toHaveBeenCalled();
});
it("藍新退款受理SUCCESS不能假結算；原耐久UNKNOWN重啟同key不重送且拒換key", async () => {
  const f = await refundable();
  pendingNeweb(f);
  const r = await financeCaller().refundOriginal(f.data);
  expect(r).toMatchObject({
    state: "UNKNOWN",
    success: false,
    amountCents: "18500",
    retryAllowed: false,
  });
  const journal = await refundJournal(f);
  expect(journal).toMatchObject({
    merchantId: f.intent.merchantId,
    mode: f.intent.mode,
    originalOperationKey: f.intent.operationKey,
    merchantTradeNo: f.intent.merchantTradeNo,
    tradeNo: f.intent.tradeNo,
    amountCents: "18500",
    fundingOperationId: f.funding.operationId,
  });
  expect(await releaseRows(f)).toHaveLength(0);
  expect((await original(f))?.state).toBe("PAID");
  expect((await financeCaller().refundOriginal(f.data)).state).toBe("UNKNOWN");
  await expect(
    financeCaller().refundOriginal({
      ...f.data,
      operationKey: "changed_original_refund_key",
    })
  ).rejects.toThrow("禁止换key");
  await expect(
    financeCaller().refundOriginal({ ...f.data, reason: "changed" })
  ).rejects.toThrow("PAYLOAD_MISMATCH");
  expect(seams.refundNeweb).toHaveBeenCalledTimes(1);
  expect(seams.refundNeweb.mock.calls[0][0]).toEqual({
    merchantTradeNo: f.intent.merchantTradeNo,
    tradeNo: f.intent.tradeNo,
    paidMoneyCents: 18500,
  });
  expect(seams.refundNeweb.mock.calls[0][1]).toBe(18500);
});
it("藍新原退款完成真查核原子退回cash/coins並保持原收據，並發只一次", async () => {
  const f = await refundable();
  pendingNeweb(f);
  await financeCaller().refundOriginal(f.data);
  const balance = (
    await db.select().from(s.wallets).where(eq(s.wallets.userId, 1))
  )[0].balance;
  seams.queryNewebCredit.mockResolvedValue(
    newebSnapshot(f.intent, false, true)
  );
  const receipts = await Promise.all([
    financeCaller().refundOriginalReceipt(refundReceiptInput(f)),
    financeCaller().refundOriginalReceipt(refundReceiptInput(f)),
  ]);
  expect(
    receipts.every(r => r.state === "COMPLETED" && r.success && !r.retryAllowed)
  ).toBe(true);
  expect(await releaseRows(f)).toHaveLength(1);
  expect((await releaseRows(f))[0].result).toMatchObject({
    cashCents: "1000",
    coins: "100",
    originalOperationId: f.funding.operationId,
    invoiceBasisVersion: 2,
  });
  expect(
    Number(
      (await db.select().from(s.wallets).where(eq(s.wallets.userId, 1)))[0]
        .balance
    ) - Number(balance)
  ).toBe(10);
  expect((await original(f))?.state).toBe("REFUNDED");
  const paidReceipt = await caller().checkoutPaymentReceipt({
    orderId: f.o.id,
    paymentId: f.p.id,
    operationKey: f.intent.operationKey,
  });
  expect(paidReceipt).toMatchObject({
    state: "REFUNDED",
    totalPaidCents: "18500",
    baseNetCents: "18000",
    handlingFeeCents: "500",
  });
  const [ret] = await db
    .select()
    .from(s.mallReturns)
    .where(eq(s.mallReturns.id, f.ret.id));
  expect(ret).toMatchObject({
    status: "REFUNDED",
    refundedAmount: "185.00",
    refundRecordedBy: 3,
  });
  expect(ret.bankReference).toMatch(/^MALL_PROVIDER:/);
  await financeCaller().refundOriginal(f.data);
  await financeCaller().refundOriginalReceipt(refundReceiptInput(f));
  expect(seams.refundNeweb).toHaveBeenCalledTimes(1);
  expect(await releaseRows(f)).toHaveLength(1);
});
it("藍新原未請款取消授權使用原action且只依官方TradeStatus=3確認", async () => {
  const f = await refundable();
  pendingNeweb(f, true);
  expect((await financeCaller().refundOriginal(f.data)).state).toBe("UNKNOWN");
  expect(seams.refundNeweb.mock.calls[0][2].action).toBe(
    "CANCEL_AUTHORIZATION"
  );
  seams.queryNewebCredit.mockResolvedValue(newebSnapshot(f.intent, true, true));
  expect(
    (await financeCaller().refundOriginalReceipt(refundReceiptInput(f))).state
  ).toBe("COMPLETED");
  expect(await releaseRows(f)).toHaveLength(1);
});
it("原退款外部timeout只查原且查無不當FAILED；原debit不RELEASE", async () => {
  const f = await refundable();
  pendingNeweb(f);
  seams.refundNeweb.mockRejectedValueOnce(Error("synthetic timeout"));
  seams.queryNewebCredit
    .mockResolvedValueOnce(newebSnapshot(f.intent))
    .mockRejectedValue(Error("synthetic unavailable"));
  expect((await financeCaller().refundOriginal(f.data)).state).toBe("UNKNOWN");
  await financeCaller().refundOriginal(f.data);
  await financeCaller().refundOriginalReceipt(refundReceiptInput(f));
  expect(seams.refundNeweb).toHaveBeenCalledTimes(1);
  expect(await releaseRows(f)).toHaveLength(0);
  expect((await refundJournal(f)).state).toBe("UNKNOWN");
});
it("退款查核原商家變更不能查新商家，回復後僅查原且不重送", async () => {
  const f = await refundable();
  pendingNeweb(f);
  await financeCaller().refundOriginal(f.data);
  const calls = seams.queryNewebCredit.mock.calls.length;
  await setting("newebpay_merchant_id", "CHANGED123");
  try {
    expect(
      (await financeCaller().refundOriginalReceipt(refundReceiptInput(f))).state
    ).toBe("UNKNOWN");
    expect(seams.queryNewebCredit.mock.calls).toHaveLength(calls);
  } finally {
    await setting("newebpay_merchant_id", f.intent.merchantId);
  }
  expect(seams.refundNeweb).toHaveBeenCalledTimes(1);
  expect(await releaseRows(f)).toHaveLength(0);
});
it("原退款查核不同商家／原key／TradeNo／金額不能結算", async () => {
  const f = await refundable();
  pendingNeweb(f);
  await financeCaller().refundOriginal(f.data);
  for (const mismatch of [
    { merchantId: "OTHER" },
    { merchantTradeNo: "OTHER" },
    { tradeNo: "999" },
    { paidMoneyCents: 0 },
    { mode: "production" },
  ]) {
    seams.queryNewebCredit.mockResolvedValue({
      ...newebSnapshot(f.intent, false, true),
      ...mismatch,
    });
    expect(
      (await financeCaller().refundOriginalReceipt(refundReceiptInput(f))).state
    ).toBe("UNKNOWN");
  }
  expect(await releaseRows(f)).toHaveLength(0);
  expect(seams.refundNeweb).toHaveBeenCalledTimes(1);
});
it("已開／UNKNOWN／裸VOIDED發票不得原退款，不能以折讓或標籤洗通", async () => {
  const f = await refundable("newebpay", true);
  pendingNeweb(f);
  await expect(financeCaller().refundOriginal(f.data)).rejects.toThrow("作廢");
  await db
    .update(s.mallOrders)
    .set({ invoiceStatus: "VOIDED" })
    .where(eq(s.mallOrders.id, f.o.id));
  await expect(financeCaller().refundOriginal(f.data)).rejects.toThrow("證據");
  expect(seams.refundNeweb).not.toHaveBeenCalled();
  expect(await releaseRows(f)).toHaveLength(0);
});
it("真原票面與原商家作廢確認後才可整筆原金流退款，不修改原票", async () => {
  const f = await refundable("newebpay", true);
  pendingNeweb(f);
  const [o] = await db
    .select()
    .from(s.mallOrders)
    .where(eq(s.mallOrders.id, f.o.id));
  const [inv] = await db
    .select()
    .from(s.invoices)
    .where(eq(s.invoices.id, o.invoiceId!));
  const payload = structuredClone(inv.items);
  const result = {
    code: 0,
    data: {
      invoice_number: inv.invoiceNumber,
      order_id: inv.orderId,
      buyer_identifier: inv.buyerIdentifier,
      buyer_name: inv.buyerName,
      invoice_type: "C0501",
      invoice_status: 99,
      total_amount: inv.totalAmount,
      wait: [],
    },
  };
  await db
    .update(s.invoices)
    .set({
      status: "voided",
      amegoResponse: {
        ...(inv.amegoResponse as any),
        mallFinance: {
          version: 397,
          orderKey: inv.orderId,
          invoiceId: inv.id,
          void: {
            id: "SYNTHETIC_CONFIRMED_VOID",
            state: "CONFIRMED",
            invoiceNumber: inv.invoiceNumber,
            reason: "Synthetic original query",
            result,
          },
        },
      },
    })
    .where(eq(s.invoices.id, inv.id));
  await db
    .update(s.mallOrders)
    .set({ invoiceStatus: "VOIDED" })
    .where(eq(s.mallOrders.id, f.o.id));
  seams.queryNewebCredit
    .mockResolvedValueOnce(newebSnapshot(f.intent))
    .mockResolvedValue(newebSnapshot(f.intent, false, true));
  expect((await financeCaller().refundOriginal(f.data)).state).toBe(
    "COMPLETED"
  );
  expect(
    (await db.select().from(s.invoices).where(eq(s.invoices.id, inv.id)))[0]
      .items
  ).toEqual(payload);
  expect(await releaseRows(f)).toHaveLength(1);
});
it("provider完成後本地RELEASE故障保SETTLED，整個cash/coins/付款/退單橋rollback並只重試本地", async () => {
  const f = await refundable();
  pendingNeweb(f);
  await financeCaller().refundOriginal(f.data);
  seams.queryNewebCredit.mockResolvedValue(
    newebSnapshot(f.intent, false, true)
  );
  await pool.query(
    `CREATE FUNCTION mall_refund_release_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.kind='RELEASE' THEN RAISE EXCEPTION 'SYNTHETIC_RELEASE_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER mall_refund_release_fail BEFORE INSERT ON mall_deduction_operations FOR EACH ROW EXECUTE FUNCTION mall_refund_release_fail()`
  );
  const before = (
    await db.select().from(s.wallets).where(eq(s.wallets.userId, 1))
  )[0].balance;
  try {
    expect(
      (await financeCaller().refundOriginalReceipt(refundReceiptInput(f))).state
    ).toBe("SETTLED");
    expect((await refundJournal(f)).settlementHash).toMatch(/^[a-f0-9]{64}$/);
    expect(await releaseRows(f)).toHaveLength(0);
    expect((await original(f))?.state).toBe("PAID");
    expect(
      (await db.select().from(s.wallets).where(eq(s.wallets.userId, 1)))[0]
        .balance
    ).toBe(before);
  } finally {
    await pool.query(
      "DROP TRIGGER mall_refund_release_fail ON mall_deduction_operations; DROP FUNCTION mall_refund_release_fail()"
    );
  }
  const queryCalls = seams.queryNewebCredit.mock.calls.length;
  expect(
    (await financeCaller().refundOriginalReceipt(refundReceiptInput(f))).state
  ).toBe("COMPLETED");
  expect(seams.queryNewebCredit.mock.calls).toHaveLength(queryCalls);
  expect(seams.refundNeweb).toHaveBeenCalledTimes(1);
  expect(await releaseRows(f)).toHaveLength(1);
});
it("歷史綠界受理及已關帳負退款serial仍非完成authority；UNKNOWN禁新派且保原debit", async () => {
  const f = await refundable("ecpay");
  await historicalEcpayRefund(f);
  seams.queryEcpayCredit
    .mockReset()
    .mockResolvedValue(ecpaySnapshot(f.intent, true));
  seams.refundEcpay.mockReset();
  expect((await financeCaller().refundOriginal(f.data)).state).toBe("UNKNOWN");
  expect(seams.queryEcpayCredit).not.toHaveBeenCalled();
  const r = await financeCaller().refundOriginalReceipt(refundReceiptInput(f));
  expect(r).toMatchObject({
    state: "UNKNOWN",
    lastError: "MALL_ECPAY_OBSERVATION_NOT_SETTLEMENT_AUTHORITY",
    retryAllowed: false,
  });
  await financeCaller().refundOriginal(f.data);
  await financeCaller().refundOriginalReceipt(refundReceiptInput(f));
  expect(seams.refundEcpay).toHaveBeenCalledTimes(0);
  expect(seams.queryEcpayCredit).toHaveBeenCalledTimes(2);
  expect(seams.queryEcpayCredit.mock.lastCall?.[0]).toEqual({
    merchantTradeNo: f.intent.merchantTradeNo,
    tradeNo: f.intent.tradeNo,
    paidMoneyCents: Number(f.intent.totalPaidCents),
  });
  expect(await releaseRows(f)).toHaveLength(0);
  expect((await original(f))?.state).toBe("PAID");
});
it("退款耐久intent篡改原金額不能查核或RELEASE", async () => {
  const f = await refundable();
  pendingNeweb(f);
  await financeCaller().refundOriginal(f.data);
  await pool.query(
    `UPDATE mall_order_events SET metadata=jsonb_set(metadata::jsonb,'{amountCents}','"0"') WHERE "orderId"=$1 AND "dedupeKey"=$2`,
    [f.o.id, `mall_refund_v2_${f.p.id}`]
  );
  await expect(
    financeCaller().refundOriginalReceipt(refundReceiptInput(f))
  ).rejects.toThrow("IMMUTABLE_IDENTITY");
  expect(await releaseRows(f)).toHaveLength(0);
});

it("退款同key並發只派送一次真原退款，完成後不重退", async () => {
  const f = await refundable();
  pendingNeweb(f);
  const results = await Promise.all([
    financeCaller().refundOriginal(f.data),
    financeCaller().refundOriginal(f.data),
  ]);
  expect(results.every(r => ["DISPATCHING", "UNKNOWN"].includes(r.state))).toBe(
    true
  );
  expect(seams.refundNeweb).toHaveBeenCalledTimes(1);
  expect(await releaseRows(f)).toHaveLength(0);
  seams.queryNewebCredit.mockResolvedValue(
    newebSnapshot(f.intent, false, true)
  );
  expect(
    (await financeCaller().refundOriginalReceipt(refundReceiptInput(f))).state
  ).toBe("COMPLETED");
  expect(await releaseRows(f)).toHaveLength(1);
  expect(seams.refundNeweb).toHaveBeenCalledTimes(1);
});
it("財務權限被撤銷後原退款查核不能寫SETTLED或RELEASE", async () => {
  const f = await refundable();
  pendingNeweb(f);
  await financeCaller().refundOriginal(f.data);
  seams.queryNewebCredit.mockResolvedValue(
    newebSnapshot(f.intent, false, true)
  );
  const calls = seams.queryNewebCredit.mock.calls.length;
  await db.update(s.users).set({ isActive: false }).where(eq(s.users.id, 3));
  try {
    await expect(
      financeCaller().refundOriginalReceipt(refundReceiptInput(f))
    ).rejects.toThrow("FINANCE_REQUIRED");
    expect(seams.queryNewebCredit.mock.calls).toHaveLength(calls);
    expect(await releaseRows(f)).toHaveLength(0);
  } finally {
    await db.update(s.users).set({ isActive: true }).where(eq(s.users.id, 3));
  }
});
it("原退款前查核身份錯誤不保留假intent、不派送、不退扣抵", async () => {
  const f = await refundable();
  pendingNeweb(f);
  seams.queryNewebCredit.mockResolvedValue({
    ...newebSnapshot(f.intent),
    merchantId: "OTHER",
  });
  await expect(financeCaller().refundOriginal(f.data)).rejects.toThrow(
    "ORIGINAL_QUERY_IDENTITY"
  );
  expect(await refundJournal(f)).toBeUndefined();
  expect(seams.refundNeweb).not.toHaveBeenCalled();
  expect(await releaseRows(f)).toHaveLength(0);
});
it("原付款UNKNOWN退貨審核及到期掃描不能释放原debit", async () => {
  const f = await fixture();
  const funding = await funded(f);
  const i = await input(f);
  await caller().checkoutPaymentCreate(i);
  await db
    .update(s.mallOrders)
    .set({ expiresAt: new Date(Date.now() - 60000) })
    .where(eq(s.mallOrders.id, f.o.id));
  await expireMallOrders();
  expect(
    (await db.select().from(s.mallOrders).where(eq(s.mallOrders.id, f.o.id)))[0]
      .status
  ).toBe("OPEN");
  await db
    .update(s.mallOrders)
    .set({ status: "RETURN_REQUESTED" })
    .where(eq(s.mallOrders.id, f.o.id));
  const [ret] = await db
    .insert(s.mallReturns)
    .values({ orderId: f.o.id, userId: 1, reason: "Synthetic UNKNOWN return" })
    .returning();
  await expect(
    reviewReturn(3, { returnId: ret.id, approved: true, reason: "Synthetic" })
  ).rejects.toThrow("不能釋放原扣抵");
  expect(
    (
      await pool.query(
        'SELECT * FROM mall_deduction_operations WHERE "reversesId"=$1',
        [funding.operationId]
      )
    ).rows
  ).toHaveLength(0);
});
it("原退款UNKNOWN不能拒絕退貨恢復出貨，也不能用銀行退款備註完成", async () => {
  const f = await refundable();
  pendingNeweb(f);
  await financeCaller().refundOriginal(f.data);
  await expect(
    reviewReturn(3, {
      returnId: f.ret.id,
      approved: false,
      reason: "Synthetic",
    })
  ).rejects.toThrow("不能拒絕退貨");
  await expect(
    recordRefund(3, {
      returnId: f.ret.id,
      amount: "185.00",
      bankReference: "SYNTHETIC_NOT_PROVIDER",
      refundedAt: new Date().toISOString(),
    })
  ).rejects.toThrow("原金流退款與結算確認");
  expect(await releaseRows(f)).toHaveLength(0);
  expect((await original(f))?.state).toBe("PAID");
});

it("真財務唯讀status可重啟發現原退款key與含費金額，沒有provider IO或重送", async () => {
  const f = await refundable();
  pendingNeweb(f);
  const input = { orderId: f.o.id, paymentId: f.p.id };
  const before = await financeCaller().refundOriginalStatus(input);
  expect(before).toMatchObject({
    amountCents: "18500",
    refund: null,
    originalOperationKey: f.intent.operationKey,
    paymentState: "PAID",
    expectedRevision: f.data.expectedRevision,
  });
  expect(seams.queryNewebCredit).not.toHaveBeenCalled();
  await financeCaller().refundOriginal(f.data);
  const calls = seams.queryNewebCredit.mock.calls.length;
  expect(
    (await financeCaller().refundOriginalStatus(input)).refund
  ).toMatchObject({
    operationKey: f.data.operationKey,
    state: "UNKNOWN",
    retryAllowed: false,
  });
  expect(seams.queryNewebCredit.mock.calls).toHaveLength(calls);
  expect(seams.refundNeweb).toHaveBeenCalledTimes(1);
  await expect(financeCaller(1).refundOriginalStatus(input)).rejects.toThrow(
    "FINANCE_REQUIRED"
  );
  await expect(
    financeCaller().refundOriginalStatus({ ...input, orderId: f.o.id + 99999 })
  ).rejects.toThrow();
});

async function financialSnapshot(f: Awaited<ReturnType<typeof fixture>>) {
  return {
    order: await db.select().from(s.mallOrders).where(eq(s.mallOrders.id, f.o.id)),
    payments: await db.select().from(s.mallPayments).where(eq(s.mallPayments.orderId, f.o.id)),
    returns: await db.select().from(s.mallReturns).where(eq(s.mallReturns.orderId, f.o.id)),
    events: await db.select().from(s.mallOrderEvents).where(eq(s.mallOrderEvents.orderId, f.o.id)),
    deductions: (await pool.query(
      'SELECT * FROM mall_deduction_operations WHERE "orderId"=$1 ORDER BY id',
      [f.o.id]
    )).rows,
    invoiceIntents: await db.select().from(s.mallInvoiceIntents).where(eq(s.mallInvoiceIntents.orderId, f.o.id)),
    invoices: await db.select().from(s.invoices),
    wallets: await db.select().from(s.wallets),
    transactions: await db.select().from(s.transactions),
  };
}

// All original cases remain; archive policy also covers the former boolean bypass.
it.each([undefined, false, "true", true])(
  "商城綠界封存（舊flag=%s）禁新付且零副作用，保原設定費率與其他渠道",
  async verified => {
    const f = await fixture();
    const config: Record<string, unknown> = { ...features };
    if (verified === undefined) delete config.mallEcpayCompletionVerified;
    else config.mallEcpayCompletionVerified = verified;
    await setting("feature_config", config);
    try {
      const before = await pool.query('SELECT * FROM mall_payments WHERE id=$1', [f.p.id]);
      const financialBefore = await financialSnapshot(f);
      const q = await caller().checkoutPaymentQuote({
        orderId: f.o.id, paymentId: f.p.id, gateway: "ecpay",
      });
      expect(q.enabled).toBe(false);
      expect(q.reason).toContain("綠界商城新付款已封存");
      expect(q.rate).toBeNull();
      expect((await seams.getSettingByKey("feature_config")).value.ecpayFeeRate).toBe("0.030000");
      expect(q.quoteHash).toBeNull();
      const data = {
        orderId: f.o.id, paymentId: f.p.id, gateway: "ecpay" as const,
        expectedRevision: q.revision, quoteHash: "a".repeat(64),
        operationKey: `disabled_ecpay_${f.o.id}`,
      };
      await expect(caller().checkoutPaymentCreate(data)).rejects.toThrow("綠界商城新付款已封存");
      const adapter: MallPaymentAdapter = {
        config: vi.fn(), form: vi.fn(), query: vi.fn(),
      };
      const service = createMallCheckoutPaymentService(adapter);
      expect((await service.quote(1, {
        orderId: f.o.id, paymentId: f.p.id, gateway: "ecpay",
      })).enabled).toBe(false);
      await expect(service.create(1, data)).rejects.toThrow("綠界商城新付款已封存");
      expect(adapter.config).not.toHaveBeenCalled();
      expect(adapter.form).not.toHaveBeenCalled();
      expect(adapter.query).not.toHaveBeenCalled();
      expect(await original(f)).toBeNull();
      expect(await pool.query('SELECT * FROM mall_payments WHERE id=$1', [f.p.id])).toEqual(before);
      const options = await caller().checkoutPaymentOptions({ orderId: f.o.id, paymentId: f.p.id });
      expect(options.options.some(v => v.gateway === "ecpay")).toBe(false);
      expect(options.options.find(v => v.gateway === "transfer")?.enabled).toBe(true);
      expect(options.options.find(v => v.gateway === "newebpay")?.enabled).toBe(true);
      expect(await financialSnapshot(f)).toEqual(financialBefore);
    } finally {
      await setting("feature_config", features);
    }
  }
);

it("歷史綠界UNKNOWN原付款仍只查同商家原key與含費金額，核准後不重查或新建", async () => {
  const f = await fixture();
  const funding = await funded(f);
  const data = await historicalEcpayPayment(f, funding);
  const intent = (await original(f))!;
  const receiptInput = {
    orderId: f.o.id, paymentId: f.p.id, operationKey: data.operationKey,
  };
  const options = await caller().checkoutPaymentOptions({ orderId: f.o.id, paymentId: f.p.id });
  expect(options.options.some(q => q.gateway === "ecpay")).toBe(false);
  expect(options.original).toMatchObject({ gateway: "ecpay", state: "UNKNOWN", totalPaidCents: "18500" });
  seams.queryTrade.mockReset().mockResolvedValue("TradeStatus=0");
  expect((await caller().checkoutPaymentReceipt(receiptInput))?.state).toBe("UNKNOWN");
  expect(seams.queryTrade).toHaveBeenCalledTimes(1);
  expect(seams.queryTrade.mock.lastCall?.[0]).toBe(intent.merchantTradeNo);
  await expect(caller().checkoutPaymentReceipt({ ...receiptInput, operationKey: "changed_historical_key" })).rejects.toThrow("只可查核原付款key");
  expect(seams.queryTrade).toHaveBeenCalledTimes(1);
  await setting("ecpay_merchant_id", "CHANGED_SYNTHETIC");
  try {
    expect((await caller().checkoutPaymentReceipt(receiptInput))?.state).toBe("UNKNOWN");
    expect(seams.queryTrade).toHaveBeenCalledTimes(1);
  } finally {
    await setting("ecpay_merchant_id", "SYNTHETIC");
  }
  seams.queryTrade.mockResolvedValueOnce(new URLSearchParams({
    MerchantID: intent.merchantId, MerchantTradeNo: intent.merchantTradeNo,
    TradeAmt: "185", TradeStatus: "1", TradeNo: "12345678901",
  }).toString());
  expect((await caller().checkoutPaymentReceipt(receiptInput))?.state).toBe("PAID");
  expect((await original(f))?.totalPaidCents).toBe("18500");
  expect(seams.queryTrade).toHaveBeenCalledTimes(2);
  expect((await caller().checkoutPaymentReceipt(receiptInput))?.state).toBe("PAID");
  expect(seams.queryTrade).toHaveBeenCalledTimes(2);
  const paidBefore = await financialSnapshot(f);
  await expect(caller().checkoutPaymentCreate(data)).rejects.toThrow("綠界商城新付款已封存");
  expect(await financialSnapshot(f)).toEqual(paidBefore);
  expect((await pool.query(
    'SELECT * FROM mall_deduction_operations WHERE "reversesId"=$1', [funding.operationId]
  )).rows).toHaveLength(0);
});

it("商城綠界新退款即使舊flag=true仍封存；不保留intent、不查provider、不派送或RELEASE", async () => {
  const f = await refundable("ecpay");
  const before = await financialSnapshot(f);
  expect((await seams.getSettingByKey("feature_config")).value).toMatchObject({
    onlinePaymentsEnabled: true, ecpayEnabled: true, mallEcpayCompletionVerified: true,
  });
  seams.queryEcpayCredit.mockReset();
  seams.refundEcpay.mockReset();
  const status = await financeCaller().refundOriginalStatus({ orderId: f.o.id, paymentId: f.p.id });
  expect(status).toMatchObject({ gateway: "ecpay", paymentState: "PAID", dispatchAllowed: false, refund: null, amountCents: "18500" });
  expect(status.dispatchReason).toContain("封存");
  for (let attempt = 0; attempt < 2; attempt++)
    await expect(financeCaller().refundOriginal(f.data)).rejects.toThrow("MALL_ECPAY_NEW_REFUND_ARCHIVED");
  expect(seams.queryEcpayCredit).not.toHaveBeenCalled();
  expect(seams.refundEcpay).not.toHaveBeenCalled();
  expect(await refundJournal(f)).toBeUndefined();
  expect(await releaseRows(f)).toHaveLength(0);
  expect((await original(f))?.state).toBe("PAID");
  expect(await financialSnapshot(f)).toEqual(before);
});
