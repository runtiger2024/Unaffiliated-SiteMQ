import { z } from "zod";
import { TRPCError } from "@trpc/server";
import crypto from "crypto";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { getUserById, createActivityLog, getUserAdminRoles } from "../db";
import { sdk } from "../_core/sdk";
import { getSessionCookieOptions } from "../_core/cookies";
import { ENV } from "../_core/env";

const IMPERSONATE_COOKIE = "impersonate_admin_id";
const IMPERSONATE_TTL_MS = 2 * 60 * 60 * 1000;

type ImpersonationState = { adminUserId: number; targetUserId: number; expiresAt: number };

function signState(payload: string) {
  if (!ENV.cookieSecret) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "模擬登入安全設定未完成" });
  return crypto.createHmac("sha256", ENV.cookieSecret).update(payload).digest("base64url");
}

function encodeState(state: ImpersonationState) {
  const payload = Buffer.from(JSON.stringify(state)).toString("base64url");
  return `${payload}.${signState(payload)}`;
}

function decodeState(raw: string | undefined): ImpersonationState | null {
  if (!raw || !ENV.cookieSecret) return null;
  const [payload, signature, ...rest] = raw.split(".");
  if (!payload || !signature || rest.length > 0) return null;
  const expected = signState(payload);
  const received = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (received.length !== expectedBuffer.length || !crypto.timingSafeEqual(received, expectedBuffer)) return null;
  try {
    const state = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as ImpersonationState;
    if (!Number.isInteger(state.adminUserId) || !Number.isInteger(state.targetUserId) || state.expiresAt <= Date.now()) return null;
    return state;
  } catch { return null; }
}

function getCookie(req: { headers: { cookie?: string } }, name: string) {
  return req.headers.cookie?.split(";").map(v => v.trim()).find(v => v.startsWith(`${name}=`))?.slice(name.length + 1);
}

function clearImpersonationCookie(res: any, req: any) {
  const cookieOptions = getSessionCookieOptions(req);
  res.clearCookie(IMPERSONATE_COOKIE, { ...cookieOptions, maxAge: -1 });
}

export const impersonateRouter = router({
  // Admin starts impersonating a user
  start: adminProcedure
    .input(z.object({ userId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const targetUser = await getUserById(input.userId);
      if (!targetUser) throw new TRPCError({ code: "NOT_FOUND", message: "用戶不存在" });

      // Don't allow impersonating yourself
      if (targetUser.id === ctx.user.id) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "不能模擬自己的帳號" });
      }

      // Create a session token for the target user
      const sessionToken = await sdk.createSessionToken(targetUser.openId, {
        name: targetUser.name || targetUser.email || "User",
        expiresInMs: 2 * 60 * 60 * 1000, // 2 hours for impersonation
      });

      // Set the impersonation session cookie
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: 2 * 60 * 60 * 1000 });

      // Signed, httpOnly state binds the original admin and exact target session.
      ctx.res.cookie(IMPERSONATE_COOKIE, encodeState({ adminUserId: ctx.user.id, targetUserId: targetUser.id, expiresAt: Date.now() + IMPERSONATE_TTL_MS }), {
        ...cookieOptions, maxAge: IMPERSONATE_TTL_MS,
      });

      await createActivityLog({
        action: "IMPERSONATE_START",
        targetId: String(input.userId),
        details: `管理員 ${ctx.user.name || ctx.user.email} 開始模擬用戶 ${targetUser.name || targetUser.email} (ID: ${input.userId})`,
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });

      return {
        success: true,
        targetUser: {
          id: targetUser.id,
          name: targetUser.name,
          email: targetUser.email,
        },
      };
    }),

  // Stop impersonation and return to admin
  // Use protectedProcedure because after impersonation, the user session is the target user (not admin)
  stop: protectedProcedure
    .mutation(async ({ ctx }) => {
      const state = decodeState(getCookie(ctx.req, IMPERSONATE_COOKIE));
      if (!state || state.targetUserId !== ctx.user.id) {
        clearImpersonationCookie(ctx.res, ctx.req);
        throw new TRPCError({ code: "BAD_REQUEST", message: "未在模擬登入狀態" });
      }
      const adminUser = await getUserById(state.adminUserId);
      const hasAdminRole = adminUser && (adminUser.role === "admin" || (adminUser.email && adminUser.email === ENV.adminEmail) || (await getUserAdminRoles(adminUser.id)).length > 0);
      if (!adminUser || !hasAdminRole) {
        clearImpersonationCookie(ctx.res, ctx.req);
        throw new TRPCError({ code: "NOT_FOUND", message: "找不到管理員帳號" });
      }

      // Restore admin session with proper name
      const adminToken = await sdk.createSessionToken(adminUser.openId, {
        name: adminUser.name || adminUser.email || "Admin",
        expiresInMs: ONE_YEAR_MS,
      });

      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(COOKIE_NAME, adminToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      clearImpersonationCookie(ctx.res, ctx.req);

      await createActivityLog({
        action: "IMPERSONATE_STOP",
        targetId: String(ctx.user.id),
        details: `管理員 ${adminUser.name || adminUser.email} 結束模擬用戶 ${ctx.user.name || ctx.user.email}`,
        userId: adminUser.id,
        userEmail: adminUser.email ?? "",
      });

      return { success: true };
    }),

  status: protectedProcedure
    .query(({ ctx }) => {
      const state = decodeState(getCookie(ctx.req, IMPERSONATE_COOKIE));
      return { isImpersonating: !!state && state.targetUserId === ctx.user.id };
    }),
});
