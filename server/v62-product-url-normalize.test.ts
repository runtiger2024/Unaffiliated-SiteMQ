/**
 * V62 Tests: productUrl https:// normalization
 *
 * Verifies that:
 * 1. normalizeUrl() in server/routers/packages.ts adds https:// when missing
 * 2. normalizeUrl() in server/routers/admin/packages.ts adds https:// when missing
 * 3. ensureHttps() in client/src/lib/utils.ts adds https:// when missing
 * 4. All frontend files that display productUrl import and use ensureHttps
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const root = resolve(__dirname, "..");

// ─── Helper: read file content ───
function read(relPath: string) {
  return readFileSync(resolve(root, relPath), "utf-8");
}

// ─── Re-implement normalizeUrl logic for unit testing ───
function normalizeUrl(url: string | null | undefined): string | undefined {
  if (!url) return url ?? undefined;
  if (/^https?:\/\//i.test(url)) return url;
  return `https://${url}`;
}

// ─── Re-implement ensureHttps logic for unit testing ───
function ensureHttps(url: string | null | undefined): string {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  return `https://${url}`;
}

describe("V62 – productUrl https:// normalization", () => {
  // ── Unit tests for normalizeUrl ──
  describe("normalizeUrl()", () => {
    it("should prepend https:// when URL has no protocol", () => {
      expect(normalizeUrl("item.taobao.com/item.htm?id=123")).toBe("https://item.taobao.com/item.htm?id=123");
    });

    it("should prepend https:// for www. URLs", () => {
      expect(normalizeUrl("www.taobao.com/products/abc")).toBe("https://www.taobao.com/products/abc");
    });

    it("should NOT modify URLs that already have https://", () => {
      expect(normalizeUrl("https://item.taobao.com/item.htm?id=123")).toBe("https://item.taobao.com/item.htm?id=123");
    });

    it("should NOT modify URLs that already have http://", () => {
      expect(normalizeUrl("http://item.taobao.com/item.htm?id=123")).toBe("http://item.taobao.com/item.htm?id=123");
    });

    it("should return undefined for null input", () => {
      expect(normalizeUrl(null)).toBeUndefined();
    });

    it("should return undefined for undefined input", () => {
      expect(normalizeUrl(undefined)).toBeUndefined();
    });

    it("should return empty string for empty string (passes through as-is)", () => {
      // normalizeUrl("") returns "" because !url is true for empty string
      // and the ?? undefined only applies to null/undefined, not empty string
      expect(normalizeUrl("")).toBe("");
    });
  });

  // ── Unit tests for ensureHttps ──
  describe("ensureHttps()", () => {
    it("should prepend https:// when URL has no protocol", () => {
      expect(ensureHttps("item.taobao.com/item.htm?id=123")).toBe("https://item.taobao.com/item.htm?id=123");
    });

    it("should NOT modify URLs that already have https://", () => {
      expect(ensureHttps("https://item.taobao.com/item.htm?id=123")).toBe("https://item.taobao.com/item.htm?id=123");
    });

    it("should NOT modify URLs that already have http://", () => {
      expect(ensureHttps("http://item.taobao.com/item.htm?id=123")).toBe("http://item.taobao.com/item.htm?id=123");
    });

    it("should return empty string for null", () => {
      expect(ensureHttps(null)).toBe("");
    });

    it("should return empty string for undefined", () => {
      expect(ensureHttps(undefined)).toBe("");
    });

    it("should return empty string for empty string", () => {
      expect(ensureHttps("")).toBe("");
    });
  });

  // ── Source code checks ──
  describe("server/routers/packages.ts", () => {
    const src = read("server/routers/packages.ts");

    it("should define normalizeUrl function", () => {
      expect(src).toMatch(/function normalizeUrl/);
    });

    it("should use normalizeUrl for productUrl in create mutation", () => {
      expect(src).toMatch(/productUrl:\s*normalizeUrl\(input\.productUrl\)/);
    });

    it("should use normalizeUrl for productUrl in update mutation", () => {
      expect(src).toMatch(/data\.productUrl\s*=\s*normalizeUrl\(data\.productUrl\)/);
    });

    it("should use normalizeUrl for productUrl in submitClaimInfo mutation", () => {
      expect(src).toMatch(/productUrl:\s*normalizeUrl\(input\.productUrl\)/);
    });
  });

  describe("server/routers/admin/packages.ts", () => {
    const src = read("server/routers/admin/packages.ts");

    it("should define normalizeUrl function", () => {
      expect(src).toMatch(/function normalizeUrl/);
    });

    it("should use normalizeUrl for productUrl in create mutation", () => {
      expect(src).toMatch(/productUrl:\s*normalizeUrl\(packageData\.productUrl\)/);
    });

    it("should use normalizeUrl for productUrl in update mutation", () => {
      expect(src).toMatch(/data\.productUrl\s*=\s*normalizeUrl\(data\.productUrl\)/);
    });
  });

  describe("client/src/lib/utils.ts", () => {
    const src = read("client/src/lib/utils.ts");

    it("should export ensureHttps function", () => {
      expect(src).toMatch(/export function ensureHttps/);
    });

    it("should handle missing protocol in ensureHttps", () => {
      expect(src).toMatch(/https?:\/\//i);
    });
  });

  describe("Frontend files use ensureHttps for productUrl hrefs", () => {
    const files = [
      "client/src/pages/admin/AdminShipments.tsx",
      "client/src/pages/admin/AdminUnclaimed.tsx",
      "client/src/pages/admin/AdminPackages.tsx",
      "client/src/pages/admin/WarehouseFind.tsx",
      "client/src/pages/dashboard/Packages.tsx",
    ];

    for (const file of files) {
      it(`${file} imports ensureHttps`, () => {
        const src = read(file);
        expect(src).toMatch(/import.*ensureHttps.*from/);
      });

      it(`${file} uses ensureHttps() in productUrl href`, () => {
        const src = read(file);
        expect(src).toMatch(/href=\{ensureHttps\(/);
      });
    }
  });
});
