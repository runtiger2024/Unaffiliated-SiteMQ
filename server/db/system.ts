import { normalizePackageStatus } from "../../shared/packageStatus";
import { eq, and, or, desc, asc, sql, count, gte, lte, isNotNull, ne } from "drizzle-orm";
import {
  systemSettings,
  memberLevels,
  InsertMemberLevel,
  adminRoles,
  InsertAdminRole,
  adminRoleAssignments,
  linePushLogs,
  linePushTemplates,
  lineBroadcasts,
  activityLogs,
  users,
  packages,
  shipments,
  wallets,
  transactions,
  bankTransfers,
  furnitureOrders,
  payments,
} from "../../drizzle/schema";
import { ENV } from "../_core/env";
import { getDb } from "./core";
import { getUserById } from "./users";

// ─── Settings ───
export async function getSettingByKey(key: string) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(systemSettings).where(eq(systemSettings.key, key)).limit(1);
  return r[0] ?? null;
}

export async function upsertSetting(key: string, value: any, opts?: { category?: string }) {
  const db = await getDb();
  if (!db) return;
  await db
    .insert(systemSettings)
    .values({ key, value, ...opts })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedAt: new Date() } });
}

export async function listSettings(category?: string) {
  const db = await getDb();
  if (!db) return [];
  if (category) return db.select().from(systemSettings).where(eq(systemSettings.category, category));
  return db.select().from(systemSettings);
}

export async function deleteSetting(key: string) {
  const db = await getDb();
  if (!db) return;
  await db.delete(systemSettings).where(eq(systemSettings.key, key));
}

// ─── Scheduler: Last Reminder Date Persistence ───
export async function getLastReminderDate(): Promise<string | null> {
  const setting = await getSettingByKey("scheduler_last_reminder_date");
  return setting?.value ?? null;
}

export async function setLastReminderDate(date: string): Promise<void> {
  await upsertSetting("scheduler_last_reminder_date", date);
}

// ─── Member Levels ───
export async function listMemberLevels(includeInactive = false) {
  const db = await getDb();
  if (!db) return [];
  const conds = includeInactive ? undefined : eq(memberLevels.isActive, true);
  return db.select().from(memberLevels).where(conds).orderBy(asc(memberLevels.sortOrder));
}

export async function getMemberLevelById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(memberLevels).where(eq(memberLevels.id, id)).limit(1);
  return r[0] ?? null;
}

export async function getMemberLevelByCode(code: string) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(memberLevels).where(eq(memberLevels.code, code)).limit(1);
  return r[0] ?? null;
}

export async function upsertMemberLevel(data: InsertMemberLevel & { id?: number }) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  if (data.id) {
    const { id, ...updateData } = data;
    await db
      .update(memberLevels)
      .set({ ...updateData, updatedAt: new Date() })
      .where(eq(memberLevels.id, id));
    return id;
  }
  const [row] = await db.insert(memberLevels).values(data).returning({ id: memberLevels.id });
  return row.id;
}

export async function deleteMemberLevel(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(memberLevels).where(eq(memberLevels.id, id));
}

export async function getDefaultMemberLevel() {
  const db = await getDb();
  if (!db) return null;
  const r = await db
    .select()
    .from(memberLevels)
    .where(and(eq(memberLevels.isDefault, true), eq(memberLevels.isActive, true)))
    .limit(1);
  return r[0] ?? null;
}

export async function getUserLevelStats(userId: number) {
  const db = await getDb();
  if (!db) return { totalShipments: 0, totalSpending: "0" };
  const [sc, sp] = await Promise.all([
    db
      .select({ count: count() })
      .from(shipments)
      .where(and(eq(shipments.userId, userId), eq(shipments.status, "DELIVERED"))),
    db
      .select({
        total: sql<string>`COALESCE(SUM(${shipments.totalCost}), 0)`,
      })
      .from(shipments)
      .where(and(eq(shipments.userId, userId), eq(shipments.status, "DELIVERED"))),
  ]);
  return {
    totalShipments: sc[0]?.count ?? 0,
    totalSpending: sp[0]?.total ?? "0",
  };
}

