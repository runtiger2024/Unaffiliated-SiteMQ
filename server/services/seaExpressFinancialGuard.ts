import { readSeaZeroCoinPaidTx, writeSeaZeroCoinPaidTx } from "./seaCoinZeroFunding";
import { cashHash } from "./cashWalletMath";
import { readShipmentZeroCouponPaidTx, writeShipmentZeroCouponPaidTx } from "./shipmentCouponFunding";
import { seaFundingSnapshot, readVerifiedSeaFundingTx, prepareSeaFundingTx, writeSeaCashFundingTx, seaFundingHash, newSeaCashOperationId, type SeaFundingInput, type SeaFundingSnapshot } from "./seaExpressFunding";
import { readVerifiedSeaSurchargeTx, readSeaSurchargePolicyTx, seaSurchargeIdentity, seaSurchargeRequestHash, seaSurchargeReceiptHash, SEA_SURCHARGE_SLOT, type SeaSurchargeReceipt } from "./seaExpressSurcharge";
import { checkoutCentsToDecimal, checkoutDecimalToCents } from "./checkoutTotals";
import { TRPCError } from "@trpc/server";
import { savedPointsSnapshot } from "./shipmentPointsMath";
import { createHash } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { activityLogs, bankTransfers, invoices, packages, payments, shipmentStatusEvents, shipments, users, type BankTransfer, type Invoice, type Payment, type Shipment, type ShipmentStatusEvent } from "../../drizzle/schema";
import { decimalUnits, unitsDecimal } from "../../shared/mallV397Pricing";
import { withTransaction } from "../db";
import { lockShipmentRow, validateShipmentStatusSources, hasFullOriginalShipmentPayment, type ShipmentTx } from "./shipmentCompletion";
import { updateShipmentLocked } from "./shipmentLifecycle";
import { assertSeaSettlementReady, assertSeaSourcesUnchanged, isV398SeaExpressSnapshot, type VerifiedSeaSettlement } from "./seaExpressSettlement";
import { readShipmentCashFundingTx, assertCashTransferEvidence, assertFullCashPaidEvidence, type CashFunding } from "./cashWalletFunding";
import { hasExternalPaymentEvidence } from "./v414ProofEligibility";
import { projectSeaExpressInvoiceAmounts, sameSeaInvoiceAmountBasis, assertSeaInvoiceDispatchPrecision, seaInvoiceTaxAmounts, type SeaInvoiceAmounts, type SeaInvoiceAmountBasis } from "./seaExpressInvoiceAmounts";

/** Server-only actors. STAFF must come from an authorized finance procedure;
 * VERIFIED_PROVIDER only from an authenticated callback/query adapter, never a public DTO. */
export type SeaFinancialActor = { role: "MEMBER"; id: number } | { role: "STAFF"; id: number; userId: number } | { role: "VERIFIED_PROVIDER"; userId: number };
export interface SeaFinancialTarget { relatedType: "shipment" | "wallet_topup" | "furniture"; relatedId?: number | null }
export type SeaFinancialResult<T> = { handled: false } | { handled: true; value: T };
export type SeaPaymentGateway = "transfer" | "ecpay" | "newebpay" | "sinopac";
export interface SeaFinancialIdentity { shipmentId: number; userId: number; confirmedRevision: number; snapshotHash: string; amount: string; paymentIdentityVersion?: 2; surchargeReceiptHash?: string }
/** Shipment creation historically omits gateway and receives the ecpay schema default.
 * A label is not payment authority: callers must still verify canonical identity,
 * original amount/funding and the absence of actual external payment evidence. */
