import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const clientLayout = readFileSync("/home/ubuntu/piggy-mobile/app/_layout.tsx", "utf8");
const adminLayout = readFileSync("/home/ubuntu/piggy-admin-mobile/app/_layout.tsx", "utf8");

describe("V149 雙 App OTA 開啟更新", () => {
  for (const [name, source] of [["客戶端", clientLayout], ["管理端", adminLayout]] as const) {
    it(`${name} 僅在 EAS updates 啟用時檢查、下載並套用 OTA`, () => {
      expect(source).toContain('import * as Updates from "expo-updates"');
      expect(source).toContain("Updates.isEnabled");
      expect(source).toContain("Updates.checkForUpdateAsync()");
      expect(source).toContain("Updates.fetchUpdateAsync()");
      expect(source).toContain("Updates.reloadAsync()");
    });
  }
});
