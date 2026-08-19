import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DEFAULT_CLIENT_FEATURE_FLAGS, parseClientFeatureFlags } from "./services/clientFeatureFlags";

describe("V310：跨平台會員功能旗標", () => {
  it("缺少設定或無效設定時，三個會員功能應安全預設啟用", () => {
    expect(parseClientFeatureFlags(null)).toEqual(DEFAULT_CLIENT_FEATURE_FLAGS);
    expect(parseClientFeatureFlags("not-json")).toEqual(DEFAULT_CLIENT_FEATURE_FLAGS);
  });

  it("僅明確 false 才應停用指定功能，避免舊設定意外關閉新功能", () => {
    expect(parseClientFeatureFlags(JSON.stringify({ walletEnabled: false, furnitureEnabled: true, communityEnabled: false }))).toEqual({ walletEnabled: false, furnitureEnabled: true, communityEnabled: false });
    expect(parseClientFeatureFlags({ value: { furnitureEnabled: false } })).toEqual({ walletEnabled: true, furnitureEnabled: false, communityEnabled: true });
  });

  it("V312：管理端切換單一功能時必須保留 feature_config 既有欄位", () => {
    const mobileSettingsSource = readFileSync(resolve(process.cwd(), "../piggy-admin-mobile/app/admin/settings.tsx"), "utf8");
    expect(mobileSettingsSource).toContain("const featureConfigRaw = parseSettingObject(featureSetting?.value);");
    expect(mobileSettingsSource).toContain("value: { ...featureConfigRaw, [key]: enabled }");
  });
});
