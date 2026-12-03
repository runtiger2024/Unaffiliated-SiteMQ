import { normalizePackageStatus, normalizePackageStatusWrite, packageStatusFilterValues } from "../../shared/packageStatus";
import { eq, and, desc, sql, like, or, count, isNull, inArray } from "drizzle-orm";
import {
  packages,
  InsertPackage,
  packageBoxes,
  InsertPackageBox,
  users,
} from "../../drizzle/schema";
import { getDb } from "./core";
import { TRPCError } from "@trpc/server";
import { AmbiguousTrackingMatchError, selectTrackingCandidate } from "../../shared/trackingMatch";

// ─── Packages ───
export async function createPackage(data: InsertPackage) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db.insert(packages).values(normalizePackageStatusWrite(data)).returning({ id: packages.id });
  return row.id;
}

export async function getPackageById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(packages).where(eq(packages.id, id)).limit(1);
  return r[0] ?? null;
}

export async function getPackagesByIds(ids: number[]) {
  if (ids.length === 0) return [];
  const db = await getDb();
  if (!db) return [];
  return db.select().from(packages).where(inArray(packages.id, ids));
}

export async function listPackagesByUser(
  userId: number,
  opts?: { status?: string; page?: number; limit?: number; noShipment?: boolean }
) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const page = opts?.page ?? 1,
    limit = opts?.limit ?? 20;
  const conds = [eq(packages.userId, userId)];
  if (opts?.status) conds.push(inArray(packages.status, packageStatusFilterValues(opts.status)));
  if (opts?.noShipment) conds.push(isNull(packages.shipmentId));
  const [data, tot] = await Promise.all([
    db
      .select()
      .from(packages)
      .where(and(...conds))
      .orderBy(desc(packages.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ count: count() }).from(packages).where(and(...conds)),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function listAllPackages(opts: {
  page: number;
  limit: number;
  status?: string;
  search?: string;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.status) conds.push(inArray(packages.status, packageStatusFilterValues(opts.status)));
  if (opts.search) {
    const s = opts.search.trim();
    conds.push(
      or(
        like(packages.trackingNumber, `%${s}%`),
        like(packages.productName, `%${s}%`),
        sql`UPPER(${users.memberNo}) LIKE UPPER(${`%${s}%`})`,
        sql`UPPER(${users.name}) LIKE UPPER(${`%${s}%`})`
      )
    );
  }
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db
      .select({
        id: packages.id,
        trackingNumber: packages.trackingNumber,
        productName: packages.productName,
        quantity: packages.quantity,
        note: packages.note,
        productUrl: packages.productUrl,
        modelNumber: packages.modelNumber,
        spec: packages.spec,
        productImages: packages.productImages,
        warehouseImages: packages.warehouseImages,
        warehouseThumbnails: packages.warehouseThumbnails,
        status: packages.status,
        arrivedBoxesJson: packages.arrivedBoxesJson,
        totalCalculatedFee: packages.totalCalculatedFee,
        warehouseRemark: packages.warehouseRemark,
        claimProof: packages.claimProof,
        exceptionStatus: packages.exceptionStatus,
        exceptionNote: packages.exceptionNote,
        billingCategory: packages.billingCategory,
        claimReviewStatus: packages.claimReviewStatus,
        userId: packages.userId,
        shipmentId: packages.shipmentId,
        createdAt: packages.createdAt,
        updatedAt: packages.updatedAt,
        userName: users.name,
      })
      .from(packages)
      .leftJoin(users, eq(packages.userId, users.id))
      .where(where)
      .orderBy(desc(packages.createdAt))
      .limit(opts.limit)
      .offset((opts.page - 1) * opts.limit),
    db.select({ count: count() }).from(packages).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function updatePackage(id: number, data: Partial<InsertPackage>) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(packages)
    .set({ ...normalizePackageStatusWrite(data), updatedAt: new Date() })
    .where(eq(packages.id, id));
}

export async function deletePackage(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(packages).where(eq(packages.id, id));
}

export async function listPendingReviewPackages() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(packages)
    .where(or(eq(packages.status, "PENDING_INFO"), eq(packages.status, "PENDING_REVIEW")))
    .orderBy(packages.updatedAt);
}

export async function searchUnclaimedPackages(trackingNumber: string) {
  const db = await getDb();
  if (!db) return [];
  // 搜尋條件：userId=0（無主包裹）OR status='UNCLAIMED'（由管理端無主包裹頁建立的包裹）
  return db
    .select()
    .from(packages)
    .where(
      and(
        like(packages.trackingNumber, `%${trackingNumber}%`),
        or(eq(packages.userId, 0), eq(packages.status, 'UNCLAIMED'))
      )
    )
    .orderBy(desc(packages.createdAt))
    .limit(20);
}

export async function claimPackage(packageId: number, userId: number) {
  const db = await getDb();
  if (!db) return false;
  // 認領後直接設為 PENDING_INFO（等待客戶補充商品資訊），不先設 RECEIVED
  // WHERE 條件：userId=0 OR status='UNCLAIMED'，允許認領由管理端建立的 UNCLAIMED 包裹
  const claimed = await db
    .update(packages)
    .set({ userId, status: "PENDING_INFO", claimReviewStatus: "pending_info", updatedAt: new Date() })
    .where(and(eq(packages.id, packageId), or(eq(packages.userId, 0), eq(packages.status, 'UNCLAIMED'))))
    .returning({ id: packages.id });
  return claimed.length === 1;
}

/**
 * 查詢客戶已預報但尚未入庫的包裹（status=PENDING），用於入庫時自動配對
 * 回傳包裹資訊 + 用戶資訊（姓名、會員編號）
 */
export async function findForecastedByTrackingNumber(trackingNumber: string, transaction?: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">) {
  const db = transaction ?? await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "暫時無法查詢預報包裹，請稍後重試" });
  const rows = await db
    .select({
      id: packages.id,
      trackingNumber: packages.trackingNumber,
      productName: packages.productName,
      quantity: packages.quantity,
      note: packages.note,
      productUrl: packages.productUrl,
      modelNumber: packages.modelNumber,
      spec: packages.spec,
      productImages: packages.productImages,
      status: packages.status,
      userId: packages.userId,
      warehouseId: packages.warehouseId,
      createdAt: packages.createdAt,
      updatedAt: packages.updatedAt,
      userName: users.name,
      userEmail: users.email,
      memberNo: users.memberNo,
    })
    .from(packages)
    .leftJoin(users, eq(packages.userId, users.id))
    .where(eq(packages.status, "PENDING"));
  // No contains/digit extraction or LIMIT 1: canonical comparison must see all
  // eligible candidates before deciding, including different owners/warehouses.
  try { return selectTrackingCandidate(rows, trackingNumber); }
  catch (error) {
    if (error instanceof AmbiguousTrackingMatchError) throw new TRPCError({ code: "CONFLICT", message: error.message });
    throw error;
  }
}

