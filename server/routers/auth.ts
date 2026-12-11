import { z } from "zod";
import { TRPCError } from "@trpc/server";
import crypto from "crypto";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "../_core/cookies";
import { publicProcedure, protectedProcedure, router, createRateLimitedProtectedProcedure, createRateLimitedProcedure } from "../_core/trpc";
import { updateUserProfile, getOrCreateWallet, getDb, getUserById, getUserByEmail, getUserByPasswordEmail } from "../db";
import { users } from "../../drizzle/schema";
import { eq } from "drizzle-orm";
import { sendEmail, buildVerifyEmailHtml, buildForgotPasswordHtml } from "../services/email";
import bcrypt from "bcryptjs";
import { CompanyInvoiceValidationError, normalizeCompanyInvoiceDetails } from "../services/companyInvoice";
import { updateNotificationChannels } from "../services/notificationChannels";
import { invoiceEmailStore } from "../db";
import { effectiveInvoiceEmail, invoiceEmailPairInputSchema, legacyInvoiceEmailInputSchema,
  saveInvoiceEmailPair, saveLegacyInvoiceEmail, InvoiceEmailPersistenceError } from "../services/v414InvoiceEmail";

// Rate-limited procedures for sensitive auth operations
// 5 requests per minute per user
const rateLimitedAuthProcedure = createRateLimitedProtectedProcedure("auth", 5, 60_000);
// 3 requests per minute per IP for public token verification
const rateLimitedPublicProcedure = createRateLimitedProcedure("auth-public", 10, 60_000);

