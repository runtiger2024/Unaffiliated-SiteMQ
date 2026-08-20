import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = "/home/ubuntu";
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V132 管理端未預報包裹手動建檔", () => {
  const warehouse = read("piggy-admin-mobile/app/admin/warehouse.tsx");
  const api = read("piggy-admin-mobile/src/admin/adminApi.ts");
  const router = read("piggy-code-review/server/routers/warehouse.ts");

  it("查無預報包裹時提供置頂待會員認領表單", () => {
    expect(warehouse).toContain("建立待會員認領包裹");
    expect(warehouse).toContain('visible={manualOpen}');
    expect(warehouse).toContain("加入待會員認領工作池");
  });

  it("不要求倉庫猜測會員，改由受稽核程序建立 UNCLAIMED 包裹與分箱證據", () => {
    expect(warehouse).toContain("adminApi.warehouseCreateUnclaimed");
    expect(warehouse).toContain("不需要、也不應猜測會員 ID");
    expect(warehouse).toContain("boxes: prepared.length ? prepared : undefined");
    expect(api).toContain('"warehouse.createAndScanIn"');
    expect(router).toContain('status: input.userId ? "RECEIVED" : "UNCLAIMED"');
    expect(router).toContain("不可替未預報包裹指定會員或計價類別");
  });

  it("保留到倉照片、活動日誌與管理員待認領通知，不在原生頁繞過後端副作用", () => {
    expect(router).toContain('action: "CREATE_AND_SCAN_IN"');
    expect(router).toContain('event: "package_received_admin"');
    expect(router).toContain("warehouseImages");
    expect(warehouse).toContain("warehouseUploadPhoto");
  });
});
