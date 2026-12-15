import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { Shipment } from "../../drizzle/schema";
import { decimalUnits, unitsDecimal } from "../../shared/mallV397Pricing";
import { captureShipmentAgentRewardPayment, exactRewardMoneyCents, readShipmentRewardSplit, type RewardBusinessTx } from "./agentRewardBusinessBridge";
import { readQualifiedRewardReferralBinding } from "./rewardReferralBinding";
import { ordinaryReferralBindingColumnExists, readOrdinaryReferralPolicy, qualifiedOrdinaryBinding, reserveOrdinaryPoints, taipeiReferralMonth } from "./ordinaryReferralPolicy";
import { referralRewardConfig, newReferralRewardPoints } from "./referralRewardPoints";
import { exactPointsBalance, pointsHash } from "./shipmentPointsMath";
import { proofPayloadHash } from "./paymentProofHistory";
import { readFullCashOriginalHookAuthority, type OriginalPaidHookPayment } from "./cashFundingHooks";
import { capturePiggyCoinReferralPaymentTx, awardReferralTx, expirePiggyCoinReferralTx } from "./piggyCoinsReferral";

const fail = (message: string): never => { throw new TRPCError({ code: "PRECONDITION_FAILED", message }); };
const one = (rows: Record<string, unknown>[]) => rows.length === 1 ? rows[0] : fail("ORDINARY_REFERRAL_WRITE_READBACK_REQUIRED");
const iso = (v: unknown) => { const d = v instanceof Date ? v : new Date(String(v)); if (!Number.isFinite(d.getTime())) return fail("ORDINARY_REFERRAL_TIME_REQUIRED"); return d.toISOString(); };
export const referralRewardDecisionKey = "referral_reward_origin_v1";
interface Decision {
  version: 1; branch: "B" | "ORDINARY_CONSUME_ONLY" | "COIN_V1" | "NONE"; identityHash: string;
  ownerId: number | null; customerId: number; paymentId: number; proofEventId: number | null;
  cashOperationId?: string; cashRequestHash?: string;
  occurredAt: string; splitHash: string; configHash: string; bindingReference: string | null;
  points: number; rewardId: number | null; sourceId: string | null;
}
export type OriginalReferralPayment = OriginalPaidHookPayment;
async function decision(tx: RewardBusinessTx, row: Shipment): Promise<Decision | null> {
  const r = (await tx.execute(sql`SELECT "userId",metadata,action FROM shipment_status_events WHERE "shipmentId"=${row.id} AND "dedupeKey"=${referralRewardDecisionKey} FOR UPDATE`)).rows[0];
  if (!r) return null;
  const d = referralRewardConfig(r.metadata) as unknown as Decision;
  if (Number(r.userId) !== row.userId || r.action !== "REFERRAL_REWARD_DECIDED" || d.version !== 1 || d.customerId !== row.userId ||
    !["B", "ORDINARY_CONSUME_ONLY", "COIN_V1", "NONE"].includes(d.branch) || !/^[a-f0-9]{64}$/.test(d.identityHash) ||
    !Number.isSafeInteger(d.points) || d.points < 0 || !Number.isFinite(Date.parse(d.occurredAt)) ||
    (d.proofEventId === null && (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(d.cashOperationId ?? "") || !/^[a-f0-9]{64}$/.test(d.cashRequestHash ?? ""))) ||
    (d.branch === "ORDINARY_CONSUME_ONLY" && (!Number.isSafeInteger(d.rewardId) || !d.ownerId || !d.bindingReference || !d.points))) return fail("ORDINARY_REFERRAL_DECISION_INVALID");
  return d;
}
async function event(tx: RewardBusinessTx, row: Shipment, key: string, action: string, at: Date, actorId: number | null, metadata: Record<string, unknown>) {
  const r = one((await tx.execute(sql`INSERT INTO shipment_status_events("shipmentId","userId","previousStatus",status,source,"actorUserId",action,"dedupeKey","shipmentRevision","createdAt",metadata) VALUES(${row.id},${row.userId},${row.status},${row.status},'referral_reward',${actorId},${action},${key},${row.revision},${at},${JSON.stringify(metadata)}::json) RETURNING id,"shipmentId","userId",action,"dedupeKey",metadata`)).rows);
  if (!Number.isSafeInteger(Number(r.id)) || Number(r.shipmentId) !== row.id || Number(r.userId) !== row.userId || r.action !== action || r.dedupeKey !== key || pointsHash(referralRewardConfig(r.metadata)) !== pointsHash(metadata)) fail("ORDINARY_REFERRAL_EVENT_READBACK_REQUIRED");
  return Number(r.id);
}
/** Only canonical first paid + new original APPROVED writers call this under their shipment lock.
 * B qualification is checked BEFORE financial gates, so B OFF or zero points never falls back.
 * All SQL, cap reservation, receipt and B service execute in the supplied parent transaction. */
