import { TRPCError } from "@trpc/server";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { bankTransfers, invoices, payments, type Payment, type Shipment } from "../../drizzle/schema";
import { unitsDecimal } from "../../shared/mallV397Pricing";
import { withTransaction, getPaymentById } from "../db";
import { lockShipmentRow, type ShipmentTx } from "./shipmentCompletion";
import { isV398SeaExpressSnapshot } from "./seaExpressSettlement";
import { lockSeaExpressFinancialContext } from "./seaExpressFinancialGuard";
import { agentRewardBusinessReady, captureShipmentAgentRewardRefund, exactRewardMoneyCents, readShipmentRewardSplit } from "./agentRewardBusinessBridge";
import { creditCardRefund, type EcpayRefundResult } from "./ecpay";
import { queryOriginalCredit, assertActionRApplicable, type TrustedCreditSnapshot } from "./ecpayRefundQuery";
import type { RefundUnitAllocation } from "./paymentRefundCompletion";
import { hasAcceptedOrdinaryReferralReward, expireShipmentOrdinaryReferralReward } from "./ordinaryReferralRewardBusinessBridge";
import { matchNewebpayRefundCompletion, selectNewebpayRefundAction, validateNewebpayRefundMetadata, type NewebpayRefundMetadata, type NewebpayRefundSnapshot, type NewebpayRefundIdentity } from "./newebpayRefund";
import { cancelledOriginalNewebpayRefundReady } from "./newebpayRefundAdmin";

function fail(message: string, code: "CONFLICT" | "PRECONDITION_FAILED" | "BAD_REQUEST" | "FORBIDDEN" = "CONFLICT"): never { throw new TRPCError({ code, message }); }
const exact = (n: number) => { if (!Number.isSafeInteger(n) || n < 0) fail("REFUND_EXACT_CENTS_REQUIRED", "BAD_REQUEST"); return n; };
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const object = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
export interface RefundIntent {
  operationKey: string; requestHash: string; paymentId: number; ownerId: number;
  merchantTradeNo: string; providerTradeNo: string; paidMoneyCents: number;
  amountMoneyCents: number; priorRefundedMoneyCents: number; priorMainMoneyCents: number;
  mainMoneyCents: number | null; decisionReference: string; state: "DISPATCHING" | "UNKNOWN" | "SUCCESS" | "FAILED";
  reservedAt: string; completedAt: string | null; responseHash: string | null;
  providerSnapshot?: TrustedCreditSnapshot; finalUnitAllocations?: RefundUnitAllocation[];
  rewardReversalRequired?: boolean;
  newebpayRefund?: NewebpayRefundMetadata;
}
interface RefundJournal { version: 1; intents: RefundIntent[] }
export function readPaymentRefundJournal(payment: Pick<Payment, "ecpayResponse">): RefundJournal {
  const raw = object(payment.ecpayResponse).piggyRefundV1;
  if (raw === undefined) return { version: 1, intents: [] };
  const r = object(raw);
  if (r.version !== 1 || !Array.isArray(r.intents)) return fail("REFUND_JOURNAL_MALFORMED");
  for (const value of r.intents) {
    const i = value as RefundIntent;
    if (!i || !["DISPATCHING", "UNKNOWN", "SUCCESS", "FAILED"].includes(i.state) || !i.operationKey || !/^[a-f0-9]{64}$/.test(i.requestHash) || !Number.isSafeInteger(i.paymentId) || !Number.isSafeInteger(i.ownerId) || !i.merchantTradeNo || !i.providerTradeNo || !Number.isFinite(Date.parse(i.reservedAt)) || [i.paidMoneyCents, i.amountMoneyCents, i.priorRefundedMoneyCents, i.priorMainMoneyCents].some(n => !Number.isSafeInteger(n) || n < 0) || i.mainMoneyCents !== null && (!Number.isSafeInteger(i.mainMoneyCents) || i.mainMoneyCents < 0) || !i.decisionReference) return fail("REFUND_JOURNAL_MALFORMED");
    if(i.finalUnitAllocations!==undefined&&(!Array.isArray(i.finalUnitAllocations)||i.finalUnitAllocations.length>200||new Set(i.finalUnitAllocations.map(u=>u?.unitId)).size!==i.finalUnitAllocations.length||i.finalUnitAllocations.some(u=>!u||typeof u.unitId!=="string"||!u.unitId||!Number.isSafeInteger(u.cashCents)||u.cashCents<=0)||i.finalUnitAllocations.reduce((n,u)=>n+u.cashCents,0)!==i.mainMoneyCents))return fail("REFUND_JOURNAL_MALFORMED");
    if(i.providerSnapshot!==undefined){const s=i.providerSnapshot;if(!s||s.merchantTradeNo!==i.merchantTradeNo||s.tradeNo!==i.providerTradeNo||s.paidMoneyCents!==i.paidMoneyCents||!s.merchantId||!/^\d+$/.test(s.authorizationId)||s.paymentType!=="Credit_CreditCard"||[s.stage,s.bonusMoney,s.bonusPoints].some(n=>!Number.isSafeInteger(n)||n<0)||!Array.isArray(s.closeData)||!/^[a-f0-9]{64}$/.test(s.responseHash))return fail("REFUND_JOURNAL_MALFORMED");}
    if(i.newebpayRefund!==undefined && (i.providerSnapshot!==undefined || !validateNewebpayRefundMetadata(i.newebpayRefund,{merchantTradeNo:i.merchantTradeNo,tradeNo:i.providerTradeNo,paidMoneyCents:i.paidMoneyCents}))) return fail("REFUND_JOURNAL_MALFORMED");
  }
  return raw as RefundJournal;
}
/** Shared parent writers must call this under their existing payment lock. UNKNOWN cannot
 * be bypassed by a new key, invoice, repricing, shipping or callback overwrite. */
