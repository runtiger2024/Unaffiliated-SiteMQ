import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

describe("管理端會員列表錯誤恢復", () => {
  it("顯示 query error 並提供手動重試，不以空會員清單掩蓋失敗", () => {
    const source = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminUsers.tsx"), "utf-8");
    expect(source).toContain("isError, error: listError, refetch: refetchUsers");
    expect(source).toContain("無法載入會員列表");
    expect(source).toContain("onClick={() => refetchUsers()}");
    expect(source).toContain("重新載入");
  });
});
