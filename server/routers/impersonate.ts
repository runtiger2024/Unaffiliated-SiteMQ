import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { adminProcedure, router } from "../_core/trpc";
import { getUserById, createActivityLog } from "../db";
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

      // Create a session token for the target user
      const sessionToken = await sdk.createSessionToken(targetUser.openId, {
        name: targetUser.name || "",
        expiresInMs: 2 * 60 * 60 * 1000, // 2 hours for impersonation
      });

      // Set the impersonation session cookie
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: 2 * 60 * 60 * 1000 });

      // Store admin's original openId in a separate cookie so we can restore later
      ctx.res.cookie(IMPERSONATE_COOKIE, ctx.user.openId, {
        ...cookieOptions,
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
  stop: adminProcedure
    .mutation(async ({ ctx }) => {
      // This endpoint is called while still having the impersonation cookie
      // We need to read the admin's openId from the impersonate cookie
      const cookies = ctx.req.headers.cookie
        ? Object.fromEntries(ctx.req.headers.cookie.split("; ").map(c => c.split("=")))
        : {};
      const adminOpenId = cookies[IMPERSONATE_COOKIE];

      if (!adminOpenId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "未在模擬登入狀態" });
      }

      // Restore admin session
      const adminToken = await sdk.createSessionToken(decodeURIComponent(adminOpenId), {
        expiresInMs: ONE_YEAR_MS,
      });

      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(COOKIE_NAME, adminToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      ctx.res.clearCookie(IMPERSONATE_COOKIE, cookieOptions);

      return { success: true };
    }),

  // Check if currently impersonating (called from client)
  status: adminProcedure
    .query(({ ctx }) => {
      const cookies = ctx.req.headers.cookie
        ? Object.fromEntries(ctx.req.headers.cookie.split("; ").map(c => c.split("=")))
        : {};
      const isImpersonating = !!cookies[IMPERSONATE_COOKIE];
      return { isImpersonating };
    }),
});
