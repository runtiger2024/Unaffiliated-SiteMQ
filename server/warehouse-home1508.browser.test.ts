import { createRequire } from "node:module";
import { readFile, mkdir } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
let server: Server | undefined,
  browser: any,
  base: string,
  js: string,
  css: string;
const require = createRequire(import.meta.url);
const reports = path.resolve(process.env.WAREHOUSE_HOME1508_ARTIFACTS || "../tests/warehouse-home1508-artifacts");
beforeAll(async () => {
  await mkdir(reports, { recursive: true });
  const { chromium } = require(
    process.env.WAREHOUSE_HOME1508_PLAYWRIGHT ||
      "/home/ubuntu/reports/admin-login-fix-20261128-2206/tools/warehouse-auth/node_modules/playwright"
  );
  const built = await build({
    bundle: true,
    write: false,
    platform: "browser",
    format: "iife",
    jsx: "automatic",
    outfile: "warehouse-overview1508.js",
    define: { "process.env.NODE_ENV": '"development"' },
    stdin: {
      resolveDir: process.cwd(),
      sourcefile: "synthetic-warehouse-overview1508.tsx",
      loader: "tsx",
      contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {WarehouseCapacityCard,WarehouseRecentCard} from './client/src/components/warehouseOverview/WarehouseOverviewCards';
    const inventory={packages:12,originalBoxes:24,packagesWithoutBoxes:2,locatedPackages:8,unlocatedPackages:4,reservedPackages:3,unclaimedPackages:1,pendingInfoPackages:1,pendingReviewPackages:2,exceptionPackages:1,measuredBoxes:12,unmeasuredBoxes:12,measuredCbm:'0.123456',capacityLimit:null};
    const rows=[{auditId:1,packageId:1,warehouseId:41,warehouseName:'合成授權倉庫名稱',trackingNumber:'SYN1508-EXTREMELY-LONG-TRACKING-NUMBER-1234567890',productName:'合成入庫商品名稱',shelfLocation:'A區-03',scannedAt:'2026-12-08T03:00:00Z',action:'SCAN_IN_PACKAGE'}];
    createRoot(document.getElementById('root')).render(<div className='warehouse-overview'><div className='warehouse-overview-controls'><label>作業倉庫<select aria-label='總覽作業倉庫'><option>全部已授權倉庫</option><option>合成倉</option></select></label><button>更新倉庫總覽</button></div><div className='warehouse-overview-grid'><WarehouseRecentCard data={rows}/><WarehouseCapacityCard data={inventory}/></div></div>);`,
    },
  });
  js = built.outputFiles.find(f => f.path.endsWith(".js"))!.text;
  css = built.outputFiles.find(f => f.path.endsWith(".css"))!.text;
  server = createServer((req, res) => {
    if (req.url === "/test.js") {
      res.setHeader("content-type", "application/javascript");
      return res.end(js);
    }
    if (req.url === "/test.css") {
      res.setHeader("content-type", "text/css");
      return res.end(css);
    }
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(
      '<!doctype html><html lang="zh-Hant"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/test.css"><style>*{box-sizing:border-box}body{margin:0;padding:16px;background:#f6f8fc;font-family:sans-serif}h2,h3,p,dl,dd{margin:0}</style></head><body><div id="root"></div><script src="/test.js"></script></body></html>'
    );
  });
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
}, 60000);
afterAll(async () => {
  await browser?.close();
  server?.closeAllConnections();
  if (server)
    await new Promise<void>(resolve => server!.close(() => resolve()));
});
describe("warehouse-home1508 real Chromium card layout", () => {
  it.each([
    [320, 16],
    [320, 32],
    [390, 32],
    [1280, 16],
  ])(
    "%ipx at root font %ipx has no overflow and 44px controls",
    async (width, font) => {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors: string[] = [];
      page.on("pageerror", (e: Error) => errors.push(e.message));
      await page.route("**/*", (route: any) =>
        route.request().url().startsWith(base)
          ? route.continue()
          : route.abort()
      );
      try {
        await page.goto(base);
        await page.getByText("當前倉庫容量統計", { exact: true }).waitFor();
        await page.evaluate((size: number) => {
          document.documentElement.style.fontSize = `${size}px`;
        }, font);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth)
        ).toBeLessThanOrEqual(width);
        expect(
          (
            await page
              .getByRole("button", { name: "更新倉庫總覽" })
              .boundingBox()
          ).height
        ).toBeGreaterThanOrEqual(44);
        expect(
          (await page.getByRole("combobox").boundingBox()).height
        ).toBeGreaterThanOrEqual(44);
        expect(
          await page.getByText("尚未設定容量上限", { exact: true }).count()
        ).toBe(1);
        expect(await page.getByRole("progressbar").count()).toBe(0);
        expect(errors).toEqual([]);
        await page.screenshot({
          path: path.join(
            reports,
            `warehouse-overview-${width}-font${font}.png`
          ),
          fullPage: true,
        });
      } finally {
        await page.close();
      }
    }
  );
});
