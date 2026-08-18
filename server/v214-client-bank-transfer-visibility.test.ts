import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V214 客戶端銀行轉帳資訊即時顯示", () => {
  const screen = fs.readFileSync("/home/ubuntu/piggy-mobile/app/shipment-create.tsx", "utf8");
  const api = fs.readFileSync("/home/ubuntu/piggy-code-review/server/appApiRoute.ts", "utf8");

  it("選擇銀行轉帳時透過既有 paymentInfo API 讀取正式收款帳戶", () => {
    expect(screen).toContain('if (paymentMethod !== "TRANSFER") return');
    expect(screen).toContain("appData.paymentInfo()");
    expect(api).toContain('getSettingByKey("bank_info")');
    expect(api).toContain("ok(res, account ? { bankName, branch, account, holder } : null)");
  });

  it("在付款確認階段顯示帳戶資料、同步狀態與未設定安全提示", () => {
    expect(screen).toContain("正式收款帳戶");
    expect(screen).toContain("正在同步管理端設定的收款資訊");
    expect(screen).toContain("戶名：{bankInfo.holder}");
    expect(screen).toContain("帳號：{bankInfo.account}");
    expect(screen).toContain("目前尚未設定收款帳戶");
  });

  it("提供一鍵複製，同時保留集運建立後的付款憑證提示流程", () => {
    expect(screen).toContain("bankPaymentText(bankInfo)");
    expect(screen).toContain("一鍵複製匯款資訊");
    expect(screen).toContain('paymentMethod === "TRANSFER"');
    expect(screen).toContain("集運單已建立，請完成轉帳");
  });
});
