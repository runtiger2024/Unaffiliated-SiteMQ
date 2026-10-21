import { eq, and, desc, sql, like, or, count, isNotNull, isNull, inArray } from "drizzle-orm";
import {
  users,
  InsertUser,
  notifications,
  packages,
  shipments,
  wallets,
  transactions,
  recipients,
  referralRewards,
  adminRoleAssignments,
  linePushLogs,
  comments,
  userNotes,
  noteLikes,
  commentLikes,
  userExternalIdentities,
  appRefreshTokens,
  appPushDevices,
  appOAuthHandoffs,
} from "../../drizzle/schema";
import { ENV } from "../_core/env";
import { getDb } from "./core";

// ─── Member Number ───
export async function generateMemberNo(offset = 0): Promise<string> {
  const db = await getDb();
  if (!db) return `RP${1079241 + offset}`;
  const BASE = 1079241;
  const [result] = await db
    .select({ maxNo: sql<string | null>`MAX(${users.memberNo})` })
    .from(users)
    .where(sql`${users.memberNo} ~ '^RP[0-9]+'`);
  let nextNum: number;
  if (result?.maxNo) {
    const parsed = parseInt(result.maxNo.replace(/^RP/, ""), 10);
    nextNum = (isNaN(parsed) ? BASE : parsed) + 1 + offset;
  } else {
    nextNum = BASE + offset;
  }
  return `RP${nextNum}`;
}

// ─── Upsert / Create ───
export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required");
  const db = await getDb();
  if (!db) return;
  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  (["name", "email", "loginMethod"] as const).forEach((f) => {
    const v = user[f];
    if (v === undefined) return;
    values[f] = v ?? null;
    updateSet[f] = v ?? null;
  });
  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.email && ENV.adminEmail && user.email === ENV.adminEmail) {
    values.role = "admin";
    updateSet.role = "admin";
  }
  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();

  const existing = await db
    .select({ id: users.id, memberNo: users.memberNo })
    .from(users)
    .where(eq(users.openId, user.openId))
    .limit(1);

  if (existing.length === 0) {
    let lastError: unknown;
    for (let attempt = 0; attempt < 10; attempt++) {
      const memberNo = await generateMemberNo(attempt);
      values.memberNo = memberNo;
      values.referralCode = memberNo;
      try {
        await db
          .insert(users)
          .values(values)
          .onConflictDoUpdate({ target: users.openId, set: updateSet })
          .returning({ id: users.id });
        return;
      } catch (err: any) {
        const isUniqueViolation =
          err?.cause?.code === "23505" ||
          err?.code === "23505" ||
          (err?.message ?? "").includes("unique constraint") ||
          (err?.cause?.message ?? "").includes("unique constraint");
        if (
          isUniqueViolation &&
          (err?.cause?.constraint ?? err?.constraint ?? "").includes("memberNo")
        ) {
          console.warn(
            `[upsertUser] memberNo collision on attempt ${attempt + 1} (${memberNo}), retrying...`
          );
          lastError = err;
          continue;
        }
        throw err;
      }
    }
    throw lastError;
  } else {
    await db
      .insert(users)
      .values(values)
      .onConflictDoUpdate({ target: users.openId, set: updateSet })
      .returning({ id: users.id });
  }
}

// ─── Read ───
export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return r[0] ?? null;
}

export async function getUserById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return r[0] ?? null;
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

export async function getUserByMemberNo(memberNo: string) {
  const db = await getDb();
  if (!db) return null;
  const normalized = memberNo.trim().toUpperCase();
  const r = await db
    .select()
    .from(users)
    .where(sql`UPPER(${users.memberNo}) = ${normalized}`)
    .limit(1);
  return r[0] ?? null;
}

export async function getUserByReferralCode(code: string) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(users).where(eq(users.referralCode, code)).limit(1);
  return r[0] ?? null;
}

export async function getUserByLineId(lineUserId: string) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(users).where(eq(users.lineUserId, lineUserId)).limit(1);
  return r[0] ?? null;
}

export type ExternalIdentityProvider = "google" | "apple" | "line";

export async function getUserByExternalIdentity(
  provider: ExternalIdentityProvider,
  subject: string
) {
  const db = await getDb();
  if (!db) return null;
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
  const db = await getDb();
  if (!db) throw new Error("資料庫連線失敗");
  await db
    .insert(userExternalIdentities)
    .values({
      userId: input.userId,
      provider: input.provider,
      subject: input.subject,
      emailAtVerification: input.emailAtVerification ?? null,
      emailVerified: input.emailVerified ?? false,
      lastUsedAt: new Date(),
    })
    .onConflictDoNothing();
  const owner = await getUserByExternalIdentity(input.provider, input.subject);
  if (!owner || owner.id !== input.userId) {
    throw new Error("外部登入身分已綁定至其他會員");
  }
}

