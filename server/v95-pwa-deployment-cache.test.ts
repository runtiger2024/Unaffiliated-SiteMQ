import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const serviceWorkerSource = readFileSync(resolve(__dirname, "../client/public/sw.js"), "utf-8");

describe("V95：PWA 跨部署動態資產快取", () => {
  it("升級快取版本且不再預快取首頁，避免舊 index 引用已移除的雜湊 chunk", () => {
    expect(serviceWorkerSource).toContain('const CACHE_NAME = "run-piggy-v2"');
    const precacheBlock = serviceWorkerSource.match(/const STATIC_ASSETS = \[[\s\S]*?\];/)?.[0] ?? "";
    expect(precacheBlock).not.toContain('"/"');
  });

  it("導覽與 /assets/ 模組採網路優先，網路失敗時才回退既有快取", () => {
    expect(serviceWorkerSource).toContain('event.request.mode === "navigate" || url.pathname.startsWith("/assets/")');
    expect(serviceWorkerSource).toContain("fetch(event.request)");
    expect(serviceWorkerSource).toContain(".catch(() => caches.match(event.request))");
  });

  it("不會把伺服器 SPA fallback 回傳的 HTML 誤存為動態 JavaScript 模組", () => {
    expect(serviceWorkerSource).toContain('!contentType.includes("text/html")');
    expect(serviceWorkerSource).toContain("content-type");
  });
});
