import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { getUserById, getUserByOpenId, createActivityLog } from "../db";
import { sdk } from "../_core/sdk";
import { getSessionCookieOptions } from "../_core/cookies";

const IMPERSONATE_COOKIE = "impersonate_admin_id";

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

      // Store admin's original openId in a separate cookie so we can restore later
      // This cookie must NOT be httpOnly so the frontend can detect impersonation
      ctx.res.cookie(IMPERSONATE_COOKIE, encodeURIComponent(ctx.user.openId), {
        path: "/",
        sameSite: cookieOptions.sameSite,
        secure: cookieOptions.secure,
        httpOnly: false, // Must be readable by frontend JS
        maxAge: 2 * 60 * 60 * 1000,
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
      // Parse cookies manually to get the admin openId
      const cookieHeader = ctx.req.headers.cookie || "";
      const cookieMap: Record<string, string> = {};
      cookieHeader.split("; ").forEach(c => {
        const eqIdx = c.indexOf("=");
        if (eqIdx > 0) {
          cookieMap[c.substring(0, eqIdx)] = c.substring(eqIdx + 1);
        }
      });
      
      const rawAdminOpenId = cookieMap[IMPERSONATE_COOKIE];

      if (!rawAdminOpenId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "未在模擬登入狀態" });
      }

      const adminOpenId = decodeURIComponent(rawAdminOpenId);

      // Look up the admin user to get their name (required for session token validation)
      const adminUser = await getUserByOpenId(adminOpenId);
      if (!adminUser) {
        throw new TRPCError({ code: "NOT_FOUND", message: "找不到管理員帳號" });
      }

      // Restore admin session with proper name
      const adminToken = await sdk.createSessionToken(adminOpenId, {
        name: adminUser.name || adminUser.email || "Admin",
        expiresInMs: ONE_YEAR_MS,
      });

      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(COOKIE_NAME, adminToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      
      // Clear the impersonate cookie (must match the options used when setting it)
      ctx.res.clearCookie(IMPERSONATE_COOKIE, {
        path: "/",
        sameSite: cookieOptions.sameSite,
        secure: cookieOptions.secure,
        httpOnly: false,
      });

      await createActivityLog({
        action: "IMPERSONATE_STOP",
        targetId: String(ctx.user.id),
        details: `管理員 ${adminUser.name || adminUser.email} 結束模擬用戶 ${ctx.user.name || ctx.user.email}`,
        userId: adminUser.id,
        userEmail: adminUser.email ?? "",
      });

      return { success: true };
    }),

  // Check if currently impersonating - public so it works regardless of auth state
  status: publicProcedure
    .query(({ ctx }) => {
      const cookieHeader = ctx.req.headers.cookie || "";
      const cookieMap: Record<string, string> = {};
      cookieHeader.split("; ").forEach(c => {
        const eqIdx = c.indexOf("=");
        if (eqIdx > 0) {
          cookieMap[c.substring(0, eqIdx)] = c.substring(eqIdx + 1);
        }
      });
      const isImpersonating = !!cookieMap[IMPERSONATE_COOKIE];
      return { isImpersonating };
    }),
});
