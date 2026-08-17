import { createRemoteJWKSet, jwtVerify } from "jose";
import { ENV } from "../_core/env";

const googleJwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export type VerifiedGoogleIdentity = {
  subject: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
};

function allowedAudiences(): string[] {
  return [ENV.googleAndroidClientId, ENV.googleIosClientId, ENV.googleWebClientId].filter(Boolean);
}

export async function verifyGoogleIdentityToken(identityToken: string, nonce?: string): Promise<VerifiedGoogleIdentity> {
  const audiences = allowedAudiences();
  if (audiences.length === 0) throw new Error("Google 登入尚未完成安全設定");
  const { payload } = await jwtVerify(identityToken, googleJwks, {
    issuer: GOOGLE_ISSUERS,
    audience: audiences,
  });
  if (typeof payload.sub !== "string" || !payload.sub) throw new Error("Google 身分主體無效");
  if (nonce && payload.nonce !== nonce) throw new Error("Google 登入 nonce 驗證失敗");
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : undefined;
  return {
    subject: payload.sub,
    email,
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === "string" ? payload.name : undefined,
    picture: typeof payload.picture === "string" ? payload.picture : undefined,
  };
}
