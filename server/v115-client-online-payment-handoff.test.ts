import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V115 客戶端線上付款系統瀏覽器交接", () => {
  const route = fs.readFileSync("/home/ubuntu/piggy-code-review/server/appApiRoute.ts", "utf8");
  const client = fs.readFileSync("/home/ubuntu/piggy-mobile/src/api/client.ts", "utf8");
  const screen = fs.readFileSync("/home/ubuntu/piggy-mobile/app/shipment-create.tsx", "utf8");

  it("僅將既有正式 procedure 支援的付款方式加入 App REST 白名單，並以受控網站 origin 建單", () => {
    expect(route).toContain('"ECPAY_CREDIT"');
    expect(route).toContain('"NEWEBPAY_CREDIT"');
    expect(route).toContain('"SINOPAC_CREDIT"');
    expect(route).toContain('"SINOPAC_VACC"');
    expect(route).toContain('getSettingByKey("site_url")');
    expect(route).toContain("configuredOrigin");
    expect(route).toContain("appRequestKey: requestKey, origin");
  });

  it("在客戶端保留轉帳與錢包流程，並以付款閘道安全網址開啟系統瀏覽器", () => {
    expect(client).toContain('paymentMethod: "TRANSFER" | "WALLET" | "ECPAY_CREDIT"');
    expect(client).toContain('"SINOPAC_CREDIT" | "SINOPAC_VACC"');
    expect(client).toContain("sinopacResult?: { payUrl?: string");
    expect(client).toContain("appPaymentHandoff?: { gateway: \"ecpay\" | \"newebpay\"; url: string }");
    expect(screen).toContain("ECPAY_CREDIT");
    expect(screen).toContain("NEWEBPAY_CREDIT");
    expect(screen).toContain("SINOPAC_CREDIT");
    expect(screen).toContain("SINOPAC_VACC");
    expect(screen).toContain("WebBrowser.openBrowserAsync(paymentUrl)");
    expect(screen).toContain('router.replace("/shipments")');
  });
});
