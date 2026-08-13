import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const publicRouter = fs.readFileSync(path.join(root, "server/routers/public.ts"), "utf8");
const env = fs.readFileSync(path.join(root, "server/_core/env.ts"), "utf8");
const home = fs.readFileSync(path.join(root, "client/src/pages/Home.tsx"), "utf8");

describe("V79 staging test login isolation", () => {
  it("requires STAGING_MODE and an explicit email allowlist", () => {
    expect(publicRouter).toContain("if (!isStagingMode)");
    expect(publicRouter).toContain("getStagingTestLoginEmails().has(email)");
    expect(env).toContain("STAGING_TEST_LOGIN_EMAILS");
  });

  it("does not create unknown users through the staging login endpoint", () => {
    const procedure = publicRouter.slice(
      publicRouter.indexOf("stagingTestLogin:"),
      publicRouter.indexOf("// ─── Email + 密碼 註冊")
    );
    expect(procedure).toContain("staging 隔離資料庫中找不到此測試帳號");
    expect(procedure).not.toContain("upsertUser(");
  });

  it("renders the test login button only in a staging build", () => {
    expect(home).toContain('import.meta.env.VITE_STAGING_MODE === "true"');
    expect(home).toContain("isStagingBuild && mode === \"login\"");
    expect(home).toContain("Staging 測試登入");
  });
});
