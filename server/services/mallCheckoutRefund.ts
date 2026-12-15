import { createHash } from "node:crypto";
import { z } from "zod";
import { and, asc, eq, inArray } from "drizzle-orm";
import {
  mallPayments,
  mallReturns,
  mallOrderEvents,
  users,
  systemSettings,
} from "../../drizzle/schema";
import { database, orderLock, bumpOrder, fail, now, type Tx } from "./mallCore";
import { centsToCashDecimal } from "./cashWalletMath";
import {
  readMallCheckoutIntentTx,
  writeMallCheckoutIntentTx,
  type MallCheckoutIntent,
  type MallPaymentAdapter,
} from "./mallCheckoutPayment";
import {
  validateOriginalMallRefundTx,
  completeOriginalMallRefundTx,
} from "./mallReturns";
import {
  queryOriginalCredit,
  assertActionRApplicable,
  matchOriginalRefundObservation,
  type TrustedCreditSnapshot,
} from "./ecpayRefundQuery";
import { creditCardRefund } from "./ecpay";
import {
  queryOriginalNewebpayCredit,
  refundOriginalNewebpayCredit,
} from "./newebpay";
import {
  selectNewebpayRefundAction,
  matchNewebpayRefundCompletion,
  validateNewebpayRefundMetadata,
  type NewebpayRefundMetadata,
  type NewebpayRefundSnapshot,
} from "./newebpayRefund";

const id = z.number().int().positive();
const key = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
export const mallRefundInputs = {
  status: z.object({ orderId: id, paymentId: id }).strict(),
  create: z
    .object({
      orderId: id,
      paymentId: id,
      returnId: id,
      operationKey: key,
      expectedRevision: id,
      reason: z.string().trim().min(1).max(2000),
    })
    .strict(),
  receipt: z
    .object({ orderId: id, paymentId: id, returnId: id, operationKey: key })
    .strict(),
};
export type MallRefundInput = z.infer<typeof mallRefundInputs.create>;
export type MallRefundReceiptInput = z.infer<typeof mallRefundInputs.receipt>;
export type MallRefundSnapshot =
  | { gateway: "ecpay"; value: TrustedCreditSnapshot }
  | { gateway: "newebpay"; value: NewebpayRefundSnapshot };
export interface MallRefundIntent {
  version: 2;
  orderId: number;
  ownerId: number;
  paymentId: number;
  returnId: number;
  actorId: number;
  operationKey: string;
  requestHash: string;
  originalOperationKey: string;
  gateway: "ecpay" | "newebpay";
  merchantId: string;
  mode: "test" | "production";
  merchantTradeNo: string;
  tradeNo: string;
  amountCents: string;
  fundingOperationId: string | null;
  reason: string;
  reservedAt: string;
  state: "DISPATCHING" | "UNKNOWN" | "SETTLED" | "COMPLETED";
  before: MallRefundSnapshot;
  newebpayRefund: NewebpayRefundMetadata | null;
  latest: MallRefundSnapshot | null;
  dispatchHash: string | null;
  settlementHash: string | null;
  settledAt: string | null;
  completedAt: string | null;
  lastError: string | null;
  receiptHash: string;
}
export interface MallRefundAdapter {
  original(i: MallCheckoutIntent): Promise<MallRefundSnapshot>;
  dispatch(
    i: MallCheckoutIntent,
    r: MallRefundIntent
  ): Promise<{ responseHash: string | null }>;
}
const digest = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const seal = (r: Omit<MallRefundIntent, "receiptHash">): MallRefundIntent => ({
  ...r,
  receiptHash: digest(r),
});
export const mallRefundSlot = (paymentId: number) =>
  `mall_refund_v2_${paymentId}`;
