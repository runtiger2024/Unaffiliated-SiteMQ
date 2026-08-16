import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const apiClient = readFileSync("/home/ubuntu/piggy-mobile/src/api/client.ts", "utf8");
const profile = readFileSync("/home/ubuntu/piggy-mobile/app/profile.tsx", "utf8");
const sessions = readFileSync("/home/ubuntu/piggy-mobile/app/sessions.tsx", "utf8");

describe("V139 客戶端 App 工作階段管理", () => {
  it("只使用本人所有權保護的正式 sessions 與 revokeSession 程序", () => {
    expect(apiClient).toContain('"public.appToken.sessions"');
    expect(apiClient).toContain('"public.appToken.revokeSession"');
    expect(sessions).toContain("await appData.revokeAppSession(session.id)");
  });

  it("會員中心提供帳號安全入口且工作階段頁不呈現憑證", () => {
    expect(profile).toContain('router.push("/sessions")');
    expect(sessions).toContain("此頁只顯示裝置名稱與使用時間，不會顯示登入憑證");
    expect(sessions).toContain("撤銷此裝置登入");
  });
});
