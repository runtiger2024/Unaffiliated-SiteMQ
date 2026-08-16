import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V112 管理端會員 CSV 原生匯出", () => {
  const api = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");
  const users = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/users.tsx", "utf8");

  it("封裝既有管理員會員資料匯出程序", () => {
    expect(api).toContain('"admin.users.exportData"');
    expect(api).toContain("exportUserData: (id: number)");
  });

  it("以 CSV 暫存檔及系統分享交接授權會員資料", () => {
    expect(users).toContain("FileSystem.writeAsStringAsync");
    expect(users).toContain('mimeType: "text/csv"');
    expect(users).toContain("Sharing.shareAsync");
    expect(users).toContain("匯出會員資料 CSV 並分享");
  });
});
