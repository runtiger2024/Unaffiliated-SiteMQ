import { TRPCError } from "@trpc/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { payments, paymentProofEvents, systemSettings, users, type Shipment } from "../../drizzle/schema";
import { decimalUnits, unitsDecimal } from "../../shared/mallV397Pricing";
import { rewardConfigSchema, type RewardSource } from "../../shared/agentRewards";
import { createAgentRewardsService } from "./agentRewards";
import { createPostgresAgentRewardsStore, validateRewardSource } from "./agentRewardsStore";
import { appendTrustedAgentRewardFact, bindDirectAgentRewardInvitation, createPostgresTrustedAgentRewardEvents, authorizeAgentRewardShippingConsumption } from "./agentRewardsEvents";
import { readQualifiedRewardReferralBinding } from "./rewardReferralBinding";
import { pointsHash, pointsObject, savedPointsSnapshot, validatePointsConfig } from "./shipmentPointsMath";
import { assertAgentRewardRedemptionPolicy } from "./agentRewardRedemptionPolicy";
import { readFullCashOriginalHookAuthority, type FullCashOriginalHookPayment, type OriginalPaidHookPayment } from "./cashFundingHooks";

type DB = NodePgDatabase<any>;
export type RewardBusinessTx = Parameters<Parameters<DB["transaction"]>[0]>[0];
const fail = (message: string): never => { throw new TRPCError({ code: "PRECONDITION_FAILED", message }); };
const parse = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
const int = (n: number): number => { if (!Number.isSafeInteger(n) || n < 0) fail("REWARD_EXACT_UNITS_REQUIRED"); return n; };
export const shipmentRewardOrderKey = (id: number) => `shipment_${int(id)}`;
export function exactRewardMoneyCents(value: unknown): number {
  if (typeof value !== "number" && typeof value !== "string") return fail("REWARD_EXACT_MONEY_REQUIRED");
  const n = decimalUnits(String(value), 2, 12);
  if (n < BigInt(0) || n > BigInt(Number.MAX_SAFE_INTEGER)) return fail("REWARD_EXACT_MONEY_REQUIRED");
  return Number(n);
}
/** Source-only authoritative pricing snapshot. Never derives main freight from totalCost minus
 * a guessed surcharge, fee name or client payload. Aggregate rounding must reconcile exactly. */
export function makeShipmentRewardSplit(input: { mainBeforeDiscount: number; discountRate: number; totalCost: number; excludedBeforeDiscount: number; additionalServicesCost: number }) {
  try {
    const main = BigInt(exactRewardMoneyCents(input.mainBeforeDiscount));
    const excluded = BigInt(exactRewardMoneyCents(input.excludedBeforeDiscount));
    const rate = decimalUnits(String(input.discountRate), 6, 2);
    if (rate < BigInt(0) || rate > BigInt(1000000) || main * rate % BigInt(1000000) || excluded * rate % BigInt(1000000)) return null;
    const mainCents = Number(main * rate / BigInt(1000000));
    const excludedCents = Number(excluded * rate / BigInt(1000000)) + exactRewardMoneyCents(input.additionalServicesCost);
    const total = exactRewardMoneyCents(input.totalCost);
    if (mainCents + excludedCents !== total) return null;
    return { version: 1 as const, mainShippingMoneyCents: int(mainCents), excludedMoneyCents: int(excludedCents), totalMoneyCents: total, origin: "ORIGINAL_SERVER_PRICING" as const };
  } catch { return null; }
}
export function readShipmentRewardSplit(row: Pick<Shipment, "breakdownJson" | "totalCost" | "pointsDiscount" | "pointsUsed" | "id" | "userId" | "revision">) {
  const data = pointsObject(row.breakdownJson), s = pointsObject(data.agentRewardFinancialSplit);
  if (s.version !== 1 || s.origin !== "ORIGINAL_SERVER_PRICING") return null;
  try {
    const main = int(Number(s.mainShippingMoneyCents)), excluded = int(Number(s.excludedMoneyCents)), total = int(Number(s.totalMoneyCents));
    if ([s.mainShippingMoneyCents,s.excludedMoneyCents,s.totalMoneyCents].some(v => typeof v !== "number") || main + excluded !== total) return null;
    const rewardSpend = readAgentRewardSpendSnapshot(row);
    const legacy = rewardSpend ? null : savedPointsSnapshot(row);
    const discount = exactRewardMoneyCents(row.pointsDiscount ?? "0");
    if (discount && !legacy && !rewardSpend || discount > main || total - discount !== exactRewardMoneyCents(row.totalCost)) return null;
    return { mainShippingMoneyCents: main - discount, excludedMoneyCents: excluded, totalMoneyCents: total - discount, grossMainShippingMoneyCents: main };
  } catch { return null; }
}
/** NEW operations obey the sole master; accepted sources still need original financial/schema
 * approvals for delivery/refund/return. A UI shutdown must not strand exact-source rollback. */
