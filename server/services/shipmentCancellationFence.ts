import { TRPCError } from "@trpc/server";
import { asc, eq } from "drizzle-orm";
import {
  invoices,
  shipmentStatusEvents,
  shipments,
  type Invoice,
  type Shipment,
  type ShipmentStatusEvent,
} from "../../drizzle/schema";
import type { ShipmentTx } from "./shipmentCompletion";
import type {
  CancellationState,
  CancellationView,
} from "../../shared/shipmentCancellation";
import { decimalUnits } from "../../shared/mallV397Pricing";
import type { ProviderClosureEvidence } from "../../shared/shipmentCancellation";
import type { NewebpayPaymentQueryResult } from "./newebpayPaymentQuery";

export const CANCELLATION_ACTION = "SHIPMENT_CANCEL_V1";
export type CancellationJournal = {
  version: 1;
  requestKey: string;
  state: CancellationState;
  customerReason: string;
  reviewReason?: string;
  decision?: "APPROVE" | "REJECT";
  paid: boolean;
  operationHash: string;
  actorId: number;
  actorRole: "MEMBER" | "STAFF";
  invoiceId?: number;
  voidId?: string;
  merchantIdentity?: string;
  result?: CancellationView;
  paymentCheck?: CancellationView["paymentCheck"];
  unpaidPayment?: {
    version: 1;
    paymentId: number;
    paymentHash: string;
    identityHash: string;
    query: NewebpayPaymentQueryResult;
    providerClosure?: ProviderClosureEvidence;
    actorId: number;
    requestKey: string;
  };
};
export const object = (v: unknown): Record<string, any> =>
  v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, any>)
    : {};
export function cancellationJournal(
  event: ShipmentStatusEvent
): CancellationJournal | null {
  const m = object(event.metadata).shipmentCancellationV1;
  return event.action === CANCELLATION_ACTION &&
    m?.version === 1 &&
    typeof m.requestKey === "string"
    ? (m as CancellationJournal)
    : null;
}
export async function readCancellationEventsTx(
  tx: ShipmentTx,
  shipmentId: number
) {
  return tx
    .select()
    .from(shipmentStatusEvents)
    .where(eq(shipmentStatusEvents.shipmentId, shipmentId))
    .orderBy(asc(shipmentStatusEvents.id));
}
export function latestCancellation(events: ShipmentStatusEvent[]) {
  return (
    events
      .map(event => ({ event, journal: cancellationJournal(event) }))
      .filter(
        (
          v
        ): v is { event: ShipmentStatusEvent; journal: CancellationJournal } =>
          !!v.journal
      )
      .at(-1) ?? null
  );
}
export const cancellationActive = (state: CancellationState) =>
  ["PENDING_REVIEW", "PAYMENT_CHECK_REQUIRED", "VOID_PENDING"].includes(state);

/** No status-only interpretation: a legacy empty issued default is NOT an issued invoice.
 * Conversely error+DISPATCHING/UNKNOWN and any unclassified provider metadata are unsafe. */
