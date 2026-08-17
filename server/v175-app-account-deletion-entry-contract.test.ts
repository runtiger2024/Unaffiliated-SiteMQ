import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V175 客戶端帳號與資料刪除入口契約", () => {
  it("會員中心以公開 HTTPS 頁面提出刪除申請，不從 App 端直接執行刪除", () => {
    const profile = read("../piggy-mobile/app/profile.tsx");
    expect(profile).toContain('WebBrowser.openBrowserAsync("https://run-piggy.com/account-deletion")');
    expect(profile).toContain("帳號與資料刪除");
    expect(profile).toContain("安全刪除申請流程");
    expect(profile).not.toContain("deleteAccount(");
  });
});
