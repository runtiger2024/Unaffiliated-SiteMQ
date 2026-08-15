import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(
  resolve(__dirname, "../client/src/pages/admin/AdminInvoices.tsx"),
  "utf-8",
);

describe("V96：管理端發票查詢錯誤恢復", () => {
  it("發票統計與列表失敗時保留原因與個別重新載入控制", () => {
    expect(source).toContain("發票統計載入失敗");
    expect(source).toContain("發票紀錄載入失敗");
    expect(source).toContain("isError, error, refetch");
    expect(source.match(/onClick=\{\(\) => void refetch\(\)\}/g)).toHaveLength(2);
    expect(source).toContain("重新載入");
  });
});
