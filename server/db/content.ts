import { eq, and, desc, asc, sql, like, or, count, notInArray } from "drizzle-orm";
import {
  news,
  faqs,
  staticContents,
  userNotes,
  noteLikes,
  comments,
  commentLikes,
  furnitureOrders,
  recipients,
  notifications,
  users,
  userBlocks,
  contentReports,
} from "../../drizzle/schema";
import { getDb } from "./core";
import { resolveNotificationLink } from "../services/notificationLinks";

// ─── News ───
export async function listPublishedNews(opts?: { page?: number; limit?: number }) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const page = opts?.page ?? 1,
    limit = opts?.limit ?? 20;
  const [data, tot] = await Promise.all([
    db
      .select()
      .from(news)
      .where(eq(news.isPublished, true))
      .orderBy(desc(news.isImportant), desc(news.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ count: count() }).from(news).where(eq(news.isPublished, true)),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function listAllNews(opts: { page: number; limit: number }) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const [data, tot] = await Promise.all([
    db
      .select()
      .from(news)
      .orderBy(desc(news.createdAt))
      .limit(opts.limit)
      .offset((opts.page - 1) * opts.limit),
    db.select({ count: count() }).from(news),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function getNewsById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(news).where(eq(news.id, id)).limit(1);
  return r[0] ?? null;
}

export async function createNews(data: any) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db.insert(news).values(data).returning({ id: news.id });
  return row.id;
}

export async function updateNews(id: number, data: any) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(news)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(news.id, id));
}

export async function deleteNews(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(news).where(eq(news.id, id));
}

// ─── FAQs ───
export async function listActiveFaqs() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(faqs)
    .where(eq(faqs.isActive, true))
    .orderBy(asc(faqs.order));
}

export async function listAllFaqs() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(faqs).orderBy(asc(faqs.order));
}

export async function upsertFaq(data: any) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  if (data.id) {
    await db
      .update(faqs)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(faqs.id, data.id));
    return data.id;
  }
  const [row] = await db.insert(faqs).values(data).returning({ id: faqs.id });
  return row.id;
}

export async function deleteFaq(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(faqs).where(eq(faqs.id, id));
}

// ─── Static Content ───
export async function getStaticContent(key: string) {
  const db = await getDb();
  if (!db) return null;
  const r = await db
    .select()
    .from(staticContents)
    .where(eq(staticContents.key, key))
    .limit(1);
  return r[0] ?? null;
}

export async function upsertStaticContent(key: string, title: string, content: string) {
  const db = await getDb();
  if (!db) return;
  await db
    .insert(staticContents)
    .values({ key, title, content })
    .onConflictDoUpdate({
      target: staticContents.key,
      set: { title, content, updatedAt: new Date() },
    });
}