export async function agentRewardBusinessReady(tx: RewardBusinessTx, purpose: "NEW" | "MAINTENANCE" = "NEW"): Promise<boolean> {
  const rows = await tx.select().from(systemSettings).where(eq(systemSettings.key, "feature_config")).orderBy(asc(systemSettings.id)).for("share");
  const f = parse<Record<string, unknown>>(rows[0]?.value) ?? {};
  if (purpose === "NEW" && (f.agentSubscriptionEnabled !== true || f.agentSubscriptionFinancialStageApproved !== true || f.agentSubscriptionSchemaVersion !== 1)) return false;
  if (f.agentRewardsEnabled !== true || f.agentRewardFinancialStageApproved !== true || f.agentRewardsSchemaVersion !== 1 || f.agentRewardBusinessBridgeApproved !== true) return false;
  // Sharing/ordinary points can coexist. Original payment orchestrator owns exclusive branching.
  const tables = (await tx.execute(sql`SELECT to_regclass('agent_rewards_schema') AS marker, to_regclass('agent_reward_sources') AS sources, to_regclass('agent_reward_ledger') AS ledger, to_regclass('agent_reward_trusted_events') AS facts, to_regclass('agent_reward_invitation_links') AS invitations, to_regclass('agent_reward_spend_allocations') AS spends, to_regclass('agent_reward_spend_returns') AS returns, to_regclass('agent_subscription_periods') AS periods`)).rows[0];
  if (!tables || Object.values(tables).some(v => !v)) return false;
  const marker = (await tx.execute(sql`SELECT version FROM agent_rewards_schema WHERE id = 1`)).rows[0];
  return marker?.version === 1;
}
/** Existing store and rules execute on the supplied parent TX, not a second DB transaction.
 * This INTERNAL service bypasses only router ADMIN authentication: original core caller already
 * performed owner/staff permission/CAS/financial evidence checks. It is never mounted as an API. */
function sameTxService(tx: RewardBusinessTx, at: Date, systemOwnerId?: number) {
  const database = async () => ({ execute: tx.execute.bind(tx), transaction: async <T>(work: (parent: RewardBusinessTx) => Promise<T>) => work(tx) }) as unknown as DB;
  const store = createPostgresAgentRewardsStore(database);
  return createAgentRewardsService({ transaction: work => store.transaction(inner => work({ ...inner, authenticate: async () => {}, ...(systemOwnerId === undefined ? {} : {
    async receipt(_actor: unknown, kind: string, key: string) {
      const r = (await tx.execute(sql`SELECT request_hash,result,owner_id FROM agent_reward_system_receipts WHERE operation_kind=${kind} AND operation_key=${key} FOR UPDATE`)).rows[0];
      if (!r) return null;
      if (Number(r.owner_id) !== systemOwnerId) return fail("REWARD_SYSTEM_RECEIPT_OWNER_MISMATCH");
      return { hash: String(r.request_hash), result: r.result };
    },
    async saveReceipt(_actor: unknown, kind: string, key: string, value: {hash:string;result:unknown}) {
      await tx.execute(sql`INSERT INTO agent_reward_system_receipts(operation_kind,operation_key,owner_id,actor_role,actor_id,request_hash,result) VALUES(${kind},${key},${systemOwnerId},'SYSTEM',NULL,${value.hash},${JSON.stringify(value.result)}::jsonb)`);
    }
  }) })) }, { events: createPostgresTrustedAgentRewardEvents(database), clock: () => at });
}
const businessReceiptKey = (kind: string, eventId: string) => `shipment_reward_${kind}_${createHash("sha256").update(eventId).digest("hex")}`;
const internalActor = (id: number) => ({ id, role: "ADMIN" as const });
/** Only NEW original APPROVED receipt generated in the caller's locked TX. Missing exact split
 * declines this new reward, without invalidating legacy approval. Never called on replay/backfill. */
