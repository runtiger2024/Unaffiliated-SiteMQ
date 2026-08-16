import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V109 管理端集運單 Excel 原生匯出", () => {
  const api = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");
  const shipments = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/shipments.tsx", "utf8");
  const packageJson = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/package.json", "utf8");

  it("封裝正式集運單匯出程序與 Base64 XLSX 結果", () => {
    expect(api).toContain('"admin.shipments.export"');
    expect(api).toContain("base64: string; filename: string");
  });

  it("以原生檔案系統寫入 XLSX 並交給系統分享", () => {
    expect(packageJson).toContain('"expo-file-system"');
    expect(packageJson).toContain('"expo-sharing"');
    expect(shipments).toContain("FileSystem.writeAsStringAsync");
    expect(shipments).toContain("Sharing.shareAsync");
    expect(shipments).toContain("匯出 Excel 並分享");
  });
});
