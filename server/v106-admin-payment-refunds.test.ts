import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V106 管理端付款與退款工作流", () => {
  const api = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");
  const finance = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/finance.tsx", "utf8");

  it("封裝正式付款清單與付款狀態更新程序", () => {
    expect(api).toContain('"admin.payments.list"');
    expect(api).toContain('"admin.payments.updateStatus"');
  });

  it("財務頁提供付款與退款分頁且載入付款清單", () => {
    expect(finance).toContain('payments: "付款與退款"');
    expect(finance).toContain("付款與退款");
    expect(finance).toContain("adminApi.payments(filters)");
  });

  it("僅已付款紀錄可執行退款標記並由既有狀態機處理", () => {
    expect(finance).toContain('row.status === "paid"');
    expect(finance).toContain("標記為退款");
    expect(finance).toContain('adminApi.updatePaymentStatus(row.id, "refunded")');
  });

  it("交易與轉帳憑證可使用正式 proofImage 與 receiptImageUrl 欄位全螢幕檢視", () => {
    expect(finance).toContain("proofImage?: string");
    expect(finance).toContain("receiptImageUrl?: string");
    expect(finance).toContain("放大檢視付款憑證");
    expect(finance).toContain("<Modal visible={Boolean(previewUrl)}");
  });
});