export const authRouter = router({
  me: publicProcedure.query(async (opts) => {
    if (!opts.ctx.user) return null;
    const freshUser = await getUserById(opts.ctx.user.id);
    if (!freshUser || freshUser.id !== opts.ctx.user.id) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "暫時無法確認會員資料" });
    }
    const wallet = await getOrCreateWallet(opts.ctx.user.id);
    return { ...freshUser, wallet, invoiceEmail: freshUser.invoiceEmail,
      effectiveInvoiceEmail: effectiveInvoiceEmail(freshUser) };
  }),

  // Save recovery is an authenticated GET only; no wallet creation or session writes.
  invoiceEmailProfile: protectedProcedure.query(async ({ ctx }) => {
    const user = await getUserById(ctx.user.id);
    if (!user || user.id !== ctx.user.id) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "暫時無法確認會員資料" });
    }
    return { id: user.id, invoiceEmail: user.invoiceEmail,
      effectiveInvoiceEmail: effectiveInvoiceEmail(user) };
  }),

  logout: publicProcedure.mutation(({ ctx }) => {
    const cookieOptions = getSessionCookieOptions(ctx.req);
    ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
    return { success: true } as const;
  }),

  // 發票寄送地址是非身份資料；不以 emailVerified 判斷能否寄送。
  needsEmail: protectedProcedure.query(async ({ ctx }) => {
    const user = await getUserById(ctx.user.id);
    if (!user || user.id !== ctx.user.id) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "暫時無法確認會員資料" });
    }
    const isLineUser = user.loginMethod === "line" || (!user.email && !!user.lineUserId);
    return { needsEmail: isLineUser && !effectiveInvoiceEmail(user) };
  }),

  // 保留舊輸入／回應 email alias，但只寫獨立 invoiceEmail；雙填不代表驗證。
  updateEmailDirect: protectedProcedure
    .input(invoiceEmailPairInputSchema)
    .mutation(async ({ ctx, input }) => {
      try { return await saveInvoiceEmailPair(ctx.user.id, input, invoiceEmailStore); }
      catch (error) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR",
          message: error instanceof InvoiceEmailPersistenceError ? error.message : "發票寄送 Email 暫時無法確認儲存，請保留輸入並重新確認" });
      }
    }),

  // 舊版初次設定相容入口：單欄只可作發票寄送資料，不寫身份或驗證狀態。
  updateInvoiceEmail: rateLimitedAuthProcedure
    .input(legacyInvoiceEmailInputSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        const saved = await saveLegacyInvoiceEmail(ctx.user.id, input, invoiceEmailStore);
        // 舊回應欄位保留，但絕不把文字確認當 verified；identity 原值不變。
        return { ...saved, emailVerified: ctx.user.emailVerified };
      } catch (error) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR",
          message: error instanceof InvoiceEmailPersistenceError ? error.message : "發票寄送 Email 暫時無法確認儲存，請保留輸入並重新確認" });
      }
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
      const { notificationPrefs, defaultTaxId, defaultInvoiceTitle, ...rest } = input;
      let companyInvoice: { taxId: string; invoiceTitle: string } | undefined;
      if (defaultTaxId !== undefined || defaultInvoiceTitle !== undefined) {
        try {
          companyInvoice = normalizeCompanyInvoiceDetails({ taxId: defaultTaxId, invoiceTitle: defaultInvoiceTitle });
        } catch (error) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: error instanceof CompanyInvoiceValidationError ? error.message : "公司發票資料無效",
          });
        }
      }
      if (notificationPrefs !== undefined) {
        await updateNotificationChannels(ctx.user.id, {
          ...(notificationPrefs.email !== undefined ? { email: notificationPrefs.email } : {}),
          ...(notificationPrefs.line !== undefined ? { line: notificationPrefs.line } : {}),
        });
      }
      await updateUserProfile(ctx.user.id, {
        ...rest,
        ...(companyInvoice ? { defaultTaxId: companyInvoice.taxId, defaultInvoiceTitle: companyInvoice.invoiceTitle } : {}),
      });
      return { success: true };
    }),

  // ─── 忘記密碼：發送重設連結 ───
  // Rate limited: 3 requests per 10 minutes per IP
  forgotPassword: createRateLimitedProcedure("forgot-password", 3, 10 * 60_000)
    .input(z.object({
      email: z.string().email("請輸入有效的 Email"),
      origin: z.string().min(1, "缺少來源網址"),
    }))
    .mutation(async ({ input }) => {
      const email = input.email.trim().toLowerCase();
      const user = await getUserByPasswordEmail(email);
      // Always return success to prevent email enumeration
      if (!user?.isActive || !user.passwordHash) {
        return { success: true };
      }
      const db = await getDb();
      if (!db) return { success: true };
      const token = crypto.randomBytes(32).toString("hex");
      const expiry = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 hours
      await db.update(users).set({
        passwordResetToken: token,
        passwordResetExpiry: expiry,
      }).where(eq(users.id, user.id));
      const resetUrl = `${input.origin}/reset-password?token=${token}`;
      sendEmail({
        to: email,
        subject: "【小跑豬家具專線】密碼重設申請",
        html: buildForgotPasswordHtml({
          userName: user.name || email.split("@")[0],
          resetUrl,
          expiryHours: 2,
        }),
        text: `請點擊以下連結重設您的密碼：${resetUrl}\n連結有效期為 2 小時。`,
      }).catch(err => console.error("[Email] Forgot password send failed:", err));
      return { success: true };
    }),

  // ─── 重設密碼：驗證 token 並設定新密碼 ───
  // Rate limited: 5 requests per 10 minutes per IP
  resetPassword: createRateLimitedProcedure("reset-password", 5, 10 * 60_000)
    .input(z.object({
      token: z.string().min(1, "缺少重設 token"),
      newPassword: z.string().min(8, "新密碼至少 8 個字元"),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const found = await db.select().from(users)
        .where(eq(users.passwordResetToken, input.token))
        .limit(1);
      if (found.length === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "重設連結無效或已過期，請重新申請" });
      }
      const user = found[0];
      if (!user.passwordResetExpiry || new Date() > user.passwordResetExpiry) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "重設連結已過期，請重新申請忘記密碼" });
      }
      const passwordHash = await bcrypt.hash(input.newPassword, 12);
      await db.update(users).set({
        passwordHash,
        passwordResetToken: null,
        passwordResetExpiry: null,
        updatedAt: new Date(),
      }).where(eq(users.id, user.id));
      return { success: true };
    }),

  // ─── 修改密碼（已登入用戶，需輸入舊密碼）───
  // Rate limited: 5 requests per minute per user
  changePassword: rateLimitedAuthProcedure
    .input(z.object({
      currentPassword: z.string().min(1, "請輸入目前密碼"),
      newPassword: z.string().min(8, "新密碼至少 8 個字元"),
      confirmPassword: z.string().min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      if (input.newPassword !== input.confirmPassword) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "兩次輸入的新密碼不一致" });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const user = await getUserById(ctx.user.id);
      if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "用戶不存在" });
      if (!user.passwordHash) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "此帳號尚未設定登入密碼，請沿用原本的 LINE、Apple 或 Google 登入方式，或聯絡客服協助；忘記密碼只適用於已設定密碼的帳號" });
      }
      const valid = await bcrypt.compare(input.currentPassword, user.passwordHash);
      if (!valid) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "目前密碼錯誤，請重新輸入" });
      }
      const newHash = await bcrypt.hash(input.newPassword, 12);
      await db.update(users).set({
        passwordHash: newHash,
        updatedAt: new Date(),
      }).where(eq(users.id, user.id));
      return { success: true };
    }),
});
