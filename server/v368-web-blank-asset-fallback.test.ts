import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { getRequestPathname, shouldServeSpaIndex } from "./services/spaFallback";

const html = readFileSync("/home/ubuntu/piggy-code-review/client/index.html", "utf8");

describe("V368 網頁空白畫面：SPA fallback 資產保護", () => {
  it("保留既有前端路由的 index.html fallback", () => {
    expect(shouldServeSpaIndex("GET", "/dashboard")).toBe(true);
    expect(shouldServeSpaIndex("HEAD", "/forgot-password")).toBe(true);
  });

  it("不會把缺失的雜湊 JavaScript 模組或其他靜態檔回傳為 HTML", () => {
    expect(shouldServeSpaIndex("GET", "/assets/index-obsolete.js")).toBe(false);
    expect(shouldServeSpaIndex("GET", "/favicon-missing.ico")).toBe(false);
    expect(shouldServeSpaIndex("POST", "/dashboard")).toBe(false);
  });

  it("以原始 URL 判別資產路徑，避免 Express 萬用掛載後遺失 /assets 前綴", () => {
    expect(getRequestPathname("/assets/index-obsolete.js?cache=old")).toBe("/assets/index-obsolete.js");
    expect(getRequestPathname("/dashboard?returnPath=%2Fpackages")).toBe("/dashboard");
  });

  it("在 module 載入失敗時僅進行一次小跑豬快取清理與重載，避免白屏或無限重整", () => {
    expect(html).toContain('var recoveryKey = "run-piggy-module-recovery-v1"');
    expect(html).toContain('navigator.serviceWorker.getRegistrations()');
    expect(html).toContain('key.indexOf("run-piggy-") === 0');
    expect(html).toContain('window.location.replace(window.location.href)');
    expect(html).toContain('type="module" src="/src/main.tsx" onerror="window.__recoverRunPiggyModule');
  });
});
