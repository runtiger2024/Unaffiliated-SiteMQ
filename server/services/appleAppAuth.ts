import { createRemoteJWKSet, jwtVerify } from "jose";

const appleJwks = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));
const APPLE_ISSUER = "https://appleid.apple.com";
const CLIENT_AUDIENCES = ["com.runpiggy.client", "com.runpiggy.admin"];

export async function verifyAppleIdentityToken(identityToken: string, nonce?: string) {
  const { payload } = await jwtVerify(identityToken, appleJwks, {
    issuer: APPLE_ISSUER,
    audience: CLIENT_AUDIENCES,
  });
  if (nonce && payload.nonce !== nonce) throw new Error("Apple 登入 nonce 驗證失敗");
  if (typeof payload.sub !== "string" || !payload.sub) throw new Error("Apple identity token 缺少使用者識別碼");
  return {
    subject: payload.sub,
    email: typeof payload.email === "string" ? payload.email.toLowerCase() : undefined,
    emailVerified: payload.email_verified === true || payload.email_verified === "true",
  };
}
