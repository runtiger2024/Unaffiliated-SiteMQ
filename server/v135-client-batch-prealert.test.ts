import { describe, expect, it } from "vitest";
import fs from "node:fs";
describe("V135 客戶端批量預報", () => { const route = fs.readFileSync("server/appApiRoute.ts", "utf8"); const screen = fs.readFileSync("/home/ubuntu/piggy-mobile/app/package-prealert.tsx", "utf8"); it("安全轉送正式批量程序", () => { expect(route).toContain('appApiRouter.post("/api/v1/packages/batch"'); expect(route).toContain("caller.batchCreate"); }); it("提供最多二十筆輸入與逐筆驗證", () => { expect(screen).toContain("packages.length < 20"); expect(screen).toContain("appData.createPackages"); expect(screen).toContain("每筆包裹都需要商品名稱"); }); });
