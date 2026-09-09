import crypto from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { appOAuthHandoffs, users } from "../../drizzle/schema";
import { getDb } from "../db";
import { getUserPermissions } from "../db/system";
import { issueAppTokens } from "./appAuth";

// LINE 可能開啟 App、要求帳號確認或改用另一台裝置掃描 QR code；
// 保留 10 分鐘仍可防止 state 長期有效，並避免合法流程在回呼前過早失效。
const TTL_MS = 10 * 60 * 1000;
const hash = (value: string) => crypto.createHash("sha256").update(value).digest("hex");

function ensureAllowedRedirectUri(provider: string, redirectUri: string) {
  const customSchemeAllowed = /^(piggy|piggy-admin|runpiggy-client|com\.runpiggy\.client):\/\/auth\/complete$/;
  const lineUniversalLinkAllowed = redirectUri === "https://run-piggy.com/line-auth/complete";
  if (!customSchemeAllowed.test(redirectUri) && !(provider === "line" && lineUniversalLinkAllowed)) {
    throw new Error("不支援的 App 回調網址");
  }
}

export type AppOAuthIntent = "login" | "bind_line";
export type AppOAuthProvider = "line" | "apple" | "google";

export async function createAppOAuthState(input: {
  provider: AppOAuthProvider;
  redirectUri: string;
  deviceName?: string;
  refCode?: string;
  intent?: AppOAuthIntent;
  initiatorUserId?: number;
  oauthVerifier?: string;
  oauthNonce?: string;
}) {
  if (input.intent === "bind_line" && (!input.initiatorUserId || input.provider !== "line")) {
    throw new Error("LINE 綁定狀態無效");
  }
  ensureAllowedRedirectUri(input.provider, input.redirectUri);
  const db = await getDb();
  if (!db) throw new Error("資料庫連線失敗");
  const state = crypto.randomBytes(32).toString("base64url");
  await db.insert(appOAuthHandoffs).values({
    provider: input.provider,
    stateHash: hash(state),
    redirectUri: input.redirectUri,
    deviceName: input.deviceName?.slice(0, 128),
    refCode: input.refCode?.slice(0, 32),
    intent: input.intent ?? "login",
    initiatorUserId: input.initiatorUserId,
    oauthVerifier: input.oauthVerifier,
    oauthNonce: input.oauthNonce,
    expiresAt: new Date(Date.now() + TTL_MS),
  });
  return state;
}

export async function createGoogleAppOAuthState(input: { redirectUri: string; deviceName?: string }) {
  const codeVerifier = crypto.randomBytes(64).toString("base64url");
  const nonce = crypto.randomBytes(32).toString("base64url");
  const state = await createAppOAuthState({
    provider: "google",
    redirectUri: input.redirectUri,
    deviceName: input.deviceName,
    oauthVerifier: codeVerifier,
    oauthNonce: nonce,
  });
  return { state, codeVerifier, nonce };
}

export async function getAppOAuthState(state: string) {
  const db = await getDb();
  if (!db) throw new Error("資料庫連線失敗");
  const [handoff] = await db.select().from(appOAuthHandoffs).where(and(
    eq(appOAuthHandoffs.stateHash, hash(state)),
    gt(appOAuthHandoffs.expiresAt, new Date()),
    isNull(appOAuthHandoffs.codeHash),
  )).limit(1);
  return handoff ?? null;
}

export async function completeAppOAuthState(input: { provider: AppOAuthProvider; state: string; userId: number }) {
  const db = await getDb();
  if (!db) throw new Error("資料庫連線失敗");
  const stateHash = hash(input.state);
  const [handoff] = await db.select().from(appOAuthHandoffs).where(and(
    eq(appOAuthHandoffs.provider, input.provider),
    eq(appOAuthHandoffs.stateHash, stateHash),
    gt(appOAuthHandoffs.expiresAt, new Date()),
    isNull(appOAuthHandoffs.codeHash),
  )).limit(1);
  if (!handoff) throw new Error("登入狀態無效或已過期");
  const code = crypto.randomBytes(32).toString("base64url");
  await db.update(appOAuthHandoffs).set({ userId: input.userId, codeHash: hash(code) }).where(eq(appOAuthHandoffs.id, handoff.id));
  return { code, redirectUri: handoff.redirectUri };
}

export async function exchangeAppOAuthCode(input: { provider: AppOAuthProvider; code: string; deviceName?: string; requireAdmin?: boolean }) {
  const db = await getDb();
  if (!db) throw new Error("資料庫連線失敗");
  const codeHash = hash(input.code);
  const [handoff] = await db.select().from(appOAuthHandoffs).where(and(
    eq(appOAuthHandoffs.provider, input.provider),
    eq(appOAuthHandoffs.codeHash, codeHash),
    gt(appOAuthHandoffs.expiresAt, new Date()),
    isNull(appOAuthHandoffs.consumedAt),
  )).limit(1);
  if (!handoff?.userId) throw new Error("登入交換碼無效或已使用");
  await db.update(appOAuthHandoffs).set({ consumedAt: new Date() }).where(and(eq(appOAuthHandoffs.id, handoff.id), isNull(appOAuthHandoffs.consumedAt)));
  const [user] = await db.select().from(users).where(eq(users.id, handoff.userId)).limit(1);
  if (!user?.isActive) throw new Error("帳號無法使用");
  if (input.requireAdmin && user.role !== "admin") {
    const permissions = await getUserPermissions(user.id);
    if (permissions.length === 0) throw new Error("此 LINE 帳號未具備管理端權限");
  }
  return {
    appTokens: await issueAppTokens(user, input.deviceName ?? handoff.deviceName ?? undefined),
    // 發票 Email 只要求已儲存即可；產品規則不要求使用者每次登入或另行驗證 Email。
    needsEmail: !user.email?.trim(),
    needsLineBinding: !user.lineUserId,
  };
}
