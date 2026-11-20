import { eq, and, desc, asc, sql, like, or, count, gte, lte, isNotNull, ne, inArray } from "drizzle-orm";
import {
  shipments,
  InsertShipment,
  packages,
  shipmentServiceItems,
  calculationQuotes,
} from "../../drizzle/schema";
import { getDb, withTransaction } from "./core";
import { updateShipmentLocked, type ShipmentWriteOptions } from "../services/shipmentLifecycle";
import type { ShipmentTx } from "../services/shipmentCompletion";

// ─── Shipments ───
export async function createShipment(data: InsertShipment) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db.insert(shipments).values(data).returning({ id: shipments.id });
  return row.id;
}

export async function getShipmentById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(shipments).where(eq(shipments.id, id)).limit(1);
  return r[0] ?? null;
}

export async function getShipmentByAppRequestKey(userId: number, appRequestKey: string) {
  const db = await getDb();
  if (!db) return null;
  const r = await db
    .select()
    .from(shipments)
    .where(and(eq(shipments.userId, userId), eq(shipments.appRequestKey, appRequestKey)))
    .limit(1);
  return r[0] ?? null;
}

export async function getShipmentsByIds(ids: number[]) {
  const db = await getDb();
  if (!db || !ids.length) return [];
  return db.select().from(shipments).where(inArray(shipments.id, ids)).orderBy(asc(shipments.id));
}

export async function listShipmentsByUser(
  userId: number,
  opts?: { status?: string; page?: number; limit?: number }
) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const page = opts?.page ?? 1,
    limit = opts?.limit ?? 20;
  const conds = [eq(shipments.userId, userId)];
  if (opts?.status) conds.push(eq(shipments.status, opts.status));
  const [data, tot] = await Promise.all([
    db
      .select()
      .from(shipments)
      .where(and(...conds))
      .orderBy(desc(shipments.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ count: count() }).from(shipments).where(and(...conds)),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function listAllShipments(opts: {
  page: number;
  limit: number;
  status?: string;
  search?: string;
  hasProof?: boolean;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.status) conds.push(eq(shipments.status, opts.status));
  if (opts.search)
    conds.push(
      or(
        like(shipments.shipmentNo, `%${opts.search}%`),
        like(shipments.recipientName, `%${opts.search}%`)
      )
    );
  if (opts.hasProof)
    conds.push(
      and(
        isNotNull(shipments.paymentProof),
        ne(shipments.paymentProof, "WALLET_PAY")
      )
    );
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db
      .select()
      .from(shipments)
      .where(where)
      .orderBy(desc(shipments.createdAt))
      .limit(opts.limit)
      .offset((opts.page - 1) * opts.limit),
    db.select({ count: count() }).from(shipments).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function exportAllShipments(opts: {
  status?: string;
  search?: string;
  dateFrom?: Date;
  dateTo?: Date;
}) {
  const db = await getDb();
  if (!db) return [];
  const conds: any[] = [];
  if (opts.status) conds.push(eq(shipments.status, opts.status));
  if (opts.search)
    conds.push(
      or(
        like(shipments.shipmentNo, `%${opts.search}%`),
        like(shipments.recipientName, `%${opts.search}%`)
      )
    );
  if (opts.dateFrom) conds.push(gte(shipments.createdAt, opts.dateFrom));
  if (opts.dateTo) conds.push(lte(shipments.createdAt, opts.dateTo));
  const where = conds.length > 0 ? and(...conds) : undefined;
  return db
    .select({
      id: shipments.id,
      shipmentNo: shipments.shipmentNo,
      recipientName: shipments.recipientName,
      phone: shipments.phone,
      shippingAddress: shipments.shippingAddress,
      idNumber: shipments.idNumber,
      taxId: shipments.taxId,
      invoiceTitle: shipments.invoiceTitle,
      status: shipments.status,
      totalCost: shipments.totalCost,
      totalWeight: shipments.totalWeight,
      totalCbm: shipments.totalCbm,
      totalCai: shipments.totalCai,
      packageCount: shipments.packageCount,
      trackingNumberTW: shipments.trackingNumberTW,
      carrierType: shipments.carrierType,
      carrierId: shipments.carrierId,
      loadingDate: shipments.loadingDate,
      note: shipments.note,
      adminNote: shipments.adminNote,
      paymentMethod: shipments.paymentMethod,
      paymentProof: shipments.paymentProof,
      pointsUsed: shipments.pointsUsed,
      pointsDiscount: shipments.pointsDiscount,
      deliveryLocationName: shipments.deliveryLocationName,
      deliveryLocationRate: shipments.deliveryLocationRate,
      invoiceNumber: shipments.invoiceNumber,
      invoiceDate: shipments.invoiceDate,
      userId: shipments.userId,
      createdAt: shipments.createdAt,
    })
    .from(shipments)
    .where(where)
    .orderBy(desc(shipments.createdAt))
    .limit(5000);
}

export async function updateShipment(id: number, data: Partial<InsertShipment>, options: ShipmentWriteOptions = {}) {
  const { adjustShipmentPriceLocked } = await import("../services/v414ShipmentPriceAdjustment");
  return withTransaction((tx: ShipmentTx) => data.totalCost === undefined
    ? updateShipmentLocked(tx, id, data, options)
    : adjustShipmentPriceLocked(tx, id, data, options));
}

export async function deleteShipment(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(shipments).where(eq(shipments.id, id));
}

export async function getShipmentPackages(shipmentId: number) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(packages)
    .where(eq(packages.shipmentId, shipmentId))
    .orderBy(desc(packages.createdAt));
}

export async function getShipmentPackagesByShipmentIds(shipmentIds: number[]) {
  const uniqueIds = Array.from(new Set(shipmentIds.filter((id) => Number.isSafeInteger(id) && id > 0)));
  const db = await getDb();
  if (!db || uniqueIds.length === 0) return [];
  return db
    .select()
    .from(packages)
    .where(inArray(packages.shipmentId, uniqueIds))
    .orderBy(desc(packages.createdAt));
}

// ─── Shipment Service Items ───
export async function listServiceItems() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(shipmentServiceItems)
    .where(eq(shipmentServiceItems.isActive, true))
    .orderBy(asc(shipmentServiceItems.name));
}

export async function upsertServiceItem(data: any) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  if (data.id) {
    await db
      .update(shipmentServiceItems)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(shipmentServiceItems.id, data.id));
    return data.id;
  }
  const [row] = await db
    .insert(shipmentServiceItems)
    .values(data)
    .returning({ id: shipmentServiceItems.id });
  return row.id;
}

export async function deleteServiceItem(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db
    .update(shipmentServiceItems)
    .set({ isActive: false, updatedAt: new Date() })
    .where(eq(shipmentServiceItems.id, id));
}

// ─── Calculation Quotes ───
export async function createQuote(calculationResult: any) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db
    .insert(calculationQuotes)
    .values({ calculationResult })
    .returning({ id: calculationQuotes.id });
  return row.id;
}

export async function getQuoteById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const r = await db
    .select()
    .from(calculationQuotes)
    .where(eq(calculationQuotes.id, id))
    .limit(1);
  return r[0] ?? null;
}
