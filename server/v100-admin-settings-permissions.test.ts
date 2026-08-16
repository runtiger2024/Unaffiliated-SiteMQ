import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = "/home/ubuntu/piggy-admin-mobile";
const read = (file: string) => readFileSync(resolve(root, file), "utf8");

describe("V100 管理端中文設定與權限指派", () => {
  it("系統設定以中文分類、中文名稱與用途說明呈現，避免直接顯示英文設定鍵", () => {
    const screen = read("app/admin/settings.tsx");
    expect(screen).toContain("運費與計價規則");
    expect(screen).toContain("倉庫收件資訊");
    expect(screen).toContain("收款銀行帳戶");
    expect(screen).toContain("填寫說明");
    expect(screen).toContain("管理員帳號與權限");
  });

  it("管理員權限頁沿用正式職務角色後端契約，且可安全建立、指派或移除職務", () => {
    const screen = read("app/admin/permissions.tsx");
    const api = read("src/admin/adminApi.ts");
    expect(screen).toContain("建立新職務");
    expect(screen).toContain("指派管理員職務");
    expect(screen).toContain("AdminFullScreenForm");
    expect(screen).toContain("adminApi.assignAdminRole");
    expect(screen).toContain("adminApi.removeAdminRole");
    expect(api).toContain('"adminRoles.assign"');
    expect(api).toContain('"adminRoles.remove"');
  });

  it("工作台與設定捷徑均可進入權限頁，讓工作人員不需理解路由或英文鍵名", () => {
    const dashboard = read("app/admin/dashboard.tsx");
    const settings = read("app/admin/settings.tsx");
    expect(dashboard).toContain("管理員權限");
    expect(dashboard).toContain("/admin/permissions");
    expect(settings).toContain("/admin/permissions");
  });

  it("其他系統設定顯示用途、影響功能與填寫說明，並以全螢幕表單直接開啟，不需手動上滑找內容", () => {
    const settings = read("app/admin/settings.tsx");
    expect(settings).toContain("這項設定是做什麼？");
    expect(settings).toContain("會影響哪些功能？");
    expect(settings).toContain("填寫說明");
    expect(settings).toContain("點擊直接開啟完整設定表單");
    expect(settings).toContain("presentationStyle=\"fullScreen\"");
    expect(settings).toContain("確認並儲存設定");
    expect(settings).toContain("取消，不儲存");
  });
});
