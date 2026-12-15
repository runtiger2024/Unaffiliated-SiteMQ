import { sql } from "drizzle-orm";
import { coinFail, coinHash, coinReceiptTx, lockPiggyCoins, postPiggyCoinLedgerTx, type PiggyCoinTx } from "./piggyCoinsFunding";
import { dailyShipmentAppliesTx, readDailyQuoteTx } from "./piggyCoinsDailyBudget";
import { exactDailyMoneyCents } from "./piggyCoinsDailyMath";
import type { OriginalPaidHookPayment } from "./cashFundingHooks";
import { readFullCashOriginalHookAuthority } from "./cashFundingHooks";
import { proofPayloadHash } from "./paymentProofHistory";
import { unitsDecimal } from "../../shared/mallV397Pricing";
const same = (a: any, b: any) => a != null && b != null && new Date(a).getTime() === new Date(b).getTime();
/** Called from the canonical original-paid bridge, including accounts without a referrer.
 * Re-reads original payment/proof, retains original quote, and never issues before completion.
 */
export async function captureDailySelfPaymentTx(tx: PiggyCoinTx, row: any, input: OriginalPaidHookPayment) {
  const s = (await tx.execute(sql`SELECT * FROM shipments WHERE id=${row.id} FOR UPDATE`)).rows[0];
  if (!s || Number(s.userId) !== row.userId) return coinFail("COIN_DAILY_CANONICAL_ORDER_REQUIRED");
  if (!await dailyShipmentAppliesTx(tx, s, input.occurredAt)) return { state: "OFF" as const };
  await lockPiggyCoins(tx);
  const p = (await tx.execute(sql`SELECT * FROM payments WHERE id=${input.paymentId} AND "relatedId"=${row.id} AND "relatedType"='shipment' FOR UPDATE`)).rows[0];
  if (input.originalReceipt !== "CONFIRMED" || !p || Number(p.userId) !== row.userId || p.status !== "paid" || !same(p.paymentDate, input.occurredAt) || exactDailyMoneyCents(p.refundAmount ?? 0) !== 0 || exactDailyMoneyCents(p.amount) !== exactDailyMoneyCents(s.totalCost) + exactDailyMoneyCents(s.paymentSurcharge ?? 0)) return coinFail("COIN_DAILY_ORIGINAL_PAYMENT_REQUIRED");
  if (input.kind === "CASH_FULL") await readFullCashOriginalHookAuthority(tx as any, s, input);
  else {
    const proof = (await tx.execute(sql`SELECT * FROM payment_proof_events WHERE id=${input.proofEventId} AND "shipmentId"=${row.id} FOR SHARE`)).rows[0];
    if (!proof || proof.eventType !== "APPROVED" || proof.actorUserId !== input.actorId || !proof.operationKey || !/^[a-f0-9]{64}$/.test(proof.requestHash ?? "") || !same(proof.createdAt, input.occurredAt)) return coinFail("COIN_DAILY_ORIGINAL_PROOF_REQUIRED");
    if (input.actorId === null) {
      const trade = p.paymentGateway === "ecpay" ? p.ecpayTradeNo : p.paymentGateway === "newebpay" ? p.newebpayTradeNo : p.paymentGateway === "sinopac" ? p.sinopacPayToken : null;
      if (!trade || proof.operationKey !== `service:provider_paid:${p.id}` || proof.requestHash !== proofPayloadHash({ type: "APPROVED", paymentId: Number(p.id), evidence: { kind: "verified_provider", providerTradeNo: trade, amount: unitsDecimal(BigInt(exactDailyMoneyCents(p.amount)), 2) } })) return coinFail("COIN_DAILY_ORIGINAL_PROVIDER_REQUIRED");
    } else if (!Number.isSafeInteger(input.actorId) || input.actorId < 1) return coinFail("COIN_DAILY_ORIGINAL_ACTOR_REQUIRED");
  }
  await (await import("./shipmentCashier")).assertDailyShipmentOffsetsTx(tx as any,s);
  const quote = await readDailyQuoteTx(tx, s);
  if (Date.parse(quote.quote.at) > input.occurredAt.getTime()) return coinFail("COIN_DAILY_PREPAY_QUOTE_REQUIRED");
  const identity = { shipmentId: row.id, userId: row.userId, paymentId: input.paymentId, paidAt: input.occurredAt.toISOString(), proofEventId: input.proofEventId,
    quoteReceiptId: quote.receiptId, quoteHash: quote.quoteHash, ...(input.kind === "CASH_FULL" ? { cashOperationId: input.cashOperationId, cashRequestHash: input.cashRequestHash } : {}) };
  return coinReceiptTx(tx, row.userId, `daily:self:source:${row.id}`, "daily.self.source", identity, async () => ({ identity, quote: quote.quote, quoteHash: quote.quoteHash }));
}
export async function requireDailyCompletionTx(tx: PiggyCoinTx, shipmentId: number, userId: number, paymentId: number, paidAt: any, input: { completionEventId: number; actorId: number; at: Date }) {
  const s = (await tx.execute(sql`SELECT * FROM shipments WHERE id=${shipmentId} FOR UPDATE`)).rows[0];
  const e = (await tx.execute(sql`SELECT * FROM shipment_status_events WHERE id=${input.completionEventId} AND "shipmentId"=${shipmentId} FOR SHARE`)).rows[0];
  if (!s || Number(s.userId) !== userId || s.status !== "DELIVERED" || !same(s.completedAt, input.at) || !s.deliveredAt || new Date(s.deliveredAt) > input.at || new Date(paidAt) > new Date(s.deliveredAt) || !e || e.action !== "CONFIRM_COMPLETE" || e.source !== "shipment_completion" || Number(e.userId) !== userId || Number(e.actorUserId) !== input.actorId || Number(e.shipmentRevision) !== Number(s.revision) || !same(e.createdAt, input.at)) return coinFail("COIN_CANONICAL_COMPLETION_REQUIRED");
  const p = (await tx.execute(sql`SELECT * FROM payments WHERE id=${paymentId} AND "relatedId"=${shipmentId} AND "relatedType"='shipment' FOR UPDATE`)).rows[0];
  if (!p || p.status !== "paid" || Number(p.userId) !== userId || !same(p.paymentDate, paidAt) || exactDailyMoneyCents(p.refundAmount ?? 0) !== 0) return coinFail("COIN_CANONICAL_UNREFUNDED_PAID_REQUIRED");
  return s;
}
/** No policy/live membership gate: a committed source is a promise, including later expiry/disable. */
export async function releaseDailySelfRewardTx(tx: PiggyCoinTx, row: any, input: { completionEventId: number; actorId: number; at: Date }) {
  if (!(await tx.execute(sql`SELECT to_regclass('piggy_coin_receipts') AS ready`)).rows[0]?.ready) return { state: "NO_SOURCE" as const };
  await lockPiggyCoins(tx);
  const source = (await tx.execute(sql`SELECT result FROM piggy_coin_receipts WHERE actor_id=${row.userId} AND request_id=${`daily:self:source:${row.id}`} AND operation='daily.self.source' FOR SHARE`)).rows[0]?.result;
  if (!source) return { state: "NO_SOURCE" as const };
  if (source.quoteHash !== coinHash(source.quote)) return coinFail("COIN_DAILY_SOURCE_SNAPSHOT_REQUIRED");
  const i = source.identity;
  await requireDailyCompletionTx(tx, row.id, row.userId, i.paymentId, i.paidAt, input);
  return coinReceiptTx(tx, row.userId, `daily:self:release:${row.id}`, "daily.self.release", { sourceHash: coinHash(source), completionEventId: input.completionEventId }, async receiptId => {
    const coins = source.quote.rewards.selfCoins;
    if (coins === 0) return { coins: 0, ledgerId: null, reason: "ORDINARY_SELF_ZERO" };
    return postPiggyCoinLedgerTx(tx, { userId: row.userId, deltaCoins: coins, kind: "BUSINESS_SELF", businessKey: `daily:self:shipment:${row.id}`, receiptId,
      metadata: { shipmentId: row.id, paymentId: i.paymentId, completionEventId: input.completionEventId, quoteHash: source.quoteHash,
        paidMainCents: source.quote.basis.paidMainCents, selfBps: 50, reservationAlreadyCosted: true } });
  });
}
