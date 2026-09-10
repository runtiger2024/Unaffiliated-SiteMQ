import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { getBillingCategoryOptions, isConfiguredBillingCategory } from "./services/billingCategories";

const workspaceRoot = resolve(import.meta.dirname, "..", "..");
const adminWarehouseSource = readFileSync(resolve(workspaceRoot, "piggy-admin-mobile/app/admin/warehouse.tsx"), "utf8");
const adminPackageDetailSource = readFileSync(resolve(workspaceRoot, "piggy-admin-mobile/app/admin/package-detail.tsx"), "utf8");
const warehouseRouterSource = readFileSync(resolve(workspaceRoot, "piggy-code-review/server/routers/warehouse.ts"), "utf8");
const adminPackagesRouterSource = readFileSync(resolve(workspaceRoot, "piggy-code-review/server/routers/admin/packages.ts"), "utf8");

describe("V360 動態正式費率分類", () => {
  const ratesConfig = {
    categoryOrder: ["general", "special_equipment", "custom_fragile"],
    categories: {
      general: { name: "一般傢俱", description: "一般家具", weightRate: 22, volumeRate: 125 },
      special_equipment: { name: "特殊設備（機械類）", description: "機械設備", weightRate: 55, volumeRate: 300 },
      custom_fragile: { name: "易碎客製類別", description: "需加強包裝", weightRate: 68, volumeRate: 360 },
    },
  };

  it("依正式 rates_config 的排序回傳包含特殊設備與後續自訂類別", () => {
    const options = getBillingCategoryOptions(ratesConfig);
    expect(options.slice(0, 3)).toEqual([
      { key: "general", name: "一般傢俱", description: "一般家具", weightRate: 22, volumeRate: 125 },
      { key: "special_equipment", name: "特殊設備（機械類）", description: "機械設備", weightRate: 55, volumeRate: 300 },
      { key: "custom_fragile", name: "易碎客製類別", description: "需加強包裝", weightRate: 68, volumeRate: 360 },
    ]);
    expect(options.map((item) => item.key)).toContain("special_a");
  });

  it("拒絕不在正式設定中的舊式或任意計價鍵", () => {
    expect(isConfiguredBillingCategory(ratesConfig, "special_equipment")).toBe(true);
    expect(isConfiguredBillingCategory(ratesConfig, "not_configured")).toBe(false);
    expect(isConfiguredBillingCategory(ratesConfig, "")).toBe(false);
  });
});

describe("V360 入庫會員識別與待認領治理", () => {
  it("Android 入庫畫面使用會員編號搜尋與受稽核更正，不再要求輸入內部會員 ID", () => {
    expect(adminWarehouseSource).toContain("預報歸戶會員");
    expect(adminWarehouseSource).toContain("搜尋會員編號或姓名");
    expect(adminWarehouseSource).toContain("ownerChangeReason");
    expect(adminWarehouseSource).toContain("warehouseCreateAndScanIn");
    expect(adminWarehouseSource).not.toContain("歸戶會員 ID");
    expect(adminWarehouseSource).not.toContain("未預報包裹需要歸戶會員 ID");
  });

  it("Android 包裹詳細頁不再暴露可編輯的內部會員 ID，並使用相同動態費率來源", () => {
    expect(adminPackageDetailSource).toContain("billingCategoriesFromConfig");
    expect(adminPackageDetailSource).toContain("歸戶會員");
    expect(adminPackageDetailSource).not.toContain("指派會員 ID");
  });

  it("後端禁止未預報包裹直接指定會員或費率，並強制預報包裹更正原因", () => {
    expect(warehouseRouterSource).toContain("未預報包裹一律先建立待會員認領紀錄");
    expect(warehouseRouterSource).toContain("status: \"UNCLAIMED\"");
    expect(warehouseRouterSource).toContain("type: \"pending_review\"");
    expect(warehouseRouterSource).toContain("更正歸戶時必須填寫原因");
  });

  it("管理端包裹更新、分箱與認領審核皆經正式費率分類驗證", () => {
    expect(adminPackagesRouterSource).toContain("assertConfiguredBillingCategory(data.billingCategory)");
    expect(adminPackagesRouterSource).toContain("resolveBoxType(input.packageId, input.type)");
    expect(adminPackagesRouterSource).toContain("await assertConfiguredBillingCategory(input.billingCategory)");
  });
});
