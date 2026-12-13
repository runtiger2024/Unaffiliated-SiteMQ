import { and, asc, eq } from "drizzle-orm";
import {
  payments,
  shipmentStatusEvents,
  type Payment,
  type Shipment,
} from "../../drizzle/schema";
import type { ShipmentTx } from "./shipmentCompletion";
import type { TrustedOriginalProviderPaid } from "./originalProviderPayment";
import { decimalUnits } from "../../shared/mallV397Pricing";
import { unpaidHash } from "./shipmentUnpaidPayment";

/** Called only after authenticated original-provider paid persistence and original
 * approval capture in the SAME locked transaction. No parcel/logistics/invoice/reward writer. */
export async function recordCancelledOriginalPaymentTx(
  tx: ShipmentTx,
  shipment: Shipment,
  payment: Payment,
  identity: TrustedOriginalProviderPaid
) {
  const trade =
    identity.gateway === "newebpay"
      ? payment.newebpayTradeNo
      : identity.gateway === "ecpay"
        ? payment.ecpayTradeNo
        : payment.sinopacPayToken;
  if (
    !["CANCELLED", "RETURNED"].includes(shipment.status) ||
    payment.status !== "paid" ||
    !payment.paymentDate ||
    payment.relatedId !== shipment.id ||
    payment.relatedType !== "shipment" ||
    payment.userId !== shipment.userId ||
    payment.paymentGateway !== identity.gateway ||
    payment.merchantTradeNo !== identity.merchantTradeNo ||
    trade !== identity.providerTradeNo ||
    !trade ||
    decimalUnits(payment.amount, 2, 10) !==
      decimalUnits(String(identity.amount), 2, 10)
  )
    throw Error("CANCELLED_ORIGINAL_PAID_IDENTITY_REQUIRED");
  const rows = await tx
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.relatedType, "shipment"),
        eq(payments.relatedId, shipment.id)
      )
    )
    .orderBy(asc(payments.id))
    .for("update");
  if (rows.length !== 1 || rows[0].id !== payment.id)
    throw Error("CANCELLED_ORIGINAL_PAID_UNIQUE_REQUIRED");
  const key =
    "cancel_late_paid_" + unpaidHash([payment.id, identity.gateway, trade]);
  await tx
    .insert(shipmentStatusEvents)
    .values({
      shipmentId: shipment.id,
      userId: shipment.userId,
      status: shipment.status,
      previousStatus: shipment.status,
      shipmentRevision: shipment.revision,
      source: "original_provider_late_payment",
      action: "CANCELLATION_LATE_PAYMENT",
      dedupeKey: key,
      metadata: {
        version: 1,
        paymentId: payment.id,
        gateway: identity.gateway,
        providerTradeHash: unpaidHash(trade),
        amount: payment.amount,
        state: "FINANCE_REVIEW_REQUIRED",
        message:
          "取消後收到原付款，已保留實收；請財務核對，不恢復物流、不自動退款或開票。",
      },
    })
    .onConflictDoNothing();
}
