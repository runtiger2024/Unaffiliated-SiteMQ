import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");

describe("V120：管理端倉庫人員常用職務", () => {
  it("應封裝既有倉庫職務建立程序並提供中文確認入口", () => {
    const api = read("../piggy-admin-mobile/src/admin/adminApi.ts");
    const page = read("../piggy-admin-mobile/app/admin/permissions.tsx");
    const router = read("server/routers/warehouse.ts");
    expect(api).toContain('"warehouse.seedWarehouseRole"');
    expect(page).toContain("一鍵建立倉庫人員職務");
    expect(page).toContain("建立倉庫人員常用職務");
    expect(router).toContain("seedWarehouseRole");
  });
});
