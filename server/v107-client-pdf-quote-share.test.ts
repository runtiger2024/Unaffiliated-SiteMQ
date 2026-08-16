import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V107 客戶端 PDF 報價原生分享", () => {
  const calculator = fs.readFileSync("/home/ubuntu/piggy-mobile/app/calculator.tsx", "utf8");
  const packageJson = fs.readFileSync("/home/ubuntu/piggy-mobile/package.json", "utf8");

  it("使用 Expo 原生列印產生 PDF，而非依賴網站下載頁", () => {
    expect(packageJson).toContain('"expo-print"');
    expect(calculator).toContain('import * as Print from "expo-print"');
    expect(calculator).toContain("Print.printToFileAsync");
  });

  it("以系統分享交付 PDF 並在裝置不支援時保留錯誤提示", () => {
    expect(packageJson).toContain('"expo-sharing"');
    expect(calculator).toContain("Sharing.isAvailableAsync");
    expect(calculator).toContain("Sharing.shareAsync");
    expect(calculator).toContain("產生 PDF 報價並分享");
  });
});
