import { consumePiggyCoinItemTx } from "./piggyCoinsItems";
import { lockPiggyCoins } from "./piggyCoinsFunding";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import {
  mallOrders,
  mallPayments,
  mallOrderItems,
  users,
  type MallOrder,
} from "../../drizzle/schema";
import { mallDeductionOperations as ops } from "../../drizzle/extensions/mall-deductions";
import {
  database,
  orderLock,
  bumpOrder,
  type Database,
  type Tx,
} from "./mallCore";
import {
  cashHash,
  decimalToCashCents,
  centsToCashDecimal,
} from "./cashWalletMath";
import {
  mallFundingIntegration,
  mallWalletTx,
  changeMallCashTx,
} from "./mallDeductionFunding";
const qty = z.string().regex(/^(0|[1-9]\d{0,11})$/);
const key = z
  .string()
  .min(16)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
export const mallDeductionInputs = {
  quote: z
    .object({
      orderId: z.number().int().positive(),
      cashCents: qty,
      coins: qty,
      inventoryId: z.string().uuid().transform(v => v.toLowerCase()).optional(),
    })
    .strict(),
  confirm: z
    .object({
      orderId: z.number().int().positive(),
      cashCents: qty,
      coins: qty,
      inventoryId: z.string().uuid().transform(v => v.toLowerCase()).optional(),
      expectedRevision: z.number().int().positive(),
      confirmationToken: z.string().regex(/^[a-f0-9]{64}$/),
      operationKey: key,
    })
    .strict(),
  receipt: z
    .object({ orderId: z.number().int().positive(), operationKey: key })
    .strict(),
};
export interface MallDeductionResult {
  operationId: string;
  operationKey: string;
  orderId: number;
  ownerId: number;
  paymentId: number;
  revision: number;
  unit: "COIN_V1";
  coins: string;
  coinDiscountCents: string;
  couponDiscountCents?: string;
  inventoryId?: string;
  useId?: string;
  cashCents: string;
  grossCents: string;
  bankDueCents: string;
  invoiceBasisVersion?: 1 | 2; // Absent/1 is the immutable legacy wallet-inclusive contract.
  invoiceBasisCents: string;
  balanceAfterCents: string;
  kind: "APPLY" | "RELEASE";
  originalOperationId: string | null;
}
export interface MallDeductionQuote {
  orderId: number;
  revision: number;
  eligible: boolean;
  reason: string | null;
  confirmationToken: string | null;
  unit: "COIN_V1";
  cashCents: string;
  coins: string;
  availableCashCents: string | null;
  availableCoins: string | null;
  grossCents: string;
  coinDiscountCents: string;
  couponDiscountCents?: string;
  inventoryId?: string;
  useId?: string;
  bankDueCents: string | null;
  invoiceBasisCents: string | null;
}
const fail = (
  message: string,
  code:
    | "CONFLICT"
    | "PRECONDITION_FAILED"
    | "NOT_FOUND"
    | "FORBIDDEN" = "CONFLICT"
): never => {
  throw new TRPCError({ code, message });
};
async function ownerActive(tx: Tx, ownerId: number, locked: boolean) {
  const q = tx.select().from(users).where(eq(users.id, ownerId));
  const u = (await (locked ? q.for("share") : q))[0];
  if (!u?.isActive) fail("MALL_OWNER_INACTIVE", "FORBIDDEN");
}
export async function mallDeductionBasisTx(
  tx: Tx,
  order: Pick<MallOrder, "id" | "userId" | "amount">,
  includeReleasedOriginal = false
) {
  const rows = await tx.select().from(ops).where(eq(ops.orderId, order.id));
  const apply = rows.find(r => r.kind === "APPLY"),
    release = rows.find(r => r.kind === "RELEASE");
  // Receipt verification may read the immutable APPLY after RELEASE; spending/release
  // callers retain the default active-only rule and cannot release a second time.
  if (!apply || (release && !includeReleasedOriginal)) return null;
  const r = apply.result as MallDeductionResult;
  const version = r.invoiceBasisVersion ?? 1;
  const evidence = apply.evidence as { version?: number };
  if (
    ![1, 2].includes(version) ||
    evidence.version !== version ||
    ![
      r.coins,
      r.coinDiscountCents,
      r.couponDiscountCents ?? "0",
      r.grossCents,
      r.cashCents,
      r.bankDueCents,
      r.invoiceBasisCents,
    ].every(n => typeof n === "string" && /^\d+$/.test(n))
  )
    fail("MALL_FUNDING_EVIDENCE_INVALID");
  const invoice =
    BigInt(r.bankDueCents) + (version === 1 ? BigInt(r.cashCents) : 0n);
  if (
    r.operationId !== apply.id ||
    r.ownerId !== order.userId ||
    r.orderId !== order.id ||
    r.unit !== "COIN_V1" ||
    r.kind !== "APPLY" ||
    r.grossCents !== decimalToCashCents(order.amount).toString() ||
    BigInt(r.coins) * 10n !== BigInt(r.coinDiscountCents) ||
    BigInt(r.grossCents) !==
      BigInt(r.coinDiscountCents) +
        BigInt(r.couponDiscountCents ?? "0") +
        BigInt(r.cashCents) +
        BigInt(r.bankDueCents) ||
    BigInt(r.invoiceBasisCents) !== invoice
  )
    fail("MALL_FUNDING_EVIDENCE_INVALID");
  if (r.inventoryId) {
    const use = (await tx.execute(sql`SELECT u.*,i.status,i.used_order_kind,i.used_order_id FROM piggy_coin_item_uses u JOIN piggy_coin_inventory i ON i.id=u.inventory_id WHERE u.id=${r.useId!}::uuid`)).rows[0];
    if (!use || use.inventory_id !== r.inventoryId || Number(use.user_id) !== order.userId || use.order_kind !== "mall" || Number(use.order_id) !== order.id || use.state !== "CONSUMED" || use.status !== "USED" || use.used_order_kind !== "mall" || Number(use.used_order_id) !== order.id || String(use.benefit_money_cents) !== r.couponDiscountCents) fail("MALL_COUPON_EVIDENCE_INVALID");
  } else if (BigInt(r.couponDiscountCents ?? "0") !== 0n || r.useId) fail("MALL_COUPON_EVIDENCE_INVALID");
  return { operation: apply, result: r };
}
async function quoteTx(
  tx: Tx,
  order: MallOrder,
  data: z.infer<typeof mallDeductionInputs.quote>,
  locked: boolean
) {
  await ownerActive(tx, order.userId!, locked);
  const pquery = tx
    .select()
    .from(mallPayments)
    .where(eq(mallPayments.orderId, order.id));
  const payments = await (locked ? pquery.for("update") : pquery);
  const p = payments.find(p => p.purpose === "BASE");
  const gross = decimalToCashCents(order.amount),
    cash = BigInt(data.cashCents),
    discount = BigInt(data.coins) * 10n;
  const q: MallDeductionQuote = {
    orderId: order.id,
    revision: order.revision,
    unit: "COIN_V1",
    eligible: false,
    reason: null,
    confirmationToken: null,
    cashCents: data.cashCents,
    coins: data.coins,
    grossCents: gross.toString(),
    coinDiscountCents: discount.toString(),
    bankDueCents: null,
    invoiceBasisCents: null,
    availableCashCents: null,
    availableCoins: null,
  };
  let wallet;
  try {
    if (
      !p ||
      payments.filter(x => x.purpose === "BASE").length !== 1 ||
      payments.some(
        x =>
          x.status !== "PENDING" || x.proofUrl || x.submittedAt || x.reviewedAt
      ) ||
      p.userId !== order.userId ||
      decimalToCashCents(p.amount) !== gross ||
      order.status !== "OPEN" ||
      order.paymentStatus !== "PENDING" ||
      order.invoiceStatus !== "NONE" ||
      order.invoiceId ||
      order.invoiceRequestKey ||
      order.cancelledAt ||
      order.completedAt ||
      (order.expiresAt && order.expiresAt.getTime() <= Date.now())
    )
      fail("MALL_ORDER_NOT_ELIGIBLE", "PRECONDITION_FAILED");
    if ((await tx.select().from(ops).where(eq(ops.orderId, order.id))).length)
      fail("MALL_ALREADY_APPLIED");
    const lines = await tx
      .select()
      .from(mallOrderItems)
      .where(eq(mallOrderItems.orderId, order.id));
    if (
      !lines.length ||
      lines.some(x => x.fulfilledAt || x.reservationReleasedAt || x.restockedAt)
    )
      fail("MALL_FULFILLMENT_STARTED");
    let couponDiscount = 0n, inventory: any = null;
    if (data.inventoryId) {
      if (locked) await lockPiggyCoins(tx);
      inventory = (await tx.execute(sql`SELECT * FROM piggy_coin_inventory WHERE id=${data.inventoryId}::uuid AND user_id=${order.userId!}`)).rows[0];
      if (!inventory || inventory.status !== "AVAILABLE" || inventory.kind !== "VOUCHER" || inventory.benefit?.scope && inventory.benefit.scope !== "mall") fail("MALL_COUPON_NOT_AVAILABLE", "PRECONDITION_FAILED");
      const face = inventory.benefit?.moneyCents;
      if (!Number.isSafeInteger(face) || face <= 0) fail("MALL_COUPON_AMOUNT_INVALID");
      const other = (await tx.execute(sql`SELECT id FROM piggy_coin_item_uses WHERE user_id=${order.userId!} AND order_kind='mall' AND order_id=${order.id} AND inventory_id<>${data.inventoryId}::uuid`)).rows;
      if (other.length) fail("COIN_ITEM_ONE_PER_ORDER");
      couponDiscount = gross < BigInt(face) ? gross : BigInt(face);
      q.inventoryId = inventory.id; q.couponDiscountCents = couponDiscount.toString();
    }
    const integration = mallFundingIntegration();
    const gate = await integration.guards.assertEnabledTx(
      tx,
      order.userId!,
      locked
    );
    if (
      !gate.fingerprint ||
      !Number.isInteger(gate.maxCoinDiscountBps) ||
      gate.maxCoinDiscountBps < 0 ||
      gate.maxCoinDiscountBps > 10000
    )
      fail("MALL_DEDUCTION_POLICY_REQUIRED", "PRECONDITION_FAILED");
    const coins = await integration.coins.snapshotTx(tx, order.userId!, locked);
    wallet = data.inventoryId && cash === 0n ? undefined : await mallWalletTx(tx, order.userId!, locked);
    if (
      coins.unit !== "COIN_V1" ||
      !qty.safeParse(coins.availableCoins).success ||
      !coins.fingerprint
    )
      fail("MALL_COIN_UNIT_INVALID");
    q.availableCashCents = wallet ? decimalToCashCents(wallet.balance).toString() : null;
    q.availableCoins = coins.availableCoins;
    if (cash + discount + couponDiscount === 0n)
      fail("MALL_NO_DEDUCTION", "PRECONDITION_FAILED");
    if (
      cash > BigInt(q.availableCashCents ?? "0") ||
      BigInt(data.coins) > BigInt(coins.availableCoins)
    )
      fail("MALL_INSUFFICIENT_BALANCE", "PRECONDITION_FAILED");
    if (
      discount > (gross * BigInt(gate.maxCoinDiscountBps)) / 10000n ||
      cash + discount + couponDiscount > gross
    )
      fail("MALL_DEDUCTION_EXCEEDS_LIMIT", "PRECONDITION_FAILED");
    q.bankDueCents = (gross - cash - discount - couponDiscount).toString();
    q.invoiceBasisCents = q.bankDueCents;
    q.confirmationToken = cashHash({
      v: 2,
      ownerId: order.userId,
      orderId: order.id,
      revision: order.revision,
      p,
      input: data,
      gate,
      coins,
      walletId: wallet?.id ?? null,
      balance: wallet?.balance ?? null,
      inventory,
    });
    q.eligible = true;
  } catch (e) {
    if (!(e instanceof TRPCError)) throw e;
    q.reason = e.message;
  }
  return { quote: q, wallet, payment: p };
}
async function priorTx(
  tx: Tx,
  ownerId: number,
  orderId: number,
  operationKey: string,
  hash?: string
) {
  const [prior] = await tx
    .select()
    .from(ops)
    .where(and(eq(ops.ownerId, ownerId), eq(ops.operationKey, operationKey)));
  if (!prior) return null;
  if (prior.orderId !== orderId || (hash && prior.requestHash !== hash))
    fail("MALL_OPERATION_KEY_REUSED");
  const result = prior.result as MallDeductionResult;
  if (
    result.operationId !== prior.id ||
    result.operationKey !== operationKey ||
    result.ownerId !== ownerId ||
    result.orderId !== orderId ||
    result.kind !== prior.kind
  )
    fail("MALL_RECEIPT_INVALID");
  return result;
}
export function createMallDeductionService(db: Database) {
  return {
    async quote(ownerId: number, input: unknown) {
      const data = mallDeductionInputs.quote.parse(input);
      return db.transaction(
        async tx => {
          const [order] = await tx
            .select()
            .from(mallOrders)
            .where(
              and(
                eq(mallOrders.id, data.orderId),
                eq(mallOrders.userId, ownerId)
              )
            );
          if (!order) fail("MALL_ORDER_NOT_FOUND", "NOT_FOUND");
          return (await quoteTx(tx, order, data, false)).quote;
        },
        { isolationLevel: "repeatable read", accessMode: "read only" }
      );
    },
    async confirm(
      ownerId: number,
      input: unknown
    ): Promise<MallDeductionResult> {
      const data = mallDeductionInputs.confirm.parse(input),
        requestHash = cashHash({ v: 1, ownerId, data });
      return db.transaction(async tx => {
        const order = await orderLock(tx, data.orderId, ownerId);
        await ownerActive(tx, ownerId, true);
        await tx.execute(sql`SELECT pg_advisory_xact_lock(141210, ${ownerId})`);
        const prior = await priorTx(
          tx,
          ownerId,
          order.id,
          data.operationKey,
          requestHash
        );
        if (prior) return prior;
        if (order.revision !== data.expectedRevision)
          fail("MALL_RECONFIRM_REQUIRED");
        const fresh = await quoteTx(
          tx,
          order,
          { orderId: order.id, cashCents: data.cashCents, coins: data.coins, ...(data.inventoryId ? { inventoryId: data.inventoryId } : {}) },
          true
        );
        if (!fresh.quote.eligible)
          fail(
            fresh.quote.reason ?? "MALL_NOT_ELIGIBLE",
            "PRECONDITION_FAILED"
          );
        if (fresh.quote.confirmationToken !== data.confirmationToken)
          fail("MALL_RECONFIRM_REQUIRED");
        const at = new Date(),
          id = randomUUID(),
          funding = mallFundingIntegration();
        const coinReceipt = BigInt(data.coins)
          ? await funding.coins.debitTx(tx, {
              ownerId,
              coins: data.coins,
              orderId: order.id,
              operationId: id,
              at,
            })
          : null;
        if (coinReceipt && !coinReceipt.receiptId)
          fail("MALL_COIN_RECEIPT_REQUIRED");
        const coupon = data.inventoryId ? await consumePiggyCoinItemTx(tx, { userId: ownerId, inventoryId: data.inventoryId, orderKind: "mall", orderId: order.id, eligibleMoneyCents: Number(fresh.quote.grossCents), existingDiscountCents: 0, businessKey: `mall:item:${order.id}` }) : null;
        if (coupon && String(coupon.incrementalDiscountCents) !== fresh.quote.couponDiscountCents) fail("MALL_COUPON_QUOTE_CHANGED");
        const cash = fresh.wallet ? await changeMallCashTx(tx, fresh.wallet, -BigInt(data.cashCents), order.id, at) : null;
        const due = fresh.quote.bankDueCents!,
          full = due === "0";
        const [payment] = await tx
          .update(mallPayments)
          .set({
            amount: centsToCashDecimal(BigInt(due)),
            ...(full
              ? {
                  status: "APPROVED" as const,
                  reviewedAt: at,
                  reviewedBy: ownerId,
                  note: "MALL_INTERNAL_FUNDING_NO_BANK_TRANSFER",
                }
              : {}),
            updatedAt: at,
          })
          .where(
            and(
              eq(mallPayments.id, fresh.payment!.id),
              eq(mallPayments.status, "PENDING"),
              eq(mallPayments.amount, fresh.payment!.amount)
            )
          )
          .returning();
        if (!payment) fail("MALL_PAYMENT_CAS_FAILED");
        await bumpOrder(
          tx,
          order.id,
          full ? { paymentStatus: "APPROVED" } : {}
        );
        const result: MallDeductionResult = {
          operationId: id,
          operationKey: data.operationKey,
          orderId: order.id,
          ownerId,
          paymentId: payment.id,
          revision: order.revision + 1,
          unit: "COIN_V1",
          coins: data.coins,
          coinDiscountCents: fresh.quote.coinDiscountCents,
          ...(coupon ? { couponDiscountCents: fresh.quote.couponDiscountCents!, inventoryId: data.inventoryId!, useId: coupon.useId } : {}),
          cashCents: data.cashCents,
          grossCents: fresh.quote.grossCents,
          bankDueCents: due,
          invoiceBasisVersion: 2,
          invoiceBasisCents: fresh.quote.invoiceBasisCents!,
          balanceAfterCents: cash ? decimalToCashCents(cash.wallet.balance).toString() : "0",
          kind: "APPLY",
          originalOperationId: null,
        };
        await tx.insert(ops).values({
          id,
          ownerId,
          orderId: order.id,
          kind: "APPLY",
          operationKey: data.operationKey,
          requestHash,
          evidence: {
            version: 2,
            walletId: fresh.wallet?.id ?? null,
            balanceBefore: fresh.wallet?.balance ?? null,
            balanceAfter: cash?.wallet.balance ?? null,
            cashLedgerId: cash?.transactionId ?? null,
            ...(coupon ? { couponUseId: coupon.useId } : {}),
            coinReceiptId: coinReceipt?.receiptId ?? null,
          },
          result,
          createdAt: at,
        });
        return result;
      });
    },
    async receipt(ownerId: number, input: unknown) {
      const data = mallDeductionInputs.receipt.parse(input);
      return db.transaction(
        async tx => {
          const [order] = await tx
            .select()
            .from(mallOrders)
            .where(
              and(
                eq(mallOrders.id, data.orderId),
                eq(mallOrders.userId, ownerId)
              )
            );
          if (!order) fail("MALL_ORDER_NOT_FOUND", "NOT_FOUND");
          await ownerActive(tx, ownerId, false);
          const result = await priorTx(
            tx,
            ownerId,
            order.id,
            data.operationKey
          );
          return result
            ? { state: "COMMITTED" as const, result }
            : { state: "UNKNOWN" as const, result: null };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" }
      );
    },
  };
}
/** Called by cancellation/expiry under the ORIGINAL order lock, in the same transaction. Never bank refunds. */
export async function releaseMallDeductionsTx(
  tx: Tx,
  order: MallOrder,
  mode:
    | "UNPAID_CANCEL"
    | "INTERNAL_FULL_CANCEL"
    | "CONFIRMED_FULL_REFUND" = "UNPAID_CANCEL"
) {
  const active = await mallDeductionBasisTx(tx, order);
  if (!active) return null;
  const r = active.result;
  const pay = await tx
    .select()
    .from(mallPayments)
    .where(eq(mallPayments.orderId, order.id))
    .for("update");
  if (mode === "CONFIRMED_FULL_REFUND") {
    if (
      order.status !== "RETURN_REQUESTED" ||
      !["NONE", "VOIDED"].includes(order.invoiceStatus) ||
      pay.some(p => p.status === "REVIEWING")
    )
      fail("MALL_RELEASE_REQUIRES_CONFIRMED_FULL_REFUND");
  } else {
    if (
      order.invoiceStatus !== "NONE" ||
      order.invoiceId ||
      order.invoiceRequestKey ||
      pay.some(p => {
        if (
          mode === "INTERNAL_FULL_CANCEL" &&
          p.id === r.paymentId &&
          r.bankDueCents === "0" &&
          p.amount === "0.00" &&
          p.status === "APPROVED" &&
          p.note === "MALL_INTERNAL_FUNDING_NO_BANK_TRANSFER" &&
          !p.proofUrl &&
          !p.submittedAt
        )
          return false;
        return (
          p.status !== "PENDING" ||
          !!p.proofUrl ||
          !!p.submittedAt ||
          !!p.reviewedAt
        );
      })
    )
      fail("MALL_RELEASE_REQUIRES_UNPAID_UNFULFILLED_ORDER");
  }
  const lines = await tx
    .select()
    .from(mallOrderItems)
    .where(eq(mallOrderItems.orderId, order.id));
  if (
    lines.some(
      i =>
        i.fulfilledAt && (mode !== "CONFIRMED_FULL_REFUND" || !i.receivedBackAt)
    )
  )
    fail("MALL_RELEASE_REQUIRES_UNPAID_UNFULFILLED_ORDER");
  const funding = mallFundingIntegration();
  await funding.coins.snapshotTx(tx, r.ownerId, true);
  const wallet = r.inventoryId && BigInt(r.cashCents) === 0n ? null : await mallWalletTx(tx, r.ownerId, true),
    id = randomUUID(),
    at = new Date();
  const ev = active.operation.evidence as { coinReceiptId: string | null };
  const coinRelease = BigInt(r.coins)
    ? await funding.coins.releaseTx(tx, {
        ownerId: r.ownerId,
        coins: r.coins,
        orderId: order.id,
        operationId: id,
        originalReceiptId: ev.coinReceiptId!,
        at,
      })
    : null;
  // Consumed coupons are never released, cloned or converted to cash on cancellation.
  const cash = wallet ? await changeMallCashTx(tx, wallet, BigInt(r.cashCents), order.id, at) : null;
  const result: MallDeductionResult = {
    ...r,
    operationId: id,
    operationKey: `release_${r.operationId}`,
    revision: order.revision + 1,
    balanceAfterCents: cash ? decimalToCashCents(cash.wallet.balance).toString() : "0",
    kind: "RELEASE",
    originalOperationId: r.operationId,
  };
  await tx.insert(ops).values({
    id,
    ownerId: r.ownerId,
    orderId: order.id,
    kind: "RELEASE",
    operationKey: result.operationKey,
    requestHash: cashHash({ original: r.operationId, kind: "RELEASE" }),
    reversesId: r.operationId,
    evidence: {
      cashLedgerId: cash?.transactionId ?? null,
      coinReceiptId: coinRelease?.receiptId ?? null,
    },
    result,
    createdAt: at,
  });
  return result;
}
export const mallDeductions = {
  quote: async (ownerId: number, input: unknown) =>
    createMallDeductionService(await database()).quote(ownerId, input),
  confirm: async (ownerId: number, input: unknown) =>
    createMallDeductionService(await database()).confirm(ownerId, input),
  receipt: async (ownerId: number, input: unknown) =>
    createMallDeductionService(await database()).receipt(ownerId, input),
};