export function shipmentInvoiceState(
  row: Shipment,
  ledger: Invoice[]
): CancellationView["invoiceStatus"] {
  if (
    ledger.length > 1 ||
    ledger.some(i => i.userId !== row.userId || i.shipmentId !== row.id)
  )
    return "UNKNOWN";
  const i = ledger[0];
  if (!i)
    return row.invoiceNumber ||
      row.invoiceDate ||
      ["voided", "allowance", "issuing"].includes(
        String(row.invoiceStatus).toLowerCase()
      )
      ? "UNKNOWN"
      : "NONE";
  if (
    i.orderId !== `SH-${row.shipmentNo}` &&
    (i.invoiceNumber ||
      i.invoiceDate ||
      Object.keys(object(i.amegoResponse)).length)
  )
    return "UNKNOWN";
  const response = object(i.amegoResponse),
    issue = object(response.piggyOriginalIssueV1),
    voidProof = object(response.shipmentCancellationVoidV1);
  if (
    (row.invoiceNumber && row.invoiceNumber !== i.invoiceNumber) ||
    (row.invoiceDate && !i.invoiceDate) ||
    (String(row.invoiceStatus).toLowerCase() === "voided" &&
      i.status !== "voided")
  )
    return "UNKNOWN";
  if (confirmedShipmentCancellationVoid(i)) return "VOIDED";
  if (voidProof.id) return "VOID_PENDING";
  if (
    (row.invoiceNumber && row.invoiceNumber !== i.invoiceNumber) ||
    (row.invoiceDate && !i.invoiceDate)
  )
    return "UNKNOWN";
  if (i.status === "voided" || i.status === "allowance") return "UNKNOWN";
  if (i.invoiceNumber && i.invoiceDate && i.status === "issued")
    return "ISSUED";
  if (i.invoiceNumber || i.invoiceDate || row.invoiceNumber || row.invoiceDate)
    return "UNKNOWN";
  if (
    Object.keys(response).length ||
    ["DISPATCHING", "UNKNOWN", "ISSUED"].includes(issue.state)
  )
    return "UNKNOWN";
  return ["issued", "error"].includes(i.status) &&
    !["voided", "allowance", "issuing"].includes(
      String(row.invoiceStatus).toLowerCase()
    )
    ? "NONE"
    : "UNKNOWN";
}
export function shipmentInvoiceIdentity(
  result: unknown,
  invoice: Invoice
): boolean {
  try {
    const outer = object(result),
      row = object(outer.data);
    return (
      outer.code === 0 &&
      !!invoice.invoiceNumber &&
      row.invoice_number === invoice.invoiceNumber &&
      row.order_id === invoice.orderId &&
      row.buyer_identifier === invoice.buyerIdentifier &&
      row.buyer_name === invoice.buyerName &&
      ["total_amount", "sales_amount", "tax_amount"].every(
        (key, n) =>
          ["string", "number"].includes(typeof row[key]) &&
          decimalUnits(String(row[key]), 2, 10) ===
            decimalUnits(
              [invoice.totalAmount, invoice.salesAmount, invoice.taxAmount][n],
              2,
              10
            )
      )
    );
  } catch {
    return false;
  }
}
export function confirmedShipmentInvoiceVoid(
  result: unknown,
  invoice: Invoice
): boolean {
  const row = object(object(result).data);
  return (
    shipmentInvoiceIdentity(result, invoice) &&
    ["C0501", "A0501"].includes(row.invoice_type) &&
    row.invoice_status === 99 &&
    (row.wait === undefined ||
      (Array.isArray(row.wait) && row.wait.length === 0)) &&
    (row.allowance === undefined ||
      (Array.isArray(row.allowance) && row.allowance.length === 0))
  );
}
/** Persisted original-void receipt, shared with refund eligibility. No status-text authority. */
export function confirmedShipmentCancellationVoid(
  invoice: Invoice,
  requestKey?: string
): boolean {
  const proof = object(
    object(invoice.amegoResponse).shipmentCancellationVoidV1
  );
  const merchant = /^AMEGO:(\d{8}):shipment-v1$/.exec(
    String(proof.merchantIdentity)
  );
  const seller = object(object(proof.result).data).seller_identifier;
  return (
    invoice.status === "voided" &&
    proof.version === 1 &&
    proof.state === "CONFIRMED" &&
    typeof proof.id === "string" &&
    !!proof.id &&
    proof.invoiceId === invoice.id &&
    proof.orderId === invoice.orderId &&
    proof.invoiceNumber === invoice.invoiceNumber &&
    typeof proof.requestKey === "string" &&
    !!proof.requestKey &&
    (requestKey === undefined || proof.requestKey === requestKey) &&
    !!merchant &&
    (seller === undefined || seller === merchant[1]) &&
    confirmedShipmentInvoiceVoid(proof.result, invoice)
  );
}
const finalization = new WeakMap<
  object,
  { shipmentId: number; requestKey: string; paid: boolean }
