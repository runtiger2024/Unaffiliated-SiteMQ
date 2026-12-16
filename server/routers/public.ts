import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { uiTextPublicProcedure } from "./uiText";
import {
  listPublishedNews, getNewsById, listActiveFaqs, getStaticContent,
  getSettingByKey, createQuote, getDb,
  upsertUser, getUserByReferralCode, updateUserProfile, getUserByOpenId, getUserByEmail, getUserByPasswordEmail,
  createUserExternalIdentity, getUserByExternalIdentity, touchUserExternalIdentity,
  createActivityLog, getWarehousePasswordUser,
  isWarehousePasswordUser, mustChangeWarehousePassword, completeWarehousePasswordChange,
} from "../db";
import { emailOtps, users } from "../../drizzle/schema";
import { eq, and, gt, desc } from "drizzle-orm";
import { sendEmail } from "../services/email";
import { sdk } from "../_core/sdk";
import { getSessionCookieOptions } from "../_core/cookies";
import { COOKIE_NAME } from "@shared/const";
import { TRPCError } from "@trpc/server";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { checkRateLimit, getClientIp } from "../_core/rateLimiter";
import { ENV } from "../_core/env";
import { isStagingMode } from "../_core/staging";
import { issueAppTokens, listAppSessions, revokeAppRefreshToken, revokeAppSession, rotateAppRefreshToken } from "../services/appAuth";
import { createAppOAuthState, createGoogleAppOAuthState, exchangeAppOAuthCode } from "../services/appOAuthHandoff";
import { verifyAppleIdentityToken } from "../services/appleAppAuth";
import { verifyGoogleIdentityToken } from "../services/googleAppAuth";
import { resolveGoogleIdentityUser } from "../services/googleIdentityLogin";
import { getClientFeatureFlags } from "../services/clientFeatureFlags";
import { toPublicHomeAnnouncement } from "../services/homeAnnouncement";
import { readLogisticsTutorial } from "../services/logisticsTutorial";
import { authenticateManagementPassword, managementPasswordInput, managementLanding } from "../services/managementPasswordLogin";

const PUBLIC_SETTINGS_WHITELIST = [
  "about", "faq", "news", "shipping_rates", "service_items",
  "announcement", "contact_info", "delivery_locations",
  "bank_info", // 收款帳號資訊，客戶儲值/付款時需要顯示
  "feature_config", // 功能開關設定（錢包啟用、綠界手續費率）
];

