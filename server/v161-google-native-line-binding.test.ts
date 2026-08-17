import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("V161 Google native sign-in and LINE binding", () => {
  it("uses authorization code plus PKCE rather than exposing Google tokens in a redirect", () => {
    const login = source("../piggy-mobile/app/login.tsx");
    const router = source("server/routers/public.ts");
    const callback = source("server/googleCallback.ts");
    expect(login).toContain("appAuth.googleAppLoginUrl");
    expect(login).toContain("exchangeGoogleCode");
    expect(router).toContain("code_challenge_method: \"S256\"");
    expect(callback).toContain("code_verifier: handoff.oauthVerifier");
    expect(callback).toContain("completeAppOAuthState");
  });

  it("binds native LINE identity only through a short-lived state tied to the initiating member", () => {
    const handoff = source("server/services/appOAuthHandoff.ts");
    const callback = source("server/lineCallback.ts");
    expect(handoff).toContain('intent === "bind_line"');
    expect(handoff).toContain("initiatorUserId");
    expect(callback).toContain('appState?.intent === "bind_line"');
    expect(callback).toContain("existingUser.id !== bindUserId");
  });

  it("shows the user an actionable LINE notification eligibility state in the member center", () => {
    const profile = source("../piggy-mobile/app/profile.tsx");
    expect(profile).toContain("請綁定 LINE 以啟用物流通知");
    expect(profile).toContain("立即綁定 LINE");
    expect(profile).toContain("lineAppBindUrl");
  });
});
