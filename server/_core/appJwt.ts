import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { ENV } from "./env";

const APP_AUDIENCE = "runpiggy-mobile";
const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

function secret(): Uint8Array {
  if (!ENV.cookieSecret) throw new Error("JWT_SECRET is not configured");
  return new TextEncoder().encode(ENV.cookieSecret);
}

export type AppAccessClaims = { userId: number; openId: string; sessionId: string; scope: string[] };

export async function createAppAccessToken(claims: AppAccessClaims): Promise<string> {
  return new SignJWT({ openId: claims.openId, sid: claims.sessionId, scope: claims.scope })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(String(claims.userId))
    .setAudience(APP_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + ACCESS_TOKEN_TTL_SECONDS)
    .sign(secret());
}

export async function verifyAppAccessToken(token: string): Promise<AppAccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"], audience: APP_AUDIENCE });
    const userId = Number(payload.sub);
    const openId = payload.openId;
    const sessionId = payload.sid;
    const scope = payload.scope;
    if (!Number.isSafeInteger(userId) || typeof openId !== "string" || typeof sessionId !== "string" || !Array.isArray(scope) || !scope.every((s) => typeof s === "string")) return null;
    return { userId, openId, sessionId, scope };
  } catch { return null; }
}

export function createRefreshToken(): { token: string; hash: string; familyId: string } {
  const token = crypto.randomBytes(48).toString("base64url");
  return { token, hash: hashRefreshToken(token), familyId: crypto.randomUUID() };
}

export function hashRefreshToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export const appJwtConfig = { audience: APP_AUDIENCE, accessTokenTtlSeconds: ACCESS_TOKEN_TTL_SECONDS, refreshTokenTtlDays: 30 } as const;
