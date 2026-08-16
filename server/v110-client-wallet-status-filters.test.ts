import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V110 客戶端錢包交易狀態篩選", () => {
  const wallet = fs.readFileSync("/home/ubuntu/piggy-mobile/app/wallet.tsx", "utf8");

  it("提供全部、待審核、已完成與失敗的中文交易篩選", () => {
    expect(wallet).toContain('"all" | "PENDING" | "COMPLETED" | "FAILED"');
    expect(wallet).toContain("全部");
    expect(wallet).toContain("transactionStatusLabel(value)");
  });

  it("篩選僅改變錢包流水顯示，不改變後端交易資料", () => {
    expect(wallet).toContain('filter === "all" || item.status === filter');
    expect(wallet).toContain("此篩選條件下沒有交易流水。");
  });
});
