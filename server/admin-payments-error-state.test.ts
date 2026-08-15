import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

describe("管理端付款列表錯誤恢復", () => {
  it("顯示 query error 並提供手動重試，不以空付款紀錄掩蓋失敗", () => {
    const source = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminPayments.tsx"), "utf-8");
    expect(source).toContain("isError, error: listError, refetch: refetchPayments");
    expect(source).toContain("無法載入付款紀錄");
    expect(source).toContain("onClick={() => refetchPayments()}");
    expect(source).toContain("重新載入");
  });
});
