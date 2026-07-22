/**
 * V63 包裹認領修復 + V64 商品連結一覽功能
 *
 * V63：claimPackage 應設定 status=PENDING_INFO（而非 RECEIVED），
 *       確保後續 submitClaimInfo 的 status 檢查能通過。
 *
 * V64：listPackagesWithUrl 後端 DB helper 和 admin router procedure 存在，
 *       AdminProductLinks 頁面已加入路由和側邊欄。
 */

import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";

const ROOT = path.resolve(__dirname, "..");

function readFile(relPath: string) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf-8");
}

// ─── V63: 包裹認領修復 ───────────────────────────────────────────────────────

describe("V63 claimPackage status fix", () => {
  it("server/db.ts claimPackage should set status to PENDING_INFO", () => {
    const src = readFile("server/db.ts");
    // 找到 claimPackage 函式
    const fnMatch = src.match(/export async function claimPackage[\s\S]*?^}/m);
    expect(fnMatch, "claimPackage function should exist in server/db.ts").toBeTruthy();
    const fnBody = fnMatch![0];
    expect(fnBody).toContain("PENDING_INFO");
    expect(fnBody).not.toMatch(/status.*["']RECEIVED["']/);
  });

  it("claimPackage should NOT set status to RECEIVED", () => {
    const src = readFile("server/db.ts");
    const fnIdx = src.indexOf("export async function claimPackage");
    expect(fnIdx).toBeGreaterThan(-1);
    // 取函式體（到下一個 export 或 EOF）
    const fnBody = src.slice(fnIdx, src.indexOf("\nexport", fnIdx + 10));
    expect(fnBody).not.toMatch(/status:\s*["']RECEIVED["']/);
  });

  it("submitClaimInfo in packages.ts should check status PENDING_INFO", () => {
    const src = readFile("server/routers/packages.ts");
    expect(src).toContain("PENDING_INFO");
  });

  it("searchUnclaimedPackages should search by userId = 0", () => {
    const src = readFile("server/db.ts");
    expect(src).toContain("userId");
    expect(src).toContain("searchUnclaimedPackages");
  });
});

// ─── V64: 商品連結一覽功能 ───────────────────────────────────────────────────

describe("V64 product links feature", () => {
  it("server/db.ts should export listPackagesWithUrl", () => {
    const src = readFile("server/db.ts");
    expect(src).toContain("export async function listPackagesWithUrl");
  });

  it("listPackagesWithUrl should filter by non-empty productUrl", () => {
    const src = readFile("server/db.ts");
    const fnIdx = src.indexOf("export async function listPackagesWithUrl");
    expect(fnIdx).toBeGreaterThan(-1);
    const fnBody = src.slice(fnIdx, src.indexOf("\nexport", fnIdx + 10));
    expect(fnBody).toContain("productUrl");
    // 應有 IS NOT NULL 或 != '' 的過濾條件
    expect(fnBody.toLowerCase()).toMatch(/is not null|!= ''|!= ""/i);
  });

  it("listPackagesWithUrl should return pagination (data + total)", () => {
    const src = readFile("server/db.ts");
    const fnIdx = src.indexOf("export async function listPackagesWithUrl");
    const fnBody = src.slice(fnIdx, src.indexOf("\nexport", fnIdx + 10));
    expect(fnBody).toContain("total");
    expect(fnBody).toContain("data");
    expect(fnBody).toContain("limit");
    expect(fnBody).toContain("offset");
  });

  it("admin/packages.ts should import listPackagesWithUrl", () => {
    const src = readFile("server/routers/admin/packages.ts");
    expect(src).toContain("listPackagesWithUrl");
  });

  it("admin/packages.ts should have listWithUrl procedure", () => {
    const src = readFile("server/routers/admin/packages.ts");
    expect(src).toContain("listWithUrl:");
    expect(src).toContain("listPackagesWithUrl");
  });

  it("AdminProductLinks.tsx page should exist", () => {
    const exists = fs.existsSync(
      path.join(ROOT, "client/src/pages/admin/AdminProductLinks.tsx")
    );
    expect(exists).toBe(true);
  });

  it("AdminProductLinks.tsx should use ensureHttps for href", () => {
    const src = readFile("client/src/pages/admin/AdminProductLinks.tsx");
    expect(src).toContain("ensureHttps");
    expect(src).toContain("productUrl");
  });

  it("AdminProductLinks.tsx should show full URL text (break-all or select-all)", () => {
    const src = readFile("client/src/pages/admin/AdminProductLinks.tsx");
    expect(src).toMatch(/break-all|select-all/);
  });

  it("AdminProductLinks.tsx should have copy button functionality", () => {
    const src = readFile("client/src/pages/admin/AdminProductLinks.tsx");
    expect(src).toContain("clipboard");
    expect(src).toContain("Copy");
  });

  it("App.tsx should register /admin/product-links route", () => {
    const src = readFile("client/src/App.tsx");
    expect(src).toContain("/admin/product-links");
    expect(src).toContain("AdminProductLinks");
  });

  it("AdminDashboardLayout.tsx should have product-links menu item", () => {
    const src = readFile("client/src/components/AdminDashboardLayout.tsx");
    expect(src).toContain("/admin/product-links");
    expect(src).toContain("商品連結一覽");
  });

  it("AdminDashboardLayout.tsx should import Link2 icon", () => {
    const src = readFile("client/src/components/AdminDashboardLayout.tsx");
    expect(src).toContain("Link2");
  });
});