export async function countNewForecastPackages() {
  const db = await getDb();
  if (!db) return 0;
  const r = await db
    .select({ count: count() })
    .from(packages)
    .where(eq(packages.status, "PENDING"));
  return r[0]?.count ?? 0;
}

// ─── Package Boxes (分箱管理) ───
export async function listPackageBoxes(packageId: number) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(packageBoxes)
    .where(eq(packageBoxes.packageId, packageId))
    .orderBy(packageBoxes.boxNumber);
}

export async function createPackageBox(data: InsertPackageBox) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const cbm =
    data.length && data.width && data.height
      ? Number(((data.length * data.width * data.height) / 1000000).toFixed(6))
      : null;
  const [row] = await db
    .insert(packageBoxes)
    .values({ ...data, cbm })
    .returning({ id: packageBoxes.id });
  return row.id;
}

export async function updatePackageBox(id: number, data: Partial<InsertPackageBox>) {
  const db = await getDb();
  if (!db) return;
  const updateData: any = { ...data };
  if (
    data.length !== undefined &&
    data.width !== undefined &&
    data.height !== undefined
  ) {
    updateData.cbm =
      data.length && data.width && data.height
        ? Number(((data.length * data.width * data.height) / 1000000).toFixed(6))
        : null;
  }
  await db.update(packageBoxes).set(updateData).where(eq(packageBoxes.id, id));
}

export async function deletePackageBox(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(packageBoxes).where(eq(packageBoxes.id, id));
}

export async function getPackageBoxesSummary(packageId: number) {
  const db = await getDb();
  if (!db) return { totalBoxes: 0, totalWeight: 0, totalCbm: 0 };
  const boxes = await db
    .select()
    .from(packageBoxes)
    .where(eq(packageBoxes.packageId, packageId));
  const totalBoxes = boxes.length;
  const totalWeight = boxes.reduce((sum, b) => sum + (b.weight || 0), 0);
  const totalCbm = boxes.reduce((sum, b) => sum + (b.cbm || 0), 0);
  return { totalBoxes, totalWeight, totalCbm };
}
