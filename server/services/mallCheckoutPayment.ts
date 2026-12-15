import { createHash } from "node:crypto";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import {
  mallPayments,
  mallOrders,
  mallOrderEvents,
  type MallOrder,
  type MallPayment,
} from "../../drizzle/schema";
import {
  database,
  orderLock,
  fail,
  now,
  bumpOrder,
  settingValue,
  type Tx,
} from "./mallCore";
import { decimalToCashCents, centsToCashDecimal } from "./cashWalletMath";
import { decimalUnits, unitsDecimal } from "../../shared/mallV397Pricing";
import { parseClientPaymentFeatureFlags } from "./clientFeatureFlags";
import { mallDeductionBasisTx } from "./mallDeductions";
import { createPaymentOrder, queryTrade, getEcpayConfig } from "./ecpay";
import {
  createNewebpayFormHtml,
  queryOriginalNewebpayPayment,
  getNewebpayConfig,
} from "./newebpay";
import {
  createAppPaymentHandoff,
  verifyAppPaymentHandoff,
} from "./appPaymentHandoff";
import { ENV } from "../_core/env";
import {
  prepareMallInvoiceInTransaction,
  dispatchPreparedMallInvoice,
  type MallInvoiceAdapter,
  type PreparedMallInvoice,
} from "./mallInvoice";
import { parseBankInfo } from "./mallQueries";
import {
  createMallCheckoutRefundService,
  type MallRefundAdapter,
} from "./mallCheckoutRefund";

