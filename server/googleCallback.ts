import express from "express";
import { ENV } from "./_core/env";
import { completeAppOAuthState, getAppOAuthState } from "./services/appOAuthHandoff";
import { verifyGoogleIdentityToken } from "./services/googleAppAuth";
import { resolveGoogleIdentityUser } from "./services/googleIdentityLogin";

export const googleCallbackRouter = express.Router();

const GOOGLE_CALLBACK_URI = "https://run-piggy.com/api/auth/google/callback";

function appErrorRedirect(redirectUri: string, error: string) {
  return `${redirectUri}?provider=google&error=${encodeURIComponent(error)}`;
}

googleCallbackRouter.get("/api/auth/google/callback", async (req, res) => {
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const authorizationCode = typeof req.query.code === "string" ? req.query.code : "";
  const oauthError = typeof req.query.error === "string" ? req.query.error : "";

  try {
    const handoff = state ? await getAppOAuthState(state) : null;
    if (!handoff || handoff.provider !== "google" || !handoff.oauthVerifier || !handoff.oauthNonce) {
      return res.status(400).send("Google 登入狀態無效或已過期，請回到 App 重新開始。");
    }
    if (oauthError || !authorizationCode) return res.redirect(appErrorRedirect(handoff.redirectUri, oauthError || "authorization_cancelled"));
    if (!ENV.googleWebClientId || !ENV.googleWebClientSecret) return res.redirect(appErrorRedirect(handoff.redirectUri, "google_not_configured"));

    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: authorizationCode,
        client_id: ENV.googleWebClientId,
        client_secret: ENV.googleWebClientSecret,
        redirect_uri: GOOGLE_CALLBACK_URI,
        grant_type: "authorization_code",
        code_verifier: handoff.oauthVerifier,
      }),
    });
    const tokenPayload = await tokenResponse.json().catch(() => null) as { id_token?: string } | null;
    if (!tokenResponse.ok || !tokenPayload?.id_token) return res.redirect(appErrorRedirect(handoff.redirectUri, "token_exchange_failed"));

    const verified = await verifyGoogleIdentityToken(tokenPayload.id_token, handoff.oauthNonce);
    const user = await resolveGoogleIdentityUser(verified);
    const completed = await completeAppOAuthState({ provider: "google", state, userId: user.id });
    return res.redirect(`${completed.redirectUri}?provider=google&code=${encodeURIComponent(completed.code)}`);
  } catch (error) {
    console.error("[Google Callback] Native app handoff failed", error);
    return res.status(500).send("Google 登入暫時無法完成，請回到 App 稍後再試。");
  }
});
