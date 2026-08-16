import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = "/home/ubuntu";
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V132 管理端未預報包裹手動建檔", () => {
  const warehouse = read("piggy-admin-mobile/app/admin/warehouse.tsx");
  const api = read("piggy-admin-mobile/src/admin/adminApi.ts");
  const router = read("piggy-code-review/server/routers/admin/packages.ts");

  it("查無預報包裹時提供置頂手動建檔表單", () => {
    expect(warehouse).toContain("建立未預報包裹");
    expect(warehouse).toContain('visible={manualOpen}');
    expect(warehouse).toContain("建立包裹並完成入庫");
  });

  it("透過既有受稽核的包裹建立程序寫入會員、商品、分箱與已入庫狀態", () => {
    expect(warehouse).toContain("adminApi.createPackage");
    expect(warehouse).toContain('status: "RECEIVED"');
    expect(warehouse).toContain("billingCategory");
    expect(warehouse).toContain("boxes: prepared.length ? prepared : undefined");
    expect(api).toContain('"admin.packages.create"');
    expect(router).toContain('action: "CREATE_PACKAGE"');
  });

  it("保留既有已入庫通知與活動日誌，不在原生頁繞過後端副作用", () => {
    expect(router).toContain('event: "package_received"');
    expect(warehouse).toContain("warehouseUploadPhoto");
    expect(warehouse).toContain("updatePackage");
  });
});
