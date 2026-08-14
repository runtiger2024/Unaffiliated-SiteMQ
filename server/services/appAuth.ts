import crypto from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { appRefreshTokens, users } from "../../drizzle/schema";
import { getDb } from "../db";
import { appJwtConfig, createAppAccessToken, createRefreshToken, hashRefreshToken } from "../_core/appJwt";
import type { User } from "../../drizzle/schema";

const refreshExpiry = () => new Date(Date.now() + appJwtConfig.refreshTokenTtlDays * 24 * 60 * 60 * 1000);

export async function issueAppTokens(user: User, deviceName?: string) {
  const db = await getDb();
  if (!db) throw new Error("資料庫連線失敗");
  const refresh = createRefreshToken();
  await db.insert(appRefreshTokens).values({ userId: user.id, tokenHash: refresh.hash, familyId: refresh.familyId, deviceName: deviceName?.slice(0, 128), expiresAt: refreshExpiry() });
  const accessToken = await createAppAccessToken({ userId: user.id, openId: user.openId, sessionId: refresh.familyId, scope: user.role === "admin" ? ["user", "admin"] : ["user"] });
  return { tokenType: "Bearer" as const, accessToken, expiresIn: appJwtConfig.accessTokenTtlSeconds, refreshToken: refresh.token };
}

export async function rotateAppRefreshToken(refreshToken: string, deviceName?: string) {
  const db = await getDb();
  if (!db) throw new Error("資料庫連線失敗");
  const hash = hashRefreshToken(refreshToken);
  const [session] = await db.select().from(appRefreshTokens).where(and(eq(appRefreshTokens.tokenHash, hash), isNull(appRefreshTokens.revokedAt), gt(appRefreshTokens.expiresAt, new Date()))).limit(1);
  if (!session) return null;
  const [user] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
  if (!user || !user.isActive) return null;
  const next = createRefreshToken();
  await db.transaction(async (tx) => {
    await tx.update(appRefreshTokens).set({ revokedAt: new Date(), lastUsedAt: new Date() }).where(eq(appRefreshTokens.id, session.id));
    await tx.insert(appRefreshTokens).values({ userId: user.id, tokenHash: next.hash, familyId: session.familyId, deviceName: deviceName?.slice(0, 128) ?? session.deviceName, expiresAt: refreshExpiry() });
  });
  const accessToken = await createAppAccessToken({ userId: user.id, openId: user.openId, sessionId: session.familyId, scope: user.role === "admin" ? ["user", "admin"] : ["user"] });
  return { tokenType: "Bearer" as const, accessToken, expiresIn: appJwtConfig.accessTokenTtlSeconds, refreshToken: next.token };
}

export async function revokeAppRefreshToken(refreshToken: string) {
  const db = await getDb();
  if (!db) throw new Error("資料庫連線失敗");
  await db.update(appRefreshTokens).set({ revokedAt: new Date() }).where(and(eq(appRefreshTokens.tokenHash, hashRefreshToken(refreshToken)), isNull(appRefreshTokens.revokedAt)));
}

export async function listAppSessions(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("資料庫連線失敗");
  return db.select({ id: appRefreshTokens.id, deviceName: appRefreshTokens.deviceName, lastUsedAt: appRefreshTokens.lastUsedAt, createdAt: appRefreshTokens.createdAt, expiresAt: appRefreshTokens.expiresAt }).from(appRefreshTokens).where(and(eq(appRefreshTokens.userId, userId), isNull(appRefreshTokens.revokedAt))).orderBy(appRefreshTokens.lastUsedAt);
}

export async function revokeAppSession(userId: number, sessionId: number) {
  const db = await getDb();
  if (!db) throw new Error("資料庫連線失敗");
  await db.update(appRefreshTokens).set({ revokedAt: new Date() }).where(and(eq(appRefreshTokens.id, sessionId), eq(appRefreshTokens.userId, userId), isNull(appRefreshTokens.revokedAt)));
}
