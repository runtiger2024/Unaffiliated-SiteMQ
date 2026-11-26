import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { TRPCError } from "@trpc/server";
import { createHash, randomUUID } from "node:crypto";
import type { TrustedRewardEvents, TrustedPaymentEvent, TrustedDeliveryEvent, TrustedRefundEvent } from "../../shared/agentRewards";
type DB = NodePgDatabase<any>;
type Transaction = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Fact = { eventId: string; orderKey: string; occurredAt: string; kind: "MAIN_SHIPPING_CONFIRMED"; customerId: number; paidMainShippingMoneyCents: number; subscriptionEvidenceReliable: boolean; evidenceReference: string } | (TrustedDeliveryEvent & { evidenceReference: string }) | (TrustedRefundEvent & { evidenceReference: string });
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
  const result = await tx.execute(sql`INSERT INTO agent_reward_trusted_events (event_id, order_key, kind, occurred_at, evidence_reference, dto) VALUES (${fact.eventId}, ${fact.orderKey}, ${fact.kind}, ${fact.occurredAt}::timestamptz, ${fact.evidenceReference}, ${JSON.stringify(fact)}::jsonb) RETURNING event_id`);
  if (result.rows.length !== 1 || result.rows[0].event_id !== fact.eventId) fail("可信事件未確實保存");
}
/** INTERNAL ONLY. Bind first authoritative direct invitation at payment processing. Immutable,
 * tied to server-resolved users.referrerId; current user edits never rewrite prior ownership.
 * Does not call legacy referral credit or change any wallet. */
export async function bindDirectAgentRewardInvitation(tx: Transaction, customerId: number, orderKey: string): Promise<void> {
  if (!Number.isSafeInteger(customerId) || customerId < 1 || !/^[A-Za-z0-9_-]{1,160}$/.test(orderKey)) fail("直推交易識別無效");
  const existing = await tx.execute(sql`SELECT order_key FROM agent_reward_invitation_links WHERE order_key = ${orderKey} FOR SHARE`);
  if (existing.rows.length) return;
  const user = (await tx.execute(sql`SELECT id, "referrerId" FROM users WHERE id = ${customerId} FOR SHARE`)).rows[0] as { id: number; referrerId: number | null } | undefined;
  if (!user || !Number.isSafeInteger(user.referrerId) || !user.referrerId || user.referrerId === customerId) fail("無可信單層直推，不產生代理回饋");
  const owner = (await tx.execute(sql`SELECT id FROM users WHERE id = ${user.referrerId} FOR SHARE`)).rows[0]; if (!owner) fail("直推代理不存在");
  const priorCustomer = (await tx.execute(sql`SELECT customer_key, customer_mask FROM agent_reward_invitation_links WHERE owner_id = ${user.referrerId} AND customer_id = ${customerId} ORDER BY order_key LIMIT 1 FOR SHARE`)).rows[0] as { customer_key: string; customer_mask: string } | undefined;
  const opaque = priorCustomer?.customer_key ?? randomUUID();
  const result = await tx.execute(sql`INSERT INTO agent_reward_invitation_links (order_key, owner_id, customer_id, customer_key, customer_mask, transaction_mask, relation_key) VALUES (${orderKey}, ${user.referrerId}, ${customerId}, ${opaque}, ${`客戶-${opaque.slice(0, 6)}***`}, ${`交易-${createHash("sha256").update(orderKey).digest("hex").slice(0, 8)}***`}, ${randomUUID()}) RETURNING order_key`);
  if (result.rows.length !== 1) fail("直推關係未確實保存");
}
/** Reads local authoritative persisted facts only; absent tables/facts reject, never legacy
 * backfill, date guessing, network, event-money payloads or fake earning records. */
