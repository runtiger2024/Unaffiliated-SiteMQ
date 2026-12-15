import { grantNewcomerVouchersTx } from "./services/piggyCoinsNewcomer";
import { shippablePackagePredicate } from "./services/packageStatus";
import { normalizePackageStatus, normalizePackageStatusWrite, packageStatusFilterValues } from "../shared/packageStatus";
import { eq, and, desc, asc, sql, like, or, count, gte, lte, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import {
  users, InsertUser,
  packages, InsertPackage,
  shipments, InsertShipment,
  wallets,
  transactions,
  recipients,
  notifications,
  systemSettings,
  activityLogs,
  calculationQuotes,
  furnitureOrders,
  shipmentServiceItems,
  news,
  faqs,
  staticContents,
  userNotes,
  noteLikes,
  comments,
  commentLikes,
  lineBroadcasts, InsertLineBroadcast,
  invoices, InsertInvoice,
  invoiceAllowances,
  payments, InsertPayment,
  bankTransfers, InsertBankTransfer,
  referralRewards, InsertReferralReward,
  memberLevels, InsertMemberLevel,
  adminRoles, InsertAdminRole,
  adminRoleAssignments, InsertAdminRoleAssignment,
  packageBoxes, InsertPackageBox,
  shipmentNumberCounters,
  shipmentBoxes, InsertShipmentBox,
  shipmentStatusEvents, InsertShipmentStatusEvent,
  notificationOutbox,
  linePushLogs, InsertLinePushLog,
  linePushTemplates, InsertLinePushTemplate,
  emailOtps,
  userExternalIdentities,
} from "../drizzle/schema";
import { escapeLiteralLike } from "../shared/packageSupplement";
import { visibleNotification, listVisibleNotifications, markAllVisibleRead } from "./services/v402Notifications";
import { ENV } from "./_core/env";
import { createInvoiceEmailStore, createAppProfileStore } from "./services/v414InvoiceEmailPersistence";
import { bankTransferWaitingSince } from "./services/adminPaymentWaiting";
import { FIRST_DAILY_SEQUENCE, MAX_DAILY_SEQUENCE, formatShipmentNo, taipeiBusinessDate } from "./services/shipmentNumber";

let _pool: Pool | null = null;
let _db: ReturnType<typeof drizzle<any>> | null = null;

export async function getDb() {
  // Test runners must inject a transaction/DB mock, never use a generic URL.
  // Check before accessing DATABASE_URL (including any already cached pool).
  if (process.env.NODE_ENV === "test") throw new Error("TEST_DATABASE_CONNECTION_FORBIDDEN");
  if (!_db && process.env.DATABASE_URL) {
    try {
      const dbUrl = process.env.DATABASE_URL;
      const needsSsl = dbUrl?.includes('render.com') || dbUrl?.includes('sslmode=require') || process.env.NODE_ENV === 'production';
      _pool = new Pool({
        connectionString: dbUrl,
        ssl: needsSsl ? { rejectUnauthorized: false } : false,
      });
      _db = drizzle(_pool);
    } catch (e) { console.warn("[DB] connect failed:", e); _db = null; }
  }
  return _db;
}

/**
 * Run a callback inside a PostgreSQL transaction.
 * If the callback throws, the transaction is rolled back automatically.
 */
export async function withTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  return db.transaction(fn);
}

// ─── Users ───
export async function generateMemberNo(offset = 0): Promise<string> {
  const db = await getDb();
  if (!db) return `RP${1079241 + offset}`;
  const BASE = 1079241;
  // Use MAX instead of COUNT to avoid collision when users are deleted
  const [result] = await db.select({ maxNo: sql<string | null>`MAX(${users.memberNo})` }).from(users).where(sql`${users.memberNo} ~ '^RP[0-9]+'`);
  let nextNum: number;
  if (result?.maxNo) {
    // Parse the numeric part from the max memberNo (e.g. "RP1079245" -> 1079245)
    const parsed = parseInt(result.maxNo.replace(/^RP/, ""), 10);
    nextNum = (isNaN(parsed) ? BASE : parsed) + 1 + offset;
  } else {
    nextNum = BASE + offset;
  }
  return `RP${nextNum}`;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required");
  const db = await getDb();
  if (!db) return;
  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  (["name", "email", "loginMethod"] as const).forEach((f) => {
    const v = user[f]; if (v === undefined) return; values[f] = v ?? null; updateSet[f] = v ?? null;
  });
  if (user.lastSignedIn !== undefined) { values.lastSignedIn = user.lastSignedIn; updateSet.lastSignedIn = user.lastSignedIn; }
  if (user.role !== undefined) { values.role = user.role; updateSet.role = user.role; }
  else if (user.email && ENV.adminEmail && user.email === ENV.adminEmail) { values.role = "admin"; updateSet.role = "admin"; }
  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();
  // Generate memberNo for new users
  const existing = await db.select({ id: users.id, memberNo: users.memberNo }).from(users).where(eq(users.openId, user.openId)).limit(1);
  if (existing.length === 0) {
    // New user - assign memberNo and referralCode
    // Retry up to 10 times in case of concurrent registration causing memberNo collision
    let lastError: unknown;
    for (let attempt = 0; attempt < 10; attempt++) {
      const memberNo = await generateMemberNo(attempt);
      values.memberNo = memberNo;
      values.referralCode = memberNo; // Use memberNo as referralCode
      try {
        await db.transaction(async tx => {
          const [created] = await tx.insert(users).values(values)
            .onConflictDoNothing({ target: users.openId }).returning({ id: users.id });
          if (created) await grantNewcomerVouchersTx(tx, created.id);
          else await tx.update(users).set(updateSet).where(eq(users.openId, user.openId));
        });
        return; // success
      } catch (err: any) {
        // PostgreSQL unique violation code: 23505
        const isUniqueViolation =
          err?.cause?.code === "23505" ||
          err?.code === "23505" ||
          (err?.message ?? "").includes("unique constraint") ||
          (err?.cause?.message ?? "").includes("unique constraint");
        if (isUniqueViolation && (err?.cause?.constraint ?? err?.constraint ?? "").includes("memberNo")) {
          console.warn(`[upsertUser] memberNo collision on attempt ${attempt + 1} (${memberNo}), retrying...`);
          lastError = err;
          continue;
        }
        throw err; // non-memberNo error, rethrow immediately
      }
    }
    throw lastError; // exhausted retries
  } else {
    await db.update(users).set(updateSet).where(eq(users.openId, user.openId));
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return r[0] ?? null;
}

export async function getUserById(id: number) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return r[0] ?? null;
}

// Fail closed on cross-field collisions; never select an arbitrary identity.
export async function getUserByLoginIdentifier(identifier: string) {
  const db = await getDb(); if (!db) return null;
  const normalized = identifier.trim().toLowerCase();
  const rows = await db.select().from(users).where(or(
    sql`LOWER(${users.email}) = ${normalized}`,
    sql`LOWER(${users.memberNo}) = ${normalized}`,
    sql`LOWER(${users.piggyId}) = ${normalized}`,
    eq(users.openId, `warehouse:${normalized}`),
  )).limit(2);
  return rows.length === 1 ? rows[0] : null;
}

export async function getUsersByIds(ids: number[]) {
  const uniqueIds = Array.from(new Set(ids.filter((id) => Number.isSafeInteger(id) && id > 0)));
  const db = await getDb();
  if (!db || uniqueIds.length === 0) return [];
  return db
    .select({ id: users.id, name: users.name, email: users.email, memberNo: users.memberNo, lineUserId: users.lineUserId })
    .from(users)
    .where(inArray(users.id, uniqueIds));
}

// V414: apply ONLY after independent schema migration approval and deployment.
// Dedicated writer never receives identity fields and never uses updateUserProfile.
export const invoiceEmailStore = createInvoiceEmailStore(getDb);
export const appProfileStore = createAppProfileStore(getDb);

export async function updateUserProfile(userId: number, data: Partial<InsertUser>) {
  const db = await getDb(); if (!db) return;
  if (data.referrerId !== undefined && data.referrerId !== null) {
    const { bindRewardReferralProfile } = await import("./services/rewardReferralBinding");
    return bindRewardReferralProfile(db, userId, data);
  }
  await db.update(users).set({ ...data, updatedAt: new Date() }).where(eq(users.id, userId));
}

const WAREHOUSE_LOGIN_PREFIX = "warehouse:";
const WAREHOUSE_BASE_PERMISSIONS = ["warehouse_scan", "warehouse_find", "packages"];
const WAREHOUSE_FORCE_PASSWORD_CHANGE = "warehouse_force_password_change";

export async function getWarehousePasswordUser(username: string) {
  return getUserByOpenId(`${WAREHOUSE_LOGIN_PREFIX}${username.trim().toLowerCase()}`);
}

/**
 * Create the single warehouse bootstrap account only when it does not exist.
 * Existing hashes are deliberately never overwritten by normal login requests.
 */
export async function ensureWarehousePasswordUser(input: { username: string; passwordHash: string; name: string }) {
  const db = await getDb();
  if (!db) throw new Error("資料庫連線失敗");
  const username = input.username.trim().toLowerCase();
  const openId = `${WAREHOUSE_LOGIN_PREFIX}${username}`;
  const existing = await getUserByOpenId(openId);
  if (existing) return existing;
  const [created] = await db.insert(users).values({
    openId,
    name: input.name,
    passwordHash: input.passwordHash,
    permissions: [...WAREHOUSE_BASE_PERMISSIONS, WAREHOUSE_FORCE_PASSWORD_CHANGE],
    isActive: true,
    loginMethod: "warehouse_password",
    role: "user",
    lastSignedIn: new Date(),
  }).returning();
  return created;
}

export function isWarehousePasswordUser(user: { loginMethod: string | null; openId: string } | null | undefined) {
  if (!user) return false;
  return user.loginMethod === "warehouse_password" && user.openId.startsWith(WAREHOUSE_LOGIN_PREFIX);
}

export function mustChangeWarehousePassword(user: { permissions: string[] | null } | null | undefined) {
  return Array.isArray(user?.permissions) && user.permissions.includes(WAREHOUSE_FORCE_PASSWORD_CHANGE);
}

export async function completeWarehousePasswordChange(userId: number, passwordHash: string) {
  const user = await getUserById(userId);
  if (!user || !isWarehousePasswordUser(user)) throw new Error("此帳號不是倉庫帳號");
  const current = Array.isArray(user.permissions) ? user.permissions : [];
  await updateUserProfile(userId, {
    passwordHash,
    permissions: current.filter(permission => permission !== WAREHOUSE_FORCE_PASSWORD_CHANGE),
  });
}

export async function listUsers(opts: { page: number; limit: number; search?: string; hasLine?: boolean }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const offset = (opts.page - 1) * opts.limit;
  const conds: any[] = [];
  if (opts.search) {
    conds.push(or(like(users.name, `%${opts.search}%`), like(users.email, `%${opts.search}%`), like(users.piggyId, `%${opts.search}%`), like(users.memberNo, `%${opts.search}%`)));
  }
  if (opts.hasLine === true) {
    conds.push(isNotNull(users.lineUserId));
  } else if (opts.hasLine === false) {
    conds.push(isNull(users.lineUserId));
  }
  const cond = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db.select().from(users).where(cond).orderBy(desc(users.createdAt)).limit(opts.limit).offset(offset),
    db.select({ count: count() }).from(users).where(cond),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

// ─── Packages ───
export async function createPackage(data: InsertPackage) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  const [row] = await db.insert(packages).values(normalizePackageStatusWrite(data)).returning({ id: packages.id });
  return row.id;
}

export async function getPackageById(id: number) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(packages).where(eq(packages.id, id)).limit(1);
  return r[0] ?? null;
}

export type PackagesByUserListOptions = {
  status?: string; page?: number; limit?: number; noShipment?: boolean;
  quickFilter?: "pending_info" | "ready_to_ship" | "pending_receipt" | "received";
  search?: string; dateFrom?: string; dateTo?: string;
};

function packagesByUserWhere(userId: number, opts?: PackagesByUserListOptions) {
  const conds = [eq(packages.userId, userId)];
  if (opts?.status) conds.push(inArray(packages.status, packageStatusFilterValues(opts.status)));
  if (opts?.noShipment) conds.push(isNull(packages.shipmentId));
  if (opts?.quickFilter === "pending_info") {
    conds.push(eq(packages.status, "PENDING_INFO"), isNull(packages.shipmentId),
      isNull(packages.sourceOrderId), isNull(packages.sourceOrderItemId));
  } else if (opts?.quickFilter === "ready_to_ship") {
    conds.push(shippablePackagePredicate());
  } else if (opts?.quickFilter === "pending_receipt") {
    conds.push(eq(packages.status, "PENDING"), isNull(packages.shipmentId));
  } else if (opts?.quickFilter === "received") {
    // Receipt is not shipping authorization: unpriced packages may be received.
    // Legacy ARRIVED requires explicit approval; active/unknown/rejected claims stay out.
    conds.push(isNull(packages.shipmentId), or(
      and(eq(packages.status, "RECEIVED"), or(isNull(packages.claimReviewStatus), eq(packages.claimReviewStatus, "approved"))),
      and(eq(packages.status, "ARRIVED"), eq(packages.claimReviewStatus, "approved")),
    )!);
  }
  if(opts?.search) { const pattern=`%${escapeLiteralLike(opts.search.trim())}%`; conds.push(or(sql`${packages.trackingNumber} ILIKE ${pattern} ESCAPE '\\'`,sql`${packages.productName} ILIKE ${pattern} ESCAPE '\\'`,sql`${packages.modelNumber} ILIKE ${pattern} ESCAPE '\\'`,sql`${packages.spec} ILIKE ${pattern} ESCAPE '\\'`)!); }
  // Existing PostgreSQL timestamp is written as UTC by the established server convention; compare explicitly to Taiwan calendar boundaries.
  if(opts?.dateFrom) conds.push(sql`${packages.createdAt} >= ((${opts.dateFrom}::date::timestamp AT TIME ZONE 'Asia/Taipei') AT TIME ZONE 'UTC')`);
  if(opts?.dateTo) conds.push(sql`${packages.createdAt} < (((${opts.dateTo}::date + 1)::timestamp AT TIME ZONE 'Asia/Taipei') AT TIME ZONE 'UTC')`);
  return and(...conds);
}

