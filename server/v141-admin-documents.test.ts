import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const shipments = readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/shipments.tsx", "utf8");
const api = readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");

describe("V141 管理端文件與標籤輸出", () => {
  it("只用既有受管理員保護的集運明細產生 A4、報關與物流標籤 PDF", () => {
    expect(api).toContain('"admin.shipments.getById"');
    expect(shipments).toContain("Print.printToFileAsync");
    expect(shipments).toContain('shareDocument("work")');
    expect(shipments).toContain('shareDocument("customs")');
    expect(shipments).toContain('shareDocument("labels")');
  });

  it("限制單次批量文件筆數、轉義動態文字並經由系統分享輸出", () => {
    expect(shipments).toContain("ids.length > 50");
    expect(shipments).toContain("const safe");
    expect(shipments).toContain("Sharing.shareAsync(file.uri");
  });
});
