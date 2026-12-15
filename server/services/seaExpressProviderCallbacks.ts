import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { payments, shipmentStatusEvents, type InsertPayment, type Payment } from "../../drizzle/schema";
import { getDb, getSettingByKey, getShipmentById, getUserById } from "../db";
import { issueInvoice } from "./amego";
import { seaInvoiceIssuedEvidence } from "./v398Invoice";
import { approveSeaExpressPayment, assertSeaFinancialAmount, finishSeaExpressInvoiceIntent, readSeaExpressPaymentReference, reserveSeaExpressInvoice, seaFinancialAmount, withSeaExpressFinancialTransaction, type SeaFinancialActor, type SeaPaymentGateway, type SeaPaymentReference } from "./seaExpressFinancialGuard";

function refuse(message: string): never { throw new TRPCError({ code: "CONFLICT", message }); }
function object(value: unknown): Record<string, unknown> { return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
function actor(payment: Payment): SeaFinancialActor { return { role: "VERIFIED_PROVIDER", userId: payment.userId }; }
/** Preliminary row is routing only. This API re-locks shipment and validates the persisted intent. */
export function readSeaCallbackReference(payment: Payment, gateway: SeaPaymentGateway, merchantTradeNo: string) {
  return readSeaExpressPaymentReference(payment, actor(payment), { paymentId: payment.id, merchantTradeNo, gateway });
}
/** Only verified adapter results may enter here; never a public outcome DTO. */
export async function approveSeaCallback(payment: Payment, gateway: SeaPaymentGateway, merchantTradeNo: string, providerTradeNo: string, amount: unknown) {
  const result = await readSeaCallbackReference(payment, gateway, merchantTradeNo);
  if (!result.handled) return { handled: false } as const;
  const approved = await approveSeaExpressPayment(result.value, actor(payment), { kind: "verified_provider", providerTradeNo, amount });
  if (!approved.handled) refuse("SEA_CALLBACK_MARKER_CHANGED");
  return { handled: true, reference: result.value, replayed: approved.value.replayed } as const;
}
export type SeaCallbackUpdate = { kind: "failure"; amount: unknown } | { kind: "information"; amount: unknown; fields: Pick<Partial<InsertPayment>, "bankCode" | "vAccount" | "paymentNo" | "expireDate"> };
/** Failure is ambiguous, not evidence of NOT_SENT. Never downgrade paid or make an automatic retry possible. */
export async function updateSeaCallback(payment: Payment, gateway: SeaPaymentGateway, merchantTradeNo: string, update: SeaCallbackUpdate, beforeQuery?: SeaPaymentReference) {
  const read = await readSeaCallbackReference(payment, gateway, merchantTradeNo);
  if (!read.handled) return false;
  const reference = beforeQuery ?? read.value;
  const result = await withSeaExpressFinancialTransaction(payment, actor(payment), async c => {
    for (const key of ["shipmentId", "userId", "confirmedRevision", "snapshotHash", "amount", "paymentIdentityVersion", "surchargeReceiptHash"] as const) if (c.identity[key] !== reference[key]) refuse("SEA_CALLBACK_REFERENCE_CHANGED");
    if (c.payments.length !== 1) refuse("SEA_CALLBACK_MULTIPLE_PAYMENTS");
    const p = c.payments[0];
    if (p.id !== reference.paymentId || p.merchantTradeNo !== merchantTradeNo || p.paymentGateway !== gateway) refuse("SEA_CALLBACK_PAYMENT_CHANGED");
    assertSeaFinancialAmount(update.amount,c.cashFunding.kind!=="NONE"&&c.cashFunding.version===2 ? (BigInt(c.cashFunding.transferCents)/100n).toString()+"."+(BigInt(c.cashFunding.transferCents)%100n).toString().padStart(2,"0") : c.identity.amount);
    const events = await c.tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId, c.shipment.id), eq(shipmentStatusEvents.dedupeKey, `sea_fin_payment_${p.id}`))).for("update");
    if (events.length !== 1 || events[0].action !== "SEA_FINANCIAL_INTENT" || events[0].userId !== c.identity.userId) refuse("SEA_CALLBACK_INTENT_REQUIRED");
    const intent = object(events[0].metadata);
    for (const key of ["shipmentId", "userId", "confirmedRevision", "snapshotHash", "amount", "paymentIdentityVersion", "surchargeReceiptHash"] as const) if (intent[key] !== reference[key]) refuse("SEA_CALLBACK_INTENT_CHANGED");
    if (intent.version !== 398 || intent.kind !== "payment" || intent.recordId !== p.id || intent.key !== merchantTradeNo || intent.gateway !== gateway) refuse("SEA_CALLBACK_INTENT_IDENTITY");
    if (p.status === "paid") {
      if (intent.state !== "PAID" || !(p.paymentDate instanceof Date) || !Number.isFinite(p.paymentDate.getTime()) || p.refundAmount) refuse("SEA_CALLBACK_PAID_EVIDENCE_REQUIRED");
      return; // late account information/failure cannot reset a completed payment
    }
    if (p.status !== "pending" || p.refundAmount || c.shipment.completedAt || c.invoices.length || !["DISPATCHING", "READY", "UNKNOWN"].includes(String(intent.state))) refuse("SEA_CALLBACK_STATE_CONFLICT");
    if (update.kind === "information") {
      for (const key of ["bankCode", "vAccount", "paymentNo"] as const) if (p[key] && update.fields[key] !== undefined && p[key] !== update.fields[key]) refuse("SEA_CALLBACK_ACCOUNT_CHANGED");
      if (update.fields.expireDate !== undefined && update.fields.expireDate !== null && !Number.isFinite(update.fields.expireDate.getTime())) refuse("SEA_CALLBACK_EXPIRY_INVALID");
      const rows = await c.tx.update(payments).set({ ...update.fields, updatedAt: new Date() }).where(eq(payments.id, p.id)).returning();
      if (rows.length !== 1) refuse("SEA_CALLBACK_WRITE_FAILED");
    } else {
      const rows = await c.tx.update(shipmentStatusEvents).set({ metadata: { ...intent, state: "UNKNOWN" } }).where(eq(shipmentStatusEvents.id, events[0].id)).returning();
      if (rows.length !== 1) refuse("SEA_CALLBACK_INTENT_WRITE_FAILED");
    }
  });
  if (!result.handled) refuse("SEA_CALLBACK_MARKER_CHANGED");
  return true;
}
/** Sinopac callbacks carry a token, not a trusted order identity. Map locally BEFORE remote query. */
export async function findSinopacCallbackPayment(payToken: string): Promise<Payment | null> {
  if (!payToken || payToken.length > 128) return null;
  const db = await getDb();
  if (!db) refuse("SEA_CALLBACK_DB_REQUIRED");
  const rows = await db.select().from(payments).where(eq(payments.sinopacPayToken, payToken)).limit(2);
  if (rows.length > 1) refuse("SEA_CALLBACK_TOKEN_MULTIPLE");
  return rows[0] ?? null;
}
/** QPay OrderPayQuery Amount is integer cents. Preserve raw response, never parseInt/round/abs malformed evidence. */
export function seaSinopacAmount(cents: unknown): string {
  if ((typeof cents !== "string" && typeof cents !== "number") || !/^(0|[1-9]\d*)$/.test(String(cents)) || typeof cents === "number" && !Number.isSafeInteger(cents)) refuse("SEA_CALLBACK_CENTS_INVALID");
  const units = BigInt(String(cents));
  return seaFinancialAmount(`${units / BigInt(100)}.${String(units % BigInt(100)).padStart(2, "0")}`);
}
/** Existing auto-invoice gates are read-only. Reservation + canonical payload precede all provider IO. */
export async function issueSeaCallbackInvoice(reference: SeaPaymentReference): Promise<void> {
  const enabled = await getSettingByKey("auto_invoice_enabled");
  const onShipment = await getSettingByKey("auto_invoice_on_shipment");
  const enabledValue = (value: unknown) => value === true || value === "true";
  if (!enabledValue(enabled?.value) || !enabledValue(onShipment?.value)) return;
  const user = await getUserById(reference.userId), shipment = await getShipmentById(reference.shipmentId);
  if (!user || !shipment || user.id !== reference.userId || shipment.userId !== reference.userId) refuse("SEA_CALLBACK_INVOICE_OWNER");
  const carrier = await getSettingByKey("invoice_default_carrier_type");
  const taxId = shipment.taxId?.trim() || user.defaultTaxId || "";
  const carrierType = String(carrier?.value ?? "1");
  const result = await reserveSeaExpressInvoice({ relatedType: "shipment", relatedId: reference.shipmentId, buyerIdentifier: taxId || "0000000000", buyerName: shipment.invoiceTitle?.trim() || user.defaultInvoiceTitle || user.name || "消費者", buyerEmail: user.email || "", ...(taxId && taxId !== "0000000000" || carrierType === "0" ? {} : { carrierType }) }, { role: "VERIFIED_PROVIDER", userId: reference.userId });
  if (!result.handled) refuse("SEA_CALLBACK_INVOICE_MARKER_CHANGED");
  if (!result.value.mayDispatch) return;
  const r = result.value, invoiceReference = { ...r.identity, invoiceId: r.invoice.id, orderId: r.invoice.orderId, paymentId: r.paymentId };
  const serverActor: SeaFinancialActor = { role: "VERIFIED_PROVIDER", userId: reference.userId };
  if (r.paymentId !== reference.paymentId || (["shipmentId", "userId", "confirmedRevision", "snapshotHash", "amount", "paymentIdentityVersion", "surchargeReceiptHash"] as const).some(key => r.identity[key] !== reference[key])) {
    await finishSeaExpressInvoiceIntent(invoiceReference, serverActor, { outcome: "unknown" });
    refuse("SEA_CALLBACK_INVOICE_REFERENCE_CHANGED");
  }
  let response: unknown;
  try { response = await issueInvoice(r.payload); }
  catch (error) { await finishSeaExpressInvoiceIntent(invoiceReference, serverActor, { outcome: "unknown" }); throw error; }
  await finishSeaExpressInvoiceIntent(invoiceReference, serverActor, seaInvoiceIssuedEvidence(response));
}