async function queryPackagesByUser(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, opts?: PackagesByUserListOptions) {
  const page = opts?.page ?? 1, limit = opts?.limit ?? 20;
  // The same complete WHERE drives rows and total, before LIMIT/OFFSET.
  const where = packagesByUserWhere(userId, opts);
  const [data, tot] = await Promise.all([
    db.select().from(packages).where(where).orderBy(desc(packages.createdAt), desc(packages.id)).limit(limit).offset((page - 1) * limit),
    db.select({ count: count() }).from(packages).where(where),
  ]);
  const total=tot[0]?.count ?? 0; return { data, total, page, limit, hasMore:page*limit<total };
}

// Injection-only offline seam: never obtains a pool or reads a connection URL.
export const packageListTestHelpers = { where: packagesByUserWhere, query: queryPackagesByUser };

export async function listPackagesByUser(userId: number, opts?: PackagesByUserListOptions) {
  const db = await getDb(); if (!db) throw new Error("包裹暫時無法讀取");
  return queryPackagesByUser(db, userId, opts);
}

export async function listAllPackages(opts: { page: number; limit: number; status?: string; search?: string }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.status) conds.push(inArray(packages.status, packageStatusFilterValues(opts.status)));
  if (opts.search) {
    const s = escapeLiteralLike(opts.search.trim());
    // Search by tracking number, product name, user name, or member number (case-insensitive)
    conds.push(or(
      like(packages.trackingNumber, `%${s}%`),
      like(packages.productName, `%${s}%`),
      sql`UPPER(${users.memberNo}) LIKE UPPER(${`%${s}%`})`,
      sql`UPPER(${users.name}) LIKE UPPER(${`%${s}%`})`,
    ));
  }
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db.select({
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
      billingCategory: packages.billingCategory,
      arrivedBoxesJson: packages.arrivedBoxesJson,
      totalCalculatedFee: packages.totalCalculatedFee,
      warehouseRemark: packages.warehouseRemark,
      shelfLocation: packages.shelfLocation,
      claimProof: packages.claimProof,
      exceptionStatus: packages.exceptionStatus,
      exceptionNote: packages.exceptionNote,
      userId: packages.userId,
      shipmentId: packages.shipmentId,
      createdAt: packages.createdAt,
      updatedAt: packages.updatedAt,
      userName: users.name, memberNo: users.memberNo,
      claimInfoRevision: packages.claimInfoRevision, claimReviewStatus: packages.claimReviewStatus, claimRequestedAt: packages.claimRequestedAt, claimInfoSubmittedAt:packages.claimInfoSubmittedAt, claimInfoReviewedAt:packages.claimInfoReviewedAt,
    }).from(packages).leftJoin(users, eq(packages.userId, users.id)).where(where).orderBy(desc(packages.createdAt), desc(packages.id)).limit(opts.limit).offset((opts.page - 1) * opts.limit),
    db.select({ count: count() }).from(packages).leftJoin(users, eq(packages.userId, users.id)).where(where),
  ]);
  const total=tot[0]?.count ?? 0; return { data, total, page:opts.page, limit:opts.limit, hasMore:opts.page*opts.limit<total };
}

export async function listPackagesWithUrl(opts: { page: number; limit: number; search?: string }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const conds: any[] = [
    sql`${packages.productUrl} IS NOT NULL AND ${packages.productUrl} != ''`,
  ];
  if (opts.search) {
    const s = escapeLiteralLike(opts.search.trim());
    conds.push(or(
      like(packages.trackingNumber, `%${s}%`),
      like(packages.productName, `%${s}%`),
      sql`UPPER(${users.memberNo}) LIKE UPPER(${`%${s}%`})`,
      sql`UPPER(${users.name}) LIKE UPPER(${`%${s}%`})`,
    ));
  }
  const where = and(...conds);
  const [data, tot] = await Promise.all([
    db.select({
      id: packages.id,
      trackingNumber: packages.trackingNumber,
      productName: packages.productName,
      productUrl: packages.productUrl,
      status: packages.status,
      createdAt: packages.createdAt,
      userId: packages.userId,
      userName: users.name,
      memberNo: users.memberNo,
    }).from(packages).leftJoin(users, eq(packages.userId, users.id)).where(where).orderBy(desc(packages.createdAt), desc(packages.id)).limit(opts.limit).offset((opts.page - 1) * opts.limit),
    db.select({ count: count() }).from(packages).leftJoin(users, eq(packages.userId, users.id)).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function updatePackage(id: number, data: Partial<InsertPackage>) {
  const db = await getDb(); if (!db) return;
  await db.update(packages).set({ ...normalizePackageStatusWrite(data), updatedAt: new Date() }).where(eq(packages.id, id));
}

export async function deletePackage(id: number) {
  const db = await getDb(); if (!db) return;
  await db.delete(packages).where(eq(packages.id, id));
}
export async function listPendingReviewPackages() {
  const db = await getDb(); if (!db) return [];
  return db.select().from(packages)
    .where(or(eq(packages.status, "PENDING_INFO"), eq(packages.status, "PENDING_REVIEW")))
    .orderBy(packages.updatedAt);
}

export async function searchUnclaimedPackages(trackingNumber: string) {
  const db = await getDb(); if (!db) return [];
  // 搜尋條件：userId=0（無主包裹）OR status='UNCLAIMED'（由管理端無主包裹頁建立的包裹）
  const results = await db.select().from(packages)
    .where(and(
      like(packages.trackingNumber, `%${trackingNumber}%`),
      or(eq(packages.userId, 0), eq(packages.status, 'UNCLAIMED'))
    ))
    .orderBy(desc(packages.createdAt), desc(packages.id))
    .limit(20);
  return results;
}

export async function claimPackage(packageId: number, userId: number) {
  const db = await getDb(); if (!db) return false;
  // 認領後直接設為 PENDING_INFO（等待客戶補充商品資訊），不先設 RECEIVED
  // submitClaimInfo 要求 status === "PENDING_INFO" 才能提交
  // WHERE 條件：userId=0 OR status='UNCLAIMED'，允許認領由管理端建立的 UNCLAIMED 包裹
  const claimed = await db.update(packages)
    .set({ userId, status: "PENDING_INFO", claimReviewStatus: "pending_info", claimInfoRevision:sql`${packages.claimInfoRevision}+1`,claimRequestedAt:new Date(),updatedAt: new Date() })
    .where(and(eq(packages.id, packageId), or(eq(packages.userId, 0), eq(packages.status, 'UNCLAIMED')),isNull(packages.sourceOrderId),isNull(packages.sourceOrderItemId),sql`${packages.claimInfoRevision}<2147483647`))
    .returning({ id: packages.id });
  return claimed.length === 1;
}

// ─── Shipments ───
export async function createShipment(data: InsertShipment) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  const [row] = await db.insert(shipments).values(data).returning({ id: shipments.id });
  return row.id;
}

/**
 * Allocates a non-reusable daily sequence directly in PostgreSQL. We intentionally
 * never derive it from existing shipments, so deleted/cancelled records can never
 * make a previously issued logistics number reappear.
 */
export async function reserveNextShipmentNumber(now = new Date()) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const businessDate = taipeiBusinessDate(now);
  const result = await db.execute(sql`
    INSERT INTO "shipment_number_counters" ("taipeiBusinessDate", "lastSequence", "updatedAt")
    VALUES (${businessDate}, ${FIRST_DAILY_SEQUENCE}, NOW())
    ON CONFLICT ("taipeiBusinessDate") DO UPDATE
      SET "lastSequence" = "shipment_number_counters"."lastSequence" + 1,
          "updatedAt" = NOW()
    RETURNING "lastSequence"
  `);
  const rows = (result as any).rows ?? result;
  const sequence = Number(rows?.[0]?.lastSequence);
  if (!Number.isInteger(sequence) || sequence < FIRST_DAILY_SEQUENCE || sequence > MAX_DAILY_SEQUENCE) {
    throw new Error("今日集運單已超過 999 筆，請聯絡系統管理員處理流水號容量");
  }
  return {
    businessDate,
    dailySequence: sequence,
    numberScheme: "taipei_daily_v1",
    shipmentNo: formatShipmentNo(businessDate, sequence),
  };
}

export async function createShipmentBoxes(rows: InsertShipmentBox[]) {
  if (!rows.length) return;
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.insert(shipmentBoxes).values(rows);
}

/** Writes an immutable shipment lifecycle record for client progress and operational audit. */
export async function createShipmentStatusEvent(data: InsertShipmentStatusEvent) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db.insert(shipmentStatusEvents).values(data).returning({ id: shipmentStatusEvents.id });
  return row.id;
}

export async function listShipmentStatusEvents(shipmentId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(shipmentStatusEvents)
    .where(eq(shipmentStatusEvents.shipmentId, shipmentId))
    .orderBy(asc(shipmentStatusEvents.createdAt), asc(shipmentStatusEvents.id));
}

export async function listShipmentBoxes(shipmentId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(shipmentBoxes)
    .where(eq(shipmentBoxes.shipmentId, shipmentId))
    .orderBy(asc(shipmentBoxes.displaySequence));
}

export async function listShipmentBoxesByShipmentIds(shipmentIds: number[]) {
  const uniqueIds = Array.from(new Set(shipmentIds.filter((id) => Number.isSafeInteger(id) && id > 0)));
  const db = await getDb();
  if (!db || uniqueIds.length === 0) return [];
  return db.select().from(shipmentBoxes)
    .where(inArray(shipmentBoxes.shipmentId, uniqueIds))
    .orderBy(asc(shipmentBoxes.shipmentId), asc(shipmentBoxes.displaySequence));
}

export async function getShipmentById(id: number) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(shipments).where(eq(shipments.id, id)).limit(1);
  return r[0] ?? null;
}

export async function getShipmentByAppRequestKey(userId: number, appRequestKey: string) {
  const db = await getDb(); if (!db) return null;
  const r = await db
    .select()
    .from(shipments)
    .where(and(eq(shipments.userId, userId), eq(shipments.appRequestKey, appRequestKey)))
    .limit(1);
  return r[0] ?? null;
}

export async function getShipmentsByIds(ids: number[]) {
  const db = await getDb(); if (!db || !ids.length) return [];
  return db.select().from(shipments).where(inArray(shipments.id, ids)).orderBy(asc(shipments.id));
}

