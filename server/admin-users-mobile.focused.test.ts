import { createRequire } from "node:module";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { createServer, type Server } from "node:http";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { build } from "esbuild";

// Real Chromium + compiled application CSS, without the app server, auth,
// database, real users, notifications or any external network requests.
const report = path.resolve("../tests");
let server: Server, browser: any, baseUrl: string, css: string, bundle: string;
const mockTrpc = `
const user = { id: 900001, name: "合成會員", email: "synthetic-long-email-address@example.invalid", memberNo: "RP900001", role: "user", level: "basic", isActive: true, phone: null, createdAt: new Date("2026-01-01"), openId: "synthetic:900001" };
const data = { "admin.users.list": { data: [user], total: 45 }, "memberLevels.adminList": [{ code: "basic", name: "基本", icon: null, color: null, isActive: true }], "adminRoles.list": [{ id: 77, name: "合成倉庫職務", permissions: ["warehouse_receive"], isActive: true }], "adminRoles.getUserRoles": [], "adminRoles.getUserPermissions": [], "adminRoles.warehouseScopeOptions": [] };
const proxy = (route = "") => new Proxy(() => {}, { get(_, key) {
  if (key === "useUtils") return () => proxy();
  if (key === "useQuery") return input => ({ data: data[route], isLoading: false, isError: false, refetch() {} });
  if (key === "useMutation") return () => ({ isPending: false, mutate(payload) { window.__calls.push({route, payload}); } });
  if (key === "invalidate") return () => {};
  if (key === "fetch") return async () => { throw new Error("No synthetic fetch configured"); };
  return proxy(route ? route + "." + String(key) : String(key));
} });
export const trpc = proxy();`;

