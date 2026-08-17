import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V157 App Bearer 身分優先", () => {
  const source = fs.readFileSync("/home/ubuntu/piggy-code-review/server/_core/context.ts", "utf8");

  it("明確的有效 App Bearer 必須覆蓋可能殘留的網站 cookie 身分", () => {
    expect(source).toContain("user = bearerUser;");
    expect(source).not.toContain("Cookie and Bearer identities conflict");
  });

  it("仍驗證 Bearer claims、使用者 ID 與啟用狀態", () => {
    expect(source).toContain("verifyAppAccessToken(bearer)");
    expect(source).toContain("bearerUser.id !== claims.userId");
    expect(source).toContain("!bearerUser.isActive");
  });
});
