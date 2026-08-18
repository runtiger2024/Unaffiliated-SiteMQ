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
    expect(login).toContain('白名單測試登入（僅測試用）');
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
    expect(tokens).toContain('primary: "#3156D3"');
    expect(tokens).toContain('canvas: "#F6F8FC"');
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
    expect(calculator).toContain("運費以「重量費」與「材積費」取較高者計費");
    expect(calculator).toContain("超長費");
    expect(calculator).toContain("超重費");
    expect(calculator).toContain("逐件包裹計價公式");
  });

  it("會員中心整合會員編號、錢包、集運、通知與包裹預報入口", () => {
    const profile = read(path.join(mobileRoot, "app/profile.tsx"));
    expect(profile).toContain("我的會員編號");
    expect(profile).toContain('router.push("/wallet")');
    expect(profile).toContain('router.push("/shipments")');
    expect(profile).toContain('router.push("/notifications")');
    expect(profile).toContain('router.push("/package-prealert")');
    expect(profile).toContain('router.push("/recipients")');
  });

  it("App 品類色彩與備註沿用正式網站管理後台的 category color、description 與排序設定", () => {
    const tokenSource = read(path.join(mobileRoot, "src/ui/piggy.ts"));
    const client = read(path.join(mobileRoot, "src/api/client.ts"));
    const home = read(path.join(mobileRoot, "app/index.tsx"));
    const calculator = read(path.join(mobileRoot, "app/calculator.tsx"));
    expect(tokenSource).toContain("export function categoryTheme");
    expect(client).toContain("description?: string");
    expect(client).toContain("categoryOrder?: string[]");
    expect(home).toContain("categoryTheme(key, value?.color)");
    expect(home).toContain("value?.description");
    expect(calculator).toContain("categoryTheme(key, category?.color)");
    expect(calculator).toContain("category?.description");
  });

  it("包裹狀態、試算 CBM 模式與計費依據均以中文清楚呈現", () => {
    const labels = read(path.join(mobileRoot, "src/lib/statusLabels.ts"));
    const packages = read(path.join(mobileRoot, "app/packages.tsx"));
    const calculator = read(path.join(mobileRoot, "app/calculator.tsx"));
    expect(labels).toContain('PENDING: "待入庫"');
    expect(labels).toContain('RECEIVED: "已入庫"');
    expect(packages).toContain("packageStatusLabel(item.status)");
    expect(calculator).toContain('"輸入體積（CBM）"');
    expect(calculator).toContain('calcMethod: "cbm"');
    expect(calculator).toContain("本商品以重量費計費");
    expect(calculator).toContain("本商品以材積費計費");
  });

  it("錢包充值與常用收件人使用 owner-bound App API，並保留免責聲明、憑證、偏遠地區與集運帶入流程", () => {
    const appApi = read(path.join(projectRoot, "server/appApiRoute.ts"));
    const client = read(path.join(mobileRoot, "src/api/client.ts"));
    const deposit = read(path.join(mobileRoot, "app/wallet-deposit.tsx"));
    const recipients = read(path.join(mobileRoot, "app/recipients.tsx"));
    const shipmentCreate = read(path.join(mobileRoot, "app/shipment-create.tsx"));
    expect(appApi).toContain('"/api/v1/wallet/deposit"');
    expect(appApi).toContain('"/api/v1/recipients"');
    expect(client).toContain('walletDepositDisclaimer');
    expect(client).toContain('createWalletDeposit');
    expect(client).toContain('createRecipient');
    expect(client).toContain('detectRemoteArea');
    expect(deposit).toContain("充值免責聲明");
    expect(deposit).toContain("proofImageBase64");
    expect(recipients).toContain("偏遠地區");
    expect(recipients).toContain('selectForShipment');
    expect(shipmentCreate).toContain('router.push("/recipients?selectForShipment=1")');
    expect(shipmentCreate).toContain("resolveRemoteArea");
    expect(shipmentCreate).toContain("deliveryLocationRate: remoteRate");
    expect(shipmentCreate).toContain("deliveryLocationName: remoteName");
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