export async function captureShipmentReferralRewardPayment(tx: RewardBusinessTx, row: Shipment, input: OriginalReferralPayment) {
  if (input.kind === "CASH_FULL") await readFullCashOriginalHookAuthority(tx, row, input);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(170725,1)`);
  const customer = (await tx.execute(sql`SELECT "referrerId" FROM users WHERE id=${row.userId} FOR SHARE`)).rows[0];
  const ownerId = customer?.referrerId ? Number(customer.referrerId) : null;
  const cashIdentity = input.kind === "CASH_FULL" ? { cashOperationId: input.cashOperationId, cashRequestHash: input.cashRequestHash } : {};
  const identityHash = pointsHash({ shipmentId: row.id, customerId: row.userId, ownerId, paymentId: input.paymentId, proofEventId: input.proofEventId, occurredAt: iso(input.occurredAt), actorId: input.actorId, ...cashIdentity });
  const prior = await decision(tx, row);
  if (prior) { if (prior.identityHash !== identityHash) return fail("REFERRAL_REWARD_ORIGIN_IDENTITY_MISMATCH"); return { state: "REPLAYED" as const, decision: prior }; }
  const p = one((await tx.execute(sql`SELECT * FROM payments WHERE id=${input.paymentId} AND "relatedId"=${row.id} AND "relatedType"='shipment' FOR UPDATE`)).rows);
  if (input.originalReceipt !== "CONFIRMED" || Number(p.userId) !== row.userId || p.status !== "paid" || !p.paymentDate || iso(p.paymentDate) !== iso(input.occurredAt) || exactRewardMoneyCents(p.refundAmount ?? "0") !== 0) fail("REWARD_ORIGINAL_CONFIRMED_RECEIPT_REQUIRED");
  if (input.kind !== "CASH_FULL") {
  if (!Number.isSafeInteger(input.proofEventId) || input.proofEventId < 1) fail("REWARD_ORIGINAL_CONFIRMED_RECEIPT_REQUIRED");
  const proof = one((await tx.execute(sql`SELECT * FROM payment_proof_events WHERE id=${input.proofEventId} AND "shipmentId"=${row.id} FOR SHARE`)).rows);
  if (proof.eventType !== "APPROVED" || proof.actorUserId !== input.actorId || !proof.operationKey || typeof proof.requestHash !== "string" || !/^[a-f0-9]{64}$/.test(proof.requestHash) || iso(proof.createdAt) !== iso(input.occurredAt)) fail("REWARD_ORIGINAL_APPROVED_PROOF_REQUIRED");
  if (input.actorId === null) {
    const gateway = p.paymentGateway, trade = gateway === "ecpay" ? p.ecpayTradeNo : gateway === "newebpay" ? p.newebpayTradeNo : gateway === "sinopac" ? p.sinopacPayToken : null;
    if (!trade || !["ecpay", "newebpay", "sinopac"].includes(String(gateway)) || proof.operationKey !== `service:provider_paid:${p.id}` || proof.requestHash !== proofPayloadHash({ type: "APPROVED", paymentId: Number(p.id), evidence: { kind: "verified_provider", providerTradeNo: trade, amount: unitsDecimal(BigInt(exactRewardMoneyCents(p.amount)), 2) } })) fail("REWARD_ORIGINAL_PROVIDER_SYSTEM_RECEIPT_REQUIRED");
  } else if (!Number.isSafeInteger(input.actorId) || input.actorId < 1) fail("REWARD_ORIGINAL_APPROVED_ACTOR_REQUIRED");
  }
  const dailySelfSource = await (await import("./piggyCoinsDailySettlement")).captureDailySelfPaymentTx(tx, row, input);
  const dailyBasis = dailySelfSource.state === "CONFIRMED" ? (await import("./piggyCoinsDailyMath")).readDailyPaidMain(row) : null;
  const split = dailyBasis ? { mainShippingMoneyCents: dailyBasis.paidMainCents, excludedMoneyCents: dailyBasis.excludedCents, totalMoneyCents: dailyBasis.originalTotalCents-dailyBasis.offsetsCents, grossMainShippingMoneyCents: dailyBasis.paidMainCents+dailyBasis.offsetsCents } : readShipmentRewardSplit(row);
  if (split && exactRewardMoneyCents(p.amount) !== split.totalMoneyCents + exactRewardMoneyCents(row.paymentSurcharge ?? "0")) fail("REWARD_ORIGINAL_CONFIRMED_RECEIPT_REQUIRED");
  // Exclusive COIN_V1 relation branch AFTER original receipt verification, BEFORE legacy B/ordinary.
  // New coin binding is immutable and never created for an existing legacy relation/history.
  if (split && split.mainShippingMoneyCents > 0 && await capturePiggyCoinReferralPaymentTx(tx, row, input, identityHash)) {
    const d: Decision = { version: 1, branch: "COIN_V1", identityHash, ownerId, customerId: row.userId, paymentId: input.paymentId, proofEventId: input.proofEventId, ...cashIdentity, occurredAt: iso(input.occurredAt), splitHash: pointsHash(split), configHash: pointsHash({unit:"COIN_V1"}), bindingReference: `COIN_V1:${row.userId}`, points: 0, rewardId: null, sourceId: null };
    await event(tx, row, referralRewardDecisionKey, "REFERRAL_REWARD_DECIDED", input.occurredAt, input.actorId, { ...d });
    return { state: "DECIDED" as const, decision: d };
  }
  const policy = await readOrdinaryReferralPolicy(tx);
  const d: Decision = { version: 1, branch: "NONE", identityHash, ownerId, customerId: row.userId, paymentId: input.paymentId, proofEventId: input.proofEventId, ...cashIdentity, occurredAt: iso(input.occurredAt), splitHash: pointsHash(split), configHash: pointsHash(policy), bindingReference: null, points: 0, rewardId: null, sourceId: null };
  if (ownerId && ownerId !== row.userId && split && policy.policyStartsAt && d.occurredAt >= policy.policyStartsAt) {
    const binding = await readQualifiedRewardReferralBinding(tx, row.userId, ownerId, d.occurredAt, policy.policyStartsAt);
    if (binding) {
      d.branch = "B"; d.bindingReference = binding.evidenceReference;
      const result = await captureShipmentAgentRewardPayment(tx, row, input);
      if (result.state === "CAPTURED_PENDING") { d.sourceId = result.source.id; d.points = result.source.issuedPointQty; }
    } else if (policy.ready && split.mainShippingMoneyCents > 0 && await ordinaryReferralBindingColumnExists(tx)) {
      const raw = (await tx.execute(sql`SELECT "ordinaryReferralBindingSnapshot" AS snapshot FROM users WHERE id=${row.userId} AND "referrerId"=${ownerId} FOR SHARE`)).rows[0];
      const ordinary = qualifiedOrdinaryBinding(raw?.snapshot, ownerId, row.userId, d.occurredAt, policy.policyStartsAt);
      if (ordinary) {
        const month = taipeiReferralMonth(input.occurredAt);
        // Only new ordinary receipt-backed rows count; historical rewards and B are never aliased.
        const usedRow = one((await tx.execute(sql`SELECT COALESCE(SUM(r.points),0) AS used FROM referral_rewards r JOIN shipment_status_events e ON e."shipmentId"=r."relatedShipmentId" AND e."dedupeKey"=${referralRewardDecisionKey} AND e.metadata->>'branch'='ORDINARY_CONSUME_ONLY' AND (e.metadata->>'rewardId')::integer=r.id WHERE r."referrerId"=${ownerId} AND r."rewardType"='shipment' AND r.status IN ('pending','credited') AND r."createdAt">=${month.start} AND r."createdAt"<${month.end}`)).rows);
        const used = Number(exactPointsBalance(usedRow.used));
        if (!Number.isSafeInteger(used) || used < 0) fail("ORDINARY_REFERRAL_EXACT_CAP_REQUIRED");
        d.points = newReferralRewardPoints(reserveOrdinaryPoints(policy.points, policy.cap, used));
        if (d.points) {
          if (BigInt(d.points) * BigInt(100) > BigInt("999999999999")) fail("ORDINARY_REFERRAL_REWARD_NUMERIC_RANGE_REQUIRED");
          const r = one((await tx.execute(sql`INSERT INTO referral_rewards("referrerId","referredId","rewardType",points,"relatedShipmentId",status,"createdAt") VALUES(${ownerId},${row.userId},'shipment',${String(d.points)}::numeric,${row.id},'pending',${input.occurredAt}) RETURNING *`)).rows);
          if (Number(r.referrerId) !== ownerId || Number(r.referredId) !== row.userId || Number(r.relatedShipmentId) !== row.id || r.rewardType !== "shipment" || r.status !== "pending" || exactPointsBalance(r.points) !== exactPointsBalance(String(d.points)) || !Number.isSafeInteger(Number(r.id)) || iso(r.createdAt) !== d.occurredAt) fail("ORDINARY_REFERRAL_PENDING_READBACK_REQUIRED");
          d.branch = "ORDINARY_CONSUME_ONLY"; d.rewardId = Number(r.id); d.bindingReference = ordinary.evidenceReference;
        }
      }
    }
  }
  await event(tx, row, referralRewardDecisionKey, "REFERRAL_REWARD_DECIDED", input.occurredAt, input.actorId, { ...d });
  return { state: d.branch === "ORDINARY_CONSUME_ONLY" ? "CAPTURED_PENDING" as const : "DECIDED" as const, decision: d };
}
async function pending(tx: RewardBusinessTx, row: Shipment, d: Decision) {
  const r = one((await tx.execute(sql`SELECT * FROM referral_rewards WHERE id=${d.rewardId} AND "relatedShipmentId"=${row.id} FOR UPDATE`)).rows);
  if (Number(r.referrerId) !== d.ownerId || Number(r.referredId) !== row.userId || r.rewardType !== "shipment" || iso(r.createdAt) !== d.occurredAt || exactPointsBalance(r.points) !== exactPointsBalance(String(d.points))) fail("ORDINARY_REFERRAL_PENDING_IDENTITY_REQUIRED");
  return r;
}
export async function hasAcceptedOrdinaryReferralReward(tx: RewardBusinessTx, row: Shipment): Promise<boolean> {
  const d = await decision(tx, row); return d?.branch === "ORDINARY_CONSUME_ONLY" || d?.branch === "COIN_V1";
}
/** Maintenance is based on the immutable accepted source, NOT live NEW-operation flags. */
export async function releaseShipmentOrdinaryReferralReward(tx: RewardBusinessTx, row: Shipment, input: { completionEventId: number; actorId: number; at: Date }) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(170725,1)`);
  const d = await decision(tx, row);
  if (d?.branch === "COIN_V1") return awardReferralTx(tx, row, input);
  if (!d || d.branch !== "ORDINARY_CONSUME_ONLY") return { state: "NO_SOURCE" as const };
  const r = await pending(tx, row, d);
  if (r.status === "expired") return { state: "EXPIRED" as const };
  const releaseKey = "ordinary_referral_release_v1";
  const prior = (await tx.execute(sql`SELECT metadata FROM shipment_status_events WHERE "shipmentId"=${row.id} AND "dedupeKey"=${releaseKey} FOR SHARE`)).rows[0];
  if (r.status === "credited") {
    if (!prior || referralRewardConfig(prior.metadata).identityHash !== d.identityHash || !r.creditedAt) fail("ORDINARY_REFERRAL_RELEASE_RECEIPT_REQUIRED");
    return { state: "REPLAYED" as const };
  }
  if (r.status !== "pending" || prior || !row.completedAt || !row.deliveredAt || row.status !== "DELIVERED" || row.completedAt.getTime() !== input.at.getTime() || row.deliveredAt > input.at || row.deliveredAt.toISOString() < d.occurredAt) fail("ORDINARY_REFERRAL_COMPLETION_REQUIRED");
  const completion = one((await tx.execute(sql`SELECT * FROM shipment_status_events WHERE id=${input.completionEventId} AND "shipmentId"=${row.id} FOR SHARE`)).rows);
  if (completion.action !== "CONFIRM_COMPLETE" || completion.source !== "shipment_completion" || Number(completion.userId) !== row.userId || completion.actorUserId !== input.actorId || iso(completion.createdAt) !== iso(input.at) || Number(completion.shipmentRevision) !== row.revision) fail("ORDINARY_REFERRAL_COMPLETION_EVENT_REQUIRED");
  const p = one((await tx.execute(sql`SELECT * FROM payments WHERE id=${d.paymentId} AND "relatedId"=${row.id} AND "relatedType"='shipment' FOR UPDATE`)).rows);
  if (p.status !== "paid" || Number(p.userId) !== row.userId || iso(p.paymentDate) !== d.occurredAt || exactRewardMoneyCents(p.refundAmount ?? "0") !== 0) fail("ORDINARY_REFERRAL_UNREFUNDED_PAYMENT_REQUIRED");
  await tx.execute(sql`INSERT INTO wallets("userId") VALUES(${d.ownerId}) ON CONFLICT("userId") DO NOTHING`);
  const w = one((await tx.execute(sql`SELECT * FROM wallets WHERE "userId"=${d.ownerId} FOR UPDATE`)).rows);
  const delta = newReferralRewardPoints(d.points);
  const expectedUnits = decimalUnits(exactPointsBalance(w.points), 12, 10) + BigInt(delta) * BigInt(1000000000000);
  // numeric(12,2), preserving any original residue rather than rounding it silently.
  if (expectedUnits < BigInt(0) || expectedUnits > BigInt("9999999999990000000000") || expectedUnits % BigInt(10000000000) !== BigInt(0)) fail("ORDINARY_REFERRAL_WALLET_NUMERIC_RANGE_REQUIRED");
  const expected = unitsDecimal(expectedUnits, 12);
  const saved = one((await tx.execute(sql`UPDATE wallets SET points=${expected}::numeric,"updatedAt"=${input.at} WHERE id=${Number(w.id)} AND "userId"=${d.ownerId} AND points=${String(w.points)}::numeric AND balance=${String(w.balance)}::numeric RETURNING *`)).rows);
  if (Number(saved.id) !== Number(w.id) || Number(saved.userId) !== d.ownerId || exactPointsBalance(saved.points) !== expected || exactPointsBalance(saved.balance) !== exactPointsBalance(w.balance)) fail("ORDINARY_REFERRAL_WALLET_READBACK_REQUIRED");
  const ledger = one((await tx.execute(sql`INSERT INTO transactions("walletId",type,amount,"pointsChange","relatedType","relatedId",status,description,"createdAt","updatedAt") VALUES(${Number(w.id)},'POINTS_EARN',0,${delta},'ordinary_referral',${d.rewardId},'COMPLETED','普通推薦服務回饋：僅折運費，不可提現',${input.at},${input.at}) RETURNING *`)).rows);
  if (Number(ledger.walletId) !== Number(w.id) || ledger.type !== "POINTS_EARN" || Number(ledger.amount) !== 0 || Number(ledger.pointsChange) !== delta || ledger.status !== "COMPLETED" || ledger.relatedType !== "ordinary_referral" || Number(ledger.relatedId) !== d.rewardId || !Number.isSafeInteger(Number(ledger.id))) fail("ORDINARY_REFERRAL_LEDGER_READBACK_REQUIRED");
  const credited = one((await tx.execute(sql`UPDATE referral_rewards SET status='credited',"creditedAt"=${input.at} WHERE id=${d.rewardId} AND status='pending' RETURNING *`)).rows);
  if (credited.status !== "credited" || Number(credited.id) !== d.rewardId || iso(credited.creditedAt) !== iso(input.at) || exactPointsBalance(credited.points) !== exactPointsBalance(String(delta))) fail("ORDINARY_REFERRAL_CREDIT_READBACK_REQUIRED");
  await event(tx, row, releaseKey, "ORDINARY_REFERRAL_RELEASED", input.at, input.actorId, { identityHash: d.identityHash, rewardId: d.rewardId, ledgerId: Number(ledger.id), completionEventId: input.completionEventId, points: delta });
  return { state: "RELEASED" as const, points: delta };
}
/** Any successful pre-completion refund (full OR partial) forfeits the flat pending award.
 * UNKNOWN/FAILED never invoke this. No released-wallet clawback or cash mutation is introduced. */
