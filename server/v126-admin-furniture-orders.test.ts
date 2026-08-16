import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");
describe("V126：管理端傢俱代採購訂單", () => {
  it("應封裝正式傢俱訂單清單與更新程序", () => { const api = read("../piggy-admin-mobile/src/admin/adminApi.ts"); expect(api).toContain('"admin.furnitureOrders.list"'); expect(api).toContain('"admin.furnitureOrders.update"'); });
  it("應提供中文搜尋、狀態、報價與客服備註表單及設定入口", () => { const page = read("../piggy-admin-mobile/app/admin/furniture-orders.tsx"); const settings = read("../piggy-admin-mobile/app/admin/settings.tsx"); expect(page).toContain("搜尋代採購訂單"); expect(page).toContain("報價金額"); expect(page).toContain("客服備註"); expect(settings).toContain("傢俱代採購訂單"); });
});
