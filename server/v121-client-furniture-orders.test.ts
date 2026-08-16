import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");
describe("V121：客戶端傢俱代採購", () => {
  it("應封裝正式傢俱訂單查詢與建立程序", () => { const api = read("../piggy-mobile/src/api/client.ts"); expect(api).toContain('"furniture.list"'); expect(api).toContain('"furniture.create"'); });
  it("應提供原生申請、歷史訂單與會員中心入口", () => { const page = read("../piggy-mobile/app/furniture.tsx"); const profile = read("../piggy-mobile/app/profile.tsx"); expect(page).toContain("送出代採購需求"); expect(page).toContain("我的代採購訂單"); expect(profile).toContain("傢俱代採購"); });
});
