import { createRequire } from "node:module";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { createServer, type Server } from "node:http";
import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let server: Server, browser: any, base: string, bundle: string, css: string;
const reports = path.resolve("../tests/admin-line-ui");
beforeAll(async () => {
  await mkdir(reports, { recursive: true });
  const require = createRequire(import.meta.url);
  const { chromium } = require(path.resolve(process.env.ADMIN_LINE_PLAYWRIGHT || "../tools/warehouse-auth/node_modules/playwright"));
  const tailwindRequire = createRequire(require.resolve("@tailwindcss/vite"));
  const { compile } = tailwindRequire("@tailwindcss/node");
  const { Scanner } = tailwindRequire("@tailwindcss/oxide");
  const compiler = await compile(await readFile("client/src/index.css", "utf8"), { base: path.resolve("client/src"), onDependency() {} });
  css = compiler.build(new Scanner({ sources: [{ base: path.resolve("client/src"), pattern: "**/*.{tsx,ts}", negated: false }] }).scan());
  const result = await build({ write: false, bundle: true, platform: "browser", format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"development"' },
    stdin: { contents: 'import React from "react"; import { createRoot } from "react-dom/client"; import { QueryClient, QueryClientProvider } from "@tanstack/react-query"; import Layout from "./client/src/components/AdminDashboardLayout"; createRoot(document.getElementById("root")).render(<QueryClientProvider client={new QueryClient()}><Layout><p>Never show anonymous private content</p></Layout></QueryClientProvider>);', resolveDir: process.cwd(), sourcefile: "synthetic-admin-line-ui.tsx", loader: "tsx" },
    plugins: [{ name: "synthetic-anonymous-auth-only", setup(b) {
      b.onResolve({ filter: /^@\/_core\/hooks\/useAuth$/ }, () => ({ path: "auth", namespace: "synthetic-admin" }));
      b.onResolve({ filter: /^@\/lib\/trpc$/ }, () => ({ path: "trpc", namespace: "synthetic-admin" }));
      b.onLoad({ filter: /.*/, namespace: "synthetic-admin" }, args => ({ contents: args.path === "auth" ? 'export const useAuth = () => ({ user: null, loading: false, logout() {} });' : 'const proxy = () => new Proxy(() => {}, { get(_, key) { if (key === "useMutation") return () => ({ isPending: false }); if (key === "useUtils") return () => proxy(); if (key === "useQuery") return () => ({ data: null, isLoading: false }); return proxy(); } }); export const trpc = proxy();', loader: "tsx" }));
    } }],
  });
  bundle = result.outputFiles[0].text;
  server = createServer((req, res) => {
    if (req.url === "/test.js") { res.setHeader("content-type", "application/javascript"); return res.end(bundle); }
    if (req.url === "/test.css") { res.setHeader("content-type", "text/css"); return res.end(css); }
    if (req.url === "/api/admin/line/start") { res.setHeader("content-type", "text/plain; charset=utf-8"); return res.end("Synthetic same-window admin LINE start reached"); }
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end('<!doctype html><html lang="zh-Hant"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/test.css"></head><body><div id="root"></div><script src="/test.js"></script></body></html>');
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  browser = await chromium.launch({ executablePath: process.env.ADMIN_LINE_CHROMIUM || "/usr/bin/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
}, 60000);
afterAll(async () => {
  await browser?.close(); server?.closeAllConnections();
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
});
describe("admin LINE actual Chromium layout with synthetic anonymous auth", () => {
  it.each([1280, 390, 320])("renders dedicated LINE login on %ipx and navigates same window to fixed relative start", async width => {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage(); const errors: string[] = [];
    page.on("pageerror", (error: Error) => errors.push(error.message));
    await page.route("**/*", (route: any) => route.request().url().startsWith(base) ? route.continue() : route.abort());
    try {
      await page.goto(base + "/admin/warehouse-scan");
      const button = page.getByRole("button", { name: "使用 LINE 登入管理後台", exact: true });
      await button.waitFor(); expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect(await page.getByText("其他會員／LINE 登入方式", { exact: true }).count()).toBe(0);
      expect(await page.getByRole("form", { name: "管理員／倉庫登入" }).count()).toBe(1);
      expect(await page.getByText("Never show anonymous private content").count()).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: path.join(reports, `admin-line-${width}.png`), fullPage: true });
      await button.click(); await page.waitForURL(base + "/api/admin/line/start");
      expect(context.pages()).toHaveLength(1);
      expect(await page.textContent("body")).toBe("Synthetic same-window admin LINE start reached");
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
  it("shows fixed retry/permission errors and never renders raw provider strings, URL or script", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    await page.route("**/*", (route: any) => route.request().url().startsWith(base) ? route.continue() : route.abort());
    try {
      for (const [error, message] of [
        ["cancelled", "已取消 LINE 登入，可重新嘗試。"],
        ["permission_denied", "此 LINE 帳號尚未綁定啟用中的管理或倉庫職務，請聯絡系統管理員。"],
        ["state_used_or_expired", "此次 LINE 登入已使用或逾時，請重新開始。"],
        ['https://evil.invalid/?token=<script>window.__unsafe=1</script>', "LINE 登入暫時無法完成，請重新嘗試或使用帳號密碼登入。"],
      ]) {
        await page.goto(base + "/admin?line_error=" + encodeURIComponent(error));
        await expect.poll(() => page.getByRole("alert").textContent()).toBe(message);
        expect(await page.evaluate(() => (window as any).__unsafe)).toBeUndefined();
        expect(await page.getByText("https://evil.invalid", { exact: false }).count()).toBe(0);
      }
      await page.goto(base + "/admin?line_error=permission_denied"); await page.getByRole("alert").waitFor();
      await page.screenshot({ path: path.join(reports, "admin-line-permission-error-390.png"), fullPage: true });
    } finally { await page.close(); }
  });
});
