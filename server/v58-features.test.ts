/** V58：用戶查找、全站 LINE 入口與多分箱建立回歸測試。 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const packagesRouterSrc = readFileSync(resolve(__dirname, "routers/admin/packages.ts"), "utf-8");
const calcRouterSrc = readFileSync(resolve(__dirname, "routers/calculator.ts"), "utf-8");
const dbSrc = readFileSync(resolve(__dirname, "db.ts"), "utf-8");
const homeSrc = readFileSync(resolve(__dirname, "../client/src/pages/Home.tsx"), "utf-8");
const appSrc = readFileSync(resolve(__dirname, "../client/src/App.tsx"), "utf-8");
const adminPackagesSrc = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"), "utf-8");
const lineFloatingSrc = readFileSync(resolve(__dirname, "../client/src/components/LineFloatingButton.tsx"), "utf-8");

describe("V58：管理端用戶查找", () => {
  it("DB helper 支援以會員編號或姓名搜尋用戶", () => {
    expect(dbSrc).toContain("export async function searchUserByKeyword");
    expect(dbSrc).toContain("users.memberNo");
    expect(dbSrc).toContain("users.name");
  });

  it("管理端包裹 router 提供 searchUsers procedure 並透過 listUsers 搜尋", () => {
    expect(packagesRouterSrc).toContain("searchUsers:");
    expect(packagesRouterSrc).toContain("listUsers({ page: 1, limit: 10, search: input.keyword })");
  });

  it("包裹建立表單支援會員搜尋與候選清單", () => {
    expect(adminPackagesSrc).toContain("memberNoSuggestions");
    expect(adminPackagesSrc).toContain("showSuggestions");
  });
});

describe("V58：倉庫資訊與 LINE 浮動按鈕", () => {
  it("首頁使用動態設定顯示倉庫收件資訊", () => {
    expect(homeSrc).toContain("useAuth");
    expect(homeSrc).toContain("小跑豬");
    expect(homeSrc).toContain("config?.warehouseInfo");
  });

  it("LINE 浮動按鈕由 calculator.config 讀取官方帳號網址並全站掛載", () => {
    expect(lineFloatingSrc).toContain("lineOfficialUrl");
    expect(appSrc).toContain("LineFloatingButton");
    expect(calcRouterSrc).toContain("lineOfficialUrl");
  });
});

describe("V58：多分箱建立與管理", () => {
  it("包裹建立 procedure 接受 boxes 陣列並提供分箱 CRUD router", () => {
    expect(packagesRouterSrc).toContain("boxes: z");
    expect(packagesRouterSrc).toContain("boxes: router");
    expect(packagesRouterSrc).toContain("create:");
    expect(packagesRouterSrc).toContain("list:");
  });

  it("包裹建立表單使用 createBoxes 並送出每箱尺寸、重量與計費類別", () => {
    expect(adminPackagesSrc).toContain("createBoxes");
    expect(adminPackagesSrc).toContain("emptyBox");
    expect(adminPackagesSrc).toContain("boxes: createBoxes");
    expect(adminPackagesSrc).toContain('type: b.type || "general"');
  });
});
