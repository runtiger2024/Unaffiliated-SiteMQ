/**
 * LINE OAuth Callback Route
 * Handles both:
 * 1. LINE account binding for logged-in users (state starts with userId_)
 * 2. LINE Login / Register for non-logged-in users (state starts with "login_")
 */
import express from "express";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { getSettingByKey, getUserByExternalIdentity, getUserByLineId, linkLineAccount, upsertUser } from "./db";
import { getSessionCookieOptions } from "./_core/cookies";
import { sdk } from "./_core/sdk";
import { completeAppOAuthState, getAppOAuthState } from "./services/appOAuthHandoff";
import { exchangeLineTokenWithSingleTransportRetry } from "./services/lineOAuthTransport";
import { isStagingMode } from "./_core/staging";
import { adminLineCallbackHandler, isAdminLineCallback } from "./services/adminLineLogin";

export const lineCallbackRouter = express.Router();

lineCallbackRouter.get("/api/line/callback", async (req, res) => {
  if (isAdminLineCallback(req)) return adminLineCallbackHandler(req, res);
  const code = req.query.code as string;
  const state = req.query.state as string;
  const error = req.query.error as string;
  const callbackFlow = !state ? "missing_state" : state.startsWith("app_") ? "app" : state.startsWith("login_") ? "login" : state.startsWith("bind_") ? "binding" : "legacy_binding";
  let stage = "request";
  let appRedirectUri = "com.runpiggy.client://auth/complete";

  if (!state) {
    return res.status(400).send("Missing code or state");
  }

  try {
    stage = "configuration";
    // Get LINE settings from DB
    const channelIdSetting = await getSettingByKey("line_channel_id");
    const channelSecretSetting = await getSettingByKey("line_channel_secret");

    if (!channelIdSetting?.value || !channelSecretSetting?.value) {
      console.error("[LINE Callback] LINE Login not configured");
      return state.startsWith("app_")
        ? res.redirect("piggy://auth/complete?provider=line&error=not_configured")
        : res.redirect("/?line_error=not_configured");
    }

    stage = "state";
    // Determine redirect URI from state
    // state format:
    //   "bind_{base64(JSON{userId,origin})}_{timestamp}" for binding (new)
    //   "{userId}_{timestamp}" for binding (legacy)
    //   "login_{base64(JSON{origin,refCode})}_{timestamp}" for login
    const isAppFlow = state.startsWith("app_");
    const appState = isAppFlow ? await getAppOAuthState(state.slice(4)) : null;
    if (appState?.redirectUri) appRedirectUri = appState.redirectUri;
    const isAppBindFlow = appState?.intent === "bind_line";
    const isLoginFlow = state.startsWith("login_") || (isAppFlow && !isAppBindFlow);
    const isBindFlow = state.startsWith("bind_");
    const redirectAppOrWebError = (errorCode: string) => {
      if (isAppFlow) {
        // App state 過期時仍必須返回目前 TestFlight 客戶端 scheme，讓 iOS
        // 可以結束授權工作階段並顯示可重試錯誤；舊 piggy scheme 已不由
        // com.runpiggy.client 的原生 build 註冊。
        return res.redirect(`${appRedirectUri}?provider=line&error=${encodeURIComponent(errorCode)}`);
      }
      return res.redirect(`/?line_error=${encodeURIComponent(errorCode)}`);
    };

    if (isAppFlow && !appState) {
      console.warn("[LINE Callback] App OAuth state expired or was not found", { callbackFlow });
      return redirectAppOrWebError("state_expired");
    }

    if (error) {
      console.warn("[LINE Callback] Provider rejected authorization", { callbackFlow, providerError: error });
      return redirectAppOrWebError("provider_rejected");
    }

    if (!code) {
      return redirectAppOrWebError("missing_code");
    }
    let origin = `${req.protocol}://${req.get("host")}`;
    let bindUserId: number | null = null;
    let refCode: string | undefined;

    if (isBindFlow) {
      // New bind format: "bind_{base64(JSON{userId,origin})}_{timestamp}"
      const firstUnderscore = state.indexOf("_");
      const lastUnderscore = state.lastIndexOf("_");
      if (firstUnderscore !== -1 && lastUnderscore > firstUnderscore) {
        const base64Part = state.substring(firstUnderscore + 1, lastUnderscore);
        try {
          const decoded = Buffer.from(base64Part, "base64").toString("utf-8");
          const obj = JSON.parse(decoded) as { userId?: number; origin?: string };
          if (obj.origin) origin = obj.origin;
          if (obj.userId) bindUserId = obj.userId;
        } catch {
          // fallback to host
        }
      }
    } else if (isLoginFlow) {
      // Extract origin from state: "login_{base64(JSON{origin,refCode})}_{timestamp}"
      // Also supports legacy: "login_{base64origin}_{timestamp}"
      const firstUnderscore = state.indexOf("_");
      const lastUnderscore = state.lastIndexOf("_");
      if (firstUnderscore !== -1 && lastUnderscore > firstUnderscore) {
        const base64Part = state.substring(firstUnderscore + 1, lastUnderscore);
        try {
          const decoded = Buffer.from(base64Part, "base64").toString("utf-8");
          // Try JSON first (new format)
          if (decoded.startsWith("{")) {
            const obj = JSON.parse(decoded) as { origin?: string; refCode?: string };
            if (obj.origin) origin = obj.origin;
            if (obj.refCode) refCode = obj.refCode;
          } else {
            // Legacy: plain URL
            origin = decoded;
          }
        } catch {
          // fallback to host
        }
      }
    } else {
      // Legacy bind format: "{userId}_{timestamp}" - extract userId from state
      const parts = state.split("_");
      if (parts.length >= 1) {
        const uid = parseInt(parts[0]);
        if (!isNaN(uid)) bindUserId = uid;
      }
    }

    // 原生 App state 是資料庫雜湊的一次性亂數，無法提供網頁 origin。
    // 授權請求與 token exchange 必須使用完全相同的 LINE 白名單 HTTPS callback。
    if (isAppFlow) {
      // Native state is opaque: the original server-held invitation must not be lost.
      refCode = appState?.refCode ?? undefined;
      origin = isStagingMode
        ? "https://runpiggy-staging.onrender.com"
        : "https://run-piggy.com";
    }
    const redirectUri = `${origin}/api/line/callback`;

    stage = "token_exchange";
    // Exchange code for access token
    const tokenRes = await exchangeLineTokenWithSingleTransportRetry({
      code,
      redirectUri,
      channelId: channelIdSetting.value as string,
      channelSecret: channelSecretSetting.value as string,
    });

    if (!tokenRes.ok) {
      const err = await tokenRes.text();
      console.error("[LINE Callback] Token exchange failed:", err);
      return redirectAppOrWebError("token_failed");
    }

    const tokenData = await tokenRes.json();

    stage = "profile";
    // Get LINE user profile
    const profileRes = await fetch("https://api.line.me/v2/profile", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!profileRes.ok) {
      console.error("[LINE Callback] Profile fetch failed");
      return redirectAppOrWebError("profile_failed");
    }

    const profile = await profileRes.json();
    const lineUserId = profile.userId as string;
    const displayName = profile.displayName as string;
    const pictureUrl = profile.pictureUrl as string | undefined;

    if (isAppBindFlow) {
      stage = "app_binding";
      const bindUserId = appState?.initiatorUserId;
      if (!bindUserId) return redirectAppOrWebError("invalid_binding_state");
      const existingUser = await getUserByLineId(lineUserId);
      if (existingUser && existingUser.id !== bindUserId) {
        return redirectAppOrWebError("binding_conflict");
      }
      await linkLineAccount(bindUserId, { lineUserId, lineDisplayName: displayName, linePictureUrl: pictureUrl });
      try {
        const handoff = await completeAppOAuthState({ provider: "line", state: state.slice(4), userId: bindUserId });
        return res.redirect(`${handoff.redirectUri}?provider=line&binding=success&code=${encodeURIComponent(handoff.code)}`);
      } catch (handoffError) {
        console.error("[LINE Callback] App binding handoff failed", handoffError);
        return redirectAppOrWebError("binding_handoff_failed");
      }
    }

    if (isLoginFlow) {
      stage = "user_resolution";
      // ── LINE Login / Register Flow ──
      // Check if a user with this LINE ID already exists
      // 優先使用 external identity，與 Google／Apple 的原生登入採用相同
      // 的使用者識別模型；舊資料仍以 lineUserId 相容讀取並於成功登入時補齊。
      let user = await getUserByExternalIdentity("line", lineUserId) ?? await getUserByLineId(lineUserId);

      let isNewUser = false;
      if (!user) {
        isNewUser = true;
        // New user: create account using LINE ID as openId prefix
        const openId = `line_${lineUserId}`;
        await upsertUser({
          openId,
          name: displayName,
          loginMethod: "line",
          lastSignedIn: new Date(),
        });
        user = await getUserByLineId(lineUserId) ?? null;

        if (!user) {
          // Link LINE account to the newly created user
          const newUser = await import("./db").then(db => db.getUserByOpenId(openId));
          if (newUser) {
            await linkLineAccount(newUser.id, {
              lineUserId,
              lineDisplayName: displayName,
              linePictureUrl: pictureUrl,
            });
            // Re-fetch user with LINE info
            user = await getUserByLineId(lineUserId) ?? null;
          }
        }

        // Bind referral relationship for new users
        if (refCode && user) {
          try {
            const db = await import("./db");
            const referrer = await db.getUserByReferralCode(refCode);
            if (referrer && referrer.id !== user.id) {
              await db.updateUserProfile(user.id, { referrerId: referrer.id });
              console.log(`[Referral] LINE: Bound user ${user.id} to referrer ${referrer.id} via code ${refCode}`);
            }
          } catch (e) {
            console.error("[LINE Callback] Referral binding failed", {
              stage: "referral",
              errorType: e instanceof Error ? e.name : "unknown",
            });
          }
        }
      } else {
        // Existing LINE user: refresh legacy LINE profile and lazily backfill the
        // external identity record before issuing a native App session.
        await linkLineAccount(user.id, {
          lineUserId,
          lineDisplayName: displayName,
          linePictureUrl: pictureUrl,
        });
        await import("./db").then(db => db.updateUserProfile(user!.id, { lastSignedIn: new Date() }));
      }

      if (!user) {
        console.error("[LINE Callback] Failed to create/find user");
        return redirectAppOrWebError("user_creation_failed");
      }

      // Native App callback only carries a one-time exchange code in its deep link.
      // App JWT and refresh tokens remain in the TLS exchange endpoint.
      if (isAppFlow) {
        stage = "app_handoff";
        try {
          const handoff = await completeAppOAuthState({ provider: "line", state: state.slice(4), userId: user.id });
          return res.redirect(`${handoff.redirectUri}?provider=line&code=${encodeURIComponent(handoff.code)}`);
        } catch (handoffError) {
          console.error("[LINE Callback] App handoff failed", handoffError);
          return redirectAppOrWebError("handoff_failed");
        }
      }

      // Get the full user record to get openId
      const fullUser = await import("./db").then(db => db.getUserById(user!.id));
      if (!fullUser?.openId) {
        return res.redirect(`/?line_error=no_openid`);
      }

      stage = "session";
      // Create session token
      const sessionToken = await sdk.createSessionToken(fullUser.openId, {
        name: displayName,
        expiresInMs: ONE_YEAR_MS,
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });

      console.log("[LINE Callback] Login completed", { callbackFlow });
      // Redirect admin users directly to admin panel
      const redirectPath = fullUser.role === "admin" ? "/admin" : "/dashboard";
      return res.redirect(redirectPath);
    } else {
      stage = "binding";
      // ── LINE Account Binding Flow (for logged-in users) ──
      // Complete the binding server-side to avoid double-use of the authorization code
      if (!bindUserId) {
        console.error("[LINE Callback] Binding flow: could not determine userId from state");
        return res.redirect(`/dashboard/profile?line_error=invalid_state`);
      }

      // Check if this LINE account is already linked to another user
      const existingUser = await getUserByLineId(lineUserId);
      if (existingUser && existingUser.id !== bindUserId) {
        console.warn("[LINE Callback] LINE account already linked to another account", { callbackFlow });
        return res.redirect(`/dashboard/profile?line_error=already_linked`);
      }

      // Complete the binding
      await linkLineAccount(bindUserId, {
        lineUserId,
        lineDisplayName: displayName,
        linePictureUrl: pictureUrl,
      });

      console.log("[LINE Callback] Binding completed", { callbackFlow });
      return res.redirect(`/dashboard/profile?line_success=1`);
    }
  } catch (error) {
    const errorCode = error instanceof Error && error.message.includes("外部登入身分")
      ? "external_identity_conflict"
      : error instanceof Error && error.message.includes("LINE 帳號已綁定")
        ? "line_identity_conflict"
        : "unexpected";
    console.error("[LINE Callback] Unexpected error", {
      callbackFlow,
      stage: typeof stage === "string" ? stage : "unknown",
      errorType: error instanceof Error ? error.name : "unknown",
      errorCode,
    });
    if (callbackFlow === "app") {
      return res.redirect(`${appRedirectUri}?provider=line&error=${errorCode}`);
    }
    return res.redirect(`/?line_error=unexpected`);
  }
});
