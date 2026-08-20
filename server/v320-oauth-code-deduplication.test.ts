import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("V320：原生 OAuth 一次性交換碼去重", () => {
  const client = readFileSync(resolve(process.cwd(), "../piggy-mobile/src/api/client.ts"), "utf8");
  const complete = readFileSync(resolve(process.cwd(), "../piggy-mobile/app/auth/complete.tsx"), "utf8");

  it("登入頁與 Expo Router 回呼必須共用同一個 provider/code 交換 promise", () => {
    expect(client).toContain("const oauthCodeExchanges = new Map<string, Promise<OAuthExchangeResult>>();");
    expect(client).toContain("const key = `${provider}:${code}`;");
    expect(client).toContain("const existing = oauthCodeExchanges.get(key);");
    expect(client).toContain('exchangeLineCode: (code: string, deviceName = "RunPiggy Mobile") => exchangeOAuthCodeOnce("line", code, deviceName)');
  });

  it("失敗交換碼不得永久快取，成功回呼必須依實際平台標記裝置", () => {
    expect(client).toContain("oauthCodeExchanges.delete(key)");
    expect(complete).toContain('Platform.OS === "ios" ? "iOS" : "Android"');
  });
});
