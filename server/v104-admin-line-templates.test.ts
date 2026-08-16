import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V104 管理端 LINE 模板與推播紀錄", () => {
  const api = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");
  const line = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/line.tsx", "utf8");
  const settings = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/settings.tsx", "utf8");

  it("封裝正式 LINE 模板與推播紀錄程序", () => {
    expect(api).toContain('"admin.pushTemplates.list"');
    expect(api).toContain('"admin.pushTemplates.upsert"');
    expect(api).toContain('"admin.linePushLogs.list"');
  });

  it("提供中文模板編輯、啟用切換及推播紀錄介面", () => {
    expect(line).toContain("LINE 通知模板");
    expect(line).toContain("儲存 LINE 模板");
    expect(line).toContain("最近推播紀錄");
    expect(line).toContain("adminApi.upsertPushTemplate");
  });

  it("設定頁提供可到達的中文快捷入口", () => {
    expect(settings).toContain("LINE 通知模板與紀錄");
    expect(settings).toContain('router.push("/admin/line" as any)');
  });
});
