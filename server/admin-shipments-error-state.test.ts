import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

describe("管理端集運單列表錯誤恢復", () => {
  it("顯示 query error 並提供手動重試，不以空清單掩蓋載入失敗", () => {
    const source = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminShipments.tsx"), "utf-8");
    expect(source).toContain("isError, error: listError, refetch: refetchShipments");
    expect(source).toContain("無法載入集運單列表");
    expect(source).toContain("onClick={() => refetchShipments()}");
    expect(source).toContain("重新載入");
  });
});
