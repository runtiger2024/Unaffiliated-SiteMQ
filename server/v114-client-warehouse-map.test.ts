import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V114 客戶端倉庫地址一鍵複製", () => {
  const home = fs.readFileSync("/home/ubuntu/piggy-mobile/app/index.tsx", "utf8");

  it("使用正式 calculator 設定同步的完整倉庫地址，而非硬編碼位置", () => {
    expect(home).toContain("config?.warehouseInfo");
    expect(home).toContain("warehouse.province");
    expect(home).toContain("warehouse.address");
  });

  it("以原始地址執行一鍵複製，且無地址時不可操作", () => {
    expect(home).toContain('import * as Clipboard from "expo-clipboard"');
    expect(home).toContain("Clipboard.setStringAsync");
    expect(home).toContain("disabled={!address}");
    expect(home).toContain("一鍵複製倉庫地址");
    expect(home).not.toContain("在系統地圖開啟倉庫地址");
  });
});
