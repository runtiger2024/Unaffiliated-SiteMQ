/**
 * LINE OAuth Callback Route
 * Handles both:
 * 1. LINE account binding for logged-in users (state starts with userId_)
 * 2. LINE Login / Register for non-logged-in users (state starts with "login_")
 */
import express from "express";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { getSettingByKey, getUserByLineId, linkLineAccount, upsertUser } from "./db";
import { getSessionCookieOptions } from "./_core/cookies";
import { sdk } from "./_core/sdk";

export const lineCallbackRouter = express.Router();

lineCallbackRouter.get("/api/line/callback", async (req, res) => {
  const code = req.query.code as string;
  const state = req.query.state as string;
  const error = req.query.error as string;

  // Handle LINE error response
  if (error) {
    console.error("[LINE Callback] Error from LINE:", error, req.query.error_description);
    return res.redirect(`/?line_error=${encodeURIComponent(error)}`);
  }

  if (!code || !state) {
    return res.status(400).send("Missing code or state");
  }

  try {
    // Get LINE settings from DB
    const channelIdSetting = await getSettingByKey("line_channel_id");
    const channelSecretSetting = await getSettingByKey("line_channel_secret");

    if (!channelIdSetting?.value || !channelSecretSetting?.value) {
      console.error("[LINE Callback] LINE Login not configured");
      return res.redirect(`/?line_error=not_configured`);
    }

    // Determine redirect URI from state
    // state format: "{userId}_{timestamp}" for binding, "login_{origin_encoded}_{timestamp}" for login
    const isLoginFlow = state.startsWith("login_");
    let origin = `${req.protocol}://${req.get("host")}`;

    let refCode: string | undefined;
    if (isLoginFlow) {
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
    }

    const redirectUri = `${origin}/api/line/callback`;

    // Exchange code for access token
    const tokenRes = await fetch("https://api.line.me/oauth2/v2.1/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: channelIdSetting.value as string,
        client_secret: channelSecretSetting.value as string,
      }),
    });

    if (!tokenRes.ok) {
      const err = await tokenRes.text();
      console.error("[LINE Callback] Token exchange failed:", err);
      return res.redirect(`/?line_error=token_failed`);
    }

    const tokenData = await tokenRes.json();

    // Get LINE user profile
    const profileRes = await fetch("https://api.line.me/v2/profile", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!profileRes.ok) {
      console.error("[LINE Callback] Profile fetch failed");
      return res.redirect(`/?line_error=profile_failed`);
    }

    const profile = await profileRes.json();
    const lineUserId = profile.userId as string;
    const displayName = profile.displayName as string;
    const pictureUrl = profile.pictureUrl as string | undefined;

    if (isLoginFlow) {
      // ── LINE Login / Register Flow ──
      // Check if a user with this LINE ID already exists
      let user = await getUserByLineId(lineUserId);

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
        user = await getUserByLineId(lineUserId) ?? undefined;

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
            user = await getUserByLineId(lineUserId) ?? undefined;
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
            console.error("[Referral] LINE: Failed to bind referral", e);
          }
        }
      } else {
        // Existing user: update last signed in
        await import("./db").then(db =>
          db.updateUserProfile(user!.id, { lastSignedIn: new Date() })
        );
      }

      if (!user) {
        console.error("[LINE Callback] Failed to create/find user");
        return res.redirect(`/?line_error=user_creation_failed`);
      }

      // Get the full user record to get openId
      const fullUser = await import("./db").then(db => db.getUserById(user!.id));
      if (!fullUser?.openId) {
        return res.redirect(`/?line_error=no_openid`);
      }

      // Create session token
      const sessionToken = await sdk.createSessionToken(fullUser.openId, {
        name: displayName,
        expiresInMs: ONE_YEAR_MS,
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });

      console.log(`[LINE Callback] LINE Login success for user ${user.id} (${displayName})`);
      return res.redirect("/dashboard");
    } else {
      // ── LINE Account Binding Flow (for logged-in users) ──
      // The state is "{userId}_{timestamp}" - we need the session to identify the user
      // The linkAccount mutation handles the actual binding via tRPC
      // This route just redirects back to the profile page with the code
      // The frontend Profile.tsx calls trpc.line.linkAccount with the code
      const returnUrl = `/dashboard/profile?line_code=${encodeURIComponent(code)}&line_state=${encodeURIComponent(state)}&line_origin=${encodeURIComponent(origin)}`;
      return res.redirect(returnUrl);
    }
  } catch (error) {
    console.error("[LINE Callback] Unexpected error:", error);
    return res.redirect(`/?line_error=unexpected`);
  }
});