export async function listShipmentsByUser(userId: number, opts?: { status?: string; page?: number; limit?: number }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const page = opts?.page ?? 1, limit = opts?.limit ?? 20;
  const conds = [eq(shipments.userId, userId)];
  if (opts?.status) conds.push(eq(shipments.status, opts.status));
  const [data, tot] = await Promise.all([
    db.select().from(shipments).where(and(...conds)).orderBy(desc(shipments.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ count: count() }).from(shipments).where(and(...conds)),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function listAllShipments(opts: { page: number; limit: number; status?: string; search?: string; hasProof?: boolean; onlinePayment?: boolean }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.status) conds.push(eq(shipments.status, opts.status));
  if (opts.search) conds.push(or(like(shipments.shipmentNo, `%${opts.search}%`), like(shipments.recipientName, `%${opts.search}%`)));
  // hasProof: 只顯示手動上傳的圖片憑證（排除錢包付款、ECPAY、NEWEBPAY 線上付款）
  if (opts.hasProof) conds.push(and(
    isNotNull(shipments.paymentProof),
    ne(shipments.paymentProof, "WALLET_PAY"),
    sql`${shipments.paymentProof} NOT LIKE 'ECPAY:%'`,
    sql`${shipments.paymentProof} NOT LIKE 'NEWEBPAY:%'`,
    sql`${shipments.paymentProof} NOT LIKE 'MANUAL:%'`
  ));
  // onlinePayment: 只顯示藍新/綠界線上付款的集運單
  if (opts.onlinePayment) conds.push(and(
    isNotNull(shipments.paymentProof),
    or(
      sql`${shipments.paymentProof} LIKE 'ECPAY:%'`,
      sql`${shipments.paymentProof} LIKE 'NEWEBPAY:%'`
    )
  ));
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db.select({
      id: shipments.id,
      shipmentNo: shipments.shipmentNo,
      userId: shipments.userId,
      status: shipments.status,
      revision: shipments.revision,
      deliveredAt: shipments.deliveredAt,
      completedAt: shipments.completedAt,
      completedBy: shipments.completedBy,
      completedByRole: shipments.completedByRole,
      totalCost: shipments.totalCost,
      paymentMethod: shipments.paymentMethod,
      paymentProof: shipments.paymentProof,
      paymentProofUploadedAt: shipments.paymentProofUploadedAt,
      recipientName: shipments.recipientName,
      phone: shipments.phone,
      shippingAddress: shipments.shippingAddress,
      trackingNumberTW: shipments.trackingNumberTW,
      totalWeight: shipments.totalWeight,
      totalCbm: shipments.totalCbm,
      packageCount: shipments.packageCount,
      adminNote: shipments.adminNote,
      note: shipments.note,
      createdAt: shipments.createdAt,
      updatedAt: shipments.updatedAt,
      loadingDate: shipments.loadingDate,
      containerDate: shipments.containerDate,
      // user info
      userName: users.name,
      userEmail: users.email,
      userMemberNo: users.memberNo,
      userPhone: users.phone,
    }).from(shipments)
      .leftJoin(users, eq(shipments.userId, users.id))
      .where(where)
      .orderBy(desc(shipments.createdAt))
      .limit(opts.limit)
      .offset((opts.page - 1) * opts.limit),
    db.select({ count: count() }).from(shipments).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function exportAllShipments(opts: { status?: string; search?: string; dateFrom?: Date; dateTo?: Date }) {
  const db = await getDb(); if (!db) return [];
  const conds: any[] = [];
  if (opts.status) conds.push(eq(shipments.status, opts.status));
  if (opts.search) conds.push(or(like(shipments.shipmentNo, `%${opts.search}%`), like(shipments.recipientName, `%${opts.search}%`)));
  if (opts.dateFrom) conds.push(gte(shipments.createdAt, opts.dateFrom));
  if (opts.dateTo) conds.push(lte(shipments.createdAt, opts.dateTo));
  const where = conds.length > 0 ? and(...conds) : undefined;
  return db.select({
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
      containerDate: shipments.containerDate,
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
  }).from(shipments).where(where).orderBy(desc(shipments.createdAt)).limit(5000);
}

export async function updateShipment(id: number, data: Partial<InsertShipment>, options?: import("./services/shipmentLifecycle").ShipmentWriteOptions) {
  const { updateShipmentLocked } = await import("./services/shipmentLifecycle");
  const { adjustShipmentPriceLocked } = await import("./services/v414ShipmentPriceAdjustment");
  return withTransaction(async (tx: import("./services/shipmentCompletion").ShipmentTx) => data.totalCost === undefined
    ? updateShipmentLocked(tx, id, data, options)
    : adjustShipmentPriceLocked(tx, id, data, options));
}
export async function deleteShipment(id: number) {
  const db = await getDb(); if (!db) return;
  await db.delete(shipments).where(eq(shipments.id, id));
}
export async function getShipmentPackages(shipmentId: number) {
  const db = await getDb(); if (!db) return [];
  return db.select().from(packages).where(eq(packages.shipmentId, shipmentId)).orderBy(desc(packages.createdAt), desc(packages.id));
}

export async function getShipmentPackagesByShipmentIds(shipmentIds: number[]) {
  const uniqueIds = Array.from(new Set(shipmentIds.filter((id) => Number.isSafeInteger(id) && id > 0)));
  const db = await getDb();
  if (!db || uniqueIds.length === 0) return [];
  return db.select().from(packages).where(inArray(packages.shipmentId, uniqueIds)).orderBy(desc(packages.createdAt), desc(packages.id));
}

// ─── Wallet ───
export async function getWalletById(walletId: number) {
  const db = await getDb(); if (!db) return null;
  const [wallet] = await db.select().from(wallets).where(eq(wallets.id, walletId)).limit(1);
  return wallet;
}
type WalletTransactionDb = Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select" | "insert" | "update">;

/** A supplied tx keeps the wallet snapshot and all following writes in its transaction. */
export async function getOrCreateWallet(userId: number, tx?: WalletTransactionDb) {
  const db = tx ?? await getDb(); if (!db) throw new Error("DB not available");
  const lookup = () => db.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
  const existing = await (tx ? lookup().for("update") : lookup());
  if (existing[0]) return existing[0];
  const insert = db.insert(wallets).values({ userId, balance: "0", points: "0" });
  if (tx) await insert.onConflictDoNothing({ target: wallets.userId });
  else await insert;
  const created = await (tx ? lookup().for("update") : lookup());
  return created[0]!;
}

/**
 * @deprecated Use atomicAddBalance or atomicDeductBalance instead for race-condition safety.
 * Kept for backward compatibility but callers should migrate.
 */
export async function updateWalletBalance(walletId: number, amount: string) {
  const db = await getDb(); if (!db) return;
  await db.update(wallets).set({ balance: amount, updatedAt: new Date() }).where(eq(wallets.id, walletId));
}

/**
 * Atomically add to wallet balance using SQL `balance + amount`.
 * This avoids read-then-write race conditions.
 * @returns The updated wallet row
 */
export async function atomicAddBalance(walletId: number, amount: string) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  await db.update(wallets)
    .set({ balance: sql`${wallets.balance} + ${amount}`, updatedAt: new Date() } as any)
    .where(eq(wallets.id, walletId));
  const [updated] = await db.select().from(wallets).where(eq(wallets.id, walletId)).limit(1);
  return updated;
}

/**
 * Atomically deduct from wallet balance using SQL `balance - amount`.
 * Includes a WHERE guard to prevent negative balance.
 * @returns The updated wallet row, or null if insufficient balance
 */
export async function atomicDeductBalance(walletId: number, amount: string, tx?: WalletTransactionDb) {
  const db = tx ?? await getDb(); if (!db) throw new Error("DB not available");
  const [updated] = await db.update(wallets)
    .set({ balance: sql`${wallets.balance} - ${amount}`, updatedAt: new Date() } as any)
    .where(and(eq(wallets.id, walletId), gte(wallets.balance, amount)))
    .returning();
  return updated ?? null;
}

/**
 * Atomically add points to wallet.
 */
export async function atomicAddPoints(walletId: number, points: string) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  await db.update(wallets)
    .set({ points: sql`${wallets.points} + ${points}`, updatedAt: new Date() } as any)
    .where(eq(wallets.id, walletId));
}

/**
 * Atomically deduct points from wallet. Returns null if insufficient.
 */
export async function atomicDeductPoints(walletId: number, points: string, tx?: WalletTransactionDb) {
  const db = tx ?? await getDb(); if (!db) throw new Error("DB not available");
  const [updated] = await db.update(wallets)
    .set({ points: sql`${wallets.points} - ${points}`, updatedAt: new Date() } as any)
    .where(and(eq(wallets.id, walletId), gte(wallets.points, points)))
    .returning();
  return updated ?? null;
}

/**
 * Fetch multiple packages by their IDs.
 */
export async function getPackagesByIds(ids: number[]) {
  if (ids.length === 0) return [];
  const db = await getDb(); if (!db) return [];
  return db.select().from(packages).where(inArray(packages.id, ids));
}

export async function createTransaction(data: any, tx?: WalletTransactionDb) {
  const db = tx ?? await getDb(); if (!db) throw new Error("DB not available");
  const [row] = await db.insert(transactions).values(data).returning({ id: transactions.id });
  return row.id;
}

export async function listTransactions(walletId: number, opts?: { page?: number; limit?: number; type?: string }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const page = opts?.page ?? 1, limit = opts?.limit ?? 20;
  const conds = [eq(transactions.walletId, walletId)];
  if (opts?.type) conds.push(eq(transactions.type, opts.type));
  const [data, tot] = await Promise.all([
    db.select().from(transactions).where(and(...conds)).orderBy(desc(transactions.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ count: count() }).from(transactions).where(and(...conds)),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function listAllTransactions(opts: { page: number; limit: number; status?: string; type?: string; search?: string }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.status) conds.push(eq(transactions.status, opts.status));
  if (opts.type) conds.push(eq(transactions.type, opts.type));
  if (opts.search) {
    const s = `%${opts.search}%`;
    conds.push(
      sql`(${users.name} ILIKE ${s} OR ${users.memberNo} ILIKE ${s} OR CAST(${transactions.id} AS TEXT) LIKE ${s})`
    );
  }
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db.select({
      id: transactions.id,
      walletId: transactions.walletId,
      amount: transactions.amount,
      type: transactions.type,
      status: transactions.status,
      description: transactions.description,
      relatedType: transactions.relatedType,
      relatedId: transactions.relatedId,
      proofImage: transactions.proofImage,
      note: transactions.description,
      balanceBefore: sql<string>`${transactions.description}`,
      balanceAfter: sql<string>`${transactions.description}`,
      pointsChange: transactions.pointsChange,
      createdAt: transactions.createdAt,
      updatedAt: transactions.updatedAt,
      userName: users.name,
      userEmail: users.email,
      memberNo: users.memberNo,
      userId: wallets.userId,
    })
    .from(transactions)
    .leftJoin(wallets, eq(transactions.walletId, wallets.id))
    .leftJoin(users, eq(wallets.userId, users.id))
    .where(where)
    .orderBy(desc(transactions.createdAt))
    .limit(opts.limit)
    .offset((opts.page - 1) * opts.limit),
    db.select({ count: count() })
    .from(transactions)
    .leftJoin(wallets, eq(transactions.walletId, wallets.id))
    .leftJoin(users, eq(wallets.userId, users.id))
    .where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function getTransactionById(id: number) {
  const db = await getDb(); if (!db) return null;
  const rows = await db.select().from(transactions).where(eq(transactions.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function updateTransaction(id: number, data: any) {
  const db = await getDb(); if (!db) return;
  await db.update(transactions).set({ ...data, updatedAt: new Date() }).where(eq(transactions.id, id));
}

/** Atomically claim a pending wallet transaction, adjust its wallet, and approve it. */
export async function approveWalletTransaction(id: number) {
  return withTransaction(async (tx) => {
    // Fail closed under the original durable transaction/row claim, regardless
    // of walletEnabled. Cash projections are immutable, never re-approved here.
    const { approveLegacyTransactionTx } = await import("./services/legacyCashIsolation");
    return approveLegacyTransactionTx(tx, id);
  });
}

// ─── Recipients ───
export async function listRecipientsByUser(userId: number) {
  const db = await getDb(); if (!db) return [];
  return db.select().from(recipients).where(eq(recipients.userId, userId)).orderBy(desc(recipients.createdAt));
}

export async function createRecipient(data: any) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  if (data.isDefault) await db.update(recipients).set({ isDefault: false }).where(eq(recipients.userId, data.userId));
  const [row] = await db.insert(recipients).values(data).returning({ id: recipients.id });
  return row.id;
}

export async function updateRecipient(id: number, userId: number, data: any) {
  const db = await getDb(); if (!db) return;
  if (data.isDefault) await db.update(recipients).set({ isDefault: false }).where(eq(recipients.userId, userId));
  await db.update(recipients).set({ ...data, updatedAt: new Date() }).where(and(eq(recipients.id, id), eq(recipients.userId, userId)));
}

export async function deleteRecipient(id: number, userId: number) {
  const db = await getDb(); if (!db) return;
  await db.delete(recipients).where(and(eq(recipients.id, id), eq(recipients.userId, userId)));
}

// ─── Notifications ───
export async function listNotifications(userId: number, opts?: { page?: number; limit?: number;readState?:"all"|"unread"|"read";cursor?:string;scope?:string }) {
  return listVisibleNotifications(userId,opts??{});
}

export type CreateNotificationInput = {
  userId: number;
  title: string;
  message: string;
  type: string;
  link?: string;
  /**
   * Customer-facing LINE events use the durable outbox instead of an
   * in-request push. This prevents an external LINE failure from losing the
   * corresponding in-app status notification.
   */
  lineEvent?: string;
  lineMessage?: string;
};

export async function createNotification(data: CreateNotificationInput) {
  const db = await getDb(); if (!db) return;
  const { lineEvent, lineMessage, ...notificationData } = data;
  const notification = await db.transaction(async (tx) => {
    const [notification] = await tx.insert(notifications).values(notificationData).returning({ id: notifications.id });
    if (!notification || !lineEvent) return notification;

    const [recipient] = await tx
      .select({ lineUserId: users.lineUserId })
      .from(users)
      .where(eq(users.id, data.userId))
      .limit(1);
    if (!recipient?.lineUserId) return notification;

    await tx.insert(notificationOutbox).values({
      notificationId: notification.id,
      userId: data.userId,
      lineUserId: recipient.lineUserId,
      event: lineEvent,
      message: lineMessage ?? `【小跑豬家具專線】${data.title}\n\n${data.message}\n\n請登入系統查看詳情。`,
      actionUrl: data.link,
    });
    return notification;
  });
  // Best-effort immediate delivery keeps the previous responsive behaviour.
  // Failures remain in notification_outbox for the scheduled retry worker.
  if (lineEvent && notification) {
    void import("./services/scheduledLineNotificationDispatcher")
      .then(({ createDefaultScheduledLineNotificationDispatcher }) => createDefaultScheduledLineNotificationDispatcher(getDb)(1))
      .catch((error) => console.error("[NotificationOutbox] Immediate dispatch failed:", error));
  }
  return notification;
}

/** Claim exactly one due outbox row. The conditional update makes the claim safe across concurrent workers. */
export async function claimNextNotificationOutbox() {
  const db = await getDb(); if (!db) return null;
  const now = new Date();
  return db.transaction(async (tx) => {
    const [candidate] = await tx
      .select()
      .from(notificationOutbox)
      .where(and(inArray(notificationOutbox.status, ["PENDING", "RETRY"]), lte(notificationOutbox.availableAt, now)))
      .orderBy(asc(notificationOutbox.availableAt), asc(notificationOutbox.id))
      .limit(1);
    if (!candidate) return null;
    const [claimed] = await tx
      .update(notificationOutbox)
      .set({
        status: "SENDING",
        attempts: sql`${notificationOutbox.attempts} + 1`,
        lockedAt: now,
        updatedAt: now,
      } as any)
      .where(and(eq(notificationOutbox.id, candidate.id), inArray(notificationOutbox.status, ["PENDING", "RETRY"])))
      .returning();
    return claimed ?? null;
  });
}

/** Unknown provider acceptance after a crash is terminal; never auto resend. */
export async function recoverExpiredNotificationOutboxLeases() {
  const db = await getDb(); if (!db) return 0;
  const now = new Date();
  const leaseExpiry = new Date(now.getTime() - 5 * 60 * 1000);
  const recovered = await db.update(notificationOutbox).set({
    status: "UNKNOWN",
    availableAt: now,
    lockedAt: null,
    lastError: "Worker lease expired; acceptance unknown; no auto resend",
    updatedAt: now,
  } as any).where(and(eq(notificationOutbox.status, "SENDING"), lte(notificationOutbox.lockedAt, leaseExpiry))).returning({ id: notificationOutbox.id });
  return recovered.length;
}

export async function markNotificationOutboxSent(id: number) {
  const db = await getDb(); if (!db) return;
  const now = new Date();
  await db.update(notificationOutbox).set({ status: "SENT", sentAt: now, lockedAt: null, lastError: null, updatedAt: now } as any).where(eq(notificationOutbox.id, id));
}

export async function markNotificationOutboxRetry(id: number, attempts: number, error: string) {
  const db = await getDb(); if (!db) return;
  const cappedAttempts = Math.max(1, Number(attempts) || 1);
  const terminal = cappedAttempts >= 6;
  const delayMs = Math.min(30 * 60 * 1000, 60 * 1000 * 2 ** Math.max(0, cappedAttempts - 1));
  const now = new Date();
  await db.update(notificationOutbox).set({
    status: terminal ? "FAILED" : "RETRY",
    availableAt: new Date(now.getTime() + delayMs),
    lockedAt: null,
    lastError: error.slice(0, 1000),
    updatedAt: now,
  } as any).where(eq(notificationOutbox.id, id));
}

export async function markNotificationOutboxSkipped(id: number, reason: string) {
  const db = await getDb(); if (!db) return;
  await db.update(notificationOutbox).set({ status: "SKIPPED", lockedAt: null, lastError: reason.slice(0, 1000), updatedAt: new Date() } as any).where(eq(notificationOutbox.id, id));
}

export async function markNotificationRead(id: number, userId: number) {
  const db = await getDb(); if (!db) throw new Error("通知暫時無法讀取");
  await db.update(notifications).set({ isRead: true }).where(and(eq(notifications.id, id), visibleNotification(userId)));
}

export async function markAllNotificationsRead(userId: number) {
  return markAllVisibleRead(userId);
}

// ─── System Settings ───
export async function getSettingByKey(key: string) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(systemSettings).where(eq(systemSettings.key, key)).limit(1);
  return r[0] ?? null;
}

export async function upsertSetting(key: string, value: any, opts?: { category?: string; group?: string; type?: string; description?: string }) {
  const db = await getDb(); if (!db) return;
  await db.insert(systemSettings).values({ key, value, ...opts }).onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedAt: new Date() } });
}

export async function listSettings(category?: string) {
  const db = await getDb(); if (!db) return [];
  if (category) return db.select().from(systemSettings).where(eq(systemSettings.category, category));
  return db.select().from(systemSettings);
}

// ─── Activity Logs ───
export async function createActivityLog(data: { action: string; targetId?: string; details?: string; userId: number; userEmail: string }) {
  const db = await getDb(); if (!db) return;
  await db.insert(activityLogs).values(data);
}

export async function listActivityLogs(opts: { page: number; limit: number; action?: string; userId?: number; startDate?: Date; endDate?: Date }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.action) conds.push(eq(activityLogs.action, opts.action));
  if (opts.userId) conds.push(eq(activityLogs.userId, opts.userId));
  if (opts.startDate) conds.push(gte(activityLogs.createdAt, opts.startDate));
  if (opts.endDate) conds.push(lte(activityLogs.createdAt, opts.endDate));
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db.select().from(activityLogs).where(where).orderBy(desc(activityLogs.createdAt)).limit(opts.limit).offset((opts.page - 1) * opts.limit),
    db.select({ count: count() }).from(activityLogs).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

// ─── Calculation Quotes ───
export async function createQuote(calculationResult: any) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  const [row] = await db.insert(calculationQuotes).values({ calculationResult }).returning({ id: calculationQuotes.id });
  return row.id;
}

/** V402 PDF dates come from the committed quote row, never a client guess. */
export async function createQuoteWithDate(calculationResult: any): Promise<{ id: number; createdAt: Date }> {
  const db = await getDb(); if (!db) throw new Error("報價資料暫時無法儲存");
  const [row] = await db.insert(calculationQuotes).values({ calculationResult })
    .returning({ id: calculationQuotes.id, createdAt: calculationQuotes.createdAt });
  if (!row || !(row.createdAt instanceof Date) || !Number.isFinite(row.createdAt.getTime())) {
    throw new Error("報價資料暫時無法確認，請重新讀取");
  }
  return row;
}

export async function getQuoteById(id: number) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(calculationQuotes).where(eq(calculationQuotes.id, id)).limit(1);
  return r[0] ?? null;
}

