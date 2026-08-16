import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V133 客戶端銀行轉帳一鍵複製", () => {
  const screen = fs.readFileSync("/home/ubuntu/piggy-mobile/app/shipment-create.tsx", "utf8");
  const api = fs.readFileSync("/home/ubuntu/piggy-mobile/src/api/client.ts", "utf8");

  it("建立轉帳集運單後使用正式 payment-info，提供一鍵複製", () => {
    expect(api).toContain("paymentInfo: () => request<BankPaymentInfo | null>(\"/api/v1/payment-info\")");
    expect(screen).toContain("appData.paymentInfo()");
    expect(screen).toContain("Clipboard.setStringAsync(bankText)");
    expect(screen).toContain("一鍵複製匯款資訊");
  });

  it("保留線上金流與錢包付款分支", () => {
    expect(screen).toContain("WebBrowser.openBrowserAsync(paymentUrl)");
    expect(screen).toContain('id: "WALLET"');
    expect(screen).toContain('paymentMethod === "TRANSFER"');
  });
});
