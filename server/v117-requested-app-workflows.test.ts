import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");

describe("V117：使用者回報的 App 作業流程", () => {
  it("客戶端倉庫資訊應提供一鍵複製完整收件資料，不以系統地圖取代正式網站流程", () => {
    const source = read("../piggy-mobile/app/index.tsx");
    expect(source).toContain('label="一鍵複製倉庫地址"');
    expect(source).toContain("Clipboard.setStringAsync");
    expect(source).toContain("收件人：");
    expect(source).not.toContain('label="在系統地圖開啟倉庫地址"');
  });

  it("客戶端會員導覽應使用頭像，已入庫包裹可選取後帶入集運申請", () => {
    const nav = read("../piggy-mobile/src/ui/PiggyBottomNav.tsx");
    const packages = read("../piggy-mobile/app/packages.tsx");
    const shipment = read("../piggy-mobile/app/shipment-create.tsx");
    expect(nav).toContain('icon: "person-circle-outline"');
    expect(nav).toContain('activeIcon: "person-circle"');
    expect(packages).toContain("合併");
    expect(packages).toContain('pathname: "/shipment-create"');
    expect(packages).toContain('item.status === "RECEIVED"');
    expect(shipment).toContain("params.packageIds");
    expect(shipment).toContain("requestedIds.filter");
  });

  it("管理端包裹分箱應支援新增、編輯並儲存箱號、尺寸、重量與計價類型", () => {
    const detail = read("../piggy-admin-mobile/app/admin/package-detail.tsx");
    const api = read("../piggy-admin-mobile/src/admin/adminApi.ts");
    expect(detail).toContain("新增分箱規格");
    expect(detail).toContain("編輯分箱規格");
    expect(detail).toContain("長（cm）");
    expect(detail).toContain("重量（kg）");
    expect(detail).toContain("adminApi.updatePackageBox");
    expect(api).toContain('"admin.packages.boxes.update"');
  });
});
