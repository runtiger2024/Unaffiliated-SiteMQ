import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import type { TrustedRewardEvents, TrustedPaymentEvent, TrustedDeliveryEvent, TrustedRefundEvent, TrustedReferralBindingEvidence } from "../../shared/agentRewards";
import { qualifiedReferralPayment } from "./rewardReferralEligibility";
type DB = NodePgDatabase<any>;
type Transaction = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Fact = { eventId: string; orderKey: string; occurredAt: string; kind: "MAIN_SHIPPING_CONFIRMED"; customerId: number; paidMainShippingMoneyCents: number; subscriptionEvidenceReliable: boolean; evidenceReference: string; bindingEvidence?: TrustedReferralBindingEvidence } | (TrustedDeliveryEvent & { evidenceReference: string }) | (TrustedRefundEvent & { evidenceReference: string });
function fail(message: string): never { throw new TRPCError({ code: "PRECONDITION_FAILED", message }); }
function parse<T>(v: unknown): T { return (typeof v === "string" ? JSON.parse(v) : v) as T; }
function iso(v: unknown): string { const d = v instanceof Date ? v : new Date(String(v)); if (!Number.isFinite(d.getTime())) fail("可信事件時間無效"); return d.toISOString(); }
function amount(v: number) { if (!Number.isSafeInteger(v) || v < 0) fail("可信事件缺精確moneyCents"); }
/** INTERNAL ONLY. Integrator calls inside the existing trusted payment/delivery/refund TX
 * after all original authorizations/CAS/full payment validation, never from member/admin form.
 * This does not calculate from legacy real amounts or assume transactions.updatedAt=paidAt.
 * Existing original operation receipt/evidenceReference is required and written atomically. */
export async function appendTrustedAgentRewardFact(tx: Transaction, fact: Fact): Promise<void> {
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(fact.eventId) || !/^[A-Za-z0-9_-]{1,160}$/.test(fact.orderKey) || !fact.evidenceReference || !/T.*Z$/.test(fact.occurredAt) || !Number.isFinite(Date.parse(fact.occurredAt))) fail("可信原始交易事件缺證據");
  if (fact.kind === "MAIN_SHIPPING_CONFIRMED") { amount(fact.paidMainShippingMoneyCents); if (!Number.isSafeInteger(fact.customerId) || fact.customerId < 1) fail("核款客戶未知"); }
  if (fact.kind === "MAIN_SHIPPING_REFUNDED") amount(fact.cumulativeRefundedMainShippingMoneyCents);
  if (fact.kind === "MAIN_SHIPPING_CONFIRMED") {
    const b = fact.bindingEvidence;
    if (!b || b.customerId !== fact.customerId || !Number.isSafeInteger(b.ownerId) || b.ownerId < 1 || b.ownerId === b.customerId || !b.relationKey || !qualifiedReferralPayment({
      ...fact, occurredAt: b.referredAt, directInvitation: { ownerId: b.ownerId, customerId: fact.customerId, relationKey: b.relationKey,
        customerKey: "internal", customerMask: "internal", transactionMask: "internal", bindingEvidence: b },
    }, [b.eligiblePeriod], b.referredAt)) fail("缺原推薦星星老闆有效期間證據，不保存新核款回饋事件");
  }
  const result = await tx.execute(sql`INSERT INTO agent_reward_trusted_events (event_id, order_key, kind, occurred_at, evidence_reference, dto) VALUES (${fact.eventId}, ${fact.orderKey}, ${fact.kind}, ${fact.occurredAt}::timestamptz, ${fact.evidenceReference}, ${JSON.stringify(fact)}::jsonb) RETURNING event_id`);
  if (result.rows.length !== 1 || result.rows[0].event_id !== fact.eventId) fail("可信事件未確實保存");
}
export const agentRewardOrderRelationKey = (relationKey: string, orderKey: string) => createHash("sha256").update(JSON.stringify([relationKey, orderKey])).digest("hex");
/** Only an original binding already resolved from the immutable new table may make a per-order
 * link. The legacy 3-argument call fails closed; it never infers binding time from payment. */
export async function bindDirectAgentRewardInvitation(tx: Transaction, customerId: number, orderKey: string, binding?: TrustedReferralBindingEvidence): Promise<void> {
  if (!binding || binding.customerId !== customerId || !binding.relationKey || !/^[A-Za-z0-9_-]{1,160}$/.test(orderKey)) fail("缺新用戶原推薦時間與當時星星老闆有效期間證據，不可於核款時補造推薦");
  const linkRelationKey = agentRewardOrderRelationKey(binding.relationKey, orderKey);
  const existing = (await tx.execute(sql`SELECT owner_id,customer_id,relation_key FROM agent_reward_invitation_links WHERE order_key=${orderKey} FOR SHARE`)).rows[0];
  if (existing) {
    if (Number(existing.owner_id)!==binding.ownerId || Number(existing.customer_id)!==customerId || existing.relation_key!==linkRelationKey) fail("原推薦關係不符");
    return;
  }
  const prior = (await tx.execute(sql`SELECT customer_key FROM agent_reward_invitation_links WHERE owner_id=${binding.ownerId} AND customer_id=${customerId} ORDER BY order_key LIMIT 1 FOR SHARE`)).rows[0];
  const opaque=prior ? String(prior.customer_key) : randomUUID();
  const result=await tx.execute(sql`INSERT INTO agent_reward_invitation_links(order_key,owner_id,customer_id,customer_key,customer_mask,transaction_mask,relation_key) VALUES(${orderKey},${binding.ownerId},${customerId},${opaque},${`客戶-${opaque.slice(0,6)}***`},${`交易-${createHash("sha256").update(orderKey).digest("hex").slice(0,8)}***`},${linkRelationKey}) RETURNING order_key`);
  if(result.rows.length!==1)fail("原推薦單層關係未保存");
}
/** Reads local authoritative persisted facts only; absent tables/facts reject, never legacy
 * backfill, date guessing, network, event-money payloads or fake earning records. */
