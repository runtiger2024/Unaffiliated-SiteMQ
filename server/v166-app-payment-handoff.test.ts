import { describe, expect, it } from "vitest";
import { appPaymentHandoffTtlMs, createAppPaymentHandoff, verifyAppPaymentHandoff } from "./services/appPaymentHandoff";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");
const secret = "v166-test-only-signing-secret";

describe("V166 原生 App 金流 form handoff", () => {
  it("僅為 HTTPS 付款表單產生短效、可驗證的 handoff", () => {
    const token = createAppPaymentHandoff({
      gateway: "ecpay",
      userId: 42,
      actionUrl: "https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5",
      fields: { MerchantID: "2000132", MerchantTradeNo: "RPTEST001", CheckMacValue: "SIGNATURE" },
    }, secret, 10_000);
    expect(verifyAppPaymentHandoff(token, secret, 10_001)).toMatchObject({ gateway: "ecpay", actionUrl: "https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5" });
    expect(() => verifyAppPaymentHandoff(token, secret, 10_000 + appPaymentHandoffTtlMs)).toThrow("付款連結已過期或無效");
    expect(() => createAppPaymentHandoff({ gateway: "ecpay", userId: 42, actionUrl: "http://example.test/pay", fields: { x: "1" } }, secret)).toThrow("付款網址無效");
  });

  it("拒絕經竄改的 token，且 App 只開啟伺服器產生的 handoff URL", () => {
    const token = createAppPaymentHandoff({ gateway: "newebpay", userId: 9, actionUrl: "https://ccore.newebpay.com/MPG/mpg_gateway", fields: { MerchantID: "MS123", TradeInfo: "signed" } }, secret);
    expect(() => verifyAppPaymentHandoff(`${token}x`, secret)).toThrow("付款連結驗證失敗");
    const createScreen = read("../piggy-mobile/app/shipment-create.tsx");
    const shipmentsScreen = read("../piggy-mobile/app/shipments.tsx");
    expect(createScreen).toContain("created.appPaymentHandoff?.url");
    expect(shipmentsScreen).toContain("appData.retryShipmentPayment");
    expect(shipmentsScreen).toContain("WebBrowser.openBrowserAsync(url)");
  });
});
