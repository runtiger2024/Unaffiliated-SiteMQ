import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from "./services/pricing";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("V337：商品資料品質與特殊設備費率", () => {
  it("會將特殊設備（機械類）以 NT$55/kg、NT$300/材注入既有費率設定", () => {
    expect(DEFAULT_RATE_CONFIG.categories.special_equipment).toMatchObject({
      name: "特殊設備（機械類）",
      weightRate: 55,
      volumeRate: 300,
    });
    const normalized = normalizeRateConfig({ categories: { general: { name: "客製一般", weightRate: 21, volumeRate: 120 } }, categoryOrder: ["general"] });
    expect(normalized.categories.general.weightRate).toBe(21);
    expect(normalized.categories.special_equipment).toMatchObject({ weightRate: 55, volumeRate: 300 });
    expect(normalized.categoryOrder).toContain("special_equipment");
  });

  it("會要求所有新預報包裹附上至少一張商品照片，並讓批量預報使用同一規則", () => {
    const router = read("./routers/packages.ts");
    expect(router).toContain('min(1, "預報包裹至少需要 1 張商品照片');
    expect(router).toContain('min(1, "每筆預報包裹至少需要 1 張商品照片');
    expect(router).toContain("productImages: pkg.productImages");
    const appRoute = read("./appApiRoute.ts");
    expect(appRoute).toContain("caller.create({");
    expect(appRoute).toContain("productImages: Array.isArray(input.productImages) ? input.productImages : []");
  });

  it("會在預覽與建立集運單前阻擋缺少商品照片與商品連結的歷史包裹", () => {
    const shipments = read("./routers/shipments.ts");
    expect(shipments).toContain("function packageHasCustomsEvidence");
    expect(shipments.match(/assertPackagesHaveCustomsEvidence\(validPkgs\)/g)).toHaveLength(2);
    expect(shipments).toContain("部分包裹尚未提供商品照片或商品連結");
  });
});
