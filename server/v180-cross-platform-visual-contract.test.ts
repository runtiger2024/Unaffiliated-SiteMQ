import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V180 跨平台視覺系統契約", () => {
  it("客戶端與管理端共用新版小跑豬品牌色、圓角與狀態色", () => {
    for (const relative of ["../piggy-mobile/src/ui/piggy.ts", "../piggy-admin-mobile/src/ui/piggy.ts"]) {
      const token = read(relative);
      expect(token).toContain('primary: "#3156D3"');
      expect(token).toContain('primaryDark: "#203EAA"');
      expect(token).toContain('accent: "#F06B4E"');
      expect(token).toContain("card: 22");
      expect(token).toContain("control: 15");
      expect(token).toContain("pill: 999");
    }
  });

  it("客戶端核心物流頁保留現代 Hero、原生圖示與正式流程入口", () => {
    const home = read("../piggy-mobile/app/index.tsx");
    const packages = read("../piggy-mobile/app/packages.tsx");
    const calculator = read("../piggy-mobile/app/calculator.tsx");
    const profile = read("../piggy-mobile/app/profile.tsx");
    const login = read("../piggy-mobile/app/login.tsx");
    const notifications = read("../piggy-mobile/app/notifications.tsx");
    const wallet = read("../piggy-mobile/app/wallet.tsx");
    const shipments = read("../piggy-mobile/app/shipments.tsx");
    const notes = read("../piggy-mobile/app/notes.tsx");
    expect(home).toContain('import { Ionicons } from "@expo/vector-icons"');
    expect(home).toContain("styles.hero");
    expect(home).toContain("一鍵複製倉庫地址");
    expect(packages).toContain('name={canShip ? "archive-outline" : "cube-outline"}');
    expect(packages).toContain("合併包裹並申請集運");
    expect(calculator).toContain("Math.round(result.finalTotal)");
    expect(calculator).toContain("產生 PDF 報價並分享");
    expect(profile).toContain('name="person"');
    expect(profile).toContain("LINE 綁定完成");
    expect(login).toContain("styles.logoHalo");
    expect(login).toContain("使用 LINE 登入／註冊");
    expect(login).toContain("使用 Google／Gmail 登入／註冊");
    expect(login).toContain("AppleAuthentication.AppleAuthenticationButton");
    expect(notifications).toContain("您有 ${unreadCount} 則未讀提醒");
    expect(notifications).toContain("markAllRead");
    expect(wallet).toContain('name="wallet-outline"');
    expect(wallet).toContain("申請充值餘額");
    expect(wallet).toContain("Math.round(Number(item.amount))");
    expect(shipments).toContain("目前有 ${items.length} 張集運單");
    expect(shipments).toContain('name="boat-outline"');
    expect(shipments).toContain("重新開啟${retryGateway === \"ecpay\" ? \"綠界\" : \"藍新\"}付款頁");
    expect(notes).toContain("目前有 ${notes.length} 篇公開分享");
    expect(notes).toContain("reportContent");
    expect(notes).toContain("blockCommunityUser");
  });

  it("管理端工作台與倉庫掃碼入口使用原生圖示且維持作業路由", () => {
    const dashboard = read("../piggy-admin-mobile/app/admin/dashboard.tsx");
    const warehouse = read("../piggy-admin-mobile/app/admin/warehouse.tsx");
    const packages = read("../piggy-admin-mobile/app/admin/packages.tsx");
    const shipments = read("../piggy-admin-mobile/app/admin/shipments.tsx");
    const users = read("../piggy-admin-mobile/app/admin/users.tsx");
    const rates = read("../piggy-admin-mobile/app/admin/rates.tsx");
    const settings = read("../piggy-admin-mobile/app/admin/settings.tsx");
    const content = read("../piggy-admin-mobile/app/admin/content.tsx");
    const permissions = read("../piggy-admin-mobile/app/admin/permissions.tsx");
    const quote = read("client/src/pages/Quote.tsx");
    const home = read("client/src/pages/Home.tsx");
    const userDashboard = read("client/src/components/UserDashboardLayout.tsx");
    const adminDashboard = read("client/src/components/AdminDashboardLayout.tsx");
    const faq = read("client/src/pages/Faq.tsx");
    const about = read("client/src/pages/About.tsx");
    expect(dashboard).toContain('name="speedometer-outline"');
    expect(dashboard).toContain("badgeRoute(key)");
    expect(warehouse).toContain('name="scan-outline"');
    expect(warehouse).toContain('name="camera-outline"');
    expect(warehouse).toContain("確認入庫並通知會員");
    expect(packages).toContain("包裹作業中心");
    expect(packages).toContain("批量更新並通知");
    expect(packages).toContain('pathname: "/admin/package-detail"');
    expect(shipments).toContain("集運作業工作台");
    expect(shipments).toContain("批量報關 PDF");
    expect(shipments).toContain("AdminFullScreenForm");
    expect(users).toContain("會員服務工作台");
    expect(users).toContain("匯出會員資料 CSV 並分享");
    expect(users).toContain("確認合併帳號");
    expect(rates).toContain("計費與偏遠地區工作台");
    expect(rates).toContain("儲存偏遠地區規則");
    expect(rates).toContain("測試偏遠地區判別");
    expect(settings).toContain("中文設定管理中樞");
    expect(settings).toContain("確認並儲存設定");
    expect(settings).toContain("敏感第三方密鑰不會顯示或儲存在 App");
    expect(content).toContain("內容與服務工作台");
    expect(content).toContain("確認並儲存內容");
    expect(content).toContain("AdminFullScreenForm");
    expect(permissions).toContain("管理員職務與權限工作台");
    expect(permissions).toContain("一鍵建立倉庫人員職務");
    expect(permissions).toContain("指派管理員職務");
    expect(quote).toContain("RUN PIGGY · QUOTE");
    expect(quote).toContain("偏遠地區派送費");
    expect(quote).toContain("calculateSea");
    expect(home).toContain("RUN PIGGY · SMART QUOTE");
    expect(home).toContain("calculateSeaExpress");
    expect(home).toContain("系統自動判別偏遠地區");
    expect(home).toContain("正在同步倉庫與費率資訊…");
    expect(userDashboard).toContain("RUN PIGGY · MEMBER");
    expect(userDashboard).toContain("運費試算器");
    expect(userDashboard).toContain("badgeCounts");
    expect(adminDashboard).toContain("RUN PIGGY · ADMIN");
    expect(adminDashboard).toContain("myPermissions");
    expect(adminDashboard).toContain("尚未取得管理權限");
    expect(faq).toContain("RUN PIGGY · SUPPORT");
    expect(faq).toContain("正在同步常見問題…");
    expect(faq).toContain("public.faqs");
    expect(about).toContain("RUN PIGGY · ABOUT");
    expect(about).toContain("正在同步服務資訊…");
    expect(about).toContain("public.content");
  });

  it("網頁版使用相同品牌主色、圓角與可重用視覺表面類別", () => {
    const css = read("client/src/index.css");
    expect(css).toContain("小跑豬跨平台品牌色系");
    expect(css).toContain("--radius: 0.9375rem");
    expect(css).toContain("--primary: oklch(0.485 0.195 269)");
    expect(css).toContain(".piggy-surface");
    expect(css).toContain(".piggy-interactive");
  });
});
