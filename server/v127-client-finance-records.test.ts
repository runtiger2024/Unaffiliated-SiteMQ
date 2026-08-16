import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, ".."); const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");
describe("V127：客戶端付款與發票紀錄", () => {
  it("App v1 應以已驗證會員身分提供自身付款與發票唯讀清單", () => { const route = read("server/appApiRoute.ts"); expect(route).toContain('appApiRouter.get("/api/v1/payments"'); expect(route).toContain('appApiRouter.get("/api/v1/invoices"'); expect(route).toContain("userId: (req as any).appUser.id"); });
  it("客戶端應提供付款、發票、狀態及搜尋原生頁與會員中心入口", () => { const api = read("../piggy-mobile/src/api/client.ts"); const page = read("../piggy-mobile/app/finance-records.tsx"); const profile = read("../piggy-mobile/app/profile.tsx"); expect(api).toContain("/api/v1/payments?"); expect(api).toContain("/api/v1/invoices?"); expect(page).toContain("電子發票"); expect(page).toContain("付款紀錄"); expect(profile).toContain("付款與發票"); });
});
