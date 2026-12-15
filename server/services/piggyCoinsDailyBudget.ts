import { sql } from "drizzle-orm";
import { coinFail, coinHash, coinInt, coinKey, coinReceiptTx, lockPiggyCoins, type PiggyCoinTx } from "./piggyCoinsFunding";
import { resolveMembershipBenefits } from "./businessMembershipBenefits";
import { DAILY_REWARD_VERSION, dailyBasisMatches, dailyRewards, readDailyPaidMain } from "./piggyCoinsDailyMath";

export async function dailyPolicyTx(tx: PiggyCoinTx, at = new Date()) {
  if (!(await tx.execute(sql`SELECT to_regclass('piggy_coin_policy') AS ready`)).rows[0]?.ready) return null;
  const p = (await tx.execute(sql`SELECT config FROM piggy_coin_policy WHERE id=1 FOR SHARE`)).rows[0];
  const c = p?.config?.dailyRewards;
  if (!c || c.version !== 2 || c.enabled === false || !c.effectiveAt || !Number.isFinite(Date.parse(c.effectiveAt))) return null;
  return at.getTime() >= Date.parse(c.effectiveAt) ? c : null;
}
/** Activation does not reprice old orders. Existing quote remains authoritative after disable. */
export async function dailyShipmentAppliesTx(tx: PiggyCoinTx, row: any, at: Date) {
  if (!(await tx.execute(sql`SELECT to_regclass('piggy_coin_receipts') AS ready`)).rows[0]?.ready) return false;
  const existing = (await tx.execute(sql`SELECT id FROM piggy_coin_receipts WHERE actor_id=${row.userId} AND request_id=${`daily:quote:shipment:${row.id}`} AND operation='daily.quote' FOR SHARE`)).rows[0];
  if (existing) return true;
  const policy = await dailyPolicyTx(tx, at);
  if (!policy) return false;
  if (!row.createdAt || !Number.isFinite(new Date(row.createdAt).getTime())) return coinFail("COIN_DAILY_ORDER_CREATED_AT_REQUIRED");
  return new Date(row.createdAt).getTime() >= Date.parse(policy.effectiveAt);
}
/** Internal only: original pricing writer owns its shipment lock and persists original server pricing
 * before calling. Receipt and source MUST be in that same transaction. No second connection/TX.
 * The per-source 3% ceiling is deliberately conservative; no unbacked global budget or new schema.
 */
export async function reserveDailyShipmentQuoteTx(tx: PiggyCoinTx, row: any, at = new Date()) {
  return reserveQuoteVersionTx(tx,row,at);
}
/** Only canonical pricing/cashier writers: old unused reserve is voided, never deleted/repriced.
 * No public revision procedure. Paid/unknown/provider/fulfilment authority cannot be revised. */
