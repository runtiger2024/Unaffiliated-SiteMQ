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

  it("海運分類、最低收費、超重與超長附加規則可依正式費率契約更新", () => {
    expect(rates).toContain("傢俱海運分類費率");
    expect(rates).toContain("海運附加規則");
    expect(rates).toContain("OVERWEIGHT_LIMIT");
    expect(rates).toContain("OVERSIZED_STEP_FEE");
    expect(rates).toContain("adminApi.updateSeaFreightRates");
  });
});