// ─── Furniture Orders ───
export async function createFurnitureOrder(data: any) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  const [row] = await db.insert(furnitureOrders).values(data).returning({ id: furnitureOrders.id });
  return row.id;
}

export async function listFurnitureOrdersByUser(userId: number) {
  const db = await getDb(); if (!db) return [];
  return db.select().from(furnitureOrders).where(eq(furnitureOrders.userId, userId)).orderBy(desc(furnitureOrders.createdAt));
}

export async function listAllFurnitureOrders(opts: { page: number; limit: number; status?: string; search?: string }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.status) conds.push(eq(furnitureOrders.status, opts.status));
  if (opts.search) {
    const s = `%${opts.search}%`;
    conds.push(
      sql`(${users.name} ILIKE ${s} OR ${users.memberNo} ILIKE ${s} OR ${furnitureOrders.productName} ILIKE ${s} OR ${furnitureOrders.factoryName} ILIKE ${s})`
    );
  }
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db.select({
      id: furnitureOrders.id,
      userId: furnitureOrders.userId,
      factoryName: furnitureOrders.factoryName,
      productName: furnitureOrders.productName,
      productUrl: furnitureOrders.productUrl,
      quantity: furnitureOrders.quantity,
      priceRMB: furnitureOrders.priceRMB,
      serviceFeeRMB: furnitureOrders.serviceFeeRMB,
      exchangeRate: furnitureOrders.exchangeRate,
      serviceFeeRate: furnitureOrders.serviceFeeRate,
      totalAmountTWD: furnitureOrders.totalAmountTWD,
      status: furnitureOrders.status,
      note: furnitureOrders.note,
      adminRemark: furnitureOrders.adminRemark,
      refImageUrl: furnitureOrders.refImageUrl,
      invoiceUrl: furnitureOrders.invoiceUrl,
      createdAt: furnitureOrders.createdAt,
      updatedAt: furnitureOrders.updatedAt,
      userName: users.name,
      userEmail: users.email,
      memberNo: users.memberNo,
    })
    .from(furnitureOrders)
    .leftJoin(users, eq(furnitureOrders.userId, users.id))
    .where(where)
    .orderBy(desc(furnitureOrders.createdAt))
    .limit(opts.limit)
    .offset((opts.page - 1) * opts.limit),
    db.select({ count: count() })
    .from(furnitureOrders)
    .leftJoin(users, eq(furnitureOrders.userId, users.id))
    .where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function getFurnitureOrderById(id: number) {
  const db = await getDb(); if (!db) return null;
  const [row] = await db.select({
    id: furnitureOrders.id,
    userId: furnitureOrders.userId,
    factoryName: furnitureOrders.factoryName,
    productName: furnitureOrders.productName,
    productUrl: furnitureOrders.productUrl,
    quantity: furnitureOrders.quantity,
    priceRMB: furnitureOrders.priceRMB,
    serviceFeeRMB: furnitureOrders.serviceFeeRMB,
    exchangeRate: furnitureOrders.exchangeRate,
    serviceFeeRate: furnitureOrders.serviceFeeRate,
    totalAmountTWD: furnitureOrders.totalAmountTWD,
    status: furnitureOrders.status,
    note: furnitureOrders.note,
    adminRemark: furnitureOrders.adminRemark,
    refImageUrl: furnitureOrders.refImageUrl,
    invoiceUrl: furnitureOrders.invoiceUrl,
    createdAt: furnitureOrders.createdAt,
    updatedAt: furnitureOrders.updatedAt,
    userName: users.name,
    userEmail: users.email,
    memberNo: users.memberNo,
  })
  .from(furnitureOrders)
  .leftJoin(users, eq(furnitureOrders.userId, users.id))
  .where(eq(furnitureOrders.id, id))
  .limit(1);
  return row ?? null;
}
export async function updateFurnitureOrder(id: number, data: any) {
  const db = await getDb(); if (!db) return;
  await db.update(furnitureOrders).set({ ...data, updatedAt: new Date() }).where(eq(furnitureOrders.id, id));
}

// ─── Shipment Service Items ───
export async function listServiceItems() {
  const db = await getDb(); if (!db) return [];
  return db.select().from(shipmentServiceItems).where(eq(shipmentServiceItems.isActive, true)).orderBy(asc(shipmentServiceItems.name));
}

export async function upsertServiceItem(data: any) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  if (data.id) { await db.update(shipmentServiceItems).set({ ...data, updatedAt: new Date() }).where(eq(shipmentServiceItems.id, data.id)); return data.id; }
  const [row] = await db.insert(shipmentServiceItems).values(data).returning({ id: shipmentServiceItems.id });
  return row.id;
}
export async function deleteServiceItem(id: number) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  await db.update(shipmentServiceItems).set({ isActive: false, updatedAt: new Date() }).where(eq(shipmentServiceItems.id, id));
}

// ─── News ───
export async function listPublishedNews(opts?: { page?: number; limit?: number }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const page = opts?.page ?? 1, limit = opts?.limit ?? 20;
  const [data, tot] = await Promise.all([
    db.select().from(news).where(eq(news.isPublished, true)).orderBy(desc(news.isImportant), desc(news.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ count: count() }).from(news).where(eq(news.isPublished, true)),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function listAllNews(opts: { page: number; limit: number }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const [data, tot] = await Promise.all([
    db.select().from(news).orderBy(desc(news.createdAt)).limit(opts.limit).offset((opts.page - 1) * opts.limit),
    db.select({ count: count() }).from(news),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function getNewsById(id: number) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(news).where(eq(news.id, id)).limit(1);
  return r[0] ?? null;
}

export async function createNews(data: any) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  const [row] = await db.insert(news).values(data).returning({ id: news.id });
  return row.id;
}

export async function updateNews(id: number, data: any) {
  const db = await getDb(); if (!db) return;
  await db.update(news).set({ ...data, updatedAt: new Date() }).where(eq(news.id, id));
}

export async function deleteNews(id: number) {
  const db = await getDb(); if (!db) return;
  await db.delete(news).where(eq(news.id, id));
}

// ─── FAQs ───
export async function listActiveFaqs() {
  const db = await getDb(); if (!db) return [];
  return db.select().from(faqs).where(eq(faqs.isActive, true)).orderBy(asc(faqs.order));
}

export async function listAllFaqs() {
  const db = await getDb(); if (!db) return [];
  return db.select().from(faqs).orderBy(asc(faqs.order));
}

export async function upsertFaq(data: any) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  if (data.id) { await db.update(faqs).set({ ...data, updatedAt: new Date() }).where(eq(faqs.id, data.id)); return data.id; }
  const [row] = await db.insert(faqs).values(data).returning({ id: faqs.id });
  return row.id;
}

export async function deleteFaq(id: number) {
  const db = await getDb(); if (!db) return;
  await db.delete(faqs).where(eq(faqs.id, id));
}

// ─── Static Content ───
export async function getStaticContent(key: string) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(staticContents).where(eq(staticContents.key, key)).limit(1);
  return r[0] ?? null;
}

export async function upsertStaticContent(key: string, title: string, content: string) {
  const db = await getDb(); if (!db) return;
  await db.insert(staticContents).values({ key, title, content }).onConflictDoUpdate({ target: staticContents.key, set: { title, content, updatedAt: new Date() } });
}

// ─── User Notes ───
export async function listAllNotes(opts?: { page?: number; limit?: number; search?: string; isPublished?: boolean }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const page = opts?.page ?? 1, limit = opts?.limit ?? 20;
  const conds: any[] = [];
  if (opts?.search) conds.push(like(userNotes.title, `%${opts.search}%`));
  if (opts?.isPublished !== undefined) conds.push(eq(userNotes.isPublished, opts.isPublished));
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db.select().from(userNotes).where(where).orderBy(desc(userNotes.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ count: count() }).from(userNotes).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function deleteNote(id: number) {
  const db = await getDb(); if (!db) return;
  await db.delete(userNotes).where(eq(userNotes.id, id));
}

export async function listPublishedNotes(opts?: { page?: number; limit?: number; category?: string }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const page = opts?.page ?? 1, limit = opts?.limit ?? 20;
  const conds = [eq(userNotes.isPublished, true)];
  if (opts?.category) conds.push(eq(userNotes.category, opts.category));
  const [data, tot] = await Promise.all([
    db.select().from(userNotes).where(and(...conds)).orderBy(desc(userNotes.isFeatured), desc(userNotes.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ count: count() }).from(userNotes).where(and(...conds)),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function getNoteById(id: number) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(userNotes).where(eq(userNotes.id, id)).limit(1);
  return r[0] ?? null;
}

export async function createNote(data: any) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  const [row] = await db.insert(userNotes).values(data).returning({ id: userNotes.id });
  return row.id;
}

export async function updateNote(id: number, data: any) {
  const db = await getDb(); if (!db) return;
  await db.update(userNotes).set({ ...data, updatedAt: new Date() }).where(eq(userNotes.id, id));
}

export async function toggleNoteLike(noteId: number, userId: number) {
  const db = await getDb(); if (!db) return false;
  const existing = await db.select().from(noteLikes).where(and(eq(noteLikes.noteId, noteId), eq(noteLikes.userId, userId))).limit(1);
  if (existing[0]) {
    await db.delete(noteLikes).where(eq(noteLikes.id, existing[0].id));
    await db.update(userNotes).set({ likeCount: sql`${userNotes.likeCount} - 1` }).where(eq(userNotes.id, noteId));
    return false;
  }
  await db.insert(noteLikes).values({ noteId, userId });
  await db.update(userNotes).set({ likeCount: sql`${userNotes.likeCount} + 1` }).where(eq(userNotes.id, noteId));
  return true;
}

export async function getUserNoteLikes(userId: number) {
  const db = await getDb(); if (!db) return [];
  const r = await db.select({ noteId: noteLikes.noteId }).from(noteLikes).where(eq(noteLikes.userId, userId));
  return r.map((x) => x.noteId);
}

// ─── Comments ───
export async function listComments(opts: { noteId?: number; newsId?: number }) {
  const db = await getDb(); if (!db) return [];
  const conds: any[] = [];
  if (opts.noteId) conds.push(eq(comments.noteId, opts.noteId));
  if (opts.newsId) conds.push(eq(comments.newsId, opts.newsId));
  if (conds.length === 0) return [];
  return db.select().from(comments).where(and(...conds)).orderBy(asc(comments.createdAt));
}

export async function createComment(data: any) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  const [row] = await db.insert(comments).values(data).returning({ id: comments.id });
  return row.id;
}

export async function deleteComment(id: number, userId: number) {
  const db = await getDb(); if (!db) return;
  await db.delete(comments).where(and(eq(comments.id, id), eq(comments.userId, userId)));
}

// ─── LINE Integration ───
export async function linkLineAccount(userId: number, data: { lineUserId: string; lineDisplayName?: string; linePictureUrl?: string }) {
  const db = await getDb(); if (!db) return;
  const identityOwner = await getUserByExternalIdentity("line", data.lineUserId);
  if (identityOwner && identityOwner.id !== userId) {
    throw new Error("此 LINE 帳號已綁定至其他會員，請聯繫客服協助處理");
  }
  const existing = await getUserByLineId(data.lineUserId);
  if (existing && existing.id !== userId) {
    throw new Error("此 LINE 帳號已綁定至其他會員，請聯繫客服協助處理");
  }
  // 新舊資料模型都維持：lineUserId 用於既有推播與管理流程，
  // user_external_identities 則讓 LINE 與 Google 採同一套登入身分解析。
  await createUserExternalIdentity({ userId, provider: "line", subject: data.lineUserId });
  await db.update(users).set({ ...data, lineLinkedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, userId));
}

export async function unlinkLineAccount(userId: number) {
  const db = await getDb(); if (!db) return;
  await db.transaction(async (tx) => {
    await tx.update(users).set({ lineUserId: null, lineDisplayName: null, linePictureUrl: null, lineLinkedAt: null, updatedAt: new Date() }).where(eq(users.id, userId));
    await tx.delete(userExternalIdentities).where(and(eq(userExternalIdentities.userId, userId), eq(userExternalIdentities.provider, "line")));
  });
}

export async function getUserByLineId(lineUserId: string) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(users).where(eq(users.lineUserId, lineUserId)).limit(1);
  return r[0] ?? null;
}

export type ExternalIdentityProvider = "google" | "apple" | "line";

export async function getUserByExternalIdentity(provider: ExternalIdentityProvider, subject: string) {
  const db = await getDb(); if (!db) return null;
  const [result] = await db
    .select({ user: users })
    .from(userExternalIdentities)
    .innerJoin(users, eq(userExternalIdentities.userId, users.id))
    .where(and(eq(userExternalIdentities.provider, provider), eq(userExternalIdentities.subject, subject)))
    .limit(1);
  return result?.user ?? null;
}

export async function createUserExternalIdentity(input: {
  userId: number;
  provider: ExternalIdentityProvider;
  subject: string;
  emailAtVerification?: string | null;
  emailVerified?: boolean;
}) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  // Older user deletion flows predate user_external_identities. If an admin
  // deleted the prior user, its provider/subject record can remain without a
  // user owner and block that same real identity from registering again. Only
  // recover a demonstrably orphaned record; an identity linked to any live
  // user remains protected by the ownership check below.
  const [existingIdentity] = await db
    .select({ identityUserId: userExternalIdentities.userId, ownerId: users.id })
    .from(userExternalIdentities)
    .leftJoin(users, eq(userExternalIdentities.userId, users.id))
    .where(and(eq(userExternalIdentities.provider, input.provider), eq(userExternalIdentities.subject, input.subject)))
    .limit(1);
  if (existingIdentity && existingIdentity.ownerId === null) {
    await db.delete(userExternalIdentities).where(and(
      eq(userExternalIdentities.provider, input.provider),
      eq(userExternalIdentities.subject, input.subject),
      eq(userExternalIdentities.userId, existingIdentity.identityUserId),
    ));
  }
  await db.insert(userExternalIdentities).values({
    userId: input.userId,
    provider: input.provider,
    subject: input.subject,
    emailAtVerification: input.emailAtVerification ?? null,
    emailVerified: input.emailVerified ?? false,
    lastUsedAt: new Date(),
  }).onConflictDoNothing();
  const owner = await getUserByExternalIdentity(input.provider, input.subject);
  if (!owner || owner.id !== input.userId) throw new Error("外部登入身分已綁定至其他會員");
}

export async function touchUserExternalIdentity(provider: ExternalIdentityProvider, subject: string) {
  const db = await getDb(); if (!db) return;
  await db.update(userExternalIdentities).set({ lastUsedAt: new Date() })
    .where(and(eq(userExternalIdentities.provider, provider), eq(userExternalIdentities.subject, subject)));
}

export async function getLineLinkedUsers() {
  const db = await getDb(); if (!db) return [];
  return db.select({ id: users.id, name: users.name, lineUserId: users.lineUserId, lineDisplayName: users.lineDisplayName, level: users.level })
    .from(users).where(and(sql`${users.lineUserId} IS NOT NULL`, eq(users.isActive, true)));
}

// ─── LINE Broadcasts ───
export async function createLineBroadcast(data: InsertLineBroadcast) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  const [row] = await db.insert(lineBroadcasts).values(data).returning({ id: lineBroadcasts.id });
  return row.id;
}

