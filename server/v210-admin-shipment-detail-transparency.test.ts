import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V210 管理端集運單詳情透明化", () => {
  const page = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/shipments.tsx", "utf8");
  const router = fs.readFileSync("/home/ubuntu/piggy-code-review/server/routers/admin/shipments.ts", "utf8");

  it("以既有管理員明細程序載入關聯包裹，不新增獨立寫入資料流", () => {
    expect(router).toContain("const pkgs = await getShipmentPackages(input.id)");
    expect(router).toContain("return { ...shipment, packages: pkgs }");
    expect(page).toContain("const packages = Array.isArray(detail?.packages) ? detail.packages : []");
  });

  it("以中文工作卡呈現物流、規格、計費類別、分箱、倉庫照片與費用明細", () => {
    expect(page).toContain("物流編號：");
    expect(page).toContain("型號／規格");
    expect(page).toContain("計費類別：");
    expect(page).toContain("分箱尺寸與重量");
    expect(page).toContain("商品／倉庫照片");
    expect(page).toContain("費用明細");
    expect(page).toContain("parseRecord(detail.breakdownJson)");
  });

  it("保留付款憑證、文件輸出與依狀態機執行的取消／退款作業入口", () => {
    expect(page).toContain("付款方式：");
    expect(page).toContain("A4 作業單 PDF");
    expect(page).toContain("物流標籤 PDF");
    expect(page).toContain('status: "CANCELLED"');
    expect(page).toContain("adminApi.deleteShipment(detail.id)");
  });
});
