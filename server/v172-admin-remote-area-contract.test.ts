import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V172 管理端偏遠地區規則契約", () => {
  it("管理端 App 使用既有 calculator 判別 procedure 與受權限保護的設定 CRUD", () => {
    const api = read("../piggy-admin-mobile/src/admin/adminApi.ts");
    expect(api).toContain('"calculator.detectRemoteArea"');
    expect(api).toContain('"admin.settings.upsert"');
    expect(api).toContain("Authorization: `Bearer ${accessToken}`");
    expect(api).toContain("await tokenStore.access()");
  });
  it("費率工作台管理三碼郵遞區號、拒絕重複並提供不寫入資料的地址測試", () => {
    const rates = read("../piggy-admin-mobile/app/admin/rates.tsx");
    expect(rates).toContain("remote_area_zipcodes");
    expect(rates).toContain("/^\\d{3}$/");
    expect(rates).toContain("郵遞區號重複");
    expect(rates).toContain("地址偏遠地區判別測試");
    expect(rates).toContain("測試不會寫入訂單或更改費率");
  });
});
