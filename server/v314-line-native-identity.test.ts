import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V314 LINE 原生登入身分一致性", () => {
  const callback = fs.readFileSync("/home/ubuntu/piggy-code-review/server/lineCallback.ts", "utf8");
  const db = fs.readFileSync("/home/ubuntu/piggy-code-review/server/db.ts", "utf8");
  const profile = fs.readFileSync("/home/ubuntu/piggy-mobile/app/profile.tsx", "utf8");

  it("LINE 必須優先採用 external identity，並相容查詢舊 lineUserId", () => {
    expect(callback).toContain('getUserByExternalIdentity("line", lineUserId) ?? await getUserByLineId(lineUserId)');
  });

  it("既有 LINE 會員登入時必須補齊外部身分紀錄後再建立原生 App session", () => {
    expect(callback).toContain("await linkLineAccount(user.id, {");
    expect(db).toContain('await createUserExternalIdentity({ userId, provider: "line", subject: data.lineUserId });');
  });

  it("解除 LINE 綁定時同步移除 LINE external identity，避免殘留帳號歸屬", () => {
    expect(db).toContain('eq(userExternalIdentities.provider, "line")');
  });

  it("LINE 綁定狀態暫時失敗不得阻斷會員基本資料載入", () => {
    expect(profile).toContain("appAuth.lineBindingStatus().catch(() => null)");
    expect(profile).toContain("setLineLinked(line?.linked ?? false)");
  });
});