>();
export async function assertShipmentCancellationOpenTx(
  tx: ShipmentTx,
  shipmentId: number
): Promise<void> {
  const [row] = await tx
    .select()
    .from(shipments)
    .where(eq(shipments.id, shipmentId))
    .for("update");
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
  const active = latestCancellation(
    await readCancellationEventsTx(tx, shipmentId)
  );
  if (
    ["CANCELLED", "RETURNED"].includes(row.status) ||
    (active && cancellationActive(active.journal.state))
  )
    throw new TRPCError({
      code: "CONFLICT",
      message:
        "SHIPMENT_CANCELLATION_PENDING: 取消申請核對中，不可新收款、開票或出貨",
    });
}
export async function assertShipmentCancellationPatchTx(
  tx: ShipmentTx,
  shipmentId: number,
  patch: Record<string, unknown>,
  source?: string
) {
  const protectedKeys = [
    "status",
    "totalCost",
    "paymentMethod",
    "paymentProof",
    "paymentSurcharge",
    "pointsUsed",
    "pointsDiscount",
    "breakdownJson",
    "transactionId",
    "warehouseId",
    "sourceOrderId",
    "sourceOrderItemId",
    "userId",
    "trackingNumberTW",
    "loadingDate",
    "containerDate",
    "invoiceNumber",
    "invoiceDate",
    "invoiceStatus",
  ];
  if (!Object.keys(patch).some(k => protectedKeys.includes(k))) return;
  if (
    finalization.get(tx)?.shipmentId === shipmentId &&
    patch.status === "CANCELLED" &&
    Object.keys(patch).every(k =>
      ["status", "adminNote", "invoiceStatus"].includes(k)
    )
  )
    return;
  // Preserve original funds: only an already-persisted exact APPROVED payment receipt
  // in this same transaction may pass the narrow original payment status write.
  if (
    (["sea_financial_guard", "admin_payment_review"].includes(source ?? "") ||
      (source === undefined &&
        typeof patch.paymentProof === "string" &&
        /^(ECPAY|NEWEBPAY|SINOPAC):/.test(patch.paymentProof))) &&
    ["PENDING", "AWAITING_REVIEW"].includes(String(patch.status)) &&
    Object.keys(patch).every(k =>
      ["status", "paymentProof", "paymentProofUploadedAt"].includes(k)
    )
  ) {
    const [row] = await tx
      .select()
      .from(shipments)
      .where(eq(shipments.id, shipmentId))
      .for("update");
    const latest = latestCancellation(
      await readCancellationEventsTx(tx, shipmentId)
    );
    if (
      row &&
      !["CANCELLED", "RETURNED"].includes(row.status) &&
      latest &&
      cancellationActive(latest.journal.state)
    ) {
      const { payments, paymentProofEvents } = await import(
        "../../drizzle/schema"
      );
      const { and } = await import("drizzle-orm");
      const { hasFullOriginalShipmentPayment } = await import(
        "./shipmentCompletion"
      );
      const ps = await tx
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.relatedType, "shipment"),
            eq(payments.relatedId, shipmentId)
          )
        )
        .orderBy(asc(payments.id))
        .for("update");
      const proofs = await tx
        .select()
        .from(paymentProofEvents)
        .where(eq(paymentProofEvents.shipmentId, shipmentId))
        .orderBy(asc(paymentProofEvents.id));
      if (hasFullOriginalShipmentPayment(row, ps, proofs)) {
        if (source === undefined) {
          const p = ps[0],
            prefix = p.paymentGateway?.toUpperCase(),
            trade =
              p.paymentGateway === "ecpay"
                ? p.ecpayTradeNo
                : p.paymentGateway === "newebpay"
                  ? p.newebpayTradeNo
                  : p.sinopacPayToken;
          if (
            typeof patch.paymentProof !== "string" ||
            !prefix ||
            !trade ||
            ![`${prefix}:${trade}`, `${prefix}:${p.merchantTradeNo}`].includes(
              patch.paymentProof
            )
          )
            throw new TRPCError({
              code: "CONFLICT",
              message: "ORIGINAL_PROVIDER_PROOF_IDENTITY_REQUIRED",
            });
        }
        if (latest.journal.state === "PENDING_REVIEW" && latest.journal.paid)
          return;
        const j = { ...latest.journal, state: "PENDING_REVIEW", paid: true };
        delete j.result;
        await tx.insert(shipmentStatusEvents).values({
          shipmentId,
          userId: row.userId,
          previousStatus: row.status,
          status: row.status,
          source: "shipment_cancel_review",
          action: CANCELLATION_ACTION,
          shipmentRevision: row.revision,
          dedupeKey: `cancel_v1_original_paid_${ps[0].id}`,
          metadata: { shipmentCancellationV1: j },
        });
        return;
      }
    }
  }
  await assertShipmentCancellationOpenTx(tx, shipmentId);
}
/** Server-only authority; rechecks stored approval and exact original provider receipt under mutex.
 * A source string, DTO flag, or requestKey alone can never bypass the fence. */