export async function captureShipmentAgentRewardPayment(tx: RewardBusinessTx, row: Shipment, input: OriginalPaidHookPayment) {
  if (input.kind === "CASH_FULL") await readFullCashOriginalHookAuthority(tx, row, input);
  if (!(await agentRewardBusinessReady(tx))) return { state: "OFF" as const };
  const split = readShipmentRewardSplit(row);
  if (!split) return { state: "REWARD_REJECTED" as const, reason: "EXACT_MAIN_SHIPPING_SPLIT_REQUIRED" };
  const configRows = await tx.select().from(systemSettings).where(eq(systemSettings.key,"agent_rewards_draft")).for("share");
  const config = rewardConfigSchema.safeParse(parse(configRows[0]?.value));
  if (!config.success || !config.data.policyStartsAt || input.occurredAt.getTime() < Date.parse(config.data.policyStartsAt)) return { state: "REWARD_REJECTED" as const, reason: "NEW_POLICY_NOT_CONFIGURED_OR_NOT_STARTED" };
  const [p] = await tx.select().from(payments).where(and(eq(payments.id,input.paymentId),eq(payments.relatedId,row.id),eq(payments.relatedType,"shipment"))).for("update");
  if (input.originalReceipt !== "CONFIRMED" || !p || p.userId !== row.userId || p.status !== "paid" || !p.paymentDate || p.paymentDate.getTime() !== input.occurredAt.getTime() || (input.kind === "CASH_FULL" ? exactRewardMoneyCents(p.refundAmount ?? "0") !== 0 : !!p.refundAmount) || exactRewardMoneyCents(p.amount) !== split.totalMoneyCents + exactRewardMoneyCents(row.paymentSurcharge ?? "0")) return fail("REWARD_ORIGINAL_CONFIRMED_RECEIPT_REQUIRED");
  if (input.kind === "CASH_FULL") {
    // Cash uses the existing SYSTEM reward receipt path, never a fabricated review actor.
    if (!(await tx.execute(sql`SELECT to_regclass('agent_reward_system_receipts') AS system_receipts`)).rows[0]?.system_receipts) return fail("REWARD_SYSTEM_RECEIPT_SCHEMA_REQUIRED");
  } else {
  if (!Number.isSafeInteger(input.proofEventId) || input.proofEventId < 1) return fail("REWARD_ORIGINAL_CONFIRMED_RECEIPT_REQUIRED");
  const [proof] = await tx.select().from(paymentProofEvents).where(and(eq(paymentProofEvents.id,input.proofEventId),eq(paymentProofEvents.shipmentId,row.id))).for("share");
  if (!proof || proof.eventType !== "APPROVED" || proof.actorUserId !== input.actorId || !proof.operationKey || !proof.requestHash || proof.createdAt.getTime() !== input.occurredAt.getTime()) return fail("REWARD_ORIGINAL_APPROVED_PROOF_REQUIRED");
  if (input.actorId === null) {
    // A service-only receipt is the system identity. Never manufacture a staff ID from payload.
    if (!(await tx.execute(sql`SELECT to_regclass('agent_reward_system_receipts') AS system_receipts`)).rows[0]?.system_receipts) return fail("REWARD_SYSTEM_RECEIPT_SCHEMA_REQUIRED");
    const gateway = p.paymentGateway;
    const trade = gateway === "ecpay" ? p.ecpayTradeNo : gateway === "newebpay" ? p.newebpayTradeNo : gateway === "sinopac" ? p.sinopacPayToken : null;
    const { proofPayloadHash } = await import("./paymentProofHistory");
    if (!trade || !["ecpay", "newebpay", "sinopac"].includes(gateway ?? "") || proof.operationKey !== `service:provider_paid:${p.id}` || proof.requestHash !== proofPayloadHash({ type: "APPROVED", paymentId: p.id, evidence: { kind: "verified_provider", providerTradeNo: trade, amount: unitsDecimal(BigInt(exactRewardMoneyCents(p.amount)), 2) } })) return fail("REWARD_ORIGINAL_PROVIDER_SYSTEM_RECEIPT_REQUIRED");
  } else if (!Number.isSafeInteger(input.actorId) || input.actorId < 1) return fail("REWARD_ORIGINAL_APPROVED_ACTOR_REQUIRED");
  }
  const [customer] = await tx.select({ referrerId: users.referrerId }).from(users).where(eq(users.id,row.userId)).for("share");
  if (!customer?.referrerId || customer.referrerId === row.userId) return { state: "NO_DIRECT_INVITATION" as const };
  await tx.execute(sql`SELECT pg_advisory_xact_lock(170725,1)`);
  const binding = await readQualifiedRewardReferralBinding(tx,row.userId,customer.referrerId,input.occurredAt.toISOString(),config.data.policyStartsAt);
  if (!binding) return {state:"REWARD_REJECTED" as const,reason:"TRUSTED_NEW_REFERRAL_BINDING_REQUIRED"};
  const orderKey=shipmentRewardOrderKey(row.id),eventId=input.kind === "CASH_FULL" ? `shipment_cash_paid_${input.cashOperationId}` : `shipment_paid_${input.proofEventId}`;
  const evidenceReference = input.kind === "CASH_FULL" ? `CONFIRMED:cash_wallet_operations:${input.cashOperationId}:payment:${p.id}:hash:${input.cashRequestHash}` : `CONFIRMED:payment_proof_events:${input.proofEventId}:payment:${p.id}`;
  await bindDirectAgentRewardInvitation(tx,row.userId,orderKey,binding);
  await appendTrustedAgentRewardFact(tx,{kind:"MAIN_SHIPPING_CONFIRMED",eventId,orderKey,customerId:row.userId,occurredAt:input.occurredAt.toISOString(),paidMainShippingMoneyCents:split.mainShippingMoneyCents,subscriptionEvidenceReliable:true,bindingEvidence:binding,evidenceReference});
  const receipt=await sameTxService(tx,input.occurredAt,input.actorId===null?row.userId:undefined).adminRecordPayment(internalActor(input.actorId??row.userId),{operationKey:businessReceiptKey("paid",eventId),eventId});
  return {state:"CAPTURED_PENDING" as const,source:receipt.result};

}
/** Real completed shipment with validated deliveredAt; not updatedAt or completion time. */
export async function captureShipmentAgentRewardDelivery(tx: RewardBusinessTx, row: Shipment, input: { completionEventId: number; actorId: number; at: Date }) {
  if (!(await agentRewardBusinessReady(tx, "MAINTENANCE"))) return {state:"OFF" as const};
  await tx.execute(sql`SELECT pg_advisory_xact_lock(170725,1)`);
  const orderKey = shipmentRewardOrderKey(row.id);
  const raw = (await tx.execute(sql`SELECT dto FROM agent_reward_sources WHERE order_key = ${orderKey} FOR UPDATE`)).rows[0];
  if (!raw) return {state:"NO_NEW_REWARD_SOURCE" as const};
  const source = validateRewardSource(raw.dto);
  if (!row.completedAt || !row.deliveredAt || !Number.isFinite(row.deliveredAt.getTime()) || row.deliveredAt > input.at || row.deliveredAt.toISOString() < source.earnedAt) return fail("REWARD_DELIVERY_EVIDENCE_REQUIRED");
  const eventId = `shipment_delivery_${int(input.completionEventId)}`;
  await appendTrustedAgentRewardFact(tx,{eventId,orderKey,kind:"DELIVERED",occurredAt:row.deliveredAt.toISOString(),evidenceReference:`CONFIRMED:shipment_status_events:${input.completionEventId}`});
  const receipt = await sameTxService(tx,input.at).adminRelease(internalActor(input.actorId),{operationKey:businessReceiptKey("delivery",eventId),sourceId:source.id,deliveryEventId:eventId});
  return {state:receipt.result.releasedAt ? "RELEASED" as const : "OBSERVATION_PENDING" as const, source:receipt.result};
}
/** INTERNAL finalPG/original refund writer signature: cumulative MAIN freight only, confirmed
 * refund evidence, same locked TX. Never mount as a money-payload API or run after legacy commit. */