export function assertNoUnresolvedPaymentRefund(payment: Pick<Payment, "ecpayResponse">): void {
  if (readPaymentRefundJournal(payment).intents.some(i => ["DISPATCHING", "UNKNOWN"].includes(i.state))) fail("REFUND_RECONCILIATION_REQUIRED");
}
export interface RefundContext { payment: Payment; shipment: Shipment | null; rewardsOn: boolean; ordinaryRewardAccepted?: boolean; tx?: ShipmentTx; cancelledOriginalRefundReady?: boolean }
export interface TrustedRefundDecision {
  reference: string; paymentId: number; ownerId: number; shipmentId: number;
  amountMoneyCents: number; mainMoneyCents: number; priorRefundedMoneyCents: number;
  units?: RefundUnitAllocation[];
}
export interface PaymentRefundDependencies {
  transaction<T>(paymentId: number, ownerId: number, work: (context: RefundContext) => Promise<T>): Promise<T>;
  save(context: RefundContext, journal: RefundJournal, intent: RefundIntent, cumulative?: number): Promise<void>;
  reverse(context: RefundContext, intent: RefundIntent, cumulativeMain: number, at: Date): Promise<void>;
  dispatch(intent: RefundIntent): Promise<EcpayRefundResult & { newebpaySnapshot?: NewebpayRefundSnapshot }>;
  /** INTERNAL adapter only. Never populated from member input. */
  newebpay?: { actorId: number; query(identity: NewebpayRefundIdentity): Promise<NewebpayRefundSnapshot>; authorize(c: RefundContext): Promise<void>; expectedRevision: number; expectedRefundedMoneyCents: number };
  /** INTERNAL server resolver only; not a DTO/payload identity or allocation. */
  resolveDecision?(context: RefundContext, amountMoneyCents: number, priorRefundedMoneyCents: number, operationKey: string): Promise<TrustedRefundDecision>;
  queryOriginal?(identity: {merchantTradeNo:string;tradeNo:string;paidMoneyCents:number;callback:unknown}): Promise<TrustedCreditSnapshot>;
  allocateUnits?(context:RefundContext,mainMoneyCents:number|null,decision:TrustedRefundDecision|null):Promise<RefundUnitAllocation[]|undefined>;
  clock?: () => Date;
}
export function createPaymentRefundService(deps: PaymentRefundDependencies) {
  const now = () => (deps.clock ?? (() => new Date()))();
  async function reserve(input: { paymentId: number; amount: number; operationKey?: string }, ownerId: number) {
    const requested = exactRewardMoneyCents(input.amount);
    if (!requested || requested % 100) fail("REFUND_PROVIDER_WHOLE_TWD_REQUIRED", "BAD_REQUEST");
    const operationKey = input.operationKey ?? `refund_request_${hash({ paymentId: input.paymentId, ownerId, requested })}`;
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(operationKey)) fail("REFUND_OPERATION_KEY_INVALID", "BAD_REQUEST");
    let providerSnapshot:TrustedCreditSnapshot|undefined;
    let newebpaySnapshot:NewebpayRefundSnapshot|undefined;
    if(deps.queryOriginal || deps.newebpay) {
      const identity=await deps.transaction(input.paymentId,ownerId,async c=>{
        if(c.payment.userId!==ownerId)fail("REFUND_OWNER_REQUIRED","FORBIDDEN");
        if(deps.newebpay) await deps.newebpay.authorize(c);
        else if(c.payment.paymentGateway==="newebpay") fail("REFUND_ECPAY_CREDIT_REQUIRED","BAD_REQUEST");
        const old=readPaymentRefundJournal(c.payment).intents.find(i=>i.operationKey===operationKey);
        if(old){if(old.requestHash!==hash({paymentId:c.payment.id,ownerId,requested}))fail("REFUND_KEY_PAYLOAD_MISMATCH");return null;}
        assertNoUnresolvedPaymentRefund(c.payment);
        return {merchantTradeNo:c.payment.merchantTradeNo??"",tradeNo:(deps.newebpay?c.payment.newebpayTradeNo:c.payment.ecpayTradeNo)??"",paidMoneyCents:exactRewardMoneyCents(c.payment.amount),callback:object(c.payment.ecpayResponse).originalProviderResponse??c.payment.ecpayResponse};
      });
      if(identity) { if(deps.newebpay) newebpaySnapshot=await deps.newebpay.query(identity); else providerSnapshot=await deps.queryOriginal!(identity); }
    }
    return deps.transaction(input.paymentId, ownerId, async c => {
      const p = c.payment;
      if (p.userId !== ownerId) fail("REFUND_OWNER_REQUIRED", "FORBIDDEN");
      if(!deps.newebpay && p.paymentGateway==="newebpay")fail("REFUND_ECPAY_CREDIT_REQUIRED","BAD_REQUEST");
      if(deps.newebpay) await deps.newebpay.authorize(c);
      const journal = readPaymentRefundJournal(p);
      const requestHash = hash({ paymentId: p.id, ownerId, requested });
      const prior = journal.intents.find(i => i.operationKey === operationKey);
      if (prior) {
        if (prior.requestHash !== requestHash) fail("REFUND_KEY_PAYLOAD_MISMATCH");
        return { intent: prior, mayDispatch: false };
      }
      assertNoUnresolvedPaymentRefund(p);
      const providerTradeNo=deps.newebpay?p.newebpayTradeNo:p.ecpayTradeNo;
      if ((deps.newebpay?!["credit_card","newebpay_credit"].includes(p.paymentMethod):p.paymentMethod !== "credit_card") || (deps.newebpay?p.paymentGateway!=="newebpay":p.paymentGateway !== "ecpay" && p.paymentGateway !== null) || !providerTradeNo || !p.merchantTradeNo) fail("REFUND_ECPAY_CREDIT_REQUIRED", "BAD_REQUEST");
      if (p.status !== "paid" || !(p.paymentDate instanceof Date) || !Number.isFinite(p.paymentDate.getTime()) || p.paymentDate > now()) fail("REFUND_CONFIRMED_PAYMENT_REQUIRED");
      const paid = exactRewardMoneyCents(p.amount), cumulative = exactRewardMoneyCents(p.refundAmount ?? "0");
      if (cumulative > paid || requested > paid - cumulative) fail("REFUND_REMAINING_AMOUNT_EXCEEDED", "BAD_REQUEST");
      let newebpayRefund:NewebpayRefundMetadata|undefined;
      if(deps.newebpay) {
        if(!c.shipment || !c.cancelledOriginalRefundReady || c.shipment.revision!==deps.newebpay.expectedRevision || cumulative!==deps.newebpay.expectedRefundedMoneyCents) fail("REFUND_CANCELLED_ORIGINAL_REVISION_REQUIRED");
        if(!newebpaySnapshot || newebpaySnapshot.merchantTradeNo!==p.merchantTradeNo || newebpaySnapshot.tradeNo!==providerTradeNo || newebpaySnapshot.paidMoneyCents!==paid) fail("REFUND_ORIGINAL_PROVIDER_QUERY_REQUIRED");
        newebpayRefund={version:1,actorId:deps.newebpay.actorId,action:selectNewebpayRefundAction(newebpaySnapshot,requested,cumulative),before:newebpaySnapshot};
      }
      if (c.shipment && (c.shipment.completedAt || c.shipment.deliveredAt || !["PENDING", "PENDING_PAYMENT", "AWAITING_REVIEW", "CANCELLED", "RETURNED"].includes(c.shipment.status) || !(deps.newebpay&&c.cancelledOriginalRefundReady) && (c.shipment.invoiceNumber || c.shipment.invoiceDate || c.shipment.invoiceStatus))) fail("REFUND_INVOICE_OR_SHIPPING_RESTRICTED");
      if(deps.queryOriginal && !deps.newebpay) {
        if(!providerSnapshot||providerSnapshot.merchantTradeNo!==p.merchantTradeNo||providerSnapshot.tradeNo!==p.ecpayTradeNo||providerSnapshot.paidMoneyCents!==paid)fail("REFUND_ORIGINAL_PROVIDER_QUERY_REQUIRED");
        assertActionRApplicable(providerSnapshot,requested,cumulative,now());
      }
      const successful = journal.intents.filter(i => i.state === "SUCCESS");
      const trustedCumulative = successful.reduce((n, i) => exact(n + i.amountMoneyCents), 0);
      const priorMain = successful.reduce((n, i) => exact(n + (i.mainMoneyCents ?? 0)), 0);
      let main: number | null = null, decisionReference = "LEGACY_OFF_AMOUNT_REQUEST";
      let decision:TrustedRefundDecision|null=null;
      if (c.shipment && (c.rewardsOn || object(c.shipment.breakdownJson).transportProtectionCandidateSelectionId!==undefined)) {
        const split = readShipmentRewardSplit(c.shipment);
        if (!split || split.totalMoneyCents + exactRewardMoneyCents(c.shipment.paymentSurcharge ?? "0") !== paid || trustedCumulative !== cumulative || successful.some(i => i.mainMoneyCents === null)) fail("REFUND_TRUSTED_SPLIT_OR_HISTORY_REQUIRED", "PRECONDITION_FAILED");
        if (requested === paid - cumulative) {
          main = exact(split.mainShippingMoneyCents - priorMain);
          decisionReference = `ORIGINAL_SERVER_SPLIT_FULL_REMAINDER:${c.shipment.id}:${c.shipment.revision}`;
        } else {
          if (!deps.resolveDecision) fail("REFUND_TRUSTED_PARTIAL_DECISION_REQUIRED", "PRECONDITION_FAILED");
          const d = await deps.resolveDecision(c, requested, cumulative, operationKey);
          if (!d.reference || d.paymentId !== p.id || d.ownerId !== ownerId || d.shipmentId !== c.shipment.id || d.amountMoneyCents !== requested || d.priorRefundedMoneyCents !== cumulative) fail("REFUND_TRUSTED_DECISION_MISMATCH");
          decision=d;
          main = exact(d.mainMoneyCents); decisionReference = d.reference;
        }
        if (main > requested || priorMain + main > split.mainShippingMoneyCents || trustedCumulative - priorMain + requested - main > paid - split.mainShippingMoneyCents) fail("REFUND_MAIN_ALLOCATION_EXCEEDED");
      }
      const finalUnitAllocations=await deps.allocateUnits?.(c,main,decision);
      const intent: RefundIntent = { operationKey, requestHash, paymentId: p.id, ownerId, merchantTradeNo: p.merchantTradeNo, providerTradeNo, paidMoneyCents: paid, amountMoneyCents: requested, priorRefundedMoneyCents: cumulative, priorMainMoneyCents: priorMain, mainMoneyCents: main, decisionReference, state: "DISPATCHING", reservedAt: now().toISOString(), completedAt: null, responseHash: null,rewardReversalRequired:c.rewardsOn,...(providerSnapshot?{providerSnapshot}:{}),...(newebpayRefund?{newebpayRefund}:{}),...(finalUnitAllocations?{finalUnitAllocations}:{}) };
      journal.intents.push(intent); await deps.save(c, journal, intent);
      return { intent, mayDispatch: true };
    });
  }
  async function finish(reference: RefundIntent, outcome: EcpayRefundResult & {newebpaySnapshot?:NewebpayRefundSnapshot}) {
    return deps.transaction(reference.paymentId, reference.ownerId, async c => {
      const p = c.payment, journal = readPaymentRefundJournal(p), intent = journal.intents.find(i => i.operationKey === reference.operationKey);
      if (!intent || intent.requestHash !== reference.requestHash || intent.paymentId !== p.id || intent.ownerId !== p.userId || intent.merchantTradeNo !== p.merchantTradeNo || intent.providerTradeNo !== (intent.newebpayRefund?p.newebpayTradeNo:p.ecpayTradeNo) || !!intent.newebpayRefund!==(p.paymentGateway==="newebpay") || intent.paidMoneyCents !== exactRewardMoneyCents(p.amount) || ["amountMoneyCents", "priorRefundedMoneyCents", "priorMainMoneyCents", "mainMoneyCents", "decisionReference", "reservedAt"].some(key => intent[key as keyof RefundIntent] !== reference[key as keyof RefundIntent])) fail("REFUND_INTENT_IDENTITY_MISMATCH");
      if(intent.rewardReversalRequired!==reference.rewardReversalRequired||!isDeepStrictEqual(intent.providerSnapshot,reference.providerSnapshot)||!isDeepStrictEqual(intent.finalUnitAllocations,reference.finalUnitAllocations)||!isDeepStrictEqual(intent.newebpayRefund,reference.newebpayRefund))fail("REFUND_INTENT_IDENTITY_MISMATCH");
      if (!["SUCCESS", "FAILED", "UNKNOWN"].includes(outcome.outcome) || outcome.outcome !== "UNKNOWN" && (!outcome.responseHash || !/^[a-f0-9]{64}$/.test(outcome.responseHash))) fail("REFUND_PROVIDER_EVIDENCE_REQUIRED");
      if (["SUCCESS", "FAILED"].includes(intent.state)) return { success: intent.state === "SUCCESS", state: intent.state, retryAllowed: false as const };
      if(intent.newebpayRefund) {
        if(outcome.newebpaySnapshot && !validateNewebpayRefundMetadata({...intent.newebpayRefund,latest:outcome.newebpaySnapshot},{merchantTradeNo:intent.merchantTradeNo,tradeNo:intent.providerTradeNo,paidMoneyCents:intent.paidMoneyCents})) fail("REFUND_NEWEBPAY_QUERY_COMPLETION_REQUIRED");
        if(outcome.outcome==="FAILED" || outcome.outcome==="SUCCESS" && (!outcome.newebpaySnapshot || !matchNewebpayRefundCompletion(intent.newebpayRefund.before,outcome.newebpaySnapshot,intent.newebpayRefund.action,intent.amountMoneyCents))) fail("REFUND_NEWEBPAY_QUERY_COMPLETION_REQUIRED");
        if(outcome.newebpaySnapshot) intent.newebpayRefund={...intent.newebpayRefund,latest:outcome.newebpaySnapshot,checkedAt:now().toISOString()};
      }
      if (exactRewardMoneyCents(p.refundAmount ?? "0") !== intent.priorRefundedMoneyCents) fail("REFUND_CUMULATIVE_CHANGED");
      const at = now();
      intent.state = outcome.outcome; intent.completedAt = at.toISOString(); intent.responseHash = outcome.responseHash;
      const cumulative = outcome.outcome === "SUCCESS" ? exact(intent.priorRefundedMoneyCents + intent.amountMoneyCents) : undefined;
      if (outcome.outcome === "SUCCESS" && intent.mainMoneyCents !== null) {
        if(intent.rewardReversalRequired!==false&&!c.rewardsOn)fail("REFUND_REWARD_STAGE_CHANGED","PRECONDITION_FAILED");
        if (!c.shipment || !c.rewardsOn && object(c.shipment.breakdownJson).transportProtectionCandidateSelectionId===undefined) fail("REFUND_REWARD_STAGE_CHANGED", "PRECONDITION_FAILED");
        const split = readShipmentRewardSplit(c.shipment);
        if (!split || split.totalMoneyCents + exactRewardMoneyCents(c.shipment.paymentSurcharge ?? "0") !== intent.paidMoneyCents || intent.priorMainMoneyCents + intent.mainMoneyCents > split.mainShippingMoneyCents) fail("REFUND_ORIGINAL_SPLIT_CHANGED");
        if(c.rewardsOn)await deps.reverse(c, intent, exact(intent.priorMainMoneyCents + intent.mainMoneyCents), at);
      }
      await deps.save(c, journal, intent, cumulative);
      return { success: outcome.outcome === "SUCCESS", state: outcome.outcome, retryAllowed: false as const };
    });
  }
  return { reserve, finish, async refund(input: { paymentId: number; amount: number; operationKey?: string }, ownerId: number) {
    const r = await reserve(input, ownerId);
    if (!r.mayDispatch) return { success: r.intent.state === "SUCCESS", state: r.intent.state, retryAllowed: false as const };
    let result: EcpayRefundResult & {newebpaySnapshot?:NewebpayRefundSnapshot};
    try { result = await deps.dispatch(r.intent); } catch { result = { outcome: "UNKNOWN", responseHash: null }; }
    try { return await finish(r.intent, result); } catch {
      // Remote success/local rollback is UNKNOWN, never retryable. Reservation survives.
      try { await finish(r.intent, { outcome: "UNKNOWN", responseHash: result.responseHash }); } catch { /* Durable DISPATCHING also blocks every new key. */ }
      return { success: false, state: "UNKNOWN" as const, retryAllowed: false as const };
    }
  } };
}