export async function listLineBroadcasts(opts?: { page?: number; limit?: number; status?: string }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const page = opts?.page ?? 1, limit = opts?.limit ?? 20;
  const conds: any[] = [];
  if (opts?.status) conds.push(eq(lineBroadcasts.status, opts.status as any));
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db.select().from(lineBroadcasts).where(where).orderBy(desc(lineBroadcasts.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ count: count() }).from(lineBroadcasts).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function getLineBroadcastById(id: number) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(lineBroadcasts).where(eq(lineBroadcasts.id, id)).limit(1);
  return r[0] ?? null;
}

export async function updateLineBroadcast(id: number, data: Partial<InsertLineBroadcast>) {
  const db = await getDb(); if (!db) return;
  await db.update(lineBroadcasts).set(data).where(eq(lineBroadcasts.id, id));
}

export async function deleteLineBroadcast(id: number) {
  const db = await getDb(); if (!db) return;
  await db.delete(lineBroadcasts).where(eq(lineBroadcasts.id, id));
}

// ─── Admin Dashboard Stats ───
export async function getAdminDashboardStats() {
  const db = await getDb(); if (!db) return null;

  // Current month boundaries
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);

  const [uc, pc, sc, ps, pd] = await Promise.all([
    db.select({ count: count() }).from(users),
    db.select({ count: count() }).from(packages),
    db.select({ count: count() }).from(shipments),
    db.select({ count: count() }).from(shipments).where(eq(shipments.status, "AWAITING_REVIEW")),
    db.select({ count: count() }).from(transactions).where(and(eq(transactions.type, "DEPOSIT"), eq(transactions.status, "PENDING"))),
  ]);

  // Monthly stats
  const [monthUsers, monthPackages, monthShipments, lastMonthShipments] = await Promise.all([
    db.select({ count: count() }).from(users).where(gte(users.createdAt, monthStart)),
    db.select({ count: count() }).from(packages).where(gte(packages.createdAt, monthStart)),
    db.select({ count: count() }).from(shipments).where(gte(shipments.createdAt, monthStart)),
    db.select({ count: count() }).from(shipments).where(and(gte(shipments.createdAt, lastMonthStart), lte(shipments.createdAt, lastMonthEnd))),
  ]);

  // Monthly revenue (from paid shipments - those with paymentProof)
  // We count shipments that have been paid (paymentProof is set), regardless of status
  const [monthRevenue, lastMonthRevenue] = await Promise.all([
    db.select({ total: sql<number>`COALESCE(SUM(${shipments.totalCost}), 0)` }).from(shipments)
      .where(and(
        gte(shipments.createdAt, monthStart),
        isNotNull(shipments.paymentProof),
        ne(shipments.paymentProof, "")
      )),
    db.select({ total: sql<number>`COALESCE(SUM(${shipments.totalCost}), 0)` }).from(shipments)
      .where(and(
        gte(shipments.createdAt, lastMonthStart),
        lte(shipments.createdAt, lastMonthEnd),
        isNotNull(shipments.paymentProof),
        ne(shipments.paymentProof, "")
      )),
  ]);

  // Shipment status distribution
  const statusDist = await db.select({
    status: shipments.status,
    count: count(),
  }).from(shipments).groupBy(shipments.status);

  // Daily shipment counts for last 30 days (for trend chart)
  // node-postgres returns { rows: [...] }, use TO_CHAR for date formatting
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const dailyShipments: { date: string; count: number }[] = await db.execute(
    sql`SELECT TO_CHAR("createdAt", 'YYYY-MM-DD') as date, COUNT(*) as count FROM shipments WHERE "createdAt" >= ${thirtyDaysAgo} GROUP BY TO_CHAR("createdAt", 'YYYY-MM-DD') ORDER BY date`
  ).then((res: any) => {
    const rows = Array.isArray(res) ? res : (res?.rows ?? []);
    return rows.map((r: any) => ({ date: String(r.date), count: Number(r.count) }));
  });

  // Daily new users for last 30 days
  const dailyUsers: { date: string; count: number }[] = await db.execute(
    sql`SELECT TO_CHAR("createdAt", 'YYYY-MM-DD') as date, COUNT(*) as count FROM users WHERE "createdAt" >= ${thirtyDaysAgo} GROUP BY TO_CHAR("createdAt", 'YYYY-MM-DD') ORDER BY date`
  ).then((res: any) => {
    const rows = Array.isArray(res) ? res : (res?.rows ?? []);
    return rows.map((r: any) => ({ date: String(r.date), count: Number(r.count) }));
  });

  // Package status distribution
  const pkgStatusDist = await db.select({
    status: packages.status,
    count: count(),
  }).from(packages).groupBy(packages.status);

  // Today's activity count
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [todayActivity] = await db.select({ count: count() }).from(activityLogs).where(gte(activityLogs.createdAt, todayStart));
  // LINE push stats (this month)
  const [linePushSent, linePushFailed] = await Promise.all([
    db.select({ count: count() }).from(linePushLogs).where(and(gte(linePushLogs.createdAt, monthStart), eq(linePushLogs.status, "sent"))),
    db.select({ count: count() }).from(linePushLogs).where(and(gte(linePushLogs.createdAt, monthStart), eq(linePushLogs.status, "failed"))),
  ]);

  return {
    totalUsers: uc[0]?.count ?? 0,
    totalPackages: pc[0]?.count ?? 0,
    totalShipments: sc[0]?.count ?? 0,
    pendingShipments: ps[0]?.count ?? 0,
    pendingDeposits: pd[0]?.count ?? 0,
    todayActivity: todayActivity?.count ?? 0,
    // Monthly
    monthNewUsers: monthUsers[0]?.count ?? 0,
    monthNewPackages: monthPackages[0]?.count ?? 0,
    monthNewShipments: monthShipments[0]?.count ?? 0,
    lastMonthShipments: lastMonthShipments[0]?.count ?? 0,
    monthRevenue: Number(monthRevenue[0]?.total ?? 0),
    lastMonthRevenue: Number(lastMonthRevenue[0]?.total ?? 0),
    // Distributions
    shipmentStatusDist: statusDist.map(s => ({ status: s.status, count: s.count })),
    packageStatusDist: Array.from(pkgStatusDist.reduce((m, row) => { const status = normalizePackageStatus(row.status); m.set(status, (m.get(status) ?? 0) + Number(row.count)); return m; }, new Map<string, number>()), ([status, count]) => ({ status, count })),
    // Trends (last 30 days)
    dailyShipments: dailyShipments.map(d => ({ date: String(d.date), count: d.count })),
    dailyUsers: dailyUsers.map(d => ({ date: String(d.date), count: d.count })),
    // LINE push stats (this month)
    monthLinePushSent: linePushSent[0]?.count ?? 0,
    monthLinePushFailed: linePushFailed[0]?.count ?? 0,
  };
}

// ─── Admin Badge Counts (for sidebar red dots) ───
export async function getAdminBadgeCounts() {
  const db = await getDb(); if (!db) return {};
  const [
    unclaimedPkgs,
    forecastPkgs,
    pendingShipments,
    pendingTransactions,
    pendingTransfers,
    pendingFurniture,
    shipmentsWithProof,
    pendingPayments,
    onlinePayments,
  ] = await Promise.all([
    db.select({ count: count() }).from(packages).where(eq(packages.status, "UNCLAIMED")),
    db.select({ count: count() }).from(packages).where(eq(packages.status, "PENDING")),
    db.select({ count: count() }).from(shipments).where(eq(shipments.status, "AWAITING_REVIEW")),
    db.select({ count: count() }).from(transactions).where(eq(transactions.status, "PENDING")),
    db.select({ count: count() }).from(bankTransfers).where(eq(bankTransfers.status, "pending")),
    db.select({ count: count() }).from(furnitureOrders).where(eq(furnitureOrders.status, "PENDING")),
    db.select({ count: count() }).from(shipments).where(and(
      eq(shipments.status, "AWAITING_REVIEW"),
      isNotNull(shipments.paymentProof),
      ne(shipments.paymentProof, "WALLET_PAY"),
      sql`${shipments.paymentProof} NOT LIKE 'ECPAY:%'`,
      sql`${shipments.paymentProof} NOT LIKE 'NEWEBPAY:%'`,
      sql`${shipments.paymentProof} NOT LIKE 'MANUAL:%'`
    )),
    db.select({ count: count() }).from(payments).where(eq(payments.status, "pending")),
    db.select({ count: count() }).from(shipments).where(and(
      isNotNull(shipments.paymentProof),
      or(
        sql`${shipments.paymentProof} LIKE 'ECPAY:%'`,
        sql`${shipments.paymentProof} LIKE 'NEWEBPAY:%'`
      )
    )),
  ]);
  return {
    packages: (unclaimedPkgs[0]?.count ?? 0) + (forecastPkgs[0]?.count ?? 0),
    unclaimedPackages: unclaimedPkgs[0]?.count ?? 0,
    forecastPackages: forecastPkgs[0]?.count ?? 0,
    // shipments = new applications (AWAITING_REVIEW without proof)
    // shipmentsWithProof = payment proof uploaded and awaiting review
    shipments: pendingShipments[0]?.count ?? 0,
    shipmentsWithProof: shipmentsWithProof[0]?.count ?? 0,
    transactions: pendingTransactions[0]?.count ?? 0,
    transfers: pendingTransfers[0]?.count ?? 0,
    furnitureOrders: pendingFurniture[0]?.count ?? 0,
    payments: pendingPayments[0]?.count ?? 0,
    onlinePayments: onlinePayments[0]?.count ?? 0,
  };
}

// ─── Invoices (發票) ───
export async function createInvoice(data: InsertInvoice) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  const [row] = await db.insert(invoices).values(data).returning({ id: invoices.id });
  return row.id;
}

export async function getInvoiceById(id: number) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
  return r[0] ?? null;
}

export async function getInvoiceByOrderId(orderId: string) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(invoices).where(eq(invoices.orderId, orderId)).limit(1);
  return r[0] ?? null;
}

export async function updateInvoice(id: number, data: Partial<InsertInvoice>) {
  const db = await getDb(); if (!db) return;
  await db.update(invoices).set({ ...data, updatedAt: new Date() }).where(eq(invoices.id, id));
}