const identity = (i: MallCheckoutIntent) => ({
  merchantTradeNo: i.merchantTradeNo,
  tradeNo: i.tradeNo!,
  paidMoneyCents: Number(i.totalPaidCents),
});
const actualAdapter: MallRefundAdapter = {
  async original(i) {
    return i.gateway === "ecpay"
      ? { gateway: "ecpay", value: await queryOriginalCredit(identity(i)) }
      : {
          gateway: "newebpay",
          value: await queryOriginalNewebpayCredit(identity(i)),
        };
  },
  async dispatch(i, r) {
    if (i.gateway === "ecpay")
      return creditCardRefund(
        i.merchantTradeNo,
        i.tradeNo!,
        Number(r.amountCents) / 100
      );
    if (!r.newebpayRefund) throw Error("MALL_REFUND_ORIGINAL_ACTION_REQUIRED");
    // The existing adapter also queries; its action acceptance is deliberately ignored here.
    return refundOriginalNewebpayCredit(
      identity(i),
      Number(r.amountCents),
      r.newebpayRefund
    );
  },
};
async function finance(tx: Tx, actorId: number) {
  const [u] = await tx
    .select()
    .from(users)
    .where(eq(users.id, actorId))
    .for("share");
  if (!u || !u.isActive || u.role !== "admin")
    fail(
      "FINANCE_REQUIRED: 需要目前有效的完整財務管理員；客戶或倉庫職務不能退款",
      "FORBIDDEN"
    );
}
function snapshotMatches(
  s: MallRefundSnapshot,
  i: MallCheckoutIntent
): boolean {
  const v = s?.value;
  if (
    !v ||
    s.gateway !== i.gateway ||
    v.merchantId !== i.merchantId ||
    v.merchantTradeNo !== i.merchantTradeNo ||
    v.tradeNo !== i.tradeNo ||
    v.paidMoneyCents !== Number(i.totalPaidCents) ||
    !/^[a-f0-9]{64}$/.test(v.responseHash)
  )
    return false;
  if (s.gateway === "newebpay")
    return (
      s.value.mode === i.mode &&
      validateNewebpayRefundMetadata(
        { version: 1, actorId: 1, action: "REFUND_CAPTURE", before: s.value },
        identity(i)
      )
    );
  return (
    s.value.paymentType === "Credit_CreditCard" &&
    /^\d+$/.test(s.value.authorizationId) &&
    [s.value.stage, s.value.bonusPoints, s.value.bonusMoney].every(
      n => Number.isSafeInteger(n) && n >= 0
    ) &&
    Array.isArray(s.value.closeData) &&
    s.value.closeData.every(
      x => Number.isSafeInteger(x.amount) && !!x.sno && !!x.datetime
    )
  );
}
export async function readMallRefundIntentTx(
  tx: Tx,
  i: MallCheckoutIntent
): Promise<MallRefundIntent | null> {
  const rows = await tx
    .select()
    .from(mallOrderEvents)
    .where(
      and(
        eq(mallOrderEvents.orderId, i.orderId),
        eq(mallOrderEvents.dedupeKey, mallRefundSlot(i.paymentId))
      )
    )
    .for("update");
  if (!rows.length) return null;
  const r = rows[0].metadata as unknown as MallRefundIntent;
  const { receiptHash, ...body } = r ?? ({} as MallRefundIntent);
  if (
    rows.length !== 1 ||
    rows[0].type !== "MALL_ORIGINAL_REFUND_V2" ||
    !r ||
    receiptHash !== digest(body) ||
    r.version !== 2 ||
    r.orderId !== i.orderId ||
    r.ownerId !== i.ownerId ||
    r.paymentId !== i.paymentId ||
    r.originalOperationKey !== i.operationKey ||
    r.gateway !== i.gateway ||
    r.merchantId !== i.merchantId ||
    r.mode !== i.mode ||
    r.merchantTradeNo !== i.merchantTradeNo ||
    r.tradeNo !== i.tradeNo ||
    r.amountCents !== i.totalPaidCents ||
    r.fundingOperationId !== i.fundingOperationId ||
    !key.safeParse(r.operationKey).success ||
    !/^[a-f0-9]{64}$/.test(r.requestHash) ||
    !["DISPATCHING", "UNKNOWN", "SETTLED", "COMPLETED"].includes(r.state) ||
    !snapshotMatches(r.before, i) ||
    !Number.isFinite(Date.parse(r.reservedAt)) ||
    !r.reason ||
    !Number.isSafeInteger(r.actorId) ||
    r.actorId < 1 ||
    !Number.isSafeInteger(r.returnId) ||
    r.returnId < 1 ||
    (r.gateway === "newebpay"
      ? !r.newebpayRefund ||
        !validateNewebpayRefundMetadata(r.newebpayRefund, identity(i)) ||
        digest(r.newebpayRefund.before) !== digest(r.before.value)
      : r.newebpayRefund !== null) ||
    (["SETTLED", "COMPLETED"].includes(r.state) &&
      (!r.latest ||
        !snapshotMatches(r.latest, i) ||
        !settles(r, r.latest) ||
        !r.settlementHash ||
        r.settlementHash !== settlementHash(r, r.latest) ||
        !r.settledAt ||
        !Number.isFinite(Date.parse(r.settledAt))))
  )
    fail("MALL_REFUND_IMMUTABLE_IDENTITY_REQUIRED", "CONFLICT");
  return r;
}
async function write(tx: Tx, r: MallRefundIntent) {
  const { receiptHash: _, ...body } = r;
  const rows = await tx
    .update(mallOrderEvents)
    .set({ metadata: seal(body) as unknown as Record<string, unknown> })
    .where(
      and(
        eq(mallOrderEvents.orderId, r.orderId),
        eq(mallOrderEvents.dedupeKey, mallRefundSlot(r.paymentId))
      )
    )
    .returning({ id: mallOrderEvents.id });
  if (rows.length !== 1) fail("MALL_REFUND_DURABLE_WRITE_REQUIRED", "CONFLICT");
}
function settles(r: MallRefundIntent, after: MallRefundSnapshot): boolean {
  // ECPay official close serials have no operation-key authority. Observation/acceptance
  // is not automatic settlement. Until an approved completion authority exists: UNKNOWN.
  return (
    r.before.gateway === "newebpay" &&
    after.gateway === "newebpay" &&
    !!r.newebpayRefund &&
    matchNewebpayRefundCompletion(
      r.before.value,
      after.value,
      r.newebpayRefund.action,
      Number(r.amountCents)
    )
  );
}
const settlementHash = (r: MallRefundIntent, after: MallRefundSnapshot) =>
  digest({
    requestHash: r.requestHash,
    before: r.before,
    after,
    amountCents: r.amountCents,
    action: r.newebpayRefund?.action,
  });
