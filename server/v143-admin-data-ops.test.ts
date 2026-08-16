import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const router = readFileSync("/home/ubuntu/piggy-code-review/server/routers/admin/dataOps.ts", "utf8");
const api = readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");
const screen = readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/data-ops.tsx", "utf8");

describe("V143 管理端跨模組檔案作業", () => {
  it("會員與包裹 CSV 匯出由 adminProcedure 保護並留下稽核日誌", () => {
    expect(router).toContain("exportCsv: adminProcedure");
    expect(router).toContain("EXPORT_ADMIN_CSV");
    expect(router).toContain("limit: 5000");
    expect(screen).toContain("FileSystem.cacheDirectory");
  });

  it("大量預報包裹匯入限制 100 筆、依會員編號驗證、維持 PENDING 並逐筆稽核", () => {
    expect(router).toContain("z.array(forecastRow).min(1).max(100)");
    expect(router).toContain("getUserByMemberNo");
    expect(router).toContain('status: "PENDING"');
    expect(router).toContain("IMPORT_FORECAST_PACKAGE");
    expect(screen).toContain("rows.length > 100");
  });
});
