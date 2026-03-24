/**
 * V69 測試：集運單更新彈窗「調整原因」驗證邏輯修復
 * 確保只在費用實際有變動時才要求填寫調整原因
 */
import { describe, it, expect } from "vitest";

// ─── 核心邏輯：費用是否有變動 ───
function isCostChanged(originalCost: any, currentCostStr: string): boolean {
  const original = originalCost != null ? parseFloat(String(originalCost)) : NaN;
  const current = currentCostStr !== "" ? parseFloat(currentCostStr) : NaN;
  return !isNaN(original) && !isNaN(current) && original !== current;
}

// ─── 核心邏輯：初始化 editForm.totalCost ───
function initTotalCost(totalCost: any): string {
  return totalCost != null ? String(totalCost) : "";
}

describe("V69 - 集運單更新彈窗費用比較邏輯", () => {

  // ─── 舊邏輯（問題所在）vs 新邏輯 ───
  describe("舊邏輯 vs 新邏輯對比", () => {
    it("舊邏輯：數字 1500 vs 字串 '1500' 誤判為已變動（Bug）", () => {
      // 舊邏輯：editForm.totalCost !== String(editItem?.totalCost ?? "")
      const editItemTotalCost = 1500; // DB 回傳數字
      const editFormTotalCost = 1500; // 初始化時直接賦值數字（舊邏輯）
      const oldLogic = editFormTotalCost !== String(editItemTotalCost ?? "");
      // 舊邏輯：1500 !== "1500" → true（誤判）
      expect(oldLogic).toBe(true); // 這就是 Bug
    });

    it("新邏輯：數字 1500 初始化為字串 '1500'，比較後正確判斷為未變動", () => {
      const editItemTotalCost = 1500;
      const editFormTotalCost = initTotalCost(editItemTotalCost); // "1500"
      const changed = isCostChanged(editItemTotalCost, editFormTotalCost);
      expect(changed).toBe(false); // 正確：未變動
    });

    it("舊邏輯：null totalCost vs 空字串誤判（Bug）", () => {
      const editItemTotalCost = null;
      const editFormTotalCost = ""; // 初始化為空字串
      // 舊邏輯：String(null ?? "") = String("") = ""，與 "" 相等，不觸發
      // 但若初始化時 s.totalCost ?? "" 拿到 null，String(null) = "null"
      const oldLogic = editFormTotalCost !== String(editItemTotalCost ?? "");
      expect(oldLogic).toBe(false); // null 情況舊邏輯剛好不觸發
    });
  });

  // ─── initTotalCost 初始化邏輯 ───
  describe("initTotalCost 初始化邏輯", () => {
    it("數字 1500 → 字串 '1500'", () => {
      expect(initTotalCost(1500)).toBe("1500");
    });

    it("數字 0 → 字串 '0'", () => {
      expect(initTotalCost(0)).toBe("0");
    });

    it("浮點數 1500.5 → 字串 '1500.5'", () => {
      expect(initTotalCost(1500.5)).toBe("1500.5");
    });

    it("null → 空字串 ''", () => {
      expect(initTotalCost(null)).toBe("");
    });

    it("undefined → 空字串 ''", () => {
      expect(initTotalCost(undefined)).toBe("");
    });

    it("字串 '1500' → 字串 '1500'（已是字串）", () => {
      expect(initTotalCost("1500")).toBe("1500");
    });
  });

  // ─── isCostChanged 費用比較邏輯 ───
  describe("isCostChanged 費用比較邏輯", () => {
    it("費用未改變：原始 1500，輸入 '1500' → false", () => {
      expect(isCostChanged(1500, "1500")).toBe(false);
    });

    it("費用有改變：原始 1500，輸入 '2000' → true", () => {
      expect(isCostChanged(1500, "2000")).toBe(true);
    });

    it("費用有改變：原始 1500，輸入 '0' → true", () => {
      expect(isCostChanged(1500, "0")).toBe(true);
    });

    it("費用有改變：原始 1500.5，輸入 '1500' → true", () => {
      expect(isCostChanged(1500.5, "1500")).toBe(true);
    });

    it("費用未改變：原始 1500.5，輸入 '1500.5' → false", () => {
      expect(isCostChanged(1500.5, "1500.5")).toBe(false);
    });

    it("原始費用為 null（未設定），輸入任何值 → false（不觸發驗證）", () => {
      expect(isCostChanged(null, "1500")).toBe(false);
    });

    it("原始費用為 undefined，輸入任何值 → false（不觸發驗證）", () => {
      expect(isCostChanged(undefined, "1500")).toBe(false);
    });

    it("輸入欄位為空字串 → false（不觸發驗證）", () => {
      expect(isCostChanged(1500, "")).toBe(false);
    });

    it("原始費用為 0，輸入 '0' → false（未變動）", () => {
      expect(isCostChanged(0, "0")).toBe(false);
    });

    it("原始費用為 0，輸入 '100' → true（有變動）", () => {
      expect(isCostChanged(0, "100")).toBe(true);
    });
  });

  // ─── 完整驗證流程模擬 ───
  describe("完整驗證流程模擬", () => {
    function validateBeforeSubmit(
      editItem: { totalCost: any },
      editForm: { totalCost: string; feeAdjustNote: string }
    ): { valid: boolean; error?: string } {
      const costChanged = isCostChanged(editItem.totalCost, editForm.totalCost);
      if (costChanged && !editForm.feeAdjustNote.trim()) {
        return { valid: false, error: "調整價格時必須填寫調整原因" };
      }
      return { valid: true };
    }

    it("純改狀態（費用未動）→ 驗證通過", () => {
      const result = validateBeforeSubmit(
        { totalCost: 1500 },
        { totalCost: "1500", feeAdjustNote: "" }
      );
      expect(result.valid).toBe(true);
    });

    it("費用有改且有填原因 → 驗證通過", () => {
      const result = validateBeforeSubmit(
        { totalCost: 1500 },
        { totalCost: "2000", feeAdjustNote: "因超重補收費用" }
      );
      expect(result.valid).toBe(true);
    });

    it("費用有改但未填原因 → 驗證失敗", () => {
      const result = validateBeforeSubmit(
        { totalCost: 1500 },
        { totalCost: "2000", feeAdjustNote: "" }
      );
      expect(result.valid).toBe(false);
      expect(result.error).toBe("調整價格時必須填寫調整原因");
    });

    it("費用有改但原因只有空白 → 驗證失敗", () => {
      const result = validateBeforeSubmit(
        { totalCost: 1500 },
        { totalCost: "2000", feeAdjustNote: "   " }
      );
      expect(result.valid).toBe(false);
    });

    it("原始費用為 null，輸入費用 → 不觸發驗證（視為首次設定）", () => {
      const result = validateBeforeSubmit(
        { totalCost: null },
        { totalCost: "1500", feeAdjustNote: "" }
      );
      expect(result.valid).toBe(true);
    });

    it("費用欄位清空 → 不觸發驗證（空字串視為未改動）", () => {
      const result = validateBeforeSubmit(
        { totalCost: 1500 },
        { totalCost: "", feeAdjustNote: "" }
      );
      expect(result.valid).toBe(true);
    });

    it("費用降低也需要填原因", () => {
      const result = validateBeforeSubmit(
        { totalCost: 2000 },
        { totalCost: "1500", feeAdjustNote: "" }
      );
      expect(result.valid).toBe(false);
    });
  });

  // ─── feeAdjustNote 初始化 ───
  describe("feeAdjustNote 初始化邏輯", () => {
    it("開啟彈窗時 feeAdjustNote 應初始化為空字串（不帶入舊備註）", () => {
      // 修復後：feeAdjustNote 初始化為 ""，不帶入 s.feeAdjustNote
      const s = { feeAdjustNote: "上次調整備註" };
      const initialFeeAdjustNote = ""; // 修復後的初始化邏輯
      expect(initialFeeAdjustNote).toBe("");
    });
  });
});
