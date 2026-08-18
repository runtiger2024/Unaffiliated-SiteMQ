import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V212 管理端會員資料匯出與安全刪除", () => {
  const page = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/users.tsx", "utf8");
  const api = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");
  const router = fs.readFileSync("/home/ubuntu/piggy-code-review/server/routers/admin/users.ts", "utf8");

  it("提供既有 CSV 匯出資料程序與管理端 API 封裝", () => {
    expect(router).toContain("exportData: adminProcedure");
    expect(api).toContain('exportUserData: (id: number) => call<string>("admin.users.exportData"');
    expect(page).toContain("FileSystem.writeAsStringAsync");
    expect(page).toContain("setExportedUserId(selected.id)");
  });

  it("未匯出指定會員資料時禁止進入刪除程序", () => {
    expect(page).toContain("if (exportedUserId !== selected.id)");
    expect(page).toContain("請先匯出資料");
    expect(page).toContain("請先完成資料匯出");
  });

  it("匯出後仍需二次確認才呼叫既有受稽核刪除程序", () => {
    expect(api).toContain('deleteUser: (id: number) => call<{ success: true }>("admin.users.delete"');
    expect(router).toContain("delete: adminProcedure");
    expect(router).toContain('action: "DELETE_USER"');
    expect(page).toContain("確認永久刪除");
    expect(page).toContain("await adminApi.deleteUser(selected.id)");
  });
});
