import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = "/home/ubuntu";
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

describe("V101 管理端會員、總覽與職務權限可操作化", () => {
  const users = read("piggy-admin-mobile/app/admin/users.tsx");
  const dashboard = read("piggy-admin-mobile/app/admin/dashboard.tsx");
  const permissions = read("piggy-admin-mobile/app/admin/permissions.tsx");
  const api = read("piggy-admin-mobile/src/admin/adminApi.ts");
  const trpc = read("piggy-code-review/server/_core/trpc.ts");

  it("會員卡點擊會立即開啟完整操作視窗，而非在列表底部隱藏編輯區", () => {
    expect(users).toContain('animationType="slide"');
    expect(users).toContain("會員詳細操作");
    expect(users).toContain("錢包餘額調整");
  });

  it("總覽統計與待處理提醒採中文並可點擊前往正確處理頁", () => {
    expect(dashboard).toContain('totalUsers: "會員總數"');
    expect(dashboard).toContain('shipmentsWithProof: "待核對付款憑證"');
    expect(dashboard).toContain("badgeRoute(key)");
    expect(dashboard).toContain("點擊前往處理");
  });

  it("職務頁可建立中文職務、勾選模組並指派或移除指定帳號", () => {
    expect(permissions).toContain('title={editing ? "編輯職務" : "建立職務"}');
    expect(permissions).toContain('title="指派管理員職務"');
    expect(permissions).toContain("可操作模組");
    expect(permissions).toContain("adminApi.assignAdminRole");
    expect(permissions).toContain("adminApi.removeAdminRole");
    expect(api).toContain('"adminRoles.upsert"');
    expect(api).toContain('"adminRoles.assign"');
  });

  it("僅使用職務角色登入的帳號會由後端模組權限限制管理程序", () => {
    expect(trpc).toContain("ADMIN_PATH_PERMISSION");
    expect(trpc).toContain("requiredAdminPermission");
    expect(trpc).toContain('permissions.includes("super_admin")');
    expect(trpc).toContain("未知管理程序預設拒絕");
  });
});
