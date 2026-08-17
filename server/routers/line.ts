import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import { ENV } from "../_core/env";
import {
  getUserByLineId, linkLineAccount, unlinkLineAccount, getSettingByKey,
} from "../db";

export const lineRouter = router({
  // 取得 LINE Login URL
  getLoginUrl: protectedProcedure
    .input(z.object({ origin: z.string().url() }))
    .query(async ({ ctx, input }) => {
      const channelId = await getSettingByKey("line_channel_id");
      if (!channelId?.value) {
        return { url: null, configured: false };
      }
      assertAllowedOrigin(input.origin);
      const redirectUri = `${input.origin}/api/line/callback`;
      // Encode origin in state so the callback can reconstruct the correct redirect_uri
      // Format: "bind_{base64(JSON{userId,origin})}_{timestamp}"
      const stateData = { userId: ctx.user.id, origin: input.origin };
      const state = `bind_${Buffer.from(JSON.stringify(stateData)).toString("base64")}_${Date.now()}`;
      const url = `https://access.line.me/oauth2/v2.1/authorize?response_type=code&client_id=${channelId.value}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}&scope=profile%20openid`;
      return { url, configured: true };
    }),

  // LINE OAuth callback - 綁定帳號
  linkAccount: protectedProcedure
    .input(z.object({
      code: z.string(),
      origin: z.string().url(),
    }))
    .mutation(async ({ ctx, input }) => {
      assertAllowedOrigin(input.origin);
      const channelId = await getSettingByKey("line_channel_id");
      const channelSecret = await getSettingByKey("line_channel_secret");
      if (!channelId?.value || !channelSecret?.value) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "LINE Login 尚未設定" });
      }
      const redirectUri = `${input.origin}/api/line/callback`;
      // Exchange code for access token
      const tokenRes = await fetch("https://api.line.me/oauth2/v2.1/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: input.code,
          redirect_uri: redirectUri,
          client_id: channelId.value as string,
          client_secret: channelSecret.value as string,
        }),
      });
      if (!tokenRes.ok) {
        const err = await tokenRes.text();
        console.error("[LINE] Token exchange failed:", err);
        throw new TRPCError({ code: "BAD_REQUEST", message: "LINE 授權失敗，請重試" });
      }
      const tokenData = await tokenRes.json();
      // Get user profile
      const profileRes = await fetch("https://api.line.me/v2/profile", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (!profileRes.ok) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "無法取得 LINE 個人資料" });
      }
      const profile = await profileRes.json();
      const existing = await getUserByLineId(profile.userId);
      if (existing && existing.id !== ctx.user.id) {
        throw new TRPCError({ code: "CONFLICT", message: "此 LINE 帳號已綁定至其他會員，請聯繫客服協助處理" });
      }
      // Link account
      await linkLineAccount(ctx.user.id, {
        lineUserId: profile.userId,
        lineDisplayName: profile.displayName,
        linePictureUrl: profile.pictureUrl,
      });
      return { success: true, displayName: profile.displayName };
    }),

  // 解除 LINE 綁定
  unlinkAccount: protectedProcedure
    .mutation(async ({ ctx }) => {
      await unlinkLineAccount(ctx.user.id);
      return { success: true };
    }),

  // 取得當前用戶的 LINE 綁定狀態
  getStatus: protectedProcedure
    .query(async ({ ctx }) => {
      const user = ctx.user;
      return {
        linked: !!(user as any).lineUserId,
        displayName: (user as any).lineDisplayName || null,
        pictureUrl: (user as any).linePictureUrl || null,
        linkedAt: (user as any).lineLinkedAt || null,
      };
    }),
});

function assertAllowedOrigin(origin: string) {
  const parsed = new URL(origin);
  if (process.env.NODE_ENV === "test" && parsed.hostname.endsWith(".manus.space")) return;
  if (!ENV.appUrl || parsed.origin !== new URL(ENV.appUrl).origin) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "不受信任的網站來源" });
  }
}