export async function reviseDailyShipmentQuoteTx(tx: PiggyCoinTx, row: any, input: {reason:"SEA_PACKING_QUOTE"|"WAREHOUSE_QUOTE_PUBLISHED"|"CASHIER_COIN_SELECTION"|"CASHIER_COUPON_SELECTION"|"SEA_FUNDING_SELECTION"}, at = new Date()) {
  return reserveQuoteVersionTx(tx,row,at,input.reason);
}
async function quoteHeadTx(tx:PiggyCoinTx,row:any) {
  // The immutable receipt chain is the head authority; never inject mutable bookkeeping
  // into sea funding's originalSnapshotHash / customer fee document.
  return (await tx.execute(sql`SELECT result FROM piggy_coin_receipts WHERE actor_id=${row.userId} AND operation='daily.quote' AND result->'quote'->>'shipmentId'=${String(row.id)} ORDER BY COALESCE((result->'quote'->>'revision')::integer,1) DESC LIMIT 1 FOR SHARE`)).rows[0]?.result;
}
async function assertUnusedQuoteTx(tx:PiggyCoinTx,row:any) {
  if(row.completedAt||row.deliveredAt||row.loadingDate||row.containerDate||row.paymentProof||row.paymentProofUploadedAt||row.transactionId||row.invoiceNumber||row.invoiceDate||row.invoiceStatus||!["PENDING_PAYMENT","PENDING"].includes(row.status)) return coinFail("COIN_DAILY_USED_QUOTE_IMMUTABLE","CONFLICT");
  const used=(await tx.execute(sql`SELECT id::text AS id FROM piggy_coin_receipts WHERE operation='daily.self.source' AND result->'identity'->>'shipmentId'=${String(row.id)} UNION ALL SELECT shipment_id::text FROM piggy_coin_referral_sources WHERE shipment_id=${row.id}`)).rows;
  const paid=(await tx.execute(sql`SELECT * FROM payments WHERE "relatedType"='shipment' AND "relatedId"=${row.id} FOR UPDATE`)).rows;
  const proof=(await tx.execute(sql`SELECT id FROM payment_proof_events WHERE "shipmentId"=${row.id} FOR SHARE`)).rows;
  if(used.length||proof.length||paid.some(p=>p.status!=="pending"||p.paymentDate||Number(p.refundAmount??0)!==0||p.paymentGateway&&p.paymentGateway!=="transfer"||p.ecpayTradeNo||p.newebpayTradeNo||p.sinopacPayToken||p.errorMessage||p.paymentMethod&&p.paymentMethod!=="transfer")) return coinFail("COIN_DAILY_USED_QUOTE_IMMUTABLE","CONFLICT");
  for(const table of ['invoices','bank_transfers']) {
    const ready=(await tx.execute(sql`SELECT to_regclass(${table}) AS ready`)).rows[0]?.ready;
    if(ready) {
      const exists=table==='invoices' ? (await tx.execute(sql`SELECT id FROM invoices WHERE "shipmentId"=${row.id} FOR SHARE`)).rows
        : (await tx.execute(sql`SELECT t.id FROM bank_transfers t JOIN payments p ON p.id=t."paymentId" WHERE p."relatedType"='shipment' AND p."relatedId"=${row.id} FOR SHARE OF t`)).rows;
      if(exists.length) return coinFail("COIN_DAILY_USED_QUOTE_IMMUTABLE","CONFLICT");
    }
  }
}
async function reserveQuoteVersionTx(tx: PiggyCoinTx, row: any, at:Date, revisionReason?:string) {
  const canonical = (await tx.execute(sql`SELECT * FROM shipments WHERE id=${row.id} FOR UPDATE`)).rows[0];
  if (!canonical || Number(canonical.userId) !== row.userId) return coinFail("COIN_DAILY_CANONICAL_QUOTE_BASIS_REQUIRED");
  if (!await dailyShipmentAppliesTx(tx, canonical, at)) return null;
  if (coinHash(readDailyPaidMain(canonical)) !== coinHash(readDailyPaidMain(row))) return coinFail("COIN_DAILY_CANONICAL_QUOTE_BASIS_REQUIRED");
  row = canonical;
  await lockPiggyCoins(tx);
  const prior = await quoteHeadTx(tx,row);
  const basis = readDailyPaidMain(row);
  if(!prior) {
    const paid=(await tx.execute(sql`SELECT id FROM payments WHERE "relatedType"='shipment' AND "relatedId"=${row.id} AND (status<>'pending' OR "paymentDate" IS NOT NULL) FOR SHARE`)).rows;
    const proofs=(await tx.execute(sql`SELECT id FROM payment_proof_events WHERE "shipmentId"=${row.id} FOR SHARE`)).rows;
    if(paid.length||proofs.length) return coinFail("COIN_DAILY_FIRST_RESERVE_MUST_PRECEDE_PAYMENT","CONFLICT");
  }
  if(prior && dailyBasisMatches(prior.quote.basis,basis)) return prior;
  if(prior && !revisionReason) return coinFail("COIN_DAILY_COMMITTED_QUOTE_IMMUTABLE", "CONFLICT");
  if(!await dailyPolicyTx(tx,at)) return coinFail("COIN_DAILY_POLICY_REQUIRED");
  if(basis.budgetMainCents===null) return coinFail("COIN_DAILY_ORIGINAL_QUALIFIED_BUDGET_BASIS_REQUIRED");
  if(prior) {
    await assertUnusedQuoteTx(tx,row);
    if(!["SEA_PACKING_QUOTE","WAREHOUSE_QUOTE_PUBLISHED"].includes(revisionReason!)) {
      const old=prior.quote.basis;
      // A funding selection can reduce rewardMain, never reprice/inflate budgetMain.
      if((old.originalMainCents??old.paidMainCents+old.offsetsCents)!==basis.originalMainCents || old.originalTotalCents!==basis.originalTotalCents || (old.originalExcludedCents??old.excludedCents)!==basis.originalExcludedCents || old.dailyDiscountCents!==basis.dailyDiscountCents || old.budgetMainCents!==undefined&&old.budgetMainCents!==basis.budgetMainCents) return coinFail("COIN_DAILY_FUNDING_BUDGET_BASIS_IMMUTABLE","CONFLICT");
    }
    const used=(await tx.execute(sql`SELECT id FROM piggy_coin_receipts WHERE operation='daily.reserve' AND result->>'basisReceiptId'=${prior.basisReceiptId??''} AND result->>'purpose'='SOCIAL_ACTIVITY' FOR SHARE`)).rows;
    if(used.length) return coinFail("COIN_DAILY_ALLOCATED_BASIS_IMMUTABLE","CONFLICT");
    await coinReceiptTx(tx,row.userId,`daily:void:${prior.reservationId}`,"daily.reserve.void",{reservationId:prior.reservationId,quoteHash:prior.quoteHash,reason:revisionReason},async()=>({reservationId:prior.reservationId,quoteHash:prior.quoteHash,reason:revisionReason,voidedAt:at.toISOString()}));
  }
  const revision=(prior?.quote.revision??(prior?1:0))+1;
  const suffix=revision===1?'':`:v${revision}`;
  const self = prior ? prior.quote.selfBenefit : await resolveMembershipBenefits(tx as any, { ownerId: row.userId, at });
  const binding = (await tx.execute(sql`SELECT * FROM piggy_coin_bindings WHERE customer_id=${row.userId} FOR SHARE`)).rows[0];
  const referrer = prior ? prior.quote.referrerBenefit : binding ? await resolveMembershipBenefits(tx as any, { ownerId: Number(binding.owner_id), at }) : null;
  if(prior && (prior.quote.ownerId!==(binding?Number(binding.owner_id):null) || prior.quote.mode!==(binding?.mode??null))) return coinFail("COIN_DAILY_REFERRAL_QUOTE_IDENTITY_REQUIRED");
  const rewards = dailyRewards({ paidMainCents: basis.paidMainCents, budgetMainCents: basis.budgetMainCents, businessSelf: !!self, businessReferrer: !!referrer, ambassador: binding?.mode === "AMBASSADOR" });
  const maxReferralCoins = binding ? Math.max(...rewards.referralCoins) : 0;
  const costCents = basis.dailyDiscountCents + (rewards.selfCoins + maxReferralCoins) * 10;
  const sourceKey = `shipment:${row.id}${suffix}`;
  const quote = { version: DAILY_REWARD_VERSION, revision, previousQuoteReceiptId:prior?.receiptId??null, revisionReason:revisionReason??"INITIAL_SERVER_QUOTE", shipmentId: row.id, userId: row.userId, at: at.toISOString(), basis, rewards,
    ownerId: binding ? Number(binding.owner_id) : null, mode: binding?.mode ?? null, selfBenefit: self, referrerBenefit: referrer, costCents };
  const basisReceipt = await coinReceiptTx(tx, row.userId, `daily:basis:shipment:${row.id}${suffix}`, "daily.basis", { sourceKey, basis }, async () => ({
    version: DAILY_REWARD_VERSION, sourceKey, capCents: rewards.budgetCapCents, basis, ownerId: row.userId,
  }));
  const reservation = await reserveDailyCostTx(tx, { actorId: row.userId, sourceKey: `quote:${sourceKey}`, basisReceiptId: basisReceipt.receiptId,
    costCents, purpose: "SHIPMENT_QUOTE", snapshot: quote });
  const saved = await coinReceiptTx(tx, row.userId, `daily:quote:shipment:${row.id}${suffix}`, "daily.quote", { quote, reservationId: reservation.receiptId }, async () => ({
    version: DAILY_REWARD_VERSION, quote, reservationId: reservation.receiptId, quoteHash: coinHash(quote), basisReceiptId:basisReceipt.receiptId,
  }));
  return saved;
}
export async function reserveDailyCostTx(tx: PiggyCoinTx, input: { actorId: number; sourceKey: string; basisReceiptId: string; costCents: number; purpose: "SHIPMENT_QUOTE" | "SOCIAL_ACTIVITY"; snapshot: unknown }) {
  await lockPiggyCoins(tx); coinInt(input.costCents); coinKey(input.sourceKey, 100);
  const key = `daily:reserve:${input.sourceKey}`;
  const prior = (await tx.execute(sql`SELECT actor_id,request_id FROM piggy_coin_receipts WHERE operation='daily.reserve' AND result->>'sourceKey'=${input.sourceKey} FOR UPDATE`)).rows;
  if (prior.some(r => Number(r.actor_id) !== input.actorId || r.request_id !== key)) return coinFail("COIN_DAILY_SOURCE_IDENTITY_CONFLICT", "CONFLICT");
  return coinReceiptTx(tx, input.actorId, key, "daily.reserve", input, async () => {
    if(!await dailyPolicyTx(tx)) return coinFail("COIN_DAILY_POLICY_REQUIRED");
    const basis = (await tx.execute(sql`SELECT result FROM piggy_coin_receipts WHERE id=${input.basisReceiptId}::uuid AND operation='daily.basis' FOR SHARE`)).rows[0]?.result;
    if (basis?.version !== DAILY_REWARD_VERSION) return coinFail("COIN_DAILY_BASIS_RECEIPT_REQUIRED");
    if(Number(basis.ownerId)!==input.actorId) return coinFail("COIN_DAILY_BASIS_OWNER_REQUIRED");
    const voided=(await tx.execute(sql`SELECT v.id FROM piggy_coin_receipts v JOIN piggy_coin_receipts r ON r.id::text=v.result->>'reservationId' WHERE v.operation='daily.reserve.void' AND r.operation='daily.reserve' AND r.result->>'basisReceiptId'=${input.basisReceiptId} FOR SHARE OF v,r`)).rows;
    if(voided.length) return coinFail("COIN_DAILY_SUPERSEDED_BASIS_IMMUTABLE","CONFLICT");
    if(input.purpose==="SOCIAL_ACTIVITY") {
      const shipmentId=/^shipment:(\d+)(?::v\d+)?$/.exec(basis.sourceKey??"")?.[1];
      const head=shipmentId?await quoteHeadTx(tx,{id:Number(shipmentId),userId:input.actorId}):null;
      if(!head||head.basisReceiptId!==input.basisReceiptId) return coinFail("COIN_DAILY_CURRENT_BASIS_REQUIRED","CONFLICT");
    }
    const used = (await tx.execute(sql`SELECT COALESCE(SUM((result->>'costCents')::bigint),0)::text AS n FROM piggy_coin_receipts WHERE operation='daily.reserve' AND result->>'basisReceiptId'=${input.basisReceiptId} AND NOT EXISTS(SELECT 1 FROM piggy_coin_receipts v WHERE v.operation='daily.reserve.void' AND v.result->>'reservationId'=piggy_coin_receipts.id::text)`)).rows[0];
    if (BigInt(used.n) + BigInt(input.costCents) > BigInt(basis.capCents)) return coinFail("COIN_DAILY_BUDGET_EXCEEDED");
    return { version: DAILY_REWARD_VERSION, ...input, usedCents: Number(BigInt(used.n) + BigInt(input.costCents)), capCents: basis.capCents };
  });
}
export async function readDailyQuoteTx(tx: PiggyCoinTx, row: any) {
  const canonical=(await tx.execute(sql`SELECT * FROM shipments WHERE id=${row.id} AND "userId"=${row.userId} FOR SHARE`)).rows[0];
  if(!canonical) return coinFail("COIN_DAILY_CANONICAL_ORDER_REQUIRED");
  const saved = await quoteHeadTx(tx,canonical);
  if (!saved || saved.version !== DAILY_REWARD_VERSION || saved.quoteHash !== coinHash(saved.quote)) return coinFail("COIN_DAILY_PRECOMMIT_QUOTE_REQUIRED");
  const reserve = (await tx.execute(sql`SELECT result FROM piggy_coin_receipts WHERE id=${saved.reservationId}::uuid AND operation='daily.reserve' FOR SHARE`)).rows[0]?.result;
  if (!reserve || reserve.sourceKey !== `quote:shipment:${row.id}${(saved.quote.revision??1)===1?"":`:v${saved.quote.revision}`}` || reserve.costCents !== saved.quote.costCents || coinHash(reserve.snapshot) !== saved.quoteHash) return coinFail("COIN_DAILY_RESERVATION_REQUIRED");
  const voided=(await tx.execute(sql`SELECT id FROM piggy_coin_receipts WHERE operation='daily.reserve.void' AND result->>'reservationId'=${saved.reservationId} FOR SHARE`)).rows[0];
  if(voided) return coinFail("COIN_DAILY_RESERVATION_VOIDED","CONFLICT");
  if (!dailyBasisMatches(saved.quote.basis,readDailyPaidMain(canonical))) return coinFail("COIN_DAILY_QUOTE_BASIS_CHANGED", "CONFLICT");
  return saved;
}
/** Server/admin allocation only, before activity is offered/accepted. Reserves ALL periods, not just first grant.
 * This does not touch newcomer coupons, ambassador launch, old activity promises, or coin redemption.
 */
