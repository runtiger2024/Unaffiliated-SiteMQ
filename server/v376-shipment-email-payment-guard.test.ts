import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseClientFeatureFlags, parseClientPaymentFeatureFlags } from "./services/clientFeatureFlags";

const mobileRoot = resolve(process.cwd(), "../piggy-mobile-full");
const mobileShipmentCreate = readFileSync(resolve(mobileRoot, "app/shipment-create.tsx"), "utf8");
const mobileClient = readFileSync(resolve(mobileRoot, "src/api/client.ts"), "utf8");
const appApi = readFileSync(resolve(process.cwd(), "server/appApiRoute.ts"), "utf8");
const shipmentRouter = readFileSync(resolve(process.cwd(), "server/routers/shipments.ts"), "utf8");
const paymentRouter = readFileSync(resolve(process.cwd(), "server/routers/payment.ts"), "utf8");
const websiteShipments = readFileSync(resolve(process.cwd(), "client/src/pages/dashboard/Shipments.tsx"), "utf8");
const websiteWallet = readFileSync(resolve(process.cwd(), "client/src/pages/dashboard/Wallet.tsx"), "utf8");
const adminSettings = readFileSync(resolve(process.cwd(), "client/src/pages/admin/AdminSettings.tsx"), "utf8");

describe("V376：集運可完成性與未開放付款功能保護", () => {
  it("沒有明確營運開關時，錢包、信用卡與虛擬帳號一律不對會員開放", () => {
    expect(parseClientFeatureFlags({})).toMatchObject({ walletEnabled: false });
    expect(parseClientPaymentFeatureFlags({ walletEnabled: true, ecpayEnabled: true, newebpayEnabled: true, sinopacEnabled: true })).toEqual({
      walletEnabled: true,
      ecpayEnabled: false,
      newebpayEnabled: false,
      sinopacEnabled: false,
    });
    expect(parseClientPaymentFeatureFlags({ onlinePaymentsEnabled: true, walletEnabled: true, ecpayEnabled: true, newebpayEnabled: true, sinopacEnabled: true })).toEqual({
      walletEnabled: true,
      ecpayEnabled: true,
      newebpayEnabled: true,
      sinopacEnabled: true,
    });
  });

  it("後端會拒絕未開放的錢包與線上金流，避免舊版客戶端繞過 UI", () => {
    expect(appApi).toContain("getClientPaymentFeatureFlags");
    expect(appApi).toContain("線上信用卡與虛擬帳號付款功能目前尚未開放");
    expect(shipmentRouter).toContain("getClientPaymentFeatureFlags");
    expect(paymentRouter).toContain("getClientPaymentFeatureFlags");
  });

  it("行動端在集運流程中顯示並一次性儲存常用 Email，且只保留銀行轉帳", () => {
    expect(mobileShipmentCreate).toContain("常用 Email（電子發票與重要通知）");
    expect(mobileShipmentCreate).toContain("if (normalizedEmail !== storedEmail || shouldSaveCompanyInvoice)");
    expect(mobileShipmentCreate).toContain('useState<PaymentMethod>("TRANSFER")');
    expect(mobileShipmentCreate).not.toContain('title: "線上信用卡"');
    expect(mobileShipmentCreate).not.toContain('title: "線上虛擬帳號"');
    expect(mobileClient).toContain("email?: string");
  });

  it("網站同樣以總開關控制付款入口，且管理端可明確管理此狀態", () => {
    // V402 is more restrictive than the historical total switch: none of these payment entries can open.
    expect(websiteShipments).toContain("const ecpayEnabled = false, walletEnabled = false, newebpayEnabled = false, sinopacEnabled = false");
    expect(websiteShipments).toContain('paymentMethod: "TRANSFER", usePoints: 0');
    for (const flag of ["ecpayEnabled", "newebpayEnabled", "sinopacEnabled", "walletEnabled"]) expect(websiteShipments).toContain(`${flag} &&`);
    expect(websiteWallet).toContain("const onlinePaymentsEnabled: boolean = featureConfig.onlinePaymentsEnabled === true");
    expect(adminSettings).toContain("線上付款總開關");
    expect(adminSettings).toContain("onlinePaymentsEnabled");
  });
});
