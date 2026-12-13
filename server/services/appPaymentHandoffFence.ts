import { and, asc, eq } from "drizzle-orm";
import { payments, shipments, shipmentStatusEvents } from "../../drizzle/schema";
import { withTransaction } from "../db";
import type { ShipmentTx } from "./shipmentCompletion";
import type { AppPaymentHandoff } from "./appPaymentHandoff";
import { decimalToCashCents } from "./cashWalletMath";
import { decryptAES, getNewebpayConfig, verifyTradeSha } from "./newebpay";
import { assertShipmentCancellationOpenTx } from "./shipmentCancellationFence";

const invalid = (): never => { throw new Error("ORIGINAL_HANDOFF_PAYMENT_UNAVAILABLE"); };
const canonical = (fields: Record<string, unknown>) => JSON.stringify(Object.keys(fields).sort().map(key => [key, fields[key]]));

/** Reads the signed original form, never a query parameter or redirect URL. */
async function identity(handoff: AppPaymentHandoff) {
  let number: string | undefined, amount: string | undefined;
  if (handoff.gateway === "ecpay") {
    number = handoff.fields.MerchantTradeNo;
    amount = handoff.fields.TotalAmount;
  } else {
    const cfg = await getNewebpayConfig();
    if (handoff.fields.MerchantID !== cfg.merchantId ||
        !verifyTradeSha(handoff.fields.TradeInfo, handoff.fields.TradeSha, cfg.hashKey, cfg.hashIV)) invalid();
    const plain = decryptAES(handoff.fields.TradeInfo, cfg.hashKey, cfg.hashIV);
    const pairs = plain.split("&").map(part => [part.slice(0, part.indexOf("=")), part.slice(part.indexOf("=") + 1)]);
    for (const key of ["MerchantOrderNo", "Amt"]) if (pairs.filter(pair => pair[0] === key).length !== 1) invalid();
    number = pairs.find(pair => pair[0] === "MerchantOrderNo")?.[1];
    amount = pairs.find(pair => pair[0] === "Amt")?.[1];
  }
  if (!number || !/^[A-Za-z0-9_-]{1,64}$/.test(number) || !amount || !/^\d+$/.test(amount) || !Number.isSafeInteger(Number(amount)) || Number(amount) < 1) invalid();
  return { number: number!, cents: (BigInt(amount!) * BigInt(100)).toString() };
}

/** No provider IO or mutation. Pending external cancellation keeps parcels reserved. */
export async function assertOriginalPaymentHandoff(handoff: AppPaymentHandoff, ownerId: number): Promise<void> {
  const original = await identity(handoff);
  await withTransaction(async (tx: ShipmentTx) => {
    const found = await tx.select().from(payments).where(eq(payments.merchantTradeNo, original.number));
    if (found.length !== 1) invalid();
    const payment = found[0];
    if (payment.userId !== ownerId || payment.paymentGateway !== handoff.gateway ||
        payment.status !== "pending" || payment.paymentDate || payment.refundAmount && Number(payment.refundAmount) !== 0 ||
        decimalToCashCents(payment.amount).toString() !== original.cents) invalid();
    if (payment.relatedType !== "shipment") return;
    if (!payment.relatedId) invalid();
    const [shipment] = await tx.select().from(shipments).where(eq(shipments.id, payment.relatedId!)).for("update");
    if (!shipment || shipment.userId !== ownerId || shipment.status !== "PENDING_PAYMENT" ||
        shipment.loadingDate || shipment.containerDate || shipment.completedAt || shipment.deliveredAt) invalid();
    const rows = await tx.select().from(payments).where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipment.id))).orderBy(asc(payments.id)).for("update");
    if (rows.length !== 1 || rows[0].id !== payment.id || rows[0].status !== "pending" || rows[0].paymentDate ||
        rows[0].merchantTradeNo !== original.number || rows[0].userId !== ownerId ||
        rows[0].paymentGateway !== handoff.gateway || decimalToCashCents(rows[0].amount).toString() !== original.cents) invalid();
    await assertShipmentCancellationOpenTx(tx, shipment.id);
    const intents = await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId, shipment.id), eq(shipmentStatusEvents.action, "APP_CASHIER_INTENT")));
    if (intents.length) {
      const intent = intents.length === 1 ? intents[0].metadata as Record<string, any> | null : null;
      if (!intent || intent.state !== "READY" || intent.actorId !== ownerId || intent.paymentId !== payment.id ||
          intent.merchantTradeNo !== original.number || intent.method !== handoff.gateway || intent.totalCents !== original.cents ||
          intent.revision !== shipment.revision || !intent.form || intent.form.actionUrl !== handoff.actionUrl ||
          canonical(intent.form.fields) !== canonical(handoff.fields)) invalid();
    }
  });
}
