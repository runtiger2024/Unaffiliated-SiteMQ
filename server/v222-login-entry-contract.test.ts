import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V222 登入入口契約", () => {
  const clientLogin = fs.readFileSync("/home/ubuntu/piggy-mobile/app/login.tsx", "utf8");
  const adminLogin = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/login.tsx", "utf8");
  const publicRouter = fs.readFileSync("/home/ubuntu/piggy-code-review/server/routers/public.ts", "utf8");
  const oauthCore = fs.readFileSync("/home/ubuntu/piggy-code-review/server/_core/oauth.ts", "utf8");

  it("客戶端登入保留 LINE、Google 與 Apple 身份選項", () => {
    expect(clientLogin).toContain("LINE 登入");
    expect(clientLogin).toContain("Google");
    expect(clientLogin).toContain("Apple");
  });

  it("管理端登入只使用受授權的 LINE 管理員流程", () => {
    expect(adminLogin).toContain("使用 LINE 管理員帳號登入");
    expect(adminLogin).not.toContain("Login with Manus");
  });

  it("網站與核心 OAuth 層不再保留 Manus 登入元件或可用路由", () => {
    expect(fs.existsSync("/home/ubuntu/piggy-code-review/client/src/components/ManusDialog.tsx")).toBe(false);
    expect(oauthCore).toContain("Manus OAuth has been removed");
    expect(publicRouter).toContain("LINE 登入 URL");
    expect(publicRouter).toContain("Google");
  });
});
