import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V165 管理端登出與上架識別契約", () => {
  it("管理端登出會撤銷遠端 Refresh Token，且遠端失敗仍清除本機憑證", () => {
    const adminApi = read("../piggy-admin-mobile/src/admin/adminApi.ts");
    const logoutStart = adminApi.indexOf("async logout() {");
    const logoutEnd = adminApi.indexOf("\n  },\n};", logoutStart);
    const logout = adminApi.slice(logoutStart, logoutEnd);

    expect(logoutStart).toBeGreaterThanOrEqual(0);
    expect(logout).toContain("const refreshToken = await tokenStore.refresh()");
    expect(logout).toContain('await bareMutation<{ success: true }>("public.appToken.logout", { refreshToken })');
    expect(logout).toContain("finally {");
    expect(logout).toContain("await tokenStore.clear()");
  });

  it("管理端上架清單與 Expo 設定使用相同識別與深連結 scheme", () => {
    const appConfig = read("../piggy-admin-mobile/app.json");
    const checklist = read("../piggy-admin-mobile/STORE_RELEASE_CHECKLIST.md");

    expect(appConfig).toContain('"bundleIdentifier": "com.runpiggy.admin"');
    expect(appConfig).toContain('"package": "com.runpiggy.admin"');
    expect(appConfig).toContain('"scheme": "piggy-admin"');
    expect(checklist).toContain("`com.runpiggy.admin`");
    expect(checklist).toContain("`piggy-admin://`");
    expect(checklist).not.toContain("`com.runpiggy.client`");
    expect(checklist).not.toContain("`piggy://`");
  });

  it("Heartbeat SDK 的 Forge 依賴已由後端環境型別明確宣告", () => {
    const env = read("server/_core/env.ts");
    expect(env).toContain("forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? \"\"");
    expect(env).toContain("forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? \"\"");
  });
});
