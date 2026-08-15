import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(
  resolve(__dirname, "../client/src/pages/admin/AdminLogs.tsx"),
  "utf-8",
);

describe("V96：管理端操作日誌查詢錯誤恢復", () => {
  it("在 activityLogs query 失敗時保留錯誤狀態與重新載入能力", () => {
    expect(source).toContain("isError, error, refetch");
    expect(source).toContain("isError ?");
    expect(source).toContain("操作日誌載入失敗");
    expect(source).toContain("onClick={() => void refetch()}");
    expect(source).toContain("重新載入");
  });
});