export type MallGateway = "transfer" | "ecpay" | "newebpay";
export const mallPaymentInputs = {
  quote: z
    .object({
      orderId: z.number().int().positive(),
      paymentId: z.number().int().positive(),
      gateway: z.enum(["transfer", "ecpay", "newebpay"]),
    })
    .strict(),
  create: z
    .object({
      orderId: z.number().int().positive(),
      paymentId: z.number().int().positive(),
      gateway: z.enum(["transfer", "ecpay", "newebpay"]),
      expectedRevision: z.number().int().positive(),
      quoteHash: z.string().regex(/^[a-f0-9]{64}$/),
      operationKey: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/),
    })
    .strict(),
  receipt: z
    .object({
      orderId: z.number().int().positive(),
      paymentId: z.number().int().positive(),
      operationKey: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/),
    })
    .strict(),
};
export type MallCreatePayment = z.infer<typeof mallPaymentInputs.create>;
export interface MallPaymentQuote {
  orderId: number;
  paymentId: number;
  gateway: MallGateway;
  revision: number;
  enabled: boolean;
  reason: string | null;
  baseNetCents: string;
  handlingFeeCents: string | null;
  totalPaidCents: string | null;
  rate: string | null;
  quoteHash: string | null;
}
export interface MallCheckoutIntent {
  version: 2;
  orderId: number;
  ownerId: number;
  paymentId: number;
  gateway: Exclude<MallGateway, "transfer">;
  operationKey: string;
  requestHash: string;
  quoteHash: string;
  revision: number;
  baseNetCents: string;
  handlingFeeCents: string;
  totalPaidCents: string;
  rate: string;
  configHash: string;
  merchantId: string;
  mode: "test" | "production";
  merchantTradeNo: string;
  fundingOperationId: string | null;
  state: "DISPATCHING" | "READY" | "UNKNOWN" | "PAID" | "REFUNDED";
  tradeNo: string | null;
  handedOffAt: string | null;
  form: { actionUrl: string; fields: Record<string, string> } | null;
  handoffToken: string | null;
  receiptHash: string;
}
export interface MallPaymentReceipt {
  orderId: number;
  paymentId: number;
  operationKey: string;
  gateway: MallGateway;
  state: "BANK" | "DISPATCHING" | "READY" | "UNKNOWN" | "PAID" | "REFUNDED";
  baseNetCents: string;
  handlingFeeCents: string;
  totalPaidCents: string;
  handoffUrl: string | null;
}
export interface MallPaymentAdapter {
  config(gateway: Exclude<MallGateway, "transfer">): Promise<{
    merchantId: string;
    mode: "test" | "production";
    ready: boolean;
  }>;
  form(
    intent: MallCheckoutIntent,
    urls: { callback: string; result: string }
  ): Promise<{ actionUrl: string; fields: Record<string, string> }>;
  query(intent: MallCheckoutIntent): Promise<{
    outcome: "PAID" | "REFUNDED" | "UNKNOWN";
    merchantId: string;
    mode: string;
    key: string;
    amountCents: string;
    tradeNo?: string;
  }>;
}
const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const slot = (id: number) => `mall_checkout_v2_${id}`;
const sealed = (
  i: Omit<MallCheckoutIntent, "receiptHash">
): MallCheckoutIntent => ({ ...i, receiptHash: hash(i) });
const origin = () => {
  const value = process.env.PUBLIC_API_URL;
  if (!value) fail("商城線上付款缺少安全回傳網址");
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.pathname !== "/"
  )
    fail("商城線上付款回傳網址無效");
  return u.origin;
};
const actualAdapter: MallPaymentAdapter = {
  async config(gateway) {
    if (gateway === "ecpay") {
      const c = await getEcpayConfig();
      return {
        merchantId: String(c.merchantId),
        mode: c.isTestMode ? "test" : "production",
        ready:
          !!c.merchantId &&
          typeof c.hashKey === "string" &&
          !!c.hashKey &&
          typeof c.hashIv === "string" &&
          !!c.hashIv,
      };
    }
    const c = await getNewebpayConfig();
    return {
      merchantId: c.merchantId,
      mode: c.mode,
      ready:
        /^[A-Za-z0-9]{1,15}$/.test(c.merchantId) &&
        Buffer.byteLength(c.hashKey) === 32 &&
        Buffer.byteLength(c.hashIV) === 16 &&
        ["test", "production"].includes(c.mode),
    };
  },
  async form(i, urls) {
    const c = await this.config(i.gateway);
    if (!c.ready || c.merchantId !== i.merchantId || c.mode !== i.mode)
      fail("商城原商家設定已變更，只能原付款查核");
    const amount = Number(BigInt(i.totalPaidCents) / 100n);
    if (i.gateway === "ecpay") {
      const r = await createPaymentOrder({
        merchantTradeNo: i.merchantTradeNo,
        totalAmount: amount,
        tradeDesc: "商城商品",
        itemName: "商品一批",
        returnUrl: urls.callback,
        clientBackUrl: urls.result,
        choosePayment: "Credit",
      });
      return { actionUrl: r.actionUrl, fields: r.params };
    }
    const r = await createNewebpayFormHtml({
      merchantOrderNo: i.merchantTradeNo,
      amt: amount,
      itemDesc: "商品一批",
      email: "",
      paymentType: "CREDIT",
      returnUrl: urls.result,
      notifyUrl: urls.callback,
      clientBackUrl: urls.result,
    });
    return { actionUrl: r.gatewayUrl, fields: r.params };
  },
  async query(i) {
    const c = await this.config(i.gateway);
    if (!c.ready || c.merchantId !== i.merchantId || c.mode !== i.mode)
      throw new Error("MALL_ORIGINAL_MERCHANT_REQUIRED");
    if (i.gateway === "newebpay") {
      const r = await queryOriginalNewebpayPayment({
        merchantId: i.merchantId,
        mode: i.mode,
        merchantTradeNo: i.merchantTradeNo,
        amountMoneyCents: Number(i.totalPaidCents),
        ...(i.tradeNo ? { tradeNo: i.tradeNo } : {}),
      });
      return {
        outcome:
          r.outcome === "PAID" || r.outcome === "REFUNDED"
            ? r.outcome
            : "UNKNOWN",
        merchantId: r.merchantId,
        mode: r.mode,
        key: r.merchantTradeNo,
        amountCents: String(r.amountMoneyCents),
        tradeNo: r.tradeNo,
      };
    }
    const raw = await queryTrade(i.merchantTradeNo);
    const p = new URLSearchParams(raw);
    if (
      [
        "MerchantID",
        "MerchantTradeNo",
        "TradeAmt",
        "TradeStatus",
        "TradeNo",
      ].some(k => p.getAll(k).length !== 1)
    )
      throw new Error("MALL_ECPAY_QUERY_UNKNOWN");
    const status = p.get("TradeStatus");
    return {
      outcome: status === "1" ? "PAID" : "UNKNOWN",
      merchantId: p.get("MerchantID")!,
      mode: i.mode,
      key: p.get("MerchantTradeNo")!,
      amountCents: decimalToCashCents(p.get("TradeAmt")!).toString(),
      tradeNo: p.get("TradeNo")!,
    };
  },
};
export async function readMallCheckoutIntentTx(
  tx: Tx,
  order: MallOrder,
  p: MallPayment
): Promise<MallCheckoutIntent | null> {
  const rows = await tx
    .select()
    .from(mallOrderEvents)
    .where(
      and(
        eq(mallOrderEvents.orderId, order.id),
        eq(mallOrderEvents.dedupeKey, slot(p.id))
      )
    )
    .for("update");
  if (!rows.length) return null;
  const i = rows[0].metadata as unknown as MallCheckoutIntent;
  const { receiptHash, ...body } = i ?? ({} as MallCheckoutIntent);
  if (
    rows.length !== 1 ||
    rows[0].type !== "MALL_CHECKOUT_INTENT_V2" ||
    !i ||
    receiptHash !== hash(body) ||
    i.version !== 2 ||
    i.orderId !== order.id ||
    i.ownerId !== order.userId ||
    i.paymentId !== p.id ||
    p.orderId !== order.id ||
    p.userId !== order.userId ||
    !["ecpay", "newebpay"].includes(i.gateway) ||
    !["DISPATCHING", "READY", "UNKNOWN", "PAID", "REFUNDED"].includes(
      i.state
    ) ||
    ![i.baseNetCents, i.handlingFeeCents, i.totalPaidCents].every(
      v => typeof v === "string" && /^(0|[1-9]\d{0,13})$/.test(v)
    ) ||
    BigInt(i.baseNetCents) + BigInt(i.handlingFeeCents) !==
      BigInt(i.totalPaidCents) ||
    decimalToCashCents(p.amount).toString() !== i.totalPaidCents ||
    !/^[A-Za-z0-9]{1,20}$/.test(i.merchantTradeNo) ||
    !["test", "production"].includes(i.mode)
  )
    fail("商城原付款意圖或金額不一致", "CONFLICT");
  const funding = await mallDeductionBasisTx(tx, order, i.state === "REFUNDED");
  const units = decimalUnits(i.rate, 6, 6);
  if (
    units < 0n ||
    units > 1000000n ||
    BigInt(i.handlingFeeCents) !==
      ((BigInt(i.baseNetCents) * units + 50000000n) / 100000000n) * 100n ||
    i.merchantTradeNo !== `RPM${p.id.toString(36).toUpperCase()}` ||
    i.revision > order.revision ||
    !/^([a-f0-9]{64})$/.test(i.configHash)
  )
    fail("商城原費率或金融身份不一致", "CONFLICT");
  if (
    (funding?.result.operationId ?? null) !== i.fundingOperationId ||
    (funding
      ? funding.result.bankDueCents
      : decimalToCashCents(
          p.purpose === "BASE"
            ? order.amount
            : centsToCashDecimal(BigInt(i.baseNetCents))
        ).toString()) !== i.baseNetCents
  )
    fail("商城原折抵與付款意圖不一致", "CONFLICT");
  return i;
}
export async function writeMallCheckoutIntentTx(tx: Tx, i: MallCheckoutIntent) {
  const { receiptHash: _, ...body } = i;
  await tx
    .update(mallOrderEvents)
    .set({ metadata: sealed(body) as unknown as Record<string, unknown> })
    .where(
      and(
        eq(mallOrderEvents.orderId, i.orderId),
        eq(mallOrderEvents.dedupeKey, slot(i.paymentId))
      )
    );
}
async function locked(
  tx: Tx,
  ownerId: number,
  orderId: number,
  paymentId: number
) {
  const order = await orderLock(tx, orderId, ownerId);
  const [p] = await tx
    .select()
    .from(mallPayments)
    .where(
      and(
        eq(mallPayments.id, paymentId),
        eq(mallPayments.orderId, order.id),
        eq(mallPayments.userId, ownerId)
      )
    )
    .for("update");
  if (!p) fail("找不到本單付款", "NOT_FOUND");
  return { order, p };
}
function mutable(order: MallOrder, p: MallPayment) {
  if (
    order.status !== "OPEN" ||
    order.invoiceStatus !== "NONE" ||
    order.invoiceId ||
    order.invoiceRequestKey ||
    !["PENDING", "REJECTED"].includes(p.status) ||
    p.proofUrl ||
    p.submittedAt ||
    p.reviewedAt ||
    (order.expiresAt && order.expiresAt.getTime() <= Date.now())
  )
    fail("本單付款已送出或已結束，只能查核原付款", "CONFLICT");
}
async function quoteTx(
  tx: Tx,
  order: MallOrder,
  p: MallPayment,
  gateway: MallGateway,
  adapter: MallPaymentAdapter
): Promise<
  MallPaymentQuote & {
    merchantId?: string;
    mode?: "test" | "production";
    configHash?: string;
  }