export async function captureShipmentAgentRewardRefund(tx: RewardBusinessTx, row: Shipment, input: { eventId: string; evidenceReference: string; originalReceipt: "CONFIRMED"; occurredAt: Date; cumulativeRefundedMainShippingMoneyCents: number; actorId: number | null; returnSpend: boolean }) {
  if (!(await agentRewardBusinessReady(tx, "MAINTENANCE"))) return {state:"OFF" as const};
  if (input.originalReceipt !== "CONFIRMED" || !input.evidenceReference.startsWith("CONFIRMED:")) return fail("REWARD_REFUND_CONFIRMED_EVIDENCE_REQUIRED");
  if (input.actorId === null && (!(await tx.execute(sql`SELECT to_regclass('agent_reward_system_receipts') AS system_receipts`)).rows[0]?.system_receipts || !input.evidenceReference.startsWith("CONFIRMED:payment_refund:"))) return fail("REWARD_REFUND_SYSTEM_RECEIPT_REQUIRED");
  await tx.execute(sql`SELECT pg_advisory_xact_lock(170725,1)`);
  const orderKey = shipmentRewardOrderKey(row.id);
  const existing = (await tx.execute(sql`SELECT dto FROM agent_reward_sources WHERE order_key = ${orderKey} FOR UPDATE`)).rows[0];
  let source: RewardSource | null = null;
  if (existing) {
    await appendTrustedAgentRewardFact(tx,{eventId:input.eventId,orderKey,kind:"MAIN_SHIPPING_REFUNDED",occurredAt:input.occurredAt.toISOString(),cumulativeRefundedMainShippingMoneyCents:int(input.cumulativeRefundedMainShippingMoneyCents),evidenceReference:input.evidenceReference});
    source = (await sameTxService(tx,input.occurredAt,input.actorId === null ? row.userId : undefined).adminRecordRefund(internalActor(input.actorId ?? row.userId),{operationKey:businessReceiptKey("refund",input.eventId),eventId:input.eventId})).result;
  }
  if (input.returnSpend) await returnShipmentAgentRewardSpend(tx,row,input.eventId);
  return {state:"REFUND_CAPTURED" as const,source};
}
export interface AgentRewardSpendSnapshot {
  version: 1; asset: "AGENT_REWARD"; allocationReference: string; orderKey: string; ownerId: number;
  shipmentId: number; operationKey: string; requestHash: string; pointQty: number;
  moneyCents: number; grossAmount: string; netAmount: string; revision: number; paymentId: number;
  pointValueMoneyCents: number; confirmationToken: string;
}
export function readAgentRewardSpendSnapshot(row: Pick<Shipment,"id"|"userId"|"revision"|"breakdownJson"|"totalCost"|"pointsUsed"|"pointsDiscount">): AgentRewardSpendSnapshot | null {
  const raw = pointsObject(row.breakdownJson).agentRewardSpend;
  if (raw === undefined) return null;
  const s = raw as AgentRewardSpendSnapshot;
  if (!s || s.version !== 1 || s.asset !== "AGENT_REWARD" || !s.allocationReference || s.orderKey !== shipmentRewardOrderKey(row.id) || s.ownerId !== row.userId || s.shipmentId !== row.id || !s.operationKey || !/^[a-f0-9]{64}$/.test(s.requestHash) || !Number.isSafeInteger(s.pointQty) || s.pointQty < 1 || !Number.isSafeInteger(s.moneyCents) || s.moneyCents < 1 || s.moneyCents !== s.pointQty * s.pointValueMoneyCents || exactRewardMoneyCents(s.grossAmount)-s.moneyCents !== exactRewardMoneyCents(s.netAmount) || exactRewardMoneyCents(row.totalCost) !== exactRewardMoneyCents(s.netAmount) || exactRewardMoneyCents(row.pointsDiscount) !== s.moneyCents || exactRewardMoneyCents(row.pointsUsed) !== s.pointQty*100 || s.revision > row.revision || pointsObject(row.breakdownJson).pointsRedemption !== undefined) return fail("REWARD_SPEND_SNAPSHOT_INVALID");
  return s;
}
export async function previewShipmentAgentRewardSpend(tx: RewardBusinessTx,row: Shipment, pointQty: number) {
  if (!(await agentRewardBusinessReady(tx))) return fail("AGENT_REWARD_SPEND_OFF");
  await tx.execute(sql`SELECT pg_advisory_xact_lock(170725,1)`);
  const pointFeatures=await tx.select().from(systemSettings).where(eq(systemSettings.key,"feature_config")).orderBy(asc(systemSettings.id)).for("share");
  const pointFlags=parse<Record<string,unknown>>(pointFeatures[0]?.value)??{};
  if(pointFlags.pointsEnabled!==true||pointFlags.transferEnabled!==true)return fail("POINTS_DISABLED");
  const pointRewards=await tx.select().from(systemSettings).where(eq(systemSettings.key,"reward_config")).orderBy(asc(systemSettings.id)).for("share");
  const pointPolicy=validatePointsConfig(pointRewards[0]?.value);
  const pointPolicyFingerprint=pointsHash([...pointFeatures,...pointRewards].map(r=>({id:r.id,key:r.key,value:r.value,updatedAt:r.updatedAt?.toISOString()})));
  const split = readShipmentRewardSplit(row);
  if (!split || readAgentRewardSpendSnapshot(row) || savedPointsSnapshot(row) || exactRewardMoneyCents(row.pointsUsed??"0") || exactRewardMoneyCents(row.pointsDiscount??"0")) return fail("REWARD_EXACT_UNSPENT_MAIN_SHIPPING_REQUIRED");
  const rawConfig = await tx.select().from(systemSettings).where(eq(systemSettings.key,"agent_rewards_draft")).for("share");
  const config = rewardConfigSchema.parse(parse(rawConfig[0]?.value));
  if (!config.policyStartsAt) return fail("REWARD_POLICY_REQUIRED");
  const sources = (await tx.execute(sql`SELECT dto FROM agent_reward_sources WHERE owner_id = ${row.userId} ORDER BY id FOR UPDATE`)).rows.map(r=>validateRewardSource(r.dto));
  const eligible = sources.filter(s=>s.pointValueMoneyCents===config.pointValueMoneyCents && s.releasedAt);
  const available = eligible.reduce((n,s)=>int(n+s.availablePointQty),0);
  const moneyCents = int(int(pointQty)*config.pointValueMoneyCents);
  if (!pointQty || sources.some(s=>s.recoveryDuePointQty) || pointQty>available || moneyCents>split.mainShippingMoneyCents || moneyCents>=split.totalMoneyCents) return fail("REWARD_AVAILABLE_OR_MAIN_FREIGHT_LIMIT");
  const netAmount = unitsDecimal(BigInt(split.totalMoneyCents-moneyCents),2);
  assertAgentRewardRedemptionPolicy({grossAmount:unitsDecimal(BigInt(split.totalMoneyCents),2),netAmount,pointQty,moneyCents,availablePointQty:available},pointPolicy);
  const confirmationToken = pointsHash({asset:"AGENT_REWARD",rowId:row.id,owner:row.userId,revision:row.revision,breakdown:row.breakdownJson,config,sources,pointQty,moneyCents,netAmount,pointPolicy,pointPolicyFingerprint});
  return {asset:"AGENT_REWARD" as const,pointQty,moneyCents,availablePointQty:available,pointValueMoneyCents:config.pointValueMoneyCents,grossAmount:unitsDecimal(BigInt(split.totalMoneyCents),2),netAmount,confirmationToken};
}
export async function consumeShipmentAgentRewardSpend(tx: RewardBusinessTx,row: Shipment,input:{pointQty:number;operationKey:string;requestHash:string;confirmationToken:string;paymentId:number}) {
  const preview = await previewShipmentAgentRewardSpend(tx,row,input.pointQty);
  if (preview.confirmationToken !== input.confirmationToken) return fail("REWARD_RECONFIRM_REQUIRED");
  const orderKey = shipmentRewardOrderKey(row.id), allocationReference=randomUUID();
  await authorizeAgentRewardShippingConsumption(tx,orderKey,row.userId,input.pointQty);
  const raw = (await tx.execute(sql`SELECT dto FROM agent_reward_sources WHERE owner_id = ${row.userId} ORDER BY id FOR UPDATE`)).rows.map(r=>validateRewardSource(r.dto));
  const sources = raw.filter(s=>s.pointValueMoneyCents===preview.pointValueMoneyCents && s.releasedAt).sort((a,b)=>(a.eligibility==="CONSUME_ONLY"?0:1)-(b.eligibility==="CONSUME_ONLY"?0:1)||a.earnedAt.localeCompare(b.earnedAt)||a.id.localeCompare(b.id));
  const allocations: {sourceId:string;pointQty:number}[]=[];
  let left=input.pointQty;
  for(const s of sources){const q=Math.min(left,s.availablePointQty);if(!q)continue;s.availablePointQty-=q;s.consumedPointQty+=q;left-=q;allocations.push({sourceId:s.id,pointQty:q});await tx.execute(sql`UPDATE agent_reward_sources SET dto = ${JSON.stringify(s)}::jsonb WHERE id = ${s.id} AND owner_id = ${row.userId}`);await tx.execute(sql`INSERT INTO agent_reward_ledger(id,source_id,owner_id,kind,point_qty,event_ref,occurred_at) VALUES (${randomUUID()},${s.id},${row.userId},'CONSUME',${q},${allocationReference},now())`);}
  if(left) return fail("REWARD_ALLOCATION_INCOMPLETE");
  await tx.execute(sql`INSERT INTO agent_reward_consumptions(order_key,owner_id,point_qty) VALUES (${orderKey},${row.userId},${input.pointQty})`);
  const snapshot:AgentRewardSpendSnapshot={version:1,asset:"AGENT_REWARD",allocationReference,orderKey,ownerId:row.userId,shipmentId:row.id,operationKey:input.operationKey,requestHash:input.requestHash,pointQty:input.pointQty,moneyCents:preview.moneyCents,grossAmount:preview.grossAmount,netAmount:preview.netAmount,revision:row.revision+1,paymentId:input.paymentId,pointValueMoneyCents:preview.pointValueMoneyCents,confirmationToken:input.confirmationToken};
  await tx.execute(sql`INSERT INTO agent_reward_spend_allocations(reference,order_key,owner_id,shipment_id,operation_key,request_hash,dto,allocations) VALUES (${allocationReference},${orderKey},${row.userId},${row.id},${input.operationKey},${input.requestHash},${JSON.stringify(snapshot)}::jsonb,${JSON.stringify(allocations)}::jsonb)`);
  return snapshot;
}
/** Return to the EXACT original source buckets, never old wallets.points. Recovery offset is
 * applied before restored availability. Return reference/order unique, separate append-only row. */