function receipt(r: MallRefundIntent) {
  return {
    orderId: r.orderId,
    paymentId: r.paymentId,
    returnId: r.returnId,
    operationKey: r.operationKey,
    originalOperationKey: r.originalOperationKey,
    gateway: r.gateway,
    amountCents: r.amountCents,
    state: r.state,
    success: r.state === "COMPLETED",
    retryAllowed: false as const,
    settledAt: r.settledAt,
    completedAt: r.completedAt,
    lastError: r.lastError,
  };
}
const refundData = (r: MallRefundIntent) => ({
  returnId: r.returnId,
  amount: centsToCashDecimal(BigInt(r.amountCents)),
  bankReference: `MALL_PROVIDER:${r.paymentId}:${r.requestHash.slice(0, 32)}`,
  refundedAt: r.settledAt ?? r.reservedAt,
  note: r.reason,
});
export function createMallCheckoutRefundService(
  paymentAdapter: Pick<MallPaymentAdapter, "config">,
  refundAdapter: MallRefundAdapter = actualAdapter
) {
  async function originalConfig(i: MallCheckoutIntent) {
    const c = await paymentAdapter.config(i.gateway);
    if (!c.ready || c.merchantId !== i.merchantId || c.mode !== i.mode)
      fail("MALL_REFUND_ORIGINAL_MERCHANT_REQUIRED", "CONFLICT");
  }
  async function frozenConfig(tx: Tx, i: MallCheckoutIntent) {
    const prefix = i.gateway;
    // Prevent a concurrent settings writer changing merchant/key/mode between the
    // original identity check and the existing adapter's independent config read.
    const keys = [
      `${prefix}_merchant_id`,
      `${prefix}_hash_key`,
      `${prefix}_hash_iv`,
      `${prefix}_mode`,
    ];
    const rows = await tx
      .select()
      .from(systemSettings)
      .where(inArray(systemSettings.key, keys))
      .orderBy(asc(systemSettings.id))
      .for("share");
    if (rows.length !== 4)
      fail("MALL_REFUND_ORIGINAL_CONFIG_REQUIRED", "CONFLICT");
    await originalConfig(i);
  }
  async function context(tx: Tx, actor: number, data: MallRefundReceiptInput) {
    const order = await orderLock(tx, data.orderId);
    await finance(tx, actor); // DB authority, not ctx.role or DTO permissions.
    const paid = await tx
      .select()
      .from(mallPayments)
      .where(eq(mallPayments.orderId, order.id))
      .orderBy(asc(mallPayments.id))
      .for("update");
    const p = paid.find(p => p.id === data.paymentId);
    if (
      !p ||
      p.userId !== order.userId ||
      p.purpose !== "BASE" ||
      paid.length !== 1
    )
      fail("MALL_REFUND_SINGLE_ORIGINAL_PAYMENT_REQUIRED", "CONFLICT");
    const i = await readMallCheckoutIntentTx(tx, order, p);
    if (
      !i ||
      !["PAID", "REFUNDED"].includes(i.state) ||
      !i.tradeNo ||
      !["APPROVED", "REFUNDED"].includes(p.status) ||
      p.proofUrl ||
      p.submittedAt ||
      !p.reviewedAt ||
      p.reviewedAt > now() ||
      p.reviewReason !== "MALL_VERIFIED_ORIGINAL_PROVIDER"
    )
      fail("MALL_REFUND_VERIFIED_ORIGINAL_PAYMENT_REQUIRED", "CONFLICT");
    const [ret] = await tx
      .select()
      .from(mallReturns)
      .where(eq(mallReturns.id, data.returnId))
      .for("update");
    if (!ret || ret.orderId !== order.id || ret.userId !== order.userId)
      fail("MALL_REFUND_ORIGINAL_RETURN_REQUIRED", "CONFLICT");
    const r = await readMallRefundIntentTx(tx, i);
    if (
      r &&
      (r.returnId !== data.returnId || r.operationKey !== data.operationKey)
    )
      fail("MALL_REFUND_ONLY_ORIGINAL_KEY: 禁止更換key重送退款", "CONFLICT");
    return { order, p, i, ret, r };
  }
  async function validate(
    tx: Tx,
    actor: number,
    c: Awaited<ReturnType<typeof context>>,
    data: MallRefundInput
  ) {
    if (
      c.order.revision !== data.expectedRevision ||
      c.order.status !== "RETURN_REQUESTED" ||
      c.i.state !== "PAID" ||
      c.p.status !== "APPROVED"
    )
      fail("MALL_REFUND_ORIGINAL_REVISION_REQUIRED", "CONFLICT");
    if (
      !["APPROVED", "RECEIVED"].includes(c.ret.status) ||
      !c.ret.reviewedAt ||
      c.ret.reviewedAt > now() ||
      !c.ret.reviewedBy ||
      c.ret.refundedAmount ||
      c.ret.bankReference
    )
      fail("MALL_REFUND_APPROVED_RETURN_REQUIRED", "CONFLICT");
    await validateOriginalMallRefundTx(
      tx,
      actor,
      {
        returnId: data.returnId,
        amount: centsToCashDecimal(BigInt(c.i.totalPaidCents)),
        bankReference: "MALL_PROVIDER_PREFLIGHT",
        refundedAt: now().toISOString(),
        note: data.reason,
      },
      c.i.paymentId
    );
  }
  async function complete(actor: number, data: MallRefundReceiptInput) {
    const db = await database();
    try {
      return await db.transaction(async tx => {
        const c = await context(tx, actor, data),
          r = c.r;
        if (!r) fail("MALL_REFUND_ORIGINAL_INTENT_REQUIRED", "NOT_FOUND");
        if (r.state !== "SETTLED") return receipt(r);
        await completeOriginalMallRefundTx(tx, actor, refundData(r), {
          paymentId: r.paymentId,
          operationKey: r.operationKey,
          settlementHash: r.settlementHash!,
        });
        await writeMallCheckoutIntentTx(tx, {
          ...c.i,
          state: "REFUNDED",
          form: null,
          handoffToken: null,
        });
        const done = {
          ...r,
          state: "COMPLETED" as const,
          completedAt: now().toISOString(),
          lastError: null,
        };
        await write(tx, done);
        return receipt(done);
      });
    } catch (e) {
      // Provider settlement was committed separately. Local rollback retains that authority
      // and can only retry this atomic bridge, never the provider dispatch.
      return db.transaction(async tx => {
        const c = await context(tx, actor, data);
        if (!c.r) throw e;
        if (c.r.state === "COMPLETED") return receipt(c.r);
        if (c.r.state !== "SETTLED") throw e;
        const pending = {
          ...c.r,
          lastError: "MALL_REFUND_LOCAL_COMPLETION_REQUIRED",
        };
        await write(tx, pending);
        return receipt(pending);
      });
    }
  }
  async function check(actor: number, data: MallRefundReceiptInput) {
    const db = await database();
    const c = await db.transaction(tx => context(tx, actor, data));
    if (!c.r) fail("MALL_REFUND_ORIGINAL_INTENT_REQUIRED", "NOT_FOUND");
    if (c.r.state === "COMPLETED") return receipt(c.r);
    if (c.r.state === "SETTLED") return complete(actor, data);
    let after: MallRefundSnapshot | null = null;
    let error = "MALL_REFUND_COMPLETION_UNKNOWN";
    try {
      after = await db.transaction(async tx => {
        const fresh = await context(tx, actor, data);
        await frozenConfig(tx, fresh.i);
        return refundAdapter.original(fresh.i);
      });
      if (!snapshotMatches(after, c.i)) {
        after = null;
        error = "MALL_REFUND_QUERY_IDENTITY_MISMATCH";
      }
    } catch {
      error = "MALL_REFUND_ORIGINAL_QUERY_UNAVAILABLE";
    }
    const r = await db.transaction(async tx => {
      const current = await context(tx, actor, data);
      if (!current.r || current.r.requestHash !== c.r!.requestHash)
        fail("MALL_REFUND_INTENT_CHANGED", "CONFLICT");
      if (["SETTLED", "COMPLETED"].includes(current.r.state)) return current.r;
      const settled = !!after && settles(current.r, after);
      if (
        current.r.before.gateway === "ecpay" &&
        after?.gateway === "ecpay" &&
        matchOriginalRefundObservation(
          current.r.before.value,
          after.value,
          Number(current.r.amountCents)
        )
      )
        error = "MALL_ECPAY_OBSERVATION_NOT_SETTLEMENT_AUTHORITY";
      const next: MallRefundIntent = {
        ...current.r,
        state: settled ? "SETTLED" : "UNKNOWN",
        latest: after,
        settlementHash: settled ? settlementHash(current.r, after!) : null,
        settledAt: settled ? now().toISOString() : null,
        lastError: settled ? null : error,
      };
      await write(tx, next);
      return next;
    });
    return r.state === "SETTLED" ? complete(actor, data) : receipt(r);
  }
  return {
    async refundStatus(
      actor: number,
      input: z.infer<typeof mallRefundInputs.status>
    ) {
      const data = mallRefundInputs.status.parse(input),
        db = await database();
      return db.transaction(async tx => {
        const order = await orderLock(tx, data.orderId);
        await finance(tx, actor);
        const [p] = await tx
          .select()
          .from(mallPayments)
          .where(
            and(
              eq(mallPayments.orderId, order.id),
              eq(mallPayments.id, data.paymentId)
            )
          )
          .for("update");
        if (!p || p.userId !== order.userId)
          fail("MALL_REFUND_ORIGINAL_PAYMENT_REQUIRED", "NOT_FOUND");
        const i = await readMallCheckoutIntentTx(tx, order, p);
        if (!i) fail("MALL_REFUND_ORIGINAL_ONLINE_REQUIRED", "CONFLICT");
        const r = await readMallRefundIntentTx(tx, i);
        return {
          orderId: order.id,
          paymentId: p.id,
          expectedRevision: order.revision,
          gateway: i.gateway,
          amountCents: i.totalPaidCents,
          originalOperationKey: i.operationKey,
          paymentState: i.state,
          dispatchAllowed: i.gateway !== "ecpay",
          dispatchReason: i.gateway === "ecpay" ? "綠界商城新退款派送已封存；僅查核既有原退款" : null,
          refund: r ? receipt(r) : null,
          retryAllowed: false as const,
        };
      });
    },
    async refundOriginal(actor: number, input: MallRefundInput) {
      const data = mallRefundInputs.create.parse(input),
        db = await database(),
        requestHash = digest({ actor, data });
      const pre = await db.transaction(async tx => {
        const c = await context(tx, actor, data);
        if (c.r) {
          if (c.r.requestHash !== requestHash)
            fail("MALL_REFUND_KEY_PAYLOAD_MISMATCH", "CONFLICT");
          return c;
        }
        if (c.i.gateway === "ecpay") fail("MALL_ECPAY_NEW_REFUND_ARCHIVED", "FORBIDDEN");
        await validate(tx, actor, c, data);
        await originalConfig(c.i);
        return c;
      });
      if (pre.r) return receipt(pre.r); // No dispatch, no changed payload, even after restart.
      await originalConfig(pre.i);
      const before = await db.transaction(async tx => {
        const fresh = await context(tx, actor, data);
        await frozenConfig(tx, fresh.i);
        return refundAdapter.original(fresh.i);
      });
      if (!snapshotMatches(before, pre.i))
        fail("MALL_REFUND_ORIGINAL_QUERY_IDENTITY_REQUIRED", "CONFLICT");
      let newebpayRefund: NewebpayRefundMetadata | null = null;
      if (before.gateway === "ecpay")
        assertActionRApplicable(before.value, Number(pre.i.totalPaidCents), 0);
      else
        newebpayRefund = {
          version: 1,
          actorId: actor,
          action: selectNewebpayRefundAction(
            before.value,
            Number(pre.i.totalPaidCents),
            0
          ),
          before: before.value,
        };
      const claim = await db.transaction(async tx => {
        const c = await context(tx, actor, data);
        if (c.r) {
          if (c.r.requestHash !== requestHash)
            fail("MALL_REFUND_KEY_PAYLOAD_MISMATCH", "CONFLICT");
          return { r: c.r, send: false, i: c.i };
        }
        if (c.i.gateway === "ecpay") fail("MALL_ECPAY_NEW_REFUND_ARCHIVED", "FORBIDDEN");
        await validate(tx, actor, c, data);
        await originalConfig(c.i);
        const r = seal({
          version: 2,
          orderId: c.i.orderId,
          ownerId: c.i.ownerId,
          paymentId: c.i.paymentId,
          returnId: data.returnId,
          actorId: actor,
          operationKey: data.operationKey,
          requestHash,
          originalOperationKey: c.i.operationKey,
          gateway: c.i.gateway,
          merchantId: c.i.merchantId,
          mode: c.i.mode,
          merchantTradeNo: c.i.merchantTradeNo,
          tradeNo: c.i.tradeNo!,
          amountCents: c.i.totalPaidCents,
          fundingOperationId: c.i.fundingOperationId,
          reason: data.reason,
          reservedAt: now().toISOString(),
          state: "DISPATCHING",
          before,
          newebpayRefund,
          latest: null,
          dispatchHash: null,
          settlementHash: null,
          settledAt: null,
          completedAt: null,
          lastError: null,
        });
        await tx.insert(mallOrderEvents).values({
          orderId: c.i.orderId,
          userId: c.i.ownerId,
          actorUserId: actor,
          type: "MALL_ORIGINAL_REFUND_V2",
          dedupeKey: mallRefundSlot(c.i.paymentId),
          message: "原金流退款已保留；未知結果只查原退款，不可重送。",
          metadata: r as unknown as Record<string, unknown>,
        });
        await bumpOrder(tx, c.i.orderId);
        return { r, send: true, i: c.i };
      });
      if (!claim.send) return receipt(claim.r);
      let dispatchHash: string | null = null;
      try {
        // Recheck DB authority after the durable reservation and before any remote write.
        const result = await db.transaction(async tx => {
          await context(tx, actor, data);
          await frozenConfig(tx, claim.i);
          return refundAdapter.dispatch(claim.i, claim.r);
        });
        if (result.responseHash && /^[a-f0-9]{64}$/.test(result.responseHash))
          dispatchHash = result.responseHash;
      } catch {
        /* May have reached provider: durable UNKNOWN, never retry. */
      }
      await db.transaction(async tx => {
        const c = await context(tx, actor, data);
        if (c.r?.state === "DISPATCHING")
          await write(tx, { ...c.r, state: "UNKNOWN", dispatchHash });
      });
      return check(actor, data);
    },
    async refundReceipt(actor: number, input: MallRefundReceiptInput) {
      return check(actor, mallRefundInputs.receipt.parse(input));
    },
  };
}
