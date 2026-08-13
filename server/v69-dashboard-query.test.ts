import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminDashboard.tsx"), "utf-8");

describe("V69：管理端儀表板查詢安全", () => {
  it("將 dashboard query options 傳入 useQuery 選項，而非以不安全方式當成輸入資料", () => {
    expect(source).toContain("trpc.admin.dashboard.useQuery(undefined, { enabled: canViewDashboard })");
    expect(source).not.toContain("} as any);");
  });

  it("儀表板資料載入失敗時顯示可重試的錯誤狀態", () => {
    expect(source).toContain("isDashboardError");
    expect(source).toContain("refetchDashboard");
    expect(source).toContain("重新載入");
  });
});