function getStagingTestLoginEmails(): Set<string> {
  return new Set(
    ENV.stagingTestLoginEmails
      .split(",")
      .map(email => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * 原生 App 的 LINE callback 不能相信反向代理轉送的 req.protocol。
 * LINE 會逐字核對 redirect_uri，因此僅允許已在 LINE Developers 設定的公開 HTTPS API origin。
 */
function getTrustedLineAppCallbackOrigin(): string {
  return isStagingMode
    ? "https://runpiggy-staging.onrender.com"
    : "https://run-piggy.com";
}

function getTrustedGoogleAppCallbackOrigin(): string {
  // This URI is the exact HTTPS callback registered on the Google Web OAuth client.
  // Google must never be asked to redirect directly to piggy:// on Android.
  return "https://run-piggy.com";
}

export const publicRouter = router({
  // 估價計算
  quote: publicProcedure
    .input(
      z.object({
        weight: z.number().min(0).optional(),
        length: z.number().min(0).optional(),
        width: z.number().min(0).optional(),
        height: z.number().min(0).optional(),
        quantity: z.number().int().min(1).default(1),
        shippingMethod: z.string().default("SEA"),
      })
    )
    .mutation(async ({ input }) => {
      // 基本的運費計算邏輯
      const cbm = ((input.length ?? 0) * (input.width ?? 0) * (input.height ?? 0)) / 1000000;
      const weight = input.weight ?? 0;
      const qty = input.quantity;

      // 取得費率設定
      const ratesSetting = await getSettingByKey("shipping_rates");
      let rates: any = { seaPerKg: 35, seaPerCbm: 6000, airPerKg: 150 };
      if (ratesSetting?.value) {
        try { rates = typeof ratesSetting.value === "string" ? JSON.parse(ratesSetting.value) : ratesSetting.value; } catch {}
      }

      let cost = 0;
      if (input.shippingMethod === "AIR") {
        cost = weight * qty * (rates.airPerKg ?? 150);
      } else {
        const byCbm = cbm * qty * (rates.seaPerCbm ?? 6000);
        const byWeight = weight * qty * (rates.seaPerKg ?? 35);
        cost = Math.max(byCbm, byWeight);
      }

      const result = {
        method: input.shippingMethod,
        weight: weight * qty,
        cbm: cbm * qty,
        estimatedCost: Math.round(cost * 100) / 100,
        rates,
      };

      const quoteId = await createQuote(result);
      return { ...result, quoteId };
    }),

  // 新聞列表
  news: router({
    list: publicProcedure
      .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(50).default(10) }))
      .query(({ input }) => listPublishedNews(input)),
    getById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getNewsById(input.id)),
  }),

  // FAQ
  faqs: publicProcedure.query(() => listActiveFaqs()),

  // 靜態內容（關於我們等）
  content: publicProcedure
    .input(z.object({ key: z.string() }))
    .query(({ input }) => getStaticContent(input.key)),

  // 公開設定
  setting: publicProcedure
    .input(z.object({ key: z.string() }))
    .query(async ({ input }) => {
      if (!PUBLIC_SETTINGS_WHITELIST.includes(input.key)) return null;
      if (input.key === "announcement") {
        const setting = await getSettingByKey(input.key);
        return { key: "announcement", value: toPublicHomeAnnouncement(setting?.value) };
      }
      return getSettingByKey(input.key);
    }),
  clientFeatures: publicProcedure.query(() => getClientFeatureFlags()),
  logisticsTutorial: publicProcedure.query(() => readLogisticsTutorial()),
  uiText: uiTextPublicProcedure,
  // LINE 登入 URL（未登入用戶使用）
  lineLoginUrl: publicProcedure
    .input(z.object({ origin: z.string(), refCode: z.string().optional() }))
    .query(async ({ input }) => {
      const channelId = await getSettingByKey("line_channel_id");
      if (!channelId?.value) {
        return { url: null, configured: false };
      }
      const redirectUri = `${input.origin}/api/line/callback`;
      // state format for login flow: "login_{base64(JSON{origin,refCode})}_{timestamp}"
      const statePayload = JSON.stringify({ origin: input.origin, refCode: input.refCode });
      const stateBase64 = Buffer.from(statePayload).toString("base64");
      const state = `login_${stateBase64}_${Date.now()}`;
      const url = `https://access.line.me/oauth2/v2.1/authorize?response_type=code&client_id=${channelId.value}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}&scope=profile%20openid`;
      return { url, configured: true };
    }),

  // 原生 App LINE 登入：callback 固定回到目前 API，再以短效單次 code 深連結回 App。
  lineAppLoginUrl: publicProcedure
    .input(z.object({ app: z.enum(["client", "admin"]).default("client"), deviceName: z.string().max(128).optional(), refCode: z.string().max(32).optional(), redirectUri: z.string().max(256).optional(), requestId: z.string().min(8).max(128).optional() }))
    .query(async ({ input, ctx }) => {
      // 每次授權都必須產生新的短效 state；禁止中介層快取此 GET tRPC query。
      ctx.res.setHeader("Cache-Control", "no-store, no-cache, max-age=0, private");
      const channelId = await getSettingByKey("line_channel_id");
      if (!channelId?.value) return { url: null, configured: false };
      const origin = getTrustedLineAppCallbackOrigin();
      // 僅記錄不含 state、code、token 或使用者資料的啟動訊號，讓 production
      // 可區分「未取得 LINE 授權網址」與「授權後未抵達 callback」兩種斷點。
      console.info("[LINE App OAuth] Authorization started", {
        callbackOrigin: origin,
        redirectScheme: input.redirectUri?.split(":", 1)[0] ?? (input.app === "admin" ? "piggy-admin" : "piggy"),
        hasRequestId: Boolean(input.requestId),
      });
      const state = await createAppOAuthState({
        provider: "line",
        redirectUri: input.redirectUri ?? (input.app === "admin" ? "piggy-admin://auth/complete" : "piggy://auth/complete"),
        deviceName: input.deviceName,
        refCode: input.refCode,
      });
      const url = `https://access.line.me/oauth2/v2.1/authorize?response_type=code&client_id=${channelId.value}&redirect_uri=${encodeURIComponent(`${origin}/api/line/callback`)}&state=app_${state}&scope=profile%20openid`;
      return { url, configured: true };
    }),

  googleAppConfig: publicProcedure.query(() => ({
    androidClientId: ENV.googleAndroidClientId || null,
    iosClientId: ENV.googleIosClientId || null,
    webClientId: ENV.googleWebClientId || null,
  })),

  googleAppLoginUrl: publicProcedure
    .input(z.object({ deviceName: z.string().max(128).optional(), redirectUri: z.string().max(256).optional(), requestId: z.string().min(8).max(128).optional() }))
    .query(async ({ input, ctx }) => {
      ctx.res.setHeader("Cache-Control", "no-store, no-cache, max-age=0, private");
      if (!ENV.googleWebClientId || !ENV.googleWebClientSecret) return { url: null, configured: false };
      const callbackUri = `${getTrustedGoogleAppCallbackOrigin()}/api/auth/google/callback`;
      const handoff = await createGoogleAppOAuthState({ redirectUri: input.redirectUri ?? "piggy://auth/complete", deviceName: input.deviceName });
      const codeChallenge = crypto.createHash("sha256").update(handoff.codeVerifier).digest("base64url");
      const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      url.search = new URLSearchParams({
        client_id: ENV.googleWebClientId,
        redirect_uri: callbackUri,
        response_type: "code",
        scope: "openid email profile",
        state: handoff.state,
        nonce: handoff.nonce,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        prompt: "select_account",
      }).toString();
      return { url: url.toString(), configured: true };
    }),

  lineAppBindUrl: protectedProcedure
    .input(z.object({ deviceName: z.string().max(128).optional(), redirectUri: z.string().max(256).optional() }))
    .query(async ({ ctx, input }) => {
      const channelId = await getSettingByKey("line_channel_id");
      if (!channelId?.value) return { url: null, configured: false };
      const origin = getTrustedLineAppCallbackOrigin();
      const state = await createAppOAuthState({
        provider: "line",
        redirectUri: input.redirectUri ?? "piggy://auth/complete",
        deviceName: input.deviceName,
        intent: "bind_line",
        initiatorUserId: ctx.user.id,
      });
      const url = `https://access.line.me/oauth2/v2.1/authorize?response_type=code&client_id=${channelId.value}&redirect_uri=${encodeURIComponent(`${origin}/api/line/callback`)}&state=app_${state}&scope=profile%20openid`;
      return { url, configured: true };
    }),

  // iOS 原生 Sign in with Apple：identity token 僅經 TLS 傳至伺服器驗證。
  appleAppLogin: publicProcedure
    .input(z.object({ identityToken: z.string().min(100).max(8192), nonce: z.string().min(8).max(256).optional(), deviceName: z.string().max(128).optional(), fullName: z.string().max(128).optional() }))
    .mutation(async ({ input }) => {
      let verified: Awaited<ReturnType<typeof verifyAppleIdentityToken>>;
      try {
        verified = await verifyAppleIdentityToken(input.identityToken, input.nonce);
      } catch (error) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: error instanceof Error ? error.message : "Apple 身分驗證失敗" });
      }
      const openId = `apple:${verified.subject}`;
      let user = await getUserByOpenId(openId);
      if (!user && verified.email) {
        const sameEmail = await getUserByEmail(verified.email);
        if (sameEmail) throw new TRPCError({ code: "CONFLICT", message: "此 Email 已有會員帳號，請先使用 LINE 登入後再於帳號安全設定綁定 Apple" });
      }
      if (!user) {
        await upsertUser({ openId, name: input.fullName?.trim() || "Apple 使用者", email: verified.email, loginMethod: "apple", lastSignedIn: new Date() });
        user = await getUserByOpenId(openId);
        if (user && verified.email && verified.emailVerified) await updateUserProfile(user.id, { emailVerified: true });
      } else {
        await updateUserProfile(user.id, { lastSignedIn: new Date() });
      }
      if (!user?.isActive) throw new TRPCError({ code: "FORBIDDEN", message: "Apple 帳號無法使用" });
      // 發票 Email 已儲存即可使用；原生 App 不要求既有會員每次登入重新驗證或補填。
      return { appTokens: await issueAppTokens(user, input.deviceName), needsEmail: !user.email?.trim() };
    }),

  // Android/iOS Google Sign-In: ID token only crosses TLS to the server, where
  // issuer, audience, expiry and optional nonce are verified before App JWT issuance.
  googleAppLogin: publicProcedure
    .input(z.object({ identityToken: z.string().min(100).max(8192), nonce: z.string().min(8).max(256).optional(), deviceName: z.string().max(128).optional() }))
    .mutation(async ({ input }) => {
      let verified: Awaited<ReturnType<typeof verifyGoogleIdentityToken>>;
      try {
        verified = await verifyGoogleIdentityToken(input.identityToken, input.nonce);
      } catch (error) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: error instanceof Error ? error.message : "Google 身分驗證失敗" });
      }
      let user;
      try {
        user = await resolveGoogleIdentityUser(verified);
      } catch (error) {
        throw new TRPCError({ code: "CONFLICT", message: error instanceof Error ? error.message : "Google 身分處理失敗" });
      }
      return {
        appTokens: await issueAppTokens(user, input.deviceName),
        needsEmail: !user.email,
        needsLineBinding: !user.lineUserId,
      };
    }),

  // Email OTP 登入 - 發送 OTP
  sendOtp: publicProcedure
    .input(z.object({ email: z.string().email() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const email = input.email.trim().toLowerCase();
      const cooldownMs = 60 * 1000;
      const [lastOtp] = await db
        .select({ createdAt: emailOtps.createdAt })
        .from(emailOtps)
        .where(eq(emailOtps.email, email))
        .orderBy(desc(emailOtps.createdAt))
        .limit(1);
      const elapsedMs = lastOtp ? Date.now() - lastOtp.createdAt.getTime() : cooldownMs;
      if (elapsedMs < cooldownMs) {
        const retryAfterSeconds = Math.ceil((cooldownMs - elapsedMs) / 1000);
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: `請於 ${retryAfterSeconds} 秒後再申請新的驗證碼`,
        });
      }

      // Generate 6-digit OTP
      const otp = String(crypto.randomInt(100000, 999999));
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

      // Invalidate previous OTPs for this email
      await db.update(emailOtps).set({ used: true }).where(eq(emailOtps.email, email));

      // Create new OTP
      await db.insert(emailOtps).values({
        email,
        otp,
        expiresAt,
        used: false,
      });

      // Send OTP email
      const result = await sendEmail({
        to: email,
        subject: `[${otp}] 小跑豬家具專線 登入驗證碼`,
        html: `<!DOCTYPE html>
<html lang="zh-TW">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>登入驗證碼</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:Arial,'Helvetica Neue',Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f5;padding:40px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="background-color:#1e3a8a;padding:28px 40px;">
              <p style="margin:0;color:#ffffff;font-size:20px;font-weight:bold;小跑豬家具專線">小跑豬家具專線</p>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="margin:0 0 16px;color:#111827;font-size:16px;">您好，</p>
              <p style="margin:0 0 24px;color:#374151;font-size:15px;line-height:1.6;">您申請登入小跑豬家具專線。請使用以下驗證碼完成登入：</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center" style="padding:8px 0 32px;">
                    <div style="display:inline-block;background-color:#eff6ff;border:2px solid #bfdbfe;border-radius:8px;padding:20px 40px;">
                      <span style="font-size:40px;font-weight:bold;letter-spacing:12px;color:#1e3a8a;font-family:'Courier New',monospace;">${otp}</span>
                    </div>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px;color:#6b7280;font-size:14px;">此驗證碼有效期為 <strong>10 分鐘</strong>。</p>
              <p style="margin:0;color:#6b7280;font-size:14px;">若非您本人操作，請忽略此郵件，您的帳號不會受影響。</p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f9fafb;padding:20px 40px;border-top:1px solid #e5e7eb;">
              <p style="margin:0;color:#9ca3af;font-size:12px;text-align:center;">此郵件由系統自動發送，請勿直接回覆。</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
        text: `您的小跑豬家具專線登入驗證碼為: ${otp}

此驗證碼有效期為 10 分鐘。
若非您本人操作，請忽略此郵件。`,
      });

      if (!result.success) {
        if (result.smtpNotConfigured) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Email 服務尚未設定，請聯繫管理員" });
        }
        // Return the actual error message so it shows up in the UI for debugging
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: result.error || "Email 發送失敗，請稍後再試" });
      }

      return { success: true, message: "驗證碼已發送至您的信箱" };
    }),

  // Email OTP 登入 - 驗證 OTP
  verifyOtp: publicProcedure
    .input(z.object({ email: z.string().email(), otp: z.string().length(6), refCode: z.string().optional(), clientType: z.enum(["web", "app"]).default("web"), deviceName: z.string().max(128).optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const email = input.email.trim().toLowerCase();

      // Find valid OTP
      const now = new Date();
      const [otpRecord] = await db.select().from(emailOtps)
        .where(and(
          eq(emailOtps.email, email),
          eq(emailOtps.otp, input.otp),
          eq(emailOtps.used, false),
          gt(emailOtps.expiresAt, now),
        ))
        .limit(1);

      if (!otpRecord) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "驗證碼無效或已過期" });
      }

      // Mark OTP as used
      await db.update(emailOtps).set({ used: true }).where(eq(emailOtps.id, otpRecord.id));

      // Find or create user by email
      const openId = `email:${email}`;
      const existingUser = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

      let userName = email.split("@")[0];
      if (existingUser.length === 0) {
        // Create new user
        
        await upsertUser({
          openId,
          email,
          name: userName,
          loginMethod: "email",
          lastSignedIn: new Date(),
        });
        // Handle referral code
        if (input.refCode) {
          
          const referrer = await getUserByReferralCode(input.refCode);
          const newUser = await getUserByOpenId(openId);
          if (referrer && newUser && referrer.id !== newUser.id && !newUser.referrerId) {
            await updateUserProfile(newUser.id, { referrerId: referrer.id });
          }
        }
      } else {
        // Update last signed in
        
        await updateUserProfile(existingUser[0].id, { lastSignedIn: new Date() });
        userName = existingUser[0].name || userName;
      }

      // Create session token
      const token = await sdk.createSessionToken(openId, { name: userName });
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(COOKIE_NAME, token, cookieOptions);
      const user = await getUserByOpenId(openId);
      const appTokens = input.clientType === "app" && user ? await issueAppTokens(user, input.deviceName) : undefined;
      return { success: true, message: "登入成功", ...(appTokens ? { appTokens } : {}) };
    }),

  appToken: router({
    exchangeOAuthCode: publicProcedure.input(z.object({ provider: z.enum(["line", "apple", "google"]), code: z.string().min(32).max(256), deviceName: z.string().max(128).optional(), requireAdmin: z.boolean().optional() })).mutation(async ({ input }) => {
      try {
        return await exchangeAppOAuthCode(input);
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "第三方登入交換失敗" });
      }
    }),
    refresh: publicProcedure.input(z.object({ refreshToken: z.string().min(40).max(256), deviceName: z.string().max(128).optional() })).mutation(async ({ input }) => {
      const tokens = await rotateAppRefreshToken(input.refreshToken, input.deviceName);
      if (!tokens) throw new TRPCError({ code: "UNAUTHORIZED", message: "refresh token 無效、已撤銷或過期" });
      return tokens;
    }),
    logout: publicProcedure.input(z.object({ refreshToken: z.string().min(40).max(256) })).mutation(async ({ input }) => {
      await revokeAppRefreshToken(input.refreshToken);
      return { success: true } as const;
    }),
    sessions: protectedProcedure.query(({ ctx }) => listAppSessions(ctx.user.id)),
    revokeSession: protectedProcedure.input(z.object({ sessionId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await revokeAppSession(ctx.user.id, input.sessionId);
      return { success: true } as const;
    }),
  }),

  // 舊版 Email 直接登入端點已停用：不驗證 OTP 或密碼會允許以任意 Email 取得 session。
  // 保留 procedure 名稱僅為讓舊版客戶端取得明確的遷移錯誤，而不再建立或更新使用者 session。
  emailDirectLogin: publicProcedure
    .input(z.object({ email: z.string().email(), refCode: z.string().optional() }))
    .mutation(() => {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "此登入方式已停用，請改用 Email 驗證碼或密碼登入",
      });
    }),

  // Staging-only test login. This must never be usable in production and only
  // grants a session to an existing account explicitly supplied by infrastructure.
  stagingTestLogin: publicProcedure
    .input(z.object({
      email: z.string().email(),
      clientType: z.enum(["web", "app"]).default("web"),
      deviceName: z.string().max(128).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (!isStagingMode) {
        throw new TRPCError({ code: "FORBIDDEN", message: "測試登入僅限 staging 環境使用" });
      }

      const email = input.email.trim().toLowerCase();
      if (!getStagingTestLoginEmails().has(email)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "此帳號不在 staging 測試白名單中" });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const openId = `email:${email}`;
      const [user] = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
      if (!user) {
        throw new TRPCError({ code: "NOT_FOUND", message: "staging 隔離資料庫中找不到此測試帳號" });
      }

      const token = await sdk.createSessionToken(user.openId, { name: user.name || email });
      ctx.res.cookie(COOKIE_NAME, token, getSessionCookieOptions(ctx.req));
      const appTokens = input.clientType === "app" ? await issueAppTokens(user, input.deviceName) : undefined;
      return { success: true, message: "staging 測試登入成功", appTokens };
    }),

  // ─── Email + 密碼 註冊 ───
  register: publicProcedure
    .input(z.object({
      email: z.string().email(),
      password: z.string().min(8, "密碼至少 8 個字元"),
      name: z.string().min(1, "請輸入姓名").optional(),
      refCode: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const normalizedEmail = input.email.trim().toLowerCase();
      if (await getUserByEmail(normalizedEmail)) {
        throw new TRPCError({ code: "CONFLICT", message: "此 Email 已有會員帳號，請沿用原帳號登入或聯絡客服設定密碼" });
      }
      const openId = `email:${normalizedEmail}`;
      const existing = await db.select({ id: users.id }).from(users).where(eq(users.openId, openId)).limit(1);
      if (existing.length > 0) {
        throw new TRPCError({ code: "CONFLICT", message: "此 Email 已被註冊，請直接登入" });
      }

      const passwordHash = await bcrypt.hash(input.password, 12);
      const userName = input.name || input.email.split("@")[0];

      
      await upsertUser({
        openId,
        email: normalizedEmail,
        name: userName,
        role: "user",
        loginMethod: "email",
        lastSignedIn: new Date(),
      });

      // 儲存密碼 hash
      await db.update(users).set({ passwordHash }).where(eq(users.openId, openId));

      // 處理推薦碼
      if (input.refCode) {
        
        const referrer = await getUserByReferralCode(input.refCode);
        const newUser = await getUserByOpenId(openId);
        if (referrer && newUser && referrer.id !== newUser.id && !newUser.referrerId) {
          await updateUserProfile(newUser.id, { referrerId: referrer.id });
        }
      }

      // 自動登入
      const token = await sdk.createSessionToken(openId, { name: userName });
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(COOKIE_NAME, token, cookieOptions);

      return { success: true, message: "註冊成功，歡迎加入小跑豬！" };
    }),

  // ─── Email + 密碼 登入 ───
  emailPasswordLogin: publicProcedure
    .input(z.object({
      email: z.string().email(),
      password: z.string().min(1),
      refCode: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const email = input.email.trim().toLowerCase();
      // Count every attempt before identity lookup, including unknown and LINE-only accounts.
      const clientIp = getClientIp(ctx.req as any);
      const rlKey = `emailPasswordLogin:${clientIp}:${email}`;
      const rl = checkRateLimit(rlKey, 5, 60 * 1000);
      const ipRate = checkRateLimit(`emailPasswordLogin:ip:${clientIp}`, 5, 60 * 1000);
      if (!rl.allowed || !ipRate.allowed) {
        const resetInSec = Math.ceil((Math.max(rl.resetAt, ipRate.resetAt) - Date.now()) / 1000);
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: `登入嘗試次數過多，請 ${resetInSec} 秒後再試（建議使用忘記密碼功能）` });
      }
      // Email 是會員的聯絡與帳戶識別資料，不能假設每位設定過 Email 的會員
      // 都是以 `email:` 為 openId 建立。Apple／LINE 會員設定密碼後也應能登入。
      const user = await getUserByPasswordEmail(email);
      if (!user) {
        const contact = await getUserByEmail(email);
        // Contact lookup is for help only; never authenticates or merges an identity.
        if (!contact) throw new TRPCError({ code: "NOT_FOUND", message: "此 Email 尚未註冊，請先建立帳號" });
        if (!contact.passwordHash) {
          const provider = contact.loginMethod === "apple" ? "Apple" : contact.loginMethod === "line" ? "LINE" : "原本的登入方式";
          throw new TRPCError({ code: "BAD_REQUEST", message: `此帳號尚未設定 Email 密碼，請使用 ${provider} 登入，或聯絡客服協助。` });
        }
        throw new TRPCError({ code: "UNAUTHORIZED", message: "此 Email 的登入資料需要客服核對，請沿用原本的登入方式或使用會員編號於 App 登入" });
      }
      if (!user.isActive) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "帳號無法登入，請聯絡客服" });
      }

      // 外部登入建立的會員若尚未設定密碼，必須沿用原本的身份提供者登入；
      // 不會依 Email 自動合併帳戶或建立新身份。
      if (!user.passwordHash) {
        const provider = user.loginMethod === "apple" ? "Apple" : user.loginMethod === "line" ? "LINE" : "原本的登入方式";
        throw new TRPCError({ code: "BAD_REQUEST", message: `此帳號尚未設定 Email 密碼，請使用 ${provider} 登入後再設定，或聯絡客服協助。` });
      }

      const valid = await bcrypt.compare(input.password, user.passwordHash);
      if (!valid) {
        const remaining = rl.remaining;
        const hint = remaining <= 1 ? "（建議使用「忘記密碼」功能）" : "";
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: remaining > 0
            ? `密碼錯誤，還有 ${remaining} 次嘗試機會${hint}`
            : `密碼錯誤，已達到最大嘗試次數，請稍後再試或使用忘記密碼功能`,
        });
      }

      
      await updateUserProfile(user.id, { lastSignedIn: new Date() });

      const token = await sdk.createSessionToken(user.openId, { name: user.name || email.split("@")[0] });
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(COOKIE_NAME, token, cookieOptions);

      return { success: true, message: "登入成功" };
    }),

  // Explicit web/admin-app entry; credentials never provision or promote identities.
  memberPasswordLogin: publicProcedure
    .input(managementPasswordInput.omit({ clientType: true }))
    .mutation(async ({ input, ctx }) => {
      const { user } = await authenticateManagementPassword(input.identifier, input.password, ctx.req, false);
      // Legacy initial secrets are only accepted by the existing change-password workflow.
      if (mustChangeWarehousePassword(user)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "請先聯絡系統管理員設定新密碼" });
      await updateUserProfile(user.id, { lastSignedIn: new Date() });
      return { appTokens: await issueAppTokens(user, input.deviceName), needsLineBinding: false as const };
    }),

  managementPasswordLogin: publicProcedure
    .input(managementPasswordInput)
    .mutation(async ({ input, ctx }) => {
      const { user, permissions } = await authenticateManagementPassword(input.identifier, input.password, ctx.req);
      if (mustChangeWarehousePassword(user) && input.clientType === "web") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "此舊倉庫帳號需先於管理 App 變更初始密碼，或請系統管理員設定新密碼" });
      }
      await updateUserProfile(user.id, { lastSignedIn: new Date() });
      if (input.clientType === "app") {
        return { success: true, redirectTo: managementLanding(user.role, permissions), appTokens: await issueAppTokens(user, input.deviceName), mustChangePassword: mustChangeWarehousePassword(user) };
      }
      const token = await sdk.createSessionToken(user.openId, { name: user.name ?? "" });
      ctx.res.cookie(COOKIE_NAME, token, getSessionCookieOptions(ctx.req));
      return { success: true, redirectTo: managementLanding(user.role, permissions) };
    }),

  // Preserve native response contract; accept existing Email/memberNo/piggyId too.
  warehousePasswordLogin: publicProcedure
    .input(z.object({
      username: z.string().trim().min(1).max(320),
      password: z.string().min(1).max(128),
      deviceName: z.string().max(128).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { user, permissions } = await authenticateManagementPassword(input.username, input.password, ctx.req);
      const genericError = new TRPCError({ code: "UNAUTHORIZED", message: "帳號或密碼錯誤，請確認後再試" });
      if (!permissions.includes("warehouse_scan")) throw genericError;

      await updateUserProfile(user.id, { lastSignedIn: new Date() });
      await createActivityLog({
        action: "WAREHOUSE_PASSWORD_LOGIN",
        targetId: String(user.id),
        details: JSON.stringify({ channel: "admin_app", deviceName: input.deviceName ?? "RunPiggy Admin Warehouse" }),
        userId: user.id,
        userEmail: "",
      });
      return {
        appTokens: await issueAppTokens(user, input.deviceName ?? "RunPiggy Admin Warehouse"),
        mustChangePassword: mustChangeWarehousePassword(user),
        workspace: "warehouse" as const,
      };
    }),

  warehouseChangePassword: protectedProcedure
    .input(z.object({ currentPassword: z.string().min(8).max(128), newPassword: z.string().min(12, "新密碼至少 12 個字元").max(128) }))
    .mutation(async ({ ctx, input }) => {
      const username = ctx.user.openId.startsWith("warehouse:") ? ctx.user.openId.slice("warehouse:".length) : "";
      const user = username ? await getWarehousePasswordUser(username) : null;
      if (!user || user.id !== ctx.user.id || !isWarehousePasswordUser(user) || !user.passwordHash) {
        throw new TRPCError({ code: "FORBIDDEN", message: "此帳號不能使用倉庫密碼變更功能" });
      }
      if (!(await bcrypt.compare(input.currentPassword, user.passwordHash))) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "目前密碼錯誤" });
      }
      await completeWarehousePasswordChange(user.id, await bcrypt.hash(input.newPassword, 12));
      await createActivityLog({ action: "WAREHOUSE_PASSWORD_CHANGED", targetId: String(user.id), details: "{}", userId: user.id, userEmail: "" });
      return { success: true } as const;
    }),

  // 免責聲明條款（公開，客戶端建立集運單前顯示）
  getDisclaimer: publicProcedure
    .query(async () => {
      const DEFAULT_CLAUSES = [
        { num: 1, text: "請您誠實提供託運物品之真實品名、價值、數量等相關資訊，若因不實申報、隱瞞貨物性質導致貨物延誤、海關查驗、罰鍰或產生其他延伸費用，相關損失與費用均由您自行承擔。" },
        { num: 2, text: "傢俱、玻璃、陶瓷、大理石、岩板等易損物品，敬請託運人自行要求廠商加強包裝防護，運送過程中若發生破損，我方不予理賠。" },
        { num: 3, text: "海運服務僅配送至台灣指定地點，標準服務不含上樓、進門；如需上樓服務可另行加價，重物搬運請您主動協助配合。" },
        { num: 4, text: "超重貨物請您自行聯繫台灣當地堆高機業者協助作業，相關費用由您支付；如需堆高機聯繫資訊，可向配送司機詢問。" },
        { num: 5, text: "易碎品原則上不予承運，若您堅持託運並自行完善包裝，且自願承擔運送途中一切破碎、毀損風險，可視為例外情形。" },
        { num: 6, text: "本運送服務採保丟不保損約定，即僅對貨物遺失承擔約定責任，運送過程中因顛簸、碰撞等造成之破損、刮傷、變形等不在理賠範圍內。" },
      ];
      const raw = await getSettingByKey("disclaimer_clauses");
      if (!raw?.value) return { clauses: DEFAULT_CLAUSES };
      const val = typeof raw.value === "string" ? JSON.parse(raw.value) : raw.value;
      return { clauses: Array.isArray(val) ? val : DEFAULT_CLAUSES };
    }),

  // 錢包儲值免責聲明（公開，客戶開始儲值前顯示）
  getWalletDepositDisclaimer: publicProcedure
    .query(async () => {
      const DEFAULT_WALLET_DEPOSIT_CLAUSES = [
        { num: 1, text: "錢包餘額僅限消費使用，不可提現或轉出至任何外部帳戶。" },
        { num: 2, text: "儲值後不可轉讓給其他帳號，也不可用於任何商業目的。" },
        { num: 3, text: "儲值金額不可兌換現金，亦不計息。" },
        { num: 4, text: "帳號停用時，未使用餘額依本公司服務條款處理，不保證退款。" },
        { num: 5, text: "儲值實際入帳時間依審核流程而定，一般為 1 至 3 個工作日。" },
        { num: 6, text: "本公司保留對儲值金額進行審核的權利，如發現異常儲值將不予入帳。" },
      ];
      const raw = await getSettingByKey("wallet_deposit_disclaimer_clauses");
      if (!raw?.value) return { clauses: DEFAULT_WALLET_DEPOSIT_CLAUSES };
      const val = typeof raw.value === "string" ? JSON.parse(raw.value) : raw.value;
      return { clauses: Array.isArray(val) && val.length > 0 ? val : DEFAULT_WALLET_DEPOSIT_CLAUSES };
    }),
});

// ─── 修改密碼（需登入）─── 放在 authRouter 中，這裡僅做重設密碼（透過 email OTP 驗證後）
export { };
