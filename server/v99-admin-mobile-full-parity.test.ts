import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = "/home/ubuntu";
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V99 管理端 App 正式後台功能對齊", () => {
  it("包裹單筆明細由 adminProcedure 供應，並保留分箱資料", () => {
    const router = read("piggy-code-review/server/routers/admin/packages.ts");
    expect(router).toContain("getById: adminProcedure");
    expect(router).toContain("listPackageBoxes(input.id)");
  });

  it("倉庫頁有明確拍照、掃碼、手動查詢、分箱與入庫通知工作流", () => {
    const screen = read("piggy-admin-mobile/app/admin/warehouse.tsx");
    expect(screen).toContain("拍照留存 · 掃碼入庫");
    expect(screen).toContain("拍攝入庫照片");
    expect(screen).toContain("掃描物流條碼");
    expect(screen).toContain("確認入庫並通知會員");
    expect(screen).toContain("warehouseUploadPhoto");
    expect(screen).toContain("warehouseScanIn");
  });

  it("包裹與集運列表會導向可操作的詳細作業，而非只供選取", () => {
    const packages = read("piggy-admin-mobile/app/admin/packages.tsx");
    const packageDetail = read("piggy-admin-mobile/app/admin/package-detail.tsx");
    const shipments = read("piggy-admin-mobile/app/admin/shipments.tsx");
    expect(packages).toContain("package-detail");
    expect(packageDetail).toContain("儲存包裹變更");
    expect(packageDetail).toContain("無主包裹認領審核");
    expect(shipments).toContain("集運單詳細作業");
    expect(shipments).toContain("付款憑證");
    expect(shipments).toContain("取消並釋放包裹");
  });

  it("內容管理可直接對正式新聞、FAQ 與服務項目執行 CRUD", () => {
    const api = read("piggy-admin-mobile/src/admin/adminApi.ts");
    const content = read("piggy-admin-mobile/app/admin/content.tsx");
    expect(api).toContain("admin.news.create");
    expect(api).toContain("admin.faqs.upsert");
    expect(api).toContain("admin.serviceItems.upsert");
    expect(content).toContain("新聞公告");
    expect(content).toContain("常見問答");
    expect(content).toContain("附加服務");
  });
});
