import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(resolve(__dirname, "../client/src/pages/dashboard/Shipments.tsx"), "utf-8");

describe("V74：集運單虛擬帳號複製", () => {
  it("提供可重試的虛擬帳號複製動作與成功提示", () => {
    expect(source).toContain("const handleCopyVirtualAccount = async () =>");
    expect(source).toContain("await navigator.clipboard.writeText(virtualAccount)");
    expect(source).toContain('toast.success("虛擬帳號已複製")');
    expect(source).toContain('toast.error("無法複製帳號，請長按或手動選取後複製")');
  });

  it("複製按鈕具明確的按鈕型別與無障礙名稱", () => {
    expect(source).toContain('type="button"');
    expect(source).toContain('aria-label="複製虛擬帳號"');
    expect(source).toContain("onClick={handleCopyVirtualAccount}");
  });
});
