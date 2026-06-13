/**
 * V60 - 外部用戶無法連線修復測試
 *
 * 根本原因：Vite dev server 使用 allowedHosts 驗證 HTTP Host header。
 * 當外部用戶透過 run-piggy.com 存取時，Vite 因 Host 不在白名單中而拒絕請求，
 * 導致前端顯示「An unexpected error occurred」。
 *
 * 修復方式：在 vite.config.ts 的 allowedHosts 陣列中加入 "run-piggy.com" 和 ".run-piggy.com"。
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

// 讀取 vite.config.ts 原始碼進行靜態分析
const viteConfigPath = resolve(__dirname, "../vite.config.ts");
const viteConfigContent = readFileSync(viteConfigPath, "utf-8");

describe("V60 - vite.config.ts allowedHosts 包含正式網域", () => {
  it("應包含 run-piggy.com（精確比對）", () => {
    expect(viteConfigContent).toContain('"run-piggy.com"');
  });

  it("應包含 .run-piggy.com（子網域萬用比對）", () => {
    expect(viteConfigContent).toContain('".run-piggy.com"');
  });

  it("應保留 .manus.computer（Manus sandbox 網域）", () => {
    expect(viteConfigContent).toContain('".manus.computer"');
  });

  it("應保留 localhost（本機開發）", () => {
    expect(viteConfigContent).toContain('"localhost"');
  });

  it("allowedHosts 陣列應同時包含所有必要網域", () => {
    const requiredHosts = [
      '"run-piggy.com"',
      '".run-piggy.com"',
      '".manus.computer"',
      '"localhost"',
    ];
    for (const host of requiredHosts) {
      expect(viteConfigContent, `allowedHosts 應包含 ${host}`).toContain(host);
    }
  });
});

describe("V60 - allowedHosts 位於 server 設定區塊", () => {
  it("allowedHosts 應在 server: { ... } 設定區塊內", () => {
    // 確認 allowedHosts 出現在 server 設定區塊中
    const serverBlockMatch = viteConfigContent.match(/server\s*:\s*\{[\s\S]*?allowedHosts[\s\S]*?\}/);
    expect(serverBlockMatch).not.toBeNull();
  });

  it("run-piggy.com 應出現在 allowedHosts 陣列中（非僅出現在註解）", () => {
    // 確認 run-piggy.com 在 allowedHosts 陣列中，而非只在註解裡
    const allowedHostsMatch = viteConfigContent.match(/allowedHosts\s*:\s*\[([\s\S]*?)\]/);
    expect(allowedHostsMatch).not.toBeNull();
    const arrayContent = allowedHostsMatch![1];
    expect(arrayContent).toContain("run-piggy.com");
  });
});

describe("V60 - ErrorBoundary 不洩漏敏感資訊", () => {
  it("ErrorBoundary 在生產環境不應顯示 error.stack", () => {
    // 讀取 ErrorBoundary 元件原始碼
    const errorBoundaryPath = resolve(__dirname, "../client/src/components/ErrorBoundary.tsx");
    let errorBoundaryContent: string;
    try {
      errorBoundaryContent = readFileSync(errorBoundaryPath, "utf-8");
    } catch {
      // 如果 ErrorBoundary 不存在，跳過此測試
      return;
    }

    // 若有顯示 error.stack，應只在開發環境顯示
    if (errorBoundaryContent.includes("error.stack")) {
      // 確認有環境判斷（isDev、NODE_ENV、import.meta.env.DEV 等）
      const hasEnvCheck =
        errorBoundaryContent.includes("import.meta.env.DEV") ||
        errorBoundaryContent.includes("import.meta.env.PROD") ||
        errorBoundaryContent.includes("NODE_ENV") ||
        errorBoundaryContent.includes("isDev") ||
        errorBoundaryContent.includes("process.env");
      expect(
        hasEnvCheck,
        "若顯示 error.stack，應有環境判斷以避免在生產環境洩漏敏感資訊"
      ).toBe(true);
    }
  });

  it("ErrorBoundary 應顯示用戶友善的錯誤訊息", () => {
    const errorBoundaryPath = resolve(__dirname, "../client/src/components/ErrorBoundary.tsx");
    let errorBoundaryContent: string;
    try {
      errorBoundaryContent = readFileSync(errorBoundaryPath, "utf-8");
    } catch {
      // 如果 ErrorBoundary 不存在，跳過此測試
      return;
    }

    // 應有用戶友善的錯誤訊息（中文或英文）
    const hasFriendlyMessage =
      errorBoundaryContent.includes("發生錯誤") ||
      errorBoundaryContent.includes("An unexpected error") ||
      errorBoundaryContent.includes("Something went wrong") ||
      errorBoundaryContent.includes("錯誤") ||
      errorBoundaryContent.includes("error occurred");
    expect(hasFriendlyMessage, "ErrorBoundary 應顯示用戶友善的錯誤訊息").toBe(true);
  });
});
