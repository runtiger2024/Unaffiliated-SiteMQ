import crypto from "node:crypto";
import type { Request, Response } from "express";
import { parse as parseCookie } from "cookie";
import { and, eq, gt, isNull } from "drizzle-orm";
import { appOAuthHandoffs } from "../../drizzle/schema";
import { ALL_PERMISSIONS } from "../../shared/permissions";
import { COOKIE_NAME, ONE_YEAR_MS } from "../../shared/const";
import { getDb, getSettingByKey, getUserByExternalIdentity, getUserByLineId, getUserPermissions } from "../db";
import { ENV } from "../_core/env";
import { sdk } from "../_core/sdk";
import { getSessionCookieOptions } from "../_core/cookies";
import { managementLanding } from "./managementPasswordLogin";
import { exchangeLineTokenWithSingleTransportRetry } from "./lineOAuthTransport";

export const ADMIN_LINE_ORIGIN = "https://run-piggy.com";
export const ADMIN_LINE_CALLBACK = `${ADMIN_LINE_ORIGIN}/api/line/callback`;
export const ADMIN_LINE_STATE_PREFIX = "admin_";
export const ADMIN_LINE_NONCE_COOKIE = "__Host-piggy_admin_line_nonce";
const TTL_MS = 10 * 60 * 1000;
const INTENT = "admin_web_login";
const NONCE_OPTIONS = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/" };
const sha256 = (value: string) => crypto.createHash("sha256").update(value).digest("hex");
const scalar = (value: unknown): string | undefined => typeof value === "string" ? value : undefined;

function sign(payload: string) {
  if (!ENV.cookieSecret) throw new Error("Admin LINE signing unavailable");
  return crypto.createHmac("sha256", ENV.cookieSecret).update(`admin-line-state-v1:${payload}`).digest();
}

/** Host is never derived from state, Origin, Referer, or X-Forwarded-Host. Render terminates TLS. */
function trustedRequest(req: Request, start = false) {
  if (req.get("host") !== "run-piggy.com") return false;
  if (!req.secure && req.get("x-forwarded-proto") !== "https") return false;
  const origin = req.get("origin");
  if (origin && origin !== ADMIN_LINE_ORIGIN) return false;
  if (start) {
    const site = req.get("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") return false;
    const referer = req.get("referer");
    if (referer) {
      try { if (new URL(referer).origin !== ADMIN_LINE_ORIGIN) return false; }
      catch { return false; }
    }
  }
  return true;
}

function nonceCookie(req: Request) {
  // Reject duplicate nonce cookies rather than selecting an ambiguous binding.
  const entries = (req.headers.cookie ?? "").split(";").filter(part => part.trim().startsWith(`${ADMIN_LINE_NONCE_COOKIE}=`));
  if (entries.length !== 1) return undefined;
  return parseCookie(entries[0].trim())[ADMIN_LINE_NONCE_COOKIE];
}

/** Keep malformed/missing state in the admin error path while an admin nonce is pending. */
export function isAdminLineCallback(req: Request) {
  const states = Array.isArray(req.query.state) ? req.query.state : [req.query.state];
  return states.some(state => typeof state === "string" && state.startsWith(ADMIN_LINE_STATE_PREFIX)) ||
    (req.headers.cookie ?? "").split(";").some(part => part.trim().startsWith(`${ADMIN_LINE_NONCE_COOKIE}=`));
}

function preventCaching(res: Response) {
  res.set({ "Cache-Control": "no-store, private", Pragma: "no-cache", "Referrer-Policy": "no-referrer" });
}

function fail(res: Response, error: string) {
  // Only server-selected enum-like codes, never provider descriptions or a client URL.
  return res.redirect(`/admin?line_error=${encodeURIComponent(error)}`);
}

/** Separate namespace in the existing table; no change to native/public handoff contracts. */
async function recordState(state: string, expiresAt: Date) {
  const db = await getDb();
  if (!db) throw new Error("Admin LINE persistence unavailable");
  await db.insert(appOAuthHandoffs).values({
    provider: "line", stateHash: sha256(state), intent: INTENT, redirectUri: "/admin", expiresAt,
    // Reserve codeHash: generic native get/complete require NULL, and no exchange code is issued.
    codeHash: crypto.randomBytes(32).toString("hex"),
  });
}

async function consumeState(state: string, now: Date) {
  const db = await getDb();
  if (!db) throw new Error("Admin LINE persistence unavailable");
  // One UPDATE ... RETURNING, not a racy read-then-write. Consume even cancellation/failure.
  const rows = await db.update(appOAuthHandoffs).set({ consumedAt: now }).where(and(
    eq(appOAuthHandoffs.stateHash, sha256(state)),
    eq(appOAuthHandoffs.provider, "line"),
    eq(appOAuthHandoffs.intent, INTENT),
    eq(appOAuthHandoffs.redirectUri, "/admin"),
    gt(appOAuthHandoffs.expiresAt, now),
    isNull(appOAuthHandoffs.consumedAt),
  )).returning({ id: appOAuthHandoffs.id });
  return rows.length === 1;
}