// ─── User Notes ───
export async function listAllNotes(opts?: {
  page?: number;
  limit?: number;
  search?: string;
  isPublished?: boolean;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const page = opts?.page ?? 1,
    limit = opts?.limit ?? 20;
  const conds: any[] = [];
  if (opts?.search) conds.push(like(userNotes.title, `%${opts.search}%`));
  if (opts?.isPublished !== undefined)
    conds.push(eq(userNotes.isPublished, opts.isPublished));
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db
      .select()
      .from(userNotes)
      .where(where)
      .orderBy(desc(userNotes.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ count: count() }).from(userNotes).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function deleteNote(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(userNotes).where(eq(userNotes.id, id));
}

export async function listPublishedNotes(opts?: {
  page?: number;
  limit?: number;
  category?: string;
  excludedUserIds?: number[];
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const page = opts?.page ?? 1,
    limit = opts?.limit ?? 20;
  const conds = [eq(userNotes.isPublished, true)];
  if (opts?.category) conds.push(eq(userNotes.category, opts.category));
  if (opts?.excludedUserIds?.length) conds.push(notInArray(userNotes.userId, opts.excludedUserIds));
  const [data, tot] = await Promise.all([
    db
      .select()
      .from(userNotes)
      .where(and(...conds))
      .orderBy(desc(userNotes.isFeatured), desc(userNotes.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ count: count() }).from(userNotes).where(and(...conds)),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function getNoteById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(userNotes).where(eq(userNotes.id, id)).limit(1);
  return r[0] ?? null;
}

export async function createNote(data: any) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db.insert(userNotes).values(data).returning({ id: userNotes.id });
  return row.id;
}

export async function updateNote(id: number, data: any) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(userNotes)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(userNotes.id, id));
}

export async function toggleNoteLike(noteId: number, userId: number) {
  const db = await getDb();
  if (!db) return false;
  const existing = await db
    .select()
    .from(noteLikes)
    .where(and(eq(noteLikes.noteId, noteId), eq(noteLikes.userId, userId)))
    .limit(1);
  if (existing[0]) {
    await db.delete(noteLikes).where(eq(noteLikes.id, existing[0].id));
    await db
      .update(userNotes)
      .set({ likeCount: sql`${userNotes.likeCount} - 1` })
      .where(eq(userNotes.id, noteId));
    return false;
  }
  await db.insert(noteLikes).values({ noteId, userId });
  await db
    .update(userNotes)
    .set({ likeCount: sql`${userNotes.likeCount} + 1` })
    .where(eq(userNotes.id, noteId));
  return true;
}

export async function getUserNoteLikes(userId: number) {
  const db = await getDb();
  if (!db) return [];
  const r = await db
    .select({ noteId: noteLikes.noteId })
    .from(noteLikes)
    .where(eq(noteLikes.userId, userId));
  return r.map((x) => x.noteId);
}

// ─── Comments ───
export async function listComments(opts: { noteId?: number; newsId?: number; excludedUserIds?: number[] }) {
  const db = await getDb();
  if (!db) return [];
  const conds: any[] = [];
  if (opts.noteId) conds.push(eq(comments.noteId, opts.noteId));
  if (opts.newsId) conds.push(eq(comments.newsId, opts.newsId));
  conds.push(eq(comments.isHidden, false));
  if (opts.excludedUserIds?.length) conds.push(notInArray(comments.userId, opts.excludedUserIds));
  if (conds.length === 0) return [];
  return db
    .select()
    .from(comments)
    .where(and(...conds))
    .orderBy(asc(comments.createdAt));
}

export async function createComment(data: any) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db.insert(comments).values(data).returning({
    id: comments.id,
    content: comments.content,
    userId: comments.userId,
    noteId: comments.noteId,
    newsId: comments.newsId,
    parentId: comments.parentId,
    likeCount: comments.likeCount,
    createdAt: comments.createdAt,
  });
  return row;
}

export async function deleteComment(id: number, userId: number) {
  const db = await getDb();
  if (!db) return;
  await db
    .delete(comments)
    .where(and(eq(comments.id, id), eq(comments.userId, userId)));
}

export async function getCommentById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(comments).where(eq(comments.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function listBlockedUserIds(userId: number) {
  const db = await getDb();
  if (!db) return [];
  const rows = await db.select({ blockedUserId: userBlocks.blockedUserId }).from(userBlocks).where(eq(userBlocks.userId, userId));
  return rows.map((row) => row.blockedUserId);
}

export async function blockUser(userId: number, blockedUserId: number) {
  if (userId === blockedUserId) throw new Error("不能封鎖自己");
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.insert(userBlocks).values({ userId, blockedUserId }).onConflictDoNothing();
}

export async function unblockUser(userId: number, blockedUserId: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(userBlocks).where(and(eq(userBlocks.userId, userId), eq(userBlocks.blockedUserId, blockedUserId)));
}

export async function createContentReport(data: { reporterId: number; targetType: "note" | "comment"; targetId: number; reason: string; details?: string }) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db.insert(contentReports).values(data).onConflictDoNothing().returning({ id: contentReports.id });
  if (row) return row.id;
  const existing = await db.select({ id: contentReports.id }).from(contentReports).where(and(eq(contentReports.reporterId, data.reporterId), eq(contentReports.targetType, data.targetType), eq(contentReports.targetId, data.targetId))).limit(1);
  return existing[0]?.id ?? 0;
}

export async function listContentReports(opts: { page?: number; limit?: number; status?: string } = {}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const page = opts.page ?? 1, limit = opts.limit ?? 30;
  const where = opts.status ? eq(contentReports.status, opts.status) : undefined;
  const [data, totalRows] = await Promise.all([
    db.select().from(contentReports).where(where).orderBy(asc(contentReports.status), desc(contentReports.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ count: count() }).from(contentReports).where(where),
  ]);
  return { data, total: totalRows[0]?.count ?? 0 };
}

export async function resolveContentReport(input: { id: number; reviewedBy: number; action: "remove" | "dismiss"; resolutionNote?: string }) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const rows = await db.select().from(contentReports).where(eq(contentReports.id, input.id)).limit(1);
  const report = rows[0];
  if (!report) throw new Error("檢舉不存在");
  if (report.status !== "pending") throw new Error("此檢舉已處理");
  if (input.action === "remove") {
    if (report.targetType === "note") await db.update(userNotes).set({ isPublished: false, updatedAt: new Date() }).where(eq(userNotes.id, report.targetId));
    else await db.update(comments).set({ isHidden: true, moderationReason: input.resolutionNote ?? "違反社群規範", updatedAt: new Date() }).where(eq(comments.id, report.targetId));
  }
  await db.update(contentReports).set({ status: input.action === "remove" ? "resolved" : "dismissed", reviewedBy: input.reviewedBy, reviewedAt: new Date(), resolutionNote: input.resolutionNote ?? null }).where(eq(contentReports.id, input.id));
  return report;
}

// ─── Furniture Orders ───
export async function createFurnitureOrder(data: any) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db
    .insert(furnitureOrders)
    .values(data)
    .returning({ id: furnitureOrders.id });
  return row.id;
}