export async function listInvoices(opts: { page: number; limit: number; status?: string; search?: string; userId?: number }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.status) conds.push(eq(invoices.status, opts.status as any));
  if (opts.userId) conds.push(eq(invoices.userId, opts.userId));
  if (opts.search) conds.push(or(like(invoices.invoiceNumber, `%${opts.search}%`), like(invoices.orderId, `%${opts.search}%`)));
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db.select().from(invoices).where(where).orderBy(desc(invoices.createdAt)).limit(opts.limit).offset((opts.page - 1) * opts.limit),
    db.select({ count: count() }).from(invoices).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function createInvoiceAllowance(data: any) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  const [row] = await db.insert(invoiceAllowances).values(data).returning({ id: invoiceAllowances.id });
  return row.id;
}

export async function listInvoiceAllowances(invoiceId: number) {
  const db = await getDb(); if (!db) return [];
  return db.select().from(invoiceAllowances).where(eq(invoiceAllowances.invoiceId, invoiceId)).orderBy(desc(invoiceAllowances.createdAt));
}

export async function getInvoiceStats() {
  const db = await getDb();
  if (!db) return { issued: 0, voided: 0, allowance: 0, error: 0, totalAmount: 0, monthAmount: 0, monthCount: 0 };
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [statusCounts, totalAmt, monthAmt, monthCnt] = await Promise.all([
    db.select({ status: invoices.status, count: count() }).from(invoices).groupBy(invoices.status),
    db.select({ total: sql<number>`COALESCE(SUM(CAST(${invoices.totalAmount} AS NUMERIC)), 0)` }).from(invoices).where(eq(invoices.status, 'issued')),
    db.select({ total: sql<number>`COALESCE(SUM(CAST(${invoices.totalAmount} AS NUMERIC)), 0)` }).from(invoices).where(and(eq(invoices.status, 'issued'), gte(invoices.createdAt, monthStart))),
    db.select({ count: count() }).from(invoices).where(and(eq(invoices.status, 'issued'), gte(invoices.createdAt, monthStart))),
  ]);
  const counts: Record<string, number> = {};
  for (const row of statusCounts) counts[row.status] = row.count;
  return {
    issued: counts['issued'] ?? 0,
    voided: counts['voided'] ?? 0,
    allowance: counts['allowance'] ?? 0,
    error: counts['error'] ?? 0,
    totalAmount: Number(totalAmt[0]?.total ?? 0),
    monthAmount: Number(monthAmt[0]?.total ?? 0),
    monthCount: monthCnt[0]?.count ?? 0,
  };
}

// ─── Payments (付款) ───
export async function createPayment(data: InsertPayment) {
  const { assertLegacyTopupPaymentAllowed } = await import("./services/legacyCashIsolation");
  assertLegacyTopupPaymentAllowed(data);
  const db = await getDb(); if (!db) throw new Error("DB not available");
  if (data.relatedType === "shipment" && Number.isSafeInteger(data.relatedId) && data.relatedId! > 0) {
    return db.transaction(async tx => {
      const { lockShipmentRow } = await import("./services/shipmentCompletion");
      const shipment = await lockShipmentRow(tx, data.relatedId!);
      if (shipment.userId !== data.userId) throw new Error("PAYMENT_OWNER_MISMATCH");
      const { assertNoCashGatewayTx } = await import("./services/cashFundingIntegration");
      await assertNoCashGatewayTx(tx, shipment);
      const [row] = await tx.insert(payments).values(data).returning({ id: payments.id });
      return row.id;
    });
  }
  const [row] = await db.insert(payments).values(data).returning({ id: payments.id });
  return row.id;
}

export async function getPaymentByMerchantTradeNo(merchantTradeNo: string) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(payments).where(eq(payments.merchantTradeNo, merchantTradeNo)).limit(1);
  return r[0] ?? null;
}
export async function getPaymentByShipmentId(shipmentId: number) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(payments)
    .where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipmentId)))
    .orderBy(desc(payments.createdAt))
    .limit(1);
  return r[0] ?? null;
}

export async function getPaymentById(id: number) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
  return r[0] ?? null;
}

export async function updatePayment(id: number, data: Partial<InsertPayment>, originalProviderPaid?:{gateway:"ecpay"|"newebpay"|"sinopac";merchantTradeNo:string;providerTradeNo:string;amount:string|number}) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  const { assertNoUnresolvedPaymentRefund, mergeOriginalPaymentResponse } = await import("./services/paymentWriterSafety");
  const routing = await getPaymentById(id); if (!routing) throw new Error("PAYMENT_NOT_FOUND");
  const { assertLegacyTopupPaymentAllowed } = await import("./services/legacyCashIsolation");
  assertLegacyTopupPaymentAllowed(routing);
  await db.transaction(async tx => {
    let originalShipment:typeof shipments.$inferSelect|null=null;
    if (routing.relatedType === "shipment" && routing.relatedId !== null) {
      const { lockShipmentRow } = await import("./services/shipmentCompletion");
      originalShipment=await lockShipmentRow(tx, routing.relatedId);
    }
    const [p] = await tx.select().from(payments).where(eq(payments.id,id)).for("update");
    if (!p || p.relatedType !== routing.relatedType || p.relatedId !== routing.relatedId) throw new Error("PAYMENT_PARENT_CHANGED");
    assertLegacyTopupPaymentAllowed(p);
    if (originalShipment) {
      // Cash proof approval/full-cash callbacks write directly in their canonical
      // transaction; this generic compatibility updater may not create authority.
      const { readShipmentCashFundingTx } = await import("./services/cashWalletFunding");
      const ps = await tx.select().from(payments).where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, originalShipment.id))).orderBy(asc(payments.id)).for("update");
      const funding = await readShipmentCashFundingTx(tx, originalShipment, ps);
      if (funding.kind !== "NONE") {
        const changes = Object.entries(data).some(([key, value]) => value !== undefined && (value instanceof Date ? value.getTime() !== (p[key as keyof typeof p] instanceof Date ? (p[key as keyof typeof p] as Date).getTime() : NaN) : value !== p[key as keyof typeof p]));
        if (originalProviderPaid || changes) {
          const { TRPCError } = await import("@trpc/server");
          throw new TRPCError({ code: "FORBIDDEN", message: "已有現金抵用，付款變更請使用原集運單憑證核款入口" });
        }
        return; // True no-op: never manufacture updatedAt/provider/audit evidence.
      }
    }
    assertNoUnresolvedPaymentRefund(p);
    if (data.relatedId !== undefined && data.relatedId !== p.relatedId || data.relatedType !== undefined && data.relatedType !== p.relatedType || data.userId !== undefined && data.userId !== p.userId) throw new Error("PAYMENT_IDENTITY_IMMUTABLE");
    // Recheck under the original locks: a stale failure/information callback may
    // have read pending before a verified success committed. Preserve ALL evidence.
    if (data.status === "pending" || data.status === "failed" || data.status === "expired") {
      if (p.status === "paid" || p.paymentDate) return;
      if (originalShipment) {
        const { paymentProofEvents } = await import("../drizzle/schema");
        const [approved] = await tx.select({ id: paymentProofEvents.id }).from(paymentProofEvents).where(and(eq(paymentProofEvents.shipmentId, originalShipment.id), eq(paymentProofEvents.eventType, "APPROVED"), eq(paymentProofEvents.operationKey, `service:provider_paid:${p.id}`), isNull(paymentProofEvents.actorUserId))).limit(1);
        if (approved) return;
      }
    }
    const [saved]=await tx.update(payments).set({ ...data, ...(data.ecpayResponse === undefined ? {} : {ecpayResponse:mergeOriginalPaymentResponse(p,data.ecpayResponse)}), ...(originalProviderPaid&&p.status==="paid"&&p.paymentDate?{paymentDate:p.paymentDate}:{}),updatedAt:new Date() }).where(eq(payments.id,id)).returning();
    if(originalProviderPaid&&originalShipment){
      const {captureTrustedOriginalProviderPaidTx}=await import("./services/originalProviderPayment");
      await captureTrustedOriginalProviderPaidTx(tx,originalShipment,saved,originalProviderPaid,{newPendingToPaid:p.status==="pending"&&!p.paymentDate&&!p.refundAmount&&saved.status==="paid"&&!!saved.paymentDate&&!originalShipment.completedAt&&!originalShipment.deliveredAt&&!["CANCELLED","RETURNED"].includes(originalShipment.status)});
      if (["CANCELLED","RETURNED"].includes(originalShipment.status)) {
        const { recordCancelledOriginalPaymentTx } = await import("./services/shipmentCancellationLatePayment");
        await recordCancelledOriginalPaymentTx(tx,originalShipment,saved,originalProviderPaid);
      }
    }
  });
}

export async function listPayments(opts: { page: number; limit: number; status?: string; userId?: number; relatedType?: string; search?: string; startDate?: string; endDate?: string }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.status) conds.push(eq(payments.status, opts.status as any));
  if (opts.userId) conds.push(eq(payments.userId, opts.userId));
  if (opts.relatedType) conds.push(eq(payments.relatedType, opts.relatedType as any));
  if (opts.startDate) conds.push(gte(payments.createdAt, new Date(`${opts.startDate}T00:00:00.000`)));
  if (opts.endDate) conds.push(lte(payments.createdAt, new Date(`${opts.endDate}T23:59:59.999`)));
  if (opts.search) {
    const s = escapeLiteralLike(opts.search.trim());
    conds.push(or(
      like(payments.merchantTradeNo, `%${s}%`),
      sql`UPPER(${users.name}) LIKE UPPER(${`%${s}%`})`,
      sql`UPPER(${users.memberNo}) LIKE UPPER(${`%${s}%`})`,
      sql`UPPER(${users.email}) LIKE UPPER(${`%${s}%`})`,
      like(shipments.shipmentNo, `%${s}%`),
    ));
  }
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [rows, tot] = await Promise.all([
    db.select({
      id: payments.id,
      merchantTradeNo: payments.merchantTradeNo,
      userId: payments.userId,
      relatedType: payments.relatedType,
      relatedId: payments.relatedId,
      amount: payments.amount,
      paymentMethod: payments.paymentMethod,
      paymentGateway: payments.paymentGateway,
      status: payments.status,
      ecpayTradeNo: payments.ecpayTradeNo,
      paymentDate: payments.paymentDate,
      expireDate: payments.expireDate,
      bankCode: payments.bankCode,
      vAccount: payments.vAccount,
      paymentNo: payments.paymentNo,
      refundAmount: payments.refundAmount,
      errorMessage: payments.errorMessage,
      createdAt: payments.createdAt,
      updatedAt: payments.updatedAt,
      userName: users.name,
      userEmail: users.email,
      userMemberNo: users.memberNo,
      userPhone: users.phone,
      shipmentNo: shipments.shipmentNo,
    }).from(payments)
      .leftJoin(users, eq(payments.userId, users.id))
      .leftJoin(shipments, and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipments.id)))
      .where(where)
      .orderBy(desc(payments.createdAt))
      .limit(opts.limit)
      .offset((opts.page - 1) * opts.limit),
    db.select({ count: count() }).from(payments).leftJoin(users, eq(payments.userId, users.id)).leftJoin(shipments, and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipments.id))).where(where),
  ]);
  return { data: rows, total: tot[0]?.count ?? 0 };
}

// ─── Bank Transfers (轉帳) ───
export async function createBankTransfer(data: InsertBankTransfer) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  const [row] = await db.insert(bankTransfers).values(data).returning({ id: bankTransfers.id });
  return row.id;
}

export async function getBankTransferById(id: number) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(bankTransfers).where(eq(bankTransfers.id, id)).limit(1);
  return r[0] ?? null;
}

export async function updateBankTransfer(id: number, data: Partial<InsertBankTransfer>) {
  const db = await getDb(); if (!db) return;
  const [routing]=await db.select().from(bankTransfers).where(eq(bankTransfers.id,id)).limit(1);
  if(!routing)return;
  const [payment]=routing.paymentId ? await db.select().from(payments).where(eq(payments.id,routing.paymentId)).limit(1) : [];
  if(payment?.relatedType==="wallet_topup")throw new TRPCError({code:"FORBIDDEN",message:"不提供儲值核款"});
  if(payment?.relatedType==="shipment"&&payment.relatedId!=null) {
    await db.transaction(async tx=>{
      const {lockShipmentRow}=await import("./services/shipmentCompletion");
      const {assertNoCashGatewayTx}=await import("./services/cashFundingIntegration");
      const row=await lockShipmentRow(tx,payment.relatedId!);
      if(row.userId!==payment.userId||row.userId!==routing.userId)throw new TRPCError({code:"CONFLICT",message:"銀行憑證原單不符"});
      await assertNoCashGatewayTx(tx,row);
      const [current]=await tx.select().from(bankTransfers).where(eq(bankTransfers.id,id)).for("update");
      if(!current||current.paymentId!==routing.paymentId||current.userId!==routing.userId)throw new TRPCError({code:"CONFLICT",message:"銀行憑證原單已變更"});
      await tx.update(bankTransfers).set({...data,updatedAt:new Date()}).where(eq(bankTransfers.id,id));
    });
    return;
  }
  await db.update(bankTransfers).set({ ...data, updatedAt: new Date() }).where(eq(bankTransfers.id, id));
}

export async function listBankTransfers(opts: { page: number; limit: number; status?: string; userId?: number; search?: string; sort?: "created_desc" | "waiting_oldest" }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.status) conds.push(eq(bankTransfers.status, opts.status as any));
  if (opts.userId) conds.push(eq(bankTransfers.userId, opts.userId));
  if (opts.search) {
    const s = escapeLiteralLike(opts.search.trim());
    conds.push(or(
      sql`UPPER(${users.name}) LIKE UPPER(${`%${s}%`})`,
      sql`UPPER(${users.memberNo}) LIKE UPPER(${`%${s}%`})`,
      sql`UPPER(${users.email}) LIKE UPPER(${`%${s}%`})`,
    ));
  }
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [rows, tot] = await Promise.all([
    db.select({
      id: bankTransfers.id,
      userId: bankTransfers.userId,
      paymentId: bankTransfers.paymentId,
      amount: bankTransfers.amount,
      bankName: bankTransfers.bankName,
      accountLast5: bankTransfers.accountLast5,
      transferDate: bankTransfers.transferDate,
      receiptImageUrl: bankTransfers.receiptImageUrl,
      status: bankTransfers.status,
      reviewedBy: bankTransfers.reviewedBy,
      reviewedAt: bankTransfers.reviewedAt,
      rejectReason: bankTransfers.rejectReason,
      note: bankTransfers.note,
      createdAt: bankTransfers.createdAt,
      updatedAt: bankTransfers.updatedAt,
      userName: users.name,
      userEmail: users.email,
      userMemberNo: users.memberNo,
      userPhone: users.phone,
    }).from(bankTransfers)
      .leftJoin(users, eq(bankTransfers.userId, users.id))
      .where(where)
      .orderBy(...(opts.sort === "waiting_oldest"
        ? [sql`${bankTransferWaitingSince(new Date())} ASC NULLS LAST`, asc(bankTransfers.id)]
        : [desc(bankTransfers.createdAt)]))
      .limit(opts.limit)
      .offset((opts.page - 1) * opts.limit),
    db.select({ count: count() }).from(bankTransfers).leftJoin(users, eq(bankTransfers.userId, users.id)).where(where),
  ]);
  return { data: rows, total: tot[0]?.count ?? 0 };
}