export async function returnShipmentAgentRewardSpend(tx:RewardBusinessTx,row:Shipment,evidenceReference:string):Promise<boolean>{
  const s=readAgentRewardSpendSnapshot(row);if(!s)return false;
  if(!(await agentRewardBusinessReady(tx,"MAINTENANCE")))return fail("REWARD_SPEND_RETURN_STAGE_NOT_READY");
  await tx.execute(sql`SELECT pg_advisory_xact_lock(170725,1)`);
  const r=(await tx.execute(sql`SELECT dto,allocations FROM agent_reward_spend_allocations WHERE reference=${s.allocationReference} AND order_key=${s.orderKey} AND owner_id=${row.userId} AND shipment_id=${row.id} FOR UPDATE`)).rows[0];
  if(!r||pointsHash(parse(r.dto))!==pointsHash(s))return fail("REWARD_SPEND_ALLOCATION_EVIDENCE_REQUIRED");
  const prior=(await tx.execute(sql`SELECT reference FROM agent_reward_spend_returns WHERE reference=${s.allocationReference}`)).rows[0];if(prior)return true;
  const allocations=parse<{sourceId:string;pointQty:number}[]>(r.allocations);if(allocations.reduce((n,a)=>n+int(a.pointQty),0)!==s.pointQty)return fail("REWARD_SPEND_ALLOCATION_MISMATCH");
  for(const a of allocations){const raw=(await tx.execute(sql`SELECT dto FROM agent_reward_sources WHERE id=${a.sourceId} AND owner_id=${row.userId} FOR UPDATE`)).rows[0];if(!raw)return fail("REWARD_SPEND_SOURCE_MISSING");const source=validateRewardSource(raw.dto);if(source.consumedPointQty<a.pointQty)return fail("REWARD_SPEND_SOURCE_MISMATCH");source.consumedPointQty-=a.pointQty;const recovery=Math.min(a.pointQty,source.recoveryDuePointQty);source.recoveryDuePointQty-=recovery;source.availablePointQty+=a.pointQty-recovery;await tx.execute(sql`UPDATE agent_reward_sources SET dto=${JSON.stringify(source)}::jsonb WHERE id=${source.id} AND owner_id=${row.userId}`);await tx.execute(sql`INSERT INTO agent_reward_ledger(id,source_id,owner_id,kind,point_qty,event_ref,occurred_at) VALUES (${randomUUID()},${source.id},${row.userId},'RETURN',${a.pointQty},${s.allocationReference},now())`);}
  await tx.execute(sql`INSERT INTO agent_reward_spend_returns(reference,order_key,owner_id,evidence_reference) VALUES (${s.allocationReference},${s.orderKey},${row.userId},${evidenceReference})`);
  return true;
}

