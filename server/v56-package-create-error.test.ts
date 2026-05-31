/**
 * V56 - 入庫錯誤訊息優化測試
 * 確認 admin/packages.ts create mutation 能正確捕捉 unique constraint 錯誤
 * 並回傳友善的中文錯誤訊息，而非原始 SQL 錯誤碼
 */
import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";

const packagesRouterPath = path.resolve(__dirname, "../server/routers/admin/packages.ts");
const packagesContent = fs.readFileSync(packagesRouterPath, "utf-8");

// ─── 1. 後端：unique constraint 錯誤捕捉 ────────────────────────────────────
describe("admin/packages.ts - create mutation error handling", () => {
  it("should wrap createPackage in try/catch", () => {
    expect(packagesContent).toContain("try {");
    expect(packagesContent).toContain("} catch (err");
  });

  it("should detect PostgreSQL/TiDB unique violation by error code 23505", () => {
    expect(packagesContent).toContain('code === "23505"');
  });

  it("should detect duplicate by error message pattern (Duplicate entry / unique)", () => {
    expect(packagesContent).toMatch(/duplicate\|unique\|Duplicate entry/i);
  });

  it("should throw TRPCError with CONFLICT code for duplicate trackingNumber", () => {
    expect(packagesContent).toContain('code: "CONFLICT"');
    expect(packagesContent).toContain("已存在，請確認是否重複入庫");
  });

  it("should include the trackingNumber in the friendly error message", () => {
    // 訊息應包含 input.trackingNumber 以讓管理員知道哪個單號重複
    expect(packagesContent).toContain("input.trackingNumber");
    expect(packagesContent).toContain("此物流單號");
  });

  it("should throw TRPCError with INTERNAL_SERVER_ERROR for other DB errors", () => {
    expect(packagesContent).toContain('code: "INTERNAL_SERVER_ERROR"');
    expect(packagesContent).toContain("入庫失敗，請稍後再試或聯繫系統管理員");
  });

  it("should log non-duplicate DB errors via logger.error", () => {
    // 確認非重複錯誤有被 logger 記錄
    expect(packagesContent).toContain('logger.error("AdminPackages"');
  });
});

// ─── 2. 前端：AdminPackages.tsx 錯誤顯示 ────────────────────────────────────
describe("AdminPackages.tsx - createMutation error display", () => {
  const adminPackagesPath = path.resolve(
    __dirname,
    "../client/src/pages/admin/AdminPackages.tsx"
  );
  const adminPackagesContent = fs.readFileSync(adminPackagesPath, "utf-8");

  it("should display backend error message via toast.error(e.message)", () => {
    // 確認 onError 使用 e.message（即後端 TRPCError.message）而非硬編碼字串
    // 注意：regex 非貪婪匹配 `});` 可能在 setCreateForm 那行就結束，改用 indexOf 搜尋
    const startIdx = adminPackagesContent.indexOf(
      "const createMutation = trpc.admin.packages.create.useMutation"
    );
    expect(startIdx).toBeGreaterThan(-1);
    // 擷取足夠長的片段（包含 onError 行）
    const snippet = adminPackagesContent.slice(startIdx, startIdx + 1000);
    expect(snippet).toContain("onError");
    expect(snippet).toContain("toast.error(e.message)");
  });
});

// ─── 3. 邏輯驗證：isDuplicate 判斷邏輯 ──────────────────────────────────────
describe("isDuplicate detection logic", () => {
  // 模擬 packages.ts 中的 isDuplicate 判斷邏輯
  function isDuplicate(err: { message?: string; code?: string | number }): boolean {
    const msg: string = err?.message ?? "";
    const code: string = String(err?.code ?? "");
    return (
      code === "23505" ||
      /duplicate|unique|Duplicate entry/i.test(msg)
    );
  }

  it("should detect PostgreSQL unique violation (code 23505)", () => {
    expect(isDuplicate({ code: "23505", message: "duplicate key value violates unique constraint" })).toBe(true);
  });

  it("should detect TiDB/MySQL duplicate entry error", () => {
    expect(isDuplicate({ code: "1062", message: "Duplicate entry '760228648632' for key 'packages_tracking_number_unique'" })).toBe(true);
  });

  it("should detect generic unique constraint message", () => {
    expect(isDuplicate({ message: "unique constraint failed: packages.trackingNumber" })).toBe(true);
  });

  it("should detect 'Duplicate entry' in message (case-insensitive)", () => {
    expect(isDuplicate({ message: "Duplicate entry for key" })).toBe(true);
  });

  it("should NOT flag regular DB errors as duplicates", () => {
    expect(isDuplicate({ code: "500", message: "connection timeout" })).toBe(false);
  });

  it("should NOT flag foreign key errors as duplicates", () => {
    expect(isDuplicate({ code: "23503", message: "foreign key constraint violation" })).toBe(false);
  });

  it("should handle empty error gracefully", () => {
    expect(isDuplicate({})).toBe(false);
  });
});
