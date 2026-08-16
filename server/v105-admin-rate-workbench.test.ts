import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V105 管理端海快費率工作台", () => {
  const api = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");
  const rates = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/rates.tsx", "utf8");
  const settings = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/settings.tsx", "utf8");

  it("以實際存在的 calculator.config 讀取完整費率設定", () => {
    expect(api).toContain('"calculator.config"');
    expect(api).not.toContain("calculator.getSeaExpressRates");
  });

  it("以具名中文欄位建立海快費率工作台並由既有更新程序儲存", () => {
    expect(rates).toContain("每公斤費率（NT$）");
    expect(rates).toContain("材積除數");
    expect(rates).toContain("最低收費（NT$）");
    expect(rates).toContain("adminApi.updateSeaExpressRates");
  });

  it("系統設定提供中文快捷入口", () => {
    expect(settings).toContain("海快費率工作台");
    expect(settings).toContain('router.push("/admin/rates" as any)');
  });
});
