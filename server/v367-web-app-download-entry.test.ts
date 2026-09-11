import { describe, expect, it } from "vitest";
import fs from "node:fs";

const home = fs.readFileSync("/home/ubuntu/piggy-code-review/client/src/pages/Home.tsx", "utf8");

describe("V367 網頁版 App 下載入口", () => {
  it("只使用使用者確認的 iOS 與 Android 正式下載連結", () => {
    expect(home).toContain('const IOS_APP_DOWNLOAD_URL = "https://reurl.cc/yWOykl"');
    expect(home).toContain('const ANDROID_APP_DOWNLOAD_URL = "https://reurl.cc/DYx1mN"');
    expect(home).toContain('target="_blank"');
    expect(home).toContain('rel="noopener noreferrer"');
  });

  it("在首頁、導覽列與頁尾皆提供可發現的下載入口", () => {
    expect(home).toContain('id="app-download-title"');
    expect(home).toContain('data-testid="navbar-download-app"');
    expect(home).toContain('下載小跑豬 App');
    expect(home).toContain('<AppDownloadLinks compact />');
    expect(home).toContain('data-testid="download-ios-app"');
    expect(home).toContain('data-testid="download-android-app"');
  });
});
