/**
 * V59 - activity_logs.targetId 長度限制回歸測試
 *
 * 問題：批量操作（batchDelete/batchApprove/batchUpdateStatus）將所有 ID 用逗號串接後
 * 存入 targetId 欄位，當 ID 數量多時超過 varchar(64) 限制，導致 INSERT 失敗。
 *
 * 長度與截斷保護要求：
 * 1. Schema：targetId 欄位應支援 varchar(512)，避免原 varchar(64) 長度限制
 * 2. 後端：所有 ids.join(",") 加入 .slice(0, 500) 截斷保護
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const schemaContent = readFileSync(resolve(__dirname, "../drizzle/schema.ts"), "utf-8");
const shipmentsRouterContent = readFileSync(
  resolve(__dirname, "routers/admin/shipments.ts"),
  "utf-8"
);

describe("V59 - activity_logs.targetId 超長問題修復", () => {
  describe("Schema 修復", () => {
    it("activity_logs.targetId 欄位長度應為 512", () => {
      expect(schemaContent).toContain('targetId: varchar("targetId", { length: 512 })');
    });

    it("activity_logs.targetId 欄位長度不應為 64（舊值）", () => {
      expect(schemaContent).not.toContain('targetId: varchar("targetId", { length: 64 })');
    });
  });

  describe("batchDelete 修復", () => {
    it("BATCH_DELETE_SHIPMENTS 的 targetId 應使用 .slice(0, 500) 截斷", () => {
      // 找到 BATCH_DELETE_SHIPMENTS 後的 createActivityLog 區塊
      const idx = shipmentsRouterContent.indexOf('"BATCH_DELETE_SHIPMENTS"');
      const section = shipmentsRouterContent.slice(idx, idx + 400);
      expect(section).toContain('.slice(0, 500)');
    });

    it("BATCH_DELETE_SHIPMENTS 的 details 應記錄 count 而非完整 ids 陣列", () => {
      const idx = shipmentsRouterContent.indexOf('"BATCH_DELETE_SHIPMENTS"');
      const section = shipmentsRouterContent.slice(idx, idx + 400);
      expect(section).toContain('count: input.ids.length');
    });
  });

  describe("batchApprove 修復", () => {
    it("BATCH_APPROVE_SHIPMENTS 的 targetId 應使用 .slice(0, 500) 截斷", () => {
      const idx = shipmentsRouterContent.indexOf('"BATCH_APPROVE_SHIPMENTS"');
      const section = shipmentsRouterContent.slice(idx, idx + 400);
      expect(section).toContain('.slice(0, 500)');
    });

    it("BATCH_APPROVE_SHIPMENTS 的 details 應記錄 count", () => {
      const idx = shipmentsRouterContent.indexOf('"BATCH_APPROVE_SHIPMENTS"');
      const section = shipmentsRouterContent.slice(idx, idx + 400);
      expect(section).toContain('count: input.ids.length');
    });
  });

  describe("batchUpdateStatus 修復", () => {
    it("BATCH_UPDATE_SHIPMENT_STATUS 的 targetId 應使用 .slice(0, 500) 截斷", () => {
      const idx = shipmentsRouterContent.indexOf('"BATCH_UPDATE_SHIPMENT_STATUS"');
      const section = shipmentsRouterContent.slice(idx, idx + 400);
      expect(section).toContain('.slice(0, 500)');
    });

    it("BATCH_UPDATE_SHIPMENT_STATUS 的 details 應記錄 count 而非完整 ids 陣列", () => {
      const idx = shipmentsRouterContent.indexOf('"BATCH_UPDATE_SHIPMENT_STATUS"');
      const section = shipmentsRouterContent.slice(idx, idx + 400);
      expect(section).toContain('count: input.ids.length');
      // 確認不再把完整 ids 陣列放進 details
      expect(section).not.toContain('ids: input.ids');
    });
  });

  describe("截斷邏輯驗證", () => {
    it("50 個 ID 的串接字串（最大批量）不應超過 512 字元", () => {
      // 最壞情況：50 個 6 位數 ID（如 999999）
      const maxIds = Array.from({ length: 50 }, (_, i) => 900000 + i);
      const joined = maxIds.join(",");
      // 50 個 6 位數 + 49 個逗號 = 349 字元，遠低於 512
      expect(joined.length).toBeLessThanOrEqual(512);
    });

    it("200 個 ID 的串接字串（batchApprove/batchUpdateStatus 最大批量）可能超過 512 字元", () => {
      // 200 個 6 位數 ID + 199 個逗號 = 1399 字元，超過 512
      const maxIds = Array.from({ length: 200 }, (_, i) => 900000 + i);
      const joined = maxIds.join(",");
      expect(joined.length).toBeGreaterThan(512);
      // 驗證 .slice(0, 500) 確實有效截斷
      expect(joined.slice(0, 500).length).toBeLessThanOrEqual(500);
    });

    it("截斷後的字串長度不超過 targetId 欄位限制（512）", () => {
      const manyIds = Array.from({ length: 200 }, (_, i) => i + 1);
      const truncated = manyIds.join(",").slice(0, 500);
      expect(truncated.length).toBeLessThanOrEqual(500);
      expect(truncated.length).toBeLessThanOrEqual(512); // 欄位限制
    });
  });

  describe("舊版問題重現（確認修復前的問題確實存在）", () => {
    it("19 個 ID 的串接字串超過 64 字元（舊欄位限制）", () => {
      // 用戶回報的實際案例：252,251,235,236,237,238,239,240,241,242,243,250,249,248,247,246,245,244,233
      const actualIds = [252, 251, 235, 236, 237, 238, 239, 240, 241, 242, 243, 250, 249, 248, 247, 246, 245, 244, 233];
      const joined = actualIds.join(",");
      // 這個字串長度應超過 64（舊限制），確認問題確實存在
      expect(joined.length).toBeGreaterThan(64);
      // 但不超過新的 512 限制
      expect(joined.length).toBeLessThanOrEqual(512);
    });

    it("19 個 ID 的串接字串在新欄位限制（512）內不需截斷", () => {
      const actualIds = [252, 251, 235, 236, 237, 238, 239, 240, 241, 242, 243, 250, 249, 248, 247, 246, 245, 244, 233];
      const joined = actualIds.join(",");
      expect(joined.length).toBeLessThanOrEqual(512);
    });
  });
});