export async function reserveDailyActivityTx(tx: PiggyCoinTx, input: { userId: number; activityId: string; commitmentKey: string; basisReceiptId: string; coins: number; periods: number; activitySnapshot?: any }) {
  coinKey(input.commitmentKey, 60); coinInt(input.coins, 1); coinInt(input.periods, 1);
  if (input.activityId === "ambassador_launch") return coinFail("COIN_AMBASSADOR_LAUNCH_INDEPENDENT");
  if (input.periods > 12) return coinFail("COIN_DAILY_ACTIVITY_PERIODS_INVALID");
  const basis = (await tx.execute(sql`SELECT result FROM piggy_coin_receipts WHERE id=${input.basisReceiptId}::uuid AND operation='daily.basis' FOR SHARE`)).rows[0]?.result;
  const shipmentId = /^shipment:(\d+)(?::v\d+)?$/.exec(basis?.sourceKey ?? "")?.[1];
  const paidSource = shipmentId ? (await tx.execute(sql`SELECT result FROM piggy_coin_receipts WHERE operation='daily.self.source' AND request_id=${`daily:self:source:${shipmentId}`} FOR SHARE`)).rows[0]?.result : null;
  if (!paidSource) return coinFail("COIN_DAILY_ACTIVITY_PAID_BASIS_REQUIRED");
  const current=(await tx.execute(sql`SELECT * FROM shipments WHERE id=${Number(shipmentId)} FOR SHARE`)).rows[0];
  const head=await readDailyQuoteTx(tx,current);
  if(head.basisReceiptId!==input.basisReceiptId || paidSource.identity.quoteHash!==head.quoteHash || Number(basis.ownerId)!==input.userId) return coinFail("COIN_DAILY_ACTIVITY_OWNED_CURRENT_BASIS_REQUIRED");
  const completed = (await tx.execute(sql`SELECT r.id FROM piggy_coin_receipts r JOIN payments p ON p.id=${Number(paidSource.identity.paymentId)} AND p.status='paid' AND COALESCE(p."refundAmount",0)=0 JOIN shipments s ON s.id=p."relatedId" AND p."relatedType"='shipment' AND s.status='DELIVERED' AND s."completedAt" IS NOT NULL WHERE r.operation='daily.self.release' AND r.request_id=${`daily:self:release:${shipmentId}`} FOR SHARE OF r,p,s`)).rows[0];
  if (!completed) return coinFail("COIN_DAILY_ACTIVITY_COMPLETED_BASIS_REQUIRED");
  return reserveDailyCostTx(tx, { actorId: input.userId, sourceKey: `activity:${input.commitmentKey}`, basisReceiptId: input.basisReceiptId,
    costCents: coinInt(input.coins * input.periods * 10), purpose: "SOCIAL_ACTIVITY", snapshot: input });
}
export async function requireDailyActivityReservationTx(tx: PiggyCoinTx, userId: number, commitmentKey: string, activityId: string, coins: number, periods: number) {
  const r = (await tx.execute(sql`SELECT id,result FROM piggy_coin_receipts WHERE actor_id=${userId} AND request_id=${`daily:reserve:activity:${commitmentKey}`} AND operation='daily.reserve' FOR UPDATE`)).rows[0];
  const s = r?.result?.snapshot;
  if (!s || s.userId !== userId || s.activityId !== activityId || s.coins !== coins || s.periods !== periods || r.result.costCents !== coins * periods * 10) return coinFail("COIN_DAILY_ACTIVITY_PRECOMMIT_REQUIRED");
  const used = (await tx.execute(sql`SELECT id FROM piggy_coin_submissions WHERE details->>'dailyReservationId'=${r.id} FOR SHARE`)).rows[0];
  if (used) return coinFail("COIN_DAILY_ACTIVITY_RESERVATION_ALREADY_USED", "CONFLICT");
  return r.id as string;
}