/** Default adapter uses existing columns only: no schema creation/new table on OFF path.
 * Entire journal belongs to original locked payment, preserving raw callback response. */
export const originalPaymentRefundDependencies: PaymentRefundDependencies = {
  async transaction(id, ownerId, work) {
    const routing = await getPaymentById(id);
    if (!routing || routing.userId !== ownerId) fail("REFUND_PAYMENT_NOT_FOUND", "FORBIDDEN");
    return withTransaction(async (tx: ShipmentTx) => {
      let shipment: Shipment | null = null;
      let paymentRows: Payment[], invoiceRows: typeof invoices.$inferSelect[] = [];
      if (routing.relatedType === "shipment" && routing.relatedId != null) {
        shipment = await lockShipmentRow(tx, routing.relatedId);
        // Completed cancellation deliberately releases original parcel links. Never reuse
        // the live attached-parcel sea settlement guard for the cancelled refund writer.
        if (isV398SeaExpressSnapshot(shipment.breakdownJson) && !(routing.paymentGateway==="newebpay" && shipment.status==="CANCELLED")) {
          const sea = await lockSeaExpressFinancialContext(tx, shipment.id, { role: "MEMBER", id: ownerId }, true);
          if (!sea) fail("REFUND_SEA_CONTEXT_REQUIRED");
          paymentRows = sea.payments; invoiceRows = sea.invoices;
        } else {
          paymentRows = await tx.select().from(payments).where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipment.id))).orderBy(asc(payments.id)).for("update");
          invoiceRows = await tx.select().from(invoices).where(eq(invoices.shipmentId, shipment.id)).orderBy(asc(invoices.id)).for("update");
          if (paymentRows.length) await tx.select().from(bankTransfers).where(inArray(bankTransfers.paymentId, paymentRows.map(p => p.id))).orderBy(asc(bankTransfers.id)).for("update");
        }
      } else paymentRows = await tx.select().from(payments).where(eq(payments.id, id)).for("update");
      const p = paymentRows.find(p => p.id === id);
      if (!p || p.userId !== ownerId || p.relatedType !== routing.relatedType || p.relatedId !== routing.relatedId || shipment && shipment.userId !== ownerId) fail("REFUND_LOCKED_IDENTITY_MISMATCH", "FORBIDDEN");
      if (p.relatedType === "shipment" && !shipment) fail("REFUND_SHIPMENT_PARENT_REQUIRED");
      const newebpay=p.paymentGateway==="newebpay";
      const cancelledOriginalRefundReady=!!(newebpay && shipment && exactRewardMoneyCents(p.amount)===exactRewardMoneyCents(shipment.totalCost)+exactRewardMoneyCents(shipment.paymentSurcharge??"0") && invoiceRows.every(i=>exactRewardMoneyCents(i.totalAmount)===exactRewardMoneyCents(p.amount)) && await cancelledOriginalNewebpayRefundReady(tx,shipment,invoiceRows));
      if (shipment && (paymentRows.length !== 1 || !newebpay && invoiceRows.length)) fail("REFUND_INVOICE_OR_MULTIPAYMENT_RESTRICTED");
      if (!newebpay && shipment && (shipment.completedAt || shipment.deliveredAt || !["PENDING", "PENDING_PAYMENT", "AWAITING_REVIEW", "CANCELLED", "RETURNED"].includes(shipment.status) || shipment.invoiceNumber || shipment.invoiceDate || shipment.invoiceStatus)) fail("REFUND_INVOICE_OR_SHIPPING_RESTRICTED");
      const rewardsOn = shipment ? await agentRewardBusinessReady(tx as Parameters<typeof agentRewardBusinessReady>[0]) : false;
      if (rewardsOn && !(await tx.execute(sql`SELECT to_regclass('agent_reward_system_receipts') AS system_receipts`)).rows[0]?.system_receipts) fail("REFUND_SYSTEM_RECEIPT_SCHEMA_REQUIRED", "PRECONDITION_FAILED");
      const ordinaryRewardAccepted = shipment ? await hasAcceptedOrdinaryReferralReward(tx as Parameters<typeof hasAcceptedOrdinaryReferralReward>[0],shipment) : false;
      return work({ payment: p, shipment, rewardsOn, ordinaryRewardAccepted, tx, cancelledOriginalRefundReady });
    });
  },
  async save(c, journal, intent, cumulative) {
    const raw = c.payment.ecpayResponse;
    const response = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw : { originalProviderResponse: raw };
    const rows = await c.tx!.update(payments).set({ ecpayResponse: { ...response, piggyRefundV1: journal }, ...(cumulative === undefined ? {} : { refundAmount: unitsDecimal(BigInt(cumulative), 2), status: cumulative === intent.paidMoneyCents ? "refunded" as const : "paid" as const }), updatedAt: new Date() }).where(eq(payments.id, c.payment.id)).returning();
    if (rows.length !== 1) fail("REFUND_PAYMENT_WRITE_FAILED");
    // Flat ordinary points forfeit on ANY successful refund, no main-money allocation needed.
    // Includes accepted sources with live ordinary/B flags OFF; UNKNOWN/FAILED cannot expire.
    if (c.shipment && c.ordinaryRewardAccepted && cumulative !== undefined && intent.state === "SUCCESS") await expireShipmentOrdinaryReferralReward(c.tx! as Parameters<typeof expireShipmentOrdinaryReferralReward>[0],c.shipment,{evidenceReference:`CONFIRMED:payment_refund:${intent.paymentId}:${intent.operationKey}:${intent.responseHash}`,at:new Date(intent.completedAt!),actorId:null});
    if(c.shipment){c.payment=rows[0];const {captureApprovedOriginalProtectionRefund}=await import("./paymentRefundCompletion");await captureApprovedOriginalProtectionRefund(c,intent);}
  },
  async reverse(c, i, cumulativeMain, at) {
    await captureShipmentAgentRewardRefund(c.tx! as Parameters<typeof captureShipmentAgentRewardRefund>[0], c.shipment!, { eventId: `payment_refund_${hash({ paymentId: i.paymentId, operationKey: i.operationKey })}`, evidenceReference: `CONFIRMED:payment_refund:${i.paymentId}:${i.operationKey}:${i.responseHash}`, originalReceipt: "CONFIRMED", occurredAt: at, cumulativeRefundedMainShippingMoneyCents: cumulativeMain, actorId: null, returnSpend: false });
  },
  async resolveDecision(c, amount, prior, operationKey) {
    const tx = c.tx!;
    if (!(await tx.execute(sql`SELECT to_regclass('payment_refund_decisions') AS decisions`)).rows[0]?.decisions) return fail("REFUND_TRUSTED_PARTIAL_DECISION_REQUIRED", "PRECONDITION_FAILED");
    const rows = (await tx.execute(sql`SELECT d.*,u.role,u."isActive" FROM payment_refund_decisions d JOIN users u ON u.id=d.approved_by WHERE d.payment_id=${c.payment.id} AND d.amount_money_cents=${amount} AND d.prior_refunded_money_cents=${prior} FOR UPDATE OF d FOR SHARE OF u`)).rows;
    const d = rows[0];
    if (rows.length !== 1 || d.role !== 'admin' || d.isActive !== true || Number(d.shipment_id) !== c.shipment!.id || Number(d.owner_id) !== c.payment.userId || Number(d.shipment_revision) !== c.shipment!.revision || !d.evidence_reference || !Number.isFinite(new Date(String(d.approved_at)).getTime()) || new Date(String(d.approved_at)) > new Date() || d.consumed_operation_key) return fail("REFUND_TRUSTED_PARTIAL_DECISION_REQUIRED", "PRECONDITION_FAILED");
    const reserved = await tx.execute(sql`UPDATE payment_refund_decisions SET consumed_operation_key=${operationKey} WHERE reference=${d.reference} AND consumed_operation_key IS NULL RETURNING reference`);
    if (reserved.rows.length !== 1) return fail("REFUND_DECISION_RESERVATION_CONFLICT");
    const selection=object(c.shipment!.breakdownJson).transportProtectionCandidateSelectionId;
    let units:RefundUnitAllocation[]|undefined;
    if(selection!==undefined){const allocation=(await tx.execute(sql`SELECT allocations FROM payment_refund_decision_units WHERE reference=${d.reference}`)).rows;if(allocation.length!==1||!Array.isArray(allocation[0].allocations))fail("REFUND_TRUSTED_FINAL_UNIT_ALLOCATION_REQUIRED");units=allocation[0].allocations as RefundUnitAllocation[];}
    return { reference: String(d.reference), paymentId: c.payment.id, ownerId: c.payment.userId, shipmentId: c.shipment!.id, amountMoneyCents: Number(d.amount_money_cents), mainMoneyCents: Number(d.main_money_cents), priorRefundedMoneyCents: Number(d.prior_refunded_money_cents),units };
  },
  queryOriginal: identity=>queryOriginalCredit(identity),
  async allocateUnits(c,main,decision){
    if(!c.shipment||object(c.shipment.breakdownJson).transportProtectionCandidateSelectionId===undefined)return undefined;
    const {originalRefundUnitBalances,validateApprovedUnits}=await import("./paymentRefundCompletion");
    const b=await originalRefundUnitBalances(c);if(!b||main===null)fail("REFUND_TRUSTED_FINAL_UNIT_ALLOCATION_REQUIRED");
    return validateApprovedUnits(decision?.units??b.units.filter(u=>u.cashCents>0),b.units,main);
  },
  dispatch: i => creditCardRefund(i.merchantTradeNo, i.providerTradeNo, i.amountMoneyCents / 100),
};
export const refundOriginalPayment = createPaymentRefundService(originalPaymentRefundDependencies).refund;
export { readAdminShipmentRefund, refundAdminShipmentPayment, checkAdminShipmentRefund } from "./newebpayRefundAdmin";
