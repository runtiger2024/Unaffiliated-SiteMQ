import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { billingCategoryLabel } from "../client/src/lib/statusMaps";

const warehouseFindSource = readFileSync(resolve(__dirname, "../client/src/pages/admin/WarehouseFind.tsx"), "utf-8");
const packagesSource = readFileSync(resolve(__dirname, "../client/src/pages/dashboard/Packages.tsx"), "utf-8");
const shipmentsSource = readFileSync(resolve(__dirname, "../client/src/pages/dashboard/Shipments.tsx"), "utf-8");

describe("V95：全站計費類型中文化", () => {
  it("以中文顯示預設計費類型，並保留自訂類型名稱作為安全備援", () => {
    expect(billingCategoryLabel("general")).toBe("一般傢俱");
    expect(billingCategoryLabel("special_a")).toBe("特殊傢俱A");
    expect(billingCategoryLabel("special_b")).toBe("特殊傢俱B");
    expect(billingCategoryLabel("special_c")).toBe("特殊傢俱C（電器類）");
    expect(billingCategoryLabel("custom_fragile")).toBe("custom_fragile");
    expect(billingCategoryLabel(null)).toBe("未設定");
  });

  it("倉庫查找頁不再直接輸出包裹計費代碼", () => {
    expect(warehouseFindSource).toContain('import { billingCategoryLabel } from "@/lib/statusMaps"');
    expect(warehouseFindSource).toContain("{billingCategoryLabel(pkg.billingCategory)}");
  });

  it("客戶包裹分箱與集運費用預覽均使用共用中文映射", () => {
    expect(packagesSource).toContain("billingCategoryLabel(box.type)");
    expect(shipmentsSource).toContain("billingCategoryLabel(pkg.type)");
  });
});
