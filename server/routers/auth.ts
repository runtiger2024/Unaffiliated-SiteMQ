import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "../_core/cookies";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import { updateUserProfile, getOrCreateWallet, getDb } from "../db";
import { users } from "../../drizzle/schema";
import { eq } from "drizzle-orm";

export const authRouter = router({
  me: publicProcedure.query(async (opts) => {
    if (!opts.ctx.user) return null;
    const wallet = await getOrCreateWallet(opts.ctx.user.id);
    return { ...opts.ctx.user, wallet };
  }),

  logout: publicProcedure.mutation(({ ctx }) => {
    const cookieOptions = getSessionCookieOptions(ctx.req);
    ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
    return { success: true } as const;
  }),

  // 判斷當前用戶是否需要填寫 email（LINE 登入後未設定 email）
  needsEmail: protectedProcedure.query(({ ctx }) => {
    const user = ctx.user;
    const isLineUser = user.loginMethod === "line" || (!user.email && !!user.lineUserId);
    const hasEmail = !!(user.email && user.email.trim());
    return { needsEmail: isLineUser && !hasEmail };
  }),

  // 更新 email（LINE 登入用戶首次設定 email）
  updateEmail: protectedProcedure
    .input(z.object({ email: z.string().email("請輸入有效的 Email 格式").max(320) }))
    .mutation(async ({ ctx, input }) => {
      const email = input.email.trim().toLowerCase();
      // 檢查 email 是否已被其他用戶使用
      const db = await getDb();
      if (db) {
        const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
        if (existing.length > 0 && existing[0].id !== ctx.user.id) {
          throw new TRPCError({ code: "CONFLICT", message: "此 Email 已被其他帳號使用" });
        }
      }
      await updateUserProfile(ctx.user.id, { email });
      return { success: true };
    }),

  updateProfile: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1).max(50).optional(),
        phone: z.string().max(32).optional(),
        defaultAddress: z.string().max(500).optional(),
        defaultTaxId: z.string().max(32).optional(),
        defaultInvoiceTitle: z.string().max(128).optional(),
        avatar: z.string().url().optional(),
        notificationPrefs: z.record(z.string(), z.boolean()).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { notificationPrefs, ...rest } = input;
      await updateUserProfile(ctx.user.id, {
        ...rest,
        ...(notificationPrefs !== undefined ? { notificationPrefs: notificationPrefs as Record<string, boolean> } : {}),
      });
      return { success: true };
    }),
});
