import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const adminApi = readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");
const loginScreen = readFileSync("/home/ubuntu/piggy-admin-mobile/app/login.tsx", "utf8");

describe("V147 管理端正式發行認證封裝", () => {
  it("管理端專用認證封裝提供 LINE 安全交換、管理端裝置名稱與 staging 護欄", () => {
    expect(adminApi).toContain('"public.lineAppLoginUrl"');
    expect(adminApi).toContain('"public.appToken.exchangeOAuthCode"');
    expect(adminApi).toContain("exchangeLineCode");
    expect(adminApi).toContain('deviceName: "RunPiggy Admin"');
    expect(adminApi).toContain("if (!isStagingAdminPreview)");
    expect(adminApi).toContain("isStagingPreview: isStagingAdminPreview");
  });

  it("管理端登入頁只使用管理端認證封裝，不再引用客戶端 appAuth", () => {
    expect(loginScreen).toContain('import { adminAuth } from "@/src/admin/adminApi"');
    expect(loginScreen).not.toContain('import { appAuth } from "@/src/api/client"');
    expect(loginScreen).toContain("adminAuth.lineAppLoginUrl");
    expect(loginScreen).toContain("adminAuth.exchangeLineCode");
    expect(loginScreen).toContain("adminAuth.stagingLogin");
  });
});
