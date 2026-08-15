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
    expect(screen).toContain("設定內容會依原有系統格式儲存");
    expect(screen).toContain("管理員帳號與權限");
  });

  it("管理員權限頁沿用正式 user/admin 後端契約，且可安全指派或移除管理員角色", () => {
    const screen = read("app/admin/permissions.tsx");
    const api = read("src/admin/adminApi.ts");
    expect(screen).toContain("目前系統以「一般會員／管理員」兩種角色");
    expect(screen).toContain("設為管理員");
    expect(screen).toContain("改為一般會員");
    expect(screen).toContain('role: "admin"');
    expect(api).toContain("admin.users.update");
  });

  it("工作台與設定捷徑均可進入權限頁，讓工作人員不需理解路由或英文鍵名", () => {
    const dashboard = read("app/admin/dashboard.tsx");
    const settings = read("app/admin/settings.tsx");
    expect(dashboard).toContain("管理員權限");
    expect(dashboard).toContain("/admin/permissions");
    expect(settings).toContain("/admin/permissions");
  });
});
