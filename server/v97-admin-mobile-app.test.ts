import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const adminRoot = "/home/ubuntu/piggy-admin-mobile";
const read = (file: string) => readFileSync(resolve(adminRoot, file), "utf8");

describe("V97 管理端 App 架構與權限基線", () => {
  it("使用獨立管理端 App 識別，避免與客戶端 package 衝突", () => {
    const config = read("app.json");
    expect(config).toContain('"slug": "piggy-admin-mobile"');
    expect(config).toContain('"bundleIdentifier": "com.runpiggy.admin"');
    expect(config).toContain('"package": "com.runpiggy.admin"');
  });

  it("管理端 API 使用 Bearer token 呼叫既有 adminProcedure 並在 401 時 refresh", () => {
    const source = read("src/admin/adminApi.ts");
    expect(source).toContain("Authorization: `Bearer ${accessToken}`");
    expect(source).toContain('"public.appToken.refresh"');
    expect(source).toContain('"admin.dashboard"');
    expect(source).toContain('"admin.transactions.approve"');
    expect(source).toContain('"warehouse.scanIn"');
  });

  it("包含管理員登入、營運、財務、設定、稽核與 LINE 廣播的可操作路由", () => {
    const shell = read("src/admin/AdminShell.tsx");
    expect(shell).toContain('"/admin/packages"');
    expect(shell).toContain('"/admin/shipments"');
    expect(shell).toContain('"/admin/finance"');
    expect(read("app/admin/login.tsx")).toContain('export { default } from "../login"');
    expect(read("app/login.tsx")).toContain('import { adminAuth } from "@/src/admin/adminApi"');
    for (const file of ["app/admin/dashboard.tsx", "app/admin/users.tsx", "app/admin/packages.tsx", "app/admin/shipments.tsx", "app/admin/warehouse.tsx", "app/admin/finance.tsx", "app/admin/settings.tsx", "app/admin/activity-logs.tsx", "app/admin/line-broadcast.tsx"]) expect(read(file).length).toBeGreaterThan(200);
  });

  it("staging 預覽版保留伺服器端 LINE 外寄阻擋提示", () => {
    const lineScreen = read("app/admin/line-broadcast.tsx");
    expect(lineScreen).toContain("isStagingAdminPreview");
    expect(lineScreen).toContain("伺服器會封鎖真實 LINE 外寄");
  });
});
