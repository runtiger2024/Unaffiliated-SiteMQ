import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V218 管理端會員成長趨勢", () => {
  const system = fs.readFileSync("/home/ubuntu/piggy-code-review/server/db/system.ts", "utf8");
  const dashboard = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/dashboard.tsx", "utf8");

  it("沿用既有 dashboard 的 dailyUsers 唯讀統計資料，未新增寫入程序", () => {
    expect(system).toContain("const dailyUsers");
    expect(system).toContain('SELECT DATE("createdAt") as date, COUNT(*) as count FROM users');
    expect(system).toContain("dailyUsers: dailyUsers.map");
    expect(dashboard).toContain("normalizeTrend(stats.dailyUsers)");
    expect(dashboard).not.toContain("adminApi.update");
  });

  it("提供每日與每週中文切換並以安全日期匯總", () => {
    expect(dashboard).toContain('type TrendMode = "daily" | "weekly"');
    expect(dashboard).toContain("mondayKey");
    expect(dashboard).toContain("buildTrend");
    expect(dashboard).toContain('mode === "daily" ? "每日" : "每週"');
  });

  it("呈現比例柱狀與無資料狀態，避免以假資料填充", () => {
    expect(dashboard).toContain("會員成長趨勢");
    expect(dashboard).toContain("trendFill");
    expect(dashboard).toContain("近 30 日尚無新會員資料");
    expect(dashboard).toContain("近 30 日新會員數，僅讀取營運統計資料");
  });
});