> {
  const q: MallPaymentQuote = {
    orderId: order.id,
    paymentId: p.id,
    gateway,
    revision: order.revision,
    enabled: false,
    reason: null,
    baseNetCents: decimalToCashCents(p.amount).toString(),
    handlingFeeCents: null,
    totalPaidCents: null,
    rate: null,
    quoteHash: null,
  };
  try {
    if (gateway === "ecpay") fail("綠界商城新付款已封存，請使用銀行轉帳或藍新；歷史原款仍可查核");
    mutable(order, p);
    if (await readMallCheckoutIntentTx(tx, order, p))
      fail("原線上付款已保留，只能查原付款");
    const funding = await mallDeductionBasisTx(tx, order);
    if (p.purpose !== "BASE") fail("配送附加費請沿原銀行核款流程");
    if (
      q.baseNetCents !==
      (funding
        ? funding.result.bankDueCents
        : decimalToCashCents(order.amount).toString())
    )
      fail("商城付款與原折抵不一致");
    if (gateway === "transfer") {
      parseBankInfo(await settingValue(tx, "bank_info"));
      return {
        ...q,
        enabled: true,
        handlingFeeCents: "0",
        totalPaidCents: q.baseNetCents,
        rate: "0.000000",
        quoteHash: hash({
          orderId: order.id,
          paymentId: p.id,
          revision: order.revision,
          gateway,
          base: q.baseNetCents,
        }),
      };
    }
    origin();
    if (!ENV.cookieSecret) fail("商城付款連結簽章尚未設定");
    const raw = await settingValue(tx, "feature_config");
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      fail("線上付款系統設定未完成");
    const config = raw as Record<string, unknown>;
    if (!parseClientPaymentFeatureFlags(config)[`${gateway}Enabled`])
      fail("此線上付款方式未啟用");
    const rate = config[`${gateway}FeeRate`];
    if (typeof rate !== "string" && typeof rate !== "number")
      fail("此付款方式費率未設定");
    const units = decimalUnits(String(rate), 6, 6);
    if (units < 0n || units > 1000000n) fail("此付款方式費率無效");
    const fee =
        ((BigInt(q.baseNetCents) * units + 50000000n) / 100000000n) * 100n,
      total = BigInt(q.baseNetCents) + fee;
    if (total <= 0n || total % 100n !== 0n || total > 999999999900n)
      fail("金流僅支援整元實付；保留原小數，請使用銀行轉帳");
    // Preserve the configured rate for display while default-denying NEW
    // ECPay checkout. Historical original-payment/refund queries stay intact.
    Object.assign(q, { handlingFeeCents: fee.toString(), totalPaidCents: total.toString(), rate: unitsDecimal(units, 6) });
    const c = await adapter.config(gateway);
    if (!c.ready) fail("金流商家設定未完成");
    const fields = {
      ...q,
      enabled: true,
      handlingFeeCents: fee.toString(),
      totalPaidCents: total.toString(),
      rate: unitsDecimal(units, 6),
      merchantId: c.merchantId,
      mode: c.mode,
      configHash: hash({
        gateway,
        config,
        merchantId: c.merchantId,
        mode: c.mode,
      }),
    };
    return { ...fields, quoteHash: hash(fields) };
  } catch (e) {
    return { ...q, reason: e instanceof Error ? e.message : "付款設定待確認" };
  }
}
function result(i: MallCheckoutIntent): MallPaymentReceipt {
  return {
    orderId: i.orderId,
    paymentId: i.paymentId,
    operationKey: i.operationKey,
    gateway: i.gateway,
    state: i.state,
    baseNetCents: i.baseNetCents,
    handlingFeeCents: i.handlingFeeCents,
    totalPaidCents: i.totalPaidCents,
    handoffUrl:
      i.state === "READY" && !i.handedOffAt && i.handoffToken
        ? `${origin()}/api/mall-payment-handoff/${i.handoffToken}`
        : null,
  };
}
export function createMallCheckoutPaymentService(
  adapter: MallPaymentAdapter = actualAdapter,
  invoiceAdapter?: MallInvoiceAdapter,
  refundAdapter?: MallRefundAdapter
) {
  return {
    ...createMallCheckoutRefundService(adapter, refundAdapter),
    async options(ownerId: number, orderId: number, paymentId: number) {
      const db = await database();
      return db.transaction(async tx => {
        const { order, p } = await locked(tx, ownerId, orderId, paymentId);
        const intent = await readMallCheckoutIntentTx(tx, order, p);
        const options = [];
        for (const g of ["transfer", "newebpay"] as const)
          options.push(await quoteTx(tx, order, p, g, adapter));
        return {
          orderId,
          paymentId,
          original: intent ? result(intent) : null,
          options,
        };
      });
    },
    async quote(
      ownerId: number,
      input: z.infer<typeof mallPaymentInputs.quote>
    ) {
      const data = mallPaymentInputs.quote.parse(input);
      const db = await database();
      return db.transaction(async tx => {
        const { order, p } = await locked(
          tx,
          ownerId,
          data.orderId,
          data.paymentId
        );
        return quoteTx(tx, order, p, data.gateway, adapter);
      });
    },
    async create(
      ownerId: number,
      input: MallCreatePayment
    ): Promise<MallPaymentReceipt> {
      const data = mallPaymentInputs.create.parse(input),
        requestHash = hash(data);
      if (data.gateway === "ecpay") fail("綠界商城新付款已封存，僅可查核歷史原款", "FORBIDDEN");
      const db = await database();
      const claim = await db.transaction(async tx => {
        const { order, p } = await locked(
            tx,
            ownerId,
            data.orderId,
            data.paymentId
          ),
          existing = await readMallCheckoutIntentTx(tx, order, p);
        if (existing) {
          if (
            existing.operationKey !== data.operationKey ||
            existing.requestHash !== requestHash
          )
            fail("本單已有原付款，禁止換key或方式重扣", "CONFLICT");
          return { intent: existing, send: false };
        }
        const q = await quoteTx(tx, order, p, data.gateway, adapter);
        if (
          !q.enabled ||
          q.quoteHash !== data.quoteHash ||
          q.revision !== data.expectedRevision
        )
          fail(q.reason ?? "付款金額／設定已更新，請重新確認", "CONFLICT");
        if (data.gateway === "transfer")
          return {
            bank: {
              orderId: order.id,
              paymentId: p.id,
              operationKey: data.operationKey,
              gateway: "transfer" as const,
              state: "BANK" as const,
              baseNetCents: q.baseNetCents,
              handlingFeeCents: "0",
              totalPaidCents: q.baseNetCents,
              handoffUrl: null,
            },
          };
        const funding = await mallDeductionBasisTx(tx, order);
        const i = sealed({
          version: 2,
          orderId: order.id,
          ownerId,
          paymentId: p.id,
          gateway: data.gateway,
          operationKey: data.operationKey,
          requestHash,
          quoteHash: q.quoteHash!,
          revision: order.revision + 1,
          baseNetCents: q.baseNetCents,
          handlingFeeCents: q.handlingFeeCents!,
          totalPaidCents: q.totalPaidCents!,
          rate: q.rate!,
          configHash: q.configHash!,
          merchantId: q.merchantId!,
          mode: q.mode!,
          merchantTradeNo: `RPM${p.id.toString(36).toUpperCase()}`,
          fundingOperationId: funding?.result.operationId ?? null,
          state: "DISPATCHING",
          tradeNo: null,
          handedOffAt: null,
          form: null,
          handoffToken: null,
        });
        await tx.insert(mallOrderEvents).values({
          orderId: order.id,
          userId: ownerId,
          actorUserId: ownerId,
          type: "MALL_CHECKOUT_INTENT_V2",
          message: "商城原線上付款已保留，請勿重複付款。",
          dedupeKey: slot(p.id),
          metadata: i as unknown as Record<string, unknown>,
        });
        await tx
          .update(mallPayments)
          .set({
            amount: centsToCashDecimal(BigInt(i.totalPaidCents)),
            note: "MALL_ORIGINAL_ONLINE_PAYMENT",
            updatedAt: now(),
          })
          .where(eq(mallPayments.id, p.id));
        await bumpOrder(tx, order.id);
        return { intent: i, send: true };
      });
      if (claim.bank) return claim.bank;
      const i = claim.intent!;
      if (!claim.send) return result(i);
      let form: MallCheckoutIntent["form"] = null,
        token: string | null = null;
      try {
        form = await adapter.form(i, {
          callback: `${origin()}/api/mall-payments/${i.gateway}/callback`,
          result: `${origin()}/api/mall-payments/result`,
        });
        token = createAppPaymentHandoff({
          gateway: i.gateway,
          userId: ownerId,
          actionUrl: form.actionUrl,
          fields: form.fields,
        });
      } catch {
        /* Durable reservation is UNKNOWN. Never retry form creation. */
      }
      return db.transaction(async tx => {
        const { order, p } = await locked(tx, ownerId, i.orderId, i.paymentId);
        const current = await readMallCheckoutIntentTx(tx, order, p);
        if (!current || current.operationKey !== i.operationKey)
          fail("原付款身份已變更", "CONFLICT");
        if (current.state === "PAID" || current.state === "REFUNDED")
          return result(current);
        const next = {
          ...current,
          state: form && token ? ("READY" as const) : ("UNKNOWN" as const),
          form,
          handoffToken: token,
        };
        await writeMallCheckoutIntentTx(tx, next);
        return result(next);
      });
    },
    async receipt(
      ownerId: number,
      input: z.infer<typeof mallPaymentInputs.receipt>,
      query = true
    ): Promise<MallPaymentReceipt | null> {
      const data = mallPaymentInputs.receipt.parse(input),
        db = await database();
      const i = await db.transaction(async tx => {
        const { order, p } = await locked(
          tx,
          ownerId,
          data.orderId,
          data.paymentId
        );
        const i = await readMallCheckoutIntentTx(tx, order, p);
        if (i && i.operationKey !== data.operationKey)
          fail("只可查核原付款key", "CONFLICT");
        return i;
      });
      if (!i) return null;
      if (!query || i.state === "PAID" || i.state === "REFUNDED")
        return result(i);
      let observation: Awaited<ReturnType<MallPaymentAdapter["query"]>> | null =
        null;
      try {
        observation = await adapter.query(i);
      } catch {
        /* Query only. */
      }
      if (observation?.outcome === "PAID") return this.confirm(i, observation);
      return result({
        ...i,
        state: i.state === "READY" && !i.handedOffAt ? "READY" : "UNKNOWN",
      });
    },
    async confirm(
      i: MallCheckoutIntent,
      r: Awaited<ReturnType<MallPaymentAdapter["query"]>>
    ): Promise<MallPaymentReceipt> {
      if (
        r.outcome !== "PAID" ||
        r.merchantId !== i.merchantId ||
        r.mode !== i.mode ||
        r.key !== i.merchantTradeNo ||
        r.amountCents !== i.totalPaidCents ||
        !r.tradeNo ||
        !/^[A-Za-z0-9_-]{1,64}$/.test(r.tradeNo) ||
        (i.tradeNo && i.tradeNo !== r.tradeNo)
      )
        fail("原金流付款身份／實收不一致", "CONFLICT");
      const db = await database();
      let prepared: PreparedMallInvoice | null = null;
      const receipt = await db.transaction(async tx => {
        const { order, p } = await locked(
            tx,
            i.ownerId,
            i.orderId,
            i.paymentId
          ),
          current = await readMallCheckoutIntentTx(tx, order, p);
        if (
          !current ||
          current.merchantTradeNo !== i.merchantTradeNo ||
          current.totalPaidCents !== r.amountCents ||
          current.merchantId !== r.merchantId ||
          current.mode !== r.mode ||
          (current.tradeNo && current.tradeNo !== r.tradeNo) ||
          (current.receiptHash !== i.receiptHash && current.state !== "PAID")
        )
          fail("原付款意圖已更新，請查原付款", "CONFLICT");
        if (current.state === "PAID") return result(current);
        if (
          !["OPEN", "RETURN_REQUESTED"].includes(order.status) ||
          !["PENDING", "REJECTED"].includes(p.status) ||
          p.proofUrl ||
          p.submittedAt ||
          p.reviewedAt
        )
          fail("原付款已結束或與銀行核款衝突，需財務對帳", "CONFLICT");
        const next = {
          ...current,
          state: "PAID" as const,
          tradeNo: r.tradeNo!,
          handoffToken: null,
          form: null,
        };
        await writeMallCheckoutIntentTx(tx, next);
        await tx
          .update(mallPayments)
          .set({
            status: "APPROVED",
            reviewedBy: i.ownerId,
            reviewedAt: now(),
            reviewReason: "MALL_VERIFIED_ORIGINAL_PROVIDER",
            updatedAt: now(),
          })
          .where(eq(mallPayments.id, p.id));
        await bumpOrder(
          tx,
          order.id,
          p.purpose === "BASE" ? { paymentStatus: "APPROVED" } : {}
        );
        return result(next);
      });
      try {
        prepared = await db.transaction(async tx =>
          prepareMallInvoiceInTransaction(
            tx,
            await orderLock(tx, i.orderId),
            i.ownerId
          )
        );
      } catch {
        /* Invoice preparation cannot roll back a committed original payment. */
      }
      if (prepared) {
        try {
          await dispatchPreparedMallInvoice(
            i.ownerId,
            prepared,
            invoiceAdapter
          );
        } catch {
          /* Approved remains committed; frozen invoice can only query original. */
        }
      }
      return receipt;
    },
    async claimHandoff(token: string) {
      const h = verifyAppPaymentHandoff(token),
        db = await database();
      return db.transaction(async tx => {
        const rows = await tx
          .select()
          .from(mallOrderEvents)
          .where(eq(mallOrderEvents.type, "MALL_CHECKOUT_INTENT_V2"));
        const found = rows.find(
          e =>
            (e.metadata as unknown as MallCheckoutIntent)?.handoffToken ===
            token
        );
        if (!found) fail("商城原付款連結無效");
        const identity = found.metadata as unknown as MallCheckoutIntent;
        const { order, p } = await locked(
            tx,
            identity.ownerId,
            identity.orderId,
            identity.paymentId
          ),
          i = await readMallCheckoutIntentTx(tx, order, p);
        if (
          !i ||
          i.state !== "READY" ||
          i.handedOffAt ||
          order.status !== "OPEN" ||
          (order.expiresAt && order.expiresAt.getTime() <= Date.now()) ||
          order.invoiceStatus !== "NONE" ||
          p.status !== "PENDING" ||
          !i.form ||
          hash(i.form) !== hash({ actionUrl: h.actionUrl, fields: h.fields })
        )
          fail("商城原付款連結已用過或原單已變更");
        const c = await adapter.config(i.gateway);
        if (!c.ready || c.merchantId !== i.merchantId || c.mode !== i.mode)
          fail("原商城商家設定已變更");
        verifyAppPaymentHandoff(token);
        await writeMallCheckoutIntentTx(tx, {
          ...i,
          handedOffAt: now().toISOString(),
          state: "UNKNOWN",
          handoffToken: null,
        });
        return h;
      });
    },
    async findOriginal(gateway: Exclude<MallGateway, "transfer">, key: string) {
      if (!/^RPM[A-Z0-9]+$/.test(key)) fail("非商城原付款");
      const db = await database();
      return db.transaction(async tx => {
        const rows = await tx
          .select()
          .from(mallOrderEvents)
          .where(eq(mallOrderEvents.type, "MALL_CHECKOUT_INTENT_V2"));
        const found = rows.find(e => {
          const i = e.metadata as unknown as MallCheckoutIntent;
          return i.gateway === gateway && i.merchantTradeNo === key;
        });
        if (!found) fail("找不到商城原付款");
        const identity = found.metadata as unknown as MallCheckoutIntent;
        const { order, p } = await locked(
          tx,
          identity.ownerId,
          identity.orderId,
          identity.paymentId
        );
        return (await readMallCheckoutIntentTx(tx, order, p))!;
      });
    },
  };
}
export const mallCheckoutPayments = createMallCheckoutPaymentService();
