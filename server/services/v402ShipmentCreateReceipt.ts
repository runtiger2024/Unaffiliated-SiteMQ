import { and, eq, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { shipments, shipmentStatusEvents, type Shipment } from "../../drizzle/schema";
import { canonicalRequestHash } from "./operationReceipts";
import { seaPackingReplayFields } from "../../shared/seaExpressPacking";
import type { ShipmentTx } from "./shipmentCompletion";
import type { WarehouseDb } from "./warehouses";

/** Persist only a digest in the original create event, never the input/recipient. */
export function shipmentCreateRequestHash(input: Record<string, unknown>): string {
  const { origin, appRequestKey, ...intent } = input;
  return canonicalRequestHash(intent);
}
export async function readShipmentCreateReplay(reader: Pick<ShipmentTx, "select">, userId: number, key: string, hash: string): Promise<Shipment | null> {
  const [row] = await reader.select().from(shipments).where(and(eq(shipments.userId, userId), eq(shipments.appRequestKey, key))).limit(1);
  if (!row) return null;
  const events = await reader.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId, row.id), eq(shipmentStatusEvents.userId, userId)));
  const receipt = events.find(event => event.previousStatus === null && event.actorUserId === userId && ["shipment_create", "sea_packing_required"].includes(event.source) && typeof event.metadata === "object" && event.metadata !== null && (event.metadata as Record<string, unknown>).createRequestHash === hash);
  // Historical rows without a verifiable receipt cannot prove exact intent.
  if (!receipt) throw new TRPCError({ code: "CONFLICT", message: "同一建立識別的資料不一致或原回執無法核對，請查看原集運單；勿重新送出。" });
  return row;
}
export async function lockShipmentCreateReplay(tx: WarehouseDb, userId: number, key: string | undefined, hash: string): Promise<Shipment | null> {
  if (!key) return null; // Existing key-less lawful callers retain their original semantics.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`v402:shipment-create:${userId}:${key}`}))`);
  return readShipmentCreateReplay(tx, userId, key, hash);
}
export function shipmentCreateReplayResult(row: Shipment) {
  return { id: row.id, shipmentNo: row.shipmentNo, status: row.status, totalCost: row.totalCost,
    pointsDiscount: Number(row.pointsDiscount ?? 0), paymentSurcharge: Number(row.paymentSurcharge ?? 0),
    ecpayResult: null, newebpayResult: null, sinopacResult: null, ...seaPackingReplayFields(row.breakdownJson), replayed: true as const };
}