export async function expireShipmentOrdinaryReferralReward(tx: RewardBusinessTx, row: Shipment, input: { evidenceReference: string; at: Date; actorId: number | null }) {
  if (!input.evidenceReference.startsWith("CONFIRMED:")) fail("ORDINARY_REFERRAL_EXPIRE_EVIDENCE_REQUIRED");
  await tx.execute(sql`SELECT pg_advisory_xact_lock(170725,1)`);
  const d = await decision(tx, row);
  if (d?.branch === "COIN_V1") return expirePiggyCoinReferralTx(tx, row.id);
  if (!d || d.branch !== "ORDINARY_CONSUME_ONLY") return { state: "NO_SOURCE" as const };
  const r = await pending(tx, row, d);
  if (r.status === "expired") return { state: "REPLAYED" as const };
  if (r.status !== "pending" || row.completedAt || row.deliveredAt) fail("ORDINARY_REFERRAL_RELEASED_REFUND_NOT_SUPPORTED");
  const expired = one((await tx.execute(sql`UPDATE referral_rewards SET status='expired' WHERE id=${d.rewardId} AND status='pending' RETURNING *`)).rows);
  if (Number(expired.id) !== d.rewardId || expired.status !== "expired" || exactPointsBalance(expired.points) !== exactPointsBalance(String(d.points))) fail("ORDINARY_REFERRAL_EXPIRE_READBACK_REQUIRED");
  await event(tx, row, "ordinary_referral_expired_v1", "ORDINARY_REFERRAL_EXPIRED", input.at, input.actorId, { identityHash: d.identityHash, rewardId: d.rewardId, evidenceReference: input.evidenceReference });
  return { state: "EXPIRED" as const };
}
