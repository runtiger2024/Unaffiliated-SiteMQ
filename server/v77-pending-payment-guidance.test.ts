import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(resolve(__dirname, "../client/src/pages/dashboard/Shipments.tsx"), "utf-8");
const pendingBlock = source.slice(source.indexOf('{s.status === "PENDING_PAYMENT" && ('), source.indexOf("{s.status === \"AWAITING_REVIEW\"", source.indexOf('{s.status === "PENDING_PAYMENT" && (')));

describe("V77：待付款集運單提醒", () => {
  it("以橘色提醒顯示待付款狀態並引導查看詳情", () => {
    expect(pendingBlock).toContain("bg-amber-50 border border-amber-300");
    expect(pendingBlock).toContain("⚠️ 尚未付款");
    expect(pendingBlock).toContain("查看詳情");
    expect(pendingBlock).toContain("text-amber-800");
  });

  it("銀行轉帳待付款訂單顯示匯款資訊及一鍵複製", () => {
    expect(pendingBlock).toContain('s.paymentMethod === "TRANSFER" && bankInfo');
    expect(pendingBlock).toContain("匯款帳號資訊");
    expect(pendingBlock).toContain("一鍵複製帳號資訊");
    expect(pendingBlock).toContain("navigator.clipboard.writeText(text)");
  });
});
