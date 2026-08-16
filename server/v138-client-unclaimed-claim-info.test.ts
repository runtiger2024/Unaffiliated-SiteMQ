import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const screen = readFileSync("/home/ubuntu/piggy-mobile/app/unclaimed.tsx", "utf8");
const apiClient = readFileSync("/home/ubuntu/piggy-mobile/src/api/client.ts", "utf8");

describe("V138 客戶端無主包裹補件", () => {
  it("沿用正式 packages.submitClaimInfo 輸入契約", () => {
    expect(apiClient).toContain('"packages.submitClaimInfo"');
    expect(screen).toContain("await appData.submitClaimInfo");
    expect(screen).toContain("billingCategory");
  });

  it("認領後要求商品名稱與正整數數量，並提供規格與計費類別", () => {
    expect(screen).toContain("請完成必填資料");
    expect(screen).toContain("商品名稱 *");
    expect(screen).toContain("計費類別 *");
    expect(screen).toContain("setClaimed(pkg)");
  });
});