beforeAll(async () => {
  await mkdir(report, { recursive: true });
  const require = createRequire(import.meta.url);
  const requireTools = createRequire(path.resolve(process.env.ADMIN_USERS_QA_TOOLS || "../tools/users-qa", "package.json"));
  const { chromium } = requireTools("playwright");
  const tailwindRequire = createRequire(require.resolve("@tailwindcss/vite"));
  const { compile } = tailwindRequire("@tailwindcss/node");
  const { Scanner } = tailwindRequire("@tailwindcss/oxide");
  const compiler = await compile(await readFile("client/src/index.css", "utf8"), { base: path.resolve("client/src"), onDependency() {} });
  css = compiler.build(new Scanner({ sources: [{ base: path.resolve("client/src"), pattern: "**/*.{tsx,ts}", negated: false }] }).scan());
  const result = await build({ write: false, bundle: true, format: "iife", platform: "browser", jsx: "automatic", define: { "process.env.NODE_ENV": '"development"' }, stdin: { contents: `import React from "react"; import { createRoot } from "react-dom/client"; import AdminUsers from "./client/src/pages/admin/AdminUsers"; import ErrorBoundary from "./client/src/components/ErrorBoundary"; window.__calls = []; createRoot(document.getElementById("root")).render(<ErrorBoundary><AdminUsers /></ErrorBoundary>);`, resolveDir: process.cwd(), sourcefile: "synthetic-users-entry.tsx", loader: "tsx" }, plugins: [{ name: "synthetic-users-only", setup(b) {
    b.onResolve({ filter: /^@\/lib\/trpc$/ }, () => ({ path: "trpc", namespace: "synthetic" }));
    b.onResolve({ filter: /^@\/components\/AdminDashboardLayout$/ }, () => ({ path: "layout", namespace: "synthetic" }));
    b.onLoad({ filter: /.*/, namespace: "synthetic" }, args => ({ contents: args.path === "trpc" ? mockTrpc : 'import React from "react"; export default function Layout({children}) { return <main className="min-w-0 p-4 sm:p-6">{children}</main>; }', loader: "tsx", resolveDir: process.cwd() }));
  } }] });
  bundle = result.outputFiles[0].text;
  server = createServer((req, res) => {
    if (req.url === "/test.js") { res.setHeader("content-type", "application/javascript"); res.end(bundle); }
    else if (req.url === "/test.css") { res.setHeader("content-type", "text/css"); res.end(css); }
    else { res.setHeader("content-type", "text/html"); res.end('<!doctype html><html lang="zh-Hant"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/test.css"></head><body><div id="root"></div><script src="/test.js"></script></body></html>'); }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  browser = await chromium.launch({ executablePath: process.env.ADMIN_USERS_CHROMIUM || "/usr/bin/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
}, 60000);
afterAll(async () => { await browser?.close(); if (server) await new Promise<void>(resolve => server.close(() => resolve())); });

async function assertDialog(page: any, width: number) {
  const dialog = page.getByRole("dialog"); await dialog.waitFor();
  const bounds = await dialog.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
  expect(bounds.height).toBeLessThanOrEqual(800 * .9 + 1);
  const overflow = await dialog.evaluate((el: HTMLElement) => ({ width: el.clientWidth, scroll: el.scrollWidth }));
  expect(overflow.scroll).toBeLessThanOrEqual(overflow.width + 1);
  for (const control of await dialog.locator('input,textarea,[data-slot="button"],[data-slot="select-trigger"],[data-slot="tabs-trigger"],[data-slot="dialog-close"]').all()) {
    if (!await control.isVisible()) continue;
    const r = await control.boundingBox(); expect(r.height, `touch height ${await control.getAttribute("data-slot")}`).toBeGreaterThanOrEqual(44);
  }
}

describe("AdminUsers actual Chromium responsive regression", () => {
  it.each([1280, 390, 320])("keeps page inside %ipx, table scrolls, actions stay 44px, all page dialogs fit", async width => {
    const page = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", (e: Error) => errors.push(e.stack || e.message));
    await page.route("**/*", (route: any) => route.request().url().startsWith(baseUrl) ? route.continue() : route.abort());
    try {
      await page.goto(baseUrl); await page.getByRole("heading", { name: "用戶管理", exact: true }).waitFor();
      await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
      expect(await page.getByText("畫面暫時無法顯示", { exact: true }).count()).toBe(0);
      const metrics = await page.evaluate(() => {
        const region = document.querySelector<HTMLElement>('[aria-label="會員列表（可左右捲動）"]')!;
        return { viewport: innerWidth, pageWidth: document.documentElement.scrollWidth, tableWidth: region.scrollWidth, regionWidth: region.clientWidth, actions: [...region.querySelectorAll<HTMLButtonElement>("button")].map(b => ({ width: b.getBoundingClientRect().width, height: b.getBoundingClientRect().height })) };
      });
      console.log("VIEWPORT_METRICS", width, JSON.stringify(metrics));
      expect(metrics.pageWidth).toBeLessThanOrEqual(width);
      if (width < 1100) expect(metrics.tableWidth).toBeGreaterThan(metrics.regionWidth);
      for (const action of metrics.actions) { expect(action.width).toBeGreaterThanOrEqual(44); expect(action.height).toBeGreaterThanOrEqual(44); }
      const search = page.getByRole("textbox", { name: "搜尋用戶", exact: true }); expect((await search.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await page.screenshot({ path: path.join(report, `users-${width}-list.png`), fullPage: true });
      await page.getByRole("button", { name: "編輯用戶", exact: true }).click(); await assertDialog(page, width);
      await page.getByRole("tab", { name: "會員等級" }).click(); await assertDialog(page, width);
      await page.getByRole("tab", { name: "管理角色" }).click(); await assertDialog(page, width);
      await page.screenshot({ path: path.join(report, `users-${width}-edit.png`), fullPage: true });
      await page.getByRole("button", { name: "Close", exact: true }).click();
      expect(await page.getByRole("button", { name: "調整錢包餘額", exact: true }).count()).toBe(0);
      const sourceLink = page.getByRole("link", { name: "溢繳來源核對", exact: true });
      expect(await sourceLink.getAttribute("href")).toBe("/admin/wallet");
      const sourceBounds = await sourceLink.boundingBox();
      expect(sourceBounds.width).toBeGreaterThanOrEqual(44); expect(sourceBounds.height).toBeGreaterThanOrEqual(44);
      for (const action of ["刪除帳號", "重設隨機臨時密碼", "帳號合併"]) {
        await page.getByRole("button", { name: action, exact: true }).click(); await assertDialog(page, width);
        if (action === "帳號合併") await page.screenshot({ path: path.join(report, `users-${width}-merge.png`), fullPage: true });
        await page.getByRole("button", { name: "取消", exact: true }).click();
      }
      expect(await page.evaluate(() => (window as any).__calls)).toEqual([]); expect(errors).toEqual([]);
    } finally { await page.close(); }
  }, 60000);
});
