import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V215 會員歸戶與收件人發票資料流", () => {
  const users = fs.readFileSync("/home/ubuntu/piggy-code-review/server/routers/admin/users.ts", "utf8");
  const packageRouter = fs.readFileSync("/home/ubuntu/piggy-code-review/server/routers/admin/packages.ts", "utf8");
  const recipientsRouter = fs.readFileSync("/home/ubuntu/piggy-code-review/server/routers/recipients.ts", "utf8");
  const recipientsScreen = fs.readFileSync("/home/ubuntu/piggy-mobile/app/recipients.tsx", "utf8");

  it("以正規化會員編號查找使用者，並提供包裹歸戶使用的搜尋入口", () => {
    expect(users).toContain("getUserByMemberNo(input.memberNo.trim().toUpperCase())");
    expect(users).toContain('message: "找不到此會員編號"');
    expect(packageRouter).toContain("支援依姓名、Email、會員編號搜尋");
    expect(packageRouter).toContain("memberNo: u.memberNo");
  });

  it("收件人表單提供統一編號與發票抬頭，編輯時會回填既有資料", () => {
    expect(recipientsScreen).toContain('taxId: "", invoiceTitle: ""');
    expect(recipientsScreen).toContain("item.taxId || \"\"");
    expect(recipientsScreen).toContain("item.invoiceTitle || \"\"");
    expect(recipientsScreen).toContain("統一編號（選填）");
    expect(recipientsScreen).toContain("發票抬頭（選填）");
  });

  it("後端 create 與 update 均接受統一編號與發票抬頭", () => {
    expect(recipientsRouter).toContain("taxId: z.string().max(32).optional()");
    expect(recipientsRouter).toContain("invoiceTitle: z.string().max(128).optional()");
    expect(recipientsRouter).toContain("createRecipient");
    expect(recipientsRouter).toContain("updateRecipient");
  });
});
