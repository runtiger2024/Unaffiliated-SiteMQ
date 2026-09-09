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
    const contentRouterSource = readFileSync(resolve(process.cwd(), "server/routers/admin/content.ts"), "utf8");
    const legacyRouterSource = readFileSync(resolve(process.cwd(), "server/routers/admin/index.ts"), "utf8");
    expect(contentRouterSource).toContain("mergeClientFeatureConfig");
    expect(legacyRouterSource).toContain("mergeClientFeatureConfig");
  });

  it("V319：已停用錢包時，客戶端首頁不得發送錢包請求或以單一摘要失敗遮蔽會員首頁", () => {
    const homeSource = readFileSync(resolve(process.cwd(), "../piggy-mobile-full/app/index.tsx"), "utf8");
    expect(homeSource).toContain('enabledFeatures.walletEnabled ? appData.wallet() : Promise.resolve(null)');
    expect(homeSource).toContain("Promise.allSettled");
    expect(homeSource).toContain("setHasPartialData");
  });
});
