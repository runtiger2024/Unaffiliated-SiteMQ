import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { mergeClientFeatureConfig, parseClientPaymentFeatureFlags } from "./services/clientFeatureFlags";

describe("V356：跨平台功能旗標治理", () => {
  it("管理端局部更新功能旗標時，應保留既有付款與費率設定", () => {
    expect(mergeClientFeatureConfig(
      { walletEnabled: true, ecpayFeeRate: 0.03, newebpayEnabled: true },
      { walletEnabled: false },
    )).toEqual({ walletEnabled: false, ecpayFeeRate: 0.03, newebpayEnabled: true });
  });

  it("拒絕非 boolean 的會員功能旗標，避免錯誤格式被所有客戶端誤解", () => {
    expect(() => mergeClientFeatureConfig({}, { furnitureEnabled: "false" })).toThrow("furnitureEnabled 必須為 boolean");
  });

  it("線上金流必須由總開關及個別開關明確啟用，避免未完善付款服務被預設顯示", () => {
    expect(parseClientPaymentFeatureFlags({ newebpayEnabled: true })).toMatchObject({ newebpayEnabled: false });
    expect(parseClientPaymentFeatureFlags({ onlinePaymentsEnabled: true, newebpayEnabled: true })).toMatchObject({ newebpayEnabled: true });
  });

  it("客戶端應在設定讀取失敗時保守隱藏入口，並保護錢包、代採購與社群直接路由", () => {
    const mobileRoot = resolve(process.cwd(), "../piggy-mobile-full");
    const provider = readFileSync(resolve(mobileRoot, "src/features/clientFeatureFlags.tsx"), "utf8");
    const profile = readFileSync(resolve(mobileRoot, "app/profile.tsx"), "utf8");
    const wallet = readFileSync(resolve(mobileRoot, "app/wallet.tsx"), "utf8");
    const furniture = readFileSync(resolve(mobileRoot, "app/furniture.tsx"), "utf8");
    const notes = readFileSync(resolve(mobileRoot, "app/notes.tsx"), "utf8");
    expect(provider).toContain("SAFE_CLIENT_FEATURE_FLAGS");
    expect(provider).toContain("walletEnabled: false");
    expect(provider).toContain("ClientFeatureGate");
    expect(profile).toContain("features.walletEnabled ? <QuickLink label=\"我的錢包\"");
    expect(profile).toContain("features.furnitureEnabled ? <QuickLink label=\"傢俱代採購\"");
    expect(profile).toContain("features.communityEnabled ? <QuickLink label=\"我的筆記與社群\"");
    expect(wallet).toContain('ClientFeatureGate feature="walletEnabled"');
    expect(furniture).toContain('ClientFeatureGate feature="furnitureEnabled"');
    expect(notes).toContain('ClientFeatureGate feature="communityEnabled"');
  });
});
