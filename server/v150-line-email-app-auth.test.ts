import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const publicRouter = readFileSync("/home/ubuntu/piggy-code-review/server/routers/public.ts", "utf8");
const callback = readFileSync("/home/ubuntu/piggy-code-review/server/lineCallback.ts", "utf8");
const handoff = readFileSync("/home/ubuntu/piggy-code-review/server/services/appOAuthHandoff.ts", "utf8");
const appApi = readFileSync("/home/ubuntu/piggy-code-review/server/appApiRoute.ts", "utf8");
const login = readFileSync("/home/ubuntu/piggy-mobile/app/login.tsx", "utf8");

describe("V150 LINE 主登入與發票 Email 補件", () => {
  it("LINE 原生登入只深連結短效單次交換碼，JWT 仍由 TLS 程序簽發", () => {
    expect(publicRouter).toContain("lineAppLoginUrl");
    expect(publicRouter).toContain("exchangeOAuthCode");
    expect(callback).toContain("completeAppOAuthState");
    expect(callback).toContain("?provider=line&code=");
    expect(callback).not.toContain("accessToken=");
    expect(callback).not.toContain("refreshToken=");
    expect(handoff).toContain("stateHash");
    expect(handoff).toContain("codeHash");
    expect(handoff).toContain("consumedAt");
  });

  it("LINE 或 Apple 新會員必須補齊未驗證的發票 Email 才可從 App 建立集運單", () => {
    expect(appApi).toContain("INVOICE_EMAIL_REQUIRED");
    expect(appApi).toContain('user.loginMethod === "line" || user.loginMethod === "apple"');
    expect(appApi).toContain("!user.email");
    expect(login).toContain("使用 LINE 登入／註冊");
    expect(login).toContain('router.replace(exchange.needsEmail ? "/email-setup" : "/")');
    expect(login).not.toContain("requestEmailOtp(email)");
  });
});
