import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V114 客戶端倉庫地址系統地圖導航", () => {
  const home = fs.readFileSync("/home/ubuntu/piggy-mobile/app/index.tsx", "utf8");

  it("使用正式 calculator 設定同步的完整倉庫地址，而非硬編碼位置", () => {
    expect(home).toContain("config?.warehouseInfo");
    expect(home).toContain("warehouse.province");
    expect(home).toContain("warehouse.address");
  });

  it("以編碼後地址開啟系統地圖，且無地址時不提供可點擊導航", () => {
    expect(home).toContain("Linking.openURL");
    expect(home).toContain("google.com/maps/search/?api=1&query=");
    expect(home).toContain("encodeURIComponent(address)");
    expect(home).toContain("disabled={!address}");
    expect(home).toContain("在系統地圖開啟倉庫地址");
  });
});
