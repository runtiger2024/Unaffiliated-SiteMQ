import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const apple = readFileSync("/home/ubuntu/piggy-code-review/server/services/appleAppAuth.ts", "utf8");
const handoff = readFileSync("/home/ubuntu/piggy-code-review/server/services/appOAuthHandoff.ts", "utf8");
const publicRouter = readFileSync("/home/ubuntu/piggy-code-review/server/routers/public.ts", "utf8");
const clientLogin = readFileSync("/home/ubuntu/piggy-mobile/app/login.tsx", "utf8");
const adminLogin = readFileSync("/home/ubuntu/piggy-admin-mobile/app/login.tsx", "utf8");

describe("V151 Apple 與管理端 LINE 身分流程", () => {
  it("Apple native identity token 必須驗證官方 JWK、issuer、audience 與選用 nonce", () => {
    expect(apple).toContain("https://appleid.apple.com/auth/keys");
    expect(apple).toContain('APPLE_ISSUER = "https://appleid.apple.com"');
    expect(apple).toContain('"com.runpiggy.client"');
    expect(apple).toContain('"com.runpiggy.admin"');
    expect(apple).toContain("payload.nonce !== nonce");
    expect(publicRouter).toContain("appleAppLogin");
    expect(clientLogin).toContain("AppleAuthentication.signInAsync");
  });

  it("管理端 LINE 回調使用獨立 deep link 並在簽發 JWT 前確認管理員角色", () => {
    expect(publicRouter).toContain('input.app === "admin" ? "piggy-admin://auth/complete"');
    expect(handoff).toContain("input.requireAdmin && user.role !== \"admin\"");
    expect(adminLogin).toContain('"piggy-admin://auth/complete"');
    expect(adminLogin).toContain("使用 LINE 管理員帳號登入");
    expect(handoff).not.toContain("redirectUri}?accessToken");
    expect(handoff).not.toContain("redirectUri}?refreshToken");
  });
});
