import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import type { Express, Request, Response } from "express";
import * as db from "../db";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";

function getQueryParam(req: Request, key: string): string | undefined {
  const value = req.query[key];
  return typeof value === "string" ? value : undefined;
}

/** Parse state: supports both legacy base64(redirectUri) and new base64(JSON{origin,returnPath,refCode}) */
function parseState(state: string): { redirectUri: string; returnPath: string; refCode?: string } {
  try {
    const decoded = Buffer.from(state, "base64").toString("utf-8");
    // Try JSON first (new format)
    if (decoded.startsWith("{")) {
      const obj = JSON.parse(decoded) as { origin?: string; returnPath?: string; refCode?: string };
      const origin = obj.origin || "";
      const returnPath = obj.returnPath || "/";
      return {
        redirectUri: `${origin}/api/oauth/callback`,
        returnPath,
        refCode: obj.refCode,
      };
    }
    // Legacy format: state is the redirectUri directly
    return { redirectUri: decoded, returnPath: "/" };
  } catch {
    return { redirectUri: "", returnPath: "/" };
  }
}

export function registerOAuthRoutes(app: Express) {
  app.get("/api/oauth/callback", async (req: Request, res: Response) => {
    const code = getQueryParam(req, "code");
    const state = getQueryParam(req, "state");

    if (!code || !state) {
      res.status(400).json({ error: "code and state are required" });
      return;
    }

    try {
      const tokenResponse = await sdk.exchangeCodeForToken(code, state);
      const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);

      if (!userInfo.openId) {
        res.status(400).json({ error: "openId missing from user info" });
        return;
      }

      // Check if this is a new user (before upsert)
      const existingUser = await db.getUserByOpenId(userInfo.openId);
      const isNewUser = !existingUser;

      await db.upsertUser({
        openId: userInfo.openId,
        name: userInfo.name || null,
        email: userInfo.email ?? null,
        loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
        lastSignedIn: new Date(),
      });

      // If new user and refCode provided, bind referral relationship
      const { refCode, returnPath } = parseState(state);
      if (isNewUser && refCode) {
        try {
          const referrer = await db.getUserByReferralCode(refCode);
          if (referrer) {
            const newUser = await db.getUserByOpenId(userInfo.openId);
            if (newUser && newUser.id !== referrer.id) {
              await db.updateUserProfile(newUser.id, { referrerId: referrer.id });
              console.log(`[Referral] Bound user ${newUser.id} to referrer ${referrer.id} via code ${refCode}`);
            }
          }
        } catch (e) {
          console.error("[Referral] Failed to bind referral", e);
        }
      }

      const sessionToken = await sdk.createSessionToken(userInfo.openId, {
        name: userInfo.name || "",
        expiresInMs: ONE_YEAR_MS,
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });

      // Redirect to returnPath after login
      const redirectTo = returnPath && returnPath !== "/" ? returnPath : "/";
      res.redirect(302, redirectTo);
    } catch (error) {
      console.error("[OAuth] Callback failed", error);
      res.status(500).json({ error: "OAuth callback failed" });
    }
  });
}
