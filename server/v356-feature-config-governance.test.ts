import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { mergeClientFeatureConfig, parseClientPaymentFeatureFlags } from "./services/clientFeatureFlags";
import { pointsGate } from "../../app/src/lib/member/points";

const mobileSource = (path: string) => readFileSync(new URL(`../../app/${path}`, import.meta.url), "utf8");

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

  it("我的錢包導向 /wallet；設定失敗仍保護積分、代採購與社群，不以點數開關授權現金", () => {
    // The authorised wallet has independent TWD and POINTS sections.
    // Its constant navigation label never authorises points IO or cash payments.
    const profile = mobileSource("app/profile.tsx");
    const wallet = mobileSource("app/wallet.tsx");
    const furniture = mobileSource("app/furniture.tsx");
    const notes = mobileSource("app/notes.tsx");
    expect(pointsGate(null)).toBe(false);
    expect(pointsGate({ walletEnabled: true })).toBe(false);
    expect(pointsGate({ pointsEnabled: "true", walletEnabled: true })).toBe(false);
    expect(pointsGate({ pointsEnabled: false, walletEnabled: true })).toBe(false);
    expect(pointsGate({ pointsEnabled: true, walletEnabled: false })).toBe(true);
    expect(profile).toContain("['我的錢包','/wallet']");
    expect(profile).not.toContain("['積分中心','/wallet']");
    expect(wallet).toContain('title="我的錢包"');
    expect(profile).toContain("readNewClientFeatures(flags.error || flags.loading ? null : flags.value)");
    expect(profile).toContain("!flags.error && !flags.loading && flags.value?.pointsEnabled === true");
    expect(profile).toContain("!flags.error && flags.value?.furnitureEnabled === true");
    expect(profile).toContain("!flags.error && flags.value?.communityEnabled === true");
    expect(wallet).toContain("scope && !flags.error && !flags.loading && pointsGate(flags.value) ? <PointsSection");
    expect(wallet).toContain("<CashWalletSection");
    expect(wallet).toContain("scope={scope}");
    expect(wallet).toContain("memberApi.points({ scope: ticket })");
    expect(wallet).toContain("memberApi.pointsLedger(page, { scope: ticket })");
    expect(wallet).toContain("積分未開放不影響現金錢包");
    expect(wallet).toContain("title=\"積分服務待確認\"");
    expect(furniture).toContain("if (scope && !flags.error && flags.value?.furnitureEnabled === true) return <EnabledFurniture");
    expect(notes).toContain("if (scope && !flags.error && flags.value?.communityEnabled === true) return <EnabledNotes");
  });
});
