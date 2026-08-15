import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(
  resolve(__dirname, "../client/src/pages/admin/AdminTransfers.tsx"),
  "utf-8",
);

describe("V96：管理端轉帳對帳查詢錯誤恢復", () => {
  it("三個金融審核列表都保留錯誤狀態與個別重新載入能力", () => {
    expect(source).toContain("function QueryErrorState");
    expect(source).toContain('title="付款憑證審核清單"');
    expect(source).toContain('title="線上付款記錄"');
    expect(source).toContain('title="銀行轉帳申請"');
    expect(source.match(/isError, error, refetch/g)).toHaveLength(3);
    expect(source.match(/onRetry=\{\(\) => void refetch\(\)\}/g)).toHaveLength(3);
    expect(source).toContain("重新載入");
  });
});
