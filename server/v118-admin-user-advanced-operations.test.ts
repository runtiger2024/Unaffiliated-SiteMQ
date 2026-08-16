import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");

describe("V118：管理端會員高階作業", () => {
  it("應封裝正式會員密碼重設、會員編號重建與帳號合併程序", () => {
    const api = read("../piggy-admin-mobile/src/admin/adminApi.ts");
    expect(api).toContain('"admin.users.resetPassword"');
    expect(api).toContain('"admin.users.regenerateMemberNo"');
    expect(api).toContain('"admin.users.mergeAccounts"');
  });

  it("會員詳細頁應提供等級、密碼、會員編號與確認保護的帳號合併作業", () => {
    const page = read("../piggy-admin-mobile/app/admin/users.tsx");
    expect(page).toContain("會員等級");
    expect(page).toContain("重設密碼並寄送 Email");
    expect(page).toContain("重新產生會員編號");
    expect(page).toContain("確認合併帳號");
    expect(page).toContain("此動作不可復原");
  });
});
