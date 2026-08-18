import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V224 Render 部署宣告與文件", () => {
  const renderYaml = fs.readFileSync("/home/ubuntu/piggy-code-review/render.yaml", "utf8");
  const deployGuide = fs.readFileSync("/home/ubuntu/piggy-code-review/RENDER_DEPLOY.md", "utf8");

  it("Render 使用非敏感健康檢查且秘密維持平台同步管理", () => {
    expect(renderYaml).toContain("healthCheckPath: /api/health");
    expect(renderYaml).not.toContain("healthCheckPath: /api/trpc/auth.me");
    expect(renderYaml).toContain("key: DATABASE_URL\n        sync: false");
    expect(renderYaml).toContain("key: CLOUDINARY_API_SECRET\n        sync: false");
    expect(renderYaml).not.toMatch(/value:\s*(?:rnd_|sk-|postgres:)/i);
  });

  it("部署文件採現行主登入策略與角色指派，避免陳舊的 Email OTP 與環境自動提權說明", () => {
    expect(deployGuide).toContain("LINE、Google 與 Apple");
    expect(deployGuide).toContain("Email 僅用於電子發票與通知資料補件");
    expect(deployGuide).toContain("角色／權限管理程序指派");
    expect(deployGuide).not.toContain("Email OTP 登入需要");
    expect(deployGuide).not.toContain("ADMIN_EMAIL=your@email.com");
    expect(deployGuide).toContain("不要提交 `.env` 或真實憑證到版本庫");
  });
});
