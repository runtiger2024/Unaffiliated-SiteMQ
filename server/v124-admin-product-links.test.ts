import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");
describe("V124：管理端商品連結", () => {
  it("應封裝正式商品網址清單程序", () => { const api = read("../piggy-admin-mobile/src/admin/adminApi.ts"); expect(api).toContain('"admin.packages.listWithUrl"'); });
  it("應提供商品網址搜尋、複製、系統瀏覽器開啟與設定入口", () => { const page = read("../piggy-admin-mobile/app/admin/product-links.tsx"); const settings = read("../piggy-admin-mobile/app/admin/settings.tsx"); expect(page).toContain("搜尋商品連結"); expect(page).toContain("複製連結"); expect(page).toContain("系統瀏覽器開啟"); expect(settings).toContain("商品連結查詢"); });
});