/** No names/clientsubject are converted into identity. This anchor contains ORIGINAL owner,
 * order and new APPROVED receipt only; private review remains blocked until authoritative proof. */
export async function captureShipmentPrivatePurchaseAnchor(tx:RewardBusinessTx,row:Shipment,input:{kind?:"ORIGINAL_TRANSFER";paymentId:number;proofEventId:number;occurredAt:Date}|FullCashOriginalHookPayment){
  if(input.kind === "CASH_FULL") await readFullCashOriginalHookAuthority(tx,row,input);
  const settings=await tx.select().from(systemSettings).where(eq(systemSettings.key,"feature_config")).for("share");
  const f=parse<Record<string,unknown>>(settings[0]?.value)??{};
  if(f.privateVerificationSourceAnchorApproved!==true)return {state:"OFF" as const};
  const ready=(await tx.execute(sql`SELECT to_regclass('private_verification_purchase_anchors') AS anchors, to_regclass('private_verification_claim_facts') AS facts`)).rows[0];
  if(!ready||Object.values(ready).some(v=>!v)){
    if(input.kind === "CASH_FULL") return fail("PRIVATE_SOURCE_SCHEMA_REQUIRED");
    return {state:"UNKNOWN" as const,reason:"PRIVATE_SOURCE_SCHEMA_REQUIRED"};
  }
  const purchaseReference=shipmentRewardOrderKey(row.id);
  if(input.kind === "CASH_FULL"){
    // Old anchor proof_event_id is an integer. Use an original business event's JSON,
    // never put a UUID, zero, or cash-paid event integer into that proof column.
    const legacy=(await tx.execute(sql`SELECT owner_id,payment_id,proof_event_id FROM private_verification_purchase_anchors WHERE purchase_reference=${purchaseReference} AND shipment_id=${row.id} FOR SHARE`)).rows;
    if(legacy.length)return fail("PRIVATE_CASH_PURCHASE_ANCHOR_MISMATCH");
    const metadata={version:1,kind:"CASH_FULL",purchaseReference,ownerId:row.userId,shipmentId:row.id,paymentId:input.paymentId,proofEventId:null,cashOperationId:input.cashOperationId,cashRequestHash:input.cashRequestHash,occurredAt:input.occurredAt.toISOString(),evidenceReference:`CONFIRMED:cash_wallet_operations:${input.cashOperationId}:payment:${input.paymentId}:hash:${input.cashRequestHash}`};
    const prior=(await tx.execute(sql`SELECT * FROM shipment_status_events WHERE "shipmentId"=${row.id} AND "dedupeKey"='private_purchase_cash_v1' FOR UPDATE`)).rows;
    if(prior.length){
      if(prior.length!==1||Number(prior[0].shipmentId)!==row.id||Number(prior[0].userId)!==row.userId||prior[0].source!=="private_purchase"||prior[0].action!=="CASH_PRIVATE_PURCHASE_ANCHORED"||prior[0].dedupeKey!=="private_purchase_cash_v1"||new Date(String(prior[0].createdAt)).getTime()!==input.occurredAt.getTime()||!Number.isSafeInteger(Number(prior[0].shipmentRevision))||Number(prior[0].shipmentRevision)>row.revision||pointsHash(parse(prior[0].metadata))!==pointsHash(metadata))return fail("PRIVATE_CASH_PURCHASE_ANCHOR_MISMATCH");
    }else{
      const saved=(await tx.execute(sql`INSERT INTO shipment_status_events("shipmentId","userId","previousStatus",status,source,"actorUserId",action,"dedupeKey","shipmentRevision","createdAt",metadata) VALUES(${row.id},${row.userId},${row.status},${row.status},'private_purchase',NULL,'CASH_PRIVATE_PURCHASE_ANCHORED','private_purchase_cash_v1',${row.revision},${input.occurredAt},${JSON.stringify(metadata)}::json) RETURNING *`)).rows;
      if(saved.length!==1||!Number.isSafeInteger(Number(saved[0].id))||Number(saved[0].id)<1||Number(saved[0].shipmentId)!==row.id||Number(saved[0].userId)!==row.userId||saved[0].source!=="private_purchase"||saved[0].action!=="CASH_PRIVATE_PURCHASE_ANCHORED"||saved[0].dedupeKey!=="private_purchase_cash_v1"||Number(saved[0].shipmentRevision)!==row.revision||new Date(String(saved[0].createdAt)).getTime()!==input.occurredAt.getTime()||pointsHash(parse(saved[0].metadata))!==pointsHash(metadata))return fail("PRIVATE_CASH_PURCHASE_ANCHOR_READBACK_REQUIRED");
    }
    return {state:"PENDING_AUTHORITATIVE_SOURCE_PROOF" as const,purchaseReference};
  }
  await tx.execute(sql`INSERT INTO private_verification_purchase_anchors(purchase_reference,owner_id,shipment_id,payment_id,proof_event_id,original_confirmed_at,evidence_reference) VALUES (${purchaseReference},${row.userId},${row.id},${input.paymentId},${input.proofEventId},${input.occurredAt.toISOString()}::timestamptz,${`CONFIRMED:payment_proof_events:${input.proofEventId}`})`);
  return {state:"PENDING_AUTHORITATIVE_SOURCE_PROOF" as const,purchaseReference};
}
export type ShipmentPrivateSourceProofBinding = {caseId:string;purchaseReference:string;ownerId:number;paymentId:number} & (
  {kind?:"ORIGINAL_TRANSFER";proofEventId:number;cashOperationId?:never;cashRequestHash?:never} |
  {kind:"CASH_FULL";proofEventId:null;cashOperationId:string;cashRequestHash:string}
);
export interface ShipmentPrivateSourceProofProvider {
  /** Resolve authenticated original evidence; never construct this from admin form identity. */
  resolve(tx:RewardBusinessTx,input:ShipmentPrivateSourceProofBinding):Promise<ShipmentPrivateSourceProofBinding & {verifiedSubjectKey:string;claimant:unknown;purchaser:unknown;termsVersion:string;evidenceReference:string;verifiedAt:string}>;
}
/** INTERNAL manual source-proof junction: caller holds original shipment + claim case locks.
 * Review is not an identity waiver: provider-attested claimant/purchaser HMAC must match. */