export function createPostgresTrustedAgentRewardEvents(getDatabase: () => Promise<DB | null>): TrustedRewardEvents {
  async function read<T>(eventId: string, kind: Fact["kind"], work: (fact: Fact, tx: Transaction) => Promise<T>): Promise<T> { const db = await getDatabase(); if (!db) fail("可信交易事件store未配置"); return db.transaction(async tx => { const row = (await tx.execute(sql`SELECT dto, occurred_at, evidence_reference FROM agent_reward_trusted_events WHERE event_id = ${eventId} AND kind = ${kind} FOR SHARE`)).rows[0] as Record<string, unknown> | undefined; if (!row || !row.evidence_reference) fail("沒有本政策可信原始事件，禁止補造歷史入帳"); const fact = parse<Fact>(row.dto); if (fact.eventId !== eventId || fact.kind !== kind || iso(row.occurred_at) !== fact.occurredAt || fact.evidenceReference !== row.evidence_reference) fail("可信事件證據不符"); return work(fact, tx); }); }
  return {
    async payment(eventId): Promise<TrustedPaymentEvent> { return read(eventId, "MAIN_SHIPPING_CONFIRMED", async (raw, tx) => { if (raw.kind !== "MAIN_SHIPPING_CONFIRMED") fail("核款事件不符"); amount(raw.paidMainShippingMoneyCents); const r = (await tx.execute(sql`SELECT owner_id, customer_id, customer_key, customer_mask, transaction_mask, relation_key FROM agent_reward_invitation_links WHERE order_key = ${raw.orderKey} AND customer_id = ${raw.customerId} FOR SHARE`)).rows[0] as Record<string, unknown> | undefined; if (!r) fail("缺已固定的本人直推關係"); return { eventId: raw.eventId, orderKey: raw.orderKey, occurredAt: raw.occurredAt, kind: "MAIN_SHIPPING_CONFIRMED", paidMainShippingMoneyCents: raw.paidMainShippingMoneyCents, subscriptionEvidenceReliable: raw.subscriptionEvidenceReliable === true, directInvitation: { ownerId: Number(r.owner_id), customerId: Number(r.customer_id), customerKey: String(r.customer_key), customerMask: String(r.customer_mask), transactionMask: String(r.transaction_mask), relationKey: String(r.relation_key) } }; }); },
    async delivery(eventId): Promise<TrustedDeliveryEvent> { return read(eventId, "DELIVERED", async raw => { if (raw.kind !== "DELIVERED") fail("配送事件不符"); return { eventId: raw.eventId, orderKey: raw.orderKey, occurredAt: raw.occurredAt, kind: "DELIVERED" }; }); },
    async refund(eventId): Promise<TrustedRefundEvent> { return read(eventId, "MAIN_SHIPPING_REFUNDED", async raw => { if (raw.kind !== "MAIN_SHIPPING_REFUNDED") fail("退款事件不符"); amount(raw.cumulativeRefundedMainShippingMoneyCents); return { eventId: raw.eventId, orderKey: raw.orderKey, occurredAt: raw.occurredAt, kind: "MAIN_SHIPPING_REFUNDED", cumulativeRefundedMainShippingMoneyCents: raw.cumulativeRefundedMainShippingMoneyCents }; }); },
    async assertConsume(orderKey, ownerId, pointQty) { const db = await getDatabase(); if (!db) fail("運費折抵授權store未配置"); const r = (await db.execute(sql`SELECT owner_id, point_qty FROM agent_reward_shipping_authorizations WHERE order_key = ${orderKey}`)).rows[0] as Record<string, unknown> | undefined; if (!r || Number(r.owner_id) !== ownerId || Number(r.point_qty) !== pointQty) fail("未在可信運費交易中授權此來源折抵，禁止任意花點"); },
  };
}
/** INTERNAL ONLY. Same trusted shipping-order TX; no REST/user command authorizes it. */
export async function authorizeAgentRewardShippingConsumption(tx: Transaction, orderKey: string, ownerId: number, pointQty: number): Promise<void> { amount(pointQty); if (!pointQty || !Number.isSafeInteger(ownerId) || ownerId < 1) fail("折抵單位無效"); const result = await tx.execute(sql`INSERT INTO agent_reward_shipping_authorizations(order_key, owner_id, point_qty) VALUES (${orderKey}, ${ownerId}, ${pointQty}) RETURNING order_key`); if (result.rows.length !== 1) fail("折抵未保存"); }
