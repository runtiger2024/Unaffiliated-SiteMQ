import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V113 管理端財務進階篩選", () => {
  const finance = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/finance.tsx", "utf8");
  const api = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");

  it("以既有交易、轉帳、付款及發票程序傳遞狀態與關鍵字篩選", () => {
    expect(finance).toContain("statusFilter");
    expect(finance).toContain("keyword.trim()");
    expect(finance).toContain("adminApi.transactions(filters)");
    expect(finance).toContain("adminApi.transfers(filters)");
    expect(finance).toContain("adminApi.payments(filters)");
    expect(finance).toContain("adminApi.invoices(filters)");
    expect(api).toContain('"admin.transactions.list"');
    expect(api).toContain('"admin.transfers.list"');
  });

  it("保留待審核預設、中文篩選與既有帳務操作入口", () => {
    expect(finance).toContain('setStatusFilter(tab === "transactions" || tab === "transfers" ? "PENDING" : "")');
    expect(finance).toContain("全部狀態");
    expect(finance).toContain("套用篩選");
    expect(finance).toContain("標記為退款");
    expect(finance).toContain("開立折讓");
  });
});
