import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const paymentRouter = readFileSync(resolve(__dirname, "routers/payment.ts"), "utf-8");
const callbackRouter = readFileSync(resolve(__dirname, "newebpayCallback.ts"), "utf-8");

describe("V72：藍新付款確認安全", () => {
  it("公開確認端點只回報目前付款狀態，不得直接更新付款、集運單或錢包", () => {
    const start = paymentRouter.indexOf("confirmNewebpayPayment: publicProcedure");
    const end = paymentRouter.indexOf("}),\n});", start);
    const endpoint = paymentRouter.slice(start, end);

    expect(endpoint).toContain("付款結果確認中，請稍後重新整理");
    expect(endpoint).not.toContain("updatePayment(");
    expect(endpoint).not.toContain("updateShipment(");
    expect(endpoint).not.toContain("atomicAddBalance(");
  });

  it("回呼必須通過 TradeSha 驗證，且回呼金額必須與付款記錄相符才會更新", () => {
    expect(callbackRouter).toContain('if (parsed.status === "SUCCESS" && parsed.isValid)');
    expect(callbackRouter).toContain("const expectedAmount = Math.round(Number(payment.amount))");
    expect(callbackRouter).toContain("Math.round(Number(amt)) !== expectedAmount");
    expect(callbackRouter).not.toContain("TradeSha 驗證失敗但 body.Status=SUCCESS，仍嘗試更新訂單狀態");
  });
});