export async function listFurnitureOrdersByUser(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(furnitureOrders)
    .where(eq(furnitureOrders.userId, userId))
    .orderBy(desc(furnitureOrders.createdAt));
}

export async function listAllFurnitureOrders(opts: {
  page: number;
  limit: number;
  status?: string;
  search?: string;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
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
    db
      .select({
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
    db
      .select({ count: count() })
      .from(furnitureOrders)
      .leftJoin(users, eq(furnitureOrders.userId, users.id))
      .where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function getFurnitureOrderById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const [row] = await db
    .select({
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
  const db = await getDb();
  if (!db) return;
  await db
    .update(furnitureOrders)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(furnitureOrders.id, id));
}

// ─── Recipients ───
export async function listRecipientsByUser(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(recipients)
    .where(eq(recipients.userId, userId))
    .orderBy(desc(recipients.createdAt));
}

export async function createRecipient(data: any) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  if (data.isDefault)
    await db
      .update(recipients)
      .set({ isDefault: false })
      .where(eq(recipients.userId, data.userId));
  const [row] = await db.insert(recipients).values(data).returning({ id: recipients.id });
  return row.id;
}

export async function updateRecipient(id: number, userId: number, data: any) {
  const db = await getDb();
  if (!db) return;
  if (data.isDefault)
    await db
      .update(recipients)
      .set({ isDefault: false })
      .where(eq(recipients.userId, userId));
  await db
    .update(recipients)
    .set({ ...data, updatedAt: new Date() })
    .where(and(eq(recipients.id, id), eq(recipients.userId, userId)));
}

export async function deleteRecipient(id: number, userId: number) {
  const db = await getDb();
  if (!db) return;
  await db
    .delete(recipients)
    .where(and(eq(recipients.id, id), eq(recipients.userId, userId)));
}

// ─── Notifications ───
export async function listNotifications(
  userId: number,
  opts?: { page?: number; limit?: number }
) {
  const db = await getDb();
  if (!db) return { data: [], total: 0, unread: 0 };
  const page = opts?.page ?? 1,
    limit = opts?.limit ?? 20;
  const [data, tot, unr] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ count: count() }).from(notifications).where(eq(notifications.userId, userId)),
    db
      .select({ count: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false))),
  ]);
  return { data, total: tot[0]?.count ?? 0, unread: unr[0]?.count ?? 0 };
}

export async function createNotification(data: {
  userId: number;
  title: string;
  message: string;
  type: string;
  link?: string;
}) {
  const db = await getDb();
  if (!db) return;
  await db.insert(notifications).values({
    ...data,
    link: resolveNotificationLink(data.type, data.link),
  });
}

export async function markNotificationRead(id: number, userId: number) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
}

export async function markAllNotificationsRead(userId: number) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)));
}
