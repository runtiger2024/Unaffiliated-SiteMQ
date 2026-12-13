import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { payments, shipmentStatusEvents } from "../../drizzle/schema";
import { projectShipmentCancellation, projectShipmentRefund } from "../../shared/shipmentCancellationDisplay";
import { database } from "./mallCore";

type DisplayRow = { id: number; userId: number | null; status: string };
/** Caller supplies already-authorized rows. One bounded read of latest journals;
 * no per-row transactions, invoice queries, provider IO, or financial writes. */
export async function readShipmentCancellationDisplays<T extends DisplayRow>(rows: readonly T[], reader?: Pick<Awaited<ReturnType<typeof database>>, "selectDistinctOn" | "select">) {
  if (rows.length > 100) throw new Error("請分頁讀取集運資料");
  if (!rows.length) return [] as Array<T & { cancellation: ReturnType<typeof projectShipmentCancellation> }>;
  const db = reader ?? await database();
  const ids = Array.from(new Set(rows.map(row => row.id)));
  const latest = await db.selectDistinctOn([shipmentStatusEvents.shipmentId], {
    shipmentId: shipmentStatusEvents.shipmentId,
    userId: shipmentStatusEvents.userId,
    metadata: shipmentStatusEvents.metadata,
  }).from(shipmentStatusEvents).where(and(
    inArray(shipmentStatusEvents.shipmentId, ids),
    eq(shipmentStatusEvents.action, "SHIPMENT_CANCEL_V1"),
    sql`${shipmentStatusEvents.metadata}->'shipmentCancellationV1'->>'version' = '1'`,
    sql`json_typeof(${shipmentStatusEvents.metadata}->'shipmentCancellationV1'->'requestKey') = 'string'`,
  )).orderBy(asc(shipmentStatusEvents.shipmentId), desc(shipmentStatusEvents.id));
  const paymentRows = await db.select({ id: payments.id, relatedId: payments.relatedId, userId: payments.userId, amount: payments.amount, refundAmount: payments.refundAmount, status: payments.status, merchantTradeNo: payments.merchantTradeNo, ecpayTradeNo: payments.ecpayTradeNo, newebpayTradeNo: payments.newebpayTradeNo, ecpayResponse: payments.ecpayResponse }).from(payments)
    .where(and(eq(payments.relatedType, "shipment"), inArray(payments.relatedId, ids)));
  const byId = new Map(latest.map(event => [event.shipmentId, event]));
  return rows.map(row => {
    const event = byId.get(row.id);
    const refund = projectShipmentRefund(row.userId, paymentRows.filter(p => p.relatedId === row.id));
    return { ...row, cancellation: { ...projectShipmentCancellation(row.status, event && event.userId === row.userId ? event.metadata : undefined), refundLabel: refund.label, refundState: refund.state } };
  });
}