// ─── Referral Rewards (推薦獎勵) ───
/** Legacy insertion cannot prove referral-time qualification or exact approved freight.
 * New earning goes exclusively through trusted agent reward sources; no wallet fallback. */
export async function createReferralReward(_data: InsertReferralReward): Promise<number> {
  throw new Error("TRUSTED_STAR_BOSS_REFERRAL_SOURCE_REQUIRED");
}

export const MAX_REFERRAL_LIST_LIMIT = 100;

function toSafeReferralLimit(limit?: number) {
  const requestedLimit = limit ?? MAX_REFERRAL_LIST_LIMIT;
  return Math.max(1, Math.min(Math.floor(requestedLimit), MAX_REFERRAL_LIST_LIMIT));
}

export async function listReferralRewards(
  userId: number,
  type: "referrer" | "referred" = "referrer",
  options?: { limit?: number }
) {
  const db = await getDb(); if (!db) return [];
  const col = type === "referrer" ? referralRewards.referrerId : referralRewards.referredId;
  return db
    .select()
    .from(referralRewards)
    .where(eq(col, userId))
    .orderBy(desc(referralRewards.createdAt))
    .limit(toSafeReferralLimit(options?.limit));
}

export async function getReferralRewardSummary(
  userId: number,
  type: "referrer" | "referred" = "referrer"
) {
  const db = await getDb();
  if (!db) return { totalRewards: 0, totalPoints: 0 };
  const col = type === "referrer" ? referralRewards.referrerId : referralRewards.referredId;
  const [summary] = await db
    .select({
      totalRewards: count(),
      totalPoints: sql<string>`COALESCE(SUM(CAST(${referralRewards.points} AS NUMERIC)), 0)`,
    })
    .from(referralRewards)
    .where(eq(col, userId));
  return {
    totalRewards: Number(summary?.totalRewards ?? 0),
    totalPoints: Number(summary?.totalPoints ?? 0),
  };
}

/**
 * 取得指定推薦人／被推薦人於期間內的「集運完成」已發放點數總和。
 * 以資料庫 SUM 聚合避免在集運狀態更新時載入該推薦人的全部歷史紀錄。
 */
export async function getReferralShipmentRewardPointsTotal(
  referrerId: number,
  referredId: number,
  since: Date
) {
  const db = await getDb();
  if (!db) return 0;
  const [row] = await db
    .select({ total: sql<string>`COALESCE(SUM(CAST(${referralRewards.points} AS NUMERIC)), 0)` })
    .from(referralRewards)
    .where(
      and(
        eq(referralRewards.referrerId, referrerId),
        eq(referralRewards.referredId, referredId),
        eq(referralRewards.rewardType, "shipment"),
        gte(referralRewards.createdAt, since)
      )
    );
  return Number(row?.total ?? 0);
}

export async function getUserByReferralCode(code: string) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(users).where(eq(users.referralCode, code)).limit(1);
  return r[0] ?? null;
}

export async function updateReferralReward(id: number, data: Partial<InsertReferralReward>) {
  const db = await getDb(); if (!db) return;
  await db.update(referralRewards).set(data).where(eq(referralRewards.id, id));
}

// ─── Member Levels (會員等級) ───
export async function listMemberLevels(includeInactive = false) {
  const db = await getDb(); if (!db) return [];
  const conds = includeInactive ? undefined : eq(memberLevels.isActive, true);
  return db.select().from(memberLevels).where(conds).orderBy(asc(memberLevels.sortOrder));
}

export async function getMemberLevelById(id: number) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(memberLevels).where(eq(memberLevels.id, id)).limit(1);
  return r[0] ?? null;
}

export async function getMemberLevelByCode(code: string) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(memberLevels).where(eq(memberLevels.code, code)).limit(1);
  return r[0] ?? null;
}

export async function upsertMemberLevel(data: InsertMemberLevel & { id?: number }) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  if (data.id) {
    const { id, ...updateData } = data;
    await db.update(memberLevels).set({ ...updateData, updatedAt: new Date() }).where(eq(memberLevels.id, id));
    return id;
  }
  const [row] = await db.insert(memberLevels).values(data).returning({ id: memberLevels.id });
  return row.id;
}

export async function deleteMemberLevel(id: number) {
  const db = await getDb(); if (!db) return;
  await db.delete(memberLevels).where(eq(memberLevels.id, id));
}

export async function getDefaultMemberLevel() {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(memberLevels).where(and(eq(memberLevels.isDefault, true), eq(memberLevels.isActive, true))).limit(1);
  return r[0] ?? null;
}

export async function getUserLevelStats(userId: number) {
  const db = await getDb(); if (!db) return { totalShipments: 0, totalSpending: "0" };
  const [sc, sp] = await Promise.all([
    db.select({ count: count() }).from(shipments).where(and(eq(shipments.userId, userId), eq(shipments.status, "DELIVERED"))),
    db.select({ total: sql<string>`COALESCE(SUM(${shipments.totalCost}), 0)` }).from(shipments).where(and(eq(shipments.userId, userId), eq(shipments.status, "DELIVERED"))),
  ]);
  return { totalShipments: sc[0]?.count ?? 0, totalSpending: sp[0]?.total ?? "0" };
}

export async function evaluateUserLevel(userId: number) {
  const db = await getDb(); if (!db) return null;
  const stats = await getUserLevelStats(userId);
  const levels = await listMemberLevels();
  // Sort by sortOrder descending to find the highest qualifying level
  const sorted = [...levels].sort((a, b) => b.sortOrder - a.sortOrder);
  for (const level of sorted) {
    if (stats.totalShipments >= level.minShipments && parseFloat(stats.totalSpending) >= parseFloat(level.minSpending)) {
      return level;
    }
  }
  // Return default level
  return levels.find(l => l.isDefault) || levels[0] || null;
}

// ─── Admin Roles (管理員角色) ───
export async function listAdminRoles(includeInactive = false) {
  const db = await getDb(); if (!db) return [];
  const conds = includeInactive ? undefined : eq(adminRoles.isActive, true);
  return db.select().from(adminRoles).where(conds).orderBy(asc(adminRoles.createdAt));
}

export async function getAdminRoleById(id: number) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(adminRoles).where(eq(adminRoles.id, id)).limit(1);
  return r[0] ?? null;
}

export async function upsertAdminRole(data: InsertAdminRole & { id?: number }) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  if (data.id) {
    const { id, ...updateData } = data;
    await db.update(adminRoles).set({ ...updateData, updatedAt: new Date() }).where(eq(adminRoles.id, id));
    return id;
  }
  const [row] = await db.insert(adminRoles).values(data).returning({ id: adminRoles.id });
  return row.id;
}

export async function deleteAdminRole(id: number) {
  const db = await getDb(); if (!db) return;
  // Don't delete system roles
  const role = await getAdminRoleById(id);
  if (role?.isSystem) throw new Error("Cannot delete system role");
  await db.delete(adminRoleAssignments).where(eq(adminRoleAssignments.roleId, id));
  await db.delete(adminRoles).where(eq(adminRoles.id, id));
}

export async function getUserAdminRoles(userId: number) {
  const db = await getDb(); if (!db) return [];
  const assignments = await db.select().from(adminRoleAssignments).where(eq(adminRoleAssignments.userId, userId));
  if (assignments.length === 0) return [];
  const roleIds = assignments.map(a => a.roleId);
  const roles = await db.select().from(adminRoles).where(and(
    sql`${adminRoles.id} IN (${sql.join(roleIds.map(id => sql`${id}`), sql`, `)})`,
    eq(adminRoles.isActive, true)
  ));
  return roles;
}

export async function getUserPermissions(userId: number): Promise<string[]> {
  const db = await getDb(); if (!db) return [];
  // Check if user is owner (super admin)
  const user = await getUserById(userId);
  if (!user) return [];
  if (user.email && ENV.adminEmail && user.email === ENV.adminEmail) return ["super_admin"];
  // Check user's direct permissions
  const directPerms: string[] = (user.permissions as string[]) || [];
  // Check role-based permissions
  const roles = await getUserAdminRoles(userId);
  const rolePerms = roles.flatMap(r => r.permissions || []);
  return Array.from(new Set([...directPerms, ...rolePerms]));
}

export async function assignAdminRole(userId: number, roleId: number, assignedBy: number) {
  const db = await getDb(); if (!db) return;
  await db.insert(adminRoleAssignments).values({ userId, roleId, assignedBy }).onConflictDoUpdate({ target: [adminRoleAssignments.userId, adminRoleAssignments.roleId], set: { assignedBy } });
}

export async function removeAdminRole(userId: number, roleId: number) {
  const db = await getDb(); if (!db) return;
  await db.delete(adminRoleAssignments).where(and(eq(adminRoleAssignments.userId, userId), eq(adminRoleAssignments.roleId, roleId)));
}

export async function listAdminRoleAssignments(roleId?: number) {
  const db = await getDb(); if (!db) return [];
  const cond = roleId ? eq(adminRoleAssignments.roleId, roleId) : undefined;
  return db.select().from(adminRoleAssignments).where(cond);
}


// ─── Package Boxes (分箱管理) ───
export async function listPackageBoxes(packageId: number) {
  const db = await getDb(); if (!db) return [];
  return db.select().from(packageBoxes).where(eq(packageBoxes.packageId, packageId)).orderBy(packageBoxes.boxNumber);
}

export async function createPackageBox(data: InsertPackageBox) {
  const db = await getDb(); if (!db) throw new Error("DB not available");
  // Auto-calculate CBM
  const cbm = (data.length && data.width && data.height)
    ? Number(((data.length * data.width * data.height) / 1000000).toFixed(6))
    : null;
  const [row] = await db.insert(packageBoxes).values({ ...data, cbm }).returning({ id: packageBoxes.id });
  return row.id;
}

export async function updatePackageBox(id: number, data: Partial<InsertPackageBox>) {
  const db = await getDb(); if (!db) return;
  // Recalculate CBM if dimensions changed
  const updateData: any = { ...data };
  if (data.length !== undefined && data.width !== undefined && data.height !== undefined) {
    updateData.cbm = (data.length && data.width && data.height)
      ? Number(((data.length * data.width * data.height) / 1000000).toFixed(6))
      : null;
  }
  await db.update(packageBoxes).set(updateData).where(eq(packageBoxes.id, id));
}

export async function deletePackageBox(id: number) {
  const db = await getDb(); if (!db) return;
  await db.delete(packageBoxes).where(eq(packageBoxes.id, id));
}

export async function getPackageBoxesSummary(packageId: number) {
  const db = await getDb(); if (!db) return { totalBoxes: 0, totalWeight: 0, totalCbm: 0 };
  const boxes = await db.select().from(packageBoxes).where(eq(packageBoxes.packageId, packageId));
  const totalBoxes = boxes.length;
  const totalWeight = boxes.reduce((sum, b) => sum + (b.weight || 0), 0);
  const totalCbm = boxes.reduce((sum, b) => sum + (b.cbm || 0), 0);
  return { totalBoxes, totalWeight, totalCbm };
}



// Count new forecast packages (PENDING status, recently created by users)
export async function countNewForecastPackages() {
  const db = await getDb(); if (!db) return 0;
  const r = await db.select({ count: count() }).from(packages).where(eq(packages.status, "PENDING"));
  return r[0]?.count ?? 0;
}

// ─── LINE Push Logs ───
export async function listLinePushLogs(opts: { page?: number; limit?: number; status?: string; event?: string }) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const { page = 1, limit = 50, status, event } = opts;
  const offset = (page - 1) * limit;
  const conditions: any[] = [];
  if (status) conditions.push(eq(linePushLogs.status, status as any));
  if (event) conditions.push(eq(linePushLogs.event, event));
  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const [rows, totalRows] = await Promise.all([
    db.select().from(linePushLogs).where(where).orderBy(desc(linePushLogs.createdAt)).limit(limit).offset(offset),
    db.select({ count: count() }).from(linePushLogs).where(where),
  ]);
  return { data: rows, total: totalRows[0]?.count ?? 0 };
}

// ─── Admin: List All Referral Rewards (修復 userId=0 bug) ───
export async function listAllReferralRewards(opts: { page: number; limit: number; status?: string }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const page = Math.max(1, Math.floor(opts.page));
  const limit = toSafeReferralLimit(opts.limit);
  const { status } = opts;
  const conds: any[] = [];
  if (status) conds.push(eq(referralRewards.status, status as any));
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db.select({
      id: referralRewards.id,
      referrerId: referralRewards.referrerId,
      referredId: referralRewards.referredId,
      rewardType: referralRewards.rewardType,
      points: referralRewards.points,
      relatedShipmentId: referralRewards.relatedShipmentId,
      status: referralRewards.status,
      creditedAt: referralRewards.creditedAt,
      createdAt: referralRewards.createdAt,
      referrerName: users.name,
      referrerMemberNo: users.memberNo,
    })
      .from(referralRewards)
      .leftJoin(users, eq(users.id, referralRewards.referrerId))
      .where(where)
      .orderBy(desc(referralRewards.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ count: count() }).from(referralRewards).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}