export function isCashTransferGatewayLabel(p: Pick<Payment, "paymentMethod" | "paymentGateway">): boolean {
  return p.paymentMethod === "transfer" && [null, "transfer", "ecpay"].includes(p.paymentGateway);
}
export interface SeaFinancialContext {
  tx: ShipmentTx; shipment: Shipment; settlement: VerifiedSeaSettlement;
  identity: SeaFinancialIdentity; payments: Payment[]; invoices: Invoice[]; transfers: BankTransfer[];
  cashFunding: CashFunding;
  surchargeReceipt: SeaSurchargeReceipt | null;
  /** v1 binds saved net; v2 binds receipt total. Neither is a cash-offset invoice amount. */
  invoiceAmounts: SeaInvoiceAmounts;
}
function error(message: string, code: "BAD_REQUEST" | "CONFLICT" | "PRECONDITION_FAILED" | "FORBIDDEN" = "CONFLICT"): never { throw new TRPCError({ code, message }); }
const positiveId = (id: unknown): id is number => typeof id === "number" && Number.isSafeInteger(id) && id > 0;
function object(value: unknown): Record<string, unknown> { return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
function stable(value: unknown): string {
  if (value === undefined) return "null";
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value !== null && typeof value === "object") return `{${Object.entries(object(value)).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${JSON.stringify(key)}:${stable(value)}`).join(",")}}`;
  return JSON.stringify(value);
}
export function seaFinancialAmount(value: unknown): string {
  if (typeof value !== "string" && (typeof value !== "number" || !Number.isFinite(value))) return error("SEA_AMOUNT_INVALID", "BAD_REQUEST");
  try { return unitsDecimal(decimalUnits(String(value), 2, 10), 2); } catch { return error("SEA_AMOUNT_INVALID", "BAD_REQUEST"); }
}
export function assertSeaFinancialAmount(value: unknown, canonical: string): void {
  if (seaFinancialAmount(value) !== canonical) error("SEA_CANONICAL_AMOUNT_MISMATCH", "BAD_REQUEST");
}
function authorize(row: Shipment, actor: SeaFinancialActor): void {
  const owner = actor.role === "MEMBER" ? actor.id : actor.userId;
  if (!positiveId(owner) || actor.role !== "VERIFIED_PROVIDER" && !positiveId(actor.id)) error("SEA_FINANCIAL_ACTOR_INVALID", "FORBIDDEN");
  if (row.userId !== owner) error("SEA_SHIPMENT_OWNER_MISMATCH", "FORBIDDEN");
}
/** The mutex is always the parent shipment row, INCLUDING when payments is empty.
 * Existing confirmation already uses lockShipmentRow. All participating writers must
 * lock shipment -> payments(id ASC) -> invoices(id ASC) -> transfers(id ASC).
 * Caller supplies an actual transaction; no provider or nested transaction here. */
export async function lockSeaExpressFinancialContext(tx: ShipmentTx, shipmentId: number, actor: SeaFinancialActor, internalRefundWriter = false): Promise<SeaFinancialContext | null> {
  if (!positiveId(shipmentId)) return error("SEA_SHIPMENT_ID_REQUIRED", "BAD_REQUEST");
  const shipment = await lockShipmentRow(tx, shipmentId);
  if (!isV398SeaExpressSnapshot(shipment.breakdownJson)) return null;
  authorize(shipment, actor);
  const fundingSnapshot = seaFundingSnapshot(shipment);
  const settlement = assertSeaSettlementReady(fundingSnapshot ? {...shipment,totalCost:Number(checkoutCentsToDecimal(BigInt(fundingSnapshot.grossCents))),pointsDiscount:"0",pointsUsed:"0"} : shipment);
  if (!settlement) return error("SEA_SETTLEMENT_REQUIRED", "PRECONDITION_FAILED");
  const points = savedPointsSnapshot(shipment);
  if (["piggyCoinRedemption","piggyCoinItemRedemption","agentRewardSpend"].some(k=>object(shipment.breakdownJson)[k]!==undefined)) error("SEA_SAVED_FUNDING_VERSION_UNSUPPORTED", "PRECONDITION_FAILED");
  const amount = fundingSnapshot ? checkoutCentsToDecimal(BigInt(fundingSnapshot.netCents)) : points ? points.netAmount : seaFinancialAmount(settlement.finalTotal);
  // Saved discount is already included. Unknown coin/points versions never fall back to zero.
  for (const value of points || fundingSnapshot ? [] : [shipment.pointsUsed, shipment.pointsDiscount]) if (seaFinancialAmount(value ?? "0") !== "0.00") error("SEA_NONCANONICAL_ADJUSTMENT", "PRECONDITION_FAILED");
  if (shipment.transactionId !== null) error("SEA_WALLET_PATH_NOT_SUPPORTED", "PRECONDITION_FAILED");
  const paymentRows = await tx.select().from(payments).where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipment.id))).orderBy(asc(payments.id)).for("update");
  const invoiceRows = await tx.select().from(invoices).where(eq(invoices.shipmentId, shipment.id)).orderBy(asc(invoices.id)).for("update");
  const ids = paymentRows.map(p => p.id);
  const transferRows = ids.length ? await tx.select().from(bankTransfers).where(inArray(bankTransfers.paymentId, ids)).orderBy(asc(bankTransfers.id)).for("update") : [];
  const baseIdentity: SeaFinancialIdentity = { shipmentId: shipment.id, userId: shipment.userId, confirmedRevision: settlement.packingVerification.confirmedRevision, snapshotHash: createHash("sha256").update(stable(shipment.breakdownJson)).digest("hex"), amount };
  if(fundingSnapshot) await readVerifiedSeaFundingTx(tx,shipment,paymentRows);
  const surchargeReceipt = await readVerifiedSeaSurchargeTx(tx, shipment, paymentRows, baseIdentity);
  if (!surchargeReceipt && seaFinancialAmount(shipment.paymentSurcharge ?? "0") !== "0.00") error("SEA_NONCANONICAL_ADJUSTMENT", "PRECONDITION_FAILED");
  const cashFunding = await readShipmentCashFundingTx(tx, shipment, paymentRows);
  if(fundingSnapshot && (fundingSnapshot.cashCents!=="0" ? cashFunding.kind==="NONE" || cashFunding.version!==2 || cashFunding.operationId!==fundingSnapshot.cashOperationId || cashFunding.fundingReceiptHash!==fundingSnapshot.receiptHash : cashFunding.kind!=="NONE"))error("SEA_FUNDING_CASH_ORIGINAL_RECEIPT_REQUIRED");
  if (surchargeReceipt && cashFunding.kind !== "NONE" && cashFunding.version !== 2) error("SEA_SURCHARGE_CASH_VERSION_UNSUPPORTED", "PRECONDITION_FAILED");
  const identity = surchargeReceipt ? seaSurchargeIdentity(baseIdentity, surchargeReceipt) : baseIdentity;
  if (cashFunding.kind !== "NONE" && cashFunding.version !== 2 && (cashFunding.releaseOperationId || paymentRows.length !== 1 || paymentRows[0].merchantTradeNo !== `TRANSFER-${shipment.shipmentNo}` || hasExternalPaymentEvidence(paymentRows[0]) || !isCashTransferGatewayLabel(paymentRows[0]))) error("SEA_CASH_PAYMENT_IDENTITY_MISMATCH");
  if (cashFunding.kind === "CASH_FULL" && transferRows.length) error("SEA_FULL_CASH_TRANSFER_FORBIDDEN");
  for (const p of paymentRows) {
    if (p.userId !== shipment.userId || p.relatedId !== shipment.id || p.relatedType !== "shipment" || !p.merchantTradeNo) error("SEA_PAYMENT_IDENTITY_MISMATCH");
    assertSeaFinancialAmount(p.amount, identity.amount);
    if (!internalRefundWriter) (await import("./paymentRefund")).assertNoUnresolvedPaymentRefund(p);
  }
  let invoiceAmounts: SeaInvoiceAmounts;
  try { invoiceAmounts = projectSeaExpressInvoiceAmounts({ paymentAmount: identity.amount, surchargeReceipt, totalCost: shipment.totalCost, paymentSurcharge: shipment.paymentSurcharge ?? "0", pointsDiscount: shipment.pointsDiscount ?? "0", cashFunding }); }
  catch { return error("SEA_INVOICE_PAYMENT_BASIS_MISMATCH", "PRECONDITION_FAILED"); }
  for (const t of transferRows) {
    if (t.userId !== shipment.userId || !ids.includes(t.paymentId ?? -1)) error("SEA_TRANSFER_IDENTITY_MISMATCH");
    assertSeaFinancialAmount(t.amount, cashFunding.kind === "MIXED" ? unitsDecimal(BigInt(cashFunding.transferCents), 2) : identity.amount);
  }
  await validateShipmentStatusSources(tx, shipment);
  const sourceRows = await tx.select().from(packages).where(eq(packages.shipmentId, shipment.id)).orderBy(asc(packages.id)).for("update");
  if (sourceRows.length !== shipment.packageCount || sourceRows.some(p => p.userId !== shipment.userId || p.warehouseId !== shipment.warehouseId || !["SHIPPED", "IN_SHIPMENT", "DELIVERED"].includes(p.status))) error("SEA_SOURCE_IDENTITY_MISMATCH");
  assertSeaSourcesUnchanged(settlement.context, sourceRows);
  const c: SeaFinancialContext = { tx, shipment, settlement, identity, payments: paymentRows, invoices: invoiceRows, transfers: transferRows, cashFunding, invoiceAmounts, surchargeReceipt };
  if (surchargeReceipt) {
    const { readCurrentSeaInvoiceQuoteTx } = await import("./seaExpressInvoiceApp");
    const q = await readCurrentSeaInvoiceQuoteTx(c);
    if ((q?.quoteRevision ?? null) !== surchargeReceipt.quoteRevision || (q?.digest ?? null) !== surchargeReceipt.quoteDigest) error("SEA_SURCHARGE_QUOTE_MISMATCH");
    const intent = await readIntent(c, "payment", paymentRows[0].id);
    if (fundingSnapshot && (fundingSnapshot.requestHash!==surchargeReceipt.requestHash||fundingSnapshot.operationKey!==surchargeReceipt.operationKey))error("SEA_FUNDING_SURCHARGE_BINDING_INVALID");
    if (!intent || intent.key !== surchargeReceipt.merchantTradeNo || (cashFunding.kind!=="CASH_FULL" && intent.gateway !== surchargeReceipt.gateway)) error("SEA_SURCHARGE_ORIGINAL_INTENT_REQUIRED");
  }
  // New intents bind actual paid amount/funding. Legacy originals retain their old
  // full-fee face and cannot be rewritten to the new policy during a read.
  for (const i of invoiceRows) await assertSeaInvoiceRow(c, i);
  return c;
}
/** Returns handled:false for all non-V398 paths. Execute legacy OUTSIDE this transaction.
 * This low-level callback is for same-tx local mutation/reservation, NOT provider IO. */
export async function withSeaExpressFinancialTransaction<T>(target: SeaFinancialTarget, actor: SeaFinancialActor, mutate: (context: SeaFinancialContext) => Promise<T>): Promise<SeaFinancialResult<T>> {
  if (target.relatedType !== "shipment") return { handled: false };
  if (!positiveId(target.relatedId)) return error("SEA_SHIPMENT_ID_REQUIRED", "BAD_REQUEST");
  return withTransaction(async (tx: ShipmentTx) => {
    const context = await lockSeaExpressFinancialContext(tx, target.relatedId!, actor);
    return context ? { handled: true, value: await mutate(context) } : { handled: false };
  });
}

export type SeaIntentState = "RESERVED" | "DISPATCHING" | "READY" | "NOT_SENT" | "UNKNOWN" | "PAID" | "ISSUED";
interface Intent extends SeaFinancialIdentity { version: 398; kind: "payment" | "invoice"; recordId: number; key: string; state: SeaIntentState; gateway?: SeaPaymentGateway; paymentId?: number; payload?: SeaInvoicePayload; invoiceAmountBasis?: SeaInvoiceAmountBasis; cashOperationId?: string; cashRequestHash?: string; cashPaidEventId?: number; cashPaidAt?: string; couponReceiptHash?:string; coinReceiptHash?:string }
const states: readonly string[] = ["RESERVED", "DISPATCHING", "READY", "NOT_SENT", "UNKNOWN", "PAID", "ISSUED"];
function intentKey(kind: Intent["kind"], id: number): string { return `sea_fin_${kind}_${id}`; }
function sameIdentity(left: SeaFinancialIdentity, right: SeaFinancialIdentity): boolean { return left.shipmentId === right.shipmentId && left.userId === right.userId && left.confirmedRevision === right.confirmedRevision && left.snapshotHash === right.snapshotHash && left.amount === right.amount && left.paymentIdentityVersion === right.paymentIdentityVersion && left.surchargeReceiptHash === right.surchargeReceiptHash; }
function parseIntent(value: unknown): Intent {
  const row = object(value);
  if (row.version !== 398 || !["payment", "invoice"].includes(String(row.kind)) || !states.includes(String(row.state)) || !positiveId(row.recordId) || typeof row.key !== "string" || !positiveId(row.shipmentId) || !positiveId(row.userId) || !positiveId(row.confirmedRevision) || typeof row.snapshotHash !== "string" || !/^[a-f0-9]{64}$/.test(row.snapshotHash) || typeof row.amount !== "string") return error("SEA_INTENT_MALFORMED");
  if (["cashOperationId", "cashRequestHash", "cashPaidEventId", "cashPaidAt"].some(k => k in row) && (row.kind !== "payment" || row.state !== "PAID" || row.gateway !== undefined || typeof row.cashOperationId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(row.cashOperationId) || typeof row.cashRequestHash !== "string" || !/^[a-f0-9]{64}$/.test(row.cashRequestHash) || !positiveId(row.cashPaidEventId) || typeof row.cashPaidAt !== "string" || !Number.isFinite(Date.parse(row.cashPaidAt)))) return error("SEA_CASH_INTENT_MALFORMED");
  if (row.cashOperationId !== undefined && Object.keys(row).some(k => !["version", "kind", "recordId", "key", "state", "shipmentId", "userId", "confirmedRevision", "snapshotHash", "amount", "cashOperationId", "cashRequestHash", "cashPaidEventId", "cashPaidAt", "paymentIdentityVersion", "surchargeReceiptHash"].includes(k))) return error("SEA_CASH_INTENT_NONCANONICAL_FIELDS");
  if (row.paymentIdentityVersion !== undefined || row.surchargeReceiptHash !== undefined) {
    if (row.paymentIdentityVersion !== 2 || typeof row.surchargeReceiptHash !== "string" || !/^[a-f0-9]{64}$/.test(row.surchargeReceiptHash)) error("SEA_INTENT_SURCHARGE_VERSION_INVALID");
  }
  return row as unknown as Intent;
}
async function readIntent(c: SeaFinancialContext, kind: Intent["kind"], id: number): Promise<Intent | null> {
  const rows = await c.tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId, c.shipment.id), eq(shipmentStatusEvents.dedupeKey, intentKey(kind, id)))).for("update");
  if (!rows.length) return null;
  if (rows.length !== 1 || rows[0].action !== "SEA_FINANCIAL_INTENT" || rows[0].userId !== c.shipment.userId) return error("SEA_INTENT_IDENTITY_MISMATCH");
  const intent = parseIntent(rows[0].metadata);
  if (!sameIdentity(intent, c.identity) || intent.kind !== kind || intent.recordId !== id) return error("SEA_INTENT_SNAPSHOT_MISMATCH");
  if (Object.prototype.hasOwnProperty.call(intent, "invoiceAmountBasis") && (kind !== "invoice" || !sameSeaInvoiceAmountBasis(intent.invoiceAmountBasis, c.invoiceAmounts.basis))) error("SEA_INVOICE_AMOUNT_BASIS_MISMATCH");
  if (kind === "payment" && c.cashFunding.kind === "CASH_FULL") {
    if (rows[0].source !== "sea_financial_guard" || rows[0].shipmentRevision !== c.cashFunding.appliedRevision || rows[0].status !== "PENDING") error("SEA_FULL_CASH_INTENT_EVENT_MISMATCH");
    await assertSeaFullCashIntent(c, intent);
  }
  else if (intent.cashOperationId !== undefined) error("SEA_CASH_INTENT_WITHOUT_FUNDING");
  if(kind==="payment"&&seaFundingSnapshot(c.shipment)?.netCents==="0"){
    const coin=await readSeaZeroCoinPaidTx(c.tx,c.shipment,c.payments);
    const receipt=coin??await readShipmentZeroCouponPaidTx(c.tx,c.shipment,c.payments);
    if(!receipt||intent.state!=="PAID"||intent.gateway!=="transfer"||(coin?intent.coinReceiptHash!==receipt.receiptHash||intent.couponReceiptHash!==undefined:intent.couponReceiptHash!==receipt.receiptHash||intent.coinReceiptHash!==undefined)||intent.recordId!==receipt.paymentId||intent.key!==c.payments[0]?.merchantTradeNo||rows[0].source!=="sea_financial_guard"||rows[0].shipmentRevision!==receipt.fundingRevision||rows[0].status!=="PENDING")error("SEA_ZERO_COUPON_INTENT_EVIDENCE_REQUIRED");
  }else if(intent.couponReceiptHash!==undefined||intent.coinReceiptHash!==undefined)error("SEA_ZERO_COUPON_INTENT_WITHOUT_FUNDING");
  return intent;
}
async function writeIntent(c: SeaFinancialContext, intent: Intent, exists: boolean): Promise<void> {
  if (exists) {
    const rows = await c.tx.update(shipmentStatusEvents).set({ metadata: { ...intent } }).where(and(eq(shipmentStatusEvents.shipmentId, c.shipment.id), eq(shipmentStatusEvents.dedupeKey, intentKey(intent.kind, intent.recordId)))).returning();
    if (rows.length !== 1) error("SEA_INTENT_WRITE_FAILED");
  } else {
    const rows = await c.tx.insert(shipmentStatusEvents).values({ shipmentId: c.shipment.id, userId: c.shipment.userId, previousStatus: c.shipment.status, status: c.shipment.status, source: "sea_financial_guard", action: "SEA_FINANCIAL_INTENT", dedupeKey: intentKey(intent.kind, intent.recordId), shipmentRevision: c.shipment.revision, metadata: { ...intent } }).returning();
    if (rows.length !== 1) error("SEA_INTENT_WRITE_FAILED");
  }
}
async function fullCashAuthority(c: SeaFinancialContext, payment: Payment) {
  if (c.cashFunding.kind !== "CASH_FULL" || c.payments.length !== 1 || c.payments[0].id !== payment.id || c.transfers.length || hasExternalPaymentEvidence(payment)) error("SEA_FULL_CASH_AUTHORITY_REQUIRED");
  const events = await c.tx.select().from(shipmentStatusEvents).where(eq(shipmentStatusEvents.shipmentId, c.shipment.id)).orderBy(asc(shipmentStatusEvents.id)).for("share");
  const authority = assertFullCashPaidEvidence({ shipment: c.shipment, payment, funding: c.cashFunding, events });
  const event = events.find(e => e.action === "SHIPMENT_CASH_PAID" && e.dedupeKey === `cash_paid_${authority.cashOperationId}`);
  if (events.some(e => (e.dedupeKey?.startsWith("sea_fin_payment_") || e.action === "SEA_FINANCIAL_INTENT" && object(e.metadata).kind === "payment") && e.dedupeKey !== intentKey("payment", payment.id))) error("SEA_FULL_CASH_FOREIGN_PAYMENT_INTENT");
  if (!event || !positiveId(event.id) || (await readProofHistory(c.tx, { kind: "SHIPMENT", id: c.shipment.id })).length) error("SEA_FULL_CASH_PROOF_CONFLICT");
  return { authority, eventId: event.id };
}
async function assertSeaFullCashIntent(c: SeaFinancialContext, intent: Intent): Promise<void> {
  const p = c.payments[0];
  if (!p) error("SEA_FULL_CASH_AUTHORITY_REQUIRED");
  const { authority, eventId } = await fullCashAuthority(c, p);
  if (intent.kind !== "payment" || intent.state !== "PAID" || intent.recordId !== p.id || intent.key !== p.merchantTradeNo || intent.gateway !== undefined || intent.cashOperationId !== authority.cashOperationId || intent.cashRequestHash !== authority.cashRequestHash || intent.cashPaidEventId !== eventId || intent.cashPaidAt !== authority.paidAt) error("SEA_FULL_CASH_INTENT_EVIDENCE_MISMATCH");
}
/** Internal cash callback only, after the parent's original cash-paid event/payment
 * and canonical PENDING transition. Re-lock/re-read within the SAME transaction;
 * supplied funding is a locator, never payment authority. No provider or nested TX. */
export async function recordSeaFullCashPaidIntentTx(tx: ShipmentTx, shipment: Shipment, payment: Payment, cashFunding: CashFunding): Promise<void> {
  if (!isV398SeaExpressSnapshot(shipment.breakdownJson)) return;
  const c = await lockSeaExpressFinancialContext(tx, shipment.id, { role: "MEMBER", id: shipment.userId });
  if (!c || cashFunding.kind !== "CASH_FULL" || c.cashFunding.kind !== "CASH_FULL" || stable(c.cashFunding) !== stable(cashFunding) || c.shipment.revision !== shipment.revision || c.shipment.status !== shipment.status || c.payments.length !== 1 || c.payments[0].id !== payment.id || payment.status !== "paid" || !(payment.paymentDate instanceof Date) || payment.paymentDate.getTime() !== c.payments[0].paymentDate?.getTime() || seaFinancialAmount(payment.amount) !== c.identity.amount) error("SEA_FULL_CASH_CALLBACK_IDENTITY_MISMATCH");
  const p = c.payments[0], prior = await readIntent(c, "payment", p.id);
  const { authority, eventId } = await fullCashAuthority(c, p);
  if (prior) {
    await assertSeaFullCashIntent(c, prior);
    return; // A valid existing PAID intent is read-only; never manufacture replay evidence.
  }
  if (c.shipment.status !== "PENDING" || c.invoices.length || c.shipment.invoiceNumber || c.shipment.invoiceStatus) error("SEA_FULL_CASH_NEW_INTENT_CONFLICT");
  await writeIntent(c, { ...c.identity, version: 398, kind: "payment", recordId: p.id, key: p.merchantTradeNo, state: "PAID", cashOperationId: authority.cashOperationId, cashRequestHash: authority.cashRequestHash, cashPaidEventId: eventId, cashPaidAt: authority.paidAt }, false);
}
/** Only the existing cancellation TX may use this narrow safe transfer reservation
 * exception. False never authorizes release/cancellation. DB failures propagate. */
export async function assertSeaCashCancellationIntentsTx(tx: ShipmentTx, shipment: Shipment, paymentRows: readonly Payment[], intents: readonly ShipmentStatusEvent[]): Promise<boolean> {
  if (!isV398SeaExpressSnapshot(shipment.breakdownJson)) return false;
  try {
    const c = await lockSeaExpressFinancialContext(tx, shipment.id, { role: "MEMBER", id: shipment.userId });
    const newFunding=c ? seaFundingSnapshot(c.shipment) : null;
    if(c && newFunding && c.cashFunding.kind==="NONE"){
      const p=c.payments[0];
      if(c.shipment.id!==shipment.id||c.shipment.revision!==shipment.revision||c.shipment.status!==shipment.status||c.shipment.status!=="PENDING_PAYMENT"||c.invoices.length||c.shipment.invoiceNumber||c.shipment.invoiceStatus||c.shipment.completedAt||c.shipment.loadingDate||c.shipment.containerDate||c.shipment.paymentProof||c.shipment.paymentProofUploadedAt||c.payments.length!==1||paymentRows.length!==1||stable(p)!==stable(paymentRows[0])||p.paymentMethod!=="transfer"||p.paymentGateway!=="transfer"||p.status!=="pending"||p.paymentDate||p.refundAmount||hasExternalPaymentEvidence(p)||c.transfers.length!==1||c.transfers[0].status!=="pending"||c.transfers[0].reviewedAt||c.transfers[0].reviewedBy||c.transfers[0].amount!==c.identity.amount||intents.length!==1)return false;
      const e=intents[0],i=parseIntent(e.metadata);
      if(e.action!=="SEA_FINANCIAL_INTENT"||e.source!=="sea_financial_guard"||e.dedupeKey!==intentKey("payment",p.id)||e.userId!==shipment.userId||i.kind!=="payment"||i.recordId!==p.id||i.key!==p.merchantTradeNo||i.gateway!=="transfer"||i.state!=="RESERVED"||!sameIdentity(i,c.identity)||(await readProofHistory(tx,{kind:"SHIPMENT",id:shipment.id})).length)return false;
      return true;
    }
    if (!c || c.cashFunding.kind !== "MIXED" || c.cashFunding.releaseOperationId || c.shipment.revision !== shipment.revision || c.shipment.status !== shipment.status || !["PENDING_PAYMENT", "AWAITING_REVIEW"].includes(c.shipment.status) || c.shipment.completedAt || c.shipment.deliveredAt || c.shipment.loadingDate || c.shipment.containerDate || c.shipment.invoiceNumber || c.shipment.invoiceStatus || c.shipment.invoiceDate || c.invoices.length || c.payments.length !== 1 || paymentRows.length !== 1 || stable(paymentRows[0]) !== stable(c.payments[0])) return false;
    const p = c.payments[0];
    if (p.status !== "pending" || p.paymentDate || p.refundAmount || hasExternalPaymentEvidence(p) || p.paymentMethod !== "transfer" || p.paymentGateway !== "transfer" || p.merchantTradeNo !== `TRANSFER-${c.shipment.shipmentNo}` || c.transfers.length !== 1) return false;
    assertCashTransferEvidence({ shipment: c.shipment, payment: p, transfers: c.transfers, funding: c.cashFunding, phase: "PENDING" });
    const all = await tx.select().from(shipmentStatusEvents).where(eq(shipmentStatusEvents.shipmentId, shipment.id)).orderBy(asc(shipmentStatusEvents.id)).for("share");
    const stored = all.filter(e => e.action === "SEA_FINANCIAL_INTENT" || e.dedupeKey?.startsWith("sea_fin_"));
    if (stored.length !== 1 || intents.length !== 1 || stable(stored[0]) !== stable(intents[0])) return false;
    const event = stored[0], intent = parseIntent(event.metadata);
    if (event.action !== "SEA_FINANCIAL_INTENT" || event.source !== "sea_financial_guard" || event.shipmentId !== shipment.id || event.userId !== shipment.userId || event.dedupeKey !== intentKey("payment", p.id) || intent.kind !== "payment" || intent.recordId !== p.id || intent.key !== p.merchantTradeNo || intent.gateway !== "transfer" || !["NOT_SENT", "READY", "RESERVED"].includes(intent.state) || !sameIdentity(intent, c.identity) || intent.cashOperationId !== undefined || intent.paymentId !== undefined || intent.payload !== undefined) return false;
    if ((await readProofHistory(tx, { kind: "SHIPMENT", id: shipment.id })).some(e => e.eventType === "APPROVED")) return false;
    return true;
  } catch (e) {
    if (e instanceof TRPCError && ["CONFLICT", "PRECONDITION_FAILED", "BAD_REQUEST", "FORBIDDEN"].includes(e.code)) return false;
    throw e;
  }
}
function paymentGateway(p: Payment): SeaPaymentGateway {
  if (p.paymentMethod === "transfer") return isCashTransferGatewayLabel(p) ? "transfer" : error("SEA_PAYMENT_GATEWAY_INVALID");
  if (["ecpay", "newebpay", "sinopac"].includes(p.paymentGateway ?? "")) return p.paymentGateway as SeaPaymentGateway;
  return error("SEA_PAYMENT_GATEWAY_INVALID");
}
function assertMethod(method: Payment["paymentMethod"], gateway: SeaPaymentGateway): void {
  const methods: Record<SeaPaymentGateway, readonly string[]> = { transfer: ["transfer"], ecpay: ["credit_card", "atm", "cvs_code", "barcode"], newebpay: ["credit_card", "atm", "cvs_code", "newebpay_credit", "newebpay_vacc", "newebpay_cvs"], sinopac: ["sinopac_credit", "sinopac_vacc"] };
  if (!methods[gateway]?.includes(method)) error("SEA_PAYMENT_METHOD_MISMATCH", "BAD_REQUEST");
}
function warehousePending(c: SeaFinancialContext, p: Payment): boolean {
  return p.merchantTradeNo === `TRANSFER-${c.shipment.shipmentNo}` && p.paymentMethod === "transfer" && p.status === "pending" && !p.paymentDate && !p.refundAmount && !p.ecpayTradeNo && !p.newebpayTradeNo && !p.sinopacPayToken && !p.ecpayResponse && !p.newebpayResponse && !p.sinopacResponse && c.transfers.length === 0;
}
export interface SeaPaymentReservation { identity: SeaFinancialIdentity; payment: Payment; transfer: BankTransfer | null; mayDispatch: boolean; state: SeaIntentState }
export interface ReserveSeaPaymentInput extends SeaFinancialTarget {
  canonicalSurcharge?: { appProviderAlias?: true; funding?: SeaFundingInput; operationKey: string; expectedRevision?: number; expectedQuoteRevision?: number; expectedQuoteDigest?: string };
  amount?: unknown; merchantTradeNo: string; paymentMethod: Payment["paymentMethod"]; gateway: SeaPaymentGateway; existingPaymentId?: number;
  transfer?: { bankName?: string; accountLast5?: string; transferDate?: Date; note?: string };
}
/** v2 writer: no prior intent may be repriced, and remote dispatch is outside commit.
 * Old gateways opt in through the controlled checkout bridge; callers cannot submit fee/rate. */
export async function reserveCanonicalSeaSurchargeTx(c: SeaFinancialContext, input: ReserveSeaPaymentInput, actor: SeaFinancialActor): Promise<SeaPaymentReservation> {
  const request = input.canonicalSurcharge!;
  if(request.funding && request.expectedRevision===undefined) error("SEA_FUNDING_EXPECTED_REVISION_REQUIRED","BAD_REQUEST");
  if (actor.role !== "MEMBER" || !/^[A-Za-z0-9_-]{8,128}$/.test(request.operationKey)) error("SEA_SURCHARGE_MEMBER_REQUEST_REQUIRED", "BAD_REQUEST");
  const [member] = await c.tx.select({id:users.id,isActive:users.isActive}).from(users).where(eq(users.id,c.shipment.userId)).for("share");
  if (!member?.isActive) error("SEA_MEMBER_INACTIVE", "FORBIDDEN");
  assertMethod(input.paymentMethod,input.gateway);
  if (!input.merchantTradeNo || input.merchantTradeNo.length>64) error("SEA_TRADE_KEY_INVALID", "BAD_REQUEST");
  if (Object.keys(input).some(k=>["handlingFee","handlingFeeCents","fee","feeCents","rate","paymentSurcharge","totalPaidCents"].includes(k))) error("SEA_SURCHARGE_CLIENT_FEE_FORBIDDEN", "BAD_REQUEST");
  const {readCurrentSeaInvoiceQuoteTx}=await import("./seaExpressInvoiceApp");
  const q=await readCurrentSeaInvoiceQuoteTx(c);
  if (request.expectedQuoteRevision!==undefined && request.expectedQuoteRevision!==q?.quoteRevision || request.expectedQuoteDigest!==undefined && request.expectedQuoteDigest!==q?.digest) error("SEA_QUOTE_REVISION_STALE");
  const requestPayload={expectedRevision:request.expectedRevision??null,expectedQuoteRevision:request.expectedQuoteRevision??null,expectedQuoteDigest:request.expectedQuoteDigest??null,...(request.funding ? {funding:request.funding}:{}),transfer:input.transfer ? {bankName:input.transfer.bankName??null,accountLast5:input.transfer.accountLast5??null,transferDate:input.transfer.transferDate?.toISOString()??null,note:input.transfer.note??null} : null};
  const originalPayment=c.payments[0];
  let merchantTradeNo=input.merchantTradeNo;
  let merchantAlias:SeaSurchargeReceipt["merchantAlias"];
  if(request.appProviderAlias && !c.surchargeReceipt){
    if(input.gateway==='transfer'||!originalPayment||!warehousePending(c,originalPayment)||input.merchantTradeNo!==originalPayment.merchantTradeNo||input.existingPaymentId!==originalPayment.id||!positiveId(originalPayment.id))error("SEA_MERCHANT_ALIAS_SOURCE_INVALID");
    merchantTradeNo=`RPAPP${originalPayment.id.toString(36).toUpperCase()}`;
    const matches=await c.tx.select({id:payments.id}).from(payments).where(eq(payments.merchantTradeNo,merchantTradeNo)).for("update");
    if(matches.some(p=>p.id!==originalPayment.id))error("SEA_MERCHANT_ALIAS_COLLISION");
    merchantAlias={version:1,paymentId:originalPayment.id,shipmentId:c.shipment.id,userId:c.shipment.userId,expectedRevision:c.shipment.revision,originalMerchantTradeNo:originalPayment.merchantTradeNo,providerMerchantTradeNo:merchantTradeNo,originalAmountCents:checkoutDecimalToCents(originalPayment.amount).toString(),originalSnapshotHash:request.funding?cashHash(c.shipment.breakdownJson):c.identity.snapshotHash};
  }
  const requestHash=seaSurchargeRequestHash({requestPayload,shipmentId:c.shipment.id,userId:c.shipment.userId,operationKey:request.operationKey,merchantTradeNo,gateway:input.gateway,paymentMethod:input.paymentMethod});
  if (c.surchargeReceipt) {
    const r=c.surchargeReceipt,p=c.payments[0],prior=await readIntent(c,"payment",p.id);
    if (r.requestHash!==requestHash || r.operationKey!==request.operationKey || input.existingPaymentId!==undefined && input.existingPaymentId!==p.id || request.expectedRevision!==undefined && request.expectedRevision!==r.expectedRevision) error("SEA_SURCHARGE_REPLAY_MISMATCH");
    if (input.amount!==undefined) assertSeaFinancialAmount(input.amount,c.cashFunding.kind!=="NONE"&&c.cashFunding.version===2?checkoutCentsToDecimal(BigInt(c.cashFunding.transferCents)):c.identity.amount);
    if (!prior || prior.state==="UNKNOWN" || prior.state==="DISPATCHING") error("SEA_PROVIDER_RECONCILIATION_REQUIRED");
    if (!["READY","RESERVED","PAID"].includes(prior.state)) error("SEA_SURCHARGE_ORIGINAL_RECOVERY_ONLY");
    return {identity:c.identity,payment:p,transfer:c.transfers[0]??null,mayDispatch:false,state:prior.state};
  }
  if (request.expectedRevision!==undefined && request.expectedRevision!==c.shipment.revision) error("SEA_SHIPMENT_REVISION_STALE");
  if (c.shipment.status!=="PENDING_PAYMENT" || c.shipment.completedAt || c.shipment.paymentProof || c.shipment.paymentProofUploadedAt || c.shipment.loadingDate || c.shipment.containerDate || c.shipment.deliveredAt || c.shipment.invoiceNumber || c.shipment.invoiceDate || c.shipment.invoiceStatus || c.invoices.length || c.transfers.length || c.payments.length>1 || c.identity.amount==="0.00") error("SEA_SURCHARGE_NEW_INTENT_CONFLICT");
  let payment=c.payments[0];
  if (payment && (await readIntent(c,"payment",payment.id) || !warehousePending(c,payment))) error("SEA_SURCHARGE_LEGACY_IDENTITY_IMMUTABLE");
  if (input.existingPaymentId!==undefined && input.existingPaymentId!==payment?.id) error("SEA_PAYMENT_IDENTITY_MISMATCH");
  const funding=request.funding ? await prepareSeaFundingTx(c.tx,c.shipment,c.settlement,request.funding,request.operationKey) : null;
  const base=funding ? funding.net : checkoutDecimalToCents(c.identity.amount),policy=await readSeaSurchargePolicyTx(c.tx,input.gateway,base),total=base+BigInt(policy.handlingFeeCents),totalAmount=checkoutCentsToDecimal(total);
  if(funding && total===funding.cash && input.gateway!=="transfer")error("SEA_FULL_CASH_BANK_REQUIRED");
  if (input.amount!==undefined) assertSeaFinancialAmount(input.amount,checkoutCentsToDecimal(total-(funding?.cash??0n)));
  if (input.gateway!=="transfer" && (total-(funding?.cash??0n))%100n!==0n) error("SEA_GATEWAY_WHOLE_TWD_REQUIRED", "PRECONDITION_FAILED");
  const originalIdentity={...c.identity},expectedRevision=c.shipment.revision;
  let fundingReceipt:SeaFundingSnapshot|null=null;
  if(funding){
    if(!payment) error("SEA_FUNDING_CANONICAL_PAYMENT_REQUIRED");
    const b:Omit<SeaFundingSnapshot,"receiptHash">={version:2,policy:"SEA_FUNDING_V2",unit:"COIN_V1",shipmentId:c.shipment.id,userId:c.shipment.userId,paymentId:payment.id,revision:expectedRevision+1,expectedRevision,operationKey:request.operationKey,requestHash,originalSnapshotHash:cashHash(c.shipment.breakdownJson),grossCents:funding.gross.toString(),itemDiscountCents:funding.itemDiscount.toString(),coinDiscountCents:funding.coinDiscount.toString(),netCents:base.toString(),handlingFeeCents:policy.handlingFeeCents,totalPaidCents:total.toString(),cashCents:funding.cash.toString(),providerCents:(total-funding.cash).toString(),coins:funding.coins,debitLedgerId:funding.debit?.ledgerId??null,coinReceiptId:funding.debit?.receiptId??null,inventoryId:funding.item?.inventoryId??null,useId:funding.item?.useId??null,...funding.basis,itemTotalDiscountCents:funding.item?.totalDiscountCents??0,cashOperationId:funding.cash>0n?newSeaCashOperationId():null};
    fundingReceipt={...b,receiptHash:seaFundingHash(b)};
    const breakdown={...object(c.shipment.breakdownJson),seaFunding:fundingReceipt};
    const rows=await c.tx.update(shipments).set({paymentMethod:"TRANSFER",totalCost:Number(checkoutCentsToDecimal(base)),pointsDiscount:checkoutCentsToDecimal(funding.itemDiscount+funding.coinDiscount),paymentSurcharge:checkoutCentsToDecimal(BigInt(policy.handlingFeeCents)),breakdownJson:breakdown,revision:expectedRevision+1,updatedAt:new Date()}).where(and(eq(shipments.id,c.shipment.id),eq(shipments.revision,expectedRevision),eq(shipments.status,"PENDING_PAYMENT"))).returning();
    if(rows.length!==1)error("SEA_FUNDING_CAS_FAILED");c.shipment=rows[0];
    await (await import("./piggyCoinsDailyBudget")).reviseDailyShipmentQuoteTx(c.tx,c.shipment,{reason:"SEA_FUNDING_SELECTION"});
    originalIdentity.amount=checkoutCentsToDecimal(base);originalIdentity.snapshotHash=createHash("sha256").update(stable(breakdown)).digest("hex");
  } else {
    const changed=await updateShipmentLocked(c.tx,c.shipment.id,{paymentSurcharge:checkoutCentsToDecimal(BigInt(policy.handlingFeeCents))},{expectedRevision:c.shipment.revision,source:"sea_financial_guard",actorUserId:c.shipment.userId});c.shipment=changed.after;
  }
  if (payment) {
    const rows=await c.tx.update(payments).set({merchantTradeNo,amount:totalAmount,paymentMethod:input.paymentMethod,paymentGateway:input.gateway,updatedAt:new Date()}).where(and(eq(payments.id,payment.id),eq(payments.merchantTradeNo,payment.merchantTradeNo),eq(payments.status,"pending"),eq(payments.amount,payment.amount))).returning();
    if(rows.length!==1) error("SEA_PAYMENT_WRITE_FAILED"); payment=rows[0];
  } else {
    const rows=await c.tx.insert(payments).values({merchantTradeNo:input.merchantTradeNo,userId:c.shipment.userId,relatedType:"shipment",relatedId:c.shipment.id,amount:totalAmount,paymentMethod:input.paymentMethod,paymentGateway:input.gateway,status:"pending"}).returning();
    if(rows.length!==1) error("SEA_PAYMENT_WRITE_FAILED"); payment=rows[0];
  }
  // Same row, one deterministic provider key; immutable receipt retains the warehouse identity.
  const body: Omit<SeaSurchargeReceipt,"receiptHash">={version:1,policy:"SEA_CANONICAL_PAYMENT_PLUS_FEE",identityVersion:2,shipmentId:c.shipment.id,userId:c.shipment.userId,paymentId:payment.id,revision:c.shipment.revision,expectedRevision,confirmedRevision:originalIdentity.confirmedRevision,snapshotHash:originalIdentity.snapshotHash,baseNetCents:base.toString(),...(fundingReceipt ? {fundingReceiptHash:fundingReceipt.receiptHash}:{}),...policy,totalPaidCents:total.toString(),operationKey:request.operationKey,requestHash,requestPayload,originalPaymentIntentKey:intentKey("payment",payment.id),merchantTradeNo:payment.merchantTradeNo,gateway:input.gateway,paymentMethod:input.paymentMethod,quoteRevision:q?.quoteRevision??null,quoteDigest:q?.digest??null,...(merchantAlias?{merchantAlias}:{}),originalIdentity};
  // Only the internal App bridge can request this audited mapping before first intent.
  if(payment.merchantTradeNo!==merchantTradeNo) error("SEA_SURCHARGE_ORIGINAL_TRADE_KEY_REQUIRED", "BAD_REQUEST");
  const receipt:SeaSurchargeReceipt={...body,receiptHash:seaSurchargeReceiptHash(body)};
  await c.tx.insert(shipmentStatusEvents).values({shipmentId:c.shipment.id,userId:c.shipment.userId,actorUserId:c.shipment.userId,previousStatus:c.shipment.status,status:c.shipment.status,source:"sea_financial_guard",action:"SEA_CANONICAL_SURCHARGE",dedupeKey:SEA_SURCHARGE_SLOT,shipmentRevision:c.shipment.revision,metadata:{...receipt}});
  if(fundingReceipt){
    await c.tx.insert(shipmentStatusEvents).values({shipmentId:c.shipment.id,userId:c.shipment.userId,actorUserId:c.shipment.userId,previousStatus:c.shipment.status,status:c.shipment.status,source:"sea_funding",action:"SEA_FUNDING_CONFIRMED",dedupeKey:"sea_funding_v2",shipmentRevision:c.shipment.revision,metadata:{...fundingReceipt}});
    await writeSeaCashFundingTx(c.tx,c.shipment,payment,fundingReceipt);
    await readVerifiedSeaFundingTx(c.tx,c.shipment,[payment]);
    if(fundingReceipt.netCents==="0"){
      if(!originalPayment||input.gateway!=="transfer")error("SEA_ZERO_COUPON_ORIGINAL_PAYMENT_REQUIRED");
      if(fundingReceipt.coins>0)await writeSeaZeroCoinPaidTx(c.tx,c.shipment,originalPayment);
      else await writeShipmentZeroCouponPaidTx(c.tx,c.shipment,originalPayment);
    }
    if(fundingReceipt.providerCents==="0"){
      const [paid]=await c.tx.select().from(payments).where(eq(payments.id,payment.id));payment=paid;
      const [updated]=await c.tx.update(shipments).set({status:"PENDING"}).where(and(eq(shipments.id,c.shipment.id),eq(shipments.revision,fundingReceipt.revision),eq(shipments.status,"PENDING_PAYMENT"))).returning();if(!updated)error("SEA_FUNDING_COMPLETION_CAS_FAILED");c.shipment=updated;
      if(fundingReceipt.netCents==="0"){
        await c.tx.insert(shipmentStatusEvents).values({shipmentId:c.shipment.id,userId:c.shipment.userId,actorUserId:c.shipment.userId,previousStatus:"PENDING_PAYMENT",status:"PENDING",source:fundingReceipt.coins>0?"sea_coin_funding":"shipment_coupon_funding",action:"STATUS_CHANGE",dedupeKey:`status_revision_${c.shipment.revision}`,shipmentRevision:c.shipment.revision});
        await (await import("./shipmentCompletion")).persistShipmentNotification(c.tx,c.shipment,"集運單抵用完成",fundingReceipt.coins>0?"本單已由原小豬幣與抵用明細全額折抵，無須另外付款。":"本單已由原抵用券全額折抵，無須另外付款。","status_pending");
      }
    }
    c.cashFunding=await readShipmentCashFundingTx(c.tx,c.shipment,[payment]);
  }
  c.identity=seaSurchargeIdentity(originalIdentity,receipt);c.surchargeReceipt=receipt;c.payments=[payment];
  const coinPaid=await readSeaZeroCoinPaidTx(c.tx,c.shipment,[payment]);
  const couponPaid=coinPaid?null:await readShipmentZeroCouponPaidTx(c.tx,c.shipment,[payment]);
  const state=coinPaid||couponPaid||c.cashFunding.kind==="CASH_FULL"?"PAID":input.gateway==="transfer"?"RESERVED":"DISPATCHING";
  let transfer:BankTransfer|null=null;
  if(input.gateway==="transfer" && c.cashFunding.kind!=="CASH_FULL"&&!couponPaid&&!coinPaid) {
    const rows=await c.tx.insert(bankTransfers).values({paymentId:payment.id,userId:c.shipment.userId,amount:checkoutCentsToDecimal(total-(funding?.cash??0n)),status:"pending",bankName:input.transfer?.bankName??null,accountLast5:input.transfer?.accountLast5??null,transferDate:input.transfer?.transferDate??null,note:input.transfer?.note??null}).returning();
    if(rows.length!==1) error("SEA_TRANSFER_WRITE_FAILED");transfer=rows[0];
  }
  if(c.cashFunding.kind==="CASH_FULL"){
    const {authority,eventId}=await fullCashAuthority(c,payment);
    await writeIntent(c,{...c.identity,version:398,kind:"payment",recordId:payment.id,key:payment.merchantTradeNo,state:"PAID",cashOperationId:authority.cashOperationId,cashRequestHash:authority.cashRequestHash,cashPaidEventId:eventId,cashPaidAt:authority.paidAt},false);
  }else await writeIntent(c,{...c.identity,version:398,kind:"payment",recordId:payment.id,key:payment.merchantTradeNo,gateway:input.gateway,state,...(coinPaid?{coinReceiptHash:coinPaid.receiptHash}:couponPaid?{couponReceiptHash:couponPaid.receiptHash}:{})},false);
  if(c.cashFunding.kind==="CASH_FULL"){
    const {captureFullCashOriginalHooks}=await import("./cashFundingHooks");
    await captureFullCashOriginalHooks(c.tx as Parameters<typeof captureFullCashOriginalHooks>[0],c.shipment,payment.id,c.cashFunding.operationId,c.cashFunding.requestHash,payment.paymentDate!);
  }
  return {identity:c.identity,payment,transfer,mayDispatch:input.gateway!=="transfer" && c.cashFunding.kind!=="CASH_FULL",state};
}
export async function reserveSeaExpressPayment(input: ReserveSeaPaymentInput, actor: SeaFinancialActor): Promise<SeaFinancialResult<SeaPaymentReservation>> {
  return withSeaExpressFinancialTransaction(input, actor, async c => {
    if (input.canonicalSurcharge && (c.cashFunding.kind === "NONE" || c.cashFunding.version === 2)) return reserveCanonicalSeaSurchargeTx(c, input, actor);
    if (c.cashFunding.kind === "CASH_FULL") error("SEA_FULL_CASH_TRANSFER_FORBIDDEN");
    const mixed = c.cashFunding.kind === "MIXED";
    const transferAmount = mixed ? unitsDecimal(BigInt(c.cashFunding.transferCents), 2) : c.identity.amount;
    if (mixed && (input.gateway !== "transfer" || input.paymentMethod !== "transfer" || c.payments.length !== 1 || input.merchantTradeNo !== `TRANSFER-${c.shipment.shipmentNo}` || input.existingPaymentId !== undefined && input.existingPaymentId !== c.payments[0].id)) error("SEA_CASH_TRANSFER_RESERVATION_REQUIRED");
    if (input.amount !== undefined) assertSeaFinancialAmount(input.amount, transferAmount);
    assertMethod(input.paymentMethod, input.gateway);
    if (!input.merchantTradeNo || input.merchantTradeNo.length > 64) error("SEA_TRADE_KEY_INVALID", "BAD_REQUEST");
    if (c.shipment.completedAt || c.shipment.status !== "PENDING_PAYMENT" || c.shipment.paymentProof || c.shipment.paymentProofUploadedAt || c.shipment.invoiceNumber || c.shipment.invoiceStatus || c.invoices.length || c.payments.length > 1 || c.identity.amount === "0.00") error("SEA_PAYMENT_RESERVATION_CONFLICT");
    let payment = c.payments[0];
    let prior: Intent | null = null;
    if (payment) {
      if (payment.status !== "pending" || payment.paymentDate || payment.refundAmount) error("SEA_PAYMENT_NOT_PENDING");
      prior = await readIntent(c, "payment", payment.id);
      if (prior) {
        if (mixed && prior.state !== "RESERVED") error("SEA_CASH_PAYMENT_RETRY_FORBIDDEN");
        if (input.existingPaymentId !== payment.id || prior.key !== input.merchantTradeNo || prior.gateway !== input.gateway || payment.paymentMethod !== input.paymentMethod || paymentGateway(payment) !== input.gateway) error("SEA_PENDING_PAYMENT_REUSE_MISMATCH");
        if (["DISPATCHING", "UNKNOWN"].includes(prior.state)) error("SEA_PROVIDER_RECONCILIATION_REQUIRED");
        if (!["READY", "RESERVED", "NOT_SENT"].includes(prior.state)) error("SEA_PAYMENT_INTENT_STATE_CONFLICT");
      } else {
        if (!warehousePending(c, payment) || input.existingPaymentId !== undefined && input.existingPaymentId !== payment.id) error("SEA_UNRESERVED_PAYMENT_CONFLICT");
        // Preserve warehouse-created row AND its original merchant identity. Never add another payment.
        const rows = await c.tx.update(payments).set({ paymentMethod: input.paymentMethod, paymentGateway: input.gateway, updatedAt: new Date() }).where(eq(payments.id, payment.id)).returning();
        if (rows.length !== 1) error("SEA_PAYMENT_WRITE_FAILED");
        payment = rows[0];
      }
    } else {
      if (mixed) error("SEA_CASH_CANONICAL_PAYMENT_REQUIRED");
      if (input.existingPaymentId !== undefined) error("SEA_PAYMENT_IDENTITY_MISMATCH");
      const rows = await c.tx.insert(payments).values({ merchantTradeNo: input.merchantTradeNo, userId: c.shipment.userId, relatedType: "shipment", relatedId: c.shipment.id, amount: c.identity.amount, paymentMethod: input.paymentMethod, paymentGateway: input.gateway, status: "pending" }).returning();
      if (rows.length !== 1) error("SEA_PAYMENT_WRITE_FAILED");
      payment = rows[0];
    }
    let transfer = c.transfers[0] ?? null;
    if (c.transfers.length > 1 || transfer && !["pending", "reviewing"].includes(transfer.status)) error("SEA_TRANSFER_RESERVATION_CONFLICT");
    if (input.gateway === "transfer" && !transfer) {
      const rows = await c.tx.insert(bankTransfers).values({ paymentId: payment.id, userId: c.shipment.userId, amount: transferAmount, status: "pending", bankName: input.transfer?.bankName ?? null, accountLast5: input.transfer?.accountLast5 ?? null, transferDate: input.transfer?.transferDate ?? null, note: input.transfer?.note ?? null }).returning();
      if (rows.length !== 1) error("SEA_TRANSFER_WRITE_FAILED");
      transfer = rows[0];
    } else if (input.gateway !== "transfer" && transfer) error("SEA_TRANSFER_GATEWAY_CONFLICT");
    if (mixed) assertCashTransferEvidence({ shipment: c.shipment, payment, transfers: transfer ? [transfer] : [], funding: c.cashFunding, phase: "PENDING" });
    const mayDispatch = input.gateway !== "transfer" && (!prior || prior.state === "NOT_SENT");
    const state = mayDispatch ? "DISPATCHING" : prior?.state ?? "RESERVED";
    const intent: Intent = { ...c.identity, version: 398, kind: "payment", recordId: payment.id, key: payment.merchantTradeNo, gateway: input.gateway, state };
    if (c.surchargeReceipt) error("SEA_SURCHARGE_WRITER_INTERNAL_REENTRY");
    await writeIntent(c, intent, prior !== null);
    return { identity: c.identity, payment, transfer, mayDispatch, state };
  });
}
export interface SeaPaymentReference extends SeaFinancialIdentity { paymentId: number; merchantTradeNo: string; gateway: SeaPaymentGateway }
function assertReference(c: SeaFinancialContext, reference: SeaFinancialIdentity): void { if (!sameIdentity(c.identity, reference)) error("SEA_FINANCIAL_REFERENCE_STALE"); }
function referencePayment(c: SeaFinancialContext, reference: SeaPaymentReference): Payment {
  assertReference(c, reference);
  if (c.payments.length !== 1) return error("SEA_PAYMENT_MULTIPLICITY_CONFLICT");
  if (c.cashFunding.kind === "CASH_FULL" || c.cashFunding.kind === "MIXED" && c.cashFunding.version !== 2 && reference.gateway !== "transfer") error("SEA_CASH_PROVIDER_PATH_FORBIDDEN");
  const p = c.payments[0];
  if (p.id !== reference.paymentId || p.merchantTradeNo !== reference.merchantTradeNo || paymentGateway(p) !== reference.gateway) return error("SEA_PAYMENT_REFERENCE_MISMATCH");
  return p;
}
export type SeaPaymentProviderResult = { outcome: "ready"; fields?: Pick<Partial<Payment>, "ecpayTradeNo" | "newebpayTradeNo" | "sinopacPayToken" | "bankCode" | "vAccount" | "paymentNo" | "expireDate"> } | { outcome: "unknown" } | { outcome: "not_sent"; reason: string };
/** Call after remote IO; ambiguous errors MUST be unknown, not retryable not_sent. */
export async function finishSeaExpressPaymentIntent(reference: SeaPaymentReference, actor: SeaFinancialActor, result: SeaPaymentProviderResult): Promise<SeaFinancialResult<Payment>> {
  return withSeaExpressFinancialTransaction({ relatedType: "shipment", relatedId: reference.shipmentId }, actor, async c => {
    const payment = referencePayment(c, reference);
    if (c.cashFunding.kind !== "NONE" && c.cashFunding.version !== 2) error("SEA_CASH_PROVIDER_PATH_FORBIDDEN");
    const intent = await readIntent(c, "payment", payment.id);
    if (!intent || intent.key !== payment.merchantTradeNo || intent.gateway !== reference.gateway) error("SEA_PAYMENT_INTENT_REQUIRED");
    if (intent.state === "PAID" && payment.status === "paid") return payment; // callback may win the remote-result race
    if (!["DISPATCHING", "UNKNOWN"].includes(intent.state) || payment.status !== "pending") error("SEA_PAYMENT_DISPATCH_STATE_CONFLICT");
    if (result.outcome === "not_sent" && (actor.role !== "STAFF" || !result.reason.trim())) error("SEA_NOT_SENT_EVIDENCE_REQUIRED", "FORBIDDEN");
    const fields = result.outcome === "ready" ? result.fields ?? {} : {};
    for (const key of ["ecpayTradeNo", "newebpayTradeNo", "sinopacPayToken"] as const) if (fields[key] !== undefined && payment[key] && payment[key] !== fields[key]) error("SEA_PROVIDER_TRADE_IDENTITY_MISMATCH");
    if (reference.gateway !== "ecpay" && fields.ecpayTradeNo !== undefined || reference.gateway !== "newebpay" && fields.newebpayTradeNo !== undefined || reference.gateway !== "sinopac" && fields.sinopacPayToken !== undefined) error("SEA_PROVIDER_GATEWAY_FIELDS_MISMATCH");
    const rows = await c.tx.update(payments).set({ ecpayTradeNo: fields.ecpayTradeNo ?? payment.ecpayTradeNo, newebpayTradeNo: fields.newebpayTradeNo ?? payment.newebpayTradeNo, sinopacPayToken: fields.sinopacPayToken ?? payment.sinopacPayToken, bankCode: fields.bankCode ?? payment.bankCode, vAccount: fields.vAccount ?? payment.vAccount, paymentNo: fields.paymentNo ?? payment.paymentNo, expireDate: fields.expireDate ?? payment.expireDate, updatedAt: new Date() }).where(eq(payments.id, payment.id)).returning();
    if (rows.length !== 1) error("SEA_PAYMENT_WRITE_FAILED");
    await writeIntent(c, { ...intent, state: result.outcome === "ready" ? "READY" : result.outcome === "not_sent" ? "NOT_SENT" : "UNKNOWN" }, true);
    return rows[0];
  });
}
import { captureShipmentPrivatePurchaseAnchor } from "./agentRewardBusinessBridge";
import { captureShipmentReferralRewardPayment } from "./ordinaryReferralRewardBusinessBridge";
import { readProofHistory, checkProofAttempt, captureLegacyProof, appendProofEvent, proofPayloadHash } from "./paymentProofHistory";
export type SeaPaidEvidence = { kind: "manual_review"; reason: string; transferId?: number; operationKey?: string; expectedRevision?: number; expectedProofEventId?: number | null } | { kind: "verified_provider"; providerTradeNo: string; amount: unknown };
export async function approveSeaExpressPayment(reference: SeaPaymentReference, actor: SeaFinancialActor, evidence: SeaPaidEvidence): Promise<SeaFinancialResult<{ payment: Payment; replayed: boolean }>> {
  return withSeaExpressFinancialTransaction({ relatedType: "shipment", relatedId: reference.shipmentId }, actor, async c => {
    const p = referencePayment(c, reference);
    const mixed = c.cashFunding.kind === "MIXED" && reference.gateway === "transfer";
    if (mixed) {
      if (evidence.kind !== "manual_review" || evidence.transferId === undefined || c.transfers.length !== 1 || c.transfers[0].id !== evidence.transferId || !["pending", "paid"].includes(p.status)) error("SEA_CASH_MANUAL_TRANSFER_EVIDENCE_REQUIRED");
      assertCashTransferEvidence({ shipment: c.shipment, payment: p, transfers: c.transfers, funding: c.cashFunding, phase: p.status === "paid" ? "APPROVED" : "PENDING" });
    }
    let intent = await readIntent(c, "payment", p.id);
    if (intent && (intent.key !== p.merchantTradeNo || intent.gateway !== reference.gateway)) error("SEA_PAYMENT_INTENT_IDENTITY_MISMATCH");
    if (evidence.kind === "manual_review") {
      if (actor.role !== "STAFF" || !evidence.reason.trim() || reference.gateway !== "transfer") error("SEA_MANUAL_REVIEW_REQUIRED", "FORBIDDEN");
    } else {
      if (actor.role !== "VERIFIED_PROVIDER" || reference.gateway === "transfer" || !evidence.providerTradeNo.trim()) error("SEA_PROVIDER_EVIDENCE_REQUIRED", "FORBIDDEN");
      assertSeaFinancialAmount(evidence.amount, c.cashFunding.kind !== "NONE" && c.cashFunding.version === 2 ? checkoutCentsToDecimal(BigInt(c.cashFunding.transferCents)) : c.identity.amount);
      const stored = reference.gateway === "ecpay" ? p.ecpayTradeNo : reference.gateway === "newebpay" ? p.newebpayTradeNo : p.sinopacPayToken;
      if (stored && stored !== evidence.providerTradeNo) error("SEA_PROVIDER_TRADE_IDENTITY_MISMATCH");
    }
    const proofScope = { kind: "SHIPMENT" as const, id: c.shipment.id };
    const history = await readProofHistory(c.tx, proofScope);
    // Canonical cents identity avoids numeric/string provider callback representation drift.
    const canonicalEvidence = evidence.kind === "verified_provider" ? { ...evidence, amount: c.identity.amount } : evidence;
    const proofPayload = { type: "APPROVED", paymentId: p.id, evidence: canonicalEvidence };
    // Colon is deliberately outside ALL member/staff request-key regexes. Fixed numeric ID keeps length <128.
    const providerReceiptKey = `service:provider_paid:${p.id}`;
    const providerHash = proofPayloadHash(proofPayload);
    const providerReceipt = evidence.kind === "verified_provider" ? history.find(e => e.operationKey === providerReceiptKey) : null;
    // OFF/historical already-issued numeric-amount receipt remains replayable; never backfill.
    const historicalProviderHash = evidence.kind === "verified_provider" ? proofPayloadHash({ type: "APPROVED", paymentId: p.id, evidence: { ...evidence, amount: Number(c.identity.amount) } }) : null;
    if(providerReceipt && (providerReceipt.eventType !== "APPROVED" || providerReceipt.actorUserId !== null || ![providerHash,historicalProviderHash].includes(providerReceipt.requestHash)))error("SEA_PROVIDER_RECEIPT_IDENTITY_MISMATCH");
    const attempt = evidence.kind === "manual_review" ? checkProofAttempt(history, evidence.operationKey ?? "", proofPayload, actor.role === "STAFF" ? actor.id : 0, c.shipment.revision, evidence.expectedRevision, evidence.expectedProofEventId) : null;
    if (p.status === "paid") {
      if (mixed && !hasFullOriginalShipmentPayment(c.shipment, c.payments, history)) error("SEA_CASH_ORIGINAL_APPROVAL_REQUIRED");
      if (evidence.kind === "manual_review" && !attempt?.prior) error("SEA_APPROVAL_RECEIPT_REQUIRED");
      if (evidence.kind === "verified_provider" && !providerReceipt) error("SEA_PROVIDER_APPROVAL_RECEIPT_REQUIRED");
      if (!intent || intent.state !== "PAID" || !p.paymentDate || p.refundAmount) error("SEA_PAID_EVIDENCE_MISSING");
      const paidProof = evidence.kind === "verified_provider" ? providerReceipt : attempt?.prior;
      if (!paidProof || paidProof.createdAt.getTime() !== p.paymentDate.getTime()) error("SEA_APPROVAL_TIME_EVIDENCE_MISMATCH");
      if (mixed && (c.transfers[0].reviewedBy !== paidProof.actorUserId || c.transfers[0].reviewedAt?.getTime() !== paidProof.createdAt.getTime())) error("SEA_CASH_APPROVAL_TX_EVIDENCE_MISMATCH");
      if (evidence.kind === "manual_review" && evidence.transferId !== undefined) {
        const t = c.transfers.find(t => t.id === evidence.transferId);
        if (!t || c.transfers.length !== 1 || t.paymentId !== p.id || t.status !== "approved" || !positiveId(t.reviewedBy) || !(t.reviewedAt instanceof Date) || !Number.isFinite(t.reviewedAt.getTime()) || t.reviewedAt > p.paymentDate) error("SEA_TRANSFER_REPLAY_IDENTITY_MISMATCH");
      } else if (c.transfers.length) error("SEA_TRANSFER_REVIEW_REQUIRED");
      return { payment: p, replayed: true };
    }
    if (p.status !== "pending" || p.refundAmount || c.shipment.completedAt || !["PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"].includes(c.shipment.status) || c.invoices.length || c.shipment.invoiceNumber) error("SEA_PAID_APPROVAL_CONFLICT");
    if (mixed && (c.shipment.status !== "AWAITING_REVIEW" || !c.shipment.paymentProof || !intent || intent.state !== "RESERVED" || !history.some(e => ["SUBMITTED", "LEGACY_CAPTURE"].includes(e.eventType)))) error("SEA_CASH_SUBMITTED_PROOF_REQUIRED");
    if (!intent && !warehousePending(c, p)) error("SEA_PAYMENT_INTENT_REQUIRED");
    if (intent && !["RESERVED", "DISPATCHING", "READY", "UNKNOWN"].includes(intent.state)) error("SEA_PAYMENT_APPROVAL_STATE_CONFLICT");
    if (attempt?.prior || providerReceipt) error("SEA_APPROVAL_RECEIPT_STATE_MISMATCH");
    await captureLegacyProof(c.tx, proofScope, history, c.shipment.paymentProof, c.shipment.paymentProofUploadedAt);
    const now = new Date();
    if (evidence.kind === "manual_review" && evidence.transferId !== undefined) {
      const t = c.transfers.find(t => t.id === evidence.transferId);
      if (!t || c.transfers.length !== 1 || t.paymentId !== p.id || !["pending", "reviewing"].includes(t.status)) error("SEA_TRANSFER_APPROVAL_IDENTITY_MISMATCH");
      await c.tx.update(bankTransfers).set({ status: "approved", reviewedBy: actor.role === "STAFF" ? actor.id : null, reviewedAt: now, updatedAt: now }).where(eq(bankTransfers.id, t.id));
    } else if (c.transfers.length) error("SEA_TRANSFER_REVIEW_REQUIRED");
    const rows = await c.tx.update(payments).set({ status: "paid", paymentDate: now, updatedAt: now, ...(evidence.kind === "verified_provider" ? reference.gateway === "ecpay" ? { ecpayTradeNo: evidence.providerTradeNo } : reference.gateway === "newebpay" ? { newebpayTradeNo: evidence.providerTradeNo } : { sinopacPayToken: evidence.providerTradeNo } : {}) }).where(eq(payments.id, p.id)).returning();
    if (rows.length !== 1) error("SEA_PAYMENT_WRITE_FAILED");
    const approvedEvent = await appendProofEvent(c.tx, proofScope, { eventType: "APPROVED", proofUrl: c.shipment.paymentProof?.startsWith("https://") ? c.shipment.paymentProof : null, originalSubmittedAt: [...history].reverse().find(e => ["SUBMITTED", "LEGACY_CAPTURE"].includes(e.eventType))?.originalSubmittedAt ?? null, actorUserId: actor.role === "STAFF" ? actor.id : null, operationKey: evidence.kind === "manual_review" ? evidence.operationKey! : providerReceiptKey, requestHash: attempt?.hash ?? providerHash, createdAt: now });
    const approvedWrite = await updateShipmentLocked(c.tx, c.shipment.id, { status: "PENDING", paymentProof: evidence.kind === "manual_review" ? `MANUAL:${actor.role === "STAFF" ? actor.id : ""}` : `${reference.gateway.toUpperCase()}:${evidence.providerTradeNo}`, paymentProofUploadedAt: now }, { expectedRevision: c.shipment.revision, source: "sea_financial_guard", actorUserId: actor.role === "STAFF" ? actor.id : undefined });
    if (actor.role === "STAFF") await c.tx.insert(activityLogs).values({ userId: actor.id, userEmail: "", action: "UPDATE_PAYMENT_STATUS", targetId: String(p.id), details: "status:paid" });
    const prior = intent !== null;
    intent = { ...c.identity, version: 398, kind: "payment", recordId: p.id, key: p.merchantTradeNo, gateway: reference.gateway, state: "PAID" };
    await writeIntent(c, intent, prior);
    await captureShipmentReferralRewardPayment(c.tx as Parameters<typeof captureShipmentReferralRewardPayment>[0], approvedWrite.after, { paymentId:p.id, proofEventId:approvedEvent.id, occurredAt:now, actorId:actor.role === "STAFF" ? actor.id : null, originalReceipt:"CONFIRMED" });
    const {captureOriginalProtectionPayment}=await import("./transportProtectionOriginalBridge");
    await captureOriginalProtectionPayment(c.tx as Parameters<typeof captureOriginalProtectionPayment>[0],approvedWrite.after,p.id,approvedEvent.id);
    await captureShipmentPrivatePurchaseAnchor(c.tx as Parameters<typeof captureShipmentPrivatePurchaseAnchor>[0], approvedWrite.after, { paymentId:p.id, proofEventId:approvedEvent.id, occurredAt:now });
    return { payment: rows[0], replayed: false };
  });
}

/** Safe pre-query lookup for callback/fallback adapters. Recheck using approve/finish
 * after provider IO. An unlocked preliminary payment lookup may ROUTE ONLY. */
export async function readSeaExpressPaymentReference(target: SeaFinancialTarget, actor: SeaFinancialActor, expected: { paymentId: number; merchantTradeNo: string; gateway: SeaPaymentGateway }): Promise<SeaFinancialResult<SeaPaymentReference>> {
  return withSeaExpressFinancialTransaction(target, actor, async c => {
    if (c.cashFunding.kind !== "NONE" && c.cashFunding.version !== 2) error("SEA_CASH_PROVIDER_PATH_FORBIDDEN");
    const reference = { ...c.identity, ...expected };
    const p = referencePayment(c, reference), intent = await readIntent(c, "payment", p.id);
    if (!intent || intent.key !== expected.merchantTradeNo || intent.gateway !== expected.gateway || !["DISPATCHING", "READY", "UNKNOWN", "PAID"].includes(intent.state)) error("SEA_SAFE_PROVIDER_INTENT_REQUIRED");
    return reference;
  });
}

export interface SeaInvoicePayload { orderId: string; buyerIdentifier: string; buyerName: string; buyerEmail?: string; carrierType?: string; carrierId1?: string; carrierId2?: string; npoban?: string; items: Array<{ description: string; quantity: number; unitPrice: number; amount: number }> }
export interface SeaInvoiceReservation { identity: SeaFinancialIdentity; invoice: Invoice; paymentId: number; payload: SeaInvoicePayload; mayDispatch: boolean; state: SeaIntentState }
export interface ReserveSeaInvoiceInput extends SeaFinancialTarget { amount?: unknown; orderId?: string; existingInvoiceId?: number; buyerIdentifier?: string; buyerName?: string; buyerEmail?: string; carrierType?: string; carrierId?: string; npoban?: string }
async function paidForInvoice(c: SeaFinancialContext): Promise<Payment> {
  if (c.payments.length !== 1) return error("SEA_INVOICE_FULL_PAYMENT_REQUIRED", "PRECONDITION_FAILED");
  const p = c.payments[0], intent = await readIntent(c, "payment", p.id);
  if(await readSeaZeroCoinPaidTx(c.tx,c.shipment,c.payments)){
    if(!intent||intent.state!=="PAID")error("SEA_ZERO_COIN_INTENT_EVIDENCE_REQUIRED");return p;
  }
  if(await readShipmentZeroCouponPaidTx(c.tx,c.shipment,c.payments)){
    if(!intent||intent.state!=="PAID")error("SEA_ZERO_COUPON_INTENT_EVIDENCE_REQUIRED");return p;
  }
  if (c.cashFunding.kind === "CASH_FULL") {
    if (!intent) error("SEA_INVOICE_FULL_CASH_INTENT_REQUIRED", "PRECONDITION_FAILED");
    await assertSeaFullCashIntent(c, intent);
    return p;
  }
  if (p.status !== "paid" || !(p.paymentDate instanceof Date) || !Number.isFinite(p.paymentDate.getTime()) || p.refundAmount || !intent || intent.state !== "PAID" || intent.key !== p.merchantTradeNo || intent.gateway !== paymentGateway(p)) return error("SEA_INVOICE_FULL_PAYMENT_REQUIRED", "PRECONDITION_FAILED");
  if (c.surchargeReceipt) {
    const history = await readProofHistory(c.tx, { kind: "SHIPMENT", id: c.shipment.id });
    if (!hasFullOriginalShipmentPayment(c.shipment, c.payments, history)) error("SEA_SURCHARGE_ORIGINAL_PAID_RECEIPT_REQUIRED", "PRECONDITION_FAILED");
  }
  if (c.cashFunding.kind === "MIXED" && p.paymentMethod === "transfer") {
    const history = await readProofHistory(c.tx, { kind: "SHIPMENT", id: c.shipment.id });
    if (!hasFullOriginalShipmentPayment(c.shipment, c.payments, history)) error("SEA_INVOICE_ORIGINAL_PAYMENT_AUTHORITY_REQUIRED", "PRECONDITION_FAILED");
    assertCashTransferEvidence({ shipment: c.shipment, payment: p, transfers: c.transfers, funding: c.cashFunding, phase: "APPROVED" });
    if (!history.some(e => e.eventType === "APPROVED" && e.createdAt.getTime() === p.paymentDate!.getTime() && e.actorUserId === c.transfers[0].reviewedBy && e.createdAt.getTime() === c.transfers[0].reviewedAt?.getTime())) error("SEA_CASH_APPROVAL_TX_EVIDENCE_MISMATCH");
  }
  return p;
}
function invoicePayload(row: Invoice): SeaInvoicePayload {
  if (!row.items || row.items.length !== 1) return error("SEA_INVOICE_PAYLOAD_INVALID");
  return { orderId: row.orderId, buyerIdentifier: row.buyerIdentifier, buyerName: row.buyerName, ...(row.buyerEmail ? { buyerEmail: row.buyerEmail } : {}), ...(row.carrierType ? { carrierType: row.carrierType } : {}), ...(row.carrierId ? { carrierId1: row.carrierId, carrierId2: row.carrierId } : {}), ...(row.npoban ? { npoban: row.npoban } : {}), items: row.items };
}
async function assertSeaInvoiceRow(c: SeaFinancialContext, row: Invoice): Promise<void> {
  if (row.userId !== c.shipment.userId || row.shipmentId !== c.shipment.id || !row.orderId) error("SEA_INVOICE_IDENTITY_MISMATCH");
  const intent = await readIntent(c, "invoice", row.id);
  const actualPolicy = intent?.invoiceAmountBasis !== undefined;
  const amount = actualPolicy ? c.invoiceAmounts.invoiceAmount : c.identity.amount;
  assertSeaFinancialAmount(row.totalAmount, amount);
  const hasTaxId = Boolean(row.buyerIdentifier && row.buyerIdentifier !== "0000000000");
  if (actualPolicy) {
    const tax = seaInvoiceTaxAmounts(amount, hasTaxId);
    assertSeaFinancialAmount(row.taxAmount, tax.taxAmount);
    assertSeaFinancialAmount(row.salesAmount, tax.salesAmount);
  } else {
    // Historical faces retain the exact pre-policy tax semantics. Never backfill.
    const total = Number(amount), tax = hasTaxId ? total - Math.round(total / 1.05) : 0;
    assertSeaFinancialAmount(row.taxAmount, seaFinancialAmount(tax));
    assertSeaFinancialAmount(row.salesAmount, seaFinancialAmount(total - tax));
  }
  if (row.items?.length !== 1 || row.items[0].quantity !== 1 || row.items[0].description !== "海快理貨費") error("SEA_INVOICE_CANONICAL_ITEMS_REQUIRED");
  assertSeaFinancialAmount(row.items[0].amount, amount);
  assertSeaFinancialAmount(row.items[0].unitPrice, amount);
  if (intent && (intent.key !== row.orderId || stable(intent.payload) !== stable(invoicePayload(row)))) error("SEA_INVOICE_INTENT_IDENTITY_MISMATCH");
}
export interface SeaInvoiceCheckoutProjection {
  shipmentId: number; shipmentRevision: number; confirmedRevision: number;
  paymentIdentityAmount: string; invoiceAmount: string;
  paymentState: "NOT_CONFIRMED" | "PAID_VERIFIED";
  invoiceDisposition: "NO_AMOUNT" | "AMOUNT_READY";
  totals: SeaInvoiceAmounts["totals"];
  cashFunding: { kind: "NONE"; feeCents: string; transferCents: string } | { kind: "MIXED" | "CASH_FULL"; version?:2; totalPaidCents?:string; feeCents: string; cashCents: string; transferCents: string; appliedRevision: number };
  existingInvoice: { id: number; status: Invoice["status"]; invoiceNumber: string | null; totalAmount: string; intentState: SeaIntentState | null; amountPolicy: "LEGACY_FULL_FEE" | "ACTUAL_PAID_AFTER_OFFSETS" } | null;
}
/** Authorized read only, before or after payment. AMOUNT_READY is not paid/issued.
 * Never expose internal snapshot hash/reference or treat a missing result as zero. */
export function readSeaExpressInvoiceCheckoutProjection(target: SeaFinancialTarget, actor: SeaFinancialActor): Promise<SeaFinancialResult<SeaInvoiceCheckoutProjection>> {
  return withSeaExpressFinancialTransaction(target, actor, readSeaExpressInvoiceCheckoutProjectionTx);
}
/** Internal same-transaction adapter. Context must come from the financial guard,
 * never from a request body. Exposes no hashes, wallet operations or provider IO. */
export async function readSeaExpressInvoiceCheckoutProjectionTx(c: SeaFinancialContext): Promise<SeaInvoiceCheckoutProjection> {
    if (c.invoices.length > 1) error("SEA_INVOICE_MULTIPLICITY_CONFLICT");
    const f = c.cashFunding;
    const paidClaim = f.kind === "CASH_FULL" || c.payments.some(p => p.status === "paid" || p.paymentDate !== null);
    if (paidClaim) await paidForInvoice(c);
    const original = c.invoices[0], intent = original ? await readIntent(c, "invoice", original.id) : null;
    return {
    shipmentId: c.shipment.id, shipmentRevision: c.shipment.revision,
    confirmedRevision: c.identity.confirmedRevision, paymentIdentityAmount: c.surchargeReceipt ? checkoutCentsToDecimal(BigInt(c.surchargeReceipt.baseNetCents)) : c.identity.amount,
    paymentState: paidClaim ? "PAID_VERIFIED" : "NOT_CONFIRMED",
    invoiceAmount: c.invoiceAmounts.invoiceAmount, invoiceDisposition: c.invoiceAmounts.invoiceDisposition,
    totals: c.invoiceAmounts.totals,
    cashFunding: f.kind === "NONE" ? { kind: f.kind, feeCents: f.feeCents, transferCents: f.transferCents } : { kind: f.kind, ...(f.version===2 ? {version:2 as const,totalPaidCents:f.feeCents}:{}),feeCents: f.version===2 ? c.surchargeReceipt!.baseNetCents : f.feeCents, cashCents: f.cashCents, transferCents: f.transferCents, appliedRevision: f.appliedRevision },
    existingInvoice: original ? { id: original.id, status: original.status, invoiceNumber: original.invoiceNumber, totalAmount: original.totalAmount, intentState: intent?.state ?? null, amountPolicy: intent?.invoiceAmountBasis ? "ACTUAL_PAID_AFTER_OFFSETS" : "LEGACY_FULL_FEE" } : null,
  };
}
/** Same locked verifier for finance GET and recovery. No reservation, provider IO
 * or history migration. Original face and actual-paid target are distinct fields. */
export async function readSeaExpressInvoiceReconciliationTx(c: SeaFinancialContext, invoiceId: number) {
  const invoice = c.invoices.find(i => i.id === invoiceId);
  if (c.invoices.length !== 1 || !invoice) error("SEA_INVOICE_REFERENCE_MISMATCH");
  const intent = await readIntent(c, "invoice", invoiceId), p = await paidForInvoice(c);
  if (!intent || intent.key !== invoice.orderId || intent.paymentId !== p.id || stable(intent.payload) !== stable(invoicePayload(invoice))) error("SEA_INVOICE_INTENT_IDENTITY_MISMATCH");
  const differences: string[] = [];
  if (!intent.invoiceAmountBasis) differences.push("海快歷史發票沿原票面保留，未轉換為實付開票政策；不可重建或重派");
  if (seaFinancialAmount(invoice.totalAmount) !== c.invoiceAmounts.invoiceAmount) differences.push("海快原票面與本單折抵後實付不同，需人工交接；不改歷史票");
  return { state: intent.state, originalPayload: intent.payload!, paymentAmount: c.identity.amount,
    expectedInvoiceAmount: c.invoiceAmounts.invoiceAmount, originalInvoiceAmount: seaFinancialAmount(invoice.totalAmount),
    amountPolicy: intent.invoiceAmountBasis ? "ACTUAL_PAID_AFTER_OFFSETS" as const : "LEGACY_FULL_FEE" as const,
    differences, paymentId: p.id };
}
export async function reserveSeaExpressInvoice(input: ReserveSeaInvoiceInput, actor: SeaFinancialActor): Promise<SeaFinancialResult<SeaInvoiceReservation>> {
  return withSeaExpressFinancialTransaction(input, actor, async c => {
    if (input.amount !== undefined) assertSeaFinancialAmount(input.amount, c.invoiceAmounts.invoiceAmount);
    const p = await paidForInvoice(c);
    if (!c.shipment.shipmentNo) error("SEA_INVOICE_SHIPMENT_NUMBER_REQUIRED");
    const orderId = `SH-${c.shipment.shipmentNo}`;
    if (orderId.length > 64 || input.orderId !== undefined && input.orderId !== orderId) error("SEA_INVOICE_ORDER_ID_MISMATCH", "BAD_REQUEST");
    if (c.invoices.length > 1) error("SEA_INVOICE_MULTIPLICITY_CONFLICT");
    let invoice = c.invoices[0], prior: Intent | null = null;
    if (invoice) {
      if (input.existingInvoiceId !== invoice.id || invoice.orderId !== orderId) error("SEA_INVOICE_REUSE_IDENTITY_MISMATCH");
      prior = await readIntent(c, "invoice", invoice.id);
      if (!prior || prior.key !== orderId || prior.paymentId !== p.id || stable(prior.payload) !== stable(invoicePayload(invoice))) error("SEA_INVOICE_INTENT_REQUIRED");
      if (invoice.status === "issued" && prior.state === "ISSUED" && invoice.invoiceNumber) return { identity: c.identity, invoice, paymentId: p.id, payload: invoicePayload(invoice), mayDispatch: false, state: "ISSUED" };
      if (!prior.invoiceAmountBasis) error("SEA_LEGACY_INVOICE_QUERY_ORIGINAL_NO_REDISPATCH");
      if (invoice.status !== "error" || invoice.invoiceNumber || invoice.invoiceDate || prior.state !== "NOT_SENT") error("SEA_INVOICE_RECONCILIATION_REQUIRED");
      // Retry uses persisted original buyer, items, identity; no changed client payload.
      for (const key of ["buyerIdentifier", "buyerName", "buyerEmail", "carrierType", "carrierId", "npoban"] as const) if (input[key] !== undefined && input[key] !== invoice[key]) error("SEA_INVOICE_RETRY_PAYLOAD_MISMATCH", "BAD_REQUEST");
    } else {
      if (input.existingInvoiceId !== undefined || c.shipment.completedAt || c.shipment.invoiceNumber || c.shipment.invoiceStatus || c.shipment.invoiceDate) error("SEA_INVOICE_NEW_INTENT_CONFLICT");
      if (c.invoiceAmounts.invoiceDisposition === "NO_AMOUNT") error("SEA_ZERO_ACTUAL_PAYMENT_NO_INVOICE_DISPATCH", "PRECONDITION_FAILED");
      try { assertSeaInvoiceDispatchPrecision(c.invoiceAmounts.invoiceAmount); } catch { return error("SEA_INVOICE_FRACTIONAL_PRECISION_REQUIRED", "PRECONDITION_FAILED"); }
      const buyerIdentifier = input.buyerIdentifier ?? c.shipment.taxId ?? "0000000000";
      const amount = Number(c.invoiceAmounts.invoiceAmount), tax = seaInvoiceTaxAmounts(c.invoiceAmounts.invoiceAmount, buyerIdentifier !== "0000000000" && buyerIdentifier !== "");
      const rows = await c.tx.insert(invoices).values({ orderId, userId: c.shipment.userId, shipmentId: c.shipment.id, buyerIdentifier: buyerIdentifier || "0000000000", buyerName: input.buyerName ?? c.shipment.invoiceTitle ?? "消費者", buyerEmail: input.buyerEmail ?? null, carrierType: input.carrierType ?? null, carrierId: input.carrierId ?? null, npoban: input.npoban ?? null, totalAmount: c.invoiceAmounts.invoiceAmount, ...tax, items: [{ description: "海快理貨費", quantity: 1, unitPrice: amount, amount }], status: "error", errorMessage: "SEA_EXPRESS_INVOICE_RESERVED" }).returning();
      if (rows.length !== 1) error("SEA_INVOICE_WRITE_FAILED");
      invoice = rows[0];
    }
    if (c.invoiceAmounts.invoiceDisposition === "NO_AMOUNT") error("SEA_ZERO_ACTUAL_PAYMENT_NO_INVOICE_DISPATCH", "PRECONDITION_FAILED");
    try { assertSeaInvoiceDispatchPrecision(c.invoiceAmounts.invoiceAmount); } catch { return error("SEA_INVOICE_FRACTIONAL_PRECISION_REQUIRED", "PRECONDITION_FAILED"); }
    const payload = invoicePayload(invoice);
    await writeIntent(c, { ...c.identity, version: 398, kind: "invoice", recordId: invoice.id, key: orderId, paymentId: p.id, payload, invoiceAmountBasis: c.invoiceAmounts.basis, state: "DISPATCHING" }, prior !== null);
    return { identity: c.identity, invoice, paymentId: p.id, payload, mayDispatch: true, state: "DISPATCHING" };
  });
}
export interface SeaInvoiceReference extends SeaFinancialIdentity { invoiceId: number; orderId: string; paymentId: number }
export type SeaInvoiceProviderResult = { outcome: "issued"; invoiceNumber: string; invoiceDate: Date; randomNumber?: string } | { outcome: "unknown" } | { outcome: "not_sent"; reason: string };
export async function finishSeaExpressInvoiceIntent(reference: SeaInvoiceReference, actor: SeaFinancialActor, result: SeaInvoiceProviderResult): Promise<SeaFinancialResult<Invoice>> {
  return withSeaExpressFinancialTransaction({ relatedType: "shipment", relatedId: reference.shipmentId }, actor, async c => {
    assertReference(c, reference);
    const p = await paidForInvoice(c), invoice = c.invoices[0];
    if (p.id !== reference.paymentId || c.invoices.length !== 1 || !invoice || invoice.id !== reference.invoiceId || invoice.orderId !== reference.orderId) error("SEA_INVOICE_REFERENCE_MISMATCH");
    const intent = await readIntent(c, "invoice", invoice.id);
    if (!intent || intent.key !== reference.orderId || intent.paymentId !== p.id || stable(intent.payload) !== stable(invoicePayload(invoice))) error("SEA_INVOICE_INTENT_IDENTITY_MISMATCH");
    if (intent.state === "ISSUED" && invoice.status === "issued") {
      if (result.outcome !== "issued" || result.invoiceNumber !== invoice.invoiceNumber) error("SEA_INVOICE_REPLAY_MISMATCH");
      return invoice;
    }
    if (!["DISPATCHING", "UNKNOWN"].includes(intent.state) || invoice.status !== "error" || invoice.invoiceNumber) error("SEA_INVOICE_DISPATCH_STATE_CONFLICT");
    if (result.outcome === "not_sent" && (actor.role !== "STAFF" || !result.reason.trim())) error("SEA_NOT_SENT_EVIDENCE_REQUIRED", "FORBIDDEN");
    if (result.outcome === "issued" && (!result.invoiceNumber.trim() || result.invoiceNumber.length > 20 || !(result.invoiceDate instanceof Date) || !Number.isFinite(result.invoiceDate.getTime()))) error("SEA_INVOICE_PROVIDER_RESULT_INVALID", "BAD_REQUEST");
    const rows = await c.tx.update(invoices).set(result.outcome === "issued" ? { status: "issued", invoiceNumber: result.invoiceNumber, invoiceDate: result.invoiceDate, randomNumber: result.randomNumber ?? null, errorMessage: null, updatedAt: new Date() } : { status: "error", errorMessage: result.outcome === "unknown" ? "SEA_EXPRESS_PROVIDER_UNKNOWN" : "SEA_EXPRESS_PROVIDER_NOT_SENT", updatedAt: new Date() }).where(eq(invoices.id, invoice.id)).returning();
    if (rows.length !== 1) error("SEA_INVOICE_WRITE_FAILED");
    await writeIntent(c, { ...intent, state: result.outcome === "issued" ? "ISSUED" : result.outcome === "not_sent" ? "NOT_SENT" : "UNKNOWN" }, true);
    return rows[0];
  });
}
