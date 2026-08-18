import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

function pngDimensions(path: string) {
  const buffer = readFileSync(path);
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

describe("V184 Google Play 商店素材契約", () => {
  const root = resolve(import.meta.dirname, "..");
  const assets = resolve(root, "..", "webdev-static-assets");
  const listingDraft = resolve(root, "docs", "GOOGLE_PLAY_STORE_LISTING_V184.md");
  const icon = resolve(assets, "runpiggy-google-play-icon-final-512.png");
  const featureGraphic = resolve(assets, "runpiggy-google-play-feature-graphic-final-1024x500.png");
  const screenshots = [
    "login",
    "calculator",
    "package-prealert",
    "shipment-create",
    "furniture",
  ].map(name => resolve(assets, "store-screenshots", `runpiggy-google-play-${name}.png`));

  it("提供繁體中文商店說明、客服與公開隱私權連結", () => {
    const draft = readFileSync(listingDraft, "utf8");
    expect(draft).toContain("小跑豬傢俱物流");
    expect(draft).toContain("2runtigers@gmail.com");
    expect(draft).toContain("https://run-piggy.com/privacy");
    expect(draft).toContain("https://run-piggy.com/account-deletion");
  });

  it("提供尺寸正確的 Play 圖示與 Feature Graphic 候選檔", () => {
    expect(existsSync(icon)).toBe(true);
    expect(existsSync(featureGraphic)).toBe(true);
    expect(pngDimensions(icon)).toEqual({ width: 512, height: 512 });
    expect(pngDimensions(featureGraphic)).toEqual({ width: 1024, height: 500 });
  });

  it("提供五張不含個資的 9:16 客戶端畫面截圖候選檔", () => {
    expect(screenshots).toHaveLength(5);
    for (const screenshot of screenshots) {
      expect(existsSync(screenshot)).toBe(true);
      expect(pngDimensions(screenshot)).toEqual({ width: 720, height: 1280 });
    }
  });
});
