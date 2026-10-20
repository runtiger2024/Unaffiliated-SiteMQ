import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V210 管理端集運單詳情透明化", () => {
  const page = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/shipments.tsx", "utf8");
  const router = fs.readFileSync("/home/ubuntu/piggy-code-review/server/routers/admin/shipments.ts", "utf8");

  it("以既有管理員明細程序載入關聯包裹，不新增獨立寫入資料流", () => {
    expect(router).toContain("const pkgs = await getShipmentPackages(input.id)");
    expect(router).toContain("getUserById(shipment.userId)");
    expect(router).toContain("toAdminShipmentOwner({");
    expect(router).toContain("packages: pkgs");
    expect(page).toContain("const packages = Array.isArray(detail?.packages) ? detail.packages : []");
  });

  it("以中文工作卡呈現物流、規格、計費類別、分箱、倉庫照片與費用明細", () => {
    expect(page).toContain("下單會員");
    expect(page).toContain("會員編號：");
    expect(page).toContain("會員 Email：");
    expect(page).toContain("收件、付款憑證與包裹");
    expect(page).toContain("分箱／材積");
    expect(page).toContain("費用、物流與狀態更新");
  });

  it("保留付款憑證、文件輸出與依狀態機執行的取消／退款作業入口", () => {
    expect(page).toContain("付款方式：");
    expect(page).toContain("A4 作業單 PDF");
    expect(page).toContain("物流標籤 PDF");
    expect(page).toContain('status: "CANCELLED"');
    expect(page).toContain("adminApi.deleteShipment(detail.id)");
  });
});
