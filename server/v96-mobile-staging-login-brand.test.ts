import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const projectRoot = process.cwd();
const mobileRoot = path.resolve(projectRoot, "..", "piggy-mobile");
const read = (filePath: string) => fs.readFileSync(filePath, "utf8");

describe("Android preview staging login and original branding", () => {
  it("發放 staging 白名單 App token，但保留正式環境封鎖條件", () => {
    const source = read(path.join(projectRoot, "server/routers/public.ts"));
    expect(source).toContain('clientType: z.enum(["web", "app"]).default("web")');
    expect(source).toContain('const appTokens = input.clientType === "app" ? await issueAppTokens(user, input.deviceName) : undefined;');
    expect(source).toContain('if (!isStagingMode)');
    expect(source).toContain('getStagingTestLoginEmails().has(email)');
  });

  it("Expo client 僅在 preview staging 顯示測試登入並保存 Bearer token", () => {
    const source = read(path.join(mobileRoot, "src/api/client.ts"));
    const login = read(path.join(mobileRoot, "app/login.tsx"));
    expect(source).toContain('process.env.EXPO_PUBLIC_STAGING_MODE === "true"');
    expect(source).toContain('baseUrl.includes("runpiggy-staging.onrender.com")');
    expect(source).toContain('public.stagingTestLogin');
    expect(source).toContain('await tokenStore.save(result.appTokens.accessToken, result.appTokens.refreshToken)');
    expect(source).toContain('export function normalizeAppPage');
    expect(source).toContain('items: page.items ?? page.data ?? []');
    expect(login).toContain('appAuth.isStagingPreview');
    expect(login).toContain('appAuth.stagingPreviewEmail');
    expect(login).toContain('staging-preview-test-login');
    expect(login).toContain('使用預覽測試登入');
  });

  it("登入後首頁可相容 staging App API 的 data 分頁外層，不誤顯示連線失敗", () => {
    const home = read(path.join(mobileRoot, "app/index.tsx"));
    expect(home).toContain('(notifications.items ?? []).filter');
    expect(home).toContain('value.items?.length ?? 0');
  });

  it("客戶端共用安全區域與網站版品牌設計系統已套用至所有核心畫面", () => {
    const ui = read(path.join(mobileRoot, "src/ui/PiggyScreen.tsx"));
    const tokens = read(path.join(mobileRoot, "src/ui/piggy.ts"));
    expect(ui).toContain('SafeAreaView');
    expect(ui).toContain('edges = ["top", "left", "right"]');
    expect(tokens).toContain('primary: "#2563EB"');
    expect(tokens).toContain('canvas: "#F4F7FB"');
    for (const screen of ["login.tsx", "index.tsx", "packages.tsx", "package-prealert.tsx", "shipments.tsx", "shipment-create.tsx", "notifications.tsx", "wallet.tsx", "profile.tsx"]) {
      const source = read(path.join(mobileRoot, "app", screen));
      expect(source).toMatch(/Piggy(SafeArea|ScrollScreen)/);
      expect(source).toContain('PiggyBrandHeader');
    }
  });

  it("登入、開啟畫面與 Android 圖示均使用原版小跑豬 LOGO", () => {
    const login = read(path.join(mobileRoot, "app/login.tsx"));
    const appConfig = JSON.parse(read(path.join(mobileRoot, "app.json")));
    expect(login).toContain('piggy-original-logo.png');
    expect(login).toContain('resizeMode="contain"');
    expect(appConfig.expo.icon).toBe("./assets/piggy-app-icon.png");
    expect(appConfig.expo.splash.image).toBe("./assets/piggy-original-logo.png");
    expect(appConfig.expo.splash.resizeMode).toBe("contain");
    expect(appConfig.expo.android.adaptiveIcon.foregroundImage).toBe("./assets/piggy-app-icon.png");
  });

  it("preview 固定 staging 且 production 明確關閉 staging 測試登入", () => {
    const eas = JSON.parse(read(path.join(mobileRoot, "eas.json")));
    expect(eas.build.preview.env.EXPO_PUBLIC_STAGING_MODE).toBe("true");
    expect(eas.build.preview.env.EXPO_PUBLIC_API_BASE_URL).toBe("https://runpiggy-staging.onrender.com");
    expect(eas.build.production.env.EXPO_PUBLIC_STAGING_MODE).toBe("false");
  });
});
