import { describe, expect, it } from "vitest";
import fs from "node:fs";
describe("V134 客戶端預報包裹編輯與刪除", () => {
  const apiRoute = fs.readFileSync("server/appApiRoute.ts", "utf8"); const client = fs.readFileSync("/home/ubuntu/piggy-mobile/src/api/client.ts", "utf8"); const screen = fs.readFileSync("/home/ubuntu/piggy-mobile/app/package-edit.tsx", "utf8");
  it("以正式 packages router 與所有權程序提供 App v1 更新及刪除", () => { expect(apiRoute).toContain('packagesRouter.createCaller'); expect(apiRoute).toContain('appApiRouter.patch("/api/v1/packages/:id"'); expect(apiRoute).toContain('appApiRouter.delete("/api/v1/packages/:id"'); });
  it("僅為待入庫且未加入集運的預報包裹顯示原生編輯與刪除", () => { expect(screen).toContain('found.status !== "PENDING" || found.shipmentId'); expect(screen).toContain("appData.updatePackage"); expect(screen).toContain("appData.deletePackage"); expect(client).toContain("updatePackage:"); expect(client).toContain("deletePackage:"); });
});