type StatePayload = { v: 1; flow: "admin_line"; transaction: string; nonceHash: string; expiresAt: number };
function validateState(state: string | undefined, nonce: string | undefined, now: number): string | null {
  if (!state || state.length > 1024 || !state.startsWith(ADMIN_LINE_STATE_PREFIX)) return "invalid_state";
  const parts = state.slice(ADMIN_LINE_STATE_PREFIX.length).split(".");
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[1])) return "invalid_state";
  const signature = Buffer.from(parts[1], "base64url");
  const expected = sign(parts[0]);
  if (signature.length !== expected.length || !crypto.timingSafeEqual(signature, expected)) return "invalid_state";
  let payload: StatePayload;
  try { payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); }
  catch { return "invalid_state"; }
  if (!payload || payload.v !== 1 || payload.flow !== "admin_line" ||
      typeof payload.transaction !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(payload.transaction) ||
      typeof payload.nonceHash !== "string" || !/^[a-f0-9]{64}$/.test(payload.nonceHash) ||
      !Number.isSafeInteger(payload.expiresAt) || payload.expiresAt > now + TTL_MS) return "invalid_state";
  if (payload.expiresAt <= now) return "state_expired";
  if (!nonce || !/^[A-Za-z0-9_-]{43}$/.test(nonce)) return "missing_nonce";
  if (!crypto.timingSafeEqual(Buffer.from(payload.nonceHash, "hex"), Buffer.from(sha256(nonce), "hex"))) return "invalid_state";
  return null;
}

export async function adminLineStartHandler(req: Request, res: Response) {
  preventCaching(res);
  if (!trustedRequest(req, true)) return fail(res, "untrusted_origin");
  // Start accepts no return URL, origin, or other client-controlled OAuth parameters.
  if (Object.keys(req.query).length) return fail(res, "invalid_request");
  try {
    const channelId = await getSettingByKey("line_channel_id");
    const channelSecret = await getSettingByKey("line_channel_secret");
    if (!channelId?.value || !channelSecret?.value) return fail(res, "not_configured");
    const nonce = crypto.randomBytes(32).toString("base64url");
    const expiresAt = Date.now() + TTL_MS;
    const payload: StatePayload = { v: 1, flow: "admin_line", transaction: crypto.randomBytes(32).toString("base64url"), nonceHash: sha256(nonce), expiresAt };
    const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const state = `${ADMIN_LINE_STATE_PREFIX}${encoded}.${sign(encoded).toString("base64url")}`;
    await recordState(state, new Date(expiresAt));
    res.cookie(ADMIN_LINE_NONCE_COOKIE, nonce, { ...NONCE_OPTIONS, maxAge: TTL_MS });
    const authorize = new URL("https://access.line.me/oauth2/v2.1/authorize");
    authorize.search = new URLSearchParams({ response_type: "code", client_id: String(channelId.value), redirect_uri: ADMIN_LINE_CALLBACK, state, scope: "profile", disable_auto_login: "true" }).toString();
    return res.redirect(authorize.toString());
  } catch {
    // Do not log codes, signed state, cookies, provider responses, or tokens.
    return fail(res, "unavailable");
  }
}

export async function adminLineCallbackHandler(req: Request, res: Response) {
  preventCaching(res);
  if (!trustedRequest(req)) return fail(res, "untrusted_origin");
  const nonce = nonceCookie(req);
  res.clearCookie(ADMIN_LINE_NONCE_COOKIE, NONCE_OPTIONS);
  try {
    const state = scalar(req.query.state);
    const now = Date.now();
    const invalid = validateState(state, nonce, now);
    if (invalid) return fail(res, invalid);
    if (!await consumeState(state!, new Date(now))) return fail(res, "state_used_or_expired");
    const error = scalar(req.query.error);
    if (error) return fail(res, error.toLowerCase() === "access_denied" ? "cancelled" : "provider_rejected");
    const code = scalar(req.query.code);
    if (!code || code.length > 2048 || req.query.error !== undefined) return fail(res, "invalid_response");
    const channelId = await getSettingByKey("line_channel_id");
    const channelSecret = await getSettingByKey("line_channel_secret");
    if (!channelId?.value || !channelSecret?.value) return fail(res, "not_configured");
    const tokenRes = await exchangeLineTokenWithSingleTransportRetry({ code, redirectUri: ADMIN_LINE_CALLBACK, channelId: String(channelId.value), channelSecret: String(channelSecret.value) });
    if (!tokenRes.ok) return fail(res, "token_failed");
    const token = await tokenRes.json();
    if (typeof token.access_token !== "string" || !token.access_token) return fail(res, "token_failed");
    const profileRes = await fetch("https://api.line.me/v2/profile", { headers: { Authorization: `Bearer ${token.access_token}` } });
    if (!profileRes.ok) return fail(res, "profile_failed");
    const profile = await profileRes.json();
    if (typeof profile.userId !== "string" || !profile.userId || profile.userId.length > 256) return fail(res, "profile_failed");
    // Same verified LINE identity lookup as member login, but NEVER register/link/backfill here.
    const external = await getUserByExternalIdentity("line", profile.userId);
    const legacy = await getUserByLineId(profile.userId);
    if (external && legacy && external.id !== legacy.id) return fail(res, "identity_conflict");
    const user = external ?? legacy;
    if (!user?.isActive || !user.openId) return fail(res, "permission_denied");
    const permissions = await getUserPermissions(user.id);
    const permitted = user.role === "admin" || permissions.includes("super_admin") || ALL_PERMISSIONS.some(permission => permissions.includes(permission));
    if (!permitted) return fail(res, "permission_denied");
    const landing = managementLanding(user.role, permissions);
    const session = await sdk.createSessionToken(user.openId, { name: user.name ?? "", expiresInMs: ONE_YEAR_MS });
    res.cookie(COOKIE_NAME, session, { ...getSessionCookieOptions(req), secure: true, maxAge: ONE_YEAR_MS });
    return res.redirect(landing);
  } catch {
    return fail(res, "unavailable");
  }
}
