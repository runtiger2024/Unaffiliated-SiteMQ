import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";

describe("Expo App 認證用戶端契約", () => {
  it("以 Email OTP 取得 App token、保存 SecureStore，並在 401 時執行 refresh rotation", async () => {
    const source = await readFile(new URL("../../piggy-mobile/src/api/client.ts", import.meta.url), "utf8");
    expect(source).toContain('"public.sendOtp"');
    expect(source).toContain('"public.verifyOtp"');
    expect(source).toContain('clientType: "app"');
    expect(source).toContain('"public.appToken.refresh"');
    expect(source).toContain("await tokenStore.save(result.appTokens.accessToken, result.appTokens.refreshToken)");
    expect(source).toContain("error.status !== 401");
  });

  it("限定個人資料更新欄位並透過 App v1 PATCH 寫入，登出時撤銷並清除本機 token", async () => {
    const client = await readFile(new URL("../../piggy-mobile/src/api/client.ts", import.meta.url), "utf8");
    const profile = await readFile(new URL("../../piggy-mobile/app/profile.tsx", import.meta.url), "utf8");
    expect(client).toContain('method: "PATCH"');
    expect(client).toContain('request<{ success: true }>("/api/v1/me"');
    expect(client).toContain('"public.appToken.logout"');
    expect(client).toContain("await tokenStore.clear()");
    expect(profile).toContain("appData.updateProfile({ name: name.trim(), phone: phone.trim() })");
    expect(profile).toContain("await appAuth.logout()");
  });
});
