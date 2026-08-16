import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V103 管理端靜態內容原生管理", () => {
  const api = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");
  const content = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/content.tsx", "utf8");

  it("App 封裝正式 staticContent 的讀取及儲存程序", () => {
    expect(api).toContain('"admin.staticContent.get"');
    expect(api).toContain('"admin.staticContent.upsert"');
  });

  it("內容管理提供中文條款內容分類與內容代碼欄位", () => {
    expect(content).toContain('"條款內容"');
    expect(content).toContain("內容代碼（例如 privacy）");
    expect(content).toContain("adminApi.upsertStaticContent");
  });
});