export async function evaluateUserLevel(userId: number) {
  const db = await getDb();
  if (!db) return null;
  const stats = await getUserLevelStats(userId);
  const levels = await listMemberLevels();
  const sorted = [...levels].sort((a, b) => b.sortOrder - a.sortOrder);
  for (const level of sorted) {
    if (
      stats.totalShipments >= level.minShipments &&
      parseFloat(stats.totalSpending) >= parseFloat(level.minSpending)
    ) {
      return level;
    }
  }
  return levels.find((l) => l.isDefault) || levels[0] || null;
}

// ─── Admin Roles ───
export async function listAdminRoles(includeInactive = false) {
  const db = await getDb();
  if (!db) return [];
  const conds = includeInactive ? undefined : eq(adminRoles.isActive, true);
  return db.select().from(adminRoles).where(conds).orderBy(asc(adminRoles.createdAt));
}

export async function getAdminRoleById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(adminRoles).where(eq(adminRoles.id, id)).limit(1);
  return r[0] ?? null;
}

export async function upsertAdminRole(data: InsertAdminRole & { id?: number }) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  if (data.id) {
    const { id, ...updateData } = data;
    await db
      .update(adminRoles)
      .set({ ...updateData, updatedAt: new Date() })
      .where(eq(adminRoles.id, id));
    return id;
  }
  const [row] = await db.insert(adminRoles).values(data).returning({ id: adminRoles.id });
  return row.id;
}

export async function deleteAdminRole(id: number) {
  const db = await getDb();
  if (!db) return;
  const role = await getAdminRoleById(id);
  if (role?.isSystem) throw new Error("Cannot delete system role");
  await db.delete(adminRoleAssignments).where(eq(adminRoleAssignments.roleId, id));
  await db.delete(adminRoles).where(eq(adminRoles.id, id));
}

export async function getUserAdminRoles(userId: number) {
  const db = await getDb();
  if (!db) return [];
  const assignments = await db
    .select()
    .from(adminRoleAssignments)
    .where(eq(adminRoleAssignments.userId, userId));
  if (assignments.length === 0) return [];
  const roleIds = assignments.map((a) => a.roleId);
  const roles = await db
    .select()
    .from(adminRoles)
    .where(
      and(
        sql`${adminRoles.id} IN (${sql.join(
          roleIds.map((id) => sql`${id}`),
          sql`, `
        )})`,
        eq(adminRoles.isActive, true)
      )
    );
  return roles;
}

export async function getUserPermissions(userId: number): Promise<string[]> {
  const db = await getDb();
  if (!db) return [];
  const user = await getUserById(userId);
  if (!user) return [];
  if (user.email && ENV.adminEmail && user.email === ENV.adminEmail) return ["super_admin"];
  const directPerms: string[] = (user.permissions as string[]) || [];
  const roles = await getUserAdminRoles(userId);
  const rolePerms = roles.flatMap((r) => r.permissions || []);
  return Array.from(new Set([...directPerms, ...rolePerms]));
}

export async function assignAdminRole(userId: number, roleId: number, assignedBy: number) {
  const db = await getDb();
  if (!db) return;
  await db
    .insert(adminRoleAssignments)
    .values({ userId, roleId, assignedBy })
    .onConflictDoUpdate({
      target: [adminRoleAssignments.userId, adminRoleAssignments.roleId],
      set: { assignedBy },
    });
}

export async function removeAdminRole(userId: number, roleId: number) {
  const db = await getDb();
  if (!db) return;
  await db
    .delete(adminRoleAssignments)
    .where(
      and(
        eq(adminRoleAssignments.userId, userId),
        eq(adminRoleAssignments.roleId, roleId)
      )
    );
}

export async function listAdminRoleAssignments(roleId?: number) {
  const db = await getDb();
  if (!db) return [];
  const cond = roleId ? eq(adminRoleAssignments.roleId, roleId) : undefined;
  return db.select().from(adminRoleAssignments).where(cond);
}

