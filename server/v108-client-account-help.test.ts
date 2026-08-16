import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V108 客戶端網站帳號協助交接", () => {
  const login = fs.readFileSync("/home/ubuntu/piggy-mobile/app/login.tsx", "utf8");
  const packageJson = fs.readFileSync("/home/ubuntu/piggy-mobile/package.json", "utf8");

  it("保留 App 的 Email OTP 登入主流程", () => {
    expect(login).toContain("appAuth.requestEmailOtp");
    expect(login).toContain("appAuth.verifyEmailOtp");
  });

  it("以系統瀏覽器交接官方網站帳號協助而非嵌入未驗證登入頁", () => {
    expect(packageJson).toContain('"expo-web-browser"');
    expect(login).toContain('import * as WebBrowser from "expo-web-browser"');
    expect(login).toContain("改由官方網站登入／帳號協助");
    expect(login).toContain('WebBrowser.openBrowserAsync("https://run-piggy.com")');
  });
});