export async function withCancellationFinalizationTx<T>(
  tx: ShipmentTx,
  row: Shipment,
  requestKey: string,
  run: () => Promise<T>
): Promise<T> {
  const latest = latestCancellation(await readCancellationEventsTx(tx, row.id));
  if (
    !latest ||
    latest.journal.requestKey !== requestKey ||
    latest.journal.decision !== "APPROVE" ||
    !cancellationActive(latest.journal.state)
  )
    throw new TRPCError({
      code: "CONFLICT",
      message: "CANCELLATION_APPROVAL_AUTHORITY_REQUIRED",
    });
  if (
    latest.event.userId !== row.userId ||
    latest.event.shipmentId !== row.id ||
    latest.event.actorUserId !== latest.journal.actorId ||
    latest.journal.actorRole !== "STAFF"
  )
    throw new TRPCError({
      code: "CONFLICT",
      message: "CANCELLATION_APPROVAL_ACTOR_IDENTITY_REQUIRED",
    });
  if (latest.journal.paid) {
    const { payments, paymentProofEvents, bankTransfers, activityLogs } =
      await import("../../drizzle/schema");
    const { and, inArray } = await import("drizzle-orm");
    const { hasFullOriginalShipmentPayment, hasFullManualShipmentPayment } =
      await import("./shipmentCompletion");
    const { assertOriginalCashPaidTx } = await import(
      "./cashFundingIntegration"
    );
    const ps = await tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.relatedType, "shipment"),
          eq(payments.relatedId, row.id)
        )
      )
      .orderBy(asc(payments.id))
      .for("update");
    const proofs = await tx
      .select()
      .from(paymentProofEvents)
      .where(eq(paymentProofEvents.shipmentId, row.id))
      .orderBy(asc(paymentProofEvents.id));
    const funding = await assertOriginalCashPaidTx(tx, row, ps);
    const coinPaid=await (await import("./shipmentCoinZeroFunding")).readShipmentZeroCoinPaidTx(tx,row,ps);
    const couponPaid=coinPaid?null:await (await import("./shipmentCouponFunding")).readShipmentZeroCouponPaidTx(tx,row,ps);
    if (
      !coinPaid && !couponPaid && funding.kind === "NONE" &&
      !hasFullOriginalShipmentPayment(row, ps, proofs)
    ) {
      const transfers = ps.length
        ? await tx
            .select()
            .from(bankTransfers)
            .where(
              inArray(
                bankTransfers.paymentId,
                ps.map(p => p.id)
              )
            )
            .orderBy(asc(bankTransfers.id))
            .for("update")
        : [];
      const audits = ps.length
        ? await tx
            .select()
            .from(activityLogs)
            .where(
              and(
                eq(activityLogs.action, "UPDATE_PAYMENT_STATUS"),
                inArray(
                  activityLogs.targetId,
                  ps.map(p => String(p.id))
                )
              )
            )
            .orderBy(asc(activityLogs.id))
        : [];
      if (!hasFullManualShipmentPayment(row, ps, transfers, audits))
        throw new TRPCError({
          code: "CONFLICT",
          message: "CANCELLATION_ORIGINAL_PAID_EVIDENCE_REQUIRED",
        });
    }
  } else {
    const { payments, paymentProofEvents } = await import(
      "../../drizzle/schema"
    );
    const { and } = await import("drizzle-orm");
    const ps = await tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.relatedType, "shipment"),
          eq(payments.relatedId, row.id)
        )
      )
      .orderBy(asc(payments.id))
      .for("update");
    const proofs = await tx
      .select()
      .from(paymentProofEvents)
      .where(eq(paymentProofEvents.shipmentId, row.id));
    if (
      ps.some(
        p =>
          p.status === "paid" ||
          p.status === "refunded" ||
          p.paymentDate ||
          Number(p.refundAmount ?? 0) !== 0
      ) ||
      proofs.some(p => p.eventType === "APPROVED")
    )
      throw new TRPCError({
        code: "CONFLICT",
        message: "UNPAID_CANCELLATION_HAS_PAYMENT",
      });
    if (ps.some(p => p.paymentMethod !== "transfer")) {
      const {
        originalUnpaidIdentityTx,
        unpaidHash,
        unpaidReleaseAllowed,
        validProviderClosure,
      } = await import("./shipmentUnpaidPayment");
      const receipt = latest.journal.unpaidPayment;
      const original = await originalUnpaidIdentityTx(
        tx,
        row,
        ps,
        await readCancellationEventsTx(tx, row.id)
      );
      // The snapshot before TradeNo discovery may omit TradeNo. Compare the frozen
      // identity excluding that one discovered field, then bind it to the query.
      const beforeIdentity = { ...original };
      delete beforeIdentity.tradeNo;
      if (
        !receipt ||
        receipt.version !== 1 ||
        ps.length !== 1 ||
        ps[0].status !== "expired" ||
        receipt.paymentId !== ps[0].id ||
        receipt.paymentHash !== unpaidHash(ps[0]) ||
        ![unpaidHash(original), unpaidHash(beforeIdentity)].includes(
          receipt.identityHash
        ) ||
        receipt.requestKey !== requestKey ||
        receipt.actorId !== latest.journal.actorId ||
        receipt.query.merchantId !== original.merchantId ||
        receipt.query.mode !== original.mode ||
        receipt.query.merchantTradeNo !== ps[0].merchantTradeNo ||
        receipt.query.tradeNo !== ps[0].newebpayTradeNo ||
        receipt.query.amountMoneyCents !== original.amountMoneyCents ||
        receipt.query.closeStatus !== "0" ||
        receipt.query.backStatus !== "0" ||
        !/^[a-f0-9]{64}$/.test(receipt.query.responseHash) ||
        !Number.isFinite(Date.parse(receipt.query.checkedAt)) ||
        Math.abs(Date.now() - Date.parse(receipt.query.checkedAt)) > 60000 ||
        (receipt.providerClosure &&
          !validProviderClosure(receipt.providerClosure, new Date())) ||
        !unpaidReleaseAllowed(receipt.query, receipt.providerClosure)
      )
        throw new TRPCError({
          code: "CONFLICT",
          message: "UNPAID_CANCELLATION_ORIGINAL_CLOSURE_REQUIRED",
        });
      if (receipt.providerClosure) {
        const { authorizeNewebpayRefundAdmin } = await import(
          "./newebpayRefundAdmin"
        );
        await authorizeNewebpayRefundAdmin(tx, row, latest.journal.actorId);
      }
    }
  }
  const ledger = await tx
    .select()
    .from(invoices)
    .where(eq(invoices.shipmentId, row.id))
    .orderBy(asc(invoices.id))
    .for("update");
  const status = shipmentInvoiceState(row, ledger);
  if (
    status !== "NONE" &&
    (status !== "VOIDED" ||
      ledger[0].id !== latest.journal.invoiceId ||
      object(ledger[0].amegoResponse).shipmentCancellationVoidV1?.id !==
        latest.journal.voidId ||
      object(ledger[0].amegoResponse).shipmentCancellationVoidV1?.requestKey !==
        requestKey)
  )
    throw new TRPCError({
      code: "CONFLICT",
      message: "CANCELLATION_CONFIRMED_ORIGINAL_VOID_REQUIRED",
    });
  finalization.set(tx, {
    shipmentId: row.id,
    requestKey,
    paid: latest.journal.paid,
  });
  try {
    return await run();
  } finally {
    finalization.delete(tx);
  }
}
export function hasCancellationFinalizationAuthority(
  tx: ShipmentTx,
  shipmentId: number
) {
  return finalization.get(tx)?.shipmentId === shipmentId;
}

export function hasCancellationPaidFinalizationAuthority(
  tx: ShipmentTx,
  shipmentId: number
) {
  const a = finalization.get(tx);
  return a?.shipmentId === shipmentId && a.paid;
}
