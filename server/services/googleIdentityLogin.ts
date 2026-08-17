import {
  createUserExternalIdentity,
  getUserByEmail,
  getUserByExternalIdentity,
  getUserByOpenId,
  touchUserExternalIdentity,
  updateUserProfile,
  upsertUser,
} from "../db";
import type { VerifiedGoogleIdentity } from "./googleAppAuth";

/**
 * Resolves a verified Google subject to one and only one local member.
 * Email is deliberately never used to silently merge accounts.
 */
export async function resolveGoogleIdentityUser(verified: VerifiedGoogleIdentity) {
  let user = await getUserByExternalIdentity("google", verified.subject);
  const openId = `google:${verified.subject}`;

  if (!user && verified.email) {
    const sameEmail = await getUserByEmail(verified.email);
    if (sameEmail) throw new Error("此 Google Email 已有會員帳號，請先使用原登入方式登入後再於帳號安全設定綁定 Google");
  }

  if (!user) {
    await upsertUser({
      openId,
      name: verified.name || "Google 使用者",
      avatar: verified.picture,
      email: verified.email,
      loginMethod: "google",
      lastSignedIn: new Date(),
    });
    user = await getUserByOpenId(openId);
    if (!user) throw new Error("無法建立 Google 會員");
    await createUserExternalIdentity({
      userId: user.id,
      provider: "google",
      subject: verified.subject,
      emailAtVerification: verified.email,
      emailVerified: verified.emailVerified,
    });
    if (verified.email && verified.emailVerified) await updateUserProfile(user.id, { emailVerified: true });
  } else {
    await Promise.all([
      touchUserExternalIdentity("google", verified.subject),
      updateUserProfile(user.id, { lastSignedIn: new Date() }),
    ]);
  }

  if (!user.isActive) throw new Error("Google 帳號無法使用");
  return user;
}