export async function captureShipmentPrivateClaimPurchase(tx:RewardBusinessTx,row:Shipment,caseId:string,crypto:import("./privateVerificationObjects").PrivacyCrypto,provider:ShipmentPrivateSourceProofProvider){
  const purchaseReference=shipmentRewardOrderKey(row.id);
  const anchor=(await tx.execute(sql`SELECT owner_id,payment_id,proof_event_id FROM private_verification_purchase_anchors WHERE purchase_reference=${purchaseReference} AND shipment_id=${row.id} FOR SHARE`)).rows[0];
  const cashAnchors=(await tx.execute(sql`SELECT * FROM shipment_status_events WHERE "shipmentId"=${row.id} AND "dedupeKey"='private_purchase_cash_v1' FOR SHARE`)).rows;
  let binding:ShipmentPrivateSourceProofBinding;
  if(cashAnchors.length){
    const a=cashAnchors[0],m=parse<Record<string,unknown>>(a.metadata);
    if(anchor||cashAnchors.length!==1||Number(a.userId)!==row.userId||a.source!=="private_purchase"||a.action!=="CASH_PRIVATE_PURCHASE_ANCHORED"||m.version!==1||m.kind!=="CASH_FULL"||m.purchaseReference!==purchaseReference||m.ownerId!==row.userId||m.shipmentId!==row.id||m.proofEventId!==null||typeof m.cashOperationId!=="string"||typeof m.cashRequestHash!=="string"||m.evidenceReference!==`CONFIRMED:cash_wallet_operations:${m.cashOperationId}:payment:${m.paymentId}:hash:${m.cashRequestHash}`)return fail("PRIVATE_CASH_PURCHASE_ANCHOR_MISMATCH");
    const paidAt=new Date(String(m.occurredAt));
    if(!Number.isFinite(paidAt.getTime())||new Date(String(a.createdAt)).getTime()!==paidAt.getTime()||!Number.isSafeInteger(Number(a.shipmentRevision))||Number(a.shipmentRevision)>row.revision)return fail("PRIVATE_CASH_PURCHASE_ANCHOR_MISMATCH");
    await readFullCashOriginalHookAuthority(tx,row,{kind:"CASH_FULL",paymentId:Number(m.paymentId),proofEventId:null,cashOperationId:m.cashOperationId,cashRequestHash:m.cashRequestHash,occurredAt:paidAt,actorId:null,originalReceipt:"CONFIRMED"});
    binding={caseId,purchaseReference,ownerId:row.userId,paymentId:Number(m.paymentId),kind:"CASH_FULL",proofEventId:null,cashOperationId:m.cashOperationId,cashRequestHash:m.cashRequestHash};
  }else{
    if(!anchor||Number(anchor.owner_id)!==row.userId)return fail("PRIVATE_ORIGINAL_CASE_PURCHASE_OWNER_REQUIRED");
    binding={caseId,purchaseReference,ownerId:row.userId,paymentId:Number(anchor.payment_id),proofEventId:Number(anchor.proof_event_id)};
  }
  const claim=(await tx.execute(sql`SELECT owner_id,dto FROM private_verification_entities WHERE kind='APPLICATION' AND id=${caseId} FOR UPDATE`)).rows[0];
  if(!claim||Number(claim.owner_id)!==row.userId)return fail("PRIVATE_ORIGINAL_CASE_PURCHASE_OWNER_REQUIRED");
  const claimDTO=parse<{claimReference:string;purchaseReference:string;ownerId:number}>(claim.dto);
  if(claimDTO.purchaseReference!==purchaseReference||claimDTO.ownerId!==row.userId||!claimDTO.claimReference)return fail("PRIVATE_CASE_PURCHASE_BINDING_REQUIRED");
  const evidence=await provider.resolve(tx,binding);
  const {identityInput}=await import("../../shared/privateVerification");
  const claimant=identityInput.parse(evidence.claimant),purchaser=identityInput.parse(evidence.purchaser);
  if(evidence.caseId!==caseId||evidence.purchaseReference!==purchaseReference||evidence.ownerId!==row.userId||evidence.paymentId!==binding.paymentId||evidence.proofEventId!==binding.proofEventId||(binding.kind==="CASH_FULL"&&(evidence.kind!=="CASH_FULL"||evidence.cashOperationId!==binding.cashOperationId||evidence.cashRequestHash!==binding.cashRequestHash))||!evidence.evidenceReference||!Number.isFinite(Date.parse(evidence.verifiedAt))||Date.parse(evidence.verifiedAt)>Date.now()||!evidence.verifiedSubjectKey||crypto.fingerprint(claimant.country,claimant.identityNumber)!==evidence.verifiedSubjectKey||crypto.fingerprint(purchaser.country,purchaser.identityNumber)!==evidence.verifiedSubjectKey)return fail("PRIVATE_AUTHORITATIVE_SUBJECT_MISMATCH");
  const {appendTrustedVerificationClaimFact}=await import("./privateVerificationClaims");
  await appendTrustedVerificationClaimFact(tx,crypto,{ownerId:row.userId,claimReference:claimDTO.claimReference,purchaseReference,termsVersion:evidence.termsVersion,evidenceReference:evidence.evidenceReference,claimant,purchaser});
  return {state:"SOURCE_PROOF_CAPTURED" as const};
}
