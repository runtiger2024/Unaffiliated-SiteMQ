import { z } from "zod";
import { TRPCError } from "@trpc/server";
import crypto from "crypto";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "../_core/cookies";
import { publicProcedure, protectedProcedure, router, createRateLimitedProtectedProcedure, createRateLimitedProcedure } from "../_core/trpc";
import { updateUserProfile, getOrCreateWallet, getDb, getUserById } from "../db";
import { users } from "../../drizzle/schema";
import { eq } from "drizzle-orm";
import { sendEmail, buildVerifyEmailHtml } from "../services/email";

// Rate-limited procedures for sensitive auth operations
// 5 requests per minute per user
const rateLimitedAuthProcedure = createRateLimitedProtectedProcedure("auth", 5, 60_000);
// 3 requests per minute per IP for public token verification
const rateLimitedPublicProcedure = createRateLimitedProcedure("auth-public", 10, 60_000);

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

  // 直接更新 Email（兩次確認，不需驗證信）
  updateEmailDirect: protectedProcedure
    .input(z.object({
      email: z.string().email("請輸入有效的 Email 格式").max(320),
      confirmEmail: z.string().email().max(320),
    }))
    .mutation(async ({ ctx, input }) => {
      const email = input.email.trim().toLowerCase();
      const confirmEmail = input.confirmEmail.trim().toLowerCase();
      if (email !== confirmEmail) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "兩次輸入的 Email 不一致" });
      }
      const db = await getDb();
      if (db) {
        const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
        if (existing.length > 0 && existing[0].id !== ctx.user.id) {
          throw new TRPCError({ code: "CONFLICT", message: "此 Email 已被其他帳號使用" });
        }
      }
      await updateUserProfile(ctx.user.id, { email, emailVerified: true });
      return { success: true, email };
    }),

  // 更新 email（LINE 登入用戶首次設定 email）並自動寄送驗證信
  // Rate limited: 5 requests per minute per user
  updateEmail: rateLimitedAuthProcedure
    .input(z.object({
      email: z.string().email("請輸入有效的 Email 格式").max(320),
      origin: z.string().optional(),
    }))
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
      // 生成驗證 token（24 小時有效）
      const token = crypto.randomBytes(32).toString("hex");
      const expiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await updateUserProfile(ctx.user.id, {
        email,
        emailVerified: false,
        emailVerifyToken: token,
        emailVerifyExpiry: expiry,
      } as any);
      // 寄送驗證信（非同步，不阻塞回應）
      const origin = input.origin || "";
      if (origin) {
        const verifyUrl = `${origin}/verify-email?token=${token}`;
        const user = await getUserById(ctx.user.id);
        sendEmail({
          to: email,
          subject: "【小跑豬家具專線】請驗證您的 Email",
          html: buildVerifyEmailHtml({
            userName: user?.name || "用戶",
            verifyUrl,
            expiryHours: 24,
          }),
          text: `請點擊以下連結驗證您的 Email：${verifyUrl}\n連結有效期為 24 小時。`,
        }).catch(err => console.error("[Email] Verify email send failed:", err));
      }
      return { success: true, emailVerified: false };
    }),

  // 重新寄送驗證信
  // Rate limited: 5 requests per minute per user
  resendVerifyEmail: rateLimitedAuthProcedure
    .input(z.object({ origin: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const user = await getUserById(ctx.user.id);
      if (!user?.email) throw new TRPCError({ code: "BAD_REQUEST", message: "請先設定 Email" });
      if (user.emailVerified) return { success: true, alreadyVerified: true };
      // 重新生成 token
      const token = crypto.randomBytes(32).toString("hex");
      const expiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await updateUserProfile(ctx.user.id, {
        emailVerifyToken: token,
        emailVerifyExpiry: expiry,
      } as any);
      const verifyUrl = `${input.origin}/verify-email?token=${token}`;
      const result = await sendEmail({
        to: user.email,
        subject: "【小跑豬家具專線】請驗證您的 Email",
        html: buildVerifyEmailHtml({
          userName: user.name || "用戶",
          verifyUrl,
          expiryHours: 24,
        }),
        text: `請點擊以下連結驗證您的 Email：${verifyUrl}\n連結有效期為 24 小時。`,
      });
      if (result.smtpNotConfigured) {
        return { success: false, smtpNotConfigured: true, verifyUrl };
      }
      return { success: result.success, error: result.error };
    }),

  // 驗證 email token（點擊驗證連結後呼叫）
  // Rate limited: 10 requests per minute per IP (public endpoint)
  verifyEmail: rateLimitedPublicProcedure
    .input(z.object({ token: z.string().min(1) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 查找 token
      const found = await db.select().from(users).where(eq(users.emailVerifyToken, input.token)).limit(1);
      if (found.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "驗證連結無效或已過期" });
      const user = found[0];
      if (user.emailVerified) return { success: true, alreadyVerified: true, email: user.email };
      if (!user.emailVerifyExpiry || new Date() > user.emailVerifyExpiry) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "驗證連結已過期，請重新申請" });
      }
      // 標記已驗證
      await db.update(users).set({
        emailVerified: true,
        emailVerifyToken: null,
        emailVerifyExpiry: null,
      }).where(eq(users.id, user.id));
      return { success: true, email: user.email };
    }),

  // 查詢當前用戶 email 驗證狀態
  emailVerifyStatus: protectedProcedure.query(async ({ ctx }) => {
    const user = await getUserById(ctx.user.id);
    return {
      email: user?.email || null,
      emailVerified: user?.emailVerified ?? false,
    };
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
