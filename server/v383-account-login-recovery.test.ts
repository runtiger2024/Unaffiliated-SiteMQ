import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");

function emailPasswordLoginSection(source: string) {
  const start = source.indexOf("emailPasswordLogin: publicProcedure");
  const end = source.indexOf("warehousePasswordLogin: publicProcedure", start);
  return source.slice(start, end);
}

describe("V383：外部登入會員的 Email 帳戶協助", () => {
  it("Email 密碼登入以會員 Email 查找，而非假設 openId 必為 email: 前綴", () => {
    const source = emailPasswordLoginSection(read("server/routers/public.ts"));

    expect(source).toContain("const email = input.email.trim().toLowerCase()");
    expect(source).toContain("const user = await getUserByEmail(email)");
    expect(source).toContain("sdk.createSessionToken(user.openId");
    expect(source).not.toContain("const openId = `email:${input.email}`");
  });

  it("會員 Email 查找會去除空白並以不分大小寫方式比對", () => {
    for (const relativePath of ["server/db.ts", "server/db/users.ts"]) {
      const source = read(relativePath);
      expect(source).toContain("const normalizedEmail = email.trim().toLowerCase()");
      expect(source).toContain("LOWER(${users.email}) = ${normalizedEmail}");
    }
  });

  it("尚未設定密碼的外部會員保留原身份登入指引，不會依 Email 自動合併帳戶", () => {
    const source = emailPasswordLoginSection(read("server/routers/public.ts"));

    expect(source).toContain('user.loginMethod === "apple" ? "Apple"');
    expect(source).toContain("此帳號尚未設定 Email 密碼");
    expect(source).toContain("不會依 Email 自動合併帳戶或建立新身份");
  });

  it("SendGrid 失敗時會嘗試已配置的 SMTP 備援，且網站登入頁有清楚說明", () => {
    const emailService = read("server/services/email.ts");
    const home = read("client/src/pages/Home.tsx");

    expect(emailService).toContain("attempting configured SMTP fallback");
    expect(emailService).toContain("const smtpResult = await sendWithSmtp(opts, smtpConfig)");
    expect(home).toContain("使用 Apple 或 LINE 建立的會員");
  });
});