// ─── LINE Push Logs ───
export async function listLinePushLogs(opts: {
  page?: number;
  limit?: number;
  status?: string;
  event?: string;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const { page = 1, limit = 50, status, event } = opts;
  const offset = (page - 1) * limit;
  const conditions: any[] = [];
  if (status) conditions.push(eq(linePushLogs.status, status as any));
  if (event) conditions.push(eq(linePushLogs.event, event));
  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const [rows, totalRows] = await Promise.all([
    db
      .select()
      .from(linePushLogs)
      .where(where)
      .orderBy(desc(linePushLogs.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ count: count() }).from(linePushLogs).where(where),
  ]);
  return { data: rows, total: totalRows[0]?.count ?? 0 };
}

export async function getLinePushStats() {
  const db = await getDb();
  if (!db)
    return { total: 0, sent: 0, failed: 0, disabled: 0, successRate: 0 };
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [total, sent, failed, disabled] = await Promise.all([
    db
      .select({ count: count() })
      .from(linePushLogs)
      .where(gte(linePushLogs.createdAt, monthStart)),
    db
      .select({ count: count() })
      .from(linePushLogs)
      .where(
        and(gte(linePushLogs.createdAt, monthStart), eq(linePushLogs.status, "sent"))
      ),
    db
      .select({ count: count() })
      .from(linePushLogs)
      .where(
        and(gte(linePushLogs.createdAt, monthStart), eq(linePushLogs.status, "failed"))
      ),
    db
      .select({ count: count() })
      .from(linePushLogs)
      .where(
        and(gte(linePushLogs.createdAt, monthStart), eq(linePushLogs.status, "disabled"))
      ),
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

// ─── LINE Push Templates ───
export async function listLinePushTemplates() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(linePushTemplates).orderBy(asc(linePushTemplates.event));
}

export async function getLinePushTemplateByEvent(event: string) {
  const db = await getDb();
  if (!db) return null;
  const r = await db
    .select()
    .from(linePushTemplates)
    .where(eq(linePushTemplates.event, event))
    .limit(1);
  return r[0] ?? null;
}

export async function upsertLinePushTemplate(data: {
  event: string;
  title: string;
  body: string;
  isAdminTarget?: boolean;
  isEnabled?: boolean;
}) {
  const db = await getDb();
  if (!db) return;
  await db
    .insert(linePushTemplates)
    .values({
      event: data.event,
      title: data.title,
      body: data.body,
      isAdminTarget: data.isAdminTarget ?? false,
      isEnabled: data.isEnabled ?? true,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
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
  const db = await getDb();
  if (!db) return;
  await db.delete(linePushTemplates).where(eq(linePushTemplates.event, event));
}

// ─── Activity Logs ───
export async function createActivityLog(data: {
  action: string;
  targetId?: string;
  details?: string;
  userId: number;
  userEmail: string;
}) {
  const db = await getDb();
  if (!db) return;
  await db.insert(activityLogs).values(data);
}

export async function listActivityLogs(opts: {
  page: number;
  limit: number;
  action?: string;
  userId?: number;
  startDate?: Date;
  endDate?: Date;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.action) conds.push(eq(activityLogs.action, opts.action));
  if (opts.userId) conds.push(eq(activityLogs.userId, opts.userId));
  if (opts.startDate) conds.push(gte(activityLogs.createdAt, opts.startDate));
  if (opts.endDate) conds.push(lte(activityLogs.createdAt, opts.endDate));
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db
      .select()
      .from(activityLogs)
      .where(where)
      .orderBy(desc(activityLogs.createdAt))
      .limit(opts.limit)
      .offset((opts.page - 1) * opts.limit),
    db.select({ count: count() }).from(activityLogs).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

// ─── LINE Broadcasts ───
export async function createLineBroadcast(data: any) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db
    .insert(lineBroadcasts)
    .values(data)
    .returning({ id: lineBroadcasts.id });
  return row.id;
}

export async function listLineBroadcasts(opts?: {
  page?: number;
  limit?: number;
  status?: string;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const page = opts?.page ?? 1,
    limit = opts?.limit ?? 20;
  const conds: any[] = [];
  if (opts?.status) conds.push(eq(lineBroadcasts.status, opts.status as any));
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db
      .select()
      .from(lineBroadcasts)
      .where(where)
      .orderBy(desc(lineBroadcasts.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ count: count() }).from(lineBroadcasts).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function getLineBroadcastById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const r = await db
    .select()
    .from(lineBroadcasts)
    .where(eq(lineBroadcasts.id, id))
    .limit(1);
  return r[0] ?? null;
}

export async function updateLineBroadcast(id: number, data: any) {
  const db = await getDb();
  if (!db) return;
  await db.update(lineBroadcasts).set(data).where(eq(lineBroadcasts.id, id));
}

export async function deleteLineBroadcast(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(lineBroadcasts).where(eq(lineBroadcasts.id, id));
}

// ─── Admin Dashboard Stats ───
export async function getAdminDashboardStats() {
  const db = await getDb();
  if (!db) return null;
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
  const [monthUsers, monthPackages, monthShipments, lastMonthShipments] = await Promise.all([
    db.select({ count: count() }).from(users).where(gte(users.createdAt, monthStart)),
    db.select({ count: count() }).from(packages).where(gte(packages.createdAt, monthStart)),
    db.select({ count: count() }).from(shipments).where(gte(shipments.createdAt, monthStart)),
    db.select({ count: count() }).from(shipments).where(and(gte(shipments.createdAt, lastMonthStart), lte(shipments.createdAt, lastMonthEnd))),
  ]);
  const [monthRevenue, lastMonthRevenue] = await Promise.all([
    db.select({ total: sql<number>`COALESCE(SUM(${shipments.totalCost}), 0)` }).from(shipments).where(and(gte(shipments.createdAt, monthStart), eq(shipments.status, "COMPLETED"))),
    db.select({ total: sql<number>`COALESCE(SUM(${shipments.totalCost}), 0)` }).from(shipments).where(and(gte(shipments.createdAt, lastMonthStart), lte(shipments.createdAt, lastMonthEnd), eq(shipments.status, "COMPLETED"))),
  ]);
  const statusDist = await db.select({ status: shipments.status, count: count() }).from(shipments).groupBy(shipments.status);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const dailyShipments: { date: string; count: number }[] = await db
    .execute(sql`SELECT DATE("createdAt") as date, COUNT(*) as count FROM shipments WHERE "createdAt" >= ${thirtyDaysAgo} GROUP BY DATE("createdAt") ORDER BY DATE("createdAt")`)
    .then((rows: any) => (Array.isArray(rows) ? rows[0] || [] : []).map((r: any) => ({ date: String(r.date), count: Number(r.count) })));
  const dailyUsers: { date: string; count: number }[] = await db
    .execute(sql`SELECT DATE("createdAt") as date, COUNT(*) as count FROM users WHERE "createdAt" >= ${thirtyDaysAgo} GROUP BY DATE("createdAt") ORDER BY DATE("createdAt")`)
    .then((rows: any) => (Array.isArray(rows) ? rows[0] || [] : []).map((r: any) => ({ date: String(r.date), count: Number(r.count) })));
  const pkgStatusDist = await db.select({ status: packages.status, count: count() }).from(packages).groupBy(packages.status);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [todayActivity] = await db.select({ count: count() }).from(activityLogs).where(gte(activityLogs.createdAt, todayStart));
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
    monthNewUsers: monthUsers[0]?.count ?? 0,
    monthNewPackages: monthPackages[0]?.count ?? 0,
    monthNewShipments: monthShipments[0]?.count ?? 0,
    lastMonthShipments: lastMonthShipments[0]?.count ?? 0,
    monthRevenue: Number(monthRevenue[0]?.total ?? 0),
    lastMonthRevenue: Number(lastMonthRevenue[0]?.total ?? 0),
    shipmentStatusDist: statusDist.map((s) => ({ status: s.status, count: s.count })),
    packageStatusDist: Array.from(pkgStatusDist.reduce((m, row) => { const status = normalizePackageStatus(row.status); m.set(status, (m.get(status) ?? 0) + Number(row.count)); return m; }, new Map<string, number>()), ([status, count]) => ({ status, count })),
    dailyShipments: dailyShipments.map((d) => ({ date: String(d.date), count: d.count })),
    dailyUsers: dailyUsers.map((d) => ({ date: String(d.date), count: d.count })),
    monthLinePushSent: linePushSent[0]?.count ?? 0,
    monthLinePushFailed: linePushFailed[0]?.count ?? 0,
  };
}

// ─── Admin Badge Counts ───
export async function getAdminBadgeCounts() {
  const db = await getDb();
  if (!db) return {};
  const [
    unclaimedPkgs,
    forecastPkgs,
    pendingShipments,
    pendingTransactions,
    pendingTransfers,
    pendingFurniture,
    shipmentsWithProof,
    pendingPayments,
    pendingReviewPkgs,
  ] = await Promise.all([
    db.select({ count: count() }).from(packages).where(eq(packages.status, "UNCLAIMED")),
    db.select({ count: count() }).from(packages).where(eq(packages.status, "PENDING")),
    db.select({ count: count() }).from(shipments).where(eq(shipments.status, "AWAITING_REVIEW")),
    db.select({ count: count() }).from(transactions).where(eq(transactions.status, "PENDING")),
    db.select({ count: count() }).from(bankTransfers).where(eq(bankTransfers.status, "pending")),
    db.select({ count: count() }).from(furnitureOrders).where(eq(furnitureOrders.status, "PENDING")),
    db.select({ count: count() }).from(shipments).where(and(eq(shipments.status, "AWAITING_REVIEW"), isNotNull(shipments.paymentProof), ne(shipments.paymentProof, "WALLET_PAY"))),
    db.select({ count: count() }).from(payments).where(eq(payments.status, "pending")),
    // PENDING_INFO: 客戶已認領但尚未補充資訊；PENDING_REVIEW: 客戶已補充，等待管理員審核
    db.select({ count: count() }).from(packages).where(or(eq(packages.status, "PENDING_INFO"), eq(packages.status, "PENDING_REVIEW"))),
  ]);
  return {
    packages: (unclaimedPkgs[0]?.count ?? 0) + (forecastPkgs[0]?.count ?? 0),
    unclaimedPackages: unclaimedPkgs[0]?.count ?? 0,
    forecastPackages: forecastPkgs[0]?.count ?? 0,
    pendingReview: pendingReviewPkgs[0]?.count ?? 0,
    shipments: pendingShipments[0]?.count ?? 0,
    shipmentsWithProof: shipmentsWithProof[0]?.count ?? 0,
    transactions: pendingTransactions[0]?.count ?? 0,
    transfers: pendingTransfers[0]?.count ?? 0,
    furnitureOrders: pendingFurniture[0]?.count ?? 0,
    payments: pendingPayments[0]?.count ?? 0,
  };
}

// ─── Dashboard Stats ───
export async function getDashboardStats() {
  const db = await getDb();
  if (!db)
    return {
      totalUsers: 0,
      totalPackages: 0,
      totalShipments: 0,
      totalRevenue: "0",
      pendingPackages: 0,
      pendingShipments: 0,
    };
  const [
    totalUsers,
    totalPackages,
    totalShipments,
    totalRevenue,
    pendingPackages,
    pendingShipments,
  ] = await Promise.all([
    db.select({ count: count() }).from(users),
    db.select({ count: count() }).from(packages),
    db.select({ count: count() }).from(shipments),
    db
      .select({
        total: sql<string>`COALESCE(SUM(${shipments.totalCost}), 0)`,
      })
      .from(shipments)
      .where(eq(shipments.status, "DELIVERED")),
    db
      .select({ count: count() })
      .from(packages)
      .where(eq(packages.status, "PENDING")),
    db
      .select({ count: count() })
      .from(shipments)
      .where(eq(shipments.status, "PENDING_PAYMENT")),
  ]);
  return {
    totalUsers: totalUsers[0]?.count ?? 0,
    totalPackages: totalPackages[0]?.count ?? 0,
    totalShipments: totalShipments[0]?.count ?? 0,
    totalRevenue: totalRevenue[0]?.total ?? "0",
    pendingPackages: pendingPackages[0]?.count ?? 0,
    pendingShipments: pendingShipments[0]?.count ?? 0,
  };
}