// ─── Admin: Get User By MemberNo (精確查詢，修復搜尋 limit=5 問題) ───
export async function getUserByMemberNo(memberNo: string) {
  const db = await getDb(); if (!db) return null;
  // Normalize to uppercase to handle case-insensitive input (e.g. "rp1079241" -> "RP1079241")
  const normalized = memberNo.trim().toUpperCase();
  const r = await db.select().from(users).where(sql`UPPER(${users.memberNo}) = ${normalized}`).limit(1);
  return r[0] ?? null;
}
export async function searchUserByKeyword(keyword: string) {
  const db = await getDb(); if (!db) return [];
  const normalized = keyword.trim();
  if (!normalized) return [];
  const upper = normalized.toUpperCase();
  const likeUpper = '%' + upper + '%';
  // Search by memberNo (exact), email (partial), or name (partial) — case-insensitive
  const r = await db.select({
    id: users.id,
    name: users.name,
    email: users.email,
    memberNo: users.memberNo,
    lineUserId: users.lineUserId,
  }).from(users).where(
    or(
      sql`UPPER(${users.memberNo}) = ${upper}`,
      sql`UPPER(${users.email}) LIKE ${likeUpper}`,
      sql`UPPER(${users.name}) LIKE ${likeUpper}`
    )
  ).limit(10);
  return r;
}

// ─── LINE Push Stats (for dashboard) ───
export async function getLinePushStats() {
  const db = await getDb(); if (!db) return { total: 0, sent: 0, failed: 0, disabled: 0, successRate: 0 };
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [total, sent, failed, disabled] = await Promise.all([
    db.select({ count: count() }).from(linePushLogs).where(gte(linePushLogs.createdAt, monthStart)),
    db.select({ count: count() }).from(linePushLogs).where(and(gte(linePushLogs.createdAt, monthStart), eq(linePushLogs.status, "sent"))),
    db.select({ count: count() }).from(linePushLogs).where(and(gte(linePushLogs.createdAt, monthStart), eq(linePushLogs.status, "failed"))),
    db.select({ count: count() }).from(linePushLogs).where(and(gte(linePushLogs.createdAt, monthStart), eq(linePushLogs.status, "disabled"))),
  ]);
  const t = total[0]?.count ?? 0;
  const s = sent[0]?.count ?? 0;
  return {
    total: t,
    sent: s,
    failed: failed[0]?.count ?? 0,
    disabled: disabled[0]?.count ?? 0,
    successRate: t > 0 ? Math.round((s / t) * 100) : 0,
  };
}
// ─── Scheduler: Last Reminder Date Persistence ───
export async function getLastReminderDate(): Promise<string | null> {
  const setting = await getSettingByKey("scheduler_last_reminder_date");
  return setting?.value ?? null;
}
export async function setLastReminderDate(date: string): Promise<void> {
  await upsertSetting("scheduler_last_reminder_date", date);
}

// ─── Referral Network (介紹人 ↔ 被介紹人關聯) ───
export async function getReferralNetwork(opts: { page: number; limit: number; search?: string }) {
  const db = await getDb(); if (!db) return { data: [], total: 0 };
  const page = Math.max(1, Math.floor(opts.page));
  const limit = toSafeReferralLimit(opts.limit);
  const { search } = opts;
  const conds: any[] = [isNotNull(users.referrerId)];
  if (search) {
    conds.push(or(like(users.name, `%${search}%`), like(users.memberNo, `%${search}%`), like(users.email, `%${search}%`)));
  }
  const where = and(...conds);
  const [referredUsers, [tot]] = await Promise.all([
    db.select({ id: users.id, name: users.name, email: users.email, memberNo: users.memberNo, referrerId: users.referrerId, createdAt: users.createdAt })
      .from(users).where(where).orderBy(desc(users.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ count: count() }).from(users).where(where),
  ]);
  const referrerIds = Array.from(new Set(referredUsers.map(u => u.referrerId!).filter(Boolean)));
  let referrerMap: Record<number, { id: number; name: string | null; email: string | null; memberNo: string | null }> = {};
  if (referrerIds.length > 0) {
    const referrers = await db.select({ id: users.id, name: users.name, email: users.email, memberNo: users.memberNo })
      .from(users).where(inArray(users.id, referrerIds));
    referrers.forEach(r => { referrerMap[r.id] = r; });
  }
  const rewardCounts = await db.select({ referredId: referralRewards.referredId, cnt: count() })
    .from(referralRewards).where(inArray(referralRewards.referredId, referredUsers.map(u => u.id))).groupBy(referralRewards.referredId);
  const rewardCountMap: Record<number, number> = {};
  rewardCounts.forEach(r => { rewardCountMap[r.referredId] = r.cnt; });
  const data = referredUsers.map(u => ({
    ...u,
    referrer: u.referrerId ? (referrerMap[u.referrerId] ?? null) : null,
    rewardCount: rewardCountMap[u.id] ?? 0,
  }));
  return { data, total: tot?.count ?? 0 };
}

export async function getUserReferrerInfo(userId: number) {
  const db = await getDb(); if (!db) return null;
  const [user] = await db.select({ referrerId: users.referrerId }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user?.referrerId) return null;
  const [referrer] = await db.select({ id: users.id, name: users.name, memberNo: users.memberNo, email: users.email })
    .from(users).where(eq(users.id, user.referrerId)).limit(1);
  return referrer ?? null;
}

export async function getReferredByUser(referrerId: number, limit = MAX_REFERRAL_LIST_LIMIT) {
  const db = await getDb(); if (!db) return [];
  const safeLimit = toSafeReferralLimit(limit);
  return db.select({ id: users.id, name: users.name, memberNo: users.memberNo, email: users.email, createdAt: users.createdAt })
    .from(users).where(eq(users.referrerId, referrerId)).orderBy(desc(users.createdAt)).limit(safeLimit);
}

// ─── 客戶端紅點提醒計數 ───
export async function getUserBadgeCounts(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("提醒資料暫時無法讀取");
  const [
    unreadNotifications,
    pendingPaymentShipments,
    pendingReviewShipments,
    pendingReferralRewards,
  ] = await Promise.all([
    // 未讀通知數
    db.select({ count: count() }).from(notifications)
      .where(and(visibleNotification(userId), eq(notifications.isRead, false))),
    // 待付款集運單（PENDING_PAYMENT 狀態）
    db.select({ count: count() }).from(shipments)
      .where(and(eq(shipments.userId, userId), eq(shipments.status, "PENDING_PAYMENT"))),
    // 已上傳憑證待審核集運單（AWAITING_REVIEW + paymentProof 已上傳）
    db.select({ count: count() }).from(shipments)
      .where(and(
        eq(shipments.userId, userId),
        eq(shipments.status, "AWAITING_REVIEW"),
        isNotNull(shipments.paymentProof),
        ne(shipments.paymentProof, "WALLET_PAY"),
      )),
    // 待領取推薦獎勵（pending 狀態）
    db.select({ count: count() }).from(referralRewards)
      .where(and(eq(referralRewards.referrerId, userId), eq(referralRewards.status, "pending"))),
  ]);
  return {
    notifications: unreadNotifications[0]?.count ?? 0,
    pendingPayment: pendingPaymentShipments[0]?.count ?? 0,
    pendingReview: pendingReviewShipments[0]?.count ?? 0,
    referralRewards: pendingReferralRewards[0]?.count ?? 0,
  };
}

// ─── User Deletion ───
/**
 * Erase the account while retaining its anonymized historical identity token.
 * Root and split callers intentionally share one transaction implementation;
 * an explicit adapter permits isolated tests without bypassing getDb's guard.
 */
export async function deleteUserById(userId: number, database?: import("./services/shipmentAnonymization").AccountDeletionDb): Promise<void> {
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error("ACCOUNT_DELETION_USER_INVALID");
  const db = database ?? await getDb();
  if (!db) throw new Error("資料庫連線失敗");
  const { anonymizeAccountForDeletion } = await import("./services/shipmentAnonymization");
  return anonymizeAccountForDeletion(db, userId);
}

/**
 * Get user by email address.
 */
export async function getUserByEmail(email: string) {
  const db = await getDb();
  if (!db) return null;
  const normalizedEmail = email.trim().toLowerCase();
  const result = await db
    .select()
    .from(users)
    .where(sql`LOWER(${users.email}) = ${normalizedEmail}`)
    .limit(1);
  return result[0] ?? null;
}

/** Password authentication may select only a unique credential-bearing identity.
 * A contact-email duplicate without a password is never merged or modified.
 * Two password identities remain ambiguous, including an inactive identity. */
export async function getUserByPasswordEmail(email: string) {
  const db = await getDb();
  if (!db) return null;
  const normalizedEmail = email.trim().toLowerCase();
  const rows = await db.select().from(users).where(and(
    sql`LOWER(BTRIM(${users.email})) = ${normalizedEmail}`,
    sql`${users.passwordHash} IS NOT NULL AND ${users.passwordHash} <> ''`,
  )).limit(2);
  return rows.length === 1 ? rows[0] : null;
}

/**
 * Export user data as CSV strings for pre-deletion backup.
 * Returns shipments and transactions as two CSV sections.
 */
export async function exportUserDataAsCsv(userId: number): Promise<{ shipmentsCsv: string; transactionsCsv: string; userName: string; userEmail: string }> {
  const db = await getDb();
  const user = await getUserById(userId);
  const userName = user?.name ?? "";
  const userEmail = user?.email ?? "";

  if (!db) return { shipmentsCsv: "", transactionsCsv: "", userName, userEmail };

  // Fetch all shipments for this user
  const userShipments = await db.select().from(shipments).where(eq(shipments.userId, userId)).orderBy(desc(shipments.createdAt));

  // Fetch wallet and transactions
  const wallet = await db.select({ id: wallets.id }).from(wallets).where(eq(wallets.userId, userId)).limit(1);
  let userTransactions: any[] = [];
  if (wallet.length > 0) {
    userTransactions = await db.select().from(transactions).where(eq(transactions.walletId, wallet[0].id)).orderBy(desc(transactions.createdAt));
  }

  // Build shipments CSV
  const shipmentHeaders = ["集運單編號", "狀態", "收件人", "包裹數量", "總費用(NT$)", "付款方式", "建立時間"];
  const shipmentRows = userShipments.map((s: any) => [
    s.shipmentNo ?? "",
    s.status ?? "",
    s.recipientName ?? "",
    String(s.packageCount ?? 0),
    String(s.totalCost ?? 0),
    s.paymentMethod ?? "",
    s.createdAt ? new Date(s.createdAt).toLocaleString("zh-TW") : "",
  ]);
  const shipmentsCsv = [shipmentHeaders, ...shipmentRows].map((row: string[]) => row.map((cell: string) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");

  // Build transactions CSV
  const txHeaders = ["交易類型", "金額(NT$)", "積分變動", "說明", "狀態", "建立時間"];
  const txRows = userTransactions.map((t: any) => [
    t.type ?? "",
    String(t.amount ?? 0),
    String(t.pointsChange ?? 0),
    t.description ?? "",
    t.status ?? "",
    t.createdAt ? new Date(t.createdAt).toLocaleString("zh-TW") : "",
  ]);
  const transactionsCsv = [txHeaders, ...txRows].map((row: string[]) => row.map((cell: string) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");

  return { shipmentsCsv, transactionsCsv, userName, userEmail };
}

/**
 * Get all admin users who have a LINE user ID bound.
 */
export async function getAdminUsersWithLine(): Promise<Array<{ id: number; name: string | null; lineUserId: string }>> {
  const db = await getDb();
  if (!db) return [];

  // 1. Users with role = 'admin'
  const adminRoleUsers = await db.select({
    id: users.id,
    name: users.name,
    lineUserId: users.lineUserId,
  }).from(users).where(and(eq(users.role, "admin"), isNotNull(users.lineUserId)));

  // 2. Owner user (matched by ADMIN_EMAIL env var)
  const ownerEmail = ENV.adminEmail;
  const ownerUsers = ownerEmail
    ? await db.select({
        id: users.id,
        name: users.name,
        lineUserId: users.lineUserId,
      }).from(users).where(and(eq(users.email, ownerEmail), isNotNull(users.lineUserId)))
    : [];

  // 3. Users with admin_role_assignments (staff with any admin role)
  const assignments = await db.select({ userId: adminRoleAssignments.userId }).from(adminRoleAssignments);
  const assignedUserIds = Array.from(new Set(assignments.map(a => a.userId)));
  const assignedUsers = assignedUserIds.length > 0
    ? await db.select({
        id: users.id,
        name: users.name,
        lineUserId: users.lineUserId,
      }).from(users).where(and(
        inArray(users.id, assignedUserIds),
        isNotNull(users.lineUserId)
      ))
    : [];

  // Merge and deduplicate by user id
  const seen = new Set<number>();
  const merged: Array<{ id: number; name: string | null; lineUserId: string }> = [];
  const allAdminUsers = (adminRoleUsers as Array<{ id: number; name: string | null; lineUserId: string | null }>)
    .concat(ownerUsers as Array<{ id: number; name: string | null; lineUserId: string | null }>)
    .concat(assignedUsers as Array<{ id: number; name: string | null; lineUserId: string | null }>);
  for (const u of allAdminUsers) {
    if (u.lineUserId && !seen.has(u.id)) {
      seen.add(u.id);
      merged.push(u as { id: number; name: string | null; lineUserId: string });
    }
  }
  return merged;
}

// ─── LINE Push Templates ───
export async function listLinePushTemplates() {
  const db = await getDb(); if (!db) return [];
  return db.select().from(linePushTemplates).orderBy(asc(linePushTemplates.event));
}

export async function getLinePushTemplateByEvent(event: string) {
  const db = await getDb(); if (!db) return null;
  const r = await db.select().from(linePushTemplates).where(eq(linePushTemplates.event, event)).limit(1);
  return r[0] ?? null;
}

export async function upsertLinePushTemplate(data: { event: string; title: string; body: string; isAdminTarget?: boolean; isEnabled?: boolean }) {
  const db = await getDb(); if (!db) return;
  await db.insert(linePushTemplates).values({
    event: data.event,
    title: data.title,
    body: data.body,
    isAdminTarget: data.isAdminTarget ?? false,
    isEnabled: data.isEnabled ?? true,
    updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: linePushTemplates.event,
    set: {
      title: data.title,
      body: data.body,
      isAdminTarget: data.isAdminTarget ?? false,
      isEnabled: data.isEnabled ?? true,
      updatedAt: new Date(),
    },
  });
}

export async function deleteLinePushTemplate(event: string) {
  const db = await getDb(); if (!db) return;
  await db.delete(linePushTemplates).where(eq(linePushTemplates.event, event));
}
