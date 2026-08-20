import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("V162 Google OAuth configuration readiness", () => {
  it("starts Google OAuth through the server so client IDs and secrets are not required in the App bundle", () => {
    const login = source("../piggy-mobile/app/login.tsx");
    const client = source("../piggy-mobile/src/api/client.ts");
    expect(login).toContain("appAuth.googleAppLoginUrl");
    expect(client).toContain('"public.googleAppLoginUrl"');
    expect(client).toContain('exchangeGoogleCode: (code: string, deviceName = "RunPiggy Mobile") => exchangeOAuthCodeOnce("google", code, deviceName)');
    expect(client).toContain('trpcMutation<OAuthExchangeResult>("public.appToken.exchangeOAuthCode", { provider, code, deviceName })');
  });

  it("shows a clear error only when the server reports Google OAuth is genuinely incomplete", () => {
    const login = source("../piggy-mobile/app/login.tsx");
    expect(login).toContain("if (!start.configured || !start.url)");
    expect(login).toContain("Google 登入尚未完成安全設定");
  });
});
