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

  it("App 底部主導覽提供首頁、包裹、運費試算、通知與會員中心的一鍵切換", () => {
    const nav = read(path.join(mobileRoot, "src/ui/PiggyBottomNav.tsx"));
    const shell = read(path.join(mobileRoot, "src/ui/PiggyScreen.tsx"));
    expect(nav).toContain('{ label: "首頁", route: "/"');
    expect(nav).toContain('{ label: "包裹", route: "/packages"');
    expect(nav).toContain('{ label: "試算", route: "/calculator"');
    expect(nav).toContain('{ label: "通知", route: "/notifications"');
    expect(nav).toContain('{ label: "會員", route: "/profile"');
    expect(shell).toContain("showBottomNav");
    expect(shell).toContain("PiggyBottomNav");
  });

  it("首頁的倉庫與收費資訊使用會員編號和正式網站設定，不硬編碼費率", () => {
    const appApi = read(path.join(projectRoot, "server/appApiRoute.ts"));
    const apiClient = read(path.join(mobileRoot, "src/api/client.ts"));
    const home = read(path.join(mobileRoot, "app/index.tsx"));
    expect(appApi).toContain("memberNo: u.memberNo");
    expect(apiClient).toContain('trpcQuery<CalculatorConfig>("calculator.config")');
    expect(home).toContain("小跑豬＋${memberNo}");
    expect(home).toContain("config?.warehouseInfo");
    expect(home).toContain("config?.rates?.categories");
  });

  it("運費試算復用正式網站 calculateSea API，顯示重量與材積取高、附加費和公式", () => {
    const apiClient = read(path.join(mobileRoot, "src/api/client.ts"));
    const calculator = read(path.join(mobileRoot, "app/calculator.tsx"));
    expect(apiClient).toContain('trpcMutation<SeaQuote>("calculator.calculateSea"');
    expect(calculator).toContain("比較重量與材積費用後取較高者");
    expect(calculator).toContain("超長費");
    expect(calculator).toContain("超重費");
    expect(calculator).toContain("公式：尺寸材積才數");
  });

  it("會員中心整合會員編號、錢包、集運、通知與包裹預報入口", () => {
    const profile = read(path.join(mobileRoot, "app/profile.tsx"));
    expect(profile).toContain("我的會員編號");
    expect(profile).toContain('router.push("/wallet")');
    expect(profile).toContain('router.push("/shipments")');
    expect(profile).toContain('router.push("/notifications")');
    expect(profile).toContain('router.push("/package-prealert")');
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