export async function touchUserExternalIdentity(provider: ExternalIdentityProvider, subject: string) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(userExternalIdentities)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(userExternalIdentities.provider, provider), eq(userExternalIdentities.subject, subject)));
}

// ─── Update ───
export async function updateUserProfile(userId: number, data: Partial<InsertUser>) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(users)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

// ─── List / Search ───
export async function listUsers(opts: {
  page: number;
  limit: number;
  search?: string;
  hasLine?: boolean;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const offset = (opts.page - 1) * opts.limit;
  const conds: any[] = [];
  if (opts.search) {
    conds.push(
      or(
        like(users.name, `%${opts.search}%`),
        like(users.email, `%${opts.search}%`),
        like(users.piggyId, `%${opts.search}%`),
        like(users.memberNo, `%${opts.search}%`)
      )
    );
  }
  if (opts.hasLine === true) {
    conds.push(isNotNull(users.lineUserId));
  } else if (opts.hasLine === false) {
    conds.push(isNull(users.lineUserId));
  }
  const cond = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db
      .select()
      .from(users)
      .where(cond)
      .orderBy(desc(users.createdAt))
      .limit(opts.limit)
      .offset(offset),
    db.select({ count: count() }).from(users).where(cond),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function searchUserByKeyword(keyword: string) {
  const db = await getDb();
  if (!db) return [];
  const normalized = keyword.trim();
  if (!normalized) return [];
  const upper = normalized.toUpperCase();
  const likeUpper = "%" + upper + "%";
  const r = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      memberNo: users.memberNo,
      lineUserId: users.lineUserId,
    })
    .from(users)
    .where(
      or(
        sql`UPPER(${users.memberNo}) = ${upper}`,
        sql`UPPER(${users.email}) LIKE ${likeUpper}`,
        sql`UPPER(${users.name}) LIKE ${likeUpper}`
      )
    )
    .limit(10);
  return r;
}

// ─── LINE ───
export async function linkLineAccount(
  userId: number,
  data: { lineUserId: string; lineDisplayName?: string; linePictureUrl?: string }
) {
  const db = await getDb();
  if (!db) return;
  const existing = await getUserByLineId(data.lineUserId);
  if (existing && existing.id !== userId) {
    throw new Error("此 LINE 帳號已綁定至其他會員，請聯繫客服協助處理");
  }
  await db
    .update(users)
    .set({ ...data, lineLinkedAt: new Date(), updatedAt: new Date() })
    .where(eq(users.id, userId));
}

export async function unlinkLineAccount(userId: number) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(users)
    .set({
      lineUserId: null,
      lineDisplayName: null,
      linePictureUrl: null,
      lineLinkedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
}

export async function getLineLinkedUsers() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({
      id: users.id,
      name: users.name,
      lineUserId: users.lineUserId,
      lineDisplayName: users.lineDisplayName,
      level: users.level,
    })
    .from(users)
    .where(and(sql`${users.lineUserId} IS NOT NULL`, eq(users.isActive, true)));
}

export async function getAdminUsersWithLine(): Promise<
  Array<{ id: number; name: string | null; lineUserId: string }>
> {
  const db = await getDb();
  if (!db) return [];
  const result = await db
    .select({ id: users.id, name: users.name, lineUserId: users.lineUserId })
    .from(users)
    .where(eq(users.role, "admin"));
  return result.filter((u: any) => u.lineUserId) as Array<{
    id: number;
    name: string | null;
    lineUserId: string;
  }>;
}