export function createPostgresTrustedAgentRewardEvents(getDatabase: () => Promise<DB | null>): TrustedRewardEvents {
  async function read<T>(eventId: string, kind: Fact["kind"], work: (fact: Fact, tx: Transaction) => Promise<T>): Promise<T> { const db = await getDatabase(); if (!db) fail("可信交易事件store未配置"); return db.transaction(async tx => { const row = (await tx.execute(sql`SELECT dto, occurred_at, evidence_reference FROM agent_reward_trusted_events WHERE event_id = ${eventId} AND kind = ${kind} FOR SHARE`)).rows[0] as Record<string, unknown> | undefined; if (!row || !row.evidence_reference) fail("沒有本政策可信原始事件，禁止補造歷史入帳"); const fact = parse<Fact>(row.dto); if (fact.eventId !== eventId || fact.kind !== kind || iso(row.occurred_at) !== fact.occurredAt || fact.evidenceReference !== row.evidence_reference) fail("可信事件證據不符"); return work(fact, tx); }); }
  return {
    async payment(eventId): Promise<TrustedPaymentEvent> { return read(eventId, "MAIN_SHIPPING_CONFIRMED", async (raw, tx) => { if (raw.kind !== "MAIN_SHIPPING_CONFIRMED") fail("核款事件不符"); amount(raw.paidMainShippingMoneyCents); const r = (await tx.execute(sql`SELECT owner_id, customer_id, customer_key, customer_mask, transaction_mask, relation_key FROM agent_reward_invitation_links WHERE order_key = ${raw.orderKey} AND customer_id = ${raw.customerId} FOR SHARE`)).rows[0] as Record<string, unknown> | undefined; if (!r) fail("缺已固定的本人直推關係"); if (raw.bindingEvidence && (raw.bindingEvidence.ownerId !== Number(r.owner_id) || raw.bindingEvidence.customerId !== Number(r.customer_id) || agentRewardOrderRelationKey(raw.bindingEvidence.relationKey,raw.orderKey) !== r.relation_key)) fail("原推薦binding與單層交易證據不符"); return { eventId: raw.eventId, orderKey: raw.orderKey, occurredAt: raw.occurredAt, kind: "MAIN_SHIPPING_CONFIRMED", paidMainShippingMoneyCents: raw.paidMainShippingMoneyCents, subscriptionEvidenceReliable: raw.subscriptionEvidenceReliable === true, directInvitation: { ownerId: Number(r.owner_id), customerId: Number(r.customer_id), customerKey: String(r.customer_key), customerMask: String(r.customer_mask), transactionMask: String(r.transaction_mask), relationKey: raw.bindingEvidence?.relationKey ?? String(r.relation_key), ...(raw.bindingEvidence === undefined ? {} : { bindingEvidence: raw.bindingEvidence }) } }; }); },
    async delivery(eventId): Promise<TrustedDeliveryEvent> { return read(eventId, "DELIVERED", async raw => { if (raw.kind !== "DELIVERED") fail("配送事件不符"); return { eventId: raw.eventId, orderKey: raw.orderKey, occurredAt: raw.occurredAt, kind: "DELIVERED" }; }); },
    async refund(eventId): Promise<TrustedRefundEvent> { return read(eventId, "MAIN_SHIPPING_REFUNDED", async raw => { if (raw.kind !== "MAIN_SHIPPING_REFUNDED") fail("退款事件不符"); amount(raw.cumulativeRefundedMainShippingMoneyCents); return { eventId: raw.eventId, orderKey: raw.orderKey, occurredAt: raw.occurredAt, kind: "MAIN_SHIPPING_REFUNDED", cumulativeRefundedMainShippingMoneyCents: raw.cumulativeRefundedMainShippingMoneyCents }; }); },
    async assertConsume(orderKey, ownerId, pointQty) { const db = await getDatabase(); if (!db) fail("運費折抵授權store未配置"); const r = (await db.execute(sql`SELECT owner_id, point_qty FROM agent_reward_shipping_authorizations WHERE order_key = ${orderKey}`)).rows[0] as Record<string, unknown> | undefined; if (!r || Number(r.owner_id) !== ownerId || Number(r.point_qty) !== pointQty) fail("未在可信運費交易中授權此來源折抵，禁止任意花點"); },
  };
}
/** INTERNAL ONLY. Same trusted shipping-order TX; no REST/user command authorizes it. */
export async function authorizeAgentRewardShippingConsumption(tx: Transaction, orderKey: string, ownerId: number, pointQty: number): Promise<void> { amount(pointQty); if (!pointQty || !Number.isSafeInteger(ownerId) || ownerId < 1) fail("折抵單位無效"); const result = await tx.execute(sql`INSERT INTO agent_reward_shipping_authorizations(order_key, owner_id, point_qty) VALUES (${orderKey}, ${ownerId}, ${pointQty}) RETURNING order_key`); if (result.rows.length !== 1) fail("折抵未保存"); }
