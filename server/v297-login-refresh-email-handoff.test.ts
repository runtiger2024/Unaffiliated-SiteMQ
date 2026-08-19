import { describe, expect, it } from "vitest";
import fs from "node:fs";

const project = "/home/ubuntu";

describe("V297 跨平台登入回復與發票 Email 補件", () => {
  it("App OAuth 與 Apple 原生登入只在會員沒有已儲存 Email 時要求補件", () => {
    const handoff = fs.readFileSync(`${project}/piggy-code-review/server/services/appOAuthHandoff.ts`, "utf8");
    const publicRouter = fs.readFileSync(`${project}/piggy-code-review/server/routers/public.ts`, "utf8");

    expect(handoff).toContain("needsEmail: !user.email?.trim()");
    expect(publicRouter).toContain("needsEmail: !user.email?.trim()");
    expect(handoff).not.toContain("needsEmail: !user.email || !user.emailVerified");
  });

  it("首頁在重新取得 focus 時重讀帶有新 App JWT 的會員資料", () => {
    const home = fs.readFileSync(`${project}/piggy-mobile/app/index.tsx`, "utf8");
    expect(home).toContain('import { useFocusEffect, useRouter } from "expo-router"');
    expect(home).toContain("useFocusEffect(useCallback(() => { void load(); }, [load]))");
  });

  it("Email 補件頁會略過已有發票 Email 的會員，而非要求再次輸入", () => {
    const emailSetup = fs.readFileSync(`${project}/piggy-mobile/app/email-setup.tsx`, "utf8");
    expect(emailSetup).toContain("const profile = await appData.profile()");
    expect(emailSetup).toContain("const existingEmail = profile.email?.trim() ?? \"\"");
    expect(emailSetup).toContain('router.replace("/")');
  });
});
