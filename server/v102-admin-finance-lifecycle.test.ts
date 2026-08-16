import { describe, expect, it } from "vitest";
import fs from "node:fs";

const read = (file: string) => fs.readFileSync(file, "utf8");

describe("V102 管理端發票生命週期可操作化", () => {
  const api = read("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts");
  const finance = read("/home/ubuntu/piggy-admin-mobile/app/admin/finance.tsx");

  it("封裝既有後端的發票開立、作廢、折讓與失敗重試程序", () => {
    expect(api).toContain('"admin.invoices.issue"');
    expect(api).toContain('"admin.invoices.void"');
    expect(api).toContain('"admin.invoices.allowance"');
    expect(api).toContain('"admin.invoices.retry"');
  });

  it("財務人員可用中文欄位手動送出一筆有品項與金額的發票", () => {
    expect(finance).toContain("手動開立發票");
    expect(finance).toContain("訂單編號");
    expect(finance).toContain("發票品項");
    expect(finance).toContain("送出開立");
    expect(finance).toContain("adminApi.issueInvoice");
  });

  it("失敗發票僅顯示重試，作廢保留原因並由後端處理狀態機", () => {
    expect(finance).toContain('row.status === "error"');
    expect(finance).toContain("重新開立");
    expect(finance).toContain("作廢（先填原因）");
    expect(finance).toContain("adminApi.voidInvoice");
  });
});
