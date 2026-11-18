import { randomUUID } from "node:crypto";
import { appendInvoiceAudit } from "./invoiceAudit";
import { proofPayloadHash } from "./paymentProofHistory";
import type { Tx } from "./mallCore";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { shipments, type Invoice } from "../../drizzle/schema";
import { withTransaction } from "../db";
import { issueInvoice } from "./amego";
import { isV398SeaExpressSnapshot } from "./seaExpressSettlement";
import type { ShipmentTx } from "./shipmentCompletion";
import {
  finishSeaExpressInvoiceIntent, reserveSeaExpressInvoice, withSeaExpressFinancialTransaction,
  type ReserveSeaInvoiceInput, type SeaFinancialActor, type SeaFinancialResult,
  type SeaInvoiceProviderResult, type SeaInvoiceReference, type SeaInvoiceReservation,
} from "./seaExpressFinancialGuard";

/** Routing only. The issue guard re-locks by id; SH keys cannot bypass the guard
 * by omitting shipmentId. Arbitrary/non-V398 invoice keys keep legacy behavior. */
export async function resolveV398InvoiceShipment(input: { shipmentId?: number; orderId: string }): Promise<number | undefined> {
  if (input.shipmentId !== undefined) return input.shipmentId;
  if (!input.orderId.startsWith("SH-")) return undefined;
  return withTransaction(async (tx: ShipmentTx) => {
    const rows = await tx.select().from(shipments).where(eq(shipments.shipmentNo, input.orderId.slice(3))).for("update");
    if (rows.length > 1) return conflict("SEA_INVOICE_ORDER_KEY_AMBIGUOUS");
    return rows[0] && isV398SeaExpressSnapshot(rows[0].breakdownJson) ? rows[0].id : undefined;
  });
}

/** Legacy void/allowance has no durable adjustment intent. For V398, fail closed
 * under the same parent guard BEFORE provider/write; never mutate issued identity
 * using the uncontrolled legacy writer. Non-V398 delegates unchanged. */
export async function assertLegacyInvoiceAdjustmentAllowed(invoice: Invoice, actor: SeaFinancialActor): Promise<void> {
  if (invoice.shipmentId === null) return;
  await withSeaExpressFinancialTransaction({ relatedType: "shipment", relatedId: invoice.shipmentId }, actor, async () => {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "SEA_INVOICE_CONTROLLED_ADJUSTMENT_REQUIRED" });
  });
}

export interface V398InvoiceIssueResult {
  invoice: Invoice;
  success: boolean;
  replayed: boolean;
  message: string;
}

function conflict(message: string): never {
  throw new TRPCError({ code: "CONFLICT", message });
}
function providerRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}
/** Only a server-side Amego response enters this adapter. A failure, missing number,
 * invalid timestamp or thrown request is ambiguous, NEVER proof of NOT_SENT. */
export function seaInvoiceIssuedEvidence(value: unknown): SeaInvoiceProviderResult {
  const row = providerRecord(value);
  if (row.code !== 0 || typeof row.invoice_number !== "string" || !row.invoice_number.trim()
      || row.invoice_number.length > 20 || typeof row.invoice_time !== "number"
      || !Number.isSafeInteger(row.invoice_time) || row.invoice_time <= 0
      || row.random_number !== undefined && typeof row.random_number !== "string") {
    return { outcome: "unknown" };
  }
  const invoiceDate = new Date(row.invoice_time * 1000);
  if (!Number.isFinite(invoiceDate.getTime())) return { outcome: "unknown" };
  return {
    outcome: "issued", invoiceNumber: row.invoice_number, invoiceDate,
    ...(typeof row.random_number === "string" ? { randomNumber: row.random_number } : {}),
  };
}
function reference(r: SeaInvoiceReservation): SeaInvoiceReference {
  return { ...r.identity, invoiceId: r.invoice.id, orderId: r.invoice.orderId, paymentId: r.paymentId };
}

/** Shared customer/finance/automatic shipment issue and explicit same-id retry.
 * Reserve commits the guarded local intent before ANY provider call. Provider IO is
 * outside transaction; finish re-locks and verifies snapshot, owner, paid evidence,
 * invoice/key/payment identity and original payload. No legacy DB writer is used.
 * existingInvoiceId is required for replay/retry and NOT_SENT is staff-only proof
 * in the foundation helper; generic error/UNKNOWN never automatically redispatches.
 * Do not expose the internal reference/hash or accept provider outcomes from DTOs. */
export async function issueV398SeaInvoice(
  input: ReserveSeaInvoiceInput, actor: SeaFinancialActor,
): Promise<SeaFinancialResult<V398InvoiceIssueResult>> {
  const reserved = await reserveSeaExpressInvoice(input, actor);
  if (!reserved.handled) return { handled: false };
  const r = reserved.value;
  if (!r.mayDispatch) {
    return { handled: true, value: { invoice: r.invoice, success: r.state === "ISSUED", replayed: true, message: "海快發票已開立" } };
  }

  const operationKey=randomUUID(),requestHash=proofPayloadHash({invoiceId:r.invoice.id,originalKey:r.invoice.orderId,identity:r.identity,payload:r.payload});
  const audit=(result:"STARTED"|"ISSUED"|"UNKNOWN")=>withSeaExpressFinancialTransaction({relatedType:"shipment",relatedId:r.identity.shipmentId},actor,async c=>{const original=c.invoices.find(i=>i.id === r.invoice.id);if(!original || original.orderId !== r.invoice.orderId)conflict("SEA_INVOICE_AUDIT_IDENTITY_MISMATCH");await appendInvoiceAudit(c.tx as Tx,actor.role === "VERIFIED_PROVIDER" ? 0 : actor.id,{version:402,operationKey,invoiceId:r.invoice.id,business:"SHIPMENT",originalKey:r.invoice.orderId,action:"ISSUE",result,requestHash});});
  await audit("STARTED");
  let evidence: SeaInvoiceProviderResult;
  try {
    const response: unknown = await issueInvoice(r.payload);
    evidence = seaInvoiceIssuedEvidence(response);
  } catch {
    evidence = { outcome: "unknown" };
  }
  // If finish fails, the committed DISPATCHING intent remains fail-closed. Never
  // recreate an invoice or declare NOT_SENT after a potentially successful call.
  const finished = await finishSeaExpressInvoiceIntent(reference(r), actor, evidence);
  if (!finished.handled) return conflict("SEA_INVOICE_MARKER_CHANGED_AFTER_DISPATCH");
  const success = evidence.outcome === "issued";
  await audit(success ? "ISSUED" : "UNKNOWN");
  return { handled: true, value: {
    invoice: finished.value, success, replayed: false,
    message: success ? "海快發票開立成功" : "海快發票結果待原訂單查核，禁止自動重開",
  } };
}
