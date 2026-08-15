import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { getWarehouseRecipient } from "../client/src/lib/warehouseRecipient";

const homeSource = readFileSync(
  resolve(__dirname, "../client/src/pages/Home.tsx"),
  "utf-8",
);

describe("V95：主頁傢俱倉收件人會員編號", () => {
  it("已登入會員以穩定的會員編號作為收件人後綴", () => {
    expect(getWarehouseRecipient(true, "RP1079241")).toBe("小跑豬+RP1079241");
    expect(getWarehouseRecipient(true, "  RP1079241  ")).toBe("小跑豬+RP1079241");
  });

  it("未登入或沒有有效會員編號時不揭露姓名，改用會員備援文案", () => {
    expect(getWarehouseRecipient(false, "RP1079241")).toBe("小跑豬+會員");
    expect(getWarehouseRecipient(true, null)).toBe("小跑豬+會員");
    expect(getWarehouseRecipient(true, "   ")).toBe("小跑豬+會員");
  });

  it("主頁將卡片與複製內容共用的 warehouseInfo 收件人導向此規則", () => {
    expect(homeSource).toContain("getWarehouseRecipient(isAuthenticated, user?.memberNo)");
    expect(homeSource).toContain("收件：${info.recipient}");
    expect(homeSource).toContain("登入後會自動帶入您的會員編號");
  });
});
