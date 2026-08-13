import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const pages = [
  "../client/src/pages/dashboard/Packages.tsx",
  "../client/src/pages/dashboard/Shipments.tsx",
  "../client/src/pages/admin/AdminPackages.tsx",
  "../client/src/pages/admin/AdminShipments.tsx",
  "../client/src/pages/admin/AdminUnclaimed.tsx",
];

describe("V73：物流編號統一用語", () => {
  it("包裹與集運單的目標頁面不再使用追蹤號碼或追蹤號作為客戶介面文案", () => {
    for (const path of pages) {
      const source = readFileSync(resolve(__dirname, path), "utf-8");
      expect(source).not.toContain("追蹤號碼");
      expect(source).not.toContain("追蹤號");
    }
  });

  it("無主包裹建立表單使用正確且不重複的物流編號提示", () => {
    const source = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"), "utf-8");
    expect(source).toContain('placeholder="輸入物流編號"');
    expect(source).not.toContain("輸入物流物流編號");
  });
});