// ─── Referral Network ───
export async function getUserReferrerInfo(userId: number) {
  const db = await getDb();
  if (!db) return null;
  const [user] = await db
    .select({ referrerId: users.referrerId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user?.referrerId) return null;
  const [referrer] = await db
    .select({ id: users.id, name: users.name, memberNo: users.memberNo, email: users.email })
    .from(users)
    .where(eq(users.id, user.referrerId))
    .limit(1);
  return referrer ?? null;
}

export async function getReferredByUser(referrerId: number, limit = 100) {
  const db = await getDb();
  if (!db) return [];
  const safeLimit = Math.max(1, Math.min(Math.floor(limit), 100));
  return db
    .select({
      id: users.id,
      name: users.name,
      memberNo: users.memberNo,
      email: users.email,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.referrerId, referrerId))
    .orderBy(desc(users.createdAt))
    .limit(safeLimit);
}

// ─── Delete ───
export async function deleteUserById(userId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("資料庫連線失敗");

  await db.transaction(async (tx) => {
    // 原生 App 的 refresh token、推播裝置與 OAuth handoff 都不能在會員刪除後
    // 繼續指向已不存在的 user，否則可能造成 token refresh 或重新綁定異常。
    await tx.delete(appRefreshTokens).where(eq(appRefreshTokens.userId, userId));
    await tx.delete(appPushDevices).where(eq(appPushDevices.userId, userId));
    await tx.delete(appOAuthHandoffs).where(or(
      eq(appOAuthHandoffs.userId, userId),
      eq(appOAuthHandoffs.initiatorUserId, userId),
    ));
    await tx.delete(userExternalIdentities).where(eq(userExternalIdentities.userId, userId));
    await tx.delete(commentLikes).where(eq(commentLikes.userId, userId));
    await tx.delete(noteLikes).where(eq(noteLikes.userId, userId));
    await tx.delete(comments).where(eq(comments.userId, userId));
    await tx.delete(userNotes).where(eq(userNotes.userId, userId));
    await tx.delete(notifications).where(eq(notifications.userId, userId));
    await tx.delete(recipients).where(eq(recipients.userId, userId));
    await tx.delete(referralRewards).where(eq(referralRewards.referrerId, userId));
    await tx.delete(adminRoleAssignments).where(eq(adminRoleAssignments.userId, userId));
    await tx.delete(linePushLogs).where(eq(linePushLogs.userId, userId));
    await tx.update(packages).set({ userId: 0 }).where(eq(packages.userId, userId));
    await tx.update(shipments).set({ userId: 0 }).where(eq(shipments.userId, userId));
    const wallet = await tx
      .select({ id: wallets.id })
      .from(wallets)
      .where(eq(wallets.userId, userId))
      .limit(1);
    if (wallet.length > 0) {
      await tx.delete(transactions).where(eq(transactions.walletId, wallet[0].id));
      await tx.delete(wallets).where(eq(wallets.id, wallet[0].id));
    }
    await tx.delete(users).where(eq(users.id, userId));
  });
}

// ─── Export ───
export async function exportUserDataAsCsv(userId: number): Promise<{
  shipmentsCsv: string;
  transactionsCsv: string;
  userName: string;
  userEmail: string;
}> {
  const db = await getDb();
  const user = await getUserById(userId);
  const userName = user?.name ?? "";
  const userEmail = user?.email ?? "";
  if (!db) return { shipmentsCsv: "", transactionsCsv: "", userName, userEmail };

  const userShipments = await db
    .select()
    .from(shipments)
    .where(eq(shipments.userId, userId))
    .orderBy(desc(shipments.createdAt));
  const wallet = await db
    .select({ id: wallets.id })
    .from(wallets)
    .where(eq(wallets.userId, userId))
    .limit(1);
  let userTransactions: any[] = [];
  if (wallet.length > 0) {
    userTransactions = await db
      .select()
      .from(transactions)
      .where(eq(transactions.walletId, wallet[0].id))
      .orderBy(desc(transactions.createdAt));
  }

  const shipmentHeaders = [
    "集運單編號",
    "狀態",
    "收件人",
    "包裹數量",
    "總費用(NT$)",
    "付款方式",
    "建立時間",
  ];
  const shipmentRows = userShipments.map((s: any) => [
    s.shipmentNo ?? "",
    s.status ?? "",
    s.recipientName ?? "",
    String(s.packageCount ?? 0),
    String(s.totalCost ?? 0),
    s.paymentMethod ?? "",
    s.createdAt ? new Date(s.createdAt).toLocaleString("zh-TW") : "",
  ]);
  const shipmentsCsv = [shipmentHeaders, ...shipmentRows]
    .map((row: string[]) =>
      row.map((cell: string) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");

  const txHeaders = ["交易類型", "金額(NT$)", "積分變動", "說明", "狀態", "建立時間"];
  const txRows = userTransactions.map((t: any) => [
    t.type ?? "",
    String(t.amount ?? 0),
    String(t.pointsChange ?? 0),
    t.description ?? "",
    t.status ?? "",
    t.createdAt ? new Date(t.createdAt).toLocaleString("zh-TW") : "",
  ]);
  const transactionsCsv = [txHeaders, ...txRows]
    .map((row: string[]) =>
      row.map((cell: string) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");

  return { shipmentsCsv, transactionsCsv, userName, userEmail };
}
