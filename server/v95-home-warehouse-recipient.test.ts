import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { getWarehouseRecipient } from "../client/src/lib/warehouseRecipient";
import { buildMemberWarehouseCard, serializeSelectedFields } from "../shared/memberWarehouseShare";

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
    expect(homeSource).toContain('<MemberWarehouseShareCard memberNo={user?.memberNo} memberReady={isAuthenticated && user?.id === homeScope.accountId} />');
    const shareSource = readFileSync(resolve(__dirname, "../client/src/components/MemberWarehouseShareCard.tsx"), "utf-8");
    expect(shareSource).toContain('const card = buildMemberWarehouseCard({ memberNo: ownMember, warehouse })');
    expect(shareSource).toContain('serializeSelectedFields(card, fields)');
    const warehouse = { id: 1, code: "SYN", name: "合成倉", recipient: "小跑豬+[您的姓名]", phone: "SYN", postalCode: "", address: "合成地址", isDefault: true };
    const card = buildMemberWarehouseCard({ memberNo: "RP1079241", warehouse });
    expect(card.values.recipient).toBe(getWarehouseRecipient(true, "RP1079241"));
    expect(serializeSelectedFields(card, ["recipient"])).toBe("收件人：小跑豬+RP1079241");
  });
});
