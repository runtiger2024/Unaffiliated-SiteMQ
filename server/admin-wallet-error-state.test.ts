import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

describe("管理端錢包交易列表錯誤恢復", () => {
  it("顯示 query error 並提供手動重試，不以空交易紀錄掩蓋失敗", () => {
    const source = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminWallet.tsx"), "utf-8");
    expect(source).toContain("isError, error: listError, refetch: refetchTransactions");
    expect(source).toContain("無法載入錢包交易紀錄");
    expect(source).toContain("onClick={() => refetchTransactions()}");
    expect(source).toContain("重新載入");
  });
});
